// The side chat (/btw): a thread of side questions about one chat, in a panel that slides in
// over the conversation. A fork answers with the parent's context and tools but keeps its
// own history. Closing hides the panel; dropping a thread retires the fork.
//
// Threads live in this module, keyed per chat, so they outlast the panels that show them (a
// worker switch, a repaint that rebuilds the reviewer chat). They go with a new side chat, a new
// session behind the chat, the host dropping them, or a reload. An answer for a dropped thread
// is thrown away when it lands.
//
// Images go with a side question as with a message: pasted, dropped or attached in the panel's
// box, or carried over from the chat's tray by "/btw". Each thread keeps its own tray.

import { esc } from "./util.js";
import { postJSON } from "./api.js";
import { icon } from "./icons.js";
import { renderMarkdown } from "./markdown.js";
import { patchHtml } from "./patch.js";
import { toast } from "./toast.js";
import { autoSize, stopButton } from "./chatPane.js";
import { bindReplyStop } from "./replyStop.js";
import { IMAGE_TYPES, ImageDraft, messageImagesHtml, paintTray, uploadWith, wireImages, type ChatImage, type DraftImage } from "./chatImages.js";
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
  configuration(): Configuration;
  /** Ask the session: the question and its images, with the thread's earlier exchanges. Resolves to the answer. */
  ask(
    question: string,
    history: AsideTurn[],
    thread: string,
    selection: Choice,
    images: ChatImage[],
    replyId: string
  ): Promise<{ answer: string; reviews?: ReviewReceipt[] } & Partial<Running>>;
}

interface Thread extends SideThread {
  id: string;
  ask: SideChatTarget["ask"];
  settings?: Configuration;
  sending?: Choice;
  replyId?: string;
  /** Part of an answer quoted for the next question. */
  quote?: string;
  /** Images waiting to go with the next question; made on first use. */
  images?: ImageDraft;
}

const threads = new Map<string, Thread>();
const uploadImage = uploadWith((path, body) => postJSON(path, body));
/** Chats with a question out: one at a time each, since the server answers one per session. */
const asking = new Set<string>();
const panels = new Set<SideChat>();

