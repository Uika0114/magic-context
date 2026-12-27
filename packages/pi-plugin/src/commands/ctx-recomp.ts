import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { withContentLanguageDirective } from "@magic-context/core/agents/language-directive";
import { getCompartments } from "@magic-context/core/features/magic-context/compartment-storage";
import type { ContextDatabase } from "@magic-context/core/features/magic-context/storage";
import {
	clearEmergencyRecovery,
	isWrapupInProgress,
} from "@magic-context/core/features/magic-context/storage-meta-persisted";
import { COMPARTMENT_STRUCTURAL_SYSTEM_PROMPT } from "@magic-context/core/hooks/magic-context/compartment-prompt";
import { executeContextRecompWithResult } from "@magic-context/core/hooks/magic-context/compartment-runner";
import {
	type PartialRecompRange,
	snapRangeToCompartments,
} from "@magic-context/core/hooks/magic-context/compartment-runner-partial-recomp";
import type { RawMessageProvider } from "@magic-context/core/hooks/magic-context/read-session-chunk";
import { describeError } from "@magic-context/core/shared/error-message";
import { sessionLog } from "@magic-context/core/shared/logger";
import type { ModelInput } from "@magic-context/core/shared/model-resolution";
import { rpTemplates } from "../rp/templates";
import type { SubagentRunner } from "@magic-context/core/shared/subagent-runner";
import { COMPACTION_OFF_COMMAND_UNAVAILABLE } from "../compaction-off-pi";
import {
	signalPiDeferredHistoryRefresh,
	signalPiDeferredMaterialization,
} from "../context-handler";
import { ensureProjectRegisteredFromPiDirectory } from "../embedding-bootstrap";
import {
	isPiOrdinalAlignmentUnanchored,
	piRawOrdinalOffsetSource,
	resolvePiOrdinalAlignmentForContext,
} from "../pi-ordinal-alignment";
import { createPiHistorianClient } from "../pi-recomp-client-shared";
import { stagePiRecompMarker } from "../pi-recomp-marker";
import { abortInFlightRecomps, awaitInFlightRecomps, isPiRecompInFlight, spawnPiRecompRun } from "../pi-recomp-runner";
import { readPiSessionSnapshot } from "../read-session-pi";
import { updateStatusLine } from "../status-line";
import { commandProgress, createCtxStatusSender, resolveSessionId } from "./pi-command-utils";

interface RecompConfirmation {
	timestamp: number;
	argsKey: string;
}

const confirmationBySession = new Map<string, RecompConfirmation>();
const RECOMP_CONFIRMATION_WINDOW_MS = 60_000;
const RECOMP_USAGE = [
	"Usage:",
	"- `/ctx-recomp` — full rebuild from message 1 to the protected tail",
	"- `/ctx-recomp <start>-<end>` — partial rebuild of a message range (e.g. `/ctx-recomp 1-11322`)",
	"- `/ctx-recomp --upgrade` — upgrade legacy v1 compartments to v2 layout (Wave 3 runner)",
].join("\n");

export interface CtxRecompRuntimeDeps {
	db: ContextDatabase;
	runner: SubagentRunner;
	rpMode?: boolean;
	controlled?: boolean;
	historyBlockTypes?: readonly string[];
	resolveHostContextLimit?: (model: string) => number | undefined;
	historianModel: string | undefined;
	historianChunkTokens: number;
	historianFallbacks?: readonly ModelInput[];
	historianTimeoutMs?: number;
	historianMaxOutputTokens?: number;
	historianThinkingLevel?: string;
	language?: string;
	memoryEnabled: boolean;
	autoPromote: boolean;
	compactionOff?: boolean;
}

export interface RegisterCtxRecompDeps extends CtxRecompRuntimeDeps {
	resolveRuntimeDeps?: (ctx: { cwd: string }) => CtxRecompRuntimeDeps;
}

