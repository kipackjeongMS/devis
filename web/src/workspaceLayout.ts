// The Workspace's layout: which panels sit in which column, in what order, and how much room
// each gets. Pure data, no DOM: workspaceGrid.ts puts it on screen and jarvis.ts owns the panels.
//   Columns  — one to four, side by side. `w` is a column's share of the width (the default sets
//              them, and dragging a border between columns changes them); null leaves the widths
//              to CSS. A column moves as a whole, its panels and width going with it.
//   Panels   — Devis (always there, exactly once) and the sections: eight with the Needs you
//              panel, seven when what needs you shows in Devis's chat instead (Settings > Workspace).
//              In a column, open panels share the height by `g` (a flex-grow, 1 when unset).
//   Tabs     — sections dropped on each other share one place as tabs: the slot's `tabs` lists
//              them in order and its `id` is the one showing. Devis is never a tab. A slot moves,
//              folds and sizes as one; a tab can leave it to become a panel of its own again.
//   Flat     — a window too narrow for the columns shows Devis alone and the sections in one
//              list behind the Overview button. `flat` is that list's order once the user moves
//              something there; until then it reads the columns left to right, top to bottom.
// Kept per device in localStorage. The first read takes over the rail's order and the
// Devis/rail split that step 1 saved, then drops those keys. A section new since the layout
// was saved goes in under the section before it, so Pull Requests lands under Domains and S360 under
// Meetings; Needs you, back after a layout saved without it, goes over To-dos (or first, in the
// flat list). With what needs you in Devis's chat, a layout's Needs you panel is dropped on read.
import { savedShare } from "./splitter.js";

export type Section = "needs" | "domains" | "prs" | "comms" | "meetings" | "s360" | "todos" | "note";
export type PanelId = "devis" | Section;

/** Every section there can be, Needs you included. */
export const ALL_SECTIONS: readonly Section[] = ["needs", "domains", "prs", "comms", "meetings", "s360", "todos", "note"];
const CHAT_SECTIONS: readonly Section[] = ALL_SECTIONS.filter((s) => s !== "needs");

let needsPanel = true;
/** Whether Needs you is a panel of its own (true, the default) or Devis's notices. */
export function setNeedsPanel(on: boolean): void {
  needsPanel = on;
}
export const hasNeedsPanel = (): boolean => needsPanel;

/** The sections the layout places now. */
export const sections = (): readonly Section[] => (needsPanel ? ALL_SECTIONS : CHAT_SECTIONS);
export const PANEL_NAME: Record<PanelId, string> = {
  devis: "Devis",
  needs: "Needs you",
  domains: "Domains",
  prs: "Pull Requests",
  comms: "Communication",
  meetings: "Meetings",
  s360: "S360",
  todos: "My work",
  note: "Note",
};

export const isSection = (value: unknown): value is Section => sections().includes(value as Section);
export const isPanelId = (value: unknown): value is PanelId => value === "devis" || isSection(value);
/** A section id as saved before Tasks were renamed Domains, read as today's. */
export const renamedSection = (value: unknown): unknown => (value === "tasks" ? "domains" : value);

export interface PanelSlot {
  /** The panel, or in a tab group the tab that shows. */
  id: PanelId;
  /** Its share of the column's height against the other open panels; 1 when unset. When none of a
   *  column's panels has one (a gap double-clicked), they fit their content instead. */
  g?: number;
  /** A tab group: two or more sections in tab order, `id` among them. */
  tabs?: Section[];
}

/** The panels a slot holds: its tabs, or its one panel. */
export const slotIds = (p: PanelSlot): PanelId[] => p.tabs ?? [p.id];
export interface Column {
  /** Its share of the width (all columns' add up to 1), or null for the CSS default. */
  w: number | null;
  panels: PanelSlot[];
}
export interface Layout {
  columns: Column[];
  /** The sections' order on a narrow window, once the user moves one there. */
  flat?: Section[];
}

export const MAX_COLUMNS = 4;
export const LAYOUT_KEY = "adoPrOps.workspace.layout";
const LEGACY_ORDER_KEY = "adoPrOps.workspace.railOrder";
const LEGACY_SPLIT_KEY = "adoPrOps.split.workspace";

