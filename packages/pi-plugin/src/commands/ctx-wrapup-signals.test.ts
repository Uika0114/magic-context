import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Regression coverage for the "/ctx-wrapup reported success but nothing
 * materialized" bug (pi-web session 01a06d01, 2026-09-06).
 *
 * Symptom: after a manual low-pressure /ctx-wrapup, the queued drops sat in
 * pending_ops indefinitely and the compacted history never entered the
 * prompt, despite the success copy promising "materializes on your next
 * message".
 *
 * Root cause: wrapup's onPublished used signalPiDeferredMaterialization,
 * which is only consumed on execute/force-band passes (OpenCode parity for
 * BACKGROUND historian publications). A manual wrapup is an explicit user
 * command — /ctx-flush precedent (ctx-flush-signals.test.ts) shows the
 * flush-grade signal materializes pending ops on the next pass regardless
 * of pressure. Cross-process signal loss (pi-web RPC rebuild / restart) is
 * covered separately by the startup rehydration in index.ts.
 *
 * Source-inspection test rather than a runtime mock because the contract is
 * structural (which signals onPublished calls) — same pattern as
 * ctx-flush-signals.test.ts and historian-publish-signals.test.ts.
 */

const PATH = join(import.meta.dir, "ctx-wrapup.ts");
const SRC = readFileSync(PATH, "utf8");

// Strip comments so the contract checks look at code only — comments
// legitimately reference signal names to explain WHY they're called.
const codeOnly = SRC.split("\n")
	.filter((line) => !line.trim().startsWith("//"))
	.join("\n");

describe("/ctx-wrapup signal contract", () => {
	test("onPublished calls signalPiPendingMaterialization (flush-grade, pressure-independent)", () => {
		expect(codeOnly).toContain("signalPiPendingMaterialization(sessionId)");
	});

	test("onPublished does NOT use the deferred materialization signal", () => {
		// The deferred signal waits for the 85% force band — exactly the gap
		// that left a low-pressure manual wrapup unmaterialized forever.
		expect(codeOnly).not.toContain("signalPiDeferredMaterialization");
	});

	test("onPublished keeps the deferred history-refresh signal", () => {
		expect(codeOnly).toContain("signalPiDeferredHistoryRefresh(sessionId)");
	});
});
