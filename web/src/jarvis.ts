// The Workspace: Devis and the day's sections in columns, and a drawer over Devis's column.
//   Devis    — the Lead console, one persistent Copilot session that watches the Workspace and
//              keeps its history. "Today so far" is pinned over its thread. With what needs you
//              set to Devis's chat (Settings > Workspace), it shows in the thread too, as Devis's
//              own notices written by this page (needsChat.ts).
//   Sections — the day at a glance: Needs you (by default, its own panel), Domains, Pull Requests
//              (yours and reviews), Communication, Meetings, S360, the user's own to-dos and a
//              quick note. Each folds. The
//              to-dos and note belong to no day; Devis and the workers can read them when asked.
//   Layout   — every panel, Devis too, moves by its title bar (or Alt+arrows) to any place in any
//              column, a section can be a tab of another's, and the gaps drag to resize;
//              workspaceGrid.ts does that. On a narrow
//              window Devis stands alone and the sections are a sheet behind the Overview button.
//   Drawer   — fills Devis's column, the other columns staying in view: a domain (its timeline and
//              its Copilot workers), Communication (email and Teams chats), Meetings (recaps) or
//              S360 (your action items).
import { getJSON, postJSON, type ApiError } from "./api.js";
import { el } from "./dom.js";
import { esc } from "./util.js";
import { workerName } from "./workerName.js";
import { icon, type IconName } from "./icons.js";
import {
  autoSize,
  chatPaneHtml,
  chatPaneRefs,
  composerKey,
  emptyHtml,
  modelPickerHtml,
  mutedHtml,
  paintChatLog,
  setComposer,
  setHint,
  type ChatLogSpec,
  type ChatPane,
  type LogItem,
} from "./chatPane.js";
import {
  interleave,
  noticeContext,
  noticeLabel,
  noticeLine,
  noticeReceipts,
  noticeTime,
  readLedger,
  trackNotices,
  withAbout,
  type NoticeLedger,
  type NoticeOutcome,
  type NoticePart,
} from "./needsChat.js";
import { loadModelCatalog, modelCatalog } from "./modelCatalog.js";
import { SlashList, commandHint } from "./chatSlash.js";
import { NOTES_KEPT, composerIntent, noteFromOutcome, pendingShown, type ChatCommand, type ChatNote, type CommandOutcome } from "./domainChatModel.js";
import { SideChat, dropSideChat } from "./sideChat.js";
import { asideQuestion } from "./sideChatModel.js";
import { withQuote } from "./chatQuote.js";
import { QuoteDraft, quoteReplies } from "./chatQuoteUi.js";
import { ImageDraft, paintTray, trayNote, uploadWith, wireImages, type ChatImage } from "./chatImages.js";
import { stepsSig, type ChatStep } from "./chatSteps.js";
import { approvalLabel, effortLabel, nextChoice, type ApprovalLevel, type PickerState, type RunMode } from "./modelChoice.js";
import { MODEL_FIELDS, chosenModel, wireModelFields } from "./modelFields.js";
import { createTodoList, onTodosChanged, type TodoList } from "./todoList.js";
import { patchHtml } from "./patch.js";
import { toast } from "./toast.js";
import { state } from "./state.js";
import { openPrWindow } from "./prWindow.js";
import { openActionDialog } from "./prActions.js";
import { attachWorkItemPicker, type WorkItemPicker } from "./workItemPicker.js";
import { classifyQuery, type WorkItemOption } from "./workItemPickerModel.js";
import { sendPrsToCopilot, stopCopilotReviews } from "./bridge.js";
import { requestNotifyPermission } from "./notifyWatch.js";
import { closeDomainModal, openDomainModal, pruneDomainModalState, reposFromCard, requestCardHtml, shipFromCard, submitDraftDecision, updateDomainModal, warnUnsaved, type LeftTab, type DomainModalHost } from "./jarvisDomain.js";
import { copyReview } from "./reviewPreview.js";
import { focusValidation } from "./domainValidation.js";
import { ALL_SECTIONS, PANEL_NAME, isPanelId, isSection as isPanelSection, renamedSection, setNeedsPanel, type PanelId, type Section as PanelSection } from "./workspaceLayout.js";
import { afterFold, hideGrid, initGrid, isFlat, keyMove, relayout, revealPanel } from "./workspaceGrid.js";
import { meetingDetailHtml, meetingsHtml, meetingsRail, meetingsSig, meetingsSub, pruneMeetingsState, selectMeeting, toggleDay, toggleNote, type MeetingsView } from "./meetingsView.js";
import { pruneS360State, s360DetailHtml, s360ListHtml, s360Rail, s360Sig, s360Sub, selectS360, toggleS360Group, type S360View } from "./s360View.js";
import { s360Date, s360Roles, s360TodoKey, slaChip, type S360Item, type S360Need, type S360Status } from "./s360Model.js";
import {
  communicationDetailHtml,
  communicationHtml,
  communicationRail,
  communicationSig,
  communicationSub,
  pruneCommunicationState,
  revealConversation,
  selectConversation,
  toggleChatDay,
  toggleQuietMail,
  type CommunicationView,
} from "./communicationView.js";
import { openContextMenu, menuPoint, type ContextMenuEntry } from "./contextMenu.js";
import { copyText } from "./clipboard.js";
import { linkMenuEntries } from "./prLinks.js";
import { reviewPhase } from "./prReview.js";
import { prIdentity } from "./prPanelModel.js";
import { isOutlookLink, isTeamsLink, unseenRecaps, type ChatsInfo, type CommsChat, type CommsMail, type CommsMeeting, type MeetingScanInfo } from "./commsModel.js";
import {
  ALL_SERVICES,
  SECTIONS,
  WORKER_LABEL,
  WORKER_TONE,
  activityLine,
  ago,
  agoPhrase,
  askReviewLine,
  askerWhere,
  askersLine,
  askPr,
  cardPrs,
  dayStart,
  groupDomains,
  inService,
  needsItems,
  needTodo,
  oneLine,
  openTodoKeys,
  takenNeedKeys,
  prTodo,
  prTodoKey,
  prTodoTargets,
  s360Todo,
  commsNeedTitle,
  commsNeedWhere,
  commsNeedWho,
  type CommsNeed,
  serviceKey,
  domainNeeds,
  visibleNeeds,
  needLine,
  reconcileNote,
  narrativeLines,
  overviewFreshness,
  overviewSummary,
  prChipText,
  prCommentsChip,
  prBuildsChip,
  serviceOptions,
  domainFolderPreview,
  domainMeta,
  todayFingerprint,
  devisBannerText,
  devisCanShipNow,
  shipToastText,
  type DevisBanner,
  updateBannerText,
  type UpdateBanner,
  todayHasDomains,
  todaySummary,
  validationChip,
  validationChipTitle,
  validationFocus,
  validationNeeds,
  workerState,
  type BoardSection,
  type CommsAsk,
  type JarvisEvent,
  type NarrativePart,
  type NeedItem,
  type QuickNote,
  type SectionId,
  type Todo,
  type TodoSource,
  type TodayData,
  type TodayDomain,
  type TodayWorker,
  type WorkerRequest,
} from "./jarvisModel.js";
import { clearSearch, clearSelection, clickRow, contextIsSelectedRow, contextRow, initPrPanel, isSelecting, loadOlder, prAt, prPanelHtml, selectedPrs, selectionSize, setContextRow, setQuery, setSelecting, showMore, STOP_ALL, syncSelectionUi, toggleAll, toggleFilter, toggleFold, watchSentinel } from "./prPanel.js";
import { inboxItems, markPrRead } from "./inboxPanel.js";
import { matchNotificationPr } from "./inboxRoute.js";
import type { NeedsIn, PR } from "./types.js";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** When it was sent, from the session's events: Devis's notices are placed by it. */
  timestamp?: string;
  images?: ChatImage[];
  /** The tools and skills Devis used between two messages. */
  steps?: ChatStep[];
}

interface LeadChat {
  sessionId: string | null;
  messages: ChatMessage[];
  pending: boolean;
  partial: string;
  activity: string;
  error: string | null;
  /** The last turn was stopped by the user. */
  stopped?: boolean;
  /** The chosen model, or "" for the Copilot default. */
  model: string;
  /** The effort chosen with it, or "" for its default. */
  effort?: string;
  /** What the session is running now, when there is one. */
  currentModel: string | null;
  currentEffort?: string | null;
  /** Messages sent while a turn ran, waiting their turn. */
  queue?: Array<{ id: string; text: string; images?: ChatImage[] }>;
  queueHeld?: boolean;
  /** A message sent now goes into the running turn. */
  canSteer?: boolean;
  /** The session is still resuming after a launch; these are the messages as last read. */
  resuming?: boolean;
  /** How freely Devis works, and the mode its session is in now, when known. */
  approvals?: ApprovalLevel;
  currentMode?: RunMode | null;
}

export interface JarvisHooks {
  openSettings: () => void;
}

/** The day's sections (workspaceLayout.ts places them). Needs you is one only in the panel mode. */
type RailSection = PanelSection;
const RAIL_NAME = PANEL_NAME;
const isRailSection = isPanelSection;
/** Where what needs you shows: its own panel (the default) or Devis's notices in its chat. Settings > Workspace. */
let needsMode: NeedsIn = "panel";
const needsPanelOn = (): boolean => needsMode === "panel";
/** Where a worker's tool requests wait, in the words the start dialogs use. */
const toolsWait = (): string => (needsPanelOn() ? "wait for you under Needs you" : "wait for your OK in Devis's chat");
/** What opens in the drawer over Devis. */
type Drawer = { kind: "domain"; domainId: string; tab?: LeftTab } | { kind: "comms" } | { kind: "meetings" } | { kind: "s360" };

/** The rail's folded sections. */
const RAIL_FOLD_KEY = "adoPrOps.workspace.railFolded";
const SERVICE_KEY = "adoPrOps.jarvis.service";
const OVERVIEW_KEY = "adoPrOps.jarvis.overviewCollapsed";
/** When the user last opened Meetings: recaps after it make its badge. */
const MEETINGS_SEEN_KEY = "adoPrOps.workspace.meetingsSeen";
/** When the user last opened Communication: important chats that moved after it make its badge. */
const COMMUNICATION_SEEN_KEY = "adoPrOps.workspace.communicationSeen";
/** The quick note's unsaved edit, kept until it saves. */
const NOTE_DRAFT_KEY = "adoPrOps.workspace.noteDraft";
/** Devis's notices: the ones shown, and today's receipts (needsChat.ts NoticeLedger). */
const NOTICE_LEDGER_KEY = "adoPrOps.workspace.notices";
const FAST_MS = 1500;
const MID_MS = 4000;
const SLOW_MS = 8000;
const LEAD_MS = 1000;
/** While Devis answers: reads close together, so its reply flows in rather than landing in lumps. */
const LEAD_LIVE_MS = 400;
const NOTE_SAVE_MS = 700;
const NOTE_RETRY_MS = 5000;
const NOTE_MAX_CHARS = 50_000;
/** At this width and under, the rail is a sheet behind the Overview button. */
const sheetQuery = window.matchMedia("(max-width: 1023.98px)");

let hooks: JarvisHooks = { openSettings: () => {} };
let root: HTMLElement | null = null;
let visible = false;
let data: TodayData | null = null;
let loadError = "";
let prsLoaded = false;
let todayTimer = 0;
let todayToken = 0;
/** When the Today data in hand was asked for. */
let todayAskedAt = 0;
let lead: LeadChat | null = null;
let leadSent = "";
/** When leadSent was sent: an earlier message with the same words doesn't count as it. */
let leadSentAt = 0;
/** The images sent with leadSent. */
let leadSentImages: ChatImage[] = [];
/** Images waiting to go with the next message to Devis. */
let leadDraft: ImageDraft | null = null;
const uploadImage = uploadWith((path, body) => postJSON(path, body));
/** Something sent to Devis is on its way or starting its turn. */
const leadSending = (): boolean => !!leadSent || leadSentImages.length > 0;
let leadNote = "";
/** What slash commands answered in Devis's chat, kept in the thread after the message they followed. */
let leadCommandNotes: Array<{ note: ChatNote; after: string }> = [];
let leadNoteSeq = 0;
let leadSlash: SlashList;
/** The typed command's hint, shown under the box. */
let leadSlashHint = "";
let modelNote = "";
let modelSwitching = false;
let modelSig = "";
let leadSig = "";
let leadTimer = 0;
let leadToken = 0;
let service = readPref(SERVICE_KEY, ALL_SERVICES);
/** PRs whose Copilot review request is on its way to the queue. */
const queuing = new Set<string>();
/** PRs whose Copilot review is being stopped; STOP_ALL while Stop all runs. */
const stoppingReviews = new Set<string>();
const prKey = (pr: PR): string => JSON.stringify([pr.org, pr.project, pr.repoId, String(pr.id)]);
const drafts = new Map<string, string>();
let overviewCollapsed = readPref(OVERVIEW_KEY, "0") === "1";
let overviewRefreshing = false;
let railFolded = readRailFolded();

// The to-dos come with every Today poll; todoList.ts owns the list. A poll that was on its way
// while a to-do changed carries the list from before, so it's ignored: `todoList.rev` moves on each change.
let todoList: TodoList;

// The quick note: the saved copy, the user's unsaved edit and the saved copy it
// started from. A save names that version; if the note moved on meanwhile (Devis
// added to it), the save is refused and the edit is merged, never dropped.
let note: QuickNote | null = null;
let noteDraft: string | null = null;
let noteBase: QuickNote | null = null;
let noteSaving = false;
let noteLoading = false;
let noteTimer = 0;
let noteStashTimer = 0;
let noteRetryMs = NOTE_RETRY_MS;
let noteError = "";
let noteMerged = "";
/** The note as saved elsewhere, when it changed in a way that can't be merged. */
let noteConflict: QuickNote | null = null;
/** Saves this page sent, by id, with their text (the latest 20). */
const ownSaves = new Map<string, string>();
/** The save on its way now, as [id, text]. */
let noteSending: [string, string] | null = null;

let leadPane: ChatPane;
/** The Lead's side chat (/btw): over its thread, about its conversation. */
let leadSide: SideChat;
/** Part of a Devis reply quoted for the next message. */
let leadQuote: QuoteDraft;
/** The Lead's run state in the chat head, beside its model picker. */
let leadState: HTMLElement;
/** Where the model and effort picker is patched in. */
let leadPicker: HTMLElement;
let leadStop: HTMLButtonElement;
/** A message or queue action is on its way to the Lead. */
let leadPosting = false;
/** The center: Devis's chat, with the drawer over it. */
let center: HTMLElement;
let rail: HTMLElement;
/** The Overview button that opens the rail as a sheet on a narrow window, and its count of what's new. */
let railButton: HTMLButtonElement;
let railBadge: HTMLElement;
/** The needs line over Devis on a narrow window, with the Needs you panel. */
let needsBanner: HTMLElement;
let devisBannerEl: HTMLElement;
let updateBannerEl: HTMLElement;
/** "Today so far", pinned over Devis's thread so it stays in view while the chat scrolls. */
let overviewEl: HTMLElement;
/** Devis's line under the hello: what it watches. */
let leadWatch: HTMLElement;
/** "3 need you" in Devis's head: goes to the next notice that's open. */
let noticeCount: HTMLButtonElement;
/** Over the thread while open notices are scrolled out of view: goes to the nearest. */
let noticePill: HTMLButtonElement;
/** The last notice the head's count went to, to go on from. */
let noticeAt = "";
/** The notices the thread has shown, and the ones gone today (needsChat.ts). Kept per device. */
let noticeLedger: NoticeLedger = readNoticeLedger();
/** What the user did about a notice here, by its source, until the ask is gone. */
const noticeOutcomes = new Map<string, NoticeOutcome>();
/** The notice attached to the next message to Devis: its name, and what Devis reads about it. */
let leadAbout: { source: string; label: string; context: string } | null = null;
let needsBody: HTMLElement;
let needsCount: HTMLElement;
let domainsBody: HTMLElement;
let domainsCount: HTMLElement;
let prsBody: HTMLElement;
let prsCount: HTMLElement;
let prsSig = "";
let serviceSelect: HTMLSelectElement;
let commsRailBody: HTMLElement;
let commsRailCount: HTMLElement;
let meetRailBody: HTMLElement;
let meetRailCount: HTMLElement;
let s360RailBody: HTMLElement;
let s360RailCount: HTMLElement;
let todosBody: HTMLElement;
let todosCount: HTMLElement;
let noteBody: HTMLElement;
let statusLine: HTMLElement;
let daySig = "";
let domainsSig = "";
let overviewSig = "";

// The drawer over Devis: a domain, Communication or Meetings. Opening one from another keeps a way back.
let drawer: Drawer | null = null;
const drawerBack: Drawer[] = [];
let drawerLayer: HTMLElement;
let drawerEl: HTMLElement;
let drawerHead: HTMLElement;
let drawerTitle: HTMLElement;
let drawerMeta: HTMLElement;
let drawerActs: HTMLElement;
let drawerBackBtn: HTMLButtonElement;
let drawerBody: HTMLElement;
/** What had focus before the drawer opened, to go back to when it closes. */
let drawerReturn: HTMLElement | null = null;
/** Communication or Meetings shows the selected item rather than the list (a narrow drawer shows one). */
let ldDetail = false;

// Communication (Teams chats' and email summaries, communicationView.ts) and Meetings (meetings and
// their recaps, meetingsView.ts): today's few in the rail, everything in the drawer.
const meetingsView: MeetingsView = { meetings: null, status: null, error: "", scanning: false };
/** The meetings' version the list in hand was read at; the Today poll says when it moved on. */
let meetingsVersion: string | null = null;
let meetingsLoading: Promise<void> | null = null;
let meetingsRendered = "";
const commsView: CommunicationView = { chats: null, status: null, mail: null, mailStatus: null, error: "", scanning: false };
let chatsVersion: string | null = null;
let mailVersion: string | null = null;
let mailLoading: Promise<void> | null = null;
let chatsLoading: Promise<void> | null = null;
let commsRendered = "";
// S360 (the user's action items, s360View.ts): the open ones in the rail, all of them in the drawer.
const s360View: S360View = { items: null, status: null, error: "", scanning: false };
let s360Version: string | null = null;
let s360Loading: Promise<void> | null = null;
let s360Rendered = "";

function readPref(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

/** The rail's folded sections. The Note starts folded. */
function readRailFolded(): Set<RailSection> {
  try {
    const list = JSON.parse(readPref(RAIL_FOLD_KEY, "[]"));
    // Needs you's fold is kept while it shows in Devis's chat instead.
    if (Array.isArray(list)) return new Set(list.map(renamedSection).filter((s): s is RailSection => ALL_SECTIONS.includes(s as RailSection)));
  } catch {
    /* unreadable: the default */
  }
  return new Set<RailSection>();
}

const configNeedsIn = (): NeedsIn => (state.config?.needsIn === "chat" ? "chat" : "panel");

/** The setting moved: the Needs you panel comes back (or goes), and Devis's notices go (or come back). */
function applyNeedsMode(): void {
  needsMode = configNeedsIn();
  setNeedsPanel(needsPanelOn());
  relayout();
  if (needsPanelOn()) leadAbout = null;
  leadSig = "";
  daySig = "";
  renderToday(true);
}

function readNoticeLedger(): NoticeLedger {
  try {
    return readLedger(JSON.parse(readPref(NOTICE_LEDGER_KEY, "{}")));
  } catch {
    return {};
  }
}

const svg = (name: IconName): string => icon(name);

// ---- public API ---------------------------------------------------------------------

export function showJarvis(h: JarvisHooks): void {
  hooks = h;
  if (!root) mount();
  else if (configNeedsIn() !== needsMode) applyNeedsMode();
  visible = true;
  void loadToday();
  void loadLead();
  if (!note) void loadNote();
  void loadMeetings();
  loadCommunication();
  void loadS360();
  openPendingS360();
}

export function hideJarvis(): void {
  visible = false;
  clearTimeout(todayTimer);
  clearTimeout(leadTimer);
  closeDrawer(false);
  setSheet(false);
  hideGrid();
  void flushNote();
}

/** A domain to open once Today has loaded (asked for from another tab, like a domain's chain in Pipelines). */
let pendingDomain: { domainId: string; tab?: LeftTab } | null = null;

export function openDomainById(domainId: string, tab?: LeftTab): void {
  pendingDomain = { domainId, tab };
  if (data) openPendingDomain();
}

function openPendingDomain(): void {
  const p = pendingDomain;
  if (!p || !data || !visible) return;
  pendingDomain = null;
  if (data.domains.some((t) => t.id === p.domainId)) openDrawer({ kind: "domain", domainId: p.domainId, tab: p.tab });
  else toast("That domain isn't on the board anymore: it was done before today, or removed.", "err");
}

/** An S360 item to show once the Workspace is on screen (asked for from a to-do, maybe in the To-dos window). */
let pendingS360: string | null = null;

/** Show an S360 item in the S360 drawer, selected and in view. */
export function openS360Item(key: string): void {
  pendingS360 = key;
  openPendingS360();
}

function openPendingS360(): void {
  const key = pendingS360;
  if (!key || !root || !visible) return;
  pendingS360 = null;
  selectS360(key, s360View.items);
  if (isFlat()) setSheet(false);
  openDrawer({ kind: "s360" }, true);
  const show = (): void => {
    if (drawer?.kind !== "s360") return;
    if (!s360View.items?.some((i) => i.key === key)) {
      if (!s360View.error && s360View.status?.enabled !== false) toast("That item isn't in S360's list anymore.", "err");
      return;
    }
    // Again now the items are in: it opens the item's group, which may be folded.
    selectS360(key, s360View.items);
    renderComms(true);
    drawerBody.querySelector<HTMLElement>(`.ld-list [data-s360="${CSS.escape(key)}"]`)?.scrollIntoView({ block: "nearest" });
  };
  if (s360View.items) show();
  else void loadS360().then(show);
}

// Closing the window mid-edit: the service outlives the window, so a keepalive request still lands.
// The stash covers the rest: a pending conflict, or a reload onto a restarted service.
window.addEventListener("pagehide", () => {
  if (noteDraft === null) return;
  // Write, never clear, on the way out: a page with no edit of its own mustn't wipe one an earlier page left.
  // The stash names this last save, so the next page can tell whether it landed.
  const saveId = newSaveId();
  stashNote([saveId, noteDraft]);
  if (noteConflict) return;
  void fetch("/api/jarvis/note", {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: noteDraft, base: noteBase?.version ?? note?.version ?? 0, saveId }),
  }).catch(() => {});
});

/** What the domain modal needs from Today: its data, a reload, and the dialogs it reuses. */
const modalHost: DomainModalHost = {
  domain: (id) => data?.domains.find((t) => t.id === id),
  todayAt: () => todayAskedAt,
  refresh: () => loadToday(),
  startWorker: (domain) => openStartWorker(domain),
  deleteDomain: (domain) => confirmDeleteDomain(domain),
  openPr: async ({ org, project, repoId, prId }) => {
    const sameOrg = (a: string) => a.toLowerCase() === org.toLowerCase();
    // Domains keep the org lowercased; reviews are keyed by the spelling in Settings.
    const spelled = [...(data?.organizations || []), ...(state.config.organizations || [])].find(sameOrg) || org;
    let pr = state.prs.find((p) => sameOrg(p.org) && p.id === prId);
    if (!pr) {
      const res = await getJSON(
        `/api/pr-summary?org=${encodeURIComponent(spelled)}&project=${encodeURIComponent(project)}&repoId=${encodeURIComponent(repoId)}&prId=${prId}`
      );
      pr = res.pr as PR;
    }
    closeDrawer(false);
    openPrWindow(pr);
  },
  close: () => closeDrawer(),
};

