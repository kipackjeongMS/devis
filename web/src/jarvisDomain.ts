// A domain: on the left, tabs for its status timeline, its details and its
// Artifacts (note.md, recap.md and any other notes); on the right, a chat with
// its workers. It opens in the Workspace drawer, or as a modal over the page.
// On a narrow surface the two sides take turns behind a Domain / Workers switch.
// The chat runs the Copilot CLI's slash commands and the user's skills behind
// "/". Today's polling keeps it live; it re-renders only the regions whose data
// changed, so typing and focus survive every poll.

import { getJSON, postJSON } from "./api.js";
import { esc } from "./util.js";
import { workerName } from "./workerName.js";
import { icon, type IconName } from "./icons.js";
import { closeIdePicker, idePickerHtml } from "./idePicker.js";
import { renderMarkdown } from "./markdown.js";
import { copyReview, reviewPreviewHtml } from "./reviewPreview.js";
import { patchHtml } from "./patch.js";
import {
  autoSize,
  chatLogSig,
  chatPaneHtml,
  chatPaneRefs,
  composerKey,
  emptyHtml,
  errorOutHtml,
  modelPickerHtml,
  mutedHtml,
  paintChatLog,
  setComposer,
  setHint,
  type ChatLogSpec,
  type ChatPane,
} from "./chatPane.js";
import { slashPopupHtml, slashPopupLabel, type SlashPopup } from "./chatSlash.js";
import { loadModelCatalog, modelCatalog } from "./modelCatalog.js";
import { approvalLabel, approvalLevel, effortLabel, nextChoice, type ApprovalLevel, type PickerState } from "./modelChoice.js";
import { toast } from "./toast.js";
import { openActionDialog } from "./prActions.js";
import { onArtifactsChanged, openArtifactsWindow } from "./artifactsWindow.js";
import {
  RECAP_NAME,
  WORKER_LABEL,
  WORKER_TONE,
  activityLine,
  agoPhrase,
  artifactRole,
  formatBytes,
  isImageName,
  mergeStatuses,
  newArtifactText,
  nextArtifactName,
  recapLine,
  shipToastText,
  statusDays,
  domainMeta,
  withLive,
  workerState,
  type Artifact,
  type ArtifactInfo,
  type LiveRead,
  type StatusUpdate,
  type DomainPr,
  type TodayDomain,
  type TodayWorker,
  type WorkerLive,
  type WorkerRequest,
} from "./jarvisModel.js";
import {
  NOTES_KEPT,
  chatItems,
  composerIntent,
  matchCommands,
  noteFromOutcome,
  noteTurn,
  pendingShown,
  resolveCommand,
  settleSeen,
  slashQuery,
  withTurn,
  type ChatCommand,
  type ChatMessage,
  type ChatNote,
  type CommandOutcome,
  type SeenMessage,
} from "./domainChatModel.js";
import { createValidationPanel, type ValidationPanel } from "./domainValidation.js";
import { SideChat, pruneSideChats, type SideChatTarget } from "./sideChat.js";
import { asideQuestion } from "./sideChatModel.js";
import { withQuote } from "./chatQuote.js";
import { QuoteDraft, quoteReplies } from "./chatQuoteUi.js";
import { createPrCommentsPanel, type PrCommentsPanel } from "./domainPrComments.js";
import { attachSplitter } from "./splitter.js";
import { storedItem } from "./renamedStorage.js";
import { ImageDraft, paintTray, trayNote, uploadWith, wireImages, type ChatImage } from "./chatImages.js";

/** The narrowest the domain panel (with its tab strip) and the chat get when the border between them is dragged. */
const SPLIT_MIN_LEFT = 384;
const SPLIT_MIN_CHAT = 380;

export interface DomainModalHost {
  /** The domain as of Today's latest poll. */
  domain(id: string): TodayDomain | undefined;
  /** When Today's latest poll was asked for: a live read of a worker asked for later is fresher. */
  todayAt(): number;
  /** Reload Today now; the modal repaints from it. */
  refresh(): Promise<void>;
  startWorker(domain: TodayDomain): void;
  deleteDomain(domain: TodayDomain): void;
  /** Close the domain and open the PR in the app's own PR view. */
  openPr(ref: { org: string; project: string; repoId: string; prId: number }): Promise<void>;
  /** Close the domain when it's mounted in the host's own surface (the Workspace drawer); the host then calls closeDomainModal. */
  close?(): void;
}

const svg = (name: IconName): string => icon(name);

