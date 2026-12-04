import { markdownPreviewBlocks, type MarkdownBlock, type MarkdownOptions } from "./markdown.js";
import { renderMermaid } from "./mermaid.js";

interface Host {
  begin(): boolean;
  leave(dirty: boolean): void;
  empty: string;
}

/** The document is always Markdown. Only the focused block is a textarea; rendering never writes the file. */
export function mountLiveEditor(paper: HTMLElement, original: string, opts: MarkdownOptions, host: Host) {
  let source = original;
  let blocks: MarkdownBlock[] = [];
  let editor: { index: number; area: HTMLTextAreaElement; initial: string } | null = null;
  const eol = original.match(/\r\n?|\n/)?.[0] ?? "\n";

  function value(): string {
    if (!editor || editor.area.value === editor.initial) return source;
    const b = blocks[editor.index];
    return source.slice(0, b.start) + editor.area.value.replace(/\n/g, eol) + source.slice(b.end);
  }

  function render(active = -1, delta = 0): void {
    const reusable = new Map<number, { el: HTMLElement; html: string }>();
    blocks.forEach((b, i) => {
      if (i !== active) reusable.set(b.start + (i > active ? delta : 0), { el: paper.children[i] as HTMLElement, html: b.html });
    });
    blocks = markdownPreviewBlocks(source, opts);
    // Keep neighboring elements alive: a blur can happen between pointer-down and click on the next block.
    const nodes = blocks.map((b, i) => {
      const old = reusable.get(b.start);
      const el = old && old.html === b.html ? old.el : document.createElement("div");
      if (!el.parentElement) {
        el.className = "aw-block";
        el.tabIndex = 0;
        el.title = "Click or press Enter to edit this block";
        if (b.html) el.innerHTML = b.html;
        else el.textContent = host.empty;
      }
      el.dataset.block = String(i);
      return el;
    });
    const keep = new Set(nodes);
    for (const el of [...paper.children]) if (!keep.has(el as HTMLElement)) el.remove();
    nodes.forEach((el, i) => { if (paper.children[i] !== el) paper.insertBefore(el, paper.children[i] ?? null); });
    void renderMermaid(paper, true);
  }

  function finish(focus = false): void {
    if (!editor) return;
    const { index } = editor;
    const at = blocks[index].start;
    const before = source.length;
    source = value();
    editor = null;
    render(index, source.length - before);
    if (focus) {
      const i = blocks.findIndex(b => b.end >= at);
      (paper.children[i < 0 ? blocks.length - 1 : i] as HTMLElement).focus({ preventScroll: true });
    }
    host.leave(source !== original);
  }

  function activate(i: number, atEnd = false): void {
    if (editor?.index === i || !blocks[i]) return;
    const wanted = paper.children[i] as HTMLElement;
    if (editor) finish();
    if (!wanted.isConnected || !host.begin()) return;
    i = Number(wanted.dataset.block);
    const block = blocks[i];
    const el = paper.children[i] as HTMLElement;
    if (!block || !el) return;
    if (atEnd && i === blocks.length - 1) block.end = source.length;
    const area = document.createElement("textarea");
    area.className = "ask-q aw-block-source";
    area.setAttribute("aria-label", `Markdown source for block ${i + 1}`);
    area.spellcheck = true;
    area.value = source.slice(block.start, block.end);
    const min = Math.min(el.offsetHeight, 180);
    const fit = () => {
      area.style.height = "auto";
      area.style.height = `${Math.max(min, area.scrollHeight + 2)}px`;
    };
    editor = { index: i, area, initial: area.value };
    el.replaceChildren(area);
    el.tabIndex = -1;
    area.addEventListener("input", fit);
    area.addEventListener("blur", () => { if (area.isConnected && editor?.area === area) finish(); });
    fit();
    area.focus({ preventScroll: true });
    const at = atEnd ? area.value.length : 0;
    area.setSelectionRange(at, at);
  }

  paper.addEventListener("click", e => {
    const target = e.target as Element;
    if (target.closest("a, button, textarea, input, video, audio, summary, .mermaid, .md-media") || !getSelection()?.isCollapsed) return;
    const row = target.closest<HTMLElement>(".aw-block");
    if (row) activate(Number(row.dataset.block));
  });
  paper.addEventListener("keydown", e => {
    const row = e.target as HTMLElement;
    if (e.key === "Enter" && row.matches(".aw-block")) {
      e.preventDefault();
      activate(Number(row.dataset.block));
    }
  });
  render();
  return { value, finish, editEnd: () => activate(blocks.length - 1, true) };
}
