// Quoting part of a reply: the user selects some of an agent's answer, picks "Ask …", and the
// passage goes with their next message, the way ChatGPT's "Ask ChatGPT" and Claude's "Reply" do.
// The quote travels in the message text itself, ahead of what the user wrote, so every chat
// sends it unchanged and the agent reads it as context. Read back, the bubble shows it as a
// quote over the words.
//
// Pure strings, so harnesses can import the compiled module; chatQuoteUi.ts is the DOM half.

import { esc } from "./util.js";
import { icon } from "./icons.js";

const HEAD = "[About this part of your reply]";
const QUOTED = /^\[About this part of your reply\]\n((?:>[^\n]*(?:\n|$))+)(?:\n([\s\S]*))?$/;
/** A longer passage doesn't fit in a message: the chats take 20,000 characters. */
export const QUOTE_MAX = 8000;

/** The message with `quote` ahead of what the user wrote, as Markdown quote lines. */
export function withQuote(quote: string, text: string): string {
  const passage = quote.trim();
  if (!passage) return text;
  const lines = passage
    .split(/\r?\n/)
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
  // No words, as with images alone: nothing after the quote, so the server's trim leaves it as is.
  return text ? `${HEAD}\n${lines}\n\n${text}` : `${HEAD}\n${lines}`;
}

/** The passage a message quotes, and what the user wrote under it. */
export function quoteOf(content: string): { quote: string; text: string } | null {
  const m = QUOTED.exec(content);
  if (!m) return null;
  const quote = m[1]!
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => line.replace(/^> ?/, ""))
    .join("\n");
  return { quote, text: m[2] ?? "" };
}

/** What the user wrote, without the passage it quotes. */
export const unquoted = (content: string): string => quoteOf(content)?.text ?? content;

/** The quoted passage, as the user's bubble shows it over their words. */
export function quoteHtml(quote: string): string {
  const title = quote.length > 600 ? `${quote.slice(0, 599).trimEnd()}…` : quote;
  return `<blockquote class="chat-quote" title="${esc(title)}">${icon("reply")}<span>${esc(quote)}</span></blockquote>`;
}

/** The user's words for their bubble: the passage they quoted, then what they wrote. */
export function quotedWordsHtml(content: string): string {
  const q = quoteOf(content);
  const words = q ? q.text : content;
  return (q ? quoteHtml(q.quote) : "") + (words.trim() ? `<p>${esc(words)}</p>` : "");
}
