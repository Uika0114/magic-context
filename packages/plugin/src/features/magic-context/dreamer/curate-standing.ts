import { createHash } from "node:crypto";
import { isRecord } from "../../../shared/record-type-guard";
import { V2_MEMORY_CATEGORIES } from "../memory/constants";
import type { CurateMemoryCategory } from "./curate-category-rotation";

export interface CurateStandingSourceInput {
    sourceId: string;
    sourceLabel: string;
    content: string;
    scope: "pool";
}
interface Clause {
    sourceId: string;
    sourceLabel: string;
    sourceSha256: string;
    clauseSha256: string;
}
export interface CurateExecutionManifest {
    version: 1;
    task: "curate";
    projectIdentity: string;
    category: CurateMemoryCategory;
    leaseKey: string;
    leaseHolderId: string;
    leaseGeneration: number;
    allowedMemories: Record<string, { contentSha256: string }>;
    standingClauses: Record<string, Clause>;
}
export interface CurateToolReceipt {
    outcome: "applied" | "refused" | "noop";
    action: "archive" | "update" | "merge" | "write" | "get" | "list";
    memoryIds?: number[];
    reasonCode?: string;
}
export const curateSha256 = (text: string): string =>
    createHash("sha256").update(text).digest("hex");
const hash = (value: unknown): boolean => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const nonempty = (value: unknown): boolean => typeof value === "string" && !!value.trim();
export function isCurateManifest(m: unknown): m is CurateExecutionManifest {
    if (
        !isRecord(m) ||
        m.version !== 1 ||
        m.task !== "curate" ||
        !nonempty(m.projectIdentity) ||
        !V2_MEMORY_CATEGORIES.some((c) => c === m.category) ||
        !nonempty(m.leaseKey) ||
        !nonempty(m.leaseHolderId) ||
        typeof m.leaseGeneration !== "number" ||
        !Number.isSafeInteger(m.leaseGeneration) ||
        m.leaseGeneration < 1 ||
        !isRecord(m.allowedMemories) ||
        !isRecord(m.standingClauses) ||
        !Object.entries(m.allowedMemories).every(
            ([id, v]) =>
                /^[1-9]\d*$/.test(id) &&
                Number.isSafeInteger(Number(id)) &&
                isRecord(v) &&
                hash(v.contentSha256),
        ) ||
        !Object.entries(m.standingClauses).every(
            ([ref, c]) =>
                isRecord(c) &&
                nonempty(c.sourceId) &&
                nonempty(c.sourceLabel) &&
                hash(c.sourceSha256) &&
                hash(c.clauseSha256) &&
                /^k[1-9]\d*:R[a-f0-9]{6}:P[1-9]\d*$/.test(ref) &&
                ref.split(":")[1] === `R${String(c.sourceSha256).slice(0, 6)}`,
        )
    ) {
        return false;
    }
    return true;
}

export function parseCurateManifest(json: string): CurateExecutionManifest {
    const manifest: unknown = JSON.parse(json);
    if (!isCurateManifest(manifest)) throw new Error("Invalid curate execution manifest");
    return manifest;
}
function escapeData(s: string): string {
    return s.replaceAll("&", "\\u0026").replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");
}
function paragraphs(content: string): string[] {
    const result: string[] = [],
        headings: string[] = [];
    let lines: string[] = [],
        fence = "";
    const flush = () => {
        if (lines.length) result.push([...headings.filter(Boolean), ...lines].join("\n"));
        lines = [];
    };
    for (const line of content.split("\n")) {
        const ticks = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
        if (fence) {
            lines.push(line);
            if (ticks?.startsWith(fence) && line.trim() === ticks) fence = "";
        } else if (ticks) {
            fence = ticks;
            lines.push(line);
        } else if (!line.trim()) flush();
        else {
            const heading = /^(#{1,6})\s/.exec(line);
            if (heading) {
                flush();
                headings.length = heading[1].length - 1;
                headings.push(line);
            } else lines.push(line);
        }
    }
    flush();
    return result;
}
export function buildCurateStandingSnapshot(sources: readonly CurateStandingSourceInput[]) {
    const standingClauses: Record<string, Clause> = {};
    const blocks: string[] = [],
        seen = new Set<string>();
    for (const s of sources) {
        if (s.scope !== "pool" || !s.content.trim()) continue;
        const content = s.content.replace(/\r\n?/g, "\n");
        const sourceSha256 = curateSha256(content),
            key = `${s.sourceId}:${sourceSha256}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const parts = paragraphs(content);
        if (!parts.length) continue;
        const k = `k${blocks.length + 1}`;
        blocks.push(
            [
                `### [${k}] ${escapeData(s.sourceLabel)} (pool-wide standing instructions)`,
                ...parts.map((p, i) => {
                    const ref = `${k}:R${sourceSha256.slice(0, 6)}:P${i + 1}`;
                    standingClauses[ref] = {
                        sourceId: s.sourceId,
                        sourceLabel: s.sourceLabel,
                        sourceSha256,
                        clauseSha256: curateSha256(p),
                    };
                    return `[${ref}] ${escapeData(p)}`;
                }),
            ].join("\n\n"),
        );
    }
    return {
        standingClauses,
        text: blocks.length
            ? `<standing_instructions>\n${blocks.join("\n\n")}\n</standing_instructions>`
            : "",
    };
}
