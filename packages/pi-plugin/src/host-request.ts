import { createHash } from "node:crypto";
import type {
	ContextEvent,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import type { Compartment } from "@magic-context/core/features/magic-context/compartment-storage";
import {
	getMessageIndexReconciliationStartOrdinal,
	indexMessagesAfterOrdinal,
	indexSingleMessage,
} from "@magic-context/core/features/magic-context/message-index";
import type { ContextDatabase } from "@magic-context/core/features/magic-context/storage";
import { updateSessionMeta } from "@magic-context/core/features/magic-context/storage-meta";
import { renderCompartmentAtTier } from "@magic-context/core/hooks/magic-context/decay-render";
import { estimateTokens } from "@magic-context/core/hooks/magic-context/read-session-formatting";
import { systemPromptFingerprint } from "@magic-context/core/shared/prompt-surface-runtime";
import type { BoundPiHost } from "./controlled-host";
import { historyRowsPi } from "./inject-compartments-pi";
import {
	isPiOrdinalAlignmentUnanchored,
	resolvePiOrdinalAlignment,
} from "./pi-ordinal-alignment";
import {
	type ContextBlock,
	convertEntriesToRawMessagePage,
	historyBlockDigest,
	locatePiRawOrdinals,
	readConfirmedBlocks,
	renderContextBlocks,
} from "./read-session-pi";
import {
	appendRequestText,
	applySessionSync,
	physicalUserOrigin,
} from "./session-sync";
import {
	acknowledgePiPendingSystemPromptResponses,
	rebindPiSystemPromptRequest,
} from "./system-prompt-delivery-pi";

export interface TurnModule {
	enabled: boolean;
	hasCandidates: boolean;
	reserveTurnTokens: number;
}
export function reserveTurnTokens(modules: readonly TurnModule[]) {
	return modules.reduce(
		(total, m) =>
			total + (m.enabled && m.hasCandidates ? m.reserveTurnTokens : 0),
		0,
	);
}
export type SectionPatch = Record<string, string | null>;
export interface FrozenSections {
	initial(): SectionPatch;
	refresh(): SectionPatch | Promise<SectionPatch>;
	requested?(): boolean | "preamble";
	receipt?(): Record<string, unknown> | undefined;
}
export const FROZEN_SNAPSHOT = "mc.frozen-sections.v1";
interface FrozenSnapshot {
	sections: SectionPatch;
	systemSha256: string;
}
export interface ContextEvidence {
	sessionId: string;
	inputLeaf: string | null;
	model: string;
	contextWindow: number;
	reserveTurnTokens: number;
	systemSha256: string;
	raw: {
		entryId: string;
		ordinal: number;
		slot: number;
		blocks: readonly ContextBlock[];
	}[];
	summaries: { start: number; end: number; tier: "P1" | "P2" | "P3" | "P4" }[];
}
type Messages = ContextEvent["messages"];
type RefreshEvent = { updateSystemPromptSections(patch: SectionPatch): void };

// Match the exact rendered body, not the current decay curve: M0 may replay a
// different budget and M1 may include a more detailed delta than M0.
export function servedSummaries(
	head: Messages,
	rows: Compartment[],
) {
	const result: ContextEvidence["summaries"] = [];
	const text = head
		.flatMap((m) =>
			m.role === "user" && Array.isArray(m.content)
				? m.content.flatMap((p) => (p.type === "text" ? [p.text] : []))
				: [],
		)
		.join("\n");
	const bodies = new Set(
		text.split(/(?=^## \d+-\d+)|\n<\//m).map((s) => s.trim()),
	);
	for (const row of rows) {
		for (const tier of [1, 2, 3, 4] as const) {
			const rendered = renderCompartmentAtTier(row, tier);
			if (rendered && bodies.has(rendered)) {
				result.push({
					start: row.startMessage,
					end: row.endMessage,
					tier: `P${tier}`,
				});
				break;
			}
		}
	}
	return result;
}

/** Each registered runtime owns one live run. Nothing is published on an abandoned fit pass. */
export function registerHostRequests(
	pi: ExtensionAPI,
	db: ContextDatabase,
	host: BoundPiHost,
) {
	let current: SectionPatch | undefined;
	let initial = false;
	let confirmedSystemSha256: string | undefined;
	let pending: { leaf: string | null; snapshot: FrozenSnapshot } | undefined;
	const { historyBlockTypes, tailBlockTypes } = host;
	const inTail = (block: ContextBlock) => tailBlockTypes.includes(block.block_type);
	const indexed = new Map<string, string>();
	function reconcileReceipts(ctx: ExtensionContext) {
		const branch = ctx.sessionManager.getBranch();
		const id = ctx.sessionManager.getSessionId();
		const receipts = readConfirmedBlocks(branch);
		if (!historyBlockTypes.length) return receipts;
		const changed = new Map<string, string>();
		for (const [key, blocks] of receipts) {
			const digest = historyBlockDigest(
				blocks.filter((b) => historyBlockTypes.includes(b.block_type)),
			);
			if ((indexed.get(key) ?? "") !== digest) changed.set(key, digest);
		}
		for (const key of indexed.keys())
			if (!receipts.has(key)) changed.set(key, "");
		if (changed.size) {
			const alignment = resolvePiOrdinalAlignment(db, id, branch);
			if (isPiOrdinalAlignmentUnanchored(alignment)) return receipts;
			// SDK 1.8 persists protocol entries too. Do not jump over their ordinal when a
			// receipt beats the background indexer's first page.
			const rows = convertEntriesToRawMessagePage(
				branch,
				alignment.offset,
				Number.MAX_SAFE_INTEGER,
				Number.MAX_SAFE_INTEGER,
				alignment.offset,
				historyBlockTypes,
			);
			const watermark = getMessageIndexReconciliationStartOrdinal(db, id);
			if (rows.length && watermark < rows[rows.length - 1].ordinal) {
				indexMessagesAfterOrdinal(
					db,
					id,
					rows.filter((row) => row.ordinal > watermark),
					watermark,
					rows[rows.length - 1].ordinal,
				);
			}
			for (const message of rows) {
				const digest = changed.get(message.id);
				if (digest === undefined) continue;
				indexSingleMessage(db, id, message);
				if (digest) indexed.set(message.id, digest);
				else indexed.delete(message.id);
			}
		}
		return receipts;
	}
	pi.on("before_agent_start", (event, ctx) => {
		pending = undefined;
		if (!host.frozen) return;
		const saved = [...ctx.sessionManager.getBranch()]
			.reverse()
			.find((e) => e.type === "custom" && e.customType === FROZEN_SNAPSHOT);
		initial = !saved || !!host.frozen.requested?.();
		confirmedSystemSha256 = undefined;
		if (!initial && saved?.type === "custom") {
			// Earlier v1 entries persisted just the patch, with no confirmed fingerprint.
			const data = saved.data as FrozenSnapshot | SectionPatch;
			if (data.sections && typeof data.sections === "object") {
				current = data.sections;
				confirmedSystemSha256 = data.systemSha256 ?? undefined;
			} else {
				current = data as SectionPatch;
			}
			(
				event as typeof event & {
					restoreSystemPromptSections(patch: SectionPatch): void;
				}
			).restoreSystemPromptSections(current);
		} else {
			current = host.frozen.initial();
			Object.assign(event.systemPromptOptions.sections, current);
		}
	});
	pi.on("turn_end", (event, ctx) => {
		const candidate = pending;
		pending = undefined;
		if (!candidate || event.outcome !== "completed" || ctx.signal?.aborted)
			return;
		const entry = ctx.sessionManager.getEntry(event.messageEntryId);
		if (
			entry?.type !== "message" ||
			entry.message.role !== "assistant" ||
			entry.message.stopReason === "toolUse" ||
			entry.parentId !== candidate.leaf
		)
			return;
		if (
			acknowledgePiPendingSystemPromptResponses(
				ctx.sessionManager.getSessionId(),
			) !== entry.id
		)
			return;
		initial = false;
		confirmedSystemSha256 = candidate.snapshot.systemSha256;
		return {
			entries: [
				...event.entries,
				{
					type: "custom",
					customType: FROZEN_SNAPSHOT,
					data: candidate.snapshot,
				},
			],
		};
	});
	pi.on("agent_end", (_event, ctx) => {
		pending = undefined;
		reconcileReceipts(ctx);
	});
	return (event: ContextEvent, ctx: ExtensionContext) => {
		pending = undefined;
		const sm = ctx.sessionManager;
		const sessionId = sm.getSessionId();
		const leaf = sm.getLeafId();
		const baseline = current;
		let refreshed = false;
		const reserved = reserveTurnTokens(host.modules?.() ?? []);
		const apply = (sections: SectionPatch) => {
			(event as ContextEvent & RefreshEvent).updateSystemPromptSections(
				sections,
			);
			const text = ctx.getSystemPrompt();
			const hash = systemPromptFingerprint(text);
			updateSessionMeta(db, sessionId, {
				systemPromptHash: hash,
				cachedM0SystemHash: hash,
				systemPromptTokens: estimateTokens(text),
			});
			rebindPiSystemPromptRequest(db, sessionId, hash);
			return { hash, sha: createHash("sha256").update(text).digest("hex") };
		};
		return {
			reserved,
			confirmedSystemSha256,
			async refresh(reason: string | null) {
				if (!host.frozen) return;
				// Updating the preamble itself invalidates M0, but not the confirmed named sections.
				if (reason === "system_hash" && host.frozen.requested?.() === "preamble") return;
				const patch = await host.frozen.refresh();
				const next = { ...baseline, ...patch };
				// A discarded candidate may have introduced a key absent from both the baseline and the retry.
				for (const key of Object.keys(current ?? {}))
					if (!(key in next)) next[key] = null;
				current = next;
				refreshed = true;
				return apply(current);
			},
			rollback() {
				if (!refreshed || !baseline || !current) return;
				const patch = { ...baseline };
				for (const key of Object.keys(current))
					if (!(key in patch)) patch[key] = null;
				current = baseline;
				refreshed = false;
				return apply(patch);
			},
			finish(
				messages: Messages,
				ids: readonly (string | null | undefined)[],
				leading: number,
				eligible: boolean,
				systemSha256: string,
			) {
				const receipts = reconcileReceipts(ctx);
				const raw: ContextEvidence["raw"] = [];
				const branch = sm.getBranch();
				const alignment = resolvePiOrdinalAlignment(db, sessionId, branch);
				const ordinals = locatePiRawOrdinals(
					branch,
					new Set(ids.filter((id): id is string => !!id)),
				);
				for (const [slot, message] of messages.entries()) {
					const entryId = ids[slot];
					if (!entryId || slot < leading) continue;
					const blocks = receipts.get(entryId) ?? [];
					const local = ordinals.get(entryId);
					if (local && !isPiOrdinalAlignmentUnanchored(alignment))
						raw.push({
							slot,
							entryId,
							ordinal: alignment.offset + local,
							blocks,
						});
					if (!blocks.length) continue;
					const body = blocks.filter((b) => !inTail(b));
					const trailing = blocks.filter(inTail);
					messages[slot] = appendRequestText(message, renderContextBlocks(body));
					messages[slot] = appendRequestText(messages[slot], renderContextBlocks(trailing));
				}
				const tail = ids.at(-1);
				if (host.sync && tail) {
					applySessionSync(
						messages,
						tail,
						physicalUserOrigin(sessionId, sm.getEntries(), tail),
						host.sync,
						receipts.get(tail),
					);
				}
				const model = ctx.model;
				if (!model) throw new Error("Controlled request has no physical model");
				host.evidence?.({
					sessionId,
					inputLeaf: leaf,
					model: `${model.provider}/${model.id}`,
					contextWindow: model.contextWindow,
					reserveTurnTokens: reserved,
					systemSha256,
					raw,
					summaries: servedSummaries(
						messages.slice(0, leading),
						historyRowsPi(db, { sessionId }),
					),
				});
				if (refreshed && eligible) initial = true;
				if (current && eligible && initial)
					pending = { leaf, snapshot: { sections: current, systemSha256, ...host.frozen?.receipt?.() } };
			},
		};
	};
}
