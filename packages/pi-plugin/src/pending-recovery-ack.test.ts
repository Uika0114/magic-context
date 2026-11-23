import { describe, expect, it, spyOn } from "bun:test";
import { join } from "node:path";
import { appendCompartments } from "@magic-context/core/features/magic-context/compartment-storage";
import * as storage from "@magic-context/core/features/magic-context/storage";
import {
	getPendingOps,
	getTagsBySession,
	updateSessionMeta,
} from "@magic-context/core/features/magic-context/storage";
import { Database } from "@magic-context/core/shared/sqlite";
import { closeQuietly } from "@magic-context/core/shared/sqlite-helpers";
import { createTestTempDir } from "@magic-context/core/shared/test-temp-dir";
import {
	clearContextHandlerSession,
	__test as internals,
	signalPiDeferredHistoryRefresh,
	signalPiDeferredMaterialization,
	signalPiHistoryRefresh,
	signalPiPendingMaterialization,
} from "./context-handler";
import {
	type PiTransformTimingSample,
	setPiTransformTimingObserver,
} from "./context-perf-hooks";
import * as heuristics from "./heuristic-cleanup-pi";
import { recoveryFixture } from "./pending-recovery-fixture.test";
import { assistantMessage, fakeContext, userMessage } from "./test-utils.test";

const state = internals.recoveryState;

