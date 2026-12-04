import { mountAskQueue, type ArtifactPassage, type AskQueue } from "./askQueue.js";
import { icon } from "./icons.js";
import type { Artifact, ArtifactInfo } from "./jarvisModel.js";
import { toast } from "./toast.js";

export interface ArtifactWorker { sessionId: string; label: string; busy: boolean }
interface Host {
  root: HTMLElement;
  taskId: string;
  file(): Artifact | null;
  files(): ArtifactInfo[];
  workers(): ArtifactWorker[];
  canAsk(): boolean;
  open(name: string): Promise<void>;
}

export function mountArtifactAsks(host: Host) {
  const { root, taskId } = host;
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

  const chosen = new Map<string, string>();
  const key = (name: string) => `artifact:${name.toLowerCase()}`;
  const lookup = (k: string) => host.files().find(f => key(f.name) === k);
  let queue: AskQueue | undefined;
  let recipient = "";
  let shown: Artifact | null = null;
  let passage: ArtifactPassage | undefined;
  let roster = "";
  let disposed = false;

  function selection(): ArtifactPassage | undefined {
    const sel = getSelection();
    if (!sel?.rangeCount || sel.isCollapsed || !host.canAsk()) return;
    const range = sel.getRangeAt(0);
    const body = main.querySelector(".aw-md, .aw-pre");
    if (!body?.contains(range.commonAncestorContainer)) return;
    const el = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer as Element : range.startContainer.parentElement;
    const block = el?.closest<HTMLElement>(".aw-block") ?? [...body.querySelectorAll<HTMLElement>(".aw-block")].find(b => range.intersectsNode(b));
    const excerpt = sel.toString().trim();
    if (excerpt) return { block: Number(block?.dataset.block ?? 0), excerpt };
  }

  function syncSelection(): void {
    const selected = selection();
    if (selected || !bar.contains(document.activeElement)) passage = selected;
    caption();
  }

  function caption(): void {
    const worker = host.workers().find(w => w.sessionId === recipient);
    action.querySelector("span")!.textContent = worker ? `Ask ${worker.label}` : "Ask worker";
    action.disabled = !worker || !host.canAsk() || !shown || recipient !== picker.value;
    const what = passage ? "selected passage" : "whole file";
    hint.textContent = !shown ? "" : !host.canAsk() ? "Save or cancel your edit to ask." :
      !host.workers().length ? "No worker on this task." : !worker && shown.creatorSessionId ? "Creator unavailable. Choose a worker." :
      !worker ? "Choose who should answer." : passage ? "Selected passage" : "Whole file";
    action.title = worker ? `Queue a question for ${worker.label} about the ${what}` : "Choose a worker from this task first";
  }

  async function jump(k: string, p?: ArtifactPassage): Promise<void> {
    const info = lookup(k);
    if (!info) return;
    if (!host.canAsk()) return toast("Save or cancel your edit before opening an ask.", "warn");
    if (info.name !== host.file()?.name) await host.open(info.name);
    if (host.file()?.name !== info.name || !host.canAsk()) return;
    const body = main.querySelector<HTMLElement>(".aw-body");
    if (!p) { body?.focus(); return; }
    const node = body?.querySelector<HTMLElement>(`[data-block="${p.block}"], .aw-pre`);
    const first = p.excerpt.split(/\r?\n/).find(s => s.trim()) ?? p.excerpt;
    if (!node || !node.innerText.includes(first.trim())) return toast("That passage has changed. Its original text is in the queue.", "warn");
    node.scrollIntoView({ block: "center" });
    node.focus({ preventScroll: true });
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
      picker.replaceChildren(new Option("Choose a worker", ""), ...workers.map(w => new Option(w.label, w.sessionId)));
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
          taskId: () => taskId, modeLabel: () => "task artifacts", multiRepo: () => false, alive: () => !disposed && !!worker(),
          currentKey: () => shown ? key(shown.name) : undefined,
          fileByKey: k => { const f = lookup(k); return f && { key: k, path: f.name, repoName: "" }; },
          open: k => void jump(k), focusRow: row => row.focus(), artifacts: { jump: (k, p) => void jump(k, p), settled: sync },
        });
      }
    }
    caption();
    queue?.update();
  }
  picker.addEventListener("change", () => { if (shown) chosen.set(key(shown.name), picker.value); sync(); });
  action.addEventListener("mousedown", e => { e.preventDefault(); passage = selection() ?? passage; });
  action.addEventListener("click", () => {
    if (!queue || !shown || action.disabled) return;
    if (passage && passage.excerpt.length > 12000) return toast("Select a shorter passage so it fits in the worker's message.", "warn");
    if (passage) queue.askPassage(passage, action);
    else queue.askFile(action);
    passage = undefined;
    getSelection()?.removeAllRanges();
    caption();
  });
  document.addEventListener("selectionchange", syncSelection);
  return {
    sync, escape: () => queue?.escape() ?? false,
    destroy() { disposed = true; document.removeEventListener("selectionchange", syncSelection); queue?.destroy(); bar.hidden = true; },
  };
}
