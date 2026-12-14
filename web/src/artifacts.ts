// Entry for artifacts.html: a domain's Artifacts window. The desktop shell opens one per domain with ?domain=<id>, and
// #file=<name> (with &edit=1 for the editor) names the file to show; the domain's Artifacts tab opens it, and a second
// open brings it forward on that file (src/artifacts-window.mts). The domain's files are on the left, the open file on
// the right, read as Markdown and edited in place, saved as it's typed. Changes made here tell the Workspace
// (artifactsWindow.ts).
import { applyShellClasses } from "./shell.js";
import { bindIdentity, getJSON, postJSON, type ApiError } from "./api.js";
import { esc } from "./util.js";
import { icon } from "./icons.js";
import { markdownPreviewBlocks } from "./markdown.js";
import { mountLiveEditor } from "./artifactLiveEditor.js";
import { mountArtifactAsks, type ArtifactWorker } from "./artifactAsks.js";
import { patchHtml } from "./patch.js";
import { toast } from "./toast.js";
import { openActionDialog } from "./prActions.js";
import {
  NOTE_NAME,
  RECAP_NAME,
  agoPhrase,
  artifactKind,
  artifactRole,
  formatBytes,
  isImageName,
  isMarkdownName,
  newArtifactText,
  nextArtifactName,
  type Artifact,
  type ArtifactInfo,
} from "./jarvisModel.js";
import { announceArtifactsChanged, artifactMediaUrl, artifactsHash, readArtifactsHash, resolveArtifactMedia } from "./artifactsWindow.js";

const DOMAIN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POLL_MS = 10_000;
/** Typing pauses this long before it's written. */
const SAVE_MS = 700;
/** A failed save tries again by itself, waiting longer each time. */
const RETRY_MIN_MS = 2_000;
const RETRY_MAX_MS = 60_000;
const PLAIN_TITLE = "Artifacts \u00b7 Devis";

const params = new URLSearchParams(location.search);
applyShellClasses(params);

const root = document.getElementById("arts") as HTMLElement;
const titleEl = document.getElementById("artsTitle") as HTMLElement;
// ?task= is a window opened before tasks were renamed domains.
const rawDomain = (params.get("domain") || params.get("task") || "").trim();
const domainId = DOMAIN_ID.test(rawDomain) ? rawDomain.toLowerCase() : "";

/** "edit" holds what's typed until it's on disk, so polls don't repaint it; "new" is the new-note form. */
type Mode = "view" | "edit" | "new";
type SaveState = "" | "saving" | "saved" | "failed" | "conflict";

let list: ArtifactInfo[] | null = null;
let dir = "";
let listError = "";
let listToken = 0;
let pollTimer: ReturnType<typeof setTimeout> | undefined;
/** The domain was removed: the window says so and stops asking. */
let gone = false;

/** The file on the right. */
let open = NOTE_NAME;
let file: Artifact | null = null;
let fileError = "";
let fileToken = 0;
let mode: Mode = "view";
/** The file's text on disk as this edit last saw it, so a worker's newer write isn't overwritten. */
let editBase = "";
let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** The write on its way, and the text it carries. */
let saving: Promise<boolean> | null = null;
let savingText: string | null = null;
let retryMs = 0;
let saveState: SaveState = "";
let saveError = "";
/** A worker's newer copy, found by a save: saving waits until the user keeps theirs or takes it. */
let conflict: Artifact | null = null;
let live: ReturnType<typeof mountLiveEditor> | null = null;
let asks: ReturnType<typeof mountArtifactAsks> | undefined;
let workers: ArtifactWorker[] = [];

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const mainEl = () => root.querySelector<HTMLElement>(".aw-main");
const errorText = (e: unknown) => (e as Error)?.message || String(e);

// ---- the frame ----------------------------------------------------------------------

