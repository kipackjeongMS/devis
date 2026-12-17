// The Changed files commit picker, like the Azure DevOps PR Files tab: All changes
// (the whole branch) or one commit's own changes. A searchable listbox under the
// section title (combobox pattern: focus stays in the search, arrows move the
// active option), Previous/Next to step through the commits in order, and the
// picked commit's message, author and time under it.
import { el } from "./dom.js";
import { esc, timeAgo } from "./util.js";
import { getJSON } from "./api.js";
import { icon } from "./icons.js";
import { initials } from "./prAuthor.js";
import { copyText } from "./clipboard.js";
import { toast } from "./toast.js";
import { setShowAllChanges } from "./reveal.js";
import type { PR, PrCommit, PrCommitChanges } from "./types.js";

/** What the file list shows. */
export type CommitView =
  | { kind: "all" }
  | { kind: "loading"; commit: PrCommit }
  | { kind: "commit"; changes: PrCommitChanges }
  | { kind: "error"; commit: PrCommit; message: string; retry: () => void };

export interface CommitPicker {
  root: HTMLElement;
  /** The picked commit's id, or "" for All changes. */
  selected(): string;
}

interface Option {
  id: string; // "" is All changes
  commit?: PrCommit;
}

let seq = 0;
// A commit's changes never change, so they outlive one pane: a refresh rebuilds the picker.
const cache = new Map<string, PrCommitChanges>();
const CACHE_MAX = 40;
function remember(key: string, changes: PrCommitChanges): void {
  cache.delete(key);
  cache.set(key, changes);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
}

const firstLine = (message: string): string => message.split(/\r?\n/, 1)[0]!.trim() || "(no message)";
const restOf = (message: string): string => message.split(/\r?\n/).slice(1).join("\n").trim();
const shortSha = (id: string): string => id.slice(0, 8);
const fullDate = (iso?: string): string =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

