import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
    isPiMaintenancePaused,
    piMaintenance,
    withPiMaintenanceWork,
} from "../features/magic-context/pi-maintenance";

const path = `${import.meta.dir}/dream-timer.ts`;

function fixture() {
    const source = readFileSync(path, "utf8");
    const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const names = [
        "runTick",
        "persistTickOutcome",
        "runProjectMaintenance",
        "runProjectMaintenanceImpl",
    ];
    const functions = ast.statements.filter(
        (node) => ts.isFunctionDeclaration(node) && names.includes(node.name?.text ?? ""),
    );
    expect(functions).toHaveLength(source.includes("function runProjectMaintenanceImpl(") ? 4 : 3);
    const globalGate = Promise.withResolvers<void>();
    const projectGate = Promise.withResolvers<void>();
    const sweepGate = Promise.withResolvers<void>();
    const state = {
        opened: 0,
        globalCalls: 0,
        projectCalls: [] as string[],
        ensureCalls: 0,
        sweepCalls: 0,
        optimized: 0,
        outcome: null as unknown,
        outcomeBlockers: [] as string[],
        warnings: [] as unknown[][],
    };
    const reg = {
        directory: "/fixture/project",
        projectIdentity: "git:timer-test",
        dreamerConfig: { disable: false },
        ensureRegistered: async () => {
            state.ensureCalls += 1;
            await projectGate.promise;
        },
    };
    const stages = {
        runMessageHistoryMaintenance: async () => {
            state.globalCalls += 1;
            await globalGate.promise;
        },
        runProjectMaintenance: async (value: typeof reg) => {
            state.projectCalls.push(value.projectIdentity);
        },
    };
    const sandbox = {
        tickInFlight: false,
        Error,
        isPiMaintenancePaused,
        withPiMaintenanceWork,
        registeredProjects: new Map([[reg.directory, reg]]),
        tickStages: stages,
        openTimerDatabaseOrNull: () => {
            state.opened += 1;
            return {};
        },
        clearDreamerTickFailure: () => {
            state.outcome = "healthy";
            state.outcomeBlockers = piMaintenance.control("probe", "timer-test", 0).blockers;
        },
        recordDreamerTickFailure: (_db: unknown, value: unknown) => {
            state.outcome = value;
        },
        log: (...args: unknown[]) => state.warnings.push(args),
        getErrorMessage: (error: unknown) => String(error),
        runSqliteOptimize: () => {
            state.optimized += 1;
        },
        scheduleInitialProjectRun: () => undefined,
        getProjectEmbeddingSnapshot: () => undefined,
        embedUnembeddedMemoriesForProject: () => {
            throw new Error("embedding unavailable in this fixture");
        },
        sweepProject: async () => {
            state.sweepCalls += 1;
            await sweepGate.promise;
        },
    };
    const text = functions.map((node) => node.getText(ast)).join("\n");
    const script = ts.transpileModule(`${text}\n({runTick,runProjectMaintenance});`, {
        compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.None },
    }).outputText;
    const run = runInNewContext(script, sandbox) as {
        runTick: (origin: "startup" | "interval") => void;
        runProjectMaintenance: (value: typeof reg, origin: "interval", db: object) => Promise<void>;
    };
    return { ...state, state, stages, reg, run, globalGate, projectGate, sweepGate };
}

async function until(check: () => boolean) {
    for (let i = 0; i < 50 && !check(); i += 1) await Promise.resolve();
    expect(check()).toBe(true);
}

function pause() {
    piMaintenance.control("pause", "timer-test", Date.now() + 10_000);
}

async function release(value: ReturnType<typeof fixture>) {
    value.globalGate.resolve();
    value.projectGate.resolve();
    value.sweepGate.resolve();
    await until(() => piMaintenance.control("probe", "timer-test", 0).blockers.length === 0);
    piMaintenance.control("resume", "timer-test", 0);
}