function mount(): void {
  root.innerHTML = `
    <div class="aw-askbar" role="toolbar" aria-label="Artifact questions" hidden></div>
    <aside class="aw-side" aria-label="Files">
      <div class="aw-side-head">
        <span class="aw-side-title">Files<span class="aw-count"></span></span>
        <button type="button" class="icon-btn" data-act="aw-folder" title="Open the Artifacts folder in File Explorer" aria-label="Open the Artifacts folder in File Explorer">${icon("folder")}</button>
        <button type="button" class="btn sm ghost" data-act="aw-new" aria-label="New note" title="New note">${icon("add")}<span>New note</span></button>
      </div>
      <ul class="aw-files" aria-label="Artifacts"></ul>
      <p class="tm-path aw-dir" hidden></p>
    </aside>
    <section class="aw-main" aria-label="File"></section>`;
  asks = mountArtifactAsks({ root, domainId, file: () => file, files: entries, workers: () => workers,
    canAsk: () => !gone && mode !== "new", open: name => pick(name), text: draft,
    block: () => { const area = live?.area(); return area && live ? { area, index: live.index() } : null; } });
}

function setTitle(title: string): void {
  const page = title ? `${title} \u00b7 Artifacts` : PLAIN_TITLE;
  if (document.title !== page) document.title = page;
  const brand = title ? `Artifacts \u00b7 ${title}` : "Artifacts";
  if (titleEl.textContent !== brand) {
    titleEl.textContent = brand;
    titleEl.title = brand;
  }
}

function stateHtml(tone: string, ic: "warning" | "file", title: string, text: string, actions = ""): string {
  return (
    `<div class="cw-state ${tone}"><span class="cw-state-ic">${icon(ic)}</span>` +
    `<p class="cw-state-title">${esc(title)}</p><p class="cw-state-text">${esc(text)}</p>` +
    (actions ? `<div class="cw-state-acts">${actions}</div>` : "") +
    `</div>`
  );
}

function paintNoDomain(): void {
  root.innerHTML = `<div class="cw-gone">${stateHtml("bad", "warning", "This window needs a domain", "Open it from a domain's Artifacts tab.")}</div>`;
}

function paintGone(): void {
  setTitle("");
  root.innerHTML = `<div class="cw-gone">${stateHtml(
    "bad",
    "warning",
    "This domain is gone",
    "It was removed from your Workspace.",
    `<button type="button" class="btn sm ghost" data-act="aw-close">Close window</button>`
  )}</div>`;
  root.querySelector<HTMLElement>('[data-act="aw-close"]')?.focus();
}

/** The domain was removed. Text that wasn't saved stays, read-only, so it can still be copied. */
function markGone(): void {
  if (gone) return;
  const text = unsaved() ? draft() : null;
  gone = true;
  asks?.destroy();
  asks = undefined;
  clearTimeout(pollTimer);
  clearTimeout(saveTimer);
  saveTimer = undefined;
  live?.dispose();
  live = null;
  const main = mainEl();
  const paper = main?.querySelector<HTMLElement>(".aw-md, .aw-plain");
  if (text === null || !main || !paper) return paintGone();
  setTitle("");
  const name = file?.name || open;
  const area = document.createElement("textarea");
  area.className = "ask-q aw-text";
  area.setAttribute("aria-label", `Unsaved text for ${name}`);
  area.value = text;
  area.readOnly = true;
  paper.closest(".aw-body")?.replaceWith(area);
  main.querySelector(".aw-head")!.innerHTML =
    `<span class="aw-crumb" title="${esc(name)}">Unsaved ${esc(name)}</span>` +
    `<button type="button" class="btn sm ghost" data-act="aw-close">Close window</button>`;
  area.focus();
  toast("This domain was removed, so the edit can't be saved. Copy the text if you need it.", "err");
}

// ---- the file list --------------------------------------------------------------------

/** The domain's files; the shared note is always there to read and write, even before anyone wrote it. */
function entries(): ArtifactInfo[] {
  if (!list) return [];
  if (list.some((i) => sameName(i.name, NOTE_NAME))) return list;
  return [{ name: NOTE_NAME, size: 0, modifiedAt: "" }, ...list];
}

function fileIcon(name: string): "sparkle" | "image" | "file" {
  if (sameName(name, RECAP_NAME)) return "sparkle";
  return isImageName(name) ? "image" : "file";
}