/** Refresh: work items from ADO, then Today. */
export async function reloadJarvis(): Promise<void> {
  if (!root) return;
  try {
    const res = await postJSON("/api/jarvis/refresh", {});
    if (res.errors?.length) toast("Some work items did not refresh: " + res.errors[0], "err");
  } catch (e) {
    toast("Could not refresh work items: " + (e as Error).message, "err");
  }
  await loadToday();
}

// The PR list loads on its own schedule; Today repaints when it lands.
window.addEventListener("ado-prs-loaded", () => {
  prsLoaded = true;
  for (const b of root?.querySelectorAll<HTMLButtonElement>('[data-act="prs-refresh"]') || []) {
    b.disabled = false;
    b.removeAttribute("aria-busy");
  }
  if (visible) renderToday(true);
});
window.addEventListener("ado-pr-updated", () => {
  if (visible) renderToday(true);
});
// New comments on your PRs, and the last push and your last word on each, land on their own.
for (const name of ["ado-inbox", "ado-pr-recency"]) {
  window.addEventListener(name, () => {
    if (visible) renderPrs(true);
  });
}

// ---- mount --------------------------------------------------------------------------

const iconBtn = (act: string, name: IconName, label: string): string =>
  `<button type="button" class="icon-btn" data-act="${act}" title="${esc(label)}" aria-label="${esc(label)}">${svg(name)}</button>`;

/** A section: its header (drag it to move the section; a fold toggle with its name and count, its own tools) and its body. */
function railSectionHtml(sec: RailSection, tools = ""): string {
  const fold = railFolded.has(sec);
  return `<section class="rs pn${fold ? " folded" : ""}" data-rs="${sec}" data-panel="${sec}" aria-label="${RAIL_NAME[sec]}">
      <div class="rs-h">
        <button type="button" class="rs-t" data-act="rs-fold" aria-expanded="${!fold}" aria-controls="rs-b-${sec}">${svg("chevron")}<span class="rs-name">${RAIL_NAME[sec]}</span><span class="rs-n"></span><span class="rs-new" hidden></span></button>
        ${tools ? `<span class="rs-ha">${tools}</span>` : ""}
      </div>
      <div class="rs-b" id="rs-b-${sec}"${fold ? " hidden" : ""}></div>
    </section>`;
}

function mount(): void {
  root = document.getElementById("jarvisView")!;
  const railTools: Partial<Record<RailSection, string>> = {
    domains: `<select class="filter-select today-service" aria-label="Service"></select>${iconBtn("history", "clock", "History")}${iconBtn("new-domain", "add", "New domain")}`,
    prs: `<button type="button" class="icon-btn" data-act="prs-select" aria-pressed="false" title="Select pull requests" aria-label="Select pull requests">${svg("check")}</button>${iconBtn("prs-refresh", "sync", "Refresh pull requests")}`,
    comms: iconBtn("comms-scan", "sync", "Read Teams and email now"),
    meetings: iconBtn("meetings-scan", "sync", "Read the calendar now"),
    s360: iconBtn("s360-scan", "sync", "Read S360 now"),
    todos: `<button type="button" class="icon-btn" data-act="todos-select" aria-pressed="false" title="Select to-dos" aria-label="Select to-dos">${svg("check")}</button>${iconBtn("todos-window", "external", "Open My work in its own window")}`,
  };
  root.innerHTML = `
    <section class="jv-center pn pn-devis" data-panel="devis" data-pane-el="lead" aria-label="Devis, the Lead">
      <div class="jv-tools">
        <button type="button" class="jv-railbtn" data-act="rail-open" aria-expanded="false" aria-label="Show the overview">${svg("panel")}<span>Overview</span><span class="jv-badge" hidden></span></button>
        <span class="jv-sp"></span>
        ${iconBtn("lead-new", "add", "New Lead session")}
        ${iconBtn("lead-terminal", "terminal", "Open the Lead in a terminal")}
      </div>
      <button type="button" class="jv-banner" data-act="rail-open" hidden></button>
      <div class="jv-devis" role="status" hidden></div>
      <div class="jv-devis jv-update" role="status" hidden></div>
      ${chatPaneHtml({
        id: "lead",
        stopAction: "lead-stop",
        inputLabel: "Message Devis. Type slash for commands and skills.",
        commands: true,
        headHtml: `<button type="button" class="jv-who" data-act="pn-move" aria-haspopup="menu" title="Drag to move · Alt+arrows · click for more">${svg("sparkle")}<b>Devis</b><span class="jv-watch"></span></button>
          <button type="button" class="nt-count" data-act="notice-next" title="Go to the next thing that needs you" hidden></button>
          <span class="chat-state tone-idle" hidden></span>`,
      })}
    </section>
    <div class="jv-layer" hidden>
      <section class="jv-drawer" role="dialog" aria-modal="false" aria-labelledby="jv-dtitle" tabindex="-1">
        <header class="jv-dhead">
          <button type="button" class="icon-btn" data-act="drawer-back" title="Back" aria-label="Back" hidden>${svg("back")}</button>
          <div class="jv-dt"><h3 id="jv-dtitle"></h3><p class="jv-dmeta"></p></div>
          <div class="jv-dacts"></div>
          ${iconBtn("drawer-close", "dismiss", "Close (Esc)")}
        </header>
        <div class="jv-dbody"></div>
      </section>
    </div>
    <aside class="jv-rail" aria-label="Overview" tabindex="-1">
      <div class="jv-rhead"><b>Overview</b>${iconBtn("rail-close", "dismiss", "Close the overview")}</div>
      <div class="jv-rscroll">
        ${ALL_SECTIONS.map((sec) => railSectionHtml(sec, railTools[sec])).join("")}
      </div>
      <footer class="today-status"><span class="today-status-dot"></span><span class="today-status-text"></span></footer>
    </aside>
    <div class="jv-sheet-scrim" data-act="rail-close"></div>
    <div class="visually-hidden rs-live" aria-live="polite"></div>`;

  const q = <T extends Element>(sel: string): T => root!.querySelector<T>(sel)!;
  center = q(".jv-center");
  rail = q(".jv-rail");
  leadPane = chatPaneRefs(center);
  leadDraft = new ImageDraft(uploadImage, () => {
    paintTray(leadPane.tray, leadDraft, patchHtml);
    leadSig = "";
    renderLead();
  });
  wireImages(leadPane, { draft: () => leadDraft, refused: (problems) => toast(problems.join(" "), "err") });
  leadState = q(".chat-state");
  leadPicker = leadPane.tools;
  leadStop = q('[data-act="lead-stop"]');
  leadWatch = q(".jv-watch");
  noticeCount = q(".nt-count");
  noticePill = el('<button type="button" class="nt-pill" data-act="notice-pill" hidden></button>') as HTMLButtonElement;
  leadPane.view.append(noticePill);
  leadSide = new SideChat(leadPane.view, () => leadPane.input);
  showLeadSide();
  leadQuote = new QuoteDraft(leadPane.input);
  leadPane.tray.before(leadQuote.el);
  quoteReplies({
    log: leadPane.log,
    replies: ".chat-msg.assistant.md:not(.streaming)",
    name: () => "Devis",
    quote: (text) => {
      leadQuote.set(text);
      leadPane.input.focus();
    },
  });
  leadPane.log.addEventListener("scroll", paintNoticePill, { passive: true });
  new ResizeObserver(paintNoticePill).observe(leadPane.log);
  leadPane.tools.addEventListener("change", onLeadPick);
  leadPane.steer.addEventListener("click", () => void sendToLead(leadPane.input.value, "now"));
  leadSlash = new SlashList(
    leadPane,
    "lead",
    () => getJSON("/api/jarvis/lead/commands").then((res: { commands: ChatCommand[] }) => res.commands || []),
    () => {
      autoSize(leadPane.input);
      syncSlashHint();
    }
  );
  void loadModelCatalog().then(() => renderLeadPicker());
  overviewEl = el('<div class="jv-overview"></div>');
  leadPane.view.before(overviewEl);

  railButton = q(".jv-railbtn");
  railBadge = q(".jv-badge");
  needsBanner = q(".jv-banner");
  devisBannerEl = q(".jv-devis:not(.jv-update)");
  updateBannerEl = q(".jv-update");
  const body = (sec: RailSection): HTMLElement => q(`#rs-b-${sec}`);
  const count = (sec: RailSection): HTMLElement => q(`[data-rs="${sec}"] .rs-n`);
  needsBody = body("needs");
  needsCount = count("needs");
  domainsBody = body("domains");
  domainsCount = count("domains");
  prsBody = body("prs");
  prsCount = count("prs");
  initPrPanel(() => {
    if (visible) renderPrs(true);
  });
  commsRailBody = body("comms");
  commsRailCount = count("comms");
  meetRailBody = body("meetings");
  meetRailCount = count("meetings");
  s360RailBody = body("s360");
  s360RailCount = count("s360");
  todosBody = body("todos");
  todosCount = count("todos");
  const todosSelect = q<HTMLElement>('[data-act="todos-select"]');
  let doneTab = false;
  todoList = createTodoList(todosBody, {
    mode: "panel",
    todos: () => data?.todos ?? null,
    setTodos: (list) => {
      if (data) data.todos = list;
    },
    reload: () => void loadToday(),
    // The PR list and S360 say which of theirs are in the to-dos, so they follow a change too.
    repaint: () => {
      renderDay(true);
      renderPrs();
      renderComms();
    },
    openDomain: (id) => openDomainById(id),
    openS360: (key) => openS360Item(key),
    domainTitle: (id) => data?.domains.find((t) => t.id === id)?.title ?? null,
    view: () => ({ filter: doneTab ? "done" : "all", query: "" }),
    setDone: (done) => { doneTab = done; todoList.render(); },
    onSelecting: (on) => todosSelect.setAttribute("aria-pressed", String(on)),
    selectButton: () => todosSelect,
  });
  // A change in the full To-dos window shows here at once, not at the next poll.
  onTodosChanged(() => {
    if (visible) void loadToday();
  });
  noteBody = body("note");
  serviceSelect = q(".today-service");
  statusLine = q(".today-status-text");

  drawerLayer = q(".jv-layer");
  drawerEl = q(".jv-drawer");
  drawerHead = q(".jv-dhead");
  drawerTitle = q("#jv-dtitle");
  drawerMeta = q(".jv-dmeta");
  drawerActs = q(".jv-dacts");
  drawerBackBtn = q('[data-act="drawer-back"]');
  drawerBody = q(".jv-dbody");
  needsMode = configNeedsIn();
  setNeedsPanel(needsPanelOn());
  // The panels go into their columns (or, on a narrow window, the overview sheet).
  initGrid({
    root,
    rail,
    railScroll: q<HTMLElement>(".jv-rscroll"),
    footer: q<HTMLElement>(".today-status"),
    layer: drawerLayer,
    live: q<HTMLElement>(".rs-live"),
    editButton: document.getElementById("btnLayout") as HTMLButtonElement | null,
    sheetQuery,
    folded: (id: PanelId) => isRailSection(id) && railFolded.has(id),
    unfold: (id: PanelId) => {
      if (isRailSection(id) && railFolded.has(id)) setRailFold(id, false);
    },
    onFlatChange: () => setSheet(false),
  });

  root.addEventListener("click", onClick);
  root.addEventListener("contextmenu", onContextMenu);
  root.addEventListener("submit", onSubmit);
  root.addEventListener("input", onInput);
  root.addEventListener("keydown", onKeydown);
  root.addEventListener("focusout", onFocusOut);
  serviceSelect.addEventListener("change", () => {
    service = serviceSelect.value;
    writePref(SERVICE_KEY, service);
    renderToday(true);
  });
}

// ---- the drawer ---------------------------------------------------------------------

const sameDrawer = (a: Drawer, b: Drawer): boolean =>
  a.kind === b.kind && (a.kind !== "domain" || (b.kind === "domain" && a.domainId === b.domainId));

/**
 * Open a domain, Communication, Meetings or S360 over Devis. Opened from inside the drawer, Back
 * returns to what was there. `detail` shows the selected conversation, meeting or item at once
 * on a narrow window, where the list and the detail take turns.
 */
function openDrawer(d: Drawer, detail = false): void {
  if (!root) return;
  const active = document.activeElement as HTMLElement | null;
  const fromDrawer = !!drawer && !!active && drawerEl.contains(active);
  if (drawer && sameDrawer(drawer, d) && !(d.kind === "domain" && d.tab)) {
    if (d.kind !== "domain") {
      ldDetail = detail || ldDetail;
      renderComms(true);
    }
    return;
  }
  if (!fromDrawer) {
    drawerReturn = active && active !== document.body ? active : null;
    drawerBack.length = 0;
  } else if (drawer && !sameDrawer(drawer, d)) drawerBack.push(drawer);
  showDrawer(d, detail);
}

function showDrawer(d: Drawer, detail: boolean): void {
  if (drawer?.kind === "domain") closeDomainModal();
  const opening = drawerLayer.hidden;
  drawer = d;
  ldDetail = detail;
  drawerLayer.hidden = false;
  if (opening) {
    drawerLayer.classList.remove("anim");
    void drawerLayer.offsetWidth;
    drawerLayer.classList.add("anim");
  }
  drawerBody.replaceChildren();
  drawerActs.replaceChildren();
  drawerEl.dataset.kind = d.kind;
  drawerBackBtn.hidden = !drawerBack.length;
  if (d.kind === "domain") {
    // The domain brings its own head, with its close button.
    drawerHead.hidden = true;
    drawerEl.removeAttribute("aria-labelledby");
    drawerEl.setAttribute("aria-label", `Domain: ${data?.domains.find((t) => t.id === d.domainId)?.title || ""}`);
    openDomainModal(d.domainId, modalHost, d.tab, drawerBody);
  } else {
    const kind = d.kind;
    drawerHead.hidden = false;
    drawerEl.removeAttribute("aria-label");
    drawerEl.setAttribute("aria-labelledby", "jv-dtitle");
    drawerTitle.textContent = kind === "comms" ? "Communication" : kind === "meetings" ? "Meetings" : "S360";
    drawerMeta.textContent = "";
    drawerActs.innerHTML =
      kind === "comms"
        ? iconBtn("comms-scan", "sync", "Read Teams and email now") + iconBtn("comms-settings", "settings", "Communication settings")
        : kind === "meetings"
          ? iconBtn("meetings-scan", "sync", "Read the calendar now") + iconBtn("meetings-settings", "settings", "Meetings settings")
          : iconBtn("s360-scan", "sync", "Read S360 now") + iconBtn("s360-settings", "settings", "S360 settings");
    drawerBody.innerHTML = `<div class="ld" data-pane="${detail ? "detail" : "list"}"><div class="ld-list" tabindex="-1"></div>    <div class="ld-detail" tabindex="-1"></div></div>`;
    if (kind === "comms") {
      writePref(COMMUNICATION_SEEN_KEY, String(Date.now()));
      loadCommunication();
    } else if (kind === "meetings") {
      markMeetingsSeen();
      void loadMeetings();
    } else void loadS360();
    drawerEl.focus({ preventScroll: true });
  }
  commsRendered = "";
  meetingsRendered = "";
  s360Rendered = "";
  renderComms(true);
}

/** Close the drawer; `restore` puts focus back where it was before the drawer opened. */
function closeDrawer(restore = true): void {
  if (!drawer) return;
  if (drawer.kind === "domain") closeDomainModal();
  drawer = null;
  drawerBack.length = 0;
  ldDetail = false;
  drawerBody.replaceChildren();
  drawerActs.replaceChildren();
  delete drawerEl.dataset.kind;
  drawerLayer.hidden = true;
  drawerLayer.classList.remove("anim");
  const back = drawerReturn;
  drawerReturn = null;
  if (restore) (back?.isConnected ? back : leadPane.input).focus({ preventScroll: true });
  // The rail's "new" marks come back, now counted from this visit.
  commsRendered = "";
  meetingsRendered = "";
  s360Rendered = "";
  renderComms(true);
}

function drawerGoBack(): void {
  const prev = drawerBack.pop();
  if (!prev || !drawer) return;
  showDrawer(prev, false);
}

// ---- the sections -------------------------------------------------------------------

/**
 * On a narrow window the sections are a sheet over the right edge, behind the Overview button.
 * With columns they're always in view: "open" takes the keyboard to Needs you (or Domains, without it).
 */
function setSheet(open: boolean): void {
  if (!root) return;
  if (open && !isFlat()) {
    const sec = needsPanelOn() ? "needs" : "domains";
    revealPanel(sec);
    root.querySelector<HTMLElement>(`.pn-tab[data-tab="${sec}"], [data-rs="${sec}"] .rs-t`)?.focus({ preventScroll: true });
    return;
  }
  const was = root.classList.contains("sheet-open");
  root.classList.toggle("sheet-open", open);
  railButton.setAttribute("aria-expanded", String(open));
  if (open) rail.focus({ preventScroll: true });
  else if (was && rail.contains(document.activeElement)) railButton.focus({ preventScroll: true });
}

function setRailFold(sec: RailSection, fold: boolean): void {
  if (fold) railFolded.add(sec);
  else railFolded.delete(sec);
  writePref(RAIL_FOLD_KEY, JSON.stringify([...railFolded]));
  const box = root?.querySelector<HTMLElement>(`[data-rs="${sec}"]`);
  if (!box) return;
  box.classList.toggle("folded", fold);
  box.querySelector(".rs-t")?.setAttribute("aria-expanded", String(!fold));
  box.querySelector<HTMLElement>(".rs-b")!.hidden = fold;
  afterFold();
}

/** Unfold a section, bring it to the front of its tabs and, on a narrow window, bring the sheet up, so something in it can be shown. */
function revealRail(sec: RailSection): void {
  if (railFolded.has(sec)) setRailFold(sec, false);
  revealPanel(sec);
  if (isFlat() && !root!.classList.contains("sheet-open")) {
    root!.classList.add("sheet-open");
    railButton.setAttribute("aria-expanded", "true");
  }
}

// ---- the Lead -----------------------------------------------------------------------

async function loadLead(): Promise<void> {
  clearTimeout(leadTimer);
  if (!visible) return;
  // Only the latest load schedules the next one, so two can't run as parallel loops.
  const token = ++leadToken;
  try {
    const next = await getJSON("/api/jarvis/lead");
    if (token !== leadToken) return;
    lead = next;
  } catch (e) {
    if (token !== leadToken) return;
    leadNote = "Could not reach Devis: " + (e as Error).message;
    renderLead();
    // Mid-reply, keep trying so the console does not freeze on one failed poll.
    if (lead?.pending || leadSending()) leadTimer = window.setTimeout(() => void loadLead(), LEAD_MS * 3);
    return;
  }
  leadNote = "";
  if (!lead!.pending) {
    leadSent = "";
    leadSentImages = [];
  }
  showLeadSide();
  renderLead();
  if (lead!.pending) leadTimer = window.setTimeout(() => void loadLead(), LEAD_LIVE_MS);
  // Shown from the last read while the session resumes; read again until it's live.
  else if (lead!.resuming) leadTimer = window.setTimeout(() => void loadLead(), LEAD_MS * 2);
}

const LEAD_STARTERS = ["What needs me today?", "Recap yesterday for my standup", "Which workers finished a turn?"];

function renderLead(): void {
  const chat = lead;
  const notices = threadNotices(Date.now());
  const sig = JSON.stringify([
    chat?.messages.map((m) => `${m.id}:${m.content.length}:${m.images?.length || 0}:${stepsSig(m.steps)}`),
    chat?.pending,
    chat?.partial,
    chat?.activity,
    chat?.error,
    chat?.stopped,
    chat?.resuming,
    chat?.queue?.map((m) => m.id),
    chat?.queueHeld,
    chat?.canSteer,
    leadSent,
    leadSentImages.map((i) => i.id),
    leadDraft?.items.map((d) => d.state),
    leadNote,
    modelNote,
    leadPosting,
    notices.map((n) => `${n.key}:${n.sig}`),
    leadAbout?.source,
    leadCommandNotes.map((n) => n.note.id),
    leadSlashHint,
  ]);
  if (sig === leadSig) return renderLeadPicker();
  leadSig = sig;
  const messages = chat?.messages || [];
  // A turn is running (or the one just sent is starting): what's sent now is queued, or steered in.
  const working = !!chat?.pending || leadSending();
  // What was just sent shows until the transcript has it: the same words and images. The tools
  // the turn uses can follow it before any reply, so it isn't always the last message.
  const shownSent = leadSending() && pendingShown(messages, { text: leadSent, at: leadSentAt, images: leadSentImages });
  const welcome = emptyHtml(
    "Ask Devis",
    `I watch your Workspace and keep its history: domains, the workers on them, the pull requests waiting for you, and your to-dos and quick note when you ask.${needsPanelOn() ? "" : " What needs you shows up here too."}`,
    `<div class="chat-starters">${LEAD_STARTERS.map((s) => `<button type="button" class="chip-btn" data-starter="${esc(s)}">${esc(s)}</button>`).join("")}</div>`
  );
  // Devis's notices sit in the thread by time; with no conversation yet, the welcome stays over them.
  const items: LogItem[] = interleave(messages, notices).map((x) =>
    "message" in x ? { type: "message", message: x.message } : { type: "html", key: x.extra.key, sig: x.extra.sig, html: x.extra.html }
  );
  if (!messages.length && notices.length) items.unshift({ type: "html", key: "welcome", sig: "1", html: welcome });
  // Command answers follow the message that was last when they ran.
  const placed = new Map<string, number>();
  for (const { note, after } of leadCommandNotes) {
    const at = after ? items.findIndex((x) => x.type === "message" && x.message.id === after) : -1;
    if (at < 0 && after) {
      items.push({ type: "note", note });
      continue;
    }
    const n = placed.get(after) || 0;
    placed.set(after, n + 1);
    items.splice(at + 1 + n, 0, { type: "note", note });
  }
  const spec: ChatLogSpec = {
    items,
    sending: shownSent ? leadSent : null,
    sendingImages: shownSent ? leadSentImages : undefined,
    sendingAccepted: !leadPosting,
    busy: working,
    partial: chat?.partial,
    thinking: activityLine(chat?.activity || ""),
    trailer: chat?.stopped ? mutedHtml("Stopped. Send a message to continue.") : "",
    queued: chat?.queue || [],
    queueHeld: !!chat?.queueHeld,
    canSteer: !!chat?.canSteer,
    empty: welcome,
  };
  paintChatLog(leadPane.log, spec);
  paintNoticeCount();
  paintNoticePill();
  setComposer(leadPane, {
    placeholder: working
      ? "Queue a message for after this turn, or send it now…"
      : leadAbout
        ? `Ask Devis about ${leadAbout.label}…`
        : "Ask or direct Devis… Type / for commands and skills",
    disabled: false,
    busy: leadPosting,
    working,
    canSteer: !!chat?.canSteer,
  });
  const error = leadNote || (chat?.error && !working ? "Devis did not reply: " + chat.error : "");
  const note = error || modelNote;
  setHint(
    leadPane,
    note || trayNote(leadDraft?.items || []) || leadSlashHint || (working ? "Enter queues it for after this turn · Ctrl+Enter sends it now · / commands still run" : "Enter to send · Shift+Enter for a new line · / for commands and skills"),
    !!error
  );
  // The hint isn't a live region; a failure or a model switch is announced here.
  if (leadPane.sr.textContent !== note) leadPane.sr.textContent = note;
  const live = chat?.resuming ? "Resuming" : chat?.pending ? `Working${chat.activity ? ` · ${chat.activity}` : ""}` : "Idle";
  leadState.hidden = !chat;
  leadState.className = `chat-state tone-${chat?.resuming || chat?.pending ? "run" : "idle"}`;
  if (leadState.textContent !== live) leadState.textContent = live;
  leadStop.hidden = !chat?.pending;
  renderLeadPicker();
}

