import { CLIENT_NAME, replyText, sendReply, sessionWorkingDirectory, withTemporarySession } from "./copilot-runtime.mjs";
import { jsonInText } from "./mcp-stdio.mjs";
import { sharedMcpServers } from "./shared-playwright.mjs";

export const CHAT_LIMITS = {
    /** Characters of conversations in one model call. */
    promptChars: 24_000,
    /** The newest messages of one conversation in one call. */
    messagesPerChat: 40,
    /** Model calls in one scan; what's left waits for the next. */
    callsPerScan: 2,
    summaryChars: 200,
    pointChars: 180,
    points: 3,
    needsChars: 160,
    timeoutMs: 90_000,
    /** Failed tries before a conversation that keeps failing on its own is given up on. */
    maxTries: 3,
};

export type Importance = "high" | "normal" | "low";

/** One conversation's day, as the model reads it. */
export interface ChatInput {
    key: string;
    chat: string;
    /** A chat's kind ("oneOnOne", "group"), or how an email thread reached the user ("you", "cc", "list"). */
    kind: string;
    /** What the day's summary said before these messages. */
    previous: { summary: string; points: string[]; importance: Importance; needsYou: string } | null;
    /** Oldest first. "You" is the user. An email says how it reached them ("you", "cc", "list"). */
    messages: Array<{ at: string; from: string; text: string; to?: string }>;
}

export interface ChatSummary {
    summary: string;
    points: string[];
    importance: Importance;
    /** What someone waits on the user for, in a few words; empty when nobody does. */
    needsYou: string;
}

const inputChars = (i: ChatInput): number => JSON.stringify(i).length;

/**
 * Batches of conversations that each fit a call: a conversation's newest messages only, as many
 * as fit on their own; the rest of a busy day waits for the summary to catch up next time.
 */
export function packInputs(inputs: ChatInput[], limits = CHAT_LIMITS): ChatInput[][] {
    const batches: ChatInput[][] = [];
    let batch: ChatInput[] = [];
    let size = 0;
    for (const original of inputs) {
        const input = { ...original, messages: original.messages.slice(-limits.messagesPerChat) };
        while (input.messages.length > 1 && inputChars(input) > limits.promptChars) input.messages = input.messages.slice(1);
        const chars = inputChars(input);
        if (batch.length && size + chars > limits.promptChars) {
            batches.push(batch);
            batch = [];
            size = 0;
        }
        batch.push(input);
        size += chars;
    }
    if (batch.length) batches.push(batch);
    return batches;
}

function clipLine(value: unknown, max: number): string {
    const t = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
    return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** The model's answer, checked: only the keys asked about, every field clipped; a summary is required. */
export function parseSummaries(text: string, keys: readonly string[], limits = CHAT_LIMITS): Map<string, ChatSummary> {
    const unfenced = text.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
    let json = jsonInText(unfenced);
    // A line that parses on its own (one conversation of a pretty-printed answer after some prose)
    // isn't the answer: then the outermost braces are.
    if (!Array.isArray(json?.conversations)) {
        const from = unfenced.indexOf("{");
        const to = unfenced.lastIndexOf("}");
        json = null;
        if (from >= 0 && to > from) {
            try {
                json = JSON.parse(unfenced.slice(from, to + 1));
            } catch {
                json = null;
            }
        }
    }
    const list = Array.isArray(json?.conversations) ? (json.conversations as unknown[]) : [];
    const wanted = new Set(keys);
    // The keys are the prompt's, not the user's: one the model names ("see c2") reads as another conversation.
    const keyWords = keys.filter((k) => /^\w+$/.test(k));
    const echo = keyWords.length ? new RegExp(`\\b(?:conversation |thread )?(?:${keyWords.join("|")})\\b`, "g") : null;
    const scrub = (v: unknown): unknown => (echo && typeof v === "string" ? v.replace(echo, "another conversation") : v);
    const out = new Map<string, ChatSummary>();
    for (const raw of list) {
        const e = raw as Record<string, unknown>;
        const key = typeof e?.key === "string" ? e.key : "";
        if (!wanted.has(key) || out.has(key)) continue;
        const summary = clipLine(scrub(e.summary), limits.summaryChars);
        if (!summary) continue;
        const points = (Array.isArray(e.points) ? e.points : []).map((p) => clipLine(scrub(p), limits.pointChars)).filter(Boolean).slice(0, limits.points);
        const importance: Importance = e.importance === "high" || e.importance === "low" ? e.importance : "normal";
        out.set(key, { summary, points, importance, needsYou: clipLine(scrub(e.needsYou), limits.needsChars) });
    }
    return out;
}

/** The caller supplies the instructions, never the tool policy. */
export function summarize(prompt: string, instructions: string, options: { model?: string; signal?: AbortSignal; timeoutMs?: number } = {}): Promise<string> {
    return withTemporarySession(
        () => ({
            clientName: CLIENT_NAME,
            workingDirectory: sessionWorkingDirectory(),
            model: options.model,
            skipCustomInstructions: true,
            mcpServers: sharedMcpServers(),
            // Other people's words go in: nothing they say can reach a tool.
            excludedTools: ["builtin:*", "custom:*", "mcp:*"],
            onPermissionRequest: () => ({ kind: "reject", feedback: "This session has no tools." }),
            systemMessage: { mode: "append", content: instructions },
        }),
        async (session) => {
            const text = replyText(await sendReply(session, { prompt }, options.timeoutMs ?? CHAT_LIMITS.timeoutMs, { signal: options.signal }));
            if (!text) throw new Error("Copilot returned an empty answer");
            return text;
        },
        options.signal,
    );
}
