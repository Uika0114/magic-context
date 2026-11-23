import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join, parse, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import {
	isPiMaintenancePaused,
	piMaintenance,
	withPiMaintenanceWork,
} from "@magic-context/core/features/magic-context/pi-maintenance";
import {
	noteModelActivityMonitored,
	noteModelOutputReceived,
} from "@magic-context/core/shared/model-suggestion-retry";
import ts from "typescript";

const owner = "dreamer-wiring-test";

function createProbe() {
	const source = readFileSync(join(import.meta.dir, "index.ts"), "utf8");
	const ast = ts.createSourceFile(
		"index.ts",
		source,
		ts.ScriptTarget.Latest,
		true,
	);
	const timeoutConstants = new Set([
		"RUNNER_TIMEOUT_HEADROOM_MINUTES",
		"UNKNOWN_TASK_TIMEOUT_MINUTES",
	]);
	const declarations = ast.statements
		.filter(
			(node) =>
				ts.isFunctionDeclaration(node) ||
				(ts.isVariableStatement(node) &&
					node.declarationList.declarations.every(
						(declaration) =>
							ts.isIdentifier(declaration.name) &&
							timeoutConstants.has(declaration.name.text),
					)),
		)
		.map((node) => node.getText(ast).replace(/^export /, ""))
		.join("\n");
	const javascript = ts.transpileModule(declarations, {
		compilerOptions: { target: ts.ScriptTarget.ES2022 },
	}).outputText;
	const timer = Promise.withResolvers<() => void>();
	const manual = Promise.withResolvers<unknown>();
	const runner = Promise.withResolvers<Record<string, unknown>>();
	const projectOwner = {};
	const projects = new Map();
	const inFlight = new Map();
	const controllers = new Map();
	const state = {
		timerCalls: 0,
		runnerCreated: 0,
		runnerCalls: 0,
		manualCalls: 0,
		cleanupKinds: [] as string[],
		refreshKinds: [] as string[],
		signal: undefined as AbortSignal | undefined,
		client: undefined as
			| {
					session: {
						create: (args: unknown) => Promise<{ id: string }>;
						prompt: (args: unknown) => Promise<unknown>;
						messages: (args: unknown) => Promise<{ data: unknown[] }>;
					};
			  }
			| undefined,
		logs: [] as string[],
	};
	const context = {
		Error,
		AbortController,
		AbortSignal,
		resolve,
		parse,
		homedir: () => "/synthetic-home",
		isUsableProjectIdentity: () => true,
		isPiMaintenancePaused,
		withPiMaintenanceWork,
		noteModelActivityMonitored,
		noteModelOutputReceived,
		registeredProjects: projects,
		sessionsById: new Map(),
		inFlightDreams: inFlight,
		dreamAbortControllers: controllers,
		sessionCounter: 0,
		log: (line: string) => state.logs.push(line),
		ensureProjectRegisteredFromPiDirectory: () => {},
		createPiPrimerRawProviderFactory: () => () => undefined,
		PiRetrospectiveRawProvider: class {},
		createDreamTaskExecutor: (options: unknown) => options,
		buildDreamTaskRuntimeConfigs: () => [],
		userMemoryCollectionEnabled: () => false,
		openOpenCodeDb: () => {
			throw new Error("real database access forbidden");
		},
		startDreamScheduleTimerFn: (registration: {
			client: typeof state.client;
		}) => {
			state.timerCalls++;
			state.client = registration.client;
			return timer.promise;
		},
		piSubagentRunnerFactory: () => {
			state.runnerCreated++;
			return {
				run: (args: { signal: AbortSignal }) => {
					state.runnerCalls++;
					state.signal = args.signal;
					return runner.promise;
				},
			};
		},
		runManualDream: () => {
			state.manualCalls++;
			return manual.promise;
		},
	};
	const api = runInNewContext(
		`${javascript}\n({ registerPiDreamerProject, runPiDreamForProject, unregisterPiDreamerProject, awaitInFlightDreamers });`,
		context,
	) as {
		registerPiDreamerProject: (options: unknown) => void;
		runPiDreamForProject: (
			identity: string,
			task: undefined,
			registrationOwner: object,
		) => Promise<unknown>;
		unregisterPiDreamerProject: (options: unknown) => void;
		awaitInFlightDreamers: (registrationOwner: object) => Promise<void>;
	};
	const options = {
		db: {},
		projectDir: "/synthetic-dreamer-project",
		projectIdentity: "git:synthetic-dreamer-project",
		registrationOwner: projectOwner,
		config: { disable: false, tasks: {}, maxTokens: 1024 },
		harness: "pi",
		memoryEnabled: false,
		embeddingConfig: { provider: "off" },
		gitCommitIndexing: { enabled: false, since_days: 1, max_commits: 1 },
		onAdjunctsRefreshNeeded: () => {
			state.refreshKinds = piMaintenance.control("probe", owner, 0).blockers;
		},
	};
	const cleanupTimer = () => {
		state.cleanupKinds = piMaintenance.control("probe", owner, 0).blockers;
	};
	return {
		api,
		options,
		projectOwner,
		projects,
		inFlight,
		controllers,
		state,
		timer,
		manual,
		runner,
		cleanupTimer,
	};
}