function leadPickerState(): PickerState {
  return {
    model: lead?.model ?? "",
    effort: lead?.effort ?? "",
    currentModel: lead?.currentModel ?? null,
    currentEffort: lead?.currentEffort ?? null,
    catalog: modelCatalog(),
    busy: !!lead?.pending,
    switching: modelSwitching,
    disabled: !lead,
    who: "Devis",
    approvals: lead?.approvals ?? "ask",
    // The session's mode follows the picked one when the next turn starts.
    approvalsNextTurn: !!lead?.pending && !!lead.currentMode && lead.currentMode !== APPROVAL_MODE[lead.approvals ?? "ask"],
  };
}

const APPROVAL_MODE: Record<ApprovalLevel, RunMode> = { ask: "interactive", auto: "interactive", plan: "plan", autopilot: "autopilot" };

const APPROVALS_TOAST: Record<ApprovalLevel, [now: string, later: string]> = {
  ask: ["now asks before edits", "asks before edits once this answer ends"],
  auto: ["now edits without asking", "edits without asking once this answer ends"],
  plan: ["now plans first and shows you the plan; pick another level to start it", "plans first once this answer ends"],
  autopilot: ["is now on autopilot", "goes on autopilot once this answer ends"],
};

/** The approvals picked: asking before edits or not applies now; plan and autopilot from the next turn. */
async function changeApprovals(level: ApprovalLevel): Promise<void> {
  if (level === (lead?.approvals ?? "ask")) return;
  modelSwitching = true;
  leadSig = "";
  renderLead();
  try {
    const res: { approvals: ApprovalLevel; deferred: boolean } = await postJSON("/api/jarvis/lead/approvals", { approvals: level });
    if (lead) lead.approvals = res.approvals;
    toast(`Devis ${APPROVALS_TOAST[res.approvals][res.deferred ? 1 : 0]}`, "ok");
  } catch (e) {
    toast(`Could not set Devis to ${approvalLabel(level)}: ${(e as Error).message}`, "err");
  } finally {
    modelSwitching = false;
    modelSig = "";
    leadSig = "";
    renderLead();
    void loadLead();
  }
}

/** The model and effort picker over the composer: Copilot default, then every model the user's Copilot can run. */
function renderLeadPicker(): void {
  if (!leadPicker) return;
  const html = modelPickerHtml(leadPickerState());
  if (html === modelSig) return;
  modelSig = html;
  patchHtml(leadPicker, html);
  leadPicker.hidden = false;
}

function onLeadPick(e: Event): void {
  const select = (e.target as HTMLElement).closest<HTMLSelectElement>("select[data-model-pick]");
  if (!select || !lead) return;
  if (select.dataset.modelPick === "approvals") return void changeApprovals(select.value as ApprovalLevel);
  const now = leadPickerState();
  const choice = select.dataset.modelPick === "model" ? nextChoice(now, select.value) : { model: now.model, effort: select.value };
  void changeModel(choice.model, choice.effort);
}

const modelLabel = (model: string, effort: string): string => `${model}${effort ? ` (${effortLabel(effort).toLowerCase()} effort)` : ""}`;

async function changeModel(model: string, effort: string): Promise<void> {
  if (model === (lead?.model ?? "") && effort === (lead?.effort ?? "")) return;
  modelSwitching = true;
  modelNote = model ? `Switching Devis to ${modelLabel(model, effort)}…` : "";
  leadSig = "";
  renderLead();
  try {
    const res: { model: string; effort: string; currentModel: string | null; currentEffort: string | null; deferred: boolean } = await postJSON(
      "/api/jarvis/lead/model",
      { model, effort }
    );
    if (lead) Object.assign(lead, { model: res.model, effort: res.effort, currentModel: res.currentModel, currentEffort: res.currentEffort });
    if (res.model && res.deferred) toast(`Devis switches to ${modelLabel(res.model, res.effort)} when this answer ends`, "ok");
    else if (res.model) toast(`Devis now uses ${modelLabel(res.model, res.effort)}`, "ok");
    else if (res.currentModel) {
      toast(`New Lead sessions use the Copilot default. This conversation stays on ${res.currentModel} until you start a new session.`, "ok");
    } else toast("Devis will use the Copilot default", "ok");
  } catch (e) {
    toast("Could not change the model: " + (e as Error).message, "err");
  } finally {
    modelSwitching = false;
    modelNote = "";
    // Repaint even if nothing changed, so a refused choice goes back to what's set.
    modelSig = "";
    leadSig = "";
    renderLead();
  }
}

/** Run "/name input" in Devis's session. A prompt command starts a turn; the rest answer with a note in the thread. */
async function runLeadSlash(text: string): Promise<void> {
  leadPosting = true;
  leadPane.input.value = "";
  autoSize(leadPane.input);
  leadSlash.hide();
  syncSlashHint();
  leadSig = "";
  renderLead();
  const addNote = (note: ChatNote): void => {
    const after = lead?.messages[lead.messages.length - 1]?.id || "";
    leadCommandNotes = [...leadCommandNotes, { note, after }].slice(-NOTES_KEPT);
  };
  try {
    const res: { outcome: CommandOutcome } = await postJSON("/api/jarvis/lead/command", { text });
    // A prompt command started a turn: show it as sent, like a message, until the chat has it.
    if (res.outcome.kind === "sent") {
      leadSent = res.outcome.display;
      leadSentAt = Date.now();
      leadSentImages = [];
    }
    const note = noteFromOutcome(res.outcome, text, `ln${++leadNoteSeq}`, new Date().toISOString());
    if (note) addNote(note);
    leadNote = "";
  } catch (e) {
    addNote({ id: `ln${++leadNoteSeq}`, at: new Date().toISOString(), kind: "error", command: text, text: (e as Error).message, markdown: false, url: null, choiceCommand: "", options: [] });
    if (!leadPane.input.value) {
      leadPane.input.value = text;
      autoSize(leadPane.input);
    }
  } finally {
    leadPosting = false;
    leadSig = "";
    renderLead();
  }
  void loadLead();
}

/** The line under the box for a command that's typed. */
function syncSlashHint(): void {
  const next = commandHint(leadSlash.list, leadPane.input.value) || "";
  if (next === leadSlashHint) return;
  leadSlashHint = next;
  renderLead();
}

/** Point the side chat at the Lead's conversation; a new session behind it starts a new thread. */
function showLeadSide(): void {
  const owner = lead?.sessionId || "";
  leadSide.show({
    key: "lead",
    owner,
    name: "Devis",
    configuration: leadPickerState,
    ask: (question, history, thread, selection, images, replyId) =>
      postJSON("/api/jarvis/lead/btw", { question, history, thread, owner, selection, replyId, ...(images.length ? { images } : {}) }, { timeoutMs: 0 }),
  });
}

/**
 * Send what's typed. While Devis answers, it's queued for after the turn, or with "now"
 * (Ctrl+Enter, Send now) steered into it. "/btw" goes to the side chat, whatever the box is doing.
 */
async function sendToLead(text: string, how: "send" | "now" = "send"): Promise<void> {
  const aside = asideQuestion(text);
  if (aside !== null) {
    // The tray's images go with the side question, or wait in the side chat's tray for one.
    if (leadDraft?.uploading) return toast("An image is still uploading. Ask once it's in.", "err");
    leadPane.input.value = "";
    autoSize(leadPane.input);
    leadSlash.hide();
    syncSlashHint();
    // A quoted passage goes with the side question.
    return leadSide.ask(aside ? withQuote(leadQuote.take(), aside) : aside, leadDraft?.take() || []);
  }
  const intent = composerIntent(text);
  const typed = intent.kind === "empty" ? "" : intent.text;
  if (leadPosting || (!typed && !leadDraft?.ready.length)) return;
  if (intent.kind === "command") {
    if (leadDraft?.items.length) {
      leadNote = "Commands can't carry images. Remove them, or send them with a message.";
      leadSig = "";
      return renderLead();
    }
    return runLeadSlash(typed);
  }
  if (leadDraft?.uploading) return toast("An image is still uploading. Send once it's in.", "err");
  // A notice the user asked about goes with the message: Devis reads its details, the bubble shows its name.
  const about = leadAbout;
  const quote = leadQuote.take();
  const words = withQuote(quote, typed);
  const message = about ? withAbout(about.label.charAt(0).toUpperCase() + about.label.slice(1), about.context, words) : words;
  const taken = leadDraft?.take() || [];
  const images: ChatImage[] = taken.map((d) => ({ id: d.id!, name: d.name }));
  const working = !!lead?.pending || leadSending();
  const mode = working ? (how === "now" ? "now" : "queue") : undefined;
  leadPosting = true;
  if (!working) {
    leadSent = message;
    leadSentAt = Date.now();
    leadSentImages = images;
  }
  leadPane.input.value = "";
  autoSize(leadPane.input);
  renderLead();
  try {
    const res: { result?: string } = await postJSON("/api/jarvis/lead", { text: message, ...(mode ? { mode } : {}), ...(images.length ? { images } : {}) });
    // The turn ended on the way: it started as a new one.
    if (res.result === "sent") {
      leadSent = message;
      leadSentAt = Date.now();
      leadSentImages = images;
    }
    leadDraft?.release(taken);
    leadNote = "";
    if (about && leadAbout === about) {
      leadAbout = null;
      paintLeadAbout();
    }
    if (mode === "now" && res.result === "queued") toast("Devis was starting its turn, so this is queued to run after it.", "ok");
    if (res.result === "steered" && leadPane.sr.textContent !== "Sent into this turn") leadPane.sr.textContent = "Sent into this turn";
  } catch (e) {
    if (!working) {
      leadSent = "";
      leadSentImages = [];
    }
    if (!leadPane.input.value) {
      leadPane.input.value = typed;
      autoSize(leadPane.input);
    }
    leadDraft?.restore(taken);
    leadQuote.restore(quote);
    leadNote = "Could not send: " + (e as Error).message;
  } finally {
    leadPosting = false;
    leadSig = "";
    renderLead();
  }
  void loadLead();
}

async function leadQueueAct(button: HTMLElement, path: string, id: string): Promise<void> {
  await act(button, () => postJSON(path, { id }));
  void loadLead();
}

// ---- Devis's notices ----------------------------------------------------------------
// What needs you, in Devis's thread (needsChat.ts), when the setting puts it there; else it's the
// Needs you panel. This page writes them from Today's data; the
// Lead's session never sees them unless the user asks about one, which attaches it to the message.

/** Everything waiting on the user, across services, less what the to-dos took. Both the notices and Needs you show it. */
const openNotices = (): NeedItem[] => (data ? visibleNeeds(needsItems(data.domains, teamsAsks(), commsNeedsNow(), s360NeedsNow()), data.todos) : []);

/** A short, stable fingerprint of a notice's HTML: the thread repaints it when this moves. */
function strSig(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}.${(h >>> 0).toString(36)}`;
}

/** The thread's notices: what needs you now, and today's receipts for what's gone, each with its time. None with the Needs you panel. */
function threadNotices(now: number): Array<{ key: string; at: number; sig: string; html: string }> {
  if (!data || needsPanelOn()) return [];
  const open = openNotices();
  const shown = new Set(open.map((n) => n.source));
  const out = open.map((n) => {
    const html = noticeHtml(n, now);
    return { key: `nt:${n.source}`, at: n.at, sig: strSig(html), html };
  });
  for (const r of noticeReceipts(noticeLedger)) {
    if (shown.has(r.source)) continue;
    const html = receiptHtml(r, now);
    out.push({ key: `ntr:${r.source}`, at: r.at, sig: strSig(html), html });
  }
  return out;
}

const partsHtml = (parts: NoticePart[]): string =>
  parts.map((p) => (typeof p === "string" ? esc(p) : "strong" in p ? `<b>${esc(p.strong)}</b>` : `<i>${esc(p.em)}</i>`)).join("");

const timeHtml = (at: number, now: number): string =>
  at ? `<time datetime="${new Date(at).toISOString()}" title="${esc(new Date(at).toLocaleString())}">${esc(noticeTime(at, now))}</time>` : "";

/**
 * One ask as Devis's message: who needs you for what, the ask itself (answerable here), then
 * To-do, Ask Devis and, for Teams, email and S360, Dismiss. It carries the ids the actions read.
 */
function noticeHtml(n: NeedItem, now: number): string {
  const label = noticeLabel(n);
  const attrs = [`data-key="nt:${esc(n.source)}"`, `data-source="${esc(n.source)}"`];
  if (n.kind !== "teams" && n.kind !== "comms" && n.kind !== "s360") attrs.push(`data-domain="${esc(n.domain.id)}"`);
  if (n.kind === "request" || n.kind === "failed") attrs.push(`data-session="${esc(n.worker.sessionId)}"`);
  if (n.kind === "teams") attrs.push(`data-ask="${n.ask.id}"`);
  if (n.kind === "comms") attrs.push(`data-comms-need="${esc(n.need.key)}"`);
  if (n.kind === "s360") attrs.push(`data-s360-need="${esc(n.need.key)}"`);
  const tag = `<span class="nt-tag" title="From your Workspace, not from Devis's session. Devis sees it only when you ask about it.">${svg("warning")}<span>Needs you</span></span>`;
  const foot = [
    n.kind === "request" ? `<button type="button" class="btn sm ghost" data-act="open-domain">Open the domain</button>` : "",
    `<button type="button" class="btn sm ghost" data-act="need-todo" title="Move it to your to-dos">${svg("checklist")}<span>To-do</span></button>`,
    `<button type="button" class="btn sm ghost" data-act="need-ask" title="Ask Devis about it: it goes with your next message">${svg("sparkle")}<span>Ask Devis</span></button>`,
    n.kind === "teams" || n.kind === "comms"
      ? `<button type="button" class="btn sm ghost" data-act="need-dismiss" title="Dismiss: nobody's waiting on you">${svg("dismiss")}<span>Dismiss</span></button>`
      : n.kind === "s360"
        ? `<button type="button" class="btn sm ghost" data-act="need-dismiss" title="${esc(S360_DISMISS)}">${svg("dismiss")}<span>Dismiss</span></button>`
        : "",
  ].join("");
  return `<article class="nt" ${attrs.join(" ")} aria-label="${esc(`Devis: ${label} needs you`)}">
      <p class="nt-head">${svg("sparkle")}<b>Devis</b>${tag}${timeHtml(n.at, now)}</p>
      <p class="nt-lead">${partsHtml(noticeLine(n))}</p>
      <div class="nt-card">${noticeBodyHtml(n, now)}</div>
      <div class="nt-foot">${foot}</div>
    </article>`;
}

/** The ask itself, as Needs you showed it: a worker's questions, or the card to act on. */
function noticeBodyHtml(n: NeedItem, now: number): string {
  const ask = (glyph: IconName, text: string, button: string): string =>
    `<div class="ask-card"><p class="ask-card-title">${svg(glyph)}<span>${esc(text)}</span></p><div class="ask-card-actions">${button}</div></div>`;
  const review = (proposal: boolean): string =>
    `<button type="button" class="btn sm accent" data-act="domain-comments">${proposal ? "Review the plan" : "See what happened"}</button>`;
  switch (n.kind) {
    case "request":
      return n.worker.requests.map((r) => requestCardHtml(n.worker.label, r, drafts.get(`ans:${r.id}`) || "")).join("");
    case "failed":
      return ask("warning", n.worker.summary ? `Its turn failed: ${n.worker.summary}` : "Its turn failed.", `<button type="button" class="btn sm accent" data-act="open-domain">Open the chat</button>`);
    case "validation":
      return ask(
        "flow",
        n.text,
        `<button type="button" class="btn sm accent" data-act="domain-validation" data-focus="${esc(validationFocus(n.need))}">${n.need.what === "proposal" ? "Review the proposal" : "See what failed"}</button>`
      );
    case "prComments":
      return ask("pullRequest", n.text, review(n.pr.attention === "proposal"));
    case "prBuilds":
      return ask("pipeline", n.text, review(n.pr.attention === "proposal"));
    case "teams":
      return teamsNoticeBody(n.ask, now);
    case "comms":
      return commsNoticeBody(n.need);
    case "s360":
      return s360NeedBody(n.need, now, true);
  }
}

/** A PR someone asked you to review in Teams: what they wrote (and who else asked), the PR and the message. */
function teamsNoticeBody(a: CommsAsk, now: number): string {
  const latest = a.askers[0];
  const quote = (x: CommsAsk["askers"][number]): string => (x.snippet ? `<p class="ask-teams-quote">${esc(x.snippet)}</p>` : "");
  const others = a.askers
    .slice(1, 3)
    .map((x) => `<p class="ask-teams-line"><span class="ask-teams-who">${esc(x.name)}</span> ${esc(askerWhere(x))} · ${esc(agoPhrase(x.at, now))}</p>${quote(x)}`)
    .join("");
  const more = a.askers.length > 3 ? `<p class="ask-teams-line">and ${a.askers.length - 3} more</p>` : "";
  const teams = latest?.link
    ? `<a class="btn sm" href="${esc(latest.link)}" target="_blank" rel="noopener">${svg("chat")}<span>Open in Teams</span></a>`
    : "";
  return `<div class="ask-card ask-teams">${latest ? quote(latest) : ""}${others}${more}${askReviewHtml(a, now)}
      <div class="ask-card-actions"><button type="button" class="btn sm accent" data-act="need-pr">${svg("pullRequest")}<span>Review PR</span></button>${teams}</div>
    </div>`;
}

/** The line saying Copilot started reviewing the asked PR by itself, or why it couldn't. */
function askReviewHtml(a: CommsAsk, now: number): string {
  const line = askReviewLine(a, now);
  return line ? `<p class="ask-teams-line ask-teams-review">${esc(line)}</p>` : "";
}

/** A chat or email thread someone waits on you in: what they need, the conversation, and where Communication has it. */
function commsNoticeBody(c: CommsNeed): string {
  const mail = c.source === "mail";
  const ask = c.needsYou.charAt(0).toUpperCase() + c.needsYou.slice(1);
  const open =
    c.link && (mail ? isOutlookLink(c.link) : isTeamsLink(c.link))
      ? `<a class="btn sm" href="${esc(c.link)}" target="_blank" rel="noopener">${svg(mail ? "mail" : "chat")}<span>${mail ? "Open in Outlook" : "Open in Teams"}</span></a>`
      : "";
  const show = `<button type="button" class="btn sm ghost" data-act="need-comms"${c.summary ? ` title="${esc(c.summary)}"` : ""}>Show in Communication</button>`;
  return `<div class="ask-card ask-teams"><p class="ask-teams-quote">${esc(ask)}</p><div class="ask-card-actions">${open}${show}</div></div>`;
}

/** A handled ask: one line where it was, saying what became of it and when. */
function receiptHtml(r: { source: string; goneAt: number; outcome?: string; dropped?: boolean; label: string }, now: number): string {
  const text = r.outcome || `${r.label.charAt(0).toUpperCase()}${r.label.slice(1)} doesn't need you anymore`;
  return `<p class="nt done${r.dropped ? " dropped" : ""}" data-key="ntr:${esc(r.source)}">${svg(r.dropped ? "dismiss" : "check")}<span>${esc(text)}</span>${timeHtml(r.goneAt, now)}</p>`;
}

/**
 * After each Today read: record the open notices, and give the ones that left their receipts. A
 * Teams ask or a chat whose read failed this time isn't taken as gone.
 */
function trackThread(now: number): void {
  if (!data || loadError) return;
  const open = openNotices().map((n) => ({ source: n.source, at: n.at, label: noticeLabel(n) }));
  const taken = takenNeedKeys(needsItems(data.domains, teamsAsks(), commsNeedsNow(), s360NeedsNow()), data.todos);
  const comms = data.comms;
  const s360 = data.s360;
  const unsure = (source: string): boolean =>
    source.startsWith("need:teams:")
      ? !!comms?.failed
      : source.startsWith("need:chat:") || source.startsWith("need:mail:")
        ? !!comms?.needsFailed
        : // S360 that couldn't be read, or was turned off, says nothing of whether an item still needs you.
          source.startsWith("need:s360:")
          ? !!s360?.failed || s360?.enabled === false
          : false;
  const next = trackNotices(noticeLedger, open, now, { outcomes: noticeOutcomes, taken, unsure });
  for (const source of [...noticeOutcomes.keys()]) if (next[source]?.goneAt !== undefined || !next[source]) noticeOutcomes.delete(source);
  const json = JSON.stringify(next);
  if (json === JSON.stringify(noticeLedger)) return;
  noticeLedger = next;
  writePref(NOTICE_LEDGER_KEY, json);
}

/** Remember what the user did about the notice `node` is in, for its receipt once the ask is gone. */
function noteOutcome(node: Element, outcome: NoticeOutcome): void {
  const source = node.closest<HTMLElement>(".nt[data-source]")?.dataset.source;
  if (source) noticeOutcomes.set(source, outcome);
}

const openNoticeEls = (): HTMLElement[] => [...leadPane.log.querySelectorAll<HTMLElement>(".nt:not(.done)")];

function paintNoticeCount(): void {
  const n = openNoticeEls().length;
  noticeCount.hidden = !n;
  if (noticeCount.dataset.n === String(n)) return;
  noticeCount.dataset.n = String(n);
  noticeCount.innerHTML = n ? `${svg("warning")}<span>${n} need${n === 1 ? "s" : ""} you</span>` : "";
  noticeCount.setAttribute("aria-label", `${n} ${n === 1 ? "thing needs" : "things need"} you. Go to the next one`);
}

let pillFrame = 0;
/** The pill over the thread: open notices scrolled out of view, above first. */
function paintNoticePill(): void {
  if (pillFrame) return;
  pillFrame = requestAnimationFrame(() => {
    pillFrame = 0;
    const box = leadPane.log.getBoundingClientRect();
    const items = openNoticeEls();
    const above = items.filter((e) => e.getBoundingClientRect().bottom < box.top + 24);
    const below = above.length ? [] : items.filter((e) => e.getBoundingClientRect().top > box.bottom - 24);
    const list = above.length ? above : below;
    noticePill.hidden = !list.length || !box.height;
    if (!list.length) return;
    const up = above.length > 0;
    const key = `${list.length}|${up}`;
    noticePill.dataset.target = (up ? above[above.length - 1]! : below[0]!).dataset.source || "";
    if (noticePill.dataset.key === key) return;
    noticePill.dataset.key = key;
    noticePill.classList.toggle("down", !up);
    const what = `${list.length} need${list.length === 1 ? "s" : ""} you ${up ? "above" : "below"}`;
    noticePill.innerHTML = `${svg(up ? "up" : "down")}<span>${what}</span>`;
    noticePill.setAttribute("aria-label", `${what}. Go to it`);
  });
}

/** Bring a notice into view in Devis's thread, flash it, and put the keyboard on its first control. */
function goToNotice(source: string): void {
  const node = leadPane.log.querySelector<HTMLElement>(`.nt[data-source="${CSS.escape(source)}"]`);
  if (!node) return;
  noticeAt = source;
  if (drawer) closeDrawer(false);
  if (isFlat()) setSheet(false);
  flashInView(node, node.querySelector<HTMLElement>(".nt-card button, .nt-card textarea, .nt-card input"));
}

/** The head's count: each click goes to the next open notice, oldest first, and round again. */
function nextNotice(): void {
  const items = openNoticeEls();
  if (!items.length) return;
  const i = items.findIndex((e) => e.dataset.source === noticeAt);
  goToNotice(items[(i + 1) % items.length]!.dataset.source || "");
}

/** Ask Devis about a notice: it rides with the next message, shown as a chip on the box until then. */
function askAboutNotice(node: HTMLElement): void {
  const source = node.closest<HTMLElement>("[data-source]")?.dataset.source;
  const item = source ? openNotices().find((n) => n.source === source) : undefined;
  if (!item) return;
  leadAbout = { source: item.source, label: noticeLabel(item), context: noticeContext(item) };
  paintLeadAbout();
  leadPane.input.focus();
}

