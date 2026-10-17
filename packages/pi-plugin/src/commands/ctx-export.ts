import { relative, sep } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { ContextDatabase } from "@magic-context/core/features/magic-context/storage";
import {
	createHistorianExportDirectory,
	readHistorianExportSnapshot,
	readLatestSessionName,
	writeHistorianExportFiles,
} from "./historian-export";
import { createCtxStatusSender } from "./pi-command-utils";

export function registerCtxExportCommand(
	pi: ExtensionAPI,
	deps: { db: ContextDatabase },
): void {
	pi.registerCommand("ctx-export", {
		description:
			"Export this session's saved Historian summaries and run records",
		handler: async (args, ctx) => {
			const sendStatus = createCtxStatusSender(pi, ctx);
			if (args.trim() !== "") {
				sendStatus({
					title: "/ctx-export",
					text: "Usage: /ctx-export",
					level: "info",
					rpcDisplay: "notification",
				});
				return;
			}
			let directory: string | undefined;
			try {
				const id = ctx.sessionManager.getSessionId();
				const cwd = ctx.cwd;
				const memoryName = ctx.sessionManager.getSessionName();
				const sessionFile = ctx.sessionManager.getSessionFile();
				const name = await readLatestSessionName(sessionFile, memoryName);
				const snapshot = readHistorianExportSnapshot(
					deps.db,
					{ id, name: name ?? null, cwd, harness: "pi" },
					new Date(),
				);
				directory = await createHistorianExportDirectory(snapshot);
				await writeHistorianExportFiles(directory, snapshot);
				const { compartments, historianRuns, invocations } = snapshot.counts;
				sendStatus({
					title: "/ctx-export",
					text: `Historian exported: ${compartments} summaries, ${historianRuns} runs, ${invocations} invocation records\nDirectory: ${relative(cwd, directory).split(sep).join("/")}\nFiles: history.md, history.json`,
					level: "success",
					rpcDisplay: "notification",
				});
			} catch (error) {
				sendStatus({
					title: "/ctx-export",
					text: `Historian export failed: ${error instanceof Error ? error.message : String(error)}${directory ? `\nPartial files may remain in: ${directory}` : ""}`,
					level: "error",
					rpcDisplay: "notification",
				});
			}
		},
	});
}