export function registerCtxRecompCommand(
	pi: ExtensionAPI,
	deps: RegisterCtxRecompDeps,
): void {
	pi.registerCommand("ctx-recomp", {
		description:
			"Rebuild Magic Context compartments from raw Pi session history",
		handler: async (args, ctx) => {
			const sendStatus = createCtxStatusSender(pi, ctx);
			const progress = commandProgress(ctx);
			const commandSignal = progress && ctx.signal;
			const sessionId = resolveSessionId(ctx);
			if (!sessionId) {
				sendStatus({
					title: "/ctx-recomp",
					text: progress ? "没有可用的会话。" : "## Magic Recomp\n\nNo active Pi session is available.",
					level: "error",
				});
				return;
			}
			const currentDeps = deps.resolveRuntimeDeps?.(ctx) ?? deps;
			if (currentDeps.compactionOff) {
				sendStatus({
					title: "/ctx-recomp",
					text: progress ? "上下文压缩已关闭，无法重建。" : COMPACTION_OFF_COMMAND_UNAVAILABLE,
					level: "warning",
				});
				return;
			}

			const parsed = parseRecompArgs(args);
			if (parsed.kind === "error") {
				sendStatus({
					title: "/ctx-recomp",
					text: progress ? "用法：/ctx-recomp [起点-终点|--upgrade|stop]" : `## Magic Recomp — Invalid Arguments\n\n${parsed.message}`,
					level: "error",
				});
				return;
			}

			if (parsed.kind === "upgrade") {
				sendStatus({
					title: "/ctx-recomp",
					text: progress ? "升级选项已停用，请使用 /ctx-recomp 重建分卷。" : executeRecompUpgradeStub(currentDeps.db, sessionId),
					level: "info",
					rpcDisplay: "dialog",
				});
				return;
			}

			if (!currentDeps.historianModel) {
				sendStatus({
					title: "/ctx-recomp",
					text: progress ? "未配置归档模型，无法重建分卷。" : "## Magic Recomp\n\n/ctx-recomp is unavailable because the active harness's historian model is not configured.",
					level: "error",
				});
				return;
			}

			const argsKey =
				parsed.kind === "partial"
					? `${parsed.range.start}-${parsed.range.end}`
					: "";
			const now = Date.now();
			const confirmation = confirmationBySession.get(sessionId);
			const confirmed =
				confirmation !== undefined &&
				now - confirmation.timestamp < RECOMP_CONFIRMATION_WINDOW_MS &&
				confirmation.argsKey === argsKey;

			if (!confirmed) {
				const warning = buildConfirmationWarning(
					currentDeps.db,
					sessionId,
					parsed,
					!!progress,
				);
				if (!warning.confirmable) confirmationBySession.delete(sessionId);
				else confirmationBySession.set(sessionId, { timestamp: now, argsKey });
				sendStatus({
					title: "/ctx-recomp",
					text: warning.text,
					level: warning.confirmable ? "warning" : "error",
				});
				return;
			}

			if (isWrapupInProgress(currentDeps.db, sessionId)) {
				sendStatus({
					title: "/ctx-recomp",
					text: progress ? "本会话正在归档，请结束后再试。" : "## Magic Recomp\n\n/ctx-wrapup is already compacting this session. Wait for it to finish, then try `/ctx-recomp` again.",
					level: "warning",
				});
				return;
			}

			if (isPiRecompInFlight(sessionId)) {
				sendStatus({
					title: "/ctx-recomp",
					text: progress ? "本会话正在重建，请等待完成。" : "## Magic Recomp\n\nA recomp or upgrade is already running for this session in the background. Wait for it to finish, then try again.",
					level: "warning",
				});
				return;
			}

			confirmationBySession.delete(sessionId);
			// A partial recomp addresses stored ordinals; refuse it while they
			// cannot be placed on this branch. A full recomp rebuilds every
			// compartment from the branch it reads, so it may still run.
			if (
				parsed.kind === "partial" &&
				isPiOrdinalAlignmentUnanchored(
					resolvePiOrdinalAlignmentForContext(currentDeps.db, sessionId, ctx),
				)
			) {
				sendStatus({
					title: "/ctx-recomp",
					text: progress ? "会话历史编号无法核验，请改用完整重建。" : "## Magic Recomp\n\nThis session's history numbering can't be verified right now, so a partial recomp can't place its range. A full `/ctx-recomp` rebuilds the history from the current branch.",
					level: "warning",
				});
				return;
			}
			if (progress) progress("已开始重建历史分卷，不会改动已保存的记忆。");
			else sendStatus({
				title: "/ctx-recomp",
				text:
					parsed.kind === "partial"
						? `## Magic Recomp\n\nPartial recomp started for range ${parsed.range.start}-${parsed.range.end}.`
						: "## Magic Recomp\n\nRecomp started. Rebuilding the compressed history from raw session history now; saved memories are kept as they are.",
				level: "info",
			});

			const cwd = ctx.cwd;
			const fallbackModelId = !currentDeps.controlled && ctx.model
				? `${ctx.model.provider}/${ctx.model.id}`
				: undefined;
			const snapshot = readPiSessionSnapshot(
				ctx,
				piRawOrdinalOffsetSource(currentDeps.db, sessionId),
				currentDeps.historyBlockTypes,
			);
			const provider = {
				readMessages: () => snapshot.rawMessages,
			} satisfies RawMessageProvider;

			// Native Pi detaches. The headless host owns the session until this run drains.
			let published = false;
			spawnPiRecompRun({
				sessionId,
				provider,
				onStatusChange: () =>
					updateStatusLine(ctx, {
						db: currentDeps.db,
						projectIdentity: cwd,
					}),
				work: async (signal) => {
					const detachedSendStatus = createCtxStatusSender(pi, ctx, signal);
					const result = await executeContextRecompWithResult(
						{
							client: createPiHistorianClient({
								runner: currentDeps.runner,
								model: currentDeps.historianModel as string,
								systemPrompt: withContentLanguageDirective(
									currentDeps.rpMode
										? rpTemplates.recomp
										: COMPARTMENT_STRUCTURAL_SYSTEM_PROMPT,
									currentDeps.language,
									{ preserveUserQuotes: true },
								),
								fallbackModels: currentDeps.historianFallbacks,
								timeoutMs: currentDeps.historianTimeoutMs,
								maxOutputTokens: currentDeps.historianMaxOutputTokens,
								thinkingLevel: currentDeps.historianThinkingLevel,
								directory: cwd,
								accountingSessionId: sessionId,
								signal,
								notify: (text) => {
									if (progress) return progress("正在重建历史分卷，请稍候。");
								detachedSendStatus({
										title: "/ctx-recomp",
										text,
										level: inferLevel(text),
									});
								},
							}) as never,
							db: currentDeps.db,
							sessionId,
							model: currentDeps.historianModel,
							historianChunkTokens: currentDeps.historianChunkTokens,
							directory: cwd,
							historianTimeoutMs: currentDeps.historianTimeoutMs,
							memoryEnabled: currentDeps.memoryEnabled,
							autoPromote: currentDeps.autoPromote,
							// Embedding substrate: register before the recomp publish
							// path computes chunk embeddings, else rebuilt rows get
							// none and drop out of ctx_search semantic results.
							ensureProjectRegistered: ensureProjectRegisteredFromPiDirectory,
							// The shared runner tries only these configured fallbacks;
							// the live session model is not an extra configured attempt.
							fallbackModels: currentDeps.historianFallbacks,
							language: currentDeps.language,
							fallbackModelId,
							resolveHostContextLimit: currentDeps.resolveHostContextLimit,
							historianMaxOutputTokens: currentDeps.historianMaxOutputTokens,
						},
						parsed.kind === "partial" ? { range: parsed.range } : {},
					);
					if (signal.aborted) return;
					if (result.published) {
						// A successful recomp resolves the overflow that may have armed
						// needs_emergency_recovery — clear it so the flag stops force-
						// bumping pressure to 95% every later pass (parity with
						// OpenCode runManagedRecomp). detectedContextLimit is left intact.
						try {
							clearEmergencyRecovery(currentDeps.db, sessionId);
						} catch (recoveryError) {
							sessionLog(
								sessionId,
								`/ctx-recomp: clearEmergencyRecovery failed (continuing): ${describeError(recoveryError).brief}`,
							);
						}
						// Deferred staging lets the native marker and history refresh ride
						// the next genuine bust. The detached run must not mutate getBranch
						// or force materialization eagerly because either could alter an
						// otherwise cache-stable pass. This mirrors the historian's
						// deferred publish signals.
						try {
							stagePiRecompMarker({
								db: currentDeps.db,
								sessionId,
								branchEntries: snapshot.branchEntries,
							});
						} catch (markerError) {
							sessionLog(
								sessionId,
								`/ctx-recomp: marker staging failed (recomp already published; continuing): ${describeError(markerError).brief}`,
							);
						}
						signalPiDeferredHistoryRefresh(sessionId);
						signalPiDeferredMaterialization(sessionId);
					}
					if (progress) {
						published = result.published;
						return;
					}
					detachedSendStatus({
						title: "/ctx-recomp",
						text: result.message,
						level: inferLevel(result.message),
					});
				},
			});
			if (!progress) return;
			const cancel = () => abortInFlightRecomps(sessionId);
			commandSignal?.addEventListener("abort", cancel, { once: true });
			if (commandSignal?.aborted) cancel();
			try {
				await awaitInFlightRecomps(sessionId);
			} finally {
				commandSignal?.removeEventListener("abort", cancel);
			}
			sendStatus({
				title: "/ctx-recomp",
				level: published ? "success" : commandSignal?.aborted ? "warning" : "error",
				text: published ? "MC 历史分卷重建完成，已保留原有记忆。"
					: commandSignal?.aborted ? "MC 历史分卷重建已停止。" : "MC 历史分卷重建未完成，未确认发布。",
			});
		},
	});
}

