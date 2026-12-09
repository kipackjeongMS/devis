// Reviewer chat: follow-up conversation with the Copilot session that produced a
// PR's review. The server resumes that session only when the chat is opened,
// because resuming replays its history.
import { getJSON, postJSON } from "./api.js";
import { stopButton } from "./chatPane.js";
import { bindReplyStop } from "./replyStop.js";
import { el } from "./dom.js";
import { esc } from "./util.js";
import { renderMarkdown } from "./markdown.js";
import { renderMermaid } from "./mermaid.js";
import { toast } from "./toast.js";
import { chatFingerprint, chatItems, type ChatItem, type ReviewerChat } from "./reviewerChatModel.js";
import { stepsHtml, wireSteps } from "./chatSteps.js";
import { SideChat } from "./sideChat.js";
import { asideQuestion } from "./sideChatModel.js";
import { bindChatPicker, snapshot, type Choice, type Configuration } from "./chatPicker.js";
import { quotedWordsHtml, withQuote } from "./chatQuote.js";
import { QuoteDraft, quoteReplies } from "./chatQuoteUi.js";
import type { PR } from "./types.js";

const POLL_MS = 1500;

function prIdentity(pr: PR) {
  return { prId: String(pr.id), org: pr.org, project: pr.project, repoId: pr.repoId };
}

function itemElement(item: ChatItem): HTMLElement {
  if (item.kind === "task") return el(`<div class="rev-chat-task">${esc(item.text)}</div>`);
  if (item.kind === "steps") return el(stepsHtml(item.steps, { key: `m:${item.id}`, live: item.live }));
  if (item.kind === "thinking") {
    return el('<div class="rev-chat-msg assistant thinking"><span class="spinner"></span> Thinking…</div>');
  }
  if (item.kind === "user") {
    const node = el('<div class="rev-chat-msg user"></div>');
    node.innerHTML = quotedWordsHtml(item.text);
    return node;
  }
  const node = el(`<div class="rev-chat-msg assistant md${item.streaming ? " streaming" : ""}"></div>`);
  node.innerHTML = renderMarkdown(item.text);
  return node;
}

/**
 * `sessionId` tags the section so a review refresh can keep it open.
 * `onReviewChanged` runs when the reviewer stages more findings from the chat.
 */
