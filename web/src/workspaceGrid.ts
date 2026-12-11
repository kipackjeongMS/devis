// Puts the Workspace's panels on screen as the layout says (workspaceLayout.ts), and lets the
// user rearrange them.
//   Columns     — side by side; the panels in a column share its height and scroll on their own.
//                 Drag a panel by its title bar to another place or column, or a whole column by
//                 the grip on top of it. Drag a panel to the gap between two columns (or a column
//                 edge) and a ghosted new column opens there; drop to create it (four at most).
//                 Drag the gap between two panels or two columns to resize
//                 them; double-click it to even them out again. Alt+arrows on a panel's header
//                 (or a column's grip) move it, and the header's right-click menu has the same moves.
//   Tabs        — drop a section on another's title bar and the two share its place as tabs. Drag
//                 a tab along the strip to reorder it, or away to make it a panel of its own again.
//   Edit layout — the titlebar button. The column grips stay in view, a strip on the right takes a
//                 panel to a new column (four at most), and Done (or Esc) drops columns left empty.
//   Flat        — a window too narrow for the columns: Devis alone, and the sections in one list
//                 in the Overview sheet, ordered on their own.
// The panels are jarvis.ts's. They're moved, never re-rendered, so what's in them stays put.
import { el } from "./dom.js";
import { icon } from "./icons.js";
import { closeContextMenu, menuPoint, openContextMenu, type ContextMenuEntry } from "./contextMenu.js";
import { toast } from "./toast.js";
import {
  MAX_COLUMNS,
  MIN,
  PANEL_NAME,
  addColumn,
  cloneLayout,
  columnMin,
  columnMinHeight,
  defaultLayout,
  findPanel,
  flatOrder,
  isDefault,
  isPanelId,
  isSection,
  minWidth,
  moveColumn,
  movePanel,
  movePanelToNewColumn,
  pruneEmpty,
  readLayout,
  saveLayout,
  showTab,
  slotIds,
  slotOf,
  tabInto,
  type Column,
  type Layout,
  type PanelId,
  type PanelSlot,
  type Section,
} from "./workspaceLayout.js";

export interface GridHost {
  root: HTMLElement;
  /** The Overview sheet, and the list in it that holds the sections on a narrow window. */
  rail: HTMLElement;
  railScroll: HTMLElement;
  /** The status line, under the sections. */
  footer: HTMLElement;
  /** The drawer's layer: it covers Devis's column. */
  layer: HTMLElement;
  /** Where moves are announced. */
  live: HTMLElement;
  editButton: HTMLButtonElement | null;
  /** A window this narrow is always flat. */
  sheetQuery: MediaQueryList;
  folded: (id: PanelId) => boolean;
  /** Open a folded section: a tab picked, or dropped into a group, shows its content. */
  unfold: (id: PanelId) => void;
  /** The columns gave way to the flat list, or came back. */
  onFlatChange: (flat: boolean) => void;
}

/** How far the pointer goes on a title bar or grip before it's a drag rather than a click. */
const DRAG_PX = 4;
/** How far inside a title bar's top and bottom edges the pointer must be to drop a panel there as a tab. */
const TAB_INSET = 6;
/** One arrow key on a gap between panels or columns. */
const KEY_STEP = 24;
/** How near a column edge or the gap between two columns the pointer must be to offer a new column there. */
const NEW_COL_ZONE = 28;
/** The width of the ghosted new column. */
const NEW_COL_W = 132;

let host: GridHost;
let layout: Layout = defaultLayout();
let flat = false;
let editing = false;
let cols: HTMLElement;
let editbar: HTMLElement;
let addcol: HTMLButtonElement;
const colPool: HTMLElement[] = [];
/** Each column's grip strip. It belongs to the column's element, so it goes where the column goes. */
const bars = new WeakMap<HTMLElement, HTMLElement>();
const slotPool: HTMLElement[] = [];
const vsashPool: HTMLElement[] = [];
const hsashPool: HTMLElement[] = [];
/** The tab strips, one per tab group, each in the header of the tab that shows. */
const stripPool: HTMLElement[] = [];
/** One tab per section, moved into whichever strip its group has. */
const tabBtns = new Map<Section, HTMLButtonElement>();
/** When a drag last ended: the click that follows it isn't a click on what was dragged. */
let dragEndedAt = 0;

/** Every panel, placed or not: one the layout leaves out (Needs you, with what needs you in Devis's chat) is out of the page. */
const panels = new Map<PanelId, HTMLElement>();
const panelEl = (id: PanelId): HTMLElement => panels.get(id) ?? host.root.querySelector<HTMLElement>(`[data-panel="${id}"]`)!;
const isOpen = (id: PanelId): boolean => id === "devis" || !host.folded(id);
const panelMin = (id: PanelId): number => (id === "devis" ? MIN.devis : MIN.panel);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** What a slot is called: its panel, or its tabs' names. */
const slotName = (p: PanelSlot): string => slotIds(p).map((id) => PANEL_NAME[id]).join(" + ");

export const isFlat = (): boolean => flat;
export const isEditing = (): boolean => editing;

export function initGrid(h: GridHost): void {
  host = h;
  for (const p of host.root.querySelectorAll<HTMLElement>("[data-panel]")) panels.set(p.dataset.panel as PanelId, p);
  layout = readLayout();
  editbar = el(`<div class="jv-editbar" role="toolbar" aria-label="Edit layout" hidden>
      ${icon("layout")}<b>Editing layout</b>
      <span class="muted">${icon("grip")}Drag panels by their titles, onto another's title for tabs</span>
      <span class="muted">· Columns by their grips</span>
      <span class="muted">· Drag the gaps to resize</span>
      <span class="muted">· Alt + arrows</span>
      <span class="jv-editbar-sp"></span>
      <button type="button" class="btn sm ghost" data-act="layout-reset">${icon("reset")}<span>Reset</span></button>
      <button type="button" class="btn sm accent" data-act="layout-done">Done</button>
    </div>`);
  cols = el('<div class="jv-cols"></div>');
  addcol = el<HTMLButtonElement>(
    `<button type="button" class="jv-addcol" data-act="layout-addcol" title="Add a column, or drop a panel here" hidden>${icon("add")}<span>New column</span></button>`
  );
  host.root.prepend(editbar, cols);

  host.root.addEventListener("pointerdown", onPointerDown);
  host.root.addEventListener("click", onClick);
  host.root.addEventListener("contextmenu", onContextMenu);
  host.root.addEventListener("keydown", onTabKey);
  // A tab shows what its section's title does; the section keeps that up to date.
  for (const [id, box] of panels) {
    if (id === "devis") continue;
    const watch = new MutationObserver(() => paintTab(id));
    const title = box.querySelector(".rs-t");
    if (title) watch.observe(title, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
    watch.observe(box, { attributes: true, attributeFilter: ["class"] });
  }
  cols.addEventListener("pointerdown", onSashDown);
  cols.addEventListener("dblclick", onSashReset);
  cols.addEventListener("keydown", onSashKey);
  cols.addEventListener("keydown", onColKey);
  host.editButton?.addEventListener("click", () => setEditing(!editing));
  host.sheetQuery.addEventListener("change", () => refresh());
  new ResizeObserver(() => refresh()).observe(host.root);
  place();
}

// ---- placing ------------------------------------------------------------------------

function computeFlat(): boolean {
  if (host.sheetQuery.matches) return true;
  const width = host.root.clientWidth;
  return width ? width < minWidth(layout) : flat;
}

/** The window changed size: switch between the columns and the flat list when it must. */
function refresh(): void {
  if (computeFlat() !== flat) place();
}

/** A section folded or unfolded: the gaps around it may stop (or start) resizing. */
export function afterFold(): void {
  if (!flat) paintSashes();
}

/** The status line goes under the rightmost column that holds a section. */
function footerColumn(l: Layout): number {
  for (let i = l.columns.length - 1; i >= 0; i--) if (l.columns[i]!.panels.some((p) => isSection(p.id))) return i;
  return l.columns.length - 1;
}

type MovableParent = HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };

