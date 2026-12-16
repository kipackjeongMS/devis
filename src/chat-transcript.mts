// The chat a Copilot session's events describe: its top-level user and assistant messages,
// and between them the tools and skills it used, without sub-agent chatter. The transcript
// read after a turn and a worker's live view of the turn in flight both build it here, so
// they agree message for message (same ids, same content) and a chat can swap one for the
// other without a visible change.

import { REVIEW_RESULT, REVIEW_TOOL, readReview, type Review } from "./worker-review.mjs";
import { completedSummary, isChatAnswer } from "./core/chat-output.mjs";

/** An image the user pasted into a chat: its file name in the app's images folder, and what to call it. */
export interface ChatImage {
    id: string;
    name: string;
}

/** A tool call or a skill the session used, as the chat lists it. */
export interface ChatStep {
    /** The tool call's id, or the skill event's: the same in every read. */
    id: string;
    kind: "tool" | "skill";
    /** The tool's name, or the skill's. */
    name: string;
    /** What it worked on, in a short line (a file, a command, a search); absent when there's nothing short to say. */
    detail?: string;
    /** "stopped": the turn was stopped before the call ended. */
    status: "running" | "done" | "failed" | "stopped";
}

export interface ChatMessage {
    review?: Review;
    id: string;
    role: "user" | "assistant";
    content: string;
    timestamp: string;
    /** Images the user sent with the message (user messages only; absent when none). */
    images?: ChatImage[];
    /**
     * The tools and skills the session used between two of its messages, in order. A message
     * with steps has no content: the chat shows it as one row that opens to list them.
     */
    steps?: ChatStep[];
}

/** An image's id: a content hash plus its type, the name of its file in the app's images folder. */
export const IMAGE_ID = /^[a-f0-9]{32}\.(?:png|jpg|gif|webp)$/;

/** The prompt for a message that is only images: the runtime needs some text, the chat shows none. */
export function imageOnlyPrompt(count: number): string {
    return count === 1 ? "Take a look at the attached image." : "Take a look at the attached images.";
}

const IMAGE_ONLY = new Set([imageOnlyPrompt(1), imageOnlyPrompt(2)]);

/** What the session gets for a message: the text, or for images alone a line pointing at them. */
export function promptFor(text: string, images: readonly ChatImage[]): string {
    return text.trim() || (images.length ? imageOnlyPrompt(images.length) : "");
}

/**
 * The app's images a message carried, from its attachments. Each is a file in the images folder
 * named by its id; anything else attached (a path elsewhere, a blob) isn't one of the user's images.
 */
export function imagesFromAttachments(value: unknown): ChatImage[] {
    if (!Array.isArray(value)) return [];
    const images: ChatImage[] = [];
    for (const a of value as Array<Record<string, unknown>>) {
        if (!a || a.type !== "file" || typeof a.path !== "string") continue;
        const id = a.path.split(/[\\/]/).pop() || "";
        if (!IMAGE_ID.test(id)) continue;
        images.push({ id, name: typeof a.displayName === "string" && a.displayName.trim() ? a.displayName.trim() : id });
    }
    return images;
}

/** Whether two image lists are the same images in the same order. */
export function sameImages(a: readonly ChatImage[] | undefined, b: readonly ChatImage[] | undefined): boolean {
    const x = a || [];
    const y = b || [];
    return x.length === y.length && x.every((image, i) => image.id === y[i].id);
}

export interface EventLike {
    id?: string;
    type: string;
    timestamp?: string;
    agentId?: string;
    data?: Record<string, unknown>;
}

const REVIEW_TASK_MARKER = "===REVIEW TASK START===";
export const REVIEW_TASK_LABEL = "Review task (PR data and review instructions)";

/** Tools that run a command: what the call is for says more than the command line. */
const SHELL_TOOLS = new Set(["powershell", "bash", "shell"]);
/** The arguments that say what a call worked on, best first. */
const DETAIL_KEYS = ["description", "pattern", "query", "path", "filePath", "file", "url", "question", "intent", "title", "name", "text", "command", "prompt"];
const PATH_KEYS = new Set(["path", "filePath", "file"]);
const DETAIL_MAX = 120;

