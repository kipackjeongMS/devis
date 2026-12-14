import { mountAskQueue, type ArtifactPassage, type AskQueue } from "./askQueue.js";
import { openContextMenu, type ContextMenuEntry } from "./contextMenu.js";
import { icon } from "./icons.js";
import type { Artifact, ArtifactInfo } from "./jarvisModel.js";
import { toast } from "./toast.js";
import { esc } from "./util.js";
import { workerName } from "./workerName.js";

export interface ArtifactWorker { sessionId: string; label: string; busy: boolean }
interface Host {
  root: HTMLElement;
  domainId: string;
  file(): Artifact | null;
  files(): ArtifactInfo[];
  workers(): ArtifactWorker[];
  canAsk(): boolean;
  open(name: string): Promise<void>;
  /** The file's text as it's being edited. */
  text(): string;
  /** The block open for editing, if one is. */
  block(): { area: HTMLTextAreaElement; index: number } | null;
}

/** Selected text to ask about, where it ends on screen, and what gets focus back. */
interface Picked extends ArtifactPassage { rect: DOMRect; from: HTMLElement }

/** A passage longer than this doesn't fit in the worker's message. */
const MAX_EXCERPT = 12_000;
const MIRRORED = [
  "box-sizing", "width", "font-family", "font-size", "font-weight", "font-style", "letter-spacing", "line-height", "text-transform",
  "word-spacing", "text-indent", "tab-size", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
];