function paintList(): void {
  const filesEl = root.querySelector<HTMLElement>(".aw-files");
  if (!filesEl) return;
  let html: string;
  if (!list) {
    html = listError
      ? `<li class="aw-files-note err">Couldn't read the artifacts: ${esc(listError)}</li>`
      : `<li class="aw-files-note"><span class="spinner"></span> Loading…</li>`;
  } else {
    const now = Date.now();
    html = entries()
      .map((i) => {
        const role = artifactRole(i.name);
        const size = i.modifiedAt ? `${formatBytes(i.size)} \u00b7 ${agoPhrase(i.modifiedAt, now)}` : "Empty";
        const meta = role ? `${role} \u00b7 ${size}` : size;
        const current = sameName(i.name, open) ? ' aria-current="true"' : "";
        return (
          `<li data-key="${esc(i.name.toLowerCase())}"><button type="button" class="aw-file" data-act="aw-open" data-name="${esc(i.name)}" title="${esc(i.name)}"${current}>` +
          `<span class="aw-file-icon">${icon(fileIcon(i.name))}</span>` +
          `<span class="aw-file-name">${esc(i.name)}</span>` +
          `<span class="aw-file-meta">${esc(meta)}</span>` +
          `</button></li>`
        );
      })
      .join("");
  }
  patchHtml(filesEl, html);
  const count = root.querySelector<HTMLElement>(".aw-count");
  const text = list ? ` ${entries().length}` : "";
  if (count && count.textContent !== text) count.textContent = text;
  const dirEl = root.querySelector<HTMLElement>(".aw-dir");
  if (dirEl && dirEl.textContent !== dir) {
    dirEl.textContent = dir;
    dirEl.title = dir;
    dirEl.hidden = !dir;
  }
}

async function loadList(): Promise<void> {
  if (gone) return;
  clearTimeout(pollTimer);
  const token = ++listToken;
  try {
    const res = await getJSON(`/api/jarvis/artifacts?id=${encodeURIComponent(domainId)}`);
    if (token !== listToken || gone) return;
    list = Array.isArray(res?.artifacts) ? res.artifacts : [];
    workers = Array.isArray(res?.workers) ? res.workers : [];
    asks?.sync();
    dir = typeof res?.dir === "string" ? res.dir : "";
    listError = "";
    setTitle(typeof res?.title === "string" ? res.title : "");
    paintList();
    followList();
  } catch (e) {
    if (token !== listToken || gone) return;
    if ((e as ApiError).status === 404) return markGone();
    // With a list on screen, a missed read waits for the next one.
    if (!list) {
      listError = errorText(e);
      paintList();
    }
  } finally {
    if (token === listToken && !gone && !document.hidden) pollTimer = setTimeout(() => void loadList(), POLL_MS);
  }
}

/** The open file was deleted, or a worker wrote it since it was read: follow the list. */
function followList(): void {
  if (mode !== "view" || !list || !file) return;
  const info = list.find((i) => sameName(i.name, open));
  if (!info) {
    if (sameName(open, NOTE_NAME)) return;
    toast(`${open} was deleted.`, "warn");
    void openFile(NOTE_NAME);
  } else if (info.modifiedAt !== file.modifiedAt) {
    void openFile(open);
  }
}

// ---- the open file --------------------------------------------------------------------

/** Show a file, read again from disk; the hash names it, so the shell can reopen the window on it. */
async function openFile(name: string, edit = false): Promise<void> {
  if (gone) return;
  const same = sameName(name, open);
  open = name;
  if (!same) {
    file = null;
    saveState = "";
  }
  fileError = "";
  history.replaceState(history.state, "", artifactsHash(name));
  paintList();
  if (!same) paintMain();
  const token = ++fileToken;
  try {
    const res = await getJSON(`/api/jarvis/artifact?id=${encodeURIComponent(domainId)}&name=${encodeURIComponent(name)}`);
    if (token !== fileToken || gone) return;
    file = res.artifact as Artifact;
    // Only text opens in the editor; a link asking to edit anything else shows it instead.
    paintMain();
    if (edit && mode === "view" && artifactKind(file) === "text") startEdit();
  } catch (e) {
    if (token !== fileToken || gone) return;
    const status = (e as ApiError).status;
    if (!sameName(name, NOTE_NAME) && (status === 404 || status === 400)) {
      toast(status === 404 ? `${name} isn't in this domain's Artifacts anymore.` : errorText(e), "warn");
      return openFile(NOTE_NAME);
    }
    // The note always reads; a 404 for it means the domain is gone, which the list confirms.
    if (status === 404) void loadList();
    // A failed re-read of the file on screen leaves it there; the next poll tries again.
    fileError = errorText(e);
    paintMain();
  }
}