/** A worker's open question or approval, for Needs you and the modal's chat. */
export function requestCardHtml(label: string, r: WorkerRequest, draft: string): string {
  if (r.kind === "repos") return reposCardHtml(workerName(label), r);
  if (r.kind === "ship") return shipCardHtml(workerName(label), r, draft);
  if (r.kind === "draft" && r.review?.kind === "teams") {
    const disabled = r.sending ? " disabled" : "";
    return `<div class="ask-card" data-key="r:${esc(r.id)}" data-request="${esc(r.id)}">
      ${r.side ? `<p class="ask-card-note">Side chat</p>` : ""}
      ${reviewPreviewHtml(r.review)}
      <div class="ask-card-actions draft-actions">
        <button type="button" class="btn sm accent" data-draft-action="send"${disabled}>${r.sending ? "Sending…" : `Send to ${esc(r.review.recipient)}`}</button>
        <button type="button" class="btn sm" data-draft-action="revise"${disabled}>Revise draft</button>
        <button type="button" class="btn sm ghost" data-draft-action="manual"${disabled}>I’ll send it myself</button>
      </div></div>`;
  }
  if (r.kind === "permission") {
    return `
      <div class="ask-card" data-key="r:${esc(r.id)}" data-request="${esc(r.id)}">
        <p class="ask-card-title">${svg("warning")}<span>${esc(r.title)}</span></p>
        ${r.detail ? `<pre class="ask-card-detail">${esc(r.detail)}</pre>` : ""}
        <div class="ask-card-actions">
          <button type="button" class="btn sm accent" data-decide="allow">Allow</button>
          <button type="button" class="btn sm" data-decide="always" title="Allow this and every later request from ${esc(label)}">Allow all for ${esc(workerName(label))}</button>
          <button type="button" class="btn sm ghost" data-decide="deny">Deny</button>
        </div>
      </div>`;
  }
  return `
    <div class="ask-card question" data-key="r:${esc(r.id)}" data-request="${esc(r.id)}">
      <div class="ask-card-q md">${renderMarkdown(r.title)}</div>
      ${r.review ? reviewPreviewHtml(r.review) : ""}
      ${r.choices.length ? `<div class="ask-card-choices">${r.choices.map((c) => `<button type="button" class="chip-btn${c.length > 48 || c.includes("\n") ? " long-choice" : ""}" data-choice="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}
      ${
        r.allowFreeform
          ? `<form class="worker-msg" data-form="answer">
               <textarea rows="1" data-draft="ans:${esc(r.id)}" placeholder="Answer ${esc(workerName(label))}… (Enter to send)" aria-label="Answer ${esc(workerName(label))}">
${esc(draft)}</textarea>
               <button type="submit" class="btn sm accent">${svg("reply")}<span>Send</span></button>
             </form>`
          : ""
      }
    </div>`;
}

export async function submitDraftDecision(button: HTMLElement, sessionId: string): Promise<string> {
  const requestId = button.closest<HTMLElement>("[data-request]")?.dataset.request;
  const { outcome } = await postJSON("/api/jarvis/workers/draft", { sessionId, requestId, decision: button.dataset.draftAction });
  if (typeof outcome !== "string") throw new Error("The decision could not be confirmed. Check the conversation before trying again.");
  return outcome;
}

/**
 * The worker proposes repositories; the user checks the ones it gets worktrees of.
 * The checkboxes are pinned by data-v, so a poll's repaint keeps what the user checked.
 */
function reposCardHtml(label: string, r: WorkerRequest): string {
  const picked = new Set((r.selected || []).map((s) => s.toLowerCase()));
  const choices = [...r.choices].sort((a, b) => Number(picked.has(b.toLowerCase())) - Number(picked.has(a.toLowerCase())) || a.localeCompare(b));
  const rows = choices
    .map((c) => {
      const parts = c.split("/");
      const name = parts.pop() || c;
      return `<label class="repo-pick"><input type="checkbox" value="${esc(c)}"${picked.has(c.toLowerCase()) ? " checked" : ""}>
        <span class="repo-pick-name">${esc(name)}</span><span class="repo-pick-where">${esc(parts.join(" / "))}</span></label>`;
    })
    .join("");
  return `
    <div class="ask-card repos" data-key="r:${esc(r.id)}" data-request="${esc(r.id)}">
      <p class="ask-card-title">${svg("folder")}<span>${esc(label)} proposes these repositories</span></p>
      <div class="ask-card-q md">${renderMarkdown(r.title)}</div>
      ${r.detail ? `<p class="ask-card-note">${esc(r.detail)}</p>` : ""}
      <div class="ask-card-repos" data-v="${esc(r.id)}">${rows}</div>
      <p class="ask-card-note">Each one you keep gets a git worktree in ${esc(label)}'s folder, on its own branch off the repo's default branch.</p>
      <div class="ask-card-actions">
        <button type="button" class="btn sm accent" data-repos="confirm">Make worktrees</button>
        <button type="button" class="btn sm ghost" data-repos="none" title="Give ${esc(label)} no repositories">None</button>
      </div>
    </div>`;
}

/** The repositories checked in a repos card, or none for its None button. */
export function reposFromCard(button: HTMLElement): string[] | null {
  const card = button.closest<HTMLElement>("[data-request]");
  if (!card) return null;
  if (button.dataset.repos === "none") return [];
  return [...card.querySelectorAll<HTMLInputElement>('.ask-card-repos input[type="checkbox"]:checked')].map((i) => i.value);
}

const shipTime = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};

/** The +/− of a changed file; a binary file has neither. */
export function shipFileHtml(f: { path: string; added: number | null; removed: number | null; sensitive: boolean }): string {
  const counts = f.added === null ? `<span class="ship-bin">binary</span>` : `<span class="ship-add">+${f.added}</span><span class="ship-del">−${f.removed ?? 0}</span>`;
  return `<li class="ship-file${f.sensitive ? " sensitive" : ""}"${f.sensitive ? ' title="Sensitive: how Devis deploys, approves tools or stays alive"' : ""}>
    <code class="ship-path">${esc(f.path)}</code>${counts}</li>`;
}

/**
 * A worker on a Devis domain asks to ship its change to Devis itself. The whole card is pinned by
 * data-v (the request never changes), so a poll keeps the tick, the open Send back and its note.
 */
function shipCardHtml(label: string, r: WorkerRequest, draft: string): string {
  const s = r.ship;
  const files = s?.files || [];
  const sensitive = s?.sensitive || [];
  const checks = s?.checks;
  const sorted = [...files].sort((a, b) => Number(b.sensitive) - Number(a.sensitive) || a.path.localeCompare(b.path));
  const checksLine = checks
    ? `<li class="ship-check ok">${svg("check")}<span>Both TypeScript builds, ${checks.passed} of ${checks.total} harnesses</span><span class="ship-muted">${esc(shipTime(checks.ms))}</span></li>
       ${
         checks.preexisting.length
           ? `<li class="ship-check warn">${svg("warning")}<span>${esc(checks.preexisting.join(", "))}</span><span class="ship-muted">fail on master too, not blocking</span></li>`
           : ""
       }`
    : "";
  const ack = sensitive.length
    ? `<label class="ship-ack"><input type="checkbox" data-ship-ack>
         <span>This touches how Devis deploys, approves tools, or keeps the service alive. A mistake here can stop the next update. I read the diff for ${sensitive.length === 1 ? "this file" : "these files"}.</span></label>`
    : "";
  return `
    <div class="ask-card ship" data-key="r:${esc(r.id)}" data-request="${esc(r.id)}" data-v="${esc(r.id)}">
      <p class="ask-card-title"><span class="ship-chip">${svg("sparkle")}Devis</span><span>Ship “${esc(r.title)}”?</span></p>
      ${s ? `<p class="ship-branch">${svg("branch")}<code>${esc(s.branch)}</code><span aria-hidden="true">→</span><code>master</code></p>` : ""}
      ${s?.behind ? `<p class="ask-card-note">Master moved since ${esc(label)} started. The change is rebased and checked again when it ships.</p>` : ""}
      ${r.detail ? `<div class="ship-summary md">${renderMarkdown(r.detail)}</div>` : ""}
      ${checksLine ? `<ul class="ship-checks">${checksLine}</ul>` : ""}
      ${files.length ? `<ul class="ship-files" aria-label="Changed files">${sorted.map(shipFileHtml).join("")}</ul>` : ""}
      ${ack}
      <div class="ask-card-actions">
        <button type="button" class="btn sm accent ship-go" data-ship="idle" title="Ships once the workers' turns and reviews in flight are done">${svg("up")}<span>Ship when the workers are done</span></button>
        <button type="button" class="btn sm ship-go" data-ship="now" title="Stops the workers' turns and ships; they carry on from their next message">Ship now</button>
        <button type="button" class="btn sm ghost" data-ship="view">${svg("diff")}<span>View changes</span></button>
      </div>
      <details class="ship-back">
        <summary>Send back…</summary>
        <div class="ship-back-body">
          <textarea rows="2" data-draft="ans:${esc(r.id)}" placeholder="What should ${esc(label)} change?" aria-label="Note for ${esc(label)}">
${esc(draft)}</textarea>
          <button type="button" class="btn sm" data-ship="back">${svg("reply")}<span>Send back</span></button>
        </div>
      </details>
    </div>`;
}

/** What a ship card's button asks for, or null (with a toast) when a sensitive change isn't ticked. */
export function shipFromCard(button: HTMLElement): { decision: "idle" | "now" | "back"; note: string; ack: boolean } | null {
  const card = button.closest<HTMLElement>("[data-request]");
  const decision = button.dataset.ship;
  if (!card || (decision !== "idle" && decision !== "now" && decision !== "back")) return null;
  const tick = card.querySelector<HTMLInputElement>("input[data-ship-ack]");
  const ack = !tick || tick.checked;
  if (decision !== "back" && !ack) {
    toast("Tick that you read the diff of the sensitive files first.", "err");
    tick?.focus();
    return null;
  }
  const note = card.querySelector<HTMLTextAreaElement>(".ship-back textarea")?.value.trim() || "";
  return { decision, note, ack };
}

/** Say in a remove dialog what its worktrees hold that isn't committed or pushed yet. */
export async function warnUnsaved(dialog: HTMLElement, query: string): Promise<void> {
  const note = dialog.querySelector<HTMLElement>(".jt-changes");
  if (!note) return;
  try {
    const res: { changes: Array<{ repo: string; path: string; uncommitted: number; unpushed: number }> } = await getJSON(
      `/api/jarvis/domains/changes?${query}`
    );
    if (!res.changes.length || !dialog.isConnected) return;
    const lines = res.changes.map((c) => {
      const parts = [
        c.uncommitted ? `${c.uncommitted} uncommitted ${c.uncommitted === 1 ? "change" : "changes"}` : "",
        c.unpushed ? `${c.unpushed} unpushed ${c.unpushed === 1 ? "commit" : "commits"}` : "",
      ].filter(Boolean);
      return `<li><code>${esc(c.path)}</code>: ${esc(parts.join(" and "))}</li>`;
    });
    note.innerHTML = `<span class="jt-changes-head">${svg("warning")}<span>Deleting these loses work:</span></span><ul>${lines.join("")}</ul>`;
    note.hidden = false;
  } catch {
    /* the dialog's own text still says what goes */
  }
}

// ---- state that outlives one opening ------------------------------------------------

const notesBySession = new Map<string, ChatNote[]>();
const draftsBySession = new Map<string, string>();
/** Passages quoted from a worker's replies for its next message, per worker, like the text drafts. */
const quotesBySession = new Map<string, string>();
const runsBySession = new Map<string, string>();
/** Images waiting to go with the next message, per worker, like the text drafts. */
const imageDrafts = new Map<string, ImageDraft>();
const uploadImage = uploadWith((path, body) => postJSON(path, body));

/** The worker's tray of images, made the first time the user adds one. It repaints while its worker is shown. */
function draftFor(sessionId: string): ImageDraft {
  let draft = imageDrafts.get(sessionId);
  if (!draft) {
    const made = new ImageDraft(uploadImage, () => {
      const m = modal;
      if (!m || m.sessionId !== sessionId) return;
      paintTray(m.pane.tray, made, patchHtml);
      renderHint(currentWorker());
    });
    draft = made;
    imageDrafts.set(sessionId, made);
  }
  return draft;
}

/** The chip changed: keep its passage for the shown worker. */
function keepQuote(quote: string): void {
  const id = modal?.sessionId;
  if (!id) return;
  if (quote) quotesBySession.set(id, quote);
  else quotesBySession.delete(id);
}
const answerDrafts = new Map<string, string>();
const selectedByDomain = new Map<string, string>();
const leftTabByDomain = new Map<string, LeftTab>();
let noteSeq = 0;

/** Forget chat notes, drafts and tab choices for workers, questions and domains that left Today. */
export function pruneDomainModalState(domainIds: Set<string>, sessionIds: Set<string>, requestIds: Set<string>): void {
  for (const id of [...notesBySession.keys()]) if (!sessionIds.has(id)) notesBySession.delete(id);
  for (const id of [...draftsBySession.keys()]) if (!sessionIds.has(id)) draftsBySession.delete(id);
  for (const id of [...quotesBySession.keys()]) if (!sessionIds.has(id)) quotesBySession.delete(id);
  for (const id of runsBySession.keys()) if (!sessionIds.has(id)) runsBySession.delete(id);
  for (const [id, draft] of [...imageDrafts]) {
    if (sessionIds.has(id)) continue;
    draft.release(draft.items);
    imageDrafts.delete(id);
  }
  for (const key of [...answerDrafts.keys()]) if (!requestIds.has(key.replace(/^ans:/, ""))) answerDrafts.delete(key);
  for (const id of [...selectedByDomain.keys()]) if (!domainIds.has(id)) selectedByDomain.delete(id);
  for (const id of [...leftTabByDomain.keys()]) if (!domainIds.has(id)) leftTabByDomain.delete(id);
  pruneSideChats((key) => !key.startsWith(WORKER_SIDE) || sessionIds.has(key.slice(WORKER_SIDE.length)));
}

/** Side chat threads for workers are keyed by this plus the session id. */
const WORKER_SIDE = "worker:";

export type LeftTab = "status" | "prs" | "validation" | "artifacts";
const LEFT_TABS: readonly LeftTab[] = ["status", "prs", "validation", "artifacts"];
const LEFT_TAB_NAMES: Record<LeftTab, string> = { status: "Details", prs: "Pull requests", validation: "Validation", artifacts: "Artifacts" };

/** The left panel folded away to its tab strip (Ctrl+B, or clicking the open tab): one setting for every domain, kept across restarts. */
const FOLD_KEY = "adoPrOps.domainLeftFolded";
let leftFolded = ((): boolean => {
  try {
    return storedItem(FOLD_KEY) === "1";
  } catch {
    return false;
  }
})();

/** A tab asked for by name. The old Azure DevOps and PR feedback tabs are now Pull requests. */
function leftTabOf(tab: string | undefined): LeftTab | undefined {
  if (tab === "devops" || tab === "comments") return "prs";
  return LEFT_TABS.find((t) => t === tab);
}

interface Devops {
  /** The domain's PRs as last read; Today's copy until the first read. */
  prs: DomainPr[] | null;
  syncing: boolean;
  syncedAt: string | null;
  error: string;
  token: number;
  /** When it was last read, and what Today said about the PRs then. */
  loadedAt: number;
  todaySig: string;
  showFinished: boolean;
}

interface Timeline {
  /** The domain's updates over its life, newest first, as far back as loaded. */
  items: StatusUpdate[] | null;
  hasMore: boolean;
  /** Older pages were read; from then on they decide whether more remain. */
  pagedBack: boolean;
  error: string;
  sig: string;
  token: number;
}

interface Arts {
  list: ArtifactInfo[] | null;
  dir: string;
  error: string;
  /** What the list was last read for; a change reads it again. */
  sig: string;
  token: number;
  /** "new" keeps the new-note form as typed: polls don't repaint it. Files open in the domain's Artifacts window. */
  mode: "view" | "new";
}

interface Log {
  messages: ChatMessage[];
  loading: boolean;
  error: string;
  /** The worker's busy/state/updatedAt when this copy was read. */
  sig: string;
  token: number;
}

interface Commands {
  list: ChatCommand[] | null;
  loading: Promise<void> | null;
  error: string;
}

type Popup = SlashPopup;

interface Modal {
  domainId: string;
  host: DomainModalHost;
  /** The overlay over the page, or the holder inside the host's surface when mounted there. */
  overlay: HTMLElement;
  /** Mounted inside the host's surface: no overlay, focus trap or page-wide keys; the host closes it. */
  embedded: boolean;
  dialog: HTMLElement;
  head: HTMLElement;
  ltabs: HTMLElement;
  panels: Record<LeftTab, HTMLElement>;
  leftTab: LeftTab;
  validation: ValidationPanel | null;
  prComments: PrCommentsPanel | null;
  statusList: HTMLElement;
  statusInput: HTMLInputElement;
  timeline: Timeline;
  /** The domain's facts atop Status: work item, service, folder, worktrees, description. */
  facts: HTMLElement;
  dvCount: HTMLElement;
  dvLink: HTMLFormElement;
  dvLinkInput: HTMLInputElement;
  devops: Devops;
  artsEl: HTMLElement;
  arts: Arts;
  tabs: HTMLElement;
  /** The shared chat pane; the fields below are its parts. */
  pane: ChatPane;
  chatHead: HTMLElement;
  log: HTMLElement;
  requests: HTMLElement;
  form: HTMLFormElement;
  input: HTMLTextAreaElement;
  send: HTMLButtonElement;
  hint: HTMLElement;
  popupEl: HTMLElement;
  /** Screen-reader line for the highlighted "/" item. */
  sr: HTMLElement;
  sessionId: string | null;
  workerIds: string[];
  logs: Map<string, Log>;
  commands: Map<string, Commands>;
  /** A message the user sent, until the conversation has it; `accepted` once the app has it. */
  pending: Map<string, { text: string; at: number; accepted: boolean; images?: ChatImage[] }>;
  /** The shown worker's latest live read, and the worker being followed (read every LIVE_MS). */
  live: LiveRead | null;
  liveFor: string | null;
  liveTimer: number;
  liveToken: number;
  /** Per worker: the turn's messages read live that its transcript doesn't have yet. */
  seen: Map<string, SeenMessage[]>;
  sending: boolean;
  /** A model or effort change is on its way for the shown worker. */
  switching: boolean;
  /** Launch requests in flight, keyed by worker and IDE. */
  openingIde: Set<string>;
  popup: Popup | null;
  sigs: Record<string, string>;
  returnFocus: HTMLElement | null;
  hintError: string;
  /** "/btw" questions about the shown worker's session, in a panel over its chat. */
  side: SideChat;
  /** Part of a reply quoted for the next message: the shown worker's, from quotesBySession. */
  quote: QuoteDraft;
  runContext: QuoteDraft;
}

let modal: Modal | null = null;
let logToken = 0;

const nowIso = (): string => new Date().toISOString();

// A change made in the domain's Artifacts window shows in the drawer's list at once.
onArtifactsChanged((domainId) => {
  if (modal && modal.domainId.toLowerCase() === domainId.toLowerCase()) void loadArtifacts();
});

export function isDomainModalOpen(): boolean {
  return !!modal;
}

// ---- open and close -----------------------------------------------------------------

/**
 * Open a domain: over the page by default, or inside `mountIn` (the Workspace drawer), which
 * then owns closing it, its focus and its keys. On a narrow surface the domain panel and the
 * worker chat take turns, behind a Domain / Workers switch.
 */
export function openDomainModal(domainId: string, host: DomainModalHost, tab?: LeftTab, mountIn?: HTMLElement): void {
  const domain = host.domain(domainId);
  if (!domain) return;
  if (modal) closeDomainModal();
  const embedded = !!mountIn;
  const returnFocus = embedded ? null : (document.activeElement as HTMLElement | null);
  const overlay = document.createElement("div");
  overlay.className = embedded ? "tm-mount" : "ask-overlay tm-overlay";
  // Wide, the tabs are an icon strip with each name as its tooltip; narrow, they're the named tabs above the panel.
  const tabButton = (id: LeftTab, glyph: IconName, extra = "") =>
    `<button type="button" class="tm-ltab" role="tab" id="tm-lt-${id}" aria-controls="tm-lp-${id}" data-ltab="${id}" aria-selected="false" tabindex="-1">${icon(glyph)}<span class="tm-ltab-label">${LEFT_TAB_NAMES[id]}</span>${extra}</button>`;
  overlay.innerHTML = `
    <div class="tm${embedded ? " is-embedded" : ""}" ${embedded ? 'role="region"' : 'role="dialog" aria-modal="true"'} aria-labelledby="tm-title" tabindex="-1">
      <header class="tm-head"></header>
      <div class="tm-switch" role="group" aria-label="Show">
        <button type="button" class="tm-switch-btn" data-act="tm-side" data-side="left" aria-pressed="true">Domain</button>
        <button type="button" class="tm-switch-btn" data-act="tm-side" data-side="chat" aria-pressed="false">Workers<span class="tm-switch-n"></span></button>
      </div>
      <div class="tm-body" data-side="left">
        <section class="tm-left" aria-label="Domain">
          <div class="tm-lrail">
          <button type="button" class="icon-btn tm-fold" data-act="tm-fold" aria-controls="tm-left-content" aria-keyshortcuts="Control+B Meta+B">${svg("panelClose")}</button>
          <div class="tm-ltabs" role="tablist" aria-label="Domain" aria-orientation="vertical">
            ${tabButton("status", "checklist")}${tabButton("prs", "pullRequest", '<span class="tm-ltab-count tm-dv-count"></span><span class="tm-ltab-dot tm-prc-dot" hidden></span>')}${tabButton("validation", "pipeline", '<span class="tm-ltab-dot tm-val-dot" hidden></span>')}${tabButton("artifacts", "files")}
          </div>
          </div>
          <div class="tm-lmain" id="tm-left-content">
            <h2 class="tm-lhead" aria-hidden="true"></h2>
            <div class="tm-lpanel" role="tabpanel" id="tm-lp-status" aria-labelledby="tm-lt-status" hidden>
              <div class="tm-facts"></div>
              <form class="tl-post tm-status-form" data-form="status">
                <input type="text" maxlength="160" placeholder="Post a status… (Enter to post)" aria-label="Post a status" autocomplete="off">
                <button type="submit" class="btn sm">Post</button>
              </form>
              <div class="tm-status-list"></div>
            </div>
            <div class="tm-lpanel tm-dv" role="tabpanel" id="tm-lp-prs" aria-labelledby="tm-lt-prs" hidden>
              <form class="tm-dv-link" data-form="pr-link" hidden>
                <input type="text" spellcheck="false" autocomplete="off" placeholder="Paste a pull request link" aria-label="Pull request link">
                <button type="submit" class="btn sm accent">Link</button>
                <button type="button" class="btn sm ghost" data-act="pr-link-cancel">Cancel</button>
              </form>
              <div class="tm-prs-list"></div>
            </div>
            <div class="tm-lpanel tm-val" role="tabpanel" id="tm-lp-validation" aria-labelledby="tm-lt-validation" hidden></div>
            <div class="tm-lpanel tm-arts" role="tabpanel" id="tm-lp-artifacts" aria-labelledby="tm-lt-artifacts" hidden></div>
          </div>
          <div class="tm-split" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Resize the domain and chat panels" title="Drag to resize · double-click to reset"></div>
        </section>
        <section class="tm-chat" aria-label="Worker chat">
          <div class="tm-tabs" role="tablist" aria-label="Workers"></div>
          ${chatPaneHtml({ id: "tm", commands: true, stopAction: "stop", inputLabel: "Message the worker. Type slash for commands and skills." })}
        </section>
      </div>
    </div>`;
  (mountIn || document.body).appendChild(overlay);
  const q = <T extends Element>(sel: string): T => overlay.querySelector<T>(sel)!;
  const pane = chatPaneRefs(overlay);
  modal = {
    domainId,
    host,
    overlay,
    embedded,
    dialog: q(".tm"),
    head: q(".tm-head"),
    ltabs: q(".tm-ltabs"),
    panels: { status: q("#tm-lp-status"), prs: q("#tm-lp-prs"), validation: q("#tm-lp-validation"), artifacts: q("#tm-lp-artifacts") },
    leftTab: "status",
    validation: null,
    prComments: null,
    statusList: q(".tm-status-list"),
    statusInput: q(".tm-status-form input"),
    timeline: { items: null, hasMore: false, pagedBack: false, error: "", sig: "", token: 0 },
    facts: q(".tm-facts"),
    dvCount: q(".tm-dv-count"),
    dvLink: q(".tm-dv-link"),
    dvLinkInput: q(".tm-dv-link input"),
    devops: { prs: domain.prs ? [...domain.prs] : null, syncing: false, syncedAt: null, error: "", token: 0, loadedAt: 0, todaySig: "", showFinished: false },
    artsEl: q(".tm-arts"),
    arts: {
      list: null,
      dir: "",
      error: "",
      sig: "",
      token: 0,
      mode: "view",
    },
    tabs: q(".tm-tabs"),
    pane,
    chatHead: pane.head,
    log: pane.log,
    requests: pane.requests,
    form: pane.form,
    input: pane.input,
    send: pane.send,
    hint: pane.hint,
    popupEl: pane.popup,
    sr: pane.sr,
    sessionId: null,
    workerIds: domain.workers.map((w) => w.sessionId),
    logs: new Map(),
    commands: new Map(),
    pending: new Map(),
    live: null,
    liveFor: null,
    liveTimer: 0,
    liveToken: 0,
    seen: new Map(),
    sending: false,
    switching: false,
    openingIde: new Set(),
    popup: null,
    sigs: {},
    returnFocus,
    hintError: "",
    side: new SideChat(pane.view, () => pane.input),
    quote: new QuoteDraft(pane.input, keepQuote),
    runContext: new QuoteDraft(pane.input, text => {
      const id = modal?.sessionId;
      if (id) { if (text) runsBySession.set(id, text); else runsBySession.delete(id); }
    }, { name: "Attached validation run", remove: "Detach validation run", glyph: "checklist" }),
  };
  const m = modal;
  pane.tray.before(m.quote.el, m.runContext.el);
  quoteReplies({
    log: pane.log,
    replies: ".chat-msg.assistant.md:not(.streaming)",
    name: () => workerName(currentWorker()?.label || "the worker"),
    enabled: () => modal === m && !!m.sessionId && !m.input.disabled,
    quote: (text) => {
      m.quote.set(text);
      m.input.focus();
    },
  });
  // Split the way the last one was left (drag the border between the panels).
  const body = q<HTMLElement>(".tm-body");
  attachSplitter({
    container: body,
    handle: q<HTMLElement>(".tm-split"),
    left: q<HTMLElement>(".tm-left"),
    view: "domain",
    minLeft: SPLIT_MIN_LEFT,
    minRight: SPLIT_MIN_CHAT,
    apply: (share) =>
      share === null
        ? body.style.removeProperty("--tm-left")
        : body.style.setProperty("--tm-left", `clamp(${SPLIT_MIN_LEFT}px, ${(share * 100).toFixed(2)}%, calc(100% - ${SPLIT_MIN_CHAT}px))`),
  });
  m.validation = createValidationPanel({
    domainId,
    panel: m.panels.validation,
    badge: q(".tm-val-dot"),
    refresh: () => m.host.refresh(),
    close: () => modal === m && dismiss(),
    askRun: (chain, run) => {
      const domain = currentDomain();
      if (!domain || domain.status !== "open") return;
      const worker = [run.trigger?.sessionId, run.target?.sessionId, m.sessionId]
        .map(id => domain.workers.find(w => w.sessionId === id)).find(Boolean) ?? domain.workers[0];
      if (!worker) return toast("Start a worker to ask about this run.", "warn");
      selectWorker(worker.sessionId);
      if (narrowDomain()) setSide("chat");
      m.runContext.set(`${chain.chain.name} · ${run.status} · ${new Date(run.startedAt).toLocaleString()}\nChain: ${chain.chain.id}\nRun: ${run.runId}`);
      m.input.focus();
    },
    visible: () => modal === m && m.leftTab === "validation" && leftShown(),
  });
  // The Pull requests tab: reading Azure DevOps, linking and unlinking happen here; the panel
  // draws the tab, its head row included, and each PR with its comments and builds.
  m.prComments = createPrCommentsPanel({
    domainId,
    panel: q(".tm-prs-list"),
    badge: q(".tm-prc-dot"),
    refresh: () => m.host.refresh(),
    visible: () => modal === m && m.leftTab === "prs" && leftShown(),
    linked: () => ({
      prs: m.devops.prs,
      showFinished: m.devops.showFinished,
      workItem: !!m.host.domain(domainId)?.workItem,
      syncing: m.devops.syncing,
      syncedAt: m.devops.syncedAt,
      error: m.devops.error,
      linking: !m.dvLink.hidden,
    }),
    unlink: (org, prId, button) => {
      const p = m.devops.prs?.find((x) => x.org.toLowerCase() === org.toLowerCase() && x.prId === prId);
      if (p) void unlinkPr(p, button);
    },
  });
  m.sessionId = pickWorker(domain);
  m.input.value = (m.sessionId && draftsBySession.get(m.sessionId)) || "";
  m.dialog.addEventListener("click", onClick);
  m.dialog.addEventListener("submit", onSubmit);
  m.dialog.addEventListener("input", onInput);
  m.dialog.addEventListener("keydown", onKeydown);
  pane.tools.addEventListener("change", onWorkerPick);
  pane.steer.addEventListener("click", () => void submit(undefined, "now"));
  wireImages(pane, {
    draft: () => (modal === m && m.sessionId && !m.input.disabled ? draftFor(m.sessionId) : null),
    refused: (problems) => toast(problems.join(" "), "err"),
  });
  paintTray(pane.tray, m.sessionId ? (imageDrafts.get(m.sessionId) ?? null) : null, patchHtml);
  void loadModelCatalog().then(() => modal === m && render());
  m.input.addEventListener("blur", () => window.setTimeout(() => modal === m && document.activeElement !== m.input && hidePopup(), 150));
  // Picking from the list keeps the cursor in the box.
  m.popupEl.addEventListener("mousedown", (e) => e.preventDefault());
  if (!embedded) {
    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) closeDomainModal();
    });
    document.addEventListener("keydown", onDocumentKey, true);
  }
  const asked = leftTabOf(tab);
  // Opened on a tab (a card's PR or validation chip): show it, folded or not.
  if (asked) saveFold(false);
  selectLeftTab(asked || leftTabByDomain.get(domainId) || "status");
  // Asked for a worker's chat on a narrow surface: show the chat side.
  setSide(asked ? "left" : sideByDomain.get(domainId) || "left");
  render();
  autoSize(m.input);
  requestAnimationFrame(() => {
    if (modal !== m) return;
    const chatShown = m.dialog.querySelector<HTMLElement>(".tm-body")!.dataset.side === "chat" || !narrowDomain();
    (asked ? m.ltabs.querySelector<HTMLElement>(`[data-ltab="${asked}"]`)! : chatShown && m.sessionId && !m.input.disabled ? m.input : m.dialog).focus();
  });
}