/** What a tool call worked on, in one short line, from its arguments; "" when nothing fits. */
export function stepDetail(toolName: string, args: unknown, displayCommand?: unknown): string {
    const a = args && typeof args === "object" ? (args as Record<string, unknown>) : {};
    const text = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
    let detail = "";
    if (SHELL_TOOLS.has(toolName)) detail = text(a.description) || text(displayCommand) || text(a.command);
    else {
        for (const key of DETAIL_KEYS) {
            detail = text(a[key]);
            if (!detail) continue;
            if (PATH_KEYS.has(key)) {
                const parts = detail.split(/[\\/]+/).filter(Boolean);
                if (parts.length > 4) detail = `…/${parts.slice(-3).join("/")}`;
            }
            break;
        }
    }
    return detail.length > DETAIL_MAX ? `${detail.slice(0, DETAIL_MAX - 1)}…` : detail;
}

/**
 * The messages with the tools still running in a turn: `open` takes the place of the message with
 * its id, or joins at the end. A transcript read early in a turn has the group as it was then.
 */
export function withOpenSteps(messages: ChatMessage[], open: ChatMessage | null): ChatMessage[] {
    if (!open) return messages;
    const at = messages.findIndex((message) => message.id === open.id);
    if (at < 0) return [...messages, open];
    const next = [...messages];
    next[at] = open;
    return next;
}

const copyMessage = (message: ChatMessage): ChatMessage => ({
    ...message,
    ...(message.review ? { review: { ...message.review } } : {}),
    ...(message.images ? { images: message.images.map((i) => ({ ...i })) } : {}),
    ...(message.steps ? { steps: message.steps.map((s) => ({ ...s })) } : {}),
});

/** Builds the chat one event at a time. */
export class ChatTranscript {
    private list: ChatMessage[] = [];
    private readonly assistantById = new Map<string, ChatMessage>();
    /** The steps since the last message with text; the next one, or the user's next message, closes it. */
    private group: ChatMessage | null = null;
    private readonly stepById = new Map<string, ChatStep>();
    private readonly groupOf = new Map<string, ChatMessage>();
    private readonly reviews = new Map<string, Review>();
    private answered = false;
    private fallback: ChatMessage | null = null;
    completedSummary = "";

