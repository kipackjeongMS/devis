// The domain sheet's Pull requests tab: a head row (what needs the user, fold all, check Azure
// DevOps, Link PR), then every PR linked to the domain, each with its state in Azure DevOps and
// what it needs, then its failed blocking builds (domainPrBuilds.ts) and its review comments, the
// worker's plan for each one, and the user's call on it. Nothing is posted, rerun or changed until
// the user accepts; replies and reruns go out now, approved changes go to the worker. Reading
// Azure DevOps, the Link PR form and unlinking are jarvisDomain.ts's.

import { getJSON, postJSON } from "./api.js";
import { esc } from "./util.js";
import { workerName } from "./workerName.js";
import { icon, type IconName } from "./icons.js";
import { patchHtml } from "./patch.js";
import { toast } from "./toast.js";
import { openActionDialog } from "./prActions.js";
import { openContextMenu, type ContextMenuEntry } from "./contextMenu.js";
import { storedItem } from "./renamedStorage.js";
import { confidenceHtml, createBuildsPart, NOTE_BUTTON, optionsHtml, whyHtml, type OpenKind } from "./domainPrBuilds.js";
import {
  agoPhrase,
  groupDomainPrs,
  prBuildsChip,
  prCommentsChip,
  prNeedsAttention,
  prSignals,
  prSourceText,
  prState,
  type PrBuildsPr,
  type PrBuildsView,
  type PrCommentProposal,
  type PrCommentsPr,
  type PrCommentsView,
  type PrDecision,
  type PrDecisionAction,
  type PrProposalItem,
  type PrReviewState,
  type PrSignal,
  type PrThreadStatus,
  type DomainPr,
  type TodayDomain,
} from "./jarvisModel.js";

/** The domain's PRs as Azure DevOps last showed them; null while they're first read. */
export interface LinkedPrs {
  prs: DomainPr[] | null;
  showFinished: boolean;
  /** The domain has a work item, so its PRs in Azure DevOps show here too. */
  workItem: boolean;
  /** Azure DevOps is being read now; when it was last read, and what went wrong. */
  syncing: boolean;
  syncedAt: string | null;
  error: string;
  /** The Link PR form is open, so its button hides. */
  linking: boolean;
}

export interface PrCommentsHost {
  domainId: string;
  panel: HTMLElement;
  /** The tab's badge. */
  badge: HTMLElement;
  /** Reload Today now. */
  refresh(): Promise<void>;
  visible(): boolean;
  linked(): LinkedPrs;
  /** Unlink a PR from the domain; `button` is busy meanwhile. */
  unlink(org: string, prId: number, button: HTMLElement): void;
}

export interface PrCommentsPanel {
  sync(domain: TodayDomain): void;
  /** The tab was just selected. */
  shown(domain: TodayDomain): void;
  /** The linked PRs changed: draw them again. */
  repaint(): void;
  /** Escape inside the panel: true when it closed something of its own. */
  escape(target: HTMLElement): boolean;
}

type Feedback = { c?: PrCommentsPr; b?: PrBuildsPr };

/** A PR card to draw: the PR as linked, what the worker tracks on it, and whether it sits under "N finished". */
interface Entry {
  p?: DomainPr;
  f?: Feedback;
  fin?: boolean;
}

const svg = (name: IconName): string => icon(name);

// ---- folds ----------------------------------------------------------------------------

// Which PR cards the user opened or closed, by domain and PR. Cards without a choice open when
// the PR needs the user. The oldest choices go once there are too many.
const FOLDS_KEY = "adoPrOps.domainPrFolds";
const FOLDS_MAX = 300;
const folds: Record<string, boolean> = readFolds();

