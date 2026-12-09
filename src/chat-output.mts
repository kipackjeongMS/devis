export const CHAT_REPLY_RULE =
    "On every user-facing turn, answer the user directly in this chat in a normal assistant message. A status update, tool call, or saved summary is not a substitute. When the work is actually complete, also save a concise outcome using the completion mechanism available in this session. If task_complete ends the turn, write the chat answer before calling it. Do not mark work complete just to answer a follow-up. For background jobs or requests for an exact output format, keep that format.";

export function completedSummary(data: { summary?: unknown; success?: unknown; outcome?: unknown }): string {
    if (data.success === false || (data.outcome !== undefined && data.outcome !== "completed")) return "";
    return typeof data.summary === "string" ? data.summary.trim() : "";
}

export function isChatAnswer(data: { content?: unknown; phase?: unknown; toolRequests?: unknown }): boolean {
    return typeof data.content === "string" && !!data.content.trim() && data.phase !== "commentary" &&
        !(Array.isArray(data.toolRequests) && data.toolRequests.length);
}
