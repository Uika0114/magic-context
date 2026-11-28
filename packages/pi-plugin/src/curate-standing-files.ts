import {
	closeSync,
	fstatSync,
	openSync,
	readSync,
	realpathSync,
	statSync,
} from "node:fs";
import {
	basename,
	dirname,
	join,
	isAbsolute,
	normalize,
	resolve,
} from "node:path";
import {
	expandConfigPath,
	type DreamerConfig,
} from "@magic-context/core/config/schema/magic-context";
import type { CurateStandingSourceInput } from "@magic-context/core/features/magic-context/dreamer/curate-standing";
import { projectGitRootDirectory } from "@magic-context/core/features/magic-context/memory/project-identity";

const names = new Set([
	"AGENTS.override.md",
	"AGENTS.md",
	"AGENTS.MD",
	"CLAUDE.md",
	"CLAUDE.MD",
]);
const key = (p: string) =>
	process.platform === "win32" ? normalize(p).toLowerCase() : normalize(p);
type FileSelection = readonly { path: string; content: string }[];
const selections = new WeakMap<
	object,
	{ project: string; cwd: string; files: FileSelection }
>();
export function rememberCurateFiles(
	owner: object,
	project: string,
	cwd: string,
	files?: FileSelection,
) {
	selections.set(owner, {
		project,
		cwd,
		files: (files ?? [])
			.filter((f) => names.has(basename(f.path)) && !!f.content.trim())
			.map((f) => ({ ...f })),
	});
}
export function hasCurateSelection(
	owner: object,
	project: string,
	cwd: string,
): boolean {
	const selection = selections.get(owner);
	return selection?.project === project && selection.cwd === cwd;
}
export function clearCurateFiles(owner: object) {
	selections.delete(owner);
}
export async function collectCurateFiles(
	owner: object,
	project: string,
	cwd: string,
	pools: DreamerConfig["curate_standing_pools"],
	getAgentDir: () => Promise<string | undefined>,
): Promise<CurateStandingSourceInput[]> {
	const selection = selections.get(owner);
	if (
		!selection ||
		selection.project !== project ||
		selection.cwd !== cwd ||
		!pools ||
		!Object.hasOwn(pools, project)
	)
		return [];
	const entry = pools[project];
	if (!entry) return [];
	const expanded = expandConfigPath(entry.authoritative_root);
	if (!isAbsolute(expanded)) return [];
	let root: string;
	try {
		const physical = realpathSync.native(expanded);
		const dir = project.startsWith("git:")
			? projectGitRootDirectory(cwd)
			: project.startsWith("dir:")
				? cwd
				: null;
		if (
			!dir ||
			key(resolve(expanded)) !== key(physical) ||
			key(realpathSync.native(dir)) !== key(physical)
		)
			return [];
		root = key(physical);
	} catch {
		return [];
	}
	let global: string | undefined;
	if (entry.include_global) {
		try {
			const dir = await getAgentDir();
			if (dir) global = key(realpathSync.native(dir));
		} catch {
			/* unavailable on this host */
		}
	}
	const sources: CurateStandingSourceInput[] = [],
		seen = new Set<string>();
	let remaining = 512 * 1024;
	for (const file of selection.files) {
		let fd: number | undefined;
		try {
			const physical = realpathSync.native(file.path),
				parent = key(dirname(physical));
			if (
				(parent !== root && parent !== global) ||
				!names.has(basename(physical)) ||
				seen.has(key(physical))
			)
				continue;
			const selectedName = basename(file.path);
			if (key(realpathSync.native(dirname(file.path))) !== parent) continue;
			let shadowed = false;
			for (const name of names) {
				if (key(name) === key(selectedName)) break;
				if (
					statSync(join(dirname(file.path), name), {
						throwIfNoEntry: false,
					})?.isFile()
				) {
					shadowed = true;
					break;
				}
			}
			if (shadowed) continue;
			fd = openSync(physical, "r");
			const stat = fstatSync(fd),
				limit = Math.min(256 * 1024, remaining);
			if (!stat.isFile() || stat.size > limit) continue;
			const bytes = Buffer.alloc(stat.size + 1);
			let used = 0;
			while (used < bytes.length) {
				const n = readSync(fd, bytes, used, bytes.length - used, null);
				if (!n) break;
				used += n;
			}
			remaining -= used;
			if (
				used !== stat.size ||
				bytes
					.subarray(0, used)
					.toString("utf8")
					.replace(/^\uFEFF/, "") !== file.content
			)
				continue;
			seen.add(key(physical));
			sources.push({
				scope: "pool",
				sourceId: parent === root ? "pi_project_root" : "pi_global",
				sourceLabel: basename(physical),
				content: file.content,
			});
		} catch {
			/* Missing, relocated, or unreadable sources do not authorize archive. */
		} finally {
			if (fd !== undefined) closeSync(fd);
		}
	}
	return sources;
}
