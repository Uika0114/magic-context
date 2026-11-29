import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { captureHistorianContextFiles } from "./historian-context-files";
import { resolvePiWindowGeometry } from "./pi-context-limit";
import { getPiHistorianRetryDelayMs } from "./pi-historian-runner";
import { inPiHistorianRootContext } from "./pi-historian-turn-wait";
import {
	isPiOrdinalAlignmentUnanchored,
	piRawOrdinalOffsetSource,
} from "./pi-ordinal-alignment";
import { piPressureEvidenceLimit } from "./pi-pressure";

// Execute the actual admission and spawn functions, with no SDK, Provider,
// process, timer or real Session. The normal pressure trigger stays false.
const source = readFileSync(
	new URL("./context-handler.ts", import.meta.url),
	"utf8",
);
const ast = ts.createSourceFile(
	"context-handler.ts",
	source,
	ts.ScriptTarget.Latest,
	true,
);
function declaration(name: string): string {
	const node = ast.statements.find(
		(item) => ts.isFunctionDeclaration(item) && item.name?.text === name,
	);
	if (!node) throw new Error(`missing production function ${name}`);
	return node.getText(ast);
}
const compiled = ts.transpileModule(
	`${declaration("maybeFireHistorian")}\n${declaration("spawnPiHistorianRun")}\n` +
		"globalThis.evaluateRecovery = maybeFireHistorian;",
	{
		compilerOptions: {
			target: ts.ScriptTarget.ES2022,
			module: ts.ModuleKind.CommonJS,
		},
	},
).outputText;

