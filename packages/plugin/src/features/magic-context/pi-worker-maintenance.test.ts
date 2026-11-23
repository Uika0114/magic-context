import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { autoSearchTestSnapshot } from "../../hooks/magic-context/auto-search-snapshot.fixture";
import {
    disposeIdleAutoSearchWorkers,
    getAutoSearchWorkerStats,
    queueAutoSearchBackfill,
    searchAutoHint,
} from "../../hooks/magic-context/auto-search-worker-client";
import { runSessionWarmupWorker } from "../../hooks/magic-context/raw-ordinal-warmup";
import { _resetHarnessForTesting, setHarness } from "../../shared/harness";
import { Database } from "../../shared/sqlite";
import { createTestTempDir } from "../../shared/test-temp-dir";
import { createChunkEmbeddingWriter } from "./chunk-embedding-writer";
import { prepareMarkerCandidateBasis } from "./compaction-marker-candidates";
import * as embedding from "./memory/embedding";
import {
    __setMigrationWorkerEntryForTests,
    runMigrationsOffThread,
} from "./migration-worker-client";
import { runMigrations } from "./migrations";
import { PiMaintenance, piMaintenance } from "./pi-maintenance";
import { initializeDatabase } from "./storage-db";

let state: PiMaintenance;
let fixture: ReturnType<typeof createTestTempDir>;
let db: Database;
let path: string;
let restore: () => void;
const owner = "worker-fixture";
const blockers = () => state.control("probe", owner, 0).blockers;
const pause = () => state.control("pause", owner, Date.now() + 30_000);
const seal = () => state.control("seal", owner, 0).blockers;

beforeEach(() => {
    // Use a separate instance: successful seal is sticky for the process ledger.
    state = new PiMaintenance();
    const reserve = spyOn(piMaintenance, "reserve").mockImplementation(state.reserve.bind(state));
    const paused = spyOn(piMaintenance, "isPaused").mockImplementation(state.isPaused.bind(state));
    restore = () => {
        reserve.mockRestore();
        paused.mockRestore();
    };
    _resetHarnessForTesting();
    setHarness("pi");
    fixture = createTestTempDir("mc-worker-maintenance-");
    path = join(fixture.dir, "context.db");
    db = new Database(path);
    initializeDatabase(db);
    runMigrations(db);
});
afterEach(() => {
    __setMigrationWorkerEntryForTests(null);
    disposeIdleAutoSearchWorkers();
    restore();
    _resetHarnessForTesting();
    db.close();
    fixture.cleanup();
});
async function drain() {
    const until = Date.now() + 5000;
    while (blockers().length && Date.now() < until) await Bun.sleep(5);
    expect(blockers()).toEqual([]);
}

test("a detached Pi hint remains busy after its deadline; an idle search pool can seal", async () => {
    const gate = Promise.withResolvers<null>();
    const entered = Promise.withResolvers<void>();
    const deadline = new AbortController();
    const hint = searchAutoHint(db, "turn", "/fixture", "remember the cache", {
        signal: deadline.signal,
        sources: ["message"],
        chunkPoolWarmOnly: true,
        chunkModelIdOverride: "model",
        isEmbeddingRuntimeEnabled: () => true,
        embedQuery: () => {
            entered.resolve();
            return gate.promise;
        },
    });
    try {
        await entered.promise;
        deadline.abort();
        expect(await hint).toEqual([]);
        pause();
        expect(blockers()).toContain("auto_search_worker");
        expect(seal()).toContain("maintenance_busy");
        const created = getAutoSearchWorkerStats().created;
        await expect(searchAutoHint(db, "other", "/other", "new root", {})).rejects.toThrow(
            "paused",
        );
        expect(getAutoSearchWorkerStats().created).toBe(created);
    } finally {
        gate.resolve(null);
    }
    await drain();
    expect(seal()).toEqual([]);
}, 15000);

test("the Pi worker warms a cold chunk pool; unchanged periodic checks leave policy activity alone", async () => {
    db.prepare(`INSERT INTO compartments
        (session_id,sequence,start_message,end_message,start_message_id,end_message_id,title,content,p1,created_at)
        VALUES ('session',0,1,2,'u1','a2','cache wiring','stored','stored',1)`).run();
    db.prepare(`INSERT INTO compartment_chunk_embeddings
        (compartment_id,session_id,project_path,window_index,start_ordinal,end_ordinal,chunk_hash,model_id,dims,vector,harness,created_at)
        VALUES ((SELECT id FROM compartments LIMIT 1),'session','/fixture',0,1,2,'hash','model',2,?,'pi',1)`).run(
        new Uint8Array(new Float32Array([1, 0]).buffer),
    );
    const refreshed = spyOn(piMaintenance, "noteActivity").mockImplementation(() =>
        state.noteActivity(),
    );
    const search = () =>
        searchAutoHint(db, "session", "/fixture", "cache wiring history", {
            sources: ["message"],
            chunkPoolWarmOnly: true,
            chunkModelIdOverride: "model",
            isEmbeddingRuntimeEnabled: () => true,
            embedQuery: async () => new Float32Array([1, 0]),
        });
    try {
        expect((await search()).some((row) => row.source === "compartment")).toBe(false);
        const deadline = Date.now() + 3000;
        while (!refreshed.mock.calls.length && Date.now() < deadline) await Bun.sleep(5);
        expect(refreshed).toHaveBeenCalledTimes(1);
        expect((await search()).some((row) => row.source === "compartment")).toBe(true);
        const revision = state.getActivityRevision();
        await Bun.sleep(5100);
        expect(state.getActivityRevision()).toBe(revision);
        pause();
        await drain();
        expect(seal()).toEqual([]);
    } finally {
        refreshed.mockRestore();
    }
}, 15000);