/** The file, as read; a repaint of the same file keeps its scroll and the focused button. */
function paintMain(): void {
  const main = mainEl();
  if (!main || mode !== "view") return;
  asks?.sync();
  const name = file?.name || open;
  const isNote = sameName(name, NOTE_NAME);
  const kind = file ? artifactKind(file) : "text";
  const prevBody = main.querySelector<HTMLElement>(".aw-body");
  const keepScroll = prevBody && main.dataset.file === name.toLowerCase() ? prevBody.scrollTop : 0;
  const bodyFocused = !!prevBody && document.activeElement === prevBody;
  const focusBlock = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(".aw-block")?.dataset.block;
  const focused = main.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.act : undefined;
  const markdown = !!file && kind === "text" && isMarkdownName(name);
  live?.dispose();
  live = null;
  let body: string;
  if (fileError && !file) {
    body = stateHtml("bad", "warning", `Couldn't read ${name}`, fileError, `<button type="button" class="btn sm ghost" data-act="aw-retry">Try again</button>`);
  } else if (!file) {
    body = `<p class="aw-muted"><span class="spinner"></span> Loading ${esc(name)}…</p>`;
  } else if (kind === "image" || kind === "video") {
    const src = esc(artifactMediaUrl(domainId, name, `${file.modifiedAt}-${file.size}`));
    body = `<div class="aw-img-wrap">` + (kind === "image"
      ? `<img class="aw-img" src="${src}" alt="${esc(name)}">`
      : `<video class="aw-video" src="${src}" aria-label="${esc(name)}" controls playsinline preload="metadata"></video>`) + `</div>`;
  } else if (kind !== "text") {
    body = notTextHtml(file);
  } else {
    body = markdown ? `<div class="md aw-md"></div>` : `<div class="aw-plain"></div>`;
  }
  const action = !file
    ? ""
    : kind === "text"
      ? `<span class="aw-edit-hint">${markdown ? "Click a block to edit" : "Click to edit"}</span>` +
        `<span class="aw-save"><span class="aw-save-text" role="status" aria-live="polite"></span><span class="aw-save-acts"></span></span>`
      : kind === "image" || kind === "video"
        ? revealButton()
        : "";
  main.dataset.file = name.toLowerCase();
  main.innerHTML = `
    <div class="aw-head">
      <span class="aw-crumb" title="${esc(name)}">${esc(name)}</span>
      ${action}
      ${
        isNote
          ? ""
          : `<button type="button" class="icon-btn" data-act="aw-delete" title="Delete ${esc(name)}" aria-label="Delete ${esc(name)}">${icon("trash")}</button>`
      }
    </div>
    <div class="aw-body" tabindex="0" role="region" aria-label="${esc(name)}">${body}</div>
    ${file ? `<p class="tm-path aw-path" title="${esc(file.path)}">${esc(file.path)}</p>` : ""}`;
  const nextBody = main.querySelector<HTMLElement>(".aw-body")!;
  if (bodyFocused) nextBody.focus({ preventScroll: true });
  else if (focused) main.querySelector<HTMLElement>(`[data-act="${focused}"]`)?.focus();
  const paper = main.querySelector<HTMLElement>(".aw-md, .aw-plain");
  if (paper && file) {
    const split = markdown
      ? (src: string) => markdownPreviewBlocks(src, { localMedia: dest => resolveArtifactMedia(domainId, dest) })
      : (src: string) => [{ start: 0, end: src.length, html: src.trim() ? `<pre class="aw-pre">${esc(src)}</pre>` : "" }];
    live = mountLiveEditor(paper, file.content, split, {
      empty: isNote ? "This note is shared with the domain's workers. Click to write." : "Empty. Click to write.",
      label: markdown ? "Markdown source" : `Text of ${name}`,
      begin: () => {
        if (gone || !file) return false;
        if (mode === "view") {
          // A read on its way would repaint over the edit.
          ++fileToken;
          editBase = file.content;
          mode = "edit";
          paintHead();
        }
        return true;
      },
      change: scheduleSave,
      leave: () => void flush(),
    });
    if (focusBlock) paper.querySelector<HTMLElement>(`[data-block="${Number(focusBlock)}"]`)?.focus({ preventScroll: true });
  }
  paintHead();
  if (keepScroll) nextBody.scrollTop = keepScroll;
  const media = main.querySelector<HTMLElement>(".aw-img, .aw-video");
  const shown = file;
  media?.addEventListener("error", () => {
    if (!media.isConnected || !shown) return;
    nextBody.innerHTML = stateHtml(
      "bad",
      "warning",
      `Couldn't show ${shown.name}`,
      `It's ${formatBytes(shown.size)}, but ${kind === "video" ? "it couldn't be played here" : "it didn't load as a picture"}. Show it in its folder to open it with another app.`
    );
  });
}