export function closeDomainModal(): void {
  const m = modal;
  if (!m) return;
  if (m.sessionId) draftsBySession.set(m.sessionId, m.input.value);
  modal = null;
  clearTimeout(m.liveTimer);
  document.removeEventListener("keydown", onDocumentKey, true);
  m.overlay.remove();
  // The host that mounted the domain puts focus back itself.
  if (m.embedded) return;
  // Today repaints while the modal is open, so the button that opened it may be a new node.
  const back = m.returnFocus?.isConnected
    ? m.returnFocus
    : document.querySelector<HTMLElement>(`[data-domain-row="${CSS.escape(m.domainId)}"]`);
  back?.focus();
}

/** Close the domain the way it was opened: the host closes its own surface. */
function dismiss(): void {
  const m = modal;
  if (!m) return;
  if (m.embedded && m.host.close) m.host.close();
  else closeDomainModal();
}

/** Today reloaded: repaint what changed, or close if the domain is gone. */
export function updateDomainModal(): void {
  if (!modal) return;
  if (!modal.host.domain(modal.domainId)) {
    dismiss();
    return;
  }
  render();
}

// ---- narrow: the domain panel or the worker chat ----------------------------------------

type Side = "left" | "chat";
/** The side each domain last showed on a narrow surface. */
const sideByDomain = new Map<string, Side>();
/** Under this width the domain panel and the worker chat take turns: the window's, or the drawer's when embedded (see .tm-mount in style.css). */
const narrowDomainQuery = window.matchMedia("(max-width: 899px)");
const narrowDomain = (): boolean => (modal?.embedded ? modal.dialog.getBoundingClientRect().width < 900 : narrowDomainQuery.matches);

function setSide(side: Side): void {
  const m = modal;
  if (!m) return;
  sideByDomain.set(m.domainId, side);
  m.dialog.querySelector<HTMLElement>(".tm-body")!.dataset.side = side;
  for (const b of m.dialog.querySelectorAll<HTMLElement>(".tm-switch-btn")) b.setAttribute("aria-pressed", String(b.dataset.side === side));
}

/** The Workers switch counts the workers, and flags one that waits on the user. */
function renderSwitch(domain: TodayDomain): void {
  const n = modal!.dialog.querySelector<HTMLElement>(".tm-switch-n")!;
  const asks = domain.workers.some((w) => w.requests.length > 0);
  const text = domain.workers.length ? ` ${domain.workers.length}` : "";
  if (n.textContent !== text) n.textContent = text;
  n.classList.toggle("is-asking", asks);
}

/** The worker to show: the last one picked, else one that needs the user, is working, or moved last. */
function pickWorker(domain: TodayDomain): string | null {
  const remembered = selectedByDomain.get(domain.id);
  if (remembered && domain.workers.some((w) => w.sessionId === remembered)) return remembered;
  const order = [...domain.workers].sort(
    (a, b) =>
      Number(b.requests.length > 0) - Number(a.requests.length > 0) ||
      Number(b.busy) - Number(a.busy) ||
      Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  );
  return order[0]?.sessionId || null;
}

function currentDomain(): TodayDomain | undefined {
  return modal ? modal.host.domain(modal.domainId) : undefined;
}

function currentWorker(): TodayWorker | undefined {
  const domain = currentDomain();
  const w = domain?.workers.find((w) => w.sessionId === modal?.sessionId);
  return w && shown(w);
}

/** A worker as the chat shows it: Today's read, with the live read of it on top (see withLive). */
function shown(w: TodayWorker): TodayWorker {
  const m = modal;
  if (!m) return w;
  // Following counts while its reads keep coming; a stalled one gives way to Today's.
  const following = m.liveFor === w.sessionId && !!m.live && Date.now() - m.live.at < LIVE_FRESH_MS;
  return withLive(w, m.live, m.host.todayAt(), following);
}

// ---- following the shown worker's turn -------------------------------------------------

/** How often the shown worker is read while it works: the reply streams in, the turn's state stays current. */
const LIVE_MS = 250;
/** After a failed read, wait this long before the next. */
const LIVE_RETRY_MS = 2000;
/** A live read this recent outranks Today's while the chat follows the worker. */
const LIVE_FRESH_MS = 3000;
/** A message the user sent is followed this long for its turn to start, at most. */
const PENDING_FOLLOW_MS = 60_000;

