import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const manifest = JSON.parse(
	readFileSync(join(import.meta.dir, "..", "package.json"), "utf8"),
);
const sdkNames = [
	"chord",
	"pi-agent-core",
	"pi-ai",
	"pi-codemode",
	"pi-coding-agent",
	"pi-mcp",
	"pi-telemetry",
	"pi-tui",
] as const;

describe("private Pi candidate metadata", () => {
	it("keeps the private artifact and extension entry identities explicit", () => {
		expect(manifest.name).toBe("@uika0114/pi-magic-context");
		expect(manifest.version).toBe("0.49.71-uika.1");
		expect(manifest.private).toBe(true);
		expect(manifest.repository.url).toBe(
			"https://github.com/Uika0114/magic-context",
		);
		expect(manifest.main).toBe("dist/index.js");
		expect(manifest.exports["."].import).toBe("./dist/index.js");
		expect(manifest.pi.extensions).toEqual(["./dist/index.js"]);
		expect(manifest.omp.extensions).toEqual(["./dist/index.js"]);
	});

	it("pins the complete development SDK and keeps old compatibility fixtures", () => {
		for (const name of sdkNames) {
			expect(manifest.devDependencies[`@earendil-works/${name}`]).toBe("1.8.0");
		}
		for (const name of ["pi-coding-agent", "pi-tui", "pi-ai"]) {
			expect(manifest.peerDependencies[`@earendil-works/${name}`]).toBe(
				">=1.8.0",
			);
			expect(
				manifest.peerDependenciesMeta[`@earendil-works/${name}`].optional,
			).toBe(true);
		}
		expect(manifest.devDependencies["pi-agent-core-087"]).toBe(
			"npm:@earendil-works/pi-agent-core@0.87.1",
		);
		expect(manifest.devDependencies["pi-ai-086"]).toBe(
			"npm:@earendil-works/pi-ai@0.86.0",
		);
		expect(manifest.devDependencies["pi-coding-agent-086"]).toBe(
			"npm:@earendil-works/pi-coding-agent@0.86.0",
		);
		expect(manifest.devDependencies["pi-coding-agent-087"]).toBe(
			"npm:@earendil-works/pi-coding-agent@0.87.1",
		);
	});

	it("freezes direct inputs without changing the bundled TypeBox contract", () => {
		for (const section of [
			"dependencies",
			"optionalDependencies",
			"devDependencies",
		]) {
			for (const version of Object.values(manifest[section])) {
				expect(version).toMatch(
					/^(?:npm:@[^/]+\/[^@]+@)?\d+\.\d+\.\d+(?:-[\w.-]+)?$/,
				);
			}
		}
		expect(manifest.dependencies.typebox).toBeUndefined();
		expect(manifest.devDependencies.typebox).toBe("1.3.27");
		expect(manifest.optionalDependencies.sharp).toBe("0.35.5");
		expect(manifest.peerDependencies.typebox).toBe("*");
		expect(manifest.peerDependenciesMeta.typebox.optional).toBe(true);
	});

	it("uses upstream selective prebuild cleanup, worker entries and explicit full clean", () => {
		expect(manifest.scripts.build).toContain(
			"&& bun ../../scripts/clean-dist-chunks.mjs dist ",
		);
		expect(manifest.scripts.build).toContain("migration-worker.js");
		expect(manifest.scripts.build).toContain("auto-search-worker.ts");
		expect(manifest.scripts.build).toContain(
			"--external @earendil-works/pi-ai",
		);
		expect(manifest.scripts.build).not.toMatch(/\brm\s|clean-dist\.mjs --all/);
		expect(manifest.scripts.clean).toBe("node scripts/clean-dist.mjs --all");
		expect(manifest.scripts["test:clean"]).toBe(
			"node --test scripts/clean-dist.test.mjs",
		);
		expect(manifest.files).toEqual(["dist", "README.md"]);
		expect(manifest.scripts.prepublishOnly).toBe("bun run build");
	});
});
