import { describe, expect, it, spyOn } from "bun:test";
import { PiMaintenance } from "@magic-context/core/features/magic-context/pi-maintenance";
import * as storage from "@magic-context/core/features/magic-context/storage";
import {
	clearContextHandlerSession,
	consumeDeferredMaterialization,
	__test as internals,
	registerPiContextHandler,
	signalPiDeferredMaterialization,
	signalPiPendingMaterialization,
	trackSessionForProject,
} from "./context-handler";
import { withPiMaintenance } from "./maintenance";
import { recoveryFixture } from "./pending-recovery-fixture.test";
import { createFakePi, fakeContext } from "./test-utils.test";

const marker = {
	firstKeptEntryId: "user-2",
	endMessageId: "result-1",
	ordinal: 3,
	tokensBefore: 100,
	summary: "synthetic summary",
	publishedAt: 1,
};
const state = internals.recoveryState;

describe("D2 current-session ordinary recovery", () => {
	it("R01/R02/R03: registration and B context cannot harden or consume warm A; A resume stays byte-stable", async () => {
		const f = recoveryFixture("d2-warm-a");
		const b = "d2-warm-b";
		try {
			const baseline = await f.baseline();
			const before = f.durablePrefix();
			f.queue();
			clearContextHandlerSession(f.sessionId);
			storage.queuePendingOp(f.db, b, 1, "drop", 1);
			const fake = createFakePi();
			registerPiContextHandler(fake.pi as never, f.options);
			expect(state(f.sessionId)).toEqual({
				prepared: false,
				materialization: false,
				history: false,
				hard: false,
			});
			const messages = f.build();
			const contextB = fake.handlers.get("context") as typeof f.handler;
			await contextB(
				{ messages },
				{ ...fakeContext(b, f.cwd, ["b1", "b2", "b3", "b4"], messages) },
			);
			expect(state(b).prepared).toBe(true);
			expect(state(b).hard).toBe(false);
			expect(state(f.sessionId).prepared).toBe(false);
			expect(storage.getPendingOps(f.db, f.sessionId)).toHaveLength(1);
			expect(await f.pass()).toEqual(baseline);
			expect(f.durablePrefix()).toEqual(before);
			expect(state(f.sessionId)).toEqual({
				prepared: true,
				materialization: true,
				history: false,
				hard: false,
			});
			expect(JSON.stringify(baseline)).toContain("opaque-thinking-fixture");
			expect(JSON.stringify(baseline)).toContain("opaque-text-fixture");
			expect(JSON.stringify(baseline)).toContain("opaque-tool-fixture");
		} finally {
			clearContextHandlerSession(b);
			f.close();
		}
	});

	for (const kind of ["ops", "marker", "both"] as const) {
		it(`R17: ${kind}-only recovery has only its applicable soft obligations`, async () => {
			const f = recoveryFixture(`d2-${kind}`);
			try {
				const baseline = await f.baseline();
				if (kind !== "marker") f.queue();
				if (kind !== "ops")
					storage.setPendingPiCompactionMarkerState(f.db, f.sessionId, marker);
				clearContextHandlerSession(f.sessionId);
				expect(await f.pass()).toEqual(baseline);
				expect(state(f.sessionId)).toEqual({
					prepared: true,
					materialization: true,
					history: kind !== "ops",
					hard: false,
				});
				if (kind !== "ops")
					expect(
						storage.getPendingPiCompactionMarkerState(f.db, f.sessionId),
					).toEqual(marker);
			} finally {
				f.close();
			}
		});
	}

	it("R04: real off reconciliation invalidates prepared; steady off does not recover; on rechecks", async () => {
		const f = recoveryFixture("d2-mode-transition");
		const captured: ReturnType<typeof state>[] = [];
		const restore = internals.setMutationGateObserverForTests(() =>
			captured.push(state(f.sessionId)),
		);
		try {
			await f.baseline();
			f.queue();
			clearContextHandlerSession(f.sessionId);
			await f.pass();
			expect(state(f.sessionId).prepared).toBe(true);
			expect(state(f.sessionId).materialization).toBe(true);
			f.options.compactionOff = true;
			await f.pass();
			expect(state(f.sessionId)).toEqual({
				prepared: false,
				materialization: false,
				history: false,
				hard: false,
			});
			// Existing off-transition contract clears old compaction work. D2 adds
			// no durable cleanup: work queued after the transition survives steady off.
			f.queue();
			await f.pass();
			expect(storage.getPendingOps(f.db, f.sessionId)).toHaveLength(1);
			expect(state(f.sessionId).prepared).toBe(false);
			f.options.compactionOff = false;
			captured.length = 0;
			await f.pass();
			expect(captured[0]).toMatchObject({
				prepared: true,
				materialization: true,
				hard: false,
			});
		} finally {
			restore();
			f.close();
		}
	});

	it("R05/R06: maintenance rejection and late handler installation do not mark recovery complete", async () => {
		const f = recoveryFixture("d2-maintenance");
		const fence = new PiMaintenance();
		try {
			await f.baseline();
			f.queue();
			clearContextHandlerSession(f.sessionId);
			const fake = createFakePi();
			const api = withPiMaintenance(
				{ ...fake.pi, events: { on: () => () => {}, emit: () => {} } } as never,
				fence,
			);
			api.on("session_start", () => {});
			fence.control("pause", "d2-owner", Date.now() + 60_000);
			expect(() =>
				fake.handlers.get("session_start")?.({} as never, {} as never),
			).toThrow("paused");
			expect(state(f.sessionId).prepared).toBe(false);
			registerPiContextHandler(api, f.options);
			const handler = fake.handlers.get("context") as typeof f.handler;
			const messages = f.build();
			const ctx = fakeContext(
				f.sessionId,
				f.cwd,
				["user-1", "assistant-1", "result-1", "user-2"],
				messages,
			);
			expect(() => handler({ messages }, ctx)).toThrow("paused");
			expect(state(f.sessionId).prepared).toBe(false);
			fence.control("resume", "d2-owner", Date.now());
			await handler({ messages }, ctx);
			expect(state(f.sessionId)).toMatchObject({
				prepared: true,
				materialization: true,
				hard: false,
			});
		} finally {
			fence.control("resume", "d2-owner", Date.now());
			f.close();
		}
	});

	for (const failure of ["depth-null", "marker-throws"] as const) {
		it(`R07: ${failure} does not masquerade as empty, and next admitted context retries`, async () => {
			const f = recoveryFixture(`d2-${failure}`);
			try {
				const baseline = await f.baseline();
				f.queue();
				clearContextHandlerSession(f.sessionId);
				const mock =
					failure === "depth-null"
						? spyOn(storage, "getPendingOpsCount").mockReturnValue(null)
						: spyOn(
								storage,
								"getPendingPiCompactionMarkerState",
							).mockImplementation(() => {
								throw new Error("synthetic marker read failure");
							});
				try {
					expect(await f.pass()).toEqual(baseline);
					expect(state(f.sessionId)).toEqual({
						prepared: false,
						materialization: false,
						history: false,
						hard: false,
					});
				} finally {
					mock.mockRestore();
				}
				expect(storage.getPendingOps(f.db, f.sessionId)).toHaveLength(1);
				await f.pass();
				expect(state(f.sessionId)).toMatchObject({
					prepared: true,
					materialization: true,
					hard: false,
				});
			} finally {
				f.close();
			}
		});
	}

	it("R08/R09/R20: prepared is not a per-pass re-arm, nor a queue freeze; TTL never waits until a real ride", async () => {
		const f = recoveryFixture("d2-live-publication");
		try {
			const baseline = await f.baseline();
			expect(state(f.sessionId).prepared).toBe(true);
			f.queue();
			signalPiDeferredMaterialization(f.sessionId);
			f.warm("never");
			for (let i = 0; i < 3; i++) expect(await f.pass()).toEqual(baseline);
			expect(storage.getPendingOps(f.db, f.sessionId)).toHaveLength(1);
			expect(consumeDeferredMaterialization(f.sessionId)).toBe(true);
			await f.pass();
			expect(state(f.sessionId).materialization).toBe(false);
			// Publication can still signal after a successful empty recovery check.
			signalPiDeferredMaterialization(f.sessionId);
			await f.pass();
			expect(storage.getPendingOps(f.db, f.sessionId)).toHaveLength(1);
			expect(state(f.sessionId).materialization).toBe(true);
			signalPiPendingMaterialization(f.sessionId);
			await f.pass();
			expect(storage.getPendingOps(f.db, f.sessionId)).toHaveLength(0);
			expect(state(f.sessionId).materialization).toBe(false);
			expect(f.fake.sentMessages).toEqual([]);
		} finally {
			f.close();
		}
	});

	it("R19: ordinary recovery does not clear a separately authorized hard signal", async () => {
		const f = recoveryFixture("d2-existing-hard");
		const captured: ReturnType<typeof state>[] = [];
		const restore = internals.setMutationGateObserverForTests(() =>
			captured.push(state(f.sessionId)),
		);
		try {
			await f.baseline();
			f.queue();
			clearContextHandlerSession(f.sessionId);
			signalPiPendingMaterialization(f.sessionId);
			captured.length = 0;
			await f.pass();
			expect(captured[0]).toMatchObject({
				prepared: true,
				materialization: true,
				hard: true,
			});
			expect(storage.getPendingOps(f.db, f.sessionId)).toHaveLength(0);
			expect(state(f.sessionId).hard).toBe(false);
		} finally {
			restore();
			f.close();
		}
	});

	it("R22: real LRU cleanup evicts prepared with soft state, never the durable queue", async () => {
		const f = recoveryFixture("d2-lru");
		const fillers = Array.from({ length: 100 }, (_, i) => `d2-lru-filler-${i}`);
		try {
			const baseline = await f.baseline();
			f.queue();
			clearContextHandlerSession(f.sessionId);
			await f.pass();
			expect(state(f.sessionId).prepared).toBe(true);
			for (const id of fillers) trackSessionForProject("", id);
			expect(state(f.sessionId)).toEqual({
				prepared: false,
				materialization: false,
				history: false,
				hard: false,
			});
			expect(storage.getPendingOps(f.db, f.sessionId)).toHaveLength(1);
			expect(await f.pass()).toEqual(baseline);
			expect(state(f.sessionId)).toMatchObject({
				prepared: true,
				materialization: true,
				hard: false,
			});
		} finally {
			for (const id of fillers) clearContextHandlerSession(id);
			f.close();
		}
	});
});