describe("dream-timer maintenance wiring", () => {
    test("denies new ticks before DB open and project dispatch", async () => {
        const value = fixture();
        pause();
        try {
            value.run.runTick("startup");
            value.run.runTick("interval");
            await Promise.resolve();
            expect(value.state.opened).toBe(0);
            expect(value.state.globalCalls).toBe(0);
            expect(value.state.projectCalls).toEqual([]);
            expect(value.state.optimized).toBe(0);
        } finally {
            await release(value);
        }
    });

    test("counts accepted ticks through persisted outcome and optimizer", async () => {
        const value = fixture();
        try {
            value.run.runTick("interval");
            await until(() => value.state.globalCalls === 1);
            pause();
            expect(piMaintenance.control("probe", "timer-test", 0).blockers).toEqual([
                "scheduled_maintenance",
            ]);
            expect(piMaintenance.control("seal", "timer-test", 0).blockers).toEqual([
                "scheduled_maintenance",
                "maintenance_busy",
            ]);
            value.run.runTick("interval");
            expect(value.state.opened).toBe(1);
            value.globalGate.resolve();
            await until(() => value.state.optimized === 1);
            expect(value.state.projectCalls).toEqual([value.reg.projectIdentity]);
            expect(value.state.outcome).toBe("healthy");
            expect(value.state.outcomeBlockers).toContain("scheduled_maintenance");
        } finally {
            await release(value);
        }
    });

    test("retains failure diagnostics and dispatches projects after a failed stage", async () => {
        const value = fixture();
        value.stages.runMessageHistoryMaintenance = async () => {
            throw new Error("synthetic cleanup failure");
        };
        try {
            value.run.runTick("interval");
            await until(() => value.state.optimized === 1);
            expect(value.state.projectCalls).toEqual([value.reg.projectIdentity]);
            expect(value.state.outcome).toMatchObject({
                stage: "message-history maintenance",
                message: "Error: synthetic cleanup failure",
            });
            expect(value.state.warnings.flat().join(" ")).toContain("synthetic cleanup failure");
        } finally {
            await release(value);
        }
    });

    test("rejects new project roots before registration or provider sampling", async () => {
        const value = fixture();
        pause();
        let pending: Promise<void> | undefined;
        try {
            pending = value.run.runProjectMaintenance(value.reg, "interval", {});
            await Promise.resolve();
            expect(value.state.ensureCalls).toBe(0);
            expect(value.state.sweepCalls).toBe(0);
        } finally {
            await release(value);
            await pending;
        }
    });

    test("accepted project work remains busy until the final sweep completes", async () => {
        const value = fixture();
        let pending: Promise<void> | undefined;
        try {
            pending = value.run.runProjectMaintenance(value.reg, "interval", {});
            await until(() => value.state.ensureCalls === 1);
            pause();
            expect(piMaintenance.control("probe", "timer-test", 0).blockers).toEqual([
                "project_maintenance",
            ]);
            expect(piMaintenance.control("seal", "timer-test", 0).blockers).toEqual([
                "project_maintenance",
                "maintenance_busy",
            ]);
            value.projectGate.resolve();
            await until(() => value.state.sweepCalls === 1);
            expect(piMaintenance.control("probe", "timer-test", 0).blockers).toEqual([
                "project_maintenance",
            ]);
            value.sweepGate.resolve();
            await pending;
            expect(piMaintenance.control("probe", "timer-test", 0).blockers).toEqual([]);
        } finally {
            await release(value);
            await pending;
        }
    });

    test("failed project work keeps its error and releases its reservation", async () => {
        const value = fixture();
        const error = new Error("synthetic registration failure");
        value.reg.ensureRegistered = async () => {
            throw error;
        };
        try {
            await expect(value.run.runProjectMaintenance(value.reg, "interval", {})).rejects.toBe(
                error,
            );
            expect(value.state.sweepCalls).toBe(0);
            expect(piMaintenance.control("probe", "timer-test", 0).blockers).toEqual([]);
        } finally {
            await release(value);
        }
    });
});