/** Read the shown worker every LIVE_MS while it works or a message to it is on its way; stop when neither. */
function syncLive(w: TodayWorker | undefined): void {
  const m = modal!;
  const pending = w ? m.pending.get(w.sessionId) : undefined;
  const follow = w && (w.busy || (pending && Date.now() - pending.at < PENDING_FOLLOW_MS)) ? w.sessionId : null;
  if (follow === m.liveFor) return;
  clearTimeout(m.liveTimer);
  m.liveTimer = 0;
  m.liveToken++;
  m.liveFor = follow;
  if (follow) void readLive(follow);
}

async function readLive(sessionId: string): Promise<void> {
  const m = modal;
  if (!m || m.liveFor !== sessionId) return;
  const token = m.liveToken;
  const askedAt = Date.now();
  let failed = false;
  try {
    const res: { live: WorkerLive & { turn?: ChatMessage[] } } = await getJSON("/api/jarvis/workers/live?sessionId=" + encodeURIComponent(sessionId));
    if (modal !== m || token !== m.liveToken) return;
    const { turn, ...view } = res.live;
    m.live = { sessionId, view, at: askedAt };
    m.seen.set(sessionId, noteTurn(m.seen.get(sessionId) || [], turn || [], Date.now()));
  } catch {
    // The next read tries again, a little later; Today's reads carry on meanwhile.
    if (modal !== m || token !== m.liveToken) return;
    failed = true;
  }
  render();
  if (modal === m && token === m.liveToken && m.liveFor === sessionId) {
    m.liveTimer = window.setTimeout(() => void readLive(sessionId), failed ? LIVE_RETRY_MS : LIVE_MS);
  }
}

/** Show this worker's chat next time the domain opens (or now, if it's already open), e.g. from its code window. */
export function preferWorker(domainId: string, sessionId: string): void {
  selectedByDomain.set(domainId, sessionId);
  if (modal?.domainId === domainId) selectWorker(sessionId);
}

function selectWorker(sessionId: string): void {
  const m = modal;
  if (!m || m.sessionId === sessionId) return;
  if (m.sessionId) draftsBySession.set(m.sessionId, m.input.value);
  m.sessionId = sessionId;
  selectedByDomain.set(m.domainId, sessionId);
  m.input.value = draftsBySession.get(sessionId) || "";
  m.hintError = "";
  hidePopup();
  autoSize(m.input);
  paintTray(m.pane.tray, imageDrafts.get(sessionId) ?? null, patchHtml);
  render();
  m.input.focus();
}

// ---- render -------------------------------------------------------------------------

/** A control's identity across repaints: what it does and what it belongs to. */
function focusKey(node: HTMLElement): string {
  const own = ["data-act", "data-ide", "popovertarget", "data-tab", "data-ltab", "data-name", "data-decide", "data-choice", "data-draft-action", "data-review-copy", "data-repos", "data-ship", "data-ship-ack", "data-run", "data-draft", "data-fold", "data-fold-all"].map((a) => node.getAttribute(a) ?? "");
  // Controls repeated per request or per PR row belong to that row.
  const owner =
    node.closest<HTMLElement>("[data-request]")?.dataset.request || node.closest<HTMLElement>("[data-pr-key]")?.dataset.prKey || "";
  return [node.tagName, owner, ...own].join("|");
}

/**
 * Repaint without losing the keyboard. Patching keeps most nodes, but a focused
 * control can still be replaced, moved (which drops focus), or reused for another
 * row; in each case focus goes back to the control with the same identity, or the
 * dialog takes it, so Escape and Tab keep working.
 */
function keepFocus(paint: () => void): void {
  const m = modal!;
  const active = document.activeElement as HTMLElement | null;
  const key = active && active !== m.dialog && m.dialog.contains(active) ? focusKey(active) : null;
  paint();
  if (!key) return;
  const still = document.activeElement === active && active!.isConnected && focusKey(active!) === key;
  if (!still) restoreFocus(key);
}

/** Focus the visible control with this identity, or the dialog when it's gone. */
function restoreFocus(key: string): void {
  const m = modal;
  if (!m) return;
  const next = [...m.dialog.querySelectorAll<HTMLElement>("button, a[href], textarea, input")].find(
    (n) => focusKey(n) === key && !(n as HTMLButtonElement).disabled && n.offsetParent !== null
  );
  (next || m.dialog).focus({ preventScroll: true });
}

/** Run `paint` only when `sig` changed for `region`. */
function region(name: string, sig: string, paint: () => void): void {
  if (!modal || modal.sigs[name] === sig) return;
  modal.sigs[name] = sig;
  keepFocus(paint);
}

function render(): void {
  const m = modal;
  const domain = currentDomain();
  if (!m || !domain) return;
  const now = Date.now();
  // A worker that just appeared (started from here) becomes the one shown.
  const ids = domain.workers.map((w) => w.sessionId);
  const added = ids.filter((id) => !m.workerIds.includes(id));
  m.workerIds = ids;
  if (added.length) {
    const newest = domain.workers.filter((w) => added.includes(w.sessionId)).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
    if (newest) {
      if (m.sessionId) draftsBySession.set(m.sessionId, m.input.value);
      m.sessionId = newest.sessionId;
      selectedByDomain.set(m.domainId, newest.sessionId);
      m.input.value = draftsBySession.get(newest.sessionId) || "";
    }
  }
  if (!m.sessionId || !ids.includes(m.sessionId)) {
    const next = pickWorker(domain);
    if (next !== m.sessionId) {
      m.sessionId = next;
      m.input.value = (next && draftsBySession.get(next)) || "";
      autoSize(m.input);
    }
  }
  // The chip shows the shown worker's quoted passage, whichever way it came to be shown.
  const quote = (m.sessionId && quotesBySession.get(m.sessionId)) || "";
  if (m.quote.value !== quote) m.quote.set(quote);
  const runContext = (m.sessionId && runsBySession.get(m.sessionId)) || "";
  if (m.runContext.value !== runContext) m.runContext.set(runContext);
  const minute = Math.floor(now / 60_000);
  region("head", JSON.stringify([domain.title, domain.status, domain.workItem, domain.org, domain.project, domain.doneAt, minute]), () => renderHead(domain, now));
  syncTimeline(domain);
  paintTimeline(now);
  region(
    "facts",
    JSON.stringify([domain.workItem, domain.org, domain.project, domain.createdAt, domain.description, domain.folder, domain.workers.map((w) => [w.label, w.worktrees])]),
    () => renderFacts(domain)
  );
  syncDevops(domain);
  m.prComments?.sync(domain);
  paintDevops(now);
  m.validation?.sync(domain);
  syncArtifacts(domain);
  paintArts();
  region("tabs", JSON.stringify([domain.workers.map((w) => [w.sessionId, w.label, workerState(shown(w))]), m.sessionId, domain.status]), () => renderTabs(domain));
  renderSwitch(domain);
  const w = currentWorker();
  if (w) syncLog(w);
  syncLive(w);
  m.side.show(w ? workerSide(w) : null);
  region(
    "chatHead",
    JSON.stringify([w?.sessionId, w?.cwd, w?.label, !!domain.folder, w && workerState(w), w?.activity, w?.busy, minute, w?.updatedAt, [...m.openingIde]]),
    () => renderChatHead(domain, w, now)
  );
  region(
    "picker",
    JSON.stringify([w?.sessionId, w?.label, w?.model, w?.effort, w?.currentModel, w?.currentEffort, w?.autoApprove, w?.mode, w?.currentMode, w?.busy, m.switching, !!modelCatalog()]),
    () => renderPicker(w)
  );
  renderLog(domain, w);
  region("requests", JSON.stringify([w?.sessionId, w?.requests]), () => renderRequests(w));
  renderComposer(domain, w);
}

function renderHead(domain: TodayDomain, now: number): void {
  const m = modal!;
  const done = domain.status === "done";
  const meta = domainMeta(domain) + (done && domain.doneAt ? ` · done ${agoPhrase(domain.doneAt, now)}` : "");
  patchHtml(
    m.head,
    `
    <span class="tm-icon${done ? " tone-ok" : ""}">${svg(done ? "check" : "circle")}</span>
    <div class="tm-heading">
      <h2 class="tm-title" id="tm-title">${esc(domain.title)}</h2>
      <p class="tm-meta" title="${esc(meta)}">${esc(meta)}</p>
    </div>
    <div class="tm-actions">
      ${
        domain.workItem?.url
          ? `<a class="icon-btn" href="${esc(domain.workItem.url)}" target="_blank" rel="noopener" title="Open in Azure DevOps" aria-label="Open in Azure DevOps">${svg("external")}</a>`
          : ""
      }
      ${
        done
          ? `<button type="button" class="btn sm ghost" data-act="reopen">Reopen</button>`
          : `<button type="button" class="btn sm ghost" data-act="done">${svg("check")}<span>Mark done</span></button>`
      }
      <button type="button" class="icon-btn" data-act="delete-domain" title="Remove domain" aria-label="Remove domain">${svg("trash")}</button>
      <button type="button" class="icon-btn tm-close" data-act="close" title="Close (Esc)" aria-label="Close">${svg("dismiss")}</button>
    </div>`
  );
}

// ---- the status timeline, over the domain's life ---------------------------------------

const TIMELINE_PAGE = 200;

/** The newest page is read again whenever the domain's latest update changes. */
function syncTimeline(domain: TodayDomain): void {
  const t = modal!.timeline;
  const sig = JSON.stringify([domain.updates?.latest?.id ?? null, domain.updates?.today.length ?? 0]);
  if (sig === t.sig) return;
  t.sig = sig;
  void loadTimeline();
}

async function loadTimeline(before?: number): Promise<void> {
  const m = modal;
  if (!m) return;
  const t = m.timeline;
  // Only the newest-page reads race each other; an older page never cancels one.
  const token = before ? 0 : ++t.token;
  try {
    const res: { statuses: StatusUpdate[]; hasMore: boolean } = await getJSON(
      `/api/jarvis/statuses?id=${encodeURIComponent(m.domainId)}&limit=${TIMELINE_PAGE}${before ? `&before=${before}` : ""}`
    );
    if (modal !== m || (!before && token !== t.token)) return;
    t.items = mergeStatuses(t.items || [], res.statuses);
    if (before) {
      t.pagedBack = true;
      t.hasMore = res.hasMore;
    } else if (!t.pagedBack) {
      t.hasMore = res.hasMore;
    }
    t.error = "";
  } catch (e) {
    if (modal !== m) return;
    if (before) throw e;
    t.error = (e as Error).message;
    // The next poll tries again.
    t.sig = "";
  }
  paintTimeline(Date.now());
}

function paintTimeline(now: number): void {
  const m = modal;
  if (!m) return;
  const t = m.timeline;
  const items = t.items;
  region("timeline", JSON.stringify([items?.length ?? -1, items?.[0]?.id, items?.[items.length - 1]?.id, t.hasMore, t.error, new Date(now).toDateString()]), () => {
    if (!items) {
      m.statusList.innerHTML = t.error
        ? `<p class="tl-empty err">Couldn't read the timeline: ${esc(t.error)}</p>`
        : `<p class="tl-empty"><span class="spinner"></span> Loading the timeline…</p>`;
      return;
    }
    if (!items.length) {
      m.statusList.innerHTML = `<p class="tl-empty">No status yet. Workers post one after each turn.</p>`;
      return;
    }
    const days = statusDays(items, now)
      .map(
        (day) => `<section class="tl-day" data-key="d:${esc(day.label)}" aria-label="${esc(day.label)}">
          <h4 class="tl-day-h">${esc(day.label)}</h4>
          <ol class="tl">${day.items
            .map(
              (s) =>
                `<li data-key="s:${esc(String(s.id))}"><time datetime="${esc(s.at)}">${esc(new Date(s.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))}</time><span class="tl-who" title="${esc(s.author)}">${esc(workerName(s.author))}</span><span class="tl-text">${esc(s.text)}</span></li>`
            )
            .join("")}</ol>
        </section>`
      )
      .join("");
    patchHtml(
      m.statusList,
      `${days}${t.hasMore ? `<button type="button" class="btn sm ghost tl-older" data-act="status-older">Show older updates</button>` : ""}`
    );
  });
}