function revealButton(): string {
  return `<button type="button" class="btn sm ghost" data-act="aw-reveal" title="Open File Explorer with this file selected">${icon("folder")}<span>Show in folder</span></button>`;
}

/** A file Devis doesn't show as text: what it is, its size, and the way to it. It's never opened or run from here. */
function notTextHtml(a: Artifact): string {
  const size = formatBytes(a.size);
  const large = artifactKind(a) === "large";
  return stateHtml(
    "",
    "file",
    large ? `${a.name} is too large to show here` : `${a.name} isn't a text file`,
    `It's ${size}. Show it in its folder to open it with another app.`,
    revealButton()
  );
}

function focusAct(act: string): void {
  root.querySelector<HTMLElement>(`[data-act="${act}"]`)?.focus();
}

function focusListItem(name: string): void {
  const item = [...root.querySelectorAll<HTMLElement>('[data-act="aw-open"]')].find((n) => sameName(n.dataset.name || "", name));
  (item || root.querySelector<HTMLElement>('[data-act="aw-new"]'))?.focus();
}

/** A file picked here, or asked for by the Workspace. What's typed is saved first; the new-note form gives way. */
async function pick(name: string, edit = false): Promise<void> {
  if (!name || gone) return;
  if (mode === "edit" && file && sameName(name, file.name)) {
    history.replaceState(history.state, "", artifactsHash(open));
    if (edit) live?.editEnd();
    else live?.area()?.focus();
    return;
  }
  if (mode === "edit" && !(await leaveEdit())) {
    if (!gone) history.replaceState(history.state, "", artifactsHash(open));
    return;
  }
  if (gone) return;
  if (mode === "new") {
    mode = "view";
    paintMain();
  }
  return openFile(name, edit);
}

// ---- editing --------------------------------------------------------------------------

/** What the editor holds now, open block and all. */
function draft(): string {
  return live?.value() ?? file?.content ?? "";
}

function unsaved(): boolean {
  return mode === "edit" && !!file && draft() !== editBase;
}

/** The caret at the end of the file, in its last block. */
function startEdit(): void {
  if (!file || mode !== "view" || gone || artifactKind(file) !== "text") return;
  live?.editEnd();
}

function scheduleSave(): void {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  if (conflict || gone) return;
  saveTimer = setTimeout(() => void flush(), SAVE_MS);
}

/** Write what's typed until the file holds it all: true once it does. A block still open stays open. */
async function flush(): Promise<boolean> {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  for (;;) {
    if (saving) {
      if (!(await saving)) return false;
      continue;
    }
    if (mode !== "edit" || !file) return true;
    if (gone || conflict) return false;
    const content = draft();
    if (content === editBase) {
      settle();
      return true;
    }
    const run: Promise<boolean> = write(file.name, content).finally(() => {
      if (saving === run) {
        saving = null;
        savingText = null;
      }
    });
    saving = run;
    savingText = content;
    if (!(await run)) return false;
  }
}

async function write(name: string, content: string): Promise<boolean> {
  saveState = "saving";
  paintHead();
  try {
    const res = await postJSON("/api/jarvis/artifact", { id: domainId, name, content, base: editBase });
    if (gone) return false;
    // A read that left before the save would bring back the older text.
    ++fileToken;
    editBase = content;
    const saved = (file = res.artifact as Artifact);
    // The list on hand is older than the write; it shouldn't read as a worker's change.
    if (list) list = list.map((i) => (sameName(i.name, saved.name) ? { name: i.name, size: saved.size, modifiedAt: saved.modifiedAt } : i));
    retryMs = 0;
    saveState = "saved";
    paintHead();
    announceArtifactsChanged(domainId);
    void loadList();
    return true;
  } catch (e) {
    if (gone) return false;
    const status = (e as ApiError).status;
    if (status === 409 && /changed while you were editing/.test(errorText(e))) {
      const latest = await readLatest(name);
      if (gone) return false;
      if (latest) {
        conflict = latest;
        saveState = "conflict";
        paintHead();
        return false;
      }
    }
    if (status === 404) void loadList();
    saveState = "failed";
    saveError = errorText(e);
    retryMs = Math.min(RETRY_MAX_MS, retryMs ? retryMs * 2 : RETRY_MIN_MS);
    saveTimer = setTimeout(() => void flush(), retryMs);
    paintHead();
    return false;
  }
}