/** Move `node` before `ref` in `parent`, keeping its focus and state where the browser can. */
function put(parent: HTMLElement, node: HTMLElement, ref: Element | null): void {
  const p = parent as MovableParent;
  if (typeof p.moveBefore === "function" && node.isConnected && parent.isConnected) {
    try {
      p.moveBefore(node, ref);
      return;
    } catch {
      /* not movable this way: insert it */
    }
  }
  parent.insertBefore(node, ref);
}

/** Put `want` first in `parent`, in order, moving only what's out of place. */
function order(parent: HTMLElement, want: HTMLElement[]): void {
  let prev: Element | null = null;
  for (const node of want) {
    const at: Element | null = prev ? prev.nextElementSibling : parent.firstElementChild;
    if (at !== node) put(parent, node, at);
    prev = node;
  }
}

/** Drop what `parent` holds beyond `want` (old gaps, slots and columns). */
function prune(parent: HTMLElement, want: HTMLElement[]): void {
  const keep = new Set<Element>(want);
  for (const child of [...parent.children]) if (!keep.has(child)) child.remove();
}

/** Focus and scroll positions, so a move doesn't lose the user's place. */
function keepView(): () => void {
  const active = document.activeElement instanceof HTMLElement && host.root.contains(document.activeElement) ? document.activeElement : null;
  const scrolled = [...host.root.querySelectorAll<HTMLElement>(".rs-b, .chat-log, .jv-rscroll, .jv-dbody")]
    .filter((e) => e.scrollTop > 0)
    .map((e) => [e, e.scrollTop] as const);
  return () => {
    for (const [e, top] of scrolled) if (e.scrollTop !== top) e.scrollTop = top;
    if (active?.isConnected && document.activeElement !== active) active.focus({ preventScroll: true });
  };
}

function vsash(i: number): HTMLElement {
  const sash = (vsashPool[i] ??= el(
    '<div class="jv-vsash" role="separator" aria-orientation="vertical" tabindex="0" title="Drag to resize · double-click to even out"></div>'
  ));
  sash.dataset.sash = String(i);
  sash.setAttribute("aria-label", `Resize columns ${i + 1} and ${i + 2}`);
  return sash;
}

function hsash(n: number, col: number, row: number): HTMLElement {
  const sash = (hsashPool[n] ??= el(
    '<div class="jv-hsash" role="separator" aria-orientation="horizontal" tabindex="0" title="Drag to resize · double-click to even out"></div>'
  ));
  sash.dataset.col = String(col);
  sash.dataset.row = String(row);
  return sash;
}

/** What a column is called: by Devis when it's there, else by its first panel. */
function columnName(c: Column, i: number): string {
  if (c.panels.some((p) => p.id === "devis")) return "Devis's column";
  const [first, ...rest] = c.panels;
  if (!first) return `column ${i + 1}`;
  return `the column with ${slotName(first)}${rest.length ? ` and ${rest.length} more` : ""}`;
}

/** The strip on top of column `col`, with the grip that moves the whole column. */
function colbar(col: HTMLElement, i: number, c: Column): HTMLElement {
  let bar = bars.get(col);
  if (!bar) {
    bar = el(
      `<div class="jv-colbar"><button type="button" class="jv-colgrip" data-act="col-move" aria-haspopup="menu" title="Drag to move this column · Alt+arrows">${icon("grip")}</button></div>`
    );
    bars.set(col, bar);
  }
  const grip = bar.firstElementChild as HTMLButtonElement;
  grip.dataset.col = String(i);
  grip.hidden = layout.columns.length < 2;
  grip.setAttribute("aria-label", `Move ${columnName(c, i)}`);
  return bar;
}

/**
 * Lay the panels out as `layout` says, or flat when the window is too narrow for it.
 * Columns, gaps and slots come from pools; the panels move into place.
 */
export function place(): void {
  if (!host) return;
  const nextFlat = computeFlat();
  if (nextFlat !== flat) {
    flat = nextFlat;
    if (flat && editing) applyEditing(false);
    host.root.classList.toggle("flat", flat);
    if (host.editButton) host.editButton.hidden = flat;
    host.onFlatChange(flat);
  }
  const restore = keepView();
  const shown = flat ? [{ w: null, panels: [{ id: "devis" as PanelId }] }] : layout.columns;
  const measured = !flat && shown.every((c) => c.w !== null);
  cols.classList.toggle("measured", measured);

  const top: HTMLElement[] = [];
  shown.forEach((_, i) => {
    if (i) top.push(vsash(i - 1));
    top.push((colPool[i] ??= el('<div class="jv-col"></div>')));
  });
  if (!flat) top.push(addcol);
  order(cols, top);

  const footCol = flat ? -1 : footerColumn(layout);
  const inCols: Array<[HTMLElement, HTMLElement[]]> = [];
  let n = 0;
  shown.forEach((c, i) => {
    const col = colPool[i]!;
    col.dataset.col = String(i);
    if (measured) col.style.setProperty("--w", String(c.w));
    else col.style.removeProperty("--w");
    const devis = c.panels.some((p) => p.id === "devis");
    col.classList.toggle("has-devis", devis);
    col.classList.toggle("sized", c.panels.some((p) => p.g !== undefined));
    const kids: HTMLElement[] = flat ? [] : [colbar(col, i, c)];
    c.panels.forEach((p, j) => {
      if (j) kids.push(hsash(n++, i, j));
      // A tab group: the tab that shows, then the others, out of view until picked.
      for (const id of [p.id, ...slotIds(p).filter((t) => t !== p.id)]) {
        const pe = panelEl(id);
        if (p.g === undefined) pe.style.removeProperty("--g");
        else pe.style.setProperty("--g", String(p.g));
        kids.push(pe);
      }
    });
    if (!c.panels.length) kids.push((slotPool[i] ??= el('<div class="jv-slot">Drag a panel here</div>')));
    if (devis) kids.push(host.layer);
    if (i === footCol) kids.push(host.footer);
    order(col, kids);
    inCols.push([col, kids]);
  });
  const sheet = flat ? flatOrder(layout).map(panelEl) : [];
  order(host.railScroll, sheet);
  if (flat && host.footer.parentElement !== host.rail) host.rail.append(host.footer);

  // Everything is where it goes; what's left over is old gaps, slots and columns.
  prune(cols, top);
  for (const [col, kids] of inCols) prune(col, kids);
  prune(host.railScroll, sheet);
  paintGroups();

  addcol.hidden = !(editing && layout.columns.length < MAX_COLUMNS);
  paintSashes();
  restore();
}