test("backfill queued before pause can dispatch after pause, including its independent embedding", async () => {
    const project = "/fixture";
    const snapshot = spyOn(embedding, "getProjectEmbeddingSnapshot").mockReturnValue(
        autoSearchTestSnapshot(project),
    );
    const gate = Promise.withResolvers<null>();
    const entered = Promise.withResolvers<void>();
    const embed = spyOn(embedding, "embedTextForProject").mockImplementation(async () => {
        entered.resolve();
        return gate.promise;
    });
    try {
        const job = queueAutoSearchBackfill(db, "accepted", project, "query");
        pause();
        expect(blockers()).toContain("auto_search_backfill");
        await entered.promise;
        expect(blockers()).toContain("auto_search_backfill_worker");
        expect(seal()).toContain("maintenance_busy");
        const created = getAutoSearchWorkerStats().created;
        await queueAutoSearchBackfill(db, "rejected", project, "new root");
        expect(getAutoSearchWorkerStats().created).toBe(created);
        gate.resolve(null);
        await job;
        await drain();
        expect(seal()).toEqual([]);
    } finally {
        gate.resolve(null);
        embed.mockRestore();
        snapshot.mockRestore();
    }
}, 15000);

test("the writable chunk lease spans the SQLite write and resource close, not the idle thread", async () => {
    db.exec("PRAGMA busy_timeout=2000");
    const writer = createChunkEmbeddingWriter(db)!;
    const blocker = new Database(path);
    try {
        blocker.exec("BEGIN IMMEDIATE");
        const write = writer.project("/synthetic", "session");
        pause();
        expect(() => createChunkEmbeddingWriter(db)).toThrow("paused");
        expect(blockers()).toContain("chunk_embedding_writer");
        expect(seal()).toContain("maintenance_busy");
        blocker.exec("COMMIT");
        await write;
        expect(blockers()).toContain("chunk_embedding_writer");
    } finally {
        blocker.close();
        await writer.close();
    }
    await drain();
    expect(seal()).toEqual([]);
});

test.each([
    "done",
    "failed",
])("boot migration (%s), marker and warmup hold real worker leases through shutdown", async (result) => {
    db.exec("CREATE TABLE message(id TEXT PRIMARY KEY, session_id TEXT, data TEXT)");
    const entry = join(fixture.dir, "controlled.mjs");
    writeFileSync(
        entry,
        `import { parentPort, workerData } from "node:worker_threads";
        import { existsSync } from "node:fs";
        const path = workerData.path ?? workerData.dbPath;
        if (workerData.dbPath) {
            parentPort.postMessage({ type: "ready" });
            parentPort.postMessage({ type: ${JSON.stringify(result)}, message: "synthetic migration failure" });
        } else parentPort.postMessage({ kind: "accepted" });
        const timer = setInterval(() => {
            if (!existsSync(path + ".release")) return;
            clearInterval(timer);
            if (workerData.sessionId === "marker") parentPort.postMessage({ kind: "candidates", snapshot: { ids: [], frontier: null } });
            if (workerData.sessionId === "warm") parentPort.postMessage({ kind: "exact-ordinal-ids", ids: [] });
            parentPort.close();
        }, 10);`,
    );
    const url = pathToFileURL(entry);
    __setMigrationWorkerEntryForTests(url);
    const migration = runMigrationsOffThread({
        dbPath: path,
        busyTimeoutMs: 20,
        sqlitePragmaConfig: { cacheSizeMb: 64, mmapSizeMb: 0 },
    });
    const marker = prepareMarkerCandidateBasis(db, "marker", { entry: url, references: false });
    const warm = runSessionWarmupWorker(
        { path, sessionId: "warm", exactOrdinalIds: [] },
        { entry: url },
    );
    if (result === "done") expect(await migration).toBe("migrated");
    else await expect(migration).rejects.toThrow("synthetic migration failure");
    try {
        pause();
        expect(blockers().sort()).toEqual(["marker_worker", "migration_worker", "warmup_worker"]);
        expect(seal()).toContain("maintenance_busy");
    } finally {
        writeFileSync(path + ".release", "1");
    }
    expect(await marker).toBe(true);
    expect(await warm).toEqual({ exactOrdinalIds: [] });
    await drain();
    expect(seal()).toEqual([]);
});

test("OpenCode/Omp worker dispatch does not consult a paused Pi ledger", async () => {
    pause();
    for (const harness of ["opencode", "omp"] as const) {
        _resetHarnessForTesting();
        setHarness(harness);
        const writer = createChunkEmbeddingWriter(db)!;
        try {
            await writer.project("/synthetic", harness);
        } finally {
            await writer.close();
        }
    }
    expect(state.getActivityRevision()).toBe(0);
    expect(seal()).toEqual([]);
});
