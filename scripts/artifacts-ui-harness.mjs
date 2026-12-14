// The Artifacts window (artifacts.html, artifacts.ts) and the domain drawer's Artifacts tab that opens it, in hidden
// Electron windows: the list and the file beside it, files picked here or asked for through the hash, asking a worker
// about selected text, editing with saves as it's typed (failed saves, and a worker's write in between), new notes, delete, pictures and files that aren't text, following a
// worker's changes, a removed domain, and the drawer opening the window, making a note into its editor, and reading
// its list again on the window's word.
// Set ADO_PR_OPS_UI_SCREENSHOT to a .png path to save the window at 1080 × 820 (and at 600 × 700, beside it as -narrow.png),
// with a picture open (-picture.png) and a file that isn't text (-other.png).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DOMAIN = "0f8fad5b-d9cb-469f-a165-70867728950e";
const web = resolve(dirname(fileURLToPath(import.meta.url)), "..", "web");
const picture = readFileSync(resolve(web, "..", "assets", "icon.png"));
// Two solid-color VP8 frames, 64 x 36, one second long.
const video = Buffer.from("GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZ0DaFUmpZqAq17GDD0JATYCEdGVzdFdBhHRlc3REiYhAj0AAAAAAABZUrmujrqHXgQFzxYEBg4EBhoVWX1ZQOCPjg4QdzWUA4IawgUC6gSQfQ7Z1QIfngQCjvIEAAIBQAwCdASpAACQAPpFIoEwlpCMiIqgAsBIJZwAAFp6E2mMbIAD+5fo/gy22Kj/9avdf6tG0AAAAAKPEgQH0gJADAJ0BKkAAJAA+kUigTCWkIyIiqACwEglpANAYB5FeCCQkWAAA/vBsr1aTSLz+WRiK5gjNxEBNuBf/oguAAAA=", "base64");
const root = mkdtempSync(join(tmpdir(), "artifacts-ui-"));
const shot = process.env.ADO_PR_OPS_UI_SCREENSHOT ? resolve(process.env.ADO_PR_OPS_UI_SCREENSHOT).replace(/\\/g, "/") : "";
const electron = (await import("electron")).default;

// ---- in the window, before artifacts.js runs: the domain's files and a fake API over them -------------------------

function fake(domain) {
    const mode = new URLSearchParams(location.search).get("fake") || "";
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let clock = Date.now() - 60 * 60_000;
    const stamp = () => new Date((clock += 1000)).toISOString();
    const dir = "C:\\Domains\\Devis app development\\artifacts";
    const S = {
        workers: [{ sessionId: "ac000000-0000-4000-8000-000000000001", label: "River", busy: true },
                  { sessionId: "ac000000-0000-4000-8000-000000000002", label: "Sky", busy: false }],
        log: [],
        title: "Devis app development",
        gone: mode === "gone",
        files: new Map(),
        createdAt: new Date(clock - 86_400_000).toISOString(),
    };
    const put = (name, content) => S.files.set(name, { name, content, modifiedAt: stamp() });
    // A file that isn't text: the service sends its kind and size, and no content.
    const putFile = (name, kind, bytes) => S.files.set(name, { name, content: "", kind, bytes, modifiedAt: stamp() });
    put("data.json", '{ "a": 1 }');
    put("recap.md", "# Recap\n\nAll done.");
    put("note.md", "# Shared note\n\nDecisions go here.");
    put("design.md", "# Design\n\nThe window.\n\n```mermaid\ngraph TD\n  A[Drawer] --> B[Window]\n```\n");
    if (mode === "mixed") {
        putFile("build-output.zip", "binary", Math.round(5.4 * 1024 * 1024));
        putFile("screenshot.png", "image", 48_213);
    }
    const lower = (s) => String(s || "").toLowerCase();
    const find = (name) => [...S.files.values()].find((f) => lower(f.name) === lower(name)) || null;
    const size = (f) => f.bytes ?? new TextEncoder().encode(f.content).length;
    const info = (f) => ({ name: f.name, size: size(f), modifiedAt: f.modifiedAt });
    const artifact = (f) => ({ ...info(f), content: f.content, path: `${dir}\\${f.name}`, ...(f.kind ? { kind: f.kind } : {}),
        ...(f.name === "design.md" ? { creatorSessionId: S.workers[0].sessionId } : {}) });
    const rank = (n) => (lower(n) === "note.md" ? 0 : lower(n) === "recap.md" ? 1 : 2);
    const list = () =>
        [...S.files.values()].sort((a, b) => rank(a.name) - rank(b.name) || b.modifiedAt.localeCompare(a.modifiedAt)).map(info);
    const calls = [];
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    window.fetch = async (input, init = {}) => {
        const url = new URL(String(input), location.href);
        const q = url.searchParams;
        const body = init.body ? JSON.parse(init.body) : null;
        const method = init.method || "GET";
        calls.push({ path: url.pathname, method, q: Object.fromEntries(q), body });
        await sleep(5);
        if (url.pathname === "/api/ping") return json({ pid: 1, startedAt: 1 });
        if (url.pathname === "/api/jarvis/workers/message") {
            S.log = [{ role: "user", content: body.text, timestamp: new Date().toISOString() },
                     { role: "assistant", content: "1. It is the artifact window.\n2. The diagram shows it.", timestamp: new Date().toISOString() }];
            return json({ result: "queued" });
        }
        if (url.pathname === "/api/jarvis/workers/log") return json({ messages: S.log });
        if (url.pathname === "/api/jarvis/workers/live") return json({ live: { busy: false, queue: [] } });
        const id = body?.id ?? q.get("id");
        if (S.gone || id !== domain) return json({ error: "Domain not found." }, 404);
        if (S.failSaves && method === "POST" && url.pathname === "/api/jarvis/artifact") {
            S.failSaves--;
            return json({ error: "The disk is full." }, 500);
        }
        switch (url.pathname) {
            case "/api/jarvis/artifacts":
                return json({ artifacts: list(), dir, title: S.title, workers: S.workers });
            case "/api/jarvis/artifact": {
                const name = method === "POST" ? body.name : q.get("name");
                const cur = find(name);
                if (method === "POST") {
                    if (body.create && cur) return json({ error: `${name} is already in this domain's Artifacts.` }, 409);
                    if (cur?.kind) return json({ error: `${cur.name} isn't a text file, so it can't be changed here.` }, 409);
                    if (typeof body.base === "string" && cur && cur.content !== body.base) {
                        return json({ error: `${cur.name} changed while you were editing it.` }, 409);
                    }
                    put(cur ? cur.name : name, body.content);
                    return json({ artifact: artifact(find(name)) });
                }
                if (cur) return json({ artifact: artifact(cur) });
                if (lower(name) === "note.md") return json({ artifact: { name: "note.md", size: 0, modifiedAt: S.createdAt, content: "", path: `${dir}\\note.md` } });
                return json({ error: "No such artifact." }, 404);
            }
            case "/api/jarvis/artifact/delete":
                S.files.delete(find(body.name)?.name);
                return json({ ok: true });
            case "/api/jarvis/artifacts/open-folder":
                return json({ ok: true });
            case "/api/jarvis/artifact/reveal":
                return find(body.name) ? json({ ok: true }) : json({ error: `There is no artifact named ${body.name}.` }, 404);
        }
        return json({ error: "Not found" }, 404);
    };
    const broadcasts = [];
    new BroadcastChannel("devis-artifacts").addEventListener("message", (e) => broadcasts.push(e.data));
    const errors = [];
    window.addEventListener("error", (e) => errors.push(`error: ${e.message}`));
    window.addEventListener("unhandledrejection", (e) => errors.push(`unhandled: ${(e.reason && e.reason.stack) || e.reason}`));
    const consoleError = console.error.bind(console);
    console.error = (...args) => {
        errors.push(`console.error: ${args.map(String).join(" ")}`);
        consoleError(...args);
    };
    window.W = { S, calls, broadcasts, errors, put, putFile, find, dir, stamp };
}

