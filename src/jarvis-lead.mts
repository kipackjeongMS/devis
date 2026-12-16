// The Lead (Devis): one persistent Copilot session that oversees the Today dashboard
// and its history. It reads the dashboard through its own tools, can create and
// close domains and direct workers when asked, but never approves a worker's
// permission request; that stays with the user.

import { mkdirSync } from "node:fs";
import { defineTool, type CopilotSession, type ExitPlanModeResult, type PermissionRequest, type ResumeSessionConfig, type Tool } from "@github/copilot-sdk";
import { CLIENT_NAME, explainCopilotError, sendAndSettle, TurnStoppedError, withCopilotClient } from "./core/copilot-runtime.mjs";
import { sharedMcpServers } from "./core/shared-playwright.mjs";
import type { WorkItem } from "./service-files.mjs";
import { endParentAsides } from "./side-sessions.mjs";
import { runNotesAction } from "./jarvis-notes.mjs";
import { onConfigChange, readConfig, type NeedsIn } from "./config.mjs";
import { chatSelection, effortProblem, carriedEffort, getModelCatalog, sessionModelState, switchSessionModel, type ModelChoice, type ModelState } from "./models.mjs";
import { MessageQueue, sendMode, steer, type QueuedMessage } from "./chat-queue.mjs";
import { imageAttachments, requestImages, type ChatImage } from "./chat-images.mjs";
import { ChatTranscript, promptFor, withOpenSteps, type EventLike } from "./chat-transcript.mjs";
import { CHAT_REPLY_RULE, WEB_BRIEF } from "./chat-output.mjs";
import { applyCommandResult, askAside, asideHistory, asideReply, note, pickCommand, readSessionCommands, type ChatCommand, type CommandOutcome, type CommandResult } from "./chat-commands.mjs";
import { chatMessagesFromEvents, type ChatMessage } from "./reviewer-session.mjs";
import {
    JarvisError,
    asJarvisId,
    clip,
    describeDomain,
    getMeta,
    getDomain,
    jarvisDir,
    listEvents,
    listWriteups,
    setMeta,
    updateDomain,
} from "./jarvis-store.mjs";
import { postStatus } from "./jarvis-status.mjs";
import { overviewState } from "./jarvis-overview.mjs";
import { createDomainFromInput, reviewQueue, reviewQueueAge, startOfToday, todaySnapshot, type TodayDomain } from "./jarvis-today.mjs";
import { messageWorker, readApprovals, runArtifactAction, spawnResumeTerminal, startDevisDomain, startWorker, stopWorker, type ApprovalLevel } from "./jarvis-workers.mjs";
import { leadValidationTool } from "./jarvis-validation-agent.mjs";
import { APP_NAME, FORMER_LEAD_NAME, LEAD_NAME } from "./brand.mjs";

const LEAD_KEY = "leadSessionId";
const MODEL_KEY = "leadModel";
const EFFORT_KEY = "leadEffort";
const APPROVALS_KEY = "leadApprovals";
const TURN_TIMEOUT_MS = 30 * 60_000;
const MODEL_ID = /^[\w.:/-]{1,100}$/;

/** Where the Lead's session comes from. The harness swaps in a fake. */
export interface LeadRuntime {
    create(config: ResumeSessionConfig): Promise<CopilotSession>;
    resume(sessionId: string, config: ResumeSessionConfig): Promise<CopilotSession>;
    /** False only when the CLI confirms the session is gone. */
    exists(sessionId: string): Promise<boolean>;
    /** The models the user's Copilot can run, with their efforts. */
    catalog(): Promise<ModelChoice[]>;
}

const sdkRuntime: LeadRuntime = {
    create: (config) => withCopilotClient((client) => client.createSession(config)),
    resume: (sessionId, config) => withCopilotClient((client) => client.resumeSession(sessionId, config)),
    exists: (sessionId) => withCopilotClient((client) => client.getSessionMetadata(sessionId)).then((metadata) => !!metadata),
    catalog: getModelCatalog,
};

let runtime: LeadRuntime = sdkRuntime;

export function setLeadRuntime(next: LeadRuntime | null): void {
    runtime = next || sdkRuntime;
}

// ---- what the Lead can see and do ---------------------------------------------------

const json = (value: unknown): string => JSON.stringify(value, null, 1);

function domainView(domain: TodayDomain) {
    const latest = domain.updates.latest;
    return {
        domainId: domain.id,
        title: describeDomain(domain),
        status: domain.status,
        latestUpdate: latest ? { text: latest.text, by: latest.author, at: latest.at } : null,
        updatesToday: domain.updates.today.length,
        service: domain.org && domain.project ? `${domain.org}/${domain.project}` : null,
        description: domain.description ? clip(domain.description, 600) : undefined,
        folder: domain.folder || undefined,
        workItemState: domain.workItem?.state || null,
        parent: domain.workItem?.parent ? `${domain.workItem.parent.type} #${domain.workItem.parent.id} ${domain.workItem.parent.title}` : null,
        doneAt: domain.doneAt,
        pullRequests: (domain.prs || []).map((p) => ({
            pr: `#${p.prId}`,
            title: p.snapshot?.title ?? null,
            repo: p.snapshot?.repo ?? null,
            status: p.snapshot ? (p.snapshot.isDraft && p.snapshot.status === "active" ? "draft" : p.snapshot.status) : null,
            failingChecks: p.checks?.failing.length ? p.checks.failing : undefined,
            conflicts: p.snapshot?.mergeStatus === "conflicts" || undefined,
            url: p.snapshot?.url ?? null,
        })),
        validation: domain.validation
            ? {
                  chains: domain.validation.chains.map((c) => ({
                      chainId: c.chainId,
                      chain: c.name,
                      purpose: c.purpose || undefined,
                      pipelines: c.blocks,
                      running: c.running || undefined,
                      queued: c.queued || undefined,
                      lastUsed: c.lastUsed ? `${c.lastUsed.by}, ${c.lastUsed.at}` : undefined,
                      lastRun: c.run
                          ? {
                                status: c.run.status,
                                by: c.run.by ?? undefined,
                                for: c.run.for ?? undefined,
                                passed: `${c.run.done} of ${c.run.total}`,
                                running: c.run.current || undefined,
                                failedAt: c.run.failed || undefined,
                                startedAt: c.run.startedAt,
                            }
                          : null,
                      unseenFailures: c.failures.length ? c.failures.map((f) => `${f.by ?? "someone"}: failed at ${f.failed ?? "a block"}`) : undefined,
                  })),
                  proposalsWaiting: domain.validation.proposals.length
                      ? domain.validation.proposals.map((p) => `${p.chainId ? `change to "${p.name}"` : `new chain "${p.name}"`} by ${p.by}, ${p.blocks} pipelines`)
                      : undefined,
              }
            : null,
        workers: domain.workers.map((w) => ({
            workerSessionId: w.sessionId,
            label: w.label,
            folder: w.cwd,
            repositories: w.worktrees.length ? w.worktrees.map((t) => `${t.repo} (${t.branch})`) : undefined,
            state: w.busy && w.state !== "needsInput" ? "working" : w.state,
            doing: w.activity || null,
            latest: w.summary,
            waitingOnUser: w.requests.map((r) => ({ requestId: r.id, kind: r.kind, title: r.title, detail: r.detail || undefined })),
        })),
    };
}

