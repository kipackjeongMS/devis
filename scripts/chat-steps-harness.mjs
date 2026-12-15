// The tools and skills each chat turn used: how the transcript groups them between messages,
// how the Lead merges the group still open, and how the Lead, worker and reviewer chats show them.
import assert from "node:assert/strict";

const tx = await import("../chat-transcript.mjs");
const steps = await import("../web/chatSteps.js");
const pane = await import("../web/chatPane.js");
const model = await import("../web/domainChatModel.js");
const reviewer = await import("../web/reviewerChatModel.js");

let n = 0;
const at = (s) => `2026-01-01T00:00:${String(s).padStart(2, "0")}Z`;
const ev = (type, data = {}, over = {}) => ({ id: `e${++n}`, type, timestamp: at(n), data, ...over });
const user = (content, extra = {}) => ev("user.message", { content, ...extra });
const say = (content, messageId = `a${n + 1}`) => ev("assistant.message", { content, messageId });
const start = (toolCallId, toolName, args = {}, extra = {}) => ev("tool.execution_start", { toolCallId, toolName, arguments: args, ...extra });
const done = (toolCallId, success = true) => ev("tool.execution_complete", { toolCallId, success });

// ---- the transcript ----
{
    const text = "The change is already checked in. No further action is needed.";
    const complete = ev("session.task_complete", { summary: text, success: true });
    const onlyTools = [user("Is that done?"), start("status", "domain_status", { text: "Checked in" }), done("status"),
        start("complete", "task_complete", { summary: text }), done("complete")];
    const t = new tx.ChatTranscript();
    for (const e of onlyTools) t.add(e);
    assert.ok(!t.messages().some(m => m.content === text), "tool arguments are not authoritative replies");
    t.add(complete);
    assert.equal(t.completedSummary, text, "the completion record stays available separately");
    assert.equal(t.messages().at(-1).content, text, "a tools-only turn has a visible answer");
    const direct = say("Yes. It's already checked in.");
    for (const order of [[complete, direct], [direct, complete]]) {
        const messages = tx.chatMessagesFromEvents([...onlyTools, ...order]);
        assert.deepEqual(messages.filter(m => m.role === "assistant" && !m.steps).map(m => m.content), [direct.data.content]);
    }
    for (const rejected of [{ success: false }, { outcome: "blocked" }, { outcome: "continue" }]) {
        assert.ok(!tx.chatMessagesFromEvents([...onlyTools, ev("session.task_complete", { summary: text, ...rejected })]).some(m => m.content === text));
    }
    const followup = user("What about the next item?");
    const commentary = ev("assistant.message", { content: "I'll check.", phase: "commentary" });
    const sub = ev("session.task_complete", { summary: "Private subagent result", success: true }, { agentId: "sub" });
    const log = tx.chatMessagesFromEvents([user("Hi"), say("Hi!"), followup, commentary, sub, complete]);
    assert.deepEqual(log.map(m => m.content), ["Hi", "Hi!", followup.data.content, "I'll check.", text]);
    assert.deepEqual(t.messages(), tx.chatMessagesFromEvents([...onlyTools, complete]), "live and reopened chats agree");
}
{
    // Claude Opus 5.5 returns words written next to a tool call as a thinking block, so the
    // messages carrying domain_status and task_complete have no content: the summary is the answer.
    const answer = "## Skills\n\n" + Array.from({ length: 40 }, (_, i) => `- skill-${i}`).join("\n");
    const carrier = (toolName) => ev("assistant.message", { content: "", messageId: `m${n + 1}`,
        toolRequests: [{ toolCallId: `${toolName}-${n + 1}`, name: toolName }],
        reasoningText: "I have 40 skills; happy to walk through any of them." });
    const events = [user("List all the skills you have"),
        carrier("domain_status"), start("ds", "domain_status", { text: "Listed skills" }), done("ds"),
        carrier("task_complete"), start("tc", "task_complete", { summary: answer }), done("tc"),
        ev("session.task_complete", { summary: answer, success: true })];
    const live = new tx.ChatTranscript();
    for (const e of events) live.add(e);
    const reopened = tx.chatMessagesFromEvents(events);
    for (const log of [live.messages(), reopened]) {
        assert.equal(log.at(-1).content, answer, "the whole summary is the visible answer");
        assert.ok(!log.some(m => m.content.includes("happy to walk through")), "the progress-note summary is not shown");
    }
    const last = say("Here they are.");
    const answered = tx.chatMessagesFromEvents([...events.slice(0, 4), last, ...events.slice(4)]);
    assert.ok(!answered.some(m => m.content === answer), "an answer on its own still wins over the summary");
}
{
    const body = "\nDraft <literal> & **not Markdown**\n" + "full body ".repeat(300);
    const review = { kind: "teams", recipient: "river@example.test", body };
    const began = start("draft", "review_with_user", review);
    const events = [user("Draft a message"), began];
    assert.ok(!tx.chatMessagesFromEvents(events).some(m => m.review), "the pending card already shows the draft");
    const outcome = "Not sent. You chose to send it yourself.";
    const completed = ev("tool.execution_complete", { toolCallId: "draft", success: true, result: { content: `Review result: ${outcome}` } });
    assert.ok(!tx.chatMessagesFromEvents([...events, { ...completed, data: { ...completed.data, result: { content: "This turn cannot ask for a review." } } }]).some(m => m.review));
    events.push(completed, completed, say("Done."));
    const live = new tx.ChatTranscript();
    for (const e of events) live.add(e);
    const log = tx.chatMessagesFromEvents(events);
    assert.deepEqual(model.withTurn(log, model.noteTurn([], live.messages(), 1)), log, "poll and reopen agree");
    assert.deepEqual(log.filter(m => m.review).map(m => m.review), [review]);
    assert.equal(log.at(-2).content, outcome);
}
{
    const events = [
        user("fix the build"),
        say(""), // a carrier for tool calls: no words
        start("t1", "powershell", { command: "npm run build", description: "Build the app" }),
        done("t1"),
        start("t2", "view", { path: "C:\\repo\\src\\deep\\er\\file.ts" }),
        done("t2", false),
        start("t3", "skill", { skill: "no-ai-slop" }),
        done("t3"),
        say("Found it."),
        start("t4", "grep", { pattern: "TODO" }),
        done("t4"),
        say("Fixed."),
    ];
    const list = tx.chatMessagesFromEvents(events);
    assert.deepEqual(
        list.map((m) => (m.steps ? `steps:${m.steps.map((s) => s.name).join(",")}` : `${m.role}:${m.content}`)),
        ["user:fix the build", "steps:powershell,view,no-ai-slop", "assistant:Found it.", "steps:grep", "assistant:Fixed."],
        "a carrier with no words doesn't close the group; a reply with words does"
    );
    const [, group] = list;
    assert.equal(group.id, "steps-t1", "a group takes its first call's id");
    assert.equal(group.role, "assistant");
    assert.equal(group.content, "");
    assert.equal(group.timestamp, events[2].timestamp, "and its time");
    assert.deepEqual(group.steps[0], { id: "t1", kind: "tool", name: "powershell", detail: "Build the app", status: "done" });
    assert.equal(group.steps[1].status, "failed", "success: false is a failure");
    assert.equal(group.steps[1].detail, "…/deep/er/file.ts", "a long path keeps its last segments");
    assert.deepEqual(group.steps[2], { id: "t3", kind: "skill", name: "no-ai-slop", status: "done" }, "the skill tool shows the skill it loaded");
}
{
    // Your next message closes the group; the app's own messages don't.
    const list = tx.chatMessagesFromEvents([
        user("go"),
        start("t1", "glob", { pattern: "*.ts" }),
        user("[system notice]", { source: "system" }),
        start("t2", "view", { path: "a.ts" }),
        user("and this"),
        start("t3", "view", { path: "b.ts" }),
    ]);
    assert.deepEqual(
        list.map((m) => (m.steps ? m.steps.map((s) => s.id).join(",") : m.content)),
        ["go", "t1,t2", "and this", "t3"]
    );
    assert.equal(list[3].steps[0].status, "running", "a call without its end is still running");
}
{
    // A stop: running calls read stopped, and the next call opens a new group.
    const t = new tx.ChatTranscript();
    t.add(user("go"));
    t.add(start("t1", "powershell", { command: "sleep 100" }));
    t.add(start("t2", "view", { path: "x" }));
    t.add(done("t2"));
    assert.equal(t.openGroup().steps.length, 2);
    const stopped = t.add(ev("abort", { reason: "user" }));
    assert.equal(stopped.id, "steps-t1", "abort returns the group it stopped");
    assert.equal(t.openGroup(), null, "and closes it");
    t.add(start("t3", "grep", { pattern: "x" }));
    const list = t.messages();
    assert.deepEqual(list[1].steps.map((s) => s.status), ["stopped", "done"]);
    assert.equal(list[2].id, "steps-t3");
    // A repeated start (a replayed event) adds nothing; a late end doesn't undo a stop.
    t.add(start("t3", "grep", { pattern: "x" }));
    t.add(done("t1"));
    assert.equal(t.messages()[2].steps.length, 1);
    assert.equal(t.messages()[1].steps[0].status, "stopped");
    // Copies: changing what messages() or openGroup() gave back doesn't change the transcript.
    t.messages()[2].steps[0].status = "failed";
    t.openGroup().steps.push({ id: "x" });
    assert.equal(t.messages()[2].steps.length, 1);
    assert.equal(t.messages()[2].steps[0].status, "running");
}
{
    // Sub-agents' calls stay out; the domain call that ran the sub-agent stays in.
    const list = tx.chatMessagesFromEvents([
        user("research"),
        start("t1", "task", { description: "Explore the repo", prompt: "..." }),
        start("s1", "grep", { pattern: "a" }, { parentToolCallId: "t1" }),
        ev("tool.execution_start", { toolCallId: "s2", toolName: "view", arguments: {} }, { agentId: "sub" }),
        ev("assistant.message", { content: "sub-agent words", messageId: "sa" }, { agentId: "sub" }),
        done("t1"),
        say("Done."),
    ]);
    assert.deepEqual(list.map((m) => m.steps?.map((s) => `${s.name}:${s.detail}`).join(",") ?? m.content), ["research", "task:Explore the repo", "Done."]);
}

