// Run against verify_bundle.py --keep-applied <root>, with the MC Node build in <root>/mc.
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
const root = resolve(process.argv[2]);
const cwd = mkdtempSync(join(root, "mc-test-"));
process.chdir(cwd);
for (const name of [
	"TEMP",
	"TMP",
	"XDG_DATA_HOME",
	"XDG_CONFIG_HOME",
	"MAGIC_CONTEXT_TEST_DATA_DIR",
	"MAGIC_CONTEXT_STORAGE_DIR",
	"PI_CODING_AGENT_DIR",
])
	process.env[name] = cwd;
process.env.HOME = process.env.USERPROFILE = mkdtempSync(join(cwd, "home-"));
globalThis.fetch = () => {
	throw Error("unexpected network");
};
const load = (p) => import(pathToFileURL(join(root, p)));
const {
	createAgentSession,
	DefaultResourceLoader,
	SessionManager,
	SettingsManager,
} = await load("node_modules/@earendil-works/pi-coding-agent/dist/index.js");
const { getCurrentSystemPrompt } = await load(
	"../node_modules/@earendil-works/pi-ai/dist/index.js",
);
const { createPiMagicContext, physicalUserOrigin, PI_CONTEXT_BLOCKS } =
	await load("mc/index.js");
const model = {
	id: "offline",
	name: "offline",
	provider: "offline",
	api: "offline",
	baseUrl: "",
	input: ["text"],
	contextWindow: 100000,
	maxTokens: 1024,
	reasoning: false,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
};
const tool = {
	name: "echo",
	label: "echo",
	description: "echo",
	parameters: { type: "object", properties: {} },
	execute: async () => ({
		content: [{ type: "text", text: "echo" }],
		details: {},
	}),
};
const errors = [],
	requests = [],
	evidence = [],
	outcomes = [];
let physical = model;
let revision = "A",
	refreshes = 0;
const options = {
	audience: "restricted",
	owner_reference_allowed: true,
	sync: { mode: "multiple" },
	rp_mode: false,
	headlessMaintenance: true,
	binding: () => ({
		model: physical,
		historian: {
			model: "test/historian",
			contextWindow: 100000,
			complete: async () => {
				throw Error("unexpected generation");
			},
		},
	}),
	frozen: {
		initial: () => ({ frozen: "A", retired: "old" }),
		refresh: () => {
			refreshes++;
			return { frozen: revision, retired: revision === "A" ? "old" : null };
		},
	},
	evidence: (value) => evidence.push(value),
};
async function open(manager, policy = options) {
	const settingsManager = SettingsManager.inMemory({
		defaultTools: ["echo"],
		retry: { enabled: false },
		compaction: { enabled: false },
	});
	const loader = new DefaultResourceLoader({
		cwd,
		agentDir: cwd,
		settingsManager,
		noExtensions: true,
		noSkills: true,
		noPromptTemplates: true,
		noThemes: true,
		extensionFactories: [
			(pi) => {
				pi.on("before_agent_start", (event) => {
					const opts = event.systemPromptOptions;
					opts.customPrompt = "base";
					opts.nativeSections = { environment: false };
					opts.sections.other = "keep";
				});
			},
			createPiMagicContext(policy),
		],
	});
	await loader.reload();
	const { session, extensionsResult } = await createAgentSession({
		cwd,
		agentDir: cwd,
		settingsManager,
		sessionManager: manager,
		model,
		resourceLoader: loader,
		customTools: [tool],
		modelRuntime: {
			getModel: () => model,
			getPhysicalModel: () => model,
			hasConfiguredAuth: () => true,
			streamSimple: (_, context) => {
				requests.push(structuredClone(context.messages));
				const stopReason = outcomes.shift() ?? "stop";
				const block =
					stopReason === "toolUse"
						? { type: "toolCall", name: "echo", id: "call", arguments: {} }
						: { type: "text", text: "answer" };
				const message = {
					role: "assistant",
					api: physical.api,
					provider: physical.provider,
					model: physical.id,
					content: [block],
					usage: {
						input: 1,
						output: 1,
						cacheRead: 0,
						cacheWrite: 0,
						totalTokens: 2,
						cost: { ...model.cost, total: 0 },
					},
					stopReason,
					timestamp: Date.now(),
				};
				return {
					async *[Symbol.asyncIterator]() {
						yield { type: "done", message };
					},
					result: async () => message,
				};
			},
		},
	});
	assert.deepEqual(extensionsResult.errors, []);
	await session.bindExtensions({ onError: (e) => errors.push(e) });
	session.agent.admitSteeringMessage = () => false;
	return session;
}
async function ask(session, ...replies) {
	outcomes.push(...replies);
	const start = requests.length;
	await session.prompt("test", { expandPromptTemplates: false });
	assert.deepEqual(errors, []);
	assert.equal(session.agent.state.errorMessage, undefined);
	assert.equal(requests.length - start, replies.length || 1);
	return requests.slice(start);
}
const path = join(cwd, "cortexkit/magic-context/context.db");
const incognito = await open(SessionManager.inMemory(cwd), { incognito: true });
await ask(incognito);
assert(!existsSync(path));
assert(!incognito.getAllTools().some((tool) => tool.name.startsWith("ctx_")));
const manager = SessionManager.create(cwd, cwd);
const session = await open(manager);
const snapshots = () =>
	manager.getBranch().filter((e) => e.customType === "mc.frozen-sections.v1");