function commitUrl(pr: PR, id: string): string | null {
  const match = /^(.*\/_git\/[^/?#]+)\/pullrequest\/\d+/i.exec(pr.url || "");
  return match ? `${match[1]}/commit/${id}` : null;
}

/**
 * Mount the picker. It starts on All changes, or on `initial` (a refresh keeps the
 * pick) once the commits load, and calls `show` whenever the file list should change.
 */
export function mountCommitPicker(
  pr: PR,
  opts: { initial?: string; show(view: CommitView): void }
): CommitPicker {
  const n = ++seq;
  const popId = `cp-pop-${n}`;
  const listId = `cp-list-${n}`;
  const root = el(`
    <div class="cp">
      <div class="cp-row">
        <div class="cp-anchor">
          <button type="button" class="cp-trigger" aria-haspopup="listbox" aria-expanded="false" aria-controls="${popId}">
            <span class="cp-trigger-icon" aria-hidden="true"></span>
            <span class="cp-trigger-num" aria-hidden="true" hidden></span>
            <span class="cp-trigger-label"></span>
            <span class="cp-trigger-hint" aria-hidden="true"></span>
            <span class="cp-chev" aria-hidden="true">${icon("down")}</span>
          </button>
          <div class="cp-pop" id="${popId}" hidden>
            <label class="queue-search cp-search">${icon("search")}<input type="search" role="combobox" aria-expanded="true"
              aria-controls="${listId}" aria-autocomplete="list" autocomplete="off" spellcheck="false"
              placeholder="Search message, author or commit id" aria-label="Search commits"></label>
            <div class="cp-list" id="${listId}" role="listbox" aria-label="Show changes from"></div>
            <div class="cp-status" role="status"></div>
          </div>
        </div>
        <span class="cp-step" hidden>
          <button type="button" class="icon-btn cp-prev">${icon("left")}</button>
          <button type="button" class="icon-btn cp-next">${icon("right")}</button>
        </span>
      </div>
      <div class="cp-info" hidden></div>
    </div>`);
  const anchor = root.querySelector<HTMLElement>(".cp-anchor")!;
  const trigger = root.querySelector<HTMLButtonElement>(".cp-trigger")!;
  const pop = root.querySelector<HTMLElement>(".cp-pop")!;
  const search = root.querySelector<HTMLInputElement>(".cp-search input")!;
  const list = root.querySelector<HTMLElement>(".cp-list")!;
  const status = root.querySelector<HTMLElement>(".cp-status")!;
  const step = root.querySelector<HTMLElement>(".cp-step")!;
  const prevBtn = root.querySelector<HTMLButtonElement>(".cp-prev")!;
  const nextBtn = root.querySelector<HTMLButtonElement>(".cp-next")!;
  const info = root.querySelector<HTMLElement>(".cp-info")!;

  let commits: PrCommit[] | null = null; // newest first, as Azure DevOps lists them
  const numbers = new Map<string, number>(); // the oldest commit is 1
  let listError = "";
  let listLoading: Promise<void> | null = null;
  let selected = "";
  let pending = opts.initial || "";
  let token = 0;
  let shown: Option[] = [];
  let active = -1;

  setShowAllChanges(null); // a previous PR's picker no longer applies

  const query = (path: string): string =>
    `${path}?org=${encodeURIComponent(pr.org)}&project=${encodeURIComponent(pr.project)}` +
    `&repoId=${encodeURIComponent(pr.repoId)}`;
  const commitOf = (id: string): PrCommit | undefined => commits?.find((commit) => commit.id === id);
  const cacheKey = (id: string): string => `${pr.org}/${pr.repoId}/${id}`;
  const describe = (commit: PrCommit): string => `Commit ${numbers.get(commit.id)}: ${firstLine(commit.message)}`;
  // Oldest to newest, after All changes: the order Previous and Next walk.
  const order = (): string[] => ["", ...(commits || []).slice().reverse().map((commit) => commit.id)];

  function loadCommits(): Promise<void> {
    listError = "";
    return (listLoading ||= getJSON(`${query("/api/pr-commits")}&id=${pr.id}`)
      .then((result: { commits?: PrCommit[] }) => {
        commits = result.commits || [];
        numbers.clear();
        commits.forEach((commit, index) => numbers.set(commit.id, commits!.length - index));
      })
      .catch((error: any) => {
        listError = error?.message || "Could not load the commits";
      })
      .finally(() => {
        listLoading = null;
        if (!root.isConnected) return;
        root.hidden = !!commits && commits.length === 0;
        if (pending && commitOf(pending)) void pick(pending);
        pending = "";
        paint();
        if (!pop.hidden) renderList();
      }));
  }

  // ---- the trigger, Previous/Next and the commit's details ----
  function paint(): void {
    const commit = selected ? commitOf(selected) : undefined;
    const num = root.querySelector<HTMLElement>(".cp-trigger-num")!;
    root.querySelector(".cp-trigger-icon")!.innerHTML = icon(commit ? "commit" : "diff");
    num.hidden = !commit;
    num.textContent = commit ? String(numbers.get(commit.id)) : "";
    root.querySelector(".cp-trigger-label")!.textContent = commit ? firstLine(commit.message) : "All changes";
    const hintEl = root.querySelector<HTMLElement>(".cp-trigger-hint")!;
    hintEl.classList.toggle("is-sha", !!commit);
    hintEl.textContent = commit
      ? shortSha(commit.id)
      : commits
        ? plural(commits.length, "commit")
        : listError
          ? "Commits unavailable"
          : "Loading commits…";
    trigger.setAttribute("aria-label", `Show changes from: ${commit ? describe(commit) : "All changes"}`);
    trigger.title = commit ? describe(commit) : "Every change on the branch";

    step.hidden = !commits?.length;
    const at = order().indexOf(selected);
    stepButton(prevBtn, "Previous", commits ? order()[at - 1] : undefined);
    stepButton(nextBtn, "Next", commits ? order()[at + 1] : undefined);
    paintInfo(commit ? cache.get(cacheKey(commit.id))?.commit || commit : undefined);
  }

  function stepButton(button: HTMLButtonElement, word: string, target: string | undefined): void {
    button.disabled = target === undefined;
    const commit = target ? commitOf(target) : undefined;
    const where = target === undefined ? "" : commit ? describe(commit) : "All changes";
    button.title = where ? `${word}: ${where}` : `${word} commit`;
    button.setAttribute("aria-label", button.title);
    button.dataset.target = target ?? "";
  }

  function paintInfo(commit: PrCommit | undefined): void {
    info.hidden = !commit;
    if (!commit) {
      info.innerHTML = "";
      return;
    }
    const body = restOf(commit.message);
    const more = commit.truncated ? "…" : ""; // the list's copy is cut short until the commit loads
    const url = commitUrl(pr, commit.id);
    const when = commit.date
      ? `<time datetime="${esc(commit.date)}" title="${esc(fullDate(commit.date))}">${esc(timeAgo(commit.date))}</time>` +
        `<span class="cp-info-date"> · ${esc(fullDate(commit.date))}</span>`
      : "";
    info.innerHTML = `
      <p class="cp-info-title">${esc(firstLine(commit.message))}${body ? "" : more}</p>
      ${body ? `<pre class="cp-info-body">${esc(body)}${more}</pre>` : ""}
      <div class="cp-info-meta">
        <span class="persona cp-avatar" aria-hidden="true">${esc(initials(commit.author))}</span>
        <span class="cp-info-who"><span class="cp-info-author" title="${esc(commit.email || commit.author)}">${esc(commit.author)}</span>${
          when ? `<span class="cp-info-when">committed ${when}</span>` : ""
        }</span>
        <span class="cp-info-tools">
          <button type="button" class="btn sm ghost cp-sha" title="Copy the commit id" aria-label="Copy commit id ${esc(shortSha(commit.id))}"><code>${esc(
            shortSha(commit.id)
          )}</code>${icon("copy")}</button>
          ${
            url
              ? `<button type="button" class="icon-btn cp-open" title="Open the commit in Azure DevOps" aria-label="Open the commit in Azure DevOps">${icon("external")}</button>`
              : ""
          }
        </span>
      </div>
      <p class="cp-info-note">${icon("info")}<span>Only this commit's changes, read-only. Comments and Copilot findings are in <button type="button" class="cp-all">All changes</button>.</span></p>`;
    info.querySelector(".cp-sha")!.addEventListener("click", async () => {
      const copied = await copyText(commit.id);
      toast(copied ? "Commit id copied" : "Couldn't copy the commit id", copied ? "ok" : "err");
    });
    info.querySelector(".cp-open")?.addEventListener("click", () => window.open(url!, "_blank", "noopener"));
    info.querySelector(".cp-all")!.addEventListener("click", () => {
      void pick("");
      trigger.focus();
    });
  }

  // ---- picking ----
  async function pick(id: string): Promise<void> {
    if (id === selected) return;
    selected = id;
    paint();
    if (!id) {
      token++;
      setShowAllChanges(null);
      opts.show({ kind: "all" });
      return;
    }
    setShowAllChanges(() => {
      if (root.isConnected) void pick("");
    });
    await load(id);
  }

  async function load(id: string): Promise<void> {
    const commit = commitOf(id)!;
    const t = ++token;
    const cached = cache.get(cacheKey(id));
    if (cached) {
      opts.show({ kind: "commit", changes: cached });
      return;
    }
    opts.show({ kind: "loading", commit });
    try {
      const changes: PrCommitChanges = await getJSON(`${query("/api/pr-commit")}&commit=${encodeURIComponent(id)}`);
      remember(cacheKey(id), changes); // kept even when the reader has moved on
      if (t !== token || !root.isConnected) return;
      opts.show({ kind: "commit", changes });
      paintInfo(changes.commit); // the whole message, where the list's may be cut short
    } catch (error: any) {
      if (t !== token || !root.isConnected) return;
      opts.show({
        kind: "error",
        commit,
        message: error?.message || "Could not load the commit",
        retry: () => void load(id),
      });
    }
  }

  // ---- the list ----
  function matches(option: Option, q: string): boolean {
    if (!q) return true;
    if (!option.commit) return "all changes".includes(q);
    const commit = option.commit;
    return (
      commit.message.toLowerCase().includes(q) ||
      commit.author.toLowerCase().includes(q) ||
      commit.id.toLowerCase().startsWith(q) ||
      String(numbers.get(commit.id)) === q.replace(/^#/, "")
    );
  }

  function renderList(): void {
    const q = search.value.trim().toLowerCase();
    const options: Option[] = [{ id: "" }, ...(commits || []).map((commit) => ({ id: commit.id, commit }))];
    shown = options.filter((option) => matches(option, q));
    list.innerHTML = shown.map((option, index) => optionHtml(option, index)).join("");
    if (!commits) {
      status.innerHTML = listError
        ? `<span>${esc(listError)}</span><button type="button" class="btn sm ghost cp-retry">Try again</button>`
        : '<span class="spinner"></span><span>Loading commits…</span>';
      status.querySelector(".cp-retry")?.addEventListener("click", () => {
        void loadCommits();
        paint();
        renderList();
        search.focus();
      });
    } else {
      status.textContent = shown.length ? "" : `No commits match “${search.value.trim()}”.`;
    }
    setActive(Math.max(0, shown.findIndex((option) => option.id === selected)));
  }

  function optionHtml(option: Option, index: number): string {
    const isSelected = option.id === selected;
    const check = `<span class="cp-opt-check" aria-hidden="true">${isSelected ? icon("check") : ""}</span>`;
    if (!option.commit) {
      const meta = commits ? `Every change on the branch · ${plural(commits.length, "commit")}` : "Every change on the branch";
      return `<div class="cp-opt cp-opt-all" role="option" id="cp-${n}-${index}" data-index="${index}" aria-selected="${isSelected}" aria-label="All changes, every change on the branch">
          ${check}<span class="cp-opt-num" aria-hidden="true">${icon("diff")}</span>
          <span class="cp-opt-main"><span class="cp-opt-title">All changes</span><span class="cp-opt-meta">${esc(meta)}</span></span>
        </div>`;
    }
    const commit = option.commit;
    const when = commit.date ? timeAgo(commit.date) : "";
    return `<div class="cp-opt" role="option" id="cp-${n}-${index}" data-index="${index}" aria-selected="${isSelected}" aria-label="${esc(
      `${describe(commit)}, ${commit.author}${when ? `, ${when}` : ""}`
    )}" title="${esc(fullDate(commit.date))}">
        ${check}<span class="cp-opt-num" aria-hidden="true">${numbers.get(commit.id)}</span>
        <span class="cp-opt-main">
          <span class="cp-opt-title">${esc(firstLine(commit.message))}</span>
          <span class="cp-opt-meta"><span class="cp-opt-author">${esc(commit.author)}</span>${
            when ? `<span aria-hidden="true">·</span><span>${esc(when)}</span>` : ""
          }<span aria-hidden="true">·</span><code>${esc(shortSha(commit.id))}</code></span>
        </span>
      </div>`;
  }

  function setActive(index: number): void {
    if (!shown.length) {
      active = -1;
      search.removeAttribute("aria-activedescendant");
      return;
    }
    active = Math.max(0, Math.min(shown.length - 1, index));
    list.querySelectorAll(".cp-opt.active").forEach((node) => node.classList.remove("active"));
    const node = list.querySelector<HTMLElement>(`[data-index="${active}"]`);
    node?.classList.add("active");
    if (node) {
      search.setAttribute("aria-activedescendant", node.id);
      node.scrollIntoView({ block: "nearest" });
    }
  }

  // ---- opening and closing ----
  const onOutside = (event: MouseEvent): void => {
    if (!root.isConnected || !anchor.contains(event.target as Node)) close(false);
  };

  function open(): void {
    if (!pop.hidden) return;
    pop.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    root.classList.add("open");
    search.value = "";
    renderList();
    search.focus();
    document.addEventListener("mousedown", onOutside, true);
  }

  function close(focusTrigger: boolean): void {
    if (pop.hidden) return;
    pop.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    root.classList.remove("open");
    search.removeAttribute("aria-activedescendant");
    document.removeEventListener("mousedown", onOutside, true);
    if (focusTrigger) trigger.focus();
  }

  function choose(index: number): void {
    const option = shown[index];
    if (!option) return;
    close(true);
    void pick(option.id);
  }

  trigger.addEventListener("click", () => (pop.hidden ? open() : close(true)));
  trigger.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      open();
    }
  });
  search.addEventListener("input", () => {
    renderList();
    setActive(0);
  });
  search.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive(active + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "PageDown" || event.key === "PageUp") {
      event.preventDefault();
      setActive(active + (event.key === "PageDown" ? 8 : -8));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape") {
      event.preventDefault(); // consumed: the reading pane must not also close
      close(true);
    } else if (event.key === "Tab") {
      close(false);
    }
  });
  // Keep focus in the search while the pointer picks an option.
  list.addEventListener("mousedown", (event) => event.preventDefault());
  list.addEventListener("mousemove", (event) => {
    const node = (event.target as HTMLElement).closest<HTMLElement>(".cp-opt");
    if (node && Number(node.dataset.index) !== active) setActive(Number(node.dataset.index));
  });
  list.addEventListener("click", (event) => {
    const node = (event.target as HTMLElement).closest<HTMLElement>(".cp-opt");
    if (node) choose(Number(node.dataset.index));
  });
  for (const button of [prevBtn, nextBtn]) {
    button.addEventListener("click", () => {
      if (!button.disabled) void pick(button.dataset.target || "");
    });
  }

  paint();
  void loadCommits();
  return { root, selected: () => selected };
}