// ---- the window's checks ---------------------------------------------------------------------------------------------

function windowSteps(domain) {
    const failures = [];
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const check = (name, ok) => { if (!ok) failures.push(name); };
    const until = async (name, test, ms = 3000) => {
        const end = performance.now() + ms;
        for (;;) {
            let ok = false;
            try { ok = !!test(); } catch { ok = false; }
            if (ok) return true;
            if (performance.now() > end) {
                failures.push(`timed out: ${name}`);
                return false;
            }
            await sleep(10);
        }
    };
    const $ = (s) => document.querySelector(s);
    const $$ = (s) => [...document.querySelectorAll(s)];
    const { S, calls, broadcasts, errors, put, find, dir, stamp } = window.W;
    const names = () => $$(".aw-file").map((b) => b.dataset.name);
    const item = (name) => $$(".aw-file").find((b) => b.dataset.name === name);
    const current = () => $$('.aw-file[aria-current="true"]').map((b) => b.dataset.name);
    const crumb = () => $(".aw-crumb")?.textContent || "";
    const area = () => $(".aw-main textarea");
    const toastText = () => ($("#toast") && !$("#toast").hidden ? $("#toast").textContent : "");
    const posts = () => calls.filter((c) => c.method === "POST" && c.path === "/api/jarvis/artifact");
    const press = (target, key, opts = {}) =>
        target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...opts }));
    const shows = (name, test) => until(`${name} shows`, () => crumb() === name && !$(".aw-main .spinner") && (!test || test()));
    const viewing = () => !!$(".aw-block") && !area() && !crumb().startsWith("Editing ");
    const first = () => $(".aw-block");
    const clearToast = () => { if ($("#toast")) $("#toast").hidden = true; };
    // Longer than the window waits after typing before it saves.
    const SAVE_PAUSE = 900;
    const type = (el, text) => { el.value = text; el.dispatchEvent(new Event("input", { bubbles: true })); };
    const saveText = () => $(".aw-save-text")?.textContent || "";
    const pill = () => $(".aw-askpill");
    const menuItem = (label) => $$(".ctx-menu .detail-menu-item").find((b) => b.querySelector(".detail-menu-label")?.textContent === label);
    const menuLabels = () => $$(".ctx-menu .detail-menu-label").map((n) => n.textContent);
    const rightClick = (el) => el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 240, clientY: 240 }));

    return (async () => {
        // ---- the first paint ----
        await until("the list loads", () => names().length === 4);
        check("the list is note, recap, then newest", JSON.stringify(names()) === JSON.stringify(["note.md", "recap.md", "design.md", "data.json"]));
        check("the window title names the domain", document.title === "Devis app development \u00b7 Artifacts");
        check("the title bar names the domain", $("#artsTitle").textContent === "Artifacts \u00b7 Devis app development");
        check("the count shows", $(".aw-count").textContent === " 4");
        check("the folder shows under the list", $(".aw-dir").textContent === dir && !$(".aw-dir").hidden);
        check("roles show in the meta line", item("note.md").querySelector(".aw-file-meta").textContent.startsWith("Shared note \u00b7 ") &&
            item("recap.md").querySelector(".aw-file-meta").textContent.startsWith("Recap \u00b7 "));
        await shows("note.md", () => $(".aw-md h1")?.textContent === "Shared note");
        check("without a file in the hash, the note opens", current().join() === "note.md" && location.hash === "#file=note.md");
        check("the note is directly editable but can't be deleted", !!first() && !$('[data-act="aw-edit"], [data-act="aw-delete"]'));
        check("the file's path shows", $(".aw-path")?.textContent === `${dir}\\note.md`);
        check("the request names the domain", calls.some((c) => c.path === "/api/jarvis/artifacts" && c.q.id === domain));

        // ---- picking files ----
        item("design.md").click();
        await shows("design.md", () => $(".aw-md h1")?.textContent === "Design");
        check("a pick goes in the hash", location.hash === "#file=design.md");
        check("the list marks it", current().join() === "design.md");
        check("other files have Delete", !!$('[data-act="aw-delete"]'));
        await until("the diagram draws", () => $(".aw-md .mermaid.rendered svg"), 8000);
        const ask = () => $(".aw-ask-action");
        const add = text => {
            const input = $(".cw-ask textarea");
            input.value = text;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            $('.cw-ask [data-a="add"]').click();
        };
        const select = el => {
            const range = document.createRange();
            range.selectNodeContents(el);
            getSelection().removeAllRanges();
            getSelection().addRange(range);
            document.dispatchEvent(new Event("selectionchange"));
        };
        check("the artifact creator is named", ask()?.textContent.includes("River"));
        select($(".aw-md p"));
        ask().click();
        add("What window is this?");
        ask().click();
        add("Explain the diagram.");
        const preview = $(".cw-qprev pre")?.textContent;
        check("the preview identifies the surface, selected passage and whole file", preview?.includes("Artifacts view") &&
            preview.includes("1. design.md") && preview.includes("The window.") && preview.includes("2. design.md (whole file)"));
        item("note.md").click();
        await shows("note.md", viewing);
        const picker = $(".aw-ask-worker");
        check("shared files require an explicit worker", !picker.value && ask().disabled);
        picker.value = S.workers[1].sessionId;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
        check("Sky does not inherit River's queue", !$(".cw-qi") && ask().textContent.includes("Sky"));
        item("design.md").click();
        await shows("design.md", () => $(".cw-qi"));
        check("River's queue survives the file switch", $$(".cw-qi").length === 2);
        $('.cw-queue [data-q="send"]').click();
        await until("one batch is sent to the creator", () => calls.some(c => c.path === "/api/jarvis/workers/message" &&
            c.body.sessionId === S.workers[0].sessionId && c.body.mode === "queue" && c.body.text === preview));
        await until("numbered replies appear in the Artifacts window", () => $(".cw-sent")?.textContent.includes("It is the artifact window."), 10000);

        // ---- asking about a selection ----
        const queued = (text) => $$(".cw-qi").some((q) => q.textContent.includes(text));
        select($(".aw-md p"));
        await until("a selection shows the Ask pill", () => pill() && !pill().hidden);
        check("the pill names the creator", pill().textContent.includes("Ask River"));
        pill().dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
        pill().click();
        await until("the pill opens the question box", () => $(".cw-ask textarea"));
        check("the question box quotes the selection", $(".cw-ask .cw-qi-ex")?.textContent === "The window.");
        check("the pill gives way to the question box", pill().hidden);
        add("Why a window?");
        check("the pill's question joins the queue", queued("Why a window?"));
        select($(".aw-md p"));
        rightClick($(".aw-md p"));
        await until("right-click on a selection offers Ask", () => menuItem("Ask River about the selection\u2026"));
        check("and Copy", menuLabels().includes("Copy"));
        menuItem("Ask River about the selection\u2026").click();
        await until("the menu opens the question box", () => $(".cw-ask textarea"));
        add("And the menu?");
        check("the menu's question joins the queue", queued("And the menu?"));
        getSelection().removeAllRanges();
        document.dispatchEvent(new Event("selectionchange"));
        await until("without a selection the pill hides", () => pill().hidden);
        rightClick($(".aw-md p"));
        check("right-click without a selection isn't taken", !$(".ctx-menu"));

        // A selection in the block being edited asks about its source.
        press($(".aw-md p").closest(".aw-block"), "Enter");
        await until("the block opens", () => area()?.value === "The window.");
        area().setSelectionRange(4, 10);
        area().dispatchEvent(new Event("select", { bubbles: true }));
        await until("a selection in the open block shows the pill", () => !pill().hidden);
        pill().dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
        pill().click();
        await until("the edit's pill opens the question box", () => $(".cw-ask textarea"));
        check("it quotes the selected source", $(".cw-ask .cw-qi-ex")?.textContent === "window");
        check("the block stays open under the question box", !!area() && crumb() === "Editing design.md");
        press($(".cw-ask textarea"), "Escape");
        check("closing the question box goes back to the block", document.activeElement === area());
        area().setSelectionRange(0, 3);
        rightClick(area());
        await until("right-click in the open block offers Ask", () => menuItem("Ask River about the selection\u2026"));
        check("the block stays open under the menu", !!area());
        press(document.activeElement, "Escape");
        check("closing the menu goes back to the block", document.activeElement === area());
        press(area(), "Escape");
        await until("Escape closes the untouched block", viewing);

        // Without a known creator, the pill and the menu list the domain's workers.
        item("recap.md").click();
        await shows("recap.md", () => $(".aw-md p"));
        select($(".aw-md p"));
        await until("the pill shows on a shared file", () => !pill().hidden);
        check("it asks who should answer", pill().textContent.includes("Ask a worker"));
        pill().dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
        pill().click();
        await until("the pill lists the workers", () => menuItem("Ask River\u2026") && menuItem("Ask Sky\u2026"));
        menuItem("Ask Sky\u2026").click();
        await until("the chosen worker's question box opens", () => $(".cw-ask")?.getAttribute("aria-label") === "Ask Sky");
        check("the choice sticks for the file", $(".aw-ask-worker").value === S.workers[1].sessionId);
        press($(".cw-ask textarea"), "Escape");
        getSelection().removeAllRanges();
        item("design.md").click();
        await shows("design.md", () => queued("Why a window?") && queued("And the menu?"));
        check("the creator's queue kept both selection asks", $$(".cw-qi").length === 2);
        item("data.json").click();
        await shows("data.json", () => $(".aw-pre")?.textContent === '{ "a": 1 }');
        check("a file that isn't Markdown shows as text", !$(".aw-md"));

        // The Workspace asks for a file: the shell sets the hash.
        location.hash = "#file=recap.md";
        await shows("recap.md", () => $(".aw-md h1")?.textContent === "Recap");
        check("the list follows the hash", current().join() === "recap.md");

        // Up and down step through the files.
        item("note.md").focus();
        press(item("note.md"), "ArrowDown");
        check("ArrowDown moves to the next file", document.activeElement === item("recap.md"));
        press(item("recap.md"), "End");
        check("End moves to the last file", document.activeElement === item("data.json"));
        press(item("data.json"), "Home");
        check("Home moves to the first file", document.activeElement === item("note.md"));

        // ---- editing: what's typed is saved, with no Save button ----
        item("design.md").click();
        await shows("design.md", () => !!$(".aw-md h1"));
        const original = find("design.md").content;
        const paragraph = $(".aw-md p").closest(".aw-block");
        press(paragraph, "Enter");
        check("only the chosen block shows its source", area()?.value === "The window." && document.activeElement === area() && !!$(".aw-md h1"));
        check("the head says what's being edited, with no Save or Cancel",
            crumb() === "Editing design.md" && !$('[data-act="aw-save"], [data-act="aw-cancel"], [data-act="aw-edit"]'));
        let sent = posts().length;
        type(area(), "The **window**.\n\nMore.");
        first().focus();
        check("blur closes the block textarea", !area());
        check("blur renders the draft", $(".aw-md p strong")?.textContent === "window");
        const afterBlur = original.replace("The window.", "The **window**.\n\nMore.");
        await until("blur saves at once", () => posts().length === sent + 1 && viewing() && saveText() === "Saved", 1000);
        const blurSave = posts().at(-1)?.body;
        check("the save keeps untouched Markdown and names its base", blurSave?.content === afterBlur && blurSave?.base === original && blurSave?.id === domain);
        check("the file holds it", find("design.md").content === afterBlur && crumb() === "design.md");
        await until("the save tells the Workspace", () => broadcasts.some((b) => b.type === "changed" && b.domainId === domain));

        const withHeading = (h) => afterBlur.replace("# Design", h);
        first().click();
        sent = posts().length;
        type(area(), "# Design d");
        type(area(), "# Design dr");
        await until("a pause in typing saves", () => posts().length === sent + 1);
        await sleep(SAVE_PAUSE);
        check("a burst of typing is one save of the whole file", posts().length === sent + 1 && posts().at(-1).body.content === withHeading("# Design dr"));
        check("the block stays open while it's saved", document.activeElement === area() && crumb() === "Editing design.md" && saveText() === "Saved");
        type(area(), "# Design dra");
        sent = posts().length;
        press(area(), "s", { ctrlKey: true });
        await until("Ctrl+S saves at once", () => posts().length === sent + 1 && find("design.md").content === withHeading("# Design dra"), 400);
        check("Ctrl+S keeps the block open", document.activeElement === area() && crumb() === "Editing design.md");
        type(area(), "# Design draf");
        press(area(), "Escape");
        check("Escape closes the block, focus on it", !area() && document.activeElement === first());
        await until("Escape saves", () => viewing() && find("design.md").content === withHeading("# Design draf"));

        // A failed save says why and tries again by itself; Retry tries now.
        S.failSaves = 1;
        first().click();
        type(area(), "# Design drafts");
        $(".aw-body").focus();
        await until("a failed save says why", () => saveText() === "Couldn't save: The disk is full." && !!$('[data-act="aw-save-retry"]'));
        check("the edit stays, unsaved", crumb() === "Editing design.md" && find("design.md").content === withHeading("# Design draf") &&
            first().textContent === "Design drafts");
        $('[data-act="aw-save-retry"]').click();
        await until("Retry saves it", () => viewing() && saveText() === "Saved" && find("design.md").content === withHeading("# Design drafts"));
        check("Retry gives focus back to the file", !!document.activeElement?.closest(".aw-body"));

        // Another file saves the edit first.
        first().click();
        type(area(), "# Design drafted");
        item("recap.md").click();
        await shows("recap.md", viewing);
        check("switching files saved the edit", find("design.md").content === withHeading("# Design drafted"));
        item("design.md").click();
        await shows("design.md", () => viewing() && first().textContent === "Design drafted");

        // An edit that can't be saved keeps the file open.
        S.failSaves = 5;
        first().click();
        type(area(), "# Design draft");
        clearToast();
        location.hash = "#file=note.md";
        const refused = "Couldn't save design.md, so it stays open.";
        await until("the hash switch is refused", () => toastText() === refused);
        check("the hash goes back to the file being edited", location.hash === "#file=design.md");
        check("the edit stays", crumb() === "Editing design.md" && first().textContent === "Design draft");
        clearToast();
        item("recap.md").click();
        await until("so is a pick in the list", () => toastText() === refused);
        check("and the file stays", crumb() === "Editing design.md" && current().join() === "design.md");
        clearToast();
        $('[data-act="aw-new"]').click();
        await until("and New note", () => toastText() === refused);
        check("without the form", !$("#aw-new-name") && crumb() === "Editing design.md");
        S.failSaves = 0;
        $('[data-act="aw-save-retry"]').click();
        const draft = withHeading("# Design draft");
        await until("it saves once it can", () => viewing() && find("design.md").content === draft);

        // A worker wrote the file during the edit: saving waits for a choice.
        first().click();
        put("design.md", "# Design\n\nA worker's version.");
        type(area(), "# Design\n\nMine.");
        $(".aw-body").focus();
        await until("the conflict is explained", () => saveText() === "design.md changed while you edited it" && !!$('[data-act="aw-keep"]') && !!$('[data-act="aw-theirs"]'));
        check("the worker's version stays until the choice", find("design.md").content === "# Design\n\nA worker's version." && crumb() === "Editing design.md");
        sent = posts().length;
        await sleep(SAVE_PAUSE);
        check("no save goes out while it waits", posts().length === sent);
        $('[data-act="aw-keep"]').click();
        await until("Keep mine saves over it", () => viewing() && $(".aw-md")?.textContent.includes("Mine."));
        check("the save is based on the worker's version", posts().at(-1)?.body.base === "# Design\n\nA worker's version.");
        check("the file holds the full draft", find("design.md").content === draft.replace("# Design draft", "# Design\n\nMine."));

        first().click();
        put("design.md", "# Design\n\nTheirs.");
        type(area(), "# Mine again");
        $(".aw-body").focus();
        await until("another conflict", () => !!$('[data-act="aw-theirs"]'));
        $('[data-act="aw-theirs"]').click();
        await until("Use the saved one shows the worker's version", () => viewing() && $(".aw-md")?.textContent.includes("Theirs."));
        check("and drops the edit", !$(".aw-md").textContent.includes("Mine again") && find("design.md").content === "# Design\n\nTheirs." && saveText() === "");

        // Plain text saves the same way.
        item("data.json").click();
        await shows("data.json", () => $(".aw-pre"));
        first().click();
        check("plain text opens as one block", area()?.value === '{ "a": 1 }' && area().getAttribute("aria-label") === "Text of data.json");
        type(area(), '{ "a": 2 }');
        press(area(), "Escape");
        await until("plain text saves", () => viewing() && find("data.json").content === '{ "a": 2 }' && $(".aw-pre")?.textContent === '{ "a": 2 }');

        // The Workspace made a note and asks for its editor.
        put("plan.md", "# Plan\n");
        location.hash = "#file=plan.md&edit=1";
        await until("the note opens in the editor", () => crumb() === "Editing plan.md" && area()?.value === "# Plan\n");
        check("the caret is at the end", area().selectionStart === "# Plan\n".length && document.activeElement === area());
        check("the hash drops edit, so a reload only shows it", location.hash === "#file=plan.md");
        press(area(), "Escape");
        await until("plan.md is in the list", () => names().includes("plan.md"));

        // ---- new notes ----
        const before = broadcasts.length;
        $('[data-act="aw-new"]').click();
        const input = $("#aw-new-name");
        check("New note asks for a name", !!input && input.value === "notes.md" && document.activeElement === input);
        input.value = "findings.md";
        $('form[data-form="aw-new"]').requestSubmit();
        await until("the new note opens in the editor", () => crumb() === "Editing findings.md" && !!area());
        const made = posts().at(-1)?.body;
        check("it's made with create", made?.create === true && made?.name === "findings.md");
        check("its editor starts from the template", area().value === find("findings.md").content);
        check("it goes in the hash", location.hash === "#file=findings.md");
        await until("it shows in the list", () => names().includes("findings.md") && current().join() === "findings.md");
        await until("the Workspace hears of it", () => broadcasts.length > before);
        press(area(), "Escape");
        check("Escape leaves the untouched editor", viewing());

        $('[data-act="aw-new"]').click();
        $("#aw-new-name").value = "design.md";
        clearToast();
        $('form[data-form="aw-new"]').requestSubmit();
        await until("a taken name is refused", () => toastText().includes("already in this domain's Artifacts"));
        check("the form stays", !!$("#aw-new-name") && $("#aw-new-name").value === "design.md");
        press($("#aw-new-name"), "Escape");
        await shows("findings.md", viewing);
        check("Escape leaves the form", !$("#aw-new-name") && document.activeElement === $('[data-act="aw-new"]'));

        $('[data-act="aw-new"]').click();
        item("recap.md").click();
        await shows("recap.md", viewing);
        check("a pick leaves the form", !$("#aw-new-name"));

        // ---- delete ----
        item("findings.md").click();
        await shows("findings.md", viewing);
        const deletesBefore = broadcasts.length;
        $('[data-act="aw-delete"]').click();
        await until("Delete asks first", () => $(".ask-overlay .pa-confirm"));
        check("the dialog names the file", $(".ask-overlay").textContent.includes("findings.md"));
        $(".ask-overlay .pa-confirm").click();
        await until("the file is deleted", () => toastText() === "Deleted findings.md");
        check("the delete names the domain and file", calls.some((c) => c.path === "/api/jarvis/artifact/delete" && c.body.id === domain && c.body.name === "findings.md"));
        await shows("note.md", viewing);
        await until("the list drops it", () => !names().includes("findings.md"));
        await until("the Workspace hears of the delete", () => broadcasts.length > deletesBefore);
        check("focus lands in the list", document.activeElement?.classList.contains("aw-file") || document.activeElement === $('[data-act="aw-new"]'));

        // ---- following the workers ----
        item("design.md").click();
        await shows("design.md", viewing);
        put("design.md", "# Design v2\n");
        window.dispatchEvent(new Event("focus"));
        await until("a worker's write shows", () => $(".aw-md h1")?.textContent === "Design v2");
        S.files.delete("design.md");
        clearToast();
        window.dispatchEvent(new Event("focus"));
        await until("a deleted file says so", () => toastText() === "design.md was deleted.");
        await shows("note.md", viewing);
        check("the list drops the deleted file", !names().includes("design.md"));

        clearToast();
        location.hash = "#file=ghost.md";
        await until("a missing file says so", () => toastText() === "ghost.md isn't in this domain's Artifacts anymore.");
        await shows("note.md", viewing);

        // The folder button asks the service to open it.
        $('[data-act="aw-folder"]').click();
        await until("the folder opens", () => calls.some((c) => c.path === "/api/jarvis/artifacts/open-folder" && c.body.id === domain));

        // ---- files that aren't text ----
        const { putFile } = window.W;
        const pictureIcon = (name) => !!item(name)?.querySelector(".aw-file-icon")?.innerHTML.includes('cx="6" cy="6.25"');
        const reveals = (name) => calls.filter((c) => c.path === "/api/jarvis/artifact/reveal" && c.body.id === domain && c.body.name === name).length;
        const stateTitle = () => $(".aw-main .cw-state-title")?.textContent || "";
        putFile("shot.png", "image", 2048);
        putFile("broken.png", "image", 300);
        putFile("tool.bin", "binary", Math.round(5.5 * 1024 * 1024));
        putFile("huge.log", "large", 700 * 1024);
        window.dispatchEvent(new Event("focus"));
        await until("every file lists, whatever it is", () => ["shot.png", "broken.png", "tool.bin", "huge.log"].every((n) => item(n)));
        check("the count takes every file", $(".aw-count").textContent === ` ${names().length}`);
        check("pictures have the picture icon", pictureIcon("shot.png") && pictureIcon("broken.png") && !pictureIcon("tool.bin") && !pictureIcon("huge.log"));
        check("the list says how big a file is", item("tool.bin").querySelector(".aw-file-meta").textContent.startsWith("5.5 MB \u00b7 "));

        const source = [
            "# Walkthrough", "[Overview](shot.png)", "![Overview](./shot.png)",
            "[Play demo](Walk%20through.webm)", "![Play demo](Walk%20through.webm)",
            "[Docs](https://example.org/guide)", "`![literal](shot.png)`",
            "```\n[not a player](Walk%20through.webm)\n```", "![Broken](broken.png)", "Still here.",
        ].join("\n\n");
        putFile("Walk through.webm", "video", 260);
        put("media.md", source);
        location.hash = "#file=media.md";
        await shows("media.md", () => $(".aw-md h1"));
        await until("both link styles load the image", () => $$('.aw-md img[alt="Overview"]').filter(i => i.naturalWidth > 0).length === 2);
        await until("both link styles load a playable video", () => $$(".aw-md video").length === 2 &&
            $$(".aw-md video").every(v => v.videoWidth === 64 && v.controls && v.paused && !v.autoplay && v.getAttribute("aria-label") === "Play demo"));
        check("non-media links and code keep their meaning", !!$('.aw-md a[href="https://example.org/guide"]') &&
            $$(".aw-md code").map(c => c.textContent).join(" ").includes("![literal](shot.png) [not a player](Walk%20through.webm)"));
        check("broken inline media leaves the note readable", $(".aw-md")?.textContent.includes("broken.png") && $(".aw-md")?.textContent.includes("Still here."));
        const mediaBlock = $(".aw-md video").closest(".aw-block");
        press(mediaBlock, "Enter");
        check("editing sees the original media Markdown", area()?.value === "[Play demo](Walk%20through.webm)" && $$(".aw-md video").length === 1);
        press(area(), "Escape");
        check("closing it untouched writes nothing", viewing() && find("media.md").content === source);

        item("shot.png").click();
        await shows("shot.png", () => $(".aw-img")?.complete && $(".aw-img").naturalWidth > 0);
        const src = new URL($(".aw-img").src);
        check("the picture comes from the service", src.pathname === "/api/jarvis/artifact/raw" && src.searchParams.get("id") === domain && src.searchParams.get("name") === "shot.png");
        check("the picture's address names its version", src.searchParams.get("v") === `${find("shot.png").modifiedAt}-2048`);
        check("a picture has Show in folder and Delete, but no Edit", !!$('.aw-head [data-act="aw-reveal"]') && !!$('[data-act="aw-delete"]') && !$('[data-act="aw-edit"]'));
        check("a picture's path shows", $(".aw-path")?.textContent === `${dir}\\shot.png`);
        $('.aw-head [data-act="aw-reveal"]').click();
        await until("Show in folder names the picture", () => reveals("shot.png") === 1);

        item("broken.png").click();
        await shows("broken.png", () => stateTitle() === "Couldn't show broken.png");
        check("a picture that won't load says how big it is", $(".aw-main .cw-state-text").textContent.includes("300 B"));
        check("and keeps Show in folder", !!$('.aw-head [data-act="aw-reveal"]'));

        item("tool.bin").click();
        await shows("tool.bin", () => stateTitle() === "tool.bin isn't a text file");
        check("it says how big it is", $(".aw-main .cw-state-text").textContent.includes("5.5 MB"));
        check("it has Delete, but no Edit", !!$('[data-act="aw-delete"]') && !$('[data-act="aw-edit"]') && !$(".aw-main pre, .aw-main .aw-md, .aw-main img"));
        $('.cw-state-acts [data-act="aw-reveal"]').click();
        await until("Show in folder names the file", () => reveals("tool.bin") === 1);

        item("huge.log").click();
        await shows("huge.log", () => stateTitle() === "huge.log is too large to show here");
        check("a large file says how big it is", $(".aw-main .cw-state-text").textContent.includes("700 KB"));

        location.hash = "#file=tool.bin&edit=1";
        await shows("tool.bin", () => stateTitle() === "tool.bin isn't a text file");
        await sleep(60);
        check("a link to edit a file that isn't text shows it instead", !area() && location.hash === "#file=tool.bin");

        // The file goes before Show in folder is pressed: the list catches up.
        S.files.delete("tool.bin");
        clearToast();
        $('.cw-state-acts [data-act="aw-reveal"]').click();
        await until("a file that's gone says so", () => toastText().includes("tool.bin"));
        await until("and leaves the list", () => !names().includes("tool.bin"));
        await shows("note.md", viewing);
        for (const name of ["shot.png", "broken.png", "huge.log"]) S.files.delete(name);
        window.dispatchEvent(new Event("focus"));
        await until("the others go too", () => !names().some((n) => ["shot.png", "broken.png", "huge.log"].includes(n)));

        // ---- the domain is removed during an edit ----
        first().click();
        type(area(), "Keep me");
        S.gone = true;
        clearToast();
        window.dispatchEvent(new Event("focus"));
        await until("the edit hears the domain is gone", () => toastText().startsWith("This domain was removed"));
        check("the full unsaved Markdown stays to copy", area()?.value === "Keep me\n\nDecisions go here." && area().readOnly);
        check("the head says it's unsaved, with Close window", crumb() === "Unsaved note.md" && !!$('.aw-head [data-act="aw-close"]') && !$(".aw-askpill"));
        check("the title drops the domain", document.title === "Artifacts \u00b7 Devis");
        const after = calls.length;
        window.dispatchEvent(new Event("focus"));
        await sleep(60);
        check("a gone domain isn't asked again", calls.length === after);

        check("no page errors", errors.length === 0);
        return { failures: failures.concat(errors) };
    })().catch((error) => ({ failures: failures.concat(String((error && error.stack) || error)) }));
}