function paintLeadAbout(): void {
  let chip = leadPane.form.querySelector<HTMLElement>(".nt-ctx");
  if (!leadAbout) {
    chip?.remove();
  } else {
    if (!chip) {
      chip = el('<div class="nt-ctx"></div>');
      leadPane.form.prepend(chip);
    }
    chip.innerHTML = `${svg("warning")}<span>With <b>${esc(leadAbout.label)}</b>. Devis sees it with your message.</span><button type="button" class="icon-btn sm" data-act="need-unask" title="Don't attach it" aria-label="Don't attach ${esc(leadAbout.label)}">${svg("dismiss")}</button>`;
  }
  leadSig = "";
  renderLead();
}

// ---- Today: data --------------------------------------------------------------------

async function loadToday(): Promise<void> {
  clearTimeout(todayTimer);
  if (!visible) return;
  const token = ++todayToken;
  const rev = todoList.rev;
  const askedAt = Date.now();
  try {
    const since = new Date(dayStart(Date.now())).toISOString();
    const next: TodayData = await getJSON("/api/jarvis/today?since=" + encodeURIComponent(since));
    if (token !== todayToken) return;
    if (rev !== todoList.rev && data) next.todos = data.todos;
    data = next;
    todayAskedAt = askedAt;
    loadError = "";
    pruneTodayState(next);
    // The poll says only which version the note is at; read it when that moves on.
    const version = next.note?.version;
    if (version !== undefined && (!note || version !== note.version)) void loadNote();
    // Likewise the meetings, chats and email: the rail shows today's, and the drawer all of them.
    const meetingsAt = next.comms?.meetings?.version;
    if ((!meetingsView.meetings && !meetingsView.error) || (meetingsAt !== undefined && meetingsAt !== meetingsVersion)) void loadMeetings();
    const chatsAt = next.comms?.chats?.version;
    if ((!commsView.chats && !commsView.error) || (chatsAt !== undefined && chatsAt !== chatsVersion)) void loadChats();
    const mailAt = next.comms?.mail?.version;
    if ((!commsView.mail && !commsView.error) || (mailAt !== undefined && mailAt !== mailVersion)) void loadMail();
    // And S360's items, read once a day: the version moves with each read, dismissal and switch.
    const s360At = next.s360?.version;
    if ((!s360View.items && !s360View.error) || (s360At !== undefined && s360At !== s360Version)) void loadS360();
  } catch (e) {
    if (token !== todayToken) return;
    loadError = (e as Error).message;
  }
  renderToday();
  updateDomainModal();
  openPendingDomain();
  const live = !!data?.domains.some((t) => t.workers.some((w) => w.busy || w.requests.length));
  const updating = data?.overview?.phase === "updating" || data?.devis?.state === "deploying";
  if (visible) todayTimer = window.setTimeout(() => void loadToday(), live ? FAST_MS : updating ? MID_MS : SLOW_MS);
}

/**
 * Drop per-domain and per-request state for what's no longer on Today: drafts
 * and the domain modal's chat notes and choices. The page runs
 * for days; without this, every domain and question ever seen stays in memory.
 */
function pruneTodayState(today: TodayData): void {
  const domainIds = new Set(today.domains.map((t) => t.id));
  const sessionIds = new Set(today.domains.flatMap((t) => t.workers.map((w) => w.sessionId)));
  const requestIds = new Set(today.domains.flatMap((t) => t.workers.flatMap((w) => w.requests.map((r) => r.id))));
  for (const key of [...drafts.keys()]) {
    const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    if ((kind === "st" && !domainIds.has(id)) || (kind === "ans" && !requestIds.has(id))) drafts.delete(key);
  }
  todoList.prune();
  pruneDomainModalState(domainIds, sessionIds, requestIds);
}

function reviewedInService(events: JarvisEvent[]): JarvisEvent[] {
  return events.filter((e) => service === ALL_SERVICES || `${e.ref?.org}/${e.ref?.project}` === service);
}

// ---- Today: render ------------------------------------------------------------------

/** Repaint every pane, Devis's notices too; each skips itself when nothing it shows changed. */
function renderToday(force = false): void {
  if (!root) return;
  renderDomains(force);
  renderPrs(force);
  renderDay(force);
  renderComms(force);
  trackThread(Date.now());
  renderLead();
}

/** Pull Requests: yours, then other people's to review. Skips the paint when nothing changed. */
function renderPrs(force = false): void {
  if (!root) return;
  const view = prPanelHtml({
    now: Date.now(),
    service,
    loaded: prsLoaded || state.prs.length > 0,
    asks: data?.comms?.asks,
    queuing,
    stopping: stoppingReviews,
    todoKeys: openTodoKeys(data?.todos),
  });
  // The HTML carries every age and state on screen, so it's the panel's signature.
  if (!force && view.html === prsSig) return;
  prsSig = view.html;
  prsCount.textContent = view.count ? String(view.count) : "";
  paintNew("prs", view.newCount, view.newLabel);
  paintRailBadge();
  patchPane(prsBody, view.html);
  syncSelectionUi(prsBody);
  const selectBtn = root.querySelector('[data-act="prs-select"]');
  selectBtn?.setAttribute("aria-pressed", String(isSelecting()));
  selectBtn?.setAttribute("title", isSelecting() ? "Done selecting" : "Select pull requests");
  watchSentinel(prsBody);
}

// ---- Communication and Meetings ---------------------------------------------------

const meetingsShown = (): boolean => visible && drawer?.kind === "meetings";
const commsShown = (): boolean => visible && drawer?.kind === "comms";

/** Read the chats' summaries, unless a read is under way. */
function loadChats(): Promise<void> {
  chatsLoading ??= (async () => {
    try {
      const res: { chats: CommsChat[]; digest: { version: string }; status: { enabled: boolean; last: ChatsInfo | null; readAt: string | null } } =
        await getJSON("/api/jarvis/comms/chats");
      commsView.chats = res.chats;
      commsView.status = res.status;
      commsView.error = "";
      chatsVersion = res.digest.version;
      pruneCommunicationState(res.chats, commsView.mail);
    } catch (e) {
      commsView.error = (e as Error).message;
    } finally {
      chatsLoading = null;
    }
    if (commsShown()) writePref(COMMUNICATION_SEEN_KEY, String(Date.now()));
    renderComms(true);
  })();
  return chatsLoading;
}

/** Read the email threads' summaries, unless a read is under way. */
function loadMail(): Promise<void> {
  mailLoading ??= (async () => {
    try {
      const res: { mail: CommsMail[]; digest: { version: string }; status: { enabled: boolean; last: ChatsInfo | null; readAt: string | null } } =
        await getJSON("/api/jarvis/comms/mail");
      commsView.mail = res.mail;
      commsView.mailStatus = res.status;
      commsView.error = "";
      mailVersion = res.digest.version;
      pruneCommunicationState(commsView.chats, res.mail);
    } catch (e) {
      commsView.error = (e as Error).message;
    } finally {
      mailLoading = null;
    }
    if (commsShown()) writePref(COMMUNICATION_SEEN_KEY, String(Date.now()));
    renderComms(true);
  })();
  return mailLoading;
}

/** Read the Communication tab's chats and email when they're not read yet, or moved on. */
function loadCommunication(): void {
  if (!commsView.chats || chatsVersion !== (data?.comms?.chats?.version ?? chatsVersion)) void loadChats();
  if (!commsView.mail || mailVersion !== (data?.comms?.mail?.version ?? mailVersion)) void loadMail();
}

/** The tab is in view: its recaps are seen, and the badge clears. */
function markMeetingsSeen(): void {
  writePref(MEETINGS_SEEN_KEY, String(Date.now()));
}

/** Read the meetings, unless a read is under way. */
function loadMeetings(): Promise<void> {
  meetingsLoading ??= (async () => {
    try {
      const res: { meetings: CommsMeeting[]; digest: { version: string }; status: { enabled: boolean; last: MeetingScanInfo | null } } =
        await getJSON("/api/jarvis/comms/meetings");
      meetingsView.meetings = res.meetings;
      meetingsView.status = res.status;
      meetingsView.error = "";
      meetingsVersion = res.digest.version;
      pruneMeetingsState(res.meetings);
    } catch (e) {
      meetingsView.error = (e as Error).message;
    } finally {
      meetingsLoading = null;
    }
    if (meetingsShown()) markMeetingsSeen();
    renderComms(true);
  })();
  return meetingsLoading;
}

/** What's new, by rail section; on a narrow window the Overview button's badge adds them up. */
const railNew = { needs: 0, prs: 0, comms: 0, meetings: 0 };

function paintRailBadge(): void {
  const n = railNew.needs + railNew.prs + railNew.comms + railNew.meetings;
  railBadge.hidden = !n;
  railBadge.textContent = n ? String(n) : "";
  railButton.setAttribute("aria-label", n ? `Show the overview, ${n} new` : "Show the overview");
}

/** A rail section's "N new" pill; none while its drawer is open, since you're looking at it. */
function paintNew(sec: "prs" | "comms" | "meetings", n: number, label: string): void {
  railNew[sec] = n;
  const pill = root!.querySelector<HTMLElement>(`[data-rs="${sec}"] .rs-new`)!;
  pill.hidden = !n;
  pill.textContent = n ? `${n} new` : "";
  root!.querySelector(`[data-rs="${sec}"] .rs-t`)!.setAttribute("aria-label", n ? `${RAIL_NAME[sec]}, ${label}` : RAIL_NAME[sec]);
}

/**
 * Repaint Communication, Meetings and S360: the rail's rows and "new" pills, and, while the drawer
 * shows one of them, its list and the selected conversation, meeting or item.
 */
function renderComms(force = false): void {
  if (!root) return;
  const now = Date.now();
  const seen = Number(readPref(MEETINGS_SEEN_KEY, "0")) || dayStart(now);
  const unseen = meetingsShown() ? 0 : unseenRecaps(data?.comms?.meetings?.ready, seen);
  paintNew("meetings", unseen, `${unseen} new recap${unseen === 1 ? "" : "s"}`);
  // Communication: conversations and threads that need you, or matter, and moved since you last looked.
  const commsSeen = Number(readPref(COMMUNICATION_SEEN_KEY, "0")) || dayStart(now);
  const flagged = commsShown() ? 0 : unseenRecaps(data?.comms?.chats?.flagged, commsSeen) + unseenRecaps(data?.comms?.mail?.flagged, commsSeen);
  paintNew("comms", flagged, `${flagged} to look at`);
  paintRailBadge();
  patchPane(commsRailBody, communicationRail(commsView, now).html);
  patchPane(meetRailBody, meetingsRail(meetingsView, now));
  const s360Open = s360View.status?.enabled === false ? 0 : (s360View.items || []).filter((i) => !i.resolvedAt).length;
  s360RailCount.textContent = s360Open ? String(s360Open) : "";
  patchPane(s360RailBody, s360Rail(s360View, data?.todos, now));
  if (!drawer || drawer.kind === "domain") return;
  const ld = drawerBody.querySelector<HTMLElement>(".ld");
  if (!ld) return;
  ld.dataset.pane = ldDetail ? "detail" : "list";
  const list = ld.querySelector<HTMLElement>(".ld-list")!;
  const detail = ld.querySelector<HTMLElement>(".ld-detail")!;
  if (drawer.kind === "comms") {
    drawerMeta.textContent = communicationSub(commsView, now);
    const sig = communicationSig(commsView, now);
    if (!force && sig === commsRendered) return;
    commsRendered = sig;
    patchPane(list, communicationHtml(commsView, now));
    patchPane(detail, communicationDetailHtml(commsView, now));
    return;
  }
  if (drawer.kind === "s360") {
    drawerMeta.textContent = s360Sub(s360View, now);
    const sig = s360Sig(s360View, data?.todos, now);
    if (!force && sig === s360Rendered) return;
    s360Rendered = sig;
    patchPane(list, s360ListHtml(s360View, data?.todos, now));
    patchPane(detail, s360DetailHtml(s360View, data?.todos, now));
    return;
  }
  drawerMeta.textContent = meetingsSub(meetingsView, now);
  const sig = meetingsSig(meetingsView, data?.todos, now);
  if (!force && sig === meetingsRendered) return;
  meetingsRendered = sig;
  patchPane(list, meetingsHtml(meetingsView, data?.todos, now));
  patchPane(detail, meetingDetailHtml(meetingsView, data?.todos, now));
}

/** Read Teams and email now, from the Communication tab's head: the chats and threads, and their summaries. */
async function scanChatsNow(button: HTMLElement): Promise<void> {
  if (commsView.scanning) return;
  commsView.scanning = true;
  if (button instanceof HTMLButtonElement) button.disabled = true;
  renderComms(true);
  try {
    await postJSON("/api/jarvis/comms/scan", {});
  } catch (e) {
    toast(`Couldn't read Teams and email: ${(e as Error).message}`, "err");
  } finally {
    commsView.scanning = false;
    if (button instanceof HTMLButtonElement) button.disabled = false;
  }
  await Promise.all([loadChats(), loadMail()]);
  void loadToday();
}

/** Read the calendar now, from the Meetings tab's head. */
async function scanMeetingsNow(button: HTMLElement): Promise<void> {
  if (meetingsView.scanning) return;
  meetingsView.scanning = true;
  if (button instanceof HTMLButtonElement) button.disabled = true;
  renderComms(true);
  try {
    await postJSON("/api/jarvis/comms/scan", {});
  } catch (e) {
    toast(`Couldn't read the calendar: ${(e as Error).message}`, "err");
  } finally {
    meetingsView.scanning = false;
    if (button instanceof HTMLButtonElement) button.disabled = false;
  }
  await loadMeetings();
  void loadToday();
}

/** Make a meeting's action item a to-do. */
async function meetingTodo(node: HTMLElement): Promise<void> {
  const id = node.closest<HTMLElement>("[data-meet]")?.dataset.meet;
  const index = Number(node.dataset.index);
  if (!id || !Number.isInteger(index)) return;
  if (node instanceof HTMLButtonElement) node.disabled = true;
  const ok = await todoList.act("/api/jarvis/comms/meetings/todo", { id, index }, () => {
    if (node instanceof HTMLButtonElement) node.disabled = false;
  });
  if (ok) toast("Added to your to-dos", "ok");
  renderToday(true);
}

// ---- S360 ---------------------------------------------------------------------------

/** Read the S360 items, unless a read is under way. */
function loadS360(): Promise<void> {
  s360Loading ??= (async () => {
    try {
      const res: { items: S360Item[]; digest: { version: string }; status: S360Status } = await getJSON("/api/jarvis/s360");
      s360View.items = res.items || [];
      s360View.status = res.status;
      s360View.error = "";
      s360Version = res.digest.version;
      pruneS360State(s360View.items);
    } catch (e) {
      s360View.error = (e as Error).message;
    } finally {
      s360Loading = null;
    }
    renderComms(true);
  })();
  return s360Loading;
}

/** Read S360 now, from the rail or the drawer's head. The read itself says what went wrong, if anything. */
async function scanS360Now(button: HTMLElement): Promise<void> {
  if (s360View.scanning) return;
  s360View.scanning = true;
  if (button instanceof HTMLButtonElement) button.disabled = true;
  renderComms(true);
  try {
    await postJSON("/api/jarvis/s360/scan", {});
  } catch (e) {
    toast(`Couldn't read S360: ${(e as Error).message}`, "err");
  } finally {
    s360View.scanning = false;
    if (button instanceof HTMLButtonElement) button.disabled = false;
  }
  await loadS360();
  void loadToday();
}

/** Dismiss the item the S360 drawer shows from Needs you. */
function dismissS360Item(node: HTMLElement): void {
  const key = node.closest<HTMLElement>("[data-s360]")?.dataset.s360;
  if (key) void dismissS360Need(`need:s360:${key}`);
}

/**
 * Patch a pane's body, keeping focus and what the user is typing: polling must
 * not pull the user off an Allow button, out of an answer box, or out of the note.
 */
function patchPane(body: HTMLElement, html: string): void {
  const active = document.activeElement as HTMLElement | null;
  const activeKey = active && body.contains(active) ? focusKey(active) : null;
  const selection =
    active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement ? [active.selectionStart, active.selectionEnd] : null;
  // Patched, not replaced: unchanged cards keep their DOM, so a poll doesn't reflow the board
  // or drop hover and text selection. Focus stays on a kept control; the restore below covers the rest.
  patchHtml(body, html);
  for (const area of body.querySelectorAll<HTMLTextAreaElement>("textarea")) if (area.value) autoSize(area);
  if (!activeKey) return;
  const again = [...body.querySelectorAll<HTMLElement>('button, textarea, input, a[href], [role="button"][tabindex]')].find((node) => focusKey(node) === activeKey);
  if (!again) return;
  if (document.activeElement !== again) again.focus({ preventScroll: true });
  if (selection && (again instanceof HTMLTextAreaElement || again instanceof HTMLInputElement)) {
    again.setSelectionRange(selection[0], selection[1]);
  }
}

const loadingHtml = (what: string): string =>
  loadError
    ? `<div class="empty">Could not load ${what}: ${esc(loadError)}</div>`
    : `<div class="loading"><span class="spinner"></span> Loading ${what}…</div>`;
const staleNote = (): string => (loadError ? `<div class="today-note err">Showing the last update. ${esc(loadError)}</div>` : "");

/** An ask under Needs you: the domain and who asks, then the ask itself to answer or act on. */
function needHtml(n: NeedItem, now: number): string {
  if (n.kind === "teams") return teamsNeedHtml(n, now);
  if (n.kind === "comms") return commsNeedHtml(n, now);
  if (n.kind === "s360") return s360NeedHtml(n, now);
  const who = n.kind === "validation" || n.kind === "prComments" || n.kind === "prBuilds" ? n.who : n.worker.label;
  const session = n.kind === "validation" || n.kind === "prComments" || n.kind === "prBuilds" ? "" : ` data-session="${esc(n.worker.sessionId)}"`;
  const glyph = n.kind === "validation" ? "flow" : n.kind === "prComments" ? "pullRequest" : n.kind === "prBuilds" ? "pipeline" : "warning";
  const ask = (text: string, button: string): string =>
    `<div class="ask-card"><p class="ask-card-title">${svg(glyph)}<span>${esc(text)}</span></p><div class="ask-card-actions">${button}</div></div>`;
  const body =
    n.kind === "request"
      ? n.worker.requests.map((r) => requestCardHtml(n.worker.label, r, drafts.get(`ans:${r.id}`) || "")).join("")
      : n.kind === "failed"
        ? ask(n.worker.summary ? `Its turn failed: ${n.worker.summary}` : "Its turn failed.", `<button type="button" class="btn sm accent" data-act="open-domain">Open the chat</button>`)
        : n.kind === "prComments"
          ? ask(n.text, `<button type="button" class="btn sm accent" data-act="domain-comments">${n.pr.attention === "proposal" ? "Review the plan" : "See what happened"}</button>`)
          : n.kind === "prBuilds"
            ? ask(n.text, `<button type="button" class="btn sm accent" data-act="domain-comments">${n.pr.attention === "proposal" ? "Review the plan" : "See what happened"}</button>`)
            : ask(
              n.text,
              `<button type="button" class="btn sm accent" data-act="domain-validation" data-focus="${esc(validationFocus(n.need))}">${n.need.what === "proposal" ? "Review the proposal" : "See what failed"}</button>`
            );
  const age = n.at ? `<span class="need-age">${esc(ago(new Date(n.at).toISOString(), now))}</span>` : "";
  // Taken on as a to-do, it leaves Needs you; the to-do ticks itself once the ask is gone.
  const toTodo = `<button type="button" class="need-todo" data-act="need-todo" title="Move it to your to-dos" aria-label="Move to your to-dos: ${esc(n.domain.title)}, ${esc(who)}">${svg("checklist")}<span>To-do</span></button>`;
  return `
    <article class="need" data-key="need:${esc(n.key)}" data-need="${esc(n.domain.id)}" data-domain="${esc(n.domain.id)}" data-source="${esc(n.source)}"${session}>
      <div class="need-head">
        <span class="need-icon">${svg("warning")}</span>
        <button type="button" class="need-domain" data-act="open-domain" title="Open the domain">${esc(n.domain.title)}</button>
        <span class="need-who">${esc(who)}</span>
        <span class="need-end">${age}${toTodo}</span>
      </div>
      <div class="need-body">${body}</div>
    </article>`;
}

/**
 * A PR someone asked the user to review in Teams: the PR and who asked on one line, then what they
 * wrote and where, with the PR to open, the message in Teams, To-do and Dismiss.
 */
function teamsNeedHtml(n: Extract<NeedItem, { kind: "teams" }>, now: number): string {
  const a = n.ask;
  const latest = a.askers[0];
  const who = askersLine(a.askers);
  const pr = `PR ${a.prId}${a.title ? ` · ${a.title}` : ""}`;
  // The PR's title says what it's about; who asked, where and when are on the line under it.
  const title = a.title || `PR ${a.prId}`;
  const toTodo = `<button type="button" class="need-todo" data-act="need-todo" title="Move it to your to-dos" aria-label="Move to your to-dos: ${esc(pr)}, asked by ${esc(who)}">${svg("checklist")}<span>To-do</span></button>`;
  const dismiss = `<button type="button" class="icon-btn need-dismiss" data-act="need-dismiss" title="Dismiss" aria-label="Dismiss: ${esc(pr)}, asked by ${esc(who)}">${svg("dismiss")}</button>`;
  const asked = (x: CommsAsk["askers"][number]): string =>
    `<p class="ask-teams-line"><span class="ask-teams-who">${esc(x.name)}</span> ${esc(askerWhere(x))} · ${esc(agoPhrase(x.at, now))}</p>` +
    (x.snippet ? `<p class="ask-teams-quote">${esc(x.snippet)}</p>` : "");
  const others = a.askers.slice(1, 3).map(asked).join("");
  const more = a.askers.length > 3 ? `<p class="ask-teams-line">and ${a.askers.length - 3} more</p>` : "";
  const teams = latest?.link
    ? `<a class="btn sm" href="${esc(latest.link)}" target="_blank" rel="noopener" data-act="need-teams">${svg("chat")}<span>Open in Teams</span></a>`
    : "";
  return `
    <article class="need need-teams" data-key="need:${esc(n.key)}" data-ask="${a.id}" data-source="${esc(n.source)}">
      <div class="need-head">
        <span class="need-icon">${svg("chat")}</span>
        <button type="button" class="need-domain" data-act="need-pr" title="Open ${esc(pr)}">${esc(title)}</button>
        <span class="need-end">${toTodo}${dismiss}</span>
      </div>
      <div class="need-body">
        <div class="ask-card ask-teams">
          ${latest ? asked(latest) : ""}${others}${more}${askReviewHtml(a, now)}
          <div class="ask-card-actions">
            <button type="button" class="btn sm accent" data-act="need-pr">${svg("pullRequest")}<span>Review PR</span></button>${teams}
          </div>
        </div>
      </div>
    </article>`;
}

/**
 * A chat or email thread someone waits on you in: what it is on one line (it opens in the
 * Communication tab), then who asked, where and when, and what they need, with the chat in Teams or
 * the email in Outlook, To-do and Dismiss.
 */
