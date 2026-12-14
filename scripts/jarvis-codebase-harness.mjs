// Jarvis domain folders and the codebase, end to end with real git: a domain gets
// its own folder named after its title, its first worker starts there, proposes
// repositories, gets a worktree of each one the user confirms (on its own branch
// off origin's default branch), and removing the worker or the domain wipes the
// folders, worktrees and branches while the Artifacts stay.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "jarvis-codebase-"));
process.env.ADO_PR_OPS_DB_PATH = join(root, "data", "reviews.db");
process.env.ADO_PR_OPS_JARVIS_DIR = join(root, "jarvis");
process.env.ADO_PR_OPS_CONFIG_PATH = join(root, "config.json");
const domainRoot = join(root, "domains");

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true }).trim();

// ---- two "remote" repositories, as bare repos with a main branch ------------------------
const remotes = join(root, "remotes");
function makeRemote(name, branch = "main") {
    const work = join(remotes, `${name}-work`);
    mkdirSync(work, { recursive: true });
    git(work, "init", "-q", "-b", branch);
    git(work, "config", "user.email", "harness@contoso.com");
    git(work, "config", "user.name", "Harness");
    git(work, "config", "core.autocrlf", "false");
    writeFileSync(join(work, "README.md"), `# ${name}\n`);
    git(work, "add", ".");
    git(work, "commit", "-q", "-m", "first");
    const bare = join(remotes, `${name}.git`);
    git(remotes, "clone", "-q", "--bare", work, bare);
    return bare;
}
const remoteOf = { alpha: makeRemote("alpha"), beta: makeRemote("beta", "master") };

const config = await import("../config.mjs");
const store = await import("../jarvis-store.mjs");
const codebase = await import("../jarvis-codebase.mjs");
const workers = await import("../jarvis-workers.mjs");
const today = await import("../jarvis-today.mjs");
const prsModule = await import("../jarvis-prs.mjs");
const { closeDb } = await import("../store.mjs");

codebase.setCodebaseRuntime({
    git: (args, opts) =>
        new Promise((resolve, reject) => {
            try {
                resolve(execFileSync("git", args, { cwd: opts.cwd, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }).trim());
            } catch (error) {
                reject(new Error(String(error.stderr || error.message).trim()));
            }
        }),
    token: async () => null,
    cloneUrl: (r) => remoteOf[r.repo],
    account: async () => "Harness.User@contoso.com",
});

prsModule.setPrsRuntime({
    now: () => Date.now(),
    me: async () => ({ id: "me-1", name: "Me" }),
    getPr: async () => null,
    workItem: async () => null,
    branchPrs: async () => [],
    checks: async () => ({ passed: 0, failed: 0, running: 0, total: 0, failing: [] }),
    unresolved: async () => 0,
    git: async () => null,
    orgs: async () => ["contoso"],
});

// ---- a fake Copilot runtime whose first turn sets the workspace up ----------------------
const sessions = [];
const removed = [];
/** What the next session's first turn does; it gets the session and the prompt. */
let firstTurn = null;
class FakeSession {
    constructor(sessionId, config) {
        this.sessionId = sessionId;
        this.config = config;
        this.sent = [];
        this.displayed = [];
        this.turn = firstTurn;
        this.rpc = { commands: { list: async () => ({ commands: [] }) }, model: { getCurrent: async () => ({ modelId: "x" }) } };
    }
    on() {
        return () => undefined;
    }
    async sendAndWait({ prompt, displayPrompt }) {
        this.sent.push(prompt);
        this.displayed.push(displayPrompt ?? null);
        const turn = this.turn;
        this.turn = null;
        return { data: { content: turn ? await turn(this, prompt) : "Done." } };
    }
    async abort() {}
    async disconnect() {}
    async getEvents() {
        return [];
    }
    tool(name) {
        const tool = this.config.tools.find((t) => t.name === name);
        return tool ? (args) => tool.handler(args, { sessionId: this.sessionId }) : null;
    }
}
workers.setWorkerRuntime({
    async create(config) {
        const s = new FakeSession(config.sessionId, config);
        sessions.push(s);
        return s;
    },
    async resume(sessionId, config) {
        const s = new FakeSession(sessionId, config);
        sessions.push(s);
        return s;
    },
    async remove(sessionId) {
        removed.push(sessionId);
    },
    async models() {
        return [];
    },
});

