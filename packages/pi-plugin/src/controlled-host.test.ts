import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { appendCompartments } from "@magic-context/core/features/magic-context/compartment-storage";
import { insertMemory } from "@magic-context/core/features/magic-context/memory";
import {
	indexSingleMessage,
	MESSAGE_INDEX_MAX_FTS_BYTES,
} from "@magic-context/core/features/magic-context/message-index";
import { renderCompartmentAtTier } from "@magic-context/core/hooks/magic-context/decay-render";
import { resolveBoundaryContext } from "@magic-context/core/hooks/magic-context/protected-tail-boundary";
import { __test as internals } from "./context-handler";
import { bindPiHost } from "./controlled-host";
import {
	captureHistorianContextFiles,
	rememberHistorianContextFiles,
	renderHistorianReferences,
} from "./historian-context-files";
import {
	type ContextEvidence,
	registerHostRequests,
	reserveTurnTokens,
	servedSummaries,
} from "./host-request";
import {
	awaitInFlightHistorians,
	awaitInFlightRecomps,
	createPiMagicContext,
	backfillPiSessions,
	modelCacheTtlMs,
} from "./index";
import {
	injectM0M1Pi,
	materializeM0Pi,
	trimPiMessagesToCachedBoundary,
} from "./inject-compartments-pi";
import { resolvePiRawOrdinalOffset } from "./pi-ordinal-alignment";
import { spawnPiRecompRun } from "./pi-recomp-runner";
import {
	convertEntriesToRawMessagePage,
	convertEntriesToRawMessages,
	PI_CONTEXT_BLOCKS,
	renderContextBlocks,
} from "./read-session-pi";
import { readSessionLineage, recordSessionLineage } from "./session-lineage";
import {
	applySessionSync,
	physicalUserOrigin,
	registerSessionSync,
} from "./session-sync";
import {
	isBareTagResponse,
	stripTagPrefixFromAssistantMessage,
} from "./strip-tag-prefix";
import {
	createFakePi,
	createTestDb,
	fakeContext,
	textOf,
	userMessage,
} from "./test-utils.test";
import { createCtxExpandTool } from "./tools/ctx-expand";
import { createCtxSearchTool } from "./tools/ctx-search";

