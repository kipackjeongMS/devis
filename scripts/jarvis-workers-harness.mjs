import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "jarvis-workers-"));
process.env.ADO_PR_OPS_DB_PATH = join(root, "data", "reviews.db");
process.env.ADO_PR_OPS_JARVIS_DIR = join(root, "jarvis");
const repo = join(root, "repos", "AppConfig");
mkdirSync(join(repo, ".github", "skills"), { recursive: true });

const store = await import("../jarvis-store.mjs");
const workers = await import("../jarvis-workers.mjs");
const images = await import("../chat-images.mjs");
const prsModule = await import("../jarvis-prs.mjs");
const { closeDb } = await import("../store.mjs");
const { fakeAsides } = await import("./fake-aside.mjs");
const asideRuntime = fakeAsides();

// PRs a worker creates are read from a fake ADO; git finds no repository.
const fakePrs = new Map();
prsModule.setPrsRuntime({
    now: () => Date.now(),
    me: async () => ({ id: "me-1", name: "Me" }),
    getPr: async (org, project, repo, prId) => (fakePrs.has(prId) ? structuredClone(fakePrs.get(prId)) : null),
    workItem: async () => null,
    branchPrs: async () => [],
    checks: async () => ({ passed: 0, failed: 0, running: 0, total: 0, failing: [] }),
    unresolved: async () => 0,
    git: async () => null,
    orgs: async () => ["msazure"],
});
const fakePr = (id) => ({
    pullRequestId: id,
    title: `PR ${id}`,
    status: "active",
    createdBy: { id: "me-1", displayName: "Me" },
    creationDate: new Date().toISOString(),
    repository: { name: "R", id: "r-id", project: { name: "P", id: "p-id" } },
});

// ---- a fake Copilot runtime ---------------------------------------------------------
const FAKE_COMMANDS = [
    { name: "usage", description: "Show usage", kind: "builtin", allowDuringAgentExecution: true },
    { name: "compact", description: "Compact the context", kind: "builtin", input: { hint: "focus instructions" }, allowDuringAgentExecution: false },
    { name: "cwd", description: "Change directory", kind: "builtin", input: { hint: "directory" }, allowDuringAgentExecution: false },
    { name: "plan", description: "Plan mode", kind: "builtin", input: { hint: "prompt" }, allowDuringAgentExecution: true },
    { name: "research", description: "Research a topic", kind: "builtin", input: { hint: "topic", required: true }, allowDuringAgentExecution: false },
    { name: "mcp", description: "MCP servers", kind: "builtin", input: { hint: "", choices: [{ name: "show", description: "Show" }] }, allowDuringAgentExecution: false },
    { name: "model", description: "Select model", kind: "builtin", input: { hint: "model" }, allowDuringAgentExecution: true },
    { name: "Session", aliases: ["S"], description: "Session info", kind: "builtin", allowDuringAgentExecution: true },
    { name: "blame", description: "Blame", kind: "builtin", allowDuringAgentExecution: false },
    { name: "no-ai-slop", description: "Edit writing", kind: "skill", input: { hint: "instructions for the skill" }, allowDuringAgentExecution: false },
    { name: "ext-thing", description: "From an extension", kind: "client", allowDuringAgentExecution: true },
];
const COMMAND_RESULTS = {
    usage: { kind: "text", text: "\u001b[1mSession Usage\u001b[0m\n\nRequests: 0", preserveAnsi: true },
    compact: { kind: "completed", message: "Compacted." },
    mcp: { kind: "select-subcommand", command: "mcp", title: "MCP servers", options: [{ name: "show", description: "Show servers" }] },
    session: { kind: "show-dialog", dialog: { kind: "model-picker" } },
    blame: { kind: "agent-prompt", prompt: "blame it", displayPrompt: "/blame", mode: "plan" },
    research: (input) => ({ kind: "agent-prompt", prompt: `RESEARCH ${input}`, displayPrompt: `/research ${input}`, notice: "\u001b[2mResearch can take a while\u001b[0m" }),
    "no-ai-slop": (input) => ({ kind: "agent-prompt", prompt: `SKILL BODY ${input}`, displayPrompt: `/no-ai-slop ${input}`.trim() }),
};

class FakeSession {
    constructor(sessionId, config) {
        this.sessionId = sessionId;
        this.config = config;
        this.handlers = new Map();
        this.sent = [];
        this.displayed = [];
        this.aborted = 0;
        this.disconnected = 0;
        this.script = null;
        this.onAbort = null;
        this.current = config.model || "claude-sonnet-5";
        this.effort = config.reasoningEffort || null;
        this.switches = [];
        this.inTurn = false;
        this.invoked = [];
        this.lists = 0;
        /** What getEvents returns; /btw questions, and an error to fail the next one with. */
        this.history = [];
        this.asides = [];
        this.asideFails = null;
        this.mode = "interactive";
        this.modeSets = [];
        this.rpc = {
            mode: {
                get: async () => this.mode,
                set: async ({ mode, expectedMode }) => {
                    this.modeSets.push([mode, expectedMode]);
                    const previousMode = this.mode;
                    this.mode = mode;
                    this.emit("session.mode_changed", { newMode: mode, previousMode });
                },
            },
            commands: {
                list: async (options) => {
                    this.lists++;
                    this.listOptions = options;
                    return { commands: FAKE_COMMANDS };
                },
                invoke: async ({ name, input }) => {
                    this.invoked.push([name, input]);
                    const result = COMMAND_RESULTS[name];
                    if (!result) throw new Error(`no command ${name}`);
                    return typeof result === "function" ? result(input) : result;
                },
            },
            model: {
                getCurrent: async () => ({ modelId: this.current, ...(this.effort ? { reasoningEffort: this.effort } : {}) }),
                // Like the runtime: a switch during a turn waits for the turn to end.
                switchTo: async ({ modelId, reasoningEffort }) => {
                    this.switches.push([modelId, reasoningEffort ?? null]);
                    if (this.inTurn) return { deferred: true };
                    this.current = modelId;
                    this.effort = reasoningEffort || null;
                    this.emit("session.model_change", { newModel: modelId, reasoningEffort: reasoningEffort || undefined });
                    return { deferred: false, modelId };
                },
            },
        };
    }
    async setModel(model) {
        this.current = model;
    }
    on(type, handler) {
        const list = this.handlers.get(type) || [];
        list.push(handler);
        this.handlers.set(type, list);
        return () => this.handlers.set(type, (this.handlers.get(type) || []).filter((h) => h !== handler));
    }
    emit(type, data, id) {
        for (const handler of this.handlers.get(type) || []) handler({ ...(id ? { id } : {}), type, data });
    }
    async sendAndWait({ prompt, displayPrompt }) {
        this.sent.push(prompt);
        this.displayed.push(displayPrompt ?? null);
        this.inTurn = true;
        try {
            const content = this.script ? await this.script(this, prompt) : `Did: ${prompt}`;
            return { data: { content } };
        } finally {
            this.inTurn = false;
        }
    }
    async abort() {
        this.aborted++;
        this.onAbort?.();
    }
    async disconnect() {
        this.disconnected++;
    }
    async getEvents() {
        return this.history;
    }
    ask(request) {
        return this.config.onPermissionRequest(request, { sessionId: this.sessionId });
    }
    question(request) {
        return this.config.onUserInputRequest(request, { sessionId: this.sessionId });
    }
    exitPlan(request) {
        return this.config.onExitPlanModeRequest(request, { sessionId: this.sessionId });
    }
}

/** Streams events and answers isProcessing like the real runtime, so its session.idle can go missing. */
class LiveFakeSession extends FakeSession {
    constructor(sessionId, config) {
        super(sessionId, config);
        this.all = new Set();
        this.processing = false;
        this.live = null;
        this.pendingResponseWaits = new Set();
        this.rpc.metadata = { isProcessing: async () => ({ processing: this.processing }) };
    }
    on(type, handler) {
        if (typeof type !== "function") return super.on(type, handler);
        this.all.add(type);
        return () => this.all.delete(type);
    }
    emit(type, data, id) {
        super.emit(type, data, id);
        for (const handler of [...this.all]) handler({ ...(id ? { id } : {}), type, data });
    }
    async send({ prompt, displayPrompt, mode, attachments }) {
        this.attached = [...(this.attached || []), attachments || null];
        // Steered into the running turn: the runtime takes it in at its next step (takeIn).
        if (mode === "immediate") {
            this.steeredIn = [...(this.steeredIn || []), prompt];
            this.toTakeIn = [...(this.toTakeIn || []), { prompt, attachments }];
            return "s1";
        }
        this.sent.push(prompt);
        this.displayed.push(displayPrompt ?? null);
        this.processing = true;
        // Like the runtime, the turn's prompt is recorded as the user's message, with its attachments.
        this.emit("user.message", { content: prompt, ...(attachments ? { attachments } : {}) }, `u-${this.sent.length}`);
        void Promise.resolve().then(() => this.live?.(this, prompt));
        return "m1";
    }
    /** The turn's next step: what was steered in shows up as the user's messages. */
    takeIn() {
        for (const [i, { prompt, attachments }] of (this.toTakeIn || []).entries()) {
            this.emit("user.message", { content: prompt, ...(attachments ? { attachments } : {}) }, `st-${this.sent.length}-${i}`);
        }
        this.toTakeIn = [];
    }
}

const created = [];
const resumed = [];
const removed = [];
const deliveries = [];
let failDelivery = false;
let connectTeamsGate;
let nextScript = null;
let nextLive = null;
let resumeGate = null;
const fakeSession = (sessionId, config) => {
    const session = nextLive ? new LiveFakeSession(sessionId, config) : new FakeSession(sessionId, config);
    if (nextLive) session.live = nextLive;
    nextLive = null;
    session.script = nextScript;
    nextScript = null;
    return session;
};
workers.setWorkerRuntime({
    async openTeams() {
        if (connectTeamsGate) await connectTeamsGate;
        return {
            async call(tool, args) {
                assert.equal(tool, "SendMessageToUser");
                assert.deepEqual(Object.keys(args).sort(), ["content", "contentType", "userIdOrUpn"]);
                deliveries.push({ recipient: args.userIdOrUpn, body: args.content, type: args.contentType });
                if (failDelivery) throw new Error("fixture timeout");
                return { json: { id: "fixture" }, text: "" };
            },
            close() {},
        };
    },
    async create(config) {
        const session = fakeSession(config.sessionId, config);
        created.push(session);
        return session;
    },
    async resume(sessionId, config) {
        if (resumeGate) await resumeGate;
        const session = fakeSession(sessionId, config);
        resumed.push(session);
        return session;
    },
    async remove(sessionId) {
        removed.push(sessionId);
    },
    async catalog() {
        return [
            { id: "claude-haiku-4.5", name: "Haiku", efforts: [] },
            { id: "claude-sonnet-5", name: "Sonnet", efforts: ["low", "medium", "high"] },
            { id: "gpt-5-mini", name: "Mini", efforts: ["low", "medium", "high"] },
        ];
    },
});

async function until(check, label, ms = 3000) {
    const end = Date.now() + ms;
    for (;;) {
        const value = await check();
        if (value) return value;
        if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
        await new Promise((r) => setTimeout(r, 10));
    }
}
const stateOf = async (id) => (await store.getWorker(id)).state;
const deferred = () => {
    let resolve;
    let reject;
    const promise = new Promise((a, b) => ((resolve = a), (reject = b)));
    return { promise, resolve, reject };
};