export function reviewerChatSection(pr: PR, sessionId: string, onReviewChanged?: () => void): HTMLElement {
  const section = el(
    `<details class="rev-chat">
       <summary>
         <span class="rev-chat-title">Chat with the reviewer</span>
         <span class="rev-chat-hint">Ask follow-ups, or have the reviewer add findings to this review</span>
       </summary>
       <div class="rev-chat-view">
         <div class="rev-chat-log" role="log" aria-live="polite"></div>
         <div class="rev-chat-status" role="status"></div>
       </div>
       <div class="chat-tools rev-chat-picker"></div>
       <form class="rev-chat-form">
         <textarea class="rev-chat-input" rows="2" aria-label="Message the reviewer"
           placeholder="Ask a follow-up, or /btw for a side chat the reviewer won't see… (Enter to send, Shift+Enter for a new line)"></textarea>
         <button class="btn sm rev-chat-send" type="submit">Send</button>
         ${stopButton()}
       </form>
     </details>`
  ) as HTMLDetailsElement;
  section.dataset.session = sessionId;
  const log = section.querySelector(".rev-chat-log") as HTMLElement;
  wireSteps(log);
  const status = section.querySelector(".rev-chat-status") as HTMLElement;
  const form = section.querySelector(".rev-chat-form") as HTMLFormElement;
  const paintStop = bindReplyStop(form);
  const input = section.querySelector(".rev-chat-input") as HTMLTextAreaElement;
  const send = section.querySelector(".rev-chat-send") as HTMLButtonElement;
  const quote = new QuoteDraft(input);
  form.before(quote.el);
  quoteReplies({
    log,
    replies: ".rev-chat-msg.assistant.md:not(.streaming)",
    name: () => "the reviewer",
    enabled: () => loaded,
    quote: (text) => {
      quote.set(text);
      input.focus();
    },
  });
  let settings = snapshot();
  let switching = false;
  let revision = 0;
  const paintPicker = bindChatPicker(section.querySelector(".rev-chat-picker")!, "The reviewer",
    () => ({ ...settings, busy: pending, disabled: !loaded, switching }), (choice) => void choose(choice));
  // "/btw": side questions about the reviewer's conversation, in a panel over it. The reviewer
  // never sees them, and they can be asked while it replies.
  const side = new SideChat(section.querySelector(".rev-chat-view") as HTMLElement, () => input);
  side.show({
    key: `pr:${pr.org}/${pr.project}/${pr.repoId}/${pr.id}`,
    owner: sessionId,
    name: "The reviewer",
    configuration: () => settings,
    ask: (question, history, thread, selection, images, replyId) =>
      postJSON("/api/reviewer-chat/btw", { ...prIdentity(pr), question, history, thread, selection, replyId, owner: sessionId, ...(images.length ? { images } : {}) }, { timeoutMs: 0 }),
  });

  let loaded = false;
  let pending = false;
  let replyId: string | undefined;
  let sentText = "";
  let fingerprint = "";
  let findingCount: number | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;

  function setStatus(text: string, error = false): void {
    status.textContent = text;
    status.classList.toggle("err", error);
  }

  function setBusy(busy: boolean): void {
    pending = busy;
    send.disabled = busy || switching || !loaded;
    send.hidden = busy && !!replyId;
    paintStop(busy ? replyId : undefined);
    paintPicker();
  }

  async function choose(selection: Choice): Promise<void> {
    switching = true;
    revision++;
    setBusy(pending);
    try {
      const response: Configuration & { deferred: boolean } = await postJSON("/api/reviewer-chat/model", { ...prIdentity(pr), owner: sessionId, selection });
      settings = snapshot(response);
      if (response.deferred) toast("The reviewer switches when this answer ends.", "ok");
      else if (!selection.model && response.currentModel) toast(`This conversation stays on ${response.currentModel}. New sessions use the Copilot default.`, "ok");
    } catch (e) {
      toast(`Could not change the reviewer's model: ${(e as Error).message}`, "err");
    } finally {
      switching = false;
      revision++;
      setBusy(pending);
    }
  }

  function render(chat: ReviewerChat, toBottom = false): void {
    const next = chatFingerprint(chat, sentText);
    if (next === fingerprint) return;
    fingerprint = next;
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.replaceChildren(...chatItems(chat, sentText).map(itemElement));
    if (!chat.pending) void renderMermaid(log);
    if (toBottom || nearBottom || chat.pending) log.scrollTop = log.scrollHeight;
  }

  // The first load sets the baseline; growth after that means the reviewer
  // staged findings with its add_review_findings tool.
  function trackFindings(chat: ReviewerChat): void {
    if (typeof chat.findingCount !== "number") return;
    const added = findingCount === null ? 0 : chat.findingCount - findingCount;
    findingCount = chat.findingCount;
    if (added <= 0) return;
    toast(`The reviewer added ${added} finding${added === 1 ? "" : "s"} to this review.`, "ok");
    onReviewChanged?.();
  }

  async function load(): Promise<void> {
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = null;
    if (!section.isConnected) return;
    const whenRead = revision;
    let chat: ReviewerChat;
    try {
      chat = await getJSON("/api/reviewer-chat?" + new URLSearchParams(prIdentity(pr)).toString());
    } catch (e) {
      setStatus("Could not open the reviewer session: " + (e as Error).message, true);
      setBusy(false);
      return;
    }
    loaded = true;
    if (!switching && revision === whenRead && chat.configuration) settings = snapshot(chat.configuration);
    render(chat);
    trackFindings(chat);
    replyId = chat.replyId;
    if (chat.pending) {
      setBusy(true);
      setStatus("");
      pollTimer = setTimeout(() => void load(), POLL_MS);
      return;
    }
    sentText = "";
    setBusy(false);
    setStatus(chat.error ? "The reviewer did not reply: " + chat.error : "", !!chat.error);
  }

  async function submit(): Promise<void> {
    const text = input.value.trim();
    if (!text || !loaded || switching) return;
    const question = asideQuestion(text);
    if (question !== null) {
      input.value = "";
      // A quoted passage goes with the side question.
      return side.ask(question ? withQuote(quote.take(), question) : question);
    }
    if (pending) return;
    const quoted = quote.value;
    const message = withQuote(quoted, text);
    const draft = input.value;
    replyId = crypto.randomUUID();
    setBusy(true);
    setStatus("");
    try {
      await postJSON("/api/reviewer-chat", { ...prIdentity(pr), text: message, replyId });
    } catch (e) {
      setBusy(false);
      setStatus("Could not send: " + (e as Error).message, true);
      return;
    }
    if (quote.value === quoted) quote.set("");
    sentText = message;
    if (input.value === draft) input.value = "";
    void load();
  }

  section.addEventListener("toggle", () => {
    if (!section.open || loaded) return;
    setBusy(false);
    setStatus("Opening the reviewer session…");
    void load();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void submit();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void submit();
    }
  });
  return section;
}
