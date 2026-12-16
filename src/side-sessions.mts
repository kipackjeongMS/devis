import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { CopilotSession, MessageOptions, ResumeSessionConfig } from "@github/copilot-sdk";
import { explainCopilotError, getCopilotClient, replyText, sendReply } from "./core/copilot-runtime.mjs";
import { chatMessagesFromEvents, type EventLike } from "./chat-transcript.mjs";
import { JarvisError, setMeta, savedAsideForks } from "./jarvis-store.mjs";
import type { WorkItem } from "./service-files.mjs";
import { sessionModelState, switchSessionModel, type ModelSelection, type ModelState } from "./models.mjs";
import type { ReviewReceipt } from "./worker-review.mjs";

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const KEEP_MS = 24 * 60 * 60_000;
const TURN_MS = 30 * 60_000;
const report = (error: unknown) => console.warn("[/btw] cleanup:", error);
async function bounded<T>(work: Promise<T>, what: string, ms = 5000): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([work, new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new JarvisError(`Timed out ${what} the side session.`, 503)), ms);
        })]);
    } finally { clearTimeout(timer); }
}

interface Runtime {
    fork(parent: CopilotSession): Promise<string>;
    resume(id: string, config: ResumeSessionConfig): Promise<CopilotSession>;
    remove(id: string): Promise<void>;
}
const sdk: Runtime = {
    fork: async (parent) => (await (await getCopilotClient()).rpc.sessions.fork({ sessionId: parent.sessionId, name: "Devis /btw" })).sessionId,
    resume: async (id, config) => (await getCopilotClient()).resumeSession(id, config),
    remove: async (id) => (await getCopilotClient()).deleteSession(id),
};
let runtime = sdk;
export function setAsideRuntime(next: Runtime | null): void { runtime = next || sdk; }

export interface SideScope {
    onReview?: (receipt: ReviewReceipt) => void;
    parent: string;
    signal: AbortSignal;
    waiting: number;
}
export const sideInvocation = new AsyncLocalStorage<SideScope>();

// Host tools find their domain or PR by session id. Bind only these callbacks to the
// verified parent; all SDK operations (send, abort, disconnect, delete) use the fork.
function bindConfig(config: ResumeSessionConfig, scope: SideScope): ResumeSessionConfig {
    const { onPermissionRequest, onUserInputRequest } = config;
    const guard = <T,>(run: () => T): T => {
        scope.signal.throwIfAborted();
        return sideInvocation.run(scope, run);
    };
    return {
        ...config,
        systemMessage: {
            mode: "append",
            content: [config.systemMessage?.content, "This is a /btw side conversation. The inherited conversation is context, not a request to continue unfinished work. Act only on requests made in this side thread."].filter(Boolean).join("\n\n"),
        },
        tools: config.tools?.map((tool) => {
            const handler = tool.handler;
            return handler ? { ...tool, handler: (args, invocation) => guard(() => handler(args, { ...invocation, sessionId: scope.parent })) } : tool;
        }),
        onPermissionRequest: (request, invocation) => scope.signal.aborted || !onPermissionRequest
            ? { kind: "reject", feedback: "This side turn has ended." }
            : guard(() => onPermissionRequest(request, { ...invocation, sessionId: scope.parent })),
        ...(onUserInputRequest ? { onUserInputRequest: (request, invocation) =>
            guard(() => onUserInputRequest(request, { ...invocation, sessionId: scope.parent })) } : {}),
    };
}

interface Thread {
    key: string;
    parent: string;
    lane: "btw" | "elaborate";
    selection?: ModelSelection;
    id?: string;
    run?: Promise<string>;
    session?: CopilotSession;
    stop?: AbortController;
    expiry?: ReturnType<typeof setTimeout>;
    closing?: Promise<void>;
}
const threads = new Map<string, Thread>();
const activeParents = new Map<string, string>();
let shuttingDown = false;
// An end request may arrive before the first ask has finished attaching its parent.
const retired = new Map<string, number>();
function retire(key: string) {
    retired.delete(key);
    retired.set(key, Date.now() + TURN_MS);
    while (retired.size > 2048) retired.delete(retired.keys().next().value!);
}

async function forget(id: string): Promise<void> {
    try { await runtime.remove(id); }
    catch (error) {
        if (!/session (?:not found|does not exist)|no such session/i.test(String(error))) throw error;
    }
    await setMeta(`btw-fork:${id}`, null);
}

/** Reclaim only recorded forks left by a previous service, never a parent or a client-supplied SDK id. */
export async function recoverAsideForks(): Promise<void> {
    for (const { id, parent } of await savedAsideForks()) {
        if (UUID.test(id) && id !== parent && ![...threads.values()].some((t) => t.id === id)) await forget(id).catch(report);
    }
}

export interface ForkOptions {
    signal?: AbortSignal;
    onReview?: SideScope["onReview"];
    selection?: ModelSelection;
    onModel?: (state: ModelState) => void;
    lane?: Thread["lane"];
    /** Images the user sent with this question, as files the runtime reads. */
    attachments?: MessageOptions["attachments"];
}

