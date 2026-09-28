/// <reference types="bun-types" />

import { describe, expect, it } from "bun:test";
import {
    emptyTokenTotals,
    findLastAssistantModel,
    sumTokensFromChildMessages,
} from "./subagent-token-capture";

describe("sumTokensFromChildMessages", () => {
    it("returns zero totals for an empty message list", () => {
        expect(sumTokensFromChildMessages([])).toEqual(emptyTokenTotals());
    });

    it("extracts flat cacheRead/cacheWrite aliases (OpenCode tokens shape)", () => {
        const totals = sumTokensFromChildMessages([
            {
                role: "assistant",
                tokens: { input: 10, output: 20, cacheRead: 5, cacheWrite: 7 },
            },
        ]);
        expect(totals).toEqual({ input: 10, output: 20, cacheRead: 5, cacheWrite: 7 });
    });

    it("extracts nested cache object and info.tokens (OpenCode message shape)", () => {
        const totals = sumTokensFromChildMessages([
            {
                info: { role: "assistant", tokens: { input: 100, output: 200, cache: { read: 50, write: 70 } } },
            },
        ]);
        expect(totals).toEqual({ input: 100, output: 200, cacheRead: 50, cacheWrite: 70 });
    });

    it("extracts Pi AssistantMessage.usage shape", () => {
        // Pi harness message_end payload: flat usage object with cacheRead/cacheWrite,
        // plus fields the accumulator must ignore (reasoning, totalTokens, cost).
        const totals = sumTokensFromChildMessages([
            {
                role: "assistant",
                content: [{ type: "text", text: "ok" }],
                usage: {
                    input: 696,
                    output: 20,
                    cacheRead: 99584,
                    cacheWrite: 0,
                    reasoning: 5,
                    totalTokens: 100300,
                    cost: { input: 0.0009, output: 0.00008, cacheRead: 0.025, cacheWrite: 0, total: 0.026 },
                },
                stopReason: "stop",
            },
        ]);
        expect(totals).toEqual({ input: 696, output: 20, cacheRead: 99584, cacheWrite: 0 });
    });

    it("sums usage across multiple assistant turns and skips non-assistant messages", () => {
        const totals = sumTokensFromChildMessages([
            { role: "user", content: "go", usage: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } },
            { role: "assistant", usage: { input: 100, output: 10, cacheRead: 1000, cacheWrite: 0 } },
            { role: "assistant", usage: { input: 200, output: 30, cacheRead: 2000, cacheWrite: 40 } },
        ]);
        expect(totals).toEqual({ input: 300, output: 40, cacheRead: 3000, cacheWrite: 40 });
    });

    it("treats a message without any recognizable token object as zero, not an error", () => {
        const totals = sumTokensFromChildMessages([{ role: "assistant", content: "no usage" }]);
        expect(totals).toEqual(emptyTokenTotals());
    });

    it("ignores non-finite usage numbers", () => {
        const totals = sumTokensFromChildMessages([
            { role: "assistant", usage: { input: Number.NaN, output: "12", cacheRead: 5 } },
        ]);
        expect(totals).toEqual({ input: 0, output: 0, cacheRead: 5, cacheWrite: 0 });
    });
});

describe("findLastAssistantModel", () => {
    it("returns nulls when no assistant message exists", () => {
        expect(findLastAssistantModel([{ role: "user" }])).toEqual({ providerId: null, modelId: null });
    });

    it("reads providerID/modelID from the OpenCode info object", () => {
        expect(
            findLastAssistantModel([{ role: "assistant" }, { info: { role: "assistant", providerID: "cpa", modelID: "m" } }]),
        ).toEqual({ providerId: "cpa", modelId: "m" });
    });
});