describe("D2 completion receipts", () => {
	for (const withHeuristics of [false, true]) {
		it(`R12: real writer busy retains hard/soft pending ack (heuristics=${withHeuristics}), then retries`, async () => {
			const temp = createTestTempDir("pi-write-admission-", "d2-");
			const path = join(temp.dir, "fixture.db");
			const f = recoveryFixture(`d2-busy-${withHeuristics}`, path);
			const blocker = new Database(path);
			const samples: PiTransformTimingSample[] = [];
			let lock = false;
			let armLock = false;
			const restore = setPiTransformTimingObserver((sample) =>
				samples.push(sample),
			);
			const restoreGate = internals.setMutationGateObserverForTests((gate) => {
				if (armLock && gate.shouldApplyPendingOps) {
					blocker.exec("BEGIN IMMEDIATE");
					lock = true;
					armLock = false;
				}
			});
			try {
				await f.baseline();
				const tag = f.queue();
				clearContextHandlerSession(f.sessionId);
				f.db.exec("PRAGMA busy_timeout = 0");
				f.options.heuristics = withHeuristics ? {} : undefined;
				signalPiPendingMaterialization(f.sessionId);
				signalPiDeferredHistoryRefresh(f.sessionId);
				signalPiHistoryRefresh(f.sessionId);
				samples.length = 0;
				armLock = true;
				// The outer native-removal transaction now refuses the turn before the
				// pending batch can publish a receipt or run required heuristics.
				await expect(f.pass()).rejects.toThrow("storage is busy");
				expect(armLock).toBe(false);
				expect(lock).toBe(true);
				blocker.exec("ROLLBACK");
				lock = false;
				expect(samples.some((s) => s.stage === "applyPendingOperations")).toBe(
					false,
				);
				expect(samples.some((s) => s.stage === "applyHeuristicCleanup")).toBe(
					false,
				);
				expect(getPendingOps(f.db, f.sessionId)).toHaveLength(1);
				expect(
					getTagsBySession(f.db, f.sessionId).find((t) => t.tagNumber === tag)
						?.status,
				).toBe("active");
				expect(state(f.sessionId)).toEqual({
					prepared: true,
					hard: true,
					materialization: true,
					history: true,
				});
				samples.length = 0;
				await f.pass();
				expect(
					samples.find((s) => s.stage === "applyPendingOperations")?.extra,
				).toContain("committed=true");
				expect(getPendingOps(f.db, f.sessionId)).toHaveLength(0);
				expect(state(f.sessionId)).toMatchObject({
					hard: false,
					materialization: false,
				});
			} finally {
				if (lock) blocker.exec("ROLLBACK");
				restoreGate();
				restore();
				closeQuietly(blocker);
				f.close();
				temp.cleanup();
			}
		});
	}

	it("R11/R13: committed protected no-op acks once; unprotected work later uses an independent ride", async () => {
		const f = recoveryFixture("d2-protected-noop");
		const samples: PiTransformTimingSample[] = [];
		const restore = setPiTransformTimingObserver((s) => samples.push(s));
		try {
			await f.baseline();
			f.queue();
			clearContextHandlerSession(f.sessionId);
			f.options.protectedTags = 100;
			signalPiPendingMaterialization(f.sessionId);
			samples.length = 0;
			await f.pass();
			expect(
				samples.find((s) => s.stage === "applyPendingOperations")?.extra,
			).toContain("committed=true didMutate=false total=1");
			expect(getPendingOps(f.db, f.sessionId)).toHaveLength(1);
			expect(state(f.sessionId)).toMatchObject({
				hard: false,
				materialization: false,
			});
			await f.pass();
			expect(state(f.sessionId).materialization).toBe(false);
			f.options.protectedTags = 0;
			signalPiPendingMaterialization(f.sessionId);
			await f.pass();
			expect(getPendingOps(f.db, f.sessionId)).toHaveLength(0);
			// An empty committed batch is also a real receipt, not a failed mutation.
			signalPiDeferredMaterialization(f.sessionId);
			signalPiPendingMaterialization(f.sessionId);
			samples.length = 0;
			await f.pass();
			expect(
				samples.find((s) => s.stage === "applyPendingOperations")?.extra,
			).toContain("committed=true didMutate=false total=0");
			expect(state(f.sessionId)).toMatchObject({
				hard: false,
				materialization: false,
			});
		} finally {
			restore();
			f.close();
		}
	});

	it("R14: actual prefix-only bust under defer consumes completed soft work without a second bust", async () => {
		const f = recoveryFixture("d2-prefix-only");
		const samples: PiTransformTimingSample[] = [];
		const gates: unknown[] = [];
		const restore = setPiTransformTimingObserver((s) => samples.push(s));
		const restoreGate = internals.setMutationGateObserverForTests((g) =>
			gates.push(g),
		);
		try {
			const baseline = await f.baseline();
			f.queue();
			clearContextHandlerSession(f.sessionId);
			await f.pass();
			signalPiDeferredHistoryRefresh(f.sessionId);
			appendCompartments(f.db, f.sessionId, [
				{
					sequence: 0,
					startMessage: 1,
					endMessage: 1,
					startMessageId: "user-1",
					endMessageId: "user-1",
					title: "Synthetic prefix update",
					content: "The old synthetic request was summarized.",
				},
			]);
			signalPiHistoryRefresh(f.sessionId);
			gates.length = 0;
			samples.length = 0;
			const output = await f.pass();
			expect(output.slice(0, 2)).not.toEqual(baseline.slice(0, 2));
			expect(gates[0]).toMatchObject({
				foldBustsServedPrefix: true,
				shouldApplyPendingOps: true,
			});
			expect(
				samples.find((s) => s.stage === "applyPendingOperations")?.extra,
			).toContain("committed=true");
			expect(state(f.sessionId)).toEqual({
				prepared: true,
				hard: false,
				materialization: false,
				history: false,
			});
			expect(await f.pass()).toEqual(output);
		} finally {
			restore();
			restoreGate();
			f.close();
		}
	});

	it("R15: required heuristic failure retains materialization even after pending commit", async () => {
		const f = recoveryFixture("d2-heuristic-failure");
		try {
			await f.baseline();
			f.queue();
			clearContextHandlerSession(f.sessionId);
			f.options.heuristics = {};
			signalPiPendingMaterialization(f.sessionId);
			const fault = spyOn(
				heuristics,
				"applyPiHeuristicCleanup",
			).mockImplementation(() => {
				throw new Error("synthetic required heuristic failure");
			});
			try {
				await expect(f.pass()).rejects.toThrow(
					"synthetic required heuristic failure",
				);
				expect(fault).toHaveBeenCalled();
				expect(getPendingOps(f.db, f.sessionId)).toHaveLength(0);
				expect(state(f.sessionId)).toMatchObject({
					hard: true,
					materialization: true,
				});
			} finally {
				fault.mockRestore();
			}
			await f.pass();
			expect(state(f.sessionId)).toMatchObject({
				hard: false,
				materialization: false,
			});
		} finally {
			f.close();
		}
	});

	for (const failure of ["reasoning", "stats"] as const) {
		it(`R16: optional ${failure} failure does not re-arm successfully served history`, async () => {
			const f = recoveryFixture(`d2-optional-${failure}`);
			let failureObserved = false;
			let restoreFault = () => {};
			const gates: unknown[] = [];
			const restoreGate = internals.setMutationGateObserverForTests((g) =>
				gates.push(g),
			);
			const model = {
				id: "synthetic-codex",
				provider: "openai-codex",
				api: "openai-codex-responses",
				contextWindow: 100_000,
				compat: {
					requiresReasoningContentForAllAssistantTurns: false,
					requiresReasoningContentForToolCalls: false,
				},
			};
			async function run(tail = false) {
				const base = f.build();
				const messages = [
					base[0],
					{
						...base[1],
						content: [
							{
								type: "thinking",
								thinking: "synthetic old reasoning",
								thinkingSignature: "opaque-thinking-fixture",
							},
							{ type: "text", text: "synthetic old answer" },
						],
					},
					base[3],
				];
				const ids = ["user-1", "assistant-1", "user-2"];
				if (tail) {
					messages.push(
						userMessage("synthetic next question", 5),
						assistantMessage("synthetic latest answer", 6),
					);
					ids.push("user-3", "assistant-2");
				}
				return (
					await f.handler(
						{ messages },
						{ ...fakeContext(f.sessionId, f.cwd, ids, messages), model },
					)
				).messages;
			}
			try {
				f.warm();
				await run();
				f.warm();
				await run();
				f.options.heuristics = { keepReasoningTokens: 0 };
				appendCompartments(f.db, f.sessionId, [
					{
						sequence: 0,
						startMessage: 1,
						endMessage: 1,
						startMessageId: "user-1",
						endMessageId: "user-1",
						title: "Synthetic optional failure",
						content: "The first request was summarized.",
					},
				]);
				signalPiDeferredHistoryRefresh(f.sessionId);
				signalPiHistoryRefresh(f.sessionId);
				signalPiPendingMaterialization(f.sessionId);
				if (failure === "reasoning") {
					restoreFault = internals.setReasoningWatermarkPersistenceForTests(
						() => {
							failureObserved = true;
							throw new Error(
								"synthetic optional reasoning persistence failure",
							);
						},
					);
				} else {
					const original = storage.updateSessionMeta;
					const fault = spyOn(storage, "updateSessionMeta").mockImplementation(
						(db, id, updates) => {
							if ("conversationTokens" in updates) {
								failureObserved = true;
								throw new Error("synthetic optional stats failure");
							}
							return original(db, id, updates);
						},
					);
					restoreFault = () => fault.mockRestore();
				}
				const output = await run(true);
				expect(failureObserved).toBe(true);
				expect(state(f.sessionId).history).toBe(false);
				expect(JSON.stringify(output.slice(0, 2))).toContain(
					"Synthetic optional failure",
				);
				if (failure === "reasoning") {
					expect(JSON.stringify(output)).toContain("opaque-thinking-fixture");
					expect(f.durablePrefix().reasoning).toBe(0);
				}
				restoreFault();
				restoreFault = () => {};
				gates.length = 0;
				expect(await run(true)).toEqual(output);
				expect(gates[0]).toMatchObject({
					foldBustsServedPrefix: false,
					shouldApplyPendingOps: false,
				});
			} finally {
				restoreFault();
				restoreGate();
				f.close();
			}
		});
	}

	for (const opportunity of ["execute", "idle", "force"] as const) {
		it(`R10: ${opportunity} uses real batch receipts, not just its scheduler label`, async () => {
			const f = recoveryFixture(`d2-opportunity-${opportunity}`);
			const samples: PiTransformTimingSample[] = [];
			const restore = setPiTransformTimingObserver((s) => samples.push(s));
			try {
				await f.baseline();
				f.queue();
				clearContextHandlerSession(f.sessionId);
				updateSessionMeta(
					f.db,
					f.sessionId,
					opportunity === "idle"
						? { cacheTtl: "5m", lastResponseTime: Date.now() - 600_000 }
						: {
								lastInputTokens: opportunity === "force" ? 94_000 : 70_000,
								lastContextPercentage: opportunity === "force" ? 94 : 70,
							},
				);
				samples.length = 0;
				await f.pass(
					opportunity === "force" ? 94 : opportunity === "execute" ? 70 : 1,
				);
				if (opportunity !== "force") {
					// Neither a cold TTL nor ordinary execute pressure on this small,
					// signed transcript actually rewrites the prefix.
					expect(
						samples.some((s) => s.stage === "applyPendingOperations"),
					).toBe(false);
					expect(getPendingOps(f.db, f.sessionId)).toHaveLength(1);
					expect(state(f.sessionId).materialization).toBe(true);
					signalPiPendingMaterialization(f.sessionId);
					await f.pass(opportunity === "execute" ? 70 : 1);
				}
				expect(
					samples.find((s) => s.stage === "applyPendingOperations")?.extra,
				).toContain("committed=true");
				expect(getPendingOps(f.db, f.sessionId)).toHaveLength(0);
				expect(state(f.sessionId)).toMatchObject({
					hard: false,
					materialization: false,
				});
			} finally {
				restore();
				f.close();
			}
		});
	}
});
