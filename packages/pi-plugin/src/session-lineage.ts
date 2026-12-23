import {
	enableSessionLineage,
	getCompartments,
	getLastCompartmentEndMessage,
} from "@magic-context/core/features/magic-context/compartment-storage";
import { estimateTokens } from "@magic-context/core/hooks/magic-context/read-session-formatting";
import type { Database } from "@magic-context/core/shared/sqlite";

/** One immutable cutover edge. The next segment seals its predecessor at this absolute ordinal. */
export interface SessionSegment {
	logical_root: string;
	physical_session: string;
	host: "pi" | "hermes";
	global_ordinal_offset: number;
}
export type ArchiveReader = (
	segment: SessionSegment,
	range: { start: number; end: number; archiveOnly: true },
) => Promise<
	readonly { ordinal: number; id: string; role: string; text: string }[]
>;

// Only controlled hosts opt in. No schema-version bump on the shared Hermes store.
export function recordSessionLineage(
	db: Database,
	current: string,
	segments: readonly SessionSegment[],
) {
	if (!current || segments.at(-1)?.physical_session !== current)
		throw new Error("Wrong active lineage segment");
	db.exec(`CREATE TABLE IF NOT EXISTS mc_session_lineage (
		logical_root TEXT NOT NULL, generation INTEGER NOT NULL,
		physical_session TEXT PRIMARY KEY, host TEXT NOT NULL,
		previous_archive_end INTEGER NOT NULL, global_ordinal_offset INTEGER NOT NULL,
		UNIQUE(logical_root,generation))`);
	const insert = db.prepare(
		`INSERT INTO mc_session_lineage VALUES(?,?,?,?,?,?) ON CONFLICT(physical_session) DO NOTHING`,
	);
	db.transaction(() => {
		for (const [generation, segment] of segments.entries()) {
			const { logical_root, physical_session, host, global_ordinal_offset } =
				segment;
			const previous = segments[generation - 1];
			const end = previous
				? Math.max(
						previous.global_ordinal_offset,
						getLastCompartmentEndMessage(db, previous.physical_session),
					)
				: 0;
			if (
				!logical_root ||
				logical_root !== segments[0].logical_root ||
				global_ordinal_offset !== end
			)
				throw new Error("Disconnected archive lineage");
			insert.run(
				logical_root,
				generation,
				physical_session,
				host,
				end,
				global_ordinal_offset,
			);
		}
		const saved = readRootLineage(db, current);
		if (
			saved.length !== segments.length ||
			saved.some(
				(row, i) =>
					row.logical_root !== segments[i].logical_root ||
					row.physical_session !== segments[i].physical_session ||
					row.host !== segments[i].host ||
					row.global_ordinal_offset !== segments[i].global_ordinal_offset,
			)
		)
			throw new Error("Lineage ownership conflict");
	})();
	enableSessionLineage(db);
}

function readRootLineage(db: Database, current: string): SessionSegment[] {
	const rows = db
		.prepare(`SELECT s.logical_root,s.physical_session,s.host,s.global_ordinal_offset
		FROM mc_session_lineage s JOIN mc_session_lineage a ON a.logical_root=s.logical_root
		WHERE a.physical_session=? ORDER BY s.generation`)
		.all(current) as SessionSegment[];
	if (!rows.length) throw new Error("No authorized session lineage");
	return rows;
}

// Writers must match the latest tip; readers never gain access to successors.
export function readSessionLineage(
	db: Database,
	current: string,
): SessionSegment[] {
	const rows = readRootLineage(db, current);
	return rows.slice(
		0,
		rows.findIndex((s) => s.physical_session === current) + 1,
	);
}

/** Render-only prefix. Each successor seals its predecessor at an absolute ordinal.
 * Sequence is local to a volume; getCompartments already orders each volume. */
export function readSealedCompartments(db: Database, current: string) {
	const segments = readSessionLineage(db, current);
	return segments.slice(0, -1).flatMap((segment, i) => {
		const through = segments[i + 1].global_ordinal_offset;
		return getCompartments(db, segment.physical_session).filter(
			(row) => row.rebaseStatus !== "unresolved" && row.endMessage <= through,
		);
	});
}

/** Never install a predecessor in Pi's live RawMessageProvider slot. */
export async function expandArchive(
	db: Database,
	segments: SessionSegment[],
	start: number,
	end: number,
	budget: number,
	read?: ArchiveReader,
) {
	const lines: string[] = [];
	const missing: number[] = [];
	const missingNotice = () =>
		missing.length
			? `Missing archive ordinals: ${missing.join(", ")}; no live messages substituted.\n`
			: "";
	for (let i = 0; i + 1 < segments.length; i++) {
		const segment = segments[i];
		const from = Math.max(start, segment.global_ordinal_offset + 1);
		const to = Math.min(end, segments[i + 1].global_ordinal_offset);
		if (from > to) continue;
		const rows = db
			.prepare(`SELECT s.message_ordinal ordinal,s.message_id id,s.role,f.content text
			FROM message_history_source s LEFT JOIN message_history_fts f ON f.session_id=s.session_id
			AND f.message_ordinal=s.message_ordinal AND f.message_id=s.message_id AND f.role=s.role
			WHERE s.session_id=? AND s.message_ordinal BETWEEN ? AND ?`)
			.all(segment.physical_session, from, to) as {
			ordinal: number;
			id: string;
			role: string;
			text: string | null;
		}[];
		const indexed = new Map(rows.map((row) => [row.ordinal, row]));
		const originals = await read?.(segment, {
			start: from,
			end: to,
			archiveOnly: true,
		});
		for (const row of originals ?? []) {
			const source = indexed.get(row.ordinal);
			if (source && row.id === source.id && row.role === source.role)
				source.text = row.text;
		}
		for (let ordinal = from; ordinal <= to; ordinal++) {
			const row = indexed.get(ordinal);
			if (row === undefined || row.text === null) {
				missing.push(ordinal);
				continue;
			}
			const line = `[${ordinal}] ${row.role}: ${row.text}\n`;
			budget -= estimateTokens(line);
			if (budget < 0 && lines.length)
				return {
					text: `${missingNotice()}${lines.join("")}Truncated; resume at ${ordinal}.`,
					truncated: true,
				};
			lines.push(line);
		}
	}
	const notice = missingNotice();
	if (!lines.length && notice && end <= segments.at(-1)!.global_ordinal_offset)
		return { error: notice.trimEnd() };
	return {
		text: notice + lines.join(""),
		budget: budget - estimateTokens(notice),
	};
}
