import { describe, expect, test } from "bun:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { PiMaintenance } from "@magic-context/core/features/magic-context/pi-maintenance";
import { withPiMaintenance } from "./maintenance";

type Callback = (...args: any[]) => any;
const EVENT = "pi-web:maintenance:v1";
const OWNER = "offline-owner";

function fixture() {
	const hooks = new Map<string, Callback[]>();
	const listeners = new Set<Callback>();
	const commands = new Map<string, Callback>();
	const tools = new Map<string, Callback>();
	const raw = {
		on(name: string, callback: Callback) {
			hooks.set(name, [...(hooks.get(name) ?? []), callback]);
		},
		events: {
			on(name: string, callback: Callback) {
				expect(name).toBe(EVENT);
				listeners.add(callback);
				return () => listeners.delete(callback);
			},
		},
		registerCommand(name: string, options: { handler: Callback }) {
			commands.set(name, options.handler);
		},
		registerTool(options: { name: string; execute: Callback }) {
			tools.set(options.name, options.execute);
		},
		getFlag: () => "unchanged",
	};
	const state = new PiMaintenance(() => 100);
	const originalCommand = raw.registerCommand;
	const api = withPiMaintenance(raw as unknown as ExtensionAPI, state);
	const start = (mode = "rpc") => {
		for (const handler of hooks.get("session_start") ?? []) {
			handler({}, { mode });
		}
	};
	const request = (action: string, extra: Record<string, unknown> = {}) => {
		const replies: any[] = [];
		const message = {
			version: 1,
			ownerId: OWNER,
			expiresAt: 1_000,
			action,
			report: (reply: unknown) => replies.push(reply),
			...extra,
		};
		for (const handler of listeners) handler(message);
		return replies;
	};
	return {
		raw,
		state,
		api,
		hooks,
		listeners,
		commands,
		tools,
		originalCommand,
		start,
		request,
	};
}

describe("Pi maintenance event adapter", () => {
	test("registers statically and responds only after RPC activation", () => {
		const f = fixture();
		expect(f.request("probe")).toEqual([]);
		f.start("interactive");
		expect(f.request("probe")).toEqual([]);
		f.start();
		const [reply] = f.request("probe");
		expect(reply.participant).toBe("magic-context");
		expect(reply.instanceId).toMatch(/^[a-f0-9-]+$/);
		expect(reply.paused).toBe(false);
		expect(reply.blockers).toEqual([]);
	});

	test("invalid public messages cannot change the fence", () => {
		const f = fixture();
		f.start();
		for (const extra of [
			{ version: 2 },
			{ ownerId: "" },
			{ expiresAt: Infinity },
			{ action: "unknown" },
			{ report: undefined },
		]) {
			expect(f.request("pause", extra)).toEqual([]);
			expect(f.state.isPaused()).toBe(false);
		}
	});

	test("shutdown keeps a scalar terminal receipt without reopening a seal", () => {
		const f = fixture();
		f.start();
		f.request("pause");
		f.request("seal");
		for (const handler of f.hooks.get("session_shutdown") ?? []) handler();
		expect(f.listeners.size).toBe(1);
		expect(f.request("probe")[0].closed).toBe(true);
		expect(f.state.isPaused()).toBe(true);
	});

	test("facade does not mutate the original loader API", () => {
		const f = fixture();
		expect(f.raw.registerCommand).toBe(f.originalCommand);
		expect(f.api.getFlag("fake")).toBe("unchanged");
		expect(f.api.events).toBe(f.raw.events);
	});

	test("whole command remains busy; pause does not abort its continuation", async () => {
		const f = fixture();
		f.start();
		let finish!: () => void;
		const pending = new Promise<void>((done) => {
			finish = done;
		});
		let completed = false;
		f.api.registerCommand("fake", {
			description: "offline fixture",
			handler: async () => {
				await pending;
				await f.state.run("publication", () => {
					completed = true;
				});
			},
		});
		const job = f.commands.get("fake")!("", {});
		expect(f.request("pause")[0].blockers).toEqual(["command"]);
		await expect(f.commands.get("fake")!("", {})).rejects.toThrow("paused");
		finish();
		await job;
		expect(completed).toBe(true);
		expect(f.request("probe")[0].blockers).toEqual([]);
	});

	test("tools are rejected before execution and resume normally", async () => {
		const f = fixture();
		f.start();
		let runs = 0;
		f.api.registerTool({
			name: "fake",
			execute: async () => {
				runs++;
				return {};
			},
		} as never);
		f.request("pause");
		await expect(f.tools.get("fake")!()).rejects.toThrow("paused");
		expect(runs).toBe(0);
		f.request("resume");
		await f.tools.get("fake")!();
		expect(runs).toBe(1);
	});
	test("retired runtime still reports detached final publication; seal waits", async () => {
		const f = fixture(); f.start();
		let finish!: () => void;
		const job = f.state.run("historian", () => new Promise<void>((resolve) => { finish = resolve; }));
		for (const handler of f.hooks.get("session_shutdown") ?? []) handler();
		expect(f.request("probe")[0].closed).toBe(false);
		expect(f.request("pause")[0].blockers).toContain("historian");
		expect(f.request("seal")[0].blockers).toContain("maintenance_busy");
		finish(); await job;
		expect(f.request("probe")[0].closed).toBe(true);
		expect(f.request("seal")[0].blockers).toEqual([]);
	});

	test("facade counts async hooks, preserves synchronous returns and allows shutdown", async () => {
		const f = fixture(); f.start();
		f.api.on("agent_end", () => undefined);
		expect(f.hooks.get("agent_end")![0]({}, {})).toBeUndefined();
		let finish!: () => void;
		f.api.on("context", () => new Promise<void>((resolve) => { finish = resolve; }));
		const pending = f.hooks.get("context")![0]({}, {});
		expect(f.request("pause")[0].blockers).toContain("hook");
		finish(); await pending;
		let cleaned = false;
		f.api.on("session_shutdown", () => { cleaned = true; });
		for (const handler of f.hooks.get("session_shutdown") ?? []) await handler({}, {});
		expect(cleaned).toBe(true);
		expect(f.request("probe")[0].closed).toBe(true);
	});
});
