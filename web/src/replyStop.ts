import { postJSON } from "./api.js";
import { toast } from "./toast.js";

/** Repainting or switching chats never retargets a stop already on its way. */
export function bindReplyStop(form: Element): (replyId?: string) => void {
  const button = form.querySelector<HTMLButtonElement>(".chat-stop")!;
  let current: string | undefined;
  let stopping: string | undefined;
  function paint(id?: string): void {
    current = id;
    button.hidden = !id;
    button.disabled = !!id && stopping === id;
    button.title = button.disabled ? "Stopping response…" : "Stop response";
  }
  button.addEventListener("click", async () => {
    const id = current;
    if (!id || id === stopping) return;
    form.querySelector("textarea")?.focus();
    stopping = id;
    paint(id);
    try { await postJSON("/api/chat/stop", { replyId: id }); }
    catch (error) {
      if (stopping === id) stopping = undefined;
      paint(current);
      toast(`Could not stop the response: ${(error as Error).message}`, "err");
    }
  });
  return paint;
}
