// Ask Copilot (about a code selection) and Elaborate (on a staged review finding): a chat in a
// self-contained dialog, with its own overlay so it stacks above the PR-detail slide-over. The
// code or comment it's about stays on top; questions and answers build up below it.
//
// Each selection or finding keeps its thread while Devis is open (askChatModel.ts), so closing
// the dialog loses nothing: answers still out land in the thread, and reopening shows them. New
// chat starts the thread over; an answer for the thread it replaced is thrown away.
//
// The server answers each question in one of two places and fills the entry polled via
// /api/ask-result:
//   - default: a throwaway headless Copilot session, so the prompt carries the thread's earlier
//     exchanges.
//   - Elaborate forks the reviewer's PR context once per finding, then resumes the finding's fork.
import { el } from "./dom.js";
import { icon } from "./icons.js";
import { stopButton } from "./chatPane.js";
import { bindReplyStop } from "./replyStop.js";
import { esc } from "./util.js";
import { postJSON, getJSON } from "./api.js";
import { renderMarkdown } from "./markdown.js";
import { renderMermaid } from "./mermaid.js";
import { nextSideTurn, sideHistory, type AsideTurn } from "./sideChatModel.js";
import { bindChatPicker, snapshot, turnChoice, type Choice, type Configuration } from "./chatPicker.js";
import { quotedWordsHtml, withQuote } from "./chatQuote.js";
import { QuoteDraft, quoteReplies } from "./chatQuoteUi.js";
import {
  addAskTurn,
  askThread,
  askTurnSig,
  earlierLines,
  newAskThread,
  reviewerHolds,
  textKey,
  type AskThread,
  type AskTurn,
} from "./askChatModel.js";
import type { PR, FileChange, Finding } from "./types.js";
import type { DiffSelection } from "./selection.js";

const POLL_MS = 2000;
// A fresh session has to start before it answers; the server gives up at 3 min.
const MAX_POLLS = 100; // ~3.3 min
// Resuming the reviewer session replays its history before it answers, so give
// that path a longer budget than a live in-session reply.
const MAX_POLLS_REVIEWER = 950; // 30-minute side turn, plus resume and polling
const FOLLOW_UP_PLACEHOLDER = "Ask a follow-up… (Enter to send, Shift+Enter for a new line)";
const INPUT_MAX_PX = 200;

const ANSWER_INSTRUCTIONS =
  "Answer concisely and directly in Markdown (you may use a small ```mermaid fenced diagram " +
  "if it genuinely aids understanding). Output only the answer — no preamble, no restatement of the question.";
// The selected code travels as a `selection` attachment (see buildAskAttachment)
// instead of being inlined here, so the prompt just references it.
function buildAskPrompt(
  pr: PR,
  file: FileChange,
  sel: DiffSelection,
  question: string,
  history: AsideTurn[]
): string {
  const { side, startLine, endLine } = sel.anchor;
  const loc = endLine > startLine ? `${startLine}–${endLine}` : `${startLine}`;
  return [
    `The user is asking a question about a specific part of Azure DevOps PR #${pr.id} ("${pr.title}").`,
    ``,
    `File: ${file.path}`,
    `Lines: ${loc} (${side} side) — see the attached code selection for the exact snippet.`,
    ``,
    ...earlierLines(history),
    `${history.length ? "Follow-up question" : "Question"}: ${question}`,
    ``,
    ANSWER_INSTRUCTIONS,
  ].join("\n");
}

// Prompt for the Elaborate flow: hands the agent the staged AI comment and its
// location and asks for a deeper explanation.
function buildElaboratePrompt(
  pr: PR,
  file: FileChange,
  finding: Finding,
  question: string,
  history: AsideTurn[]
): string {
  return [
    `The user wants a deeper explanation of an AI-generated code review comment on Azure DevOps PR #${pr.id} ("${pr.title}").`,
    ``,
    ...elaborateContext(file, finding),
    ``,
    ...earlierLines(history),
    `The user's follow-up: ${question}`,
    ``,
    ANSWER_INSTRUCTIONS,
  ].join("\n");
}

