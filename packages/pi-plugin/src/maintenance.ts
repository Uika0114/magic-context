import { randomUUID } from "node:crypto";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	type PiMaintenance,
	piMaintenance,
} from "@magic-context/core/features/magic-context/pi-maintenance";

const EVENT = "pi-web:maintenance:v1";
const OWNER = /^[A-Za-z0-9_-]{8,128}$/;

type ParticipantState = { active: boolean; retired: boolean };

// Keep only scalar lifecycle state + the process ledger in the bus listener.
// In particular a retired responder must not retain the loader API or Session.
function registerResponder(
	events: ExtensionAPI["events"],
	state: PiMaintenance,
	status: ParticipantState,
): void {
	const instanceId = randomUUID();
	events.on(EVENT, (value: unknown) => {
		if (!status.active || !value || typeof value !== "object") return;
		const request = value as Record<string, unknown>;
		if (
			request.version !== 1 ||
			typeof request.action !== "string" ||
			!["probe", "pause", "resume", "seal"].includes(request.action) ||
			typeof request.ownerId !== "string" ||
			!OWNER.test(request.ownerId) ||
			typeof request.expiresAt !== "number" ||
			!Number.isFinite(request.expiresAt) ||
			typeof request.report !== "function"
		) return;
		const result = state.control(
			request.action as "probe" | "pause" | "resume" | "seal",
			request.ownerId,
			request.expiresAt,
		);
		request.report({
			participant: "magic-context", instanceId, ...result,
			closed: status.retired && result.blockers.length === 0,
		});
	});
}

/** Static registration only; control is active after an RPC session_start. */
export function withPiMaintenance(
	pi: ExtensionAPI,
	state: PiMaintenance = piMaintenance,
): ExtensionAPI {
	const status: ParticipantState = { active: false, retired: false };
	registerResponder(pi.events, state, status);
	pi.on("session_start", (_event, ctx) => {
		status.active = ctx.mode === "rpc";
	});
	pi.on("session_shutdown", () => {
		// Shutdown can return after a bounded wait while accepted work is still
		// persisting. The responder remains live until its EventBus is collected.
		status.retired = true;
	});

	// Do not replace the loader-owned API's methods. This local facade keeps
	// full command/tool lifetimes counted, including non-model invocations.
	const registerCommand: ExtensionAPI["registerCommand"] = (name, options) =>
		pi.registerCommand(name, {
			...options,
			handler: (args, ctx) =>
				state.run("command", () => options.handler(args, ctx)),
		});
	const registerTool: ExtensionAPI["registerTool"] = (tool) =>
		pi.registerTool({
			...tool,
			execute: (...args) => state.run("tool", () => tool.execute(...args)),
		});
	const on = ((name: string, handler: (...args: unknown[]) => unknown) =>
		pi.on(name as never, ((...args: unknown[]) =>
			state.runValue("hook", () => handler(...args), name === "session_shutdown")
		) as never)) as ExtensionAPI["on"];
	return new Proxy(pi, {
		get(target, key, receiver) {
			if (key === "on") return on;
			if (key === "registerCommand") return registerCommand;
			if (key === "registerTool") return registerTool;
			return Reflect.get(target, key, receiver);
		},
	});
}