async function bootChecks(expect) {
    const failures = [];
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const $ = (s) => document.querySelector(s);
    for (let i = 0; i < 300; i++) {
        const done =
            expect === "edit" ? $(".aw-main textarea") :
            expect === "gone" ? $(".cw-state-title")?.textContent === "This domain is gone" :
            $(".cw-state-title")?.textContent === "This window needs a domain";
        if (done) break;
        await sleep(10);
    }
    const W = window.W;
    if (expect === "edit") {
        if ($(".aw-crumb")?.textContent !== "Editing design.md") failures.push("boot: #file=…&edit=1 opens that file's editor");
        if (location.hash !== "#file=design.md") failures.push("boot: the hash drops edit once it's open");
    } else if (expect === "gone") {
        if ($(".cw-state-title")?.textContent !== "This domain is gone") failures.push("boot: a removed domain says so");
        if (!$('[data-act="aw-close"]')) failures.push("boot: a removed domain offers Close window");
    } else {
        if ($(".cw-state-title")?.textContent !== "This window needs a domain") failures.push("boot: no domain id says so");
        if (W.calls.some((c) => c.path.startsWith("/api/jarvis/"))) failures.push("boot: no domain id asks for nothing");
    }
    failures.push(...W.errors);
    return { failures };
}

// ---- the drawer's Artifacts tab -----------------------------------------------------------------------------------