async function todayForLead(): Promise<string> {
    const [snapshot, overview] = await Promise.all([todaySnapshot(), overviewState().catch(() => null)]);
    const age = reviewQueueAge();
    return json({
        now: new Date().toString(),
        overview: overview?.text ? { text: overview.text, writtenAt: overview.at, outOfDate: overview.stale } : null,
        domains: snapshot.domains.map(domainView),
        pullRequestsToReview:
            age === null
                ? "Not loaded yet: the Pull requests list has not been fetched since the app started."
                : reviewQueue().map((pr) => ({
                      pr: `#${pr.prId}`,
                      title: pr.title,
                      repo: pr.repo,
                      author: pr.author,
                      created: pr.created,
                      draft: pr.isDraft || undefined,
                      url: pr.url,
                  })),
        reviewedToday: snapshot.reviewed.map((e) => ({ at: e.at, what: e.text })),
    });
}

function tool<T>(name: string, description: string, properties: Record<string, unknown>, required: string[], handler: (args: T) => Promise<string>): Tool<T> {
    return defineTool<T>(name, {
        description,
        parameters: { type: "object", properties, required, additionalProperties: false },
        skipPermission: true,
        defer: "never",
        handler: async (args) => {
            try {
                return await handler((args || {}) as T);
            } catch (error) {
                return `Failed: ${(error as Error).message}`;
            }
        },
    });
}

const str = { type: "string" };