function parseRecompArgs(
	raw: string,
):
	| { kind: "full" }
	| { kind: "partial"; range: PartialRecompRange }
	| { kind: "upgrade" }
	| { kind: "error"; message: string } {
	const trimmed = raw.trim();
	if (trimmed.length === 0) return { kind: "full" };
	if (trimmed === "--upgrade") return { kind: "upgrade" };
	const match = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
	if (!match) {
		return {
			kind: "error",
			message: `Invalid /ctx-recomp arguments: \`${trimmed}\`.\n\n${RECOMP_USAGE}`,
		};
	}
	const start = Number.parseInt(match[1], 10);
	const end = Number.parseInt(match[2], 10);
	if (start < 1)
		return { kind: "error", message: `Start must be >= 1 (got ${start}).` };
	if (end < start)
		return {
			kind: "error",
			message: `End must be >= start (got ${start}-${end}).`,
		};
	return { kind: "partial", range: { start, end } };
}

function executeRecompUpgradeStub(
	db: ContextDatabase,
	sessionId: string,
): string {
	const legacyCount = getCompartments(db, sessionId).filter(
		(compartment) => compartment.legacy === 1,
	).length;
	if (legacyCount === 0) {
		return "## Magic Recomp Upgrade\n\nNothing to upgrade: this session has no legacy compartments.";
	}

	return [
		"## Magic Recomp Upgrade",
		"",
		`Found ${legacyCount} legacy compartment${legacyCount === 1 ? "" : "s"} for this session.`,
		"The `--upgrade` flag is deprecated. Run `/ctx-recomp` to rebuild them in the current format.",
	].join("\n");
}

