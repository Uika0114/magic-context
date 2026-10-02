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

// Characterize the existing private recovery scope, not a promise to keep broad
// rehydration forever: restoring Session ID signals may expedite a live session's
// next pass, but must never execute it or consume its ops from another session.
describe("G1 pending-op rehydration scope", () => {
	for (const rehydrateAll of [false, true]) {
		it(
			rehydrateAll
				? "restores another live session's queued intent only for its own next context pass"
				: "registration alone preserves the live session's deferred queue",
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

					// Fake automatic publication: durable ops plus deferred signals.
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
						// The production AST test separately checks index.ts wiring.
						// Use the actual DB query and signal functions; no full host boot.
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
