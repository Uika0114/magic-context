import { describe, expect, it } from "bun:test";
import {
	getOrCreateSessionMeta,
	getPendingOps,
	getSessionsWithPendingOps,
	queuePendingOp,
	updateSessionMeta,
} from "@magic-context/core/features/magic-context/storage";
import { closeQuietly } from "@magic-context/core/shared/sqlite-helpers";

import {
	clearContextHandlerSession,
	hasPendingMaterialization,
	registerPiContextHandler,
	signalPiDeferredHistoryRefresh,
	signalPiDeferredMaterialization,
	signalPiPendingMaterialization,
} from "./context-handler";
import {
	assistantMessage,
	createFakePi,
	createTestDb,
	fakeContext,
	textOf,
	userMessage,
} from "./test-utils.test";

describe("startup rehydration scope characterization (PATCH R1)", () => {
	for (const rehydrateAll of [false, true]) {
		it(
			rehydrateAll
				? "broad startup rehydration drains another live session's background queue inside TTL"
				: "registering another context handler alone preserves the live session's deferred queue",
			async () => {
				const db = createTestDb();
				const sessionA = `ses-rehydration-live-a-${rehydrateAll}`;
				const sessionB = `ses-rehydration-new-b-${rehydrateAll}`;
				try {
					const fakeA = createFakePi();
					registerPiContextHandler(fakeA.pi as never, {
						db,
						protectedTags: 0,
						scheduler: { executeThresholdPercentage: 65 },
					});
					const handlerA = fakeA.handlers.get("context") as (
						event: { messages: never[] },
						ctx: never,
					) => Promise<{ messages: never[] }>;
					const messagesA = [
						userMessage("session A user", 1),
						assistantMessage("session A background drop", 2),
					] as never[];
					const ctxA = {
						...fakeContext(sessionA, process.cwd(), ["a-1", "a-2"], messagesA),
						getContextUsage: () => ({
							tokens: 1_000,
							percent: 1,
							contextWindow: 100_000,
						}),
					};
					await handlerA({ messages: messagesA }, ctxA as never);

					// Model an automatic publication: durable ops plus deferred signals,
					// NOT /ctx-wrapup or /ctx-flush. A stays live throughout this test.
					queuePendingOp(db, sessionA, 2, "drop");
					signalPiDeferredHistoryRefresh(sessionA);
					signalPiDeferredMaterialization(sessionA);
					const lastResponseTime = Date.now();
					updateSessionMeta(db, sessionA, {
						lastResponseTime,
						cacheTtl: "59m",
					});
					const deferred = await handlerA(
						{ messages: messagesA },
						ctxA as never,
					);
					expect(textOf(deferred.messages[1])).toContain(
						"session A background drop",
					);
					expect(getPendingOps(db, sessionA)).toHaveLength(1);
					expect(hasPendingMaterialization(sessionA)).toBe(false);

					const fakeB = createFakePi();
					registerPiContextHandler(fakeB.pi as never, {
						db,
						protectedTags: 0,
						scheduler: { executeThresholdPercentage: 65 },
					});
					if (rehydrateAll) {
						// Replay the existing index.ts startup sequence using the real DB
						// query and signal functions. startup-rehydration-signals.test.ts
						// checks that production startup is wired this way. This does NOT
						// boot a full Extension/AgentSession or prove provider cache cost.
						for (const sid of getSessionsWithPendingOps(db)) {
							signalPiPendingMaterialization(sid);
						}
					}
					expect(hasPendingMaterialization(sessionA)).toBe(rehydrateAll);
					expect(hasPendingMaterialization(sessionB)).toBe(false);
					expect(getOrCreateSessionMeta(db, sessionA).lastResponseTime).toBe(
						lastResponseTime,
					);

					const handlerB = fakeB.handlers.get("context") as (
						event: { messages: never[] },
						ctx: never,
					) => Promise<{ messages: never[] }>;
					const resultB = await handlerB(
						{ messages: [userMessage("session B only", 3)] as never[] },
						fakeContext(sessionB) as never,
					);
					expect(textOf(resultB.messages[0])).toContain("session B only");
					expect(textOf(resultB.messages[0])).not.toContain("session A");
					expect(getPendingOps(db, sessionA)).toHaveLength(1);
					expect(hasPendingMaterialization(sessionA)).toBe(rehydrateAll);

					const resultA = await handlerA(
						{ messages: messagesA },
						ctxA as never,
					);
					expect(getPendingOps(db, sessionA)).toHaveLength(
						rehydrateAll ? 0 : 1,
					);
					expect(hasPendingMaterialization(sessionA)).toBe(false);
					if (rehydrateAll) {
						// Characterize the disputed behavior, not a permanent requirement.
						// A future scope decision should deliberately update this assertion.
						expect(textOf(resultA.messages[1])).not.toContain(
							"session A background drop",
						);
					} else {
						expect(textOf(resultA.messages[1])).toContain(
							"session A background drop",
						);
					}
				} finally {
					clearContextHandlerSession(sessionA);
					clearContextHandlerSession(sessionB);
					closeQuietly(db);
				}
			},
		);
	}
});
