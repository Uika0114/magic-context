import type { Worker } from "node:worker_threads";
import { getHarness } from "../../shared/harness";
import { piMaintenance } from "./pi-maintenance";

export function reservePiWorker(kind: string) {
    return getHarness() === "pi" ? piMaintenance.reserve(kind) : undefined;
}

/** A reusable worker's exit is per job, after that job has closed its resources. */
export function startPiWorker(kind: string, spawn: () => Worker): Worker {
    const job = reservePiWorker(kind);
    try {
        const worker = spawn();
        if (job) worker.once("exit", job.finish);
        return worker;
    } catch (error) {
        job?.finish();
        throw error;
    }
}
