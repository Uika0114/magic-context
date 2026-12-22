import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type {
	SubagentRunner,
	SubagentRunOptions,
} from "@magic-context/core/shared/subagent-runner";
import type { HistorianReferences } from "./historian-context-files";
import type {
	ContextEvidence,
	FrozenSections,
	TurnModule,
} from "./host-request";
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
	/** Return a new binding when fallback_chain changes the physical route. */
	binding(): {
		model: NonNullable<ExtensionContext["model"]>;
		historian: HistorianBinding;
	};
	references?(ownerAllowed: boolean): HistorianReferences;
	frozen?: FrozenSections;
	modules?(): readonly TurnModule[];
	evidence?(value: ContextEvidence): void;
	lineage?(sessionId: string): readonly SessionSegment[];
	readArchive?: ArchiveReader;
	sync?: SessionSync;
}

export function bindPiHost(options: PiHostOptions) {
	const home = options.audience === "verified_home";
	const projectAccess =
		!options.rp_mode && (home || options.audience === "project");
	return Object.freeze({
		...options,
		projectAccess,
		owner_reference_allowed: home && options.owner_reference_allowed,
		maintenance: home && options.headlessMaintenance,
	});
}
export type BoundPiHost = ReturnType<typeof bindPiHost>;

/** No session, resource loader, CLI, or executable tool budget. One binding per run. */
export function auxiliaryRunner(binding: HistorianBinding): SubagentRunner {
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
			return binding.complete({
				slot: "auxiliary.mc_historian",
				tools: [],
				model: model ?? binding.model,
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
