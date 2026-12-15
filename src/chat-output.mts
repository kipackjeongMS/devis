// Text written in the same response as a tool call may never reach the chat: models that write
// progress updates (Claude Opus 5.5 and others) return it as a thinking block, readable only as
// a one- or two-sentence summary. So the answer goes last, on its own; task_complete's summary,
// a tool argument, always arrives whole.
export const CHAT_REPLY_RULE =
    "On every user-facing turn, answer the user directly in this chat. A status update or tool call is not a substitute. Text you write in the same message as a tool call may never reach the user (some models turn it into a short, hidden progress note), so make your tool calls first, a status update included, and write the answer last, in a message of its own with no tool call. When the work is actually complete, also save the outcome using the completion mechanism available in this session. If that is task_complete, its summary may be all of your answer the chat shows, so write the whole answer there, in Markdown, not a one-line recap. Do not mark work complete just to answer a follow-up. For background jobs or requests for an exact output format, keep that format.";

export function completedSummary(data: { summary?: unknown; success?: unknown; outcome?: unknown }): string {
    if (data.success === false || (data.outcome !== undefined && data.outcome !== "completed")) return "";
    return typeof data.summary === "string" ? data.summary.trim() : "";
}

export function isChatAnswer(data: { content?: unknown; phase?: unknown; toolRequests?: unknown }): boolean {
    return typeof data.content === "string" && !!data.content.trim() && data.phase !== "commentary" &&
        !(Array.isArray(data.toolRequests) && data.toolRequests.length);
}
