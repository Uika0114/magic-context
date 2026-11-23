import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { withContentLanguageDirective } from "@magic-context/core/agents/language-directive";
import { externalHistorianFailureReason } from "@magic-context/core/features/magic-context/historian-failure-reason";
import {
	isPiMaintenancePaused,
	piMaintenance,
	withPiMaintenanceWork,
} from "@magic-context/core/features/magic-context/pi-maintenance";
import { COMPARTMENT_AGENT_SYSTEM_PROMPT } from "@magic-context/core/hooks/magic-context/compartment-prompt";
import { PRODUCER_PROMPT_FIT_FAILURE_PATTERN } from "@magic-context/core/hooks/magic-context/historian-prompt-fit";
import { describeError } from "@magic-context/core/shared/error-message";
import ts from "typescript";

const owner = "historian-maintenance-test";
const source = readFileSync(
	new URL("./pi-historian-runner.ts", import.meta.url),
	"utf8",
);
const ast = ts.createSourceFile(
	"pi-historian-runner.ts",
	source,
	ts.ScriptTarget.Latest,
	true,
);

function javascript(text: string) {
	return ts.transpileModule(text, {
		compilerOptions: { target: ts.ScriptTarget.ES2022 },
	}).outputText;
}
function functions(...names: string[]) {
	return ast.statements
		.filter(ts.isFunctionDeclaration)
		.filter((node) => names.includes(node.name?.text ?? ""))
		.map((node) => node.getText(ast).replace(/^export /, ""))
		.join("\n");
}
function blockers() {
	return piMaintenance.control("probe", owner, 0).blockers;
}
function pause() {
	expect(
		piMaintenance.control("pause", owner, Date.now() + 10_000).paused,
	).toBe(true);
}
function busy(kind: string) {
	// A missing reservation must fail BEFORE seal to avoid poisoning the old baseline.
	expect(blockers()).toContain(kind);
	expect(piMaintenance.control("seal", owner, 0).blockers).toContain(
		"maintenance_busy",
	);
}
async function until(check: () => boolean) {
	for (let step = 0; step < 30; step++) {
		if (check()) return;
		await new Promise((finish) => setTimeout(finish, 0));
	}
	throw new Error("historian fixture did not settle");
}
async function idle() {
	await until(() => blockers().length === 0);
}

function rootProbe() {
	const raw = Promise.withResolvers<void>();
	const notice = Promise.withResolvers<void>();
	const state = {
		reads: 0,
		providers: 0,
		notices: 0,
		failures: 0,
		progress: [] as boolean[],
		finalKinds: [] as string[],
		telemetryKinds: [] as string[],
		records: 0,
	};
	const context = {
		withPiMaintenanceWork,
		HISTORIAN_FAILURE_BACKOFF_MS: 60_000,
		MAX_HISTORIAN_FAILURE_BACKOFF_MS: 15 * 60_000,
		DEFAULT_HISTORIAN_TIMEOUT_MS: 600_000,
		ensureProjectRegisteredFromPiDirectory: () => {},
		piModelRefToCanonical: (model: string) => model,
		producerSourceLocalBudget: (budget: number) => budget,
		shouldSuppressHistorianAlert: () => false,
		getHistorianFailureState: () => {
			state.reads++;
			return { failureCount: 0, lastFailureAt: null };
		},
		updateSessionMeta: (
			_db: unknown,
			_id: string,
			meta: { compartmentInProgress: boolean },
		) => {
			state.progress.push(meta.compartmentInProgress);
			if (!meta.compartmentInProgress) state.finalKinds = blockers();
		},
		getLatestHistorianInvocationId: () => null,
		withRawMessageProvider: () => {
			state.providers++;
			return raw.promise;
		},
		incrementHistorianFailure: () => ++state.failures,
		buildHistorianFailureNotice: () => "synthetic historian failure",
		describeError,
		withContentLanguageDirective,
		COMPARTMENT_AGENT_SYSTEM_PROMPT,
		PRODUCER_PROMPT_FIT_FAILURE_PATTERN,
		externalHistorianFailureReason,
		takeRepeatedHistorianFailureWarning: () => null,
		sessionLog: () => {},
		resolvePiHarnessKind: () => "pi",
		recordHistorianRun: () => {
			state.records++;
			state.telemetryKinds = blockers();
		},
	};
	// The fake raw-provider scope deliberately does NOT execute the nested publication
	// callback. This tests admission and outer settlement, not DB/publish correctness.
	const run = runInNewContext(
		`${javascript(
			functions(
				"runPiHistorian",
				"runPiHistorianAccepted",
				"getPiHistorianRetryDelayMs",
			),
		)}\nrunPiHistorian;`,
		context,
	) as (deps: unknown) => Promise<void>;
	const controller = new AbortController();
	const deps = {
		db: {},
		sessionId: "synthetic-maint-historian",
		directory: "/synthetic-project",
		provider: {},
		runner: {},
		historianModel: "test/model",
		historianChunkTokens: 1000,
		maxOutputTokens: 32,
		signal: controller.signal,
		notifyIssue: () => {
			state.notices++;
			return notice.promise;
		},
	};
	return { run, deps, raw, notice, state, controller };
}