/** Forget a chat's side thread, as Start over does. */
export function dropSideChat(key: string): void {
  const thread = threads.get(key);
  if (!thread) return;
  threads.delete(key);
  thread.images?.release(thread.images.items);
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

/** The thread's tray, made the first time an image comes. */
function trayOf(key: string, thread: Thread): ImageDraft {
  return (thread.images ??= new ImageDraft(uploadImage, () => repaint(key)));
}

/** Ask the thread's next question when none is out. */
function pump(key: string): void {
  const thread = threads.get(key);
  if (!thread || asking.has(key)) return;
  const turn = nextSideTurn(thread);
  if (!turn || !thread.settings) return;
  const settings = thread.settings;
  thread.sending = { model: settings.model, effort: settings.effort };
  const replyId = thread.replyId = crypto.randomUUID();
  turn.state = "asking";
  asking.add(key);
  repaint(key);
  thread
    .ask(turn.question, sideHistory(thread.turns, turn.id), thread.id, turnChoice(settings, true), turn.images || [], replyId)
    .then(
      (reply) => {
        if ("currentModel" in reply) Object.assign(settings, { currentModel: reply.currentModel, currentEffort: reply.currentEffort });
        Object.assign(turn, { state: "done", answer: reply.answer.trim() || "No answer.", reviews: reply.reviews });
      },
      (e) => Object.assign(turn, { state: e.message === "Response stopped." ? "stopped" : "error", error: (e as Error).message || "Could not answer." })
    )
    .finally(() => {
      asking.delete(key);
      thread.replyId = undefined;
      thread.sending = undefined;
      repaint(key);
      pump(key);
    });
}

function turnHtml(t: SideTurn, name: string): string {
  const question = `<div class="chat-msg user side-chat-q${t.images?.length ? " has-imgs" : ""}">${messageImagesHtml(t.images)}${quotedWordsHtml(t.question)}</div>`;
  if (t.state === "done") return `${question}${(t.reviews || []).map(r => `<div class="chat-msg assistant">${reviewReceiptHtml(r)}</div>`).join("")}<div class="chat-msg assistant md" data-turn="${t.id}"></div>`;
  if (t.state === "stopped") return `${question}<p class="chat-thinking">Response stopped.</p>`;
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
  private readonly tray: HTMLElement;
  private readonly note: HTMLElement;
  private readonly fresh: HTMLButtonElement;
  private readonly paintStop: (id?: string) => void;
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
      <div class="chat-tray side-chat-tray" role="list" aria-label="Images to send" hidden></div>
      <form class="side-chat-form">
        <textarea class="side-chat-input" rows="1" data-max="160" spellcheck="true" aria-label="Ask a side question"
          placeholder="Ask a side question… (Enter to ask, Shift+Enter for a new line)"></textarea>
        <button type="button" class="icon-btn sm chat-attach" title="Attach images (or paste or drop them in)" aria-label="Attach images">${icon("image")}</button>
        <input type="file" class="chat-file" accept="${IMAGE_TYPES.join(",")}" multiple hidden tabindex="-1">
        <button type="submit" class="btn sm accent">Ask</button>
        ${stopButton()}
      </form>`;
    this.paintStop = bindReplyStop(this.el.querySelector("form")!);
    this.pill = document.createElement("button");
    this.pill.type = "button";
    this.pill.className = "side-chat-pill";
    this.pill.dataset.aside = "open";
    this.pill.hidden = true;
    this.log = this.el.querySelector(".side-chat-log")!;
    this.input = this.el.querySelector(".side-chat-input")!;
    this.tray = this.el.querySelector(".side-chat-tray")!;
    this.note = this.el.querySelector(".side-chat-note")!;
    this.fresh = this.el.querySelector('[data-aside="new"]')!;
    this.quote = new QuoteDraft(this.input, (quote) => {
      const thread = this.thread();
      if (thread) thread.quote = quote;
    });
    this.tray.before(this.quote.el);
    const form = this.el.querySelector<HTMLFormElement>(".side-chat-form")!;
    wireImages(
      { root: this.el, form, input: this.input, tray: this.tray, attach: this.el.querySelector(".chat-attach")!, file: this.el.querySelector(".chat-file")! },
      {
        draft: () => {
          const thread = this.thread();
          return thread ? trayOf(this.key, thread) : null;
        },
        refused: (problems) => toast(problems.join(" "), "err"),
      }
    );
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
    form.addEventListener("submit", (e) => {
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

  /**
   * "/btw" from the chat's box, with the images taken from its tray: open the panel and ask the
   * question with them. With no question, the images wait in the panel's tray for one.
   */
  ask(question: string, images: readonly DraftImage[] = []): void {
    // Dropped (Start over) and not shown again yet: a new thread for the same chat.
    if (this.target && !this.thread()) this.show(this.target);
    const thread = this.thread();
    if (!thread) return;
    thread.open = true;
    thread.settings ??= snapshot(this.target?.configuration());
    if (question) this.post(thread, question, images);
    else if (images.length) trayOf(this.key, thread).restore(images);
    repaint(this.key);
    if (question) pump(this.key);
    this.input.focus();
  }

  /** Queue a question (it may be images alone). The chat shows the saved images, so the previews go. */
  private post(thread: Thread, question: string, images: readonly DraftImage[]): void {
    const sent: ChatImage[] = images.filter((d) => d.id).map((d) => ({ id: d.id!, name: d.name }));
    addSideTurn(thread, question, sent);
    if (images.length) trayOf(this.key, thread).release(images);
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
    paintTray(this.tray, thread.images ?? null, patchHtml);
    const opening = this.el.hidden && thread.open;
    this.el.hidden = !thread.open;
    this.paintPicker();
    const note = `${target.name} doesn't see this`;
    if (this.note.textContent !== note) this.note.textContent = note;
    this.fresh.disabled = !thread.turns.length;
    const busy = sideBusy(thread);
    this.paintStop(thread.replyId);
    this.el.querySelector<HTMLButtonElement>('[type="submit"]')!.textContent = busy ? "Queue" : "Ask";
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
    const tray = thread?.images;
    if (!thread || (!text && !tray?.items.length)) return;
    if (tray?.uploading) return toast("An image is still uploading. Ask once it's in.", "err");
    // "/btw question" here too reads as the question.
    const question = asideQuestion(text) ?? text;
    this.input.value = "";
    thread.draft = "";
    autoSize(this.input);
    const images = tray?.take() || [];
    if (!question && !images.length) return;
    this.post(thread, withQuote(this.quote.take(), question), images);
    this.open();
    pump(this.key);
  }

  private onClick(e: MouseEvent): void {
    if (copyReview(e.target as HTMLElement)) { e.stopPropagation(); return; }
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-aside]");
    if (!button) return;
    const thread = this.thread();
    const act = button.dataset.aside;
    if (act === "close") return this.close();
    if (act === "new" && this.target) {
      // What's typed and the tray carry over to the new thread.
      const draft = thread?.draft || "";
      const images = thread?.images;
      if (thread) thread.images = undefined;
      dropSideChat(this.target.key);
      this.show(this.target);
      const next = this.thread();
      if (next) {
        next.draft = this.input.value = draft;
        next.images = images;
      }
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