const REVIEWER_INSTRUCTIONS =
  "Answer concisely and directly in Markdown, drawing on what you already know about this PR " +
  "(you may use a small ```mermaid fenced diagram if it genuinely aids understanding). " +
  "Output only the answer — no preamble, no restatement of the question.";

// Same request, addressed to the session that actually produced the review. It
// already holds the diffs and the reasoning behind the comment. When it answered
// every earlier exchange in this thread (`holds`), it holds those too, so a
// follow-up names the comment again but doesn't repeat them.
function buildReviewerElaboratePrompt(
  pr: PR,
  file: FileChange,
  finding: Finding,
  question: string,
  history: AsideTurn[],
  holds: boolean
): string {
  if (holds) {
    return [
      `Following up on the review comment you staged on Azure DevOps PR #${pr.id} ("${pr.title}"), which we've been discussing:`,
      ``,
      ...elaborateContext(file, finding),
      ``,
      `The user's next question: ${question}`,
      ``,
      REVIEWER_INSTRUCTIONS,
    ].join("\n");
  }
  return [
    `You previously reviewed Azure DevOps PR #${pr.id} ("${pr.title}") and staged this review comment:`,
    ``,
    ...elaborateContext(file, finding),
    ``,
    ...earlierLines(history),
    `The user's follow-up: ${question}`,
    ``,
    REVIEWER_INSTRUCTIONS,
  ].join("\n");
}

// The finding's location, human review, and deeper technical context shared by
// both Elaborate prompts. Older stored findings fall back to the review comment.
function elaborateContext(file: FileChange, finding: Finding): string[] {
  const loc =
    finding.line != null
      ? finding.endLine && finding.endLine > finding.line
        ? `${finding.line}–${finding.endLine}`
        : `${finding.line}`
      : "n/a";
  const side = finding.side || "right";
  const technicalExplanation = finding.technicalExplanation || finding.comment;
  return [
    `File: ${file.path}`,
    `Location: lines ${loc} (${side} side)`,
    ``,
    ...(finding.title ? [`Title: ${finding.title}`] : []),
    `Review comment: ${finding.comment}`,
    `Technical explanation: ${technicalExplanation}`,
  ];
}

// Builds the SDK "selection" attachment carrying the snippet as inline `text`
// (rather than `type: "file"` + `path`) since PR files are repo-relative ADO
// paths that generally don't exist on the local session's disk.
function buildAskAttachment(file: FileChange, sel: DiffSelection) {
  const { startLine, endLine } = sel.anchor;
  const lines = sel.snippet.split("\n");
  const lastLineLen = lines[lines.length - 1]?.length || 0;
  const base = file.path.split("/").pop() || file.path;
  const loc = endLine > startLine ? `${startLine}-${endLine}` : `${startLine}`;
  return {
    type: "selection" as const,
    filePath: file.path,
    displayName: `${base}:${loc}`,
    selection: {
      start: { line: Math.max(0, startLine - 1), character: 0 },
      end: { line: Math.max(0, endLine - 1), character: lastLineLen },
    },
    text: sel.snippet,
  };
}

interface AskOptions {
  /** The thread's key: one per code selection or finding. */
  key: string;
  title: string; // header title (e.g. "Ask Copilot" / "Elaborate")
  loc: string; // header location text (e.g. "file.md:3 · right")
  context: string; // the code/comment shown in the context block
  contextClass?: string; // extra class on the context block (e.g. "prose")
  placeholder: string; // the box's placeholder before the first question
  initialQuestion?: string; // prefilled (and selected) while the thread is empty
  sendLabel: string; // send button label
  /** A fresh session's prompt: the question with the thread's earlier exchanges. */
  buildPrompt: (question: string, history: AsideTurn[]) => string;
  attachments?: unknown[]; // SDK attachments to send with the prompt
  /**
   * Set both to offer the reviewer-session transport. The client names only the
   * PR — the server looks up the session that produced its review and, if there
   * is one, forks its context for this finding with buildReviewerPrompt() instead of answering
   * buildPrompt() in a fresh session. Naming the PR rather than the
   * session keeps the resume target unforgeable from here.
   */
  prId?: string | number;
  org?: string;
  project?: string;
  repoId?: string;
  buildReviewerPrompt?: (question: string, history: AsideTurn[], holds: boolean) => string;
}

