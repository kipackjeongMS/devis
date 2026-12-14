// The Ask Copilot and Elaborate chats: the pure thread model headless, then the real dialog in a
// hidden Electron window with /api/ask and /api/ask-result stubbed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const {
    ASK_THREADS_KEPT, addAskTurn, askThread, askTurnSig, earlierLines, newAskThread, reviewerHolds, textKey,
} = await import("../web/askChatModel.js");

// ---- the model ----
{
    const threads = new Map();
    const a = askThread(threads, "a", () => newAskThread("a"));
    assert.equal(a.owner, "a", "a thread's owner is its key");
    assert.equal(askThread(threads, "a", () => newAskThread("a")), a, "the same key gets the same thread");
    const busy = askThread(threads, "busy", () => newAskThread("busy"));
    addAskTurn(busy, "still out");
    for (let i = 0; i < ASK_THREADS_KEPT + 5; i++) askThread(threads, `k${i}`, () => newAskThread(`k${i}`));
    assert.equal(threads.size, ASK_THREADS_KEPT, "threads are capped");
    assert.ok(!threads.has("a"), "the least recently opened idle thread drops off");
    assert.equal(threads.get("busy"), busy, "a thread with a question out is kept");
    const k20 = threads.get("k20");
    assert.equal(askThread(threads, "k20", () => newAskThread("k20")), k20);
    assert.equal([...threads.keys()].at(-1), "k20", "opening a thread makes it the most recent");

    const t = newAskThread("t");
    const first = addAskTurn(t, "What?");
    assert.equal(first.via, "", "a new turn hasn't been answered anywhere");
    assert.equal(first.state, "queued");
    assert.equal(reviewerHolds(t.turns, first.id), false, "a first question has nothing to hold");
    Object.assign(first, { state: "done", answer: "This.", via: "reviewer-session" });
    const second = addAskTurn(t, "Why?");
    assert.equal(reviewerHolds(t.turns, second.id), true, "the reviewer session answered everything before");
    Object.assign(second, { state: "done", answer: "Because.", via: "fresh" });
    const third = addAskTurn(t, "And?");
    assert.equal(reviewerHolds(t.turns, third.id), false, "a fresh answer isn't in the reviewer session");
    Object.assign(second, { state: "error", via: "fresh" });
    assert.equal(reviewerHolds(t.turns, third.id), true, "a failed turn isn't in the conversation");

    assert.deepEqual(earlierLines([]), [], "a first question has no earlier lines");
    assert.deepEqual(earlierLines([{ question: "Q1", answer: "A1" }]), ["Earlier in this conversation:", "", "Q: Q1", "A: A1", ""]);
    assert.equal(textKey("a\nb"), textKey("a\nb"), "the text key is stable");
    assert.notEqual(textKey("a\nb"), textKey("a\nc"), "different text, different key");
    const sig = askTurnSig(first);
    first.via = "fresh";
    assert.notEqual(askTurnSig(first), sig, "where it was answered repaints the turn");
}

