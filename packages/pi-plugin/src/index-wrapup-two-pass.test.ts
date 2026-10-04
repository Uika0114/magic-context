import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = ts.createSourceFile(
	"index.ts",
	readFileSync(new URL("./index.ts", import.meta.url), "utf8"),
	ts.ScriptTarget.Latest,
	true,
	ts.ScriptKind.TS,
);

const registrations: ts.ObjectLiteralExpression[] = [];
function visit(node: ts.Node): void {
	if (
		ts.isCallExpression(node) &&
		ts.isIdentifier(node.expression) &&
		node.expression.text === "registerCtxWrapupCommand" &&
		node.arguments[1] &&
		ts.isObjectLiteralExpression(node.arguments[1])
	) {
		registrations.push(node.arguments[1]);
	}
	ts.forEachChild(node, visit);
}
visit(source);

describe("G1 wrapup production config wiring", () => {
	for (const phase of ["boot", "runtime"] as const) {
		for (const twoPass of [undefined, false, true]) {
			it(`${phase} forwards resolved twoPass=${twoPass}`, () => {
				expect(registrations).toHaveLength(1);
				const registration = registrations[0];
				let options = registration;
				if (phase === "runtime") {
					const resolver = registration.properties.find(
						(property) =>
							ts.isPropertyAssignment(property) &&
							property.name.getText(source) === "resolveRuntimeDeps",
					);
					expect(resolver && ts.isPropertyAssignment(resolver)).toBe(true);
					if (!resolver || !ts.isPropertyAssignment(resolver))
						throw new Error("runtime resolver missing");
					const fn = resolver.initializer;
					if (!ts.isArrowFunction(fn) || !ts.isBlock(fn.body))
						throw new Error("runtime resolver is not a block");
					const returned = fn.body.statements.find(ts.isReturnStatement);
					if (
						!returned?.expression ||
						!ts.isObjectLiteralExpression(returned.expression)
					)
						throw new Error("runtime return missing");
					options = returned.expression;
				}
				const field = options.properties.find(
					(property) =>
						ts.isPropertyAssignment(property) &&
						property.name.getText(source) === "historianTwoPass",
				);
				expect(field && ts.isPropertyAssignment(field)).toBe(true);
				if (!field || !ts.isPropertyAssignment(field))
					throw new Error("two-pass config wiring missing");
				const actual = runInNewContext(
					`(${field.initializer.getText(source)})`,
					{
						bootProjectDeps: { historianConfig: { twoPass } },
						historian: { twoPass },
					},
				);
				expect(actual).toBe(twoPass);
			});
		}
	}
});
