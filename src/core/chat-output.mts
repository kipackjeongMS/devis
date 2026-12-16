export function completedSummary(data: { summary?: unknown; success?: unknown; outcome?: unknown }): string {
    if (data.success === false || (data.outcome !== undefined && data.outcome !== "completed")) return "";
    return typeof data.summary === "string" ? data.summary.trim() : "";
}

export function isChatAnswer(data: { content?: unknown; phase?: unknown; toolRequests?: unknown }): boolean {
    return typeof data.content === "string" && !!data.content.trim() && data.phase !== "commentary" &&
        !(Array.isArray(data.toolRequests) && data.toolRequests.length);
}