async function untilIdle() {
	for (let attempt = 0; attempt < 30; attempt++) {
		if (piMaintenance.control("probe", owner, 0).blockers.length === 0) return;
		await new Promise((finish) => setTimeout(finish, 0));
	}
	throw new Error("dreamer maintenance did not settle");
}

async function init(probe: ReturnType<typeof createProbe>) {
	probe.api.registerPiDreamerProject(probe.options);
	probe.timer.resolve(probe.cleanupTimer);
	await untilIdle();
	if (!probe.state.client) throw new Error("scheduled client missing");
	return probe.state.client;
}

async function finish(probe: ReturnType<typeof createProbe>) {
	probe.timer.resolve(probe.cleanupTimer);
	probe.manual.resolve({ tasksRun: 0 });
	probe.runner.resolve({ ok: true, assistantText: "synthetic completion" });
	await untilIdle();
	piMaintenance.control("resume", owner, 0);
}

function pause() {
	piMaintenance.control("pause", owner, Date.now() + 10_000);
}

function expectBusy(kind: string) {
	expect(piMaintenance.control("probe", owner, 0).blockers).toContain(kind);
	expect(piMaintenance.control("seal", owner, 0).blockers).toContain(
		"maintenance_busy",
	);
}

describe("Pi dreamer maintenance wiring", () => {
	it("denies paused registration before owners, client or timer creation", async () => {
		const probe = createProbe();
		try {
			pause();
			probe.api.registerPiDreamerProject(probe.options);
			expect(probe.projects.size).toBe(0);
			expect(probe.state.runnerCreated).toBe(0);
			expect(probe.state.timerCalls).toBe(0);
		} finally {
			await finish(probe);
		}
	});

	it("counts accepted startup through late cancelled timer cleanup", async () => {
		const probe = createProbe();
		try {
			probe.api.registerPiDreamerProject(probe.options);
			expect(piMaintenance.control("probe", owner, 0).blockers).toContain(
				"dreamer_startup",
			);
			pause();
			expectBusy("dreamer_startup");
			probe.api.unregisterPiDreamerProject(probe.options);
			probe.timer.resolve(probe.cleanupTimer);
			await untilIdle();
			expect(probe.state.cleanupKinds).toContain("dreamer_startup");
			expect(probe.projects.size).toBe(0);
		} finally {
			await finish(probe);
		}
	});

	it("denies paused manual work before its scheduler is called", async () => {
		const probe = createProbe();
		try {
			await init(probe);
			probe.manual.resolve({ tasksRun: 0 });
			pause();
			await expect(
				probe.api.runPiDreamForProject(
					probe.options.projectIdentity,
					undefined,
					probe.projectOwner,
				),
			).rejects.toThrow("maintenance");
			expect(probe.state.manualCalls).toBe(0);
		} finally {
			await finish(probe);
		}
	});

	it("keeps accepted manual work counted through the scheduler promise", async () => {
		const probe = createProbe();
		let pending: Promise<unknown> | undefined;
		try {
			await init(probe);
			pending = probe.api.runPiDreamForProject(
				probe.options.projectIdentity,
				undefined,
				probe.projectOwner,
			);
			expect(probe.inFlight.size).toBe(1);
			expect(piMaintenance.control("probe", owner, 0).blockers).toContain(
				"manual_dream",
			);
			pause();
			expectBusy("manual_dream");
			const result = { tasksRun: 3 };
			probe.manual.resolve(result);
			expect(await pending).toBe(result);
			await untilIdle();
			expect(probe.inFlight.size).toBe(0);
		} finally {
			await finish(probe);
			await pending?.catch(() => {});
		}
	});

	it("denies a paused prompt before controller and runner creation", async () => {
		const probe = createProbe();
		try {
			const client = await init(probe);
			const session = await client.session.create({});
			probe.runner.resolve({ ok: true, assistantText: "synthetic completion" });
			pause();
			await expect(
				client.session.prompt({ path: { id: session.id } }),
			).rejects.toThrow("maintenance");
			expect(probe.state.runnerCalls).toBe(0);
			expect(probe.controllers.size).toBe(0);
		} finally {
			await finish(probe);
		}
	});

	it("counts accepted prompt through refresh and controller cleanup without abort", async () => {
		const probe = createProbe();
		let pending: Promise<unknown> | undefined;
		try {
			const client = await init(probe);
			const session = await client.session.create({});
			pending = client.session.prompt({ path: { id: session.id } });
			expect(piMaintenance.control("probe", owner, 0).blockers).toContain(
				"dreamer",
			);
			pause();
			expectBusy("dreamer");
			expect(probe.state.signal?.aborted).toBe(false);
			probe.runner.resolve({ ok: true, assistantText: "synthetic completion" });
			await pending;
			await untilIdle();
			expect(probe.state.refreshKinds).toContain("dreamer");
			expect(probe.controllers.size).toBe(0);
			expect(probe.inFlight.size).toBe(0);
			expect(
				(await client.session.messages({ path: { id: session.id } })).data,
			).toHaveLength(2);
		} finally {
			await finish(probe);
			await pending?.catch(() => {});
		}
	});

	it("preserves normal manual return value and owner-scoped in-flight waiting", async () => {
		const probe = createProbe();
		try {
			await init(probe);
			const pending = probe.api.runPiDreamForProject(
				probe.options.projectIdentity,
				undefined,
				probe.projectOwner,
			);
			let waited = false;
			const waiting = probe.api
				.awaitInFlightDreamers(probe.projectOwner)
				.then(() => {
					waited = true;
				});
			await Promise.resolve();
			expect(waited).toBe(false);
			const result = { tasksRun: 1 };
			probe.manual.resolve(result);
			expect(await pending).toBe(result);
			await waiting;
			expect(waited).toBe(true);
		} finally {
			await finish(probe);
		}
	});

	it("preserves runner failure diagnostics and releases controller/in-flight state", async () => {
		const probe = createProbe();
		try {
			const client = await init(probe);
			const session = await client.session.create({});
			probe.runner.resolve({
				ok: false,
				reason: "model_failed",
				error: "synthetic dreamer failure",
			});
			await expect(
				client.session.prompt({ path: { id: session.id } }),
			).rejects.toThrow("synthetic dreamer failure");
			await untilIdle();
			expect(probe.controllers.size).toBe(0);
			expect(probe.inFlight.size).toBe(0);
		} finally {
			await finish(probe);
		}
	});
});
