import { describe, expect, test } from "bun:test";
import { AsyncResource } from "node:async_hooks";
import { PiMaintenance } from "./pi-maintenance";

const owner = "offline-owner";
function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

describe("Pi process maintenance", () => {
    test("tracks the whole accepted job, including post-provider work", async () => {
        const state = new PiMaintenance(() => 100);
        const provider = deferred();
        const publication = deferred();
        const job = state.run("historian", async () => {
            await provider.promise;
            await publication.promise;
        });
        expect(state.control("probe", owner, 0).blockers).toEqual(["historian"]);
        provider.resolve();
        await Promise.resolve();
        expect(state.control("probe", owner, 0).blockers).toEqual(["historian"]);
        publication.resolve();
        await job;
        expect(state.control("probe", owner, 0).blockers).toEqual([]);
    });

    test("pause blocks new roots, not accepted job continuations", async () => {
        const state = new PiMaintenance(() => 100);
        const continueJob = deferred();
        let nested = false;
        const job = state.run("dream", async () => {
            await continueJob.promise;
            await state.run("embedding", () => {
                nested = true;
            });
        });
        expect(state.control("pause", owner, 1_000)).toEqual({ paused: true, blockers: ["dream"] });
        await expect(state.run("new_job", () => {})).rejects.toThrow("paused");
        continueJob.resolve();
        await job;
        expect(nested).toBe(true);
        expect(state.control("probe", owner, 0)).toEqual({ paused: true, blockers: [] });
    });

    test("an expired async scope cannot admit a later timer", async () => {
        const state = new PiMaintenance(() => 100);
        let late!: () => Promise<void>;
        await state.run("old", () => {
            late = AsyncResource.bind(() => state.run("late", () => {}));
        });
        state.control("pause", owner, 1_000);
        await expect(late()).rejects.toThrow("paused");
    });

    test("rejected and failed work releases counters but preserves the error", async () => {
        const state = new PiMaintenance();
        const cause = new Error("synthetic failure");
        await expect(
            state.run("embedding", () => {
                throw cause;
            }),
        ).rejects.toBe(cause);
        expect(state.control("probe", owner, 0).blockers).toEqual([]);
    });

    test("multiple same-kind jobs stay busy until the final completion", async () => {
        const state = new PiMaintenance();
        const first = deferred();
        const second = deferred();
        const a = state.run("embedding", () => first.promise);
        const b = state.run("embedding", () => second.promise);
        first.resolve();
        await a;
        expect(state.control("probe", owner, 0).blockers).toEqual(["embedding"]);
        second.resolve();
        await b;
        expect(state.control("probe", owner, 0).blockers).toEqual([]);
    });

    test("resume is idempotent and does not replay completed work", async () => {
        const state = new PiMaintenance(() => 100);
        let runs = 0;
        await state.run("work", () => {
            runs++;
        });
        state.control("pause", owner, 1_000);
        state.control("resume", owner, 0);
        state.control("resume", owner, 0);
        expect(runs).toBe(1);
        await state.run("work", () => {
            runs++;
        });
        expect(runs).toBe(2);
    });

    test("a different owner cannot release or seal a lease", () => {
        const state = new PiMaintenance(() => 100);
        state.control("pause", owner, 1_000);
        for (const action of ["pause", "resume", "seal"] as const) {
            expect(state.control(action, "other-owner", 1_000)).toEqual({
                paused: true,
                blockers: ["maintenance_owned"],
            });
        }
    });

    test("lease expires at its deadline, not one millisecond early", () => {
        let now = 100;
        const state = new PiMaintenance(() => now);
        state.control("pause", owner, 1_000);
        now = 999;
        expect(state.isPaused()).toBe(true);
        now = 1_000;
        expect(state.isPaused()).toBe(false);
    });

    test("renewal extends only a reversible lease", () => {
        let now = 100;
        const state = new PiMaintenance(() => now);
        state.control("pause", owner, 1_000);
        now = 900;
        state.control("pause", owner, 1_500);
        now = 1_000;
        expect(state.isPaused()).toBe(true);
        state.control("seal", owner, 0);
        expect(state.control("pause", owner, 1_800).blockers).toEqual(["maintenance_sealed"]);
    });

    test("seal requires pause and no accepted work", async () => {
        const state = new PiMaintenance(() => 100);
        expect(state.control("seal", owner, 0).blockers).toEqual(["maintenance_not_paused"]);
        const pending = deferred();
        const job = state.run("job", () => pending.promise);
        state.control("pause", owner, 1_000);
        expect(state.control("seal", owner, 0).blockers).toContain("maintenance_busy");
        pending.resolve();
        await job;
        expect(state.control("seal", owner, 0)).toEqual({ paused: true, blockers: [] });
    });

    test("seal is sticky after coordinator loss and cannot auto-resume", () => {
        let now = 100;
        const state = new PiMaintenance(() => now);
        state.control("pause", owner, 1_000);
        state.control("seal", owner, 0);
        now = 100_000;
        expect(state.isPaused()).toBe(true);
        expect(state.control("resume", owner, 0).blockers).toEqual(["maintenance_sealed"]);
        expect(state.control("seal", owner, 0).blockers).toEqual([]);
    });

    test("invalid or overlong lease cannot pause work", () => {
        const state = new PiMaintenance(() => 100);
        for (const deadline of [NaN, Infinity, 100, 60_101]) {
            expect(state.control("pause", owner, deadline)).toEqual({
                paused: false,
                blockers: ["invalid_maintenance_lease"],
            });
        }
    });
    test("policy activity survives empty probes without treating scheduler checks as tasks", async () => {
        const state = new PiMaintenance();
        const initial = state.getActivityRevision();
        await state.run("scheduled_maintenance", () => state.run("project_maintenance", () => {}));
        expect(state.getActivityRevision()).toBe(initial);
        const pending = deferred();
        const job = state.run("historian", () => pending.promise);
        expect(state.getActivityRevision()).toBe(initial + 1);
        pending.resolve();
        await job;
        expect(state.getActivityRevision()).toBe(initial + 2);
        state.control("probe", owner, 0);
        expect(state.getActivityRevision()).toBe(initial + 2);
    });
});
