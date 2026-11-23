import { expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type * as PiHost from "@earendil-works/pi-coding-agent";
import { createTestTempDirFromPath } from "../../../plugin/src/shared/test-temp-dir";
import { resolvePiCodingAgentModule } from "./pi-session-api";
import { createPiPrimerRawProviderFactory } from "./primer-raw-provider-pi";
import { PiRetrospectiveRawProvider } from "./retrospective-raw-provider-pi";

test("Dreamer follows the host-selected session root and checks JSONL project ownership", async () => {
	const root = createTestTempDirFromPath(
		join(tmpdir(), "mc-pi-session-scope-"),
	);
	const agentDir = join(root, "agent");
	const cwd = join(root, "cwd");
	const otherCwd = join(root, "foreign-cwd");
	const envDir = join(root, "env");
	const explicitDir = join(root, "explicit");
	const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
	const previousSessionDir = process.env.PI_CODING_AGENT_SESSION_DIR;
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_CODING_AGENT_SESSION_DIR = envDir;

	function writeSession(dir: string, id: string, project = cwd) {
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, `${id}.jsonl`),
			`${JSON.stringify({ type: "session", version: 3, id, cwd: project })}\n`,
		);
	}

	async function expectScope(
		hostSessionDir: string,
		id: string,
		excluded: string[],
	) {
		const deps = { hostSessionDir, projectCwd: cwd };
		const retrospective = new PiRetrospectiveRawProvider(deps);
		const sessions =
			await retrospective.listProjectSessions("synthetic-project");
		expect(sessions.map((session) => session.sessionId)).toEqual([id]);
		const primer = createPiPrimerRawProviderFactory(deps);
		expect(await primer(id)).not.toBeNull();
		for (const other of excluded) expect(await primer(other)).toBeNull();
	}

	try {
		const { getAgentDir, SessionManager } =
			(await resolvePiCodingAgentModule()) as typeof PiHost;
		// Only let the real manager create session directories after isolation.
		expect(getAgentDir()).toBe(agentDir);
		mkdirSync(cwd, { recursive: true });
		const defaultDir = SessionManager.create(cwd).getSessionDir();
		writeSession(defaultDir, "default");
		writeSession(join(defaultDir, "too-deep"), "nested-default");
		writeSession(envDir, "env");
		writeSession(envDir, "other-project", otherCwd);
		writeSession(join(envDir, "private"), "nested-env");
		writeSession(explicitDir, "explicit");
		writeSession(join(explicitDir, "private"), "nested-explicit");

		// The embedded SDK's default ignores the process env; the CLI resolves
		// that env into a flat manager, with --session-dir taking precedence.
		await expectScope(defaultDir, "default", ["env", "nested-default"]);
		await expectScope(
			SessionManager.create(cwd, envDir).getSessionDir(),
			"env",
			["default", "other-project", "nested-env"],
		);
		await expectScope(
			SessionManager.create(cwd, explicitDir).getSessionDir(),
			"explicit",
			["env", "default", "nested-explicit"],
		);
	} finally {
		if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
		if (previousSessionDir === undefined)
			delete process.env.PI_CODING_AGENT_SESSION_DIR;
		else process.env.PI_CODING_AGENT_SESSION_DIR = previousSessionDir;
		rmSync(root, { recursive: true, force: true });
	}
});