async function until(check, label, ms = 30_000) {
    const end = Date.now() + ms;
    for (;;) {
        const value = await check();
        if (value) return value;
        if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
        await new Promise((r) => setTimeout(r, 25));
    }
}

try {
    // ---- folder names ----
    assert.equal(store.domainSlug("some work needed"), "some-work-needed");
    assert.equal(store.domainSlug("  Fix: AppConfig (v2) / Retry  "), "fix-appconfig-v2-retry");
    assert.equal(store.domainSlug("CON"), "con-domain", "a name Windows reserves");
    assert.equal(store.domainSlug("..."), "domain");
    assert.equal(store.domainSlug("Tidy up.lock"), "tidy-up-lock", "a name git refuses in branches");
    assert.equal(store.domainSlug("x".repeat(80)).length, 60);

    // ---- Settings: a save that leaves out the Jarvis fields keeps them ----
    await config.writeConfig({
        organizations: ["contoso"],
        projects: {},
        codebase: [
            { org: "contoso", project: "Proj", repo: "alpha" },
            { org: "contoso", project: "Proj", repo: "beta" },
            { org: "contoso", project: "Proj", repo: "alpha" },
            { org: "", project: "Proj", repo: "bad" },
        ],
        domainRoot,
    });
    let cfg = await config.writeConfig({ organizations: ["contoso"], projects: {}, reviewModel: "", reviewsDir: "" });
    assert.deepEqual(cfg.codebase.map(config.codebaseKey), ["contoso/Proj/alpha", "contoso/Proj/beta"], "deduped, and kept across a save without them");
    assert.equal(cfg.domainRoot, domainRoot);

    // ---- cloning, once ----
    assert.deepEqual((await codebase.codebaseStatus()).map((e) => e.state), ["missing", "missing"]);
    const [p1, p2] = await Promise.all([codebase.ensureClone(cfg.codebase[0]), codebase.ensureClone(cfg.codebase[0])]);
    assert.equal(p1, p2);
    assert.equal(p1, join(root, "jarvis", "codebase", "contoso", "Proj", "alpha"));
    assert.ok(existsSync(join(p1, ".git")));
    assert.ok(!existsSync(join(p1, "README.md")), "the clone keeps no checkout");
    await codebase.syncCodebase();
    await until(async () => (await codebase.codebaseStatus()).every((e) => e.state === "ready"), "both clones");

    // ---- a new domain: its folder, and a worker that sets it up ----
    firstTurn = async (session) => {
        session.repos = await session.tool("domain_workspace")({ action: "repos" });
        session.result = await session.tool("domain_workspace")({ action: "propose", repos: ["alpha", "nope"], reason: "The API lives in alpha." });
        return "Set up.";
    };
    const made = await today.createDomainFromInput(
        { title: "Some Work Needed", description: "Make the API retry.\n\nDone when tests pass." },
        ["contoso"],
        { domainRoot: cfg.domainRoot, requireFolder: true },
    );
    assert.equal(made.created, true);
    assert.equal(made.workerError, null);
    const domain = made.domain;
    assert.equal(domain.folder, join(domainRoot, "some-work-needed"));
    assert.equal(domain.description, "Make the API retry.\n\nDone when tests pass.");
    assert.ok(existsSync(domain.folder));
    const worker = made.worker;
    assert.equal(worker.label, "some-work-needed-worker-1", "named for its domain, numbered in start order");
    assert.equal(worker.cwd, join(domain.folder, "some-work-needed-worker-1"));
    assert.ok(existsSync(worker.cwd));
    const session = sessions.at(-1);
    assert.match(session.config.systemMessage.content, /The domain's description:\nMake the API retry\.\n\nDone when tests pass\./);
    assert.match(session.config.systemMessage.content, /your own folder inside the domain's folder/);
    assert.ok(session.config.tools.some((t) => t.name === "domain_workspace"));
    await until(() => session.displayed.length, "the setup turn");
    assert.equal(session.displayed[0], "Set up your workspace and start on this domain.");

    // The worker proposes; the user sees a repos request with alpha checked.
    const request = await until(() => workers.workerLiveState(worker.sessionId).requests[0], "the repos request");
    assert.match(session.repos, /contoso\/Proj\/alpha\n- contoso\/Proj\/beta/);
    assert.equal(request.kind, "repos");
    assert.deepEqual(request.choices, ["contoso/Proj/alpha", "contoso/Proj/beta"]);
    assert.deepEqual(request.selected, ["contoso/Proj/alpha"]);
    assert.match(request.detail, /left out: nope/);
    assert.equal((await store.getWorker(worker.sessionId)).state, "needsInput");
    await assert.rejects(workers.messageWorker(worker.sessionId, "yes", request.id), /confirm the repositories/);
    // The user keeps alpha and adds beta.
    assert.deepEqual(await workers.confirmRepos(worker.sessionId, request.id, ["contoso/Proj/alpha", "CONTOSO/Proj/beta", "evil/x/y"]), [
        "contoso/Proj/alpha",
        "contoso/Proj/beta",
    ]);
    await until(() => session.result, "the worktrees");
    assert.match(session.result, /^The user confirmed\. Your worktrees:/);
    const trees = await store.listWorktrees({ sessionId: worker.sessionId });
    assert.deepEqual(trees.map((t) => [t.repo, basename(t.path), t.branch, t.base]), [
        ["alpha", "alpha", "harness.user/some-work-needed/some-work-needed-worker-1", "origin/main"],
        ["beta", "beta", "harness.user/some-work-needed/some-work-needed-worker-1", "origin/master"],
    ]);
    const alphaTree = trees[0];
    assert.equal(alphaTree.path, join(worker.cwd, "alpha"));
    assert.match(readFileSync(join(alphaTree.path, "README.md"), "utf8"), /^# alpha\r?\n$/);
    assert.equal(git(alphaTree.path, "rev-parse", "--abbrev-ref", "HEAD"), "harness.user/some-work-needed/some-work-needed-worker-1");
    assert.throws(() => git(alphaTree.path, "config", "--get", "branch.harness.user/some-work-needed/some-work-needed-worker-1.merge"), undefined, "no upstream: a plain push can't land on main");
    await until(async () => (await store.getWorker(worker.sessionId)).state === "turnDone", "the setup turn to end");

    // A resumed session's brief lists its worktrees, and its skills come from them.
    mkdirSync(join(alphaTree.path, ".github", "skills"), { recursive: true });
    firstTurn = null;
    await workers.closeAllWorkers();
    const before = sessions.length;
    await workers.messageWorker(worker.sessionId, "keep going");
    const resumed = await until(() => sessions[before], "the resumed session");
    assert.match(resumed.config.systemMessage.content, /- contoso\/Proj\/alpha: .*alpha \(branch harness\.user\/some-work-needed\/some-work-needed-worker-1, from origin\/main\)/);
    assert.equal(resumed.config.skillDirectories[0], join(alphaTree.path, ".github", "skills"));
    await until(async () => (await store.getWorker(worker.sessionId)).state === "turnDone", "the second turn");

    // Today shows the worker's worktrees.
    const snap = await today.todaySnapshot();
    const todayWorker = snap.domains.find((t) => t.id === domain.id).workers[0];
    assert.deepEqual(todayWorker.worktrees.map((w) => w.repo), ["alpha", "beta"]);

    // ---- another worker on the same domain: a folder beside the first, the same setup ----
    firstTurn = async (s) => {
        s.result = await s.tool("domain_workspace")({ action: "propose", repos: ["contoso/Proj/alpha"] });
        return "Set up.";
    };
    const second = await workers.startWorker({ domainId: domain.id, prompt: "Take the docs." });
    assert.equal(second.label, "some-work-needed-worker-2");
    assert.equal(second.cwd, join(domain.folder, "some-work-needed-worker-2"));
    const secondSession = sessions.at(-1);
    await until(() => secondSession.sent.length, "the second worker's first turn");
    assert.match(secondSession.sent[0], /The user's instructions:\nTake the docs\./);
    assert.equal(secondSession.displayed[0], "Take the docs.");
    const req2 = await until(() => workers.workerLiveState(second.sessionId).requests[0], "the second repos request");
    await workers.confirmRepos(second.sessionId, req2.id, ["contoso/Proj/alpha"]);
    await until(() => secondSession.result, "the second worktree");
    const secondTree = (await store.listWorktrees({ sessionId: second.sessionId }))[0];
    assert.equal(secondTree.branch, "harness.user/some-work-needed/some-work-needed-worker-2");

    // Changes that removing would lose.
    writeFileSync(join(secondTree.path, "notes.txt"), "draft\n");
    assert.deepEqual(await codebase.worktreeChanges(secondTree), { path: secondTree.path, repo: "alpha", uncommitted: 1, unpushed: 0 });
    git(secondTree.path, "-c", "user.email=h@c.com", "-c", "user.name=H", "add", ".");
    git(secondTree.path, "-c", "user.email=h@c.com", "-c", "user.name=H", "commit", "-q", "-m", "wip");
    assert.deepEqual(await codebase.worktreeChanges(secondTree), { path: secondTree.path, repo: "alpha", uncommitted: 0, unpushed: 1 });

    // Removing a worker wipes its folder, worktree and branch, and leaves the other worker's alone.
    await workers.removeWorker(second.sessionId);
    const alphaClone = codebase.clonePath({ org: "contoso", project: "Proj", repo: "alpha" });
    assert.ok(!existsSync(second.cwd));
    assert.equal(git(alphaClone, "branch", "--list", "harness.user/some-work-needed/some-work-needed-worker-2"), "");
    assert.ok(existsSync(alphaTree.path));
    assert.deepEqual(await store.listWorktrees({ sessionId: second.sessionId }), []);

    // The next worker on the domain doesn't reuse the removed one's number.
    firstTurn = null;
    const third = await workers.startWorker({ domainId: domain.id });
    assert.equal(third.label, "some-work-needed-worker-3", "a removed worker's number isn't used again");
    await until(async () => (await store.getWorker(third.sessionId)).state === "turnDone", "the third worker's turn");
    await workers.removeWorker(third.sessionId);

    // A second domain with the same title gets a numbered folder.
    firstTurn = null;
    const twin = await today.createDomainFromInput({ title: "some work needed" }, ["contoso"], { domainRoot: cfg.domainRoot, requireFolder: true });
    assert.equal(twin.domain.folder, join(domainRoot, "some-work-needed-2"));
    assert.equal(twin.worker.label, "some-work-needed-2-worker-1", "named for its own numbered folder");

    // A worker the user asks to start another: a folder beside its own, the same setup, its instructions passed on.
    const twinSession = sessions.find((s) => s.sessionId === twin.worker.sessionId);
    const asked = await twinSession.tool("domain_start_worker")({ instructions: "Take the tests." });
    const sibling = sessions.at(-1);
    const sibRow = await store.getWorker(sibling.sessionId);
    assert.equal(sibRow.label, "some-work-needed-2-worker-2");
    assert.equal(sibRow.cwd, join(twin.domain.folder, sibRow.label));
    assert.equal(asked, `Started ${sibRow.label} in ${sibRow.cwd}. It works beside you on this domain and reads note.md: add what it needs to know there.`);
    assert.equal(sibRow.domainId, twin.domain.id);
    await until(() => sibling.sent.length, "the sibling's first turn");
    assert.match(sibling.sent[0], /^Set up your workspace/, "it gets the same setup as one the user starts");
    assert.match(sibling.sent[0], /Instructions from some-work-needed-2-worker-1, another worker on this domain, passing on what the user asked:\nTake the tests\.$/);
    assert.equal(sibling.displayed[0], "Take the tests.");
    await until(async () => (await store.getWorker(sibling.sessionId)).state === "turnDone", "the sibling's turn");
    await workers.removeWorker(sibling.sessionId);

    // A branch already on origin isn't reused: the new one gets a number.
    const pushedFrom = join(root, "pushed");
    git(root, "clone", "-q", remoteOf.alpha, pushedFrom);
    git(pushedFrom, "push", "-q", "origin", "HEAD:refs/heads/harness.user/some-work-needed-2/birch");
    const reused = await codebase.addWorktree({
        repo: { org: "contoso", project: "Proj", repo: "alpha" },
        workerFolder: twin.worker.cwd,
        domainName: "some-work-needed-2",
        workerName: "birch",
    });
    assert.equal(reused.branch, "harness.user/some-work-needed-2/birch-2");
    await codebase.removeWorktree(reused);

    // No folder anywhere: the page asks for one; the Lead's path makes a domain without one.
    await assert.rejects(today.createDomainFromInput({ title: "Loose" }, ["contoso"], { domainRoot: "", requireFolder: true }), /Choose where the domain's folder goes/);
    await assert.rejects(today.createDomainFromInput({ title: "Relative" }, ["contoso"], { domainRoot: "domains" }), /full path/);
    const loose = await today.createDomainFromInput({ title: "Loose" }, ["contoso"], { domainRoot: "" });
    assert.equal(loose.domain.folder, null);
    assert.equal(loose.worker, null);

    // ---- removing the domain wipes its folder, worktrees and branches; Artifacts stay ----
    await workers.removeDomain(domain.id);
    await workers.removalsIdle();
    assert.equal(await store.getDomain(domain.id), null);
    assert.ok(!existsSync(domain.folder), "the domain's folder is gone");
    assert.equal(git(alphaClone, "branch", "--list", "harness.user/*"), "", "its branches are gone");
    assert.ok(!git(alphaClone, "worktree", "list").includes("some-work-needed"), "git forgot the worktrees");
    assert.deepEqual(await store.listWorktrees({ domainId: domain.id }), []);
    assert.ok(removed.includes(worker.sessionId), "its Copilot session was deleted");
    const record = JSON.parse(readFileSync(join(store.domainDir(domain.id), "domain.json"), "utf8"));
    assert.equal(record.folder, domain.folder);
    assert.deepEqual(record.worktrees.map((w) => w.repo), ["contoso/Proj/alpha", "contoso/Proj/beta"]);
    assert.ok(existsSync(join(store.artifactsDir(domain.id), "note.md")), "the Artifacts stay");
    assert.ok(existsSync(twin.domain.folder), "the other domain's folder is untouched");

    // ---- an older domain without a folder: a worker in the user's own folder, never deleted ----
    const legacyFolder = join(root, "repos", "mine");
    mkdirSync(legacyFolder, { recursive: true });
    const legacy = await store.createDomain({ title: "Old style" });
    assert.equal(legacy.domain.folder, null);
    const old = await workers.startWorker({ domainId: legacy.domain.id, cwd: legacyFolder, prompt: "Look around." });
    assert.equal(old.cwd, legacyFolder);
    assert.equal(old.label, "old-style-worker-1", "a domain without a folder is named from its title");
    assert.ok(!sessions.at(-1).config.tools.some((t) => t.name === "domain_workspace"), "no repositories to set up");
    await until(async () => (await store.getWorker(old.sessionId)).state === "turnDone", "the legacy turn");
    await workers.removeWorker(old.sessionId);
    assert.ok(existsSync(legacyFolder), "the user's own folder stays");
    await assert.rejects(workers.startWorker({ domainId: legacy.domain.id, prompt: "x" }), /full path/);

    // A folder outside the domain's folder is never deleted, whatever a row says.
    assert.equal(codebase.removeFolder("C:\\"), "Left C:\\ alone: it's not a folder the app made.");
    assert.ok(codebase.isInside(join(domainRoot, "a", "b"), domainRoot));
    assert.ok(!codebase.isInside(domainRoot, domainRoot));
    assert.ok(!codebase.isInside(join(root, "elsewhere"), domainRoot));

    console.log("jarvis-codebase harness: ok");
} finally {
    await workers.closeAllWorkers().catch(() => undefined);
    await workers.removalsIdle().catch(() => undefined);
    closeDb();
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