/** A section's tab, made the first time it joins a group. */
function tabBtn(id: Section): HTMLButtonElement {
  let b = tabBtns.get(id);
  if (!b) {
    b = el<HTMLButtonElement>(
      `<button type="button" class="pn-tab" role="tab" data-act="pn-tab" data-tab="${id}" aria-controls="rs-b-${id}" title="Drag along the tabs, or away to make it a panel again"><span class="pn-tab-name"></span><span class="pn-tab-n"></span><span class="pn-tab-new" hidden></span></button>`
    );
    b.querySelector(".pn-tab-name")!.textContent = PANEL_NAME[id];
    tabBtns.set(id, b);
    paintTab(id);
  }
  return b;
}

/** A tab says what its section's title does: the count, the "new" pill, whether something needs you. */
function paintTab(id: Section): void {
  const b = tabBtns.get(id);
  if (!b) return;
  const box = panelEl(id);
  const count = box.querySelector(".rs-n")?.textContent ?? "";
  const pill = box.querySelector<HTMLElement>(".rs-new");
  const fresh = pill && !pill.hidden ? (pill.textContent ?? "") : "";
  const n = b.querySelector<HTMLElement>(".pn-tab-n")!;
  const nw = b.querySelector<HTMLElement>(".pn-tab-new")!;
  if (n.textContent !== count) n.textContent = count;
  if (nw.textContent !== fresh) nw.textContent = fresh;
  if (nw.hidden !== !fresh) nw.hidden = !fresh;
  b.classList.toggle("has-needs", box.classList.contains("has-needs"));
}

/**
 * Each tab group's strip goes in the header of the tab that shows, after its fold toggle; the
 * other tabs' panels stay out of view. The flat list has no groups: every section shows.
 */
function paintGroups(): void {
  const groups = flat ? [] : layout.columns.flatMap((c) => c.panels.filter((p) => p.tabs));
  const off = new Set<PanelId>();
  const lead = new Set<PanelId>();
  groups.forEach((g, k) => {
    lead.add(g.id);
    const strip = (stripPool[k] ??= el('<div class="pn-tabs" role="tablist"></div>'));
    const label = `${g.tabs!.map((id) => PANEL_NAME[id]).join(", ")} tabs`;
    if (strip.getAttribute("aria-label") !== label) strip.setAttribute("aria-label", label);
    const tabs = g.tabs!.map((id) => {
      const on = id === g.id;
      if (!on) off.add(id);
      const b = tabBtn(id);
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle("on", on);
      return b;
    });
    order(strip, tabs);
    prune(strip, tabs);
    const head = panelEl(g.id).querySelector<HTMLElement>(".rs-h");
    const title = head?.querySelector<HTMLElement>(".rs-t");
    if (head && title && title.nextElementSibling !== strip) put(head, strip, title.nextElementSibling);
  });
  for (const strip of stripPool.slice(groups.length)) strip.remove();
  for (const [id, box] of panels) {
    if (id === "devis") continue;
    box.classList.toggle("pn-off", off.has(id));
    box.classList.toggle("pn-in-tabs", lead.has(id));
  }
  // Devis's title opens its Move menu with columns; in the flat list there's nothing to move it to.
  for (const b of host.root.querySelectorAll<HTMLElement>('.pn-devis [data-act="pn-move"]')) b.tabIndex = flat ? -1 : 0;
}

/** Gaps with no open panel on one side have nothing to resize. */
function paintSashes(): void {
  layout.columns.forEach((c, ci) => {
    c.panels.forEach((p, row) => {
      if (!row) return;
      const sash = cols.querySelector<HTMLElement>(`.jv-hsash[data-col="${ci}"][data-row="${row}"]`);
      if (!sash) return;
      const above = c.panels.slice(0, row).reverse().find((s) => isOpen(s.id));
      const below = c.panels.slice(row).find((s) => isOpen(s.id));
      const inert = !above || !below;
      sash.classList.toggle("inert", inert);
      sash.tabIndex = inert ? -1 : 0;
      sash.setAttribute("aria-label", `Resize ${slotName(c.panels[row - 1]!)} and ${slotName(p)}`);
    });
  });
}

/** Paint the widths and heights in `layout` without moving anything (a resize in progress). */
function paintSizes(): void {
  const measured = layout.columns.every((c) => c.w !== null);
  cols.classList.toggle("measured", measured);
  layout.columns.forEach((c, i) => {
    const col = colPool[i];
    if (!col) return;
    if (measured) col.style.setProperty("--w", String(c.w));
    else col.style.removeProperty("--w");
    col.classList.toggle("sized", c.panels.some((p) => p.g !== undefined));
    for (const p of c.panels) {
      for (const id of slotIds(p)) {
        const pe = panelEl(id);
        if (p.g === undefined) pe.style.removeProperty("--g");
        else pe.style.setProperty("--g", String(p.g));
      }
    }
  });
}

// ---- moving -------------------------------------------------------------------------

function announce(text: string): void {
  host.live.textContent = "";
  host.live.textContent = text;
}

function announceMove(id: PanelId): void {
  if (flat && isSection(id)) {
    const list = flatOrder(layout);
    return announce(`${PANEL_NAME[id]} moved to ${list.indexOf(id) + 1} of ${list.length}.`);
  }
  const at = findPanel(layout, id);
  if (!at) return;
  const n = layout.columns[at.col]!.panels.length;
  announce(`${slotName(layout.columns[at.col]!.panels[at.row]!)} moved to column ${at.col + 1}, position ${at.row + 1} of ${n}.`);
}

function refuse(id: PanelId): void {
  const text = `No room for ${PANEL_NAME[id]} there.`;
  toast(text, "err");
  announce(text);
}

/** The space the columns get for their panels, under the grip strips and over the bottom padding. */
const columnsHeight = (): number => cols.clientHeight - MIN.pad - MIN.bar;

/**
 * Whether `next` fits the window: every column at its narrowest side by side, and, when a
 * panel joins another column, that column's panels at their least height.
 */
function fits(next: Layout, id: PanelId, crossing: boolean): boolean {
  if (minWidth(next) > host.root.clientWidth) return false;
  if (!crossing) return true;
  const at = findPanel(next, id);
  if (!at) return false;
  const foot = footerColumn(next) === at.col ? host.footer.offsetHeight : 0;
  return columnMinHeight(next.columns[at.col]!, host.folded) + foot <= columnsHeight();
}

function commit(next: Layout, id?: PanelId): void {
  layout = next;
  saveLayout(layout);
  place();
  if (id) announceMove(id);
}

/**
 * Move a panel to column `col`, `row`th from the top, if there's room for it. A panel in a tab
 * group takes the group along, unless `alone`: then it leaves the group.
 */
function tryMove(id: PanelId, col: number, row: number, alone = false): boolean {
  const from = findPanel(layout, id);
  if (!from) return false;
  let next = movePanel(layout, id, col, row, alone);
  if (!editing) next = pruneEmpty(next);
  if (!fits(next, id, alone || col !== from.col)) {
    refuse(id);
    return false;
  }
  commit(next, id);
  return true;
}

