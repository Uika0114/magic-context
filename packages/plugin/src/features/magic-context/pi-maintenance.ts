import { AsyncLocalStorage } from "node:async_hooks";

/** Pi's process-local maintenance fence. No timers/resources start on import. */
export class PiMaintenance {
    private owner: string | null = null;
    private expiresAt = 0;
    private sealed = false;
    private readonly active = new Map<string, number>();
    private activityRevision = 0;

    /** Policy activity is separate from the close fence: empty scheduler checks still drain. */
    noteActivity(): void {
        this.activityRevision += 1;
    }

    getActivityRevision(): number {
        return this.activityRevision;
    }
    private readonly scope = new AsyncLocalStorage<{ active: boolean }>();
    private readonly now: () => number;

    constructor(now: () => number = Date.now) {
        this.now = now;
    }

    isPaused(): boolean {
        this.expire();
        return this.owner !== null && !this.scope.getStore()?.active;
    }

    async run<T>(kind: string, work: () => T | Promise<T>, shutdown = false): Promise<T> {
        return this.runValue(kind, work, shutdown);
    }

    /** Reserve before dispatch. Restore only this scope for accepted continuations. */
    reserve(kind: string, shutdown = false) {
        if (!shutdown && this.isPaused())
            throw new Error("Magic Context is paused for maintenance");
        const resetsIdle = kind !== "scheduled_maintenance" && kind !== "project_maintenance";
        if (resetsIdle) this.noteActivity();
        this.active.set(kind, (this.active.get(kind) ?? 0) + 1);
        const scope = { active: true };
        const finish = () => {
            scope.active = false;
            if (resetsIdle) this.noteActivity();
            const count = this.active.get(kind) ?? 1;
            if (count === 1) this.active.delete(kind);
            else this.active.set(kind, count - 1);
        };
        return { run: <T>(work: () => T): T => this.scope.run(scope, work), finish };
    }

    /** Preserve synchronous hook contracts while counting returned promises. */
    runValue<T>(kind: string, work: () => T, shutdown = false): T {
        const { run, finish } = this.reserve(kind, shutdown);
        return run(() => {
            try {
                const result = work();
                if (
                    result != null &&
                    typeof (result as unknown as PromiseLike<unknown>).then === "function"
                ) {
                    return Promise.resolve(result).finally(finish) as T;
                }
                finish();
                return result;
            } catch (error) {
                finish();
                throw error;
            }
        });
    }

    control(
        action: "probe" | "pause" | "resume" | "seal",
        owner: string,
        expiresAt: number,
    ): { paused: boolean; blockers: string[] } {
        this.expire();
        let failure: string | undefined;
        if (action !== "probe" && this.owner !== null && this.owner !== owner) {
            failure = "maintenance_owned";
        } else if (action === "pause") {
            if (this.sealed) failure = "maintenance_sealed";
            else if (
                !Number.isFinite(expiresAt) ||
                expiresAt <= this.now() ||
                expiresAt > this.now() + 60_000
            ) {
                failure = "invalid_maintenance_lease";
            } else {
                this.owner = owner;
                this.expiresAt = expiresAt;
            }
        } else if (action === "resume") {
            if (this.sealed) failure = "maintenance_sealed";
            else {
                this.owner = null;
                this.expiresAt = 0;
            }
        } else if (action === "seal") {
            if (this.owner !== owner) failure = "maintenance_not_paused";
            else if (this.active.size > 0) failure = "maintenance_busy";
            else {
                this.sealed = true;
                this.expiresAt = 0;
            }
        }
        return {
            paused: this.owner !== null,
            blockers: [...this.active.keys(), ...(failure ? [failure] : [])],
        };
    }

    private expire(): void {
        if (this.owner !== null && !this.sealed && this.now() >= this.expiresAt) {
            this.owner = null;
            this.expiresAt = 0;
        }
    }
}

// A reload can retain older work. Reuse the ledger rather than reporting a new
// empty module's counters as proof that the previous runtime is idle.
const KEY = Symbol.for("magic-context.pi.maintenance.v1");
const globals = globalThis as Record<symbol, unknown>;
export const piMaintenance = (globals[KEY] ??= new PiMaintenance()) as PiMaintenance;

export function isPiMaintenancePaused(): boolean {
    return piMaintenance.isPaused();
}

export function withPiMaintenanceWork<T>(kind: string, work: () => T | Promise<T>): Promise<T> {
    return piMaintenance.run(kind, work);
}
