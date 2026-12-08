import { randomUUID } from "node:crypto";
import { setAsideRuntime } from "../side-sessions.mjs";

/** Separate child handles over a retained transcript; never send a test question to its parent. `sent` lists each message a fork got. */
export function fakeAsides(answer = async (parent, question) => {
    parent.asides.push(question);
    if (parent.asideFails) throw parent.asideFails;
    return `Aside: ${question}`;
}) {
    const forks = new Map(), removed = [], released = [], sent = [];
    setAsideRuntime({
        async fork(parent) {
            const id = randomUUID();
            forks.set(id, { parent, events: structuredClone(await parent.getEvents()), prompts: [] });
            return id;
        },
        async resume(id, config) {
            const fork = forks.get(id);
            if (!fork) throw Error("Session not found");
            let abort;
            const stopped = new Promise((resolve) => { abort = resolve; });
            return {
                sessionId: id,
                rpc: {
                    mode: { get: async () => "interactive" },
                    model: {
                        getCurrent: async () => ({ modelId: fork.model, reasoningEffort: fork.effort }),
                        switchTo: async ({ modelId, reasoningEffort }) => {
                            fork.model = modelId;
                            fork.effort = reasoningEffort;
                            return { deferred: false };
                        },
                    },
                },
                async sendAndWait({ prompt, attachments }) {
                    fork.prompts.push(prompt);
                    sent.push({ id, prompt, attachments });
                    return { data: { content: await Promise.race([answer(fork.parent, prompt, config, id, fork), stopped]) } };
                },
                async abort() { abort(""); },
                async disconnect() { released.push(id); },
            };
        },
        async remove(id) {
            if (!forks.delete(id)) throw Error("Session not found");
            removed.push(id);
        },
    });
    return { forks, removed, released, sent };
}
