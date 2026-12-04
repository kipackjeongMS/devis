// Pure model for the Ask Copilot and Elaborate chats, so harnesses can test it headless. Each code
// selection or finding keeps one thread of questions and answers while Devis is open. A fresh
// Copilot session answers from the prompt alone, so a follow-up's prompt carries the thread's
// earlier exchanges; the session that reviewed the PR already holds the ones it answered.

import {
  addSideTurn,
  newSideThread,
  sideBusy,
  type AsideTurn,
  type SideThread,
  type SideTurn,
} from "./sideChatModel.js";

/** Who answered a turn: a fresh session or the one that reviewed the PR. "" until the server says. */
export type AskVia = "" | "fresh" | "reviewer-session";

export interface AskTurn extends SideTurn {
  via: AskVia;
}

/** A thread's `owner` is its key. */
export interface AskThread extends SideThread {
  turns: AskTurn[];
}

/** Threads kept while Devis is open; the least recently opened idle ones drop off. */
export const ASK_THREADS_KEPT = 30;

/** The thread for `key`, made when there's none, and now the most recently opened. */
export function askThread<T extends AskThread>(threads: Map<string, T>, key: string, make: () => T, onEvict?: (thread: T) => void): T {
  const thread = threads.get(key) ?? make();
  threads.delete(key);
  threads.set(key, thread);
  for (const [k, t] of threads) {
    if (threads.size <= ASK_THREADS_KEPT) break;
    if (k !== key && !sideBusy(t)) {
      threads.delete(k);
      onEvict?.(t);
    }
  }
  return thread;
}

export function newAskThread(key: string): AskThread {
  return newSideThread(key) as AskThread;
}

export function addAskTurn(thread: AskThread, question: string): AskTurn {
  const turn = addSideTurn(thread, question) as AskTurn;
  turn.via = "";
  return turn;
}

/** The exchanges before a follow-up, as prompt lines. None for a first question. */
export function earlierLines(history: readonly AsideTurn[]): string[] {
  if (!history.length) return [];
  return [
    "Earlier in this conversation:",
    "",
    ...history.flatMap((t) => [`Q: ${t.question}`, `A: ${t.answer}`, ""]),
  ];
}

/**
 * The session that reviewed the PR answered every exchange before turn `id`, so it holds them
 * and a follow-up there needn't repeat them. False for a first question.
 */
export function reviewerHolds(turns: readonly AskTurn[], id: number): boolean {
  const done = turns.filter((t) => t.id < id && t.state === "done");
  return done.length > 0 && done.every((t) => t.via === "reviewer-session");
}

/** A short, stable key for a code selection's text. */
export function textKey(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** What a turn shows: it repaints when this changes. */
export function askTurnSig(t: AskTurn): string {
  return JSON.stringify([t.state, t.via, t.answer.length, t.error]);
}
