import { expect, spyOn, test } from "bun:test";
import {
	mkdtempSync,
	mkdirSync,
	writeFileSync,
	rmSync,
	symlinkSync,
	realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	collectCurateFiles,
	rememberCurateFiles,
	clearCurateFiles,
} from "./curate-standing-files";
import { buildCurateStandingSnapshot } from "@magic-context/core/features/magic-context/dreamer/curate-standing";

test("curate grants authority only to the registered physical root and the still-selected current bytes", async () => {
	const base = mkdtempSync(join(tmpdir(), "curate-files-")),
		owner = {},
		id = "git:shared";
	try {
		const a = join(base, "A"),
			b = join(base, "B"),
			global = join(base, "global"),
			sub = join(a, "sub");
		for (const dir of [a, b, global, sub]) mkdirSync(dir);
		for (const dir of [a, b]) mkdirSync(join(dir, ".git"));
		const file = (d: string) => ({
			path: join(d, "AGENTS.md"),
			content: `Selected ${d}`,
		});
		for (const d of [a, b, global, sub])
			writeFileSync(file(d).path, "\uFEFF" + file(d).content);
		const grant = (root: string, include_global = false) => ({
			[id]: { authoritative_root: root, include_global },
		});
		const read = (cwd: string, root?: string, include = false) =>
			collectCurateFiles(
				owner,
				id,
				cwd,
				root ? grant(root, include) : {},
				async () => global,
			);
		rememberCurateFiles(owner, id, sub, [file(a), file(sub), file(global)]);
		expect(await read(sub)).toEqual([]);
		expect((await read(sub, a)).map((x) => x.sourceId)).toEqual([
			"pi_project_root",
		]);
		expect((await read(sub, a, true)).map((x) => x.sourceId)).toEqual([
			"pi_project_root",
			"pi_global",
		]);
		writeFileSync(join(a, "AGENTS.override.md"), "");
		const veto = buildCurateStandingSnapshot(await read(sub, a));
		expect(veto).toEqual({ text: "", standingClauses: {} });
		rmSync(join(a, "AGENTS.override.md"));
		writeFileSync(file(a).path, "edited before capture");
		rememberCurateFiles(owner, id, sub, [file(a)]);
		expect(await read(sub, a)).toEqual([]);
		clearCurateFiles(owner);
		rememberCurateFiles(owner, id, b, [file(b)]);
		expect(await read(b)).toEqual([]);
		expect(await read(b, a)).toEqual([]);
	} finally {
		rmSync(base, { recursive: true, force: true });
	}
});

test("dir grant rejects a redirected junction, including an ancestor of the configured root", async () => {
	const base = realpathSync.native(mkdtempSync(join(tmpdir(), "curate-dir-"))),
		alias = join(base, "current"),
		id = "dir:same",
		owner = {};
	try {
		for (const name of ["A", "B"]) {
			mkdirSync(join(base, name, "work"), { recursive: true });
			writeFileSync(join(base, name, "work", "AGENTS.md"), name);
		}
		const cwd = join(alias, "work"),
			run = async (name: string, root?: string) => {
				rememberCurateFiles(owner, id, cwd, [
					{ path: join(cwd, "AGENTS.md"), content: name },
				]);
				return collectCurateFiles(
					owner,
					id,
					cwd,
					root
						? { [id]: { authoritative_root: root, include_global: false } }
						: {},
					async () => undefined,
				);
			};
		symlinkSync(join(base, "A"), alias, "junction");
		expect(await run("A")).toEqual([]);
		expect(await run("A", cwd)).toEqual([]);
		const allowed = join(base, "A", "work");
		expect(await run("A", allowed)).toHaveLength(1);
		rmSync(alias, { recursive: true });
		symlinkSync(join(base, "B"), alias, "junction");
		expect(await run("B", allowed)).toEqual([]);
	} finally {
		rmSync(base, { recursive: true, force: true });
	}
});

test("a selected file resolving outside its authorized root grants no clauses", async () => {
	const root = realpathSync.native(
		mkdtempSync(join(tmpdir(), "curate-file-link-")),
	);
	let restore: (() => void) | undefined;
	try {
		const outside = join(root, "global"),
			authorized = join(root, "project");
		mkdirSync(outside);
		mkdirSync(authorized);
		const target = join(outside, "AGENTS.md"),
			link = join(authorized, "AGENTS.md");
		writeFileSync(target, "global instruction");
		try {
			symlinkSync(target, link, "file");
		} catch (error) {
			if (
				(error as NodeJS.ErrnoException).code !== "EPERM" ||
				process.platform !== "win32"
			)
				throw error;
			// Non-elevated Windows cannot create file symlinks. Exercise the same
			// physical-path decision with a synthetic resolver for this one entry.
			const native = realpathSync.native;
			const mock = spyOn(realpathSync, "native").mockImplementation(((
				p: string,
			) => (p === link ? target : native(p))) as typeof native);
			restore = () => mock.mockRestore();
		}
		const owner = {},
			id = "dir:project";
		rememberCurateFiles(owner, id, authorized, [
			{ path: link, content: "global instruction" },
		]);
		expect(
			buildCurateStandingSnapshot(
				await collectCurateFiles(
					owner,
					id,
					authorized,
					{ [id]: { authoritative_root: authorized, include_global: false } },
					async () => outside,
				),
			),
		).toEqual({ text: "", standingClauses: {} });
	} finally {
		restore?.();
		rmSync(root, { recursive: true, force: true });
	}
});
