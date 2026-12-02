// Reviewer chat: follow-up conversation with the Copilot session that produced a
// PR's review. The server resumes that session only when the chat is opened,
// because resuming replays its history.
import { getJSON, postJSON } from "./api.js";
import { el } from "./dom.js";
import { esc } from "./util.js";
import { renderMarkdown } from "./markdown.js";
import { renderMermaid } from "./mermaid.js";
import { toast } from "./toast.js";
import { asideQuestion, ASIDES_KEPT, chatFingerprint, chatItems, type ChatAside, type ChatItem, type ReviewerChat } from "./reviewerChatModel.js";
import type { PR } from "./types.js";

const POLL_MS = 1500;

function prIdentity(pr: PR) {
  return { prId: String(pr.id), org: pr.org, project: pr.project, repoId: pr.repoId };
}

function itemElement(item: ChatItem): HTMLElement {
  if (item.kind === "task") return el(`<div class="rev-chat-task">${esc(item.text)}</div>`);
  if (item.kind === "thinking") {
    return el('<div class="rev-chat-msg assistant thinking"><span class="spinner"></span> Thinking…</div>');
  }
  if (item.kind === "user") {
    const node = el('<div class="rev-chat-msg user"></div>');
    node.textContent = item.text;
    return node;
  }
  // A /btw side question and its answer, styled like command output in the Lead's and workers' chats.
  if (item.kind === "aside") {
    const head = `<div class="chat-out-cmd">${esc(`/btw ${item.question}`)}</div>`;
    if (item.error) return el(`<div class="chat-out err rev-chat-aside">${head}<p>${esc(item.error)}</p></div>`);
    if (!item.answer) return el(`<div class="chat-out rev-chat-aside">${head}<p class="rev-chat-aside-wait"><span class="spinner"></span> Answering…</p></div>`);
    const node = el(`<div class="chat-out rev-chat-aside">${head}<div class="md"></div></div>`);
    (node.querySelector(".md") as HTMLElement).innerHTML = renderMarkdown(item.answer);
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
       <div class="rev-chat-log" role="log" aria-live="polite"></div>
       <div class="rev-chat-status" role="status"></div>
       <form class="rev-chat-form">
         <textarea class="rev-chat-input" rows="2" aria-label="Message the reviewer"
           placeholder="Ask a follow-up, or /btw for a side question the reviewer won't see… (Enter to send, Shift+Enter for a new line)"></textarea>
         <button class="btn sm rev-chat-send" type="submit">Send</button>
       </form>
     </details>`
  ) as HTMLDetailsElement;
  section.dataset.session = sessionId;
  const log = section.querySelector(".rev-chat-log") as HTMLElement;
  const status = section.querySelector(".rev-chat-status") as HTMLElement;
  const form = section.querySelector(".rev-chat-form") as HTMLFormElement;
  const input = section.querySelector(".rev-chat-input") as HTMLTextAreaElement;
  const send = section.querySelector(".rev-chat-send") as HTMLButtonElement;

  let loaded = false;
  let pending = false;
  let sentText = "";
  let fingerprint = "";
  let findingCount: number | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let lastChat: ReviewerChat | null = null;
  let asides: ChatAside[] = [];
  let asideSeq = 0;

  function setStatus(text: string, error = false): void {
    status.textContent = text;
    status.classList.toggle("err", error);
  }

  function setBusy(busy: boolean): void {
    pending = busy;
    send.disabled = busy;
    send.textContent = busy ? "Waiting…" : "Send";
  }

  function render(chat: ReviewerChat, toBottom = false): void {
    lastChat = chat;
    const next = chatFingerprint(chat, sentText, asides);
    if (next === fingerprint) return;
    fingerprint = next;
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.replaceChildren(...chatItems(chat, sentText, asides).map(itemElement));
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
    let chat: ReviewerChat;
    try {
      chat = await getJSON("/api/reviewer-chat?" + new URLSearchParams(prIdentity(pr)).toString());
    } catch (e) {
      setStatus("Could not open the reviewer session: " + (e as Error).message, true);
      setBusy(false);
      return;
    }
    loaded = true;
    render(chat);
    trackFindings(chat);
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

  /**
   * "/btw question": a side question answered from the reviewer's conversation. It can run while
   * the reviewer is replying, and it stays on this page only: the reviewer never sees it.
   */
  async function ask(question: string): Promise<void> {
    if (!question) return setStatus("/btw needs a question.", true);
    if (!lastChat) return setStatus("Wait for the reviewer session to open.", true);
    const id = ++asideSeq;
    asides = [...asides, { id, question, after: lastChat.messages.length, answer: "", error: "" }].slice(-ASIDES_KEPT);
    input.value = "";
    setStatus("");
    render(lastChat, true);
    let done: Pick<ChatAside, "answer" | "error">;
    try {
      const res: { answer?: string } = await postJSON("/api/reviewer-chat/btw", { ...prIdentity(pr), question });
      done = { answer: res.answer?.trim() || "No answer.", error: "" };
    } catch (e) {
      done = { answer: "", error: (e as Error).message || "Could not answer." };
    }
    asides = asides.map((a) => (a.id === id ? { ...a, ...done } : a));
    if (lastChat) render(lastChat);
  }

  async function submit(): Promise<void> {
    const text = input.value.trim();
    if (!text) return;
    const question = asideQuestion(text);
    if (question !== null) return ask(question);
    if (pending) return;
    setBusy(true);
    setStatus("");
    try {
      await postJSON("/api/reviewer-chat", { ...prIdentity(pr), text });
    } catch (e) {
      setBusy(false);
      setStatus("Could not send: " + (e as Error).message, true);
      return;
    }
    sentText = text;
    input.value = "";
    void load();
  }

  section.addEventListener("toggle", () => {
    if (!section.open || loaded) return;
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