/** Atop Status: the work item behind the domain (or that it's a custom domain), its service, when it was added, where it works and what it's for. */
function renderFacts(domain: TodayDomain): void {
  const rows: string[] = [];
  const wi = domain.workItem;
  if (wi) {
    rows.push(
      `<div class="tm-kv"><span>Work item</span><span>${
        wi.url ? `<a href="${esc(wi.url)}" target="_blank" rel="noopener">${esc(`${wi.type} #${wi.id}`)}</a>` : esc(`${wi.type} #${wi.id}`)
      }${wi.state ? ` · ${esc(wi.state)}` : ""}</span></div>`
    );
    if (wi.parent) rows.push(`<div class="tm-kv"><span>Parent</span><span>${esc(`${wi.parent.type} #${wi.parent.id} · ${wi.parent.title}`)}</span></div>`);
  } else {
    rows.push(`<div class="tm-kv"><span>Work item</span><span class="tm-kv-muted">None: a custom domain</span></div>`);
  }
  rows.push(`<div class="tm-kv"><span>Service</span><span>${esc(domain.org && domain.project ? `${domain.org} / ${domain.project}` : "None")}</span></div>`);
  rows.push(
    `<div class="tm-kv"><span>Added</span><span>${esc(new Date(domain.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }))}</span></div>`
  );
  if (domain.folder) rows.push(`<div class="tm-kv"><span>Folder</span><span class="tm-kv-path" title="${esc(domain.folder)}">${esc(domain.folder)}</span></div>`);
  const trees = domain.workers.flatMap((w) => (w.worktrees || []).map((t) => ({ ...t, worker: w.label })));
  if (trees.length) {
    rows.push(
      `<div class="tm-kv"><span>Worktrees</span><span class="tm-trees">${trees
        .map(
          (t) =>
            `<span class="tm-tree" title="${esc(t.path)}"><strong>${esc(t.repo)}</strong> · <span title="${esc(t.worker)}">${esc(workerName(t.worker))}</span> · <code>${esc(t.branch)}</code></span>`
        )
        .join("")}</span></div>`
    );
  }
  if (domain.description) {
    rows.push(`<div class="tm-desc"><span class="tm-desc-h">Description</span><div class="tm-desc-body md">${renderMarkdown(domain.description)}</div></div>`);
  }
  modal!.facts.innerHTML = rows.join("");
}

// ---- the domain's pull requests -------------------------------------------------------

/** Read the PRs when the modal opens, while the server is still reading them, once a minute, and when Today saw them change. */
function syncDevops(domain: TodayDomain): void {
  const m = modal!;
  const d = m.devops;
  const todaySig = JSON.stringify((domain.prs || []).map((p) => [p.org, p.prId, p.refreshedAt]));
  const age = Date.now() - d.loadedAt;
  if (!d.loadedAt || todaySig !== d.todaySig || age > 60_000 || (d.syncing && age > 3_000)) {
    d.todaySig = todaySig;
    void loadDevops(false);
  }
}

async function loadDevops(refresh: boolean): Promise<void> {
  const m = modal;
  if (!m) return;
  const d = m.devops;
  const token = ++d.token;
  d.loadedAt = Date.now();
  if (refresh) d.syncing = true;
  try {
    const res: { prs: DomainPr[]; syncing: boolean; syncedAt: string | null; error: string | null } = await getJSON(
      `/api/jarvis/domain-prs?id=${encodeURIComponent(m.domainId)}${refresh ? "&refresh=1" : ""}`
    );
    if (modal !== m || token !== d.token) return;
    d.prs = res.prs;
    d.syncing = res.syncing;
    d.syncedAt = res.syncedAt;
    d.error = res.error || "";
  } catch (e) {
    if (modal !== m || token !== d.token) return;
    d.error = (e as Error).message;
    d.syncing = false;
  }
  paintDevops(Date.now());
}

function paintDevops(now: number): void {
  const m = modal;
  if (!m) return;
  const d = m.devops;
  const prs = d.prs;
  m.dvCount.textContent = prs?.length ? ` ${prs.length}` : "";
  const minute = Math.floor(now / 60_000);
  // The tab (its head row, then each PR with its comments and builds) is the PR feedback panel's to draw.
  region("dv-list", JSON.stringify([prs, d.showFinished, d.syncing, d.error, d.syncedAt, m.dvLink.hidden, minute]), () => m.prComments?.repaint());
}

/** The PR tab's Link PR button, drawn by the PR feedback panel. */
const linkButton = (m: Modal): HTMLElement | null => m.dialog.querySelector<HTMLElement>(".tm-dv [data-act='pr-link']");

function prOfNode(node: HTMLElement): DomainPr | undefined {
  const raw = node.closest<HTMLElement>("[data-pr-key]")?.dataset.prKey;
  if (!raw || !modal?.devops.prs) return undefined;
  const [org, prId] = JSON.parse(raw) as [string, number];
  return modal.devops.prs.find((p) => p.org.toLowerCase() === org.toLowerCase() && p.prId === prId);
}

function showLinkForm(show: boolean): void {
  const m = modal!;
  m.dvLink.hidden = !show;
  if (show) {
    m.dvLinkInput.value = "";
    paintDevops(Date.now());
    m.dvLinkInput.focus();
  } else {
    paintDevops(Date.now());
    linkButton(m)?.focus();
  }
}

async function linkPr(): Promise<void> {
  const m = modal!;
  const text = m.dvLinkInput.value.trim();
  if (!text) return;
  await withButton(m.dvLink.querySelector("button[type=submit]"), async () => {
    const res: { pr: DomainPr; prs: DomainPr[]; syncing: boolean; syncedAt: string | null; error: string | null } = await postJSON(
      "/api/jarvis/domain-prs/link",
      { id: m.domainId, pr: text }
    );
    if (modal !== m) return;
    m.devops.prs = res.prs;
    m.devops.syncing = res.syncing;
    toast(`Linked PR ${res.pr.prId}`, "ok");
    showLinkForm(false);
    await m.host.refresh();
  });
}

async function unlinkPr(p: DomainPr, button: HTMLElement): Promise<void> {
  const m = modal!;
  await withButton(button, async () => {
    await postJSON("/api/jarvis/domain-prs/unlink", { id: m.domainId, org: p.org, prId: p.prId });
    if (modal !== m) return;
    if (m.devops.prs) m.devops.prs = m.devops.prs.filter((x) => !(x.org === p.org && x.prId === p.prId));
    toast(`Unlinked PR ${p.prId}. Paste its link in Link PR to bring it back.`, "ok");
    paintDevops(Date.now());
    (linkButton(m) || m.dialog).focus();
    await m.host.refresh();
  });
}

async function openPrInApp(p: DomainPr, button: HTMLElement): Promise<void> {
  const m = modal!;
  const s = p.snapshot;
  if (!s) return;
  await withButton(button, () => m.host.openPr({ org: p.org, project: s.project, repoId: s.repoId, prId: p.prId }));
}

// ---- left tabs ----------------------------------------------------------------------

function selectLeftTab(tab: LeftTab, focus = false): void {
  const m = modal;
  if (!m) return;
  m.leftTab = tab;
  leftTabByDomain.set(m.domainId, tab);
  for (const button of m.ltabs.querySelectorAll<HTMLElement>("[data-ltab]")) {
    const selected = button.dataset.ltab === tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  for (const name of LEFT_TABS) m.panels[name].hidden = name !== tab;
  m.dialog.querySelector<HTMLElement>(".tm-lhead")!.textContent = LEFT_TAB_NAMES[tab];
  paintFold();
  if (focus) m.ltabs.querySelector<HTMLElement>(`[data-ltab="${tab}"]`)?.focus();
  // Coming back to Artifacts reads the folder again; a worker may have added something.
  if (tab === "artifacts" && m.arts.mode === "view") void loadArtifacts();
  const domain = currentDomain();
  if (tab === "validation" && domain) m.validation?.shown(domain);
  if (tab === "prs" && domain) m.prComments?.shown(domain);
}

/** Arrow keys, Home and End move between the left tabs: up and down along the strip, left and right along the narrow row. */
function onLeftTabKey(e: KeyboardEvent): boolean {
  const m = modal!;
  const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 };
  let index = LEFT_TABS.indexOf(m.leftTab);
  if (e.key in keys) index = (index + keys[e.key] + LEFT_TABS.length) % LEFT_TABS.length;
  else if (e.key === "Home") index = 0;
  else if (e.key === "End") index = LEFT_TABS.length - 1;
  else return false;
  e.preventDefault();
  selectLeftTab(LEFT_TABS[index], true);
  return true;
}

/** The left panel shows: unfolded, or narrow, where the panel and the chat take turns and nothing folds. */
const leftShown = (): boolean => !leftFolded || narrowDomain();

function saveFold(folded: boolean): void {
  leftFolded = folded;
  try {
    localStorage.setItem(FOLD_KEY, folded ? "1" : "0");
  } catch {
    /* private mode */
  }
}

/** The strip's state: the sheet folded or not, which tab's panel is open, and each tab's tooltip. */
function paintFold(): void {
  const m = modal!;
  m.dialog.querySelector<HTMLElement>(".tm-body")!.classList.toggle("is-folded", leftFolded);
  const canFold = !narrowDomain();
  const toggle = m.dialog.querySelector<HTMLButtonElement>(".tm-fold")!;
  toggle.setAttribute("aria-expanded", String(!leftFolded));
  const label = leftFolded ? "Expand domain pane" : "Collapse domain pane";
  toggle.setAttribute("aria-label", label);
  toggle.title = `${label} (Ctrl+B)`;
  for (const b of m.ltabs.querySelectorAll<HTMLElement>("[data-ltab]")) {
    const tab = b.dataset.ltab as LeftTab;
    const open = tab === m.leftTab && leftShown();
    b.setAttribute("aria-expanded", String(open));
    b.title = LEFT_TAB_NAMES[tab] + (canFold && tab === m.leftTab ? (open ? " · click or Ctrl+B to fold" : " · click or Ctrl+B to open") : "");
  }
}

/** Fold the left panel to its strip, giving the chat the width, or open it again on its tab. */
function foldLeft(folded: boolean): void {
  const m = modal;
  if (!m || folded === leftFolded) return;
  const lmain = m.dialog.querySelector<HTMLElement>(".tm-lmain")!;
  const focusInPanel = folded && lmain.contains(document.activeElement);
  saveFold(folded);
  if (folded) {
    paintFold();
    if (focusInPanel) m.ltabs.querySelector<HTMLElement>(`[data-ltab="${m.leftTab}"]`)?.focus();
  } else selectLeftTab(m.leftTab);
}

/** Like VS Code's activity bar: the open tab folds the panel, any tab opens it folded. */
function clickLeftTab(tab: LeftTab): void {
  const m = modal!;
  if (narrowDomain()) return selectLeftTab(tab);
  if (leftFolded) {
    m.leftTab = tab;
    return foldLeft(false);
  }
  if (tab === m.leftTab) return foldLeft(true);
  selectLeftTab(tab);
}

// ---- artifacts ----------------------------------------------------------------------

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The list is read again when the domain's workers or updates move, since workers write artifacts. */
function syncArtifacts(domain: TodayDomain): void {
  const m = modal!;
  const sig = JSON.stringify([domain.updates?.latest?.id, domain.workers.map((w) => [w.updatedAt, w.busy]), domain.updatedAt, domain.recap?.state, domain.status]);
  if (sig === m.arts.sig) return;
  m.arts.sig = sig;
  void loadArtifacts();
}

async function loadArtifacts(): Promise<void> {
  const m = modal;
  if (!m) return;
  const token = ++m.arts.token;
  try {
    const res: { artifacts: ArtifactInfo[]; dir: string } = await getJSON("/api/jarvis/artifacts?id=" + encodeURIComponent(m.domainId));
    if (modal !== m || token !== m.arts.token) return;
    m.arts.list = res.artifacts;
    m.arts.dir = res.dir;
    m.arts.error = "";
  } catch (e) {
    if (modal !== m || token !== m.arts.token) return;
    m.arts.error = (e as Error).message;
    // The next poll tries again.
    m.arts.sig = "";
  }
  paintArts();
}

/** Repaint the Artifacts panel when what it shows changed. An open new-note form is left alone. */
function paintArts(): void {
  const m = modal;
  const domain = currentDomain();
  if (!m || !domain) return;
  const a = m.arts;
  if (a.mode !== "view") return;
  const sig = JSON.stringify([a.list, a.dir, a.error, domain.recap, domain.status, domain.workers.length, Math.floor(Date.now() / 60_000)]);
  region("arts", sig, () => paintList(domain));
}

function paintList(domain: TodayDomain): void {
  const m = modal!;
  const a = m.arts;
  const now = Date.now();
  const hasRecap = !!a.list?.some((i) => sameName(i.name, RECAP_NAME));
  const recap = recapLine(domain, hasRecap);
  const recapHtml = recap
    ? `<div class="tm-recap tone-${recap.tone}" role="status">
        ${recap.busy ? '<span class="spinner"></span>' : svg(recap.tone === "warn" ? "warning" : "sparkle")}
        <span class="tm-recap-text">${esc(recap.text)}</span>
        ${recap.action ? `<button type="button" class="btn sm ghost" data-act="art-recap">${esc(recap.action)}</button>` : ""}
      </div>`
    : "";
  let body: string;
  if (!a.list) {
    body = a.error
      ? `<p class="tm-muted err">Couldn't read the artifacts: ${esc(a.error)}</p>`
      : `<p class="tm-muted"><span class="spinner"></span> Loading artifacts…</p>`;
  } else {
    body = `<ul class="tm-art-list">${a.list
      .map((i) => {
        const role = artifactRole(i.name);
        return `<li><button type="button" class="tm-art" data-act="art-open" data-name="${esc(i.name)}" title="Open ${esc(i.name)} in the Artifacts window">
            <span class="tm-art-icon">${svg(sameName(i.name, RECAP_NAME) ? "sparkle" : isImageName(i.name) ? "image" : "file")}</span>
            <span class="tm-art-name">${esc(i.name)}</span>
            ${role ? `<span class="tm-art-role">${esc(role)}</span>` : ""}
            <span class="tm-art-meta">${esc(formatBytes(i.size))} · ${esc(agoPhrase(i.modifiedAt, now))}</span>
          </button></li>`;
      })
      .join("")}</ul>`;
  }
  m.artsEl.innerHTML = `
    <div class="tm-art-bar">
      <p class="tm-art-intro">Shared by you and this domain's workers.</p>
      <button type="button" class="btn sm ghost" data-act="art-folder" title="Open the Artifacts folder in File Explorer">${svg("folder")}<span>Open folder</span></button>
      <button type="button" class="btn sm ghost" data-act="art-new">${svg("add")}<span>New note</span></button>
    </div>
    ${recapHtml}
    ${body}
    ${a.dir ? `<p class="tm-path" title="${esc(a.dir)}">${esc(a.dir)}</p>` : ""}`;
}

