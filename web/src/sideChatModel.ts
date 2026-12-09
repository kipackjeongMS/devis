// Pure model for the side chat (/btw), so harnesses can test it headless. A side chat is a thread
// of side questions about one chat's conversation. The session answers each from its conversation,
// but neither joins it, so the thread lives only on this page.

import type { ReviewReceipt } from "./reviewPreview.js";
import type { ChatImage } from "./chatImages.js";

/** One side question and its answer. */
export interface SideTurn {
  reviews?: ReviewReceipt[];
  id: number;
  question: string;
  /** Images sent with the question; absent when none. */
  images?: ChatImage[];
  /** Empty until it's answered. */
  answer: string;
  error: string;
  /** Waiting for the one before it, out to the session, answered, or failed. */
  state: "queued" | "asking" | "done" | "error" | "stopped";
}

/** One earlier exchange, as the server takes it with a follow-up. */
export interface AsideTurn {
  question: string;
  answer: string;
}

export interface SideThread {
  /** The session it's about. Another session starts a new thread; "" until known. */
  owner: string;
  turns: SideTurn[];
  /** The panel is open. */
  open: boolean;
  /** What's typed in the panel's box and not yet asked. */
  draft: string;
  seq: number;
}

/** Side questions kept per thread; older ones drop off. */
export const SIDE_TURNS_KEPT = 20;
/** Sent with a follow-up: the last few answered exchanges, each field and the whole capped (as the server does). */
const HISTORY_TURNS = 10;
const HISTORY_FIELD_MAX = 8_000;
const HISTORY_MAX = 20_000;

/** The question in "/btw question" ("" when there's none), or null when the text is a message. */
export function asideQuestion(text: string): string | null {
  const m = /^\/btw(?:\s+([\s\S]*))?$/i.exec(text.trim());
  return m ? (m[1] || "").trim() : null;
}

export function newSideThread(owner: string): SideThread {
  return { owner, turns: [], open: false, draft: "", seq: 0 };
}

/**
 * The thread for a chat now on `owner`: the one it has, or a new one when the chat moved to
 * another session. An owner not known yet ("") keeps what's there.
 */
export function sideThreadFor(current: SideThread | undefined, owner: string): SideThread {
  if (!current) return newSideThread(owner);
  if (!owner || current.owner === owner) return current;
  if (!current.owner) {
    current.owner = owner;
    return current;
  }
  return newSideThread(owner);
}

/** Add a question (with any images) to the end of the thread, to be asked when the ones before it are answered. */
export function addSideTurn(thread: SideThread, question: string, images: readonly ChatImage[] = []): SideTurn {
  const turn: SideTurn = { id: ++thread.seq, question, answer: "", error: "", state: "queued", ...(images.length ? { images: [...images] } : {}) };
  thread.turns = [...thread.turns, turn].slice(-SIDE_TURNS_KEPT);
  return turn;
}

/** The next question to ask: the first queued one, when none is out. */
export function nextSideTurn(thread: SideThread): SideTurn | null {
  if (thread.turns.some((t) => t.state === "asking")) return null;
  return thread.turns.find((t) => t.state === "queued") || null;
}

/** A question is out or waiting. */
export function sideBusy(thread: SideThread): boolean {
  return thread.turns.some((t) => t.state === "asking" || t.state === "queued");
}

/** A turn's question as history. Its images don't go again, so a new fork is told they were there. */
function askedText(t: SideTurn): string {
  const n = t.images?.length || 0;
  if (!n) return t.question;
  const note = n === 1 ? "[An image was attached here.]" : `[${n} images were attached here.]`;
  return t.question ? `${t.question}\n${note}` : note;
}

/** The answered exchanges before turn `id`, newest kept within the caps, to send with it. */
export function sideHistory(turns: readonly SideTurn[], id: number): AsideTurn[] {
  const clip = (text: string) => (text.length > HISTORY_FIELD_MAX ? text.slice(0, HISTORY_FIELD_MAX - 1).trimEnd() + "…" : text);
  const done = turns
    .filter((t) => t.id < id && t.state === "done" && t.answer)
    .slice(-HISTORY_TURNS)
    .map((t) => ({ question: clip(askedText(t)), answer: clip(t.answer) }));
  let total = done.reduce((n, t) => n + t.question.length + t.answer.length, 0);
  while (done.length > 1 && total > HISTORY_MAX) {
    const dropped = done.shift()!;
    total -= dropped.question.length + dropped.answer.length;
  }
  return done;
}

/** Cheap change detector for the panel's log. */
export function sideFingerprint(thread: SideThread): string {
  return JSON.stringify(thread.turns.map((t) => [t.id, t.state, t.answer.length, t.error]));
}