function readFolds(): Record<string, boolean> {
  try {
    const saved: unknown = JSON.parse(storedItem(FOLDS_KEY) || "{}");
    return saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function setFold(key: string, open: boolean): void {
  delete folds[key];
  folds[key] = open;
  const keys = Object.keys(folds);
  for (const k of keys.slice(0, Math.max(0, keys.length - FOLDS_MAX))) delete folds[k];
}

function saveFolds(): void {
  try {
    localStorage.setItem(FOLDS_KEY, JSON.stringify(folds));
  } catch {
    // Storage blocked or full: the fold still works for this session.
  }
}

/** A folded card's status line names what's waiting inside it: a word by the part's icon, the rest on hover. */
const COMMENT_CHIP: Partial<Record<PrReviewState, [string, string]>> = {
  collecting: ["New", "New comments"],
  auditing: ["Reviewing", "Reviewing comments"],
  awaiting: ["Plan ready", "Comment plan ready"],
  applying: ["Applying", "Applying comment fixes"],
  error: ["Went wrong", "Comment review went wrong"],
};

const BUILD_CHIP: Record<string, [string, string]> = {
  watching: ["Running", "Builds still running"],
  failed: ["Failed", "Builds failed"],
  auditing: ["Reviewing", "Reviewing builds"],
  awaiting: ["Plan ready", "Build plan ready"],
  applying: ["Fixing", "Fixing builds"],
  error: ["Went wrong", "Build review went wrong"],
};

/** The icon a PR card's signal shows; the ones without say their words. */
const SIGNAL_ICON: Record<PrSignal["kind"], IconName | null> = {
  rejected: null,
  waiting: null,
  conflicts: null,
  approvals: "check",
  comments: "chat",
  checks: "pipeline",
};

const STATE: Record<PrReviewState, { label: string; tone: string }> = {
  watching: { label: "Watching", tone: "idle" },
  collecting: { label: "New comments", tone: "idle" },
  auditing: { label: "Reviewing", tone: "run" },
  awaiting: { label: "Plan ready", tone: "warn" },
  applying: { label: "Applying fixes", tone: "run" },
  error: { label: "Went wrong", tone: "bad" },
};

const VERDICT: Record<PrProposalItem["verdict"], { label: string; tone: string }> = {
  ready: { label: "Fix ready", tone: "ok" },
  choice: { label: "Your call", tone: "warn" },
  unclear: { label: "Needs a question back", tone: "warn" },
  nochange: { label: "Reply only", tone: "idle" },
};

const STATUS_LABEL: Record<PrThreadStatus, string> = {
  fixed: "Resolved",
  wontFix: "Won't fix",
  byDesign: "By design",
  closed: "Closed",
  active: "Active",
};

interface Draft {
  action?: PrDecisionAction;
  choice?: string;
  reply?: string;
  note?: string;
}

interface Decided {
  action: PrDecisionAction;
  choice: string;
  reply: string;
  note: string;
}

/** Decisions in progress, by domain, PR, proposal and thread; they outlive closing the domain sheet. */
const drafts = new Map<string, Draft>();

/** Plan items whose reasoning ("why") or worker note box ("note") the user opened, by domain, PR and item. */
const opened = new Set<string>();

const prKey = (pr: { org: string; prId: number }): string => `${pr.org.toLowerCase()}|${pr.prId}`;
const shortBranch = (ref: string): string => ref.replace(/^refs\/heads\//, "");
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function loc(file: string | null, line?: number | null): string {
  if (!file) return "The whole PR";
  return `${file.replace(/^\//, "")}${line ? `:${line}` : ""}`;
}

function statusPhrase(s: PrThreadStatus): string {
  return s === "active" ? "the thread stays active" : `the thread is set to ${STATUS_LABEL[s]}`;
}

const canApply = (item: PrProposalItem): boolean => item.verdict === "ready" || item.verdict === "choice";

/** What the user has decided for a comment so far, with the plan's defaults filled in. */
function decided(item: PrProposalItem, d: Draft): Decided {
  let action = d.action ?? (canApply(item) ? "apply" : "reply");
  if (action === "apply" && !canApply(item)) action = "reply";
  return {
    action,
    choice: d.choice ?? item.recommended ?? item.options?.[0]?.id ?? "",
    reply: d.reply ?? (action === "decline" ? "" : item.reply),
    note: d.note ?? "",
  };
}

function hint(item: PrProposalItem, d: Decided, who: string): string {
  switch (d.action) {
    case "apply":
      return `${who} makes the change and pushes. Then the reply goes out and ${statusPhrase(item.status || "fixed")}.`;
    case "reply":
      return canApply(item)
        ? "Posts now and the thread stays active. The code doesn't change, so check the reply still fits."
        : `Posts now and ${statusPhrase(item.verdict === "nochange" ? item.status : "active")}.`;
    case "decline":
      return "Posts now and sets the thread to Won't fix.";
    default:
      return "Nothing is posted. It comes back if the reviewer writes again.";
  }
}

function planText(item: PrProposalItem, d: Decided): string {
  if (item.verdict !== "choice") return item.plan || item.ask;
  const pick = item.options?.find((o) => o.id === d.choice);
  return pick ? `${pick.label}: ${pick.plan}` : item.ask;
}

export function createPrCommentsPanel(host: PrCommentsHost): PrCommentsPanel {
  let view: PrCommentsView | null = null;
  let bview: PrBuildsView | null = null;
  let error = "";
  let berror = "";
  let token = 0;
  let loadedAt = 0;
  let todaySig = "";
  let workers = 0;
  let open = true;
  let paintedSig = "";

  host.panel.addEventListener("click", onClick);
  host.panel.addEventListener("change", onChange);
  host.panel.addEventListener("input", onInput);

  const uiKey = (kind: OpenKind, pr: { org: string; prId: number }, item: string): string => `${kind}|${host.domainId}|${prKey(pr)}|${item}`;
  const isOpen = (kind: OpenKind, pr: { org: string; prId: number }, item: string): boolean => opened.has(uiKey(kind, pr, item));

  const builds = createBuildsPart({
    domainId: host.domainId,
    open: () => open,
    workers: () => workers,
    auto: () => !!(view?.auto ?? bview?.auto),
    opened: isOpen,
    paint: () => paint(),
    reload: () => {
      paintedSig = "";
      void load();
    },
    after: (message) => after(message),
    withButton: (button, run) => withButton(button, run),
  });

  const draftKey = (pr: { org: string; prId: number }, proposalId: string, threadId: number): string =>
    `${host.domainId}|${prKey(pr)}|${proposalId}|${threadId}`;

  async function load(): Promise<void> {
    const mine = ++token;
    loadedAt = Date.now();
    const id = encodeURIComponent(host.domainId);
    const [c, b] = await Promise.allSettled([
      getJSON(`/api/jarvis/pr-comments?id=${id}`) as Promise<PrCommentsView>,
      getJSON(`/api/jarvis/pr-builds?id=${id}`) as Promise<PrBuildsView>,
    ]);
    if (mine !== token) return;
    if (c.status === "fulfilled") {
      view = c.value;
      error = "";
      pruneDrafts(c.value);
    } else error = (c.reason as Error).message;
    if (b.status === "fulfilled") {
      bview = b.value;
      berror = "";
      builds.prune(b.value);
    } else berror = (b.reason as Error).message;
    paint();
  }

  /** Drafts for proposals that are gone (accepted elsewhere, replaced, dismissed) go too. */
  function pruneDrafts(v: PrCommentsView): void {
    const live = new Set(v.prs.filter((p) => p.proposal).map((p) => `${host.domainId}|${prKey(p)}|${p.proposal!.id}|`));
    for (const k of [...drafts.keys()]) {
      if (!k.startsWith(`${host.domainId}|`)) continue;
      if (![...live].some((prefix) => k.startsWith(prefix))) drafts.delete(k);
    }
  }

  function clearDrafts(pr: { org: string; prId: number }, proposalId: string | undefined): void {
    if (!proposalId) return;
    const prefix = `${host.domainId}|${prKey(pr)}|${proposalId}|`;
    for (const k of [...drafts.keys()]) if (k.startsWith(prefix)) drafts.delete(k);
  }

  function sync(domain: TodayDomain): void {
    workers = domain.workers.length;
    open = domain.status === "open";
    const chips = [prBuildsChip(domain.prBuilds), prCommentsChip(domain.prComments)].filter((c): c is NonNullable<typeof c> => !!c);
    const rank = (tone: string): number => ["warn", "run", "idle", "ok", "off"].indexOf(tone);
    const chip = chips.slice().sort((a, b) => rank(a.tone) - rank(b.tone))[0];
    host.badge.className = `tm-ltab-dot tm-prc-dot${chip ? ` tone-${chip.tone}` : ""}`;
    host.badge.hidden = !chip;
    host.badge.title = chips.map((c) => c.text).join("\n");
    // Hidden, it still draws the PRs it has, so the tab opens on them; feedback loads when shown.
    if (!host.visible()) return paint();
    const sig = JSON.stringify([
      (domain.prComments || []).map((s) => [s.org, s.prId, s.state, s.at, s.attention, s.note]),
      (domain.prBuilds || []).map((s) => [s.org, s.prId, s.state, s.at, s.attention, s.note, s.failed]),
      domain.status,
      workers,
    ]);
    const age = Date.now() - loadedAt;
    const busy = [...(view?.prs || []), ...(bview?.prs || [])].some((p) => p.state === "auditing" || p.state === "applying");
    if (!loadedAt || sig !== todaySig || age > 60_000 || (busy && age > 5_000)) {
      todaySig = sig;
      void load();
    } else paint();
  }

  function shown(domain: TodayDomain): void {
    loadedAt = 0;
    sync(domain);
  }

  function escape(): boolean {
    return false;
  }

  // ---- paint ----------------------------------------------------------------------------

  /** Each PR once, with its comments and its builds: the comments' order, then any PR only the builds know. */
  function merged(): Feedback[] {
    const rows = new Map<string, Feedback>();
    for (const c of view?.prs || []) rows.set(prKey(c), { c });
    for (const b of bview?.prs || []) {
      const row = rows.get(prKey(b));
      if (row) row.b = b;
      else rows.set(prKey(b), { b });
    }
    return [...rows.values()];
  }

  const idOf = (e: Entry): { org: string; prId: number } => e.p ?? (e.f!.c || e.f!.b)!;
  const foldKey = (e: Entry): string => `${host.domainId}|${prKey(idOf(e))}`;

  /** The PR needs the user: rejected, waiting on them, failing, in conflict, or a plan or failure to look at. */
  function needsYou(e: Entry): boolean {
    if (e.p && prNeedsAttention(e.p)) return true;
    const c = e.f?.c;
    const b = e.f?.b;
    if (c && (c.state === "awaiting" || c.state === "error" || (c.state === "collecting" && !view?.auto))) return true;
    return !!b && (b.state === "awaiting" || b.state === "error" || (b.state === "failed" && !b.handled));
  }

  function paint(): void {
    const minute = Math.floor(Date.now() / 60_000);
    const mine = [...drafts].filter(([k]) => k.startsWith(`${host.domainId}|`));
    const linked = host.linked();
    const sig = JSON.stringify([view, bview, error, berror, workers, open, mine, builds.drafts(), linked, minute]);
    if (sig === paintedSig) return;
    paintedSig = sig;
    const now = Date.now();
    const loaded = !!(view || bview);
    const feedback = merged();
    const byKey = new Map(feedback.map((f) => [prKey((f.c || f.b)!), f]));
    // Open PRs first (needing attention on top), then finished ones still carrying feedback,
    // then any PR only the feedback knows; the rest of the finished ones fold away.
    const { open: openPrs, finished } = groupDomainPrs(linked.prs || []);
    const seen = new Set<string>();
    const entries: Entry[] = [];
    const folded: DomainPr[] = [];
    for (const p of openPrs) {
      seen.add(prKey(p));
      entries.push({ p, f: byKey.get(prKey(p)) });
    }
    for (const p of finished) {
      seen.add(prKey(p));
      const f = byKey.get(prKey(p));
      if (f) entries.push({ p, f });
      else folded.push(p);
    }
    for (const f of feedback) if (!seen.has(prKey((f.c || f.b)!))) entries.push({ f });
    const any = entries.length + folded.length > 0;
    if (linked.showFinished) for (const p of folded) entries.push({ p, fin: true });
    // A lone PR opens; otherwise only the ones that need the user do, unless they chose.
    const lone = entries.filter((e) => !e.fin).length + folded.length === 1;
    const states = entries.map((e) => {
      const needs = needsYou(e);
      return { ...e, needs, open: folds[foldKey(e)] ?? (needs || lone) };
    });
    const main = states.filter((s) => !s.fin);
    const cards = main.map((s) => cardHtml(s.p, s.f, now, s.open));
    const many = main.length > 0 && states.length > 1;
    const head = headHtml(linked, many ? main.filter((s) => s.needs).length : 0, many ? (states.some((s) => !s.open) ? "Expand all" : "Collapse all") : "", now);

    if (!linked.prs && !cards.length) {
      patchHtml(host.panel, `${head}<p class="tm-muted" data-key="loading"><span class="spinner"></span> Loading pull requests…</p>`);
      return;
    }
    const parts: string[] = [head];
    if (error) parts.push(`<p class="tm-muted err" data-key="err">Couldn't read the comments: ${esc(error)}</p>`);
    if (berror) parts.push(`<p class="tm-muted err" data-key="berr">Couldn't read the builds: ${esc(berror)}</p>`);
    if (!open && any)
      parts.push(
        `<p class="tv-note" data-key="done" title="Comments and builds on this domain's PRs aren't reviewed while it's done. Reopen it to start again.">${svg("warning")}<span>Reviews are off while the domain is done.</span></p>`
      );
    else if (open && !workers && feedback.length)
      parts.push(
        `<p class="tv-note" data-key="noworker" title="A worker reviews the comments and failed builds and makes the fixes you approve.">${svg("warning")}<span>Start a worker to review these.</span></p>`
      );
    if (!loaded && !error && !berror && cards.length)
      parts.push(`<p class="tm-muted" data-key="reading"><span class="spinner"></span> Reading comments and builds…</p>`);
    if (!any) parts.push(emptyHtml(linked.workItem));
    else if (!cards.length) parts.push(`<p class="tm-muted" data-key="none-open">No open pull requests.</p>`);
    parts.push(...cards);
    if (folded.length) {
      parts.push(
        `<button type="button" class="tm-pr-fold" data-key="fold" data-act="pr-finished" aria-expanded="${linked.showFinished}">${svg("chevron")}<span>${folded.length} finished</span></button>`
      );
      if (linked.showFinished)
        parts.push(
          `<div class="tpc-finished" data-key="finished">${states
            .filter((s) => s.fin)
            .map((s) => cardHtml(s.p, undefined, now, s.open))
            .join("")}</div>`
        );
    }
    if (loaded) {
      const auto = !!(view?.auto ?? bview?.auto);
      const about =
        "For every domain: the worker reviews new comments once reviewers have been quiet for 10 minutes, and failed blocking builds once they all finish, then proposes what to do. Nothing is posted, rerun or changed until you accept.";
      parts.push(
        `<div class="tpc-auto" data-key="auto"><label class="tv-opt" title="${esc(about)}"><input type="checkbox" data-copt="auto"${auto ? " checked" : ""}><span>Auto-review new comments and failed builds</span></label><span class="tpc-info" aria-hidden="true" title="${esc(about)}">${svg("info")}</span></div>`
      );
    }
    patchHtml(host.panel, parts.join(""));
  }

  /** The tab's one head row: how many PRs need the user, fold them all, check Azure DevOps again, link a PR. */
  function headHtml(linked: LinkedPrs, need: number, foldAll: string, now: number): string {
    const checked = linked.syncing
      ? "Checking Azure DevOps…"
      : linked.syncedAt
        ? `Checked Azure DevOps ${agoPhrase(linked.syncedAt, now)}, at ${new Date(linked.syncedAt).toLocaleTimeString()}. Check again now.`
        : "Check Azure DevOps now";
    return `
      <div class="tpc-bar" data-key="bar">
        ${need ? `<span class="tm-sig tone-warn">${need} ${need === 1 ? "needs" : "need"} you</span>` : ""}
        <span class="tpc-bar-sp"></span>
        ${foldAll ? `<button type="button" class="icon-btn" data-fold-all="bar" title="${foldAll}" aria-label="${foldAll}">${svg(foldAll === "Expand all" ? "expandAll" : "collapseAll")}</button>` : ""}
        <button type="button" class="icon-btn" data-act="pr-refresh" title="${esc(checked)}" aria-label="Check Azure DevOps now"${linked.syncing ? ' disabled aria-busy="true"' : ""}>${svg("sync")}</button>
        ${linked.linking ? "" : `<button type="button" class="icon-btn" data-act="pr-link" title="Link a PR" aria-label="Link a PR">${svg("add")}</button>`}
      </div>
      ${linked.error ? `<p class="tm-muted err" data-key="dv-err">${esc(linked.error)}</p>` : ""}`;
  }

  function emptyHtml(workItem: boolean): string {
    const about = `${
      workItem ? "PRs linked to the work item in Azure DevOps show here, and so do the ones this domain's workers open." : "PRs this domain's workers open show here."
    } You can also link one yourself. When reviewers comment or a blocking build fails, the worker proposes what to do, and nothing is posted, rerun or changed until you accept.`;
    return `
      <p class="tpc-empty" data-key="empty"><span>No pull requests yet.</span><span class="tpc-info" title="${esc(about)}">${svg("info")}<span class="visually-hidden">${esc(about)}</span></span></p>`;
  }

  function auditButton(label: string, primary = false): string {
    const off = !open ? "The domain is done" : !workers ? "Start a worker first" : "";
    return `<button type="button" class="btn sm${primary ? " accent" : " ghost"}" data-cact="audit"${off ? ` disabled title="${off}"` : ""}>${svg("sparkle")}<span>${label}</span></button>`;
  }

  /**
   * One PR: a head that always shows (its state in Azure DevOps, title, where it stands and what
   * it needs), then a body that folds: its failed builds, its review comments and where it came
   * from. `p` is the PR as linked to the domain; `f` is what the worker tracks on it. Either can be
   * missing: a PR nobody's watching, or one the worker watches that isn't linked yet.
   */
  function cardHtml(p: DomainPr | undefined, f: Feedback | undefined, now: number, expanded: boolean): string {
    const c = f?.c;
    const b = f?.b;
    const fb = c || b;
    const org = p?.org ?? fb!.org;
    const prId = p?.prId ?? fb!.prId;
    const s = p?.snapshot ?? null;
    const title = s?.title || fb?.title || `Pull request ${prId}`;
    const url = s?.url || fb?.url || "";
    const repo = s ? s.repo : fb ? fb.repo : org;
    const meta = [repo, `PR ${prId}`].filter(Boolean).join(" · ");
    const branches = s?.sourceRef && s.targetRef ? `${shortBranch(s.sourceRef)} → ${shortBranch(s.targetRef)}` : fb ? shortBranch(fb.branch) : "";
    const when = !s
      ? ""
      : s.status === "completed" && s.closed
        ? `Merged ${agoPhrase(s.closed, now)}`
        : s.status === "abandoned" && s.closed
          ? `Abandoned ${agoPhrase(s.closed, now)}`
          : s.created
            ? `Opened ${agoPhrase(s.created, now)}${s.author ? ` by ${s.author}` : ""}`
            : "";
    const worker = c?.worker || b?.worker;
    const metaTip = [meta, branches, when, p ? prSourceText(p.source) : "", worker ? `Worker: ${worker}` : ""].filter(Boolean).join("\n");
    // Active is what an open PR is, so only a draft, merged or abandoned one says so.
    const state = p?.snapshot && (p.snapshot.status !== "active" || p.snapshot.isDraft) ? prState(p) : null;
    const chip = (text: string, tone: string): string => `<span class="tm-sig tone-${tone}">${esc(text)}</span>`;
    // An icon and a number or a word; the full text on hover and for screen readers.
    const iconChip = (name: IconName, shown: string, tone: string, full: string): string =>
      `<span class="tm-sig has-ic tone-${tone}" title="${esc(full)}">${svg(name)}${shown ? `<span aria-hidden="true">${esc(shown)}</span>` : ""}<span class="visually-hidden">${esc(full)}</span></span>`;
    const signalHtml = (sig: PrSignal): string => {
      const ic = SIGNAL_ICON[sig.kind];
      return ic ? iconChip(ic, sig.count ?? "", sig.tone, sig.text) : chip(sig.text, sig.tone);
    };
    // Folded, the status line also names what's waiting in the body.
    const bChip = b ? BUILD_CHIP[b.state] : undefined;
    const cChip = c ? COMMENT_CHIP[c.state] : undefined;
    const inside = expanded
      ? []
      : [
          b && builds.shows(b) && bChip ? iconChip("pipeline", bChip[0], builds.state(b).tone, bChip[1]) : "",
          c && c.state !== "watching" && cChip ? iconChip("chat", cChip[0], STATE[c.state].tone, cChip[1]) : "",
        ];
    const prStatus = p ? prSignals(p) : [];
    const comments = prStatus.find(sig => sig.kind === "comments");
    const signals = [...inside, ...prStatus.filter(sig => sig.kind !== "comments").map(signalHtml)].join("");
    const canOpen = !!(s?.project && s.repoId);
    // Where the PR came from, its worker, Review now and Unlink sit behind the card's ⋯.
    const more = !!p || !!worker;
    const planTip = (plan: { by: string; at: string; summary?: string } | null | undefined): string =>
      plan ? [plan.summary || "", `${plan.by}'s plan · ${agoPhrase(plan.at, now)}`].filter(Boolean).join("\n\n") : "";
    const part = (key: string, ic: IconName, label: string, count: number, st: { label: string; tone: string }, body: string, tip: string): string => `
      <div class="tpc-part" data-key="${key}">
        <div class="tpc-part-h"${tip ? ` title="${esc(tip)}"` : ""}>${svg(ic)}<p class="tv-sub">${label}${count ? ` <span class="tpc-part-n">${count}</span>` : ""}</p><span class="tm-pr-state tone-${st.tone}">${st.label}</span></div>
        ${body}
      </div>`;
    // Nothing to look at (no failed builds, no comments waiting) shows nothing.
    let body = "";
    if (b && builds.shows(b)) body += part("builds", "pipeline", "Builds", b.proposal?.items.length || b.failures.length, builds.state(b), builds.html(b), planTip(b.proposal));
    if (c && c.state !== "watching") body += part("comments", "chat", "Comments", c.proposal?.items.length || 0, STATE[c.state], bodyHtml(c), planTip(c.proposal));
    const bodyId = `tpc-b-${`${host.domainId}-${org}-${prId}`.replace(/[^\w-]/g, "_")}`;
    const key = esc(JSON.stringify([org, prId]));
    return `
      <section class="tpc-pr${expanded ? " is-open" : ""}" data-key="pr:${esc(prKey({ org, prId }))}" data-pr-key="${key}" data-org="${esc(org)}" data-pr="${prId}" aria-label="PR ${prId}">
        <div class="tpc-head" data-key="head">
          ${
            body
              ? `<button type="button" class="tpc-fold" data-fold="pr" aria-expanded="${expanded}" aria-controls="${bodyId}" aria-label="Details for PR ${prId}">${svg("chevron")}</button>`
              : `<span class="tpc-fold-sp" aria-hidden="true"></span>`
          }
          <div class="tpc-head-main">
            <div class="tm-pr-top">
              ${state ? `<span class="tm-pr-state tone-${state.tone}">${esc(state.label)}</span>` : ""}
              ${
                canOpen
                  ? `<button type="button" class="tm-pr-title" data-act="pr-open" title="${esc(title)}">${esc(title)}</button>`
                  : `<span class="tm-pr-title" title="${esc(title)}">${esc(title)}</span>`
              }
              ${url ? `<a class="icon-btn tm-pr-ext" data-act="pr-ext" href="${esc(url)}" target="_blank" rel="noopener" title="Open in Azure DevOps" aria-label="Open PR ${prId} in Azure DevOps">${svg("external")}</a>` : ""}
              ${more ? `<button type="button" class="icon-btn tm-pr-more" data-pr-more aria-haspopup="menu" aria-expanded="false" title="More" aria-label="More for PR ${prId}">${svg("more")}</button>` : ""}
            </div>
            <p class="tm-pr-meta" title="${esc(metaTip)}">
              ${repo ? `<span class="tm-pr-repo">${esc(repo)}</span><span aria-hidden="true">·</span>` : ""}
              <span>PR ${prId}</span>${comments ? signalHtml(comments) : ""}
            </p>
            ${signals ? `<div class="tm-pr-signals">${signals}</div>` : ""}
            ${p?.error ? `<p class="tm-muted err">${esc(p.error)}</p>` : ""}
          </div>
        </div>
        ${body ? `<div class="tpc-body" id="${bodyId}" data-key="body"${expanded ? "" : " hidden"}>${body}</div>` : ""}
      </section>`;
  }

  function bodyHtml(pr: PrCommentsPr): string {
    const who = workerName(pr.proposal?.by || pr.worker || "The worker");
    switch (pr.state) {
      case "auditing":
        return `<p class="tpc-line" title="Nothing changes until you accept."><span class="spinner"></span> ${esc(who)} is reviewing the comments…</p>`;
      case "applying":
        return applyingHtml(pr, who);
      case "collecting":
        return `
          <p class="tpc-line" title="${view?.auto ? "The worker reviews them once reviewers have been quiet for 10 minutes." : "Review them when you're ready."}">New comments are in.</p>
          <div class="tv-actions">${auditButton("Review now", true)}<button type="button" class="btn sm ghost" data-cact="skip" title="Skip these comments until the reviewers write again">Skip</button></div>`;
      case "awaiting":
        return pr.proposal ? proposalHtml(pr, pr.proposal) : `<p class="tpc-line"><span class="spinner"></span> Updating the plan…</p>`;
      case "error": {
        const alert = `<div class="tv-alert tone-bad">${svg("warning")}<span>${esc(pr.note || "Something went wrong with the review comments.")}</span></div>`;
        if (pr.apply?.commit) {
          return `${alert}
            <p class="tpc-line">Pushed as <code>${esc(pr.apply.commit.slice(0, 8))}</code>. Check the commit, then post the replies or review again.</p>
            <div class="tv-actions">
              <button type="button" class="btn sm accent" data-cact="post">${svg("reply")}<span>Post the replies anyway</span></button>
              ${auditButton("Review again")}
              <button type="button" class="btn sm ghost" data-cact="dismiss">Dismiss</button>
            </div>`;
        }
        if (pr.proposal) return alert + proposalHtml(pr, pr.proposal);
        return `${alert}<div class="tv-actions">${auditButton("Review again")}<button type="button" class="btn sm ghost" data-cact="skip" title="Skip these comments until the reviewers write again">Skip</button></div>`;
      }
      default:
        // Watching: nothing waits on the user, and the card leaves the part out.
        return "";
    }
  }

  function applyingHtml(pr: PrCommentsPr, who: string): string {
    const a = pr.apply;
    const line = a?.sentAt ? `${who} is making these changes. Replies go out once it pushes.` : `${who} gets these changes when its current turn ends.`;
    const items = a?.items.length
      ? `<ul class="tpc-applying">${a.items.map((i) => `<li data-key="a:${i.threadId}"><strong>${esc(loc(i.file))}</strong> · ${esc(i.plan || i.ask)}</li>`).join("")}</ul>`
      : "";
    return `
      <p class="tpc-line"><span class="spinner"></span> ${esc(line)}</p>
      ${items}
      <div class="tv-actions"><button type="button" class="btn sm ghost" data-cact="cancel">${svg("stop")}<span>Cancel the changes</span></button></div>`;
  }

  function proposalHtml(pr: PrCommentsPr, p: PrCommentProposal): string {
    return `
      <div class="tpc-proposal" data-key="p:${esc(p.id)}">
        <ul class="tpc-items">${p.items.map((item) => itemHtml(pr, p, item)).join("")}</ul>
        <div class="tv-actions">
          <button type="button" class="btn sm accent" data-cact="accept" title="Nothing is posted and no code changes until you accept."${open ? "" : " disabled"}>${svg("check")}<span>Accept</span></button>
          ${auditButton("Review again")}
          <button type="button" class="btn sm ghost" data-cact="dismiss">Dismiss</button>
        </div>
      </div>`;
  }

  function itemHtml(pr: PrCommentsPr, p: PrCommentProposal, item: PrProposalItem): string {
    const d = decided(item, drafts.get(draftKey(pr, p.id, item.threadId)) ?? {});
    const v = VERDICT[item.verdict];
    const actions: Array<[PrDecisionAction, string]> = [
      ...(canApply(item) ? ([["apply", "Make the change"]] as Array<[PrDecisionAction, string]>) : []),
      ["reply", item.verdict === "unclear" ? "Ask the question" : item.verdict === "nochange" ? "Post the reply" : "Reply only"],
      ["decline", "Decline, with a reason"],
      ["defer", "Skip"],
    ];
    const threadUrl = pr.url ? `${pr.url}${pr.url.includes("?") ? "&" : "?"}discussionId=${item.threadId}` : "";
    const radio = `tpc-c-${prKey(pr)}-${item.threadId}`;
    const files = canApply(item) && item.files.length ? `Files: ${item.files.join(", ")}` : "";
    const options =
      item.verdict === "choice" && item.options?.length ? optionsHtml(radio, "cfield", "Options", item.options, d.choice, item.recommended, files) : "";
    const plan =
      item.verdict === "ready" && item.plan ? `<p class="tpc-plan" title="${esc([item.plan, files].filter(Boolean).join("\n\n"))}">${esc(item.plan)}</p>` : "";
    const reply =
      d.action === "defer"
        ? ""
        : `<textarea class="tpc-reply" rows="1" maxlength="2000" data-cfield="reply" aria-label="Reply on the thread" placeholder="${
            d.action === "decline" ? "Why you're declining. The reviewer reads this." : "Leave empty to post the suggested reply."
          }">${esc(d.reply)}</textarea>`;
    const key = `i:${item.threadId}`;
    const noting = d.action === "apply" && (!!d.note || isOpen("note", pr, key));
    const note = noting
      ? `<input type="text" class="tpc-note" maxlength="1000" data-cfield="note" aria-label="Note for the worker" placeholder="Note for ${esc(workerName(p.by))} (optional)" value="${esc(d.note)}">`
      : "";
    const why = whyHtml(isOpen("why", pr, key), item.ask ? `<p class="tpc-ask"><strong>Asks:</strong> ${esc(item.ask)}</p>` : "", item.reason);
    return `
      <li class="tv-block tpc-item tone-${v.tone}" data-key="${key}" data-thread="${item.threadId}">
        <div class="tv-block-top">
          <p class="tv-block-name" title="${esc([item.file || "", v.label].filter(Boolean).join("\n"))}">${esc(item.reviewer || "Reviewer")} · ${esc(loc(item.file, item.line))}<span class="visually-hidden"> · ${v.label}</span></p>
          ${confidenceHtml(item.confidence)}
          ${
            threadUrl
              ? `<a class="icon-btn tpc-open" href="${esc(threadUrl)}" target="_blank" rel="noopener" title="Open the thread in Azure DevOps" aria-label="Open the thread in Azure DevOps">${svg("external")}</a>`
              : ""
          }
        </div>
        ${item.comment ? `<blockquote class="tpc-quote" title="${esc(item.comment)}">${esc(item.comment)}</blockquote>` : ""}
        ${plan}${options}
        <div class="tpc-decide">
          <select class="filter-select" data-cfield="action" aria-label="What to do with this comment" title="${esc(hint(item, d, p.by))}">${actions
            .map(([a, label]) => `<option value="${a}"${a === d.action ? " selected" : ""}>${label}</option>`)
            .join("")}</select>
          ${why.button}${d.action === "apply" && !noting ? NOTE_BUTTON : ""}
        </div>
        ${why.body}${reply}${note}
      </li>`;
  }

  // ---- actions -----------------------------------------------------------------------------

  function prOf(el: HTMLElement): PrCommentsPr | null {
    const sec = el.closest<HTMLElement>("[data-pr]");
    if (!sec || !view) return null;
    const org = (sec.dataset.org || "").toLowerCase();
    const prId = Number(sec.dataset.pr);
    return view.prs.find((p) => p.org.toLowerCase() === org && p.prId === prId) ?? null;
  }

  function buildsPrOf(el: HTMLElement): PrBuildsPr | null {
    const sec = el.closest<HTMLElement>("[data-pr]");
    if (!sec || !bview) return null;
    const org = (sec.dataset.org || "").toLowerCase();
    const prId = Number(sec.dataset.pr);
    return bview.prs.find((p) => p.org.toLowerCase() === org && p.prId === prId) ?? null;
  }

  function draftRef(el: HTMLElement): string | null {
    const pr = prOf(el);
    const li = el.closest<HTMLElement>("[data-thread]");
    if (!pr?.proposal || !li) return null;
    return draftKey(pr, pr.proposal.id, Number(li.dataset.thread));
  }

  function fieldOf(pr: PrCommentsPr, threadId: number): HTMLElement | null {
    const sec = [...host.panel.querySelectorAll<HTMLElement>("[data-pr]")].find((s) => prOf(s) === pr);
    return sec?.querySelector<HTMLElement>(`[data-thread="${threadId}"] [data-cfield="reply"]`) ?? null;
  }

  function confirmAccept(pr: PrCommentsPr): void {
    const p = pr.proposal;
    if (!p) return;
    const list = p.items.map((item) => ({ item, d: decided(item, drafts.get(draftKey(pr, p.id, item.threadId)) ?? {}) }));
    const missing = list.find((x) => x.d.action === "decline" && !x.d.reply.trim());
    if (missing) {
      toast(`Write why you're declining the comment from ${missing.item.reviewer || "the reviewer"}.`, "err");
      fieldOf(pr, missing.item.threadId)?.focus();
      return;
    }
    const posts = list.filter((x) => x.d.action === "reply" || x.d.action === "decline");
    const changes = list.filter((x) => x.d.action === "apply");
    const skipped = list.length - posts.length - changes.length;
    const body = [
      posts.length
        ? `<p class="tv-sub">Posts now</p><ol class="tv-confirm-list">${posts
            .map((x) => `<li><strong>${esc(loc(x.item.file, x.item.line))}</strong> · ${esc(clip(x.d.reply.trim() || x.item.reply, 160))}</li>`)
            .join("")}</ol>`
        : "",
      changes.length
        ? `<p class="tv-sub"><span title="${esc(p.by)}">${esc(workerName(p.by))}</span> changes, on ${esc(shortBranch(pr.branch) || "the PR's branch")}</p><ol class="tv-confirm-list">${changes
            .map((x) => `<li><strong>${esc(loc(x.item.file, x.item.line))}</strong> · ${esc(clip(planText(x.item, x.d), 200))}</li>`)
            .join("")}</ol><p class="pa-note">It builds, runs the tests, commits and pushes. The replies for these go out after the push.</p>`
        : "",
      skipped ? `<p class="pa-note">${plural(skipped, "comment is", "comments are")} skipped until the reviewer writes again.</p>` : "",
    ].join("");
    openActionDialog({
      title: "Accept the plan",
      loc: `PR ${pr.prId} · ${pr.title}`,
      body,
      confirmLabel: changes.length ? "Accept and start" : posts.length ? "Post" : "Skip them",
      onConfirm: async () => {
        const decisions: PrDecision[] = list.map(({ item, d }) => ({
          threadId: item.threadId,
          action: d.action,
          ...(d.action !== "defer" ? { reply: d.reply.trim() } : {}),
          ...(d.action === "apply" && item.verdict === "choice" ? { choice: d.choice } : {}),
          ...(d.action === "apply" && d.note.trim() ? { note: d.note.trim() } : {}),
        }));
        try {
          const res: { posted: number; applying: number } = await post("accept", { org: pr.org, prId: pr.prId, proposalId: p.id, decisions });
          clearDrafts(pr, p.id);
          const parts = [
            res.posted ? `${plural(res.posted, "reply", "replies")} posted` : "",
            res.applying ? `${plural(res.applying, "change", "changes")} sent to ${workerName(p.by)}` : "",
          ].filter(Boolean);
          await after(parts.join(", ") || "Comments skipped");
        } catch (err) {
          // The plan may have changed under the user (new comments, a newer plan): show what's there now.
          paintedSig = "";
          void load();
          throw err;
        }
      },
    });
  }

  /** A click on a PR's head, away from its links, buttons and selected text, folds it like the chevron. */
  function headFold(t: HTMLElement): HTMLElement | null {
    const head = t.closest<HTMLElement>(".tpc-head");
    if (!head || t.closest("a, button, input, select, textarea, label")) return null;
    if (window.getSelection()?.toString()) return null;
    return head.querySelector<HTMLElement>("[data-fold]");
  }

  function repaintFolds(): void {
    saveFolds();
    paintedSig = "";
    paint();
  }

  function toggleFold(btn: HTMLElement): void {
    const sec = btn.closest<HTMLElement>("section[data-pr]");
    if (!sec) return;
    setFold(`${host.domainId}|${prKey({ org: sec.dataset.org || "", prId: Number(sec.dataset.pr) })}`, btn.getAttribute("aria-expanded") !== "true");
    repaintFolds();
  }

  function foldAll(openAll: boolean): void {
    for (const sec of host.panel.querySelectorAll<HTMLElement>("section[data-pr]")) {
      if (sec.querySelector("[data-fold]")) setFold(`${host.domainId}|${prKey({ org: sec.dataset.org || "", prId: Number(sec.dataset.pr) })}`, openAll);
    }
    repaintFolds();
  }

  function audit(pr: PrCommentsPr, button: HTMLElement): void {
    void withButton(button, async () => {
      await post("audit", { org: pr.org, prId: pr.prId });
      await after(`Reviewing the comments on PR ${pr.prId}`);
    });
  }

  /** The card's ⋯: where the PR came from, its worker, Review now and Unlink. */
  function openMore(btn: HTMLElement): void {
    const sec = btn.closest<HTMLElement>("section[data-pr]");
    if (!sec) return;
    const org = sec.dataset.org || "";
    const prId = Number(sec.dataset.pr);
    const same = (x: { org: string; prId: number }): boolean => x.org.toLowerCase() === org.toLowerCase() && x.prId === prId;
    const p = host.linked().prs?.find(same);
    const c = view?.prs.find(same);
    const worker = c?.worker || bview?.prs.find(same)?.worker;
    const entries: ContextMenuEntry[] = [
      { label: p ? prSourceText(p.source) : "Watched by a worker", hint: worker ? `Worker: ${worker}` : undefined, icon: "pullRequest", disabled: true, run: () => {} },
    ];
    if (c?.state === "watching") {
      const off = !open ? "The domain is done" : !workers ? "Start a worker first" : "";
      entries.push({ label: "Review comments now", icon: "sparkle", sepBefore: true, disabled: !!off, hint: off || undefined, run: () => audit(c, btn) });
    }
    if (p && p.source !== "workitem") {
      entries.push({ label: "Unlink from the domain", icon: "dismiss", danger: true, sepBefore: true, run: () => host.unlink(org, prId, btn) });
    }
    const r = btn.getBoundingClientRect();
    btn.setAttribute("aria-expanded", "true");
    openContextMenu(r.left, r.bottom + 4, `More for PR ${prId}`, entries, () => btn.focus(), () => btn.setAttribute("aria-expanded", "false"));
  }

  /** Opens or closes a plan item's reasoning or its note box for the worker. */
  function toggleUi(btn: HTMLElement): void {
    const sec = btn.closest<HTMLElement>("section[data-pr]");
    const li = btn.closest<HTMLElement>("li[data-key]");
    const kind = btn.dataset.ui as OpenKind;
    if (!sec || !li || (kind !== "why" && kind !== "note")) return;
    const pr = { org: sec.dataset.org || "", prId: Number(sec.dataset.pr) };
    const item = li.dataset.key || "";
    const k = uiKey(kind, pr, item);
    if (opened.has(k)) opened.delete(k);
    else opened.add(k);
    paintedSig = "";
    paint();
    if (kind === "note") {
      const again = [...host.panel.querySelectorAll<HTMLElement>("section[data-pr]")].find((s) => s.dataset.org === pr.org && Number(s.dataset.pr) === pr.prId);
      again?.querySelector<HTMLElement>(`li[data-key="${CSS.escape(item)}"] .tpc-note`)?.focus();
    }
  }

  function onClick(e: MouseEvent): void {
    const t = e.target as HTMLElement;
    const all = t.closest<HTMLElement>("[data-fold-all]");
    if (all) return foldAll(!!host.panel.querySelector('[data-fold][aria-expanded="false"]'));
    const more = t.closest<HTMLElement>("[data-pr-more]");
    if (more) return openMore(more);
    const ui = t.closest<HTMLElement>("[data-ui]");
    if (ui) return toggleUi(ui);
    const fold = t.closest<HTMLElement>("[data-fold]") || headFold(t);
    if (fold) return toggleFold(fold);
    const bnode = t.closest<HTMLElement>("[data-bact]");
    if (bnode) {
      const bpr = buildsPrOf(bnode);
      if (bpr) builds.onClick(bnode, bpr);
      return;
    }
    const node = (e.target as HTMLElement).closest<HTMLElement>("[data-cact]");
    if (!node) return;
    const pr = prOf(node);
    if (!pr) return;
    const ref = { org: pr.org, prId: pr.prId };
    const who = workerName(pr.proposal?.by || pr.worker || "The worker");
    const where = `PR ${pr.prId} · ${pr.title}`;
    switch (node.dataset.cact) {
      case "accept":
        return confirmAccept(pr);
      case "audit":
        return audit(pr, node);
      case "skip":
        return void openActionDialog({
          title: "Skip these comments",
          loc: where,
          body: `<p class="pa-note">Nothing is posted. The worker doesn't look at these comments again until a reviewer writes on them.</p>`,
          confirmLabel: "Skip",
          onConfirm: async () => {
            await post("dismiss", ref);
            await after("Comments skipped");
          },
        });
      case "dismiss": {
        const proposalId = pr.proposal?.id;
        return void openActionDialog({
          title: "Dismiss the plan",
          loc: where,
          body: `<p class="pa-note">Nothing is posted. ${esc(who)} won't propose anything for these comments until a reviewer writes again.</p>`,
          confirmLabel: "Dismiss",
          onConfirm: async () => {
            await post("dismiss", { ...ref, proposalId });
            clearDrafts(pr, proposalId);
            await after("Plan dismissed");
          },
        });
      }
      case "cancel": {
        const proposalId = pr.apply?.proposalId || pr.proposal?.id;
        return void openActionDialog({
          title: "Cancel the changes",
          loc: where,
          body: `<p class="pa-note">${esc(who)} is told to stop. Anything it already pushed stays on the branch. No more replies are posted, and these comments don't come back until a reviewer writes again.</p>`,
          confirmLabel: "Cancel the changes",
          danger: true,
          onConfirm: async () => {
            await post("dismiss", { ...ref, proposalId });
            await after("Changes cancelled");
          },
        });
      }
      case "post": {
        const commit = (pr.apply?.commit || "").slice(0, 8);
        return void openActionDialog({
          title: "Post the replies",
          loc: `${where} · ${commit}`,
          body: `<p class="pa-note">${esc(who)} pushed <code>${esc(commit)}</code>, which changes files outside the ones you approved. Check the commit first. This posts the replies for the approved changes and sets their threads' status.</p>`,
          confirmLabel: "Post the replies",
          onConfirm: async () => {
            const res: { posted: number } = await post("post", ref);
            await after(`${plural(res.posted, "reply", "replies")} posted`);
          },
        });
      }
    }
  }

  function onChange(e: Event): void {
    const t = e.target as HTMLElement;
    if (t instanceof HTMLInputElement && t.dataset.copt === "auto") {
      const on = t.checked;
      void withButton(t, async () => {
        try {
          await postJSON("/api/jarvis/pr-comments/auto", { on });
          await after();
        } catch (err) {
          t.checked = !on;
          throw err;
        }
      });
      return;
    }
    if (t.dataset?.bfield) {
      const bpr = buildsPrOf(t);
      if (bpr) builds.onChange(t, bpr);
      return;
    }
    const field = t.dataset?.cfield;
    if (field !== "action" && field !== "choice") return;
    const key = draftRef(t);
    if (!key) return;
    const value = (t as HTMLInputElement | HTMLSelectElement).value;
    drafts.set(key, { ...(drafts.get(key) ?? {}), ...(field === "action" ? { action: value as PrDecisionAction } : { choice: value }) });
    paint();
  }

  function onInput(e: Event): void {
    const t = e.target as HTMLElement;
    if (t.dataset?.bfield) {
      const bpr = buildsPrOf(t);
      if (bpr) builds.onInput(t, bpr);
      return;
    }
    const field = t.dataset?.cfield;
    if (field !== "reply" && field !== "note") return;
    const key = draftRef(t);
    if (!key) return;
    drafts.set(key, { ...(drafts.get(key) ?? {}), [field]: (t as HTMLInputElement | HTMLTextAreaElement).value });
  }

  async function withButton(button: HTMLElement | null, run: () => Promise<unknown>): Promise<void> {
    if (button instanceof HTMLButtonElement) button.disabled = true;
    try {
      await run();
    } catch (e) {
      toast((e as Error).message, "err");
      paintedSig = "";
      void load();
    } finally {
      if (button instanceof HTMLButtonElement && button.isConnected) button.disabled = false;
    }
  }

  const post = (action: string, body: Record<string, unknown> = {}) => postJSON(`/api/jarvis/pr-comments/${action}`, { id: host.domainId, ...body });

  async function after(message?: string): Promise<void> {
    if (message) toast(message, "ok");
    paintedSig = "";
    await Promise.all([load(), host.refresh()]);
  }

  return { sync, shown, repaint: paint, escape };
}
