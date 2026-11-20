/**
 * Pi-side `todowrite` tool.
 *
 * # Why this exists
 *
 * OpenCode ships a built-in `todowrite` tool that the agent uses to manage
 * work-tracking state. Magic Context captures that state in
 * `session_meta.last_todo_state` via the `tool.execute.after` hook so the
 * synthetic-todowrite injector can resurface it across cache-busts.
 *
 * Pi-coding-agent has NO built-in `todowrite` — Pi treats todo management
 * as an extension concern (see `pi-mono/packages/coding-agent/examples/extensions/todo.ts`
 * for a community example). That means:
 *   1. The Pi LLM won't see a `todowrite` tool unless something registers it.
 *   2. Without registration, the agent can't emit `todowrite` calls, so
 *      synthetic-todowrite injection has nothing to surface.
 *   3. e2e tests can't drive the capture path either.
 *
 * Magic Context provides a built-in `todowrite` to close this parity gap.
 * The tool is intentionally minimal: it accepts the same `{ todos: [...] }`
 * shape OpenCode uses, returns a pretty-printed JSON acknowledgement
 * (matching OpenCode's `todo.ts` output), and lets the message_end capture
 * path in `index.ts` snapshot the args into `session_meta.last_todo_state`.
 *
 * Wire-shape parity verified against:
 *   - OpenCode source: `~/Work/OSS/opencode/packages/opencode/src/tool/todo.ts`
 *   - Synthetic part shape: `packages/plugin/src/hooks/magic-context/todo-view.ts`
 */

import type { ToolDefinition } from "@earendil-works/pi-coding-agent";
import {
	TITLE_DONE_STATUSES,
	TODO_PRIORITIES,
	TODO_STATUSES,
} from "@magic-context/core/hooks/magic-context/todo-view";
import { type Static, Type } from "typebox";
import {
	renderTodowriteCall,
	renderTodowriteResult,
	TODO_TOOL_NAME,
} from "./todo-view-pi";

const TodoItem = Type.Object({
	content: Type.String({ description: "Brief description of the task" }),
	status: Type.Union(TODO_STATUSES.map((v) => Type.Literal(v))),
	priority: Type.Optional(
		Type.Union(TODO_PRIORITIES.map((v) => Type.Literal(v))),
	),
	id: Type.Optional(
		Type.String({ description: "Optional stable id for the todo" }),
	),
});

const TodowriteParams = Type.Object({
	todos: Type.Array(TodoItem, {
		description:
			"Replace the current task list with this complete set of todos. Include every task you intend to track this turn — pending, in_progress, completed, or cancelled — because the list overwrites previous state.",
	}),
});

type TodowriteParamsT = Static<typeof TodowriteParams>;

const PROMPT_SNIPPET = "Manage a task list to track multi-step progress";

const PROMPT_GUIDELINES = [
	"Use `todowrite` only when the user gives multiple distinct deliverables, when coordinating a multi-phase change across subsystems, or when tracking an extended investigation/fix loop where remaining items could be lost. Skip it for Q&A and routine single-goal work, including linear read-edit-verify-commit workflows, regardless of tool-call count.",
	"Batch `todowrite` with independent work tool calls instead of spending standalone turns just to flip statuses; keep at most one item `in_progress` and update at meaningful phase transitions.",
	"Pass the COMPLETE todo list every time (it overwrites prior state). Mark an item `completed` only when its work is finished, any required verification has passed, and its blockers are resolved. Use `cancelled` only for work that is no longer needed.",
];

export function createTodowriteTool(): ToolDefinition<typeof TodowriteParams> {
	return {
		name: TODO_TOOL_NAME,
		label: "Todos",
		description: "Manage the session task list.",
		promptSnippet: PROMPT_SNIPPET,
		promptGuidelines: PROMPT_GUIDELINES,
		parameters: TodowriteParams,
		async execute(
			_toolCallId,
			params: TodowriteParamsT,
			_signal,
			_onUpdate,
			_ctx,
		) {
			const todos = params.todos ?? [];
			// Output shape matches OpenCode `todo.ts:46-52`: pretty-printed JSON
			// of the full todos array. Magic Context's `tool_execution_start`
			// and `message_end` handlers capture `params.todos` into
			// `session_meta.last_todo_state` directly, so this output is
			// purely for the agent's own visibility on the next turn.
			const active = todos.filter(
				(todo) => !TITLE_DONE_STATUSES.has(todo.status),
			).length;
			return {
				content: [
					{
						type: "text",
						text: JSON.stringify(todos, null, 2),
					},
				],
				details: {
					todos,
					title: `${active} todos`,
					truncated: false,
				},
			};
		},
		renderCall(args, theme, context) {
			return renderTodowriteCall(args, theme, context);
		},
		renderResult(result, _opts, theme, context) {
			return renderTodowriteResult(result, theme, context);
		},
	};
}
