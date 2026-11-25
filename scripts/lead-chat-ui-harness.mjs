// Devis's chat in a hidden Electron window: a prompt shows once while the turn runs, also after
// Devis writes a reply mid-turn (that used to show the prompt a second time under it). A read
// asked for before the send doesn't drop the prompt, and a prompt sent again with the same words
// still shows while it's on its way.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..", "web");
const root = mkdtempSync(join(tmpdir(), "lead-chat-ui-"));
const electron = (await import("electron")).default;
const server = createServer((req, res) => {
    if (req.url === "/") {
        res.setHeader("Content-Type", "text/html");
        return res.end('<!doctype html><html><head><link rel="stylesheet" href="/style.css"></head><body data-page="queue" data-feature="jarvis"><section id="jarvisView" class="jarvis-view" aria-label="Workspace" tabindex="-1"></section><div id="toast" role="status" hidden></div></body></html>');
    }
    const file = resolve(web, "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname));
    if (!file.startsWith(web + sep)) {
        res.writeHead(403).end();
        return;
    }
    try {
        res.setHeader("Content-Type", { ".js": "text/javascript", ".css": "text/css", ".png": "image/png" }[extname(file)] || "application/octet-stream");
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
            if (test()) return true;
            await new Promise((r) => setTimeout(r, 10));
        }
        failures.push("timed out: " + name);
        return false;
    };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const PROMPT = "Plan my day";
    const today = { tasks: [], reviewed: [], folders: [], organizations: [], todos: [] };
    const lead = { sessionId: "lead", messages: [], pending: false, partial: "", activity: "", error: null, model: "", currentModel: null };
    const posts = [];
    let leadReads = 0;
    // When set, the next read of Devis's chat (or the next send) waits for it.
    let holdRead = null;
    let holdPost = null;
    window.fetch = async (path, init) => {
        const url = new URL(path, location.href);
        let data = {};
        if (url.pathname === "/api/jarvis/lead" && init?.method === "POST") {
            posts.push(JSON.parse(init.body));
            if (holdPost) await holdPost;
            lead.pending = true;
            data = { result: "started" };
        } else {
            switch (url.pathname) {
                case "/api/jarvis/today": data = today; break;
                case "/api/jarvis/lead": {
                    data = structuredClone(lead);
                    leadReads++;
                    const hold = holdRead;
                    holdRead = null;
                    if (hold) await hold;
                    break;
                }
                case "/api/jarvis/lead/commands": data = { commands: [] }; break;
                case "/api/models": data = { models: [] }; break;
            }
        }
        return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const { state } = await import("/state.js");
    const { showJarvis, hideJarvis } = await import("/jarvis.js");
    state.config = { ...state.config, needsIn: "panel" };
    const view = document.getElementById("jarvisView");
    const show = () => showJarvis({ openSettings() {} });
    show();
    await until("Devis's chat is placed", () => !!view.querySelector(".chat-compose"));
    await until("the first read of Devis's chat is in", () => leadReads >= 1);
    await sleep(100);
    const prompts = () => [...view.querySelectorAll(".chat-msg.user")].filter((e) => e.textContent.includes(PROMPT)).length;
    const replies = () => view.querySelectorAll(".chat-msg.assistant").length;
    const send = (text) => {
        const form = view.querySelector(".chat-compose");
        form.querySelector(".chat-input").value = text;
        form.requestSubmit();
    };
    const iso = (ago = 0) => new Date(Date.now() - ago).toISOString();

    // 1. Sent while a read asked for before it is still out: the prompt shows once, on its way,
    //    and stays when that read comes back with no turn running yet.
    let releaseRead;
    let releasePost;
    holdRead = new Promise((r) => (releaseRead = r));
    holdPost = new Promise((r) => (releasePost = r));
    const reads = leadReads;
    hideJarvis();
    show();
    await until("a read is out", () => leadReads === reads + 1);
    send(PROMPT);
    await until("the prompt shows while it's on its way", () => prompts() === 1);
    releaseRead();
    await sleep(200);
    check(`a read from before the send keeps the prompt shown (saw ${prompts()})`, prompts() === 1);
    holdPost = null;
    releasePost();
    await sleep(200);
    check("first send: posted once", posts.length === 1 && posts[0].text === PROMPT);
    check(`first send: the prompt shows once (saw ${prompts()})`, prompts() === 1);

    // 2. The transcript has it and Devis writes a reply mid-turn: still once, not again under the reply.
    lead.messages = [
        { id: "u1", role: "user", content: PROMPT, timestamp: iso() },
        { id: "a1", role: "assistant", content: "Checking your tasks first.", timestamp: iso() },
    ];
    lead.activity = "Reading tasks";
    await until("the mid-turn reply shows", () => replies() === 1);
    await sleep(1000);
    check(`mid-turn reply: the prompt shows once (saw ${prompts()})`, prompts() === 1);

    // 3. The turn ends: still once.
    lead.messages = [...lead.messages, { id: "a2", role: "assistant", content: "Here's your day.", timestamp: iso() }];
    lead.pending = false;
    lead.activity = "";
    await until("the final reply shows", () => replies() === 2);
    await sleep(500);
    check(`turn done: the prompt shows once (saw ${prompts()})`, prompts() === 1);

    // 4. Later, the same words again: the earlier message doesn't count as this one.
    for (const m of lead.messages) m.timestamp = iso(10 * 60_000);
    send(PROMPT);
    await until("the repeated prompt shows while it's on its way", () => prompts() === 2);
    lead.messages = [
        ...lead.messages,
        { id: "u2", role: "user", content: PROMPT, timestamp: iso() },
        { id: "a3", role: "assistant", content: "Same as before, mostly.", timestamp: iso() },
    ];
    await until("the second turn's reply shows", () => replies() === 3);
    await sleep(1000);
    check(`repeat mid-turn: each prompt shows once (saw ${prompts()})`, prompts() === 2);
    lead.pending = false;
    await sleep(1000);
    check(`repeat done: each prompt shows once (saw ${prompts()})`, prompts() === 2);
    check("no sent bubble left over", !view.querySelector(".chat-msg.user.sent, .chat-msg.user.sending"));
    hideJarvis();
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
            const win = new BrowserWindow({ show: false, width: 1440, height: 920, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
            const errors = [];
            win.webContents.on("console-message", (e) => { if (e.level === "error") errors.push(e.message); });
            await win.loadURL(${JSON.stringify(url)});
            let result = { failures: [] };
            try {
                result = await win.webContents.executeJavaScript(${JSON.stringify(`(${inPage.toString()})().catch((error) => ({ failures: [error.stack] }))`)});
            } catch (error) {
                result.failures.push(String(error.message || error));
            }
            for (const e of errors) result.failures.push("console error: " + e);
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
    console.log("lead-chat-ui-harness: ok");
} finally {
    await new Promise((r) => server.close(r));
    rmSync(root, { recursive: true, force: true });
}