/** Where the caret at `pos` sits on screen: a hidden copy of the textarea lays its text out the same way. */
function caretRect(area: HTMLTextAreaElement, pos: number): DOMRect {
  const style = getComputedStyle(area);
  const mirror = document.createElement("div");
  for (const prop of MIRRORED) mirror.style.setProperty(prop, style.getPropertyValue(prop));
  Object.assign(mirror.style, { position: "fixed", top: "0", left: "0", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word", borderStyle: "solid" });
  mirror.textContent = area.value.slice(0, pos);
  const mark = document.createElement("span");
  mark.textContent = area.value.slice(pos) || ".";
  mirror.append(mark);
  document.body.append(mirror);
  const box = area.getBoundingClientRect();
  const height = parseFloat(style.lineHeight) || mark.offsetHeight;
  const left = box.left + area.clientLeft + mark.offsetLeft - area.scrollLeft;
  const top = box.top + area.clientTop + mark.offsetTop - area.scrollTop;
  mirror.remove();
  return new DOMRect(left, top, 1, height);
}

export function mountArtifactAsks(host: Host) {
  const { root, domainId } = host;
  const bar = root.querySelector<HTMLElement>(".aw-askbar")!;
  const main = root.querySelector<HTMLElement>(".aw-main")!;
  const picker = document.createElement("select");
  picker.className = "aw-ask-worker";
  picker.setAttribute("aria-label", "Worker for artifact questions");
  const action = document.createElement("button");
  action.type = "button";
  action.className = "btn sm ghost aw-ask-action";
  action.innerHTML = `${icon("ask")}<span></span>`;
  const hint = document.createElement("span");
  hint.className = "aw-ask-hint";
  bar.append(hint, picker, action);
  // Next to selected text: ask about it without going up to the bar.
  const pill = document.createElement("button");
  pill.type = "button";
  pill.className = "cw-askpill aw-askpill";
  pill.hidden = true;
  document.body.append(pill);

  const chosen = new Map<string, string>();
  const key = (name: string) => `artifact:${name.toLowerCase()}`;
  const lookup = (k: string) => host.files().find(f => key(f.name) === k);
  let queue: AskQueue | undefined;
  let recipient = "";
  let shown: Artifact | null = null;
  let passage: Picked | undefined;
  let roster = "";
  let disposed = false;
  let dragging = false;

  /** The text selected in the file: in the block being edited, or in the rendered view. */
  function selection(): Picked | undefined {
    if (!host.canAsk()) return;
    const open = host.block();
    if (open && document.activeElement === open.area) {
      const { area, index } = open;
      const excerpt = area.value.slice(area.selectionStart, area.selectionEnd).trim();
      if (excerpt) return { block: index, excerpt, rect: caretRect(area, area.selectionEnd), from: area };
      return;
    }
    const sel = getSelection();
    if (!sel?.rangeCount || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const body = main.querySelector(".aw-md, .aw-plain");
    if (!body?.contains(range.commonAncestorContainer)) return;
    const el = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer as Element : range.startContainer.parentElement;
    const block = el?.closest<HTMLElement>(".aw-block") ?? [...body.querySelectorAll<HTMLElement>(".aw-block")].find(b => range.intersectsNode(b));
    const excerpt = sel.toString().trim();
    if (!excerpt) return;
    const rects = range.getClientRects();
    const rect = rects.length ? rects[rects.length - 1]! : range.getBoundingClientRect();
    return { block: Number(block?.dataset.block ?? 0), excerpt, rect, from: block ?? main.querySelector<HTMLElement>(".aw-body") ?? main };
  }

  /** Who a selection goes to without asking: the file's creator, or the worker chosen for it. */
  const askee = () => host.workers().find(w => w.sessionId === picker.value);

  function placePill(): void {
    if (disposed) return;
    const p = !dragging && host.workers().length && !document.querySelector(".ctx-menu, .cw-ask") ? selection() : undefined;
    const view = main.querySelector(".aw-body")?.getBoundingClientRect();
    if (!p || !view || p.rect.bottom < view.top || p.rect.top > view.bottom) {
      pill.hidden = true;
      return;
    }
    const worker = askee();
    const label = worker ? `Ask ${workerName(worker.label)}` : "Ask a worker";
    if (pill.dataset.label !== label) {
      pill.innerHTML = `${icon("ask")}<span>${esc(label)}</span>`;
      pill.dataset.label = label;
      pill.title = worker ? `Queue a question for ${worker.label} about the selected text` : "Choose a worker to ask about the selected text";
    }
    pill.hidden = false;
    const w = pill.offsetWidth;
    const h = pill.offsetHeight;
    let top = p.rect.bottom + 6;
    if (top + h > innerHeight - 8) top = Math.max(8, p.rect.top - h - 6);
    pill.style.top = `${top}px`;
    pill.style.left = `${Math.max(8, Math.min(p.rect.left, innerWidth - w - 8))}px`;
  }

  function syncSelection(): void {
    const selected = selection();
    if (selected || !bar.contains(document.activeElement)) passage = selected;
    caption();
    placePill();
  }

  function caption(): void {
    const worker = host.workers().find(w => w.sessionId === recipient);
    action.querySelector("span")!.textContent = worker ? `Ask ${workerName(worker.label)}` : "Ask worker";
    action.disabled = !worker || !host.canAsk() || !shown || recipient !== picker.value;
    const what = passage ? "selected passage" : "whole file";
    hint.textContent = !shown || !host.canAsk() ? "" :
      !host.workers().length ? "No worker on this domain." : !worker && shown.creatorSessionId ? "Creator unavailable. Choose a worker." :
      !worker ? "Choose who should answer." : passage ? "Selected passage" : "Whole file";
    action.title = worker ? `Queue a question for ${worker.label} about the ${what}` : "Choose a worker from this domain first";
  }

  /** Queue a question about `p` for a worker; the box opens under the selection, or under `anchor`. */
  function askAbout(p: Picked, sessionId: string, anchor?: HTMLElement): void {
    if (!shown) return;
    if (p.excerpt.length > MAX_EXCERPT) return toast("Select a shorter passage so it fits in the worker's message.", "warn");
    if (recipient !== sessionId) {
      chosen.set(key(shown.name), sessionId);
      sync();
      if (recipient !== sessionId) return toast("Questions are on their way to another worker. Ask again once they're sent.", "warn");
    }
    pill.hidden = true;
    if (p.from instanceof HTMLTextAreaElement) p.from.setSelectionRange(p.from.selectionEnd, p.from.selectionEnd);
    else getSelection()?.removeAllRanges();
    passage = undefined;
    caption();
    queue?.askPassage({ block: p.block, excerpt: p.excerpt }, anchor ?? p.from, anchor ? undefined : p.rect);
  }

  function workerEntries(p: Picked, label: (w: ArtifactWorker) => string): ContextMenuEntry[] {
    const workers = host.workers();
    if (!workers.length) return [{ label: "No worker on this domain", disabled: true, run: () => {} }];
    return workers.map(w => ({ label: label(w), hint: w.label, icon: "ask" as const, run: () => askAbout(p, w.sessionId) }));
  }

  async function copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      toast(`Couldn't copy: ${(e as Error)?.message || e}`, "err");
    }
  }

  function onContextMenu(e: MouseEvent): void {
    if (disposed || !(e.target as Element).closest?.(".aw-md, .aw-plain")) return;
    const p = selection();
    if (!p) return;
    e.preventDefault();
    const back = document.activeElement as HTMLElement | null;
    const worker = askee();
    const entries = worker
      ? [{ label: `Ask ${workerName(worker.label)} about the selection\u2026`, hint: worker.label, icon: "ask" as const, run: () => askAbout(p, worker.sessionId) }]
      : workerEntries(p, w => `Ask ${workerName(w.label)}\u2026`);
    entries.push({ label: "Copy", icon: "copy", sepBefore: true, run: () => void copy(p.excerpt) });
    pill.hidden = true;
    const x = e.clientX || p.rect.left;
    const y = e.clientY || p.rect.bottom;
    openContextMenu(x, y, "Selected text", entries, () => back?.focus({ preventScroll: true }), placePill);
  }

  function onPill(): void {
    const p = selection();
    if (!p) return placePill();
    const worker = askee();
    if (worker) return askAbout(p, worker.sessionId);
    const r = pill.getBoundingClientRect();
    pill.hidden = true;
    openContextMenu(r.left, r.bottom + 4, "Ask a worker", workerEntries(p, w => `Ask ${workerName(w.label)}\u2026`), () => p.from.focus({ preventScroll: true }), placePill);
  }

  async function jump(k: string, p?: ArtifactPassage): Promise<void> {
    const info = lookup(k);
    if (!info) return;
    if (info.name !== host.file()?.name) await host.open(info.name);
    if (host.file()?.name !== info.name) return;
    const body = main.querySelector<HTMLElement>(".aw-body");
    if (!p) { body?.focus(); return; }
    const first = (p.excerpt.split(/\r?\n/).find(s => s.trim()) ?? p.excerpt).trim();
    const blocks = [...(body?.querySelectorAll<HTMLElement>(".aw-block") ?? [])];
    const has = (b?: HTMLElement) => !!b && (b.innerText.includes(first) || !!b.querySelector("textarea")?.value.includes(first));
    // Rendered text drops the Markdown a passage selected in the source has; the source still holds it.
    const node = [blocks[p.block], ...blocks].find(has) ?? (host.text().includes(first) ? blocks[p.block] ?? body : null);
    if (!node) return toast("That passage has changed. Its original text is in the queue.", "warn");
    node.scrollIntoView({ block: "center" });
    (node.querySelector("textarea") ?? node).focus({ preventScroll: true });
  }

  function sync(): void {
    if (disposed) return;
    const file = host.file();
    if (file !== shown) { shown = file; passage = undefined; }
    const workers = host.workers();
    const creator = workers.find(w => w.sessionId === file?.creatorSessionId);
    const wanted = creator?.sessionId ?? (file && workers.find(w => w.sessionId === chosen.get(key(file.name)))?.sessionId) ?? "";
    const options = JSON.stringify(workers.map(w => [w.sessionId, w.label]));
    if (roster !== options) {
      picker.replaceChildren(new Option("Choose a worker", ""), ...workers.map(w => Object.assign(new Option(workerName(w.label), w.sessionId), { title: w.label })));
      roster = options;
    }
    picker.value = wanted;
    picker.hidden = !!creator || !workers.length || !file;
    picker.disabled = !host.canAsk();
    bar.hidden = !file;
    if (wanted !== recipient && !queue?.sending()) {
      queue?.destroy();
      queue = undefined;
      recipient = wanted;
      if (wanted) {
        const worker = () => host.workers().find(w => w.sessionId === wanted);
        queue = mountAskQueue({
          root, split: root, refreshBtn: action, side: root.querySelector(".aw-side")!, tree: root.querySelector(".aw-files")!, body: main,
          sessionId: wanted, name: () => worker()?.label ?? "Removed worker", busy: () => !!worker()?.busy,
          domainId: () => domainId, modeLabel: () => "domain artifacts", multiRepo: () => false, alive: () => !disposed && !!worker(),
          currentKey: () => shown ? key(shown.name) : undefined,
          fileByKey: k => { const f = lookup(k); return f && { key: k, path: f.name, repoName: "" }; },
          open: k => void jump(k), focusRow: row => row.focus(), artifacts: { jump: (k, p) => void jump(k, p), settled: sync },
        });
      }
    }
    caption();
    queue?.update();
    placePill();
  }

  const onDown = (e: PointerEvent) => { if (e.button === 0 && !(e.target as Element).closest?.("textarea")) { dragging = true; pill.hidden = true; } };
  const onUp = () => { if (!dragging) return; dragging = false; syncSelection(); };
  const later = () => setTimeout(placePill);
  picker.addEventListener("change", () => { if (shown) chosen.set(key(shown.name), picker.value); sync(); });
  action.addEventListener("mousedown", e => { e.preventDefault(); passage = selection() ?? passage; });
  action.addEventListener("click", () => {
    if (!queue || !shown || action.disabled) return;
    if (passage) return askAbout(passage, recipient, action);
    queue.askFile(action);
    caption();
  });
  pill.addEventListener("mousedown", e => e.preventDefault());
  pill.addEventListener("click", onPill);
  main.addEventListener("contextmenu", onContextMenu);
  main.addEventListener("pointerdown", onDown);
  main.addEventListener("select", syncSelection, true);
  main.addEventListener("keyup", syncSelection, true);
  main.addEventListener("focusout", later);
  document.addEventListener("pointerup", onUp, true);
  document.addEventListener("selectionchange", syncSelection);
  document.addEventListener("scroll", placePill, true);
  window.addEventListener("resize", placePill);
  return {
    sync, escape: () => queue?.escape() ?? false,
    destroy() {
      disposed = true;
      main.removeEventListener("contextmenu", onContextMenu);
      main.removeEventListener("pointerdown", onDown);
      main.removeEventListener("select", syncSelection, true);
      main.removeEventListener("keyup", syncSelection, true);
      main.removeEventListener("focusout", later);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("selectionchange", syncSelection);
      document.removeEventListener("scroll", placePill, true);
      window.removeEventListener("resize", placePill);
      pill.remove();
      queue?.destroy();
      bar.hidden = true;
    },
  };
}