// ---- the dialog ----
const web = resolve(dirname(fileURLToPath(import.meta.url)), "..", "web");
const root = mkdtempSync(join(tmpdir(), "ask-chat-ui-"));
const electron = (await import("electron")).default;
const server = createServer((req, res) => {
    if (req.url === "/") {
        res.setHeader("Content-Type", "text/html");
        return res.end('<!doctype html><html><head><link rel="stylesheet" href="/style.css"></head><body><div id="toast" role="status" hidden></div></body></html>');
    }
    const file = resolve(web, "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname));
    if (!file.startsWith(web + sep)) {
        res.writeHead(403).end();
        return;
    }
    try {
        res.setHeader("Content-Type", { ".js": "text/javascript", ".css": "text/css" }[extname(file)] || "application/octet-stream");
        res.end(readFileSync(file));
    } catch {
        res.writeHead(404).end();
    }
});

async function inPage() {
    const failures = [];
    const check = (name, ok) => { if (!ok) failures.push(name); };
    const until = async (name, test) => {
        for (let i = 0; i < 300; i++) {
            if (test()) return;
            await new Promise((r) => setTimeout(r, 10));
        }
        throw new Error("Timed out: " + name);
    };
    // The dialog polls every 2s; poll at once here.
    const realTimeout = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...rest) => realTimeout(fn, ms === 2000 ? 1 : ms, ...rest);

    const posts = [];
    const results = new Map();
    let via = "reviewer-session";
    let unexpected = [];
    const reviewerId = "abc00000-0000-4000-8000-000000000001";
    let reviewerModel = { model: "fixture-model", effort: "low", currentModel: "fixture-model", currentEffort: "low" };
    const sidePosts = [], releases = [], ended = [];
    window.fetch = async (path, opts) => {
        const url = new URL(path, location.href);
        let data;
        if (url.pathname === "/api/models") {
            data = { catalog: [{ id: "fixture-model", efforts: ["low", "high"] }, { id: "fast-model", efforts: [] }] };
        } else if (url.pathname === "/api/reviewer-chat/model") {
            if (opts.method === "POST") {
                const { selection, owner } = JSON.parse(opts.body);
                check("reviewer switch names the expected parent", owner === reviewerId);
                reviewerModel = { ...selection, currentModel: selection.model, currentEffort: selection.effort };
            }
            data = { ...reviewerModel, owner: reviewerId };
        } else if (url.pathname === "/api/reviewer-chat") {
            data = { messages: [], pending: false, configuration: reviewerModel };
        } else if (url.pathname === "/api/reviewer-chat/btw") {
            const body = JSON.parse(opts.body);
            sidePosts.push(body);
            data = await new Promise((resolve) => releases.push(() => resolve({
                answer: "Side answer", currentModel: body.selection.model, currentEffort: body.selection.effort,
            })));
        } else if (url.pathname === "/api/chat/stop") {
            const { replyId } = JSON.parse(opts.body);
            const active = posts.find(p => p.replyId === replyId);
            check("Stop names the current question rather than its thread or session", !!active && active === posts.at(-1));
            if (active) results.set(active.askId, { status: "error", error: "Response stopped." });
            data = { ok: true };
        } else if (url.pathname === "/api/btw/end") {
            ended.push(JSON.parse(opts.body));
            data = { ok: true };
        } else if (url.pathname === "/api/ask") {
            const body = JSON.parse(opts.body);
            posts.push(body);
            data = { ok: true, via: body.reviewerPrompt ? via : "fresh", owner: body.reviewerPrompt && via === "reviewer-session" ? reviewerId : null };
        } else if (url.pathname === "/api/ask-result") {
            data = results.get(url.searchParams.get("askId")) || { status: "pending" };
        } else {
            unexpected.push(url.pathname);
            data = {};
        }
        return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const answer = (n, answer) => results.set(posts[n].askId, { status: "done", answer });
    const fail = (n, error) => results.set(posts[n].askId, { status: "error", error });

    const { openElaborateModal, openAskModal } = await import("/ask.js");
    const pr = { id: 7, title: "Throttle export", org: "o", project: "p", repoId: "r" };
    const file = { path: "src/export.ts" };
    const finding = { id: "f1", line: 3, endLine: 5, side: "right", title: "Unbounded loop", comment: "Bound it.", technicalExplanation: "The loop never ends." };
    const $ = (s) => document.querySelector(s);
    const turns = () => [...document.querySelectorAll(".ask-log > .ask-turn")];
    const box = () => $(".ask-q");
    const enter = (opts = {}) => {
        const e = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...opts });
        box().dispatchEvent(e);
        return e;
    };
    const type = (text) => { box().value = text; box().dispatchEvent(new Event("input", { bubbles: true })); };
    const escape = () => {
        const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
        document.activeElement.dispatchEvent(e);
        return e;
    };

    openElaborateModal(pr, file, finding);
    await until("Elaborate inherits the reviewer model", () => $('.ask-chat [data-model-pick="model"]')?.value === "fixture-model");
    const effortPick = $('.ask-chat [data-model-pick="effort"]');
    check("Elaborate inherits reviewer effort", effortPick?.value === "low");
    effortPick.value = "high";
    effortPick.dispatchEvent(new Event("change", { bubbles: true }));
    check("the dialog opens as a chat", !!$(".ask-dialog.ask-chat") && $(".ask-dialog").getAttribute("aria-label") === "Elaborate");
    check("the comment stays on top", $(".ask-snippet").textContent.includes("The loop never ends."));
    check("an empty thread shows no log", getComputedStyle($(".ask-log")).display === "none");
    check("an empty thread can't be started over", $(".ask-new").disabled);
    check("the first question is prefilled and selected", box().value.startsWith("Explain this review comment") &&
        box().selectionStart === 0 && box().selectionEnd === box().value.length && document.activeElement === box());
    check("Shift+Enter starts a new line", !enter({ shiftKey: true }).defaultPrevented && posts.length === 0);
    check("Enter sends", enter().defaultPrevented);
    await until("the first question goes out", () => posts.length === 1);
    check("the chosen model and effort are sent with the question", posts[0].selection?.model === "fixture-model" && posts[0].selection?.effort === "high");
    check("the box clears after sending", box().value === "");
    check("the question shows in the log", turns().length === 1 && turns()[0].querySelector(".chat-msg.user").textContent.startsWith("Explain this review comment"));
    check("the first reviewer prompt is the full one", posts[0].reviewerPrompt.startsWith("You previously reviewed Azure DevOps PR #7") &&
        !posts[0].reviewerPrompt.includes("Earlier in this conversation"));
    check("the first fresh prompt has no earlier exchanges", !posts[0].prompt.includes("Earlier in this conversation"));
    check("the PR is named, not the session", posts[0].prId === 7 && posts[0].org === "o" && posts[0].repoId === "r");
    await until("the reviewer fork wording", () => /copy of the reviewer chat/.test(turns()[0].textContent));
    answer(0, "**First** answer");
    await until("the first answer", () => !!turns()[0].querySelector(".chat-msg.assistant.md strong"));
    check("the answer renders as markdown", turns()[0].querySelector(".chat-msg.assistant strong").textContent === "First");
    check("a thread with turns can be started over", !$(".ask-new").disabled);
    check("the box asks for a follow-up", /follow-up/i.test(box().placeholder));
    const firstNode = turns()[0];

    type("Why does it matter?");
    $(".ask-send").click();
    type("How do I fix it?");
    enter({ ctrlKey: true });
    await until("the follow-up goes out", () => posts.length === 2);
    check("the next question waits for the one before it", turns().length === 3 && /Waiting for the answer before it/.test(turns()[2].textContent));
    check("a follow-up to the reviewer session doesn't repeat what it holds",
        posts[1].reviewerPrompt.startsWith("Following up on the review comment you staged") &&
        posts[1].reviewerPrompt.includes("Title: Unbounded loop") && posts[1].reviewerPrompt.includes("Why does it matter?") &&
        !posts[1].reviewerPrompt.includes("Earlier in this conversation"));
    check("a follow-up's fresh prompt carries the earlier exchanges",
        posts[1].prompt.includes("Earlier in this conversation:") && posts[1].prompt.includes("A: **First** answer") &&
        posts[1].prompt.includes("The user's follow-up: Why does it matter?"));
    check("answered turns aren't repainted", turns()[0] === firstNode);
    via = "fresh";
    fail(1, "model overloaded");
    await until("the error shows", () => !!turns()[1].querySelector(".chat-out.err"));
    check("an error offers Ask again", turns()[1].querySelector('[data-ask="retry"]').textContent === "Ask again" &&
        turns()[1].textContent.includes("model overloaded"));
    await until("the queued question goes out after the error", () => posts.length === 3);
    check("a failed exchange isn't sent as history", !posts[2].prompt.includes("Why does it matter?") && posts[2].prompt.includes("How do I fix it?"));
    answer(2, "Add a bound.");
    await until("the third answer", () => !!turns()[2].querySelector(".chat-msg.assistant"));
    turns()[1].querySelector('[data-ask="retry"]').click();
    await until("Ask again asks again", () => posts.length === 4);
    check("Ask again sends the same question", posts[3].reviewerPrompt.includes("Why does it matter?"));
    answer(3, "It hangs.");
    await until("the retried answer", () => !!turns()[1].querySelector(".chat-msg.assistant"));
    check("the turns stay in order", turns().map((n) => n.querySelector(".chat-msg.user").textContent.split(" ")[0]).join("|") ===
        "Explain|Why|How");

    // Closing doesn't lose anything: an answer out lands in the thread, and the draft stays.
    type("One more?");
    enter();
    await until("the fourth goes out", () => posts.length === 5);
    check("the fourth fresh prompt carries the answered exchanges", posts[4].prompt.includes("A: It hangs.") && posts[4].prompt.includes("A: Add a bound."));
    check("a thread with a fresh answer resends earlier exchanges to the reviewer session",
        posts[4].reviewerPrompt.startsWith("You previously reviewed") && posts[4].reviewerPrompt.includes("Earlier in this conversation:"));
    type("half typed");
    const esc = escape();
    check("Escape is consumed", esc.defaultPrevented);
    check("Escape closes the dialog", !$(".ask-overlay"));
    answer(4, "Done while closed.");
    await new Promise((r) => setTimeout(r, 50));
    openElaborateModal(pr, file, finding);
    check("reopening shows the thread", turns().length === 4);
    await until("the answer that landed while closed", () => turns()[3].textContent.includes("Done while closed."));
    check("reopening keeps the draft", box().value === "half typed");
    check("reopening keeps this thread's local effort", $('.ask-chat [data-model-pick="effort"]')?.value === "high");

    // New chat starts over and throws away an answer still out.
    type("Lost?");
    enter();
    await until("the fifth goes out", () => posts.length === 6);
    $(".ask-new").click();
    check("New chat empties the log", turns().length === 0 && $(".ask-new").disabled);
    answer(5, "Should be thrown away.");
    await new Promise((r) => setTimeout(r, 50));
    check("the old thread's answer is thrown away", turns().length === 0);
    check("New chat prefills nothing", box().value === "");
    type("Fresh start");
    enter();
    await until("the new thread asks", () => posts.length === 7);
    check("the new thread has no history", !posts[6].prompt.includes("Earlier in this conversation") && posts[6].reviewerPrompt.startsWith("You previously reviewed"));
    check("new finding thread retires the previous fork and inherits again", posts[6].thread !== posts[0].thread &&
        ended.some((e) => e.thread === posts[0].thread && e.owner === reviewerId) && posts[6].selection.effort === "low");
    answer(6, "Fine.");
    await until("the new thread's answer", () => !!turns()[0]?.querySelector(".chat-msg.assistant"));

    // Lots of turns: the log scrolls inside a dialog that fits the window.
    for (let i = 0; i < 8; i++) {
        type(`Question ${i}\nwith a second line`);
        enter();
        await until(`question ${i}`, () => posts.length === 8 + i);
        answer(7 + i, `Answer ${i}\n\n` + "A long paragraph. ".repeat(40));
        await until(`answer ${i}`, () => turns().length === 2 + i && !!turns()[1 + i].querySelector(".chat-msg.assistant"));
    }
    document.getAnimations().forEach((a) => a.finish());
    const dialog = $(".ask-dialog").getBoundingClientRect();
    const log = $(".ask-log");
    check(`the dialog fits the window (${JSON.stringify([dialog.top, dialog.bottom, dialog.width, innerHeight])})`, dialog.top >= 0 && dialog.bottom <= innerHeight && dialog.width <= 760);
    check("the log scrolls", log.scrollHeight > log.clientHeight && getComputedStyle(log).overflowY === "auto");
    check("the box stays in view", $(".ask-form").getBoundingClientRect().bottom <= dialog.bottom);
    $(".ask-close").click();
    check("the close button closes", !$(".ask-overlay"));

    // Ask Copilot keeps its own thread per selection and never names the reviewer session.
    const sel = { anchor: { side: "right", startLine: 10, endLine: 12 }, snippet: "for (;;) {\n  go();\n}" };
    openAskModal(pr, file, sel);
    check("Ask Copilot has its own picker", $('.ask-chat [data-model-pick="model"]')?.value === "");
    const pick = (select, value) => { select.value = value; select.dispatchEvent(new Event("change", { bubbles: true })); };
    pick($('.ask-chat [data-model-pick="model"]'), "fixture-model");
    pick($('.ask-chat [data-model-pick="effort"]'), "low");
    check("a selection has its own thread", turns().length === 0 && box().value === "");
    check("Ask Copilot names the lines", $(".ask-loc").textContent === "export.ts:10–12 · right");
    type("What does this do?");
    enter();
    await until("the selection question goes out", () => posts.length === 16);
    check("fresh Ask sends its choice", posts[15].selection.model === "fixture-model" && posts[15].selection.effort === "low");
    check("Ask Copilot sends the selection and no reviewer prompt",
        !("reviewerPrompt" in posts[15]) && posts[15].attachments[0].type === "selection" && posts[15].attachments[0].text === sel.snippet);
    answer(15, "Loops.");
    await until("the selection answer", () => !!turns()[0]?.querySelector(".chat-msg.assistant"));
    type("Forever?");
    enter();
    await until("the selection follow-up", () => posts.length === 17);
    check("a selection follow-up carries the exchange", posts[16].prompt.includes("Q: What does this do?") &&
        posts[16].prompt.includes("A: Loops.") && posts[16].prompt.includes("Follow-up question: Forever?"));
    type("Keep this draft");
    const stop = $(".ask-form .chat-stop");
    check("Stop is a named, non-submit control in the composer", !stop.hidden && stop.type === "button" && stop.getAttribute("aria-label") === "Stop response");
    stop.click();
    await until("the stopped reply settles", () => turns()[1]?.textContent.includes("Response stopped.") && stop.hidden);
    check("stopping keeps the draft and previous answer", box().value === "Keep this draft" && turns()[0].textContent.includes("Loops.") && posts.length === 17);
    escape();
    openElaborateModal(pr, file, finding);
    check("the finding's thread is still there", turns().length === 9);
    escape();
    const { reviewerChatSection } = await import("/reviewerChat.js");
    const section = reviewerChatSection(pr, reviewerId);
    document.body.append(section);
    section.open = true;
    const model = (surface) => $(`${surface} [data-model-pick="model"]`);
    const effort = (surface) => $(`${surface} [data-model-pick="effort"]`);
    const main = ".rev-chat-picker", side = ".side-chat";
    await until("reviewer controls load the review model", () => model(main)?.value === "fixture-model");
    pick(model(main), "fast-model");
    await until("the reviewer actually switched before /btw opens", () => reviewerModel.model === "fast-model" && !model(main).disabled);
    const input = $(".rev-chat-input");
    const submit = (node, text) => { node.value = text; node.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true, bubbles: true })); };
    submit(input, "/btw First");
    await until("the side fork receives the parent's selection at opening", () => sidePosts[0]?.selection.model === "fast-model");
    pick(model(main), "fixture-model");
    await until("parent acknowledges its model switch", () => reviewerModel.model === "fixture-model" && !model(main).disabled);
    check("changing the parent doesn't change the open side chat", model(side).value === "fast-model");
    pick(model(side), "fixture-model");
    pick(effort(side), "high");
    check("mid-turn switch is explicit and stays local", $(side + " .chat-pick-note")?.textContent === "after this turn" && reviewerModel.effort === "");
    submit($(".side-chat-input"), "Next");
    check("a follow-up waits for the fork", sidePosts.length === 1);
    check("the main composer stays available while the fork works", !$(".rev-chat-send").disabled);
    $(side + ' [data-aside="close"]').click();
    $(".side-chat-pill").click();
    check("reopening keeps the choice", model(side).value === "fixture-model" && effort(side)?.value === "high");
    releases[0]();
    await until("next side turn uses its new effort", () => sidePosts[1]?.selection.effort === "high");
    releases[1]();
    await until("both side replies arrive", () => document.querySelectorAll(".side-chat-log .assistant").length === 2);
    $(side + ' [data-aside="new"]').click();
    check("new side chat takes the latest parent and no old replies", model(side).value === "fixture-model" && effort(side)?.value === "" && !$(side + " .assistant"));
    pick(model(side), "fast-model");
    check("incompatible effort disappears only in the side chat", !effort(side) && !!effort(main));
    section.remove();
    const { requestCardHtml } = await import("/jarvisDomain.js");
    const card = document.createElement("section");
    const long = "Read the full configuration instead of overlaying only statistics. ".repeat(3);
    card.innerHTML = requestCardHtml("River", { kind: "question", id: "fixture", title: "Which scope?", choices: ["Yes", "No", long, "A".repeat(140)], allowFreeform: true }, "");
    document.body.append(card);
    for (const width of [320, 650]) {
        card.style.width = `${width}px`;
        const [yes, no, wide, unbroken] = [...card.querySelectorAll("[data-choice]")];
        const rect = (el) => el.getBoundingClientRect();
        check(`short choices share a row at ${width}`, rect(yes).top === rect(no).top);
        check(`long choices own their rows at ${width}`, rect(wide).top >= rect(yes).bottom && rect(unbroken).top >= rect(wide).bottom &&
            rect(wide).width === rect(wide.parentElement).width && rect(card.querySelector("textarea")).top >= rect(unbroken).bottom);
        check(`long labels fit their buttons at ${width}`, [wide, unbroken].every(b => b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1));
    }
    check("ordinary questions stay compact", !card.querySelector(".review-preview"));
    const review = { kind: "teams", recipient: "river@example.test", body: "\nFirst <b>literal</b> & **plain**\n\n" + long.repeat(28) };
    card.innerHTML = requestCardHtml("River", { kind: "draft", id: "fixture", title: "Review Teams draft", review, choices: [], allowFreeform: false }, "");
    const preview = card.querySelector(".review-body");
    check("the full multiline draft is literal, above the choices", preview?.textContent === review.body && !preview.children.length &&
        !!(preview.compareDocumentPosition(card.querySelector("[data-draft-action]")) & Node.DOCUMENT_POSITION_FOLLOWING));
    check("copy and fixed destination-bound choices, not a text answer", !!card.querySelector("[data-review-copy]") &&
        [...card.querySelectorAll("[data-draft-action]")].map(b => b.textContent).join("|") === "Send to river@example.test|Revise draft|I’ll send it myself" &&
        !card.querySelector("[data-choice], textarea"));
    const { messageHtml } = await import("/chatPane.js");
    const { copyReview } = await import("/reviewPreview.js");
    card.innerHTML = messageHtml({ id: "receipt", role: "assistant", review, content: "Not sent. You chose to send it yourself." });
    check("settled chat keeps the full draft without send controls", card.querySelector(".review-body")?.textContent === review.body &&
        !card.querySelector("[data-draft-action]") && card.querySelector(".review-outcome")?.textContent.includes("Not sent"));
    let copied;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async t => { copied = t; } } });
    check("Copy takes the exact draft, not its label or outcome", copyReview(card.querySelector("[data-review-copy]")) && copied === review.body);
    card.remove();
    check("no other API calls", unexpected.length === 0);
    return { failures };
}