requests.length = 0;
const [a] = await ask(session);
assert.equal(a[0].sections.frozen, "<frozen>\nA\n</frozen>");
assert.equal(snapshots().length, 1);
assert.equal(snapshots()[0].data.systemSha256, evidence[0].systemSha256);
assert.equal(refreshes, 1);
assert.equal(evidence[0].reserveTurnTokens, 0);
const tools = session.getAllTools().map((t) => t.name);
assert(!tools.includes("ctx_sync"));
assert(!tools.includes("ctx_memory") && !tools.includes("ctx_note"));
const db = new DatabaseSync(path, { readOnly: false });
const id = manager.getSessionId();
function check(messages, letter) {
	const system = getCurrentSystemPrompt(messages);
	assert.equal(messages[0].sections.frozen, `<frozen>\n${letter}\n</frozen>`);
	assert.equal(messages[0].sections.other, "<other>\nkeep\n</other>");
	const meta = db
		.prepare(
			"select system_prompt_hash,cached_m0_system_hash,system_prompt_tokens from session_meta where session_id=?",
		)
		.get(id);
	const md5 = createHash("md5").update(system).digest("hex");
	assert.equal(meta.system_prompt_hash, md5);
	assert.equal(meta.cached_m0_system_hash, md5);
	assert(meta.system_prompt_tokens > 0);
	assert.equal(
		evidence[requests.indexOf(messages)].systemSha256,
		createHash("sha256").update(system).digest("hex"),
	);
}
check(a, "A");
const input = manager
	.getBranch()
	.find((entry) => entry.type === "message" && entry.message.role === "user");
const origin = physicalUserOrigin(id, manager.getEntries(), input.id);
assert.equal(
	JSON.parse(
		readFileSync(manager.getSessionFile(), "utf8").split("\n")[
			origin.origin_user_row_id - 1
		],
	).id,
	input.id,
);
const blocks = ["persona-memory", "worldbook", "session-sync"].map(
	(block_type) => ({
		block_type,
		content: `confirmed-${block_type}`,
		content_sha256: createHash("sha256")
			.update(`confirmed-${block_type}`)
			.digest("hex"),
	}),
);
manager.appendCustomEntry(PI_CONTEXT_BLOCKS, {
	confirmed: true,
	entryId: input.id,
	blocks,
});
const force = () =>
	db
		.prepare(
			"update session_meta set cached_m0_system_hash='stale' where session_id=?",
		)
		.run(id);
revision = "B";
force();
const [first, second] = await ask(session, "toolUse", "stop");
check(first, "B");
check(second, "B");
for (const block of blocks)
	assert(JSON.stringify(first).includes(block.content));
const indexed = db
	.prepare(
		"select content from message_history_fts where session_id=? and message_id=?",
	)
	.get(id, input.id);
