import { expect, it, spyOn } from "bun:test";
import { dirname, join } from "node:path";
import * as embedding from "@magic-context/core/features/magic-context/memory/embedding";
import { resolveProjectIdentityForSession } from "@magic-context/core/features/magic-context/memory/project-identity";
import { getAutoSearchHintDecisions } from "@magic-context/core/features/magic-context/storage";
import {
	createPrimer,
	updatePrimerAnswer,
} from "@magic-context/core/features/magic-context/storage-primers";
import { createAutoSearchReplayFixture } from "@magic-context/core/hooks/magic-context/auto-search-replay.fixture";
import { autoSearchTestSnapshot } from "@magic-context/core/hooks/magic-context/auto-search-snapshot.fixture";
import * as searchWorker from "@magic-context/core/hooks/magic-context/auto-search-worker-client";
import { setHarness } from "@magic-context/core/shared/harness";
import { Database } from "@magic-context/core/shared/sqlite";
import { runAutoSearchHintForPi } from "./auto-search-pi";
import {
	clearContextHandlerSession,
	registerPiContextHandler,
} from "./context-handler";
import {
	assistantMessage,
	createFakePi,
	fakeContext,
	type PiMessage,
	textOf,
	userMessage,
} from "./test-utils.test";

const query = "Explain zebracobalt junction protocol";
const options = { enabled: true, scoreThreshold: 0.6, minPromptChars: 12 };

function register(
	fixture: Pick<
		ReturnType<typeof createAutoSearchReplayFixture>,
		"db" | "sessionId" | "directory"
	>,
) {
	const { sessionId, directory } = fixture;
	const fake = createFakePi();
	registerPiContextHandler(fake.pi as never, {
		db: fixture.db,
		protectedTags: 0,
		historianContextLimit: 1_000_000,
		historianChunkTokens: 32_000,
		injection: { injectionBudgetTokens: 8000, injectDocs: false },
		autoSearch: options,
	});
	const handler = fake.handlers.get("context");
	const messageEnd = fake.handlers.get("message_end");
	if (!handler || !messageEnd) throw new Error("missing Pi event handlers");
	return async (
		messages: PiMessage[],
		ids: string[],
		fresh: boolean,
		model = "claude",
	) => {
		const ctx = fakeContext(sessionId, directory, ids, messages);
		const branch = ctx.sessionManager.getBranch();
		const host = {
			...ctx,
			model: { provider: "anthropic", id: model, contextWindow: 128000 },
			getContextUsage: () => ({
				tokens: 20000,
				percent: 20,
				contextWindow: 128000,
			}),
			sessionManager: {
				...ctx.sessionManager,
				getEntry: (id: string) => branch.find((entry) => entry.id === id),
			},
		};
		if (fresh) {
			await messageEnd({ message: messages.at(-1) } as never, host as never);
		}
		const result = (await handler({ messages } as never, host as never)) as
			| { messages?: PiMessage[] }
			| undefined;
		return result?.messages ?? messages;
	};
}

