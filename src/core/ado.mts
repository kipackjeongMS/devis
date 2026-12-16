import { API, adoJson, enc, getAdoToken as getToken, orgBase, rawRequest, repoBase } from "./ado-http.mjs";

export interface Me {
    id: string;
    name: string;
}

// One reviewer's standing on a PR. `vote` follows ADO's scale:
//   10 approved · 5 approved with suggestions · 0 no vote · -5 waiting · -10 rejected
export interface Reviewer {
    id: string;
    name: string;
    vote: number;
    isRequired: boolean;
    isContainer: boolean; // true = a group/team entry, not an individual
}

export interface Pr {
    org: string;
    id: number;
    mine: boolean;
    authoredByMe: boolean; // I created this PR (a stronger signal than a reviewer match)
    title: string;
    project: string | undefined;
    repo: string | undefined;
    repoId: string | undefined;
    author: string | undefined;
    authorId: string | undefined;
    created: string;
    isDraft: boolean | undefined;
    status: string | undefined; // active | completed | abandoned
    reviewers: Reviewer[];
    myVote: number; // current user's own vote (0 when not an individual reviewer)
    iCommented: boolean; // current user left at least one non-system comment
    plateDismissed?: boolean; // populated by the API from the local preference store
    sourceRef: string;
    targetRef: string;
    url: string;
    headCommit?: string; // the source branch's latest commit, which changes on every push
    pushedAt?: string | null; // last push, filled from the pr-recency cache
    myAt?: string | null; // my last comment or vote, filled from the pr-recency cache
    myKind?: "comment" | "vote" | null;
}

export interface ThreadComment {
    id: number;
    author: string;
    authorId?: string;
    content: string;
    parentCommentId: number;
    published: string | undefined;
}

/** A flattened PR comment carrying the fields the inbox needs to derive events.
 *  `threadId` gives each comment a stable (org, project, repoId, prId, threadId,
 *  id) identity — ADO comment ids are only unique *within* a thread, so the bare
 *  id alone can collide across PRs/threads and must never be used as a
 *  notification key by itself. */
export interface InboxComment {
    id: number;
    threadId: number;
    authorId: string | undefined;
    authorName: string;
    content: string;
    parentCommentId: number;
    published: string | undefined;
    commentType: string | undefined;
}

export interface Thread {
    id: number;
    status: string;
    filePath: string | null;
    line: number | null;
    endLine: number | null;
    side: "right" | "left" | null;
    comments: ThreadComment[];
}

export interface FileEntry {
    path: string;
    changeType: string;
}

export interface Commits {
    source?: string;
    base?: string;
    iteration?: number;
}

