// The side chat (/btw): a thread of side questions about one chat, in a panel that slides in
// over the conversation. A fork answers with the parent's context and tools but keeps its
// own history. Closing hides the panel; dropping a thread retires the fork.
//
// Threads live in this module, keyed per chat, so they outlast the panels that show them (a
// worker switch, a repaint that rebuilds the reviewer chat). They go with a new side chat, a new
// session behind the chat, the host dropping them, or a reload. An answer for a dropped thread
// is thrown away when it lands.

import { esc } from "./util.js";
import { postJSON } from "./api.js";
import { icon } from "./icons.js";
import { renderMarkdown } from "./markdown.js";
import { autoSize } from "./chatPane.js";
import { quotedWordsHtml, withQuote } from "./chatQuote.js";
import { QuoteDraft, quoteReplies } from "./chatQuoteUi.js";
import { copyReview, reviewReceiptHtml, type ReviewReceipt } from "./reviewPreview.js";
import { bindChatPicker, snapshot, turnChoice, type Choice, type Configuration, type Running } from "./chatPicker.js";
import {
  addSideTurn,
  asideQuestion,
  nextSideTurn,
  sideBusy,
  sideFingerprint,
  sideHistory,
  sideThreadFor,
  type AsideTurn,
  type SideThread,
  type SideTurn,
} from "./sideChatModel.js";

export interface SideChatTarget {
  /** The thread's key: one per chat, like "lead" or "worker:<sessionId>". */
  key: string;
  /** The session the chat is on; another one starts a new thread. "" while unknown. */
  owner: string;
  /** Who answers, as the panel names it, like "Devis". */
  name: string;
  /** Ask the session: the question with the thread's earlier exchanges. Resolves to the answer. */
  configuration(): Configuration;
  ask(question: string, history: AsideTurn[], thread: string, selection: Choice): Promise<{ answer: string; reviews?: ReviewReceipt[] } & Partial<Running>>;
}

interface Thread extends SideThread {
  id: string;
  ask: SideChatTarget["ask"];
  settings?: Configuration;
  sending?: Choice;
  /** Part of an answer quoted for the next question. */
  quote?: string;
}

const threads = new Map<string, Thread>();
/** Chats with a question out: one at a time each, since the server answers one per session. */
const asking = new Set<string>();
const panels = new Set<SideChat>();

/** Forget a chat's side thread, as Start over does. */
export function dropSideChat(key: string): void {
  const thread = threads.get(key);
  if (!thread) return;
  threads.delete(key);
  if (thread.turns.length) void postJSON("/api/btw/end", { owner: thread.owner, thread: thread.id }).catch((e) => console.warn("Side chat cleanup:", e));
  repaint(key);
}

/** Forget the side threads `keep` says no to, like those of workers gone from Today. */
export function pruneSideChats(keep: (key: string) => boolean): void {
  for (const key of [...threads.keys()]) if (!keep(key)) dropSideChat(key);
}

function repaint(key: string): void {
  for (const panel of [...panels]) {
    if (!panel.el.isConnected) panels.delete(panel);
    else if (panel.key === key) panel.paint();
  }
}

/** Ask the thread's next question when none is out. */
function pump(key: string): void {
  const thread = threads.get(key);
  if (!thread || asking.has(key)) return;
  const turn = nextSideTurn(thread);
  if (!turn || !thread.settings) return;
  const settings = thread.settings;
  thread.sending = { model: settings.model, effort: settings.effort };
  turn.state = "asking";
  asking.add(key);
  repaint(key);
  thread
    .ask(turn.question, sideHistory(thread.turns, turn.id), thread.id, turnChoice(settings, true))
    .then(
      (reply) => {
        if ("currentModel" in reply) Object.assign(settings, { currentModel: reply.currentModel, currentEffort: reply.currentEffort });
        Object.assign(turn, { state: "done", answer: reply.answer.trim() || "No answer.", reviews: reply.reviews });
      },
      (e) => Object.assign(turn, { state: "error", error: (e as Error).message || "Could not answer." })
    )
    .finally(() => {
      asking.delete(key);
      thread.sending = undefined;
      repaint(key);
      pump(key);
    });
}

function turnHtml(t: SideTurn, name: string): string {
  const question = `<div class="chat-msg user side-chat-q">${quotedWordsHtml(t.question)}</div>`;
  if (t.state === "done") return `${question}${(t.reviews || []).map(r => `<div class="chat-msg assistant">${reviewReceiptHtml(r)}</div>`).join("")}<div class="chat-msg assistant md" data-turn="${t.id}"></div>`;
  if (t.state === "error") {
    return `${question}<div class="chat-out err"><p>${esc(t.error)}</p><button type="button" class="btn sm" data-aside="retry" data-turn="${t.id}">Ask again</button></div>`;
  }
  const wait = t.state === "asking" ? `${esc(name)} is answering…` : "Waiting for the answer before it…";
  return `${question}<div class="chat-thinking"><span class="spinner"></span> ${wait}</div>`;
}

