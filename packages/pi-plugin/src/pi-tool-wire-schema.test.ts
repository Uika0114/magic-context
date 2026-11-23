import { expect, test } from "bun:test";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { calibrationForModelKey } from "@magic-context/core/hooks/magic-context/decision-calibration";
import { createTestTempDirFromPath } from "../../plugin/src/shared/test-temp-dir";
import { readPiLkgFitEnvelope } from "./pi-lkg-fit-envelope";

if (process.env.MC640_HOST) {
	test("callable OMP schemas price exactly the real host wire-schema representation", async () => {
		const root = `${process.env.MC640_HOST}/node_modules/@oh-my-pi`;
		const { type } = await import(`${root}/omptype/src/index.ts`);
		const { toolWireSchema } = await import(
			`${root}/pi-ai/src/utils/schema/wire.ts`
		);
		const tool = {
			name: "read",
			description: "read",
			parameters: type({
				path: "string",
				"limit?": "number",
				"nested?": { enabled: "boolean" },
			}),
		};
		expect(typeof tool.parameters).toBe("function");
		const system = { getSystemPrompt: () => "system" };
		const freeze = calibrationForModelKey(null);
		const resolved = readPiLkgFitEnvelope(
			system,
			{ getAllTools: () => [tool] },
			"test/model",
			freeze,
			toolWireSchema,
		);
		const wire = readPiLkgFitEnvelope(
			system,
			{ getAllTools: () => [{ ...tool, parameters: toolWireSchema(tool) }] },
			"test/model",
			freeze,
		);
		expect(resolved).toBeDefined();
		expect(resolved).toEqual(wire);
	});
}

test.each([
	"native path",
	"file URL",
])("Pi resolves the serving CLI import-only wire schema ahead of the plugin copy (%s)", async (format) => {
	const dir = createTestTempDirFromPath(join(tmpdir(), "pi-wire-schema-"));
	const hostDir = join(dir, "host");
	const pluginDir = join(dir, "plugin");
	try {
		for (const [base, origin] of [
			[hostDir, "host"],
			[pluginDir, "plugin"],
		]) {
			const pkg = join(base, "node_modules", "@oh-my-pi", "pi-ai");
			mkdirSync(pkg, { recursive: true });
			writeFileSync(
				join(pkg, "package.json"),
				JSON.stringify({
					type: "module",
					exports: { "./utils/schema/wire": { import: "./wire.js" } },
				}),
			);
			writeFileSync(
				join(pkg, "wire.js"),
				`export function toolWireSchema(tool) { return { type: "object", title: "${origin}:" + tool.name }; }\n`,
			);
		}
		copyFileSync(
			new URL("./pi-tool-wire-schema.ts", import.meta.url),
			join(pluginDir, "resolver.ts"),
		);
		const cli = join(hostDir, "cli.js");
		writeFileSync(cli, "// synthetic host entry point\n");
		const base = format === "file URL" ? pathToFileURL(cli).href : cli;
		const script = `
				process.argv[1] = ${JSON.stringify(base)};
				const { loadPiToolWireSchema } = await import("./resolver.ts");
				const resolve = await loadPiToolWireSchema();
				console.log(JSON.stringify(resolve?.({ name: "read", description: "read", parameters: () => {} })));
			`;
		const child = Bun.spawn(
			[process.execPath, "--no-install", "--eval", script],
			{ cwd: pluginDir, stdout: "pipe", stderr: "pipe" },
		);
		const [output, error, exit] = await Promise.all([
			new Response(child.stdout).text(),
			new Response(child.stderr).text(),
			child.exited,
		]);
		expect({ exit, error, output: output.trim() }).toEqual({
			exit: 0,
			error: "",
			output: JSON.stringify({ type: "object", title: "host:read" }),
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
