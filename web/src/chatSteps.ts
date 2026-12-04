// The tools and skills a chat used between two of its messages, as one row in the thread.
// Closed, it says how many and which ("Used 4 tools · 1 skill  powershell, view, grep…");
// open, it lists each call with what it worked on. The Lead, a worker and a reviewer chat
// all show it. Pure strings apart from wireSteps, so harnesses can import the compiled module.

import { esc } from "./util.js";
import { icon, type IconName } from "./icons.js";

/** A tool call or a skill, as the server's transcript lists it. */
export interface ChatStep {
  id: string;
  kind: "tool" | "skill";
  name: string;
  detail?: string;
  status: "running" | "done" | "failed" | "stopped";
}

/** Rows the user opened, by key: a repaint renders them open again. */
const opened = new Set<string>();
/** Names shown in a closed row before "+N". */
const NAMES_SHOWN = 4;

function stepIcon(step: ChatStep): IconName {
  if (step.kind === "skill") return "sparkle";
  const n = step.name.toLowerCase();
  if (/powershell|bash|shell|terminal/.test(n)) return "terminal";
  if (n.startsWith("web_") || n.includes("fetch")) return "external";
  if (n === "grep" || n === "glob" || n.includes("search") || n.includes("find")) return "search";
  if (n === "edit" || n === "create" || n === "apply_patch" || n.includes("write")) return "edit";
  if (n === "view" || n.includes("read") || n.includes("file")) return "file";
  if (n === "ask_user") return "ask";
  if (n.startsWith("ado-")) return "azureDevOps";
  return "settings";
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "Used 4 tools · 1 skill", or "Using…" while the turn is still at it. */
export function stepsLabel(steps: readonly ChatStep[], live: boolean): string {
  const tools = steps.filter((s) => s.kind === "tool").length;
  const skills = steps.length - tools;
  const counts = [tools ? plural(tools, "tool") : "", skills ? plural(skills, "skill") : ""].filter(Boolean).join(" · ");
  return `${live ? "Using" : "Used"} ${counts}`;
}

/** The distinct names, in the order first used: "powershell, view, grep +2". */
export function stepsNames(steps: readonly ChatStep[]): string {
  const names = [...new Set(steps.map((s) => s.name))];
  const shown = names.slice(0, NAMES_SHOWN).join(", ");
  return names.length > NAMES_SHOWN ? `${shown} +${names.length - NAMES_SHOWN}` : shown;
}

/** The row's state in a few bytes: steps only ever join at the end, so the count and states pin it. */
export function stepsSig(steps: readonly ChatStep[] | undefined, live = false): string {
  if (!steps?.length) return "";
  return `${live ? "L" : ""}${steps.length}.${steps.map((s) => s.status[0]).join("")}`;
}

function stepHtml(step: ChatStep, live: boolean): string {
  // A call still running when the turn isn't live never finished: the turn was stopped or lost.
  const status = step.status === "running" && !live ? "stopped" : step.status;
  const state =
    status === "running"
      ? `<span class="spinner" aria-label="Running"></span>`
      : status === "failed"
        ? `<span class="chat-step-state">Failed</span>`
        : status === "stopped"
          ? `<span class="chat-step-state">Stopped</span>`
          : "";
  return `<li class="chat-step ${status}">
      <span class="chat-step-icon" aria-hidden="true">${icon(stepIcon(step))}</span>
      <code class="chat-step-name">${esc(step.name)}</code>${step.kind === "skill" ? `<span class="chat-step-kind">skill</span>` : ""}
      ${step.detail ? `<span class="chat-step-detail" title="${esc(step.detail)}">${esc(step.detail)}</span>` : ""}
      ${state}
    </li>`;
}

/**
 * The row for a run of steps. `key` keeps it in place across repaints and remembers whether the
 * user opened it; `live` is for the steps of the turn in flight.
 */
export function stepsHtml(steps: readonly ChatStep[], o: { key: string; live?: boolean }): string {
  const live = !!o.live;
  const failed = steps.filter((s) => s.status === "failed").length;
  const open = opened.has(o.key) ? " open" : "";
  const key = o.key ? ` data-key="${esc(o.key)}" data-v="${stepsSig(steps, live)}${open ? "o" : ""}" data-steps="${esc(o.key)}"` : "";
  return `<details class="chat-steps${live ? " live" : ""}"${key}${open}>
      <summary class="chat-steps-sum">
        <span class="chat-steps-chev" aria-hidden="true">${icon("chevron")}</span>
        <span class="chat-steps-count">${esc(stepsLabel(steps, live))}</span>
        <span class="chat-steps-names">${esc(stepsNames(steps))}</span>
        ${failed ? `<span class="chat-steps-failed">${failed} failed</span>` : ""}
      </summary>
      <ol class="chat-steps-list">${steps.map((s) => stepHtml(s, live)).join("")}</ol>
    </details>`;
}

const wired = new WeakSet<EventTarget>();

/** Keep track of the rows the user opens or closes under `root`, so a repaint leaves them as they were. */
export function wireSteps(root: EventTarget): void {
  if (wired.has(root)) return;
  wired.add(root);
  // "toggle" doesn't bubble: listen while it travels down.
  root.addEventListener(
    "toggle",
    (e) => {
      const el = e.target as HTMLDetailsElement | null;
      const key = el?.dataset?.steps;
      if (!key) return;
      if (el.open) opened.add(key);
      else opened.delete(key);
      // The row's version says whether it's open, so a patch with the same steps keeps it as is.
      el.dataset.v = `${el.dataset.v?.replace(/o$/, "")}${el.open ? "o" : ""}`;
    },
    true
  );
}
