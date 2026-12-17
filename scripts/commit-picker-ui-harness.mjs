// The Changed files commit picker in a hidden Electron window: the real PR detail
// (openDetail), the real picker and diffs, and a local stand-in for the ADO-backed
// endpoints (/api/pr, /api/pr-commits, /api/pr-commit, /api/diff) that answers
// slow, fails once, or fails every time.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..", "web");
const root = mkdtempSync(join(tmpdir(), "commit-picker-"));
const electron = (await import("electron")).default;

const c1 = "1111aaaa".repeat(5);
const c2 = "2222bbbb".repeat(5);
const c3 = "3333cccc".repeat(5);
const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
const commit3 = { id: c3, message: "Fix the cache bug\n\nThe cache kept stale entries.\nNow it expires them.", truncated: false, author: "Ana Silva", email: "ana@example.com", date: ago(2) };
const commit2 = { id: c2, message: "Add retry to the client", truncated: false, author: "Bo Chen", email: "bo@example.com", date: ago(26) };
const commit1 = { id: c1, message: "Initial import", truncated: true, author: "Ana Silva", email: "ana@example.com", date: ago(72) };
const prFiles = [
    { path: "/src/a.ts", changeType: "edit" },
    { path: "/src/b.ts", changeType: "add" },
    { path: "/README.md", changeType: "edit" },
];
let commit1Calls = 0;
/** Every API request the page made, in order. */
const asked = [];

function answer(path, q) {
    if (path === "/api/pr") {
        return { delay: 10, body: { title: "Cache fixes", description: "", files: prFiles, threads: [], commits: { source: c3, base: "0".repeat(40) }, status: "active", isDraft: false, reviewers: [], myVote: 0, iCommented: false } };
    }
    if (path === "/api/pr-commits") {
        if (q.get("id") === "8") return { delay: 20, status: 500, body: { error: "TF401019: the repository is gone" } };
        if (q.get("id") === "9") return { delay: 20, body: { commits: [] } };
        return { delay: 60, body: { commits: [commit3, commit2, commit1] } };
    }
    if (path === "/api/pr-commit") {
        const id = q.get("commit");
        if (id === c3) return { delay: 40, body: { commit: { ...commit3, parent: c2 }, files: [{ path: "/src/cache.ts", changeType: "edit" }, { path: "/src/cache.test.ts", changeType: "add" }] } };
        if (id === c2) return { delay: 700, body: { commit: { ...commit2, parent: c1 }, files: [{ path: "/src/client.ts", changeType: "edit" }] } };
        if (id === c1) {
            if (++commit1Calls === 1) return { delay: 20, status: 500, body: { error: "TF401028: commit unavailable" } };
            return { delay: 30, body: { commit: { ...commit1, message: "Initial import\n\nWith the whole body.", truncated: false }, files: [] } };
        }
        return { delay: 10, status: 400, body: { error: "commit must be a commit id" } };
    }
    if (path === "/api/diff") {
        return { delay: 20, body: { hunks: [[
            { t: "ctx", o: 1, nn: 1, text: "const cache = new Map();" },
            { t: "del", o: 2, nn: null, text: "cache.keep();" },
            { t: "add", o: null, nn: 2, text: "cache.expire(60);" },
        ]] } };
    }
    if (path === "/api/review") return { delay: 10, body: { status: "none", findings: [] } };
    return { delay: 5, body: {} };
}