function embeddingProbe() {
	const candidates: ts.ExpressionStatement[] = [];
	const visit = (node: ts.Node) => {
		if (
			ts.isExpressionStatement(node) &&
			ts.isVoidExpression(node.expression)
		) {
			const text = node.getText(ast);
			if (
				text.includes("await ensureProjectRegistered(") &&
				text.includes("await embedPromotedFacts(") &&
				text.includes("await embedAndStoreCompartmentChunks(")
			)
				candidates.push(node);
		}
		ts.forEachChild(node, visit);
	};
	visit(ast);
	if (candidates.length !== 1)
		throw new Error("missing unique actual post-publish embedding statement");
	const registration = Promise.withResolvers<void>();
	const facts = Promise.withResolvers<void>();
	const chunks = Promise.withResolvers<void>();
	const state = {
		order: [] as string[],
		logs: [] as string[],
		continuationPaused: [] as boolean[],
		registrationError: false,
		factError: false,
	};
	const context = {
		withPiMaintenanceWork,
		db: {},
		directory: "/synthetic-project",
		sessionId: "synthetic-maint-embedding",
		projectPath: "git:synthetic-project",
		promotedFactRefs: [],
		chunksToEmbed: [],
		ensureProjectRegistered: async () => {
			state.order.push("registration");
			await registration.promise;
			state.continuationPaused.push(isPiMaintenancePaused());
			if (state.registrationError)
				throw new Error("synthetic registration error");
		},
		embedPromotedFacts: async () => {
			state.order.push("facts");
			await facts.promise;
			state.continuationPaused.push(isPiMaintenancePaused());
			if (state.factError) throw new Error("synthetic fact error");
		},
		embedAndStoreCompartmentChunks: async () => {
			state.order.push("chunks");
			await chunks.promise;
			state.continuationPaused.push(isPiMaintenancePaused());
			state.order.push("complete");
		},
		sessionLog: (_id: string, message: string) => state.logs.push(message),
	};
	const code = javascript(candidates[0].getText(ast));
	return {
		registration,
		facts,
		chunks,
		state,
		launch: () => {
			runInNewContext(code, context);
		},
	};
}

async function cleanupRoot(
	probe: ReturnType<typeof rootProbe>,
	pending?: Promise<void>,
) {
	probe.raw.resolve();
	probe.notice.resolve();
	await pending?.catch(() => {});
	await idle();
	piMaintenance.control("resume", owner, 0);
}
async function cleanupEmbedding(probe: ReturnType<typeof embeddingProbe>) {
	probe.registration.resolve();
	probe.facts.resolve();
	probe.chunks.resolve();
	// Allow the actual detached statement's await chain to finish, even in the red baseline.
	await new Promise((finish) => setTimeout(finish, 0));
	await idle();
	piMaintenance.control("resume", owner, 0);
}