/** The least room things get, in px. A move or resize that would break them is refused. */
export const MIN = {
  /** A column's width, and the width of the one Devis is in. */
  col: 280,
  devisCol: 420,
  /** An open section's height, and Devis's. */
  panel: 120,
  devis: 240,
  /** A folded panel: its header and border. */
  head: 36,
  /** The gap between columns or panels, and the padding around the columns. */
  sash: 8,
  pad: 8,
  /** The strip on top of each column that holds its grip (it takes the top padding's place). */
  bar: 16,
};

const G_MIN = 0.05;
const G_MAX = 20;
const clampG = (g: number): number => Math.min(G_MAX, Math.max(G_MIN, g));

/**
 * Three columns: what's yours to do on the left (Needs you, To-dos and Note; or To-dos and Note
 * when what needs you shows in Devis's chat), Devis in the middle, and the work you watch (Domains,
 * Pull Requests, Meetings, Communication, S360) on the right.
 */
export function defaultLayout(): Layout {
  return {
    columns: [
      {
        w: 0.25,
        panels: needsPanel
          ? [{ id: "needs", g: 1 }, { id: "todos", g: 1 }, { id: "note", g: 1 }]
          : [{ id: "todos", g: 1.4 }, { id: "note", g: 1 }],
      },
      { w: 0.54, panels: [{ id: "devis" }] },
      { w: 0.21, panels: [{ id: "domains", g: 1.1 }, { id: "prs", g: 0.9 }, { id: "meetings", g: 1 }, { id: "comms", g: 1 }, { id: "s360", g: 0.8 }] },
    ],
  };
}

export function cloneLayout(l: Layout): Layout {
  return {
    columns: l.columns.map((c) => ({ w: c.w, panels: c.panels.map((p) => (p.tabs ? { ...p, tabs: [...p.tabs] } : { ...p })) })),
    ...(l.flat ? { flat: [...l.flat] } : {}),
  };
}

/** The sections in reading order: columns left to right, each top to bottom, tabs in their order. */
export const readingOrder = (l: Layout): Section[] =>
  l.columns.flatMap((c) => c.panels.flatMap(slotIds)).filter(isSection);

/** The sections' order on a narrow window. */
export const flatOrder = (l: Layout): Section[] => l.flat ?? readingOrder(l);

/** Where the slot that holds a panel is (as itself or as one of its tabs). */
export function findPanel(l: Layout, id: PanelId): { col: number; row: number } | null {
  for (let col = 0; col < l.columns.length; col++) {
    const row = l.columns[col]!.panels.findIndex((p) => p.id === id || !!p.tabs?.includes(id as Section));
    if (row >= 0) return { col, row };
  }
  return null;
}

/** The slot that holds a panel. */
export function slotOf(l: Layout, id: PanelId): PanelSlot | null {
  const at = findPanel(l, id);
  return at ? l.columns[at.col]!.panels[at.row]! : null;
}

const hasDevis = (c: Column): boolean => c.panels.some((p) => p.id === "devis");

/** Widths are all set and add up to 1, or all left to CSS. */
function fixWidths(columns: Column[]): void {
  const set = columns.every((c) => typeof c.w === "number" && Number.isFinite(c.w) && c.w > 0);
  const sum = set ? columns.reduce((s, c) => s + (c.w as number), 0) : 0;
  for (const c of columns) c.w = set && sum > 0 ? (c.w as number) / sum : null;
}

/**
 * Anything read back made whole: unknown panels dropped, each panel once (the first wins),
 * Devis there and never a tab, tab groups of one undone, sections that went missing put back,
 * empty columns gone, at most four columns.
 */