function fixture() {
	const state = {
		inFlight: false,
		wrapup: false,
		abort: false,
		cooldownAfterLease: false,
		healthyAfterLease: false,
		dbThrowAfterLease: false,
		syncThrow: false,
		usage: true,
		eligible: true,
		lease: true,
		wrapupAfterLease: false,
		leaseHeld: false,
		failureCount: 1,
		lastFailureAt: Date.now() - 60_001,
		dispatched: [] as string[],
		notices: 0,
		registered: 0,
		unregistered: 0,
		released: 0,
		logs: [] as string[],
	};
	const pending = new Map<string, boolean>();
	const flights = new Map<string, Promise<void>>();
	const controllers = new Map<string, AbortController>();
	const boundary = { contextLimit: 100_000 };
	const sandbox: Record<string, unknown> = {
		AbortController: class extends AbortController {
			constructor() {
				super();
				if (state.abort) this.abort();
			}
		},
		crypto,
		Error,
		setTimeout,
		captureHistorianContextFiles,
		inPiHistorianRootContext,
		inFlightHistorianProgress: new Map(),
		isPiOrdinalAlignmentUnanchored,
		piRawOrdinalOffsetSource,
		piPressureEvidenceLimit,
		resolvePiWindowGeometry,
		resolvePiProvenInputFloor: () => 0,
		resolvePiContextModelKey: () => undefined,
		isHistorianDrainBudgetSpent: () => false,
		readPiHistoryRetirement: () => undefined,
		pendingMaterializationSessions: new Map(),
		hasPendingMaterializationOrigin: () => false,
		historianRecoveryPendingBySession: pending,
		inFlightHistorian: flights,
		historianAbortControllers: controllers,
		liveModelBySession: new Map(),
		sessionLog: (_id: string, message: string) => state.logs.push(message),
		isWrapupInProgress: () =>
			state.wrapup || (state.leaseHeld && state.wrapupAfterLease),
		isSaneLimit: (limit: unknown) => typeof limit === "number" && limit > 0,
		resolvePiUsableContextLimit: () => 100_000,
		resolvePiPressureSnapshotWithEstimateGuard: () => ({
			percentage: 10,
			inputTokens: 10_000,
		}),
		setRawMessageProvider: () => {
			state.registered++;
			return () => state.unregistered++;
		},
		resolvePiHistorianTriggerInputs: () => ({
			contextLimit: 100_000,
			executeThresholdPercentage: 65,
		}),
		escalationBands: () => ({ forceMaterializationPercentage: 80 }),
		resolveBoundaryContext: () => ({}),
		resolveProtectedTailBoundary: () => boundary,
		ensureRunnablePiBoundaryForTests: (value: unknown) => value,
		hasRunnableCompartmentWindow: () => state.eligible,
		hasEligiblePiCompartmentHistory: () => state.eligible,
		checkCompartmentTrigger: () => ({ shouldFire: false }),
		hasPendingMaterialization: () => false,
		getEmergencyInputSample: () => 0,
		updateSessionMeta: () => {},
		getHistorianFailureState: () => {
			if (state.leaseHeld && state.dbThrowAfterLease) {
				throw new Error("fixture_db_read_failed");
			}
			return {
				failureCount: state.failureCount,
				lastFailureAt: state.lastFailureAt,
				lastError: "fixture failure",
			};
		},
		getPiHistorianRetryDelayMs,
		acquireCompartmentLease: () => {
			state.leaseHeld = state.lease;
			if (state.lease && state.cooldownAfterLease)
				state.lastFailureAt = Date.now();
			if (state.lease && state.healthyAfterLease) state.failureCount = 0;
			return state.lease ? {} : undefined;
		},
		releaseCompartmentLeaseBestEffort: () => {
			state.leaseHeld = false;
			state.released++;
		},
		startPiCompartmentLeaseRenewal: () => undefined,
		clearInterval: () => {},
		isContextHandlerSessionActive: () => true,
		sendPiIgnoredNotification: () => state.notices++,
		resolvePiAppendCompaction: () => undefined,
		resolvePiReadBranchEntries: () => undefined,
		runPiHistorian: (args: { sessionId: string }) => {
			state.dispatched.push(args.sessionId);
			if (state.syncThrow) throw new Error("fixture_sync_throw");
			return Promise.resolve();
		},
	};
	runInNewContext(compiled, sandbox);
	const evaluate = sandbox.evaluateRecovery as (args: unknown) => void;
	async function pass(first: boolean, sessionId = "fixture-a"): Promise<void> {
		const logStart = state.logs.length;
		if (state.inFlight) flights.set(sessionId, Promise.resolve());
		else flights.delete(sessionId);
		evaluate({
			pi: {},
			ordinalAlignment: { kind: "aligned", offset: 0 },
			ctx: { cwd: "/fixture", hasUI: true, model: { contextWindow: 100_000 } },
			sessionId,
			db: {},
			historian: { runner: {}, onStatusChange: () => {} },
			isFirstContextPassForSession: first,
			sessionMeta: {
				lastContextPercentage: 0,
				lastInputTokens: 0,
				compartmentInProgress: false,
			},
			piUsage: state.usage
				? { tokens: 10_000, percent: 10, contextWindow: 100_000 }
				: undefined,
			minimumPercentage: 0,
			historianStateSnapshot: {
				historianFailureCount: sessionId === "fixture-a" ? 1 : 0,
				detectedContextLimit: 0,
				needsEmergencyRecovery: false,
			},
			publishedHistoryRide: false,
			rawMessageProvider: { readMessages: () => [] },
		});
		await flights.get(sessionId);
		const errors = state.logs
			.slice(logStart)
			.filter(
				(message) =>
					message.includes("historian trigger eval failed:") ||
					message.includes("pi historian run failed:"),
			);
		if (state.syncThrow || state.dbThrowAfterLease) {
			expect(errors).toEqual([
				`pi historian run failed: ${state.syncThrow ? "fixture_sync_throw" : "fixture_db_read_failed"}`,
			]);
		} else {
			expect(errors).toEqual([]);
		}
	}
	return { state, pending, pass };
}

