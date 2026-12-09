// Pure view model for the reviewer chat (no DOM), so it can be tested headless.

import { stepsSig, type ChatStep } from "./chatSteps.js";
import type { Configuration } from "./chatPicker.js";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  /** The tools and skills the reviewer used between two messages. */
  steps?: ChatStep[];
}

export interface ReviewerChat {
  replyId?: string;
  configuration?: Configuration;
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
  | { kind: "steps"; id: string; steps: ChatStep[]; live: boolean }
  | { kind: "thinking"; text: "" };

/** Must match REVIEW_TASK_LABEL in src/reviewer-session.mts. */
export const REVIEW_TASK_LABEL = "Review task (PR data and review instructions)";

/**
 * Render items for a chat snapshot. `sentText` is the message sent this turn:
 * it is shown until the session history contains it.
 */
export function chatItems(chat: ReviewerChat, sentText = ""): ChatItem[] {
  const last = chat.messages.length - 1;
  const lastUser = [...chat.messages].reverse().find((message) => message.role === "user");
  // Until the history has the message just sent, the steps at its end are the last turn's.
  const sentShown = !sentText || lastUser?.content === sentText;
  const items: ChatItem[] = chat.messages.map((message, index) =>
    message.steps?.length
      ? { kind: "steps", id: message.id, steps: message.steps, live: chat.pending && sentShown && index === last }
      : message.role === "assistant"
        ? { kind: "assistant", text: message.content }
        : index === 0 && message.content === REVIEW_TASK_LABEL
          ? { kind: "task", text: message.content }
          : { kind: "user", text: message.content }
  );
  if (!chat.pending) return items;
  if (!sentShown) items.push({ kind: "user", text: sentText });
  items.push(chat.partial ? { kind: "assistant", text: chat.partial, streaming: true } : { kind: "thinking", text: "" });
  return items;
}

/** Cheap change detector so polling re-renders only when something changed. */
export function chatFingerprint(chat: ReviewerChat, sentText = ""): string {
  const last = chat.messages[chat.messages.length - 1];
  return JSON.stringify([
    chat.messages.length,
    last?.content.length ?? 0,
    stepsSig(last?.steps),
    chat.pending,
    chat.partial,
    chat.error,
    sentText,
  ]);
}