function commsNeedHtml(n: Extract<NeedItem, { kind: "comms" }>, now: number): string {
  const c = n.need;
  const mail = c.source === "mail";
  const who = commsNeedWho(c);
  const title = commsNeedTitle(c);
  const label = `${title}, ${who}`;
  const ask = c.needsYou.charAt(0).toUpperCase() + c.needsYou.slice(1);
  const toTodo = `<button type="button" class="need-todo" data-act="need-todo" title="Move it to your to-dos" aria-label="Move to your to-dos: ${esc(label)}">${svg("checklist")}<span>To-do</span></button>`;
  const dismiss = `<button type="button" class="icon-btn need-dismiss" data-act="need-dismiss" title="Dismiss: nobody's waiting on you" aria-label="Dismiss: ${esc(label)}">${svg("dismiss")}</button>`;
  const open = c.link && (mail ? isOutlookLink(c.link) : isTeamsLink(c.link))
    ? `<a class="btn sm" href="${esc(c.link)}" target="_blank" rel="noopener" data-act="need-open">${svg(mail ? "mail" : "chat")}<span>${mail ? "Open in Outlook" : "Open in Teams"}</span></a>`
    : "";
  return `
    <article class="need need-teams need-comms" data-key="need:${esc(n.key)}" data-comms-need="${esc(c.key)}" data-source="${esc(n.source)}">
      <div class="need-head">
        <span class="need-icon">${svg(mail ? "mail" : "chat")}</span>
        <button type="button" class="need-domain" data-act="need-comms" title="${esc(c.summary || "Show it in Communication")}">${esc(title)}</button>
        <span class="need-end">${toTodo}${dismiss}</span>
      </div>
      <div class="need-body">
        <div class="ask-card ask-teams">
          <p class="ask-teams-line"><span class="ask-teams-who">${esc(who)}</span> ${esc(commsNeedWhere(c))} · ${esc(agoPhrase(c.lastAt, now))}</p>
          <p class="ask-teams-quote">${esc(ask)}</p>
          ${open ? `<div class="ask-card-actions">${open}</div>` : ""}
        </div>
      </div>
    </article>`;
}

/** The chats and email threads someone waits on you in. */
const commsNeedsNow = (): CommsNeed[] => data?.comms?.needs || [];

/** What Dismiss does to an S360 item. */
const S360_DISMISS = "Dismiss: it comes back only if it gets closer to its SLA or past it";

/**
 * An S360 item that needs you: its title (it opens in the S360 drawer), then where it stands with its
 * SLA and when it's due, with the item in S360, To-do and Dismiss.
 */
function s360NeedHtml(n: Extract<NeedItem, { kind: "s360" }>, now: number): string {
  const item = n.need.item;
  const label = `${item.title}, S360`;
  const toTodo = `<button type="button" class="need-todo" data-act="need-todo" title="Move it to your to-dos" aria-label="Move to your to-dos: ${esc(label)}">${svg("checklist")}<span>To-do</span></button>`;
  const dismiss = `<button type="button" class="icon-btn need-dismiss" data-act="need-dismiss" title="${esc(S360_DISMISS)}" aria-label="Dismiss: ${esc(label)}">${svg("dismiss")}</button>`;
  return `
    <article class="need need-teams need-s360" data-key="need:${esc(n.key)}" data-s360-need="${esc(n.need.key)}" data-source="${esc(n.source)}">
      <div class="need-head">
        <span class="need-icon">${svg("shield")}</span>
        <button type="button" class="need-domain" data-act="need-s360" title="Show it in S360">${esc(item.title)}</button>
        <span class="need-end">${toTodo}${dismiss}</span>
      </div>
      <div class="need-body">${s360NeedBody(n.need, now, false)}</div>
    </article>`;
}

/** An S360 item's ask: its SLA, due date and service, and how it's yours; the item in S360, and in Devis's thread a way to the drawer. */
function s360NeedBody(need: S360Need, now: number, notice: boolean): string {
  const item = need.item;
  const chip = slaChip(item, now);
  const facts = [item.due ? `due ${s360Date(item.due, now)}` : "", item.service].filter(Boolean).join(" · ");
  const link = /^https:\/\//i.test(item.link) ? item.link : "";
  const open = link ? `<a class="btn sm" href="${esc(link)}" target="_blank" rel="noopener" data-act="need-open">${svg("external")}<span>Open in S360</span></a>` : "";
  const show = notice ? `<button type="button" class="btn sm ghost" data-act="need-s360">Show in S360</button>` : "";
  return `<div class="ask-card ask-teams">
      <p class="ask-teams-line"><span class="ask-teams-who">${esc(chip.text)}</span>${facts ? ` · ${esc(facts)}` : ""}</p>
      <p class="ask-teams-quote">${esc(s360Roles(item))}</p>
      ${open || show ? `<div class="ask-card-actions">${open}${show}</div>` : ""}
    </div>`;
}

/** The S360 items that wait on you. */
const s360NeedsNow = (): S360Need[] => data?.s360?.needs || [];

/** Open an S360 item that waits on you in the S360 drawer, selected and in view. */
function showS360Need(key: string): void {
  const need = s360NeedsNow().find((n) => n.key === key);
  if (!need) return;
  selectS360(need.item.key, s360View.items);
  if (isFlat()) setSheet(false);
  openDrawer({ kind: "s360" }, true);
  const show = (): boolean => {
    const row = drawerBody.querySelector<HTMLElement>(`.ld-list [data-s360="${CSS.escape(need.item.key)}"]`);
    if (row) row.scrollIntoView({ block: "nearest" });
    return !!row;
  };
  if (!show()) void loadS360().then(() => void show());
}

/** Dismiss an S360 item from Needs you: it leaves at once, and comes back only if it gets worse. */
async function dismissS360Need(key: string): Promise<void> {
  if (!data?.s360) return;
  const before = data.s360.needs;
  const need = before.find((n) => n.key === key);
  if (need) noticeOutcomes.set(key, { text: `Dismissed ${noticeLabel({ kind: "s360", key: `s360:${key}`, source: key, need, at: 0 })}`, dropped: true });
  data.s360.needs = before.filter((n) => n.key !== key);
  renderToday(true);
  try {
    const res = await postJSON("/api/jarvis/s360/needs/dismiss", { key });
    if (data?.s360 && Array.isArray(res?.needs)) data.s360.needs = res.needs;
  } catch (e) {
    if ((e as ApiError).status !== 404 && data?.s360) {
      data.s360.needs = before;
      noticeOutcomes.delete(key);
      toast((e as Error).message, "err");
    }
  }
  renderToday(true);
  void loadS360();
}

/** Open a chat or thread that waits on you in Communication, selected and in view. */
function showCommsNeed(key: string): void {
  const need = commsNeedsNow().find((n) => n.key === key);
  if (!need) return;
  const at = revealConversation(need.source, need.id, need.day);
  if (isFlat()) setSheet(false);
  openDrawer({ kind: "comms" }, true);
  const show = (): boolean => {
    const row = drawerBody.querySelector<HTMLElement>(`.ld-list [data-chat="${CSS.escape(at)}"]`);
    if (row) row.scrollIntoView({ block: "nearest" });
    return !!row;
  };
  if (!show()) void Promise.all([loadChats(), loadMail()]).then(() => void show());
}

/** Dismiss a chat's or thread's ask: it leaves Needs you (or its notice leaves) at once, and it no longer shows as waiting in Communication. */
async function dismissCommsNeed(key: string): Promise<void> {
  if (!data?.comms) return;
  const before = data.comms.needs || [];
  const need = before.find((n) => n.key === key);
  if (need) noticeOutcomes.set(key, { text: `Dismissed ${noticeLabel({ kind: "comms", key: `comms:${key}`, source: key, need, at: 0 })}`, dropped: true });
  data.comms.needs = before.filter((n) => n.key !== key);
  renderToday(true);
  try {
    const res = await postJSON("/api/jarvis/comms/needs/dismiss", { key });
    if (data?.comms && Array.isArray(res?.needs)) data.comms.needs = res.needs;
  } catch (e) {
    if ((e as ApiError).status !== 404 && data?.comms) {
      data.comms.needs = before;
      noticeOutcomes.delete(key);
      toast((e as Error).message, "err");
    }
  }
  renderToday(true);
}

/** The open Teams asks: all of them, or those of a service ("org/project"). */
function teamsAsks(of = ALL_SERVICES): CommsAsk[] {
  const asks = data?.comms?.asks || [];
  if (of === ALL_SERVICES) return asks;
  const key = of.toLowerCase();
  return asks.filter((a) => serviceKey(a.org, a.project).toLowerCase() === key);
}

function askOf(node: Element): CommsAsk | undefined {
  const id = Number(node.closest<HTMLElement>("[data-ask]")?.dataset.ask);
  return data?.comms?.asks.find((a) => a.id === id);
}

/** Open the PR a Teams ask is about: here when the app knows enough of it, else in Azure DevOps. */
function openAskPr(ask: CommsAsk): void {
  const pr = askPr(ask, state.prs);
  if (pr) return void openPrWindow(pr);
  const enc = encodeURIComponent;
  const url = ask.url || `https://dev.azure.com/${enc(ask.org)}/${enc(ask.project)}/_git/${enc(ask.repo)}/pullrequest/${ask.prId}`;
  window.open(url, "_blank", "noopener");
}

/** Dismiss a Teams ask: it leaves Needs you (or its notice leaves) at once; a to-do made from it ticks on the next poll. */
async function dismissAsk(ask: CommsAsk): Promise<void> {
  if (!data?.comms) return;
  const before = data.comms.asks;
  const source = `need:teams:${ask.id}`;
  noticeOutcomes.set(source, { text: `Dismissed ${noticeLabel({ kind: "teams", key: `teams:${ask.id}`, source, ask, at: 0 })}`, dropped: true });
  data.comms.asks = before.filter((a) => a.id !== ask.id);
  renderToday(true);
  try {
    const res = await postJSON("/api/jarvis/comms/dismiss", { id: ask.id });
    if (data?.comms && Array.isArray(res?.asks)) data.comms.asks = res.asks;
  } catch (e) {
    if ((e as ApiError).status !== 404 && data?.comms) {
      data.comms.asks = before;
      noticeOutcomes.delete(source);
      toast((e as Error).message, "err");
    }
  }
  renderToday(true);
}

// ---- Domains: the rail's board -------------------------------------------------------

function renderDomains(force: boolean): void {
  const now = Date.now();
  // The service choices come from domains and PRs, so the PR list moves them too.
  const options = serviceOptions(data?.domains || [], state.prs);
  const sig = todayFingerprint(
    data,
    JSON.stringify([
      service,
      loadError,
      // What the to-dos took out of Needs you.
      data?.todos?.filter((t) => !t.done && t.source).map((t) => t.source!.key),
      options,
      // Ages ("4m") move on even when nothing else does.
      Math.floor(now / 60_000),
    ])
  );
  if (!force && sig === domainsSig) return;
  domainsSig = sig;

  if (service !== ALL_SERVICES && !options.includes(service)) service = ALL_SERVICES;
  serviceSelect.innerHTML =
    `<option value="${ALL_SERVICES}">All services</option>` +
    options.map((o) => `<option value="${esc(o)}">${esc(o.replace("/", " / "))}</option>`).join("");
  serviceSelect.value = service;
  serviceSelect.hidden = options.length < 2 && service === ALL_SERVICES;

  if (!data) {
    domainsBody.innerHTML = loadingHtml("domains");
    return;
  }

  const domains = data.domains.filter((t) => inService(t, service));
  const groups = groupDomains(domains, dayStart(now));
  const needs = visibleNeeds(needsItems(domains, teamsAsks(service), commsNeedsNow(), s360NeedsNow()), data.todos);
  const reviewed = reviewedInService(data.reviewed);
  const counts: Partial<Record<SectionId, number>> = {
    needs: needs.length,
    running: groups.running.length,
    idle: groups.idle.length,
    done: groups.done.length + reviewed.length,
  };
  const open = domains.filter((t) => t.status === "open").length;
  domainsCount.textContent = open ? String(open) : "";
  const allOpen = data.domains.filter((t) => t.status === "open").length;
  const working = data.domains.flatMap((t) => t.workers).filter((w) => workerState(w) === "working").length;
  leadWatch.textContent = allOpen ? `Watching ${allOpen} domain${allOpen === 1 ? "" : "s"}${working ? ` · ${working} working` : ""}` : "";
  statusLine.textContent = todaySummary(counts);
  root!.querySelector(".today-status")!.className = `today-status tone-${counts.needs ? "warn" : counts.running ? "run" : "ok"}`;

  const html: string[] = [staleNote()];
  if (!data.domains.length) {
    html.push(`
      <div class="today-start" data-key="start">
        <p class="today-start-title">Add your first domain</p>
        <p>A domain is an ADO work item, or a custom one. Start Copilot workers on it, and Devis keeps track.</p>
        <button type="button" class="btn sm accent" data-act="new-domain">${svg("add")}<span>Domain</span></button>
      </div>`);
  }
  for (const section of SECTIONS) {
    const id = section.id;
    if (id === "needs") continue;
    const count = counts[id] || 0;
    if (!count) continue;
    html.push(`<div class="rr-sec" data-section="${id}" data-key="sec:${id}">${subHead(section.title, count)}`);
    if (id === "done") {
      html.push(groups.done.map((t) => domainCard(t, now, "done")).join(""));
      html.push(reviewed.map((e) => reviewedRow(e, now)).join(""));
    } else html.push(groups[id].map((t) => domainCard(t, now, id)).join(""));
    html.push(`</div>`);
  }
  patchPane(domainsBody, html.join(""));
}

// ---- The day: Needs you, the overview, to-dos and the note -----------------------------

function renderDay(force: boolean): void {
  // The note can save before the Workspace is ever shown (an edit restored at startup).
  if (!root) return;
  const now = Date.now();
  const sig = JSON.stringify([
    todayFingerprint(data, ""),
    loadError,
    overviewCollapsed,
    overviewRefreshing,
    data?.todos?.map((t) => [t.id, t.text, t.done, t.author, t.source?.key, t.doneNote, t.parentId, t.due, t.priority, t.domainId && data?.domains.find((x) => x.id === t.domainId)?.title]),
    note?.version,
    noteDraft === null,
    noteSaving,
    noteError,
    noteMerged,
    noteConflict?.version,
    data?.devis ? [data.devis.n, data.devis.state, data.devis.title, data.devis.note] : null,
    data?.update ? [data.update.state, data.update.version, data.update.note, data.update.install, data.update.pause?.ships] : null,
    Math.floor(now / 60_000),
  ]);
  if (!force && sig === daySig) return;
  daySig = sig;

  const todos = data?.todos || [];
  // The count is of what's on the list: open top-level to-dos, not their subtasks.
  const openTodos = todos.filter((t) => !t.done && t.parentId === null).length;
  todosCount.textContent = openTodos ? String(openTodos) : "";
  paintNeedsPanel(now);
  paintDevisBanner(data?.devis || null);
  paintUpdateBanner(data?.update || null);

  if (!data) return;
  patchPane(overviewEl, renderOverview(data.domains, now));
  todoList.render(force);
  patchPane(noteBody, renderNote(now));
}

/**
 * The Needs you panel, with the line over Devis that opens it on a narrow window. Covers every
 * service: the filter belongs to the board in Domains. With what needs you in Devis's chat, it's off.
 */
function paintNeedsPanel(now: number): void {
  const needs = needsPanelOn() ? openNotices() : [];
  needsCount.textContent = needs.length ? String(needs.length) : "";
  needsBody.closest("[data-rs]")?.classList.toggle("has-needs", needs.length > 0);
  railNew.needs = needs.length;
  paintRailBadge();
  const banner = needs.length ? `${needs.length} thing${needs.length === 1 ? "" : "s"} need${needs.length === 1 ? "s" : ""} you` : "";
  needsBanner.hidden = !banner;
  if (needsBanner.dataset.text !== banner) {
    needsBanner.dataset.text = banner;
    needsBanner.innerHTML = banner ? `${svg("warning")}<span>${esc(banner)}</span><span class="jv-banner-go">Show</span>` : "";
  }
  if (!needsPanelOn()) return;
  if (!data) {
    needsBody.innerHTML = loadingHtml("Today");
    return;
  }
  patchPane(
    needsBody,
    staleNote() + (needs.length ? needs.map((n) => needHtml(n, now)).join("") : `<p class="rs-empty" data-key="none">${esc(SECTIONS[0].empty)}</p>`)
  );
}

/** A ship to Devis itself: deploying, just live, or rolled back. Shown over the chat in every layout. */
function paintDevisBanner(b: DevisBanner | null): void {
  const text = b ? devisBannerText(b) : "";
  const key = b ? `${b.n}|${b.state}|${text}` : "";
  devisBannerEl.hidden = !b;
  if (devisBannerEl.dataset.key === key) return;
  devisBannerEl.dataset.key = key;
  if (!b) {
    devisBannerEl.innerHTML = "";
    return;
  }
  const tone = b.state === "deploying" ? "accent" : b.state === "live" ? "ok" : "bad";
  devisBannerEl.className = `jv-devis tone-${tone}`;
  const icon = b.state === "deploying" ? "sync" : b.state === "live" ? "check" : "warning";
  const details = `<button type="button" class="btn sm ghost" data-act="devis-settings">${b.state === "live" ? "History" : "Details"}</button>`;
  const now = devisCanShipNow(b)
    ? `<button type="button" class="btn sm" data-act="devis-ship-now" data-n="${b.n}" title="Stop the work in flight and ship now. Reviews start again; workers carry on from their next message.">Ship now</button>`
    : "";
  const dismiss =
    b.state === "deploying"
      ? ""
      : `<button type="button" class="icon-btn" data-act="devis-dismiss" data-n="${b.n}" title="Dismiss" aria-label="Dismiss">${svg("dismiss")}</button>`;
  devisBannerEl.innerHTML = `${svg(icon)}<span class="jv-devis-t" title="${esc(text)}">${esc(text)}</span>${now}${details}${dismiss}`;
}

/** A release of Devis: ready, installing, just live, failed, or paused because this build is from your source. */
function paintUpdateBanner(b: UpdateBanner | null): void {
  const text = b ? updateBannerText(b) : "";
  const key = b ? `${b.state}|${b.version}|${text}` : "";
  updateBannerEl.hidden = !b;
  if (updateBannerEl.dataset.key === key) return;
  updateBannerEl.dataset.key = key;
  if (!b) {
    updateBannerEl.innerHTML = "";
    return;
  }
  const tone = b.state === "installing" ? "accent" : b.state === "live" || b.state === "ready" ? "ok" : b.state === "paused" ? "warn" : "bad";
  updateBannerEl.className = `jv-devis jv-update tone-${tone}`;
  const lead = b.state === "installing" ? "sync" : b.state === "live" ? "check" : b.state === "ready" || b.state === "paused" ? "download" : "warning";
  const v = esc(b.version);
  const whatsNew = b.state === "ready" || b.state === "paused" || b.state === "live" ? `<a class="btn sm ghost" href="${esc(b.url)}" target="_blank" rel="noopener">What's new</a>` : "";
  let actions = "";
  if (b.state === "ready") {
    actions = `<button type="button" class="btn sm" data-act="update-install" data-mode="now" data-version="${v}">Restart now</button>
      <button type="button" class="btn sm accent" data-act="update-install" data-mode="idle" data-version="${v}">When workers are done</button>`;
  } else if (b.state === "paused") {
    actions = `<button type="button" class="btn sm" data-act="update-bring" data-version="${v}">Bring it into your source</button>`;
  } else if (b.state !== "live") {
    actions = `<button type="button" class="btn sm ghost" data-act="devis-settings">Details</button>`;
  }
  const dismiss =
    b.state === "installing"
      ? ""
      : `<button type="button" class="icon-btn" data-act="update-dismiss" data-version="${v}" title="Dismiss" aria-label="Dismiss">${svg("dismiss")}</button>`;
  updateBannerEl.innerHTML = `${svg(lead)}<span class="jv-devis-t" title="${esc(text)}">${esc(text)}</span>${whatsNew}${actions}${dismiss}`;
}

// ---- Today: to-dos ------------------------------------------------------------------
// The list itself (subtasks, due dates, priority, selection, starting a domain) is todoList.ts.

/**
 * Take an ask on as a to-do: it leaves Needs you, or Devis's thread (a receipt stays), at once, and the to-do
 * it becomes remembers it, so it ticks itself once the ask is gone. Undo takes the to-do back out.
 */
async function needToTodo(button: HTMLElement): Promise<void> {
  const source = button.closest<HTMLElement>("[data-source]")?.dataset.source;
  const item = data ? needsItems(data.domains, teamsAsks(), commsNeedsNow(), s360NeedsNow()).find((n) => n.source === source) : undefined;
  if (!item || !data) return;
  const { text, source: from } = needTodo(item);
  // Where the keyboard goes once the ask is gone: the next one's To-do, else the new to-do.
  const panelItem = button.closest<HTMLElement>(".need");
  const shown = panelItem ? [...needsBody.querySelectorAll<HTMLElement>(".need")] : openNoticeEls();
  const mine = panelItem ?? button.closest<HTMLElement>(".nt");
  const next = mine ? shown[shown.indexOf(mine) + 1]?.dataset.source : undefined;
  const iso = new Date().toISOString();
  const placeholder: Todo = {
    id: -Date.now(),
    text,
    done: false,
    author: "you",
    createdAt: iso,
    updatedAt: iso,
    doneAt: null,
    source: from,
    doneNote: null,
    parentId: null,
    due: null,
    priority: 0,
    domainId: null,
  };
  data.todos = [...(data.todos || []), placeholder];
  const had = new Set((data.todos || []).map((t) => t.id));
  renderToday(true);
  const ok = await todoList.act("/api/jarvis/todos", { text, source: from }, () => {
    if (data?.todos) data.todos = data.todos.filter((t) => t !== placeholder);
  });
  renderDomains(true);
  if (!ok) return;
  const added = data.todos?.find((t) => !t.done && t.id > 0 && !had.has(t.id) && t.source?.key === from.key);
  // The service hands back the PR's open to-do rather than a second one; that one isn't undone.
  const kept = added
    ? undefined
    : from.pr
      ? data.todos?.find((t) => !t.done && t.id > 0 && openTodoKeys([t]).has(prTodoKey(from.pr!)))
      : data.todos?.find((t) => !t.done && t.id > 0 && t.source?.key === from.key);
  if (next) root!.querySelector<HTMLElement>(`:is(.nt, .need)[data-source="${CSS.escape(next)}"] [data-act='need-todo']`)?.focus({ preventScroll: true });
  else if (added || kept) todoList.focusTodo((added || kept)!.id);
  toast(
    added || !kept ? "Moved to your to-dos" : "It's already in your to-dos",
    "ok",
    added ? { label: "Undo", run: () => void todoList.act("/api/jarvis/todos/delete", { id: added.id }).then(() => renderDomains(true)) } : undefined
  );
}

/**
 * Add to-dos that remember where they came from (an S360 item, a PR), shown at once. The service
 * hands back the open one already there rather than a second; Undo takes out only what this added.
 */
async function addSourcedTodos(picks: Array<{ text: string; source: TodoSource }>): Promise<void> {
  if (!data || !picks.length) return;
  const had = new Set((data.todos || []).map((t) => t.id));
  const keys = new Set(picks.map((p) => p.source.key));
  const iso = new Date().toISOString();
  const placeholders: Todo[] = picks.map((p, i) => ({
    id: -Date.now() - i,
    text: p.text,
    done: false,
    author: "you",
    createdAt: iso,
    updatedAt: iso,
    doneAt: null,
    source: p.source,
    doneNote: null,
    parentId: null,
    due: null,
    priority: 0,
    domainId: null,
  }));
  data.todos = [...(data.todos || []), ...placeholders];
  renderToday(true);
  const ok = await todoList.actMany(
    picks.map((p) => ["/api/jarvis/todos", { text: p.text, source: p.source }]),
    () => {
      if (data?.todos) data.todos = data.todos.filter((t) => !placeholders.includes(t));
    }
  );
  renderToday(true);
  if (!ok) return;
  const added = (data?.todos || []).filter((t) => !t.done && t.id > 0 && !had.has(t.id) && !!t.source && keys.has(t.source.key));
  const already = picks.length - added.length;
  const text = !added.length
    ? picks.length === 1
      ? "It's already in your to-dos"
      : "They're already in your to-dos"
    : (added.length === 1 ? "Added to your to-dos" : `Added ${added.length} to-dos`) + (already > 0 ? `; ${already} already there` : "");
  toast(
    text,
    "ok",
    added.length
      ? {
          label: "Undo",
          run: () => void todoList.actMany(added.map((t) => ["/api/jarvis/todos/delete", { id: t.id }])).then(() => renderToday(true)),
        }
      : undefined
  );
}