assert(indexed.content.includes("confirmed-persona-memory"));
assert(
	!indexed.content.includes("worldbook") &&
		!indexed.content.includes("session-sync"),
);
assert.equal(second.at(-1).role, "toolResult");
assert.equal(first[0].sections.retired, undefined);
assert.equal(snapshots().length, 2);
assert.equal(refreshes, 2);
const [next] = await ask(session);
check(next, "B");
assert.equal(refreshes, 2);
const file = manager.getSessionFile();
await session.dispose();
const restored = SessionManager.open(file);
const cold = await open(restored);
const [reopened] = await ask(cold);
check(reopened, "B");
for (const [candidate, reason] of [["C", "error"], ["D", "aborted"]]) {
	revision = candidate;
	const before = refreshes;
	force();
	const [failed] = await ask(cold, reason);
	assert.equal(failed[0].sections.frozen, `<frozen>\n${candidate}\n</frozen>`);
	assert.equal(refreshes, before + 1);
	const [ordinary] = await ask(cold);
	check(ordinary, "B");
	assert.equal(refreshes, before + 1);
	assert.equal(
		restored.getBranch().filter((e) => e.customType === "mc.frozen-sections.v1").length,
		2,
	);
}
const beforeNavigation = refreshes;
assert.equal((await cold.navigateTree(snapshots()[0].id)).cancelled, false);
restored.appendCustomEntry("branch-anchor", {});
const [old] = await ask(cold);
check(old, "A");
assert.equal(refreshes, beforeNavigation);
const state = () => db.prepare("select count(*) n from session_meta").get().n;
physical = { ...model, id: "backup", contextWindow: 81400 };
const [fallback] = await ask(cold);
assert.equal(evidence.at(-1).model, "offline/backup");
assert.equal(evidence.at(-1).contextWindow, 81400);
// A real model change still materializes the latest revision.
check(fallback, "D");
assert.equal(refreshes, beforeNavigation + 1);
const n = state();
await ask(incognito);
assert.equal(state(), n);
await incognito.dispose();
const home = await open(SessionManager.inMemory(cwd), {
	...options,
	audience: "verified_home",
	headlessMaintenance: false,
	frozen: undefined,
	evidence: undefined,
	sync: { mode: "single", turn: () => undefined },
});
const homeTools = home.getAllTools().map((t) => t.name);
assert(homeTools.includes("ctx_sync"));
assert(homeTools.includes("ctx_memory") && homeTools.includes("ctx_note"));
assert(
	!cold.getAllTools().some((t) => ["ctx_memory", "ctx_note"].includes(t.name)),
);
await Promise.all([home.prompt("home"), cold.prompt("restricted")]);
assert.deepEqual(errors, []);
assert.equal(state(), n + 1);
await home.dispose();
await cold.dispose();
// No binding during installation, no before_agent_start to seed reference files.
let active = false;
const summaries = [];
const reopenedForWrapup = await open(SessionManager.open(file), {
	...options,
	binding() {
		assert(active, "binding requested before session activation");
		return {
			model,
			historian: {
				model: "playground/historian",
				contextWindow: 128000,
				fallbackModels: ["playground/backup"],
				contextWindows: { "playground/backup": 100000 },
				async complete(request) {
					summaries.push(request);
					const [, start, end] = [
						...request.userMessage.matchAll(/Messages (\d+)-(\d+):/g),
					].at(-1);
					return {
						ok: true,
						assistantText: `<compartment start="${start}" end="${end}" title="cold"><p1>Offline wrapup.</p1></compartment>`,
						durationMs: 1,
					};
				},
			},
		};
	},
	references: () => ({ session_context: "fresh-cold-reference" }),
});
active = true;
await reopenedForWrapup.prompt("/ctx-wrapup 1");
assert.deepEqual(errors, []);
assert.ok(summaries.length > 0);
assert.equal(summaries[0].model, "playground/historian");
assert.match(summaries[0].userMessage, /fresh-cold-reference/);
assert.equal(reopenedForWrapup.sessionManager.getBranch().at(-1).data.level, "success");
await reopenedForWrapup.dispose();
db.close();
console.log(
	"G1/MC OK: A -> B, tool hop, error/abort recovery, old branch, model switch, cold wrapup",
);
