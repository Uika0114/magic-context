import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
	isMainThread,
	parentPort,
	Worker,
	workerData,
} from "node:worker_threads";
import { setHarness } from "@magic-context/core/shared/harness";
import {
	createSqliteTurnDatabase,
	Database,
	guardSqliteTransformPass,
	isTransientSqliteError,
	withSqliteTransformPass,
	withSqliteTurnDeadline,
} from "@magic-context/core/shared/sqlite";
import { commitPiCompactionModeRecord } from "./compaction-off-pi";
import {
	PI_CONTEXT_BUDGET,
	PiContextBudget,
	PiContextDeadlineError,
} from "./pi-context-budget";

async function holdWriter(): Promise<void> {
	const { path, expiry } = workerData as {
		path: string;
		expiry: SharedArrayBuffer;
	};
	const port = parentPort;
	if (!port) throw new Error("Missing fixture parent");
	const db = new Database(path);
	try {
		db.exec("BEGIN IMMEDIATE");
		const released = once(port, "message");
		port.postMessage("locked");
		const [expire] = (await released) as [boolean];
		await new Promise<void>((resolve) => setTimeout(resolve, 60));
		// The writer is still holding the real WAL lock when the turn expires.
		// Advance the monotonic test clock before releasing it, not with a
		// wall-clock timing assertion that depends on Windows scheduling.
		if (expire) Atomics.store(new Int32Array(expiry), 0, 1);
		db.exec("ROLLBACK");
	} finally {
		db.close();
	}
}

async function runCase(
	root: string,
	name: "uncontended" | "released" | "late-release" | "held" | "expired",
) {
	const directory = mkdtempSync(join(root, "mode-"));
	const path = join(directory, "context.db");
	const expiry = new SharedArrayBuffer(4);
	const clock = new Int32Array(expiry);
	Atomics.store(clock, 0, name === "expired" ? 1 : 0);
	const db = createSqliteTurnDatabase(path);
	let worker: Worker | undefined;
	let workerExit: Promise<unknown> | undefined;
	let releaseSent = false;
	try {
		db.exec(`
			PRAGMA journal_mode=WAL;
			PRAGMA busy_timeout=5000;
			CREATE TABLE session_meta (session_id TEXT PRIMARY KEY, compaction_mode_record TEXT);
			INSERT INTO session_meta VALUES ('synthetic', 'off');
		`);
		const journal = db.prepare("PRAGMA journal_mode").get() as {
			journal_mode: string;
		};
		if (journal.journal_mode !== "wal")
			throw new Error("Expected a real WAL store");
		if (name !== "uncontended" && name !== "expired") {
			worker = new Worker(new URL(import.meta.url), {
				workerData: { path, expiry },
			});
			workerExit = once(worker, "exit");
			const [message] = await once(worker, "message");
			if (message !== "locked") throw new Error("Fixture writer did not lock");
		}
		const remaining = name === "held" ? 25 : 700;
		const budget = new PiContextBudget(
			0,
			() => PI_CONTEXT_BUDGET.workMs - (Atomics.load(clock, 0) ? 0 : remaining),
		);
		let error: "deadline" | "busy" | null = null;
		try {
			if (worker && name !== "held") {
				worker.postMessage(name === "late-release");
				releaseSent = true;
			}
			await withSqliteTurnDeadline(
				() =>
					Math.max(
						0,
						budget.remainingOutcome() - PI_CONTEXT_BUDGET.completionReserveMs,
					),
				() =>
					withSqliteTransformPass(() => {
						guardSqliteTransformPass({
							assert: budget.assert,
							remainingMs: budget.remainingWork,
						});
						commitPiCompactionModeRecord(db, "synthetic", "on");
						budget.assert();
					}),
			);
		} catch (cause) {
			if (cause instanceof PiContextDeadlineError) error = "deadline";
			else if (isTransientSqliteError(cause)) error = "busy";
			else throw cause;
		}
		const { mode } = db
			.prepare(
				"SELECT compaction_mode_record AS mode FROM session_meta WHERE session_id = 'synthetic'",
			)
			.get() as { mode: string };
		return { name, mode, error };
	} finally {
		if (worker && !releaseSent) worker.postMessage(false);
		await workerExit;
		db.close();
		rmSync(directory, { recursive: true });
	}
}

if (!isMainThread) {
	await holdWriter();
} else {
	const root = process.argv[2];
	if (!root || process.env.NODE_ENV !== "test")
		throw new Error("Missing isolated fixture root");
	setHarness("pi");
	const results = [];
	for (const name of [
		"uncontended",
		"released",
		"late-release",
		"held",
		"expired",
	] as const) {
		results.push(await runCase(root, name));
	}
	console.log(
		JSON.stringify({
			node: process.versions.node,
			bun: process.versions.bun ?? null,
			results,
		}),
	);
}