/** Put a tab drop in place: the tab shows, open, and its new place is announced. */
function commitTab(next: Layout, id: PanelId): void {
  host.unfold(id);
  commit(next);
  const tabs = slotOf(layout, id)?.tabs;
  if (!tabs) return;
  const others = tabs.filter((t) => t !== id).map((t) => PANEL_NAME[t]);
  announce(`${PANEL_NAME[id]} is tab ${tabs.indexOf(id as Section) + 1} of ${tabs.length}, with ${others.join(", ")}.`);
}

/** Make section `id` a tab of the slot that holds `target`, if there's room. */
function tryTab(id: PanelId, target: PanelId): boolean {
  let next = tabInto(layout, id, target);
  if (!editing) next = pruneEmpty(next);
  if (!fits(next, id, true)) {
    refuse(id);
    return false;
  }
  commitTab(next, id);
  return true;
}

/** Show tab `id` in its group, open; `focus` takes the keyboard to it. */
function pickTab(id: PanelId, focus: boolean): void {
  const slot = slotOf(layout, id);
  if (!slot?.tabs) return;
  host.unfold(id);
  if (slot.id !== id) commit(showTab(layout, id));
  if (focus) tabBtns.get(id as Section)?.focus({ preventScroll: true });
}

/** Bring a section to the front of its tab group, so something in it can be shown. */
export function revealPanel(id: PanelId): void {
  if (!host || flat) return;
  const slot = slotOf(layout, id);
  if (slot?.tabs && slot.id !== id) commit(showTab(layout, id));
}