/** Leave the new-note form for the list, repainting it. */
function toView(): void {
  const m = modal!;
  m.arts.mode = "view";
  delete m.sigs.arts;
  paintArts();
}

function startNewArt(): void {
  const m = modal!;
  const name = nextArtifactName((m.arts.list || []).map((i) => i.name));
  m.arts.mode = "new";
  m.artsEl.innerHTML = `
    <form class="tm-art-new" data-form="art-new">
      <label class="rp-label" for="tm-art-name">New note</label>
      <input id="tm-art-name" class="ask-q jv-field" value="${esc(name)}" maxlength="80" spellcheck="false" autocomplete="off">
      <p class="tm-muted">A file in this domain's Artifacts, like design.md or findings.md. Workers can read it too.</p>
      <div class="tm-note-actions">
        <button type="button" class="btn sm ghost" data-act="art-new-cancel">Cancel</button>
        <button type="submit" class="btn sm accent" data-act="art-create">Create</button>
      </div>
    </form>`;
  const input = m.artsEl.querySelector<HTMLInputElement>("input")!;
  input.focus();
  input.setSelectionRange(0, name.lastIndexOf("."));
}

function cancelNewArt(): void {
  const m = modal!;
  toView();
  m.artsEl.querySelector<HTMLElement>("[data-act='art-new']")?.focus();
}

/** Make the note, then write it in the domain's Artifacts window. */
async function createArt(form: HTMLFormElement): Promise<void> {
  const m = modal!;
  const name = form.querySelector<HTMLInputElement>("input")?.value.trim() || "";
  if (!name) return;
  await withButton(form.querySelector("button[type=submit]"), async () => {
    const res: { artifact: Artifact } = await postJSON("/api/jarvis/artifact", {
      id: m.domainId,
      name,
      content: newArtifactText(name),
      create: true,
    });
    openArtifactsWindow(m.domainId, res.artifact.name, true);
    if (modal !== m) return;
    toView();
    m.artsEl.querySelector<HTMLElement>("[data-act='art-new']")?.focus();
    void loadArtifacts();
  });
}

function renderTabs(domain: TodayDomain): void {
  const m = modal!;
  const done = domain.status === "done";
  const tabs = domain.workers
    .map((w) => {
      const s = workerState(shown(w));
      const selected = w.sessionId === m.sessionId;
      const name = workerName(w.label);
      return `<button type="button" class="tm-tab tone-${WORKER_TONE[s]}" role="tab" aria-selected="${selected}" aria-label="${esc(`${name}, ${WORKER_LABEL[s]}`)}" data-key="t:${esc(w.sessionId)}" data-tab="${esc(w.sessionId)}" title="${esc(`${WORKER_LABEL[s]}\n${w.label}\n${w.cwd}`)}">
          <span class="wdot" aria-hidden="true"></span><span class="wname">${esc(name)}</span>
        </button>`;
    })
    .join("");
  patchHtml(
    m.tabs,
    `${tabs}${
      done
        ? ""
        : `<button type="button" class="icon-btn tm-tab-add" data-act="start-worker" title="Start a worker on this domain" aria-label="Start a worker on this domain">${svg("add")}</button>`
    }`
  );
  m.tabs.hidden = !domain.workers.length;
}

function workerPickerState(w: TodayWorker): PickerState {
  const mode = w.mode || "interactive";
  return {
    model: w.model || "",
    effort: w.effort || "",
    currentModel: w.currentModel ?? null,
    currentEffort: w.currentEffort ?? null,
    catalog: modelCatalog(),
    busy: w.busy,
    switching: !!modal?.switching,
    who: workerName(w.label),
    approvals: approvalLevel(w),
    // The session's mode follows the saved one when the next turn starts.
    approvalsNextTurn: w.busy && !!w.currentMode && w.currentMode !== mode,
  };
}

function renderChatHead(domain: TodayDomain, w: TodayWorker | undefined, now: number): void {
  const m = modal!;
  if (!w) {
    m.chatHead.innerHTML = "";
    m.chatHead.hidden = true;
    return;
  }
  m.chatHead.hidden = false;
  const s = workerState(w);
  const status = [WORKER_LABEL[s], s === "working" && w.activity, agoPhrase(w.updatedAt, now)].filter(Boolean).join(" · ");
  const opening = new Set(["vscode", "vscode-insiders"].filter((ide) => m.openingIde.has(`${w.sessionId}:${ide}`)));
  const changes = domain.folder && w.cwd
    ? `title="See what ${esc(w.label)} changed, in its own window"`
    : `disabled title="${esc(w.label)} has no folder of its own yet"`;
  patchHtml(
    m.chatHead,
    `
    <span class="chat-folder tone-${WORKER_TONE[s]}" data-key="folder" title="${esc(`${status}\n${w.label}\n${w.cwd}`)}"><span class="wdot" role="img" aria-label="${esc(status)}"></span><span>${esc(workerName(w.label))}</span></span>
    <span class="chat-actions" data-key="actions">
      <button type="button" class="icon-btn" data-act="remove-worker" title="Remove ${esc(w.label)}" aria-label="Remove ${esc(w.label)}">${svg("trash")}</button>
    </span>
    <div class="tm-ide-actions" data-key="ide-actions:${esc(w.sessionId)}" role="group" aria-label="Open ${esc(w.label)}'s workspace">
      <button type="button" class="btn sm ghost" data-act="view-changes" ${changes}>${svg("diff")}<span>View changes</span></button>
      ${idePickerHtml({ id: "tm-open-in", action: "open-workspace", workspace: w.cwd, opening })}
    </div>`
  );
}

/** The worker's model, effort and approvals, over the composer. */
function renderPicker(w: TodayWorker | undefined): void {
  const m = modal!;
  m.pane.tools.hidden = !w;
  if (!w) {
    m.pane.tools.innerHTML = "";
    return;
  }
  patchHtml(m.pane.tools, modelPickerHtml(workerPickerState(w)));
}

/** The model, effort or approvals picked over the composer: the worker switches now, or when its turn ends. */
function onWorkerPick(e: Event): void {
  const m = modal;
  const select = (e.target as HTMLElement).closest<HTMLSelectElement>("select[data-model-pick]");
  const w = currentWorker();
  if (!m || !select || !w || m.switching) return;
  if (select.dataset.modelPick === "approvals") return pickApprovals(m, w, select.value as ApprovalLevel);
  const now = workerPickerState(w);
  const choice = select.dataset.modelPick === "model" ? nextChoice(now, select.value) : { model: now.model, effort: select.value };
  if (choice.model === now.model && choice.effort === now.effort) return;
  const sessionId = w.sessionId;
  m.switching = true;
  render();
  void postJSON("/api/jarvis/workers/model", { sessionId, model: choice.model, effort: choice.effort })
    .then((res: { model: string; effort: string; deferred: boolean }) => {
      const label = res.model ? `${res.model}${res.effort ? ` (${effortLabel(res.effort).toLowerCase()} effort)` : ""}` : "the Copilot default";
      toast(
        res.deferred
          ? `${workerName(w.label)} switches to ${label} when this turn ends`
          : res.model
            ? `${workerName(w.label)} now uses ${label}`
            : `${workerName(w.label)} uses the Copilot default from its next session`,
        "ok"
      );
    })
    .catch((err: Error) => toast(`Could not change ${workerName(w.label)}'s model: ${err.message}`, "err"))
    .finally(() => pickSettled(m));
}

const APPROVALS_TOAST: Record<ApprovalLevel, [now: string, later: string]> = {
  ask: ["now asks before edits", "asks before edits once this turn ends"],
  auto: ["now edits without asking", "edits without asking once this turn ends"],
  plan: ["now plans first", "plans first once this turn ends"],
  autopilot: ["is now on autopilot", "goes on autopilot once this turn ends"],
};

/** The approvals picked: asking before edits or not applies now; plan and autopilot from the next turn. */
function pickApprovals(m: Modal, w: TodayWorker, level: ApprovalLevel): void {
  if (level === approvalLevel(w)) return;
  m.switching = true;
  render();
  void postJSON("/api/jarvis/workers/approvals", { sessionId: w.sessionId, approvals: level })
    .then((res: { approvals: ApprovalLevel; deferred: boolean }) => toast(`${workerName(w.label)} ${APPROVALS_TOAST[res.approvals][res.deferred ? 1 : 0]}`, "ok"))
    .catch((err: Error) => toast(`Could not set ${workerName(w.label)} to ${approvalLabel(level)}: ${err.message}`, "err"))
    .finally(() => pickSettled(m));
}

async function pickSettled(m: Modal): Promise<void> {
  if (modal !== m) return;
  m.switching = false;
  // Repaint even if nothing changed, so a refused choice goes back to what's set.
  delete m.sigs.picker;
  await m.host.refresh();
  if (modal === m) render();
}

/** The last three folders of a path; the full path is in the tooltip. */
function shortPath(path: string): string {
  const parts = path.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts.length > 4 ? "…\\" + parts.slice(-3).join("\\") : path;
}

// ---- the conversation ---------------------------------------------------------------

function workerSig(w: TodayWorker): string {
  return `${w.busy}|${w.state}|${w.updatedAt}`;
}

/** Read the worker's transcript when it is new to the modal or a turn just ended. */
function syncLog(w: TodayWorker): void {
  const m = modal!;
  const log = m.logs.get(w.sessionId);
  if (log && (log.loading || w.busy || log.sig === workerSig(w))) return;
  if (log?.error && log.sig === workerSig(w)) return;
  void loadLog(w);
}

async function loadLog(w: TodayWorker): Promise<void> {
  const m = modal!;
  const prev = m.logs.get(w.sessionId);
  const token = ++logToken;
  const sig = workerSig(w);
  const askedAt = Date.now();
  m.logs.set(w.sessionId, { messages: prev?.messages || [], loading: true, error: "", sig, token });
  renderLog(currentDomain()!, currentWorker());
  try {
    const res: { messages: ChatMessage[] } = await getJSON("/api/jarvis/workers/log?sessionId=" + encodeURIComponent(w.sessionId));
    if (modal !== m || m.logs.get(w.sessionId)?.token !== token) return;
    const messages = res.messages || [];
    m.logs.set(w.sessionId, { messages, loading: false, error: "", sig, token });
    // What the turn showed live is in the transcript now; anything newer stays until the next read.
    m.seen.set(w.sessionId, settleSeen(m.seen.get(w.sessionId) || [], messages, askedAt));
    const pending = m.pending.get(w.sessionId);
    if (pending && !pendingShown(messages, pending)) m.pending.delete(w.sessionId);
    void loadCommands(w.sessionId);
  } catch (e) {
    if (modal !== m || m.logs.get(w.sessionId)?.token !== token) return;
    m.logs.set(w.sessionId, { messages: prev?.messages || [], loading: false, error: (e as Error).message, sig, token });
  }
  render();
}

function loadCommands(sessionId: string, force = false): Promise<void> {
  const m = modal!;
  const known = m.commands.get(sessionId);
  if (known?.loading) return known.loading;
  if (known?.list && !force) return Promise.resolve();
  const entry: Commands = { list: known?.list || null, loading: null, error: "" };
  entry.loading = getJSON("/api/jarvis/workers/commands?sessionId=" + encodeURIComponent(sessionId))
    .then((res: { commands: ChatCommand[] }) => {
      entry.list = res.commands || [];
      entry.error = "";
    })
    .catch((e: Error) => {
      entry.error = e.message;
    })
    .finally(() => {
      entry.loading = null;
      if (modal === m && m.sessionId === sessionId) refreshPopup();
    });
  m.commands.set(sessionId, entry);
  return entry.loading;
}

function renderLog(domain: TodayDomain, w: TodayWorker | undefined): void {
  const m = modal!;
  if (!w) {
    region("log", JSON.stringify(["none", domain.status]), () =>
      paintChatLog(m.log, {
        session: "",
        items: [],
        empty:
          domain.status === "done"
            ? emptyHtml("No workers", "Reopen the domain to start one.")
            : emptyHtml(
                "No worker on this domain yet",
                "A worker is a Copilot session in a repo folder with your skills and setup. Chat with it here, and type <code>/</code> for commands and skills.",
                `<button type="button" class="btn sm accent" data-act="start-worker">${svg("play")}<span>Start a worker</span></button>`
              ),
      })
    );
    return;
  }
  const log = m.logs.get(w.sessionId);
  const notes = notesBySession.get(w.sessionId) || [];
  // The transcript, plus what the turn in flight has added (read live).
  const messages = withTurn(log?.messages || [], m.seen.get(w.sessionId) || []);
  // The conversation has the message the user sent: it shows there, not as sent.
  if (m.pending.has(w.sessionId) && !pendingShown(messages, m.pending.get(w.sessionId)!)) m.pending.delete(w.sessionId);
  const pending = m.pending.get(w.sessionId) || null;
  const showPending = !!pending;
  const s = workerState(w);
  const spec: ChatLogSpec = {
    // Each worker's conversation opens at its latest message.
    session: w.sessionId,
    items: chatItems(messages, notes),
    loading: !!log?.loading && !messages.length,
    notice: log?.error
      ? errorOutHtml(
          `<p>Couldn't load the conversation: ${esc(log.error)}</p><button type="button" class="btn sm ghost" data-act="log-retry">Retry</button>`
        )
      : "",
    sending: showPending && pending ? pending.text : null,
    sendingImages: showPending ? pending?.images : undefined,
    sendingAccepted: !!pending?.accepted,
    steered: w.steered || [],
    busy: w.busy,
    partial: w.partial,
    thinking: activityLine(w.activity),
    trailer:
      s === "error" && w.summary
        ? errorOutHtml(`<p>${esc(workerName(w.label))} failed: ${esc(w.summary)}</p>${mutedHtml("Send a message to try again.")}`)
        : s === "stopped"
          ? mutedHtml("Stopped. Send a message to continue.")
          : "",
    queued: w.queue || [],
    queueHeld: !!w.queueHeld,
    canSteer: !!w.canSteer,
    empty: mutedHtml("No messages yet."),
  };
  region("log", `${w.sessionId}|${chatLogSig(spec)}`, () => paintChatLog(m.log, spec));
}

