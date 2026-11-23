import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { getCompartments } from "@magic-context/core/features/magic-context/compartment-storage";
import {
	getPendingOps,
	updateSessionMeta,
} from "@magic-context/core/features/magic-context/storage";
import { getPendingPiCompactionMarkerState } from "@magic-context/core/features/magic-context/storage-meta-persisted";
import {
	clearProducerModelObservations,
	observeProducerModelsForTest,
} from "@magic-context/core/hooks/magic-context/producer-window-test-support";
import type {
	SubagentRunner,
	SubagentRunOptions,
} from "@magic-context/core/shared/subagent-runner";
import {
	clearContextHandlerSession,
	__test as contextTest,
} from "../context-handler";
import { recoveryFixture } from "../pending-recovery-fixture.test";
import { findFirstKeptEntryId } from "../pi-historian-runner";
import { type PiMessage, textOf, userMessage } from "../test-utils.test";
import { registerCtxFlushCommand } from "./ctx-flush";
import { registerCtxWrapupCommand } from "./ctx-wrapup";
import type { CtxStatusEntryData } from "./pi-command-utils";

type Fixture = ReturnType<typeof recoveryFixture>;

function registerCommands(f: Fixture, failHistorian = false) {
	const statuses: CtxStatusEntryData[] = [];
	const run = mock(async (options: SubagentRunOptions) => {
		if (failHistorian) {
			return {
				ok: false as const,
				error: "synthetic historian failure",
				durationMs: 1,
			};
		}
		const range = [
			...options.userMessage.matchAll(/Messages (\d+)-(\d+):/g),
		].at(-1);
		if (!range) throw new Error("historian fixture received no message range");
		return {
			ok: true as const,
			assistantText: `<compartment start="${range[1]}" end="${range[2]}" title="GW wrapup"><p1>GW synthetic wrapup summary.</p1></compartment>`,
			durationMs: 1,
		};
	});
	const pi = {
		...f.fake.pi,
		appendEntry: (_type: string, data: CtxStatusEntryData) =>
			statuses.push(data),
	};
	registerCtxWrapupCommand(pi as never, {
		db: f.db,
		runner: { harness: "pi", run } as SubagentRunner,
		historianModel: "test/model",
		historianChunkTokens: 100_000,
		memoryEnabled: false,
		autoPromote: false,
	});
	registerCtxFlushCommand(pi as never, { db: f.db });
	return {
		statuses,
		run,
		async invoke(name: string, args = "") {
			const command = f.fake.commands.get(name) as {
				handler: (args: string, ctx: ExtensionCommandContext) => Promise<void>;
			};
			const ctx = f.context();
			await command.handler(args, {
				...ctx,
				ui: { ...ctx.ui, setStatus() {} },
			} as never);
		},
	};
}

beforeEach(async () => {
	await observeProducerModelsForTest(["test/model"]);
});
afterEach(clearProducerModelObservations);