try {
    const { domain } = await store.createDomain({ title: "Parameter editor", org: "msazure", project: "Azure AppConfig" });

    // ---- validation ----
    await assert.rejects(workers.startWorker({ domainId: "nope", cwd: repo, prompt: "x" }), /Domain not found/);
    await assert.rejects(workers.startWorker({ domainId: domain.id, cwd: "relative\\path", prompt: "x" }), /full path/);
    await assert.rejects(workers.startWorker({ domainId: domain.id, cwd: join(root, "missing"), prompt: "x" }), /Folder not found/);
    await assert.rejects(workers.startWorker({ domainId: domain.id, cwd: repo, prompt: "   " }), /Tell the worker/);

    // ---- a plain turn ----
    const plain = await workers.startWorker({ domainId: domain.id, cwd: `"${repo}"`, prompt: "Add tests", model: "auto" });
    assert.equal(plain.label, "parameter-editor-worker-1", "a domain without a folder is named from its title");
    assert.equal(plain.cwd, repo, "quotes around a pasted path are dropped");
    const session = created.at(-1);
    assert.equal(session.config.sessionId, plain.sessionId, "the worker row and the session share one id");
    assert.equal(session.config.workingDirectory, repo);
    assert.equal(session.config.model, undefined, "auto leaves the model to Copilot");
    assert.match(session.config.systemMessage.content, /Your domain: Parameter editor \(service: msazure \/ Azure AppConfig\)/);
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone", "turnDone");
    assert.equal((await store.getWorker(plain.sessionId)).summary, "Did: Add tests");
    assert.deepEqual(session.sent, ["Add tests"]);

    // reads, the app's own tools and web pages never wait on the user
    assert.deepEqual(await session.ask({ kind: "read", path: "x" }), { kind: "approve-once" });
    assert.deepEqual(await session.ask({ kind: "custom-tool", toolName: "domain_artifacts" }), { kind: "approve-once" });
    assert.deepEqual(await session.ask({ kind: "url", url: "https://learn.microsoft.com/azure" }), { kind: "approve-once" }, "web_fetch runs without asking");
    assert.equal(workers.workerLiveState(plain.sessionId).requests.length, 0);
    assert.match(session.config.systemMessage.content, /search it with web_search and read any page with web_fetch, without asking the user/, "workers know they have the web");

    // The text and destination come from the pending snapshot, not an answer, a stale button or another agent.
    {
        const review = session.config.tools.find(t => t.name === "review_with_user");
        assert.ok(review, "workers can attach a draft or proposal to a decision");
        const show = args => review.handler(args, { sessionId: plain.sessionId });
        const current = () => workers.workerLiveState(plain.sessionId).requests.find(r => r.review);
        const to = "river@example.test";
        const long = "A long paragraph. ".repeat(160).trimEnd();
        const body = `Here is the draft.\r\n\r\n- First & second\n  • Nested <not HTML>\r1. Keep **literal**\n3. Keep this number\n${long}\n`;
        assert.match(await show({ kind: "teams", recipient: "ambiguous display name", body }), /UPN|GUID/);
        assert.match(await show({ kind: "teams", recipient: to, body: "x".repeat(100_000) }), /too long/);
        assert.equal(current(), undefined);
        assert.equal((await session.ask({ kind: "mcp", serverName: "teams", toolName: "SendMessageToUser", args: {} })).kind, "reject");
        assert.equal((await session.ask({ kind: "mcp", serverName: "teams", toolName: "ListChats", args: {} })).kind, "approve-once");
        const one = show({ kind: "teams", recipient: to, body });
        const card = await until(current, "Teams review");
        assert.deepEqual(card.review, { kind: "teams", recipient: to, body });
        assert.equal(card.allowFreeform, false);
        await assert.rejects(workers.messageWorker(plain.sessionId, "send", card.id), /card/);
        await assert.rejects(workers.decideDraft(plain.sessionId, card.id, "allow"), /Unknown/);
        const two = show({ kind: "teams", recipient: "sky@example.test", body: body + " Revised." });
        const revised = await until(() => { const r = current(); return r && r.id !== card.id && r; }, "revised review");
        assert.match(await one, /not sent/i);
        await assert.rejects(workers.decideDraft(plain.sessionId, card.id, "send"), /no longer|already/);
        await workers.decideDraft(plain.sessionId, revised.id, "manual");
        assert.match(await two, /not sent/i);
        const change = show({ kind: "teams", recipient: to, body });
        await workers.decideDraft(plain.sessionId, (await until(current, "revision decision")).id, "revise");
        assert.match(await change, /not sent/i);
        assert.deepEqual(deliveries, []);
        const three = show({ kind: "teams", recipient: to, body });
        const ready = await until(current, "fresh approval");
        const race = await Promise.allSettled([1, 2].map(() => workers.decideDraft(plain.sessionId, ready.id, "send")));
        assert.equal(race.filter(r => r.status === "fulfilled").length, 1);
        assert.match(await three, /sent/i);
        await assert.rejects(workers.decideDraft(plain.sessionId, ready.id, "send"), /no longer|already/);
        assert.deepEqual(deliveries, [{ recipient: to, type: "html",
            body: `Here is the draft.<br><br>- First &amp; second<br>\u00a0\u00a0• Nested &lt;not HTML&gt;<br>1. Keep **literal**<br>3. Keep this number<br>${long}<br>` }]);
        const failed = show({ kind: "teams", recipient: to, body });
        const failureCard = await until(current, "fresh approval after a send");
        failDelivery = true;
        await assert.rejects(workers.decideDraft(plain.sessionId, failureCard.id, "send"), /check Teams/i);
        assert.match(await failed, /check Teams/i);
        await assert.rejects(workers.decideDraft(plain.sessionId, failureCard.id, "send"), /no longer/);
        assert.equal(deliveries.length, 2, "unknown delivery is not retried");
        failDelivery = false;
        const proposal = show({ kind: "proposal", question: "Which direction?", body, choices: ["A", "B"] });
        const generic = await until(current, "proposal");
        assert.deepEqual(generic.review, { kind: "proposal", body });
        await workers.messageWorker(plain.sessionId, "B", generic.id);
        assert.match(await proposal, /B/);
        await store.updateWorker(plain.sessionId, { state: "turnDone" });
    }

    // ---- the domain's Artifacts through the worker's tool ----
    assert.match(session.config.systemMessage.content, /note\.md there is the shared note/);
    assert.ok(session.config.systemMessage.content.includes(store.artifactsDir(domain.id)), "the brief names the folder");
    assert.doesNotMatch(session.config.systemMessage.content, /domain\.md/);
    const artTool = session.config.tools.find((t) => t.name === "domain_artifacts");
    assert.ok(artTool.skipPermission);
    assert.equal(session.config.tools.find((t) => t.name === "domain_note"), undefined);
    const art = (args, sessionId = plain.sessionId) => artTool.handler(args, { sessionId });
    assert.equal(await art({ action: "append", content: "Picked option B." }), "Added to note.md.");
    assert.match(await art({ action: "read" }), /· parameter-editor-worker-1\n\nPicked option B\./);
    assert.equal(await art({ action: "write", name: "design.md", content: "# Design\n\nOption B." }), "Saved design.md.");
    assert.match(await art({ action: "list" }), /^note\.md · .+\ndesign\.md · .+\nFolder: .+artifacts$/);
    assert.equal(await art({ action: "read", name: "design.md" }), "# Design\n\nOption B.");
    // Anything but text says what it is and where, so the worker can use its own tools on it.
    writeFileSync(join(store.artifactsDir(domain.id), "chart.png"), Buffer.from("89504e470d0a1a0a", "hex"));
    writeFileSync(join(store.artifactsDir(domain.id), "dump.bin"), Buffer.from([1, 0, 2]));
    assert.equal(await art({ action: "read", name: "chart.png" }), `chart.png is an image (8 B). It's at ${join(store.artifactsDir(domain.id), "chart.png")}.`);
    assert.equal(await art({ action: "read", name: "dump.bin" }), `dump.bin isn't a text file (3 B). It's at ${join(store.artifactsDir(domain.id), "dump.bin")}.`);
    assert.match(await art({ action: "append", name: "dump.bin", content: "x" }), /^Not done: dump\.bin isn't a text file/);
    assert.match(await art({ action: "list" }), /dump\.bin · 3 B/, "every file is listed");
    rmSync(join(store.artifactsDir(domain.id), "chart.png"));
    rmSync(join(store.artifactsDir(domain.id), "dump.bin"));
    assert.equal(await art({ action: "write", name: "note.md", content: "wipe" }), "note.md is shared: add to it with append instead of replacing it.");
    assert.equal(await art({ action: "write", name: "Recap.md", content: "x" }), "recap.md is written when the domain ends.");
    assert.equal(await art({ action: "write", content: "x" }), "Name the artifact to write, like design.md.");
    assert.match(await art({ action: "write", name: "..\\evil.md", content: "x" }), /^Not done: Name it like/);
    assert.match(await art({ action: "read", name: "missing.md" }), /^Not done: There is no artifact named missing\.md/);
    assert.equal(await art({ action: "append" }), "Put the text to add in content.");
    assert.equal(await art({ action: "nope" }), "Use action list, read, append or write.");
    assert.match(await art({ action: "read" }, "not-a-worker"), /not one of the Workspace's workers/);

    // ---- the user's own notes: every worker reads them, and adds a to-do signed with its name ----
    assert.match(session.config.systemMessage.content, /read with user_notes/);
    const notesTool = session.config.tools.find((t) => t.name === "user_notes");
    assert.ok(notesTool.skipPermission);
    const userNotes = (args, sessionId = plain.sessionId) => notesTool.handler(args, { sessionId });
    const added = await userNotes({ action: "add_todo", text: "Ask about the rollout window" });
    assert.match(added, /^Added to-do \[\d+\]: Ask about the rollout window$/);
    assert.match(await userNotes({ action: "read" }), /Ask about the rollout window \(added by parameter-editor-worker-1\)/, "signed by the worker, not by what it passed");
    const askId = Number(/\[(\d+)\]/.exec(added)[1]);
    assert.equal(await userNotes({ action: "set_due", id: askId, due: "2026-03-02" }), `[${askId}] is due 2026-03-02.`, "workers can date a to-do");
    assert.match(await userNotes({ action: "complete_todo", id: 1 }), /^Use action read, add_todo, set_due\.$/, "workers can't check off the user's to-dos");
    assert.match(await userNotes({ action: "append_note", text: "x" }), /^Use action read, add_todo, set_due\.$/, "…or edit the quick note");
    assert.match(await userNotes({ action: "read" }, "not-a-worker"), /not one of the Workspace's workers/);

    // ---- the domain's validation chain: every worker can read it and propose one ----
    assert.match(session.config.systemMessage.content, /validation chains: Azure DevOps pipelines that prove the change works, run in order, shared by all the domain's workers/);
    const validationTool = session.config.tools.find((t) => t.name === "domain_validation");
    assert.ok(validationTool?.skipPermission, "the worker has domain_validation");
    const validate = (args, sessionId = plain.sessionId) => validationTool.handler(args, { sessionId });
    assert.equal(await validate({ action: "status" }), "No validation chains yet.");
    assert.equal(await validate({ action: "run" }), "This domain has no validation chains yet. Propose one first.");
    assert.equal(await validate({ action: "nope" }), "Use action status, candidates, propose, run or runs.");
    assert.match(await validate({ action: "status" }, "not-a-worker"), /not one of the Workspace's workers/);

    // ---- a PR the worker creates is linked to the domain, whichever way it made it ----
    assert.match(session.config.systemMessage.content, /Pull requests you open for this domain are linked to it on their own/);
    const linkTool = session.config.tools.find((t) => t.name === "domain_link_pr");
    assert.ok(linkTool.skipPermission);
    const prUrl = (id) => `https://dev.azure.com/msazure/P/_git/R/pullrequest/${id}`;
    const linkedIds = async () => (await store.listDomainPrs(domain.id)).map((p) => p.prId).sort();
    fakePrs.set(42, fakePr(42));
    session.emit("tool.execution_start", { toolCallId: "c1", toolName: "powershell", arguments: { command: "az repos pr create --title Fix" } });
    session.emit("tool.execution_complete", { toolCallId: "c1", success: true, result: { content: `Created ${prUrl(42)}` } });
    await until(async () => (await linkedIds()).includes(42), "the created PR linked");
    assert.equal((await store.listDomainPrs(domain.id))[0].source, "created");
    fakePrs.set(43, fakePr(43));
    fakePrs.set(44, fakePr(44));
    session.emit("tool.execution_start", { toolCallId: "c2", toolName: "powershell", arguments: { command: "az repos pr create --title Fix" } });
    session.emit("tool.execution_complete", { toolCallId: "c2", success: false, result: { content: prUrl(43) } });
    session.emit("tool.execution_start", { toolCallId: "c3", toolName: "view", arguments: { path: "notes.md" } });
    session.emit("tool.execution_complete", { toolCallId: "c3", success: true, result: { content: prUrl(44) } });
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(await linkedIds(), [42], "a failed create, or a PR link a worker only read, isn't linked");
    assert.equal(await linkTool.handler({ pr: prUrl(44) }, { sessionId: plain.sessionId }), "Linked PR 44 to the domain.");
    assert.equal(await linkTool.handler({ pr: prUrl(44) }, { sessionId: plain.sessionId }), "PR 44 is already linked to the domain.");
    assert.match(await linkTool.handler({ pr: "44" }, { sessionId: plain.sessionId }), /isn't an Azure DevOps git repository/);

    // ---- status lines: the worker's own, or one from its summary ----
    assert.match(session.config.systemMessage.content, /post one status line with domain_status/);
    assert.match(session.config.systemMessage.content, /before your answer, post one status line/);
    assert.match(session.config.systemMessage.content, /write the answer last, in a message of its own with no tool call/);
    assert.match(session.config.systemMessage.content, /write the whole answer there/);
    assert.doesNotMatch(session.config.systemMessage.content, /write the chat answer before calling it/);
    let statuses = await store.listStatuses({ domainId: domain.id });
    assert.deepEqual(
        statuses.map((s) => [s.author, s.text, s.sessionId]),
        [["parameter-editor-worker-1", "Did: Add tests", plain.sessionId]],
        "a turn that posted no status leaves its summary's first line",
    );
    const statusTool = session.config.tools.find((t) => t.name === "domain_status");
    assert.ok(statusTool.skipPermission);
    assert.match(await statusTool.handler({ text: "x" }, { sessionId: "not-a-worker" }), /not one of the Workspace's workers/);
    assert.match(await statusTool.handler({ text: "  " }, { sessionId: plain.sessionId }), /^Status not posted: Write a short status line/);
    session.script = async (s) => {
        await statusTool.handler({ text: "Schema done; wiring the editor next" }, { sessionId: s.sessionId });
        return "I finished the schema.\nNext is the editor.";
    };
    await workers.messageWorker(plain.sessionId, "Do the schema");
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone" && (await store.listStatuses({ domainId: domain.id })).length === 2, "status from the tool");
    await new Promise((r) => setTimeout(r, 30));
    statuses = await store.listStatuses({ domainId: domain.id });
    assert.deepEqual(
        statuses.map((s) => s.text),
        ["Schema done; wiring the editor next", "Did: Add tests"],
        "a turn that posted its own status gets no extra one",
    );
    session.script = null;

    // ---- a PR-comment review only reads, through the app's tools and MCP alike ----
    const commentsTool = session.config.tools.find((t) => t.name === "domain_pr_comments");
    assert.ok(commentsTool?.skipPermission, "the worker has domain_pr_comments");
    const buildsTool = session.config.tools.find((t) => t.name === "domain_pr_builds");
    assert.ok(buildsTool?.skipPermission, "the worker has domain_pr_builds");
    const spawnTool = session.config.tools.find((t) => t.name === "domain_start_worker");
    const workersBefore = (await store.listWorkers(domain.id)).length;
    const linkedBefore = await linkedIds();
    const notesBefore = await userNotes({ action: "read" });
    const seen = {};
    const mcp = (toolName, args, readOnly = false) => ({ kind: "mcp", serverName: "ado", toolName, toolTitle: toolName, readOnly, args });
    session.script = async (s) => {
        const as = { sessionId: s.sessionId };
        seen.append = await art({ action: "append", content: "x" }, s.sessionId);
        seen.write = await art({ action: "write", name: "x.md", content: "x" }, s.sessionId);
        seen.noAction = await art({}, s.sessionId);
        seen.read = await art({ action: "read", name: "design.md" }, s.sessionId);
        seen.list = await art({ action: "list" }, s.sessionId);
        seen.todo = await userNotes({ action: "add_todo", text: "Sneaky" }, s.sessionId);
        seen.notes = await userNotes({ action: "read" }, s.sessionId);
        seen.status = await statusTool.handler({ text: "Reviewing" }, as);
        seen.link = await linkTool.handler({ pr: prUrl(43) }, as);
        seen.vstatus = await validate({ action: "status" }, s.sessionId);
        seen.vpropose = await validate({ action: "propose" }, s.sessionId);
        seen.vrun = await validate({ action: "run" }, s.sessionId);
        seen.check = await commentsTool.handler({ action: "check" }, as);
        seen.done = await commentsTool.handler({ action: "done" }, as);
        seen.buildCheck = await buildsTool.handler({ action: "check", prId: 7 }, as);
        seen.buildDone = await buildsTool.handler({ action: "done", prId: 7 }, as);
        seen.spawn = await spawnTool.handler({ instructions: "Take the docs" }, as);
        seen.review = await s.config.tools.find(t => t.name === "review_with_user").handler({ kind: "proposal", question: "Approve?", body: "Test" }, as);
        seen.mcpUpdate = await s.ask(mcp("wit_work_item", { action: "update", id: 1 }));
        seen.mcpGet = await s.ask(mcp("wit_work_item", { action: "get", id: 1 }));
        seen.mcpWriteTool = await s.ask(mcp("repo_pull_request_thread_write", { action: "get" }));
        seen.mcpReadOnly = await s.ask(mcp("anything", { action: "update" }, true));
        seen.shell = await s.ask({ kind: "shell", intention: "Edit", fullCommandText: "echo x > a.txt" });
        return "Reviewed.";
    };
    const reviewStatusCount = (await store.listStatuses({ domainId: domain.id })).length;
    assert.equal(await workers.auditTurn(plain.sessionId, "Review PR 7's comments", "Review PR 7"), "done");
    const refused = /^While reviewing PR feedback, only read; /;
    for (const key of ["append", "write", "noAction", "todo", "status", "link", "vpropose", "vrun",     "check", "done", "buildCheck", "buildDone", "spawn"]) {
        assert.match(String(seen[key]), refused, `${key} is refused during a review`);
    }
    assert.match(seen.append, /domain_artifacts append can't run now/);
    assert.match(seen.review, refused, "audits cannot open draft cards");
        assert.match(seen.spawn, /domain_start_worker can't run now/);
        assert.equal((await store.listWorkers(domain.id)).length, workersBefore, "no worker was started");
    assert.match(seen.status, /domain_status can't run now/);
    assert.equal(seen.read, "# Design\n\nOption B.", "reading an artifact still works");
    assert.match(seen.list, /^note\.md · /);
    assert.equal(seen.notes, notesBefore);
    assert.equal(seen.vstatus, "No validation chains yet.");
    assert.equal(seen.mcpUpdate.kind, "reject", "an MCP tool told to update is refused");
    assert.deepEqual(seen.mcpGet, { kind: "approve-once" }, "…told to get, it runs");
    assert.equal(seen.mcpWriteTool.kind, "reject", "a write tool is refused whatever its action");
    assert.deepEqual(seen.mcpReadOnly, { kind: "approve-once" }, "a tool marked read-only runs");
    assert.equal(seen.shell.kind, "reject");
    assert.deepEqual(await linkedIds(), linkedBefore, "nothing was linked");
    assert.equal((await store.listStatuses({ domainId: domain.id })).length, reviewStatusCount, "nothing was posted");
    assert.doesNotMatch(await art({ action: "list" }), /x\.md/, "nothing was written");
    // Once the review ends, the same tools work again.
    assert.equal(await art({ action: "append", content: "After the review." }), "Added to note.md.");
    session.script = null;

    // ---- an approval: Needs you, then allow ----
    const gate = deferred();
    session.script = async (s) => {
        gate.resolve(await s.ask({ kind: "shell", intention: "Run the tests", fullCommandText: "npm test" }));
        return "Tests pass.";
    };
    await workers.messageWorker(plain.sessionId, "Run the tests");
    await assert.rejects(workers.messageWorker(plain.sessionId, "more"), /still working/);
    const waiting = await until(() => workers.workerLiveState(plain.sessionId).requests[0], "a pending approval");
    assert.equal(waiting.kind, "permission");
    assert.equal(waiting.title, "Run the tests");
    assert.equal(waiting.detail, "npm test");
    await until(async () => (await stateOf(plain.sessionId)) === "needsInput", "needsInput");
    await assert.rejects(workers.messageWorker(plain.sessionId, "yes", waiting.id), /Allow or Deny/);
    await workers.decidePermission(plain.sessionId, waiting.id, "allow");
    assert.deepEqual(await gate.promise, { kind: "approve-once" });
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone", "turnDone after approval");
    assert.equal((await store.getWorker(plain.sessionId)).summary, "Tests pass.");
    await assert.rejects(workers.decidePermission(plain.sessionId, waiting.id, "allow"), /no longer waiting/);

    // ---- deny, then "always" ----
    const denied = deferred();
    session.script = async (s) => {
        denied.resolve(await s.ask({ kind: "write", intention: "Edit the config", fileName: "app.json" }));
        return "Skipped the edit.";
    };
    await workers.messageWorker(plain.sessionId, "Edit config");
    let req = await until(() => workers.workerLiveState(plain.sessionId).requests[0], "write approval");
    assert.equal(req.detail, "app.json");
    await workers.decidePermission(plain.sessionId, req.id, "deny");
    assert.equal((await denied.promise).kind, "reject");
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone", "turnDone after deny");

    const always = deferred();
    session.script = async (s) => {
        // MCP tools run without asking, writes included, and so do web pages: they don't wait under Needs you.
        const mcp = await s.ask({ kind: "mcp", serverName: "ado", toolName: "wit_update", toolTitle: "Update work item", args: { id: 1 } });
        const web = await s.ask({ kind: "url", url: "https://example.com", intention: "Read the docs" });
        const first = await s.ask({ kind: "write", fileName: "notes.md", intention: "Edit notes.md" });
        const second = await s.ask({ kind: "shell", fullCommandText: "git status" });
        always.resolve([mcp, web, first, second]);
        return "Updated.";
    };
    await workers.messageWorker(plain.sessionId, "Update the work item");
    req = await until(() => workers.workerLiveState(plain.sessionId).requests[0], "write approval");
    assert.equal(req.detail, "notes.md", "the first thing that waits is the edit, not the web page");
    assert.equal(workers.workerLiveState(plain.sessionId).requests.length, 1);
    await workers.decidePermission(plain.sessionId, req.id, "always");
    assert.deepEqual(
        await always.promise,
        [{ kind: "approve-once" }, { kind: "approve-once" }, { kind: "approve-once" }, { kind: "approve-once" }],
        "always covers later requests",
    );
    assert.equal((await store.getWorker(plain.sessionId)).autoApprove, true);
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone", "turnDone after always");

    // ---- ask_user: answered from Today ----
    const { domain: second } = await store.createDomain({ title: "Canary test scope" });
    const answered = deferred();
    nextScript = async (s) => {
        answered.resolve(await s.question({ question: "Which regions?", choices: ["West US 2", "East US"] }));
        const free = await s.question({ question: "Anything else?" });
        return `Using ${free.answer}`;
    };
    const asker = await workers.startWorker({ domainId: second.id, cwd: repo, prompt: "Scope the canary" });
    assert.equal(asker.label, "canary-test-scope-worker-1", "one folder, two domains: each names its own");
    let q = await until(() => workers.workerLiveState(asker.sessionId).requests[0], "a question");
    assert.equal(q.kind, "question");
    assert.equal(q.title, "Which regions?");
    assert.deepEqual(q.choices, ["West US 2", "East US"]);
    assert.equal(q.allowFreeform, true);
    assert.equal(await stateOf(asker.sessionId), "needsInput");
    assert.equal(await workers.messageWorker(asker.sessionId, "East US", q.id), "answered");
    assert.deepEqual(await answered.promise, { answer: "East US", wasFreeform: false });
    q = await until(() => workers.workerLiveState(asker.sessionId).requests.find((r) => r.title === "Anything else?"), "second question");
    await workers.messageWorker(asker.sessionId, "Keep it small", q.id);
    await until(async () => (await stateOf(asker.sessionId)) === "turnDone", "asker turnDone");
    assert.equal((await store.getWorker(asker.sessionId)).summary, "Using Keep it small");
    await assert.rejects(workers.messageWorker(asker.sessionId, "late", q.id), /already answered/);

    // ---- stop: pending approvals are declined and the turn ends as stopped ----
    const aborting = deferred();
    created.at(-1).script = async (s) => {
        const aborted = new Promise((_, reject) => (s.onAbort = () => reject(new Error("aborted"))));
        aborted.catch(() => undefined);
        aborting.resolve(await s.ask({ kind: "shell", fullCommandText: "rm -rf build" }));
        await aborted;
        return "never";
    };
    await workers.messageWorker(asker.sessionId, "Clean the build");
    await until(() => workers.workerLiveState(asker.sessionId).requests[0], "shell approval before stop");
    await workers.stopWorker(asker.sessionId);
    assert.equal((await aborting.promise).kind, "reject", "stopping declines what was waiting");
    await until(async () => (await stateOf(asker.sessionId)) === "stopped", "stopped");
    assert.match((await store.getWorker(asker.sessionId)).summary, /Stopped by you/);
    assert.equal(workers.isWorkerBusy(asker.sessionId), false);

    // ---- idle sessions are released, a busy one is left alone ----
    const askerSession = created.find((s) => s.sessionId === asker.sessionId);
    const holdIdle = deferred();
    askerSession.script = async () => {
        await holdIdle.promise;
        return "Done holding.";
    };
    await workers.messageWorker(asker.sessionId, "Hold");
    await until(() => workers.isWorkerBusy(asker.sessionId), "asker busy");
    assert.deepEqual((await workers.sweepWorkers(Date.now() + 60_000)).released, [], "nothing has been idle long enough");
    const far = () => Date.now() + workers.WORKER_IDLE.releaseAfterMs + 1_000;
    let swept = await workers.sweepWorkers(far());
    assert.ok(swept.released.includes(plain.sessionId), "the idle worker's session is let go");
    assert.ok(!swept.released.includes(asker.sessionId), "a worker mid-turn keeps its session");
    assert.ok(session.disconnected >= 1);
    holdIdle.resolve();
    await until(async () => (await stateOf(asker.sessionId)) === "turnDone", "asker finished");
    askerSession.script = null;
    swept = await workers.sweepWorkers(far());
    assert.ok(swept.released.includes(asker.sessionId));
    assert.equal(workers.attachedWorkerCount(), 0);

    // ---- after a restart the session is resumed for the next message ----
    await workers.closeAllWorkers();
    assert.ok(created.every((s) => s.disconnected >= 1), "closing releases every session");
    await workers.messageWorker(plain.sessionId, "Continue");
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone" && resumed.length === 1, "resumed turn");
    assert.equal(resumed[0].sessionId, plain.sessionId);
    assert.equal(resumed[0].config.workingDirectory, repo);
    assert.deepEqual(resumed[0].sent, ["Continue"]);

    // ---- Stop while the session is still resuming sends nothing ----
    await workers.closeAllWorkers();
    const slow = deferred();
    resumeGate = slow.promise;
    await workers.messageWorker(plain.sessionId, "Long job");
    assert.equal(workers.workerLiveState(plain.sessionId).activity, "Getting started", "until the session takes the prompt in, the chat says so");
    await workers.stopWorker(plain.sessionId);
    resumeGate = null;
    slow.resolve();
    await until(async () => (await stateOf(plain.sessionId)) === "stopped", "stopped before sending");
    assert.deepEqual(resumed.at(-1).sent, [], "a turn stopped during resume never reaches the model");

    // ---- a failed turn drops the session, so the next message resumes afresh ----
    const before = resumed.length;
    resumed.at(-1).script = async () => {
        throw new Error("connection closed");
    };
    await workers.messageWorker(plain.sessionId, "Try");
    await until(async () => (await stateOf(plain.sessionId)) === "error", "error state");
    assert.match((await store.getWorker(plain.sessionId)).summary, /connection closed/);
    await workers.messageWorker(plain.sessionId, "Try again");
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone" && resumed.length === before + 1, "re-resumed after failure");
    assert.deepEqual(resumed.at(-1).sent, ["Try again"]);

    // ---- slash commands: the CLI's built-ins and the user's skills ----
    assert.equal(created[0].config.enableConfigDiscovery, undefined, "no full discovery: it would start the user's extensions");
    assert.ok(created[0].config.skillDirectories.includes(join(repo, ".github", "skills")), "the repo's skills load");
    const fakeHome = join(root, "home");
    const pluginOn = join(root, "plugins", "on");
    const pluginOff = join(root, "plugins", "off");
    for (const dir of [join(fakeHome, ".agents", "skills"), join(fakeHome, ".copilot"), join(pluginOn, "skills"), join(pluginOff, "skills")]) {
        mkdirSync(dir, { recursive: true });
    }
    writeFileSync(
        join(fakeHome, ".copilot", "config.json"),
        "// User settings belong in settings.json.\n// This file is managed automatically.\n" +
            JSON.stringify({ installedPlugins: [{ name: "on", enabled: true, cache_path: pluginOn }, { name: "off", enabled: false, cache_path: pluginOff }, { name: "bad" }] }),
    );
    assert.deepEqual(
        workers.workerSkillDirectories(repo, fakeHome),
        [join(repo, ".github", "skills"), join(fakeHome, ".agents", "skills"), join(pluginOn, "skills")],
        "repo first, then the user's own, then enabled plugins; folders that don't exist are skipped",
    );
    writeFileSync(join(fakeHome, ".copilot", "config.json"), "{ not json");
    assert.deepEqual(workers.workerSkillDirectories(repo, fakeHome), [join(repo, ".github", "skills"), join(fakeHome, ".agents", "skills")], "a broken CLI config only drops plugin skills");
    assert.deepEqual(workers.parseSlash("  /No-AI-Slop  fix this\nplease "), { name: "no-ai-slop", input: "fix this\nplease" });
    assert.equal(workers.parseSlash("no slash"), null);
    assert.equal(workers.parseSlash("/"), null);
    assert.equal(workers.stripAnsi("\u001b[1mBold\u001b[0m \u001b]8;;http://x\u0007link\u001b]8;;\u0007"), "Bold link");
    const live = resumed.at(-1);
    const commands = await workers.listWorkerCommands(plain.sessionId);
    assert.deepEqual(live.listOptions, { includeBuiltins: true, includeSkills: true, includeClientCommands: false });
    assert.deepEqual(
        commands.map((c) => c.name),
        ["blame", "btw", "compact", "mcp", "model", "research", "session", "usage", "no-ai-slop"],
        "built-ins first, then skills; folder, mode, schedule and extension commands are left out",
    );
    const modelCommand = commands.find((c) => c.name === "model");
    assert.equal(modelCommand.duringTurn, true, "a switch mid-turn waits for the turn, so /model runs any time");
    assert.match(modelCommand.description, /this worker's model/);
    assert.deepEqual(commands.find((c) => c.name === "mcp").choices, [{ name: "show", description: "Show" }]);
    assert.deepEqual(commands.find((c) => c.name === "session").aliases, ["s"]);
    assert.equal(commands.find((c) => c.name === "research").required, true);
    await workers.listWorkerCommands(plain.sessionId);
    assert.equal(live.lists, 1, "the list is read once per attached session");

    assert.deepEqual(await workers.runWorkerCommand(plain.sessionId, "/usage"), {
        kind: "note",
        text: "Session Usage\n\nRequests: 0",
        markdown: false,
        url: null,
    });
    assert.deepEqual(await workers.runWorkerCommand(plain.sessionId, "/compact"), { kind: "note", text: "Compacted.", markdown: false, url: null });
    assert.deepEqual(await workers.runWorkerCommand(plain.sessionId, "/mcp"), {
        kind: "choices",
        title: "MCP servers",
        command: "mcp",
        options: [{ name: "show", description: "Show servers", group: null }],
    });
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "hello"), /Type a command/);
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/nope"), /Unknown command \/nope\. Type \/ to see/);
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/cwd C:\\x"), /stays in its folder/);
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/plan do it"), /Pick Plan in the approvals picker above the message box\./);
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/autopilot"), /Pick Autopilot in the approvals picker above the message box\./);
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/every 1h check"), /Schedules aren't available in the worker chat\./);
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/research"), /\/research needs topic/);
    const sentBefore = live.sent.length;
    assert.match((await workers.runWorkerCommand(plain.sessionId, "/blame")).text, /needs plan mode/);
    assert.equal(live.sent.length, sentBefore, "a prompt for another mode isn't sent");

    // /btw answers from the conversation as a note; it starts no turn and isn't saved.
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/btw what's left?"), /nothing in this chat to ask about yet/);
    assert.equal(live.asides.length, 0, "with no messages yet, the runtime isn't asked");
    live.history = [
        { id: "h1", type: "user.message", data: { content: "Fix the bug" } },
        { id: "h2", type: "assistant.message", data: { messageId: "a1", content: "Fixed." } },
    ];
    assert.deepEqual(await workers.runWorkerCommand(plain.sessionId, "/btw what's left?"), { kind: "note", text: "Aside: what's left?", markdown: true, url: null });
    assert.deepEqual(live.asides, ["what's left?"]);
    assert.equal(live.sent.length, sentBefore, "a side question isn't sent");
    live.asideFails = new Error("model busy");
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/btw again?"), /Could not answer: model busy/);
    live.asideFails = null;
    // The side chat's panel asks with its earlier exchanges.
    const followUp = await workers.askWorkerAside(plain.sessionId, "and after that?", [{ question: "what's left?", answer: "Tests." }]);
    assert.match(followUp.answer, /^Aside: Earlier side questions[\s\S]*Q: what's left\?\nA: Tests\.[\s\S]*follow-up: and after that\?$/);
    assert.equal(live.sent.length, sentBefore, "a side chat question isn't sent");
    await assert.rejects(workers.askWorkerAside(plain.sessionId, "", []), /\/btw needs a question/);
    // Images go with a side question as files; images alone ask the fork to look at them.
    const sideBytes = Buffer.alloc(64, 31);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(sideBytes);
    const sideShot = await images.saveImage({ data: sideBytes.toString("base64"), name: "side.png" });
    const sideAnswer = await workers.askWorkerAside(plain.sessionId, "", [], undefined, undefined, [{ id: sideShot.id, name: "side.png" }]);
    assert.equal(sideAnswer.answer, "Aside: Take a look at the attached image.");
    assert.deepEqual(asideRuntime.sent.at(-1).attachments, [{ type: "file", path: images.imagePath(sideShot.id), displayName: "side.png" }]);
    await assert.rejects(workers.askWorkerAside(plain.sessionId, "look?", [], undefined, undefined, [{ id: "..\\reviews.db" }]), /isn't one the app saved/);
    assert.equal(live.sent.length, sentBefore, "side questions with images aren't sent to the worker");
    await assert.rejects(workers.askWorkerAside("nobody", "hi?", []), /./);
    live.history = [];

    // A skill starts a turn shown as the command, not its expanded instructions.
    assert.deepEqual(await workers.runWorkerCommand(plain.sessionId, "/no-ai-slop tighten the intro"), {
        kind: "sent",
        display: "/no-ai-slop tighten the intro",
        notice: null,
    });
    await until(async () => live.sent.length === sentBefore + 1 && (await stateOf(plain.sessionId)) === "turnDone", "skill turn");
    assert.equal(live.sent.at(-1), "SKILL BODY tighten the intro");
    assert.equal(live.displayed.at(-1), "/no-ai-slop tighten the intro");
    assert.deepEqual(live.invoked.at(-1), ["no-ai-slop", "tighten the intro"]);
    assert.equal(live.displayed[0], null, "plain messages carry no display text");
    const researched = await workers.runWorkerCommand(plain.sessionId, "/research flaky tests");
    assert.deepEqual(researched, { kind: "sent", display: "/research flaky tests", notice: "Research can take a while" });
    await until(async () => live.sent.at(-1) === "RESEARCH flaky tests" && (await stateOf(plain.sessionId)) === "turnDone", "research turn");

    // /model is the app's: a list to pick from, then a switch that the worker keeps.
    const picker = await workers.runWorkerCommand(plain.sessionId, "/model");
    assert.equal(picker.kind, "choices");
    assert.equal(picker.command, "model");
    assert.deepEqual(picker.options.map((o) => [o.name, o.description]), [["claude-haiku-4.5", ""], ["claude-sonnet-5", "Current"], ["gpt-5-mini", ""]]);
    assert.deepEqual(await workers.runWorkerCommand(plain.sessionId, "/s"), picker, "aliases work; a model-picker dialog becomes the same list");
    assert.equal(live.invoked.filter(([n]) => n === "model").length, 0, "the CLI's /model never runs, so its saved default stays");
    assert.match((await workers.runWorkerCommand(plain.sessionId, "/model claude-haiku-4.5")).text, /now uses claude-haiku-4\.5/);
    assert.equal(live.current, "claude-haiku-4.5");
    assert.equal((await store.getWorker(plain.sessionId)).model, "claude-haiku-4.5", "a resumed session keeps the new model");
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/model gpt-9"), /isn't available/);
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/model bad model!"), /Unknown model|isn't available/);

    // ---- model and effort from the chat head ----
    await assert.rejects(workers.setWorkerModel(plain.sessionId, "claude-haiku-4.5", "high"), /claude-haiku-4\.5 doesn't take a reasoning effort/);
    await assert.rejects(workers.setWorkerModel(plain.sessionId, "", "high"), /Choose a model before its reasoning effort/);
    await assert.rejects(workers.setWorkerModel(plain.sessionId, "gpt-5-mini", "max"), /gpt-5-mini takes low, medium, high, not max/);
    await assert.rejects(workers.setWorkerModel(plain.sessionId, "gpt-9", ""), /isn't available/);
    assert.deepEqual(await workers.setWorkerModel(plain.sessionId, "claude-sonnet-5", "high"), {
        model: "claude-sonnet-5",
        effort: "high",
        currentModel: "claude-sonnet-5",
        currentEffort: "high",
        deferred: false,
    });
    assert.deepEqual(live.switches.at(-1), ["claude-sonnet-5", "high"]);
    let row = await store.getWorker(plain.sessionId);
    assert.deepEqual([row.model, row.effort], ["claude-sonnet-5", "high"]);
    assert.deepEqual(
        [workers.workerLiveState(plain.sessionId).currentModel, workers.workerLiveState(plain.sessionId).currentEffort],
        ["claude-sonnet-5", "high"],
        "the chat head shows what the session runs",
    );
    // /model keeps the effort when the new model takes it, and drops it when it doesn't.
    assert.match((await workers.runWorkerCommand(plain.sessionId, "/model gpt-5-mini")).text, /now uses gpt-5-mini \(high\)/);
    assert.equal((await store.getWorker(plain.sessionId)).effort, "high");
    assert.match((await workers.runWorkerCommand(plain.sessionId, "/model claude-haiku-4.5")).text, /now uses claude-haiku-4\.5\./);
    assert.equal((await store.getWorker(plain.sessionId)).effort, null);
    // A released session picks them up when it resumes.
    await workers.setWorkerModel(plain.sessionId, "claude-sonnet-5", "low");
    await workers.closeAllWorkers();
    await workers.messageWorker(plain.sessionId, "On the new effort");
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone" && resumed.at(-1).sent.includes("On the new effort"), "resumed turn");
    assert.deepEqual([resumed.at(-1).config.model, resumed.at(-1).config.reasoningEffort], ["claude-sonnet-5", "low"]);
    // "Copilot default" drops the effort: the default model picks its own.
    await workers.setWorkerModel(plain.sessionId, "", "");
    row = await store.getWorker(plain.sessionId);
    assert.deepEqual([row.model, row.effort], [null, null]);
    const relive = resumed.at(-1);

    // Mid-turn, only commands the CLI allows during a turn run; a model switch waits for the turn.
    const holding = deferred();
    relive.script = async () => {
        await holding.promise;
        return "Held.";
    };
    await workers.messageWorker(plain.sessionId, "Hold on");
    await until(() => workers.isWorkerBusy(plain.sessionId), "busy");
    assert.equal((await workers.runWorkerCommand(plain.sessionId, "/usage")).kind, "note", "/usage runs mid-turn");
    relive.history = [{ id: "h1", type: "user.message", data: { content: "Hold on" } }];
    const sentMidTurn = relive.sent.length;
    assert.equal((await workers.runWorkerCommand(plain.sessionId, "/btw are you stuck?")).text, "Aside: are you stuck?", "/btw runs mid-turn");
    assert.equal(relive.sent.length, sentMidTurn, "and isn't sent into the turn");
    assert.ok(workers.isWorkerBusy(plain.sessionId), "the turn keeps going");
    relive.history = [];
    await assert.rejects(workers.runWorkerCommand(plain.sessionId, "/no-ai-slop x"), /is working/);
    assert.match((await workers.runWorkerCommand(plain.sessionId, "/model gpt-5-mini")).text, /switches to gpt-5-mini when this turn ends/);
    assert.equal((await workers.setWorkerModel(plain.sessionId, "gpt-5-mini", "medium")).deferred, true);
    assert.deepEqual((await store.getWorker(plain.sessionId)).effort, "medium", "saved now, applied after the turn");
    holding.resolve();
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone", "held turn done");
    relive.script = null;

    // ---- approvals: ask before edits, edit automatically, plan, autopilot ----
    row = await store.getWorker(plain.sessionId);
    assert.deepEqual([row.autoApprove, row.mode], [true, "interactive"], "Allow all is Edit automatically");
    await assert.rejects(workers.setWorkerApprovals(plain.sessionId, "yolo"), /Unknown approvals setting/);
    assert.deepEqual(await workers.setWorkerApprovals(plain.sessionId, "ask"), { approvals: "ask", deferred: false });
    row = await store.getWorker(plain.sessionId);
    assert.deepEqual([row.autoApprove, row.mode], [false, "interactive"]);
    // Asking or not applies to the next request, even mid-turn; plan waits for the turn to end.
    const asking = deferred();
    relive.script = async () => {
        await asking.promise;
        return "Asked.";
    };
    await workers.messageWorker(plain.sessionId, "Edit something");
    await until(() => workers.isWorkerBusy(plain.sessionId), "busy for approvals");
    assert.equal(workers.workerLiveState(plain.sessionId).currentMode, "interactive", "the turn reads the session's mode");
    assert.deepEqual(await workers.setWorkerApprovals(plain.sessionId, "auto"), { approvals: "auto", deferred: false });
    assert.deepEqual(await relive.ask({ kind: "write", fileName: "a.md", intention: "Edit a.md" }), { kind: "approve-once" }, "Edit automatically applies at once");
    assert.deepEqual(await workers.setWorkerApprovals(plain.sessionId, "plan"), { approvals: "plan", deferred: true });
    asking.resolve();
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone", "approvals turn done");
    assert.equal(relive.mode, "interactive", "the turn in flight kept its mode");
    relive.script = null;
    await workers.messageWorker(plain.sessionId, "Plan the fix");
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone" && relive.sent.at(-1) === "Plan the fix", "plan turn");
    assert.equal(relive.mode, "plan", "the next turn starts in plan mode");
    assert.deepEqual(relive.modeSets.at(-1), ["plan", "interactive"]);
    assert.equal(workers.workerLiveState(plain.sessionId).currentMode, "plan");
    assert.equal((await workers.workerTurnView(plain.sessionId)).mode, "plan", "an open chat's picker follows the saved mode");
    // A PR feedback review runs interactive whatever is picked, and can't start a plan.
    let auditPlan;
    relive.script = async (s) => {
        auditPlan = await s.exitPlan({ planContent: "x", actions: ["interactive"] });
        return "Reviewed.";
    };
    assert.equal(await workers.auditTurn(plain.sessionId, "Review PR 8's comments", "Review PR 8"), "done");
    assert.equal(auditPlan.approved, false);
    assert.deepEqual(relive.modeSets.at(-1), ["interactive", "plan"]);
    assert.equal((await store.getWorker(plain.sessionId)).mode, "plan", "the review leaves the pick alone");
    // The plan waits under Needs you: Start runs it, asking before edits, in the same turn.
    const planStarted = deferred();
    relive.script = async (s) => {
        planStarted.resolve(await s.exitPlan({ summary: "Fix it", planContent: "# Plan\n1. Fix", actions: ["autopilot", "interactive", "exit_only"], recommendedAction: "interactive" }));
        return "Fixed.";
    };
    await workers.messageWorker(plain.sessionId, "Plan it");
    let card = await until(() => workers.workerLiveState(plain.sessionId).requests.find((r) => r.title === "Start on this plan?"), "plan card");
    assert.equal(relive.mode, "plan", "back in plan mode after the review");
    assert.deepEqual(card.choices, [workers.PLAN_CHOICES.start, workers.PLAN_CHOICES.autopilot, workers.PLAN_CHOICES.keep]);
    assert.deepEqual(card.review, { kind: "proposal", body: "# Plan\n1. Fix" });
    assert.equal(card.allowFreeform, true);
    assert.equal(await workers.messageWorker(plain.sessionId, workers.PLAN_CHOICES.start, card.id), "answered");
    assert.deepEqual(await planStarted.promise, { approved: true, selectedAction: "interactive" });
    row = await store.getWorker(plain.sessionId);
    assert.deepEqual([row.autoApprove, row.mode], [false, "interactive"], "a started plan asks before edits");
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone", "started plan turn");
    // Keep planning, or the user's own words, go back to the agent; Start on autopilot runs on without asking.
    await workers.setWorkerApprovals(plain.sessionId, "plan");
    const answers = deferred();
    relive.script = async (s) => {
        const kept = await s.exitPlan({ planContent: "v1", actions: ["interactive"] });
        const told = await s.exitPlan({ planContent: "v2", actions: ["interactive"] });
        const run = await s.exitPlan({ planContent: "v3", actions: ["autopilot", "interactive"] });
        const write = await s.ask({ kind: "write", fileName: "b.md", intention: "Edit b.md" });
        answers.resolve([kept, told, run, write]);
        return "Done.";
    };
    await workers.messageWorker(plain.sessionId, "Plan again");
    for (const [body, answer] of [["v1", workers.PLAN_CHOICES.keep], ["v2", "Split step 2"], ["v3", workers.PLAN_CHOICES.autopilot]]) {
        card = await until(() => workers.workerLiveState(plain.sessionId).requests.find((r) => r.review?.body === body), `plan ${body}`);
        if (body === "v1") assert.deepEqual(card.choices, [workers.PLAN_CHOICES.start, workers.PLAN_CHOICES.keep], "only what the runtime offers");
        await workers.messageWorker(plain.sessionId, answer, card.id);
    }
    const [kept, told, run, write] = await answers.promise;
    assert.deepEqual(kept, { approved: false, feedback: "The user wants to keep planning. Ask what to change." });
    assert.deepEqual(told, { approved: false, feedback: "Split step 2" });
    assert.deepEqual(run, { approved: true, selectedAction: "autopilot" });
    assert.deepEqual(write, { kind: "approve-once" }, "autopilot doesn't ask");
    row = await store.getWorker(plain.sessionId);
    assert.deepEqual([row.autoApprove, row.mode], [true, "autopilot"]);
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone", "autopilot plan turn");
    relive.script = null;
    // A session that isn't a worker's (a /btw fork) never starts a plan.
    assert.equal((await relive.config.onExitPlanModeRequest({ planContent: "x" }, { sessionId: "not-a-worker" })).approved, false);
    await workers.setWorkerApprovals(plain.sessionId, "ask");
    await workers.messageWorker(plain.sessionId, "Back to asking");
    await until(async () => (await stateOf(plain.sessionId)) === "turnDone" && relive.sent.at(-1) === "Back to asking", "interactive again");
    assert.equal(relive.mode, "interactive");

    // A failed lookup surfaces as an error the chat can show.
    const listFails = workers.listWorkerCommands("00000000-0000-4000-8000-00000000dead");
    await assert.rejects(listFails, /Worker not found/);

    // ---- a terminal for a folder that is gone is refused, not crashed into ----
    const gone = join(root, "repos", "Gone");
    mkdirSync(gone, { recursive: true });
    const { domain: third } = await store.createDomain({ title: "Folder moves" });
    const mover = await workers.startWorker({ domainId: third.id, cwd: gone, prompt: "hi" });
    await until(async () => (await stateOf(mover.sessionId)) === "turnDone", "mover turn");
    rmSync(gone, { recursive: true, force: true });
    await assert.rejects(workers.openWorkerTerminal(mover.sessionId), /folder no longer exists/);
    assert.equal(created.at(-1).disconnected, 0, "a refused handoff keeps the session attached");
    await assert.rejects(workers.spawnResumeTerminal(mover.sessionId, gone, "x"), /Folder not found/);

    // ---- a done domain: one of its workers writes recap.md ----
    workers.RECAP_LIMITS.pollMs = 10;
    const statusCount = (await store.listStatuses({ domainId: domain.id })).length;
    const guard = [];
    relive.script = async (s) => {
        guard.push(await s.ask({ kind: "shell", fullCommandText: "git push" }));
        guard.push(await s.question({ question: "Should I push?" }));
        guard.push(await s.config.tools.find((t) => t.name === "domain_start_worker").handler({ instructions: "x" }, { sessionId: s.sessionId }));
        guard.push(await s.config.tools.find(t => t.name === "review_with_user").handler({ kind: "teams", recipient: "river@example.test", body: "Recap" }, { sessionId: s.sessionId }));
        return "Here's the recap:\n\n# Recap: Parameter editor\n\n- Goal: an editor for block parameters.\n- Decision: option B, for the simpler schema.";
    };
    await store.updateDomain(domain.id, { status: "done" });
    await workers.recapIdle(domain.id);
    const recap = await store.readArtifact(domain.id, "recap.md");
    assert.match(
        recap.content,
        /^# Recap: Parameter editor\n\n_Domain done .+ · recap by parameter-editor-worker-1_\n\n- Goal: an editor for block parameters\.\n- Decision: option B, for the simpler schema\.\n$/,
        "the lead-in goes; a byline is added under the heading",
    );
    assert.equal(relive.displayed.at(-1), "Write the domain's recap (recap.md).");
    assert.match(relive.sent.at(-1), /^The domain "Parameter editor" is done\. Write its recap\./);
    assert.match(relive.sent.at(-1), /Status timeline over the domain's life, oldest first:\n- .+ · parameter-editor-worker-1: Did: Add tests\n- .+ · parameter-editor-worker-1: Schema done; wiring the editor next\n/);
    // A long domain: the first and latest updates, with the gap between them named.
    const many = Array.from({ length: 260 }, (_, i) => ({ id: 260 - i, at: new Date(2026, 9, 1, 9, 0, 260 - i).toISOString(), author: "w", text: `u${260 - i}` }));
    const long = workers.recapPrompt({ title: "Long domain" }, "done", many);
    assert.match(long, /- .+ · w: u1\n/, "the very first update is in");
    assert.match(long, /- .+ · w: u50\n- \(60 updates in between left out\)\n- .+ · w: u111\n/);
    assert.match(long, /- .+ · w: u260$/, "and the latest");
    assert.equal(long.match(/· w: u\d+/g).length, 200);
    assert.equal(guard[0].kind, "reject", "a recap turn can't run commands");
    assert.match(guard[1].answer, /isn't here/, "or wait on a question");
    assert.equal(guard[2], "While writing the recap, only read.", "or start a worker");
    assert.match(guard[3], /cannot ask/, "a recap cannot open a draft decision");
    assert.equal(workers.workerLiveState(plain.sessionId).requests.length, 0, "nothing reached Needs you");
    assert.equal((await store.listStatuses({ domainId: domain.id })).length, statusCount, "the recap posts no status");
    assert.equal((await store.getWorker(plain.sessionId)).summary, "Wrote the domain's recap (recap.md).");
    assert.equal(workers.recapState(domain.id), null);
    assert.match((await store.listEvents({ domainId: domain.id, kinds: ["domain.recap"] }))[0].text, /parameter-editor-worker-1 wrote the recap/);
    relive.script = null;

    // ---- a done domain takes no more work ----
    await assert.rejects(workers.messageWorker(plain.sessionId, "More"), /Reopen the domain/);
    await assert.rejects(workers.startWorker({ domainId: domain.id, cwd: repo, prompt: "x" }), /Reopen the domain/);
    const reliveSpawn = relive.config.tools.find((t) => t.name === "domain_start_worker");
    assert.match(await reliveSpawn.handler({ instructions: "x" }, { sessionId: plain.sessionId }), /^Not started: Reopen the domain/, "nor from a worker");

    // ---- marked done mid-turn: the recap waits for the turn to end ----
    const moverSession = created.find((s) => s.sessionId === mover.sessionId);
    const held = deferred();
    moverSession.script = async (s, prompt) => {
        if (prompt.startsWith("The domain")) return "# Recap: Folder moves\n\nMoved the folders.";
        await held.promise;
        return "Moved.";
    };
    await workers.messageWorker(mover.sessionId, "Move them");
    await until(() => workers.isWorkerBusy(mover.sessionId), "mover busy");
    await store.updateDomain(third.id, { status: "done" });
    await until(() => workers.recapState(third.id)?.state === "waiting", "recap waiting on the turn");
    assert.ok(!existsSync(join(store.artifactsDir(third.id), "recap.md")));
    held.resolve();
    await workers.recapIdle(third.id);
    assert.match((await store.readArtifact(third.id, "recap.md")).content, /^# Recap: Folder moves\n\n_Domain done .+ · recap by folder-moves-worker-1_/);
    assert.deepEqual(moverSession.sent.slice(-2).map((p) => p.slice(0, 18)), ["Move them", 'The domain "Folder']);

    // ---- reopened while it waits: no recap, the work isn't over ----
    const held2 = deferred();
    moverSession.script = async () => {
        await held2.promise;
        return "Again.";
    };
    await store.updateDomain(third.id, { status: "open" });
    await workers.messageWorker(mover.sessionId, "One more");
    await until(() => workers.isWorkerBusy(mover.sessionId), "busy again");
    await store.updateDomain(third.id, { status: "done" });
    await until(() => workers.recapState(third.id)?.state === "waiting", "waiting again");
    await store.updateDomain(third.id, { status: "open" });
    held2.resolve();
    assert.equal(await workers.writeRecap(third.id, "done"), false, "a second call joins the running one");
    assert.equal(workers.recapState(third.id), null);
    assert.equal(moverSession.sent.at(-1), "One more");

    // ---- a recap that fails says why; Try again asks once more ----
    await until(async () => !workers.isWorkerBusy(mover.sessionId), "mover free");
    moverSession.script = async () => "  ";
    assert.equal(await workers.writeRecap(third.id, "requested"), false);
    assert.equal(workers.recapState(third.id).state, "failed");
    assert.equal(workers.recapState(third.id).by, "folder-moves-worker-1");
    assert.match(workers.recapState(third.id).error, /folder-moves-worker-1: its reply had no recap/);
    assert.match((await store.getWorker(mover.sessionId)).summary, /^Recap not written/);
    moverSession.script = async () => "```markdown\n- Folders moved to the new layout.\n```";
    assert.equal(await workers.writeRecap(third.id, "requested"), true);
    assert.match((await store.readArtifact(third.id, "recap.md")).content, /^# Recap: Folder moves\n\n_Written .+ · recap by folder-moves-worker-1_\n\n- Folders moved to the new layout\.\n$/);
    assert.equal(workers.recapState(third.id), null);
    moverSession.script = null;
    const { domain: lonely } = await store.createDomain({ title: "No workers" });
    assert.equal(await workers.writeRecap(lonely.id, "done"), false, "no workers, no recap");
    assert.equal(workers.recapState(lonely.id), null);
    await store.deleteDomain(lonely.id);

    // ---- remove deletes the session and the row ----
    await workers.removeWorker(asker.sessionId);
    assert.deepEqual(removed, [asker.sessionId]);
    assert.equal(await store.getWorker(asker.sessionId), null);

    // ---- domain delete discards its workers' sessions ----
    await workers.discardWorkerSessions(await store.deleteDomain(domain.id));
    assert.deepEqual(removed, [asker.sessionId, plain.sessionId]);
    await workers.discardWorkerSessions(await store.deleteDomain(third.id));

    // ---- removing a domain: it leaves Today, a worker writes the recap, then all but its Artifacts goes ----
    const { domain: fourth } = await store.createDomain({ title: "Retire the old API" });
    await assert.rejects(workers.startWorker({ domainId: fourth.id, cwd: repo, prompt: "Plan it", approvals: "yolo" }), /Unknown approvals setting/);
    const retirer = await workers.startWorker({ domainId: fourth.id, cwd: repo, prompt: "Plan it", approvals: "plan" });
    await until(async () => (await stateOf(retirer.sessionId)) === "turnDone", "retirer turn");
    const retirerSession = created.find((s) => s.sessionId === retirer.sessionId);
    assert.deepEqual([(await store.getWorker(retirer.sessionId)).mode, retirerSession.modeSets[0]], ["plan", ["plan", "interactive"]], "a worker can start out planning");
    retirerSession.script = async (s, prompt) => {
        if (prompt.startsWith("The user is removing")) return "# Recap: Retire the old API\n\n- Kept v1 for one more release.";
        const aborted = new Promise((_, reject) => (s.onAbort = () => reject(new Error("aborted"))));
        aborted.catch(() => undefined);
        await aborted;
        return "never";
    };
    await workers.messageWorker(retirer.sessionId, "Long work");
    await until(() => workers.isWorkerBusy(retirer.sessionId), "retirer busy");
    assert.deepEqual(await workers.removeDomain(fourth.id), { recap: true });
    assert.ok(!(await store.listDomains()).some((t) => t.id === fourth.id), "it leaves Today at once");
    await assert.rejects(workers.startWorker({ domainId: fourth.id, cwd: repo, prompt: "x" }), /being removed/);
    assert.deepEqual(await workers.removeDomain(fourth.id), { recap: true }, "a second Remove joins the first");
    await workers.removalsIdle();
    assert.equal(await store.getDomain(fourth.id), null);
    assert.ok(retirerSession.aborted >= 1, "its running turn was stopped first");
    assert.equal(retirerSession.modeSets.at(-1)[0], "interactive", "the recap runs out of plan mode");
    assert.ok(removed.includes(retirer.sessionId), "its worker's Copilot session is deleted");
    assert.match(readFileSync(join(store.artifactsDir(fourth.id), "recap.md"), "utf8"), /^# Recap: Retire the old API\n\n_Domain removed .+ · recap by retire-the-old-api-worker-1/);
    assert.ok(existsSync(store.notePath(fourth.id)), "the Artifacts folder stays");
    assert.ok(existsSync(join(store.domainDir(fourth.id), "domain.json")));

    // Marked done, then removed while the recap is being written: the recap still lands.
    const { domain: fifth } = await store.createDomain({ title: "Ship the editor" });
    const shipper = await workers.startWorker({ domainId: fifth.id, cwd: repo, prompt: "Ship it" });
    await until(async () => (await stateOf(shipper.sessionId)) === "turnDone", "shipper turn");
    const shipperSession = created.find((s) => s.sessionId === shipper.sessionId);
    const writing = deferred();
    shipperSession.script = async () => {
        await writing.promise;
        return "# Recap: Ship the editor\n\n- Shipped behind a flag.";
    };
    await store.updateDomain(fifth.id, { status: "done" });
    await until(() => workers.recapState(fifth.id)?.state === "writing", "recap being written");
    await workers.removeDomain(fifth.id);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(shipperSession.aborted, 0, "the worker writing the recap isn't stopped");
    writing.resolve();
    await workers.removalsIdle();
    assert.equal(await store.getDomain(fifth.id), null);
    assert.match(readFileSync(join(store.artifactsDir(fifth.id), "recap.md"), "utf8"), /^# Recap: Ship the editor\n\n_Domain done .+\n\n- Shipped behind a flag\.\n$/);

    const { domain: empty } = await store.createDomain({ title: "Nothing here" });
    assert.deepEqual(await workers.removeDomain(empty.id), { recap: false });
    await workers.removalsIdle();
    assert.equal(await store.getDomain(empty.id), null);
    assert.ok(!existsSync(join(store.artifactsDir(empty.id), "recap.md")));
    await assert.rejects(workers.removeDomain(empty.id), /Domain not found/);

    // A removal the app closed in the middle of finishes on the next start.
    const { domain: half } = await store.createDomain({ title: "Half removed" });
    await store.beginRemoval(half.id);
    workers.resumeRemovals();
    workers.resumeRemovals();
    await until(async () => !(await store.getDomain(half.id)), "resumed removal");
    await workers.removalsIdle();

    // ---- a turn whose session.idle never arrives still ends, and Stop always ends one ----
    const { SETTLE } = await import("../core/copilot-runtime.mjs");
    const settleDefaults = { ...SETTLE };
    Object.assign(SETTLE, { checkMs: 20, checkTimeoutMs: 40, stopPollMs: 10, stopGraceMs: 300 });
    const { domain: lostDomain } = await store.createDomain({ title: "Lost idle" });
    const seenActivity = [];
    nextLive = async (s) => {
        s.emit("tool.execution_start", { toolCallId: "ts1", toolName: "domain_status", arguments: {} });
        seenActivity.push(workers.workerLiveState(s.sessionId).activity);
        s.emit("tool.execution_complete", { toolCallId: "ts1", success: true, result: { content: "ok" } });
        seenActivity.push(workers.workerLiveState(s.sessionId).activity);
        s.emit("assistant.message", { content: "Posted the status." });
        s.processing = false; // the turn is over, and its session.idle is lost
    };
    const lost = await workers.startWorker({ domainId: lostDomain.id, cwd: repo, prompt: "Post a status" });
    const lostSession = created.at(-1);
    assert.ok(lostSession instanceof LiveFakeSession);
    await until(async () => (await stateOf(lost.sessionId)) === "turnDone", "a turn without session.idle ended");
    assert.equal((await store.getWorker(lost.sessionId)).summary, "Posted the status.");
    assert.deepEqual(seenActivity, ["domain_status", ""], "“Using domain_status…” lasts as long as the call");
    assert.equal(workers.workerLiveState(lost.sessionId).busy, false);
    assert.equal(lostSession.all.size, 0, "the turn's listener is gone");

    // the idle is lost and the user presses Stop before the watchdog notices: aborting an idle
    // session emits nothing, and the turn still ends at once
    SETTLE.checkMs = 60_000;
    lostSession.live = (s) => {
        s.emit("assistant.message", { content: "Done again." });
        s.processing = false;
    };
    await workers.messageWorker(lost.sessionId, "Again");
    await until(() => lostSession.sent.length === 2, "second turn sent");
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(workers.workerLiveState(lost.sessionId).busy, true, "hung, as in the bug");
    let started = Date.now();
    await workers.stopWorker(lost.sessionId);
    await until(async () => (await stateOf(lost.sessionId)) === "stopped", "Stop released an idle session");
    assert.ok(Date.now() - started < SETTLE.stopGraceMs, "without waiting out the grace");
    assert.equal(workers.workerLiveState(lost.sessionId).busy, false);
    SETTLE.checkMs = 20;

    // the runtime keeps processing and ignores the abort: Stop still ends the turn after a grace
    lostSession.live = (s) => s.emit("tool.execution_start", { toolCallId: "ts2", toolName: "powershell", arguments: {} });
    await workers.messageWorker(lost.sessionId, "Stuck job");
    await until(() => workers.workerLiveState(lost.sessionId).activity === "powershell", "busy on a tool");
    await new Promise((r) => setTimeout(r, SETTLE.checkMs * 4));
    assert.equal(workers.workerLiveState(lost.sessionId).busy, true, "a busy runtime is never cut short");
    started = Date.now();
    await workers.stopWorker(lost.sessionId);
    await until(async () => (await stateOf(lost.sessionId)) === "stopped", "Stop released a turn the runtime never ended", SETTLE.stopGraceMs + 2000);
    assert.ok(Date.now() - started >= SETTLE.stopGraceMs - 20);
    assert.ok(lostSession.aborted >= 1);
    assert.deepEqual(
        { busy: workers.workerLiveState(lost.sessionId).busy, activity: workers.workerLiveState(lost.sessionId).activity },
        { busy: false, activity: "" },
    );

    // and the worker takes the next message as usual
    lostSession.processing = false;
    lostSession.live = (s) => {
        s.emit("assistant.message", { content: "Back on track." });
        s.processing = false;
        s.emit("session.idle", {});
    };
    await workers.messageWorker(lost.sessionId, "Continue");
    await until(async () => (await stateOf(lost.sessionId)) === "turnDone", "next turn after a stop");
    assert.equal((await store.getWorker(lost.sessionId)).summary, "Back on track.");
    for (const direct of ["", "Yes, that was already checked in."]) {
        const summary = direct ? "Answered the follow-up." : "The change is already checked in.";
        const gotSummary = deferred(), finish = deferred();
        lostSession.live = async s => {
            s.emit("session.task_complete", { summary, success: true }, "completion-event");
            gotSummary.resolve();
            await finish.promise;
            if (direct) s.emit("assistant.message", { content: direct, messageId: "direct" });
            s.processing = false;
            s.emit("session.idle", {});
        };
        await workers.messageWorker(lost.sessionId, "What's the outcome?");
        await gotSummary.promise;
        const live = await workers.workerTurnView(lost.sessionId);
        finish.resolve();
        assert.ok(live.busy && !live.turn.some(m => m.content === summary), "a poll cannot cache a summary before the answer arrives");
        await until(() => !workers.workerLiveState(lost.sessionId).busy, "completed follow-up");
        assert.equal((await store.getWorker(lost.sessionId)).summary, summary);
        const { turn } = await workers.workerTurnView(lost.sessionId);
        assert.deepEqual(turn.filter(m => m.role === "assistant" && !m.steps).map(m => m.content), [direct || summary]);
    }
    lostSession.live = s => { s.processing = false; s.emit("session.idle", {}); };
    await workers.messageWorker(lost.sessionId, "No text this time");
    await until(() => !workers.workerLiveState(lost.sessionId).busy, "turn without a message");
    assert.equal((await store.getWorker(lost.sessionId)).summary, "Finished the turn.", "an empty turn never reuses an earlier reply");
    Object.assign(SETTLE, settleDefaults);

    // ---- queue and steer while a worker works ----
    {
        const { domain: qDomain } = await store.createDomain({ title: "Queue while working" });
        await assert.rejects(
            workers.startWorker({ domainId: qDomain.id, cwd: repo, prompt: "x", model: "claude-haiku-4.5", effort: "high" }),
            /doesn't take a reasoning effort/,
        );
        const turns = [];
        let finish = null;
        nextLive = (s, prompt) => {
            turns.push(prompt);
            finish = () => {
                finish = null;
                s.emit("assistant.message", { content: `Did ${prompt}` });
                s.processing = false;
                s.emit("session.idle", {});
            };
        };
        const qw = await workers.startWorker({ domainId: qDomain.id, cwd: repo, prompt: "Long job", model: "gpt-5-mini", effort: "low" });
        const qs = created.at(-1);
        assert.deepEqual([qs.config.model, qs.config.reasoningEffort], ["gpt-5-mini", "low"], "a worker starts on the chosen model and effort");
        qs.onAbort = () => (qs.processing = false);
        const view = () => workers.workerLiveState(qw.sessionId);
        await until(() => view().canSteer && finish, "long job live");
        assert.equal(view().activity, "", "the session took the prompt in: no longer getting started");

        // A fork's shell permission belongs to the fork, even when the main worker also asks.
        qs.history = [{ type: "user.message", data: { content: "Long job" } }];
        const sideKey = "3a0764f4-ea23-410a-8809-9d0a6ce7b63d";
        fakeAsides(async (_parent, _prompt, config, id) => {
            const result = await config.onPermissionRequest({ kind: "shell", intention: "Check tests", fullCommandText: "npm test" }, { sessionId: id });
            return result.kind;
        });
        const sideReply = workers.askWorkerAside(qw.sessionId, "check tests", [], sideKey);
        const sideCancelled = assert.rejects(sideReply, /side chat was closed/i);
        await until(() => view().requests.find((r) => r.side), "side permission visible");
        assert.equal(view().canSteer, true, "side permission doesn't block the main composer");
        const mainAsk = qs.question({ question: "Which test suite?" });
        const mainCard = await until(() => view().requests.find((r) => !r.side), "main question visible too");
        await (await import("../side-sessions.mjs")).endAsideThread(qw.sessionId, sideKey);
        await sideCancelled;
        assert.deepEqual(view().requests.map((r) => r.id), [mainCard.id], "closing the fork doesn't answer the parent");
        await workers.messageWorker(qw.sessionId, "Unit tests", mainCard.id);
        assert.equal((await mainAsk).answer, "Unit tests");
        assert.equal(view().canSteer, true);

        const draftArgs = { kind: "teams", recipient: "river@example.test", body: "Private side draft" };
        const invoke = (config, id, args) => config.tools.find(t => t.name === "review_with_user").handler(args, { sessionId: id });
        const sideDraft = () => view().requests.find(r => r.side && r.kind === "draft");
        const mainDraft = invoke(qs.config, qw.sessionId, { ...draftArgs, body: "Parent draft" });
        const parentCard = await until(() => view().requests.find(r => !r.side && r.kind === "draft"), "main review");
        fakeAsides(async (_p, _q, config, id) => {
            await invoke(config, id, draftArgs);
            return "Done.";
        });
        const sideDraftKey = "433cdc77-228d-492b-9273-56485ec723bc";
        const sideDone = workers.askWorkerAside(qw.sessionId, "Draft for River", [], sideDraftKey);
        const alone = await until(sideDraft, "independent side review");
        await workers.decideDraft(qw.sessionId, alone.id, "manual");
        const reply = await sideDone;
        assert.deepEqual(reply.reviews[0].review, draftArgs);
        assert.deepEqual(view().requests.map(r => r.id), [parentCard.id]);
        const before = deliveries.length;
        const cancel = assert.rejects(workers.askWorkerAside(qw.sessionId, "Another draft", [], sideDraftKey), /side chat was closed/i);
        const closing = await until(sideDraft, "side review to cancel");
        const gate = deferred();
        connectTeamsGate = gate.promise;
        const dispatch = assert.rejects(workers.decideDraft(qw.sessionId, closing.id, "send"), /no longer/);
        await until(() => sideDraft()?.sending, "delivery claimed but not dispatched");
        await (await import("../side-sessions.mjs")).endAsideThread(qw.sessionId, sideDraftKey);
        gate.resolve();
        await Promise.all([cancel, dispatch]);
        connectTeamsGate = undefined;
        assert.equal(deliveries.length, before, "closing the fork before dispatch sends nothing");
        await workers.decideDraft(qw.sessionId, parentCard.id, "manual");
        await mainDraft;
        assert.ok(!(await workers.workerTurnView(qw.sessionId)).turn.some(m => m.review), "side review stays out of the parent transcript");
        fakeAsides();

        await assert.rejects(workers.messageWorker(qw.sessionId, "no mode"), /still working/, "without a mode a busy worker still refuses");
        assert.equal(await workers.messageWorker(qw.sessionId, "Queued one", undefined, "queue"), "queued");
        await workers.messageWorker(qw.sessionId, "Queued two", undefined, "queue");
        await workers.messageWorker(qw.sessionId, "Drop me", undefined, "queue");
        assert.deepEqual(view().queue.map((m) => m.text), ["Queued one", "Queued two", "Drop me"]);
        await workers.removeQueuedMessage(qw.sessionId, view().queue[2].id);
        await assert.rejects(workers.removeQueuedMessage(qw.sessionId, "gone"), /already left the queue/);
        assert.equal(await workers.messageWorker(qw.sessionId, "Use the v2 API", undefined, "now"), "steered");
        assert.deepEqual(qs.steeredIn, ["Use the v2 API"], "steered into the running turn");
        assert.deepEqual(await workers.sendQueuedNow(qw.sessionId, view().queue[1].id), "steered");
        assert.deepEqual(qs.steeredIn, ["Use the v2 API", "Queued two"]);
        assert.deepEqual(view().steered.map((m) => m.text), ["Use the v2 API", "Queued two"], "the chat shows what went in mid-turn");
        assert.deepEqual(view().queue.map((m) => m.text), ["Queued one"]);

        // The turn as it happens: a reply streams under its id, a new id starts a new reply, and a
        // finished reply moves into the turn in the same step, so it never leaves the chat.
        const turnOf = async () => (await workers.workerTurnView(qw.sessionId)).turn.map((m) => [m.id, m.role, m.content]);
        qs.emit("assistant.message_delta", { deltaContent: "Reading ", messageId: "a1" });
        qs.emit("assistant.message_delta", { deltaContent: "the docs", messageId: "a1" });
        assert.deepEqual([view().partial, view().partialId], ["Reading the docs", "a1"]);
        qs.emit("assistant.message", { content: "Reading the docs.", messageId: "a1" }, "e1");
        assert.deepEqual([view().partial, view().partialId], ["", ""]);
        assert.deepEqual(await turnOf(), [["u-1", "user", "Long job"], ["a1", "assistant", "Reading the docs."]]);
        qs.emit("assistant.message_delta", { deltaContent: "Half a reply", messageId: "a2" });
        qs.emit("assistant.message_delta", { deltaContent: "Another", messageId: "a3" });
        assert.equal(view().partial, "Another", "a new message id is a new reply, not more of the last");
        // A sub-agent's chatter stays out of the turn.
        qs.emit("assistant.message", { content: "inner", messageId: "x", parentToolCallId: "t1" }, "e-x");
        // The runtime takes the steered messages in at its next step: they join the turn where it
        // read them and leave "sent mid-turn".
        qs.takeIn();
        assert.deepEqual(view().steered, [], "taken in, so no longer shown as sent mid-turn");
        assert.deepEqual((await turnOf()).slice(2), [
            ["st-1-0", "user", "Use the v2 API"],
            ["st-1-1", "user", "Queued two"],
        ]);
        const live = await workers.workerTurnView(qw.sessionId);
        assert.deepEqual([live.busy, live.state, typeof live.updatedAt], [true, "working", "string"], "the live view carries the saved state too");

        // The tools it uses join the turn as one row that grows as calls start and end; a sub-agent's stay out.
        const lastRow = async () => (await workers.workerTurnView(qw.sessionId)).turn.at(-1);
        qs.emit("tool.execution_start", { toolCallId: "c1", toolName: "powershell", arguments: { command: "npm test", description: "Run the tests" } }, "e-c1");
        qs.emit("tool.execution_start", { toolCallId: "c2", toolName: "grep", arguments: { pattern: "x" }, parentToolCallId: "c1" }, "e-c2");
        let row = await lastRow();
        assert.deepEqual([row.id, row.steps.map((s) => [s.name, s.detail, s.status])], ["steps-c1", [["powershell", "Run the tests", "running"]]]);
        qs.emit("tool.execution_complete", { toolCallId: "c1", success: false }, "e-c1d");
        qs.emit("tool.execution_start", { toolCallId: "c3", toolName: "view", arguments: { path: "README.md" } }, "e-c3");
        row = await lastRow();
        assert.deepEqual(row.steps.map((s) => `${s.name}:${s.status}`), ["powershell:failed", "view:running"]);
        qs.emit("abort", { reason: "user initiated" }, "e-ab");
        assert.deepEqual((await lastRow()).steps.map((s) => s.status), ["failed", "stopped"], "a stop marks what was running");

        // The turn ends; the queue runs as the next turn, and what was steered is part of the last one.
        finish();
        await until(() => turns.includes("Queued one") && finish, "the queued message ran");
        assert.deepEqual(turns, ["Long job", "Queued one"]);
        assert.deepEqual([view().queue.length, view().steered.length], [0, 0]);
        assert.deepEqual(await turnOf(), [["u-2", "user", "Queued one"]], "a new turn starts its own list");

        // Waiting on the user: Send now waits for the answer; queueing still works.
        const answer = qs.question({ question: "Which region?" });
        await until(() => view().requests.length, "a question");
        assert.equal(view().canSteer, false);
        await assert.rejects(workers.messageWorker(qw.sessionId, "Now?", undefined, "now"), /waiting on you\. Answer above, or queue the message/);
        assert.equal(await workers.messageWorker(qw.sessionId, "After the answer", undefined, "queue"), "queued");
        await workers.messageWorker(qw.sessionId, "West US", view().requests[0].id);
        assert.equal((await answer).answer, "West US");
        finish();
        await until(() => turns.at(-1) === "After the answer" && finish, "queued after a question");

        // Stop: the turn ends and the queue waits for the user's next message.
        await workers.messageWorker(qw.sessionId, "After the stop", undefined, "queue");
        await workers.stopWorker(qw.sessionId);
        await until(async () => (await stateOf(qw.sessionId)) === "stopped", "stopped");
        assert.equal(view().queueHeld, true);
        await new Promise((r) => setTimeout(r, 40));
        assert.equal(turns.at(-1), "After the answer", "a held queue doesn't start on its own");
        await workers.messageWorker(qw.sessionId, "Carry on");
        await until(() => turns.at(-1) === "Carry on" && finish, "carry on");
        assert.equal(view().queueHeld, false, "a turn the user starts releases the queue");
        finish();
        await until(() => turns.at(-1) === "After the stop" && finish, "the held message ran after it");

        // Sending a queued message on an idle worker starts it.
        await workers.messageWorker(qw.sessionId, "Parked", undefined, "queue");
        await workers.stopWorker(qw.sessionId);
        await until(async () => (await stateOf(qw.sessionId)) === "stopped", "stopped again");
        assert.equal(await workers.sendQueuedNow(qw.sessionId, view().queue[0].id), "sent");
        await until(() => turns.at(-1) === "Parked" && finish, "parked ran");
        // What was sent mid-turn shows until that turn ends, even with nothing queued after it.
        await until(() => view().canSteer, "parked live");
        assert.equal(await workers.messageWorker(qw.sessionId, "One more thing", undefined, "now"), "steered");
        assert.equal(view().steered.length, 1);
        finish();
        await until(() => !view().busy, "parked done");
        assert.deepEqual(view().steered, [], "cleared with the turn");
        assert.deepEqual(
            (await workers.workerTurnView(qw.sessionId)).turn.map((m) => m.content),
            ["Parked", "Did Parked"],
            "the ended turn stays readable until the next one, so the chat bridges to the transcript"
        );

        // Removing the worker drops its queue.
        await workers.messageWorker(qw.sessionId, "Busy again");
        await until(() => view().canSteer, "busy again");
        await workers.messageWorker(qw.sessionId, "Never runs", undefined, "queue");
        await workers.removeWorker(qw.sessionId);
        assert.deepEqual(view().queue, []);
        assert.ok(!turns.includes("Never runs"));
    }

    // ---- images: pasted ones go with the message as files, in turns, steered and queued ----
    {
        const { domain: iDomain } = await store.createDomain({ title: "Images" });
        const png = (seed) => {
            const bytes = Buffer.alloc(64, seed);
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
            return bytes.toString("base64");
        };
        const a = await images.saveImage({ data: png(7), name: "error.png" });
        const b = await images.saveImage({ data: png(8), name: "after.png" });
        const file = (img, name) => ({ type: "file", path: images.imagePath(img.id), displayName: name });
        const turns = [];
        let finish = null;
        nextLive = (s, prompt) => {
            turns.push(prompt);
            finish = () => {
                finish = null;
                s.emit("assistant.message", { content: `Did ${prompt}` });
                s.processing = false;
                s.emit("session.idle", {});
            };
        };
        const iw = await workers.startWorker({ domainId: iDomain.id, cwd: repo, prompt: "Start" });
        const is = created.at(-1);
        is.onAbort = () => (is.processing = false);
        const view = () => workers.workerLiveState(iw.sessionId);
        await until(() => view().canSteer && finish, "image worker live");

        // Sent mid-turn with only an image: the session gets a line pointing at it, the chat just the image.
        assert.equal(await workers.messageWorker(iw.sessionId, "", undefined, "now", [{ id: a.id, name: "error.png" }]), "steered");
        assert.deepEqual(is.attached.at(-1), [file(a, "error.png")]);
        assert.equal(is.steeredIn.at(-1), "Take a look at the attached image.");
        assert.deepEqual(view().steered.map((m) => [m.text, m.images.map((i) => i.id)]), [["", [a.id]]]);
        is.takeIn();
        assert.deepEqual(view().steered, [], "an image-only message leaves 'sent mid-turn' once taken in");
        const last = (await workers.workerTurnView(iw.sessionId)).turn.at(-1);
        assert.deepEqual([last.content, last.images], ["", [{ id: a.id, name: "error.png" }]], "the turn shows it as the image");

        // Queued with an image: it runs after the turn, with the image.
        assert.equal(await workers.messageWorker(iw.sessionId, "Compare with this", undefined, "queue", [{ id: b.id, name: "after.png" }]), "queued");
        assert.deepEqual(view().queue.map((m) => [m.text, m.images.map((i) => i.id)]), [["Compare with this", [b.id]]]);
        finish();
        await until(() => turns.at(-1) === "Compare with this" && finish, "the queued image ran");
        assert.deepEqual(is.attached.at(-1), [file(b, "after.png")]);
        finish();
        await until(() => !view().busy, "image worker idle");

        // A new turn of images only.
        await workers.messageWorker(iw.sessionId, undefined, undefined, undefined, [{ id: a.id, name: "error.png" }, { id: b.id, name: "after.png" }]);
        await until(() => turns.at(-1) === "Take a look at the attached images." && finish, "image-only turn");
        assert.deepEqual(is.attached.at(-1), [file(a, "error.png"), file(b, "after.png")]);

        // An answer is text only; the refused one leaves the question open.
        const answer = is.question({ question: "Which one?" });
        await until(() => view().requests.length, "a question");
        await assert.rejects(workers.messageWorker(iw.sessionId, "This", view().requests[0].id, undefined, [{ id: a.id, name: "x" }]), /An answer is text only/);
        await workers.messageWorker(iw.sessionId, "This", view().requests[0].id);
        assert.equal((await answer).answer, "This");
        finish();
        await until(() => !view().busy, "answered and done");
        await assert.rejects(workers.messageWorker(iw.sessionId, "x", undefined, undefined, [{ id: "nope.png", name: "x" }]), /isn't one the app saved/);
        await assert.rejects(workers.messageWorker(iw.sessionId, "", undefined, undefined, []), /Tell the worker/);
        await workers.removeWorker(iw.sessionId);
    }

    // ---- a worker starts another on its own domain, when the user asks it to ----
    {
        const { domain: sib } = await store.createDomain({ title: "Sibling work" });
        const { domain: other } = await store.createDomain({ title: "Someone else's" });
        const first = await workers.startWorker({ domainId: sib.id, cwd: repo, prompt: "Start" });
        await until(async () => (await stateOf(first.sessionId)) === "turnDone", "first worker's turn");
        const firstSession = created.find((s) => s.sessionId === first.sessionId);
        assert.match(firstSession.config.systemMessage.content, /domain_start_worker only when the user explicitly asks for one, never on your own/);
        const startTool = firstSession.config.tools.find((t) => t.name === "domain_start_worker");
        assert.ok(startTool?.skipPermission, "the worker has domain_start_worker");
        const start = (args, sessionId = first.sessionId) => startTool.handler(args, { sessionId });
        assert.match(await start({ instructions: "x" }, "not-a-worker"), /not one of the Workspace's workers/);
        assert.equal(await start({ instructions: "  " }), "Put what the new worker should do in instructions.");
        assert.match(await start({ instructions: "x", model: "bad model!" }), /^Not started: Unknown model/);
        assert.equal((await store.listWorkers(sib.id)).length, 1, "nothing started on a refusal");

        const reply = await start({ instructions: "Take the docs", model: "gpt-5-mini", domainId: other.id });
        const [, label, cwd] = reply.match(/^Started (\S+) in (.+?)\. It works beside you on this domain/) || [];
        assert.ok(label, reply);
        const sibling = (await store.listWorkers(sib.id)).find((w) => w.label === label);
        assert.ok(sibling, "the new worker is on the asking worker's domain, whatever the input said");
        assert.deepEqual(await store.listWorkers(other.id), []);
        assert.deepEqual([first.label, sibling.label], ["sibling-work-worker-1", "sibling-work-worker-2"]);
        assert.equal(sibling.cwd, repo, "on a domain without a folder it works in the asking worker's folder");
        assert.equal(cwd, repo);
        const siblingSession = created.at(-1);
        assert.equal(siblingSession.sessionId, sibling.sessionId);
        assert.equal(siblingSession.config.model, "gpt-5-mini");
        await until(async () => (await stateOf(sibling.sessionId)) === "turnDone", "sibling's turn");
        assert.equal(siblingSession.sent[0], `Instructions from ${first.label}, another worker on this domain, passing on what the user asked:\nTake the docs`);
        assert.equal(siblingSession.displayed[0], "Take the docs", "the chat shows what was asked, not the lead-in");
        const started = await store.listEvents({ domainId: sib.id, kinds: ["worker.started"] });
        assert.ok(started.some((e) => e.text.endsWith(`, by ${first.label}`)), "history names who started it");
        assert.ok(!started.find((e) => e.sessionId === first.sessionId).text.includes(", by "), "a worker the user starts names no one");

        await workers.discardWorkerSessions(await store.deleteDomain(sib.id));
        await store.deleteDomain(other.id);
    }

    // ---- the history records what happened ----
    const kinds = new Set((await store.listEvents({ limit: 500 })).map((e) => e.kind));
    for (const kind of ["worker.started", "worker.turnDone", "worker.needsInput", "worker.permission", "worker.answered", "worker.stopped", "worker.removed", "domain.recap", "domain.removing"]) {
        assert.ok(kinds.has(kind), `history has ${kind}`);
    }

    // ---- approval wording ----
    assert.deepEqual(workers.describePermission({ kind: "url", intention: "Read docs", url: "https://x" }), {
        title: "Read docs",
        detail: "https://x",
    });

    console.log("jarvis-workers harness: ok");
} finally {
    await workers.closeAllWorkers().catch(() => undefined);
    closeDb();
    rmSync(root, { recursive: true, force: true });
}
