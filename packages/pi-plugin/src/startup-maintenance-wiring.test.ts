import { describe, expect, it } from "bun:test";
import { AsyncResource } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import {
	isPiMaintenancePaused,
	piMaintenance,
	withPiMaintenanceWork,
} from "@magic-context/core/features/magic-context/pi-maintenance";
import ts from "typescript";

function sourceAst() {
	const source = readFileSync(join(import.meta.dir, "index.ts"), "utf8");
	return ts.createSourceFile("index.ts", source, ts.ScriptTarget.Latest, true);
}

function javascript(source: string): string {
	return ts.transpileModule(source, {
		compilerOptions: {
			target: ts.ScriptTarget.ES2022,
			module: ts.ModuleKind.CommonJS,
		},
	}).outputText;
}

async function factoryProbe(
	mode: "default" | "spawned" | "in-process" | "controlled" = "default",
) {
	const ast = sourceAst();
	const code = ast.statements
		.filter(ts.isFunctionDeclaration)
		.filter(
			(node) =>
				node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) ||
				node.name?.text === "initializePiRuntime" ||
				node.name?.text === "createPiMagicContext",
		)
		.map((node) => node.getText(ast))
		.join("\n");
	const calls: string[] = [];
	const registered: unknown[] = [];
	const raw = { role: "raw-loader-api" };
	const facade = { role: "maintenance-facade" };
	const entry =
		mode === "controlled"
			? "exports.createPiMagicContext({})"
			: "exports.default";
	const run = runInNewContext(`${javascript(code)}\n${entry};`, {
		exports: {},
		bindPiHost: () => ({ maintenance: false }),
		process: {
			env: { MAGIC_CHILD: mode === "spawned" ? "1" : undefined },
			pid: 1,
			cwd: () => "/synthetic-disabled-project",
		},
		MAGIC_CONTEXT_PI_SUBAGENT_ENV: "MAGIC_CHILD",
		PREFIX: "fixture",
		log: () => {},
		info: () => {},
		isPiInProcessSubagentInit: () => mode === "in-process",
		withPiMaintenance: (api: unknown) => {
			expect(api).toBe(raw);
			calls.push("facade");
			return facade;
		},
		registerPiSubagentInitContext: (api: unknown) => {
			calls.push("init-context");
			registered.push(api);
			return () => {};
		},
		registerPiSubagentInitContextCleanup: (api: unknown) => {
			calls.push("cleanup-hook");
			registered.push(api);
		},
		flushLogger: () => {},
		startHostStallProfilerSwitch: () => {},
		PI_HARNESS_KIND: "pi",
		registerPiSubagentHostTools: (api: unknown) => {
			calls.push("host-tools");
			registered.push(api);
		},
		beginBootQuietPeriod: () => {},
		ensureConfigLocationsMigrated: () => {},
		loadPiConfig: () => ({ config: { enabled: false } }),
		setHomeProjectPermission: () => {},
	}) as (api: unknown) => Promise<void>;
	await run(raw);
	return { calls, registered, facade };
}

function startupProbe(host?: { maintenance: boolean }) {
	const ast = sourceAst();
	const blocks: ts.IfStatement[] = [];
	function visit(node: ts.Node): void {
		if (
			ts.isIfStatement(node) &&
			node.expression.getText(ast).includes("claimPiStartupMaintenance()")
		)
			blocks.push(node);
		ts.forEachChild(node, visit);
	}
	visit(ast);
	const block = blocks[0];
	if (blocks.length !== 1 || !block)
		throw new Error("startup claim block missing");
	const jobs: Array<() => void> = [];
	const warnings: string[] = [];
	const deferred = Promise.withResolvers<void>();
	const activityStarted = Promise.withResolvers<void>();
	const activity = Promise.withResolvers<void>();
	let claimed = false;
	let claims = 0;
	const context = {
		host,
		db: {},
		database: {},
		PI_HARNESS_KIND: "pi",
		isPiMaintenancePaused,
		withPiMaintenanceWork,
		claimPiStartupMaintenance: () => {
			claims++;
			if (claimed) return false;
			claimed = true;
			return true;
		},
		scheduleAfterBootQuiet: (task: () => void) => {
			jobs.push(AsyncResource.bind(task));
		},
		runDeferredV22Backfill: () => deferred.promise,
		runSessionProjectBackfill: async (
			_db: unknown,
			read: (after: string | null, limit: number) => Promise<unknown>,
		) => {
			await read(null, 1);
		},
		loadDefaultPiSessionApi: async () => ({
			listSessions: async () => [
				{
					id: "synthetic-startup-session",
					cwd: "/synthetic-project",
					path: "/synthetic-session.jsonl",
				},
			],
		}),
		backfillPiSessionActivity: () => {
			activityStarted.resolve();
			return activity.promise;
		},
		warn: (message: string) => warnings.push(message),
	};
	const run = () => runInNewContext(javascript(block.getText(ast)), context);
	return {
		jobs,
		warnings,
		deferred,
		activityStarted,
		activity,
		run,
		claims: () => claims,
	};
}