/** Move a section in the flat list so it ends up `to`th from the top. */
function moveFlat(id: Section, to: number): void {
  const list = flatOrder(layout);
  const rest = list.filter((s) => s !== id);
  const at = clamp(to, 0, rest.length);
  if (at === list.indexOf(id)) return;
  rest.splice(at, 0, id);
  commit({ ...cloneLayout(layout), flat: rest }, id);
  panelEl(id).scrollIntoView({ block: "nearest" });
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Move column `from` so it's `to`th from the left, its panels and width with it. Its element
 * goes too (the pools shuffle the same way), so nothing in it is re-placed and its grip keeps focus.
 */
function shiftColumn(from: number, to: number): boolean {
  const count = layout.columns.length;
  const at = clamp(to, 0, count - 1);
  if (from === at || from < 0 || from >= count) return false;
  const name = columnName(layout.columns[from]!, from);
  const next = moveColumn(layout, from, at);
  const foot = footerColumn(next);
  if (foot !== footerColumn(layout) && columnMinHeight(next.columns[foot]!, host.folded) + host.footer.offsetHeight > columnsHeight()) {
    const text = "No room for the status line under that column.";
    toast(text, "err");
    announce(text);
    return false;
  }
  const [col] = colPool.splice(from, 1);
  colPool.splice(at, 0, col!);
  commit(next);
  announce(`${capital(name)} moved to position ${at + 1} of ${count}.`);
  return true;
}

/** Alt+Left and Alt+Right on a column's grip. */
function onColKey(e: KeyboardEvent): void {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
  const grip = (e.target as HTMLElement).closest<HTMLElement>(".jv-colgrip");
  if (!grip || flat) return;
  e.preventDefault();
  const i = Number(grip.dataset.col);
  shiftColumn(i, i + (e.key === "ArrowLeft" ? -1 : 1));
}

/** A column grip's menu: the moves a drag makes. */
function columnMenu(i: number, x: number, y: number, anchor: HTMLElement): void {
  const count = layout.columns.length;
  const c = layout.columns[i];
  if (!c || flat) return;
  const entries: ContextMenuEntry[] = [];
  if (i > 0) entries.push({ label: "Move left", icon: "left", run: () => void shiftColumn(i, i - 1) });
  if (i < count - 1) entries.push({ label: "Move right", icon: "right", run: () => void shiftColumn(i, i + 1) });
  if (i > 1) entries.push({ label: "Move to the far left", run: () => void shiftColumn(i, 0) });
  if (i < count - 2) entries.push({ label: "Move to the far right", run: () => void shiftColumn(i, count - 1) });
  if (!editing) entries.push({ label: "Edit layout", icon: "layout", run: () => setEditing(true) });
  if (!isDefault(layout)) entries.push({ label: "Reset layout", icon: "reset", run: resetLayout });
  openContextMenu(x, y, `Move ${columnName(c, i)}`, entries, () => anchor.isConnected && anchor.focus({ preventScroll: true }));
}

/**
 * Alt+arrows on a panel's header: up and down within its column (or the flat list), left and
 * right to the next column, at the same height. True when the key was the grid's.
 */
export function keyMove(id: PanelId, key: string): boolean {
  if (flat) {
    if (!isSection(id) || (key !== "ArrowUp" && key !== "ArrowDown")) return false;
    moveFlat(id, flatOrder(layout).indexOf(id) + (key === "ArrowUp" ? -1 : 1));
    return true;
  }
  const at = findPanel(layout, id);
  if (!at) return false;
  const count = layout.columns.length;
  const len = layout.columns[at.col]!.panels.length;
  switch (key) {
    case "ArrowUp":
      if (at.row > 0) tryMove(id, at.col, at.row - 1);
      return true;
    case "ArrowDown":
      if (at.row < len - 1) tryMove(id, at.col, at.row + 1);
      return true;
    case "ArrowLeft":
    case "ArrowRight": {
      const to = at.col + (key === "ArrowLeft" ? -1 : 1);
      if (to >= 0 && to < count) tryMove(id, to, Math.min(at.row, layout.columns[to]!.panels.length));
      return true;
    }
  }
  return false;
}

/** The header's menu: the moves a drag makes, for the keyboard, touch and anyone who'd rather not drag. */
export function panelMenu(id: PanelId, x: number, y: number, anchor: HTMLElement): void {
  const entries: ContextMenuEntry[] = [];
  let title = `Move ${PANEL_NAME[id]}`;
  if (flat) {
    if (!isSection(id)) return;
    const list = flatOrder(layout);
    const at = list.indexOf(id);
    const last = list.length - 1;
    if (at > 0) entries.push({ label: "Move up", icon: "up", run: () => moveFlat(id, at - 1) });
    if (at < last) entries.push({ label: "Move down", icon: "down", run: () => moveFlat(id, at + 1) });
    if (at > 1) entries.push({ label: "Move to the top", run: () => moveFlat(id, 0) });
    if (at < last - 1) entries.push({ label: "Move to the bottom", run: () => moveFlat(id, last) });
    if (layout.flat) {
      entries.push({
        label: "Reset the order",
        icon: "reset",
        run: () => {
          const next = cloneLayout(layout);
          delete next.flat;
          commit(next, id);
        },
      });
    }
  } else {
    const at = findPanel(layout, id);
    if (!at) return;
    const own = layout.columns[at.col]!.panels[at.row]!;
    title = `Move ${slotName(own)}`;
    const len = layout.columns[at.col]!.panels.length;
    if (at.row > 0) entries.push({ label: "Move up", icon: "up", run: () => void tryMove(id, at.col, at.row - 1) });
    if (at.row < len - 1) entries.push({ label: "Move down", icon: "down", run: () => void tryMove(id, at.col, at.row + 1) });
    layout.columns.forEach((c, i) => {
      if (i !== at.col) entries.push({ label: `Move to column ${i + 1}`, icon: "col", run: () => void tryMove(id, i, c.panels.length) });
    });
    if (editing && layout.columns.length < MAX_COLUMNS && len > 1) {
      entries.push({ label: "Move to a new column", icon: "add", run: () => void tryMove(id, layout.columns.length, 0) });
    }
    // Tabs: out of its group, under it; or into another panel's place.
    const tabbing: ContextMenuEntry[] = [];
    if (own.tabs) tabbing.push({ label: `Take ${PANEL_NAME[id]} out of the tabs`, run: () => void tryMove(id, at.col, at.row + 1, true) });
    if (isSection(id)) {
      for (const p of layout.columns.flatMap((c) => c.panels)) {
        if (p !== own && p.id !== "devis") tabbing.push({ label: `Add ${PANEL_NAME[id]} as a tab of ${slotName(p)}`, run: () => void tryTab(id, p.id) });
      }
    }
    if (tabbing.length) tabbing[0]!.sepBefore = entries.length > 0;
    entries.push(...tabbing);
    if (!editing) entries.push({ label: "Edit layout", icon: "layout", sepBefore: tabbing.length > 0, run: () => setEditing(true) });
    if (!isDefault(layout)) entries.push({ label: "Reset layout", icon: "reset", run: resetLayout });
  }
  openContextMenu(x, y, title, entries, () => anchor.isConnected && anchor.focus({ preventScroll: true }));
}

export function resetLayout(): void {
  commit(defaultLayout());
  announce("Layout reset.");
}

/** The sections changed (Needs you came or went): read the layout again for them. */
export function relayout(): void {
  if (!host) return;
  layout = readLayout();
  place();
}

/** The Workspace closed: leave edit mode, keeping what was done. */
export function hideGrid(): void {
  if (host && editing) {
    applyEditing(false);
    place();
  }
}

// ---- edit mode ----------------------------------------------------------------------

function onEditKey(e: KeyboardEvent): void {
  if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
  const t = e.target as HTMLElement | null;
  const typing = (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) && !!t.value;
  if (typing || t?.isContentEditable || t?.closest(".ask-overlay, .ctx-menu")) return;
  e.preventDefault();
  setEditing(false);
}

function applyEditing(on: boolean): void {
  editing = on;
  host.root.classList.toggle("editing", on);
  editbar.hidden = !on;
  host.editButton?.setAttribute("aria-pressed", String(on));
  host.editButton?.classList.toggle("on", on);
  if (on) document.addEventListener("keydown", onEditKey);
  else {
    document.removeEventListener("keydown", onEditKey);
    layout = pruneEmpty(layout);
    saveLayout(layout);
  }
}

/** Edit layout: the column grips stay in view and the strip on the right makes new columns. */
export function setEditing(on: boolean): void {
  if (!host || on === editing || (on && flat)) return;
  applyEditing(on);
  place();
  if (on) editbar.querySelector<HTMLElement>('[data-act="layout-done"]')?.focus({ preventScroll: true });
  announce(on ? "Editing the layout. Drag panels by their titles, or onto another's title to make tabs. Escape or Done when finished." : "Layout saved.");
}

function addEmptyColumn(): void {
  const next = addColumn(layout);
  if (next.columns.length === layout.columns.length) return;
  if (minWidth(next) > host.root.clientWidth) {
    toast("No room for another column at this window size.", "err");
    return announce("No room for another column.");
  }
  commit(next);
  announce(`Column ${next.columns.length} added. Drag a panel into it.`);
}

// ---- pointer and keyboard -----------------------------------------------------------

function onClick(e: MouseEvent): void {
  const node = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
  switch (node?.dataset.act) {
    case "layout-done":
      return setEditing(false);
    case "layout-reset":
      return resetLayout();
    case "layout-addcol":
      return addEmptyColumn();
    case "pn-move": {
      const id = node.closest<HTMLElement>("[data-panel]")?.dataset.panel;
      if (flat || !isPanelId(id) || performance.now() - dragEndedAt < 400) return;
      const r = node.getBoundingClientRect();
      return panelMenu(id, r.left, r.bottom + 4, node);
    }
    case "pn-tab":
      if (performance.now() - dragEndedAt < 400) return;
      return pickTab(node.dataset.tab as Section, false);
    case "col-move": {
      if (flat || performance.now() - dragEndedAt < 400) return;
      const r = node.getBoundingClientRect();
      return columnMenu(Number(node.dataset.col), r.left, r.bottom + 4, node);
    }
  }
}

/** A right-click on a panel's header (or a tab) opens its Move menu; on a column's strip, the column's. */
function onContextMenu(e: MouseEvent): void {
  const t = e.target as HTMLElement;
  const bar = t.closest<HTMLElement>(".jv-colbar");
  if (bar) {
    const grip = bar.querySelector<HTMLElement>(".jv-colgrip");
    if (flat || !grip || grip.hidden) return;
    e.preventDefault();
    const { x, y } = menuPoint(e, grip);
    return columnMenu(Number(grip.dataset.col), x, y, grip);
  }
  const head = t.closest<HTMLElement>(".rs-h, .pn-devis > .chat > .chat-head");
  const box = head?.closest<HTMLElement>("[data-panel]");
  const tab = t.closest<HTMLElement>(".pn-tab");
  const id = tab?.dataset.tab ?? box?.dataset.panel;
  if (!head || !box || !isPanelId(id) || t.closest("input, textarea, select")) return;
  e.preventDefault();
  const anchor = tab ?? head.querySelector<HTMLElement>('.rs-t, [data-act="pn-move"]') ?? head;
  const { x, y } = menuPoint(e, anchor);
  panelMenu(id, x, y, anchor);
}

/**
 * What a panel is dragged by: a section's header, or Devis's chat head. Its fold toggle, tabs and
 * Devis's name drag too; its other buttons and fields don't.
 */
function dragHandle(t: HTMLElement): HTMLElement | null {
  const head = t.closest<HTMLElement>(".rs-h, .pn-devis > .chat > .chat-head");
  if (!head) return null;
  const control = t.closest("button, a, input, select, textarea, label, [contenteditable], [role=button]");
  if (control && head.contains(control) && !control.matches('.rs-t, .pn-tab, [data-act="pn-move"]')) return null;
  return head;
}

function onPointerDown(e: PointerEvent): void {
  const t = e.target as HTMLElement;
  const colGrip = t.closest<HTMLElement>(".jv-colgrip");
  if (colGrip) {
    if (!flat && e.button === 0) dragColumn(e, colGrip, Number(colGrip.dataset.col));
    return;
  }
  const handle = dragHandle(t);
  const box = handle?.closest<HTMLElement>("[data-panel]");
  const id = box?.dataset.panel;
  if (!handle || !box || !isPanelId(id) || e.button !== 0) return;
  const tab = t.closest<HTMLElement>(".pn-tab");
  const tabId = tab?.dataset.tab;
  if (flat) {
    if (isSection(id)) dragFlat(e, handle, box, id);
  } else if (tab && isSection(tabId)) dragColumns(e, tab, panelEl(tabId), tabId, true);
  else dragColumns(e, handle, box, id, false);
}

/** The click a drag ends with isn't one: it mustn't fold the section or pick the tab it ends on. */
function swallowClick(): void {
  const stop = (ev: MouseEvent): void => {
    ev.stopPropagation();
    ev.preventDefault();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, true), 0);
}