/** Make an S360 item a to-do; it ticks itself once S360 closes the item. */
async function s360ToTodo(item: S360Item, from?: HTMLElement): Promise<void> {
  const inDetail = !!from?.closest(".ld-detail");
  await addSourcedTodos([s360Todo(item)]);
  // The detail's button goes once the item is in the to-dos; keep the keyboard in the detail.
  if (inDetail && (!document.activeElement || document.activeElement === document.body)) {
    const detail = drawerBody.querySelector<HTMLElement>(".ld-detail");
    (detail?.querySelector<HTMLElement>(".ld-acts :is(a[href], button)") ?? detail)?.focus({ preventScroll: true });
  }
}

// ---- Today: the quick note ----------------------------------------------------------

const noteValue = (): string => noteDraft ?? note?.text ?? "";

function noteState(now: number): { text: string; tone: string; title: string } {
  if (noteConflict) return { text: "Changed elsewhere", tone: "warn", title: "" };
  if (noteError) return { text: "Not saved", tone: "warn", title: noteError };
  if (noteSaving || noteDraft !== null) return { text: "Saving…", tone: "run", title: "" };
  if (!note) return { text: noteLoading ? "Loading…" : "", tone: "idle", title: "" };
  if (!note.updatedAt) return { text: "", tone: "idle", title: "" };
  const when = agoPhrase(note.updatedAt, now);
  const who = note.updatedBy && note.updatedBy !== "you" ? note.updatedBy : "";
  return { text: who ? `${who} added ${when}` : `Saved ${when}`, tone: who ? "run" : "idle", title: "" };
}

function renderNote(now: number): string {
  const s = noteState(now);
  const conflict = noteConflict
    ? `<div class="note-conflict" data-key="note-conflict" role="alert">
        <p>The note was changed somewhere else while you were editing it.</p>
        <div class="note-conflict-actions">
          <button type="button" class="btn sm" data-act="note-keep-both">Keep both</button>
          <button type="button" class="btn sm ghost" data-act="note-keep-mine">Keep mine</button>
          <button type="button" class="btn sm ghost" data-act="note-use-saved">Use the saved one</button>
        </div>
      </div>`
    : "";
  const merged = noteMerged ? `<p class="note-merged" data-key="note-merged">${esc(noteMerged)}</p>` : "";
  return `${conflict}${merged}
      <textarea class="quick-note" data-role="quick-note" data-max="480" rows="5" maxlength="${NOTE_MAX_CHARS}" spellcheck="true"
        aria-label="Quick note" placeholder="Anything to keep in mind. Devis and your workers can read it when you ask."${
          note || noteDraft !== null ? "" : " disabled"
        }>
${esc(noteValue())}</textarea>
      <p class="note-foot" data-key="note-foot"><span class="note-state tone-${s.tone}" role="status"${s.title ? ` title="${esc(s.title)}"` : ""}>${esc(s.text)}</span></p>`;
}

/** Repaint just the note's status, so typing doesn't repaint the pane. */
function paintNoteState(): void {
  const label = noteBody?.querySelector<HTMLElement>(".note-state");
  if (!label) return;
  const s = noteState(Date.now());
  label.textContent = s.text;
  label.className = `note-state tone-${s.tone}`;
  if (s.title) label.title = s.title;
  else label.removeAttribute("title");
}

async function loadNote(): Promise<void> {
  if (noteLoading) return;
  noteLoading = true;
  try {
    const res = await getJSON("/api/jarvis/note");
    const fresh = res?.note as QuickNote | undefined;
    // A save that landed meanwhile may already be newer.
    if (fresh && (!note || fresh.version >= note.version)) note = fresh;
    if (fresh && noteDraft === null) restoreNoteDraft(fresh);
  } catch {
    /* the next poll tries again */
  } finally {
    noteLoading = false;
    renderDay(true);
  }
}

/** Restore and save a quick-note edit an earlier page left unsaved, if there is one. */
export function resumeNoteDraft(): void {
  try {
    if (!localStorage.getItem(NOTE_DRAFT_KEY)) return;
  } catch {
    return;
  }
  if (!note) void loadNote();
}

/**
 * Keep the unsaved edit in the page's storage: the saved copy it started from, and the
 * ids of saves of it that may have landed (one in flight, the one sent on the way out).
 * The window reloads when the service restarts; this brings the edit back on the other side.
 */
function stashNote(extra?: [string, string]): void {
  clearTimeout(noteStashTimer);
  try {
    if (noteDraft === null) localStorage.removeItem(NOTE_DRAFT_KEY);
    else {
      const base = noteBase ?? note;
      const sends = [noteSending, extra].filter((s): s is [string, string] => !!s);
      localStorage.setItem(NOTE_DRAFT_KEY, JSON.stringify({ text: noteDraft, base: base?.version ?? 0, baseText: base?.text ?? "", sends }));
    }
  } catch {
    /* storage off or full: the save on the way out still tries */
  }
}

function stashNoteSoon(): void {
  clearTimeout(noteStashTimer);
  noteStashTimer = window.setTimeout(() => stashNote(), 300);
}

const newSaveId = (): string =>
  typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** A save this page sent, by id, with its text: when the note names it, everything after it was appended. */
function rememberSave(id: string, text: string): void {
  ownSaves.set(id, text);
  while (ownSaves.size > 20) ownSaves.delete(ownSaves.keys().next().value!);
}

/** An edit the last page didn't get to save: put it back and save it, merging with anything added since. */
function restoreNoteDraft(saved: QuickNote): void {
  let stash: { text?: unknown; base?: unknown; baseText?: unknown; sends?: unknown } | null = null;
  try {
    stash = JSON.parse(localStorage.getItem(NOTE_DRAFT_KEY) || "null");
  } catch {
    /* unreadable: nothing to restore */
  }
  if (!stash || typeof stash.text !== "string") return;
  if (Array.isArray(stash.sends)) {
    for (const s of stash.sends) if (Array.isArray(s) && typeof s[0] === "string" && typeof s[1] === "string") rememberSave(s[0], s[1]);
  }
  noteDraft = stash.text;
  noteBase = { text: typeof stash.baseText === "string" ? stash.baseText : "", version: Number(stash.base) || 0, updatedAt: null, updatedBy: null };
  mergeNote(saved);
  // It made it after all (the save on the way out landed), or it needs the user's call.
  if (noteDraft === null || noteConflict) return stashNote();
  noteMerged ||= "Your unsaved edit from before the app reloaded is back, and saving.";
  scheduleNoteSave(0);
}

function onNoteInput(area: HTMLTextAreaElement): void {
  if (noteDraft === null) noteBase = note;
  noteDraft = area.value;
  scheduleNoteSave(NOTE_SAVE_MS);
  stashNoteSoon();
  if (noteMerged) {
    noteMerged = "";
    renderDay(true);
  } else paintNoteState();
}

function scheduleNoteSave(ms: number): void {
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => void saveNote(), ms);
}

/** Save now, when there's an edit waiting. */
function flushNote(): Promise<void> {
  clearTimeout(noteTimer);
  return saveNote();
}

async function saveNote(): Promise<void> {
  clearTimeout(noteTimer);
  if (noteSaving || noteDraft === null || noteConflict) return;
  const text = noteDraft;
  const base = noteBase?.version ?? note?.version ?? 0;
  const saveId = newSaveId();
  rememberSave(saveId, text);
  noteSending = [saveId, text];
  noteSaving = true;
  paintNoteState();
  try {
    const res = await postJSON("/api/jarvis/note", { text, base, saveId });
    note = res.note as QuickNote;
    noteError = "";
    noteRetryMs = NOTE_RETRY_MS;
    // Typed on while it saved: the rest goes in the next save, from this version.
    if (noteDraft === text) {
      noteDraft = null;
      noteBase = null;
    } else noteBase = note;
  } catch (e) {
    const err = e as ApiError;
    if (err.status === 409 && err.data?.note) {
      // The app answered: whatever failed before is past.
      noteError = "";
      noteRetryMs = NOTE_RETRY_MS;
      mergeNote(err.data.note as QuickNote);
    } else {
      noteError = `Couldn't save the note: ${err.message}. It's kept here and saved when the app answers.`;
      scheduleNoteSave(noteRetryMs);
      noteRetryMs = Math.min(noteRetryMs * 2, 60_000);
    }
  } finally {
    noteSending = null;
    noteSaving = false;
    stashNote();
    // Typed on while it saved, or merged with what was added meanwhile: save the rest.
    if (noteDraft !== null && !noteConflict && !noteError) scheduleNoteSave(NOTE_SAVE_MS);
    renderDay(true);
  }
}

/** The note moved on while the user edited it: drop what already landed, fold in what was added, or ask. */
function mergeNote(saved: QuickNote): void {
  note = saved;
  if (noteDraft === null) return;
  const own = saved.lastSaveId ? ownSaves.get(saved.lastSaveId) : undefined;
  const result = reconcileNote(noteBase?.text ?? "", noteDraft, saved.text, own);
  if (result.kind === "conflict") {
    noteConflict = saved;
    return;
  }
  noteBase = saved;
  if (result.kind === "landed") {
    noteDraft = null;
    noteBase = null;
    return;
  }
  noteDraft = result.text;
  if (result.added) noteMerged = `${saved.updatedBy || "Someone"} added to the note while you were typing. It's below your text.`;
}

function resolveConflict(choice: "both" | "mine" | "saved"): void {
  const saved = noteConflict;
  if (!saved) return;
  noteConflict = null;
  if (choice === "saved" || noteDraft === null) {
    noteDraft = null;
    noteBase = null;
    note = saved;
  } else {
    if (choice === "both") noteDraft = `${noteDraft.replace(/\s+$/, "")}\n\n${saved.text}`;
    noteBase = saved;
    scheduleNoteSave(0);
  }
  stashNote();
  renderDay(true);
}

// ---- Today: the overview ------------------------------------------------------------

/** "Today so far": a short write-up of the day across domains. What each domain is doing is on its card. */
function renderOverview(domains: TodayDomain[], now: number): string {
  const start = dayStart(now);
  const o = data?.overview;
  if (!todayHasDomains(domains, start) && !o?.text) return "";
  const phase = overviewRefreshing ? "updating" : o?.phase || "none";
  const freshness = overviewRefreshing ? "Updating…" : overviewFreshness(o, now);
  const tone = phase === "failed" ? "warn" : phase === "updating" ? "run" : "idle";
  const written = o?.at ? new Date(o.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "";
  const tip =
    phase === "failed" && o?.error
      ? `The last write-up didn't work out: ${o.error}`
      : o?.model && o.at
        ? `Written by ${o.model} at ${written}. A new one is written about once an hour when Today changes; Refresh writes one now.`
        : "";
  const head = `
    <div class="ov-head">
      <span class="ov-title">${svg("sparkle")}<span>Today so far</span></span>
      ${overviewCollapsed ? `<span class="ov-sum">${esc(overviewSummary(domains, start))}</span>` : ""}
      <span class="ov-fresh tone-${tone}"${tip ? ` title="${esc(tip)}"` : ""}>${phase === "updating" ? '<span class="spinner"></span>' : ""}<span class="ov-fresh-text">${esc(freshness)}</span></span>
      ${phase === "failed" ? `<button type="button" class="btn sm ghost ov-retry" data-act="ov-refresh" data-role="retry">Retry</button>` : ""}
      <button type="button" class="icon-btn" data-act="ov-refresh" data-role="refresh" title="Write a new overview now" aria-label="Write a new overview now"${overviewRefreshing ? " disabled" : ""}>${svg("sync")}</button>
      <button type="button" class="icon-btn ov-toggle" data-act="ov-toggle" aria-expanded="${!overviewCollapsed}"
        title="${overviewCollapsed ? "Show the overview" : "Fold the overview"}" aria-label="${overviewCollapsed ? "Show the overview" : "Fold the overview"}">${svg("chevron")}</button>
    </div>`;
  if (overviewCollapsed) return `<section class="ov collapsed" data-key="ov" aria-label="Today so far">${head}</section>`;
  // It's written hourly, so between write-ups it shows as is; it dims only while a
  // new one is on its way, or when the last attempt failed.
  const dim = !!o?.stale && phase !== "fresh";
  const staleTip =
    phase === "failed" && o?.at
      ? `From ${written}. A newer write-up couldn't be made.`
      : "From before the latest changes. A new one is on its way.";
  const narrative = o?.text
    ? `<ul class="ov-narrative${dim ? " stale" : ""}"${dim ? ` title="${esc(staleTip)}"` : ""}>${narrativeHtml(o.text, domains)}</ul>`
    : `<p class="ov-pending">${esc(phase === "failed" ? "No write-up yet. Retry writes one." : "The day's write-up comes once there's news. Refresh writes one now.")}</p>`;
  return `<section class="ov" data-key="ov" aria-label="Today so far">${head}${narrative}</section>`;
}

/** The narrative as list items of escaped text; domain mentions become links to their cards. */
function narrativeHtml(text: string, domains: TodayDomain[]): string {
  return narrativeLines(text, domains)
    .map((line) => `<li>${line.map((part) => mentionHtml(part)).join("")}</li>`)
    .join("");
}

function mentionHtml(part: NarrativePart): string {
  if (part.mention && part.domainId) {
    // Inline, not a <button>: a button lays out as one block, so a long title would sit on a line of its own.
    return `<span class="ov-mention" role="button" tabindex="0" data-act="ov-jump" data-role="mention" data-jump="${esc(part.domainId)}">${esc(part.text)}</span>`;
  }
  // A domain outside the service filter, or one gone since the write-up.
  if (part.mention) return `<strong>${esc(part.text)}</strong>`;
  return esc(part.text);
}

async function refreshOverview(): Promise<void> {
  if (overviewRefreshing) return;
  overviewRefreshing = true;
  renderToday(true);
  try {
    const res = await postJSON("/api/jarvis/overview/refresh", {});
    if (data && res?.overview) data.overview = res.overview;
  } catch (e) {
    toast("Could not refresh the overview: " + (e as Error).message, "err");
  } finally {
    overviewRefreshing = false;
    renderToday(true);
    clearTimeout(todayTimer);
    todayTimer = window.setTimeout(() => void loadToday(), MID_MS);
  }
}

/** Show a domain's row in the rail; one hidden by the service filter is brought into view first. Else open it. */
function jumpToDomain(domainId: string): void {
  const find = (): HTMLElement | null => domainsBody.querySelector<HTMLElement>(`.rr[data-domain="${CSS.escape(domainId)}"]`);
  const domain = data?.domains.find((t) => t.id === domainId);
  if (!domain) return;
  if (!inService(domain, service)) {
    service = ALL_SERVICES;
    writePref(SERVICE_KEY, service);
  }
  revealRail("domains");
  renderToday(true);
  const row = find();
  if (row) return flashInView(row, row.querySelector<HTMLElement>(".rr-main"));
  openDrawer({ kind: "domain", domainId });
}

/** Show the first thing a domain waits on you for: under Needs you, or its notice in Devis's thread. */
function jumpToNeed(domainId: string): void {
  if (needsPanelOn()) {
    if (drawer) closeDrawer(false);
    revealRail("needs");
    const need = needsBody.querySelector<HTMLElement>(`.need[data-need="${CSS.escape(domainId)}"]`);
    if (need) return flashInView(need, need.querySelector<HTMLElement>(".need-body button, .need-body textarea, .need-body input"));
  } else {
    const item = leadPane.log.querySelector<HTMLElement>(`.nt:not(.done)[data-domain="${CSS.escape(domainId)}"]`);
    if (item) return goToNotice(item.dataset.source || "");
    if (drawer) closeDrawer(false);
  }
  // Taken on as a to-do: that's where it is now. Else the domain itself.
  revealRail("todos");
  const todo = todosBody.querySelector<HTMLElement>(`.todo-src[data-src-domain="${CSS.escape(domainId)}"]`)?.closest<HTMLElement>(".todo");
  if (todo) return flashInView(todo, todo.querySelector<HTMLElement>(".todo-check, .todo-pick"));
  openDomainById(domainId);
}

function flashInView(el: HTMLElement, focus: HTMLElement | null): void {
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
  el.classList.remove("flash");
  void el.offsetWidth;
  el.classList.add("flash");
  focus?.focus({ preventScroll: true });
}

/** A stable identity for a control across repaints: its owners' ids plus its own role. */
function focusKey(node: HTMLElement): string | null {
  if (!node.matches('button, textarea, input, a[href], [role="button"][tabindex]')) return null;
  const owners = ["data-domain", "data-pr", "data-session", "data-request", "data-todo", "data-meet", "data-s360", "data-s360-need"].map(
    (attr) => node.closest<HTMLElement>(`[${attr}]`)?.getAttribute(attr) || ""
  );
  const own = ["data-draft", "data-act", "data-decide", "data-choice", "data-draft-action", "data-review-copy", "data-repos", "data-ship", "data-ship-ack", "data-jump", "data-role", "data-day", "data-group", "data-index"].map((attr) => node.getAttribute(attr) ?? "");
  return [...owners, ...own, node.tagName].join("|");
}

/** A group's quiet head inside the rail's Domains: its name and count. */
const subHead = (title: string, count: number): string =>
  `<h4 class="rr-group" data-key="h">${esc(title)}<span>${count}</span></h4>`;

function reviewedRow(e: JarvisEvent, now: number): string {
  return `
    <div class="rr is-done" data-key="rev:${esc(e.at)}">
      <span class="rr-main" title="Pull request review · ${esc(agoPhrase(e.at, now))}">
        <span class="rdot tone-ok"></span><span class="rr-t ell">${esc(e.text)}</span><span class="rr-tm">${esc(ago(e.at, now))}</span>
      </span>
    </div>`;
}

const SECTION_TONE: Record<BoardSection, string> = { running: "run", idle: "idle", done: "ok" };

/**
 * A domain in the rail: its state, title and when it last moved. It opens in the drawer;
 * ✓ marks it done, and right-click (or Shift+F10 / the Menu key) has the rest: artifacts,
 * status, pull requests, a worker, …
 */
function domainCard(domain: TodayDomain, now: number, section: BoardSection): string {
  const asks = domainNeeds([domain]);
  const done = domain.status === "done";
  const tone = asks.length ? "warn" : domain.validation?.failures.length ? "bad" : SECTION_TONE[section];
  const working = domain.workers.filter((w) => workerState(w) === "working");
  const workers = domain.workers.length
    ? `${domain.workers.length} worker${domain.workers.length === 1 ? "" : "s"}${working.length ? `, ${working.length} working` : ""}`
    : "No worker yet";
  const tip = [asks.length ? `Needs you: ${asks.map(needLine).join(" · ")}` : "", domainMeta(domain), done ? "" : workers].filter(Boolean).join("\n");
  const at = done ? domain.doneAt : domain.updatedAt;
  const doing = working.find((w) => w.activity);
  const { shown, more } = cardPrs(domain.prs);
  const vChip = validationChip(domain.validation);
  const cChip = prCommentsChip(domain.prComments);
  const bChip = prBuildsChip(domain.prBuilds);
  const chips = [
    ...shown.map((p) => {
      const chip = prChipText(p);
      return `<button type="button" class="rr-chip tone-${chip.tone}" data-act="domain-prs" title="${esc(p.snapshot?.title || `PR ${p.prId}`)}">${svg("pullRequest")}<span>${esc(chip.text)}</span></button>`;
    }),
    more ? `<button type="button" class="rr-chip" data-act="domain-prs" title="All of this domain's pull requests">+${more}</button>` : "",
    vChip
      ? `<button type="button" class="rr-chip tone-${vChip.tone}" data-act="domain-validation" title="${esc(validationChipTitle(domain.validation))}">${svg("flow")}<span>${esc(vChip.text)}</span></button>`
      : "",
    cChip
      ? `<button type="button" class="rr-chip tone-${cChip.tone}" data-act="domain-comments" title="Review comments on this domain's PRs">${svg("chat")}<span>${esc(cChip.text)}</span></button>`
      : "",
    bChip
      ? `<button type="button" class="rr-chip tone-${bChip.tone}" data-act="domain-comments" title="Failed builds on this domain's PRs">${svg("pipeline")}<span>${esc(bChip.text)}</span></button>`
      : "",
  ].join("");
  const sub = doing ? `<span class="rr-doing ell">${esc(workerName(doing.label))} · ${esc(doing.activity)}</span>` : "";
  return `
    <div class="rr${asks.length ? " needs" : ""}${done ? " is-done" : ""}" data-key="domain:${esc(domain.id)}" data-domain="${esc(domain.id)}">
      <button type="button" class="rr-main" data-act="open-domain" aria-haspopup="menu" aria-keyshortcuts="Shift+F10" title="${esc(tip)}">
        <span class="rdot tone-${tone}"></span>${domain.kind === "devis" ? `<span class="rr-devis" title="A change to Devis itself">Devis</span>` : ""}<span class="rr-t ell">${esc(domain.title)}</span><span class="rr-tm">${esc(ago(at, now))}</span>
      </button>
      <span class="rr-ha">
        ${done ? "" : `<button type="button" class="icon-btn" data-act="done" title="Mark done" aria-label="Mark done: ${esc(domain.title)}">${svg("check")}</button>`}
      </span>
      ${sub || chips ? `<div class="rr-p">${sub}${chips}</div>` : ""}
    </div>`;
}

/** A domain row's context menu: everything its old card had. `point` is where the menu opens. */
function domainMenu(domain: TodayDomain, anchor: HTMLElement, point: { x: number; y: number }): void {
  const done = domain.status === "done";
  const open = (tab?: LeftTab) => (): void => openDrawer({ kind: "domain", domainId: domain.id, tab });
  const status = (to: "done" | "open") => (): void =>
    void act(anchor, () => postJSON("/api/jarvis/domains/update", { id: domain.id, status: to }));
  const entries: ContextMenuEntry[] = [
    { label: "Open", icon: "panel", run: open() },
    { label: "Artifacts", icon: "file", run: open("artifacts") },
    { label: "Status updates", icon: "clock", run: open("status") },
    { label: "Pull requests", icon: "pullRequest", run: open("prs") },
    { label: "Validation", icon: "flow", run: open("validation") },
  ];
  if (domainNeeds([domain]).length) entries.unshift({ label: "Show what it needs", icon: "warning", run: () => jumpToNeed(domain.id) });
  if (done) entries.push({ label: "Reopen", icon: "sync", run: status("open") });
  else {
    entries.push({ label: "Start a worker", icon: "play", run: () => openStartWorker(domain) });
    entries.push({ label: "Mark done", icon: "check", run: status("done") });
  }
  const url = domain.workItem?.url;
  if (url) entries.push({ label: "Open in Azure DevOps", icon: "external", run: () => void window.open(url, "_blank", "noopener") });
  entries.push({ label: "Remove", icon: "trash", run: () => confirmDeleteDomain(domain) });
  openContextMenu(point.x, point.y, `Domain: ${domain.title}`, entries, () => refocusRow(anchor, `domain:${domain.id}`));
}

/** Back to the row the menu opened on; a repaint while it was open may have replaced the element. */
function refocusRow(anchor: HTMLElement, key: string): void {
  const main = anchor.isConnected ? anchor : root?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] .rr-main`);
  main?.focus();
}

/** A PR row's context menu. It acts on the row it opened on, whatever else is selected. */
function prMenu(pr: PR, anchor: HTMLElement, point: { x: number; y: number }): void {
  const id = prIdentity(pr);
  const entries: ContextMenuEntry[] = [
    { label: "Open in Azure DevOps", icon: "azureDevOps", disabled: !pr.url, run: () => void window.open(pr.url, "_blank", "noopener") },
    { label: "Open in separate window", icon: "panel", run: () => openPrWindow(pr) },
  ];
  // Like the copy entries: the whole selection when the row is in it.
  const t = prTodoTargets(pr, selectedPrs(), contextIsSelectedRow(id), data?.todos);
  if (t.picked.length) {
    entries.push({
      label: t.total > 1 ? `Add ${t.picked.length} PRs to to-dos` : "Add to to-dos",
      hint: t.already ? `${t.already} already in your to-dos` : undefined,
      icon: "checklist",
      sepBefore: true,
      run: () => void addSourcedTodos(t.picked.map(prTodo)),
    });
  } else entries.push({ label: t.total > 1 ? "All in your to-dos" : "In your to-dos", icon: "checklist", sepBefore: true, disabled: true, run: () => {} });
  const copyFrom = entries.length;
  for (const link of linkMenuEntries(pr, selectedPrs(), contextIsSelectedRow(id))) {
    entries.push({
      label: link.label,
      icon: "copy",
      sepBefore: entries.length === copyFrom,
      run: () => void copyText(link.text).then((ok) => toast(ok ? (link.count > 1 ? `Copied ${link.count} links` : "Copied the link") : "Couldn't copy to the clipboard", ok ? "ok" : "err")),
    });
  }
  // Opening closes any menu already up (and its onClose clears its row), so mark this row after.
  openContextMenu(point.x, point.y, `Pull request #${pr.id}: ${pr.title}`, entries, () => refocusRow(anchor, `pr:${id}`), () => {
    if (contextRow() !== id) return;
    setContextRow(null);
    renderPrs(true);
  });
  setContextRow(id);
  renderPrs(true);
}

