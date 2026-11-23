import { describe, expect, it } from "bun:test";
import { isTransientHistorianRunFailure as runFailure } from "./pi-historian-runner";
import type { SubagentRunResult } from "./subagent-runner";

type Failure = Extract<SubagentRunResult, { ok: false }>;

function failed(error: string): Failure {
	// Use the real failure enum, not a fictitious model_cooldown reason.
	return { ok: false, reason: "model_failed", error, durationMs: 1 };
}

describe("G1 reported cooldown uses the existing error-text contract", () => {
	for (const marker of ["model_cooldown", "MODEL_COOLDOWN"]) {
		it(`does not short-retry a genuine model_failed result with ${marker}`, () => {
			expect(
				runFailure(failed(`429 ${marker}: fixture pool cooling down`)),
			).toBe(false);
		});
	}
	it("preserves normal model_failed 429 retry", () => {
		expect(runFailure(failed("429 fixture rate limit"))).toBe(true);
	});
	it("preserves caller abort without retry", () => {
		expect(
			runFailure({
				ok: false,
				reason: "abort",
				error: "429 fixture",
				durationMs: 1,
			}),
		).toBe(false);
	});
	it("preserves the existing structured timeout retry", () => {
		expect(
			runFailure({
				ok: false,
				reason: "timeout",
				error: "fixture timeout",
				durationMs: 1,
			}),
		).toBe(true);
	});
	it("preserves a non-transient invalid prompt", () => {
		expect(runFailure(failed("400 invalid request fixture"))).toBe(false);
	});
});