it("searches Primers for new Pi user entries and replays earlier decisions verbatim", async () => {
	const coldPath = process.env.MC_TEST_PRIMER_COLD_REPLAY;
	if (coldPath) {
		setHarness("pi");
		const sessionId = "pi-auto-search-primer-replay";
		const db = new Database(coldPath);
		const search = spyOn(searchWorker, "searchAutoHint");
		try {
			const cold = register({ db, sessionId, directory: dirname(coldPath) });
			const replay = await cold([userMessage(query, 1)], ["first"], false);
			expect(JSON.stringify(replay)).toBe(
				process.env.MC_TEST_PRIMER_COLD_EXPECTED,
			);
			expect(search).not.toHaveBeenCalled();
		} finally {
			search.mockRestore();
			clearContextHandlerSession(sessionId);
			db.close();
		}
		return;
	}
	const fixture = createAutoSearchReplayFixture("pi", "primer-replay");
	const { sessionId, directory } = fixture;
	const projectPath = resolveProjectIdentityForSession(directory);
	if (!projectPath) throw new Error("missing fixture project identity");
	const snapshot = spyOn(
		embedding,
		"getProjectEmbeddingSnapshot",
	).mockImplementation((identity) => ({
		...autoSearchTestSnapshot(identity),
		enabled: false,
		historyEnabled: false,
	}));
	const embed = spyOn(embedding, "embedTextForProject").mockRejectedValue(
		new Error("lexical-only test must not call the embedding provider"),
	);
	const search = spyOn(searchWorker, "searchAutoHint");
	let invoke = register(fixture);

	try {
		// Warm the actual lexical worker before the host's one-second deadline.
		await searchWorker.searchAutoHint(
			fixture.db,
			sessionId,
			projectPath,
			query,
			{
				sources: ["primer"],
				memoryEnabled: true,
				embeddingEnabled: false,
			},
		);
		const omitted = await invoke([userMessage(query, 0)], ["omitted"], true);
		expect(textOf(omitted.at(-1))).not.toContain("<ctx-search-hint>");
		const primerId = createPrimer(fixture.db, {
			projectPath,
			question: query,
			answer: "Use copperflamingo token for the junction.",
			totalSupport: 2,
			lastObservedAt: 1,
			sourceCandidateIds: [],
		});
		const before = await invoke([userMessage(query, 1)], ["first"], true);
		expect(textOf(before.at(-1))).toContain("copperflamingo");
		updatePrimerAnswer(
			fixture.db,
			primerId,
			"Use violetarmadillo token for the junction.",
			2,
		);
		const callCount = search.mock.calls.length;
		expect(await invoke([userMessage(query, 1)], ["first"], false)).toEqual(
			before,
		);
		expect(await invoke([userMessage(query, 0)], ["omitted"], false)).toEqual(
			omitted,
		);
		const legacy = await invoke(
			[userMessage(query, 2)],
			["legacy-no-receipt"],
			false,
		);
		expect(textOf(legacy.at(-1))).not.toContain("<ctx-search-hint>");
		const fallback = await runAutoSearchHintForPi({
			db: fixture.db,
			sessionId,
			messages: [
				Object.assign(userMessage(query, 2), { id: "fallback-no-receipt" }),
			],
			entryIds: null,
			isFreshEntry: () => true,
			options: { ...options, projectPath },
		});
		expect(textOf(fallback.at(-1))).not.toContain("<ctx-search-hint>");
		expect(search.mock.calls).toHaveLength(callCount);
		expect(getAutoSearchHintDecisions(fixture.db, sessionId)).toEqual([
			{ messageId: "omitted", decision: "no-hint", reason: "empty" },
			expect.objectContaining({ messageId: "first", decision: "hint" }),
		]);

		const after = await invoke(
			[
				userMessage(query, 1),
				assistantMessage("Acknowledged", 2),
				userMessage(query, 3),
			],
			["first", "assistant", "follow-up"],
			true,
		);
		expect(after.slice(0, before.length)).toEqual(before);
		expect(textOf(after.at(-1))).toContain("violetarmadillo");
		const otherBranch = await invoke(
			[userMessage(query, 4)],
			["branch"],
			true,
			"other",
		);
		expect(
			otherBranch.some((message) => textOf(message).includes("copperflamingo")),
		).toBe(false);
		expect(await invoke([userMessage(query, 1)], ["first"], false)).toEqual(
			before,
		);

		const beforeReopen = search.mock.calls.length;
		clearContextHandlerSession(sessionId);
		searchWorker.disposeIdleAutoSearchWorkers();
		fixture.reopen();
		invoke = register(fixture);
		expect(await invoke([userMessage(query, 1)], ["first"], false)).toEqual(
			before,
		);
		expect(search.mock.calls).toHaveLength(beforeReopen);
		expect(embed).not.toHaveBeenCalled();
		const coldSnapshot = join(directory, "primer-cold-replay.sqlite");
		fixture.db.prepare("VACUUM INTO ?").run(coldSnapshot);
		const child = Bun.spawn([process.execPath, "test", import.meta.path], {
			cwd: process.cwd(),
			env: {
				...process.env,
				MC_TEST_PRIMER_COLD_REPLAY: coldSnapshot,
				MC_TEST_PRIMER_COLD_EXPECTED: JSON.stringify(before),
			},
			stdout: "pipe",
			stderr: "pipe",
			signal: AbortSignal.timeout(15_000),
		});
		const [code, stdout, stderr] = await Promise.all([
			child.exited,
			new Response(child.stdout).text(),
			new Response(child.stderr).text(),
		]);
		if (code !== 0)
			throw new Error(
				`Cold replay subprocess failed (${code}):\n${stdout}\n${stderr}`,
			);
	} finally {
		search.mockRestore();
		embed.mockRestore();
		snapshot.mockRestore();
		clearContextHandlerSession(sessionId);
		searchWorker.disposeIdleAutoSearchWorkers();
		fixture.close();
	}
}, 30_000);
