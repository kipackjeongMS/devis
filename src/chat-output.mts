// Text written in the same response as a tool call may never reach the chat: models that write
// progress updates (Claude Opus 5.5 and others) return it as a thinking block, readable only as
// a one- or two-sentence summary. So the answer goes last, on its own; task_complete's summary,
// a tool argument, always arrives whole.
export const CHAT_REPLY_RULE =
    "On every user-facing turn, answer the user directly in this chat. A status update or tool call is not a substitute. Text you write in the same message as a tool call may never reach the user (some models turn it into a short, hidden progress note), so make your tool calls first, a status update included, and write the answer last, in a message of its own with no tool call. When the work is actually complete, also save the outcome using the completion mechanism available in this session. If that is task_complete, its summary may be all of your answer the chat shows, so write the whole answer there, in Markdown, not a one-line recap. Do not mark work complete just to answer a follow-up. For background jobs or requests for an exact output format, keep that format.";

/**
 * What the Lead and workers are told about the web. web_fetch is the runtime's own tool
 * (a "url" permission request, approved without asking); web_search comes from the
 * GitHub MCP server, which may be deferred behind tool_search_tool.
 */
export const WEB_BRIEF =
    "You have the web: search it with web_search and read any page with web_fetch, without asking the user. If web_search isn't in your tool list, find it with tool_search_tool. Use them for docs, release notes, error messages and anything the repositories and MCP servers don't cover, and say which pages you used.";
