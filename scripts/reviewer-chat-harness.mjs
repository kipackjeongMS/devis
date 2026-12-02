import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const { askReviewerAside, chatMessagesFromEvents, ensureInteractiveMode, REVIEW_TASK_LABEL } = await import("../reviewer-session.mjs");
const { askAside } = await import("../chat-commands.mjs");
const { ASIDES_KEPT, asideQuestion, chatItems, chatFingerprint } = await import("../web/reviewerChatModel.js");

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

// ---- web: /btw side questions ----
assert.equal(asideQuestion("/btw why line 4?"), "why line 4?");
assert.equal(asideQuestion("  /BTW  multi\nline "), "multi\nline");
assert.equal(asideQuestion("/btw"), "", "no question yet");
assert.equal(asideQuestion("/btwx hi"), null);
assert.equal(asideQuestion("by the way /btw hi"), null, "only a leading /btw is a side question");
// Each sits after the messages there when it was asked; the reply in flight stays last.
const asides = [
    { id: 1, question: "early?", after: 2, answer: "Yes.", error: "" },
    { id: 2, question: "now?", after: 4, answer: "", error: "" },
];
assert.deepEqual(
    chatItems({ ...settled, pending: true, partial: "" }, "", asides).map((item) => item.kind),
    ["task", "assistant", "aside", "user", "assistant", "aside", "thinking"],
);
assert.deepEqual(chatItems(settled, "", asides)[2], { kind: "aside", question: "early?", answer: "Yes.", error: "" });
assert.equal(chatItems(settled, "", [{ id: 3, question: "q", after: 99, answer: "", error: "" }]).at(-1).kind, "aside", "never past the end");
const answered = asides.map((a) => (a.id === 2 ? { ...a, answer: "Fine." } : a));
assert.notEqual(chatFingerprint(settled, "", asides), chatFingerprint(settled, "", answered), "an answer repaints");
assert.notEqual(chatFingerprint(settled), chatFingerprint(settled, "", asides));
assert.ok(ASIDES_KEPT > 0);

// ---- server: /btw asks the session from its history, and refuses an empty one ----
function fakeAsideSession(events) {
    const asked = [];
    return {
        asked,
        getEvents: async () => events,
        rpc: { ui: { ephemeralQuery: async ({ question }) => (asked.push(question), { answer: `Aside: ${question}` }) } },
    };
}
const withHistory = fakeAsideSession(events);
assert.equal(await askAside(withHistory, "  Why line 4?  "), "Aside: Why line 4?");
assert.deepEqual(withHistory.asked, ["Why line 4?"]);
const empty = fakeAsideSession([{ id: "e1", type: "session.start", data: {} }]);
await assert.rejects(askAside(empty, "Anything?"), /nothing in this chat to ask about yet/);
assert.deepEqual(empty.asked, [], "the runtime isn't asked");
await assert.rejects(askAside(withHistory, "  "), /needs a question/);
const failing = { ...fakeAsideSession(events), rpc: { ui: { ephemeralQuery: async () => Promise.reject(new Error("400 nope")) } } };
await assert.rejects(askAside(failing, "Why?"), (e) => e.status === 502 && /Could not answer: 400 nope/.test(e.message));
await assert.rejects(askReviewerAside("not-a-session", {}, "Why?"), /invalid reviewer session id/);
const chatUi = await readFile(new URL("../web/src/reviewerChat.ts", import.meta.url), "utf8");
assert.match(chatUi, /\/api\/reviewer-chat\/btw/);
assert.match(chatUi, /if \(question !== null\) return ask\(question\);\s*if \(pending\) return;/, "a side question goes out even while the reviewer replies");

// ---- wiring: the done panel offers chat + terminal only with a reviewer session ----
const panel = await readFile(new URL("../web/src/reviewPanel.ts", import.meta.url), "utf8");
assert.match(panel, /reviewerChatSection\(pr, review\.reviewer_session_id,/);
assert.match(panel, /\/api\/reviewer-terminal/);
assert.doesNotMatch(panel, /provenance|Teams/i);

console.log("Reviewer chat harness passed");