async function drawerSteps(domain) {
    const failures = [];
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const check = (name, ok) => { if (!ok) failures.push(name); };
    const until = async (name, test, ms = 3000) => {
        const end = performance.now() + ms;
        for (;;) {
            if (test()) return true;
            if (performance.now() > end) {
                failures.push(`timed out: ${name}`);
                return false;
            }
            await sleep(10);
        }
    };
    const $ = (s) => document.querySelector(s);
    const $$ = (s) => [...document.querySelectorAll(s)];
    const at = new Date().toISOString();
    const files = [
        { name: "note.md", size: 10, modifiedAt: at },
        { name: "design.md", size: 20, modifiedAt: at },
    ];
    const t = {
        id: domain, title: "Devis app development", folder: "C:\\Domains\\Devis", org: null, project: null, workItem: null,
        status: "open", createdAt: at, updatedAt: at, doneAt: null, workers: [], updates: { latest: null, today: [] }, prs: [],
    };
    const calls = [];
    const errors = [];
    window.addEventListener("error", (e) => errors.push(`error: ${e.message}`));
    window.addEventListener("unhandledrejection", (e) => errors.push(`unhandled: ${(e.reason && e.reason.stack) || e.reason}`));
    window.fetch = async (input, init = {}) => {
        const url = new URL(String(input), location.href);
        const body = init.body ? JSON.parse(init.body) : null;
        calls.push({ path: url.pathname, method: init.method || "GET", body });
        let data = {};
        if (url.pathname === "/api/jarvis/statuses") data = { statuses: [], hasMore: false };
        else if (url.pathname === "/api/jarvis/domain-prs") data = { prs: [], syncedAt: null };
        else if (url.pathname === "/api/models") data = { models: [] };
        else if (url.pathname === "/api/jarvis/artifacts") data = { artifacts: files.slice(), dir: "C:\\Domains\\Devis\\artifacts", title: t.title };
        else if (url.pathname === "/api/jarvis/artifact" && init.method === "POST") {
            const made = { name: body.name, size: body.content.length, modifiedAt: new Date().toISOString() };
            files.push(made);
            data = { artifact: { ...made, content: body.content, path: `C:\\Domains\\Devis\\artifacts\\${body.name}` } };
        }
        return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const opened = [];
    window.open = (url, name) => { opened.push({ url, name }); return null; };
    const { openDomainModal, closeDomainModal } = await import("/jarvisDomain.js");
    const host = { domain: () => t, todayAt: () => Date.now(), refresh: async () => {}, startWorker() {}, deleteDomain() {}, openPr: async () => {} };
    const lists = () => calls.filter((c) => c.path === "/api/jarvis/artifacts").length;

    openDomainModal(t.id, host, "artifacts");
    await until("the drawer lists the artifacts", () => $$(".tm-art").length === 2);
    const design = $$(".tm-art").find((b) => b.dataset.name === "design.md");
    check("a file says where it opens", design.title === "Open design.md in the Artifacts window");
    design.click();
    check("a file opens the domain's Artifacts window on it",
        opened.length === 1 && opened[0].url === `/artifacts.html?domain=${domain}#file=design.md` && opened[0].name === `devis-artifacts-${domain}`);
    check("the drawer keeps its list", $$(".tm-art").length === 2 && !$(".tm-arts textarea") && !$(".tm-arts .md"));

    $('[data-act="art-new"]').click();
    const input = $("#tm-art-name");
    check("New note asks for a name", !!input && document.activeElement === input);
    input.value = "findings.md";
    $('form[data-form="art-new"]').requestSubmit();
    await until("the note opens in the window's editor", () => opened.length === 2);
    check("the window opens on the new note's editor", opened[1]?.url === `/artifacts.html?domain=${domain}#file=findings.md&edit=1` && opened[1]?.name === `devis-artifacts-${domain}`);
    check("the note is made with create", calls.some((c) => c.method === "POST" && c.body?.create === true && c.body?.name === "findings.md" && c.body?.id === domain));
    await until("the drawer goes back to the list with the note", () => !$("#tm-art-name") && $$(".tm-art").some((b) => b.dataset.name === "findings.md"));
    check("focus goes back to New note", document.activeElement === $('[data-act="art-new"]'));

    // The window changed a file: the drawer reads its list again, for its own domain only.
    const before = lists();
    const channel = new BroadcastChannel("devis-artifacts");
    channel.postMessage({ type: "changed", domainId: domain.toUpperCase() });
    await until("the window's change reaches the drawer", () => lists() > before);
    const now = lists();
    channel.postMessage({ type: "changed", domainId: "7c9e6679-7425-40de-944b-e07fc1f90ae7" });
    channel.postMessage({ type: "other", domainId: domain });
    await sleep(120);
    check("another domain's change, or another message, is ignored", lists() === now);
    channel.close();

    $('[data-act="art-new"]').click();
    $("#tm-art-name").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    check("Escape leaves the drawer's form", !$("#tm-art-name") && $$(".tm-art").length === 3);
    closeDomainModal();
    check("no page errors", errors.length === 0);
    return { failures: failures.concat(errors) };
}

// ---- the server -----------------------------------------------------------------------------------------------------

const artifactsPage = () =>
    readFileSync(join(web, "artifacts.html"), "utf8").replace(
        '<script src="vendor/mermaid.min.js" defer></script>',
        `<script>(${fake.toString()})(${JSON.stringify(DOMAIN)});</script>\n    <script src="vendor/mermaid.min.js" defer></script>`,
    );

const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/") {
        res.setHeader("Content-Type", "text/html");
        return res.end('<!doctype html><html><head><link rel="stylesheet" href="/style.css"></head><body data-feature="jarvis"><div id="toast" role="status" hidden></div></body></html>');
    }
    if (url.pathname === "/artifacts.html") {
        res.setHeader("Content-Type", "text/html");
        return res.end(artifactsPage());
    }
    // A picture's bytes come from here, not the fake API, as <img> doesn't fetch. broken.png loads but won't decode:
    // a 404 would log a console error.
    if (url.pathname === "/api/jarvis/artifact/raw") {
        if (url.searchParams.get("name") === "Walk through.webm") {
            res.setHeader("Content-Type", "video/webm");
            return res.end(video);
        }
        res.setHeader("Content-Type", "image/png");
        return res.end(url.searchParams.get("name") === "broken.png" ? Buffer.from("not a picture") : picture);
    }
    const file = resolve(web, "." + decodeURIComponent(url.pathname));
    if (!file.startsWith(web + sep)) {
        res.writeHead(403).end();
        return;
    }
    try {
        res.setHeader("Content-Type", { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png", ".svg": "image/svg+xml" }[extname(file)] || "application/octet-stream");
        res.end(readFileSync(file));
    } catch {
        res.writeHead(404).end();
    }
});