const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (req.url === "/") {
        res.setHeader("Content-Type", "text/html");
        return res.end('<!doctype html><html><head><link rel="stylesheet" href="/style.css"></head><body>' +
            '<main id="view"></main><section id="listPane" class="list-pane"></section><section id="readingPane" class="reading-pane"></section>' +
            '<div id="toast" class="toast" role="status" aria-live="polite" hidden></div></body></html>');
    }
    if (url.pathname === "/__asked") {
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify(asked));
    }
    if (url.pathname.startsWith("/api/")) {
        asked.push({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
        const { delay, status = 200, body } = answer(url.pathname, url.searchParams);
        const timer = setTimeout(() => {
            res.writeHead(status, { "Content-Type": "application/json" });
            res.end(JSON.stringify(body));
        }, delay);
        req.on("close", () => clearTimeout(timer));
        return;
    }
    const file = resolve(web, "." + decodeURIComponent(url.pathname));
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
    window.__failures = failures; // kept when a step throws
    const check = (name, ok) => { if (!ok) failures.push(name); };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let diag = () => "";
    const until = async (name, test, ms = 3000) => {
        for (let waited = 0; waited < ms; waited += 10) {
            if (test()) return true;
            await sleep(10);
        }
        failures.push(`${name} (${diag()})`);
        return false;
    };
    const errors = [];
    window.addEventListener("error", (e) => errors.push(e.message));
    window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.stack || e.reason)));

    const C1 = "1111aaaa".repeat(5);
    const C2 = "2222bbbb".repeat(5);
    const C3 = "3333cccc".repeat(5);
    const { initReadingPane, closePane } = await import("/readingPane.js");
    const { openDetail } = await import("/detail.js");
    const { revealThread } = await import("/reveal.js");
    initReadingPane();
    const asked = async () => (await fetch("/__asked")).json();
    const askedFor = async (path, test = () => true) => (await asked()).filter((a) => a.path === path && test(a.query));
    const pr = (id) => ({
        id, mine: false, title: "Cache fixes", org: "One", project: "AAPT", repo: "cfg", repoId: "repo-1",
        sourceRef: "refs/heads/fix", targetRef: "refs/heads/main", author: "Ana Silva", created: new Date().toISOString(),
        isDraft: false, status: "active", reviewers: [], url: `https://dev.azure.com/One/AAPT/_git/cfg/pullrequest/${id}`,
    });
    const key = (target, name, init = {}) => {
        const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, composed: true, ...init });
        target.dispatchEvent(event);
        return event;
    };
    const type = (input, value) => {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    };

    // The page's parts, looked up fresh: a refresh rebuilds them.
    const section = () => [...document.querySelectorAll(".pane-section")].find((s) => s.querySelector(".section-title")?.textContent.startsWith("Changed files"));
    const cp = () => section()?.querySelector(".cp");
    const part = (sel) => cp()?.querySelector(sel);
    const trigger = () => part(".cp-trigger");
    const pop = () => part(".cp-pop");
    const search = () => part(".cp-search input");
    const options = () => [...(part(".cp-list")?.querySelectorAll("[role=option]") || [])];
    const optionTitles = () => options().map((o) => o.querySelector(".cp-opt-title").textContent);
    const label = () => part(".cp-trigger-label")?.textContent;
    const hint = () => part(".cp-trigger-hint")?.textContent;
    const num = () => (part(".cp-trigger-num")?.hidden ? "" : part(".cp-trigger-num")?.textContent);
    const info = () => part(".cp-info");
    const fileList = () => section()?.querySelector(".file-list");
    const files = () => [...(fileList()?.querySelectorAll(":scope > .file") || [])].map((f) => f.dataset.path);
    const count = () => section()?.querySelector(".section-count")?.textContent;
    const note = () => fileList()?.querySelector(".diff-note")?.textContent.trim() || "";
    const isOpen = () => trigger()?.getAttribute("aria-expanded") === "true" && !pop().hidden;
    const prev = () => part(".cp-prev");
    const next = () => part(".cp-next");
    diag = () => `label "${label()}", hint "${hint()}", files ${JSON.stringify(files())}, count ${count()}, note "${note()}", open ${isOpen()}, options ${JSON.stringify(optionTitles())}, status "${part(".cp-status")?.textContent}"`;

    // ---- A PR with three commits ----
    await openDetail(pr(7));
    await until("the PR opens", () => !!cp());
    const title = section().querySelector(".section-title");
    check("the picker sits under the Changed files title, above the files", title.nextElementSibling === cp() && cp().nextElementSibling === fileList());
    check("it starts on All changes, with every file", label() === "All changes" && JSON.stringify(files()) === JSON.stringify(["/src/a.ts", "/src/b.ts", "/README.md"]) && count() === "3");
    check(`while the commits load it says so (${hint()})`, hint() === "Loading commits…" && prev().closest(".cp-step").hidden);
    await until("the commits load", () => hint() === "3 commits");
    check("the trigger is a listbox button, closed", trigger().getAttribute("aria-haspopup") === "listbox" && trigger().getAttribute("aria-expanded") === "false" && trigger().getAttribute("aria-controls") === pop().id && pop().hidden);
    check("Previous is off on All changes, Next goes to commit 1", prev().disabled && !next().disabled && next().title === "Next: Commit 1: Initial import");
    check("All changes has no commit details", info().hidden);

    // Opening: the search takes focus, All changes is selected and active.
    trigger().click();
    check("a click opens the list", isOpen() && cp().classList.contains("open"));
    check("the search takes focus", document.activeElement === search());
    check("the search is a combobox for the list", search().getAttribute("role") === "combobox" && search().getAttribute("aria-controls") === part(".cp-list").id && part(".cp-list").getAttribute("role") === "listbox");
    check("All changes, then the commits newest first", JSON.stringify(optionTitles()) === JSON.stringify(["All changes", "Fix the cache bug", "Add retry to the client", "Initial import"]));
    check("numbered oldest first, as Azure DevOps does", JSON.stringify(options().slice(1).map((o) => o.querySelector(".cp-opt-num").textContent)) === '["3","2","1"]');
    const meta = options()[1].querySelector(".cp-opt-meta").textContent;
    check(`each commit shows its author, age and short id (${meta})`, meta.includes("Ana Silva") && meta.includes("3333cccc") && /ago|now|hour/i.test(meta));
    check("All changes counts the commits", options()[0].querySelector(".cp-opt-meta").textContent === "Every change on the branch · 3 commits");
    check("All changes is selected and active", options()[0].getAttribute("aria-selected") === "true" && options()[0].classList.contains("active") && search().getAttribute("aria-activedescendant") === options()[0].id);
    const box = pop().getBoundingClientRect();
    const tb = trigger().getBoundingClientRect();
    check(`the list drops under the trigger at its width (${Math.round(box.top)} vs ${Math.round(tb.bottom)})`, box.top >= tb.bottom && box.top <= tb.bottom + 8 && Math.abs(box.width - tb.width) <= 2);

    // Arrows and Enter: pick the newest commit.
    key(search(), "ArrowDown");
    check("Down moves the active option", options()[1].classList.contains("active") && search().getAttribute("aria-activedescendant") === options()[1].id);
    key(search(), "ArrowUp");
    key(search(), "ArrowUp");
    check("Up stops at the top", options()[0].classList.contains("active"));
    key(search(), "ArrowDown");
    const enter = key(search(), "Enter");
    check("Enter picks it and closes the list", enter.defaultPrevented && !isOpen() && document.activeElement === trigger());
    check("the files show it's loading", fileList().getAttribute("aria-busy") === "true" && note().startsWith("Loading the commit's changes"));
    await until("the commit's own files show", () => JSON.stringify(files()) === '["/src/cache.ts","/src/cache.test.ts"]');
    check("the count follows the commit", count() === "2" && fileList().getAttribute("aria-busy") === "false");
    check("the trigger names the commit", label() === "Fix the cache bug" && num() === "3" && hint() === "3333cccc");
    check("each file box is marked with the commit", [...fileList().querySelectorAll(".file")].every((f) => f.dataset.commit === C3));
    check("the commit's message, author and time show", !info().hidden && info().querySelector(".cp-info-title").textContent === "Fix the cache bug" &&
        info().querySelector(".cp-info-body").textContent === "The cache kept stale entries.\nNow it expires them." &&
        info().querySelector(".cp-info-author").textContent === "Ana Silva" && info().querySelector(".cp-avatar").textContent === "AS" &&
        !!info().querySelector("time[datetime]"));
    check("with its id to copy and a link to Azure DevOps", info().querySelector(".cp-sha code").textContent === "3333cccc" && !!info().querySelector(".cp-open"));
    check("and says it's read-only", /read-only/.test(info().querySelector(".cp-info-note").textContent));
    check("Next is off on the newest commit", next().disabled && prev().title === "Previous: Commit 2: Add retry to the client");

    // A commit's file diffs against its parent, and offers Ask Copilot but no comment.
    fileList().querySelector(".file-head").click();
    await until("the commit's diff loads", () => !!fileList().querySelector(".file.open table.diff"));
    const diffAsk = await askedFor("/api/diff", (q) => q.path === "/src/cache.ts");
    check(`the diff is the commit against its parent (${JSON.stringify(diffAsk.at(-1)?.query)})`, diffAsk.at(-1)?.query.src === C3 && diffAsk.at(-1)?.query.base === C2);
    const cell = [...fileList().querySelectorAll(".file.open table.diff td")].find((td) => td.textContent.includes("cache.expire"));
    // The toolbar hides each frame when the page lacks focus or the selection is
    // off screen; a hidden test window often lacks focus, so stand in for it.
    document.hasFocus = () => true;
    const selectIn = (node) => {
        node.scrollIntoView({ block: "center" });
        const range = document.createRange();
        range.selectNodeContents(node);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        node.closest("tbody").dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    };
    selectIn(cell);
    await until("a selection in a commit's diff shows the toolbar", () => document.querySelector(".sel-toolbar") && !document.querySelector(".sel-toolbar").hidden, 500);
    check("which can ask Copilot but not comment", !document.querySelector(".sel-toolbar .sel-ask").hidden && document.querySelector(".sel-toolbar .sel-comment").hidden);
    window.getSelection().removeAllRanges();
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    // Previous twice, fast: the slow commit 2 never paints over commit 1.
    prev().click();
    check("Previous goes to commit 2", label() === "Add retry to the client" && num() === "2");
    await sleep(60);
    prev().click();
    check("Previous again goes to commit 1", label() === "Initial import" && num() === "1");
    check("the list's copy is cut short, so it says so", info().querySelector(".cp-info-title").textContent === "Initial import…");
    await until("commit 1's failure shows", () => /TF401028/.test(note()));
    const retry = fileList().querySelector(".cp-error button");
    check("with Try again", retry?.textContent.trim() === "Try again");
    await sleep(850);
    check("commit 2's late answer never paints", /TF401028/.test(note()) && label() === "Initial import");
    check("Previous now goes to All changes", prev().title === "Previous: All changes");
    retry.click();
    await until("Try again loads it", () => note() === "This commit changes no files.");
    check("an empty commit counts 0", count() === "0" && files().length === 0);
    check("and shows the whole message once loaded", info().querySelector(".cp-info-title").textContent === "Initial import" && info().querySelector(".cp-info-body").textContent === "With the whole body.");

    // Next, Next: commit 2 came back late, so it is cached; commit 3 too.
    next().click();
    await until("Next shows commit 2 at once, from the cache", () => JSON.stringify(files()) === '["/src/client.ts"]', 100);
    next().click();
    await until("Next shows commit 3 from the cache", () => files().length === 2, 100);
    check("each commit was fetched once", (await askedFor("/api/pr-commit", (q) => q.commit === C2)).length === 1 && (await askedFor("/api/pr-commit", (q) => q.commit === C3)).length === 1);

    // Search: message, author, number and id.
    trigger().click();
    check("reopened, the picked commit is selected and active", options()[1].getAttribute("aria-selected") === "true" && options()[1].classList.contains("active") && !!options()[1].querySelector(".cp-opt-check svg"));
    type(search(), "retry");
    check("search finds a message", JSON.stringify(optionTitles()) === '["Add retry to the client"]');
    type(search(), "#1");
    check("search finds a number", JSON.stringify(optionTitles()) === '["Initial import"]');
    type(search(), "3333cc");
    check("search finds a commit id", JSON.stringify(optionTitles()) === '["Fix the cache bug"]');
    type(search(), "ana");
    check("search finds an author", JSON.stringify(optionTitles()) === '["Fix the cache bug","Initial import"]');
    type(search(), "zzz");
    check("no match says so", options().length === 0 && part(".cp-status").textContent === "No commits match “zzz”." && !search().hasAttribute("aria-activedescendant"));
    type(search(), "all");
    check("All changes can be searched for", JSON.stringify(optionTitles()) === '["All changes"]');
    const escape = key(search(), "Escape");
    check("Escape closes just the list", escape.defaultPrevented && !isOpen() && document.activeElement === trigger() && document.querySelector("#readingPane").classList.contains("open"));

    // Keyboard and pointer ways in and out.
    key(trigger(), "ArrowDown");
    check("Down on the trigger opens the list", isOpen() && document.activeElement === search() && search().value === "");
    key(search(), "Tab");
    check("Tab closes it", !isOpen());
    trigger().click();
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    check("a click outside closes it", !isOpen());

    // A refresh keeps the picked commit, from the cache.
    const before = cp();
    section().closest(".detail-view").querySelector(".pr-refresh").click();
    await until("the refresh rebuilds the picker", () => cp() && cp() !== before && hint() === "3333cccc");
    await until("and keeps the commit's files", () => files().length === 2 && count() === "2");
    check("without fetching the commit again", (await askedFor("/api/pr-commit", (q) => q.commit === C3)).length === 1);
    check("but asking for new commits", (await askedFor("/api/pr-commits", (q) => q.id === "7")).length === 2);

    // Jumping to a comment brings All changes back, and opens the file.
    await revealThread({ id: 999, filePath: "/src/b.ts" });
    check("revealing a thread returns to All changes", label() === "All changes" && count() === "3" && files().length === 3 && info().hidden);
    check("and opens its file", fileList().querySelector('.file[data-path="/src/b.ts"]').classList.contains("open"));
    check("whose diff is the whole PR's", (await askedFor("/api/diff", (q) => q.path === "/src/b.ts")).at(-1)?.query.src === C3 && (await askedFor("/api/diff", (q) => q.path === "/src/b.ts")).at(-1)?.query.base === "0".repeat(40));
    await until("its diff loads", () => !!fileList().querySelector('.file[data-path="/src/b.ts"] table.diff'));
    selectIn([...fileList().querySelectorAll('.file[data-path="/src/b.ts"] table.diff td')].find((td) => td.textContent.includes("cache.expire")));
    await until("a selection in All changes shows the toolbar", () => !document.querySelector(".sel-toolbar").hidden, 500);
    check("which can comment", !document.querySelector(".sel-toolbar .sel-comment").hidden);
    window.getSelection().removeAllRanges();
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    // The note's All changes link.
    next().click();
    await until("Next picks commit 1 again", () => label() === "Initial import" && note() === "This commit changes no files.");
    info().querySelector(".cp-all").click();
    check("the note's All changes link goes back", label() === "All changes" && files().length === 3 && document.activeElement === trigger());

    // ---- A PR whose commits fail to load ----
    await openDetail(pr(8));
    await until("the second PR opens", () => !!cp() && !!files().length);
    await until("the picker says the commits are unavailable", () => hint() === "Commits unavailable");
    check("and still shows every file", files().length === 3 && label() === "All changes");
    trigger().click();
    check("its list says why, with Try again", /TF401019/.test(part(".cp-status").textContent) && !!part(".cp-status .cp-retry") && JSON.stringify(optionTitles()) === '["All changes"]');
    part(".cp-status .cp-retry").click();
    await until("and fails again, saying so", () => /TF401019/.test(part(".cp-status").textContent) && !!part(".cp-status .cp-retry"));
    check("it asked twice", (await askedFor("/api/pr-commits", (q) => q.id === "8")).length === 2);
    key(search(), "Escape");

    // ---- A PR with no commits: no picker ----
    await openDetail(pr(9));
    await until("the third PR opens", () => !!cp() && files().length === 3);
    await until("a PR with no commits hides the picker", () => cp().hidden);

    // Closing the pane while the list is open leaves nothing behind.
    await openDetail(pr(7));
    await until("the PR opens again", () => hint() === "3 commits");
    trigger().click();
    closePane();
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    check("closing the pane with the list open is quiet", errors.length === 0);

    // Wiring for the main process's real mouse and keys.
    await openDetail(pr(7));
    await until("the PR opens for real input", () => hint() === "3 commits");
    window.__t = { trigger, search, options, isOpen, label, files, errors };
    check(`no errors (${errors.join("; ")})`, errors.length === 0);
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
            const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, backgroundThrottling: false } });
            await win.loadURL(${JSON.stringify(url)});
            win.webContents.focus();
            let result = { failures: [] };
            try {
                result = await win.webContents.executeJavaScript(${JSON.stringify(`(${inPage.toString()})().catch((error) => ({ failures: [...(window.__failures || []), error.stack] }))`)});
                if (result.failures.length) {
                    process.stdout.write("RESULT " + JSON.stringify(result) + "\\n");
                    return app.exit(0);
                }
                const run = async (code) => {
                    try { return await win.webContents.executeJavaScript(code); }
                    catch (error) { throw new Error(code + ": " + error.message); }
                };
                const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
                const until = async (name, code) => {
                    for (let i = 0; i < 80; i++) {
                        if (await run(code)) return true;
                        await sleep(25);
                    }
                    result.failures.push(name);
                    return false;
                };
                const press = (keyCode, modifiers = []) => {
                    win.webContents.sendInputEvent({ type: "keyDown", keyCode, modifiers });
                    win.webContents.sendInputEvent({ type: "keyUp", keyCode, modifiers });
                };
                const center = (expr) => run('JSON.parse(JSON.stringify((() => { const r = (' + expr + ').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()))');
                const click = async (expr) => {
                    const point = await center(expr);
                    win.webContents.sendInputEvent({ type: "mouseMove", ...point });
                    win.webContents.sendInputEvent({ type: "mouseDown", ...point, button: "left", clickCount: 1 });
                    win.webContents.sendInputEvent({ type: "mouseUp", ...point, button: "left", clickCount: 1 });
                };

                // A real click opens the list; a real click on a commit picks it.
                await run("__t.trigger().scrollIntoView({ block: 'start' })");
                await sleep(50);
                await click("__t.trigger()");
                await until("a real click opens the list", "__t.isOpen() && __t.options().length === 4");
                await click("__t.options()[2]");
                await until("a real click on a commit picks it", "!__t.isOpen() && __t.label() === 'Add retry to the client'");
                await until("and shows its files", "JSON.stringify(__t.files()) === '[\\"/src/client.ts\\"]'");

                // Real keys: Down opens, typing searches, Enter picks, Escape closes just the list.
                await run("__t.trigger().focus()");
                press("Down");
                await until("a real Down opens the list", "__t.isOpen() && document.activeElement === __t.search()");
                for (const ch of "fix") win.webContents.sendInputEvent({ type: "char", keyCode: ch });
                await until("real typing searches", "__t.options().length === 1");
                press("Return");
                await until("a real Enter picks the match", "__t.label() === 'Fix the cache bug' && !__t.isOpen()");
                press("Down");
                await until("the list opens again", "__t.isOpen()");
                press("Escape");
                await until("a real Escape closes just the list", "!__t.isOpen()");
                if (!await run("document.querySelector('#readingPane').classList.contains('open')")) result.failures.push("a real Escape on the list leaves the PR open");

                ${process.env.ADO_PR_OPS_UI_SCREENSHOT ? `
                    press("Down");
                    await sleep(400);
                    require("node:fs").writeFileSync(${JSON.stringify(process.env.ADO_PR_OPS_UI_SCREENSHOT)}, (await win.webContents.capturePage()).toPNG());
                    press("Escape");
                    await sleep(200);
                    require("node:fs").writeFileSync(${JSON.stringify(process.env.ADO_PR_OPS_UI_SCREENSHOT.replace(/\.png$/, "-info.png"))}, (await win.webContents.capturePage()).toPNG());
                ` : ""}
                const errors = await run("__t.errors.join('; ')");
                if (errors) result.failures.push("page errors: " + errors);
                process.stdout.write("RESULT " + JSON.stringify(result) + "\\n");
            } catch (error) {
                result.failures.push(String(error.message || error));
                process.stdout.write("RESULT " + JSON.stringify(result) + "\\n");
            }
            app.exit(0);
        });
    `);
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = await new Promise((resolve, reject) => {
        const child = spawn(electron, [main], { env, stdio: ["ignore", "pipe", "pipe"] });
        let output = "";
        let errors = "";
        const timeout = setTimeout(() => { child.kill(); reject(new Error("Electron UI test timed out")); }, 90_000);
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
    console.log("commit-picker-ui-harness: ok");
} finally {
    await new Promise((r) => server.close(r));
    // Electron's helpers can hold the profile for a moment after it exits: retry, and never let cleanup hide the result.
    try { rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch {}
}