/** The file as a worker left it; deleted reads as empty, so keeping the edit writes it back. */
async function readLatest(name: string): Promise<Artifact | null> {
  try {
    const res = await getJSON(`/api/jarvis/artifact?id=${encodeURIComponent(domainId)}&name=${encodeURIComponent(name)}`);
    return res.artifact as Artifact;
  } catch (e) {
    return (e as ApiError).status === 404 && file ? { ...file, content: "", size: 0, modifiedAt: "" } : null;
  }
}

/** Back to reading once everything typed is on disk and no block is open. */
function settle(): void {
  if (mode !== "edit" || saving || saveTimer || conflict || gone || live?.editing() || draft() !== editBase) return;
  mode = "view";
  paintHead();
  followList();
}

/** Close the open block and save what it held before something else takes the window; false says why not. */
async function leaveEdit(): Promise<boolean> {
  if (mode !== "edit") return true;
  const name = file?.name || open;
  live?.finish();
  if (await flush()) return true;
  if (gone) return false;
  toast(conflict ? `${name} changed while you edited it. Keep yours or use the saved one first.` : `Couldn't save ${name}, so it stays open.`, "warn");
  return false;
}

/** Save over the worker's copy: the edit was made on the older one. */
async function keepMine(): Promise<void> {
  if (!conflict) return;
  editBase = conflict.content;
  file = conflict;
  conflict = null;
  await flush();
  refocus();
}

/** Drop the edit for the worker's copy. */
function useSaved(): void {
  if (!conflict) return;
  ++fileToken;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  file = conflict;
  conflict = null;
  mode = "view";
  saveState = "";
  paintMain();
  refocus();
  // A deleted file leaves the list; the list knows.
  void loadList();
}

async function retrySave(): Promise<void> {
  await flush();
  refocus();
}

/** A head button that went away with its save leaves focus on the page: it goes back into the file. */
function refocus(): void {
  const active = document.activeElement;
  if (active && active !== document.body && root.contains(active)) return;
  const main = mainEl();
  (main?.querySelector<HTMLElement>('.aw-save-acts button') ?? live?.area() ?? main?.querySelector<HTMLElement>(".aw-block, .aw-body"))
    ?.focus({ preventScroll: true });
}

const SAVE_ACTS: Partial<Record<SaveState, string>> = {
  failed: `<button type="button" class="btn sm ghost" data-act="aw-save-retry">Retry</button>`,
  conflict:
    `<button type="button" class="btn sm accent" data-act="aw-keep" title="Save your text over the newer copy">Keep mine</button>` +
    `<button type="button" class="btn sm ghost" data-act="aw-theirs" title="Drop your edit and show the newer copy">Use the saved one</button>`,
};

/** The head follows the edit: the file's name, and whether what's typed is saved. */
function paintHead(): void {
  asks?.sync();
  const head = mainEl()?.querySelector<HTMLElement>(".aw-head");
  const status = head?.querySelector<HTMLElement>(".aw-save-text");
  if (gone || !head || !status || !file) return;
  const name = file.name;
  const crumb = head.querySelector<HTMLElement>(".aw-crumb")!;
  const label = mode === "edit" ? `Editing ${name}` : name;
  if (crumb.textContent !== label) crumb.textContent = label;
  const deleted = !!conflict && !conflict.modifiedAt;
  const line =
    saveState === "saving" ? "Saving\u2026" :
    saveState === "saved" ? "Saved" :
    saveState === "failed" ? `Couldn't save: ${saveError}` :
    saveState === "conflict" ? `${name} ${deleted ? "was deleted" : "changed"} while you edited it` : "";
  if (status.textContent !== line) status.textContent = line;
  status.title =
    saveState === "failed" ? "Devis tries again by itself. Retry tries now." :
    saveState === "conflict" ? "Likely a worker's write. Keep mine saves your text over it; Use the saved one drops your edit." : "";
  const box = head.querySelector<HTMLElement>(".aw-save")!;
  box.dataset.tone = saveState === "failed" ? "err" : saveState === "conflict" ? "warn" : "";
  const acts = head.querySelector<HTMLElement>(".aw-save-acts")!;
  const html = SAVE_ACTS[saveState] ?? "";
  if (acts.innerHTML !== html) acts.innerHTML = html;
  for (const el of head.querySelectorAll<HTMLElement>(".aw-edit-hint")) el.hidden = mode === "edit" || !!saveState;
  for (const el of head.querySelectorAll<HTMLElement>('[data-act="aw-delete"]')) el.hidden = mode === "edit";
}

