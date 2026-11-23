import { describe, expect, it } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	clearSession,
	getPendingOps,
	openDatabase,
	queuePendingOp,
	setPendingPiCompactionMarkerState,
} from "@magic-context/core/features/magic-context/storage";
import { createTestTempDir } from "@magic-context/core/shared/test-temp-dir";
import {
	clearContextHandlerSession,
	__test as contextInternals,
} from "./context-handler";
import magicContext, { __test as factoryInternals } from "./index";
import { recoveryFixture } from "./pending-recovery-fixture.test";
import { fakeContext as baseContext } from "./test-utils.test";

function fakeContext(...args: Parameters<typeof baseContext>) {
	return {
		...baseContext(...args),
		hasUI: false,
		ui: { setStatus: () => {}, notify: () => {} },
	};
}

type Hook = (event: unknown, ctx: unknown) => unknown;
function host(failRegistration = false) {
	const hooks = new Map<string, Hook[]>();
	const tools: string[] = [];
	const api = {
		events: { on: () => () => {}, emit: () => {} },
		on: (name: string, handler: Hook) => {
			const list = hooks.get(name) ?? [];
			list.push(handler);
			hooks.set(name, list);
			return () => {
				const i = list.indexOf(handler);
				if (i >= 0) list.splice(i, 1);
			};
		},
		registerTool: (tool: { name: string }) => {
			if (failRegistration) throw new Error("synthetic registration failure");
			tools.push(tool.name);
		},
		registerCommand: () => {},
		registerFlag: () => {},
		registerEntryRenderer: () => {},
		getActiveTools: () => [],
		setActiveTools: () => {},
		appendEntry: () => {},
		sendMessage: () => {
			throw new Error("unexpected automatic message");
		},
		sendUserMessage: () => {
			throw new Error("unexpected automatic prompt");
		},
	} as unknown as ExtensionAPI;
	return {
		api,
		tools,
		async emit(name: string, event: unknown, ctx: unknown) {
			for (const hook of hooks.get(name) ?? []) await hook(event, ctx);
		},
	};
}

function isolateConfig() {
	const temp = createTestTempDir("magic-context-pi-index-test-", "d2-");
	const previous = process.env.XDG_CONFIG_HOME;
	process.env.XDG_CONFIG_HOME = temp.dir;
	const dir = join(temp.dir, "cortexkit");
	mkdirSync(dir, { recursive: true });
	const config = join(dir, "magic-context.jsonc");
	function write(enabled = true) {
		writeFileSync(
			config,
			JSON.stringify({
				enabled,
				historian: { disable: true },
				dreamer: { disable: true },
				memory: { enabled: false },
				auto_search: { enabled: false },
			}),
		);
	}
	write();
	// Explicitly suppress unrelated startup backfills, not the extension or its
	// context path. All Sessions/DB/config are synthetic and run under isolation.
	factoryInternals.claimPiStartupMaintenance();
	return {
		write,
		close() {
			if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
			else process.env.XDG_CONFIG_HOME = previous;
			factoryInternals.clearPiStartupMaintenanceClaim();
			temp.cleanup();
		},
	};
}

