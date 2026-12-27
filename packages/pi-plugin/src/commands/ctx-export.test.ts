import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	appendFile,
	mkdir,
	readdir,
	readFile,
	writeFile,
} from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
	ExtensionAPI,
	ExtensionCommandContext,
} from "@earendil-works/pi-coding-agent";
import { runMigrations } from "@magic-context/core/features/magic-context/migrations";
import type { ContextDatabase } from "@magic-context/core/features/magic-context/storage";
import {
	initializeDatabase,
	resolveDatabasePath,
} from "@magic-context/core/features/magic-context/storage-db";
import { recordHistorianRun } from "@magic-context/core/features/magic-context/storage-historian-runs";
import { recordSubagentInvocation } from "@magic-context/core/features/magic-context/storage-subagent-invocations";
import { Database } from "@magic-context/core/shared/sqlite";
import { createTestTempDir } from "@magic-context/core/shared/test-temp-dir";
import { registerCtxExportCommand } from "./ctx-export";
import * as historianExport from "./historian-export";
import {
	createHistorianExportDirectory,
	formatExportTimestamp,
	formatHistorianMarkdown,
	type HistorianExportSession,
	type HistorianExportV1,
	readHistorianExportSnapshot,
	readLatestSessionName,
	writeHistorianExportFiles,
} from "./historian-export";
import { registerCtxStatusLifecycleSignal } from "./pi-command-utils";

