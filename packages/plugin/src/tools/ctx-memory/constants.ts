export const CTX_MEMORY_TOOL_NAME = "ctx_memory";
export const CTX_MEMORY_LIST_TOOL_NAME = "ctx_memory_list";
export const CTX_MEMORY_LIST_DESCRIPTION = "Browse active memories, optionally filter by category.";
export const CTX_MEMORY_DESCRIPTION = `Save one verified, lasting fact about this project that standing instructions and skills do not cover. A mechanism, constraint or convention can qualify; PROJECT_RULES is for undocumented practices specific to a project workflow. Never repeat material covered by system prompts, AGENTS.md, CLAUDE.md, profiles, channel context or skills. Rules needed every turn belong in standing files, not here. Skip snapshots, completion receipts, guesses and unrelated repository details. Follow-ups go in ctx_note.

For a writable foreground task, maintain only this project's known ids encountered in the work. Update changed facts in place; archive only if obsolete or fully covered by a standing source in the same scope. Merge true same-category duplicates without losing details. Leave uncertain or partly covered entries alone. Do not change pinned entries or safety boundaries unasked. No cleanup searches, reads or file edits.

write: one fact, category, ids=[]. update: one id and new content. archive: one or more ids, optional reason. merge: two or more distinct ids and combined content. get: 1–20 visible ids, any status. <project-memory> shows selected #id: fact lines, not the whole store.
Example: {"action":"write","content":"Retrying the legacy importer requires the original manifest order because it assigns ids by position.","category":"CONSTRAINTS","ids":[]}`;
export const DEFAULT_SEARCH_LIMIT = 10;