interface Thread extends AskThread {
  /** How to ask: the latest dialog's options for this thread's selection or finding. */
  opts: AskOptions;
  id: string;
  reviewer: string | null;
  settings: Configuration;
  sending?: Choice;
  replyId?: string;
  loading: boolean;
  modelError: string;
  /** Part of an answer quoted for the next question. */
  quote?: string;
}

const threads = new Map<string, Thread>();
/** The open dialog, repainted when its thread changes. */
let view: { thread(): Thread; paint(): void; close(): void } | null = null;

function live(thread: Thread): boolean {
  return threads.get(thread.owner) === thread;
}

function changed(thread: Thread): void {
  if (view && view.thread() === thread) view.paint();
}

function retire(thread: Thread): void {
  if (thread.reviewer && thread.turns.length) void postJSON("/api/btw/end", { owner: thread.reviewer, thread: thread.id })
    .catch((e) => console.warn("Finding chat cleanup:", e));
}

function makeThread(opts: AskOptions): Thread {
  const t: Thread = { ...newAskThread(opts.key), opts, id: crypto.randomUUID(), reviewer: null, settings: snapshot(), loading: opts.prId != null, modelError: "" };
  if (t.loading) {
    const identity = { prId: String(opts.prId), org: opts.org || "", project: opts.project || "", repoId: opts.repoId || "" };
    void getJSON("/api/reviewer-chat/model?" + new URLSearchParams(identity)).then((result) => {
      t.settings = snapshot(result);
      t.reviewer = result.owner || null;
    }).catch((e) => {
      t.modelError = `Couldn't read the reviewer's model: ${e.message}. Choose a model or use Copilot default.`;
    }).finally(() => { t.loading = false; changed(t); });
  }
  return t;
}

/** Ask the thread's next question when none is out, one at a time so each sees the answers before it. */
function pump(thread: Thread): void {
  if (!live(thread)) return;
  const turn = nextSideTurn(thread) as AskTurn | null;
  if (!turn) return;
  turn.state = "asking";
  turn.via = "";
  thread.sending = { model: thread.settings.model, effort: thread.settings.effort };
  const replyId = thread.replyId = crypto.randomUUID();
  changed(thread);
  send(thread, turn, replyId)
    .then(
      (answer) => Object.assign(turn, { state: "done", answer: answer.trim() || "_(empty answer)_" }),
      (e) => Object.assign(turn, { state: e.message === "Response stopped." ? "stopped" : "error", error: (e as Error).message || "Copilot couldn't answer." })
    )
    .finally(() => {
      thread.sending = undefined;
      thread.replyId = undefined;
      changed(thread);
      pump(thread);
    });
}