describe("G1 restart recovery survives temporary admission gates", () => {
	it("keeps the existing healthy first-pass recovery below the normal trigger threshold", async () => {
		const f = fixture();
		await f.pass(true);
		expect(f.state.dispatched).toEqual(["fixture-a"]);
		expect(f.state.notices).toBe(1);
		expect(f.pending.get("fixture-a")).not.toBe(true);
	});

	it("arms on the first historian-enabled pass even when generic first-context was already consumed", async () => {
		const f = fixture();
		await f.pass(false);
		await f.pass(false);
		expect(f.state.dispatched).toEqual(["fixture-a"]);
		expect(f.pending.get("fixture-a")).toBe(false);
	});

	for (const gate of [
		"inFlight",
		"wrapup",
		"usage",
		"eligible",
		"lease",
		"wrapupAfterLease",
		"abort",
		"cooldownAfterLease",
	] as const) {
		it(`retains restart intent through ${gate}, then attempts only once on a later pass`, async () => {
			const f = fixture();
			f.state[gate] = !(
				gate === "usage" ||
				gate === "eligible" ||
				gate === "lease"
			);
			await f.pass(true);
			expect(f.state.dispatched).toEqual([]);
			expect(f.state.notices).toBe(0);
			expect(f.pending.get("fixture-a")).toBe(true);
			f.state[gate] =
				gate === "usage" || gate === "eligible" || gate === "lease";
			f.state.lastFailureAt = Date.now() - 60_001;
			await f.pass(false);
			await f.pass(false);
			expect(f.state.dispatched).toEqual(["fixture-a"]);
			expect(f.state.notices).toBe(1);
			expect(f.pending.get("fixture-a")).toBe(false);
			expect(f.state.registered).toBe(f.state.unregistered);
		});
	}

	it("consumes an actually called synchronous-throw attempt without leaking its lease", async () => {
		const f = fixture();
		f.state.syncThrow = true;
		await f.pass(true);
		expect(f.state.dispatched).toEqual(["fixture-a"]);
		expect(f.state.notices).toBe(1);
		expect(f.pending.get("fixture-a")).toBe(false);
		expect(f.state.released).toBe(1);
		expect(f.state.registered).toBe(f.state.unregistered);
		f.state.syncThrow = false;
		await f.pass(false);
		expect(f.state.dispatched).toEqual(["fixture-a"]);
	});

	it("retains intent and releases the lease when the fresh persisted read throws", async () => {
		const f = fixture();
		f.state.dbThrowAfterLease = true;
		await f.pass(true);
		expect(f.state.dispatched).toEqual([]);
		expect(f.state.notices).toBe(0);
		expect(f.pending.get("fixture-a")).toBe(true);
		expect(f.state.released).toBe(1);
		f.state.dbThrowAfterLease = false;
		await f.pass(false);
		expect(f.state.dispatched).toEqual(["fixture-a"]);
		expect(f.state.registered).toBe(f.state.unregistered);
	});

	it("does not force a new attempt if the session recovered before lease admission", async () => {
		const f = fixture();
		f.state.healthyAfterLease = true;
		await f.pass(true);
		await f.pass(false);
		expect(f.state.dispatched).toEqual([]);
		expect(f.state.notices).toBe(0);
		expect(f.pending.get("fixture-a")).toBe(false);
		expect(f.state.released).toBe(1);
	});

	it("retains recovery during persisted cooldown, then dispatches after its deadline", async () => {
		const f = fixture();
		f.state.lastFailureAt = Date.now();
		await f.pass(true);
		expect(f.state.dispatched).toEqual([]);
		expect(f.state.notices).toBe(0);
		expect(f.pending.get("fixture-a")).toBe(true);
		f.state.lastFailureAt = Date.now() - 60_001;
		await f.pass(false);
		expect(f.state.dispatched).toEqual(["fixture-a"]);
		expect(f.pending.get("fixture-a")).toBe(false);
	});

	it("prunes a recovered healthy session instead of forcing another attempt", async () => {
		const f = fixture();
		f.state.wrapup = true;
		await f.pass(true);
		f.state.wrapup = false;
		f.state.failureCount = 0;
		await f.pass(false);
		expect(f.state.dispatched).toEqual([]);
		expect(f.state.notices).toBe(0);
		expect(f.pending.get("fixture-a")).not.toBe(true);
	});

	it("keeps the pending intent scoped to its own session ID", async () => {
		const f = fixture();
		f.state.wrapup = true;
		await f.pass(true, "fixture-a");
		f.state.wrapup = false;
		await f.pass(false, "fixture-b");
		expect(f.state.dispatched).toEqual([]);
		expect(f.pending.get("fixture-a")).toBe(true);
		await f.pass(false, "fixture-a");
		expect(f.state.dispatched).toEqual(["fixture-a"]);
	});

	it("clears only in-memory restart intent at the existing session cleanup boundary", () => {
		const cleanup = declaration("clearContextHandlerSession");
		expect(cleanup).toContain(
			"historianRecoveryPendingBySession.delete(sessionId)",
		);
		expect(cleanup).not.toContain("clearHistorianFailureState(");
	});
});