/**
 * Follow a press on a title bar or grip until it lets go; Esc cancels. Until the pointer moves a
 * few pixels it's a click, left to what was pressed; then it's a drag and `start` runs.
 */
function track(
  e: PointerEvent,
  handle: HTMLElement,
  hooks: { start: () => void; move: (x: number, y: number) => void; end: (commit: boolean) => void }
): void {
  const pointer = e.pointerId;
  const sx = e.clientX;
  const sy = e.clientY;
  let dragging = false;
  const move = (ev: PointerEvent): void => {
    if (ev.pointerId !== pointer) return;
    if (!dragging) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < DRAG_PX) return;
      dragging = true;
      try {
        handle.setPointerCapture(pointer);
      } catch {
        /* the pointer's already gone: pointerup ends it */
      }
      window.getSelection()?.removeAllRanges();
      closeContextMenu();
      hooks.start();
    }
    ev.preventDefault();
    hooks.move(ev.clientX, ev.clientY);
  };
  const finish = (commit: boolean): void => {
    document.removeEventListener("pointermove", move, true);
    document.removeEventListener("pointerup", up, true);
    document.removeEventListener("pointercancel", cancel, true);
    document.removeEventListener("keydown", onKey, true);
    if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
    if (!dragging) return;
    dragEndedAt = performance.now();
    hooks.end(commit);
  };
  const up = (ev: PointerEvent): void => {
    if (ev.pointerId !== pointer) return;
    if (dragging) swallowClick();
    finish(true);
  };
  const cancel = (ev: PointerEvent): void => {
    if (ev.pointerId === pointer) finish(false);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key !== "Escape" || !dragging) return;
    ev.preventDefault();
    ev.stopPropagation();
    finish(false);
    // The button's still down: its release isn't a click either.
    const release = (u: PointerEvent): void => {
      if (u.pointerId !== pointer) return;
      document.removeEventListener("pointerup", release, true);
      swallowClick();
    };
    document.addEventListener("pointerup", release, true);
  };
  document.addEventListener("pointermove", move, true);
  document.addEventListener("pointerup", up, true);
  document.addEventListener("pointercancel", cancel, true);
  document.addEventListener("keydown", onKey, true);
}