async function send(thread: Thread, turn: AskTurn, askId: string): Promise<string> {
  const { opts } = thread;
  const history = sideHistory(thread.turns, turn.id);
  const body: Record<string, unknown> = {
    askId,
    replyId: askId,
    prompt: opts.buildPrompt(turn.question, history),
    attachments: opts.attachments ?? [],
    selection: turnChoice(thread.settings, !!thread.reviewer),
  };
  if (opts.prId != null && opts.buildReviewerPrompt) {
    body.prId = opts.prId;
    body.org = opts.org;
    body.project = opts.project;
    body.repoId = opts.repoId;
    body.thread = thread.id;
    body.owner = thread.reviewer;
    const holds = reviewerHolds(thread.turns, turn.id);
    body.reviewerPrompt = opts.buildReviewerPrompt(turn.question, history, holds);
    if (holds) body.initialReviewerPrompt = opts.buildReviewerPrompt(turn.question, history, false);
  }
  // The server picks the transport and reports it back, so the wait budget and
  // wording match the path that actually ran.
  let res: any;
  try {
    res = await postJSON("/api/ask", body);
  } catch (e: any) {
    throw new Error("Failed to send: " + e.message);
  }
  turn.via = res && res.via === "reviewer-session" ? "reviewer-session" : "fresh";
  if (res?.owner) {
    thread.reviewer = res.owner;
    if (!live(thread)) { retire(thread); throw new Error("This chat was started over."); }
  }
  changed(thread);
  const reviewer = turn.via === "reviewer-session";
  const maxPolls = reviewer ? MAX_POLLS_REVIEWER : MAX_POLLS;
  for (let i = 0; i < maxPolls; i++) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    if (!live(thread)) throw new Error("This chat was started over.");
    let result: any;
    try {
      result = await getJSON("/api/ask-result?askId=" + encodeURIComponent(askId));
    } catch {
      continue; // transient; keep polling
    }
    if (result.status === "done") {
      thread.settings.currentModel = result.currentModel || null;
      thread.settings.currentEffort = result.currentEffort || null;
      return String(result.answer || "");
    }
    if (result.status === "error") throw new Error(result.error === "Response stopped." ? result.error : "Copilot couldn't answer: " + (result.error || "unknown error"));
  }
  throw new Error(reviewer ? "The reviewer session didn't respond in time." : "Copilot didn't respond in time.");
}

function turnHtml(t: AskTurn): string {
  const question = `<div class="chat-msg user">${quotedWordsHtml(t.question)}</div>`;
  if (t.state === "stopped") return `${question}<p class="chat-thinking">Response stopped.</p>`;
  if (t.state === "done") return `${question}<div class="chat-msg assistant md"></div>`;
  if (t.state === "error") {
    return `${question}<div class="chat-out err" role="alert"><p>${esc(t.error)}</p><button type="button" class="btn sm" data-ask="retry">Ask again</button></div>`;
  }
  const wait =
    t.state === "queued"
      ? "Waiting for the answer before it…"
      : t.via === "reviewer-session"
        ? "Asking in this finding’s copy of the reviewer chat…"
        : "Asking Copilot…";
  return `${question}<div class="chat-thinking"><span class="spinner"></span> ${wait}</div>`;
}

function fitInput(ta: HTMLTextAreaElement): void {
  ta.style.height = "auto";
  const border = ta.offsetHeight - ta.clientHeight;
  ta.style.height = Math.min(ta.scrollHeight + border, INPUT_MAX_PX) + "px";
}