try {
    assert.ok(artifactsPage().includes("window.W ="), "the fake API goes in ahead of artifacts.js");
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = (fn, ...args) => `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(", ")})`;
    const steps = {
        window: call(windowSteps, DOMAIN),
        edit: call(bootChecks, "edit"),
        gone: call(bootChecks, "gone"),
        noDomain: call(bootChecks, "none"),
        drawer: call(drawerSteps, DOMAIN),
    };
    const main = join(root, "main.cjs");
    writeFileSync(main, `
        const { app, BrowserWindow } = require("electron");
        const base = ${JSON.stringify(base)};
        const domain = ${JSON.stringify(DOMAIN)};
        const steps = ${JSON.stringify(steps)};
        const shot = ${JSON.stringify(shot)};
        const prefs = { sandbox: true, contextIsolation: true, backgroundThrottling: false };
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        app.setPath("userData", ${JSON.stringify(join(root, "profile"))});
        // Each page gets a fresh window; closing one mustn't quit the app before the next opens.
        app.on("window-all-closed", () => {});
        app.whenReady().then(async () => {
            const out = { failures: [] };
            const open = async (path, width = 1080, height = 820, extra = {}) => {
                const win = new BrowserWindow({ show: false, useContentSize: true, width, height, webPreferences: { ...prefs, ...extra } });
                win.webContents.on("console-message", (event, level, message) => {
                    const lv = typeof level === "number" ? level : event.level;
                    const text = typeof message === "string" ? message : event.message;
                    if (lv === 3 || lv === "error") out.failures.push(path + ": console: " + text);
                });
                await win.loadURL(base + path);
                return win;
            };
            const run = async (win, code) => {
                const r = await win.webContents.executeJavaScript(code);
                out.failures.push(...r.failures);
            };
            try {
                const win = await open("/artifacts.html?domain=" + domain);
                // A hidden window tracks activeElement but suppresses focus events without focus emulation.
                win.webContents.debugger.attach("1.3");
                await win.webContents.debugger.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true });
                await run(win, steps.window);
                win.destroy();
                if (shot) {
                    // A fresh window, since the steps end on a removed domain: design.md with its diagram, wide and narrow.
                    // Offscreen rendering paints every frame, as a shown window does; a hidden one skips frames and
                    // animation callbacks, so the diagram's frame would be caught half-fitted.
                    for (const [file, width, height] of [[shot, 1080, 820], [shot.replace(/\\.png$/i, "-narrow.png"), 600, 700]]) {
                        const w = await open("/artifacts.html?domain=" + domain + "#file=design.md", width, height, { offscreen: true });
                        await w.webContents.executeJavaScript(
                            "new Promise((r) => { const t = setInterval(() => { if (document.querySelector('.aw-md .mermaid.rendered svg')) { clearInterval(t); r(); } }, 20); setTimeout(() => { clearInterval(t); r(); }, 8000); })"
                        );
                        await wait(500);
                        require("node:fs").writeFileSync(file, (await w.webContents.capturePage()).toPNG());
                        w.destroy();
                    }
                    // A folder with every kind of file: a picture, and a file that isn't text.
                    for (const [file, name] of [[shot.replace(/\\.png$/i, "-picture.png"), "screenshot.png"], [shot.replace(/\\.png$/i, "-other.png"), "build-output.zip"]]) {
                        const w = await open("/artifacts.html?domain=" + domain + "&fake=mixed#file=" + name, 1080, 820, { offscreen: true });
                        await w.webContents.executeJavaScript(
                            "new Promise((r) => { const t = setInterval(() => { const i = document.querySelector('.aw-img'); if ((i && i.complete && i.naturalWidth) || document.querySelector('.aw-main .cw-state-title')) { clearInterval(t); r(); } }, 20); setTimeout(() => { clearInterval(t); r(); }, 8000); })"
                        );
                        await wait(500);
                        require("node:fs").writeFileSync(file, (await w.webContents.capturePage()).toPNG());
                        w.destroy();
                    }
                }
                for (const [path, step] of [
                    ["/artifacts.html?domain=" + domain.toUpperCase() + "#file=design.md&edit=1", steps.edit],
                    ["/artifacts.html?domain=" + domain + "&fake=gone", steps.gone],
                    ["/artifacts.html?domain=nope", steps.noDomain],
                ]) {
                    const w = await open(path, 700, 500);
                    await run(w, step);
                    w.destroy();
                }
                const drawer = await open("/", 1440, 920);
                await run(drawer, steps.drawer);
                drawer.destroy();
            } catch (error) {
                out.failures.push(String((error && error.stack) || error));
            }
            process.stdout.write("RESULT " + JSON.stringify(out) + "\\n");
            app.exit(0);
        });
    `);
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = await new Promise((resolvePromise, reject) => {
        const child = spawn(electron, [main], { env, stdio: ["ignore", "pipe", "pipe"] });
        let output = "";
        let errors = "";
        const timeout = setTimeout(() => { child.kill(); reject(new Error("Electron UI test timed out")); }, 120_000);
        child.stdout.on("data", (data) => (output += data));
        child.stderr.on("data", (data) => (errors += data));
        child.once("error", (error) => { clearTimeout(timeout); reject(error); });
        child.once("close", (code) => {
            clearTimeout(timeout);
            const line = output.split(/\r?\n/).find((l) => l.startsWith("RESULT "));
            if (!line) reject(new Error(`Electron exited ${code}: ${errors || output}`));
            else resolvePromise(JSON.parse(line.slice(7)));
        });
    });
    assert.deepEqual(result.failures, [], result.failures.join("\n"));
    console.log("artifacts-ui-harness: ok");
} finally {
    await new Promise((r) => server.close(r));
    rmSync(root, { recursive: true, force: true });
}