function renderRequests(w: TodayWorker | undefined): void {
  const m = modal!;
  patchHtml(
    m.requests,
    w?.requests.length
      ? `<div data-key="s:${esc(w.sessionId)}" data-session="${esc(w.sessionId)}">${w.requests.map((r) => requestCardHtml(w.label, r, answerDrafts.get(`ans:${r.id}`) || "")).join("")}</div>`
      : ""
  );
  m.requests.hidden = !w?.requests.length;
}

function renderComposer(domain: TodayDomain, w: TodayWorker | undefined): void {
  const m = modal!;
  const done = domain.status === "done";
  m.pane.form.querySelector<HTMLButtonElement>(".chat-stop")!.hidden = !w?.busy;
  setComposer(m.pane, {
    placeholder: done
      ? "Reopen the domain to message its workers"
      : !w
        ? "Start a worker to chat"
        : w.busy
          ? `Queue a message for ${workerName(w.label)}, or send it now…`
          : `Message ${workerName(w.label)}… Type / for commands and skills`,
    disabled: !w || done,
    busy: m.sending,
    working: !!w?.busy,
    canSteer: !!w?.canSteer,
  });
  renderHint(w);
}

function renderHint(w: TodayWorker | undefined): void {
  const m = modal!;
  if (m.hintError) return setHint(m.pane, m.hintError, true);
  const images = m.sessionId ? trayNote(imageDrafts.get(m.sessionId)?.items || []) : null;
  if (images) return setHint(m.pane, images);
  const list = m.sessionId ? m.commands.get(m.sessionId)?.list : null;
  const typed = list ? resolveCommand(list, m.input.value) : null;
  if (typed) {
    const c = typed.command;
    return setHint(m.pane, `/${c.name}${c.hint ? ` ${c.hint}` : ""}${c.description ? ` · ${c.description}` : ""}`);
  }
  setHint(
    m.pane,
    w?.requests.some((r) => !r.side)
      ? `${workerName(w.label)} is waiting on you. Answer above, or Enter to queue a message.`
      : w?.busy
        ? "Enter queues it for after this turn · Ctrl+Enter sends it now · /usage and other commands still run"
        : "Enter to send · Shift+Enter for a new line · / for commands and skills"
  );
}

// ---- the "/" list -------------------------------------------------------------------

function refreshPopup(): void {
  const m = modal;
  if (!m || !m.sessionId || m.input.disabled || document.activeElement !== m.input) return hidePopup();
  const text = m.input.value;
  const query = slashQuery(text);
  const entry = m.commands.get(m.sessionId);
  if (query !== null) {
    if (!entry?.list) {
      if (!entry?.loading && !entry?.error) void loadCommands(m.sessionId);
      return showPopupMessage(entry?.error ? `Couldn't load commands: ${entry.error}` : "Loading commands and skills…", !!entry?.error);
    }
    const items = matchCommands(entry.list, query);
    const prev = m.popup?.mode === "commands" ? m.popup.items[m.popup.index]?.name : undefined;
    const index = Math.max(0, items.findIndex((c) => c.name === prev));
    m.popup = items.length ? { mode: "commands", items, index } : null;
    return items.length ? paintPopup() : showPopupMessage(`No command or skill matches /${query}.`, false);
  }
  // "/name partial": the command's own choices, like /mcp show.
  const choice = /^\/([\w.:-]+) ([\w.:-]*)$/.exec(text.trimStart());
  const command = choice && entry?.list ? resolveCommand(entry.list, `/${choice[1]}`)?.command : undefined;
  if (command?.choices.length) {
    const typed = choice![2].toLowerCase();
    const items = command.choices.filter((c) => c.name.toLowerCase().startsWith(typed));
    if (items.length && !(items.length === 1 && items[0].name.toLowerCase() === typed)) {
      m.popup = { mode: "choices", command, items, index: 0 };
      return paintPopup();
    }
  }
  hidePopup();
}

function showPopupMessage(text: string, error: boolean): void {
  const m = modal!;
  m.popup = null;
  m.popupEl.innerHTML = `<p class="chat-pop-msg${error ? " err" : ""}">${esc(text)}</p>`;
  m.popupEl.hidden = false;
  announce(text);
}

function hidePopup(): void {
  const m = modal;
  if (!m) return;
  m.popup = null;
  m.popupEl.hidden = true;
  m.popupEl.innerHTML = "";
  m.sr.textContent = "";
}

/** The highlighted item for screen readers; the list itself can't take focus from the box. */
function announce(text: string): void {
  const m = modal!;
  if (m.sr.textContent !== text) m.sr.textContent = text;
}

function paintPopup(): void {
  const m = modal!;
  const p = m.popup;
  if (!p) return hidePopup();
  m.popupEl.innerHTML = slashPopupHtml(p, "tm");
  m.popupEl.hidden = false;
  announce(slashPopupLabel(p));
  m.popupEl.querySelector<HTMLElement>(".chat-pop-item.active")?.scrollIntoView({ block: "nearest" });
}

/** Put the picked item in the box. Returns true when it is complete enough to send. */
function pick(index: number): boolean {
  const m = modal!;
  const p = m.popup;
  if (!p) return false;
  if (p.mode === "commands") {
    const c = p.items[index];
    if (!c) return false;
    m.input.value = `/${c.name} `;
    hidePopup();
    autoSize(m.input);
    renderHint(currentWorker());
    if (c.choices.length) refreshPopup();
    return !c.hint && !c.required && !c.choices.length;
  }
  const choice = p.items[index];
  if (!choice) return false;
  m.input.value = `/${p.command.name} ${choice.name}`;
  hidePopup();
  autoSize(m.input);
  renderHint(currentWorker());
  return true;
}

// ---- sending ------------------------------------------------------------------------

function addNote(sessionId: string, note: ChatNote): void {
  const list = [...(notesBySession.get(sessionId) || []), note].slice(-NOTES_KEPT);
  notesBySession.set(sessionId, list);
}

function errorNote(command: string, text: string): ChatNote {
  return { id: `n${++noteSeq}`, at: nowIso(), kind: "error", command, text, markdown: false, url: null, choiceCommand: "", options: [] };
}

/** The side chat on a worker's session. */
function workerSide(w: TodayWorker): SideChatTarget {
  const sessionId = w.sessionId;
  return {
    key: WORKER_SIDE + sessionId,
    owner: sessionId,
    name: workerName(w.label),
    configuration: () => workerPickerState(w),
    ask: (question, history, thread, selection, images, replyId) =>
      postJSON("/api/jarvis/workers/btw", { sessionId, question, history, thread, selection, replyId, ...(images.length ? { images } : {}) }, { timeoutMs: 0 }),
  };
}

/**
 * Send what's typed (or `textOverride`). While the worker works, a message is queued for
 * after its turn, or with "now" (Ctrl+Enter, Send now) steered into it; commands run as before.
 * "/btw" typed in the box goes to the side chat, even while a message is on its way.
 */
async function submit(textOverride?: string, how: "send" | "now" = "send"): Promise<void> {
  const m = modal;
  const domain = currentDomain();
  const w = currentWorker();
  if (!m || !domain || !w) return;
  const typed = textOverride === undefined;
  const raw = typed ? m.input.value : textOverride;
  const aside = typed ? asideQuestion(raw) : null;
  if (aside !== null) {
    // The tray's images go with the side question, or wait in the side chat's tray for one.
    const tray = imageDrafts.get(w.sessionId);
    if (tray?.uploading) return toast("An image is still uploading. Ask once it's in.", "err");
    m.input.value = "";
    draftsBySession.delete(w.sessionId);
    autoSize(m.input);
    hidePopup();
    // A quoted passage goes with the side question.
    m.side.ask(aside ? withQuote(m.quote.take(), aside) : aside, tray?.take() || []);
    return;
  }
  if (m.sending) return;
  // Images go with what's typed in the box, not with a chip or a picked command.
  const draft = typed ? (imageDrafts.get(w.sessionId) ?? null) : null;
  let intent = composerIntent(raw);
  if (intent.kind === "empty" && !draft?.ready.length) return;
  if (domain.status === "done") return;
  if (intent.kind === "command" && draft?.items.length) {
    m.hintError = "Commands can't carry images. Remove them, or send them with a message.";
    renderHint(w);
    return;
  }
  if (draft?.uploading) return toast("An image is still uploading. Send once it's in.", "err");
  if (intent.kind === "empty") intent = { kind: "message", text: "" };
  const mode = intent.kind === "message" && w.busy ? (how === "now" ? "now" : "queue") : undefined;
  if (mode === "now" && w.requests.some((r) => !r.side)) {
    m.hintError = `${workerName(w.label)} is waiting on you. Answer above first, or Enter to queue it.`;
    renderHint(w);
    return;
  }
  const sessionId = w.sessionId;
  const taken = intent.kind === "message" ? draft?.take() || [] : [];
  const images: ChatImage[] = taken.map((d) => ({ id: d.id!, name: d.name }));
  // A passage quoted from a reply goes with what's typed, not with a chip or a command.
  const quote = typed && intent.kind === "message" ? m.quote.take() : "";
  const run = typed && intent.kind === "message" ? m.runContext.take() : "";
  const text = withQuote(quote, run ? `[Validation run]\n${run}\n\n${intent.text}` : intent.text);
  m.sending = true;
  m.hintError = "";
  hidePopup();
  if (typed) {
    m.input.value = "";
    draftsBySession.delete(sessionId);
    autoSize(m.input);
  }
  try {
    if (intent.kind === "message") {
      // A queued message shows in the queue, and one sent now as sent mid-turn, once Today reloads.
      const withImages = images.length ? { images } : {};
      if (!mode) m.pending.set(sessionId, { text, at: Date.now(), accepted: false, ...withImages });
      render();
      const res: { result?: string } = await postJSON("/api/jarvis/workers/message", { sessionId, text, ...(mode ? { mode } : {}), ...withImages });
      draft?.release(taken);
      // Sent: it reads as sent, and the turn it started is followed from here. (The turn may also
      // have ended on the way, so a queued or steered message became a new turn.)
      if (res.result === "sent") {
        const had = m.pending.get(sessionId);
        m.pending.set(sessionId, { text, at: had?.at ?? Date.now(), accepted: true, ...withImages });
      }
      if (mode === "now" && res.result === "queued") toast(`${workerName(w.label)} was starting its turn, so this is queued to run after it.`, "ok");
      if (res.result === "queued" || res.result === "steered") announce(res.result === "queued" ? "Queued for after this turn" : "Sent into this turn");
    } else {
      render();
      const res: { outcome: CommandOutcome } = await postJSON("/api/jarvis/workers/command", { sessionId, text: intent.text });
      if (res.outcome.kind === "sent") m.pending.set(sessionId, { text: res.outcome.display, at: Date.now(), accepted: true });
      const note = noteFromOutcome(res.outcome, intent.text, `n${++noteSeq}`, nowIso());
      if (note) addNote(sessionId, note);
      // A model switch shows in the header once Today reloads.
    }
  } catch (e) {
    m.pending.delete(sessionId);
    draft?.restore(taken);
    if (quote && modal === m && m.sessionId === sessionId) m.quote.restore(quote);
    else if (quote && !quotesBySession.has(sessionId)) quotesBySession.set(sessionId, quote);
    if (run && modal === m && m.sessionId === sessionId) m.runContext.restore(run);
    else if (run && !runsBySession.has(sessionId)) runsBySession.set(sessionId, run);
    addNote(sessionId, errorNote(intent.kind === "command" ? intent.text : "Message not sent", (e as Error).message));
    if (typed && modal === m && m.sessionId === sessionId && !m.input.value) {
      m.input.value = raw.trim();
      autoSize(m.input);
    }
  } finally {
    if (modal === m) {
      m.sending = false;
      render();
    }
  }
  await m.host.refresh();
}

// ---- actions ------------------------------------------------------------------------

async function withButton(button: HTMLElement | null, run: () => Promise<unknown>): Promise<void> {
  const m = modal;
  // Disabling the focused button drops focus to the page; it comes back afterwards.
  const key = m && button && button === document.activeElement ? focusKey(button) : null;
  if (button instanceof HTMLButtonElement) button.disabled = true;
  try {
    await run();
  } catch (e) {
    toast((e as Error).message, "err");
  } finally {
    if (button instanceof HTMLButtonElement) button.disabled = false;
    if (key && modal === m) {
      const active = document.activeElement;
      if (!active || active === document.body || !m!.dialog.contains(active)) restoreFocus(key);
    }
  }
}