export interface PrDetail {
    description: string;
    files: FileEntry[];
    threads: Thread[];
    commits: Commits;
    status: string | undefined; // active | completed | abandoned
    isDraft: boolean | undefined;
    reviewers: Reviewer[];
    myVote: number; // current user's own vote (0 when not an individual reviewer)
    iCommented: boolean; // current user left at least one (non-system) comment
    autoCompleteSetBy?: string; // display name of whoever enabled auto-complete
    completionOptions?: {
        mergeStrategy?: string;
        deleteSourceBranch?: boolean;
        transitionWorkItems?: boolean;
        mergeCommitMessage?: string;
    };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
const _meCache = new Map<string, Me>(); // org -> { id, name }

export async function getMe(org: string): Promise<Me> {
    const cached = _meCache.get(org);
    if (cached) return cached;
    const cd = await adoJson(
        "GET",
        `${orgBase(org)}/_apis/connectionData?api-version=7.1-preview`,
    );
    const u = cd.authenticatedUser || {};
    const me: Me = { id: u.id, name: u.providerDisplayName || u.customDisplayName || "me" };
    _meCache.set(org, me);
    const account = u.properties?.Account?.$value;
    _accountCache.set(org, typeof account === "string" && account ? account : null);
    return me;
}

const _accountCache = new Map<string, string | null>(); // org -> sign-in name, like you@contoso.com

/** The signed-in user's account name in the org (usually their email), or null when ADO doesn't say. */
export async function getMyAccount(org: string): Promise<string | null> {
    if (!_accountCache.has(org)) {
        _meCache.delete(org);
        await getMe(org);
    }
    return _accountCache.get(org) || null;
}

/** Every Azure DevOps organization the signed-in account is a member of, by name. */
export async function listMyOrgs(): Promise<string[]> {
    const vssps = "https://app.vssps.visualstudio.com/_apis";
    const profile = await adoJson("GET", `${vssps}/profile/profiles/me?api-version=7.1`);
    if (typeof profile?.id !== "string" || !profile.id) throw new Error("Azure DevOps didn't say who you're signed in as.");
    const data = await adoJson("GET", `${vssps}/accounts?memberId=${enc(profile.id)}&api-version=7.1`);
    const names = ((data?.value || []) as any[]).map((a) => a?.accountName).filter((n): n is string => typeof n === "string" && !!n);
    return [...new Set(names)].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/** The org's projects, by name. */
export async function listProjects(org: string): Promise<string[]> {
    const names: string[] = [];
    let skip = 0;
    for (let page = 0; page < 20; page++) {
        const data = await adoJson("GET", `${orgBase(org)}/_apis/projects?$top=500&$skip=${skip}&stateFilter=wellFormed&${API}`);
        const value: any[] = data?.value || [];
        for (const p of value) if (typeof p?.name === "string") names.push(p.name);
        if (value.length < 500) break;
        skip += value.length;
    }
    return names.sort((a, b) => a.localeCompare(b));
}

export interface RepoInfo {
    name: string;
    defaultBranch: string | null;
    size: number;
    disabled: boolean;
}

/** A project's git repositories, by name. */
export async function listRepositories(org: string, project: string): Promise<RepoInfo[]> {
    const data = await adoJson("GET", `${orgBase(org)}/${enc(project)}/_apis/git/repositories?${API}`);
    return ((data?.value || []) as any[])
        .filter((r) => typeof r?.name === "string")
        .map((r) => ({
            name: r.name as string,
            defaultBranch: typeof r.defaultBranch === "string" ? r.defaultBranch.replace(/^refs\/heads\//, "") : null,
            size: typeof r.size === "number" ? r.size : 0,
            disabled: !!r.isDisabled,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

/** The URL `git clone` takes for a repo. */
export function repoCloneUrl(org: string, project: string, repo: string): string {
    return `${orgBase(org)}/${enc(project)}/_git/${enc(repo)}`;
}

// Normalize the reviewer list off a raw ADO PR record.
function mapReviewers(pr: any): Reviewer[] {
    return ((pr.reviewers || []) as any[]).map((r) => ({
        id: r.id,
        name: r.displayName || "unknown",
        vote: typeof r.vote === "number" ? r.vote : 0,
        isRequired: !!r.isRequired,
        isContainer: !!r.isContainer,
    }));
}

// The current user's own vote, matched by id (0 when not an individual reviewer).
function myVoteOf(reviewers: Reviewer[], meId: string | undefined): number {
    if (!meId) return 0;
    const mine = reviewers.find((r) => r.id === meId);
    return mine ? mine.vote : 0;
}

// Shape one raw ADO PR record into our Pr, tagging whether it is assigned to me
// and whether I authored it (folded into `mine` so both count as "Me" in the UI).
function mapPr(org: string, pr: any, mine: boolean, meId: string | undefined): Pr {
    const reviewers = mapReviewers(pr);
    const authoredByMe = !!meId && pr.createdBy?.id === meId;
    return {
        org,
        id: pr.pullRequestId,
        mine: mine || authoredByMe,
        authoredByMe,
        title: pr.title,
        project: pr.repository?.project?.name,
        repo: pr.repository?.name,
        repoId: pr.repository?.id,
        author: pr.createdBy?.displayName,
        authorId: pr.createdBy?.id,
        created: pr.creationDate,
        isDraft: pr.isDraft,
        status: pr.status,
        reviewers,
        myVote: myVoteOf(reviewers, meId),
        iCommented: false,
        sourceRef: (pr.sourceRefName || "").replace("refs/heads/", ""),
        targetRef: (pr.targetRefName || "").replace("refs/heads/", ""),
        url: `${orgBase(org)}/${enc(pr.repository?.project?.name || "")}/_git/${enc(
            pr.repository?.name || "",
        )}/pullrequest/${pr.pullRequestId}`,
        headCommit: typeof pr.lastMergeSourceCommit?.commitId === "string" ? pr.lastMergeSourceCommit.commitId : undefined,
    };
}

/** Whether `meId` authored any non-system comment on the PR (one threads fetch). */
export async function hasCommentedOnPr(pr: Pr, meId: string): Promise<boolean> {
    if (!pr.project || !pr.repoId) return false;
    const base = `${repoBase(pr.org, pr.project, pr.repoId)}/pullRequests/${pr.id}`;
    const data = await adoJson("GET", `${base}/threads?${API}`);
    return ((data.value || []) as any[]).some((t) =>
        ((t.comments || []) as any[]).some(
            (c) => c.commentType !== "system" && c.author?.id === meId,
        ),
    );
}

// All active PRs where the current user is a reviewer OR the author, for one org
// (two parallel calls, merged and deduped — a PR can match both).
export async function listAssignedPRs(org: string): Promise<Pr[]> {
    const me = await getMe(org);
    const base = `${orgBase(org)}/_apis/git/pullrequests`;
    const q = `searchCriteria.status=active&$top=200&${API}`;
    const [reviewerData, authoredData] = await Promise.all([
        adoJson("GET", `${base}?searchCriteria.reviewerId=${me.id}&${q}`),
        adoJson("GET", `${base}?searchCriteria.creatorId=${me.id}&${q}`),
    ]);
    const reviewerIds = new Set(
        ((reviewerData.value || []) as any[]).map((pr) => pr.pullRequestId),
    );
    const byId = new Map<number, any>();
    for (const pr of (reviewerData.value || []) as any[]) byId.set(pr.pullRequestId, pr);
    for (const pr of (authoredData.value || []) as any[]) byId.set(pr.pullRequestId, pr);
    const prs = [...byId.values()].map((pr) =>
        mapPr(org, pr, reviewerIds.has(pr.pullRequestId), me.id),
    );
    return prs;
}

// All active PRs in one (org, project), or in one repo of it, each tagged `mine`
// when the current user is a reviewer OR the author. Two parallel calls: the full
// active set, plus the reviewer=me subset. reviewer=me matches only a direct
// assignment; ADO doesn't expand group or team reviewers. The full set already
// contains PRs I authored, so mapPr folds those in too.
export async function listActivePRs(org: string, project: string, repo?: string): Promise<Pr[]> {
    const me = await getMe(org);
    const base = activePrBase(org, project, repo);
    const q = `searchCriteria.status=active&$top=${ACTIVE_PR_PAGE}&${API}`;
    const [allData, mineData] = await Promise.all([
        adoJson("GET", `${base}?${q}`),
        adoJson("GET", `${base}?searchCriteria.reviewerId=${me.id}&${q}`),
    ]);
    const mineIds = new Set(((mineData.value || []) as any[]).map((pr) => pr.pullRequestId));
    const prs = ((allData.value || []) as any[]).map((pr) =>
        mapPr(org, pr, mineIds.has(pr.pullRequestId), me.id),
    );
    return prs;
}

/** Resolve one PR directly for a canvas deep-link, independent of list filters. */
export async function getPrSummary(
    org: string,
    project: string,
    repoId: string,
    prId: string | number,
): Promise<Pr> {
    const [me, raw] = await Promise.all([
        getMe(org),
        adoJson("GET", `${repoBase(org, project, repoId)}/pullRequests/${prId}?${API}`),
    ]);
    if (
        !raw ||
        typeof raw.pullRequestId !== "number" ||
        !raw.repository ||
        typeof raw.repository.id !== "string"
    ) {
        throw new Error("ADO returned an invalid PR summary");
    }
    const assignedDirectly = ((raw.reviewers || []) as any[]).some((r) => r.id === me.id);
    return mapPr(org, raw, assignedDirectly, me.id);
}

/** How many active PRs listActivePRs reads per project or repo; a full page means there are older ones. */
export const ACTIVE_PR_PAGE = 200;
const OLDER_PR_PAGE = 100;

/** The pull requests endpoint for a project, or for one repo (by name) in it. */
function activePrBase(org: string, project: string, repo?: string): string {
    const scope = repo ? `git/repositories/${enc(repo)}/pullrequests` : "git/pullrequests";
    return `${orgBase(org)}/${enc(project)}/_apis/${scope}`;
}

/** The next page of a project's (or repo's) active PRs past the first `skip`, for loading older PRs on demand. */
export async function listOlderActivePRs(
    org: string,
    project: string,
    skip: number,
    repo?: string,
): Promise<{ prs: Pr[]; more: boolean }> {
    const me = await getMe(org);
    const base = activePrBase(org, project, repo);
    const data = await adoJson(
        "GET",
        `${base}?searchCriteria.status=active&$top=${OLDER_PR_PAGE}&$skip=${Math.max(0, Math.floor(skip))}&${API}`,
    );
    const value = (data?.value || []) as any[];
    // Without the reviewer=me query, only a direct assignment marks a PR mine.
    const prs = value.map((pr) =>
        mapPr(org, pr, ((pr.reviewers || []) as any[]).some((r) => r.id === me.id), me.id),
    );
    return { prs, more: value.length >= OLDER_PR_PAGE };
}

/** A PR's raw comment threads, system threads included. */
export async function getPrThreadsRaw(pr: Pr): Promise<any[]> {
    if (!pr.project || !pr.repoId) return [];
    const data = await adoJson("GET", `${repoBase(pr.org, pr.project, pr.repoId)}/pullRequests/${pr.id}/threads?${API}`);
    return (data?.value || []) as any[];
}

/** When the PR's latest iteration (push) was created, in epoch ms, or null. */
export async function getPrLastPushAt(pr: Pr): Promise<number | null> {
    if (!pr.project || !pr.repoId) return null;
    const data = await adoJson("GET", `${repoBase(pr.org, pr.project, pr.repoId)}/pullRequests/${pr.id}/iterations?${API}`);
    let latest: number | null = null;
    for (const it of (data?.value || []) as any[]) {
        const at = Date.parse(it?.createdDate);
        if (Number.isFinite(at) && (latest == null || at > latest)) latest = at;
    }
    return latest;
}

// All active PRs the current user AUTHORED, for one org (the set where peer
// comments matter most — used by the notification inbox poll).
export async function listAuthoredPRs(org: string): Promise<Pr[]> {
    const me = await getMe(org);
    const base = `${orgBase(org)}/_apis/git/pullrequests`;
    const q = `searchCriteria.status=active&searchCriteria.creatorId=${me.id}&$top=100&${API}`;
    const data = await adoJson("GET", `${base}?${q}`);
    return ((data.value || []) as any[]).map((pr) => mapPr(org, pr, false, me.id));
}

// Flatten a PR's comment threads into a single comment list carrying author id,
// timestamp, and type — the raw material the inbox diffs against its watermark.
export async function getPrThreads(
    org: string,
    project: string,
    repoId: string,
    prId: string | number,
): Promise<InboxComment[]> {
    const base = `${repoBase(org, project, repoId)}/pullRequests/${prId}`;
    const data = await adoJson("GET", `${base}/threads?${API}`);
    const out: InboxComment[] = [];
    for (const t of (data.value || []) as any[]) {
        for (const c of (t.comments || []) as any[]) {
            out.push({
                id: c.id,
                threadId: t.id,
                authorId: c.author?.id,
                authorName: c.author?.displayName || "unknown",
                content: c.content || "",
                parentCommentId: c.parentCommentId || 0,
                published: c.publishedDate,
                commentType: c.commentType,
            });
        }
    }
    return out;
}

// PR detail: changed files (latest iteration) + threads (comments). Diffs are lazy.
export async function getPrDetail(org: string, project: string, repoId: string, prId: string | number): Promise<PrDetail> {
    const base = `${repoBase(org, project, repoId)}/pullRequests/${prId}`;
    // Identity + PR object (description, status, reviewers) + iterations, in parallel.
    const [me, prObj, iters] = await Promise.all([
        getMe(org),
        adoJson("GET", `${base}?${API}`).catch(() => null),
        adoJson("GET", `${base}/iterations?${API}`),
    ]);
    const description = (prObj && prObj.description) || "";
    const reviewers = prObj ? mapReviewers(prObj) : [];
    const status: string | undefined = prObj?.status;
    const isDraft: boolean | undefined = prObj?.isDraft;
    const myVote = myVoteOf(reviewers, me.id);
    const autoCompleteSetBy: string | undefined = prObj?.autoCompleteSetBy?.displayName || undefined;
    const completionOptions = prObj?.completionOptions
        ? {
              mergeStrategy: prObj.completionOptions.mergeStrategy,
              deleteSourceBranch: prObj.completionOptions.deleteSourceBranch,
              transitionWorkItems: prObj.completionOptions.transitionWorkItems,
              mergeCommitMessage: prObj.completionOptions.mergeCommitMessage,
          }
        : undefined;
    const last = (iters.value || [])[iters.value.length - 1];
    if (!last)
        return {
            description, files: [], threads: [], commits: {},
            status, isDraft, reviewers, myVote, iCommented: false,
            autoCompleteSetBy, completionOptions,
        };
    const src = last.sourceRefCommit?.commitId;
    const mbase = last.commonRefCommit?.commitId;

    const changesData = await adoJson(
        "GET",
        `${base}/iterations/${last.id}/changes?${API}`,
    );
    const files: FileEntry[] = ((changesData.changeEntries || []) as any[])
        .filter((c) => c.item && c.item.path && !c.item.isFolder)
        .map((c) => ({ path: c.item.path, changeType: c.changeType }));

    const threadsData = await adoJson("GET", `${base}/threads?${API}`);
    // "I commented" = the current user authored at least one non-system comment.
    const iCommented = ((threadsData.value || []) as any[]).some((t) =>
        ((t.comments || []) as any[]).some(
            (c) => c.commentType !== "system" && c.author?.id === me.id,
        ),
    );
    const threads: Thread[] = ((threadsData.value || []) as any[])
        .map((t) => normalizeThread(t))
        .filter((t) => t.comments.length > 0);

    return {
        description,
        files,
        threads,
        commits: { source: src, base: mbase, iteration: last.id },
        status,
        isDraft,
        reviewers,
        myVote,
        iCommented,
        autoCompleteSetBy,
        completionOptions,
    };
}

export function normalizeThread(t: any): Thread {
    const ctx = t.threadContext || {};
    const comments: ThreadComment[] = ((t.comments || []) as any[])
        .filter((c) => c.commentType !== "system")
        .filter((c) => (c.content || "").trim().length > 0)
        .map((c) => ({
            id: c.id,
            author: c.author?.displayName || "unknown",
            authorId: c.author?.id,
            content: c.content || "",
            parentCommentId: c.parentCommentId || 0,
            published: c.publishedDate,
        }));
    return {
        id: t.id,
        status: t.status || "active",
        filePath: ctx.filePath || null,
        line:
            ctx.rightFileStart?.line ??
            ctx.leftFileStart?.line ??
            null,
        endLine:
            ctx.rightFileEnd?.line ??
            ctx.leftFileEnd?.line ??
            null,
        side: ctx.rightFileStart ? "right" : ctx.leftFileStart ? "left" : null,
        comments,
    };
}

// ---------------------------------------------------------------------------
// Work items
// ---------------------------------------------------------------------------
export interface WorkItemInfo {
    org: string;
    project: string;
    id: number;
    title: string;
    type: string;
    state: string;
    url: string;
    parentId: number | null;
}

const WORK_ITEM_FIELDS = ["System.Title", "System.WorkItemType", "System.State", "System.TeamProject", "System.Parent"];

/** Work items by id, in one org. Ids that do not exist (or are not visible) are left out. */
export async function getWorkItems(org: string, ids: number[], timeoutMs?: number): Promise<WorkItemInfo[]> {
    const wanted = [...new Set(ids.filter((id) => Number.isSafeInteger(id) && id > 0))];
    const out: WorkItemInfo[] = [];
    for (let i = 0; i < wanted.length; i += 200) {
        const chunk = wanted.slice(i, i + 200);
        const data = await adoJson(
            "GET",
            `${orgBase(org)}/_apis/wit/workitems?ids=${chunk.join(",")}&fields=${enc(WORK_ITEM_FIELDS.join(","))}&errorPolicy=omit&${API}`,
            undefined,
            timeoutMs,
        );
        for (const item of data?.value || []) {
            if (!item || typeof item.id !== "number") continue;
            const f = item.fields || {};
            const project = String(f["System.TeamProject"] || "");
            const parent = Number(f["System.Parent"]);
            out.push({
                org,
                project,
                id: item.id,
                title: String(f["System.Title"] || `Work item ${item.id}`),
                type: String(f["System.WorkItemType"] || "Work item"),
                state: String(f["System.State"] || ""),
                url: `${orgBase(org)}/${enc(project)}/_workitems/edit/${item.id}`,
                parentId: Number.isSafeInteger(parent) && parent > 0 ? parent : null,
            });
        }
    }
    return out;
}

/** HTML from a rich-text work item field as plain text, keeping its line breaks and list items. */
export function htmlToText(html: string): string {
    const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
    return html
        .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<li[^>]*>/gi, "\n- ")
        .replace(/<\/(p|div|li|ul|ol|h[1-6]|tr|table|blockquote|pre)>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
            if (code[0] === "#") {
                const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
                return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
            }
            return entities[code.toLowerCase()] ?? whole;
        })
        .replace(/[ \t\u00a0]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

const DESCRIPTION_FIELDS = ["System.Description", "Microsoft.VSTS.TCM.ReproSteps", "Microsoft.VSTS.Common.AcceptanceCriteria"];

/** A work item's description as plain text: its Description, a bug's repro steps, and its acceptance criteria. */
export async function getWorkItemDescription(org: string, id: number): Promise<string> {
    const data = await adoJson(
        "GET",
        `${orgBase(org)}/_apis/wit/workitems?ids=${id}&fields=${enc(DESCRIPTION_FIELDS.join(","))}&errorPolicy=omit&${API}`,
    );
    const f = data?.value?.[0]?.fields || {};
    const parts: string[] = [];
    const description = htmlToText(String(f["System.Description"] || ""));
    const repro = htmlToText(String(f["Microsoft.VSTS.TCM.ReproSteps"] || ""));
    const criteria = htmlToText(String(f["Microsoft.VSTS.Common.AcceptanceCriteria"] || ""));
    if (description) parts.push(description);
    if (repro) parts.push(`Repro steps:\n${repro}`);
    if (criteria) parts.push(`Acceptance criteria:\n${criteria}`);
    return parts.join("\n\n");
}

// Interactive work item lookups give up sooner than other calls.
const WORK_ITEM_LOOKUP_TIMEOUT_MS = 15_000;

/** States that mean a work item is finished, across the Agile, Scrum, CMMI and Basic processes. */
export const FINISHED_WORK_ITEM_STATES = ["Closed", "Done", "Removed", "Resolved", "Completed", "Cut"];

/** A work item as the New domain picker lists it. */
export type WorkItemSummary = Omit<WorkItemInfo, "parentId">;

const wiqlString = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/** WIQL for your open work items in `projects`, the most recently changed first. */
export function assignedWorkItemsWiql(projects: string[]): string {
    return (
        "SELECT [System.Id] FROM WorkItems" +
        ` WHERE [System.TeamProject] IN (${projects.map(wiqlString).join(", ")})` +
        " AND [System.AssignedTo] = @Me" +
        ` AND [System.State] NOT IN (${FINISHED_WORK_ITEM_STATES.map(wiqlString).join(", ")})` +
        " ORDER BY [System.ChangedDate] DESC"
    );
}

/**
 * What's typed, as Work Item Search text: plain words, the last one also matching as a prefix
 * while it's still being typed, and finished items left out. Search syntax in what's typed
 * (filters like s:Closed, AND/OR/NOT, quotes) is taken as words. "" when nothing searchable is left.
 */
export function workItemSearchText(input: string): string {
    const words = input
        .toLowerCase()
        .replace(/[^\p{L}\p{N}._]+/gu, " ")
        .split(" ")
        .filter((w) => /[\p{L}\p{N}]/u.test(w))
        .slice(0, 12);
    if (!words.length) return "";
    const last = words.length - 1;
    if (words[last].length >= 3 && !/\s$/.test(input)) words[last] += "*";
    return `(${words.join(" ")}) ${FINISHED_WORK_ITEM_STATES.map((s) => `NOT s:${s}`).join(" ")}`;
}

/** Your open work items in `projects` of one org, the most recently changed first. */
export async function getAssignedWorkItems(org: string, projects: string[], top = 20): Promise<WorkItemSummary[]> {
    if (!projects.length) return [];
    const data = await adoJson(
        "POST",
        `${orgBase(org)}/_apis/wit/wiql?$top=${top}&${API}`,
        { query: assignedWorkItemsWiql(projects) },
        WORK_ITEM_LOOKUP_TIMEOUT_MS,
    );
    const ids: number[] = (data?.workItems || []).map((w: any) => Number(w?.id)).filter((id: number) => Number.isSafeInteger(id) && id > 0);
    const byId = new Map((await getWorkItems(org, ids, WORK_ITEM_LOOKUP_TIMEOUT_MS)).map((w) => [w.id, w]));
    return ids.flatMap((id) => {
        const w = byId.get(id);
        if (!w) return [];
        const { parentId: _, ...summary } = w;
        return [summary];
    });
}

/** Work Item Search over titles, descriptions and the rest, best match first, in `projects` of one org. */
export async function searchWorkItems(org: string, projects: string[], text: string, top = 20): Promise<WorkItemSummary[]> {
    const searchText = workItemSearchText(text);
    if (!projects.length || !searchText) return [];
    const data = await adoJson(
        "POST",
        `https://almsearch.dev.azure.com/${enc(org)}/_apis/search/workitemsearchresults?${API}`,
        { searchText, $skip: 0, $top: top, filters: { "System.TeamProject": projects }, includeFacets: false },
        WORK_ITEM_LOOKUP_TIMEOUT_MS,
    );
    const out: WorkItemSummary[] = [];
    for (const r of data?.results || []) {
        const f = r?.fields || {};
        const id = Number(f["system.id"]);
        if (!Number.isSafeInteger(id) || id <= 0) continue;
        const project = String(r?.project?.name || f["system.teamproject"] || "");
        out.push({
            org,
            project,
            id,
            title: String(f["system.title"] || `Work item ${id}`),
            type: String(f["system.workitemtype"] || "Work item"),
            state: String(f["system.state"] || ""),
            url: `${orgBase(org)}/${enc(project)}/_workitems/edit/${id}`,
        });
    }
    return out;
}

// ---------------------------------------------------------------------------
// PRs by ID, work item and branch
// ---------------------------------------------------------------------------

/** One PR as ADO returns it, or null when it doesn't exist (or isn't visible). */
export async function getPullRequestRaw(org: string, project: string, repo: string, prId: number): Promise<any | null> {
    const token = await getToken();
    const r = await rawRequest("GET", `${repoBase(org, project, repo)}/pullRequests/${prId}?${API}`, { token });
    if (r.status === 404) return null;
    if (r.status < 200 || r.status >= 300) throw new Error(`ADO GET ${r.status}: ${r.text.slice(0, 300)}`);
    const raw = r.text ? JSON.parse(r.text) : null;
    return raw && typeof raw.pullRequestId === "number" ? raw : null;
}

/** A PR by its number alone (numbers are unique in an organization), or null when it isn't there. */
export async function getPullRequestById(org: string, prId: number): Promise<any | null> {
    const token = await getToken();
    const r = await rawRequest("GET", `${orgBase(org)}/_apis/git/pullrequests/${enc(String(prId))}?${API}`, { token });
    if (r.status === 404) return null;
    if (r.status < 200 || r.status >= 300) throw new Error(`ADO GET ${r.status}: ${r.text.slice(0, 300)}`);
    const raw = r.text ? JSON.parse(r.text) : null;
    return raw && typeof raw.pullRequestId === "number" ? raw : null;
}

export interface WorkItemPrLink {
    projectId: string;
    repoId: string;
    prId: number;
}

/** A work item's fields and the pull requests linked to it in ADO. Null when it doesn't exist. */
export async function getWorkItemPrLinks(
    org: string,
    id: number,
): Promise<{ item: WorkItemInfo; prs: WorkItemPrLink[] } | null> {
    const token = await getToken();
    const r = await rawRequest("GET", `${orgBase(org)}/_apis/wit/workitems/${id}?$expand=relations&${API}`, { token });
    if (r.status === 404) return null;
    if (r.status < 200 || r.status >= 300) throw new Error(`ADO GET ${r.status}: ${r.text.slice(0, 300)}`);
    const data = JSON.parse(r.text || "{}");
    const f = data.fields || {};
    const project = String(f["System.TeamProject"] || "");
    const parent = Number(f["System.Parent"]);
    const item: WorkItemInfo = {
        org,
        project,
        id,
        title: String(f["System.Title"] || `Work item ${id}`),
        type: String(f["System.WorkItemType"] || "Work item"),
        state: String(f["System.State"] || ""),
        url: `${orgBase(org)}/${enc(project)}/_workitems/edit/${id}`,
        parentId: Number.isSafeInteger(parent) && parent > 0 ? parent : null,
    };
    const prs: WorkItemPrLink[] = [];
    for (const rel of (data.relations || []) as any[]) {
        const link = parsePrArtifactLink(rel?.url);
        if (rel?.rel === "ArtifactLink" && link) prs.push(link);
    }
    return { item, prs };
}

/** "vstfs:///Git/PullRequestId/{projectId}%2F{repoId}%2F{prId}" → its parts. */
export function parsePrArtifactLink(url: unknown): WorkItemPrLink | null {
    if (typeof url !== "string") return null;
    const m = /^vstfs:\/\/\/Git\/PullRequestId\/(.+)$/i.exec(url.trim());
    if (!m) return null;
    let parts: string[];
    try {
        parts = decodeURIComponent(m[1]).split("/");
    } catch {
        return null;
    }
    const prId = Number(parts[2]);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !Number.isSafeInteger(prId) || prId < 1) return null;
    return { projectId: parts[0], repoId: parts[1], prId };
}

/** PRs from one source branch, opened by one person, any status, newest first. */
export async function listBranchPrs(org: string, project: string, repo: string, branch: string, creatorId: string): Promise<any[]> {
    const q =
        `searchCriteria.sourceRefName=${enc(`refs/heads/${branch}`)}&searchCriteria.creatorId=${enc(creatorId)}` +
        `&searchCriteria.status=all&$top=20&${API}`;
    const data = await adoJson("GET", `${repoBase(org, project, repo)}/pullrequests?${q}`);
    return ((data?.value || []) as any[]).filter((pr) => pr && typeof pr.pullRequestId === "number");
}

export interface PrChecks {
    passed: number;
    failed: number;
    running: number;
    total: number;
    /** Names of the blocking checks that failed, like "Build" or "Minimum number of reviewers". */
    failing: string[];
}

/** The PR's blocking branch policies (builds, reviewers, linked work items…), summed up. */
export async function getPrChecks(org: string, projectId: string, prId: number): Promise<PrChecks> {
    const artifact = `vstfs:///CodeReview/CodeReviewId/${projectId}/${prId}`;
    const data = await adoJson(
        "GET",
        `${orgBase(org)}/${enc(projectId)}/_apis/policy/evaluations?artifactId=${enc(artifact)}&api-version=7.1-preview.1`,
    );
    const out: PrChecks = { passed: 0, failed: 0, running: 0, total: 0, failing: [] };
    for (const e of (data?.value || []) as any[]) {
        const config = e?.configuration || {};
        if (config.isEnabled === false || config.isBlocking === false) continue;
        const status = String(e?.status || "");
        if (status === "notApplicable") continue;
        out.total++;
        if (status === "approved") out.passed++;
        else if (status === "rejected" || status === "broken") {
            out.failed++;
            const name = String(config.settings?.displayName || config.type?.displayName || "A check");
            if (!out.failing.includes(name)) out.failing.push(name);
        } else out.running++;
    }
    return out;
}

/** A PR's comment threads, deleted ones and system notes left out (each thread keeps its human comments). */
export async function listPrThreads(org: string, project: string, repoId: string, prId: number): Promise<Thread[]> {
    const data = await adoJson("GET", `${repoBase(org, project, repoId)}/pullRequests/${prId}/threads?${API}`);
    return ((data?.value || []) as any[])
        .filter((t) => t && !t.isDeleted)
        .map((t) => normalizeThread(t))
        .filter((t) => t.comments.length > 0);
}

/** Comment threads people still need to resolve (active or pending), system notes left out. */
export async function countUnresolvedThreads(org: string, project: string, repoId: string, prId: number): Promise<number> {
    const data = await adoJson("GET", `${repoBase(org, project, repoId)}/pullRequests/${prId}/threads?${API}`);
    return ((data?.value || []) as any[]).filter((t) => {
        if (!t || t.isDeleted) return false;
        if (t.status !== "active" && t.status !== "pending") return false;
        const first = (t.comments || [])[0];
        return !!first && first.commentType !== "system";
    }).length;
}