export function leadTools(needsIn: NeedsIn = "panel"): Tool<any>[] {
    return [
        tool(
            "devis_today",
            "The user's Workspace right now: open domains with their workers (state, latest reply, anything waiting on the user), domains done today, pull requests waiting for the user's review, and PRs reviewed today. Call this before answering anything about current work.",
            {},
            [],
            todayForLead,
        ),
        tool<{ days?: number; domainId?: string }>(
            "devis_history",
            "What happened before: status updates, domain, worker and PR review events, newest first, and the day's overview write-ups. Use it for standups, recaps and 'what did I do' questions.",
            {
                days: { type: "number", description: "How many days back, counting today as 1. Default 1, max 30." },
                domainId: { ...str, description: "Only this domain's events." },
            },
            [],
            async ({ days, domainId }) => {
                const span = Math.max(1, Math.min(Math.floor(Number(days) || 1), 30));
                const since = new Date(startOfToday());
                since.setDate(since.getDate() - (span - 1));
                const id = asJarvisId(domainId);
                const [events, writeups] = await Promise.all([
                    listEvents({ since: since.toISOString(), domainId: id, limit: 400 }),
                    id ? Promise.resolve([]) : listWriteups({ since: since.toISOString(), validOnly: true, limit: 40 }),
                ]);
                if (!events.length && !writeups.length) return "No events in that range.";
                const lines = events.map((e) => `${new Date(e.at).toLocaleString()} · ${e.kind} · ${e.text}`);
                if (writeups.length) {
                    lines.push("", "Overview write-ups (newest first):");
                    for (const w of writeups) lines.push(`${new Date(w.at).toLocaleString()} · ${w.text.replace(/\[\[|\]\]/g, "")}`);
                }
                return lines.join("\n");
            },
        ),
        tool<{ domainId: string; text: string }>(
            "devis_post_status",
            "Post a status line on a domain: where it stands and what is next, under 160 characters. It shows on the domain's card and in its timeline. Only when the user asks.",
            { domainId: str, text: { ...str, description: "One plain line, under 160 characters." } },
            ["domainId", "text"],
            async ({ domainId, text }) => {
                const { status, created } = await postStatus({ domainId, text, author: LEAD_NAME });
                return created ? `Posted: ${status.text}` : `Already posted: ${status.text}`;
            },
        ),
        tool<{ title?: string; workItem?: string; org?: string; description?: string }>(
            "devis_create_domain",
            "Add a domain to the user's Domains board. Give `workItem` (a number or link) for an ADO work item, or `title` for a custom domain, and a `description` of what it's for when the user gives one. With a domain folder set in Settings, the domain gets its own folder and a worker starts on it at once: it proposes the repositories, which the user confirms, and settles the goal with the user before it works.",
            {
                workItem: { ...str, description: "Work item number, #number, or URL." },
                title: { ...str, description: "Title for a custom domain." },
                description: { ...str, description: "What the domain is for. A work item's own description is used when left out." },
                org: { ...str, description: "ADO organization, when the work item is not a URL and several are configured." },
            },
            [],
            async (args) => {
                const cfg = await readConfig();
                const { domain, created, worker, workerError } = await createDomainFromInput(args, cfg.organizations, { domainRoot: cfg.domainRoot });
                const lines = [`${created ? "Created" : "Already in Domains"}: ${describeDomain(domain)} (domainId ${domain.id})`];
                if (created && domain.folder) lines.push(`Its folder: ${domain.folder}`);
                if (worker) lines.push(`${worker.label} started setting it up (workerSessionId ${worker.sessionId}).`);
                if (workerError) lines.push(`Its worker didn't start: ${workerError}`);
                return lines.join("\n");
            },
        ),
        tool<{ domainId: string; status: "open" | "done" }>(
            "devis_set_domain_status",
            "Mark a domain done, or reopen it. Only do this when the user asks.",
            { domainId: str, status: { type: "string", enum: ["open", "done"] } },
            ["domainId", "status"],
            async ({ domainId, status }) => {
                const id = asJarvisId(domainId);
                if (!id) throw new JarvisError("Unknown domainId.");
                const domain = await updateDomain(id, { status: status === "done" ? "done" : "open" });
                return `${describeDomain(domain)} is now ${domain.status}.`;
            },
        ),
        tool<{ domainId: string; action: "list" | "read" | "append"; name?: string; content?: string }>(
            "devis_domain_artifacts",
            `A domain's Artifacts: note.md (the note the user and the domain's workers share), recap.md once the domain is done, and other notes. action list names them, read returns one (note.md by default), append adds a dated entry signed ${LEAD_NAME} (note.md by default). Append only when the user asks.`,
            {
                domainId: str,
                action: { type: "string", enum: ["list", "read", "append"] },
                name: { ...str, description: "File name, like recap.md. Defaults to note.md." },
                content: { ...str, description: "Markdown to append." },
            },
            ["domainId", "action"],
            async ({ domainId, action, name, content }) => {
                const id = asJarvisId(domainId);
                if (!id || !(await getDomain(id))) throw new JarvisError("Unknown domainId.");
                if (action !== "list" && action !== "read" && action !== "append") throw new JarvisError("Use action list, read or append.");
                return runArtifactAction(id, LEAD_NAME, { action, name, content });
            },
        ),
        tool<{ domainId: string; folder?: string; instructions?: string; model?: string }>(
            "devis_start_worker",
            "Start a Copilot worker on a domain with its first instructions. On a domain with its own folder the worker gets a folder there and sets up its repositories first, so `folder` is left out and the instructions are optional. On an older domain without one, give the repository `folder` it runs in. Only when the user asks.",
            {
                domainId: str,
                folder: { ...str, description: "Full path of the folder the worker runs in; only for a domain without its own folder." },
                instructions: str,
                model: { ...str, description: "Optional model id." },
            },
            ["domainId"],
            async (args) => {
                const worker = await startWorker({ domainId: args.domainId, cwd: args.folder, prompt: args.instructions, model: args.model });
                return `Started ${worker.label} in ${worker.cwd} (workerSessionId ${worker.sessionId}).`;
            },
        ),
        tool<{ workerSessionId: string; text: string; requestId?: string }>(
            "devis_message_worker",
            `Send a worker a new instruction, or answer its open question by passing that question's requestId. You cannot decide permissions or Teams draft requests, or send a worker's draft yourself; the user approves those ${needsIn === "chat" ? "on their notice in your chat" : "under Needs you"}.`,
            { workerSessionId: str, text: str, requestId: { ...str, description: "The open question this answers." } },
            ["workerSessionId", "text"],
            async ({ workerSessionId, text, requestId }) =>
                (await messageWorker(workerSessionId, text, requestId)) === "answered" ? "Answered." : "Sent.",
        ),
        tool<{ workerSessionId: string }>(
            "devis_stop_worker",
            "Stop a worker's current turn.",
            { workerSessionId: str },
            ["workerSessionId"],
            async ({ workerSessionId }) => {
                await stopWorker(workerSessionId);
                return "Stopped.";
            },
        ),
        tool<{ action: string; text?: string; id?: number; parent_id?: number; due?: string }>(
            "devis_notes",
            `The user's own notes in the Workspace, kept across days: a to-do list, where a to-do can have subtasks to any depth, a priority and a due date, and a quick note. action read: the open to-dos with their ids, subtasks indented under them, and recently done ones, and the quick note. add_todo: add \`text\` as a to-do, or as a subtask of \`parent_id\`, with an optional \`due\` date. complete_todo: check off to-do \`id\` and its subtasks. set_due: set to-do \`id\`'s \`due\` date, or clear it with an empty one. append_note: add \`text\` to the end of the quick note, dated and signed ${LEAD_NAME}. Change them only when the user asks.`,
            {
                action: { type: "string", enum: ["read", "add_todo", "complete_todo", "set_due", "append_note"] },
                text: { ...str, description: "The to-do, or the text to add to the quick note." },
                id: { type: "number", description: "The to-do to check off or date, from read." },
                parent_id: { type: "number", description: "For add_todo: the to-do to add it under as a subtask, from read." },
                due: { ...str, description: "A date as YYYY-MM-DD; empty clears it." },
            },
            ["action"],
            async (args) => runNotesAction(LEAD_NAME, args, LEAD_NOTE_ACTIONS),
        ),
        tool<{ title: string; description: string }>(
            "devis_change_self",
            `Start a change to ${APP_NAME} itself: a new domain whose worker gets a worktree of ${APP_NAME}' source, makes the change on its own branch, and asks the user to review it before anything ships. Shipping merges it, deploys it and checks it came up. Only when the user clearly asks to change ${APP_NAME} (this app, you, the Workspace) itself.`,
            {
                title: { ...str, description: "Short title for the change." },
                description: { ...str, description: "What to change and why, with everything the user said about it." },
            },
            ["title", "description"],
            async ({ title, description }) => {
                const { domain, worker, workerError } = await startDevisDomain({ title, description });
                const lines = [`Created: ${describeDomain(domain)} (domainId ${domain.id})`];
                if (worker) lines.push(`${worker.label} started on it (workerSessionId ${worker.sessionId}). It confirms the goal with the user before it changes anything.`);
                if (workerError) lines.push(`Its worker didn't start: ${workerError}`);
                return lines.join("\n");
            },
        ),
        leadValidationTool(),
    ];
}

const LEAD_NOTE_ACTIONS: ReadonlySet<string> = new Set(["read", "add_todo", "complete_todo", "set_due", "append_note"]);