const state = contextInternals.recoveryState;
describe("D2 actual extension factory and lifecycle", () => {
	it("R01/R04/R21: enabled cached factory, repeated registration, failure/discard and disabled init do not recover any session", async () => {
		const config = isolateConfig();
		const db = openDatabase({ nativeTurnDeadlines: true })!;
		const f = recoveryFixture("d2-factory-a", db);
		const b = "d2-factory-b";
		const runtimes: ReturnType<typeof host>[] = [];
		try {
			const baseline = await f.baseline();
			f.queue();
			queuePendingOp(db, b, 1, "drop", 1);
			setPendingPiCompactionMarkerState(db, b, {
				firstKeptEntryId: "b2",
				endMessageId: "b1",
				ordinal: 1,
				tokensBefore: 10,
				summary: "synthetic",
				publishedAt: 1,
			});
			const before = state(f.sessionId);
			for (let n = 0; n < 2; n++) {
				const runtime = host();
				runtimes.push(runtime);
				await magicContext(runtime.api);
				expect(runtime.tools).toContain("ctx_reduce");
				expect(state(f.sessionId)).toEqual(before);
				expect(state(b)).toEqual({
					prepared: false,
					hard: false,
					history: false,
					materialization: false,
				});
			}
			const failed = host(true);
			runtimes.push(failed);
			await expect(magicContext(failed.api)).rejects.toThrow(
				"synthetic registration failure",
			);
			expect(state(f.sessionId)).toEqual(before);
			expect(state(b).materialization).toBe(false);
			config.write(false);
			const disabled = host();
			runtimes.push(disabled);
			await magicContext(disabled.api);
			expect(disabled.tools).toEqual([]);
			expect(state(f.sessionId)).toEqual(before);
			expect(getPendingOps(db, f.sessionId)).toHaveLength(1);
			expect(getPendingOps(db, b)).toHaveLength(1);
			expect(await f.pass()).toEqual(baseline);
		} finally {
			for (const runtime of runtimes)
				await runtime.emit(
					"session_shutdown",
					{},
					{ ...fakeContext(b, f.cwd), hasUI: false },
				);
			f.close();
			clearContextHandlerSession(b);
			clearSession(db, f.sessionId);
			clearSession(db, b);
			config.close();
		}
	});

	for (const event of ["session_switch", "session_shutdown"] as const) {
		it(`R22: actual ${event} clears prepared and soft state but not the durable queue`, async () => {
			const config = isolateConfig();
			const db = openDatabase({ nativeTurnDeadlines: true })!;
			const f = recoveryFixture(`d2-lifecycle-${event}`, db);
			const runtime = host();
			try {
				await magicContext(runtime.api);
				const baseline = await f.baseline();
				f.queue();
				clearContextHandlerSession(f.sessionId);
				await f.pass();
				expect(state(f.sessionId)).toMatchObject({
					prepared: true,
					materialization: true,
				});
				const outgoing = fakeContext(f.sessionId, f.cwd);
				if (event === "session_switch") {
					const before = state(f.sessionId);
					await runtime.emit("session_before_switch", {}, outgoing);
					expect(state(f.sessionId)).toEqual(before);
					await runtime.emit(event, {}, fakeContext("d2-incoming", f.cwd));
				} else {
					await runtime.emit(event, {}, outgoing);
				}
				expect(state(f.sessionId)).toEqual({
					prepared: false,
					materialization: false,
					history: false,
					hard: false,
				});
				expect(getPendingOps(db, f.sessionId)).toHaveLength(1);
				expect(await f.pass()).toEqual(baseline);
				expect(state(f.sessionId)).toMatchObject({
					prepared: true,
					materialization: true,
					hard: false,
				});
			} finally {
				await runtime.emit(
					"session_shutdown",
					{},
					{ ...fakeContext(f.sessionId, f.cwd), hasUI: false },
				);
				f.close();
				clearSession(db, f.sessionId);
				config.close();
			}
		});
	}

	it("R18: late ops-only clone through session_start invalidates only the prepared target", async () => {
		const config = isolateConfig();
		const db = openDatabase({ nativeTurnDeadlines: true })!;
		const source = recoveryFixture("d2-clone-source", db);
		const target = recoveryFixture("d2-clone-target", db);
		const runtime = host();
		try {
			await magicContext(runtime.api);
			await source.baseline();
			source.queue();
			const sourceBefore = state(source.sessionId);
			// Prepared with no branch tags: the real clone destination guard still
			// permits a later migration. Do not manually set the recovery Set.
			await target.handler(
				{ messages: [] },
				fakeContext(target.sessionId, target.cwd, [], []),
			);
			expect(state(target.sessionId).prepared).toBe(true);
			const file = join(source.cwd, "source.jsonl");
			writeFileSync(
				file,
				`${JSON.stringify({ type: "session", id: source.sessionId })}\n`,
			);
			const messages = target.build();
			await runtime.emit(
				"session_start",
				{ reason: "fork", previousSessionFile: file },
				{
					...fakeContext(
						target.sessionId,
						target.cwd,
						["user-1", "assistant-1", "result-1", "user-2"],
						messages,
					),
					hasUI: false,
				},
			);
			expect(getPendingOps(db, target.sessionId)).toHaveLength(1);
			expect(state(target.sessionId).prepared).toBe(false);
			expect(state(source.sessionId)).toEqual(sourceBefore);
			expect(getPendingOps(db, source.sessionId)).toHaveLength(1);
			target.warm();
			let recovered: unknown;
			const restore = contextInternals.setMutationGateObserverForTests(() => {
				recovered = state(target.sessionId);
			});
			try {
				await target.pass();
			} finally {
				restore();
			}
			expect(recovered).toMatchObject({
				prepared: true,
				materialization: true,
				history: false,
				hard: false,
			});
			// Clone drops the target's old prefix baseline by its existing contract;
			// its first new projection may legally drain the restored soft work.
			expect(state(target.sessionId).hard).toBe(false);
			expect(getPendingOps(db, source.sessionId)).toHaveLength(1);
		} finally {
			await runtime.emit(
				"session_shutdown",
				{},
				{ ...fakeContext(target.sessionId, target.cwd), hasUI: false },
			);
			source.close();
			target.close();
			clearSession(db, source.sessionId);
			clearSession(db, target.sessionId);
			config.close();
		}
	});
});
