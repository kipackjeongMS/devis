import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const { askReviewerAside, chatMessagesFromEvents, ensureInteractiveMode, REVIEW_TASK_LABEL } = await import("../reviewer-session.mjs");
const { askAside, asideHistory, asidePrompt } = await import("../chat-commands.mjs");
const { chatItems, chatFingerprint } = await import("../web/reviewerChatModel.js");
const { SIDE_TURNS_KEPT, addSideTurn, asideQuestion, newSideThread, nextSideTurn, sideBusy, sideFingerprint, sideHistory, sideThreadFor } =
    await import("../web/sideChatModel.js");

// ---- server: session events -> chat messages ----
const events = [
    { id: "e1", type: "session.start", data: {} },
    {
        id: "e2",
        type: "user.message",
        timestamp: "t1",
        data: { content: "===REVIEW TASK START===\nsecret PR data", source: "user" },
    },
    { id: "e3", type: "assistant.message", timestamp: "t2", data: { messageId: "m1", content: "Looking" } },
    { id: "e4", type: "assistant.message", timestamp: "t2", data: { messageId: "m1", content: " now." } },
    {
        id: "e5",
        type: "assistant.message",
        agentId: "sub",
        data: { messageId: "m2", content: "sub-agent chatter" },
    },
    {
        id: "e6",
        type: "assistant.message",
        data: { messageId: "m3", content: "tool chatter", parentToolCallId: "call-1" },
    },
    { id: "e7", type: "user.message", data: { content: "system nudge", source: "system" } },
    { id: "e8", type: "assistant.message", data: { messageId: "m4", content: "   " } },
    { id: "e9", type: "user.message", timestamp: "t3", data: { content: "Why is line 4 risky?" } },
    { id: "e10", type: "assistant.message", timestamp: "t4", data: { messageId: "m5", content: "Because." } },
];
const messages = chatMessagesFromEvents(events);
assert.deepEqual(
    messages.map((m) => [m.role, m.content]),
    [
        ["user", REVIEW_TASK_LABEL],
        ["assistant", "Looking now."],
        ["user", "Why is line 4 risky?"],
        ["assistant", "Because."],
    ],
);
assert.ok(!JSON.stringify(messages).includes("secret PR data"), "the raw review task is never exposed");

// ---- server: resumed autopilot sessions are switched to interactive ----
// sendAndWait ignores autopilot-mode session.idle, so a chat turn would never settle.
function fakeModeSession(mode) {
    const calls = [];
    return {
        calls,
        rpc: {
            mode: {
                get: async () => mode,
                set: async (params) => {
                    calls.push(params);
                    mode = params.mode;
                    return { status: "applied", modelChanged: false, modeApplied: true };
                },
            },
        },
    };
}
const autopilot = fakeModeSession("autopilot");
await ensureInteractiveMode(autopilot);
assert.deepEqual(autopilot.calls, [{ mode: "interactive", expectedMode: "autopilot" }]);
const interactive = fakeModeSession("interactive");
await ensureInteractiveMode(interactive);
assert.deepEqual(interactive.calls, [], "an interactive session is left alone");

// ---- web: chat -> render items ----
const settled = { messages, pending: false, partial: "", error: null };
assert.deepEqual(
    chatItems(settled).map((item) => item.kind),
    ["task", "assistant", "user", "assistant"],
);
assert.equal(chatItems(settled)[0].text, REVIEW_TASK_LABEL);

const streaming = { ...settled, pending: true, partial: "Partial **answer**" };
const streamingItems = chatItems(streaming);
assert.deepEqual(streamingItems.at(-1), { kind: "assistant", text: "Partial **answer**", streaming: true });

const thinking = chatItems({ ...settled, pending: true, partial: "" });
assert.deepEqual(thinking.at(-1), { kind: "thinking", text: "" });

// A message sent this turn but not yet in the session history is shown optimistically.
const optimistic = chatItems({ ...settled, pending: true, partial: "" }, "Follow-up?");
assert.deepEqual(
    optimistic.slice(-2).map((item) => [item.kind, item.text]),
    [
        ["user", "Follow-up?"],
        ["thinking", ""],
    ],
);
// ...but not duplicated once the history contains it.
const echoed = {
    messages: [...messages, { id: "u9", role: "user", content: "Follow-up?", timestamp: "t5" }],
    pending: true,
    partial: "",
    error: null,
};
assert.equal(chatItems(echoed, "Follow-up?").filter((item) => item.text === "Follow-up?").length, 1);

assert.notEqual(chatFingerprint(settled), chatFingerprint(streaming));
assert.equal(chatFingerprint(settled), chatFingerprint({ ...settled }));

// ---- web: the /btw side chat's model ----
assert.equal(asideQuestion("/btw why line 4?"), "why line 4?");
assert.equal(asideQuestion("  /BTW  multi\nline "), "multi\nline");
assert.equal(asideQuestion("/btw"), "", "no question yet: just opens the side chat");
assert.equal(asideQuestion("/btwx hi"), null);
assert.equal(asideQuestion("by the way /btw hi"), null, "only a leading /btw is a side question");
// Side questions stay out of the conversation's own items.
assert.deepEqual(chatItems(settled).map((item) => item.kind), ["task", "assistant", "user", "assistant"]);

