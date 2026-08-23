import { afterEach, describe, expect, it, mock } from "bun:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import magicContextPiExtension from "./index";
import { MAGIC_CONTEXT_PI_SUBAGENT_ENV } from "./subagent-runner";

const originalSubagentEnv = process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];

function createCountingPi() {
	const events: string[] = [];
	const tools: string[] = [];
	const flags: string[] = [];
	const commands: string[] = [];
	const entryRenderers: string[] = [];
	const pi = {
		on: mock((event: string) => {
			events.push(event);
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
	return { pi, events, tools, flags, commands, entryRenderers };
}

afterEach(() => {
	if (originalSubagentEnv === undefined) {
		delete process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];
	} else {
		process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV] = originalSubagentEnv;
	}
});

describe("Pi full extension subagent env guard", () => {
	it("no-ops before registering anything inside Magic Context Pi subagents", async () => {
		process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV] = "1";
		const registrations = createCountingPi();

		await magicContextPiExtension(registrations.pi);

		expect(registrations.events).toEqual([]);
		expect(registrations.tools).toEqual([]);
		expect(registrations.flags).toEqual([]);
		expect(registrations.commands).toEqual([]);
		expect(registrations.entryRenderers).toEqual([]);
	});

	it("registers only the deferred hook when the guard is absent", async () => {
		delete process.env[MAGIC_CONTEXT_PI_SUBAGENT_ENV];
		const registrations = createCountingPi();

		await magicContextPiExtension(registrations.pi);

		expect(registrations.events).toEqual(["session_start"]);
		expect(registrations.tools).toEqual([]);
		expect(registrations.flags).toEqual([]);
		expect(registrations.commands).toEqual([]);
		expect(registrations.entryRenderers).toEqual([]);
	});
});