// ---- what a call worked on ----
assert.equal(tx.stepDetail("powershell", { command: "git status" }), "git status", "a command without a description");
assert.equal(tx.stepDetail("powershell", { command: "x" }, "git status --short"), "git status --short", "the shell's display command beats the raw one");
assert.equal(tx.stepDetail("powershell", { description: "Check", command: "x" }, "y"), "Check", "the description beats both");
assert.equal(tx.stepDetail("grep", { pattern: "a  b\n c", path: "src" }), "a b c", "the pattern comes before the path; whitespace folds");
assert.equal(tx.stepDetail("view", { path: "src/a.ts" }), "src/a.ts", "a short path stays whole");
assert.equal(tx.stepDetail("web_fetch", { url: "https://example.com/" }), "https://example.com/");
assert.equal(tx.stepDetail("whatever", { count: 3 }), "", "nothing that fits");
assert.equal(tx.stepDetail("whatever", null), "");
const long = tx.stepDetail("web_search", { query: "q".repeat(300) });
assert.equal(long.length, 120);
assert.ok(long.endsWith("…"));

// ---- the Lead's open group ----
{
    const a = { id: "u1", role: "user", content: "go", timestamp: at(1) };
    const old = { id: "steps-t1", role: "assistant", content: "", timestamp: at(2), steps: [{ id: "t1", kind: "tool", name: "view", status: "running" }] };
    const grown = { ...old, steps: [{ ...old.steps[0], status: "done" }, { id: "t2", kind: "tool", name: "grep", status: "running" }] };
    const list = [a, old];
    assert.equal(tx.withOpenSteps(list, null), list, "nothing open: the same list");
    assert.deepEqual(tx.withOpenSteps(list, grown), [a, grown], "the open group replaces the one read earlier");
    assert.deepEqual(list[1], old, "without touching the list it was given");
    assert.deepEqual(tx.withOpenSteps([a], grown), [a, grown], "or joins at the end");
}

