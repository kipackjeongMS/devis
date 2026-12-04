import { modelPickerHtml } from "./chatPane.js";
import { loadModelCatalog, modelCatalog } from "./modelCatalog.js";
import { nextChoice, type PickerState } from "./modelChoice.js";
import { patchHtml } from "./patch.js";

export type Choice = Pick<PickerState, "model" | "effort">;
export type Configuration = Choice & Pick<PickerState, "currentModel" | "currentEffort">;
export type Running = Pick<Configuration, "currentModel" | "currentEffort">;

export function snapshot(parent?: Partial<Configuration> | null): Configuration {
  return { model: parent?.model || "", effort: parent?.effort || "", currentModel: parent?.currentModel || null, currentEffort: parent?.currentEffort || null };
}

/** A fork is a resumed conversation. Clearing its preference doesn't restart it on the CLI default. */
export function turnChoice(c: Configuration, forFork: boolean): Choice {
  return !c.model && forFork && c.currentModel && c.currentModel !== "auto"
    ? { model: c.currentModel, effort: c.currentEffort || "" }
    : { model: c.model, effort: c.effort };
}

type Settings = Configuration & Partial<Pick<PickerState, "disabled" | "switching" | "busy" | "nextTurn">>;

/** Mount the normal composer controls without replacing a focused select during a chat repaint. */
export function bindChatPicker(row: HTMLElement, who: string, read: () => Settings | undefined, change: (choice: Choice) => void) {
  let loading = false;
  let catalogFailed = false;
  let previous = "";
  const state = (): PickerState | null => {
    const settings = read();
    return settings ? { who, catalog: modelCatalog(), busy: false, switching: false, ...settings } : null;
  };
  function paint() {
    const s = state();
    if (!s) return;
    const html = modelPickerHtml(s) + (catalogFailed && !s.catalog
      ? `<span role="status" class="chat-pick-note">Models unavailable</span><button type="button" class="btn sm ghost" data-catalog-retry>Retry</button>` : "");
    if (previous !== html) patchHtml(row, html);
    previous = html;
    if (s.catalog === null && !loading && !catalogFailed) {
      loading = true;
      void loadModelCatalog().then(() => {
        catalogFailed = !modelCatalog();
        loading = false;
        if (row.isConnected) paint();
      });
    }
  }
  row.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("[data-catalog-retry]")) {
      catalogFailed = false;
      paint();
    }
  });
  row.addEventListener("change", (e) => {
    const s = state();
    const select = e.target;
    if (!s || s.disabled || s.switching || !(select instanceof HTMLSelectElement)) return;
    e.stopPropagation();
    change(select.dataset.modelPick === "model" ? nextChoice(s, select.value) : { model: s.model, effort: select.value });
  });
  return paint;
}