const thread = newSideThread("s1");
assert.equal(sideThreadFor(thread, "s1"), thread, "same session: same thread");
assert.equal(sideThreadFor(thread, ""), thread, "session not known yet: keep it");
assert.notEqual(sideThreadFor(thread, "s2"), thread, "another session: a new thread");
const adopted = newSideThread("");
assert.equal(sideThreadFor(adopted, "s3"), adopted);
assert.equal(adopted.owner, "s3", "an ownerless thread takes the first session it sees");

// One out at a time, in order; the rest wait.
const first = addSideTurn(thread, "first?");
const second = addSideTurn(thread, "second?");
assert.equal(nextSideTurn(thread), first);
first.state = "asking";
assert.equal(nextSideTurn(thread), null, "one at a time");
assert.ok(sideBusy(thread));
const before = sideFingerprint(thread);
Object.assign(first, { state: "done", answer: "One." });
assert.notEqual(sideFingerprint(thread), before, "an answer repaints");
assert.equal(nextSideTurn(thread), second);
// A follow-up carries the answered exchanges before it, not itself or failed ones.
assert.deepEqual(sideHistory(thread.turns, second.id), [{ question: "first?", answer: "One." }]);
second.state = "error";
const third = addSideTurn(thread, "third?");
assert.deepEqual(sideHistory(thread.turns, third.id), [{ question: "first?", answer: "One." }]);
for (let i = 0; i < SIDE_TURNS_KEPT + 5; i++) addSideTurn(thread, `q${i}`);
assert.equal(thread.turns.length, SIDE_TURNS_KEPT, "older side questions drop off");
const long = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, question: `q${i}`, answer: "x".repeat(9_000), error: "", state: "done" }));
const capped = sideHistory(long, 99);
assert.ok(capped.length <= 10 && capped.length >= 1);
assert.ok(capped.every((t) => t.answer.length <= 8_000), "each answer is clipped");
assert.ok(capped.reduce((n, t) => n + t.question.length + t.answer.length, 0) <= 20_000, "the whole is capped");
assert.equal(capped.at(-1).question, "q11", "the newest are kept");

// ---- server: /btw asks the session from its history, and refuses an empty one ----
function fakeAsideSession(events, answer) {
    const asked = [];
    return {
        asked,
        sessionId: `fake-${Math.random()}`,
        getEvents: async () => events,
        rpc: { ui: { ephemeralQuery: answer || (async ({ question }) => (asked.push(question), { answer: `Aside: ${question}` })) } },
    };
}
const withHistory = fakeAsideSession(events);
assert.equal(await askAside(withHistory, "  Why line 4?  "), "Aside: Why line 4?");
assert.deepEqual(withHistory.asked, ["Why line 4?"]);
// A follow-up goes out with the side chat so far, since the runtime keeps none of it.
await askAside(withHistory, "And line 5?", [{ question: "Why line 4?", answer: "Because." }]);
assert.match(withHistory.asked[1], /Earlier side questions[\s\S]*Q: Why line 4\?\nA: Because\.[\s\S]*follow-up: And line 5\?$/);
assert.equal(asidePrompt("Alone?", []), "Alone?");
assert.deepEqual(
    asideHistory([{ question: " a ", answer: " b " }, { question: "", answer: "x" }, { question: 1, answer: "y" }, null, "junk"]),
    [{ question: "a", answer: "b" }],
    "only well-formed exchanges",
);
assert.deepEqual(asideHistory("nope"), []);
const empty = fakeAsideSession([{ id: "e1", type: "session.start", data: {} }]);
await assert.rejects(askAside(empty, "Anything?"), /nothing in this chat to ask about yet/);
assert.deepEqual(empty.asked, [], "the runtime isn't asked");
await assert.rejects(askAside(withHistory, "  "), /needs a question/);
const failing = fakeAsideSession(events, async () => Promise.reject(new Error("400 nope")));
await assert.rejects(askAside(failing, "Why?"), (e) => e.status === 502 && /Could not answer: 400 nope/.test(e.message));
// One side question per session at a time: a second one while the first is out is refused.
let release;
const slow = fakeAsideSession(events, () => new Promise((resolve) => (release = () => resolve({ answer: "Done." }))));
const out = askAside(slow, "Slow?");
await new Promise((resolve) => setImmediate(resolve));
await assert.rejects(askAside(slow, "Again?"), (e) => e.status === 409 && /still being answered/.test(e.message));
release();
assert.equal(await out, "Done.");
const again = askAside(slow, "Now?");
await new Promise((resolve) => setImmediate(resolve));
release();
assert.equal(await again, "Done.", "the guard is free again once the answer is in");
await assert.rejects(askReviewerAside("not-a-session", {}, "Why?"), /invalid reviewer session id/);
const chatUi = await readFile(new URL("../web/src/reviewerChat.ts", import.meta.url), "utf8");
assert.match(chatUi, /\/api\/reviewer-chat\/btw/);
assert.match(chatUi, /return side\.ask\(question\);\s*\}\s*if \(pending\) return;/, "a side question goes out even while the reviewer replies");
assert.match(chatUi, /new SideChat\(/, "side questions go to the side chat panel, not the conversation");

// ---- wiring: the done panel offers chat + terminal only with a reviewer session ----
const panel = await readFile(new URL("../web/src/reviewPanel.ts", import.meta.url), "utf8");
assert.match(panel, /reviewerChatSection\(pr, review\.reviewer_session_id,/);
assert.match(panel, /\/api\/reviewer-terminal/);
assert.doesNotMatch(panel, /provenance|Teams/i);

console.log("Reviewer chat harness passed");