async function run(t: Thread, parent: CopilotSession, config: () => Promise<ResumeSessionConfig>, question: string, initialPrompt: string, settings: ForkOptions): Promise<string> {
    const stop = t.stop!;
    let session: CopilotSession | undefined;
    const fresh = !t.id;
    try {
        if (fresh) {
            if (!chatMessagesFromEvents(await parent.getEvents() as unknown as EventLike[]).length) throw new JarvisError("There's nothing in this chat to ask about yet.", 409);
            stop.signal.throwIfAborted();
            const id = await runtime.fork(parent);
            if (!UUID.test(id) || id === t.parent) throw new Error("The runtime didn't return a separate side session.");
            try {
                await setMeta(`btw-fork:${id}`, t.parent);
            } catch (error) {
                await runtime.remove(id).catch(report);
                throw error;
            }
            t.id = id;
        }
        const scope: SideScope = { parent: t.parent, signal: stop.signal, waiting: 0, onReview: settings.onReview };
        const options = bindConfig(await config(), scope);
        // Refresh tools and permissions every turn, but take the parent's model only once.
        const choice = settings.selection ?? t.selection ?? { model: options.model || "", effort: options.reasoningEffort || "" };
        options.model = choice.model || undefined;
        options.reasoningEffort = (choice.effort || undefined) as ResumeSessionConfig["reasoningEffort"];
        stop.signal.throwIfAborted();
        session = await runtime.resume(t.id!, options);
        t.session = session;
        stop.signal.throwIfAborted();
        if (await session.rpc.mode.get() === "autopilot") await session.rpc.mode.set({ mode: "interactive", expectedMode: "autopilot" });
        if (choice.model) {
            const now = await sessionModelState(session);
            if (now.model !== choice.model || (now.effort || "") !== choice.effort) {
                if ((await switchSessionModel(session, choice.model, choice.effort)).deferred) {
                    throw new JarvisError("The side session hasn't switched models yet. Try again when it is idle.", 409);
                }
            }
        }
        t.selection = choice;
        if (settings.onModel) settings.onModel(await sessionModelState(session));
        stop.signal.throwIfAborted();
        const attachments = settings.attachments?.length ? { attachments: settings.attachments } : {};
        const answer = replyText(await sendReply(session, { prompt: fresh ? initialPrompt : question, ...attachments }, TURN_MS, {
            chat: true, signal: stop.signal, waiting: () => scope.waiting > 0,
        }));
        stop.signal.throwIfAborted();
        if (!answer) throw new Error("the answer was empty");
        return answer;
    } catch (error) {
        const cancelled = stop.signal.aborted;
        stop.abort(); // Reject host callbacks before waiting for the SDK to stop.
        if (session && !cancelled) await bounded(session.abort(), "stopping").catch(report);
        if (error instanceof JarvisError) throw error;
        if (cancelled) throw new JarvisError("The side chat was closed.", 409);
        throw new JarvisError(`Could not answer: ${explainCopilotError((error as Error).message)}`, 502);
    } finally {
        stop.abort();
        if (session) await bounded(session.disconnect(), "releasing").catch(report);
        t.session = undefined;
    }
}

function close(t: Thread): Promise<void> {
    if (t.closing) return t.closing;
    clearTimeout(t.expiry);
    t.stop?.abort();
    t.closing = (async () => {
        await t.run?.catch(() => undefined);
        if (t.id) await forget(t.id);
    })().finally(() => { if (threads.get(t.key) === t) threads.delete(t.key); });
    return t.closing;
}

export async function askFork(parent: CopilotSession, config: () => Promise<ResumeSessionConfig>, question: string, thread: unknown, initialPrompt = question, settings: ForkOptions = {}): Promise<string> {
    settings.signal?.throwIfAborted();
    if (shuttingDown) throw new JarvisError("Devis is shutting down.", 503);
    if (thread !== undefined && (typeof thread !== "string" || !UUID.test(thread))) throw new JarvisError("Invalid side thread.");
    const key = typeof thread === "string" ? thread : randomUUID();
    if ([parent.sessionId, `${parent.sessionId}:${key}`].some((k) => (retired.get(k) || 0) > Date.now())) {
        throw new JarvisError("The side chat was closed.", 409);
    }
    const lane = settings.lane ?? "btw";
    const t: Thread = threads.get(key) || { key, parent: parent.sessionId, lane };
    if (t.parent !== parent.sessionId || t.lane !== lane || t.closing) throw new JarvisError("This side chat belongs to a different or closed session.", 409);
    const lock = `${lane}:${t.parent}`;
    if (activeParents.has(lock)) throw new JarvisError("A side question is still being answered here.", 409);
    activeParents.set(lock, t.parent);
    threads.set(key, t);
    clearTimeout(t.expiry);
    t.stop = new AbortController();
    const stop = () => t.stop?.abort(settings.signal?.reason);
    settings.signal?.addEventListener("abort", stop, { once: true });
    t.run = run(t, parent, config, question, initialPrompt, settings);
    try {
        return await t.run;
    } finally {
        settings.signal?.removeEventListener("abort", stop);
        activeParents.delete(lock);
        t.run = undefined;
        t.stop = undefined;
        if (!t.closing) {
            if (!thread || !t.id) await close(t);
            else t.expiry = setTimeout(() => void close(t).catch(report), KEEP_MS).unref();
        }
    }
}

export async function endAsideThread(parent: unknown, key: unknown): Promise<void> {
    if (typeof key !== "string" || !UUID.test(key)) throw new JarvisError("Invalid side thread.");
    if (typeof parent !== "string" || parent.length > 200) throw new JarvisError("Invalid parent session.");
    retire(`${parent}:${key}`);
    const t = threads.get(key);
    if (t && t.parent === parent) await bounded(close(t), "closing", 15_000);
}

export async function endParentAsides(parent: string): Promise<void> {
    retire(parent);
    await bounded(Promise.all([...threads.values()].filter((t) => t.parent === parent).map(close)), "closing", 15_000);
}

export function asideActivity(): WorkItem[] {
    return [...activeParents.values()].map((id) => ({ kind: "other", label: `Side chat (${id.slice(0, 8)})` }));
}

export async function closeAllAsides(): Promise<void> {
    shuttingDown = true;
    await Promise.all([...threads.values()].map((t) => close(t).catch(report)));
}
