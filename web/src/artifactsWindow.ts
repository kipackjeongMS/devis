// A domain's Artifacts window, page side: the URL that asks the desktop shell for the domain's window (the shell
// builds and keeps one per domain, src/artifacts-window.mts), the hash that names its file, and the channel
// that tells the Workspace when a file changed in that window. artifacts.ts is the window itself.

import { isImageName } from "./jarvisModel.js";

const CHANNEL = "devis-artifacts";

export function artifactMediaUrl(id: string, name: string, version?: string): string {
  const query = new URLSearchParams({ id, name });
  if (version) query.set("v", version);
  return `/api/jarvis/artifact/raw?${query}`;
}

/** Markdown can refer to a sibling artifact, not a path or a different origin. */
export function resolveArtifactMedia(id: string, destination: string) {
  if (/[?#]/.test(destination)) return null;
  let name: string;
  try {
    name = decodeURIComponent(destination.replace(/^\.\//, ""));
  } catch {
    return null; // Malformed URL encoding isn't a file reference.
  }
  if (!name || name.length > 255 || /^[.\s]|[\\/:*?"<>|\u0000-\u001f]/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)\./i.test(name)) return null;
  const kind = isImageName(name) ? "image" : /\.(mp4|m4v|webm|ogv|mov)$/i.test(name) ? "video" : null;
  return kind ? { name, kind, src: artifactMediaUrl(id, name) } as const : null;
}

/** `#file=…` (and `&edit=1`), or "" without a file. Same shape as the shell's. */
export function artifactsHash(file: string | null, edit = false): string {
  if (!file) return "";
  const params = new URLSearchParams({ file });
  if (edit) params.set("edit", "1");
  return `#${params.toString()}`;
}

export function readArtifactsHash(hash: string): { file: string | null; edit: boolean } {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const file = (params.get("file") || "").trim();
  return { file: file || null, edit: !!file && params.get("edit") === "1" };
}

export function artifactsWindowPath(domainId: string, file: string | null = null, edit = false): string {
  return `/artifacts.html?domain=${encodeURIComponent(domainId)}${artifactsHash(file, edit)}`;
}

/**
 * Open the domain's Artifacts window on a file (in the editor with `edit`). The shell keeps one per domain and
 * brings it forward on that file; in a browser the window's name does the same, and only the hash changes.
 */
export function openArtifactsWindow(domainId: string, file: string | null = null, edit = false): void {
  const win = window.open(artifactsWindowPath(domainId, file, edit), `devis-artifacts-${domainId}`);
  win?.focus?.();
}

/** The window saved, made or deleted a file: the Workspace's Artifacts tab reads its list again. */
export function announceArtifactsChanged(domainId: string): void {
  if (typeof BroadcastChannel !== "function") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ type: "changed", domainId });
  channel.close();
}

export function onArtifactsChanged(listener: (domainId: string) => void): void {
  if (typeof BroadcastChannel !== "function") return;
  new BroadcastChannel(CHANNEL).addEventListener("message", (e: MessageEvent) => {
    if (e.data?.type === "changed" && typeof e.data.domainId === "string") listener(e.data.domainId);
  });
}