const databases: ContextDatabase[] = [];
const date = new Date("2026-10-17T10:11:12.345Z");
const session = (
	cwd = temp(),
	id = "session-one",
	name: string | null = "示例会话",
): HistorianExportSession => ({ id, name, cwd, harness: "pi" });
function temp(): string {
	return createTestTempDir("mc-historian-export-").dir;
}
function createDb(filename = ":memory:"): ContextDatabase {
	const db = new Database(filename);
	databases.push(db);
	initializeDatabase(db);
	runMigrations(db);
	return db;
}
function compartment(
	db: ContextDatabase,
	sequence: number,
	opts: {
		id?: string;
		harness?: string;
		title?: string;
		content?: string;
		p1?: string | null;
		legacy?: number;
	} = {},
): void {
	db.prepare(`INSERT INTO compartments
		(session_id, harness, sequence, start_message, end_message, title, content, p1, p2, p3, p4, importance, episode_type, legacy, rebase_status, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
		opts.id ?? "session-one",
		opts.harness ?? "pi",
		sequence,
		sequence * 10,
		sequence * 10 + 9,
		opts.title ?? `摘要 ${sequence}`,
		opts.content ?? "flat content",
		opts.p1 === undefined ? "完整 P1" : opts.p1,
		"短 P2",
		"短 P3",
		"短 P4",
		5,
		"general",
		opts.legacy ?? 0,
		"unresolved",
		sequence,
	);
}
function invocation(
	db: ContextDatabase,
	opts: {
		id?: string;
		harness?: "pi" | "opencode";
		role?: "historian" | "historian_editor" | "recomp" | "dreamer";
		start?: number;
		error?: string | null;
		task?: string | null;
	} = {},
): number {
	return recordSubagentInvocation(db, {
		sessionId: opts.id ?? "session-one",
		harness: opts.harness ?? "pi",
		subagent: opts.role ?? "historian",
		task: opts.task ?? null,
		providerId: "mock-provider",
		modelId: "mock-model",
		startedAt: opts.start ?? 10,
		endedAt: 20,
		status: "failed",
		inputTokens: 123,
		outputTokens: 45,
		cacheReadTokens: 67,
		cacheWriteTokens: 89,
		error: opts.error ?? null,
		parentInvocationId: null,
	});
}
function run(
	db: ContextDatabase,
	id = "session-one",
	harness = "pi",
	kind: "incremental" | "upgrade" | "recomp" = "incremental",
): number {
	const result = recordHistorianRun(db, {
		sessionId: id,
		harness,
		runKind: kind,
		status: "failed",
		failureReason: "fixture coverage failure",
		factsByCategory: { CUSTOM: 2 },
		factsPromoted: 3,
		eventsPublished: 4,
	});
	expect(result).not.toBeNull();
	return result as number;
}
interface Receipt {
	title: string;
	text: string;
	level?: string;
	details?: unknown;
}
function command(
	db: ContextDatabase,
	meta: HistorianExportSession,
	file?: string,
	host?: Parameters<typeof registerCtxExportCommand>[1]["host"],
) {
	let handler!: (args: string, ctx: ExtensionCommandContext) => Promise<void>;
	const entries: Receipt[] = [];
	const notifications: string[] = [];
	const forbidden = () => {
		throw new Error("export must not call a model or read transcript context");
	};
	const pi = {
		registerCommand(name: string, definition: { handler: typeof handler }) {
			expect(name).toBe("ctx-export");
			handler = definition.handler;
		},
		appendEntry(type: string, data: Receipt) {
			expect(type).toBe("ctx-status");
			entries.push(data);
		},
		sendMessage: forbidden,
		sendUserMessage: forbidden,
	} as unknown as ExtensionAPI;
	const ctx = {
		cwd: meta.cwd,
		mode: "rpc",
		hasUI: false,
		ui: {
			notify(text: string) {
				notifications.push(text);
			},
		},
		sessionManager: {
			getSessionId: () => meta.id,
			getSessionName: () => meta.name ?? undefined,
			getSessionFile: () => file,
			getBranch: forbidden,
			getEntries: forbidden,
		},
		get modelRegistry() {
			return forbidden();
		},
		get model() {
			return forbidden();
		},
	} as unknown as ExtensionCommandContext;
	registerCtxExportCommand(pi, { db, host });
	return {
		pi,
		ctx,
		entries,
		notifications,
		call: (args = "") => handler(args, ctx),
	};
}
async function exportedFiles(cwd: string): Promise<string[]> {
	const paths: string[] = [];
	for (const entry of await readdir(join(cwd, ".pi", "historian"), {
		withFileTypes: true,
		recursive: true,
	})) {
		if (entry.isFile() && entry.name === "history.json")
			paths.push(join(entry.parentPath, entry.name));
	}
	return paths;
}
afterEach(() => {
	while (databases.length) databases.pop()?.close();
});

describe("Historian export snapshot", () => {
	it("keeps every current row, diagnostics, nulls and all category keys without mixing sessions or harnesses", () => {
		const db = createDb();
		compartment(db, 2);
		compartment(db, 1, { p1: null, legacy: 1 });
		compartment(db, 99, { harness: "opencode", content: "OTHER HARNESS" });
		compartment(db, 1, { id: "session-two", content: "OTHER SESSION" });
		const first = invocation(db, {
			error: "fixture model error",
			task: "fixture producer task",
		});
		invocation(db, { role: "historian_editor", start: 11 });
		invocation(db, { role: "recomp", start: 12 });
		invocation(db, { role: "dreamer" });
		invocation(db, { harness: "opencode" });
		invocation(db, { id: "session-two" });
		db.prepare(
			"UPDATE subagent_invocations SET ended_at = NULL WHERE id = ?",
		).run(first);
		run(db);
		run(db, "session-one", "pi", "upgrade");
		run(db, "session-one", "pi", "recomp");
		run(db, "session-one", "opencode");
		run(db, "session-two");
		const before = db.prepare("SELECT total_changes() AS n").get();
		const snapshot = readHistorianExportSnapshot(db, session(), date);
		expect(db.prepare("SELECT total_changes() AS n").get()).toEqual(before);
		expect(snapshot.counts).toEqual({
			compartments: 2,
			historianRuns: 3,
			invocations: 3,
		});
		expect(snapshot.compartments.map((c) => c.sequence)).toEqual([1, 2]);
		expect(snapshot.compartments[0]).toMatchObject({
			p1: null,
			legacy: 1,
			rebaseStatus: "unresolved",
		});
		expect(snapshot.invocations[0]).toMatchObject({
			error: "fixture model error",
			task: "fixture producer task",
			endedAt: null,
			parentInvocationId: null,
			inputTokens: 123,
			cacheReadTokens: 67,
		});
		expect(snapshot.historianRuns[0]).toMatchObject({
			subagentInvocationId: null,
			failureReason: "fixture coverage failure",
			factsByCategory: { CUSTOM: 2, facts_promoted: 3, events_published: 4 },
		});
		expect(snapshot.historianRuns.map((r) => r.runKind)).toEqual([
			"incremental",
			"upgrade",
			"recomp",
		]);
		expect(snapshot.scope.diagnosticTextIncluded).toBe(true);
		expect(JSON.stringify(snapshot)).not.toContain("OTHER HARNESS");
		expect(JSON.stringify(snapshot)).not.toContain("OTHER SESSION");
	});

	it("does not inherit the 5000-row invocation list limit", () => {
		const db = createDb();
		db.transaction(() => {
			for (let i = 0; i < 5001; i++) invocation(db, { start: i });
		})();
		const snapshot = readHistorianExportSnapshot(db, session(), date);
		expect(snapshot.invocations).toHaveLength(5001);
		expect(snapshot.invocations[0].startedAt).toBe(0);
		expect(snapshot.invocations.at(-1)?.startedAt).toBe(5000);
	});

	it("uses one deferred snapshot while another connection commits between the SELECTs", () => {
		const filename = join(temp(), "snapshot.db");
		const db = createDb(filename);
		db.exec("PRAGMA journal_mode=WAL");
		compartment(db, 1);
		const writer = new Database(filename);
		databases.push(writer);
		const prepare = db.prepare.bind(db);
		let published = false;
		const patched = spyOn(db, "prepare").mockImplementation(((sql: string) => {
			if (!published && sql.includes("FROM historian_runs")) {
				published = true;
				writer.transaction(() => {
					run(writer);
					invocation(writer);
				})();
			}
			return prepare(sql);
		}) as typeof db.prepare);
		try {
			expect(readHistorianExportSnapshot(db, session(), date).counts).toEqual({
				compartments: 1,
				historianRuns: 0,
				invocations: 0,
			});
		} finally {
			patched.mockRestore();
		}
		expect(published).toBe(true);
		expect(readHistorianExportSnapshot(db, session(), date).counts).toEqual({
			compartments: 1,
			historianRuns: 1,
			invocations: 1,
		});
	});

	it("reports malformed category JSON rather than returning an empty history", () => {
		const db = createDb();
		run(db);
		db.prepare(
			"UPDATE historian_runs SET facts_by_category_json = '{broken'",
		).run();
		expect(() => readHistorianExportSnapshot(db, session(), date)).toThrow();
	});
});

describe("Historian export reading format and files", () => {
	it("writes headings and full original bodies only, preserving existing notes and code", () => {
		const db = createDb();
		const body =
			"> 导出于原始摘要中的日期\n\n- 原始列表\n\n```ts\nconst x = 1;\n```";
		compartment(db, 1, {
			title: "完整摘要",
			content: "DO NOT USE FLAT MIRROR",
			p1: body,
		});
		compartment(db, 2, {
			title: "存量摘要",
			content: "legacy body",
			p1: "DO NOT USE LEGACY P1",
			legacy: 1,
		});
		compartment(db, 3, { title: "", content: "", p1: "" });
		db.prepare(
			"UPDATE compartments SET p2 = '', p3 = '', p4 = '' WHERE session_id = ? AND sequence = 3",
		).run("session-one");
		const snapshot = readHistorianExportSnapshot(db, session(), date);
		expect(snapshot.compartments).toHaveLength(3);
		expect(formatHistorianMarkdown(snapshot)).toBe(
			`# 示例会话\n\n## 完整摘要\n\n${body}\n\n## 存量摘要\n\nlegacy body\n`,
		);
	});

	it("represents empty history with just the session title and no notice", () => {
		const snapshot = readHistorianExportSnapshot(
			createDb(),
			session(temp(), "empty", null),
			date,
		);
		expect(formatHistorianMarkdown(snapshot)).toBe("# 未命名\n");
		expect(snapshot.counts).toEqual({
			compartments: 0,
			historianRuns: 0,
			invocations: 0,
		});
	});

	it("escapes heading syntax without changing summary body", () => {
		const db = createDb();
		compartment(db, 1, {
			title: "[标题]\n# **另一行**",
			p1: "# 原有正文标题\n\n> 原有说明",
		});
		const text = formatHistorianMarkdown(
			readHistorianExportSnapshot(
				db,
				session(temp(), "session-one", "A * B"),
				date,
			),
		);
		expect(text).toStartWith(
			"# A \\* B\n\n## \\[标题\\] \\# \\*\\*另一行\\*\\*\n\n",
		);
		expect(text).toContain("# 原有正文标题\n\n> 原有说明");
	});

	it("creates two UTF-8 files in a new portable directory, without overwriting on collision", async () => {
		const meta = session(temp(), "unique-id", "中文/a:b. ");
		const snapshot = readHistorianExportSnapshot(createDb(), meta, date);
		const dir = await createHistorianExportDirectory(snapshot);
		expect(basename(dirname(dir))).toBe("中文_a_b_unique-id");
		expect(basename(dir)).toBe(formatExportTimestamp(date));
		await writeHistorianExportFiles(dir, snapshot);
		expect((await readdir(dir)).sort()).toEqual(["history.json", "history.md"]);
		expect(
			JSON.parse(await readFile(join(dir, "history.json"), "utf8")),
		).toEqual(snapshot);
		expect(await readFile(join(dir, "history.md"), "utf8")).toBe(
			"# 中文/a:b. \n",
		);
		await expect(
			createHistorianExportDirectory(snapshot),
		).rejects.toMatchObject({ code: "EEXIST" });
		expect(
			JSON.parse(await readFile(join(dir, "history.json"), "utf8")),
		).toEqual(snapshot);
		expect((await readdir(meta.cwd)).sort()).toEqual([".pi"]);
	});

	it("converts actual Windows filename boundaries without shortening names", async () => {
		for (const [name, component] of [
			["CON.txt", "_CON.txt_session-one"],
			["...", "未命名_session-one"],
			["a\u0007b", "a_b_session-one"],
		]) {
			const snapshot = readHistorianExportSnapshot(
				createDb(),
				session(temp(), "session-one", name),
				date,
			);
			const dir = await createHistorianExportDirectory(snapshot);
			expect(basename(dirname(dir))).toBe(component);
			expect(snapshot.session.name).toBe(name);
		}
	});

	it("leaves the first file in place and rejects when the second write fails", async () => {
		const snapshot = readHistorianExportSnapshot(createDb(), session(), date);
		const dir = await createHistorianExportDirectory(snapshot);
		await mkdir(join(dir, "history.md"));
		await expect(writeHistorianExportFiles(dir, snapshot)).rejects.toThrow();
		expect(
			JSON.parse(await readFile(join(dir, "history.json"), "utf8")),
		).toEqual(snapshot);
	});
});