// ---- new, delete, folder ----------------------------------------------------------------

async function startNew(): Promise<void> {
  if (!mainEl() || gone || mode === "new") return;
  if (mode === "edit" && !(await leaveEdit())) return;
  const main = mainEl();
  // A second click waited on the same save.
  if (!main || gone || (mode as Mode) === "new") return;
  const name = nextArtifactName(entries().map((i) => i.name));
  mode = "new";
  asks?.sync();
  main.innerHTML = `
    <form class="aw-new" data-form="aw-new">
      <label class="rp-label" for="aw-new-name">New note</label>
      <input id="aw-new-name" class="ask-q jv-field" value="${esc(name)}" maxlength="80" spellcheck="false" autocomplete="off">
      <p class="aw-muted">A file in this domain's Artifacts, like design.md or findings.md. Workers can read it too.</p>
      <div class="tm-note-actions">
        <button type="button" class="btn sm ghost" data-act="aw-new-cancel">Cancel</button>
        <button type="submit" class="btn sm accent">Create</button>
      </div>
    </form>`;
  const input = main.querySelector<HTMLInputElement>("input")!;
  input.focus();
  input.setSelectionRange(0, name.lastIndexOf("."));
}

function cancelNew(): void {
  if (mode !== "new") return;
  mode = "view";
  paintMain();
  focusAct("aw-new");
}

