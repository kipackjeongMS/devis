import type { MCPServerConfig, MessageOptions, PermissionHandler, SessionConfig } from "@github/copilot-sdk";
import {
    CLIENT_NAME, agencyExePath, replyText, sendReply, sessionModelState, sessionWorkingDirectory,
    sharedMcpServers, withTemporarySession, type ModelState,
} from "./core/index.mjs";
import { CHAT_REPLY_RULE } from "./chat-output.mjs";

// Agency MCP servers attached to PR sessions, scoped to the PR's own org and
// project: ADO (related PRs, repos) and Bluebird (code search). They replace
// Agency's unscoped servers of the same names in that session.
export function reviewMcpServers(org: string, project: string): Record<string, MCPServerConfig> {
    const agency = agencyExePath();
    if (!agency) return {};
    return {
        ado: { type: "local", command: agency, args: ["mcp", "ado", "--org", org], tools: ["*"] },
        bluebird: {
            type: "local",
            command: agency,
            args: ["mcp", "bluebird", "--org", org, "--project", project],
            tools: ["*"],
        },
    };
}

/**
 * PR sessions process untrusted PR content. They may read files, use the app's
 * tools and call any MCP tool (every server Agency and the user's config provide
 * is on, by the user's choice); shell commands, file writes and URL fetches are
 * refused.
 */
export const reviewPermissionHandler: PermissionHandler = (request) => {
    if (request.kind === "read" || request.kind === "custom-tool" || request.kind === "mcp") return { kind: "approve-once" };
    return {
        kind: "reject",
        feedback: `${request.kind} access is disabled in PR sessions because they process untrusted PR content. Use the PR data you were given and your MCP tools.`,
    };
};

export function prSessionOptions(org: string, project: string) {
    return {
        clientName: CLIENT_NAME,
        workingDirectory: sessionWorkingDirectory(),
        mcpServers: { ...sharedMcpServers(), ...reviewMcpServers(org, project) },
        onPermissionRequest: reviewPermissionHandler,
    };
}

export interface OneShotOptions {
    chat?: boolean;
    signal?: AbortSignal;
    model?: string;
    effort?: string;
    onModel?: (state: ModelState) => void;
    attachments?: MessageOptions["attachments"];
    timeoutMs?: number;
}

export function oneShotConfig(options: OneShotOptions): SessionConfig {
    const model = options.model?.trim();
    return {
        clientName: CLIENT_NAME,
        workingDirectory: sessionWorkingDirectory(),
        model: model && model !== "auto" ? model : undefined,
        reasoningEffort: (options.effort || undefined) as SessionConfig["reasoningEffort"],
        skipCustomInstructions: true,
        ...(options.chat ? { systemMessage: { mode: "append" as const, content: CHAT_REPLY_RULE } } : {}),
        mcpServers: sharedMcpServers(),
        onPermissionRequest: reviewPermissionHandler,
    };
}

/** Answer one prompt in a throwaway session that is deleted afterwards. */
export function runOneShot(prompt: string, options: OneShotOptions = {}): Promise<string> {
    return withTemporarySession(() => oneShotConfig(options), async (session) => {
        if (options.onModel) options.onModel(await sessionModelState(session));
        const reply = await sendReply(
            session,
            { prompt, attachments: options.attachments },
            options.timeoutMs ?? 180_000,
            { chat: options.chat, signal: options.signal, onMissedIdle: () => console.warn("[copilot] a one-shot reply ended without session.idle; recovered") },
        );
        const text = replyText(reply);
        if (!text) throw new Error("Copilot returned an empty reply");
        return text;
    }, options.signal);
}