async function untilIdle(): Promise<void> {
	for (let turn = 0; turn < 20; turn++) {
		if (piMaintenance.control("probe", "startup-test", 0).blockers.length === 0)
			return;
		await new Promise((resolve) => setTimeout(resolve, 0));
	}
	throw new Error("startup maintenance scope did not settle");
}

describe("Pi maintenance startup wiring", () => {
	it("installs the facade before the first lifecycle registration", async () => {
		const state = await factoryProbe();
		expect(state.calls).toEqual([
			"facade",
			"host-tools",
			"init-context",
			"cleanup-hook",
		]);
		expect(state.registered).toEqual([
			state.facade,
			state.facade,
			state.facade,
		]);
	});

	it("keeps the facade but not host tools for a controlled loader", async () => {
		const state = await factoryProbe("controlled");
		expect(state.calls).toEqual(["facade", "init-context", "cleanup-hook"]);
		expect(state.registered).toEqual([state.facade, state.facade]);
	});

	it("does not claim startup work without maintenance permission", () => {
		const state = startupProbe({ maintenance: false });
		state.run();
		expect(state.claims()).toBe(0);
		expect(state.jobs).toHaveLength(0);
	});

	it("preserves the spawned child no-op without registering a responder", async () => {
		expect((await factoryProbe("spawned")).calls).toEqual([]);
	});

	it("preserves the in-process child no-op without registering a responder", async () => {
		expect((await factoryProbe("in-process")).calls).toEqual([]);
	});

	it("does not consume the startup claim while maintenance is paused", async () => {
		const state = startupProbe();
		try {
			piMaintenance.control("pause", "startup-test", Date.now() + 10_000);
			state.run();
			expect(state.claims()).toBe(0);
			expect(state.jobs).toHaveLength(0);
			piMaintenance.control("resume", "startup-test", 0);
			state.run();
			state.run();
			expect(state.claims()).toBe(2);
			expect(state.jobs).toHaveLength(2);
			for (const job of state.jobs.splice(0)) job();
			state.deferred.resolve();
			state.activity.resolve();
			await untilIdle();
		} finally {
			for (const job of state.jobs.splice(0)) job();
			state.deferred.resolve();
			state.activity.resolve();
			await untilIdle();
			piMaintenance.control("resume", "startup-test", 0);
		}
	});

	it("reserves before quiet timers and stays busy through activity publication", async () => {
		const state = startupProbe();
		state.run();
		try {
			expect(state.jobs).toHaveLength(2);
			expect(
				piMaintenance.control("probe", "startup-test", 0).blockers,
			).toContain("startup_maintenance");
			piMaintenance.control("pause", "startup-test", Date.now() + 10_000);
			expect(
				piMaintenance.control("seal", "startup-test", 0).blockers,
			).toContain("maintenance_busy");
			for (const job of state.jobs.splice(0)) job();
			state.deferred.resolve();
			await state.activityStarted.promise;
			expect(
				piMaintenance.control("probe", "startup-test", 0).blockers,
			).toContain("startup_maintenance");
			state.activity.resolve();
			await untilIdle();
			expect(state.warnings).toEqual([]);
		} finally {
			for (const job of state.jobs.splice(0)) job();
			state.deferred.resolve();
			state.activity.resolve();
			await untilIdle();
			piMaintenance.control("resume", "startup-test", 0);
		}
	});

	it("keeps diagnostics and releases both failed accepted startup jobs", async () => {
		const state = startupProbe();
		state.run();
		try {
			expect(
				piMaintenance.control("probe", "startup-test", 0).blockers,
			).toContain("startup_maintenance");
			for (const job of state.jobs.splice(0)) job();
			state.deferred.reject(new Error("synthetic-v22-failure"));
			await state.activityStarted.promise;
			state.activity.reject(new Error("synthetic-activity-failure"));
			await untilIdle();
			expect(state.warnings).toHaveLength(2);
			expect(
				state.warnings.some((line) => line.includes("synthetic-v22-failure")),
			).toBe(true);
			expect(
				state.warnings.some((line) =>
					line.includes("synthetic-activity-failure"),
				),
			).toBe(true);
		} finally {
			for (const job of state.jobs.splice(0)) job();
			state.deferred.resolve();
			state.activity.resolve();
			await untilIdle();
			piMaintenance.control("resume", "startup-test", 0);
		}
	});
});
