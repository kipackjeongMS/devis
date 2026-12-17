// Jumping from a summary row to the real comment in the diff. Changed files are
// collapsed with lazily-loaded diffs, so revealing a finding has to expand its
// file and wait for the diff before the anchored card exists to scroll to.
import { canonicalReviewFilePath } from "./reviewPath.js";
import type { Finding, SemanticFinding, Thread } from "./types.js";

/** A `.file` box that can expand and lazy-load its diff on demand (see diff.ts). */
export interface RevealableFile extends HTMLElement {
  _ensureOpen?: () => Promise<void>;
  /** Show findings staged after the diff loaded (no-op until it has). */
  _refreshStaged?: () => void;
}

const reducedMotion = (): boolean =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Brings back All changes before a reveal: findings and threads live there, not in one commit's diff. */
let showAllChanges: (() => void) | null = null;

/** The Changed files commit picker registers how to get back to All changes. */
export function setShowAllChanges(fn: (() => void) | null): void {
  showAllChanges = fn;
}

function flash(target: HTMLElement): void {
  target.classList.remove("reveal-flash");
  void target.offsetWidth; // reflow, so the animation restarts if it is already running
  target.classList.add("reveal-flash");
  setTimeout(() => target.classList.remove("reveal-flash"), 1800);
}

/**
 * Scroll to the staged card for `finding`, expanding (and loading) its file
 * first. Falls back to the anchored diff row when the card is gone — a posted
 * finding has been replaced by a real thread at the same line. Returns false
 * when the file isn't on the page at all.
 */
export async function revealFinding(finding: Finding): Promise<boolean> {
  const findingPath = canonicalReviewFilePath(finding.file);
  if (!findingPath) return false;
  showAllChanges?.();
  const box = Array.from(
    document.querySelectorAll<RevealableFile>(".file[data-path]")
  ).find(
    (candidate) => canonicalReviewFilePath(candidate.dataset.path) === findingPath
  );
  if (!box) return false;
  if (box._ensureOpen) await box._ensureOpen();
  if (!box.isConnected) return false; // the detail modal closed while the diff loaded

  const anchored =
    (finding.id &&
      box.querySelector<HTMLElement>(`[data-finding-id="${CSS.escape(String(finding.id))}"]`)) ||
    (finding.line != null
      ? box.querySelector<HTMLElement>(
          `tr[data-line="${CSS.escape(String(finding.line))}"]` +
            `[data-side="${CSS.escape(finding.side || "right")}"]`
        )
      : null);

  const target = anchored || box;
  target.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  flash(target);
  return true;
}

/** Reveal a PR-level semantic finding in the Copilot review panel. */
export function revealSemanticFinding(finding: SemanticFinding): boolean {
  const target = document.querySelector<HTMLElement>(
    `[data-semantic-finding-id="${CSS.escape(String(finding.id))}"]`
  );
  if (!target) return false;

  const panel = target.closest<HTMLElement>(".rev-panel");
  panel?.classList.remove("collapsed");
  panel?.querySelector(".rev-toggle")?.setAttribute("aria-expanded", "true");

  target.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  flash(target);
  return true;
}

/** Reveal a real ADO thread from the sticky comments drawer. */
export async function revealThread(thread: Thread): Promise<boolean> {
  let scope: ParentNode = document;
  if (thread.filePath) {
    showAllChanges?.();
    const file = document.querySelector<RevealableFile>(
      `.file[data-path="${CSS.escape(thread.filePath)}"]`
    );
    if (!file) return false;
    if (file._ensureOpen) await file._ensureOpen();
    if (!file.isConnected) return false;
    scope = file;
  }
  const target = scope.querySelector<HTMLElement>(
    `.thread[data-thread-id="${CSS.escape(String(thread.id))}"]`
  );
  if (!target) return false;
  target.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  flash(target);
  return true;
}
