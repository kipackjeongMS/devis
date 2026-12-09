import { JarvisError } from "./jarvis-store.mjs";

// These are per-send capabilities, never SDK session IDs. A late stop cannot hit the next reply.
const active = new Map<string, AbortController>();
const early = new Map<string, number>();
const stopped = () => new JarvisError("Response stopped.", 409);

function replyId(id: unknown): string {
    if (typeof id !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) throw new JarvisError("Invalid reply ID.", 400);
    return id;
}

export function stopReply(value: unknown): void {
    const id = replyId(value);
    const controller = active.get(id);
    if (controller) return controller.abort(stopped());
    // Stop can overtake model lookup, parent attachment, or the initial request itself.
    early.delete(id);
    early.set(id, Date.now() + 120_000);
    if (early.size > 2048) early.delete(early.keys().next().value!);
}

export async function runReply<T>(value: unknown, run: (signal?: AbortSignal) => Promise<T>): Promise<T> {
    if (value === undefined) return run(); // Earlier clients do not identify their reply.
    const id = replyId(value);
    if (active.has(id)) throw new JarvisError("That reply is already running.", 409);
    const until = early.get(id);
    early.delete(id);
    if (until && until > Date.now()) throw stopped();
    const controller = new AbortController();
    active.set(id, controller);
    try {
        return await run(controller.signal);
    } finally {
        active.delete(id);
        controller.signal.throwIfAborted();
    }
}