// ---- the row ----
const s = (name, status = "done", over = {}) => ({ id: `${name}-${status}`, kind: "tool", name, status, ...over });
{
    const list = [s("powershell"), s("view"), s("view", "failed"), s("no-ai-slop", "done", { kind: "skill" })];
    assert.equal(steps.stepsLabel(list, false), "Used 3 tools · 1 skill");
    assert.equal(steps.stepsLabel([s("view")], true), "Using 1 tool");
    assert.equal(steps.stepsLabel([s("x", "done", { kind: "skill" })], false), "Used 1 skill");
    assert.equal(steps.stepsNames(list), "powershell, view, no-ai-slop", "distinct, in first-used order");
    assert.equal(steps.stepsNames(["a", "b", "c", "d", "e", "f"].map((x) => s(x))), "a, b, c, d +2");
    assert.equal(steps.stepsSig(undefined), "");
    assert.equal(steps.stepsSig([]), "");
    assert.equal(steps.stepsSig(list), "4.ddfd");
    assert.equal(steps.stepsSig(list, true), "L4.ddfd");

    const html = steps.stepsHtml(list, { key: "m:g1" });
    assert.match(html, /^<details class="chat-steps" data-key="m:g1" data-v="4\.ddfd" data-steps="m:g1">/, "closed by default, keyed and versioned");
    assert.match(html, /class="chat-steps-count">Used 3 tools · 1 skill</);
    assert.match(html, /class="chat-steps-names">powershell, view, no-ai-slop</);
    assert.match(html, /class="chat-steps-failed">1 failed</);
    assert.equal((html.match(/<li class="chat-step /g) || []).length, 4, "one line per call");
    assert.match(html, /<li class="chat-step failed">[\s\S]*?<span class="chat-step-state">Failed<\/span>/);
    assert.match(html, /<code class="chat-step-name">no-ai-slop<\/code><span class="chat-step-kind">skill<\/span>/);
    assert.match(html, /ic-sparkle/, "a skill has the sparkle");
    assert.match(html, /ic-terminal/, "a shell has the terminal");
    assert.doesNotMatch(html, /spinner/);

    const esc = steps.stepsHtml([s("<b>", "done", { detail: `"x" & <y>` })], { key: "m:<k>" });
    assert.match(esc, /data-key="m:&lt;k&gt;"/);
    assert.match(esc, /<code class="chat-step-name">&lt;b&gt;<\/code>/);
    assert.match(esc, /title="&quot;x&quot; &amp; &lt;y&gt;">&quot;x&quot; &amp; &lt;y&gt;</);

    const running = [s("view"), s("powershell", "running")];
    const live = steps.stepsHtml(running, { key: "m:g2", live: true });
    assert.match(live, /class="chat-steps live"/);
    assert.match(live, /data-v="L2\.dr"/);
    assert.match(live, /Using 2 tools/);
    assert.match(live, /<li class="chat-step running">[\s\S]*class="spinner"/);
    const after = steps.stepsHtml(running, { key: "m:g2" });
    assert.match(after, /Used 2 tools/);
    assert.match(after, /<li class="chat-step stopped">[\s\S]*Stopped/, "a call still running once the turn isn't live never finished");
    assert.doesNotMatch(after, /spinner/);
}
{
    // A row the user opens stays open across repaints, and its version says so.
    const row = Object.assign(new EventTarget(), { open: true, dataset: { steps: "m:open", v: "1.d" } });
    steps.wireSteps(row);
    steps.wireSteps(row); // once is enough
    row.dispatchEvent(new Event("toggle"));
    assert.equal(row.dataset.v, "1.do");
    assert.match(steps.stepsHtml([s("view")], { key: "m:open" }), /data-v="1\.do" data-steps="m:open" open>/);
    row.open = false;
    row.dispatchEvent(new Event("toggle"));
    assert.equal(row.dataset.v, "1.d");
    assert.doesNotMatch(steps.stepsHtml([s("view")], { key: "m:open" }), / open>/);
}

// ---- the Lead and worker log ----
{
    const u = { id: "u1", role: "user", content: "go", timestamp: at(1) };
    const g = { id: "steps-t1", role: "assistant", content: "", timestamp: at(2), steps: [s("view"), s("grep", "running")] };
    const r = { id: "a1", role: "assistant", content: "Done.", timestamp: at(3) };
    assert.match(pane.messageHtml(g), /^<details class="chat-steps" data-key="m:steps-t1"/, "a steps message is a steps row");
    assert.match(pane.messageHtml(g, "", true), /chat-steps live/);

    const item = (message) => ({ type: "message", message });
    const busy = { items: [item(u), item(g)], busy: true, thinking: "Using grep…" };
    const parts = pane.chatLogParts(busy);
    assert.match(parts.history, /chat-steps live/, "the last row of a busy turn is live");
    assert.match(parts.history, /Using 2 tools/);
    assert.match(parts.tail, /Using grep…/, "the thinking line stays");
    assert.doesNotMatch(pane.chatLogParts({ ...busy, busy: false }).history, /live/, "not once the turn is over");
    assert.doesNotMatch(pane.chatLogParts({ ...busy, items: [item(u), item(g), item(r)] }).history, /chat-steps live/, "nor once a reply follows it");
    assert.doesNotMatch(pane.chatLogParts({ ...busy, sending: "next" }).history, /chat-steps live/, "nor while the message just sent isn't in yet: the row is the last turn's");

    const grown = { ...g, steps: [s("view"), s("grep"), s("edit", "running")] };
    assert.notEqual(pane.chatLogSig(busy), pane.chatLogSig({ ...busy, items: [item(u), item(grown)] }), "a new call repaints");
    const finished = { ...g, steps: [s("view"), s("grep")] };
    assert.notEqual(pane.chatLogSig(busy), pane.chatLogSig({ ...busy, items: [item(u), item(finished)] }), "so does a call ending");
}

// ---- a worker's turn, read live ----
{
    const g1 = { id: "steps-t1", role: "assistant", content: "", timestamp: at(2), steps: [s("view", "running")] };
    const g2 = { ...g1, steps: [s("view"), s("grep", "running")] };
    let seen = model.noteTurn([], [g1], 100);
    seen = model.noteTurn(seen, [g2], 200);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].seenAt, 100, "a grown group keeps when it was first seen");
    assert.equal(seen[0].steps.length, 2, "and takes its new calls");
    // The transcript was read while the group had one call; the live read has two.
    const u = { id: "u1", role: "user", content: "go", timestamp: at(1) };
    const merged = model.withTurn([u, g1], seen);
    assert.deepEqual(merged.map((m) => m.steps?.length ?? 0), [0, 2], "the live group replaces the one read earlier");
    assert.ok(!("seenAt" in merged[1]));
    const same = [u, g2];
    assert.equal(model.withTurn(same, seen), same, "the same group: the transcript as it is");
    assert.deepEqual(model.settleSeen(seen, same, 0), [], "and the transcript settles it");

    // The message being sent shows until the transcript has it, even with steps after it.
    const sent = { text: "go", at: Date.parse(at(1)) };
    assert.equal(model.pendingShown([u, g2], sent), false);
    assert.equal(model.pendingShown([g2], sent), true);
}

// ---- the reviewer chat ----
{
    const u = { id: "u1", role: "user", content: "check this", timestamp: at(1) };
    const g = { id: "steps-t1", role: "assistant", content: "", timestamp: at(2), steps: [s("view", "running")] };
    const chat = { messages: [u, g], pending: true, partial: "", error: null };
    const items = reviewer.chatItems(chat, "check this");
    assert.deepEqual(items.map((i) => i.kind), ["user", "steps", "thinking"]);
    assert.equal(items[1].live, true);
    assert.equal(reviewer.chatItems({ ...chat, pending: false })[1].live, false);
    const next = reviewer.chatItems(chat, "and this?");
    assert.deepEqual(next.map((i) => i.kind), ["user", "steps", "user", "thinking"], "the message just sent shows after the last turn");
    assert.equal(next[1].live, false, "whose steps aren't live");
    const grown = { ...g, steps: [s("view"), s("grep", "running")] };
    assert.notEqual(reviewer.chatFingerprint(chat), reviewer.chatFingerprint({ ...chat, messages: [u, grown] }), "a new call repaints");
    assert.notEqual(reviewer.chatFingerprint(chat), reviewer.chatFingerprint({ ...chat, messages: [u, { ...g, steps: [s("view")] }] }), "so does a call ending");
}

console.log("chat-steps harness: ok");
