import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";

describe("Pi startup rehydration signal contract", () => {
	it("rehydrates pending Pi marker sessions into history and materialization signals", () => {
		const source = readFileSync(join(import.meta.dir, "index.ts"), "utf8");
		const block = source.slice(
			source.indexOf("const pendingPiMarkerSessions"),
			source.indexOf(
				"Magic Context (pi) failed to rehydrate deferred Pi compaction markers",
			),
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
});

describe("G1 startup pending-op recovery", () => {
	function rehydrate(compactionOff: boolean, failOps = false) {
		const source = readFileSync(join(import.meta.dir, "index.ts"), "utf8");
		const ast = ts.createSourceFile(
			"index.ts",
			source,
			ts.ScriptTarget.Latest,
			true,
		);
		const blocks: ts.IfStatement[] = [];
		function visit(node: ts.Node): void {
			if (
				ts.isIfStatement(node) &&
				node.expression.getText(ast) === "!compactionOff" &&
				node.thenStatement
					.getText(ast)
					.includes("getSessionsWithPendingPiMarker")
			)
				blocks.push(node);
			ts.forEachChild(node, visit);
		}
		visit(ast);
		expect(blocks).toHaveLength(1);
		const markerSignals: string[] = [];
		const pendingSignals: string[] = [];
		const warnings: string[] = [];
		let queries = 0;
		const block = blocks[0];
		if (!block) throw new Error("startup recovery block missing");
		runInNewContext(block.getText(ast), {
			compactionOff,
			db: {},
			PREFIX: "fixture",
			getSessionsWithPendingPiMarker: () => {
				queries++;
				return ["marker-only", "both"];
			},
			getSessionsWithPendingOps: () => {
				queries++;
				if (failOps) throw new Error("fixture-pending-op-error");
				return ["ops-only", "both"];
			},
			signalPiDeferredCompactionMarkerDrain: (sid: string) =>
				markerSignals.push(sid),
			signalPiPendingMaterialization: (sid: string) => pendingSignals.push(sid),
			log: () => {},
			warn: (message: string) => warnings.push(message),
		});
		return { markerSignals, pendingSignals, warnings, queries };
	}

	it("re-arms every pending session without a process-once latch or running sessions", () => {
		for (let initialization = 0; initialization < 2; initialization++) {
			const state = rehydrate(false);
			expect(state.markerSignals).toEqual(["marker-only", "both"]);
			expect(state.pendingSignals).toEqual(["ops-only", "both"]);
			expect(state.queries).toBe(2);
			expect(state.warnings).toEqual([]);
		}
	});

	it("does not enumerate or signal when compaction is disabled", () => {
		expect(rehydrate(true)).toEqual({
			markerSignals: [],
			pendingSignals: [],
			warnings: [],
			queries: 0,
		});
	});

	it("retains the pending-op DB diagnostic without discarding marker rehydration", () => {
		const state = rehydrate(false, true);
		expect(state.markerSignals).toEqual(["marker-only", "both"]);
		expect(state.pendingSignals).toEqual([]);
		expect(state.queries).toBe(2);
		expect(state.warnings).toHaveLength(1);
		expect(state.warnings[0]).toContain("fixture-pending-op-error");
	});
});
