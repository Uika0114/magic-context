import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { parse } from "comment-json";

const rootUrl = new URL("../../../", import.meta.url);
const root = JSON.parse(readFileSync(new URL("package.json", rootUrl), "utf8"));
const pkg = JSON.parse(
	readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);
const sdkVersion = "1.8.0";
const sdkNames = [
	"chord",
	"pi-agent-core",
	"pi-ai",
	"pi-codemode",
	"pi-coding-agent",
	"pi-mcp",
	"pi-telemetry",
	"pi-tui",
];
const sdk = sdkNames.map((name) => `@earendil-works/${name}`);
const lock = parse(readFileSync(new URL("bun.lock", rootUrl), "utf8")) as {
	lockfileVersion: number;
	packages: Record<string, [string, ...unknown[]]>;
};

describe("private development SDK lock contract", () => {
	test("uses only version-scoped rules, never a global SDK override", () => {
		for (const name of sdk) {
			expect(root.overrides[`${name}@${sdkVersion}`]).toBe(sdkVersion);
			expect(root.overrides[name]).toBeUndefined();
			expect(pkg.devDependencies[name]).toBe(sdkVersion);
		}
		expect(root.overrides["adm-zip"]).toBe("^0.6.1");
		expect(Object.keys(root.overrides)).toHaveLength(9);
	});

	test("uses the exact default host graph alongside upstream test aliases", () => {
		expect(lock.lockfileVersion).toBe(3);
		for (const name of sdk) {
			expect(lock.packages[name]?.[0]).toBe(`${name}@${sdkVersion}`);
		}
		expect(lock.packages["pi-ai-130"]?.[0]).toBe("@earendil-works/pi-ai@1.3.0");
		expect(lock.packages["pi-coding-agent-130"]?.[0]).toBe(
			"@earendil-works/pi-coding-agent@1.3.0",
		);
	});

	test("retains every explicit older compatibility alias", () => {
		const aliases = Object.entries<string>(pkg.devDependencies).filter(
			([name]) => /^pi-(agent-core|ai|coding-agent)-0(86|87)$/.test(name),
		);
		expect(aliases).toHaveLength(5);
		for (const [name, spec] of aliases) {
			expect(lock.packages[name][0]).toBe(spec.slice(4));
		}
	});

	test("matches the exact toolchain with the v3 install floor", () => {
		expect(root.packageManager).toBe("bun@1.4.2");
		expect(root.engines.bun).toBe(">=1.4.2");
	});
});

const guardUrl = new URL("scripts/check-bun.mjs", rootUrl);
const guard = readFileSync(guardUrl, "utf8")
	.replace(/^import[^\n]*\n/, "")
	.replaceAll("import.meta.url", JSON.stringify(guardUrl.href));

describe("actual Bun preflight", () => {
	for (const version of [
		"1.3.14",
		"1.4.0",
		"1.4.1",
		"1.4.2",
		"1.4.3",
		"2.0.0",
	]) {
		test(`checks ${version} through the production guard`, () => {
			const errors: string[] = [];
			let exitCode = 0;
			runInNewContext(guard, {
				URL,
				readFileSync: () => JSON.stringify(root),
				process: {
					versions: { bun: version },
					exit: (code: number) => {
						exitCode = code;
					},
				},
				console: { error: (message: string) => errors.push(message) },
			});
			const old = ["1.3.14", "1.4.0", "1.4.1"].includes(version);
			expect(exitCode).toBe(old ? 1 : 0);
			if (old) {
				expect(errors).toHaveLength(1);
				expect(errors[0]).toContain("bun@1.4.2");
				expect(errors[0]).toContain("v3");
				expect(errors[0]).not.toContain("serial");
			} else expect(errors).toEqual([]);
		});
	}
});
