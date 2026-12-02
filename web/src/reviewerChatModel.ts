// Pure view model for the reviewer chat (no DOM), so it can be tested headless.

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}

export interface ReviewerChat {
  messages: ChatMessage[];
  pending: boolean;
  partial: string;
  error: string | null;
  /** Inline plus PR-level findings on the review; grows when the reviewer adds some. */
  findingCount?: number;
}

export type ChatItem =
  | { kind: "task"; text: string }
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string; streaming?: boolean }
  | { kind: "thinking"; text: "" }
  | { kind: "aside"; question: string; answer: string; error: string };

/**
 * A /btw side question asked on this page. The server answers it beside the conversation and
 * doesn't save it, so it lives only here.
 */
export interface ChatAside {
  id: number;
  question: string;
  /** How many of the chat's messages came before it, so it stays where it was asked. */
  after: number;
  /** Empty while it's being answered. */
  answer: string;
  error: string;
}

/** Side questions kept per chat; older ones drop off. */
export const ASIDES_KEPT = 20;

/** The question in "/btw question" ("" when there's none), or null when the text is a message. */
export function asideQuestion(text: string): string | null {
  const m = /^\/btw(?:\s+([\s\S]*))?$/i.exec(text.trim());
  return m ? (m[1] || "").trim() : null;
}

/** Must match REVIEW_TASK_LABEL in src/reviewer-session.mts. */
export const REVIEW_TASK_LABEL = "Review task (PR data and review instructions)";

/**
 * Render items for a chat snapshot. `sentText` is the message sent this turn:
 * it is shown until the session history contains it. Each side question sits
 * after the messages that were there when it was asked.
 */
export function chatItems(chat: ReviewerChat, sentText = "", asides: readonly ChatAside[] = []): ChatItem[] {
  const asidesAfter = (count: number): ChatItem[] =>
    asides
      .filter((a) => Math.min(a.after, chat.messages.length) === count)
      .map((a) => ({ kind: "aside", question: a.question, answer: a.answer, error: a.error }));
  const items: ChatItem[] = asidesAfter(0);
  chat.messages.forEach((message, index) => {
    items.push(
      message.role === "assistant"
        ? { kind: "assistant", text: message.content }
        : index === 0 && message.content === REVIEW_TASK_LABEL
          ? { kind: "task", text: message.content }
          : { kind: "user", text: message.content },
      ...asidesAfter(index + 1)
    );
  });
  if (!chat.pending) return items;
  const lastUser = [...chat.messages].reverse().find((message) => message.role === "user");
  if (sentText && lastUser?.content !== sentText) items.push({ kind: "user", text: sentText });
  items.push(chat.partial ? { kind: "assistant", text: chat.partial, streaming: true } : { kind: "thinking", text: "" });
  return items;
}

/** Cheap change detector so polling re-renders only when something changed. */
export function chatFingerprint(chat: ReviewerChat, sentText = "", asides: readonly ChatAside[] = []): string {
  return JSON.stringify([
    chat.messages.length,
    chat.messages[chat.messages.length - 1]?.content.length ?? 0,
    chat.pending,
    chat.partial,
    chat.error,
    sentText,
    asides.map((a) => [a.id, a.answer.length, a.error]),
  ]);
}
