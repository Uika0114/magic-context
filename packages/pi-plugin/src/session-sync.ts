import type {
	ContextEvent,
	ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { sessionLog } from "@magic-context/core/shared/logger";
import { Type } from "typebox";
import type { ContextBlock } from "./read-session-pi";

export interface PhysicalOrigin {
	origin_host_session: string;
	origin_user_row_id: number;
}
export interface SyncOffer extends PhysicalOrigin {
	suffix: string;
}
export type SessionSync = {
	/** Only the sync owner knows which verified receipt already satisfies its offer. */
	offer?(confirmed?: readonly ContextBlock[]): SyncOffer | undefined;
	applied?(offer: SyncOffer, entryId: string): void;
} & (
	| { mode: "multiple" }
	| {
			mode: "single";
			turn(): (PhysicalOrigin & { turn_id: string }) | undefined;
			publish(
				request: PhysicalOrigin & {
					turn_id: string;
					items: { delta: string; is_private?: boolean }[];
				},
				signal?: AbortSignal,
			): Promise<{ ok: boolean; created?: boolean; error?: string }>;
			skipAutomatic(turnId: string): void;
	  }
);

/** getEntries() includes abandoned /retry siblings, but not the JSONL header (line 1). */
export function physicalUserOrigin(
	sessionId: string,
	entries: readonly unknown[],
	id: string,
): PhysicalOrigin | undefined {
	const index = entries.findIndex((value) => {
		const entry = value as {
			id: string;
			type: string;
			message?: { role: string };
		};
		return (
			entry.id === id &&
			entry.type === "message" &&
			entry.message?.role === "user"
		);
	});
	if (index >= 0)
		return { origin_host_session: sessionId, origin_user_row_id: index + 2 };
}

export function appendRequestText(
	message: ContextEvent["messages"][number],
	suffix: string,
) {
	if (message.role !== "user" || !suffix) return message;
	return {
		...message,
		content:
			typeof message.content === "string"
				? message.content + suffix
				: [...message.content, { type: "text" as const, text: suffix }],
	};
}

/** Called after the final cut, never against the pre-cut input or a text match. */
export function applySessionSync(
	messages: ContextEvent["messages"],
	id: string | undefined,
	origin: PhysicalOrigin | undefined,
	sync: SessionSync,
	confirmed: readonly ContextBlock[] = [],
) {
	const tail = messages.at(-1);
	if (!id || tail?.role !== "user" || !origin) return;
	const offer = sync.offer?.(confirmed);
	if (
		!offer ||
		offer.origin_host_session !== origin.origin_host_session ||
		offer.origin_user_row_id !== origin.origin_user_row_id
	)
		return;
	messages[messages.length - 1] = appendRequestText(tail, offer.suffix);
	sync.applied?.(offer, id);
}

// HMC session_sync_prompts.py::MAX_TURN_ITEMS. Return a soft error rather than a schema rejection.
const MAX_TURN_ITEMS = 5;

export function registerSessionSync(
	pi: ExtensionAPI,
	sync: Extract<SessionSync, { mode: "single" }>,
) {
	pi.registerTool({
		name: "ctx_sync",
		label: "Session sync",
		executionMode: "sequential",
		description:
			"随本轮回复向跨会话同步主本写入原子近况。成功后跳过本轮自动总结。",
		parameters: Type.Object(
			{
				items: Type.Array(
					Type.Object(
						{
							delta: Type.String({ minLength: 1 }),
							is_private: Type.Optional(Type.Boolean()),
						},
						{ additionalProperties: false },
					),
					{ minItems: 1 },
				),
			},
			{ additionalProperties: false },
		),
		async execute(_id, { items }, signal, _update, ctx) {
			const turn = sync.turn();
			const started = performance.now();
			let result: Awaited<ReturnType<typeof sync.publish>> | undefined;
			if (items.length > MAX_TURN_ITEMS)
				result = { ok: false, error: "over_limit" };
			else if (
				turn &&
				turn.origin_host_session === ctx.sessionManager.getSessionId()
			) {
				try {
					result = await sync.publish({ ...turn, items }, signal);
				} catch (error) {
					sessionLog(
						turn.origin_host_session,
						`ctx_sync publish failed: ${error instanceof Error ? error.name : "unknown"} elapsedMs=${Math.round(performance.now() - started)}`,
					);
				}
			}
			if (turn && result?.ok === true) {
				sync.skipAutomatic(turn.turn_id);
				return {
					content: [{ type: "text", text: JSON.stringify(result) }],
					details: result,
					terminate: true,
				};
			}
			const failure = {
				ok: false,
				error: result?.error ?? (turn ? "sync_failed" : "no_active_turn"),
			};
			return {
				content: [{ type: "text", text: JSON.stringify(failure) }],
				details: failure,
			};
		},
	});
}