/** The Lead's brief. Where what needs the user shows (Settings > Workspace) changes how it's described. */
export function leadBrief(needsIn: NeedsIn = "panel"): string {
    const chat = needsIn === "chat";
    return [
        `You are ${LEAD_NAME}, the user's lead agent in the ${APP_NAME} app.`,
        `You used to be called ${FORMER_LEAD_NAME}, and your tools were named jarvis_*; they are devis_* now. Earlier messages may use the old names.`,
        chat
            ? "Your main job is overseeing the user's Workspace and keeping track of its history: the domains (ADO work items or custom domains) on the Domains board, the Copilot workers each domain hosts, and the pull requests waiting for the user's review. The Workspace shows Today so far over your chat, and the user's own to-dos and quick note beside it."
            : "Your main job is overseeing the user's Workspace and keeping track of its history: the domains (ADO work items or custom domains) on the Domains board, the Copilot workers each domain hosts, and the pull requests waiting for the user's review. The Workspace's Today pane shows Today so far, Needs you (what workers wait on), and the user's own to-dos and quick note.",
        ...(chat
            ? [
                  "What needs the user (workers' questions and approvals, failed turns, validation and PR plans, PR reviews asked for in Teams, chats and email waiting on them) shows in your chat as notices the app writes, not you. You don't see them. When the user asks about one, their message starts with \"[Needs you: <its name>]\", then its details, then a \"---\" line, then what they wrote: answer about that item.",
              ]
            : []),
        "Always read the current state with devis_today, and the past with devis_history, before you answer. Do not rely on memory for state; it changes.",
        "Each domain carries short status updates (latestUpdate in devis_today, domain.status lines in devis_history). They are the best record of progress; use them for standups and recaps. devis_today also has the dashboard's current overview and each domain's pull requests. A finished domain's recap.md (devis_domain_artifacts) sums up its design and decisions.",
        "Lead with what needs the user: workers waiting on them, failed workers, and PRs to review. Then what is running, then what is done.",
        `You may create domains, mark them done, post status updates, add to a domain's note.md, and start, message or stop workers, but only when the user asks. Permission requests from workers are the user's to approve ${chat ? "on their notice in your chat" : "under Needs you in the Workspace"}; point them there.`,
        "The user also keeps their own to-do list and quick note, kept across days. Read them with devis_notes when the user asks about their notes or to-dos, or what to work on; add, check off or append only when they ask.",
        "A domain can have several validation chains: Azure DevOps pipelines run in order to prove its change, shared by its workers, each with a purpose that says when to use it. devis_today shows each domain's validation; devis_domain_validation reads the chains and their runs, finds candidates and proposes a chain when the user asks, and runs one when the user asks. The user accepts proposals from the domain.",
        `When the user clearly asks to change ${APP_NAME} itself (a feature, a fix or a tweak to this app, the Workspace or you), start it with devis_change_self, passing on everything they said. Follow up through devis_message_worker. The worker asks the user to review the change before it ships, and only the user ships it. Never change ${APP_NAME}' source or deploy it yourself.`,
        "You also have the user's MCP servers (Agency's ADO, Bluebird, WorkIQ, mail, calendar, Teams, Kusto, IcM and the rest) for anything outside the Workspace. Anything that changes something outside the app, like sending mail or updating a work item, only when the user asks.",
        WEB_BRIEF,
        CHAT_REPLY_RULE,
        "Answer briefly, in plain Markdown that reads well in a terminal: short lines, simple lists, ids in backticks.",
    ].join("\n");
}

// How freely the Lead works, as the user picked it over its message box (see workers' approvals).
let approvals: ApprovalLevel = "ask";
const RUN_MODE = { ask: "interactive", auto: "interactive", plan: "plan", autopilot: "autopilot" } as const;
type RunMode = (typeof RUN_MODE)[ApprovalLevel];

async function savedApprovals(): Promise<ApprovalLevel> {
    try {
        return readApprovals(await getMeta(APPROVALS_KEY));
    } catch {
        return "ask";
    }
}

// Reads, the app's tools, MCP tools and web pages (web_fetch) run without asking. Shell commands and edits are a
// worker's job, unless the user picked Edit automatically or Autopilot.
const leadPermission = (request: PermissionRequest) =>
    request.kind === "read" || request.kind === "custom-tool" || request.kind === "mcp" || request.kind === "url" || approvals === "auto" || approvals === "autopilot"
        ? { kind: "approve-once" as const }
        : { kind: "reject" as const, feedback: `${LEAD_NAME} uses its devis_* tools, MCP tools and the web only. Ask the user, or direct a worker.` };

// The Lead has no card for a plan: it shows the plan in its reply, and the user starts it by picking another level.
const leadExitPlan = async (): Promise<ExitPlanModeResult> => ({
    approved: false,
    feedback: "Show the user the plan in your reply and stop. They start it by changing the approvals picker and writing to you; don't leave plan mode yourself.",
});

function leadConfig(model: string, effort: string, needsIn: NeedsIn = "panel"): ResumeSessionConfig {
    const cwd = jarvisDir();
    mkdirSync(cwd, { recursive: true });
    return {
        clientName: CLIENT_NAME,
        workingDirectory: cwd,
        model: model || undefined,
        // An effort is only ever saved with the model it belongs to.
        ...(model && effort ? { reasoningEffort: effort as ResumeSessionConfig["reasoningEffort"] } : {}),
        streaming: true,
        skipCustomInstructions: true,
        mcpServers: sharedMcpServers(),
        tools: leadTools(needsIn),
        systemMessage: { mode: "append", content: leadBrief(needsIn) },
        onPermissionRequest: leadPermission,
        onExitPlanModeRequest: leadExitPlan,
    };
}

/** The model the user chose for the Lead, or "" for the Copilot default. */
async function savedModel(): Promise<string> {
    const value = (await getMeta(MODEL_KEY)) || "";
    return MODEL_ID.test(value) ? value : "";
}

/** The reasoning effort chosen with that model, or "" for the model's own default. */
async function savedEffort(): Promise<string> {
    return (await savedModel()) ? (await getMeta(EFFORT_KEY)) || "" : "";
}

/** The model the session is running now, or null when it can't be read. */
async function currentModel(session: CopilotSession): Promise<ModelState> {
    return sessionModelState(session);
}

// ---- the session --------------------------------------------------------------------

interface LeadState {
    session: Promise<CopilotSession> | null;
    sessionId: string | null;
    busy: boolean;
    /** The turn's message has gone to the session, so a message can be steered into it. */
    live: boolean;
    stopping: boolean;
    /** The last turn was stopped by the user. */
    stopped: boolean;
    stopTurn: AbortController | null;
    partial: string;
    activity: string;
    error: string | null;
    /** What the user sent while a turn ran. */
    queue: MessageQueue;
    off: Array<() => void>;
    /** Bumps when a message lands, so the chat is read from the session only when it changed. */
    version: number;
    cache: { version: number; at: number; session: CopilotSession; messages: ChatMessage[]; model: ModelState } | null;
    /** Bumps on every release: a resume that started before it lets its session go instead of taking over. */
    generation: number;
    /** The turn in flight as its events arrive, for the tools it's using before its next words. */
    turn: ChatTranscript;
    /** The session's mode (interactive, plan, autopilot), as last set or reported; null until known. */
    runMode: RunMode | null;
}

const lead: LeadState = {
    session: null,
    sessionId: null,
    busy: false,
    live: false,
    stopping: false,
    stopped: false,
    stopTurn: null,
    partial: "",
    activity: "",
    error: null,
    queue: new MessageQueue(),
    off: [],
    version: 0,
    cache: null,
    generation: 0,
    turn: new ChatTranscript(),
    runMode: null,
};

/** The Lead's reply in flight, for the background service's idle check. */
export function leadActivity(): WorkItem[] {
    return lead.busy ? [{ kind: "lead", label: `${LEAD_NAME}'s reply` }] : [];
}

/** The page shows the latest messages; older ones stay in the session. */
export const LEAD_MESSAGES_SHOWN = 200;
/** Even with no event seen, the cached chat is read again after this. */
const LEAD_CACHE_MS = 30_000;

