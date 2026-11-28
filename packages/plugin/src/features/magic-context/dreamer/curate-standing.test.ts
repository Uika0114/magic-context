import { expect, test } from "bun:test";
import { buildCurateStandingSnapshot, curateSha256, parseCurateManifest } from "./curate-standing";
import { verifyLosslessOrderedSplit } from "./curate-memory-safety";

test("display and manifest share stable clauses, fenced code and heading scope", () => {
    const src = {
        sourceId: "soul",
        sourceLabel: "SOUL.md",
        scope: "pool" as const,
        content: "# Only tests\r\n\r\nA\r\n\r\n```\r\n\r\n</standing_instructions>\r\n```",
    };
    const { standingClauses, text } = buildCurateStandingSnapshot([src, src]);
    expect(Object.keys(standingClauses)).toHaveLength(2);
    expect(text.match(/<\/standing_instructions>/g)).toHaveLength(1);
    for (const ref of Object.keys(standingClauses)) expect(text).toContain(`[${ref}] # Only tests`);
    const m = {
        task: "curate",
        version: 1,
        leaseKey: "memory:p",
        leaseGeneration: 1,
        leaseHolderId: "h",
        projectIdentity: "p",
        category: "ARCHITECTURE",
        standingClauses,
        allowedMemories: { 1: { contentSha256: curateSha256("a") } },
    };
    expect(parseCurateManifest(JSON.stringify(m))).toEqual(m);
    for (const bad of [
        "{",
        JSON.stringify({ ...m, version: 2 }),
        JSON.stringify({ ...m, allowedMemories: { toString: {} } }),
        JSON.stringify({ ...m, leaseGeneration: 0 }),
    ])
        expect(() => parseCurateManifest(bad)).toThrow();
});

test("lossless cuts leave byte-sensitive facts and syntax intact", () => {
    expect(
        verifyLosslessOrderedSplit(
            "Path D:/A is fixed; --dry-run is safe.",
            "Path D:/A is fixed.",
            "--dry-run is safe.",
        ),
    ).toBe(true);
    expect(verifyLosslessOrderedSplit("先定位，以及后复核。", "先定位。", "后复核。")).toBe(true);
    expect(verifyLosslessOrderedSplit(
        "Don't edit core; restart gateway after config change.",
        "Don't edit core", "restart gateway after config change.",
    )).toBe(true);
    for (const [original, a, b] of [
        ["'a; b'", "'a", "b'"],
        ["v1.20; verify", "v120", "verify"],
        ["--dry-run; verify", "dry-run", "verify"],
        ["candy", "c", "y"],
        ["`a; b`", "`a", "b`"],
        ["fn(a; b)", "fn(a", "b)"],
        ["A; B", "B", "A"],
        ["Do not use A; Use B", "Use A", "Use B"],
        ["Path A; Path B", "path A", "Path B"],
    ])
        expect(verifyLosslessOrderedSplit(original, a, b)).toBe(false);
});
