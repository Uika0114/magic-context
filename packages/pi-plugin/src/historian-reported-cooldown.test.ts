import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { SubagentRunResult } from "./subagent-runner";

type Failure = Extract<SubagentRunResult, { ok: false }>;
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
function declaration(name: string): string {
	const node = ast.statements.find(
		(item) => ts.isFunctionDeclaration(item) && item.name?.text === name,
	);
	if (!node) throw new Error(`missing production function ${name}`);
	return node.getText(ast);
}
const sandbox: {
	prompt?: (error: string) => boolean;
	run?: (result: Failure) => boolean;
} = {};
runInNewContext(
	ts.transpileModule(
		`${declaration("isTransientHistorianPromptError")}\n` +
			`${declaration("isTransientHistorianRunFailure")}\n` +
			"globalThis.prompt = isTransientHistorianPromptError; globalThis.run = isTransientHistorianRunFailure;",
		{
			compilerOptions: {
				target: ts.ScriptTarget.ES2022,
				module: ts.ModuleKind.CommonJS,
			},
		},
	).outputText,
	sandbox,
);
if (!sandbox.prompt || !sandbox.run)
	throw new Error("missing extracted classifiers");
const promptError = sandbox.prompt;
const runFailure = sandbox.run;

function failed(error: string): Failure {
	// Use the real failure enum, not a fictitious model_cooldown reason.
	return { ok: false, reason: "model_failed", error, durationMs: 1 };
}

describe("G1 reported cooldown uses the existing error-text contract", () => {
	for (const marker of ["model_cooldown", "MODEL_COOLDOWN"]) {
		it(`does not short-retry a genuine model_failed result with ${marker}`, () => {
			expect(
				runFailure(failed(`429 ${marker}: fixture pool cooling down`)),
			).toBe(false);
		});
	}
	it("does not short-retry the thrown-error path with the same reported marker", () => {
		expect(promptError("429 model_cooldown: fixture pool cooling down")).toBe(
			false,
		);
	});
	it("preserves normal 429 prompt retry", () => {
		expect(promptError("429 fixture rate limit")).toBe(true);
	});
	it("preserves normal model_failed 429 retry", () => {
		expect(runFailure(failed("429 fixture rate limit"))).toBe(true);
	});
	it("preserves caller abort without retry", () => {
		expect(
			runFailure({
				ok: false,
				reason: "abort",
				error: "429 fixture",
				durationMs: 1,
			}),
		).toBe(false);
	});
	it("preserves the existing structured timeout retry", () => {
		expect(
			runFailure({
				ok: false,
				reason: "timeout",
				error: "fixture timeout",
				durationMs: 1,
			}),
		).toBe(true);
	});
	it("preserves a non-transient invalid prompt", () => {
		expect(promptError("400 invalid request fixture")).toBe(false);
	});
});