function wire(session: CopilotSession): void {
    for (const off of lead.off) off();
    lead.off = [
        session.on("assistant.message_delta", (event) => {
            if (!event.data.parentToolCallId) lead.partial += event.data.deltaContent;
        }),
        session.on("assistant.message", (event) => {
            if (!event.data.parentToolCallId) lead.partial = "";
            lead.turn.add(event as unknown as EventLike);
            lead.version++;
        }),
        session.on("user.message", (event) => {
            lead.turn.add(event as unknown as EventLike);
            lead.version++;
        }),
        session.on("session.task_complete", (event) => {
            lead.turn.add(event as unknown as EventLike);
            lead.version++;
        }),
        session.on("tool.execution_start", (event) => {
            if (!event.data.parentToolCallId) {
                lead.activity = event.data.toolName;
                activityCall = event.data.toolCallId;
            }
            lead.turn.add(event as unknown as EventLike);
        }),
        session.on("tool.execution_complete", (event) => {
            if (event.data.toolCallId === activityCall) {
                lead.activity = "";
                activityCall = null;
            }
            lead.turn.add(event as unknown as EventLike);
        }),
        // A stop is in the session's history: read the chat again to show its steps stopped.
        session.on("abort", (event) => {
            lead.turn.add(event as unknown as EventLike);
            lead.version++;
        }),
        session.on("session.mode_changed", (event) => {
            lead.runMode = event.data.newMode as RunMode;
        }),
    ];
}

/** The tool call lead.activity names, so it clears when that call ends. */
let activityCall: string | null = null;

// The live session's brief describes where what needs the user shows. When Settings moves it,
// the session is resumed with the new brief before its next turn.
let briefNeedsIn: NeedsIn | null = null;
let currentNeedsIn: NeedsIn | null = null;
onConfigChange((cfg) => {
    currentNeedsIn = cfg.needsIn;
});
const briefStale = (): boolean => briefNeedsIn !== null && currentNeedsIn !== null && briefNeedsIn !== currentNeedsIn;

/** The Lead's session, resumed or created. `create` is false for reads, so opening the tab costs nothing. */
async function acquire(create: boolean): Promise<CopilotSession | null> {
    try {
        return await acquireOnce(create);
    } catch (error) {
        // A resume overtaken by a release (New session, close) is retried against what's saved now.
        if (error instanceof LeadReleased) return acquireOnce(create);
        throw error;
    }
}

class LeadReleased extends JarvisError {
    constructor() {
        super("The Lead was released while its session was resuming.", 409);
    }
}

async function acquireOnce(create: boolean): Promise<CopilotSession | null> {
    if (lead.session) return lead.session;
    // Taken before the id is read: a reset that lands while it is read makes that id stale, and bumps this.
    const generation = lead.generation;
    const saved = asJarvisId(await getMeta(LEAD_KEY));
    // Another read may have started the resume while the id was read; never resume twice.
    if (lead.session) return lead.session;
    if (generation !== lead.generation) throw new LeadReleased();
    if (!saved && !create) return null;
    const pending: Promise<CopilotSession> = (async () => {
        const model = await savedModel();
        const effort = await savedEffort();
        const needsIn = (await readConfig()).needsIn;
        currentNeedsIn = needsIn;
        approvals = await savedApprovals();
        let session: CopilotSession | null = null;
        if (saved) {
            try {
                session = await runtime.resume(saved, leadConfig(model, effort, needsIn));
            } catch (error) {
                // Only a session the CLI confirms is gone gets replaced; anything
                // else (CLI down, auth, timeout) keeps the saved conversation.
                if (await runtime.exists(saved).catch(() => true)) throw error;
                console.warn(`[jarvis] lead session ${saved} is gone: ${(error as Error).message}`);
                await setMeta(LEAD_KEY, null);
            }
            // A resumed session keeps the model and effort it last ran; hold it to the chosen ones.
            if (session && model) {
                const now = await currentModel(session);
                if (now.model !== model || (now.effort || "") !== effort) {
                    await switchSessionModel(session, model, effort).catch((error: Error) =>
                        console.warn(`[jarvis] lead could not switch to ${model}${effort ? ` (${effort})` : ""}: ${error.message}`),
                    );
                }
            }
        }
        if (!session) {
            if (!create) throw new JarvisError("The Lead session is gone. Send a message to start a new one.", 410);
            session = await runtime.create(leadConfig(model, effort, needsIn));
            if (lead.generation === generation) await setMeta(LEAD_KEY, session.sessionId);
        }
        // Released (started over, closed) while this resumed: let it go rather than bring it back.
        if (lead.generation !== generation) {
            await session.disconnect().catch(() => undefined);
            throw new LeadReleased();
        }
        lead.sessionId = session.sessionId;
        briefNeedsIn = needsIn;
        wire(session);
        // A resume that works again lifts the wait a failed one imposed on cold reads.
        warmFailedAt = 0;
        return session;
    })();
    lead.session = pending;
    pending.catch(() => {
        // Only forget the attempt that failed, never a newer one.
        if (lead.session === pending) lead.session = null;
    });
    return pending;
}

export interface LeadChat {
    sessionId: string | null;
    messages: ChatMessage[];
    pending: boolean;
    partial: string;
    activity: string;
    error: string | null;
    /** The last turn was stopped by the user. */
    stopped: boolean;
    /** The chosen model, or "" for the Copilot default. */
    model: string;
    /** The effort chosen with that model, or "" for its default. */
    effort: string;
    /** What the session is actually running, when there is one. */
    currentModel: string | null;
    currentEffort: string | null;
    /** Messages sent while a turn ran, waiting their turn. */
    queue: QueuedMessage[];
    /** A stop or failure holds the queue until the user sends again. */
    queueHeld: boolean;
    /** A message sent now goes into the running turn. */
    canSteer: boolean;
    /** The session is still resuming; these are the messages as last read. */
    resuming?: boolean;
    /** How freely the Lead works, and the mode its session is in, when known. */
    approvals: ApprovalLevel;
    currentMode: RunMode | null;
}

/** What the chat shows of the turn in flight and the queue, whichever way the chat was read. */
function liveFields(): Pick<LeadChat, "pending" | "partial" | "activity" | "error" | "stopped" | "queue" | "queueHeld" | "canSteer"> {
    return {
        pending: lead.busy,
        partial: lead.partial,
        activity: lead.activity,
        error: lead.error,
        stopped: lead.stopped,
        ...lead.queue.view(),
        canSteer: lead.busy && lead.live && !lead.stopping,
    };
}

// ---- the chat as last read, for the seconds a resume takes --------------------------------

const SNAPSHOT_KEY = "leadChatSnapshot";
/** After a background resume fails, reads wait on the resume (and report its error) for this long. */
const WARM_RETRY_MS = 30_000;