/** An S360 row's context menu: make it a to-do, or open it where it lives. */
function s360Menu(item: S360Item, anchor: HTMLElement, point: { x: number; y: number }): void {
  const inTodos = openTodoKeys(data?.todos).has(s360TodoKey(item));
  const https = (url: string): string => (/^https:\/\//i.test(url) ? url : "");
  const open = (url: string) => () => void window.open(url, "_blank", "noopener");
  const entries: ContextMenuEntry[] = [];
  if (!item.resolvedAt) {
    entries.push(
      inTodos
        ? { label: "In your to-dos", icon: "checklist", disabled: true, run: () => {} }
        : { label: "Add to to-dos", icon: "checklist", hint: "It ticks itself once S360 closes the item", run: () => void s360ToTodo(item) }
    );
  }
  const link = https(item.link);
  const guide = https(item.url);
  const ado = https(item.adoUrl);
  if (link) entries.push({ label: "Open in S360", icon: "external", run: open(link) });
  if (guide) entries.push({ label: "Guidance", icon: "file", run: open(guide) });
  if (ado) entries.push({ label: "Work item", icon: "azureDevOps", run: open(ado) });
  if (item.need && !inTodos) entries.push({ label: "Dismiss", icon: "dismiss", sepBefore: true, run: () => void dismissS360Need(s360TodoKey(item)) });
  openContextMenu(point.x, point.y, `S360: ${item.title}`, entries, () => refocusS360(anchor, item.key));
}

/** Back to the S360 row the menu opened on, found again if a repaint replaced it. */
function refocusS360(anchor: HTMLElement, key: string): void {
  const kind = anchor.classList.contains("rr2") ? ".rr2" : ".ld-item";
  const row = anchor.isConnected ? anchor : root?.querySelector<HTMLElement>(`${kind}[data-s360="${CSS.escape(key)}"]`);
  row?.focus({ preventScroll: true });
}

/** Right-click, or Shift+F10 / the Menu key on a focused row: the row's menu. */
function onContextMenu(e: MouseEvent): void {
  if (inDomain(e)) return;
  const target = e.target as HTMLElement;
  if (target.closest("input, textarea, select")) return;
  const s360Row = target.closest<HTMLElement>(".ld-item[data-s360], .rr2[data-s360]");
  if (s360Row) {
    const item = s360View.items?.find((i) => i.key === s360Row.dataset.s360);
    if (!item) return;
    e.preventDefault();
    return s360Menu(item, s360Row, menuPoint(e, s360Row));
  }
  const rowEl = target.closest<HTMLElement>(".rr[data-pr], .rr[data-domain]");
  if (!rowEl) return;
  const anchor = rowEl.querySelector<HTMLElement>(".rr-main");
  if (!anchor) return;
  const point = menuPoint(e, anchor);
  if (rowEl.dataset.pr) {
    const pr = prFor(rowEl);
    if (!pr) return;
    e.preventDefault();
    return prMenu(pr, anchor, point);
  }
  const domain = domainFor(rowEl);
  if (!domain) return;
  e.preventDefault();
  domainMenu(domain, anchor, point);
}

/** Queue a Copilot review for each selected PR, skipping those already being reviewed or being queued. */
async function bulkReview(prs: PR[]): Promise<void> {
  const todo = prs.filter((p) => reviewPhase(p) !== "active" && !queuing.has(prIdentity(p)));
  const skipped = prs.length - todo.length;
  if (!todo.length) return void toast(prs.length === 1 ? "That pull request is already being reviewed." : "Those pull requests are already being reviewed.", "ok");
  requestNotifyPermission();
  for (const p of todo) queuing.add(prIdentity(p));
  renderPrs(true);
  try {
    const result = await sendPrsToCopilot(todo);
    const bits = [
      result.accepted.length ? `Queued ${result.accepted.length} for a Copilot review` : "",
      result.skipped.length || skipped ? `${result.skipped.length + skipped} already queued or being reviewed` : "",
      result.failed.length ? `${result.failed.length} failed: ${result.failed[0].error}` : "",
    ].filter(Boolean);
    toast(bits.join(" · ") || "Nothing to queue", result.failed.length ? "err" : "ok");
  } catch (e) {
    toast("Could not queue the reviews: " + ((e as Error).message || e), "err");
  } finally {
    for (const p of todo) queuing.delete(prIdentity(p));
    window.dispatchEvent(new CustomEvent("ado-pr-updated"));
  }
}

/** Stop Copilot reviews of these PRs, or every queued and running one. */
async function stopReviews(prs: PR[] | "all"): Promise<void> {
  const keys = prs === "all" ? [STOP_ALL] : prs.map(prIdentity).filter((key) => !stoppingReviews.has(key));
  if (!keys.length || stoppingReviews.has(STOP_ALL)) return;
  for (const key of keys) stoppingReviews.add(key);
  renderPrs(true);
  try {
    const stopped = await stopCopilotReviews(prs);
    toast(
      stopped ? `Stopped ${stopped === 1 ? "1 Copilot review" : `${stopped} Copilot reviews`}` : "Those reviews had already finished.",
      "ok"
    );
  } catch (e) {
    toast("Could not stop the reviews: " + ((e as Error).message || e), "err");
  } finally {
    for (const key of keys) stoppingReviews.delete(key);
    window.dispatchEvent(new CustomEvent("ado-pr-updated"));
  }
}

// ---- events -------------------------------------------------------------------------

function domainFor(node: Element): TodayDomain | undefined {
  const id = node.closest<HTMLElement>("[data-domain]")?.dataset.domain;
  return id ? data?.domains.find((t) => t.id === id) : undefined;
}

function workerFor(node: Element): TodayWorker | undefined {
  const id = node.closest<HTMLElement>("[data-session]")?.dataset.session;
  return id ? data?.domains.flatMap((t) => t.workers).find((w) => w.sessionId === id) : undefined;
}

function prFor(node: Element): PR | undefined {
  const key = node.closest<HTMLElement>("[data-pr]")?.dataset.pr;
  if (!key) return undefined;
  const [org, project, repoId, id] = JSON.parse(key);
  const match = (p: PR): boolean => p.org === org && p.project === project && p.repoId === repoId && p.id === id;
  return state.prs.find(match) || state.authoredPrs.find(match) || state.olderPrs.find(match);
}

/** Run a Today action, then refresh. Errors become toasts. */
async function act(button: HTMLElement | null, run: () => Promise<unknown>): Promise<void> {
  if (button instanceof HTMLButtonElement) button.disabled = true;
  try {
    await run();
  } catch (e) {
    toast((e as Error).message, "err");
  } finally {
    if (button instanceof HTMLButtonElement) button.disabled = false;
    await loadToday();
  }
}

/** The domain drawer's tab each of a domain row's actions opens. */
const DOMAIN_TAB: Record<string, LeftTab | undefined> = { artifacts: "artifacts", "all-updates": "status", "domain-prs": "prs", "domain-validation": "validation", "domain-comments": "prs" };

/** After picking a conversation or meeting, the keyboard follows it to the detail. */
function focusDetail(): void {
  const detail = drawerBody.querySelector<HTMLElement>(".ld-detail");
  if (!detail) return;
  detail.scrollTop = 0;
  // A narrow drawer shows the item alone (style.css, @container jvbody): move focus into it.
  const list = drawerBody.querySelector<HTMLElement>(".ld-list");
  if (ldDetail && list && !list.getClientRects().length) detail.focus({ preventScroll: true });
}

/** Inside the domain drawer or the to-do list: each handles its own events. */
const inDomain = (e: Event): boolean => !!(e.target as Element).closest?.(".tm-mount, .td-mount");

function onClick(e: MouseEvent): void {
  if (inDomain(e)) return;
  const target = e.target as HTMLElement;
  if (copyReview(target)) return;
  if (target.closest("a[href]")) return;
  const starter = target.closest<HTMLElement>("[data-starter]");
  if (starter) return void sendToLead(starter.dataset.starter || "");
  // The Lead's "/" list, and the choices a command's answer offers.
  const slashPick = leadPane.popup.contains(target) ? target.closest<HTMLElement>("[data-pick]") : null;
  if (slashPick) {
    e.preventDefault();
    if (leadSlash.pick(Number(slashPick.dataset.pick))) void sendToLead(leadPane.input.value);
    leadPane.input.focus();
    return;
  }
  const run = leadPane.log.contains(target) ? target.closest<HTMLElement>("[data-run]") : null;
  if (run) return void sendToLead(run.dataset.run || "");
  // The Lead's queue: send a message now, or take it out.
  const queued = leadPane.log.contains(target) ? target.closest<HTMLElement>("[data-queue-send], [data-queue-remove]") : null;
  if (queued) {
    const id = queued.dataset.queueSend ?? queued.dataset.queueRemove ?? "";
    return void leadQueueAct(queued, queued.dataset.queueSend !== undefined ? "/api/jarvis/lead/queue/send" : "/api/jarvis/lead/queue/remove", id);
  }
  const draftButton = target.closest<HTMLElement>("[data-draft-action]");
  if (draftButton) {
    const worker = workerFor(draftButton);
    if (worker) void act(draftButton, async () => {
      const text = await submitDraftDecision(draftButton, worker.sessionId);
      noteOutcome(draftButton, { text });
      toast(text, "ok");
    });
    return;
  }
  const decision = target.closest<HTMLElement>("[data-decide]");
  if (decision) {
    const w = workerFor(decision);
    const requestId = decision.closest<HTMLElement>("[data-request]")?.dataset.request;
    if (w && requestId) {
      const how = decision.dataset.decide;
      void act(decision, async () => {
        await postJSON("/api/jarvis/workers/decide", { sessionId: w.sessionId, requestId, decision: how });
        noteOutcome(
          decision,
          how === "deny" ? { text: `You denied ${workerName(w.label)}'s request`, dropped: true } : { text: how === "always" ? `You allowed everything from ${workerName(w.label)}` : `You allowed ${workerName(w.label)}'s request` }
        );
      });
    }
    return;
  }
  const choice = target.closest<HTMLElement>("[data-choice]");
  if (choice) {
    const w = workerFor(choice);
    const requestId = choice.closest<HTMLElement>("[data-request]")?.dataset.request;
    if (w && requestId) {
      void act(choice, async () => {
        await postJSON("/api/jarvis/workers/message", { sessionId: w.sessionId, requestId, text: choice.dataset.choice });
        noteOutcome(choice, { text: `You answered ${workerName(w.label)}: “${choice.dataset.choice}”` });
      });
    }
    return;
  }
  const reposButton = target.closest<HTMLElement>("[data-repos]");
  if (reposButton) {
    const w = workerFor(reposButton);
    const requestId = reposButton.closest<HTMLElement>("[data-request]")?.dataset.request;
    const repos = reposFromCard(reposButton);
    if (!w || !requestId || !repos) return;
    if (reposButton.dataset.repos === "confirm" && !repos.length) return void toast("Check at least one repository, or choose None.", "err");
    void act(reposButton, async () => {
      await postJSON("/api/jarvis/workers/repos", { sessionId: w.sessionId, requestId, repos });
      noteOutcome(reposButton, { text: repos.length ? `You confirmed ${workerName(w.label)}'s repositories` : `You gave ${workerName(w.label)} no repositories` });
    });
    return;
  }
  const shipButton = target.closest<HTMLElement>("[data-ship]");
  if (shipButton) {
    const w = workerFor(shipButton);
    if (!w) return;
    if (shipButton.dataset.ship === "view") return void window.open(`/code.html?worker=${encodeURIComponent(w.sessionId)}`, `code-${w.sessionId}`);
    const requestId = shipButton.closest<HTMLElement>("[data-request]")?.dataset.request;
    const pick = shipFromCard(shipButton);
    if (!requestId || !pick) return;
    void act(shipButton, async () => {
      const res = await postJSON("/api/jarvis/workers/ship", { sessionId: w.sessionId, requestId, ...pick });
      const shipped = res?.queued ? `You queued ${workerName(w.label)}'s change${res.after ? ` behind ship ${res.after}` : ""}` : `You shipped ${workerName(w.label)}'s change`;
      noteOutcome(shipButton, pick.decision === "back" ? { text: `You sent ${workerName(w.label)}'s change back`, dropped: true } : { text: shipped });
      if (pick.decision !== "back") toast(shipToastText(pick.decision, res), "ok");
    });
    return;
  }
  const node = target.closest<HTMLElement>("[data-act]");
  if (!node) return;
  const domain = domainFor(node);
  switch (node.dataset.act) {
    case "rail-open":
      return setSheet(true);
    case "rail-close":
      return setSheet(false);
    case "rs-fold": {
      const sec = node.closest<HTMLElement>("[data-rs]")?.dataset.rs as RailSection | undefined;
      if (sec) setRailFold(sec, !railFolded.has(sec));
      return;
    }
    case "drawer-close":
      return closeDrawer();
    case "drawer-back":
      return drawerGoBack();
    case "ld-back":
      ldDetail = false;
      renderComms(true);
      return void drawerBody.querySelector<HTMLElement>(".ld-list .sel, .ld-list")?.focus({ preventScroll: true });
    case "chat-select": {
      const key = node.closest<HTMLElement>("[data-chat]")?.dataset.chat;
      if (!key) return;
      selectConversation(key);
      ldDetail = true;
      renderComms(true);
      return focusDetail();
    }
    case "meet-select": {
      const id = node.closest<HTMLElement>("[data-meet]")?.dataset.meet;
      if (!id) return;
      selectMeeting(id, node.closest<HTMLElement>("[data-day]")?.dataset.day);
      ldDetail = true;
      renderComms(true);
      return focusDetail();
    }
    case "s360-select": {
      const key = node.closest<HTMLElement>("[data-s360]")?.dataset.s360;
      if (!key) return;
      selectS360(key, s360View.items);
      ldDetail = true;
      renderComms(true);
      return focusDetail();
    }
    case "s360-group":
      toggleS360Group(node.dataset.group || "");
      return renderComms(true);
    case "s360-open": {
      const key = node.dataset.s360;
      if (key) selectS360(key, s360View.items);
      if (isFlat()) setSheet(false);
      return openDrawer({ kind: "s360" }, !!key);
    }
    case "s360-scan":
      return void scanS360Now(node);
    case "s360-dismiss":
      return dismissS360Item(node);
    case "s360-todo": {
      const key = node.closest<HTMLElement>("[data-s360]")?.dataset.s360;
      const item = key ? s360View.items?.find((i) => i.key === key) : undefined;
      if (item) void s360ToTodo(item, node);
      return;
    }
    case "need-s360": {
      const key = node.closest<HTMLElement>("[data-s360-need]")?.dataset.s360Need;
      if (key) showS360Need(key);
      return;
    }
    case "comms-open":
    case "meet-open": {
      const comms = node.dataset.act === "comms-open";
      const key = comms ? node.dataset.chat : node.dataset.meet;
      if (key) {
        if (comms) selectConversation(key);
        else selectMeeting(key);
      }
      if (isFlat()) setSheet(false);
      return openDrawer({ kind: comms ? "comms" : "meetings" }, !!key);
    }
    case "todos-select":
      return todoList.setSelecting(!todoList.selecting);
    case "todos-window":
      // One window, named: a second click brings it forward.
      return void window.open("/todos.html", "devis-todos");
    case "need-todo":
      return void needToTodo(node);
    case "need-ask":
      return askAboutNotice(node);
    case "need-unask":
      leadAbout = null;
      paintLeadAbout();
      return leadPane.input.focus();
    case "notice-next":
      return nextNotice();
    case "notice-pill":
      return goToNotice(node.dataset.target || "");
    case "need-pr": {
      const ask = askOf(node);
      if (ask) openAskPr(ask);
      return;
    }
    case "need-comms": {
      const key = node.closest<HTMLElement>("[data-comms-need]")?.dataset.commsNeed;
      if (key) showCommsNeed(key);
      return;
    }
    case "need-dismiss": {
      const commsKey = node.closest<HTMLElement>("[data-comms-need]")?.dataset.commsNeed;
      if (commsKey) return void dismissCommsNeed(commsKey);
      const s360Key = node.closest<HTMLElement>("[data-s360-need]")?.dataset.s360Need;
      if (s360Key) return void dismissS360Need(s360Key);
      const ask = askOf(node);
      if (ask) void dismissAsk(ask);
      return;
    }
    case "meet-day":
      toggleDay(node.dataset.day || "", node.dataset.today === "1");
      return renderComms(true);
    case "note-toggle": {
      const id = node.closest<HTMLElement>("[data-meet]")?.dataset.meet;
      if (id) toggleNote(id, Number(node.dataset.index));
      return renderComms(true);
    }
    case "meet-todo":
      return void meetingTodo(node);
    case "meetings-scan":
      return void scanMeetingsNow(node);
    case "devis-settings":
    case "meetings-settings":
    case "comms-settings":
    case "s360-settings":
      closeDrawer(false);
      return hooks.openSettings();
    case "comms-scan":
      return void scanChatsNow(node);
    case "devis-dismiss":
      return void act(node, () => postJSON("/api/jarvis/devis/dismiss", { n: Number(node.dataset.n) }));
    case "devis-ship-now":
      return void act(node, async () => {
        await postJSON("/api/jarvis/devis/now", { n: Number(node.dataset.n) });
        toast(`Ship ${node.dataset.n} goes now. Devis restarts in a moment.`, "ok");
      });
    case "update-dismiss":
      return void act(node, () => postJSON("/api/jarvis/updates/dismiss", { version: node.dataset.version }));
    case "update-install":
      return void act(node, async () => {
        await postJSON("/api/jarvis/updates/install", { mode: node.dataset.mode === "now" ? "now" : "idle" });
        toast(node.dataset.mode === "now" ? `Installing Devis ${node.dataset.version}. Devis restarts in a moment.` : `Devis ${node.dataset.version} installs once the workers are done.`, "ok");
      });
    case "update-bring":
      return void act(node, async () => {
        const res: { workerError?: string | null } = await postJSON("/api/jarvis/updates/bring-in", { version: node.dataset.version });
        toast(
          res.workerError
            ? `Added a domain to bring Devis ${node.dataset.version} into your source, but its worker didn't start: ${res.workerError}`
            : `A worker is bringing Devis ${node.dataset.version} into your source. It ships like any change, after you click Ship.`,
          res.workerError ? "err" : "ok"
        );
      });
    case "chat-day":
      toggleChatDay(node.dataset.day || "", node.dataset.today === "1");
      return renderComms(true);
    case "mail-quiet":
      toggleQuietMail(node.dataset.day || "");
      return renderComms(true);
    case "note-keep-both":
      return resolveConflict("both");
    case "note-keep-mine":
      return resolveConflict("mine");
    case "note-use-saved":
      return resolveConflict("saved");
    case "lead-terminal":
      return void postJSON("/api/jarvis/lead/terminal", {}).then(
        () => toast("Opened the Lead in a terminal.", "ok"),
        (err: Error) => toast(err.message, "err")
      );
    case "lead-new":
      return confirmNewLead();
    case "lead-stop":
      return void act(node, () => postJSON("/api/jarvis/lead/stop", {})).then(() => loadLead());
    case "history":
      return void openHistory();
    case "new-domain":
      return openNewDomain();
    case "open-pr": {
      const pr = prFor(node);
      if (!pr) return;
      const how = clickRow(prIdentity(pr), { shift: e.shiftKey, toggle: e.ctrlKey || e.metaKey });
      if (how !== "open") return renderPrs(true);
      // Opening your PR reads its new comments, so the row stops asking for you.
      const unread = inboxItems().filter((n) => n.unread && matchNotificationPr([pr], n));
      if (unread.length) void markPrRead(unread.map((n) => n.id));
      openPrWindow(pr);
      return;
    }
    case "pr-select": {
      const pr = prFor(node);
      if (pr) clickRow(prIdentity(pr), { shift: e.shiftKey, toggle: !e.shiftKey });
      return renderPrs(true);
    }
    case "pr-select-all":
      toggleAll();
      return renderPrs(true);
    case "pr-bulk-clear":
      clearSelection();
      return renderPrs(true);
    case "prs-select":
      setSelecting(!isSelecting());
      renderPrs(true);
      return void (isSelecting() ? prsBody.querySelector<HTMLInputElement>('[data-role="select-all"]') : node)?.focus();
    case "pr-bulk-copy": {
      const links = selectedPrs().map((p) => (p.url || "").trim()).filter(Boolean);
      if (!links.length) return void toast("The selected pull requests have no links to copy.", "err");
      return void copyText(links.join("\n")).then((ok) => toast(ok ? `Copied ${links.length} link${links.length === 1 ? "" : "s"}` : "Couldn't copy to the clipboard", ok ? "ok" : "err"));
    }
    case "pr-bulk-review":
      return void bulkReview(selectedPrs());
    case "pr-bulk-stop":
      return void stopReviews(selectedPrs().filter((p) => reviewPhase(p) === "active"));
    case "review-stop-all":
      return void stopReviews("all");
    case "copilot-review-stop": {
      const pr = prFor(node);
      if (pr) void stopReviews([pr]);
      return;
    }
    case "copilot-review": {
      const pr = prFor(node);
      if (pr) void queueCopilotReview(pr);
      return;
    }
    case "prs-fold":
      toggleFold(node.dataset.fold);
      return renderPrs(true);
    case "pr-filter":
      toggleFilter(node.dataset.filter);
      return renderPrs(true);
    case "pr-clear":
      clearSearch();
      renderPrs(true);
      return prsBody.querySelector<HTMLInputElement>('[data-role="pr-search"]')?.focus();
    case "prs-more":
      showMore();
      return renderPrs(true);
    case "prs-older":
      return void loadOlder(service, true);
    case "prs-refresh":
      if (node instanceof HTMLButtonElement) node.disabled = true;
      node.setAttribute("aria-busy", "true");
      window.dispatchEvent(new CustomEvent("ado-prs-refresh"));
      return;
    case "ov-refresh":
      return void refreshOverview();
    case "ov-toggle":
      overviewCollapsed = !overviewCollapsed;
      writePref(OVERVIEW_KEY, overviewCollapsed ? "1" : "0");
      return renderToday(true);
    case "ov-jump":
      return jumpToDomain(node.dataset.jump || "");
    case "need-jump":
      return void (domain && jumpToNeed(domain.id));
    case "open-domain":
    case "artifacts":
    case "all-updates":
    case "domain-prs":
    case "domain-validation":
    case "domain-comments": {
      if (!domain) return;
      const tab = DOMAIN_TAB[node.dataset.act];
      if (node.dataset.act === "domain-validation") focusValidation(domain.id, node.dataset.focus || validationFocus(validationNeeds(domain)[0]));
      if (isFlat()) setSheet(false);
      return openDrawer({ kind: "domain", domainId: domain.id, tab });
    }
    case "start-worker":
      return void (domain && openStartWorker(domain));
    case "done":
      return void (domain && act(node, () => postJSON("/api/jarvis/domains/update", { id: domain.id, status: "done" })));
    case "reopen":
      return void (domain && act(node, () => postJSON("/api/jarvis/domains/update", { id: domain.id, status: "open" })));
    case "delete-domain":
      return void (domain && confirmDeleteDomain(domain));
  }
}

function onSubmit(e: SubmitEvent): void {
  if (inDomain(e)) return;
  const form = e.target as HTMLFormElement;
  e.preventDefault();
  if (form === leadPane.form) return void sendToLead(leadPane.input.value);
  if (form.dataset.form === "status") {
    const input = form.querySelector<HTMLInputElement>("input");
    const domain = domainFor(form);
    const text = input?.value.trim() || "";
    if (!input || !domain || !text) return;
    const key = input.dataset.draft || "";
    void act(form.querySelector<HTMLButtonElement>("button[type=submit]"), async () => {
      await postJSON("/api/jarvis/status", { domainId: domain.id, text });
      drafts.delete(key);
      input.value = "";
    });
    return;
  }
  const area = form.querySelector<HTMLTextAreaElement>("textarea");
  const w = workerFor(form);
  const text = area?.value.trim() || "";
  if (!w || !area || !text) return;
  const key = area.dataset.draft || "";
  const requestId = form.dataset.form === "answer" ? form.closest<HTMLElement>("[data-request]")?.dataset.request : undefined;
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
  void act(button, async () => {
    await postJSON("/api/jarvis/workers/message", { sessionId: w.sessionId, text, requestId });
    if (requestId) noteOutcome(form, { text: `You answered ${workerName(w.label)}: “${oneLine(text, 80)}”` });
    drafts.delete(key);
    area.value = "";
  });
}

function onInput(e: Event): void {
  if (inDomain(e)) return;
  const field = e.target as HTMLElement;
  if (!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement)) return;
  if (field.dataset.role === "quick-note") onNoteInput(field as HTMLTextAreaElement);
  if (field.dataset.role === "pr-search") {
    setQuery(field.value);
    renderPrs(true);
  }
  if (field.dataset.draft) drafts.set(field.dataset.draft, field.value);
  if (field instanceof HTMLTextAreaElement) autoSize(field);
  if (field === leadPane.input) {
    leadSlash.refresh();
    syncSlashHint();
  }
}

