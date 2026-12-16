import { createHash } from "node:crypto";
import { McpError, type McpClient } from "./mcp-stdio.mjs";
import { s360Link, webLink } from "./s360-link.mjs";

export const S360_READ_LIMITS = { pageSize: 200, maxPages: 10, statusChars: 1_000 };
const SEARCH_TOOL = "search_active_s360_kpi_action_items";
const LINK_TOOL = "generate_s360_item_link";
const THROTTLED = /\b429\b|too ?many ?requests|throttl/i;
export const ALIAS = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/** How an item is the user's: assigned to them, or they're its action owner. */
export type S360Role = "assigned" | "owner";

/** An action item as a read found it. */
export interface S360Seen {
    /** A hash of the KPI, the action item and its target: the same for as long as the item is open. */
    key: string;
    kpiId: string;
    itemId: string;
    /** What the item is on: Person, Service, ... and its id (an alias, a Service Tree id). */
    targetType: string;
    targetId: string;
    title: string;
    /** InSla, ApproachingSla or OutOfSla, as S360 says it. */
    sla: string;
    /** Its due date and ETA, ISO; "" when there's none. */
    due: string;
    eta: string;
    /** The latest status someone wrote on it, and who. */
    status: string;
    statusBy: string;
    assignedTo: string;
    /** The action owner's alias. */
    owner: string;
    /** The service it's on, and its kind of work (ActionItemSubtype). */
    service: string;
    kind: string;
    severity: string;
    /** The KPI's guidance, and the item's ADO work item; "" when there's none. */
    url: string;
    adoUrl: string;
    published: string;
    updated: string;
    roles: S360Role[];
}

// ---- reading what S360 sends --------------------------------------------------------

const str = (value: unknown, max = 300): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** A date S360 sent, as ISO; "" when there's none (null, or a placeholder year). */
function when(value: unknown): string {
    const t = Date.parse(str(value, 60));
    return Number.isFinite(t) && new Date(t).getUTCFullYear() >= 2000 ? new Date(t).toISOString() : "";
}

/** How far along an item is: in SLA (or unknown) 0, approaching 1, out of SLA 2. */
export function slaRank(sla: string): number {
    const s = sla.toLowerCase();
    if (s === "outofsla") return 2;
    if (s === "approachingsla") return 1;
    return 0;
}

export const s360ItemKey = (kpiId: string, itemId: string, targetId: string): string =>
    createHash("sha256").update(`${kpiId}|${itemId}|${targetId}`.toLowerCase()).digest("hex").slice(0, 16);

const obj = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** One action item S360 sent; null when it has no KPI or id to know it by. */
function seenFrom(value: unknown, role: S360Role): S360Seen | null {
    const r = obj(value);
    const kpiId = str(r.KpiId, 100);
    const itemId = str(r.KpiActionItemId, 500);
    if (!kpiId || !itemId) return null;
    const targetId = str(r.TargetId, 200);
    const dims = obj(r.S360Dimensions);
    const custom = obj(r.CustomDimensions);
    const status = typeof r.CurrentStatus === "string" ? r.CurrentStatus.replace(/\s+/g, " ").trim() : "";
    return {
        key: s360ItemKey(kpiId, itemId, targetId),
        kpiId,
        itemId,
        targetType: str(r.TargetType, 40),
        targetId,
        title: str(r.Title) || str(custom.RuleDisplayName) || "(untitled)",
        sla: str(r.SLAState, 40),
        due: when(r.CurrentDueDate) || when(r.OriginalDueDate),
        eta: when(r.CurrentETA),
        status: status.length > S360_READ_LIMITS.statusChars ? `${status.slice(0, S360_READ_LIMITS.statusChars - 1).trimEnd()}…` : status,
        statusBy: str(r.CurrentStatusAuthor, 80),
        assignedTo: str(r.AssignedTo, 80),
        owner: str(dims.ActionOwnerAlias, 80) || str(r.ActionOwnerAlias, 80),
        service: str(custom.ServiceName, 200),
        kind: str(custom.ActionItemSubtype, 120),
        severity: str(dims.Severity, 40),
        url: webLink(r.URL),
        adoUrl: webLink(dims.ADOWorkItemHTMLUrl),
        published: when(r.OriginalPublishTime),
        updated: when(r.LastUpdateTime),
        roles: [role],
    };
}

