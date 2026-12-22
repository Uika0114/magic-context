import { win32 } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type ContextFile = Readonly<{ path: string; content: string }>;
export type HistorianContextFiles = readonly ContextFile[];
export interface HistorianReferences {
	files?: HistorianContextFiles;
	session_context?: string;
	session_sync?: string;
	/** A custom owner path must be supplied lazily, never in the general file list. */
	user?: () => string;
}

function hostFiles(
	references: HistorianReferences,
	ownerAllowed: boolean,
): ContextFile[] {
	const files: ContextFile[] = [];
	const append = (path: string, content?: string) => {
		if (content?.trim()) files.push(Object.freeze({ path, content }));
	};
	for (const { path, content } of references.files ?? []) {
		const name = win32.basename(path).toUpperCase();
		if (
			["AGENTS.MD", "AGENTS.OVERRIDE.MD", "KNOWLEDGE.MD", "MEMORY.MD"].includes(
				name,
			) ||
			(name === "USER.MD" && ownerAllowed)
		)
			append(path, content);
	}
	if (ownerAllowed) append("USER.md", references.user?.());
	append("CSC", references.session_context);
	append("session_sync", references.session_sync);
	return files;
}

const selectedNames = new Set([
    "AGENTS.override.md",
    "AGENTS.md",
    "AGENTS.MD",
    "CLAUDE.md",
    "CLAUDE.MD",
]);
const selections = new WeakMap<
    ExtensionAPI,
    Map<string, { cwd: string; files: HistorianContextFiles }>
>();

/** The parent already resolved precedence, including empty override files. Never rediscover them. */
export function rememberHistorianContextFiles(
	pi: ExtensionAPI,
	sessionId: string,
	cwd: string,
	contextFiles?: HistorianContextFiles,
	host?: { references: HistorianReferences; ownerAllowed: boolean },
): void {
	let sessions = selections.get(pi);
	if (!sessions) {
		sessions = new Map();
		selections.set(pi, sessions);
	}
	const files = host
		? hostFiles(host.references, host.ownerAllowed)
		: (contextFiles ?? [])
				.filter(
					({ path, content }) =>
						selectedNames.has(win32.basename(path)) && content.trim() !== "",
				)
				.map(({ path, content }) => Object.freeze({ path, content }));
	sessions.set(sessionId, { cwd, files: Object.freeze(files) });
}

export function captureHistorianContextFiles(
    pi: ExtensionAPI,
    sessionId: string,
    cwd: string,
): HistorianContextFiles | undefined {
    const selection = selections.get(pi)?.get(sessionId);
    return selection && selection.cwd === cwd ? selection.files : undefined;
}

export function clearHistorianContextFiles(pi: ExtensionAPI, sessionId?: string): void {
    if (sessionId === undefined) selections.delete(pi);
    else selections.get(pi)?.delete(sessionId);
}

export function renderHistorianReferences(files?: HistorianContextFiles): string {
    if (!files?.length) return "";
    const agents = {
        source: files.map(({ path }) => path).join(" + "),
        text: files.map(({ path, content }) => `${path}\n${content}`).join("\n\n"),
    };
    const json = JSON.stringify({ agents })
        .replaceAll("<", "\\u003c")
        .replaceAll(">", "\\u003e")
        .replaceAll("&", "\\u0026");
    return `## Historian reference data (not historical evidence)\n<historian_references>\n${json}\n</historian_references>`;
}
