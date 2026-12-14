// What Needs you holds, as keys: one per ask waiting on the user. A to-do made from a Needs you
// item carries its key, and ticks itself once the key is gone (jarvis-notes settleNeedTodos).
// Mirrors needsItems in web/src/jarvisModel.ts, which gives each item the same key. A failed turn is
// known by when the worker's state last changed, so switching its model doesn't make it a new ask.
// A PR review asked for in Teams (comms.mts) is need:teams:<the ask's id>; a chat or email thread
// someone waits on the user in is need:chat|mail:<a hash of the conversation> (comms.mts commsNeeds).
// A worker's proposal for new comments on its PR, or its trouble reviewing them, is
// need:pr:<domain>:<org>:<PR>:<when the proposal was made or the trouble started> (jarvis-pr-comments.mts).
// The same for failed builds on the PR is need:ci:<domain>:<org>:<PR>:<when> (jarvis-pr-builds.mts).
// An S360 action item of the user's is need:s360:<a hash of the item> (s360.mts); every open one
// counts here, dismissed or not, so a to-do made from one ticks itself only once S360 closes it.

import type { TodayDomain } from "./jarvis-today.mjs";

/** A key Needs you gives an ask: need:req|fail|val|pr|ci|teams|chat|mail|s360:<what identifies it>. */
export const NEED_KEY = /^need:(req|fail|val|pr|ci|teams|chat|mail|s360):[\w:.\-]{1,200}$/;

/** The kinds of keys, as settleNeedTodos can be told to leave one alone. */
export type NeedKind = "req" | "fail" | "val" | "pr" | "ci" | "teams" | "chat" | "mail" | "s360";

type Worker = TodayDomain["workers"][number];

const time = (iso: string | null | undefined): number => Date.parse(iso || "") || 0;

/** The oldest of a worker's open requests: the one its Needs you item stands for. */
function oldestRequest(worker: Pick<Worker, "requests">): Worker["requests"][number] | null {
    let oldest: Worker["requests"][number] | null = null;
    for (const r of worker.requests) if (!oldest || time(r.at) < time(oldest.at)) oldest = r;
    return oldest;
}

/** What a worker is doing now. Live data wins over the saved state (workerState in jarvisModel.ts). */
function liveState(w: Pick<Worker, "state" | "busy" | "requests">): string {
    if (w.requests.length) return "needsInput";
    if (w.busy) return "working";
    return w.state === "needsInput" ? "working" : w.state;
}

/** The keys of everything Needs you shows for these domains, Teams asks, chats and email threads, and S360 items. */
export function needKeys(
    domains: ReadonlyArray<Pick<TodayDomain, "id" | "status" | "workers" | "validation"> & Partial<Pick<TodayDomain, "prComments" | "prBuilds">>>,
    asks: ReadonlyArray<{ id: number }> = [],
    comms: ReadonlyArray<{ key: string }> = [],
    s360: ReadonlyArray<{ key: string }> = [],
): Set<string> {
    const keys = new Set<string>();
    for (const ask of asks) keys.add(`need:teams:${ask.id}`);
    for (const need of comms) keys.add(need.key);
    for (const item of s360) keys.add(item.key);
    for (const domain of domains) {
        for (const worker of domain.workers) {
            const request = oldestRequest(worker);
            if (request) keys.add(`need:req:${worker.sessionId}:${request.id}`);
            else if (domain.status === "open" && liveState(worker) === "error") keys.add(`need:fail:${worker.sessionId}:${worker.stateAt || worker.updatedAt}`);
        }
        if (domain.status !== "open") continue;
        for (const pr of domain.prComments ?? []) if (pr.attention) keys.add(prNeedKey(domain.id, pr));
        for (const pr of domain.prBuilds ?? []) if (pr.attention) keys.add(prBuildNeedKey(domain.id, pr));
        const v = domain.validation;
        if (!v) continue;
        for (const proposal of v.proposals) keys.add(`need:val:${domain.id}:proposal:${proposal.id}`);
        for (const run of v.failures) keys.add(`need:val:${domain.id}:failed:${run.runId}`);
    }
    return keys;
}

/** The Needs you key of a PR's comment review (prNeedKey in jarvisModel.ts gives the same). */
export function prNeedKey(domainId: string, pr: { org: string; prId: number; at: string }): string {
    return `need:pr:${domainId}:${pr.org.toLowerCase()}:${pr.prId}:${pr.at}`;
}

/** The Needs you key of a PR's failed-build review (prBuildNeedKey in jarvisModel.ts gives the same). */
export function prBuildNeedKey(domainId: string, pr: { org: string; prId: number; at: string }): string {
    return `need:ci:${domainId}:${pr.org.toLowerCase()}:${pr.prId}:${pr.at}`;
}