/** One page of a search: its items, and the cursor to the next page ("" on the last). Throws when S360 said no. */
export function parseS360Page(json: unknown, role: S360Role): { items: S360Seen[]; cursor: string } {
    const body = obj(json);
    if (body.success === false) {
        const e = body.error;
        const why = str(typeof e === "string" ? e : obj(e).message, 300) || str(body.message, 300);
        throw new McpError(why ? `S360: ${why}` : "S360 couldn't list the action items.", THROTTLED.test(why));
    }
    const result = obj(body.result);
    if (!Array.isArray(result.resources)) throw new McpError("S360 sent back something unexpected.");
    const items = result.resources.map((r) => seenFrom(r, role)).filter((s): s is S360Seen => !!s);
    return { items, cursor: typeof result.nextCursor === "string" ? result.nextCursor : "" };
}

/** The items of every search as one list: an item both searches found is one, with both roles. */
export function mergeS360Items(...lists: ReadonlyArray<ReadonlyArray<S360Seen>>): S360Seen[] {
    const byKey = new Map<string, S360Seen>();
    for (const list of lists) {
        for (const item of list) {
            const had = byKey.get(item.key);
            if (!had) {
                byKey.set(item.key, { ...item, roles: [...item.roles] });
                continue;
            }
            const merged = { ...had };
            const fields: Record<string, unknown> = merged;
            for (const [field, value] of Object.entries(item)) if (typeof value === "string" && !fields[field]) fields[field] = value;
            const roles = new Set<S360Role>([...had.roles, ...item.roles]);
            merged.roles = (["assigned", "owner"] as const).filter((r) => roles.has(r));
            byKey.set(item.key, merged);
        }
    }
    return [...byKey.values()];
}

/** The user's alias from their Microsoft 365 profile: the sign-in name before the @. */
export function aliasFrom(json: unknown): string | null {
    const body = obj(json);
    const u = Object.keys(obj(body.user)).length ? obj(body.user) : body;
    for (const value of [u.userPrincipalName, u.mail]) {
        if (typeof value !== "string" || !value.includes("@")) continue;
        const alias = value.trim().split("@")[0].toLowerCase();
        if (ALIAS.test(alias)) return alias;
    }
    return null;
}

/** Every page of one search. Not complete when it ran out of pages, or S360 gave the same cursor twice. */
async function searchAll(client: McpClient, alias: string, role: S360Role, counter: { calls: number }): Promise<{ items: S360Seen[]; complete: boolean }> {
    const items: S360Seen[] = [];
    let cursor = "";
    for (let page = 0; page < S360_READ_LIMITS.maxPages; page++) {
        const request = { ...(role === "assigned" ? { assignedTo: [alias] } : { actionOwners: [alias] }), pageSize: S360_READ_LIMITS.pageSize, ...(cursor ? { cursor } : {}) };
        counter.calls++;
        const next = parseS360Page((await client.call(SEARCH_TOOL, { request, environment: "Production" })).json, role);
        items.push(...next.items);
        if (!next.cursor) return { items, complete: true };
        if (next.cursor === cursor) return { items, complete: false };
        cursor = next.cursor;
    }
    return { items, complete: false };
}

/** A partial read can add items but cannot establish that a previously seen item closed. */
export async function readS360(client: McpClient, alias: string, counter = { calls: 0 }) {
    if (!ALIAS.test(alias)) throw new Error("Expected a Microsoft 365 alias.");
    const lists: S360Seen[][] = [];
    let complete = true;
    let failure: Error | null = null;
    for (const role of ["assigned", "owner"] as const) {
        try {
            const result = await searchAll(client, alias, role, counter);
            lists.push(result.items);
            if (!result.complete) complete = false;
        } catch (error) {
            complete = false;
            failure ??= error instanceof Error ? error : new Error(String(error));
            if (error && typeof error === "object" && "throttled" in error && error.throttled) break;
        }
    }
    if (!lists.length) throw failure ?? new Error("S360 couldn't be read.");
    return { items: mergeS360Items(...lists), complete, failure };
}

export async function readS360Link(client: McpClient, kpiId: string, serviceId?: string): Promise<string> {
    const response = await client.call(LINK_TOOL, { kpiId, ...(serviceId ? { serviceId } : {}) });
    const body = obj(response.json);
    return body.success === false ? "" : s360Link(obj(body.result).url);
}
