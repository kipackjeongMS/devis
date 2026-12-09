import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";

const root = mkdtempSync(join(tmpdir(), "devis-side-harness-"));
process.env.ADO_PR_OPS_DB_PATH = join(root, "store.db");
process.env.ADO_PR_OPS_JARVIS_DIR = root;
const { closeDb } = await import("../store.mjs");
const { savedAsideForks, setMeta } = await import("../jarvis-store.mjs");
const { askFork, asideActivity, closeAllAsides, endAsideThread, endParentAsides, recoverAsideForks, setAsideRuntime, sideInvocation } = await import("../side-sessions.mjs");
const { fakeAsides } = await import("./fake-aside.mjs");
const { runReply, stopReply } = await import("../reply-turns.mjs");
const initial = [{ type: "user.message", data: { content: "Remember the blue door." } }];
const parent = { sessionId: randomUUID(), getEvents: async () => initial };
const ticket = randomUUID();
let parentModel = "parent-model";
const config = async () => ({
    model: parentModel,
    reasoningEffort: "low",
    tools: [{ name: "fixture", handler: (_, invocation) => `${invocation.sessionId}:${sideInvocation.getStore().parent}` }],
    mcpServers: { fixtures: { type: "http", url: "http://localhost/test", tools: ["read"] } },
    skillDirectories: ["fixture-skills"],
    onPermissionRequest: (req) => ({ kind: req.kind === "read" ? "approve-once" : "reject" }),
});
let started;
const waiting = new Promise((resolve) => { started = resolve; });
let cancelled = false;
const { forks, released, removed, sent } = fakeAsides(async (_parent, prompt, options, id, fork) => {
    assert.deepEqual(options.mcpServers, (await config()).mcpServers);
    assert.deepEqual(options.skillDirectories, ["fixture-skills"]);
    if (prompt === "Second") assert.equal(options.model, "parent-model", "repainting the parent cannot switch an existing fork");
    if (prompt === "Local") {
        assert.equal(options.model, "local-model");
        assert.equal(options.reasoningEffort, "high");
        assert.equal(fork.model, "local-model", "the answering handle actually switched");
        assert.equal(fork.effort, "high");
    }
    assert.equal(await options.tools[0].handler({}, { sessionId: id }), `${parent.sessionId}:${parent.sessionId}`);
    assert.equal((await options.onPermissionRequest({ kind: "shell" }, { sessionId: id })).kind, "reject");
    if (prompt === "Wait") {
        started();
        return options.onUserInputRequest({ question: "Approve?" }, { sessionId: id });
    }
    return `${fork.events[0].data.content} ${fork.prompts.join("|")}`;
});
try {
    const empty = { ...parent, getEvents: async () => [] };
    await assert.rejects(askFork(empty, config, "go", ticket), /nothing in this chat/);
    assert.equal(forks.size, 0);
    const first = await askFork(parent, config, "First", ticket);
    assert.match(first, /blue door.*First/);
    assert.equal(asideActivity().length, 0);
    const [child] = forks.keys();
    assert.notEqual(child, parent.sessionId);
    assert.deepEqual(released, [child], "idle disconnect does not delete the thread");
    assert.deepEqual((await savedAsideForks()).map(({ id, parent }) => [id, parent]), [[child, parent.sessionId]]);
    parentModel = "changed-parent";
    assert.match(await askFork(parent, config, "Second", ticket, "Duplicated history"), /First\|Second$/);
    assert.deepEqual(released, [child, child], "follow-up resumed the same child without re-sending history");
    await askFork(parent, config, "Local", ticket, "Local", { selection: { model: "local-model", effort: "high" } });
    assert.equal(parentModel, "changed-parent");
    // Images go to the fork as file attachments with the question; a question without them carries none.
    const shot = [{ type: "file", path: "C:\\images\\shot.png", displayName: "shot.png" }];
    await askFork(parent, config, "Look", ticket, "Look", { attachments: shot });
    assert.deepEqual(sent.at(-1), { id: child, prompt: "Look", attachments: shot });
    assert.equal(sent.find((s) => s.prompt === "Local").attachments, undefined);
    const other = { ...parent, sessionId: randomUUID() };
    await assert.rejects(askFork(other, config, "Crossed", ticket), /different or closed/);
    await endAsideThread(other.sessionId, ticket);
    assert.equal(forks.size, 1, "another parent cannot retire this fork");

    const replyId = randomUUID();
    const pending = runReply(replyId, signal => askFork(parent, async () => ({ ...await config(), onUserInputRequest: () => {
        const { signal } = sideInvocation.getStore();
        return new Promise((_, reject) => signal.addEventListener("abort", () => { cancelled = true; reject(Error("cancelled")); }, { once: true }));
    } }), "Wait", ticket, "Wait", { signal }));
    const aborted = assert.rejects(pending, /Response stopped/i);
    await waiting;
    assert.equal(asideActivity().length, 1, "active side work keeps the service alive");
    // Elaborate has the same verified PR identity as /btw, but a separate fork and model.
    const finding = randomUUID();
    const answer = await askFork(parent, config, "Finding", finding, "Finding with history", {
        lane: "elaborate", selection: { model: "finding-model", effort: "low" },
    });
    assert.match(answer, /blue door.*Finding with history/);
    const findingChild = [...forks.keys()].find((id) => id !== child);
    assert.equal(forks.get(findingChild).model, "finding-model");
    assert.equal(forks.get(child).model, "local-model");
    assert.ok(!forks.get(child).prompts.includes("Finding with history"));
    await assert.rejects(askFork(parent, config, "Cross lane", finding), /different or closed/);
    await endAsideThread(parent.sessionId, finding);
    await assert.rejects(askFork(parent, config, "Race", ticket), /still being answered/);
    stopReply(replyId);
    await aborted;
    assert.ok(cancelled, "pending question was cancelled");
    assert.match(await askFork(parent, config, "Continue", ticket), /First.*Continue/, "stopping keeps the original fork and its history");
    await Promise.all([endAsideThread(parent.sessionId, ticket), endAsideThread(parent.sessionId, ticket)]);
    assert.deepEqual(removed, [findingChild, child], "duplicate end deletes only once");
    assert.deepEqual(await savedAsideForks(), []);
    await assert.rejects(askFork(parent, config, "Late old ask", ticket), /closed/);

    // At 24 hours since the answer (not before), a fork with no more activity is reclaimed.
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
        await askFork(parent, config, "Expiry", randomUUID());
        const [idle] = forks.keys();
        mock.timers.tick(24 * 60 * 60_000 - 1);
        assert.ok(forks.has(idle));
        mock.timers.tick(1);
        await new Promise((resolve) => setImmediate(resolve));
        assert.ok(!forks.has(idle));
    } finally { mock.timers.reset(); }

    await askFork(parent, config, "New", randomUUID());
    await endParentAsides(parent.sessionId);
    assert.equal(forks.size, 0);
    const orphan = randomUUID();
    forks.set(orphan, {});
    await setMeta(`btw-fork:${orphan}`, parent.sessionId);
    await recoverAsideForks();
    assert.ok(removed.includes(orphan), "startup reclaims a recorded abandoned child");
    assert.ok(!removed.includes(parent.sessionId));
    assert.deepEqual(await savedAsideForks(), []);
    console.log("side sessions harness: ok");
} finally {
    await closeAllAsides();
    setAsideRuntime(null);
    closeDb();
    rmSync(root, { recursive: true, force: true });
}