/** Left and Right (Home, End) along a tab strip show the next tab, as tabs do. */
function onTabKey(e: KeyboardEvent): void {
  const tab = (e.target as HTMLElement).closest<HTMLElement>(".pn-tab");
  if (!tab || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const id = tab.dataset.tab as Section;
  const tabs = slotOf(layout, id)?.tabs;
  if (!tabs) return;
  const i = tabs.indexOf(id);
  const n = tabs.length;
  const to =
    e.key === "ArrowLeft" ? (i + n - 1) % n : e.key === "ArrowRight" ? (i + 1) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
  if (to < 0) return;
  e.preventDefault();
  pickTab(tabs[to]!, true);
}

interface Target {
  next: Layout;
  ok: boolean;
  noop: boolean;
  /** Dropped on a title bar: it joins that panel's place as a tab. */
  tab?: boolean;
}

/**
 * Drag a panel (or a tab group, by its header) among the columns. A line shows where it lands
 * (amber where there's no room), and, while editing, the strip on the right takes it to a new
 * column. Over another section's title bar it joins that one as a tab instead. `tabOnly`: one tab
 * dragged by its tab, which moves along its strip or leaves the group.
 */
function dragColumns(e: PointerEvent, handle: HTMLElement, box: HTMLElement, id: PanelId, tabOnly: boolean): void {
  const start = slotOf(layout, id);
  if (!start) return;
  const out = tabOnly && !!start.tabs;
  const canTab = isSection(id) && !(start.tabs && !tabOnly);
  const name = start.tabs && !out ? slotName(start) : PANEL_NAME[id];
  const lifted = out ? handle : box;
  const liftClass = out ? "lifted" : "pn-lifted";
  let ghost: HTMLElement | null = null;
  let label: HTMLElement | null = null;
  let line: HTMLElement | null = null;
  let tabLine: HTMLElement | null = null;
  let newCol: HTMLElement | null = null;
  let target: Target | null = null;
  let hot: HTMLElement | null = null;
  let over: HTMLElement | null = null;
  const setHot = (node: HTMLElement | null): void => {
    if (hot === node) return;
    hot?.classList.remove("hot");
    hot = node;
    hot?.classList.add("hot");
  };
  const setOver = (node: HTMLElement | null): void => {
    if (over === node) return;
    over?.classList.remove("tab-drop", "no");
    over = node;
    over?.classList.add("tab-drop");
  };

  /** The title bar under the pointer that takes it as a tab, and where along that group's tabs. */
  const tabAim = (x: number, y: number, own: PanelSlot): { slot: PanelSlot; head: HTMLElement; at?: number } | null => {
    if (!canTab) return null;
    for (const p of layout.columns.flatMap((c) => c.panels)) {
      if (p.id === "devis" || (p === own && !out)) continue;
      const head = panelEl(p.id).querySelector<HTMLElement>(":scope > .rs-h");
      const r = head?.getBoundingClientRect();
      if (!head || !r || x < r.left || x > r.right || y < r.top + TAB_INSET || y > r.bottom - TAB_INSET) continue;
      if (!p.tabs) return { slot: p, head };
      const rects = p.tabs.filter((t) => t !== id).map((t) => tabBtn(t).getBoundingClientRect());
      const i = rects.findIndex((b) => x < b.left + b.width / 2);
      return { slot: p, head, at: i < 0 ? rects.length : i };
    }
    return null;
  };

  const aim = (x: number, y: number): void => {
    ghost!.style.transform = `translate(${x + 12}px, ${y - 14}px) rotate(-1.2deg)`;
    const own = slotOf(layout, id)!;
    const box2 = cols.getBoundingClientRect();
    const hit = tabAim(x, y, own);
    if (hit) {
      line!.hidden = true;
      newCol!.hidden = true;
      setHot(null);
      setOver(hit.head);
      const same = hit.slot === own;
      if (hit.slot.tabs) {
        const rects = hit.slot.tabs.filter((t) => t !== id).map((t) => tabBtn(t).getBoundingClientRect());
        const edge = hit.at! < rects.length ? rects[hit.at!]!.left - 2 : rects[rects.length - 1]!.right + 2;
        const hr = hit.head.getBoundingClientRect();
        tabLine!.style.left = `${edge - box2.left}px`;
        tabLine!.style.top = `${hr.top - box2.top}px`;
        tabLine!.style.height = `${hr.height}px`;
        tabLine!.hidden = false;
      } else tabLine!.hidden = true;
      const noop = same && hit.at === own.tabs!.indexOf(id as Section);
      let next = tabInto(layout, id, hit.slot.id, hit.at);
      if (!editing) next = pruneEmpty(next);
      const ok = noop || fits(next, id, true);
      hit.head.classList.toggle("no", !ok);
      tabLine!.classList.toggle("no", !ok);
      label!.textContent = same ? name : `${name} · tab with ${slotName(hit.slot)}`;
      target = { next, ok, noop, tab: true };
      return;
    }
    setOver(null);
    tabLine!.hidden = true;
    label!.textContent = name;
    const from = findPanel(layout, id)!;
    const count = layout.columns.length;
    let col = -1;
    if (!addcol.hidden) {
      const r = addcol.getBoundingClientRect();
      if (x >= r.left - MIN.sash && y >= r.top && y <= r.bottom) col = count;
    }
    const colEls = colPool.slice(0, count);
    let gap = -1;
    if (col < 0 && count < MAX_COLUMNS && colEls.length) {
      const box = cols.getBoundingClientRect();
      if (y >= box.top && y <= box.bottom) {
        const edges = [colEls[0]!.getBoundingClientRect().left];
        for (let i = 1; i < count; i++) edges.push((colEls[i - 1]!.getBoundingClientRect().right + colEls[i]!.getBoundingClientRect().left) / 2);
        edges.push(colEls[count - 1]!.getBoundingClientRect().right);
        let best = NEW_COL_ZONE + 1;
        edges.forEach((edge, i) => {
          const d = Math.abs(x - edge);
          if (d < best) [best, gap] = [d, i];
        });
        if (gap >= 0) col = count;
      }
    }
    if (col < 0) {
      let best = Infinity;
      colEls.forEach((c, i) => {
        const r = c.getBoundingClientRect();
        const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
        if (d < best) [best, col] = [d, i];
      });
    }
    const crossing = col !== from.col;
    let row = 0;
    if (col < count) {
      // A tab leaving its group lands beside it, so the group still counts among the places.
      const others = layout.columns[col]!.panels.filter((p) => out || p !== own).map((p) => panelEl(p.id).getBoundingClientRect());
      const i = others.findIndex((r) => y < r.top + r.height / 2);
      row = i < 0 ? others.length : i;
      const cr = colEls[col]!.getBoundingClientRect();
      if (others.length) {
        const gap = row < others.length ? others[row]!.top - MIN.sash / 2 : others[others.length - 1]!.bottom + MIN.sash / 2;
        line!.style.top = `${gap - box2.top}px`;
        line!.style.left = `${cr.left - box2.left}px`;
        line!.style.width = `${cr.width}px`;
        setHot(null);
      } else setHot(slotPool[col] ?? null);
      line!.hidden = !others.length || (!out && !crossing && row === from.row);
      newCol!.hidden = true;
    } else {
      if (gap >= 0) {
        const edge = gap === 0 ? colEls[0]!.getBoundingClientRect().left : gap === count ? colEls[count - 1]!.getBoundingClientRect().right : (colEls[gap - 1]!.getBoundingClientRect().right + colEls[gap]!.getBoundingClientRect().left) / 2;
        const top = colEls[0]!.getBoundingClientRect();
        const left = clamp(edge - box2.left - NEW_COL_W / 2, 0, Math.max(0, box2.width - NEW_COL_W));
        newCol!.style.left = `${left}px`;
        newCol!.style.top = `${top.top - box2.top}px`;
        newCol!.style.width = `${NEW_COL_W}px`;
        newCol!.style.height = `${top.height}px`;
        newCol!.hidden = false;
        setHot(null);
      } else {
        setHot(addcol);
        newCol!.hidden = true;
      }
      line!.hidden = true;
    }
    const single = layout.columns[from.col]!.panels.length === 1;
    const noop = out ? false : gap >= 0 ? single && (gap === from.col || gap === from.col + 1) : !crossing && row === from.row;
    let next = gap >= 0 ? movePanelToNewColumn(layout, id, gap, out) : movePanel(layout, id, col, row, out);
    if (!editing) next = pruneEmpty(next);
    const ok = noop || fits(next, id, crossing || out);
    line!.classList.toggle("no", !ok);
    newCol?.classList.toggle("no", !ok);
    hot?.classList.toggle("no", !ok);
    target = { next, ok, noop };
  };

  track(e, handle, {
    start: () => {
      lifted.classList.add(liftClass);
      host.root.classList.add("pn-sorting");
      ghost = el(`<div class="pn-ghost" aria-hidden="true">${icon("grip")}<span></span></div>`);
      label = ghost.querySelector("span");
      label!.textContent = name;
      document.body.append(ghost);
      line = el('<div class="jv-drop" aria-hidden="true" hidden></div>');
      tabLine = el('<div class="jv-drop v" aria-hidden="true" hidden></div>');
      newCol = el(`<div class="jv-newcol" aria-hidden="true" hidden>${icon("add")}<span>New column</span></div>`);
      cols.append(line, tabLine, newCol);
    },
    move: aim,
    end: (commit) => {
      ghost?.remove();
      line?.remove();
      tabLine?.remove();
      newCol?.remove();
      hot?.classList.remove("hot", "no");
      setOver(null);
      lifted.classList.remove(liftClass);
      host.root.classList.remove("pn-sorting");
      if (!commit || !target || target.noop) return;
      if (!target.ok) return refuse(id);
      if (target.tab) return commitTab(target.next, id);
      layout = target.next;
      saveLayout(layout);
      place();
      announceMove(id);
    },
  });
}

/** What the ghost says while a column is dragged: Devis, or its first panels. */
function columnLabel(c: Column): string {
  if (c.panels.some((p) => p.id === "devis")) return "Devis's column";
  if (!c.panels.length) return "Empty column";
  const names = c.panels.slice(0, 2).map(slotName);
  return names.join(", ") + (c.panels.length > 2 ? ` +${c.panels.length - 2}` : "");
}

/** Drag a whole column sideways. A line between the other columns shows where it lands. */
function dragColumn(e: PointerEvent, grip: HTMLElement, from: number): void {
  const colEl = colPool[from];
  const c = layout.columns[from];
  if (!colEl || !c || layout.columns.length < 2) return;
  let ghost: HTMLElement | null = null;
  let line: HTMLElement | null = null;
  let to = from;
  track(e, grip, {
    start: () => {
      colEl.classList.add("col-lifted");
      host.root.classList.add("pn-sorting");
      ghost = el(`<div class="pn-ghost" aria-hidden="true">${icon("col")}<span></span></div>`);
      ghost.querySelector("span")!.textContent = columnLabel(c);
      document.body.append(ghost);
      line = el('<div class="jv-drop v" aria-hidden="true" hidden></div>');
      cols.append(line);
    },
    move: (x, y) => {
      ghost!.style.transform = `translate(${x + 12}px, ${y - 14}px) rotate(-1.2deg)`;
      const others = colPool
        .slice(0, layout.columns.length)
        .filter((_, i) => i !== from)
        .map((node) => node.getBoundingClientRect());
      const i = others.findIndex((r) => x < r.left + r.width / 2);
      to = i < 0 ? others.length : i;
      const box = cols.getBoundingClientRect();
      const self = colEl.getBoundingClientRect();
      const gap = to < others.length ? others[to]!.left - MIN.sash / 2 : others[others.length - 1]!.right + MIN.sash / 2;
      line!.style.left = `${gap - box.left}px`;
      line!.style.top = `${self.top - box.top}px`;
      line!.style.height = `${self.height}px`;
      line!.hidden = to === from;
    },
    end: (commit) => {
      ghost?.remove();
      line?.remove();
      colEl.classList.remove("col-lifted");
      host.root.classList.remove("pn-sorting");
      if (commit && to !== from) shiftColumn(from, to);
    },
  });
}

/** Drag a section up or down the flat list. The list scrolls when the pointer nears its edge. */
function dragFlat(e: PointerEvent, grip: HTMLElement, box: HTMLElement, id: Section): void {
  const scroll = host.railScroll;
  let y = e.clientY;
  let to = -1;
  let frame = 0;
  let line: HTMLElement | null = null;
  const aim = (): void => {
    const others = [...scroll.querySelectorAll<HTMLElement>(":scope > .pn")].filter((b) => b !== box);
    const rects = others.map((b) => b.getBoundingClientRect());
    const i = rects.findIndex((r) => y < r.top + r.height / 2);
    to = i < 0 ? others.length : i;
    if (!rects.length) return;
    const gap = to < rects.length ? rects[to]!.top - MIN.sash / 2 : rects[rects.length - 1]!.bottom + MIN.sash / 2;
    line!.style.top = `${gap - scroll.getBoundingClientRect().top + scroll.scrollTop - 1}px`;
    line!.hidden = to === flatOrder(layout).indexOf(id);
  };
  const edgeScroll = (): void => {
    const r = scroll.getBoundingClientRect();
    const edge = 40;
    const over = y < r.top + edge ? y - (r.top + edge) : y > r.bottom - edge ? y - (r.bottom - edge) : 0;
    if (over) {
      scroll.scrollTop += clamp(over / 2, -18, 18);
      aim();
    }
    frame = requestAnimationFrame(edgeScroll);
  };
  track(e, grip, {
    start: () => {
      box.classList.add("pn-lifted");
      scroll.classList.add("pn-sorting");
      line = el('<div class="rs-drop" aria-hidden="true"></div>');
      scroll.appendChild(line);
      frame = requestAnimationFrame(edgeScroll);
    },
    move: (_x, py) => {
      y = py;
      aim();
    },
    end: (commit) => {
      cancelAnimationFrame(frame);
      line?.remove();
      box.classList.remove("pn-lifted");
      scroll.classList.remove("pn-sorting");
      if (commit && to >= 0) moveFlat(id, to);
    },
  });
}

// ---- resizing -----------------------------------------------------------------------

/** Start resizing the two columns either side of gap `i`; the result moves the gap by dx px. */
function beginWidth(i: number): (dx: number) => void {
  const count = layout.columns.length;
  const widths = colPool.slice(0, count).map((c) => c.getBoundingClientRect().width);
  const total = widths.reduce((s, w) => s + w, 0);
  const a = widths[i]!;
  const b = widths[i + 1]!;
  const minA = columnMin(layout.columns[i]!);
  const minB = columnMin(layout.columns[i + 1]!);
  return (dx) => {
    if (!(total > 0)) return;
    const na = clamp(a + dx, minA, Math.max(minA, a + b - minB));
    const next = [...widths];
    next[i] = na;
    next[i + 1] = a + b - na;
    layout.columns.forEach((c, k) => (c.w = next[k]! / total));
    paintSizes();
  };
}

/** Start resizing the open panels either side of a gap in a column; the result moves it by dy px. */
function beginHeight(ci: number, row: number): ((dy: number) => void) | null {
  const panels = layout.columns[ci]?.panels;
  if (!panels) return null;
  let ai = -1;
  for (let k = row - 1; k >= 0 && ai < 0; k--) if (isOpen(panels[k]!.id)) ai = k;
  const bi = panels.findIndex((p, k) => k >= row && isOpen(p.id));
  if (ai < 0 || bi < 0) return null;
  // The column's panels fit their content until now: keep each one's height as its share.
  const open = panels.filter((p) => isOpen(p.id));
  if (open.some((p) => p.g === undefined)) {
    const hs = open.map((p) => panelEl(p.id).getBoundingClientRect().height);
    const mean = hs.reduce((s, h) => s + h, 0) / hs.length;
    if (mean > 0) open.forEach((p, k) => (p.g = hs[k]! / mean));
  }
  const A = panels[ai]!;
  const B = panels[bi]!;
  const ha = panelEl(A.id).getBoundingClientRect().height;
  const hb = panelEl(B.id).getBoundingClientRect().height;
  const sum = (A.g ?? 1) + (B.g ?? 1);
  // On a short window the two may already be under their minimums; scale those down to fit.
  const fit = Math.min(1, (ha + hb) / (panelMin(A.id) + panelMin(B.id)));
  const minA = panelMin(A.id) * fit;
  const minB = panelMin(B.id) * fit;
  return (dy) => {
    if (!(ha + hb > 0)) return;
    const na = clamp(ha + dy, minA, ha + hb - minB);
    A.g = (sum * na) / (ha + hb);
    B.g = sum - A.g;
    paintSizes();
  };
}

function onSashDown(e: PointerEvent): void {
  const sash = (e.target as HTMLElement).closest<HTMLElement>(".jv-vsash, .jv-hsash");
  if (!sash || e.button !== 0 || sash.classList.contains("inert")) return;
  const vertical = sash.classList.contains("jv-vsash");
  const apply = vertical ? beginWidth(Number(sash.dataset.sash)) : beginHeight(Number(sash.dataset.col), Number(sash.dataset.row));
  if (!apply) return;
  e.preventDefault();
  sash.setPointerCapture(e.pointerId);
  sash.classList.add("hot");
  host.root.classList.add(vertical ? "sizing-x" : "sizing-y");
  const sx = e.clientX;
  const sy = e.clientY;
  const move = (ev: PointerEvent): void => apply(vertical ? ev.clientX - sx : ev.clientY - sy);
  const up = (): void => {
    sash.removeEventListener("pointermove", move);
    sash.removeEventListener("pointerup", up);
    sash.removeEventListener("pointercancel", up);
    sash.classList.remove("hot");
    host.root.classList.remove("sizing-x", "sizing-y");
    saveLayout(layout);
  };
  sash.addEventListener("pointermove", move);
  sash.addEventListener("pointerup", up);
  sash.addEventListener("pointercancel", up);
}

/** Double-click a gap: the columns share alike again, or the panels in that column fit their content. */
function onSashReset(e: MouseEvent): void {
  const sash = (e.target as HTMLElement).closest<HTMLElement>(".jv-vsash, .jv-hsash");
  if (!sash || sash.classList.contains("inert")) return;
  if (sash.classList.contains("jv-vsash")) {
    for (const c of layout.columns) c.w = null;
    announce("Column widths reset.");
  } else {
    const c = layout.columns[Number(sash.dataset.col)];
    if (!c) return;
    for (const p of c.panels) delete p.g;
    announce("Panel heights in this column reset.");
  }
  paintSizes();
  saveLayout(layout);
}

function onSashKey(e: KeyboardEvent): void {
  const sash = (e.target as HTMLElement).closest<HTMLElement>(".jv-vsash, .jv-hsash");
  if (!sash) return;
  if (e.key === "Enter") {
    e.preventDefault();
    return onSashReset(e as unknown as MouseEvent);
  }
  const vertical = sash.classList.contains("jv-vsash");
  const step = vertical
    ? e.key === "ArrowLeft" ? -KEY_STEP : e.key === "ArrowRight" ? KEY_STEP : 0
    : e.key === "ArrowUp" ? -KEY_STEP : e.key === "ArrowDown" ? KEY_STEP : 0;
  if (!step) return;
  e.preventDefault();
  e.stopPropagation();
  const apply = vertical ? beginWidth(Number(sash.dataset.sash)) : beginHeight(Number(sash.dataset.col), Number(sash.dataset.row));
  apply?.(step);
  saveLayout(layout);
}