function onKeydown(e: KeyboardEvent): void {
  const target = e.target as HTMLElement;
  // Escape in Devis's chat closes its side chat first.
  if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && leadPane.root.contains(target) && leadSide.escape()) {
    e.preventDefault();
    return;
  }
  if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && !target.classList.contains("todo-edit")) {
    const typing = (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) && !!target.value;
    if (drawer && !typing && (drawerEl.contains(target) || !target.closest("[data-rs], .jv-rail"))) {
      e.preventDefault();
      return closeDrawer();
    }
    if (root!.classList.contains("sheet-open") && !typing) {
      e.preventDefault();
      return setSheet(false);
    }
  }
  if (inDomain(e)) return;
  // Escape in the Pull Requests panel ends selecting, and the Select button takes the focus back.
  if (e.key === "Escape" && isSelecting() && !e.isComposing && target.closest('[data-rs="prs"]') && !(target instanceof HTMLInputElement && target.type === "search" && target.value)) {
    e.preventDefault();
    setSelecting(false);
    renderPrs(true);
    return root!.querySelector<HTMLElement>('[data-act="prs-select"]')?.focus();
  }
  // A domain named in Today so far is inline text that acts as a button: Enter or Space follows it.
  if ((e.key === "Enter" || e.key === " ") && target.matches('span.ov-mention[role="button"]')) {
    e.preventDefault();
    target.click();
    return;
  }
  // Alt+arrows on a panel's header (its title or a tab) move the panel (a select keeps Alt+Down to open).
  if (e.altKey && e.key.startsWith("Arrow") && target.closest(".rs-h, .pn-devis > .chat > .chat-head") && !(target instanceof HTMLSelectElement)) {
    const id = target.closest<HTMLElement>("[data-panel]")?.dataset.panel;
    if (isPanelId(id) && keyMove(id, e.key)) e.preventDefault();
    return;
  }
  // The Lead's box: the "/" list takes the arrows, Tab and Enter while it's open.
  if (target === leadPane.input && !e.isComposing) {
    const p = leadSlash.popup;
    if (e.key === "Escape" && leadSlash.open) {
      e.preventDefault();
      return leadSlash.hide();
    }
    if (p && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      return leadSlash.move(e.key === "ArrowDown" ? 1 : -1);
    }
    if (p && e.key === "Tab") {
      e.preventDefault();
      leadSlash.pick(p.index);
      return;
    }
    if (p && composerKey(e) === "send") {
      e.preventDefault();
      if (leadSlash.pick(p.index)) void sendToLead(leadPane.input.value);
      return;
    }
  }
  // The Lead's box: Ctrl+Enter sends it now, into the turn that's running.
  if (target === leadPane.input && composerKey(e) === "steer") {
    e.preventDefault();
    return void sendToLead(leadPane.input.value, "now");
  }
  // The quick note takes Enter as a new line.
  if (target.tagName !== "TEXTAREA" || target.dataset.role === "quick-note" || e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  const form = target.closest("form");
  if (!form) return;
  e.preventDefault();
  form.requestSubmit();
}

function onFocusOut(e: FocusEvent): void {
  if (inDomain(e)) return;
  const target = e.target as HTMLElement;
  // Leaving the note saves it now rather than after the pause.
  if (target.dataset.role === "quick-note" && noteDraft !== null) void flushNote();
}

// ---- dialogs ------------------------------------------------------------------------

/**
 * Queue a Copilot review through the same queue, runner and review model as the
 * Pull requests page, so the result shows in the PR's review panel.
 */
async function queueCopilotReview(pr: PR): Promise<void> {
  const key = prKey(pr);
  if (queuing.has(key)) return;
  // From this click, so the OS can show "review ready" when the window is in the background.
  requestNotifyPermission();
  queuing.add(key);
  renderToday(true);
  try {
    const result = await sendPrsToCopilot([pr]);
    if (result.accepted.length) toast(`Queued PR #${pr.id} for a Copilot review`, "ok");
    else if (result.failed.length) toast("Could not queue the review: " + result.failed[0].error, "err");
    else toast(`PR #${pr.id} is already queued or being reviewed`, "ok");
  } finally {
    queuing.delete(key);
    // The PR list and Today both repaint from the updated review state.
    window.dispatchEvent(new CustomEvent("ado-pr-updated"));
  }
}

function confirmNewLead(): void {
  openActionDialog({
    title: "Start a new Lead session",
    loc: "Devis",
    body: `<p class="pa-note">Devis starts over with an empty conversation. Today and its history stay, so it can still recap past work.</p>`,
    confirmLabel: "Start over",
    onConfirm: async () => {
      await postJSON("/api/jarvis/lead/new", {});
      // Clear what the page holds now, so the old chat never shows while the new read is out.
      lead = null;
      leadSent = "";
      leadSentImages = [];
      leadCommandNotes = [];
      // Its side chat was about the old conversation, and so was a quoted passage.
      dropSideChat("lead");
      showLeadSide();
      leadQuote.set("");
      // Receipts of asks already gone are chat history too; asks still open stay.
      const kept = Object.fromEntries(Object.entries(noticeLedger).filter(([, t]) => t.goneAt === undefined));
      noticeLedger = kept;
      writePref(NOTICE_LEDGER_KEY, JSON.stringify(kept));
      leadSlash.reset();
      leadSig = "";
      await loadLead();
    },
  });
}

function confirmDeleteDomain(domain: TodayDomain): void {
  const n = domain.workers.length;
  const title = `<strong>${esc(domain.title)}</strong>`;
  const flow =
    n === 1
      ? `Its worker first writes <strong>recap.md</strong> in the domain's Artifacts. Then ${title} comes off Domains, the worker stops, and its Copilot session is deleted.`
      : n > 1
        ? `One of its ${n} workers first writes <strong>recap.md</strong> in the domain's Artifacts. Then ${title} comes off Domains, its workers stop, and their Copilot sessions are deleted.`
        : `${title} comes off Domains.`;
  const wipe = domain.folder
    ? ` The domain's folder <code>${esc(domain.folder)}</code> is deleted with every worker's worktrees and their local branches; branches already pushed stay in Azure DevOps.`
    : "";
  const dialog = openActionDialog({
    title: "Remove domain",
    loc: domain.workItem ? `#${domain.workItem.id}` : "Custom domain",
    body: `<p class="pa-note">${flow}${wipe} Its Artifacts folder (note.md, recap.md and the rest) stays on disk${
      domain.workItem ? ", and the work item in Azure DevOps is not touched" : ""
    }. History keeps a record.</p>${domain.folder ? `<p class="pa-note jt-changes" hidden></p>` : ""}`,
    confirmLabel: "Remove",
    danger: true,
    onConfirm: async () => {
      const res = await postJSON("/api/jarvis/domains/delete", { id: domain.id });
      toast(res.recap ? `Writing the recap, then removing ${domain.title}` : `Removed ${domain.title}`, "ok");
      await loadToday();
    },
  });
  if (domain.folder) void warnUnsaved(dialog, `id=${encodeURIComponent(domain.id)}`);
}

function serviceChoices(): string[] {
  const projects = state.config.projects || {};
  const keys = new Set<string>(serviceOptions(data?.domains || [], state.prs));
  for (const [org, list] of Object.entries(projects)) for (const p of list || []) keys.add(`${org}/${p}`);
  return [...keys].sort((a, b) => a.localeCompare(b));
}

function openNewDomain(): void {
  const orgs = data?.organizations?.length ? data.organizations : state.config.organizations || [];
  const orgField =
    orgs.length > 1
      ? `<label class="rp-label" for="jt-org">Organization</label>
         <select id="jt-org" class="filter-select jv-field">${orgs.map((o) => `<option>${esc(o)}</option>`).join("")}</select>`
      : "";
  const services = serviceChoices();
  const root = state.config.domainRoot || "";
  let picker: WorkItemPicker | null = null;
  const dialog = openActionDialog({
    title: "New domain",
    loc: "Today",
    body: `
      <fieldset class="pa-fieldset">
        <legend class="rp-label">Domain</legend>
        <label class="pa-radio"><input type="radio" name="jt-kind" value="wi" checked>
          <span><span class="pa-radio-label">From an ADO work item</span><span class="pa-radio-hint">User Story, Task, Bug… Devis reads its title, description, state and parent.</span></span></label>
        <label class="pa-radio"><input type="radio" name="jt-kind" value="custom">
          <span><span class="pa-radio-label">Custom domain</span><span class="pa-radio-hint">No work item behind it.</span></span></label>
      </fieldset>
      <div class="jv-fields jt-wi">
        <label class="rp-label" for="jt-ref">Work item</label>
        <div class="wi-anchor">
          <input id="jt-ref" class="ask-q jv-field" spellcheck="false" autocomplete="off" placeholder="Search titles, or enter a number or link">
        </div>
        <p class="pa-note jt-wi-found" hidden></p>
        ${orgField}
      </div>
      <div class="jv-fields jt-custom" hidden>
        <label class="rp-label" for="jt-title">Title</label>
        <input id="jt-title" class="ask-q jv-field" maxlength="200" autocomplete="off" placeholder="What is this domain?">
        <label class="rp-label" for="jt-service">Service</label>
        <select id="jt-service" class="filter-select jv-field"><option value="">None</option>${services
          .map((s) => `<option value="${esc(s)}"${s === service ? " selected" : ""}>${esc(s.replace("/", " / "))}</option>`)
          .join("")}</select>
      </div>
      <div class="jv-fields">
        <label class="rp-label" for="jt-desc">Description</label>
        <textarea id="jt-desc" class="ask-q jt-desc" rows="4" maxlength="8000" placeholder="What it's for, what done looks like, anything the worker should know."></textarea>
        <label class="rp-label" for="jt-root">Folder</label>
        <input id="jt-root" class="ask-q jv-field" spellcheck="false" autocomplete="off" placeholder="C:\\work\\domains" value="${esc(root)}">
        <p class="pa-note jt-root-note"></p>
      </div>
      <p class="pa-note">A worker starts right away in the domain's folder. It proposes the repositories it needs for you to confirm, gets a worktree of each, and settles the goal with you before it starts.</p>`,
    confirmLabel: "Add domain",
    onConfirm: async (node) => {
      const kind = node.querySelector<HTMLInputElement>('input[name="jt-kind"]:checked')?.value;
      const description = node.querySelector<HTMLTextAreaElement>("#jt-desc")!.value;
      const folderRoot = node.querySelector<HTMLInputElement>("#jt-root")!.value.trim();
      if (!folderRoot) throw new Error("Choose the folder the domain's own folder goes in, or set it in Settings.");
      let body: Record<string, unknown>;
      if (kind === "custom") {
        const [org, project] = (node.querySelector<HTMLSelectElement>("#jt-service")!.value || "/").split("/");
        body = { title: node.querySelector<HTMLInputElement>("#jt-title")!.value, org: org || null, project: project || null, description, folderRoot };
      } else {
        const ref = node.querySelector<HTMLInputElement>("#jt-ref")!.value.trim();
        if (!ref) throw new Error("Pick a work item, or enter its number or link.");
        if (classifyQuery(ref) !== "ref") throw new Error("Pick a work item from the list, or enter its number or link.");
        body = { workItem: ref, org: node.querySelector<HTMLSelectElement>("#jt-org")?.value || orgs[0], description, folderRoot };
      }
      const res = await postJSON("/api/jarvis/domains", body);
      if (!res.created) toast(`${res.domain.title} is already in Domains`, "ok");
      else if (res.workerError) toast(`Added ${res.domain.title}, but its worker didn't start: ${res.workerError}`, "err");
      else toast(res.worker ? `Added ${res.domain.title}. ${workerName(res.worker.label)} is setting it up.` : `Added ${res.domain.title}`, "ok");
      await loadToday();
      // Show the new domain's chat, where its worker asks about the repositories.
      if (res.created && res.worker && data?.domains.some((t) => t.id === res.domain.id)) openDrawer({ kind: "domain", domainId: res.domain.id });
    },
    onClose: () => picker?.destroy(),
  });
  const field = <T extends HTMLElement>(sel: string) => dialog.querySelector<T>(sel)!;
  const desc = field<HTMLTextAreaElement>("#jt-desc");
  const found = field<HTMLElement>(".jt-wi-found");
  const rootNote = field<HTMLElement>(".jt-root-note");
  const custom = (): boolean => dialog.querySelector<HTMLInputElement>('input[name="jt-kind"]:checked')?.value === "custom";
  // What the description holds came from the work item until the user types in it.
  let descFromItem = true;
  let itemTitle = "";
  const paintRoot = (): void => {
    const title = custom() ? field<HTMLInputElement>("#jt-title").value : itemTitle;
    const where = domainFolderPreview(field<HTMLInputElement>("#jt-root").value, title || "domain title");
    rootNote.textContent = where
      ? `Makes ${where}${title ? "" : " (named after the title)"}. Each worker gets a folder there with its worktrees.`
      : "Where the domain's own folder goes. Set a default in Settings.";
  };
  let lookup = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Look up a number or link in the field; words in it are a search, which the picker's list answers. */
  const findItem = (delay = 500): void => {
    if (timer) clearTimeout(timer);
    const ref = field<HTMLInputElement>("#jt-ref").value.trim();
    const token = ++lookup;
    itemTitle = "";
    if (classifyQuery(ref) !== "ref") {
      found.hidden = true;
      paintRoot();
      return;
    }
    timer = setTimeout(async () => {
      found.hidden = false;
      found.textContent = "Looking it up…";
      try {
        const org = dialog.querySelector<HTMLSelectElement>("#jt-org")?.value || orgs[0] || "";
        const { item } = await getJSON(`/api/jarvis/workitem?ref=${encodeURIComponent(ref)}&org=${encodeURIComponent(org)}`);
        if (token !== lookup) return;
        itemTitle = item.title;
        found.textContent = `${item.type} #${item.id} · ${item.title}${item.state ? ` · ${item.state}` : ""}`;
        if (descFromItem || !desc.value.trim()) {
          desc.value = item.description || "";
          descFromItem = true;
        }
      } catch (e) {
        if (token !== lookup) return;
        found.textContent = (e as Error).message;
      }
      paintRoot();
    }, delay);
  };
  const refField = field<HTMLInputElement>("#jt-ref");
  const orgSelect = dialog.querySelector<HTMLSelectElement>("#jt-org");
  /** A row picked from the list: its number, with the org chosen to match, or its link when no choice names its org. */
  const pickItem = (item: WorkItemOption): void => {
    const same = (org: string | undefined): boolean => !!org && org.toLowerCase() === item.org.toLowerCase();
    const option = orgSelect ? [...orgSelect.options].find((o) => same(o.value)) : undefined;
    if (option) orgSelect!.value = option.value;
    refField.value = option || (!orgSelect && same(orgs[0])) ? String(item.id) : item.url;
    findItem(0);
  };
  picker = attachWorkItemPicker({ input: refField, multiOrg: orgs.length > 1, onPick: pickItem });
  desc.addEventListener("input", () => (descFromItem = !desc.value.trim()));
  refField.addEventListener("input", () => findItem());
  orgSelect?.addEventListener("change", () => findItem());
  field<HTMLInputElement>("#jt-title").addEventListener("input", paintRoot);
  field<HTMLInputElement>("#jt-root").addEventListener("input", paintRoot);
  const sync = (): void => {
    const isCustom = custom();
    field<HTMLElement>(".jt-wi").hidden = isCustom;
    field<HTMLElement>(".jt-custom").hidden = !isCustom;
    if (isCustom) picker?.close();
    // A work item's description doesn't carry over to a custom domain.
    if (isCustom && descFromItem) desc.value = "";
    paintRoot();
    (dialog.querySelector<HTMLInputElement>(isCustom ? "#jt-title" : "#jt-ref") || dialog).focus();
  };
  dialog.querySelectorAll('input[name="jt-kind"]').forEach((r) => r.addEventListener("change", sync));
  paintRoot();
  requestAnimationFrame(() => dialog.querySelector<HTMLInputElement>("#jt-ref")?.focus());
}

function openStartWorker(domain: TodayDomain): void {
  if (domain.folder) return openStartDomainWorker(domain, domain.folder);
  const folders = data?.folders || [];
  const dialog = openActionDialog({
    title: "Start a worker",
    loc: domain.title,
    body: `
      <div class="jv-fields">
        <label class="rp-label" for="jw-folder">Folder</label>
        <input id="jw-folder" class="ask-q jv-field" list="jw-folders" spellcheck="false" autocomplete="off"
          placeholder="C:\\src\\repo" value="${esc(folders[0] || "")}">
        <datalist id="jw-folders">${folders.map((f) => `<option value="${esc(f)}"></option>`).join("")}</datalist>
        <label class="rp-label" for="jw-prompt">Instructions</label>
        <textarea id="jw-prompt" class="ask-q" rows="5" placeholder="What should this worker do first?"></textarea>
        ${MODEL_FIELDS}
      </div>
      <p class="pa-note">The worker is a Copilot session in that folder with your own Copilot setup. It can read freely. Asking before edits, shell commands, file edits and other tools ${toolsWait()}.</p>`,
    confirmLabel: "Start worker",
    onConfirm: async (node) => {
      const res = await postJSON("/api/jarvis/workers/start", {
        domainId: domain.id,
        cwd: node.querySelector<HTMLInputElement>("#jw-folder")!.value,
        prompt: node.querySelector<HTMLTextAreaElement>("#jw-prompt")!.value,
        ...chosenModel(node),
      });
      toast(`Started ${workerName(res.worker.label)}`, "ok");
      await loadToday();
    },
  });
  wireModelFields(dialog);
  requestAnimationFrame(() => dialog.querySelector<HTMLElement>(folders.length ? "#jw-prompt" : "#jw-folder")?.focus());
}

/** A worker on a domain with its own folder: it gets a folder there and sets up its repositories itself. */
function openStartDomainWorker(domain: TodayDomain, folder: string): void {
  const dialog = openActionDialog({
    title: "Start a worker",
    loc: domain.title,
    body: `
      <div class="jv-fields">
        <label class="rp-label" for="jw-prompt">Instructions <span class="rp-optional">(optional)</span></label>
        <textarea id="jw-prompt" class="ask-q" rows="5" placeholder="What should this worker take on? Leave it empty to have it work from the domain's description."></textarea>
        ${MODEL_FIELDS}
      </div>
      <p class="pa-note">The worker gets its own folder in <code>${esc(folder)}</code>. Like the domain's other workers, it proposes the repositories it needs for you to confirm, gets a worktree of each on its own branch, and settles the goal with you before it starts. Asking before edits, shell commands, file edits and other tools ${toolsWait()}.</p>`,
    confirmLabel: "Start worker",
    onConfirm: async (node) => {
      const res = await postJSON("/api/jarvis/workers/start", {
        domainId: domain.id,
        prompt: node.querySelector<HTMLTextAreaElement>("#jw-prompt")!.value,
        ...chosenModel(node),
      });
      toast(`Started ${workerName(res.worker.label)}`, "ok");
      await loadToday();
    },
  });
  wireModelFields(dialog);
  requestAnimationFrame(() => dialog.querySelector<HTMLElement>("#jw-prompt")?.focus());
}

async function openHistory(): Promise<void> {
  let events: JarvisEvent[];
  try {
    events = (await getJSON("/api/jarvis/history?days=14")).events || [];
  } catch (e) {
    toast("Could not load history: " + (e as Error).message, "err");
    return;
  }
  const days = new Map<string, JarvisEvent[]>();
  for (const e of events) {
    const day = new Date(e.at).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    const list = days.get(day) || [];
    list.push(e);
    days.set(day, list);
  }
  const body = events.length
    ? [...days]
        .map(
          ([day, list]) => `
          <h3 class="jh-day">${esc(day)}</h3>
          <ul class="jh-list">${list
            .map(
              (e) => `<li class="jh-item kind-${esc(e.kind.split(".")[0])}"><time>${esc(
                new Date(e.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
              )}</time><span>${esc(e.text)}</span></li>`
            )
            .join("")}</ul>`
        )
        .join("")
    : `<p class="pa-note">Nothing yet. Domains, workers and PR reviews show up here as they happen.</p>`;
  const history = openActionDialog({
    title: "History",
    loc: "Last 14 days",
    body: `<div class="jh">${body}</div>`,
    confirmLabel: "Close",
    onConfirm: async () => undefined,
  });
  history.classList.add("jh-dialog");
  history.querySelector(".pa-cancel")?.remove();
}