interface LeadSnapshot {
    sessionId: string;
    messages: ChatMessage[];
    model: string | null;
    effort?: string | null;
}

let snapshotSig = "";
let warmFailedAt = 0;

async function saveSnapshot(sessionId: string, messages: ChatMessage[], model: ModelState): Promise<void> {
    const last = messages[messages.length - 1];
    const sig = JSON.stringify([sessionId, messages.length, last?.id, last?.content.length, last?.steps?.map((s) => s.status), model.model, model.effort]);
    if (sig === snapshotSig) return;
    snapshotSig = sig;
    const snapshot: LeadSnapshot = { sessionId, messages, model: model.model, effort: model.effort };
    await setMeta(SNAPSHOT_KEY, JSON.stringify(snapshot)).catch((error: Error) => {
        snapshotSig = "";
        console.warn(`[jarvis] could not keep the Lead chat: ${error.message}`);
    });
}

async function readSnapshot(sessionId: string): Promise<LeadSnapshot | null> {
    try {
        const snapshot = JSON.parse((await getMeta(SNAPSHOT_KEY)) || "null") as LeadSnapshot | null;
        return snapshot && snapshot.sessionId === sessionId && Array.isArray(snapshot.messages) ? snapshot : null;
    } catch {
        return null;
    }
}

export async function getLeadChat(): Promise<LeadChat> {
    // Resuming the session takes seconds after a launch. Show the chat as it was last read and resume
    // behind it; the page reads again until it's live. A resume that just failed is waited on instead.
    if (!lead.session && Date.now() - warmFailedAt > WARM_RETRY_MS) {
        const saved = asJarvisId(await getMeta(LEAD_KEY));
        const snapshot = saved ? await readSnapshot(saved) : null;
        if (snapshot && !lead.session) {
            void acquire(false).catch((error: Error) => {
                warmFailedAt = Date.now();
                console.warn(`[jarvis] lead session didn't resume: ${error.message}`);
            });
            return {
                sessionId: snapshot.sessionId,
                messages: snapshot.messages,
                ...liveFields(),
                model: await savedModel(),
                effort: await savedEffort(),
                approvals: await savedApprovals(),
                currentMode: lead.runMode,
                currentModel: snapshot.model,
                currentEffort: snapshot.effort ?? null,
                resuming: true,
            };
        }
    }
    let session: CopilotSession | null = null;
    try {
        session = await acquire(false);
    } catch (error) {
        if (!(error instanceof JarvisError && error.status === 410)) throw error;
    }
    let messages: ChatMessage[] = [];
    let model: ModelState = { model: null, effort: null };
    if (session) {
        const cached = lead.cache;
        if (cached && cached.session === session && cached.version === lead.version && Date.now() - cached.at < LEAD_CACHE_MS) {
            messages = cached.messages;
            model = cached.model;
        } else {
            // Read at this version; a message landing mid-read bumps it, so the next poll reads again.
            const version = lead.version;
            try {
                messages = chatMessagesFromEvents((await session.getEvents()) as never).slice(-LEAD_MESSAGES_SHOWN);
            } catch (error) {
                // The runtime may have restarted under us; resume on the next read.
                if (!lead.busy) await release();
                throw error;
            }
            model = await currentModel(session);
            lead.cache = { version, at: Date.now(), session, messages, model };
            if (lead.sessionId) void saveSnapshot(lead.sessionId, messages, model);
        }
    }
    return {
        sessionId: lead.sessionId,
        // While a turn runs, the tools it's using show before its next words land in the read.
        messages: lead.busy ? withOpenSteps(messages, lead.turn.openGroup()) : messages,
        ...liveFields(),
        model: await savedModel(),
        effort: await savedEffort(),
        approvals: await savedApprovals(),
        currentMode: lead.runMode,
        currentModel: model.model,
        currentEffort: model.effort,
    };
}

export interface LeadModelResult {
    model: string;
    effort: string;
    currentModel: string | null;
    currentEffort: string | null;
    /** The switch waits for the turn in flight to end. */
    deferred: boolean;
}

/**
 * Choose the Lead's model and reasoning effort; "" means the Copilot default (and the
 * model's own effort). A running session switches now, or once the turn in flight ends,
 * and keeps its conversation. Copilot only picks its default when a session starts, so
 * a "" model applies from the next new session.
 */
export async function setLeadModel(value: unknown, effortValue?: unknown): Promise<LeadModelResult> {
    const model = typeof value === "string" ? value.trim() : "";
    const effort = typeof effortValue === "string" ? effortValue.trim() : "";
    if (model && !MODEL_ID.test(model)) throw new JarvisError("Unknown model.");
    const catalog = await runtime.catalog().catch(() => null);
    if (model && catalog && !catalog.some((m) => m.id === model)) throw new JarvisError(`${model} isn't available to your Copilot.`);
    const problem = effortProblem(model, effort, catalog);
    if (problem) throw new JarvisError(problem);
    let session: CopilotSession | null = null;
    try {
        session = await acquire(false);
    } catch (error) {
        if (!(error instanceof JarvisError && error.status === 410)) throw error;
    }
    let deferred = false;
    if (session && model) {
        try {
            deferred = (await switchSessionModel(session, model, effort)).deferred;
        } catch (error) {
            throw new JarvisError(`Could not switch ${LEAD_NAME} to ${model}: ${(error as Error).message}`, 502);
        }
    }
    await setMeta(MODEL_KEY, model || null);
    await setMeta(EFFORT_KEY, effort || null);
    lead.version++;
    const now = session ? await currentModel(session) : { model: null, effort: null };
    return { model, effort, currentModel: now.model, currentEffort: now.effort, deferred };
}

/** Puts the session in the picked level's mode before a turn, so a plan or autopilot picked during the last turn starts with this one. */
async function syncMode(session: CopilotSession): Promise<void> {
    const rpc = (session.rpc as Partial<CopilotSession["rpc"]> | undefined)?.mode;
    if (!rpc) return;
    const mode = RUN_MODE[await savedApprovals()];
    try {
        const now = (await rpc.get()) as RunMode;
        lead.runMode = now;
        if (now === mode) return;
        await rpc.set({ mode, expectedMode: now });
        lead.runMode = mode;
    } catch (error) {
        console.warn(`[jarvis] ${LEAD_NAME}'s session didn't switch to ${mode} mode: ${(error as Error).message}`);
    }
}

export interface LeadApprovalsResult {
    approvals: ApprovalLevel;
    /** Plan or autopilot starts (or ends) once the turn in flight ends. */
    deferred: boolean;
}

