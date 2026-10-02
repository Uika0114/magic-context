import { describe, expect, it } from "bun:test";
import { getPiHistorianRetryDelayMs } from "./pi-historian-runner";

function delay(
	failureCount: number,
	lastFailureAt: number | null,
	now = 1_000_000,
): number {
	const state: Parameters<typeof getPiHistorianRetryDelayMs>[0] = {
		failureCount,
		lastFailureAt,
		lastError: failureCount > 0 ? "fixture failure" : null,
	};
	return getPiHistorianRetryDelayMs(state, now);
}

describe("G1 persisted Pi historian failure cooldown", () => {
	it("does not delay a healthy state even with an old timestamp", () => {
		expect(delay(0, 1_000_000)).toBe(0);
	});

	it("does not invent a cooldown for legacy failures without a timestamp", () => {
		expect(delay(4, null)).toBe(0);
	});

	it("waits a full minute after the first failure", () => {
		expect(delay(1, 1_000_000)).toBe(60_000);
		expect(delay(1, 940_001)).toBe(1);
	});

	it("expires exactly at the persisted deadline", () => {
		expect(delay(1, 940_000)).toBe(0);
		expect(delay(1, 939_999)).toBe(0);
	});

	it("increases exponentially but never adds more than fifteen minutes", () => {
		for (const [count, expected] of [
			[1, 60_000],
			[2, 120_000],
			[3, 240_000],
			[4, 480_000],
			[5, 900_000],
			[100, 900_000],
		] as const) {
			expect(delay(count, 1_000_000)).toBe(expected);
		}
	});

	it("derives the same remaining delay after a runtime rebuild", () => {
		expect(delay(3, 900_000)).toBe(140_000);
		expect(delay(3, 900_000)).toBe(140_000);
	});
});
