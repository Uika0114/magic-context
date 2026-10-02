/// <reference types="bun-types" />

import { afterEach, describe, expect, it } from "bun:test";
import { _resetHarnessForTesting, setHarness } from "../../shared/harness";
import { Database } from "../../shared/sqlite";
import { closeQuietly } from "../../shared/sqlite-helpers";
import * as storageOps from "./storage-ops";
import {
    clearPendingOps,
    getPendingOps,
    getPendingOpsCount,
    queuePendingOp,
    removePendingOp,
} from "./storage-ops";

let db: Database;

function makeMemoryDatabase(): Database {
    const d = new Database(":memory:");
    d.exec(`
    CREATE TABLE IF NOT EXISTS pending_ops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT,
      tag_id INTEGER,
      operation TEXT,
      queued_at INTEGER,
      harness TEXT NOT NULL DEFAULT 'opencode'
    );
  `);
    return d;
}

afterEach(() => {
    if (db) closeQuietly(db);
    _resetHarnessForTesting();
});

describe("storage-ops", () => {
    describe("pending ops", () => {
        it("queues and returns drop ops in order", () => {
            db = makeMemoryDatabase();

            queuePendingOp(db, "ses-1", 1, "drop", 10);
            queuePendingOp(db, "ses-1", 2, "drop", 20);

            expect(getPendingOps(db, "ses-1")).toEqual([
                expect.objectContaining({ tagId: 1, operation: "drop", queuedAt: 10 }),
                expect.objectContaining({ tagId: 2, operation: "drop", queuedAt: 20 }),
            ]);
        });

        it("reports durable queue depth without loading pending-op rows", () => {
            db = makeMemoryDatabase();

            queuePendingOp(db, "ses-1", 1, "drop");
            queuePendingOp(db, "ses-1", 2, "drop");
            db.prepare(
                "INSERT INTO pending_ops (session_id, tag_id, operation, queued_at) VALUES (?, ?, ?, ?)",
            ).run("ses-1", 3, "noop", Date.now());

            expect(getPendingOpsCount(db, "ses-1")).toBe(3);
            expect(getPendingOpsCount(db, "ses-2")).toBe(0);
        });

        it("ignores unsupported pending-op rows", () => {
            db = makeMemoryDatabase();

            db.prepare(
                "INSERT INTO pending_ops (session_id, tag_id, operation, queued_at) VALUES (?, ?, ?, ?)",
            ).run("ses-1", 1, "noop", Date.now());
            queuePendingOp(db, "ses-1", 2, "drop");

            const ops = getPendingOps(db, "ses-1");

            expect(ops).toHaveLength(1);
            expect(ops[0]?.tagId).toBe(2);
            expect(ops[0]?.operation).toBe("drop");
        });

        it("clears and removes pending ops by session/tag", () => {
            db = makeMemoryDatabase();

            queuePendingOp(db, "ses-1", 1, "drop");
            queuePendingOp(db, "ses-1", 2, "drop");
            queuePendingOp(db, "ses-2", 3, "drop");

            removePendingOp(db, "ses-1", 1);
            expect(getPendingOps(db, "ses-1")).toHaveLength(1);

            clearPendingOps(db, "ses-1");
            expect(getPendingOps(db, "ses-1")).toEqual([]);
            expect(getPendingOps(db, "ses-2")).toHaveLength(1);
        });
    });

    describe("G1 pending operation recovery", () => {
        it("exports the durable session enumeration without a new schema", () => {
            expect(typeof storageOps.getSessionsWithPendingOps).toBe("function");
        });

        for (const harness of ["pi", "omp", "opencode", "opencode2"] as const) {
            it(`enumerates distinct pending sessions for ${harness} only`, () => {
                _resetHarnessForTesting();
                setHarness(harness);
                db = makeMemoryDatabase();
                queuePendingOp(db, "ses-1", 1, "drop", 10);
                queuePendingOp(db, "ses-1", 2, "drop", 20);
                queuePendingOp(db, "ses-2", 3, "drop", 30);
                const other = harness === "pi" ? "opencode" : "pi";
                db.prepare(
                    "INSERT INTO pending_ops (session_id, tag_id, operation, queued_at, harness) VALUES (?, ?, ?, ?, ?)",
                ).run("ses-foreign", 4, "drop", 40, other);

                const sessions = storageOps.getSessionsWithPendingOps(db);
                expect(sessions.toSorted()).toEqual(["ses-1", "ses-2"]);
                expect(sessions).not.toContain("ses-foreign");
                expect(getPendingOpsCount(db, "ses-1")).toBe(2);
                clearPendingOps(db, "ses-1");
                expect(storageOps.getSessionsWithPendingOps(db)).toEqual(["ses-2"]);
                clearPendingOps(db, "ses-2");
                expect(storageOps.getSessionsWithPendingOps(db)).toEqual([]);
            });
        }

        it("preserves durable DB errors rather than returning an empty recovery set", () => {
            const failingDb = {
                prepare: () => {
                    throw new Error("db-recovery-error");
                },
            } as unknown as Database;
            expect(() => storageOps.getSessionsWithPendingOps(failingDb)).toThrow(
                "db-recovery-error",
            );
        });
    });

    describe("error propagation", () => {
        it("throws when the database layer fails", () => {
            const failingDb = {
                prepare: () => {
                    throw new Error("db-error");
                },
            } as unknown as Database;

            expect(() => queuePendingOp(failingDb, "s", 1, "drop")).toThrow("db-error");
            expect(() => getPendingOps(failingDb, "s")).toThrow("db-error");
            expect(() => clearPendingOps(failingDb, "s")).toThrow("db-error");
            expect(() => removePendingOp(failingDb, "s", 1)).toThrow("db-error");
        });
    });
});