describe("current session name metadata", () => {
	it("reads the latest independently written name, including an unterminated final line, without modifying the file", async () => {
		const file = join(temp(), "current.jsonl");
		const text = [
			JSON.stringify({ type: "session", id: "session-one", cwd: "/synthetic" }),
			JSON.stringify({ type: "session_info", name: "old title" }),
			JSON.stringify({
				type: "message",
				message: { role: "user", content: "TRANSCRIPT MUST NOT BE EXPORTED" },
			}),
			JSON.stringify({ type: "session_info", name: "侧栏新名称" }),
		].join("\r\n");
		await writeFile(file, text);
		expect(await readLatestSessionName(file, "stale runtime title")).toBe(
			"侧栏新名称",
		);
		expect(await readFile(file, "utf8")).toBe(text);
		await appendFile(file, '\n{"type":"session_info","name":"   "}\n');
		expect(
			await readLatestSessionName(file, "stale runtime title"),
		).toBeUndefined();
	});

	it("uses memory only for in-memory or uncreated sessions, not as an I/O error fallback", async () => {
		expect(await readLatestSessionName(undefined, "memory name")).toBe(
			"memory name",
		);
		expect(
			await readLatestSessionName(
				join(temp(), "not-created.jsonl"),
				"memory name",
			),
		).toBe("memory name");
		await expect(
			readLatestSessionName(temp(), "must not hide error"),
		).rejects.toThrow();
		const file = join(temp(), "unnamed.jsonl");
		await writeFile(file, '{"type":"session","id":"fixture"}\n');
		expect(await readLatestSessionName(file, "stale name")).toBeUndefined();
	});
});

