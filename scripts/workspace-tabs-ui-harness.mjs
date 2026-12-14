// The Workspace's panels as tabs, in a hidden Electron window: a section dragged by its title onto
// another's title joins it as a tab; tabs switch by click and arrow keys; a tab dragged away is a
// panel again; the header's menu does the same; Esc calls a drag off; Devis's name opens its menu.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..", "web");
const root = mkdtempSync(join(tmpdir(), "workspace-tabs-ui-"));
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
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (name, test) => {
        for (let i = 0; i < 300; i++) {
            if (test()) return true;
            await sleep(10);
        }
        failures.push("timed out: " + name);
        return false;
    };
    const lead = { sessionId: null, messages: [], pending: false, partial: "", activity: "", error: null, model: "", currentModel: null };
    let todayServed = false;
    window.fetch = async (path) => {
        const url = new URL(path, location.href);
        let data = {};
        switch (url.pathname) {
            case "/api/jarvis/today": data = { domains: [], reviewed: [], folders: [], organizations: [], todos: [] }; todayServed = true; break;
            case "/api/jarvis/lead": data = lead; break;
            case "/api/jarvis/lead/commands": data = { commands: [] }; break;
            case "/api/models": data = { models: [] }; break;
        }
        return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    localStorage.clear();
    const { showJarvis, hideJarvis } = await import("/jarvis.js");
    const view = document.getElementById("jarvisView");
    showJarvis({ openSettings() {} });

    const pn = (id) => view.querySelector(`[data-panel="${id}"]`);
    const head = (id) => pn(id).querySelector(":scope > .rs-h");
    const title = (id) => head(id).querySelector(".rs-t");
    const tab = (id) => view.querySelector(`.pn-tab[data-tab="${id}"]`);
    const strip = () => view.querySelector(".pn-tabs");
    const tabsShown = () => [...(strip()?.querySelectorAll(".pn-tab") ?? [])].map((b) => b.dataset.tab);
    const hidden = (id) => getComputedStyle(pn(id)).display === "none";
    const saved = () => localStorage.getItem("adoPrOps.workspace.layout") ?? "";
    const columnOf = (id) => [...view.querySelectorAll(".jv-cols > .jv-col")].indexOf(pn(id).closest(".jv-col"));
    const mid = (node) => {
        const r = node.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    const pointer = (type, target, { x, y }) =>
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: "mouse", isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    /** Press on `from`, move to `to` (a point) in two steps, and either let go or leave it held. */
    const drag = (from, to, release = true) => {
        const a = mid(from);
        pointer("pointerdown", from, a);
        pointer("pointermove", document.body, { x: a.x + 8, y: a.y + 8 });
        pointer("pointermove", document.body, to);
        if (release) pointer("pointerup", document.body, to);
    };
    const menuItem = (label) => [...document.querySelectorAll(".ctx-menu .detail-menu-item")].find((b) => b.textContent.trim() === label);
    const openMenu = (node) => {
        const { x, y } = mid(node);
        node.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    };

    await until("the columns are laid out", () => !view.classList.contains("flat") && !!pn("comms")?.closest(".jv-col") && head("domains")?.getBoundingClientRect().height > 0);
    // The day's first load paints the sections' counts; let it land first.
    await until("the day is loaded", () => todayServed);
    await sleep(200);
    check("no tabs to begin with", !strip()?.isConnected && !view.querySelector(".pn-off"));
    check("sections have no grips", !view.querySelector(".pn-grip"));

    // Drag Communication by its title onto Domains' title: they share a place, Communication showing.
    drag(title("comms"), mid(head("domains")), false);
    check("over a title bar, it lights as a tab drop", head("domains").classList.contains("tab-drop"));
    check("the label says it'll be a tab", /tab with Domains/.test(document.querySelector(".pn-ghost")?.textContent ?? ""));
    pointer("pointerup", document.body, mid(head("domains")));
    check("no drop marks are left behind", !view.querySelector(".tab-drop") && !document.querySelector(".pn-ghost") && !view.querySelector(".pn-lifted"));
    check(`a tab strip holds Domains and Communication (got ${tabsShown()})`, JSON.stringify(tabsShown()) === '["domains","comms"]');
    check("the strip sits in Communication's header", strip()?.parentElement === head("comms"));
    check("the dropped one shows", tab("comms")?.getAttribute("aria-selected") === "true" && tab("domains")?.getAttribute("aria-selected") === "false");
    check("Domains is out of view", hidden("domains") && !hidden("comms"));
    check("the showing panel's own name gives way to the tabs", pn("comms").querySelector(".rs-name").getBoundingClientRect().width <= 1);
    check("the group is saved", saved().includes('"tabs":["domains","comms"]'));
    check("they're in the right-hand column", columnOf("comms") === 2);

    // A tab keeps up with its section's count.
    const count = pn("domains").querySelector(".rs-n");
    const was = count.textContent;
    count.textContent = "42";
    await sleep(0);
    check(`the tab mirrors the section's count (got ${JSON.stringify(tab("domains")?.querySelector(".pn-tab-n")?.textContent)})`, tab("domains")?.querySelector(".pn-tab-n")?.textContent === "42");
    count.textContent = was;

    // Click a tab; walk them with the arrow keys.
    await sleep(450);
    tab("domains").click();
    check("clicking Domains' tab shows it", !hidden("domains") && hidden("comms") && strip()?.parentElement === head("domains"));
    tab("domains").focus();
    tab("domains").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    check("Right shows the next tab and takes focus to it", !hidden("comms") && hidden("domains") && document.activeElement === tab("comms"));
    tab("comms").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    check("Right from the last wraps to the first", !hidden("domains") && document.activeElement === tab("domains"));
    check("only the showing tab is in the Tab order", tab("domains").tabIndex === 0 && tab("comms").tabIndex === -1);

    // Drag Communication's tab out, below Note on the left: it's a panel again, and Domains alone.
    const note = pn("note").getBoundingClientRect();
    drag(tab("comms"), { x: note.left + note.width / 2, y: note.bottom - 10 });
    check("the tab strip is gone", !strip()?.isConnected && !view.querySelector(".pn-off, .pn-in-tabs"));
    check("Communication landed in the left column", columnOf("comms") === 0 && !hidden("comms"));
    check("Domains is a panel of its own again", !hidden("domains") && columnOf("domains") === 2 && pn("domains").querySelector(".rs-name").getBoundingClientRect().width > 1);
    check("nothing's saved as tabs", !saved().includes('"tabs"'));

    // The header's menu makes and undoes tabs too.
    await sleep(450);
    openMenu(title("comms"));
    menuItem("Add Communication as a tab of Pull Requests")?.click();
    check(`the menu made Pull Requests and Communication tabs (got ${tabsShown()})`, JSON.stringify(tabsShown()) === '["prs","comms"]' && !hidden("comms") && hidden("prs"));
    openMenu(tab("prs"));
    check("a tab's menu is its group's", document.querySelector(".ctx-menu")?.getAttribute("aria-label") === "Move Pull Requests + Communication");
    menuItem("Take Pull Requests out of the tabs")?.click();
    check("Take out ends the group", !strip()?.isConnected && !hidden("prs") && !hidden("comms"));
    const cols = JSON.parse(saved()).columns.map((c) => c.panels.map((p) => p.id));
    const col = cols.find((c) => c.includes("comms"));
    check(`it lands right under its group's place (got ${JSON.stringify(col)})`, col?.indexOf("prs") === col?.indexOf("comms") + 1);

    // Esc calls a drag off: nothing moves.
    const before = saved();
    drag(title("meetings"), mid(head("domains")), false);
    check("the drag is under way", head("domains").classList.contains("tab-drop"));
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    pointer("pointerup", document.body, mid(head("domains")));
    check("Esc leaves everything where it was", saved() === before && !strip()?.isConnected && !view.querySelector(".tab-drop, .pn-lifted") && !document.querySelector(".pn-ghost"));

    // Devis is never a tab: its name opens its Move menu, with no tab entries.
    await sleep(450);
    const who = view.querySelector('.pn-devis [data-act="pn-move"]');
    check("Devis's name is a button", who?.tagName === "BUTTON" && who.classList.contains("jv-who"));
    who?.click();
    const menu = document.querySelector('.ctx-menu[aria-label="Move Devis"]');
    check("clicking Devis's name opens its Move menu", !!menu);
    check("Devis's menu has no tab entries", ![...(menu?.querySelectorAll(".detail-menu-item") ?? [])].some((b) => /tab/i.test(b.textContent)));
    menu?.querySelector(".detail-menu-item")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    check("Esc closes it", !document.querySelector(".ctx-menu"));
    openMenu(title("domains"));
    check("no section offers Devis as a tab", !!menuItem("Add Domains as a tab of Pull Requests") && !menuItem("Add Domains as a tab of Devis"));
    document.querySelector(".ctx-menu .detail-menu-item")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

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
    console.log("workspace-tabs-ui-harness: ok");
} finally {
    await new Promise((r) => server.close(r));
    rmSync(root, { recursive: true, force: true });
}