export function normalize(raw: unknown): Layout {
  const src = (raw && typeof raw === "object" ? raw : {}) as { columns?: unknown; flat?: unknown };
  const seen = new Set<PanelId>();
  let columns: Column[] = [];
  for (const c of Array.isArray(src.columns) ? src.columns : []) {
    if (!c || typeof c !== "object") continue;
    const { w, panels } = c as { w?: unknown; panels?: unknown };
    const slots: PanelSlot[] = [];
    for (const p of Array.isArray(panels) ? panels : []) {
      const id = renamedSection(typeof p === "string" ? p : (p as { id?: unknown } | null)?.id);
      const rawTabs = p && typeof p === "object" ? (p as { tabs?: unknown }).tabs : undefined;
      let slot: PanelSlot | null = null;
      if (Array.isArray(rawTabs) && id !== "devis") {
        const tabs = [...new Set([...rawTabs.map(renamedSection), id].filter(isSection))].filter((t) => !seen.has(t));
        for (const t of tabs) seen.add(t);
        if (tabs.length > 1) slot = { id: tabs.includes(id as Section) ? (id as Section) : tabs[0]!, tabs };
        else if (tabs.length) slot = { id: tabs[0]! };
      } else if (isPanelId(id) && !seen.has(id)) {
        seen.add(id);
        slot = { id };
      }
      if (!slot) continue;
      const g = typeof p === "object" && p ? Number((p as { g?: unknown }).g) : NaN;
      if (Number.isFinite(g) && g > 0) slot.g = clampG(g);
      slots.push(slot);
    }
    const width = typeof w === "number" && Number.isFinite(w) && w > 0 ? w : null;
    if (slots.length) columns.push({ w: width, panels: slots });
  }
  if (!seen.has("devis")) return defaultLayout();
  if (columns.length > MAX_COLUMNS) {
    const extra = columns.slice(MAX_COLUMNS).flatMap((c) => c.panels);
    columns = columns.slice(0, MAX_COLUMNS);
    columns[MAX_COLUMNS - 1]!.panels.push(...extra);
  }
  const order = sections();
  const missing = order.filter((s) => !seen.has(s));
  // Under the nearest earlier section that's placed (Needs you over To-dos); with none, at the end of a column.
  const loose: Section[] = [];
  for (const id of missing) {
    const todos = id === "needs" ? findPanel({ columns }, "todos") : null;
    if (todos) {
      columns[todos.col]!.panels.splice(todos.row, 0, { id });
      seen.add(id);
      continue;
    }
    const before = order.slice(0, order.indexOf(id)).reverse().find((s) => seen.has(s));
    const at = before ? findPanel({ columns }, before) : null;
    if (at) {
      columns[at.col]!.panels.splice(at.row + 1, 0, { id });
      seen.add(id);
    } else loose.push(id);
  }
  if (loose.length) {
    let home = [...columns].reverse().find((c) => !hasDevis(c));
    if (!home && columns.length < MAX_COLUMNS) {
      home = { w: null, panels: [] };
      columns.push(home);
      for (const c of columns) c.w = null;
    }
    (home ?? columns[columns.length - 1]!).panels.push(...loose.map((id) => ({ id })));
  }
  fixWidths(columns);
  const layout: Layout = { columns };
  if (Array.isArray(src.flat)) {
    const flat = [...new Set(src.flat.map(renamedSection).filter(isSection))];
    for (const id of order) {
      if (flat.includes(id)) continue;
      const before = order.slice(0, order.indexOf(id)).reverse().find((s) => flat.includes(s));
      // What needs you, back in the list, goes first.
      flat.splice(before ? flat.indexOf(before) + 1 : id === "needs" ? 0 : flat.length, 0, id);
    }
    layout.flat = flat;
  }
  return layout;
}

/** The same layout without its empty columns (an edit leaves them while the user fills them). */
export function pruneEmpty(l: Layout): Layout {
  const next = cloneLayout(l);
  const kept = next.columns.filter((c) => c.panels.length);
  if (kept.length !== next.columns.length) {
    next.columns = kept;
    fixWidths(next.columns);
  }
  return next;
}

/** Sizes as saved (widths to 4 places, heights to 3) count as the same. */
const sameSize = (a: number | null | undefined, b: number | null | undefined): boolean =>
  (a ?? null) === (b ?? null) || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-3);