describe("GW registered wrapup → context contract", () => {
	for (const adoption of ["flush", "ttl-then-flush", "reload-then-flush"] as const) {
		it(`keeps a published wrapup soft on warm calls, then adopts via ${adoption}`, async () => {
			const f = recoveryFixture(`gw-wrapup-${adoption}`, ":memory:", 4);
			try {
				const baseline = JSON.stringify(await f.baseline());
				const prefix = f.durablePrefix();
				const commands = registerCommands(f);
				await commands.invoke("ctx-wrapup", "1");

				const status = commands.statuses.at(-1);
				expect(status?.text).not.toContain("Partial");
				expect(status?.level).toBe("success");
				expect(status?.text).toContain("next model message that busts context");
				expect(status?.text).toContain("run /ctx-flush first");
				expect(status?.text).not.toContain("materializes on your next message");
				expect(commands.run).toHaveBeenCalled();
				expect(getCompartments(f.db, f.sessionId)).toHaveLength(1);
				const pendingMarker = getPendingPiCompactionMarkerState(
					f.db,
					f.sessionId,
				);
				expect(pendingMarker).not.toBeNull();
				expect(getPendingOps(f.db, f.sessionId).length).toBeGreaterThan(0);
				expect(contextTest.recoveryState(f.sessionId)).toMatchObject({
					history: true,
					materialization: true,
					hard: false,
				});

				// A repeat command has no new eligible range; it must not add urgency.
				const historianCalls = commands.run.mock.calls.length;
				await commands.invoke("ctx-wrapup", "1");
				expect(commands.statuses.at(-1)?.text).toContain("Nothing to wrap up");
				expect(commands.run.mock.calls).toHaveLength(historianCalls);
				if (adoption === "reload-then-flush") {
					clearContextHandlerSession(f.sessionId);
				}

				// The actual context handler still returns model input: no new blocker,
				// no hard signal, and no rewrite of the served bytes/signatures.
				f.warm("never");
				expect(JSON.stringify(await f.pass())).toBe(baseline);
				expect(f.durablePrefix()).toEqual(prefix);
				expect(getPendingPiCompactionMarkerState(f.db, f.sessionId)).toEqual(
					pendingMarker,
				);
				expect(contextTest.recoveryState(f.sessionId)).toMatchObject({
					history: true,
					materialization: true,
					hard: false,
				});

				if (adoption === "ttl-then-flush") {
					updateSessionMeta(f.db, f.sessionId, {
						cacheTtl: "1s",
						lastResponseTime: Date.now() - 5_000,
					});
					// Expiry changes accounting, not the bytes already supplied to the model.
					expect(JSON.stringify(await f.pass())).toBe(baseline);
					expect(f.durablePrefix()).toEqual(prefix);
					expect(getPendingPiCompactionMarkerState(f.db, f.sessionId)).toEqual(
						pendingMarker,
					);
					expect(getPendingOps(f.db, f.sessionId).length).toBeGreaterThan(0);
				}
				await commands.invoke("ctx-flush");
				expect(contextTest.recoveryState(f.sessionId).hard).toBe(true);
				const adopted = JSON.stringify(await f.pass());
				expect(adopted).toContain("GW synthetic wrapup summary.");
				expect(adopted).not.toBe(baseline);
				expect(getPendingOps(f.db, f.sessionId)).toHaveLength(0);
				expect(contextTest.recoveryState(f.sessionId).hard).toBe(false);
				// Native marker lifecycle is covered separately: this fixture does
				// not emulate SessionManager.appendCompaction / context rebuilding.
			} finally {
				f.close();
			}
		});
	}

	it("M6: navigates A → B → A after publication without mixing branch tails or trimming beyond the shared coverage", async () => {
		const f = recoveryFixture("gw-wrapup-branch", ":memory:", 4);
		try {
			await f.baseline();
			const prefix = f.durablePrefix();
			const commands = registerCommands(f);
			await commands.invoke("ctx-wrapup", "3");
			expect(commands.statuses.at(-1)?.level).toBe("success");
			const marker = getPendingPiCompactionMarkerState(f.db, f.sessionId);
			expect(marker).not.toBeNull();
			type Entry = {
				type: string;
				id: string;
				message?: PiMessage;
				firstKeptEntryId?: unknown;
				details?: unknown;
			};
			const branchA: Entry[] = f.context().sessionManager.getBranch();
			// Branches share the published range and the first kept entry, and
			// diverge only in the uncompressed tail. No off-branch summary reuse
			// or real SDK SessionManager reconstruction is assumed here.
			const branchB: Entry[] = [
				...branchA.slice(0, -1),
				{
					type: "message",
					id: "branch-b-tail",
					message: userMessage("GW branch B tail", 9),
				},
			];
			expect(branchB.some((entry) => entry.id === marker?.endMessageId)).toBe(
				true,
			);
			const firstKept = findFirstKeptEntryId(branchA, marker?.ordinal ?? -1);
			expect(branchB.some((entry) => entry.id === firstKept)).toBe(true);
			const append = mock(() => "gw-branch-compaction");
			async function pass(branch: Entry[]) {
				const messages = structuredClone(
					branch.flatMap((entry) => (entry.message ? [entry.message] : [])),
				);
				const ctx = f.context(messages);
				return (
					await f.handler(
						{ messages },
						{
							...ctx,
							sessionManager: {
								...ctx.sessionManager,
								getBranch: () => branch,
								getEntry: (id: string) =>
									branch.find((entry) => entry.id === id),
								appendCompaction: (
									_summary: string,
									firstKeptEntryId: string,
									_tokensBefore: number,
									details: unknown,
									_fromHook: boolean,
								) => {
									const id = append();
									branch.push({
										type: "compaction",
										id,
										firstKeptEntryId,
										details,
									});
									return id;
								},
							},
						},
					)
				).messages;
			}
			f.warm("never");
			const warmB = await pass(branchB);
			expect(warmB.map(textOf).join("\n")).not.toContain(
				"GW synthetic wrapup summary.",
			);
			expect(warmB.map(textOf).join("\n")).toContain("GW branch B tail");
			expect(f.durablePrefix()).toEqual(prefix);
			expect(getPendingPiCompactionMarkerState(f.db, f.sessionId)).toEqual(
				marker,
			);
			expect(append).not.toHaveBeenCalled();
			await commands.invoke("ctx-flush");
			const adoptedB = await pass(branchB);
			expect(adoptedB.map(textOf).join("\n")).toContain(
				"GW synthetic wrapup summary.",
			);
			expect(adoptedB.map(textOf).join("\n")).not.toContain(
				"synthetic tail request 3",
			);
			expect(adoptedB.map(textOf).slice(2)).toEqual([
				expect.stringContaining("synthetic tail request 1"),
				expect.stringContaining("synthetic tail request 2"),
				expect.stringContaining("GW branch B tail"),
			]);
			expect(getPendingPiCompactionMarkerState(f.db, f.sessionId)).toBeNull();
			expect(append).toHaveBeenCalledTimes(1);
			f.warm("never");
			const returnedA = await pass(branchA);
			expect(returnedA.map(textOf).join("\n")).toContain(
				"GW synthetic wrapup summary.",
			);
			expect(returnedA.map(textOf).join("\n")).not.toContain(
				"GW branch B tail",
			);
			expect(returnedA.map(textOf).slice(2)).toEqual([
				expect.stringContaining("synthetic tail request 1"),
				expect.stringContaining("synthetic tail request 2"),
				expect.stringContaining("synthetic tail request 3"),
			]);
			expect(append).toHaveBeenCalledTimes(1);
		} finally {
			f.close();
		}
	});

	it("reports unsuccessful wrapup without claiming queued or applied history", async () => {
		const f = recoveryFixture("gw-wrapup-failure", ":memory:", 4);
		try {
			const baseline = JSON.stringify(await f.baseline());
			const commands = registerCommands(f, true);
			await commands.invoke("ctx-wrapup", "1");
			const status = commands.statuses.at(-1);
			expect(commands.run).toHaveBeenCalled();
			expect(status?.level).toBe("error");
			expect(status?.text).toContain("Magic Wrapup — Partial");
			expect(status?.text).not.toContain("history is queued");
			expect(getCompartments(f.db, f.sessionId)).toHaveLength(0);
			expect(contextTest.recoveryState(f.sessionId)).toMatchObject({
				history: false,
				materialization: false,
				hard: false,
			});
			f.warm("never");
			expect(JSON.stringify(await f.pass())).toBe(baseline);
		} finally {
			f.close();
		}
	});
});