it("uses only the managed flat root in both startup backfills", async () => {
	const { mkdirSync, mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
	const { tmpdir } = await import("node:os");
	const { join } = await import("node:path");
	const db = createTestDb();
	const root = mkdtempSync(join(tmpdir(), "pi-backfill-"));
	try {
		const sessions = new Map();
		for (const id of ["instance", "global", "another"]) {
			const dir = join(root, id, "sessions");
			mkdirSync(dir, { recursive: true });
			const path = join(dir, `${id}.jsonl`);
			writeFileSync(path, JSON.stringify({ type: "message", message: { timestamp: 987654 } }) + "\n");
			sessions.set(dir, {id, path, cwd: dir});
		}
		const local = join(root, "instance", "sessions");
		const calls: string[] = [];
		await backfillPiSessions(db, { listSessions: async (dir: string) => {
			calls.push(dir);
			return dir ? [sessions.get(dir)] : [...sessions.values()];
		} } as never, local);
		expect(calls).toEqual([local, local]);
		expect(db.prepare("SELECT session_id FROM session_projects").all()).toEqual([{session_id: "instance"}]);
		expect(db.prepare("SELECT key,value FROM schema_migrations_meta WHERE key LIKE 'retrospective_activity:%'").all())
			.toEqual([{key: "retrospective_activity:instance", value: "987654"}]);
	} finally {
		db.close();
		rmSync(root, {recursive:true});
	}
});

it("matches the exact provider TTL and preserves one double newline per block", () => {
	const ttl = {default: "1h", "agy/*": "30m", "agy-claude/*": "30m"};
	expect(modelCacheTtlMs(ttl, "agy/foo")).toBe(1800000);
	expect(modelCacheTtlMs(ttl, "agy-claude/model")).toBe(1800000);
	expect(modelCacheTtlMs(ttl, "agy-pro/foo")).toBe(3600000);
	const blocks = ["worldbook", "persona-memory", "session-sync"].map(block_type => ({block_type, content:"文",content_sha256:""}));
	expect(renderContextBlocks(blocks.slice(0,1))).toBe("\n\n<worldbook>文</worldbook>");
	expect(renderContextBlocks(blocks)).toBe("\n\n<worldbook>文</worldbook>\n\n<persona-memory>文</persona-memory>\n\n<session-sync>文</session-sync>");
});

const ctx = fakeContext(
	"now",
	process.cwd(),
	["same"],
	[userMessage("landmark new", 1)],
);
const branch = ctx.sessionManager.getBranch();
const policy = {
	audience: "restricted",
	owner_reference_allowed: true,
	headlessMaintenance: true,
	rp_mode: false,
	binding: () => {
		throw Error("no model needed");
	},
} as const;
const segment = (
	physical_session: string,
	global_ordinal_offset: number,
	logical_root = "root",
) => ({
	physical_session,
	global_ordinal_offset,
	logical_root,
	host: physical_session === "old" ? ("hermes" as const) : ("pi" as const),
});
const invoke = async (tool, params, context = ctx) =>
	(await tool.execute("call", params, undefined, undefined, context)).content[0]
		.text;

describe("controlled host", () => {
	it("never initializes incognito, leaves a concurrent writer and every table untouched", async () => {
		const db = createTestDb();
		try {
			const changes = () => db.prepare("select total_changes() n").get().n;
			const before = changes();
			const pi = new Proxy(
				{},
				{
					get() {
						throw Error("unexpected registration");
					},
				},
			);
			await createPiMagicContext({ incognito: true })(pi as never);
			expect(changes()).toBe(before);
			db.exec(
				"create table writer_probe(n);insert into writer_probe values(1)",
			);
			expect(changes()).toBe(before + 1);
		} finally {
			db.close();
		}
	});
	it("binds independent reference, project and headless permissions", () => {
		const rp = bindPiHost({
			...policy,
			audience: "verified_home",
			rp_mode: true,
		});
		const group = bindPiHost(policy);
		expect([
			group.projectAccess,
			group.maintenance,
			group.owner_reference_allowed,
		]).toEqual([false, false, false]);
		expect([
			rp.projectAccess,
			rp.maintenance,
			rp.owner_reference_allowed,
		]).toEqual([false, true, true]);
		const { pi } = createFakePi();
		let reads = 0;
		for (const host of [group, rp]) {
			rememberHistorianContextFiles(pi as never, "now", "cwd", [], {
				ownerAllowed: host.owner_reference_allowed,
				references: {
					files: [
						{ path: "C:/USER.md", content: "private" },
						{ path: "KNOWLEDGE.md", content: "public" },
					],
					user: () => {
						reads++;
						return "secret";
					},
					session_context: "csc",
					session_sync: "news",
				},
			});
			const data = renderHistorianReferences(
				captureHistorianContextFiles(pi as never, "now", "cwd"),
			);
			expect(data).toContain("public");
			expect(data).toContain("csc");
			expect(data).toContain("news");
			expect(data.includes("private")).toBe(host === rp);
			expect(reads).toBe(host === rp ? 1 : 0);
		}
	});
	it("restricts numeric shortcuts even alongside the same project's owner", async () => {
		const db = createTestDb();
		try {
			const projectPath = "git:shared";
			insertMemory(db, {
				projectPath,
				category: "ARCHITECTURE",
				content: "owner-secret",
			});
			const deps = {
				db,
				resolveProjectIdentity: () => projectPath,
				memoryEnabled: true,
				embeddingEnabled: false,
			};
			const group = createCtxSearchTool({ ...deps, projectAccess: false });
			const home = createCtxSearchTool(deps);
			const [a, b, c] = await Promise.all([
				invoke(home, { query: "#1" }),
				invoke(group, { query: "#1" }),
				invoke(group, {
					query: "owner-secret",
					sources: ["memory", "primer", "git_commit", "note"],
				}),
			]);
			expect(a).toContain("owner-secret");
			expect(b).not.toContain("owner-secret");
			expect(c).not.toContain("[memory]");
		} finally {
			db.close();
		}
	});
	it("routes global ordinals through sealed volumes, never falling back on missing rows", async () => {
		const db = createTestDb();
		try {
			const segments = [segment("old", 0), segment("now", 1)];
			function archive(id: string, ordinal: number, text: string) {
				indexSingleMessage(db, id, {
					id: "same",
					role: "user",
					ordinal,
					parts: [{ type: "text", text }],
				});
				appendCompartments(db, id, [
					{
						sequence: 1,
						startMessage: ordinal,
						endMessage: ordinal,
						startMessageId: "same",
						endMessageId: "same",
						title: "title",
						content: "summary",
						p1: "summary",
					},
				]);
			}
			archive("old", 1, "landmark old");
			recordSessionLineage(db, "now", segments);
			expect(resolvePiRawOrdinalOffset(db, "now", branch)).toBe(1);
			expect(
				resolveBoundaryContext({
					db,
					sessionId: "now",
					mode: "pi-trigger",
					contextLimit: 100000,
					executeThresholdPercentage: 65,
				}).lastCompartmentEndOrdinal,
			).toBe(1);
			expect(convertEntriesToRawMessages(branch, 1).at(-1).ordinal).toBe(2);
			const beforeFirst = createCtxExpandTool({ db, lineage: true });
			const crossing = await invoke(beforeFirst, { start: 1, end: 2 });
			expect(crossing).toContain("landmark old");
			expect(crossing).not.toContain("landmark new");
			expect(await invoke(beforeFirst, { start: 2, end: 2 })).toContain(
				"live tail",
			);
			archive("now", 2, "landmark new");
			archive("foreign", 1, "landmark unauthorized");
			recordSessionLineage(db, "reset", [segment("reset", 0, "another")]);
			expect(readSessionLineage(db, "old")).toEqual([segments[0]]);
			expect(() =>
				recordSessionLineage(db, "now", [segment("now", 0, "hijack")]),
			).toThrow();
			const search = createCtxSearchTool({
				db,
				lineage: true,
				projectAccess: false,
			});
			const hits = await invoke(search, { query: "landmark" });
			expect(hits).toContain("landmark old");
			expect(hits).toContain("landmark new");
			expect(hits).not.toContain("unauthorized");
			expect(
				await invoke(search, { query: "landmark" }, fakeContext("reset")),
			).not.toContain("landmark old");
			const expand = createCtxExpandTool({ db, lineage: true });
			const range = await invoke(expand, { start: 1, end: 2 });
			expect(range).toContain("landmark old");
			expect(range).toContain("landmark new");
			db.exec("delete from message_history_fts where session_id='old'");
			const missing = await invoke(expand, { message: 1 });
			expect(missing).toContain("Missing archive");
			expect(missing).not.toContain("landmark new");
			const mixed = await invoke(expand, { start: 1, end: 2 });
			expect(mixed).toMatch(/^Missing archive ordinals: 1;/);
			expect(mixed).toContain("landmark new");
			const external = createCtxExpandTool({
				db,
				lineage: true,
				readArchive: async (s, range) => {
					expect(s.host).toBe("hermes");
					expect(range).toEqual({ start: 1, end: 1, archiveOnly: true });
					return [{ id: "same", role: "user", ordinal: 1, text: "original" }];
				},
			});
			expect(await invoke(external, { message: 1 })).toContain("original");

			const next = { ...segment("next", 2), host: "hermes" as const };
			recordSessionLineage(db, "next", [...segments, next]);
			expect(() => recordSessionLineage(db, "now", segments)).toThrow(
				"Lineage ownership conflict",
			);
			expect(readSessionLineage(db, "now")).toEqual(segments);
			expect(readSessionLineage(db, "next")).toEqual([...segments, next]);
		} finally {
			db.close();
		}
	});
	it("keeps the sealed prefix in M0 and evidence without borrowing its trim or sequence", () => {
		const db = createTestDb();
		try {
			const state = {
				sessionId: "now",
				projectIdentity: "git:cutover",
				projectDirectory: process.cwd(),
				injectDocs: false,
				memoryEnabled: false,
			};
			const block = (sequence: number, ordinal: number, id: string) => ({
				sequence,
				startMessage: ordinal,
				endMessage: ordinal,
				startMessageId: id,
				endMessageId: id,
				title: `volume ${ordinal}`,
				content: "summary",
				p1: "full",
				p2: "short",
				p3: "brief",
				p4: "title",
				importance: 75,
			});
			// A cached local-only head from before lineage rendering must fold once.
			materializeM0Pi(state, db);
			const old = Array.from({ length: 709 }, (_, i) =>
				block(i, i + 1, `mh-${i}`),
			);
			appendCompartments(db, "old", old);
			recordSessionLineage(db, "now", [segment("old", 0), segment("now", 709)]);
			appendCompartments(db, "old", [
				{ ...block(709, 709, "missing"), title: "unresolved" },
				block(710, 710, "past-seal"),
			]);
			db.exec(
				"UPDATE compartments SET rebase_status='unresolved' WHERE session_id='old' AND sequence=709",
			);
			const expected = old.map((row) => row.startMessage);
			const seeds = [userMessage("seed"), userMessage("tail", 2)];
			// The old endpoint deliberately matches a live seed ID.
			const ids = ["local", "mh-708"];
			const context = fakeContext("now", process.cwd(), ids, seeds);
			let evidence: ContextEvidence;
			const request = registerHostRequests(
				createFakePi().pi as never,
				db,
				bindPiHost({
					...policy,
					evidence: (value) => {
						evidence = value;
					},
				}),
			);
			function render(refresh = false) {
				const messages = [...seeds];
				const result = injectM0M1Pi(state, db, messages as never, ids, refresh);
				const retained = ids.slice(result.skippedVisibleMessages);
				request(
					{} as never,
					{
						...context,
						model: { provider: "test", id: "mock", contextWindow: 100000 },
						sessionManager: {
							...context.sessionManager,
							getLeafId: () => ids.at(-1),
						},
					} as never,
				).finish(messages, [null, null, ...retained], 2, true, "hash");
				expect(evidence.summaries.map((s) => s.start)).toEqual(expected);
				expect(new Set(evidence.summaries.map((s) => s.tier))).toEqual(
					new Set(["P1", "P2", "P3", "P4"]),
				);
				expect(evidence.summaries).toContainEqual({
					start: 709,
					end: 709,
					tier: "P1",
				});
				return {
					result,
					head: textOf(messages[0]),
					delta: textOf(messages[1]),
					tail: messages.slice(2),
				};
			}
			const first = render();
			expect(first.result.m0Reason).toBe("compartment_render_epoch");
			expect(first.result.renderedBoundary.ordinal).toBeNull();
			expect(first.tail).toEqual(seeds);
			expect(first.head).toContain("<session-history>\n## 1-1");
			expect(first.head).not.toMatch(/unresolved|## 710-710 /);
			expect(
				trimPiMessagesToCachedBoundary(db, "now", [...seeds] as never, [...ids]),
			).toBe(0);
			const replay = render();
			expect(replay.result.m0Materialized).toBe(false);
			expect(replay.tail).toEqual(seeds);
			appendCompartments(db, "now", [block(0, 710, "local")]);
			expected.push(710);
			const updated = render(true);
			expect(updated.head).toBe(first.head);
			expect(updated.delta).toContain("<new-compartments>\n## 710-710");
			expect(updated.result.m1RenderedCoverage).toEqual({
				endMessageId: "local",
				ordinal: 710,
			});
			expect(updated.tail).toEqual(seeds.slice(1));
			expect(render().tail).toEqual(updated.tail);
			materializeM0Pi(state, db);
			const rebuilt = render();
			expect(rebuilt.head).toContain("## 710-710");
			expect(rebuilt.delta).not.toContain("##");
			expect(rebuilt.result.renderedBoundary.ordinal).toBe(710);
		} finally {
			db.close();
		}
	});
	it("keeps empty archive bodies and surrounding hits when oversized text is unavailable", async () => {
		const db = createTestDb();
		try {
			const bodies = [
				"before",
				"x".repeat(MESSAGE_INDEX_MAX_FTS_BYTES + 1),
				"",
				"after",
			];
			for (const [i, text] of bodies.entries()) {
				indexSingleMessage(db, "old", {
					id: `old-${i + 1}`,
					role: "user",
					ordinal: i + 1,
					parts: [{ type: "text", text }],
				});
			}
			appendCompartments(db, "old", [
				{
					sequence: 1,
					startMessage: 1,
					endMessage: 5,
					startMessageId: "old-1",
					endMessageId: "old-5",
					title: "old",
					content: "summary",
					p1: "summary",
				},
			]);
			recordSessionLineage(db, "now", [segment("old", 0), segment("now", 5)]);
			const expand = createCtxExpandTool({
				db,
				lineage: true,
				readArchive: async (_, range) => {
					expect(range.archiveOnly).toBe(true);
					return [{ ordinal: 3, id: "old-3", role: "user", text: "" }];
				},
			});
			const result = await invoke(expand, { start: 1, end: 5 });
			expect(result).toMatch(/^Missing archive ordinals: 2, 5;/);
			expect(result).toContain("[1] user: before\n[3] user: \n[4] user: after");
			expect(result).not.toContain("landmark new");
			expect(await invoke(expand, { message: 3 })).toContain("[3] user:");
			const missing = await invoke(createCtxExpandTool({ db, lineage: true }), {
				start: 2,
				end: 3,
			});
			expect(missing).toMatch(/^Missing archive ordinals: 2, 3;/);
		} finally {
			db.close();
		}
	});
	it("keeps history opt-in and replays valid blocks in stable body and tail slots", () => {
		const db = createTestDb();
		try {
			const block = (block_type: string, content: string) => ({
				block_type, content,
				content_sha256: createHash("sha256").update(content.trim()).digest("hex"),
			});
			const entries = [...branch, {
				type: "custom", customType: PI_CONTEXT_BLOCKS,
				data: { confirmed: true, entryId: "same", blocks: [
					block("post", "end"), block("notes", "one"), block("new-block", "one"),
					block("notes", " one "), block("not a tag", "bad"), block("notes", "two"),
					{ ...block("notes", "three"), content: "forged" },
					{ ...block("session-sync", "pending"), content: "forged" },
				] },
			}];
			const defaults = bindPiHost(policy);
			expect(defaults.historyBlockTypes).toEqual([]);
			expect(defaults.tailBlockTypes).toEqual([]);
			expect(() => bindPiHost({ ...policy, tailBlockTypes: ["bad>"] })).toThrow();
			expect(convertEntriesToRawMessages(entries)).toEqual(convertEntriesToRawMessages(branch));
			const host = bindPiHost({
				...policy, historyBlockTypes: ["notes"], tailBlockTypes: ["post", "session-sync"],
				sync: {
					mode: "multiple",
					offer: (confirmed = []) => confirmed.some(b => b.block_type === "session-sync")
						? undefined
						: { origin_host_session: "now", origin_user_row_id: 2, suffix: "\n\n<session-sync>fresh</session-sync>" },
				},
			});
			const page = convertEntriesToRawMessagePage(entries, 5, 1, 6, 5, host.historyBlockTypes);
			expect(page[0].ordinal).toBe(6);
			expect(page[0].parts).toEqual([{ type: "text", text: "landmark new\n\n<notes>one</notes>\n\n<notes>two</notes>" }]);
			const request = registerHostRequests(createFakePi().pi as never, db, host);
			function replay() {
				const messages = [userMessage([{ type: "text", text: "original" }])];
				request({} as never, {
					model: { provider: "test", id: "mock", contextWindow: 100000 },
					sessionManager: {
						getBranch: () => entries, getEntries: () => entries,
						getSessionId: () => "now", getLeafId: () => "same",
					},
				} as never).finish(messages, ["same"], 0, true, "hash");
				return messages[0].content;
			}
			const body = [
				{ type: "text", text: "original" },
				{ type: "text", text: "\n\n<notes>one</notes>\n\n<new-block>one</new-block>\n\n<notes>two</notes>" },
			];
			expect(replay()).toEqual([...body,
				{ type: "text", text: "\n\n<post>end</post>" },
				{ type: "text", text: "\n\n<session-sync>fresh</session-sync>" },
			]);
			entries.at(-1).data.blocks.push(block("session-sync", "saved"));
			expect(replay()).toEqual([...body,
				{ type: "text", text: "\n\n<post>end</post>\n\n<session-sync>saved</session-sync>" },
			]);
		} finally {
			db.close();
		}
	});
	it("projects verified receipt blocks and incrementally replaces the same indexed user", () => {
		const db = createTestDb();
		try {
			const entries = [...branch];
			const host = bindPiHost({ ...policy, historyBlockTypes: ["persona-memory", "notes"] });
			const raw = () => convertEntriesToRawMessages(entries, 0, host.historyBlockTypes)[0];
			indexSingleMessage(db, "now", raw());
			const { pi, handlers } = createFakePi();
			registerHostRequests(pi as never, db, host);
			const reconcile = () =>
				handlers.get("agent_end")(
					{},
					{
						sessionManager: {
							getBranch: () => entries,
							getSessionId: () => "now",
						},
					},
				);
			const blocks = ["persona-memory", "worldbook", "session-sync"].map(
				(block_type) => ({
					block_type,
					content: `unique-${block_type}`,
					content_sha256: createHash("sha256")
						.update(`unique-${block_type}`)
						.digest("hex"),
				}),
			);
			const receipt = {
				confirmed: false,
				entryId: "same",
				blocks: [...blocks, { ...blocks[0], content: "forged" }],
			};
			entries.push({
				type: "custom",
				customType: PI_CONTEXT_BLOCKS,
				data: receipt,
			});
			reconcile();
			expect(JSON.stringify(raw())).not.toContain("unique-");
			receipt.confirmed = true;
			reconcile();
			const rows = db
				.prepare(
					"select content from message_history_fts where session_id='now'",
				)
				.all();
			expect(rows).toHaveLength(1);
			expect(rows[0].content).toContain("unique-persona-memory");
			expect(rows[0].content).not.toMatch(/worldbook|session-sync|forged/);
			const version = raw().version;
			receipt.blocks[0] = { ...blocks[0], block_type: "notes" };
			reconcile();
			expect(raw().version).not.toBe(version);
			expect(db.prepare("select content from message_history_fts where session_id='now'").get().content)
				.toContain("<notes>unique-persona-memory</notes>");
			entries.pop();
			reconcile();
			expect(
				db
					.prepare(
						"select content from message_history_fts where session_id='now'",
					)
					.get().content,
			).not.toContain("unique-");
		} finally {
			db.close();
		}
	});
	it("skips empty turn modules and publishes only actual rendered tiers", () => {
		const modules = [
			{ enabled: false, hasCandidates: true, reserveTurnTokens: 100 },
			{ enabled: true, hasCandidates: false, reserveTurnTokens: 500 },
		];
		expect(reserveTurnTokens(modules)).toBe(0);
		expect(
			reserveTurnTokens([
				...modules,
				{ enabled: true, hasCandidates: true, reserveTurnTokens: 77 },
			]),
		).toBe(77);
		const rows = [1, 2, 3, 4, 5].map((n) => ({
			title: "memory",
			startMessage: n,
			endMessage: n,
			legacy: 0,
			p1: "one",
			p2: "two",
			p3: "three",
			p4: "four",
		}));
		const text = rows
			.map((row, i) => renderCompartmentAtTier(row, i + 1))
			.join("\n\n");
		expect(
			servedSummaries(
				[
					{
						role: "user",
						content: [
							{
								type: "text",
								text: `<session-history>\n${text}</session-history>`,
							},
						],
					},
				],
				rows,
			).map((s) => s.tier),
		).toEqual(["P1", "P2", "P3", "P4"]);
	});
	it("awaits both background owners until their publication finishes", async () => {
		let release: () => void;
		const pending = new Promise<void>((resolve) => {
			release = resolve;
		});
		const done = [];
		const undo = internals.setInFlightHistorianForTests("cut", pending);
		spawnPiRecompRun({
			sessionId: "cut",
			provider: { readMessages: () => [] },
			onStatusChange: () => {},
			work: () => pending,
		});
		try {
			const wait = Promise.all([
				awaitInFlightHistorians("cut").then(() => done.push("h")),
				awaitInFlightRecomps("cut").then(() => done.push("r")),
			]);
			await new Promise((r) => setTimeout(r, 0));
			expect(done).toEqual([]);
			release();
			await wait;
			expect(done.sort()).toEqual(["h", "r"]);
		} finally {
			undo();
		}
	});
	it("changes signatures per block and flags only bare replies", () => {
		const text = (text: string) => ({
			type: "text",
			text,
			textSignature: "signature",
		});
		const content = [text("  whitespace "), text("§3§ hi")];
		stripTagPrefixFromAssistantMessage({ role: "assistant", content });
		expect(content[0]).toEqual(text("  whitespace "));
		expect(content[1].textSignature).toBeUndefined();
		expect(
			isBareTagResponse({ role: "assistant", content: [text("§12§")] }),
		).toBeTrue();
		expect(
			isBareTagResponse({
				role: "assistant",
				content: [text("§12§"), { type: "toolCall" }],
			}),
		).toBeFalse();
	});
	it("binds retry rows and ends only after single-master commit", async () => {
		const origin = physicalUserOrigin(
			"now",
			[{ type: "custom" }, ...branch],
			"same",
		);
		expect(origin.origin_user_row_id).toBe(3);
		const sync = {
			mode: "single",
			offer: () => ({ ...origin, suffix: "<session-sync>news</session-sync>" }),
			turn: () => ({ ...origin, turn_id: "t" }),
			skipAutomatic: (id) => skips.push(id),
			publish: async (args) => {
				expect(args.turn_id).toBe("t");
				return results.shift();
			},
		};
		const skips = [],
			results = [
				{ ok: false, error: "over_limit" },
				undefined,
				{ ok: true, created: false },
			];
		const messages = [userMessage("same", 1)];
		applySessionSync(
			messages,
			"same",
			{ ...origin, origin_user_row_id: 2 },
			sync,
		);
		expect(JSON.stringify(messages)).not.toContain("news");
		applySessionSync(messages, "same", origin, sync);
		expect(JSON.stringify(messages)).toContain("news");
		let tool: import("@earendil-works/pi-coding-agent").ToolDefinition;
		registerSessionSync({ registerTool: (t) => (tool = t) }, sync);
		expect(tool.executionMode).toBe("sequential");
		const over = await tool.execute(
			"sync",
			{ items: Array(6).fill({ delta: "x" }) },
			undefined,
			undefined,
			ctx,
		);
		expect(over.details).toEqual({ ok: false, error: "over_limit" });
		expect(over.terminate).toBeUndefined();
		const call = () =>
			tool.execute(
				"sync",
				{ items: [{ delta: "fact" }] },
				undefined,
				undefined,
				ctx,
			);
		expect((await call()).terminate).toBeUndefined();
		expect((await call()).terminate).toBeUndefined();
		expect(skips).toEqual([]);
		expect((await call()).terminate).toBeTrue();
		expect(skips).toEqual(["t"]);
	});
});