export function isDefault(l: Layout): boolean {
  const d = defaultLayout();
  const p = pruneEmpty(l);
  return (
    !p.flat &&
    p.columns.length === d.columns.length &&
    p.columns.every(
      (c, i) =>
        sameSize(c.w, d.columns[i]!.w) &&
        c.panels.length === d.columns[i]!.panels.length &&
        c.panels.every((s, j) => s.id === d.columns[i]!.panels[j]!.id && !s.tabs && sameSize(s.g, d.columns[i]!.panels[j]!.g))
    )
  );
}

/** Take panel `id` out of its tab group; the tab next to it shows if it was showing. Fewer than two left is no group. */
function leaveTabs(slot: PanelSlot, id: PanelId): void {
  const tabs = slot.tabs ?? [];
  const rest = tabs.filter((t) => t !== id);
  if (slot.id === id) slot.id = rest[Math.min(tabs.indexOf(id as Section), rest.length - 1)] ?? slot.id;
  if (rest.length > 1) slot.tabs = rest;
  else delete slot.tabs;
}

/**
 * Move a panel to column `col`, `row`th from the top (counted without the panel itself).
 * `col` one past the last column makes a new column there, as wide as the others on average.
 * Its height share stays with it unless it lands in a different column. A panel in a tab group
 * takes the whole group along, unless `alone`: then it leaves the group and lands by itself.
 */
export function movePanel(l: Layout, id: PanelId, col: number, row: number, alone = false): Layout {
  const next = cloneLayout(l);
  const at = findPanel(next, id);
  if (!at) return next;
  const own = next.columns[at.col]!.panels[at.row]!;
  let moved: PanelSlot;
  if (alone && own.tabs) {
    leaveTabs(own, id);
    moved = { id };
  } else {
    next.columns[at.col]!.panels.splice(at.row, 1);
    moved = col === at.col ? own : { id: own.id, ...(own.tabs ? { tabs: own.tabs } : {}) };
  }
  if (col >= next.columns.length) {
    if (next.columns.length >= MAX_COLUMNS) return cloneLayout(l);
    const widths = next.columns.map((c) => c.w);
    const mean = widths.every((w) => w !== null) ? (widths as number[]).reduce((s, w) => s + w, 0) / widths.length : null;
    next.columns.push({ w: mean, panels: [] });
    col = next.columns.length - 1;
    fixWidths(next.columns);
  }
  const target = next.columns[Math.max(0, col)]!.panels;
  target.splice(Math.max(0, Math.min(target.length, row)), 0, moved);
  return next;
}

/**
 * Make section `id` a tab of the slot that holds `target`, `at`th among its other tabs (last when
 * unset), and show it. It leaves its own place (or group) first; a panel on its own becomes a
 * group with it. Already in that group, it just moves along the tabs. Devis takes no part.
 */
export function tabInto(l: Layout, id: PanelId, target: PanelId, at?: number): Layout {
  const next = cloneLayout(l);
  if (!isSection(id) || !isSection(target)) return next;
  const from = findPanel(next, id);
  const to = findPanel(next, target);
  if (!from || !to) return next;
  const dest = next.columns[to.col]!.panels[to.row]!;
  if (from.col === to.col && from.row === to.row) {
    if (!dest.tabs) return next;
    const rest = dest.tabs.filter((t) => t !== id);
    rest.splice(Math.max(0, Math.min(rest.length, at ?? rest.length)), 0, id);
    dest.tabs = rest;
    dest.id = id;
    return next;
  }
  const src = next.columns[from.col]!.panels[from.row]!;
  if (src.tabs) leaveTabs(src, id);
  else next.columns[from.col]!.panels.splice(from.row, 1);
  const tabs = dest.tabs ?? [dest.id as Section];
  tabs.splice(Math.max(0, Math.min(tabs.length, at ?? tabs.length)), 0, id);
  dest.tabs = tabs;
  dest.id = id;
  return next;
}

/** Show tab `id` in its group. */
export function showTab(l: Layout, id: PanelId): Layout {
  const next = cloneLayout(l);
  const slot = slotOf(next, id);
  if (slot?.tabs) slot.id = id;
  return next;
}

/**
 * Move column `from` so it ends up `to`th from the left (counted without it), taking its panels
 * and width along. Nothing else changes size, so it always fits.
 */