function confirmRemoveWorker(w: TodayWorker): void {
  const m = modal!;
  const domain = currentDomain();
  const ownFolder = !!domain?.folder;
  const dialog = openActionDialog({
    title: "Remove worker",
    loc: workerName(w.label),
    body: ownFolder
      ? `<p class="pa-note">Stops <strong title="${esc(w.label)}">${esc(workerName(w.label))}</strong>, deletes its Copilot session, and deletes its folder <code>${esc(w.cwd)}</code> with its worktrees and their local branches. Branches it already pushed stay in Azure DevOps.</p><p class="pa-note jt-changes" hidden></p>`
      : `<p class="pa-note">Stops <strong title="${esc(w.label)}">${esc(workerName(w.label))}</strong> and deletes its Copilot session. Files it changed in <code>${esc(w.cwd)}</code> stay as they are.</p>`,
    confirmLabel: "Remove",
    danger: true,
    onConfirm: async () => {
      await postJSON("/api/jarvis/workers/remove", { sessionId: w.sessionId });
      notesBySession.delete(w.sessionId);
      draftsBySession.delete(w.sessionId);
      quotesBySession.delete(w.sessionId);
      if (modal === m) {
        m.logs.delete(w.sessionId);
        m.commands.delete(w.sessionId);
        m.pending.delete(w.sessionId);
        m.seen.delete(w.sessionId);
        if (m.sessionId === w.sessionId) {
          m.sessionId = null;
          m.input.value = "";
          selectedByDomain.delete(m.domainId);
        }
      }
      await m.host.refresh();
    },
  });
  if (ownFolder) void warnUnsaved(dialog, `sessionId=${encodeURIComponent(w.sessionId)}`);
}

function onClick(e: MouseEvent): void {
  const m = modal;
  const domain = currentDomain();
  if (!m || !domain) return;
  const target = e.target as HTMLElement;
  if (target.closest("a[href]")) return;
  if (target.closest('[data-act="tm-fold"]')) return foldLeft(!leftFolded);
  if (copyReview(target)) return;
  const pickNode = target.closest<HTMLElement>("[data-pick]");
  if (pickNode) {
    e.preventDefault();
    if (pick(Number(pickNode.dataset.pick))) void submit();
    m.input.focus();
    return;
  }
  const tab = target.closest<HTMLElement>("[data-tab]");
  if (tab) return selectWorker(tab.dataset.tab || "");
  const ltab = target.closest<HTMLElement>("[data-ltab]");
  if (ltab) return clickLeftTab(ltab.dataset.ltab as LeftTab);
  const run = m.log.contains(target) ? target.closest<HTMLElement>("[data-run]") : null;
  if (run) return void submit(run.dataset.run || "");
  const w = currentWorker();
  const draftButton = target.closest<HTMLElement>("[data-draft-action]");
  if (draftButton && w) {
    void withButton(draftButton, async () => {
      try { toast(await submitDraftDecision(draftButton, w.sessionId), "ok"); }
      finally { await m.host.refresh(); }
    });
    return;
  }
  // The worker's queue: send a message now, or take it out.
  const queued = m.log.contains(target) ? target.closest<HTMLElement>("[data-queue-send], [data-queue-remove]") : null;
  if (queued && w) {
    const sending = queued.dataset.queueSend !== undefined;
    void withButton(queued, async () => {
      await postJSON(sending ? "/api/jarvis/workers/queue/send" : "/api/jarvis/workers/queue/remove", {
        sessionId: w.sessionId,
        id: sending ? queued.dataset.queueSend : queued.dataset.queueRemove,
      });
      await m.host.refresh();
    });
    return;
  }
  const decision = target.closest<HTMLElement>("[data-decide]");
  if (decision && w) {
    const requestId = decision.closest<HTMLElement>("[data-request]")?.dataset.request;
    if (requestId) {
      void withButton(decision, async () => {
        await postJSON("/api/jarvis/workers/decide", { sessionId: w.sessionId, requestId, decision: decision.dataset.decide });
        await m.host.refresh();
      });
    }
    return;
  }
  const choice = target.closest<HTMLElement>("[data-choice]");
  if (choice && w) {
    const requestId = choice.closest<HTMLElement>("[data-request]")?.dataset.request;
    if (requestId) {
      void withButton(choice, async () => {
        await postJSON("/api/jarvis/workers/message", { sessionId: w.sessionId, requestId, text: choice.dataset.choice });
        await m.host.refresh();
      });
    }
    return;
  }
  const reposButton = target.closest<HTMLElement>("[data-repos]");
  if (reposButton && w) {
    const requestId = reposButton.closest<HTMLElement>("[data-request]")?.dataset.request;
    const repos = reposFromCard(reposButton);
    if (!requestId || !repos) return;
    if (reposButton.dataset.repos === "confirm" && !repos.length) return void toast("Check at least one repository, or choose None.", "err");
    void withButton(reposButton, async () => {
      await postJSON("/api/jarvis/workers/repos", { sessionId: w.sessionId, requestId, repos });
      await m.host.refresh();
    });
    return;
  }
  const shipButton = target.closest<HTMLElement>("[data-ship]");
  if (shipButton && w) {
    if (shipButton.dataset.ship === "view") return void window.open(`/code.html?worker=${encodeURIComponent(w.sessionId)}`, `code-${w.sessionId}`);
    const requestId = shipButton.closest<HTMLElement>("[data-request]")?.dataset.request;
    const pick = shipFromCard(shipButton);
    if (!requestId || !pick) return;
    void withButton(shipButton, async () => {
      const res = await postJSON("/api/jarvis/workers/ship", { sessionId: w.sessionId, requestId, ...pick });
      if (pick.decision !== "back") toast(shipToastText(pick.decision, res), "ok");
      await m.host.refresh();
    });
    return;
  }
  const node = target.closest<HTMLElement>("[data-act]");
  if (!node) return;
  switch (node.dataset.act) {
    case "close":
      return dismiss();
    case "tm-side": {
      const side = node.dataset.side === "chat" ? "chat" : "left";
      setSide(side);
      if (side === "chat" && m.sessionId && !m.input.disabled) m.input.focus();
      return;
    }
    case "done":
    case "reopen":
      return void withButton(node, async () => {
        await postJSON("/api/jarvis/domains/update", { id: domain.id, status: node.dataset.act === "done" ? "done" : "open" });
        await m.host.refresh();
      });
    case "delete-domain":
      return m.host.deleteDomain(domain);
    case "start-worker":
      return m.host.startWorker(domain);
    case "view-changes":
      if (w && domain.folder) window.open(`/code.html?worker=${encodeURIComponent(w.sessionId)}`, `code-${w.sessionId}`);
      return;
    case "open-workspace": {
      if (!w) return;
      const ide = node.dataset.ide;
      const key = `${w.sessionId}:${ide}`;
      if (m.openingIde.has(key)) return;
      return void withButton(node, async () => {
        m.openingIde.add(key);
        render();
        try {
          await postJSON("/api/jarvis/workers/ide", { sessionId: w.sessionId, ide });
          toast(`Opened ${workerName(w.label)}'s workspace in ${ide === "vscode-insiders" ? "VSCode Insiders" : "VSCode"}.`, "ok");
        } finally {
          m.openingIde.delete(key);
          if (modal === m) render();
        }
      });
    }
    case "stop":
      return void (w && withButton(node, async () => {
        await postJSON("/api/jarvis/workers/stop", { sessionId: w.sessionId });
        await m.host.refresh();
      }));
    case "remove-worker":
      return void (w && confirmRemoveWorker(w));
    case "log-retry":
      return void (w && loadLog(w));
    case "art-open":
      return openArtifactsWindow(domain.id, node.dataset.name || null);
    case "art-folder":
      return void withButton(node, async () => {
        await postJSON("/api/jarvis/artifacts/open-folder", { id: domain.id });
      });
    case "art-new":
      return startNewArt();
    case "art-new-cancel":
      return cancelNewArt();
    case "art-recap":
      return void withButton(node, async () => {
        await postJSON("/api/jarvis/recap", { id: domain.id });
        await m.host.refresh();
      });
    case "status-older": {
      const oldest = m.timeline.items?.[m.timeline.items.length - 1]?.id;
      return void (oldest && withButton(node, () => loadTimeline(oldest)));
    }
    case "pr-open": {
      const p = prOfNode(node);
      return void (p && openPrInApp(p, node));
    }
    case "pr-unlink": {
      const p = prOfNode(node);
      return void (p && unlinkPr(p, node));
    }
    case "pr-link":
      return showLinkForm(true);
    case "pr-link-cancel":
      return showLinkForm(false);
    case "pr-refresh":
      return void withButton(node, () => loadDevops(true));
    case "pr-finished":
      m.devops.showFinished = !m.devops.showFinished;
      return paintDevops(Date.now());
  }
}

function onSubmit(e: SubmitEvent): void {
  const m = modal;
  e.preventDefault();
  if (!m) return;
  const form = e.target as HTMLFormElement;
  if (form === m.form) return void submit();
  if (form.dataset.form === "art-new") return void createArt(form);
  if (form.dataset.form === "pr-link") return void linkPr();
  if (form.dataset.form === "status") {
    const text = m.statusInput.value.trim();
    if (!text) return;
    void withButton(form.querySelector("button[type=submit]"), async () => {
      await postJSON("/api/jarvis/status", { domainId: m.domainId, text });
      m.statusInput.value = "";
      await m.host.refresh();
    });
    return;
  }
  if (form.dataset.form === "answer") {
    const w = currentWorker();
    const area = form.querySelector<HTMLTextAreaElement>("textarea");
    const requestId = form.closest<HTMLElement>("[data-request]")?.dataset.request;
    const text = area?.value.trim() || "";
    if (!w || !area || !requestId || !text) return;
    void withButton(form.querySelector("button[type=submit]"), async () => {
      await postJSON("/api/jarvis/workers/message", { sessionId: w.sessionId, text, requestId });
      answerDrafts.delete(`ans:${requestId}`);
      await m.host.refresh();
    });
  }
}

function onInput(e: Event): void {
  const m = modal;
  if (!m) return;
  const field = e.target as HTMLElement;
  if (field === m.input) {
    if (m.sessionId) draftsBySession.set(m.sessionId, m.input.value);
    m.hintError = "";
    autoSize(m.input);
    refreshPopup();
    renderHint(currentWorker());
    return;
  }
  if (field instanceof HTMLTextAreaElement && field.dataset.draft) {
    answerDrafts.set(field.dataset.draft, field.value);
    autoSize(field);
  }
}

function onKeydown(e: KeyboardEvent): void {
  const m = modal;
  if (!m) return;
  const target = e.target as HTMLElement;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    if (closeIdePicker(m.dialog, true)) return;
    if (m.popup || !m.popupEl.hidden) return hidePopup();
    if (m.arts.mode === "new" && m.artsEl.contains(target)) return cancelNewArt();
    if (!m.dvLink.hidden && m.dvLink.contains(target)) return showLinkForm(false);
    if (m.validation?.escape(target)) return;
    if (m.prComments?.escape(target)) return;
    if (m.pane.root.contains(target) && m.side.escape()) return;
    return dismiss();
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "b" && !target.isContentEditable && !narrowDomain()) {
    e.preventDefault();
    return foldLeft(!leftFolded);
  }
  if (target.closest("[data-ltab]") && onLeftTabKey(e)) return;
  if (e.key === "Tab" && !m.embedded && !(target === m.input && m.popup)) return trapFocus(e);
  if (target === m.input) {
    const p = m.popup;
    if (p && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      p.index = (p.index + (e.key === "ArrowDown" ? 1 : -1) + p.items.length) % p.items.length;
      return paintPopup();
    }
    if (p && e.key === "Tab") {
      e.preventDefault();
      pick(p.index);
      return;
    }
    const key = composerKey(e);
    if (key) {
      e.preventDefault();
      if (p) {
        if (pick(p.index)) void submit();
        return;
      }
      return void submit(undefined, key === "steer" ? "now" : "send");
    }
    return;
  }
  // Enter sends in the answer boxes too; Shift+Enter adds a line.
  if (target.tagName === "TEXTAREA" && e.key === "Enter" && !e.shiftKey && !e.isComposing && target.closest("form[data-form='answer']")) {
    e.preventDefault();
    target.closest("form")!.requestSubmit();
  }
}

/**
 * Keys that land outside the sheet while it's on top (focus fell to the page):
 * Escape still closes it and Tab brings focus back in. A dialog opened over the
 * sheet handles its own keys.
 */
function onDocumentKey(e: KeyboardEvent): void {
  const m = modal;
  if (!m || m.dialog.contains(e.target as Node)) return;
  const overlays = document.querySelectorAll(".ask-overlay");
  if (overlays[overlays.length - 1] !== m.overlay) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    if (closeIdePicker(m.dialog, true)) return;
    closeDomainModal();
  } else if (e.key === "Tab") {
    e.preventDefault();
    m.dialog.focus();
  }
}

function trapFocus(e: KeyboardEvent): void {
  const m = modal!;
  const focusable = [...m.dialog.querySelectorAll<HTMLElement>("button, input, textarea, a[href], [tabindex='0']")].filter(
    (node) => !(node as HTMLButtonElement).disabled && node.offsetParent !== null
  );
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}
