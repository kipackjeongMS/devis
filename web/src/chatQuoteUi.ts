// The DOM half of quoting part of a reply (chatQuote.ts): the "Ask …" pill that floats by text
// selected in a reply, and the chip over the box that holds the passage until it's sent.
//
// One pill serves every chat on the page. A chat registers its log with `quoteReplies`, which
// marks the log, so the listeners, installed once, find the chat a selection is in. A log that
// leaves the page has nothing to select, so it needs no unregistering.

import { icon, type IconName } from "./icons.js";
import { esc } from "./util.js";
import { toast } from "./toast.js";
import { QUOTE_MAX } from "./chatQuote.js";

export interface QuoteSource {
  log: HTMLElement;
  /** The replies in the log that can be quoted. */
  replies: string;
  /** Who answered, for the pill: "Ask Devis". */
  name(): string;
  /** Hold the passage for the next message and put the cursor in the box. */
  quote(text: string): void;
  /** Quoting is off for now, such as on a finished domain. */
  enabled?(): boolean;
}

interface Picked {
  src: QuoteSource;
  text: string;
  /** The selection's first and last lines on screen, and the log's visible box. */
  first: DOMRect;
  last: DOMRect;
  view: DOMRect;
}

const sources = new WeakMap<HTMLElement, QuoteSource>();
let pill: HTMLButtonElement | null = null;
let dragging = false;
let frame = 0;

/** Let the user quote the replies in `src.log`. */
export function quoteReplies(src: QuoteSource): void {
  sources.set(src.log, src);
  src.log.dataset.quotes = "";
  install();
}

const elementOf = (node: Node): Element | null => (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement);

/** The selection, when it's text in one reply of a registered log. */
function picked(): Picked | null {
  const sel = getSelection();
  if (!sel?.rangeCount || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0).cloneRange();
  const start = elementOf(range.startContainer);
  const log = start?.closest<HTMLElement>("[data-quotes]");
  const src = log ? sources.get(log) : undefined;
  if (!start || !log || !src || src.enabled?.() === false) return null;
  const reply = start.closest(src.replies);
  if (!reply || !log.contains(reply)) return null;
  if (!reply.contains(range.endContainer)) {
    // A triple-click ends the range at the start of what follows; anything further spans replies.
    if (range.endOffset !== 0) return null;
    range.setEnd(reply, reply.childNodes.length);
  }
  const text = sel.toString().replace(/\u00a0/g, " ").trim();
  if (!text) return null;
  const rects = [...range.getClientRects()].filter((r) => r.width || r.height);
  const whole = range.getBoundingClientRect();
  return { src, text, first: rects[0] ?? whole, last: rects[rects.length - 1] ?? whole, view: log.getBoundingClientRect() };
}

const hide = (): void => {
  if (pill) pill.hidden = true;
};

/** Over the start of the selection, the way the chat products do it; under its end when there's no room. */
function place(): void {
  if (!pill) return;
  const p = dragging ? null : picked();
  if (!p || p.last.bottom < p.view.top || p.first.top > p.view.bottom) return hide();
  const name = p.src.name();
  if (pill.dataset.name !== name) {
    pill.dataset.name = name;
    pill.innerHTML = `${icon("reply")}<span>Ask ${esc(name)}</span>`;
    pill.title = `Ask ${name} about the selected text`;
  }
  pill.hidden = false;
  const w = pill.offsetWidth;
  const h = pill.offsetHeight;
  const above = p.first.top - h - 6 >= p.view.top + 4;
  const top = above ? p.first.top - h - 6 : p.last.bottom + 6;
  const left = above ? p.first.left : p.last.left;
  pill.style.top = `${Math.max(p.view.top + 4, Math.min(top, p.view.bottom - h - 4, innerHeight - h - 8))}px`;
  pill.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`;
}

function placeSoon(): void {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    place();
  });
}

function install(): void {
  if (pill) return;
  const button = (pill = document.createElement("button"));
  button.type = "button";
  button.className = "cw-askpill chat-quote-pill";
  button.hidden = true;
  document.body.append(button);
  // Clicking it keeps the selection it's about.
  button.addEventListener("mousedown", (e) => e.preventDefault());
  button.addEventListener("click", () => {
    const p = picked();
    hide();
    if (!p) return;
    if (p.text.length > QUOTE_MAX) return toast("Select a shorter part of the reply, so it fits in your message.", "warn");
    getSelection()?.removeAllRanges();
    p.src.quote(p.text);
  });
  // While a drag selects, the pill waits for the button to come up.
  document.addEventListener(
    "pointerdown",
    (e) => {
      const target = e.target as Element | null;
      if (target && button.contains(target)) return;
      dragging = !!target?.closest?.("[data-quotes]");
      hide();
    },
    true
  );
  const settle = () => {
    if (!dragging) return;
    dragging = false;
    window.setTimeout(place);
  };
  document.addEventListener("pointerup", settle, true);
  document.addEventListener("pointercancel", settle, true);
  document.addEventListener("selectionchange", () => !dragging && placeSoon());
  window.addEventListener("scroll", placeSoon, { capture: true, passive: true });
  window.addEventListener("resize", placeSoon);
}

/** The passage waiting to go with the next message: a chip over the box, with ✕ to drop it. */
export class QuoteDraft {
  readonly el: HTMLElement;
  private text = "";
  private readonly words: HTMLElement;

  /** `onChange` hears each change, so a host can keep a quote per conversation. */
  constructor(private readonly input: HTMLTextAreaElement, private readonly onChange?: (quote: string) => void,
    labels: { name: string; remove: string; glyph: IconName } = { name: "Quoted from the reply", remove: "Remove the quote", glyph: "reply" }) {
    this.el = document.createElement("div");
    this.el.className = "chat-quote-draft";
    this.el.hidden = true;
    this.el.setAttribute("role", "group");
    this.el.setAttribute("aria-label", labels.name);
    this.el.innerHTML = `${icon(labels.glyph)}<span class="chat-quote-words"></span><button type="button" class="icon-btn sm" title="${esc(labels.remove)}" aria-label="${esc(labels.remove)}">${icon("dismiss")}</button>`;
    this.words = this.el.querySelector(".chat-quote-words")!;
    this.el.querySelector("button")!.addEventListener("click", () => {
      this.set("");
      this.input.focus();
    });
  }

  get value(): string {
    return this.text;
  }

  set(text: string): void {
    this.text = text;
    this.el.hidden = !text;
    this.words.textContent = text;
    this.el.title = text.length > 600 ? `${text.slice(0, 599).trimEnd()}…` : text;
    this.onChange?.(text);
  }

  /** The passage, for the message being sent; the chip clears. */
  take(): string {
    const text = this.text;
    if (text) this.set("");
    return text;
  }

  /** A send failed: the passage comes back, unless another was picked meanwhile. */
  restore(text: string): void {
    if (text && !this.text) this.set(text);
  }
}