function buildConfirmationWarning(
	db: ContextDatabase,
	sessionId: string,
	parsed: { kind: "full" } | { kind: "partial"; range: PartialRecompRange },
	channel: boolean,
): { text: string; confirmable: boolean } {
	const compartments = getCompartments(db, sessionId);
	if (parsed.kind === "partial") {
		const snap = snapRangeToCompartments(compartments, parsed.range);
		if ("error" in snap)
			return {
				text: channel ? "指定范围未覆盖有效分卷，无法重建。" : `## Magic Recomp — Failed\n\n${snap.error}`,
				confirmable: false,
			};
		return {
			confirmable: true,
			text: channel ? `将按分卷边界重建消息 ${snap.snapStart}–${snap.snapEnd}，保留范围外的分卷和记忆。请在 60 秒内再次发送 /ctx-recomp ${parsed.range.start}-${parsed.range.end} 确认。` : [
				"## ⚠️ Partial Recomp Confirmation Required",
				"",
				`Requested range: \`${parsed.range.start}-${parsed.range.end}\``,
				`Snapped to compartment boundaries: **messages ${snap.snapStart}-${snap.snapEnd}**`,
				`This will rebuild ${snap.rangeCompartments.length} compartment(s).`,
				`Preserved outside range: ${snap.priorCompartments.length + snap.tailCompartments.length} compartment(s).`,
				"Facts will not be re-extracted.",
				"",
				`**To confirm, run \`/ctx-recomp ${parsed.range.start}-${parsed.range.end}\` again within 60 seconds.**`,
			].join("\n"),
		};
	}

	return {
		confirmable: true,
		text: channel ? `将从原始历史重建分卷（当前 ${compartments.length} 卷），保留已保存的记忆。耗时较长且消耗归档模型用量，请在 60 秒内再次发送 /ctx-recomp 确认。` : [
			"## ⚠️ Recomp Confirmation Required",
			"",
			`You currently have **${compartments.length}** compartments.`,
			"Running /ctx-recomp will **rebuild the compressed history** from raw session history. Saved memories are not changed.",
			"",
			"This operation may take a long time and will consume historian-model tokens.",
			"",
			"**To confirm, run `/ctx-recomp` again within 60 seconds.**",
		].join("\n"),
	};
}

function inferLevel(text: string): "info" | "success" | "warning" | "error" {
	const lower = text.toLowerCase();
	if (lower.includes("failed") || lower.includes("error")) return "error";
	if (lower.includes("confirmation") || lower.includes("⚠️")) return "warning";
	if (lower.includes("complete")) return "success";
	return "info";
}
