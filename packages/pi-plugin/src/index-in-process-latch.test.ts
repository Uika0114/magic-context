import { afterEach, describe, expect, it, mock } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import magicContextPiExtension, { __test } from "./index";
import { MAGIC_CONTEXT_PI_SUBAGENT_ENV } from "./subagent-runner";

const originalEnv = {
	MAGIC_CONTEXT_PI_SUBAGENT: process.env.MAGIC_CONTEXT_PI_SUBAGENT,
	XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
	XDG_DATA_HOME: process.env.XDG_DATA_HOME,
};

function restoreEnv() {
	for (const [key, value] of Object.entries(originalEnv)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
}

function isolateXdgEnv(): string {
	const root = mkdtempSync(join(tmpdir(), "magic-context-pi-latch-test-"));
	process.env.XDG_CONFIG_HOME = join(root, "config");
	process.env.XDG_DATA_HOME = join(root, "data");
	return root;
}

type SessionStartHandler = (event: unknown, ctx: unknown) => unknown;

/**
 * Counting ExtensionAPI seam. Every registration method pushes the name onto
 * a list, and `on` captures handlers so a test can fire `session_start`
 * explicitly. The deferred-boot contract makes this seam the center of the
 * tests: the factory must register ONLY the boot hook, and the full runtime
 * must appear exactly once per instance after the first `session_start`.
 */
function createCountingPi(options?: { throwOnceOnEvent?: string }) {
	const events: string[] = [];
	const tools: string[] = [];
	const flags: string[] = [];
	const commands: string[] = [];
	const entryRenderers: string[] = [];
	const handlers = new Map<string, SessionStartHandler[]>();
	let eventThrowConsumed = false;
	const pi = {
		on: mock((event: string, handler: SessionStartHandler) => {
			events.push(event);
			if (options?.throwOnceOnEvent === event && !eventThrowConsumed) {
				eventThrowConsumed = true;
				throw new Error(`injected ${event} registration failure`);
			}
			const list = handlers.get(event) ?? [];
			list.push(handler);
			handlers.set(event, list);
		}),
		registerTool: mock((tool: { name?: string }) => {
			tools.push(tool.name ?? "<unnamed>");
		}),
		registerFlag: mock((name: string) => {
			flags.push(name);
		}),
		registerCommand: mock((name: string) => {
			commands.push(name);
		}),
		registerEntryRenderer: mock((customType: string) => {
			entryRenderers.push(customType);
		}),
		appendEntry: mock(() => undefined),
		sendMessage: mock(() => undefined),
		sendUserMessage: mock(() => undefined),
	} as unknown as ExtensionAPI;
	return {
		pi,
		events,
		tools,
		flags,
		commands,
		entryRenderers,
		handlers,
	};
}

/** Fire session_start with Pi's live handler-array iteration and error fanout. */
async function fireSessionStart(
	counting: ReturnType<typeof createCountingPi>,
	options?: {
		event?: Record<string, unknown>;
		cwd?: string;
		sessionId?: string;
	},
): Promise<unknown[]> {
	const ctx = {
		mode: "rpc",
		cwd: options?.cwd ?? process.cwd(),
		model: undefined,
		hasUI: false,
		ui: { setStatus: () => undefined, notify: () => undefined },
		getContextUsage: () => undefined,
		sessionManager: {
			getSessionId: () => options?.sessionId ?? "latch-test-session",
			getBranch: () => [],
		},
	};
	const errors: unknown[] = [];
	// ExtensionRunner.emit iterates the live array. Hooks registered during the
	// deferred boot therefore observe this same first session_start event.
	for (const handler of counting.handlers.get("session_start") ?? []) {
		try {
			await handler(
				options?.event ?? { type: "session_start", reason: "startup" },
				ctx,
			);
		} catch (error) {
			errors.push(error);
		}
	}
	return errors;
}

afterEach(() => {
	__test.resetPiBootBackgroundTasks();
	restoreEnv();
});

describe("Pi deferred runtime boot for same-process bound sessions", () => {
	it("keeps unbound in-process children side-effect-free (issue #247 regression)", async () => {
		isolateXdgEnv();
		delete process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];

		// An in-process subagent child never binds extensions, so
		// session_start never fires for it. The factory alone must therefore
		// produce NO runtime side effects: one hook, nothing else.
		const child = createCountingPi();
		await magicContextPiExtension(child.pi);

		expect(child.events).toEqual(["session_start"]);
		expect(child.tools).toEqual([]);
		expect(child.flags).toEqual([]);
		expect(child.commands).toEqual([]);
		expect(child.entryRenderers).toEqual([]);
		expect(__test.getPiRuntimeBootState(child.pi)?.status).toBe("idle");
	});

	it("session_start boots the full runtime exactly once per instance", async () => {
		isolateXdgEnv();
		delete process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];

		const session = createCountingPi();
		await magicContextPiExtension(session.pi);
		expect(session.tools).toEqual([]);

		expect(await fireSessionStart(session)).toEqual([]);

		expect(session.tools).toContain("ctx_search");
		expect(session.commands).toContain("ctx-status");
		expect(session.entryRenderers).toEqual(["ctx-status"]);
		expect(session.events).toContain("before_agent_start");
		expect(__test.getPiRuntimeBootState(session.pi)?.status).toBe("booted");
		expect(__test.piBootBackgroundTaskCount()).toBe(2);

		const toolCount = session.tools.length;
		const commandCount = session.commands.length;
		const eventCount = session.events.length;

		// A second session_start on the SAME instance (host re-bind) must not re-boot.
		expect(await fireSessionStart(session)).toEqual([]);

		expect(session.tools.length).toBe(toolCount);
		expect(session.commands.length).toBe(commandCount);
		expect(session.events.length).toBe(eventCount);
	}, 15_000);

	it("shares one boot across concurrent session_start events", async () => {
		isolateXdgEnv();
		delete process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];

		const session = createCountingPi();
		await magicContextPiExtension(session.pi);
		const [firstErrors, secondErrors] = await Promise.all([
			fireSessionStart(session),
			fireSessionStart(session),
		]);

		expect(firstErrors).toEqual([]);
		expect(secondErrors).toEqual([]);
		expect(session.commands.filter((name) => name === "ctx-status")).toHaveLength(1);
		expect(session.commands.filter((name) => name === "ctx-wrapup")).toHaveLength(1);
		expect(session.events.filter((name) => name === "before_agent_start")).toHaveLength(1);
		expect(__test.getPiRuntimeBootState(session.pi)?.status).toBe("booted");
		expect(__test.piBootBackgroundTaskCount()).toBe(2);
	}, 15_000);

	it("boots distinct bound sessions independently in the same process", async () => {
		isolateXdgEnv();
		delete process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];

		const first = createCountingPi();
		await magicContextPiExtension(first.pi);
		expect(await fireSessionStart(first)).toEqual([]);
		expect(first.tools.length).toBeGreaterThan(0);
		expect(first.commands).toContain("ctx-status");
		expect(first.commands).toContain("ctx-wrapup");

		// A second real host session gets a fresh ExtensionAPI and independent boot;
		// pi-web session switching is the observed production path.
		const second = createCountingPi();
		expect(__test.getPiRuntimeBootState(second.pi)).toBeUndefined();
		await magicContextPiExtension(second.pi);
		expect(second.events).toEqual(["session_start"]); // hook only, not yet booted

		expect(await fireSessionStart(second)).toEqual([]);

		expect(second.tools).toContain("ctx_search");
		expect(second.commands).toContain("ctx-status");
		expect(second.commands).toContain("ctx-wrapup");
		expect(second.entryRenderers).toEqual(["ctx-status"]);
		expect(__test.getPiRuntimeBootState(second.pi)?.status).toBe("booted");
		// Both full runtimes share one pair of process-level backfill tasks.
		expect(__test.piBootBackgroundTaskCount()).toBe(2);
	}, 15_000);

	it("re-invoking the extension on the SAME ExtensionAPI instance is a safe no-op", async () => {
		isolateXdgEnv();
		delete process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];

		const first = createCountingPi();
		await magicContextPiExtension(first.pi);
		await magicContextPiExtension(first.pi);

		// The guard allowed exactly one deferred-boot hook through.
		expect(first.events).toEqual(["session_start"]);

		// ...and booting runs once, not once per factory call.
		expect(await fireSessionStart(first)).toEqual([]);
		expect(first.tools).toContain("ctx_search");
	}, 15_000);

	it("boots from session_start ctx.cwd rather than the host process cwd", async () => {
		const root = isolateXdgEnv();
		delete process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];
		const sessionProject = join(root, "session-project");
		const configDir = join(sessionProject, ".cortexkit");
		mkdirSync(configDir, { recursive: true });
		writeFileSync(
			join(configDir, "magic-context.jsonc"),
			JSON.stringify({ enabled: false }),
		);

		const session = createCountingPi();
		await magicContextPiExtension(session.pi);
		expect(await fireSessionStart(session, { cwd: sessionProject })).toEqual(
			[],
		);

		expect(session.tools).toEqual([]);
		expect(session.commands).toEqual([]);
		expect(__test.getPiRuntimeBootState(session.pi)).toMatchObject({
			status: "booted",
			bootProjectDir: sessionProject,
			db: null,
		});
		expect(__test.piBootBackgroundTaskCount()).toBe(0);
	}, 15_000);

	it("a partial boot failure is terminal on the same ExtensionAPI instance", async () => {
		isolateXdgEnv();
		delete process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];
		const session = createCountingPi({
			throwOnceOnEvent: "before_agent_start",
		});
		await magicContextPiExtension(session.pi);

		const firstErrors = await fireSessionStart(session);
		expect(firstErrors).toHaveLength(1);
		expect(String(firstErrors[0])).toContain(
			"injected before_agent_start registration failure",
		);
		expect(__test.getPiRuntimeBootState(session.pi)?.status).toBe("failed");
		const countsAfterFailure = {
			tools: session.tools.length,
			commands: session.commands.length,
			events: session.events.length,
		};

		const secondErrors = await fireSessionStart(session);
		expect(secondErrors).toHaveLength(1);
		expect({
			tools: session.tools.length,
			commands: session.commands.length,
			events: session.events.length,
		}).toEqual(countsAfterFailure);
	}, 15_000);
});
