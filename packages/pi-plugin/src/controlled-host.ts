import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { piModelRefToCanonical } from "@magic-context/core/shared/harness-provider-map";
import type {
	SubagentRunner,
	SubagentRunOptions,
} from "@magic-context/core/shared/subagent-runner";
import type { HistorianLoader } from "./historian-context-files";
import type {
	ContextEvidence,
	FrozenSections,
	TurnModule,
} from "./host-request";
import { isContextBlockType } from "./read-session-pi";
import type { ArchiveReader, SessionSegment } from "./session-lineage";
import type { SessionSync } from "./session-sync";

/** Bound by the authenticated host, never inferred from cwd, UI or tool arguments. */
export interface PiHostPolicy {
	rp_mode: boolean;
	audience: "verified_home" | "project" | "restricted";
	owner_reference_allowed: boolean;
	headlessMaintenance: boolean;
}

export interface HistorianBinding {
	model: string;
	contextWindow: number;
	fallbackModels?: string[];
	/** Context windows keyed by the fallback provider/model route, not the chat model. */
	contextWindows?: Readonly<Record<string, number>>;
	complete(
		request: Pick<
			SubagentRunOptions,
			| "model"
			| "systemPrompt"
			| "userMessage"
			| "temperature"
			| "maxOutputTokens"
			| "signal"
			| "timeoutMs"
			| "thinkingLevel"
		> & {
			slot: "auxiliary.mc_historian";
			tools: readonly [];
		},
	): ReturnType<SubagentRunner["run"]>;
}

export interface PiHostOptions extends PiHostPolicy {
	incognito?: false;
	sessionDir?: string;
	comparisonDocuments?(layer: string, store: string, at: string): Promise<[string, string][]>;
	cacheTtl?: { default: string; [model: string]: string };
	dreamerEnabled?: boolean;
	getCurateStandingSources?: import("./dreamer").PiDreamerOptions["getCurateStandingSources"];
	/** Return a new binding when fallback_chain changes the physical route. */
	binding(): {
		model: NonNullable<ExtensionContext["model"]>;
		historian: HistorianBinding;
	};
	/** Pin the current turn now; read the selected files only when a task starts. */
	references?(cwd: string): HistorianLoader;
	frozen?: FrozenSections;
	modules?(): readonly TurnModule[];
	evidence?(value: ContextEvidence): void;
	lineage?(sessionId: string): readonly SessionSegment[];
	readArchive?: ArchiveReader;
	/** Confirmed blocks included in raw history and its index; none by default. */
	historyBlockTypes?: readonly string[];
	/** Replay these blocks together in the final text part, after the body. */
	tailBlockTypes?: readonly string[];
	sync?: SessionSync;
}

export function bindPiHost(options: PiHostOptions) {
	const { historyBlockTypes = [], tailBlockTypes = [] } = options;
	if (!historyBlockTypes.every(isContextBlockType) || !tailBlockTypes.every(isContextBlockType))
		throw new Error("Context block types must be valid tag names");
	const home = options.audience === "verified_home";
	const projectAccess =
		!options.rp_mode && (home || options.audience === "project");
	return Object.freeze({
		...options,
		historyBlockTypes,
		tailBlockTypes,
		projectAccess,
		owner_reference_allowed: home && options.owner_reference_allowed,
		maintenance: home && options.headlessMaintenance,
	});
}
export type BoundPiHost = ReturnType<typeof bindPiHost>;

export function historianWindowResolver(binding: HistorianBinding) {
	const windows = new Map<string, number>();
	for (const model of binding.fallbackModels ?? []) {
		const window = binding.contextWindows?.[model];
		if (window !== undefined) windows.set(piModelRefToCanonical(model), window);
	}
	windows.set(piModelRefToCanonical(binding.model), binding.contextWindow);
	return (model: string) => windows.get(piModelRefToCanonical(model));
}

/** No session, resource loader, CLI, or executable tool budget. One binding per run. */
export function auxiliaryRunner(
	source: HistorianBinding | (() => HistorianBinding),
): SubagentRunner {
	return {
		harness: "pi",
		run({
			model,
			systemPrompt,
			userMessage,
			temperature,
			maxOutputTokens,
			signal,
			timeoutMs,
			thinkingLevel,
		}) {
			const binding = typeof source === "function" ? source() : source;
			if (
				!model ||
				(model !== binding.model && !binding.fallbackModels?.includes(model))
			) {
				throw new Error(
					`Model ${model} is not authorized for auxiliary.mc_historian`,
				);
			}
			return binding.complete({
				slot: "auxiliary.mc_historian",
				tools: [],
				model,
				systemPrompt,
				userMessage,
				temperature,
				maxOutputTokens,
				signal,
				timeoutMs,
				thinkingLevel,
			});
		},
	};
}
