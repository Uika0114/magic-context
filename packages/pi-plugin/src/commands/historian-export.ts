import { mkdir, open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { ContextDatabase } from "@magic-context/core/features/magic-context/storage";
import type {
	HistorianRunKind,
	HistorianRunStatus,
} from "@magic-context/core/features/magic-context/storage-historian-runs";
import type { SubagentInvocationStatus } from "@magic-context/core/features/magic-context/storage-subagent-invocations";

export interface HistorianExportSession {
	id: string;
	name: string | null;
	cwd: string;
	harness: "pi";
}

export interface CompartmentExport {
	id: number;
	sequence: number;
	startMessage: number;
	endMessage: number;
	startMessageId: string | null;
	endMessageId: string | null;
	title: string;
	content: string;
	p1: string | null;
	p2: string | null;
	p3: string | null;
	p4: string | null;
	importance: number;
	episodeType: string | null;
	legacy: number;
	rebaseStatus: string;
	createdAt: number;
}

export interface HistorianRunExport {
	id: number;
	subagentInvocationId: number | null;
	runKind: HistorianRunKind;
	status: HistorianRunStatus;
	failureReason: string | null;
	chunkStartOrdinal: number | null;
	chunkEndOrdinal: number | null;
	unprocessedFrom: number | null;
	compartmentsProduced: number;
	compartmentIdMin: number | null;
	compartmentIdMax: number | null;
	factsEmitted: number;
	factsByCategory: Record<string, number> | null;
	eventsEmitted: number;
	importanceMin: number | null;
	importanceMax: number | null;
	importanceAvg: number | null;
	discardedLast: number;
	legacy: number;
	createdAt: number;
}

export interface HistorianInvocationExport {
	id: number;
	subagent: "historian" | "historian_editor" | "recomp";
	providerId: string | null;
	modelId: string | null;
	task: string | null;
	startedAt: number;
	endedAt: number | null;
	status: SubagentInvocationStatus;
	inputTokens: number;
	outputTokens: number;
	cacheReadTokens: number;
	cacheWriteTokens: number;
	error: string | null;
	parentInvocationId: number | null;
}

export interface HistorianExportV1 {
	format: "magic-context.historian-export";
	schemaVersion: 1;
	exportedAt: string;
	session: HistorianExportSession;
	scope: {
		history: "currently-persisted";
		rawTranscriptIncluded: false;
		providerPayloadsIncluded: false;
		diagnosticTextIncluded: true;
	};
	counts: { compartments: number; historianRuns: number; invocations: number };
	compartments: CompartmentExport[];
	historianRuns: HistorianRunExport[];
	invocations: HistorianInvocationExport[];
}

type HistorianRunDbRow = Omit<HistorianRunExport, "factsByCategory"> & {
	factsByCategoryJson: string | null;
};

export function readHistorianExportSnapshot(
	db: ContextDatabase,
	session: HistorianExportSession,
	exportedAt: Date,
): HistorianExportV1 {
	const rows = db
		.transaction(() => ({
			compartments: db
				.prepare(`
			SELECT id, sequence, start_message AS startMessage, end_message AS endMessage,
			       start_message_id AS startMessageId, end_message_id AS endMessageId,
			       title, content, p1, p2, p3, p4, importance, episode_type AS episodeType,
			       legacy, rebase_status AS rebaseStatus, created_at AS createdAt
			FROM compartments WHERE session_id = ? AND harness = ?
			ORDER BY sequence ASC, id ASC
		`)
				.all(session.id, session.harness) as CompartmentExport[],
			historianRuns: db
				.prepare(`
			SELECT id, subagent_invocation_id AS subagentInvocationId, run_kind AS runKind,
			       status, failure_reason AS failureReason, chunk_start_ordinal AS chunkStartOrdinal,
			       chunk_end_ordinal AS chunkEndOrdinal, unprocessed_from AS unprocessedFrom,
			       compartments_produced AS compartmentsProduced, compartment_id_min AS compartmentIdMin,
			       compartment_id_max AS compartmentIdMax, facts_emitted AS factsEmitted,
			       facts_by_category_json AS factsByCategoryJson, events_emitted AS eventsEmitted,
			       importance_min AS importanceMin, importance_max AS importanceMax,
			       importance_avg AS importanceAvg, discarded_last AS discardedLast, legacy,
			       created_at AS createdAt
			FROM historian_runs WHERE session_id = ? AND harness = ?
			ORDER BY created_at ASC, id ASC
		`)
				.all(session.id, session.harness) as HistorianRunDbRow[],
			invocations: db
				.prepare(`
			SELECT id, subagent, task, provider_id AS providerId, model_id AS modelId,
			       started_at AS startedAt, ended_at AS endedAt, status, input_tokens AS inputTokens,
			       output_tokens AS outputTokens, cache_read_tokens AS cacheReadTokens,
			       cache_write_tokens AS cacheWriteTokens, error, parent_invocation_id AS parentInvocationId
			FROM subagent_invocations WHERE session_id = ? AND harness = ?
			  AND subagent IN ('historian', 'historian_editor', 'recomp')
			ORDER BY started_at ASC, id ASC
		`)
				.all(session.id, session.harness) as HistorianInvocationExport[],
		}))
		.deferred();
	const historianRuns = rows.historianRuns.map(
		({ factsByCategoryJson, ...row }) => ({
			...row,
			factsByCategory:
				factsByCategoryJson === null
					? null
					: (JSON.parse(factsByCategoryJson) as Record<string, number>),
		}),
	);
	return {
		format: "magic-context.historian-export",
		schemaVersion: 1,
		exportedAt: exportedAt.toISOString(),
		session,
		scope: {
			history: "currently-persisted",
			rawTranscriptIncluded: false,
			providerPayloadsIncluded: false,
			diagnosticTextIncluded: true,
		},
		counts: {
			compartments: rows.compartments.length,
			historianRuns: historianRuns.length,
			invocations: rows.invocations.length,
		},
		compartments: rows.compartments,
		historianRuns,
		invocations: rows.invocations,
	};
}

export async function readLatestSessionName(
	sessionFile: string | undefined,
	memoryName: string | undefined,
): Promise<string | undefined> {
	if (!sessionFile) return memoryName;
	let file: Awaited<ReturnType<typeof open>>;
	try {
		file = await open(sessionFile, "r");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return memoryName;
		throw error;
	}
	try {
		// Pi-only execution; no eager SDK runtime dependency in the shared OMP entry.
		const { parseSessionEntries } = await import(
			"@earendil-works/pi-coding-agent"
		);
		const input = file.createReadStream({ encoding: "utf8", autoClose: false });
		const lines = createInterface({
			input,
			crlfDelay: Number.POSITIVE_INFINITY,
		});
		try {
			let name: string | undefined;
			for await (const line of lines) {
				for (const entry of parseSessionEntries(line)) {
					if (entry.type === "session_info")
						name = entry.name?.trim() || undefined;
				}
			}
			return name;
		} finally {
			lines.close();
			input.destroy();
		}
	} finally {
		await file.close();
	}
}

function headingText(text: string): string {
	return text.replace(/[\r\n]+/g, " ").replace(/[\\`*_#[\]<>]/g, "\\$&");
}

export function formatHistorianMarkdown(snapshot: HistorianExportV1): string {
	const sections = [`# ${headingText(snapshot.session.name ?? "未命名")}`];
	for (const compartment of snapshot.compartments) {
		if (compartment.title)
			sections.push(`## ${headingText(compartment.title)}`);
		const body =
			compartment.legacy === 1
				? compartment.content
				: compartment.p1 || compartment.content;
		if (body) sections.push(body);
	}
	return `${sections.join("\n\n")}\n`;
}

function exportDirectoryName(name: string | null, sessionId: string): string {
	const cleaned = Array.from(name ?? "", (char) =>
		char.charCodeAt(0) < 32 || /[<>:"/\\|?*]/.test(char) ? "_" : char,
	)
		.join("")
		.replace(/[. ]+$/g, "");
	let component = `${cleaned || "未命名"}_${sessionId}`;
	if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(component))
		component = `_${component}`;
	return component;
}

export function formatExportTimestamp(date: Date): string {
	const pad = (n: number, width = 2) => String(n).padStart(width, "0");
	return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}-${pad(date.getMilliseconds(), 3)}`;
}

export async function createHistorianExportDirectory(
	snapshot: HistorianExportV1,
): Promise<string> {
	const parent = join(
		snapshot.session.cwd,
		".pi",
		"historian",
		exportDirectoryName(snapshot.session.name, snapshot.session.id),
	);
	await mkdir(parent, { recursive: true });
	const directory = join(
		parent,
		formatExportTimestamp(new Date(snapshot.exportedAt)),
	);
	await mkdir(directory);
	return directory;
}

export async function writeHistorianExportFiles(
	directory: string,
	snapshot: HistorianExportV1,
): Promise<void> {
	await writeFile(
		join(directory, "history.json"),
		`${JSON.stringify(snapshot, null, 2)}\n`,
		"utf8",
	);
	await writeFile(
		join(directory, "history.md"),
		formatHistorianMarkdown(snapshot),
		"utf8",
	);
}