/**
 * The panel and the pill that reopens it, in `host` (the chat's view, which the panel covers).
 * The host says which chat it shows with `show`, and hands it "/btw" from its box with `ask`.
 */
export class SideChat {
  readonly el: HTMLElement;
  private readonly pill: HTMLButtonElement;
  private readonly log: HTMLElement;
  private readonly input: HTMLTextAreaElement;
  private readonly note: HTMLElement;
  private readonly fresh: HTMLButtonElement;
  private readonly quote: QuoteDraft;
  private readonly paintPicker: () => void;
  private target: SideChatTarget | null = null;
  private sig = "";
  private shownKey = "";

  /** `returnFocus` is where focus goes when the panel closes: the chat's box. */
  constructor(host: HTMLElement, private readonly returnFocus: () => HTMLElement | null) {
    this.el = document.createElement("aside");
    this.el.className = "side-chat";
    this.el.hidden = true;
    this.el.setAttribute("aria-label", "Side chat");
    this.el.innerHTML = `
      <header class="side-chat-head">
        <span class="side-chat-title">${icon("ask")}<span>Side chat</span></span>
        <span class="side-chat-note"></span>
        <button type="button" class="btn sm ghost" data-aside="new" title="Start a new side chat">New side chat</button>
        <button type="button" class="icon-btn sm" data-aside="close" title="Close the side chat (Esc)" aria-label="Close the side chat">${icon("dismiss")}</button>
      </header>
      <div class="side-chat-log" role="log" aria-live="polite" tabindex="0"></div>
      <div class="chat-tools"></div>
      <form class="side-chat-form">
        <textarea class="side-chat-input" rows="1" data-max="160" spellcheck="true" aria-label="Ask a side question"
          placeholder="Ask a side question… (Enter to ask, Shift+Enter for a new line)"></textarea>
        <button type="submit" class="btn sm accent">Ask</button>
      </form>`;
    this.pill = document.createElement("button");
    this.pill.type = "button";
    this.pill.className = "side-chat-pill";
    this.pill.dataset.aside = "open";
    this.pill.hidden = true;
    this.log = this.el.querySelector(".side-chat-log")!;
    this.input = this.el.querySelector(".side-chat-input")!;
    this.note = this.el.querySelector(".side-chat-note")!;
    this.fresh = this.el.querySelector('[data-aside="new"]')!;
    this.quote = new QuoteDraft(this.input, (quote) => {
      const thread = this.thread();
      if (thread) thread.quote = quote;
    });
    this.el.querySelector(".side-chat-form")!.before(this.quote.el);
    quoteReplies({
      log: this.log,
      replies: ".chat-msg.assistant.md",
      name: () => (this.target?.name || "the side chat").replace(/^The /, "the "),
      quote: (text) => {
        this.quote.set(text);
        this.input.focus();
      },
    });
    this.paintPicker = bindChatPicker(this.el.querySelector(".chat-tools")!, "Side chat", () => {
      const t = this.thread();
      if (!t?.settings || !t.open) return;
      return { ...t.settings, busy: !!t.sending, nextTurn: !!t.sending && (t.sending.model !== t.settings.model || t.sending.effort !== t.settings.effort) };
    }, (choice) => {
      const settings = this.thread()?.settings;
      if (settings) Object.assign(settings, choice);
      repaint(this.key);
    });
    host.append(this.el, this.pill);
    this.el.addEventListener("click", (e) => this.onClick(e));
    this.pill.addEventListener("click", () => this.open());
    this.el.querySelector("form")!.addEventListener("submit", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.submit();
    });
    this.el.addEventListener("keydown", (e) => this.onKey(e));
    this.input.addEventListener("input", () => {
      const thread = this.thread();
      if (thread) thread.draft = this.input.value;
      autoSize(this.input);
    });
    panels.add(this);
  }

  get key(): string {
    return this.target?.key || "";
  }

  get isOpen(): boolean {
    return !!this.thread()?.open;
  }

  private thread(): Thread | undefined {
    return this.target ? threads.get(this.target.key) : undefined;
  }

  /** Follow this chat's thread (null: none). The host calls it whenever the chat it shows may have changed. */
  show(target: SideChatTarget | null): void {
    this.target = target;
    if (target) {
      const current = threads.get(target.key);
      const next = sideThreadFor(current, target.owner) as Thread;
      next.ask = target.ask;
      if (next !== current) {
        if (current) dropSideChat(target.key);
        next.id = crypto.randomUUID();
        threads.set(target.key, next);
      }
    }
    this.paint();
  }

  /** "/btw question" from the chat's box: open the panel, and ask the question when there is one. */
  ask(question: string): void {
    // Dropped (Start over) and not shown again yet: a new thread for the same chat.
    if (this.target && !this.thread()) this.show(this.target);
    const thread = this.thread();
    if (!thread) return;
    thread.open = true;
    thread.settings ??= snapshot(this.target?.configuration());
    if (question) addSideTurn(thread, question);
    repaint(this.key);
    if (question) pump(this.key);
    this.input.focus();
  }

  open(): void {
    this.ask("");
  }

  close(): void {
    const thread = this.thread();
    if (!thread?.open) return;
    const hadFocus = this.el.contains(document.activeElement);
    thread.open = false;
    repaint(this.key);
    if (hadFocus) this.returnFocus()?.focus();
  }

  /** Escape from the chat around it: closes the panel when it's open. */
  escape(): boolean {
    if (!this.isOpen) return false;
    this.close();
    return true;
  }

  paint(): void {
    const thread = this.thread();
    const target = this.target;
    if (!thread || !target) {
      this.el.hidden = true;
      this.pill.hidden = true;
      this.shownKey = "";
      return;
    }
    if (this.shownKey !== target.key) {
      this.shownKey = target.key;
      this.input.value = thread.draft;
      autoSize(this.input);
      this.sig = "";
    }
    if (this.quote.value !== (thread.quote || "")) this.quote.set(thread.quote || "");
    const opening = this.el.hidden && thread.open;
    this.el.hidden = !thread.open;
    this.paintPicker();
    const note = `${target.name} doesn't see this`;
    if (this.note.textContent !== note) this.note.textContent = note;
    this.fresh.disabled = !thread.turns.length;
    const busy = sideBusy(thread);
    this.pill.hidden = thread.open || !thread.turns.length;
    const pill = `${busy ? '<span class="spinner"></span>' : icon("ask")}<span>Side chat</span>`;
    if (this.pill.innerHTML !== pill) this.pill.innerHTML = pill;
    const label = busy ? "Open the side chat (answering)" : "Open the side chat";
    if (this.pill.getAttribute("aria-label") !== label) {
      this.pill.setAttribute("aria-label", label);
      this.pill.title = label;
    }
    const sig = sideFingerprint(thread);
    if (sig === this.sig) {
      if (opening) this.log.scrollTop = this.log.scrollHeight;
      return;
    }
    this.sig = sig;
    this.log.innerHTML = thread.turns.length
      ? thread.turns.map((t) => turnHtml(t, target.name)).join("")
      : `<p class="side-chat-empty">Starts with this conversation and the same tools. Messages stay here; tool actions can change the shared workspace.</p>`;
    for (const node of this.log.querySelectorAll<HTMLElement>("[data-turn].md")) {
      const turn = thread.turns.find((t) => String(t.id) === node.dataset.turn);
      if (turn) node.innerHTML = renderMarkdown(turn.answer);
    }
    this.log.scrollTop = this.log.scrollHeight;
  }

  private submit(): void {
    const thread = this.thread();
    const text = this.input.value.trim();
    if (!thread || !text) return;
    // "/btw question" here too reads as the question.
    const question = asideQuestion(text) ?? text;
    this.input.value = "";
    thread.draft = "";
    autoSize(this.input);
    if (question) this.ask(withQuote(this.quote.take(), question));
  }

  private onClick(e: MouseEvent): void {
    if (copyReview(e.target as HTMLElement)) { e.stopPropagation(); return; }
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-aside]");
    if (!button) return;
    const thread = this.thread();
    const act = button.dataset.aside;
    if (act === "close") return this.close();
    if (act === "new" && this.target) {
      const draft = thread?.draft || "";
      dropSideChat(this.target.key);
      this.show(this.target);
      const next = this.thread();
      if (next) next.draft = this.input.value = draft;
      return this.open();
    }
    if (act === "retry" && thread) {
      const turn = thread.turns.find((t) => String(t.id) === button.dataset.turn);
      if (!turn || turn.state !== "error") return;
      Object.assign(turn, { state: "queued", error: "" });
      repaint(this.key);
      pump(this.key);
      this.input.focus();
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return this.close();
    }
    if (e.key === "Enter" && !e.shiftKey && e.target === this.input) {
      e.preventDefault();
      e.stopPropagation();
      this.submit();
    }
  }
}