async function createNote(form: HTMLFormElement): Promise<void> {
  const input = form.querySelector<HTMLInputElement>("input");
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
  const name = input?.value.trim() || "";
  if (!input || !name || button?.disabled) return input?.focus();
  if (button) button.disabled = true;
  try {
    const res = await postJSON("/api/jarvis/artifact", { id: domainId, name, content: newArtifactText(name), create: true });
    announceArtifactsChanged(domainId);
    void loadList();
    // Cancelled while it was made: the file is in the list, and the view stays.
    if (mode !== "new" || gone) return;
    mode = "view";
    file = res.artifact as Artifact;
    open = file.name;
    fileError = "";
    ++fileToken;
    history.replaceState(history.state, "", artifactsHash(open));
    paintList();
    paintMain();
    startEdit();
  } catch (e) {
    toast(errorText(e), "err");
    if (input.isConnected) input.focus();
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
}

function confirmDelete(): void {
  const name = file?.name || open;
  if (mode !== "view" || gone || sameName(name, NOTE_NAME)) return;
  openActionDialog({
    title: "Delete artifact",
    loc: name,
    body: `<p class="pa-note">Deletes <strong>${esc(name)}</strong> from this domain's Artifacts. Workers won't see it anymore.</p>`,
    confirmLabel: "Delete",
    danger: true,
    onConfirm: async () => {
      await postJSON("/api/jarvis/artifact/delete", { id: domainId, name });
      toast(`Deleted ${name}`, "ok");
      announceArtifactsChanged(domainId);
      if (list) list = list.filter((i) => !sameName(i.name, name));
      if (sameName(open, name)) void openFile(NOTE_NAME);
      void loadList();
    },
    // Focus went back to the trash button; once the file is gone, so is the button.
    onClose: () => {
      if (!document.activeElement || document.activeElement === document.body) focusListItem(open);
    },
  });
}

async function openFolder(button: HTMLElement): Promise<void> {
  if (button instanceof HTMLButtonElement) button.disabled = true;
  try {
    await postJSON("/api/jarvis/artifacts/open-folder", { id: domainId });
  } catch (e) {
    toast(errorText(e), "err");
  } finally {
    if (button instanceof HTMLButtonElement) button.disabled = false;
  }
}

/** File Explorer, on the open file's folder with the file selected. */
async function revealOpenFile(button: HTMLElement): Promise<void> {
  const name = file?.name;
  if (!name || gone) return;
  if (button instanceof HTMLButtonElement) button.disabled = true;
  try {
    await postJSON("/api/jarvis/artifact/reveal", { id: domainId, name });
  } catch (e) {
    toast(errorText(e), "err");
    if ((e as ApiError).status === 404) void loadList();
  } finally {
    if (button instanceof HTMLButtonElement) button.disabled = false;
  }
}

// ---- events -------------------------------------------------------------------------

root.addEventListener("error", (e) => {
  const media = e.target;
  if (!(media instanceof HTMLElement) || !media.matches(".aw-md .md-media")) return;
  const name = media.dataset.mediaName!;
  const link = document.createElement("a");
  link.href = artifactsHash(name);
  link.textContent = `Couldn't preview ${name}`;
  media.replaceWith(link);
}, true);

root.addEventListener("click", (e) => {
  const node = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
  if (!node || !root.contains(node)) return;
  switch (node.dataset.act) {
    case "aw-open":
      return void pick(node.dataset.name || "");
    case "aw-new":
      return void startNew();
    case "aw-new-cancel":
      return cancelNew();
    case "aw-folder":
      return void openFolder(node);
    case "aw-reveal":
      return void revealOpenFile(node);
    case "aw-save-retry":
      return void retrySave();
    case "aw-keep":
      return void keepMine();
    case "aw-theirs":
      return useSaved();
    case "aw-delete":
      return confirmDelete();
    case "aw-retry":
      return void openFile(open);
    case "aw-close":
      return window.close();
  }
});

root.addEventListener("submit", (e) => {
  const form = e.target as HTMLFormElement;
  if (form.dataset.form !== "aw-new") return;
  e.preventDefault();
  void createNote(form);
});

document.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || gone || !domainId) return;
  // A confirm dialog handles its own keys.
  if (document.querySelector(".ask-overlay")) return;
  const target = e.target as HTMLElement;
  if (e.key === "Escape" && asks?.escape()) { e.preventDefault(); return; }
  if ((e.key === "s" || e.key === "S") && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
    e.preventDefault();
    if (mode === "edit") void flush();
    return;
  }
  if (e.key === "Escape") {
    if (mode === "new") {
      e.preventDefault();
      return cancelNew();
    }
    // Closing the block saves it.
    if (mode === "edit" && live?.editing()) {
      e.preventDefault();
      live.finish(true);
    }
    return;
  }
  // Up and down step through the files.
  const item = target.closest<HTMLElement>('[data-act="aw-open"]');
  if (item && ["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
    const items = [...root.querySelectorAll<HTMLElement>('[data-act="aw-open"]')];
    const at = items.indexOf(item);
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : Math.min(items.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)));
    e.preventDefault();
    items[next]?.focus();
  }
});

// The Workspace (or the shell, bringing this window forward) asks for a file.
window.addEventListener("hashchange", () => {
  if (gone) return;
  void loadList();
  const want = readArtifactsHash(location.hash);
  if (!want.file) {
    history.replaceState(history.state, "", artifactsHash(open));
    return;
  }
  void pick(want.file, want.edit);
});

window.addEventListener("focus", () => void loadList());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return void loadList();
  clearTimeout(pollTimer);
  if (mode === "edit") void flush();
});

// Closing the window mid-edit: the last keystrokes go out on a request that outlives the page.
window.addEventListener("pagehide", () => {
  if (gone || conflict || !unsaved() || !file) return;
  const body = JSON.stringify({ id: domainId, name: file.name, content: draft(), base: savingText ?? editBase });
  fetch("/api/jarvis/artifact", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body }).catch(() => {});
});

async function boot(): Promise<void> {
  if (!domainId) return paintNoDomain();
  const want = readArtifactsHash(location.hash);
  open = want.file || NOTE_NAME;
  mount();
  paintList();
  paintMain();
  await bindIdentity();
  void loadList();
  await openFile(open, want.edit);
}

void boot();