describe("/ctx-export command", () => {
	it("routes strict tiers and real comparison snapshots separately; no fabricated comparison", async () => {
		const db = createDb();
		const meta = session();
		compartment(db, 1);
		db.exec("UPDATE compartments SET rebase_status='ok'; INSERT OR REPLACE INTO context_store_meta(key,value) VALUES('store_uuid','own-store')");
		const calls: string[][] = [];
		const files: string[][] = [];
		const cmd = command(db, meta, undefined, {
			comparisonDocuments: async (layer: string, uuid: string) => {
				calls.push([layer, uuid]);
				return layer === "p2" ? [["main", "当时的 P2"]] : [];
			},
		} as never);
		Object.assign(cmd.ctx, { exportDocument: async (...pair: string[]) => files.push(pair) });
		for (const args of ["P2", "p1 p2", "compare p2", "p3 extra"]) await cmd.call(args);
		expect(files).toHaveLength(0);
		await cmd.call("p2 compare");
		await cmd.call("compare");
		expect(calls).toEqual([["p2", "own-store"], ["p1", "own-store"]]);
		expect(files).toEqual([["ctx-export-p2-compare-1.md", "当时的 P2"]]);
		await cmd.call("p3");
		expect(files[1][1]).toContain("短 P3");
		expect(files[1][1]).not.toContain("完整 P1");
		expect(await readdir(meta.cwd)).toEqual([]);
		const web = command(db, meta, undefined, {} as never);
		await web.call("p4");
		expect(web.entries[0].text).toContain(".pi/historian/");
		expect(web.entries[0].text).not.toContain(meta.cwd);
	});
	it("exports the calling session under the latest file name and keeps all output model-invisible", async () => {
		const db = createDb();
		compartment(db, 1, { p1: "PRIVATE SUMMARY" });
		run(db);
		const meta = session();
		const source = join(meta.cwd, "current.jsonl");
		await writeFile(
			source,
			'{"type":"session_info","name":"最新名称"}\n{"type":"message","message":{"role":"user","content":"RAW TRANSCRIPT"}}\n',
		);
		const cmd = command(db, meta, source);
		const blocked = spyOn(globalThis, "fetch").mockImplementation(() => {
			throw new Error("network forbidden");
		});
		try {
			await cmd.call();
			expect(blocked).not.toHaveBeenCalled();
		} finally {
			blocked.mockRestore();
		}
		const files = await exportedFiles(meta.cwd);
		expect(files).toHaveLength(1);
		expect(files[0]).toContain(`最新名称_${meta.id}`);
		const data = JSON.parse(
			await readFile(files[0], "utf8"),
		) as HistorianExportV1;
		expect(data.session.name).toBe("最新名称");
		expect(data.compartments[0].p1).toBe("PRIVATE SUMMARY");
		expect(JSON.stringify(data)).not.toContain("RAW TRANSCRIPT");
		expect(cmd.entries).toHaveLength(1);
		expect(cmd.entries[0].level).toBe("success");
		expect(cmd.entries[0].text).not.toContain("PRIVATE SUMMARY");
		expect(cmd.entries[0].text).not.toContain("fixture coverage failure");
		expect(cmd.entries[0].details).toBeUndefined();
		expect(cmd.notifications).toEqual([cmd.entries[0].text]);
	});

	it("exports failed attempts without summaries from the supplied bank, not a populated default lookalike", async () => {
		const { dbDir, dbPath } = resolveDatabasePath();
		expect(resolve(dbDir)).toBe(
			resolve(
				process.env.MAGIC_CONTEXT_TEST_DATA_DIR as string,
				"cortexkit",
				"magic-context",
			),
		);
		await mkdir(dbDir, { recursive: true });
		const decoy = createDb(dbPath);
		compartment(decoy, 1, { p1: "DECOY DEFAULT DATABASE" });
		const decoyChanges = decoy.prepare("SELECT total_changes() AS n").get();
		const db = createDb();
		run(db);
		const meta = session();
		const cmd = command(db, meta);
		await cmd.call();
		const [file] = await exportedFiles(meta.cwd);
		const text = await readFile(file, "utf8");
		const data = JSON.parse(text) as HistorianExportV1;
		expect(data.counts).toEqual({
			compartments: 0,
			historianRuns: 1,
			invocations: 0,
		});
		expect(data.historianRuns[0].failureReason).toBe(
			"fixture coverage failure",
		);
		expect(text).not.toContain("DECOY DEFAULT DATABASE");
		expect(await readFile(join(dirname(file), "history.md"), "utf8")).toBe(
			"# 示例会话\n",
		);
		expect(decoy.prepare("SELECT total_changes() AS n").get()).toEqual(
			decoyChanges,
		);
		expect(cmd.entries[0].level).toBe("success");
	});

	it("does no export work for nonempty arguments", async () => {
		const db = createDb();
		const meta = session();
		const cmd = command(db, meta);
		await cmd.call("--out elsewhere");
		expect(cmd.entries[0].text).toBe("Usage: /ctx-export");
		expect(await readdir(meta.cwd)).toEqual([]);
	});

	it("never rebinds another same-cwd session into the first export", async () => {
		const db = createDb();
		const cwd = temp();
		compartment(db, 1, { p1: "first" });
		compartment(db, 1, { id: "session-two", p1: "second" });
		await Promise.all([
			command(db, session(cwd)).call(),
			command(db, session(cwd, "session-two")).call(),
		]);
		const exported = await Promise.all(
			(await exportedFiles(cwd)).map(
				async (file) =>
					JSON.parse(await readFile(file, "utf8")) as HistorianExportV1,
			),
		);
		expect(exported).toHaveLength(2);
		for (const data of exported)
			expect(data.compartments[0].p1).toBe(
				data.session.id === "session-one" ? "first" : "second",
			);
	});

	it("reports the second-file failure instead of a success receipt", async () => {
		const meta = session();
		const cmd = command(createDb(), meta);
		const original = historianExport.writeHistorianExportFiles;
		const writer = spyOn(
			historianExport,
			"writeHistorianExportFiles",
		).mockImplementation(async (dir, snapshot) => {
			await mkdir(join(dir, "history.md"));
			await original(dir, snapshot);
		});
		try {
			await cmd.call();
		} finally {
			writer.mockRestore();
		}
		expect(cmd.entries).toHaveLength(1);
		expect(cmd.entries[0].level).toBe("error");
		expect(cmd.entries[0].text).toContain("Partial files may remain");
		expect(await exportedFiles(meta.cwd)).toHaveLength(1);
	});

	it("reports a query error without creating an empty success export", async () => {
		const db = createDb();
		run(db);
		db.prepare(
			"UPDATE historian_runs SET facts_by_category_json = 'broken'",
		).run();
		const meta = session();
		const cmd = command(db, meta);
		await cmd.call();
		expect(cmd.entries[0].level).toBe("error");
		expect(await readdir(meta.cwd)).toEqual([]);
	});

	it("does not send a late receipt or re-read live context after shutdown", async () => {
		const db = createDb();
		const meta = session();
		const cmd = command(db, meta);
		const lifecycle = new AbortController();
		registerCtxStatusLifecycleSignal(cmd.pi, lifecycle.signal);
		const pending = cmd.call();
		lifecycle.abort();
		Object.defineProperty(cmd.ctx, "cwd", {
			get() {
				throw new Error("late cwd access");
			},
		});
		await pending;
		expect(cmd.entries).toEqual([]);
		expect(cmd.notifications).toEqual([]);
		expect(await exportedFiles(meta.cwd)).toHaveLength(1);
	});

	it("runs the same source exporter with native Node SQLite without bundling or calling a provider", async () => {
		const root = temp();
		const file = join(root, "node.db");
		const db = createDb(file);
		compartment(db, 1, { p1: "native node summary" });
		run(db);
		db.close();
		databases.splice(databases.indexOf(db), 1);
		const helper = pathToFileURL(
			fileURLToPath(new URL("./historian-export.ts", import.meta.url)),
		).href;
		const sqlite = pathToFileURL(
			fileURLToPath(
				new URL("../../../plugin/src/shared/sqlite.ts", import.meta.url),
			),
		).href;
		const nameFile = join(root, "node-name.jsonl");
		await writeFile(nameFile, '{"type":"session_info","name":"Node example"}');
		const script = join(root, "node-check.mjs");
		await writeFile(
			script,
			`globalThis.fetch = () => { throw new Error("network forbidden"); };\nconst helper = await import(${JSON.stringify(helper)});\nconst { Database } = await import(${JSON.stringify(sqlite)});\nconst db = new Database(${JSON.stringify(file)}, { readonly: true });\ntry {\n const name = await helper.readLatestSessionName(${JSON.stringify(nameFile)}, "stale runtime name");\n const snapshot = helper.readHistorianExportSnapshot(db, { ...${JSON.stringify(session(root, "session-one", "stale runtime name"))}, name: name ?? null }, new Date(${JSON.stringify(date.toISOString())}));\n const out = await helper.createHistorianExportDirectory(snapshot);\n await helper.writeHistorianExportFiles(out, snapshot);\n console.log(JSON.stringify({counts:snapshot.counts,out}));\n} finally { db.close(); }\n`,
		);
		const result = spawnSync("node", ["--experimental-strip-types", script], {
			encoding: "utf8",
			cwd: root,
		});
		expect(result.status, result.stderr).toBe(0);
		const report = JSON.parse(result.stdout.trim()) as {
			counts: HistorianExportV1["counts"];
			out: string;
		};
		expect(report.counts).toEqual({
			compartments: 1,
			historianRuns: 1,
			invocations: 0,
		});
		expect(await readFile(join(report.out, "history.md"), "utf8")).toBe(
			"# Node example\n\n## 摘要 1\n\nnative node summary\n",
		);
	});
});