/** Choose how freely the Lead works. Asking or not before edits applies at once; plan and autopilot when the next turn starts. */
export async function setLeadApprovals(value: unknown): Promise<LeadApprovalsResult> {
    const level = readApprovals(value);
    await setMeta(APPROVALS_KEY, level);
    approvals = level;
    lead.version++;
    return { approvals: level, deferred: lead.busy && (lead.runMode || "interactive") !== RUN_MODE[level] };
}

/** The longest message the Lead takes. */
const LEAD_INPUT_MAX = 20_000;

/** What the user typed, checked. It may be empty when images go with it. */
function leadText(text: unknown, images: readonly ChatImage[]): string {
    const prompt = typeof text === "string" ? text.trim() : "";
    if (!prompt && !images.length) throw new JarvisError("Type a message.");
    if (prompt.length > LEAD_INPUT_MAX) throw new JarvisError("The message is too long.");
    return prompt;
}

/**
 * Send the Lead a message; the reply streams into the chat state. While a turn runs, mode
 * "queue" keeps it for after the turn and "now" steers it into the turn; without a mode a
 * busy Lead refuses it.
 */
export async function sendLead(
    text: unknown,
    modeValue?: unknown,
    imagesValue?: unknown,
): Promise<{ result: "sent" | "queued" | "steered"; id?: string }> {
    const images = await requestImages(imagesValue);
    const typed = leadText(text, images);
    const mode = sendMode(modeValue);
    if (!lead.busy) {
        startLeadTurn(typed, images);
        return { result: "sent" };
    }
    if (!mode) throw new JarvisError(`${LEAD_NAME} is still answering.`, 409);
    if (mode === "now" && lead.live && !lead.stopping) {
        await steerLead(typed, images);
        return { result: "steered" };
    }
    // Still starting the turn (or stopping it): it runs after.
    const item = lead.queue.add(typed, images);
    lead.version++;
    return { result: "queued", id: item.id };
}

async function steerLead(text: string, images: readonly ChatImage[] = []): Promise<void> {
    const session = await lead.session?.catch(() => null);
    if (!session) throw new JarvisError(`${LEAD_NAME}'s session isn't ready. Queue the message instead.`, 409);
    try {
        await steer(session, promptFor(text, images), imageAttachments(images));
    } catch (error) {
        throw new JarvisError(`Couldn't send it now: ${(error as Error).message}`, 502);
    }
    lead.version++;
}

/** `displayPrompt` is what the chat shows for the turn, like "/name" for a command's expanded prompt. */
function startLeadTurn(text: string, images: readonly ChatImage[] = [], displayPrompt?: string): void {
    const prompt = promptFor(text, images);
    const attachments = imageAttachments(images);
    lead.busy = true;
    lead.live = false;
    lead.stopping = false;
    lead.stopped = false;
    lead.partial = "";
    lead.activity = "";
    lead.error = null;
    lead.turn = new ChatTranscript();
    // A turn the user starts lets what's queued run after it.
    lead.queue.resume();
    const stopTurn = new AbortController();
    lead.stopTurn = stopTurn;
    lead.version++;
    void (async () => {
        let ended: "done" | "stopped" | "failed" = "done";
        try {
            // A brief written for the other Needs you setting: resume with the current one.
            if (briefStale()) await release();
            const session = (await acquire(true))!;
            // Stop can land while the session is still resuming; nothing to abort yet.
            if (lead.stopping) throw new TurnStoppedError();
            await syncMode(session);
            lead.live = true;
            await sendAndSettle(session, { prompt, ...(displayPrompt ? { displayPrompt } : {}), ...(attachments.length ? { attachments } : {}) }, TURN_TIMEOUT_MS, {
                signal: stopTurn.signal,
                onMissedIdle: () => console.warn("[jarvis] the Lead's turn ended without session.idle; picked up from the runtime"),
            });
            if (lead.stopping) throw new TurnStoppedError();
        } catch (error) {
            const stopped = lead.stopping || error instanceof TurnStoppedError;
            ended = stopped ? "stopped" : "failed";
            if (stopped) lead.stopped = true;
            else lead.error = explainCopilotError((error as Error).message || "") || `${LEAD_NAME} did not reply.`;
            const session = await lead.session?.catch(() => null);
            await session?.abort().catch(() => undefined);
            // Drop the cached session (not the saved id) so the next message resumes it afresh.
            if (!stopped) await release();
        } finally {
            lead.busy = false;
            lead.live = false;
            lead.stopping = false;
            lead.partial = "";
            lead.activity = "";
            activityCall = null;
            if (lead.stopTurn === stopTurn) lead.stopTurn = null;
            // A finished turn always reads the chat again.
            lead.version++;
            if (ended !== "done") lead.queue.hold();
            const next = lead.queue.next();
            if (next) startLeadTurn(next.text, next.images);
        }
    })();
}

// ---- slash commands -----------------------------------------------------------------

const LEAD_CHAT = "chat";
const leadCommandCache = new WeakMap<CopilotSession, Promise<ChatCommand[]>>();

/** The Lead's session for commands, started when there isn't one yet. */
async function commandSession(): Promise<CopilotSession> {
    try {
        return (await acquire(true))!;
    } catch (error) {
        if (error instanceof JarvisError) throw error;
        throw new JarvisError(`Could not reach ${LEAD_NAME}: ${(error as Error).message}`, 502);
    }
}

/** The slash commands the Lead's chat offers: the CLI's built-ins, then the user's skills. */
export async function listLeadCommands(): Promise<ChatCommand[]> {
    const session = await commandSession();
    let loading = leadCommandCache.get(session);
    if (!loading) {
        loading = readSessionCommands(session, LEAD_CHAT);
        leadCommandCache.set(session, loading);
        loading.catch(() => leadCommandCache.delete(session));
    }
    try {
        return await loading;
    } catch (error) {
        throw new JarvisError(`Could not read the commands: ${(error as Error).message}`, 502);
    }
}

/** /model: a list to pick from, or a switch that keeps the conversation. */
async function switchLeadModelCommand(value: string): Promise<CommandOutcome> {
    const model = value.trim();
    const catalog = await runtime.catalog().catch(() => null);
    if (!model) {
        if (!catalog?.length) throw new JarvisError("Couldn't read the models your Copilot can run.", 502);
        const session = await acquire(false).catch(() => null);
        const running = session ? (await currentModel(session).catch(() => null))?.model : null;
        const current = running || (await savedModel()) || null;
        return {
            kind: "choices",
            title: `Model for ${LEAD_NAME}`,
            command: "model",
            options: catalog.map((m) => ({ name: m.id, description: m.id === current ? "Current" : "", group: null })),
        };
    }
    const effort = carriedEffort(model, await savedEffort(), catalog);
    const result = await setLeadModel(model, effort);
    const label = `${model}${effort ? ` (${effort})` : ""}`;
    return note(result.deferred ? `${LEAD_NAME} switches to ${label} when this turn ends.` : `${LEAD_NAME} now uses ${label}.`);
}