// The shared Ask/Elaborate chat: the context block, the thread's questions and
// answers, and a box for the next question. The two exported entry points below
// configure it via AskOptions.
function openAsk(opts: AskOptions): void {
  view?.close();
  const make = (): Thread => makeThread(opts);
  let thread = askThread(threads, opts.key, make, retire);
  thread.opts = opts;

  const overlay = el(`<div class="ask-overlay"></div>`);
  const dialog = el(`<div class="ask-dialog ask-chat" role="dialog" aria-modal="true" tabindex="-1"></div>`);
  dialog.setAttribute("aria-label", opts.title);
  dialog.innerHTML =
    `<div class="ask-head">` +
    `<span class="ask-title">${esc(opts.title)}</span>` +
    `<span class="ask-loc">${esc(opts.loc)}</span>` +
    `<button type="button" class="btn ghost sm ask-new" title="Start this chat over">New chat</button>` +
    `<button type="button" class="ask-close" title="Close (Esc)" aria-label="Close">${icon("dismiss")}</button>` +
    `</div>` +
    `<pre class="ask-snippet${opts.contextClass ? " " + opts.contextClass : ""}"><code>${esc(opts.context)}</code></pre>` +
    `<div class="ask-log" role="log" aria-live="polite" tabindex="0"></div>` +
    `<div class="chat-tools"></div><div class="ask-model-status" role="status" hidden></div>` +
    `<form class="ask-form">` +
    `<textarea class="ask-q" rows="2" aria-label="Your question"></textarea>` +
    `<button type="submit" class="btn sm ask-send">${esc(opts.sendLabel)}</button>${stopButton()}` +
    `</form>`;
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  const ta = dialog.querySelector(".ask-q") as HTMLTextAreaElement;
  const newBtn = dialog.querySelector(".ask-new") as HTMLButtonElement;
  const closeBtn = dialog.querySelector(".ask-close") as HTMLButtonElement;
  const log = dialog.querySelector(".ask-log") as HTMLElement;
  const sendBtn = dialog.querySelector<HTMLButtonElement>(".ask-send")!;
  const paintStop = bindReplyStop(dialog.querySelector(".ask-form")!);
  const modelStatus = dialog.querySelector<HTMLElement>(".ask-model-status")!;
  const quote = new QuoteDraft(ta, (text) => {
    thread.quote = text;
  });
  dialog.querySelector(".ask-form")!.before(quote.el);
  quoteReplies({
    log,
    replies: ".chat-msg.assistant.md",
    name: () => (thread.turns.some((t) => t.via === "reviewer-session") ? "the reviewer" : "Copilot"),
    quote: (text) => {
      quote.set(text);
      ta.focus();
    },
  });
  const paintPicker = bindChatPicker(dialog.querySelector(".chat-tools")!, opts.title, () => ({
    ...thread.settings, disabled: thread.loading, busy: !!thread.sending,
    nextTurn: !!thread.sending && (thread.sending.model !== thread.settings.model || thread.sending.effort !== thread.settings.effort),
  }), (choice) => {
    Object.assign(thread.settings, choice);
    thread.modelError = "";
    paint();
  });

  // Repaints only the turns that changed, so answers already shown (and their diagrams) stay put.
  function paint(): void {
    paintPicker();
    if (quote.value !== (thread.quote || "")) quote.set(thread.quote || "");
    sendBtn.disabled = thread.loading;
    sendBtn.textContent = thread.replyId ? "Queue" : opts.sendLabel;
    paintStop(thread.replyId);
    modelStatus.textContent = thread.loading ? "Reading the reviewer’s model…" : thread.modelError;
    modelStatus.hidden = !modelStatus.textContent;
    newBtn.disabled = !thread.turns.length;
    ta.placeholder = thread.turns.length ? FOLLOW_UP_PLACEHOLDER : opts.placeholder;
    const kept = new Set<string>();
    let prev: HTMLElement | null = null;
    let last: HTMLElement | null = null;
    for (const t of thread.turns) {
      const id = String(t.id);
      kept.add(id);
      let node = [...log.children].find((n) => (n as HTMLElement).dataset.turn === id) as HTMLElement | undefined;
      if (!node) {
        node = document.createElement("div");
        node.className = "ask-turn";
        node.dataset.turn = id;
      }
      const sig = askTurnSig(t);
      if (node.dataset.sig !== sig) {
        node.dataset.sig = sig;
        node.innerHTML = turnHtml(t);
        const md = node.querySelector<HTMLElement>(".md");
        if (md) {
          md.innerHTML = renderMarkdown(t.answer);
          void renderMermaid(md);
        }
        last = node;
      }
      const at: Element | null = prev ? prev.nextElementSibling : log.firstElementChild;
      if (at !== node) log.insertBefore(node, at);
      prev = node;
    }
    for (const n of [...log.children]) if (!kept.has((n as HTMLElement).dataset.turn || "")) n.remove();
    // Bring the turn that changed into view from its question, as far as the log scrolls.
    if (last) log.scrollTop = last.offsetTop - 4;
  }

  function close(): void {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    if (view === handle) view = null;
  }
  const handle = { thread: () => thread, paint, close };
  view = handle;

  function onKey(e: KeyboardEvent): void {
    if (e.key !== "Escape") return;
    e.preventDefault(); // consumed: the reading pane must not also close
    close();
  }
  document.addEventListener("keydown", onKey);
  overlay.addEventListener("mousedown", (e) => {
    if (e.target === overlay) close();
  });
  closeBtn.addEventListener("click", close);

  function submit(): void {
    const question = ta.value.trim();
    if (!question || thread.loading) return;
    ta.value = "";
    thread.draft = "";
    fitInput(ta);
    addAskTurn(thread, withQuote(quote.take(), question));
    paint();
    pump(thread);
    ta.focus();
  }

  dialog.querySelector("form")!.addEventListener("submit", (e) => {
    e.preventDefault();
    submit();
  });
  // Enter or Ctrl+Enter sends; Shift+Enter starts a new line.
  ta.addEventListener("keydown", (e) => {
    if (e.isComposing || e.key !== "Enter") return;
    if (e.shiftKey && !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    submit();
  });
  ta.addEventListener("input", () => {
    thread.draft = ta.value;
    fitInput(ta);
  });
  newBtn.addEventListener("click", () => {
    retire(thread);
    threads.delete(opts.key);
    const draft = ta.value;
    thread = askThread(threads, opts.key, make, retire);
    thread.draft = draft;
    paint();
    ta.focus();
  });
  log.addEventListener("click", (e) => {
    const retry = (e.target as HTMLElement).closest<HTMLElement>('[data-ask="retry"]');
    if (!retry) return;
    const id = retry.closest<HTMLElement>(".ask-turn")?.dataset.turn;
    const turn = thread.turns.find((t) => String(t.id) === id);
    if (!turn || turn.state !== "error") return;
    Object.assign(turn, { state: "queued", error: "" });
    paint();
    pump(thread);
    ta.focus();
  });

  const prefill = !thread.draft && !thread.turns.length && !!opts.initialQuestion;
  ta.value = thread.draft || (prefill ? opts.initialQuestion! : "");
  paint();
  fitInput(ta);
  dialog.focus();
  ta.focus();
  if (prefill) ta.select();
  log.scrollTop = log.scrollHeight;
}

// "Ask Copilot about this selection": seeded from a diff text selection, sending
// the snippet as a `selection` attachment.
export function openAskModal(pr: PR, file: FileChange, sel: DiffSelection): void {
  const { side, startLine, endLine } = sel.anchor;
  const loc = endLine > startLine ? `${startLine}–${endLine}` : `${startLine}`;
  const base = file.path.split("/").pop() || file.path;
  openAsk({
    key: `ask:${pr.org}/${pr.project}/${pr.repoId}/${pr.id}/${file.path}/${side}/${startLine}-${endLine}/${textKey(sel.snippet)}`,
    title: "Ask Copilot",
    loc: `${base}:${loc} · ${side}`,
    context: sel.snippet,
    placeholder: "Ask a question about this code… (Enter to send, Shift+Enter for a new line)",
    sendLabel: "Ask Copilot",
    buildPrompt: (q, history) => buildAskPrompt(pr, file, sel, q, history),
    attachments: [buildAskAttachment(file, sel)],
  });
}

// "Elaborate": dive deeper into a staged AI review finding. Seeded with the AI
// comment and a prefilled follow-up so a single send yields a fuller explanation.
export function openElaborateModal(pr: PR, file: FileChange, finding: Finding): void {
  const base = file.path.split("/").pop() || file.path;
  const loc =
    finding.line != null
      ? `${finding.line}${finding.endLine && finding.endLine > finding.line ? "–" + finding.endLine : ""}`
      : base;
  const side = finding.side || "right";
  const technicalExplanation = finding.technicalExplanation || finding.comment;
  const context = (finding.title ? finding.title + "\n\n" : "") + technicalExplanation;
  openAsk({
    key: `elab:${pr.org}/${pr.project}/${pr.repoId}/${pr.id}/${file.path}/${finding.id}`,
    title: "Elaborate",
    loc: `${base}:${loc} · ${side}`,
    context,
    contextClass: "prose",
    placeholder: "Ask a follow-up, or just send for a deeper explanation…",
    initialQuestion:
      "Explain this review comment in more detail — what it means, why it matters, and how to address it.",
    sendLabel: "Ask Copilot",
    prId: pr.id,
    org: pr.org,
    project: pr.project,
    repoId: pr.repoId,
    buildReviewerPrompt: (q, history, holds) => buildReviewerElaboratePrompt(pr, file, finding, q, history, holds),
    buildPrompt: (q, history) => buildElaboratePrompt(pr, file, finding, q, history),
  });
}
