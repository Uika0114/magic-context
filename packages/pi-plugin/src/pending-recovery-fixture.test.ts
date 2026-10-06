import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	type ContextDatabase,
	getOrCreateSessionMeta,
	getTagsBySession,
	queuePendingOp,
	updateSessionMeta,
} from "@magic-context/core/features/magic-context/storage";
import { closeQuietly } from "@magic-context/core/shared/sqlite-helpers";
import {
	clearContextHandlerSession,
	type PiContextHandlerOptions,
	registerPiContextHandler,
} from "./context-handler";
import {
	assistantMessage,
	createFakePi,
	createTestDb,
	fakeContext,
	type PiMessage,
	toolResultMessage,
	userMessage,
} from "./test-utils.test";

/** Real warm m[0]/m[1], stable entry identity, synthetic opaque signatures. */
export function recoveryFixture(
	sessionId: string,
	path: string | ContextDatabase = ":memory:",
	tailMessages = 0,
) {
	const db = typeof path === "string" ? createTestDb(path) : path;
	const cwd = mkdtempSync(join(tmpdir(), "mc-d2-project-"));
	const ids = [
		"user-1",
		"assistant-1",
		"result-1",
		"user-2",
		...Array.from({ length: tailMessages }, (_, i) => `tail-${i}`),
	];
	const build = (): PiMessage[] => [
		userMessage("synthetic old request", 1),
		assistantMessage("", 2, {
			content: [
				{
					type: "thinking",
					thinking: "synthetic reasoning",
					thinkingSignature: "opaque-thinking-fixture",
				},
				{
					type: "text",
					text: "synthetic answer",
					textSignature: "opaque-text-fixture",
				},
				{
					type: "toolCall",
					id: "call-1",
					name: "Read",
					arguments: {},
					thoughtSignature: "opaque-tool-fixture",
				},
			],
		}),
		toolResultMessage("call-1", "synthetic tool payload ".repeat(40), 3),
		userMessage("synthetic current request", 4),
		...Array.from({ length: tailMessages }, (_, i) =>
			userMessage(`synthetic tail request ${i}`, 5 + i),
		),
	];
	const options: PiContextHandlerOptions = {
		db,
		protectedTags: 0,
		injection: { injectionBudgetTokens: 10_000, muralEnabled: false },
		scheduler: { executeThresholdPercentage: 65 },
	};
	const fake = createFakePi();
	registerPiContextHandler(fake.pi as never, options);
	const handler = fake.handlers.get("context") as (
		event: { messages: PiMessage[] },
		ctx: unknown,
	) => Promise<{ messages: PiMessage[] }>;
	updateSessionMeta(db, sessionId, {
		piStableIdScheme: 1,
		systemPromptHash: "synthetic-system",
	});
	function warm(ttl = "59m") {
		updateSessionMeta(db, sessionId, {
			lastResponseTime: Date.now(),
			cacheTtl: ttl,
			lastInputTokens: 1_000,
			lastContextPercentage: 1,
		});
	}
	function context(messages = build(), percent = 1) {
		return {
			...fakeContext(sessionId, cwd, ids, messages),
			getContextUsage: () => ({
				tokens: percent * 1000,
				percent,
				contextWindow: 100_000,
			}),
		};
	}
	async function pass(percent = 1) {
		const messages = build();
		return (await handler({ messages }, context(messages, percent))).messages;
	}
	function queue() {
		const tag = getTagsBySession(db, sessionId).find((t) => t.type === "tool");
		if (!tag) throw new Error("fixture must materialize/tag before queuing");
		queuePendingOp(db, sessionId, tag.tagNumber, "drop", 1);
		return tag.tagNumber;
	}
	function durablePrefix() {
		const m = getOrCreateSessionMeta(db, sessionId);
		return {
			m0: m.cachedM0Bytes,
			m1: m.cachedM1Bytes,
			reasoning: m.clearedReasoningThroughTag,
			tools: m.toolReclaimWatermark,
		};
	}
	return {
		db,
		cwd,
		sessionId,
		fake,
		options,
		build,
		context,
		handler,
		pass,
		warm,
		queue,
		durablePrefix,
		async baseline() {
			warm();
			await pass();
			warm();
			return pass();
		},
		close() {
			clearContextHandlerSession(sessionId);
			if (typeof path === "string") closeQuietly(db);
			rmSync(cwd, { recursive: true, force: true });
		},
	};
}