export function moveColumn(l: Layout, from: number, to: number): Layout {
  const next = cloneLayout(l);
  if (from < 0 || from >= next.columns.length) return next;
  const [column] = next.columns.splice(from, 1);
  next.columns.splice(Math.max(0, Math.min(next.columns.length, to)), 0, column!);
  return next;
}

/**
 * Move a panel into a new column that ends up `at`th from the left (counted among the
 * other columns, so 0 is the far left and the column count the far right). `alone` as for movePanel.
 */
export function movePanelToNewColumn(l: Layout, id: PanelId, at: number, alone = false): Layout {
  const next = movePanel(l, id, l.columns.length, 0, alone);
  if (next.columns.length <= l.columns.length) return next;
  return moveColumn(next, next.columns.length - 1, at);
}

/** An empty column on the right, for the user to drag panels into. */
export function addColumn(l: Layout): Layout {
  const next = cloneLayout(l);
  if (next.columns.length >= MAX_COLUMNS) return next;
  const widths = next.columns.map((c) => c.w);
  const mean = widths.every((w) => w !== null) ? (widths as number[]).reduce((s, w) => s + w, 0) / widths.length : null;
  next.columns.push({ w: mean, panels: [] });
  fixWidths(next.columns);
  return next;
}

/** The narrowest a column can be. */
export const columnMin = (c: Column): number => (hasDevis(c) ? MIN.devisCol : MIN.col);

/** The narrowest the columns can be together, borders and padding included. */
export const minWidth = (l: Layout): number =>
  l.columns.reduce((s, c) => s + columnMin(c), 0) + MIN.sash * Math.max(0, l.columns.length - 1) + MIN.pad * 2;

/** The least height a column's panels need: open ones their minimum, folded ones their header. A tab group counts once. */
export function columnMinHeight(c: Column, folded: (id: PanelId) => boolean): number {
  const each = c.panels.map((p) => (p.id === "devis" ? MIN.devis : folded(p.id) ? MIN.head : MIN.panel));
  return each.reduce((s, h) => s + h, 0) + MIN.sash * Math.max(0, each.length - 1);
}

function forget(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* private mode */
  }
}

/** The layout as the user left it on this device. */
export function readLayout(): Layout {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(LAYOUT_KEY);
  } catch {
    /* private mode: the default */
  }
  if (saved !== null) {
    try {
      return normalize(JSON.parse(saved));
    } catch {
      return defaultLayout();
    }
  }
  // First read: take the rail's order and the Devis/rail split from before columns, when there are any.
  let order: unknown = null;
  let hadOrder = false;
  try {
    const raw = localStorage.getItem(LEGACY_ORDER_KEY);
    hadOrder = raw !== null;
    order = JSON.parse(raw || "null");
  } catch {
    /* unreadable: the default order */
  }
  const share = savedShare("workspace");
  if (!hadOrder && share === null) return defaultLayout();
  const sections = Array.isArray(order) ? order.map(renamedSection).filter(isSection) : [];
  const layout = normalize({
    columns: [
      { w: share, panels: [{ id: "devis" }] },
      { w: share === null ? null : 1 - share, panels: sections.map((id) => ({ id })) },
    ],
  });
  saveLayout(layout);
  return layout;
}

export function saveLayout(l: Layout): void {
  const kept = pruneEmpty(l);
  forget(LEGACY_ORDER_KEY);
  forget(LEGACY_SPLIT_KEY);
  if (isDefault(kept)) return forget(LAYOUT_KEY);
  const plain: Layout = {
    columns: kept.columns.map((c) => ({
      w: c.w === null ? null : Number(c.w.toFixed(4)),
      panels: c.panels.map((p) => ({
        id: p.id,
        ...(p.g === undefined ? {} : { g: Number(p.g.toFixed(3)) }),
        ...(p.tabs ? { tabs: [...p.tabs] } : {}),
      })),
    })),
    ...(kept.flat ? { flat: kept.flat } : {}),
  };
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(plain));
  } catch {
    /* applied, just not kept */
  }
}