describe("historian maintenance admission and lifetime", () => {
	it("denies a paused root before persistent state or raw-provider admission", async () => {
		const probe = rootProbe();
		try {
			probe.raw.resolve();
			pause();
			await expect(probe.run(probe.deps)).rejects.toThrow("maintenance");
			expect(probe.state.reads).toBe(0);
			expect(probe.state.providers).toBe(0);
			expect(probe.state.progress).toEqual([]);
		} finally {
			await cleanupRoot(probe);
		}
	});

	it("keeps an accepted root counted through progress reset and telemetry without abort", async () => {
		const probe = rootProbe();
		const pending = probe.run(probe.deps);
		try {
			expect(probe.state.providers).toBe(1);
			pause();
			busy("historian");
			expect(probe.controller.signal.aborted).toBe(false);
			probe.raw.resolve();
			await pending;
			expect(probe.state.progress).toEqual([true, false]);
			expect(probe.state.records).toBe(1);
			expect(probe.state.finalKinds).toContain("historian");
			expect(probe.state.telemetryKinds).toContain("historian");
			expect(blockers()).toEqual([]);
		} finally {
			await cleanupRoot(probe, pending);
		}
	});

	it("keeps error notification awaited and releases the root only after its finally", async () => {
		const probe = rootProbe();
		const pending = probe.run(probe.deps);
		try {
			probe.raw.reject(new Error("synthetic raw-scope error"));
			await until(() => probe.state.notices === 1);
			expect(probe.state.failures).toBe(1);
			pause();
			busy("historian");
			probe.notice.resolve();
			await pending;
			expect(probe.state.progress).toEqual([true, false]);
			expect(probe.state.records).toBe(1);
			expect(probe.state.telemetryKinds).toContain("historian");
			expect(blockers()).toEqual([]);
		} finally {
			await cleanupRoot(probe, pending);
		}
	});

	it("preserves healthy standalone cleanup and return settlement", async () => {
		const probe = rootProbe();
		try {
			probe.raw.resolve();
			await expect(probe.run(probe.deps)).resolves.toBeUndefined();
			expect(probe.state.reads).toBe(1);
			expect(probe.state.progress).toEqual([true, false]);
			expect(probe.state.records).toBe(1);
			expect(blockers()).toEqual([]);
		} finally {
			await cleanupRoot(probe);
		}
	});
});

describe("actual detached post-publish embedding statement", () => {
	it("denies a new paused embedding root before registration or provider calls", async () => {
		const probe = embeddingProbe();
		try {
			probe.registration.resolve();
			probe.facts.resolve();
			probe.chunks.resolve();
			pause();
			probe.launch();
			await new Promise((finish) => setTimeout(finish, 0));
			expect(probe.state.order).toEqual([]);
			expect(blockers()).toEqual([]);
		} finally {
			await cleanupEmbedding(probe);
		}
	});

	it("keeps accepted embedding independently busy after the parent root settles", async () => {
		const probe = embeddingProbe();
		try {
			await withPiMaintenanceWork("historian", () => probe.launch());
			expect(blockers()).not.toContain("historian");
			pause();
			busy("historian_embedding");
			probe.registration.resolve();
			await until(() => probe.state.order.includes("facts"));
			expect(blockers()).toContain("historian_embedding");
			probe.facts.resolve();
			await until(() => probe.state.order.includes("chunks"));
			expect(blockers()).toContain("historian_embedding");
			probe.chunks.resolve();
			await until(() => probe.state.order.includes("complete"));
			await idle();
			expect(probe.state.order).toEqual([
				"registration",
				"facts",
				"chunks",
				"complete",
			]);
			expect(probe.state.continuationPaused).toEqual([false, false, false]);
		} finally {
			await cleanupEmbedding(probe);
		}
	});

	it("preserves best-effort registration/fact errors and counts the remaining chunk work", async () => {
		const probe = embeddingProbe();
		probe.state.registrationError = true;
		probe.state.factError = true;
		try {
			await withPiMaintenanceWork("historian", () => probe.launch());
			probe.registration.resolve();
			probe.facts.resolve();
			await until(() => probe.state.order.includes("chunks"));
			pause();
			busy("historian_embedding");
			expect(probe.state.logs).toContain(
				"project registration after publish failed:",
			);
			expect(probe.state.logs).toContain(
				"promoted fact embedding dispatch failed:",
			);
			probe.chunks.resolve();
			await until(() => probe.state.order.includes("complete"));
			await idle();
			expect(probe.state.order).toEqual([
				"registration",
				"facts",
				"chunks",
				"complete",
			]);
		} finally {
			await cleanupEmbedding(probe);
		}
	});

	it("preserves healthy standalone embedding order", async () => {
		const probe = embeddingProbe();
		try {
			probe.registration.resolve();
			probe.facts.resolve();
			probe.chunks.resolve();
			probe.launch();
			await until(() => probe.state.order.includes("complete"));
			await idle();
			expect(probe.state.order).toEqual([
				"registration",
				"facts",
				"chunks",
				"complete",
			]);
			expect(probe.state.logs).toEqual([]);
		} finally {
			await cleanupEmbedding(probe);
		}
	});
});