    /** Take in one event. Returns the message it added or grew, or null for anything else. */
    add(event: EventLike): ChatMessage | null {
        const data = event.data || {};
        if (event.agentId || data.parentToolCallId) return null;
        if (event.type === "session.task_complete") {
            const summary = completedSummary(data);
            if (!summary) return null;
            this.completedSummary = summary;
            if (this.answered) return null;
            if (!this.fallback) {
                this.fallback = { id: `completion-${event.id ?? this.list.length}`, role: "assistant", content: "", timestamp: event.timestamp || "" };
                this.list.push(this.fallback);
            }
            this.fallback.content = summary;
            this.group = null;
            return this.fallback;
        }
        if (event.type === "tool.execution_start") return this.startStep(event, data);
        if (event.type === "tool.execution_complete") {
            const step = this.stepById.get(String(data.toolCallId ?? ""));
            if (!step) return null;
            const review = this.reviews.get(step.id);
            this.reviews.delete(step.id);
            if (step.status === "running") step.status = data.success === false ? "failed" : "done";
            const result = (data.result as { content?: unknown } | undefined)?.content;
            // A refused tool call (for example during a recap) didn't show a review.
            if (review && step.status === "done" && typeof result === "string" && result.startsWith(REVIEW_RESULT)) {
                const message: ChatMessage = { id: `review-${step.id}`, role: "assistant", review,
                    content: result.slice(REVIEW_RESULT.length), timestamp: event.timestamp || "" };
                this.group = null;
                this.list.push(message);
                return message;
            }
            return this.groupOf.get(step.id) || null;
        }
        if (event.type === "abort") {
            const stopped = this.group;
            for (const step of this.stepById.values()) if (step.status === "running") step.status = "stopped";
            this.group = null;
            return stopped;
        }
        const content = typeof data.content === "string" ? data.content : "";
        if (event.type === "user.message") {
            if (data.source && data.source !== "user") return null;
            this.group = null;
            this.answered = false;
            this.fallback = null;
            this.completedSummary = "";
            const images = imagesFromAttachments(data.attachments);
            const shown = images.length && IMAGE_ONLY.has(content.trim()) ? "" : content;
            const message: ChatMessage = {
                id: String(event.id ?? `user-${this.list.length}`),
                role: "user",
                content: shown.trimStart().startsWith(REVIEW_TASK_MARKER) ? REVIEW_TASK_LABEL : shown,
                timestamp: event.timestamp || "",
                ...(images.length ? { images } : {}),
            };
            this.list.push(message);
            return message;
        }
        if (event.type !== "assistant.message") return null;
        if (isChatAnswer(data)) {
            this.answered = true;
            // Some models send their normal answer after the completion event. Show it only once.
            if (this.fallback) this.fallback.content = "";
        }
        // Words close the steps before them; a message that only carries tool calls doesn't.
        if (content.trim()) this.group = null;
        const messageId = String(data.messageId ?? event.id ?? `assistant-${this.list.length}`);
        const existing = this.assistantById.get(messageId);
        if (existing) {
            existing.content += content;
            return existing;
        }
        const message: ChatMessage = { id: messageId, role: "assistant", content, timestamp: event.timestamp || "" };
        this.assistantById.set(messageId, message);
        this.list.push(message);
        return message;
    }

    private startStep(event: EventLike, data: Record<string, unknown>): ChatMessage | null {
        const id = String(data.toolCallId ?? event.id ?? "");
        if (!id || this.stepById.has(id)) return this.groupOf.get(id) || null;
        const toolName = typeof data.toolName === "string" ? data.toolName : "tool";
        const args = data.arguments && typeof data.arguments === "object" ? (data.arguments as Record<string, unknown>) : {};
        if (toolName === REVIEW_TOOL) {
            const parsed = readReview(args);
            if (typeof parsed !== "string") this.reviews.set(id, parsed.review);
        }
        // A skill the session loads is a call to its skill tool, named in the arguments.
        const skill = toolName === "skill" && typeof args.skill === "string" ? args.skill.trim() : "";
        const shell = data.shellToolInfo as { displayCommand?: unknown } | undefined;
        const detail = skill ? "" : stepDetail(toolName, args, shell?.displayCommand);
        const step: ChatStep = { id, kind: skill ? "skill" : "tool", name: skill || toolName, ...(detail ? { detail } : {}), status: "running" };
        if (!this.group) {
            this.group = { id: `steps-${id}`, role: "assistant", content: "", timestamp: event.timestamp || "", steps: [] };
            this.list.push(this.group);
        }
        this.group.steps!.push(step);
        this.stepById.set(id, step);
        this.groupOf.set(id, this.group);
        return this.group;
    }

    /** The messages so far, in order, each a copy; empty ones (a tool call's carrier) are left out. */
    messages(includeCurrentCompletion = true): ChatMessage[] {
        return this.list.filter((message) => (includeCurrentCompletion || message !== this.fallback) &&
            (message.content.trim() || message.images?.length || message.steps?.length)).map(copyMessage);
    }

    /** The steps group still taking calls, as a copy, or null when the last thing was a message. */
    openGroup(): ChatMessage | null {
        return this.group ? copyMessage(this.group) : null;
    }
}

/** Top-level user and assistant messages, with the tools and skills used between them; sub-agent chatter is omitted. */
export function chatMessagesFromEvents(events: readonly EventLike[]): ChatMessage[] {
    const transcript = new ChatTranscript();
    for (const event of events) transcript.add(event);
    return transcript.messages();
}