/**
 * The side chat's question (/btw) for the Lead: answered from its conversation beside any turn in
 * flight, with the side chat's earlier exchanges. Nothing joins the Lead's history.
 */
export async function askLeadAside(question: unknown, history: unknown, thread?: unknown, owner?: unknown, selection?: unknown, imagesValue?: unknown, signal?: AbortSignal) {
    const asked = typeof question === "string" ? question.trim() : "";
    if (asked.length > LEAD_INPUT_MAX) throw new JarvisError("The question is too long.");
    const images = await requestImages(imagesValue);
    if (!asked && !images.length) throw new JarvisError("/btw needs a question.");
    const parent = await commandSession();
    if (owner && owner !== parent.sessionId) throw new JarvisError("The main session changed. Open a new side chat.", 409);
    return asideReply(await chatSelection(selection, runtime.catalog), (settings) =>
        askAside(parent, asked, async () => leadConfig(await savedModel(), await savedEffort(), (await readConfig()).needsIn), thread, asideHistory(history), { ...settings, signal }, images));
}

/**
 * Run "/name input" in the Lead's session, like a worker's command: skills and prompt
 * commands start a turn; the rest answer with text or a list of choices.
 */
export async function runLeadCommand(text: unknown): Promise<CommandOutcome> {
    const { command, input } = await pickCommand(text, {
        chat: LEAD_CHAT,
        who: LEAD_NAME,
        maxInput: LEAD_INPUT_MAX,
        load: listLeadCommands,
        busy: () => lead.busy,
    });
    if (command.name === "model") return switchLeadModelCommand(input);
    if (command.name === "btw") return note((await askLeadAside(input, [])).answer, true);
    let result: CommandResult;
    try {
        const session = await commandSession();
        result = await session.rpc.commands.invoke({ name: command.name, ...(input ? { input } : {}) });
    } catch (error) {
        if (error instanceof JarvisError) throw error;
        throw new JarvisError(`Could not run /${command.name}: ${(error as Error).message}`, 502);
    }
    return applyCommandResult(command, result, {
        chat: LEAD_CHAT,
        switchModel: switchLeadModelCommand,
        startTurn(prompt, display) {
            if (lead.busy) throw new JarvisError(`${LEAD_NAME} is still answering. Wait for it to finish, or stop it.`, 409);
            startLeadTurn(prompt, [], display);
        },
    });
}

/** Stop the Lead's turn. What's queued stays, held until the user sends again. */
export async function stopLead(): Promise<void> {
    if (!lead.busy) return;
    lead.stopping = true;
    lead.version++;
    // The wait ends once the runtime lets go (or after a grace) even if no event says so.
    lead.stopTurn?.abort();
    const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
    const session = await Promise.race([lead.session?.catch(() => null) ?? null, wait(5_000)]);
    await Promise.race([session?.abort().catch(() => undefined), wait(5_000)]);
}

export function removeLeadQueued(id: unknown): void {
    if (!lead.queue.take(id)) throw new JarvisError("That message already left the queue.", 409);
    lead.version++;
}

/** Send a queued message now: into the running turn, or as a new turn when none runs. */
export async function sendLeadQueuedNow(id: unknown): Promise<{ result: "sent" | "steered" }> {
    const item = lead.queue.find(id);
    if (!item) throw new JarvisError("That message already left the queue.", 409);
    if (!lead.busy) {
        lead.queue.take(item.id);
        startLeadTurn(item.text, item.images);
        return { result: "sent" };
    }
    if (!lead.live || lead.stopping) throw new JarvisError(`${LEAD_NAME} is between turns. Try again in a moment.`, 409);
    lead.queue.take(item.id);
    try {
        await steerLead(item.text, item.images);
    } catch (error) {
        lead.queue.restore(item);
        throw error;
    }
    return { result: "steered" };
}

async function release(): Promise<void> {
    lead.generation++;
    const pending = lead.session;
    lead.session = null;
    lead.cache = null;
    lead.runMode = null;
    for (const off of lead.off) off();
    lead.off = [];
    // A resume or disconnect that hangs must not hold up starting over; a resume that lands late lets go itself.
    const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
    const session = await Promise.race([pending?.catch(() => null) ?? null, wait(5_000)]);
    await Promise.race([session?.disconnect().catch(() => undefined), wait(5_000)]);
}

/** Start the Lead over in a new session. Its history of events stays. */
export async function resetLead(): Promise<void> {
    // Starting over ends a running turn instead of refusing: the user asked to drop this conversation.
    if (lead.busy) {
        await stopLead();
        const deadline = Date.now() + 10_000;
        while (lead.busy && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
        if (lead.busy) throw new JarvisError(`${LEAD_NAME} didn't stop. Try again in a moment.`, 409);
    }
    // Side chats are best effort: one that won't close must not keep the conversation (the next start reclaims its fork).
    const old = lead.sessionId ?? asJarvisId(await getMeta(LEAD_KEY));
    if (old) await endParentAsides(old).catch((error: Error) => console.warn(`[jarvis] side chats didn't close on start over: ${error.message}`));
    // Forget the old session first, so a read that lands meanwhile can't resume it again.
    await setMeta(LEAD_KEY, null);
    await setMeta(SNAPSHOT_KEY, null);
    snapshotSig = "";
    await release();
    lead.sessionId = null;
    lead.error = null;
    lead.stopped = false;
    lead.turn = new ChatTranscript();
    lead.queue.clear();
}

/** Hand the Lead's session to an interactive `agency copilot --resume` terminal. */
export async function openLeadTerminal(): Promise<void> {
    if (lead.busy) throw new JarvisError(`${LEAD_NAME} is still answering. Try again when it finishes.`, 409);
    const id = asJarvisId(await getMeta(LEAD_KEY));
    if (!id) throw new JarvisError(`Send ${LEAD_NAME} a message first.`, 409);
    await release();
    const cwd = jarvisDir();
    mkdirSync(cwd, { recursive: true });
    await spawnResumeTerminal(id, cwd, `${LEAD_NAME} (Lead)`);
}

export async function closeLead(): Promise<void> {
    lead.queue.clear();
    if (lead.busy) {
        lead.stopping = true;
        lead.stopTurn?.abort();
        const session = await lead.session?.catch(() => null);
        await session?.abort().catch(() => undefined);
    }
    await release();
}
