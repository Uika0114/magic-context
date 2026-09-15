import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("Pi startup rehydration signal contract", () => {
	it("rehydrates pending Pi marker sessions into history and materialization signals", () => {
		const source = readFileSync(join(import.meta.dir, "index.ts"), "utf8");
		const block = source.slice(
			source.indexOf("const pendingPiMarkerSessions"),
			source.indexOf("const pendingOpsSessions"),
		);
		const helper = source.slice(
			source.indexOf("function signalPiDeferredCompactionMarkerDrain"),
			source.indexOf("export function persistPiMessageEndModelMeta"),
		);
		expect(block).toContain("signalPiDeferredCompactionMarkerDrain(sid)");
		expect(helper).toContain("signalPiDeferredHistoryRefresh(sessionId)");
		expect(helper).toContain("signalPiDeferredMaterialization(sessionId)");
		expect(block).not.toContain("signalPiPendingMaterialization(sid)");
		expect(helper).not.toContain("signalPiPendingMaterialization(sessionId)");
	});

	it("rehydrates sessions with queued pending ops into the flush-grade materialization signal", () => {
		// Regression: the process-local materialization signal is lost on
		// restart and on RPC/multi-process hosts (pi-web) rebuilding a session
		// runtime in a fresh process — queued drops then sat in pending_ops
		// until the force band (or forever in low-pressure sessions), even
		// though /ctx-wrapup had already reported success. The boot path
		// re-arms the flush-grade signal from durable pending_ops rows. A new
		// runtime does not by itself prove the provider's prefix cache expired.
		// The single-session rebuild case is covered by context-handler.test.ts
		// ("materializes queued drops on the first low-pressure pass after startup
		// rehydration"); startup-rehydration-context.test.ts characterizes the
		// separate effect on another still-live session with a valid cache TTL.
		const source = readFileSync(join(import.meta.dir, "index.ts"), "utf8");
		const block = source.slice(
			source.indexOf("const pendingOpsSessions"),
			source.indexOf(
				"Magic Context (pi) failed to rehydrate deferred Pi signals",
			),
		);
		expect(block).toContain("getSessionsWithPendingOps(db)");
		expect(block).toContain("signalPiPendingMaterialization(sid)");
		expect(source).toMatch(
			/from\s+"@magic-context\/core\/features\/magic-context\/storage"/,
		);
		expect(source).toContain("getSessionsWithPendingOps,");
	});
});
