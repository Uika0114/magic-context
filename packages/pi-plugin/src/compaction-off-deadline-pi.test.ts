import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { createTestTempDir } from "../../plugin/src/shared/test-temp-dir";

test.skipIf(process.platform !== "win32")(
	"native Windows Pi bounds compaction mode publication when the WAL writer releases after the work deadline",
	async () => {
		const { dir, cleanup } = createTestTempDir("pi-native-compaction-mode-");
		try {
			const build = await Bun.build({
				entrypoints: [
					fileURLToPath(
						new URL("./compaction-off-deadline-pi.fixture.ts", import.meta.url),
					),
				],
				outdir: dir,
				naming: "compaction-mode.mjs",
				target: "node",
				format: "esm",
				external: ["bun:sqlite", "bun:ffi", "node:sqlite"],
			});
			expect(build.success, build.logs.map(String).join("\n")).toBe(true);
			const bundle = build.outputs[0]?.path;
			if (!bundle) throw new Error("Missing native fixture bundle");
			const child = Bun.spawn(["node", bundle, dir], {
				cwd: dir,
				env: {
					PATH: process.env.PATH,
					SystemRoot: process.env.SystemRoot,
					NODE_OPTIONS: process.env.NODE_OPTIONS,
					NODE_ENV: "test",
					HOME: dir,
					USERPROFILE: dir,
					APPDATA: dir,
					LOCALAPPDATA: dir,
					XDG_DATA_HOME: dir,
					XDG_CONFIG_HOME: dir,
					MAGIC_CONTEXT_TEST_DATA_DIR: dir,
					TEMP: dir,
					TMP: dir,
					TMPDIR: dir,
				},
				stdout: "pipe",
				stderr: "pipe",
				windowsHide: true,
			});
			const [exit, stdout, stderr] = await Promise.all([
				child.exited,
				new Response(child.stdout).text(),
				new Response(child.stderr).text(),
			]);
			expect(exit, stdout + stderr).toBe(0);
			const proof = JSON.parse(stdout);
			expect(proof.bun).toBeNull();
			expect(proof.results).toEqual([
				{ name: "uncontended", mode: "on", error: null },
				{ name: "released", mode: "on", error: null },
				{ name: "late-release", mode: "off", error: "deadline" },
				{ name: "held", mode: "off", error: "busy" },
				{ name: "expired", mode: "off", error: "deadline" },
			]);
		} finally {
			cleanup();
		}
	},
	30_000,
);
