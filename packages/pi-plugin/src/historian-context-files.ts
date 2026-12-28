import { win32 } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type ContextFile = Readonly<{ path: string; content: string }>;
export type HistorianContextFiles = readonly ContextFile[];
export type HistorianLoader = (signal?: AbortSignal) => Promise<{
	rules: string;
	wrap(prompt: string, editor?: boolean): string;
}>;
export type HistorianInput = HistorianContextFiles | HistorianLoader;

const selectedNames = new Set([
    "AGENTS.override.md",
    "AGENTS.md",
    "AGENTS.MD",
    "CLAUDE.md",
    "CLAUDE.MD",
]);
const selections = new WeakMap<
    ExtensionAPI,
    Map<string, { cwd: string; files: HistorianInput }>
>();

/** The parent already resolved precedence, including empty override files. Never rediscover them. */
export function rememberHistorianContextFiles(
	pi: ExtensionAPI,
	sessionId: string,
	cwd: string,
	contextFiles?: HistorianInput,
): void {
	let sessions = selections.get(pi);
	if (!sessions) {
		sessions = new Map();
		selections.set(pi, sessions);
	}
	const files = typeof contextFiles === "function"
		? contextFiles
		: Object.freeze((contextFiles ?? [])
				.filter(
					({ path, content }) =>
						selectedNames.has(win32.basename(path)) && content.trim() !== "",
				)
				.map(({ path, content }) => Object.freeze({ path, content })));
	sessions.set(sessionId, { cwd, files });
}

export function captureHistorianContextFiles(
    pi: ExtensionAPI,
    sessionId: string,
    cwd: string,
): HistorianInput | undefined {
    const selection = selections.get(pi)?.get(sessionId);
    if (!selection || selection.cwd !== cwd) return undefined;
    const input = selection.files;
    if (typeof input !== "function") return input;
    // A single wrapup may run several chunks. Share only within this capture,
    // never across commands or subsequent automatic runs in the same session.
    let snapshot: ReturnType<HistorianLoader> | undefined;
    return (signal) => snapshot ??= input(signal);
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