try {
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${server.address().port}/`;
    const main = join(root, "main.cjs");
    writeFileSync(main, `
        const { app, BrowserWindow } = require("electron");
        app.setPath("userData", ${JSON.stringify(join(root, "profile"))});
        app.whenReady().then(async () => {
            const win = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
            await win.loadURL(${JSON.stringify(url)});
            let result = { failures: [] };
            try {
                result = await win.webContents.executeJavaScript(${JSON.stringify(`(${inPage.toString()})().catch((error) => ({ failures: [error.stack] }))`)});
            } catch (error) {
                result.failures.push(String(error.message || error));
            }
            process.stdout.write("RESULT " + JSON.stringify(result) + "\\n");
            app.exit(0);
        });
    `);
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = await new Promise((resolve, reject) => {
        const child = spawn(electron, [main], { env, stdio: ["ignore", "pipe", "pipe"] });
        let output = "";
        let errors = "";
        const timeout = setTimeout(() => { child.kill(); reject(new Error("Electron UI test timed out")); }, 60_000);
        child.stdout.on("data", (data) => output += data);
        child.stderr.on("data", (data) => errors += data);
        child.once("error", (error) => { clearTimeout(timeout); reject(error); });
        child.once("close", (code) => {
            clearTimeout(timeout);
            const line = output.split(/\r?\n/).find((l) => l.startsWith("RESULT "));
            if (!line) reject(new Error(`Electron exited ${code}: ${errors || output}`));
            else resolve(JSON.parse(line.slice(7)));
        });
    });
    assert.deepEqual(result.failures, [], result.failures.join("\n"));
    console.log("ask-chat-harness: ok");
} finally {
    await new Promise((r) => server.close(r));
    rmSync(root, { recursive: true, force: true });
}
