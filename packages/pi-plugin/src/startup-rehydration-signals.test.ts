import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	clearContextHandlerSession,
	__test as internals,
} from "./context-handler";
import { signalPiDeferredCompactionMarkerDrain } from "./index";

// Narrow structural guard, not a substitute for the factory/SDK behavior test.
describe("D2 startup recovery wiring", () => {
	it("the Pi factory no longer imports or enumerates all pending sessions", () => {
		const source = readFileSync(join(import.meta.dir, "index.ts"), "utf8");
		expect(source).not.toContain("getSessionsWithPendingOps");
		expect(source).not.toContain("getSessionsWithPendingPiMarker");
	});

	it("live current-session marker publication still registers only soft work", () => {
		const id = "d2-live-marker";
		try {
			signalPiDeferredCompactionMarkerDrain(id);
			expect(internals.recoveryState(id)).toEqual({
				prepared: false,
				materialization: true,
				history: true,
				hard: false,
			});
		} finally {
			clearContextHandlerSession(id);
		}
	});
});
