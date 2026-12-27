import { join, relative, sep } from "node:path";
import { writeFile } from "node:fs/promises";
import { getContextStoreUuid } from "@magic-context/core/features/magic-context/context-store-uuid";
import { isNoContentCompartment } from "@magic-context/core/features/magic-context/no-content-compartment";
import type { BoundPiHost } from "../controlled-host";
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
	deps: { db: ContextDatabase; host?: BoundPiHost },
): void {
	pi.registerCommand("ctx-export", {
		description: deps.host
			? "导出历史分卷 [p1|p2|p3|p4] [compare]"
			: "Export this session's saved Historian summaries and run records",
		handler: async (args, ctx) => {
			const sendStatus = createCtxStatusSender(pi, ctx);
			const started = Date.now();
			const words = args.trim() ? args.trim().split(/\s+/) : [];
			const compare = words.at(-1) === "compare";
			if (compare) words.pop();
			const layer = (words[0] ?? "p1") as "p1" | "p2" | "p3" | "p4";
			if (words.length > 1 || !/^p[1-4]$/.test(layer)) {
				sendStatus({
					title: "/ctx-export",
					text: deps.host ? "用法：/ctx-export [p1|p2|p3|p4] [compare]" : "Usage: /ctx-export",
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
				if (deps.host || args.trim()) {
					const docs: string[] = [];
					const notify = (text: string) => sendStatus({ title: "/ctx-export", text, level: "info" });
					if (compare) {
						const uuid = getContextStoreUuid(deps.db);
						const samples = uuid && await deps.host?.comparisonDocuments?.(layer, uuid, snapshot.exportedAt);
						if (!samples?.length) return notify("当前会话没有已记录的对照样本。");
						for (const [, body] of samples) docs.push(body);
					} else {
						const rows = snapshot.compartments.filter(row => !isNoContentCompartment(row));
						if (!rows.length) return notify("当前会话尚无已归档的分卷。");
						const parts = [`# 历史归档 · ${layer.toUpperCase()}`, snapshot.exportedAt];
						for (const row of rows) {
							const body = row[layer];
							if (row.legacy || row.rebaseStatus === "unresolved" || typeof body !== "string")
								return notify("存在来源未确认或缺少所选层级的分卷，未导出。");
							parts.push(`## ${row.title}（${row.startMessage}–${row.endMessage}）`, body);
						}
						docs.push(parts.join("\n\n") + "\n");
					}
					const upload = (ctx as typeof ctx & { exportDocument?: (filename: string, content: string) => Promise<void> }).exportDocument;
					if (!upload) directory = await createHistorianExportDirectory(snapshot);
					for (const [index, body] of docs.entries()) {
						const file = `ctx-export-${layer}${compare ? `-compare-${index + 1}` : ""}.md`;
						ctx.signal?.throwIfAborted();
						if (upload) await upload(file, body);
						else await writeFile(join(directory!, file), body, "utf8");
					}
					return notify(directory ? `已导出至 ${relative(cwd, directory).split(sep).join("/")}` : `已发送 ${docs.length} 份 ${layer.toUpperCase()} 归档文档。`);
				}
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
				if (deps.host) {
					console.error("ctx-export failed", ctx.sessionManager.getSessionId(), error instanceof Error ? error.name : typeof error, Date.now() - started);
					sendStatus({ title: "/ctx-export", text: "导出未完成，请核对投递结果，不要自动重发。", level: "error" });
					return;
				}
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
