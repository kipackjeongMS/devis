import { getMe, normalizeThread, type Thread } from "./core/ado.mjs";
import { API, adoJson, adoText, enc, getAdoToken as getToken, orgBase, rawRequest, repoBase } from "./core/ado-http.mjs";
import {
    mapRepositoryResources,
    mapRunParameters,
    pipelineRunBody,
    runToBuild,
    type BuildInfo,
    type PipelineResource,
    type RepositoryResource,
    type ResourcePin,
    type RunParameter,
} from "./pipeline-graph.mjs";
import {
    buildLifecyclePatch,
    type CompletionOptionsInput,
    type LifecycleAction,
    type ThreadStatus,
    type Vote,
} from "./pr-actions.mjs";

export * from "./core/ado.mjs";
export { ADO_RESOURCE, getAdoToken } from "./core/ado-http.mjs";

export interface DiffOp {
    t: "ctx" | "del" | "add";
    text: string;
    o: number | null;
    nn: number | null;
}

export type Hunk = DiffOp[];

export interface Diff {
    hunks?: Hunk[];
    tooLarge?: boolean;
    oldCount?: number;
    newCount?: number;
}

export interface CreateThreadInput {
    filePath: string;
    line: number | string;
    endLine?: number | string | null;
    side?: string | null;
    content: string;
}

// Lazy per-file diff: fetch both sides and compute a line diff with context folding.
export async function getFileDiff(
    org: string,
    project: string,
    repoId: string,
    path: string,
    srcCommit: string,
    baseCommit: string,
    changeType: string,
): Promise<Diff> {
    const itemUrl = (commit: string): string =>
        `${repoBase(org, project, repoId)}/items?path=${enc(path)}` +
        `&versionDescriptor.version=${commit}` +
        `&versionDescriptor.versionType=commit&${API}`;

    let oldText = "";
    let newText = "";
    const ct = (changeType || "").toLowerCase();
    if (!ct.includes("add") && baseCommit) oldText = (await adoText(itemUrl(baseCommit))) || "";
    if (!ct.includes("delete") && srcCommit) newText = (await adoText(itemUrl(srcCommit))) || "";

    const MAX = 6000; // keep it light; huge files fall back to a notice
    const oldLines = oldText.length ? oldText.split(/\r?\n/) : [];
    const newLines = newText.length ? newText.split(/\r?\n/) : [];
    if (oldLines.length > MAX || newLines.length > MAX) {
        return { tooLarge: true, oldCount: oldLines.length, newCount: newLines.length };
    }
    return { hunks: diffLines(oldLines, newLines) };
}

/** The raw ADO comment JSON returned by a POST /comments call. Field names
 *  mirror ADO's wire shape exactly (the web client already reads them that
 *  way); `author.id` is what lets the inbox attribute the new comment to the
 *  current user without a second round-trip. */
export interface PostedComment {
    id: number;
    author?: { id?: string; displayName?: string };
    publishedDate?: string;
    parentCommentId?: number;
    content?: string;
    commentType?: string;
}

export async function postReply(
    org: string,
    project: string,
    repoId: string,
    prId: string | number,
    threadId: string | number,
    content: string,
    parentCommentId: number,
): Promise<PostedComment> {
    const url =
        `${repoBase(org, project, repoId)}/pullRequests/${prId}` +
        `/threads/${threadId}/comments?${API}`;
    const body = { content, parentCommentId: parentCommentId || 0, commentType: "text" };
    return adoJson("POST", url, body);
}

// Create a new line-anchored thread on a PR (a fresh code comment).
export async function createThread(
    org: string,
    project: string,
    repoId: string,
    prId: string | number,
    { filePath, line, endLine, side, content }: CreateThreadInput,
): Promise<Thread> {
    const url =
        `${repoBase(org, project, repoId)}/pullRequests/${prId}/threads?${API}`;
    const ln = Number(line);
    const lnEnd = endLine != null ? Number(endLine) : ln;
    const start = { line: ln, offset: 1 };
    const end = { line: lnEnd, offset: 1 };
    const threadContext: {
        filePath: string;
        leftFileStart?: { line: number; offset: number };
        leftFileEnd?: { line: number; offset: number };
        rightFileStart?: { line: number; offset: number };
        rightFileEnd?: { line: number; offset: number };
    } = { filePath };
    if (side === "left") {
        threadContext.leftFileStart = start;
        threadContext.leftFileEnd = end;
    } else {
        threadContext.rightFileStart = start;
        threadContext.rightFileEnd = end;
    }
    const body = {
        comments: [{ parentCommentId: 0, content, commentType: "text" }],
        status: "active",
        threadContext,
    };
    const created = await adoJson("POST", url, body);
    return normalizeThread(created);
}

/** Create a PR-level thread without attaching it to a file or diff line. */
export async function createGeneralThread(
    org: string,
    project: string,
    repoId: string,
    prId: string | number,
    content: string,
): Promise<Thread> {
    const url =
        `${repoBase(org, project, repoId)}/pullRequests/${prId}/threads?${API}`;
    const created = await adoJson("POST", url, {
        comments: [{ parentCommentId: 0, content, commentType: "text" }],
        status: "active",
    });
    return normalizeThread(created);
}

/** Resolve or reactivate a comment thread. */
export async function updateThreadStatus(
    org: string,
    project: string,
    repoId: string,
    prId: string | number,
    threadId: string | number,
    status: ThreadStatus | "wontFix" | "byDesign" | "closed",
): Promise<{ id: number; status: string }> {
    const url = `${repoBase(org, project, repoId)}/pullRequests/${enc(String(prId))}/threads/${enc(String(threadId))}?${API}`;
    const updated = await adoJson("PATCH", url, { status });
    return { id: updated?.id ?? Number(threadId), status: updated?.status || status };
}

/** Cast the current user's vote; ADO adds them as a reviewer if needed. */
export async function setMyVote(
    org: string,
    project: string,
    repoId: string,
    prId: string | number,
    vote: Vote,
): Promise<{ vote: number }> {
    const me = await getMe(org);
    const url = `${repoBase(org, project, repoId)}/pullRequests/${enc(String(prId))}/reviewers/${enc(me.id)}?${API}`;
    const updated = await adoJson("PUT", url, { vote });
    return { vote: typeof updated?.vote === "number" ? updated.vote : vote };
}

/** Complete, auto-complete, draft, abandon, or reactivate a PR. */
export async function updatePrLifecycle(
    org: string,
    project: string,
    repoId: string,
    prId: string | number,
    action: LifecycleAction,
    options?: CompletionOptionsInput,
): Promise<{ status?: string; isDraft?: boolean }> {
    const url = `${repoBase(org, project, repoId)}/pullRequests/${enc(String(prId))}?${API}`;
    const me = await getMe(org);
    // Completing must name the exact source commit the user saw, so ADO refuses a stale merge.
    const lastMergeSourceCommit =
        action === "complete" ? (await adoJson("GET", url))?.lastMergeSourceCommit?.commitId : undefined;
    const body = buildLifecyclePatch(action, { options, lastMergeSourceCommit, meId: me.id });
    const updated = await adoJson("PATCH", url, body);
    return { status: updated?.status, isDraft: updated?.isDraft };
}

// ---------------------------------------------------------------------------
// Build pipelines (definitions + builds) for pipeline chains
// ---------------------------------------------------------------------------
export interface PipelineDefinition {
    org: string;
    project: string;
    id: number;
    name: string;
    path: string;
    url: string;
    queueStatus: "enabled" | "paused" | "disabled";
    latest: { status?: string; result?: string; buildNumber?: string; finishTime?: string } | null;
}

const QUEUE_STATUS = ["enabled", "paused", "disabled"] as const;
const MAX_DEFINITION_PAGES = 5;

function mapBuild(b: any): BuildInfo {
    return {
        id: Number(b?.id),
        buildNumber: b?.buildNumber,
        status: b?.status,
        result: b?.result,
        url: b?._links?.web?.href,
        startTime: b?.startTime,
        finishTime: b?.finishTime,
    };
}

function mapDefinition(org: string, project: string, d: any): PipelineDefinition {
    const raw = d.queueStatus;
    const queueStatus = typeof raw === "number" ? (QUEUE_STATUS[raw] ?? "enabled") : QUEUE_STATUS.includes(raw) ? raw : "enabled";
    const latest = d.latestCompletedBuild || d.latestBuild;
    return {
        org,
        project,
        id: Number(d.id),
        name: String(d.name || `Pipeline ${d.id}`),
        path: String(d.path || "\\"),
        url: d._links?.web?.href || `${orgBase(org)}/${enc(project)}/_build?definitionId=${enc(String(d.id))}`,
        queueStatus,
        latest: latest
            ? {
                  status: latest.status,
                  result: latest.result,
                  buildNumber: latest.buildNumber,
                  finishTime: latest.finishTime,
              }
            : null,
    };
}

/** Build definitions in one project, name-sorted, following continuation tokens. */
export async function listBuildDefinitions(org: string, project: string): Promise<PipelineDefinition[]> {
    const token = await getToken();
    const base =
        `${orgBase(org)}/${enc(project)}/_apis/build/definitions?${API}` +
        "&queryOrder=definitionNameAscending&includeLatestBuilds=true&$top=1000";
    const out: PipelineDefinition[] = [];
    let continuation = "";
    for (let page = 0; page < MAX_DEFINITION_PAGES; page++) {
        const url = continuation ? `${base}&continuationToken=${enc(continuation)}` : base;
        const r = await rawRequest("GET", url, { token });
        if (r.status < 200 || r.status >= 300) throw new Error(`ADO GET ${r.status}: ${r.text.slice(0, 500)}`);
        const data = r.text ? JSON.parse(r.text) : {};
        for (const d of (data.value || []) as any[]) out.push(mapDefinition(org, project, d));
        const next = r.headers["x-ms-continuationtoken"];
        continuation = (Array.isArray(next) ? next[0] : next) || "";
        if (!continuation) break;
    }
    return out;
}

const buildsBase = (org: string, project: string): string => `${orgBase(org)}/${enc(project)}/_apis/build/builds`;

/** Queue a build of one definition; a blank branch uses the pipeline's default. */
export async function queueBuild(
    org: string,
    project: string,
    definitionId: number,
    sourceBranch?: string,
): Promise<BuildInfo> {
    const body: Record<string, unknown> = { definition: { id: definitionId } };
    if (sourceBranch) body.sourceBranch = sourceBranch;
    return mapBuild(await adoJson("POST", `${buildsBase(org, project)}?${API}`, body));
}

export async function getBuild(org: string, project: string, buildId: number): Promise<BuildInfo> {
    return mapBuild(await adoJson("GET", `${buildsBase(org, project)}/${enc(String(buildId))}?${API}`));
}

export async function cancelBuild(org: string, project: string, buildId: number): Promise<BuildInfo> {
    const url = `${buildsBase(org, project)}/${enc(String(buildId))}?${API}`;
    return mapBuild(await adoJson("PATCH", url, { status: "cancelling" }));
}

export interface DefinitionInfo {
    /** YAML pipelines take runtime parameters and pipeline resources; classic ones don't. */
    yaml: boolean;
    projectId: string;
    defaultBranch: string;
    name: string;
    path: string;
    projectName: string;
    queueStatus: "enabled" | "paused" | "disabled";
    /** The repository the pipeline builds; `type` is "TfsGit" for Azure Repos. */
    repository: { id: string; name: string; type: string } | null;
}

export async function getDefinitionInfo(org: string, project: string, definitionId: number): Promise<DefinitionInfo> {
    const d = await adoJson("GET", `${orgBase(org)}/${enc(project)}/_apis/build/definitions/${enc(String(definitionId))}?${API}`);
    const raw = d?.queueStatus;
    const queueStatus = typeof raw === "number" ? (QUEUE_STATUS[raw] ?? "enabled") : QUEUE_STATUS.includes(raw) ? raw : "enabled";
    const repo = d?.repository;
    return {
        yaml: Number(d?.process?.type) === 2,
        projectId: String(d?.project?.id || ""),
        defaultBranch: String(repo?.defaultBranch || ""),
        name: String(d?.name || `Pipeline ${definitionId}`),
        path: String(d?.path || "\\"),
        projectName: String(d?.project?.name || project),
        queueStatus,
        repository: repo?.id ? { id: String(repo.id), name: String(repo.name || ""), type: String(repo.type || "") } : null,
    };
}

/** Whether a branch exists in an Azure Repos repository. */
export async function branchExists(org: string, project: string, repoId: string, branch: string): Promise<boolean> {
    const name = branch.replace(/^refs\/heads\//, "");
    const data = await adoJson("GET", `${repoBase(org, project, repoId)}/refs?filter=${enc(`heads/${name}`)}&${API}`);
    return ((data?.value || []) as any[]).some((r) => r?.name === `refs/heads/${name}`);
}

export interface BuildFailure {
    /** The failed step, job or stage, like "Run smoke tests". */
    name: string;
    type: string;
    /** The first error messages ADO recorded for it. */
    errors: string[];
    logUrl: string | null;
    /** The step's log, for getBuildLogTail. */
    logId: number | null;
}

/** What failed in a build: the failed steps first, each with its first errors and log. */
export async function getBuildFailures(org: string, project: string, buildId: number): Promise<BuildFailure[]> {
    const data = await adoJson("GET", `${buildsBase(org, project)}/${enc(String(buildId))}/timeline?${API}`);
    const failed = ((data?.records || []) as any[]).filter((r) => r?.result === "failed" || r?.result === "canceled");
    const rank = (t: string) => (t === "Task" ? 0 : t === "Job" ? 1 : t === "Stage" ? 2 : 3);
    return failed
        .sort((a, b) => rank(String(a.type)) - rank(String(b.type)))
        .slice(0, 5)
        .map((r) => ({
            name: String(r.name || r.type || "A step"),
            type: String(r.type || ""),
            errors: ((r.issues || []) as any[])
                .filter((i) => i?.type === "error" && typeof i.message === "string")
                .map((i) => String(i.message).slice(0, 300))
                .slice(0, 3),
            logUrl: typeof r.log?.url === "string" ? r.log.url : null,
            logId: Number.isSafeInteger(r.log?.id) && r.log.id > 0 ? r.log.id : null,
        }));
}

export interface RunParametersInfo {
    parameters: RunParameter[];
    resources: PipelineResource[];
    /** `resources.repositories` other than the pipeline's own (`self`). */
    repositories: RepositoryResource[];
    /** YAML problems Azure DevOps found on that branch (for example a template that fails to expand). */
    errors: string[];
}

const RUN_PARAMS_PROVIDER = "ms.vss-build-web.pipeline-run-parameters-data-provider";

// Undocumented: the data provider behind the portal's "Run pipeline" panel. It expands
// the pipeline's YAML (templates included) on a branch and returns its runtime
// parameters and `resources.pipelines`; there is no public REST API for either.
export async function getRunParameters(
    org: string,
    project: string,
    projectId: string,
    definitionId: number,
    branch: string,
): Promise<RunParametersInfo> {
    const body = {
        contributionIds: [RUN_PARAMS_PROVIDER],
        dataProviderContext: {
            properties: {
                pipelineId: definitionId,
                sourceBranch: branch,
                sourceVersion: "",
                onlyFetchTemplateParameters: false,
                sourcePage: { routeId: "ms.vss-build-web.pipeline-details-route", routeValues: { project } },
            },
        },
    };
    const url = `${orgBase(org)}/_apis/Contribution/HierarchyQuery/project/${enc(projectId)}?api-version=7.1-preview.1`;
    const data = await adoJson("POST", url, body);
    const p = data?.dataProviders?.[RUN_PARAMS_PROVIDER];
    if (!p) {
        const failure = data?.dataProviderExceptions?.[RUN_PARAMS_PROVIDER]?.message;
        throw new Error(failure ? String(failure).slice(0, 500) : "Azure DevOps did not return this pipeline's parameters");
    }
    const errors = (Array.isArray(p.errors) ? p.errors : [])
        .map((e: any) => (typeof e === "string" ? e : String(e?.message ?? JSON.stringify(e))))
        .filter(Boolean)
        .slice(0, 10);
    const resources: PipelineResource[] = (Array.isArray(p.pipelineResources) ? p.pipelineResources : [])
        .filter((r: any) => typeof r?.alias === "string" && typeof r?.name === "string")
        .map((r: any) => ({ alias: r.alias, name: r.name, ...(typeof r.project === "string" && r.project ? { project: r.project } : {}) }));
    return { parameters: mapRunParameters(p.templateParameters), resources, repositories: mapRepositoryResources(p.repositoryResources), errors };
}

/** Run a YAML pipeline with pinned pipeline resources, parameter overrides and repository branches. */
export async function runPipeline(
    org: string,
    project: string,
    definitionId: number,
    branch: string,
    pins: ResourcePin[],
    params: Record<string, string> | undefined,
    repos?: Record<string, string>,
): Promise<BuildInfo> {
    const url = `${orgBase(org)}/${enc(project)}/_apis/pipelines/${enc(String(definitionId))}/runs?${API}`;
    return runToBuild(await adoJson("POST", url, pipelineRunBody(branch, pins, params, repos)));
}

export type PipelinePreview = { finalYaml: string } | { rejected: string };

/**
 * Compile a YAML pipeline the way a run would, without queuing it. Unlike getRunParameters it
 * takes repository branches, so it tells whether the pipeline compiles with them: the final YAML
 * when it does, or Azure DevOps's reason when it doesn't (a 400: a template missing on a branch,
 * a template error, an unknown parameter). Other failures throw.
 */
export async function previewPipeline(
    org: string,
    project: string,
    definitionId: number,
    branch: string,
    params: Record<string, string> | undefined,
    repos?: Record<string, string>,
): Promise<PipelinePreview> {
    const token = await getToken();
    const url = `${orgBase(org)}/${enc(project)}/_apis/pipelines/${enc(String(definitionId))}/preview?${API}`;
    const r = await rawRequest("POST", url, { token, body: { ...pipelineRunBody(branch, [], params, repos), previewRun: true } });
    if (r.status === 400) {
        let message = "";
        try {
            message = String(JSON.parse(r.text)?.message ?? "");
        } catch {
            // not JSON: use the text
        }
        return { rejected: (message || r.text || "Azure DevOps couldn't compile the pipeline").trim().slice(0, 2000) };
    }
    if (r.status < 200 || r.status >= 300) throw new Error(`ADO POST ${r.status}: ${r.text.slice(0, 500)}`);
    const data = r.text ? JSON.parse(r.text) : null;
    if (typeof data?.finalYaml !== "string") throw new Error("Azure DevOps did not return the pipeline's compiled YAML");
    return { finalYaml: data.finalYaml };
}

export interface PrBuildPolicy {
    definitionId: number;
    /** The policy's display name, or the pipeline's id when it has none. */
    name: string;
    /** A failing build blocks completing the PR. */
    blocking: boolean;
    /** approved · rejected · running · queued · broken … as ADO reports it. */
    status: string;
}

/** The PR's build validation policies: the pipelines that must build it. Blocking ones first. */
export async function getPrBuildPolicies(org: string, projectId: string, prId: number): Promise<PrBuildPolicy[]> {
    const artifact = `vstfs:///CodeReview/CodeReviewId/${projectId}/${prId}`;
    const data = await adoJson(
        "GET",
        `${orgBase(org)}/${enc(projectId)}/_apis/policy/evaluations?artifactId=${enc(artifact)}&api-version=7.1-preview.1`,
    );
    const out = new Map<number, PrBuildPolicy>();
    for (const e of (data?.value || []) as any[]) {
        const config = e?.configuration || {};
        const id = Number(config.settings?.buildDefinitionId);
        if (config.isEnabled === false || !Number.isSafeInteger(id) || id <= 0) continue;
        if (String(e?.status || "") === "notApplicable") continue;
        const policy: PrBuildPolicy = {
            definitionId: id,
            name: String(config.settings?.displayName || `Pipeline ${id}`),
            blocking: config.isBlocking !== false,
            status: String(e?.status || ""),
        };
        const seen = out.get(id);
        if (!seen || (policy.blocking && !seen.blocking)) out.set(id, policy);
    }
    return [...out.values()].sort((a, b) => Number(b.blocking) - Number(a.blocking));
}

export interface PrBuildEvaluation {
    /** The policy evaluation's id; requeuePolicyEvaluation reruns its build. */
    evaluationId: string;
    definitionId: number;
    name: string;
    /** A failing build blocks completing the PR. */
    blocking: boolean;
    /** approved · rejected · running · queued · broken … as ADO reports it. */
    status: string;
    /** The build the evaluation last ran, if any. */
    buildId: number | null;
    /** The source commit that build ran on, when ADO says. */
    sourceCommit: string | null;
    /** The build ran on an older commit or its result expired. */
    expired: boolean;
    /** The policy only builds when someone queues it. */
    manual: boolean;
}

/** The PR's build validation evaluations, one per policy, with the build each last ran. */
export async function getPrBuildEvaluations(org: string, projectId: string, prId: number): Promise<PrBuildEvaluation[]> {
    const artifact = `vstfs:///CodeReview/CodeReviewId/${projectId}/${prId}`;
    const data = await adoJson(
        "GET",
        `${orgBase(org)}/${enc(projectId)}/_apis/policy/evaluations?artifactId=${enc(artifact)}&api-version=7.1-preview.1`,
    );
    const out: PrBuildEvaluation[] = [];
    for (const e of (data?.value || []) as any[]) {
        const config = e?.configuration || {};
        const settings = config.settings || {};
        const id = Number(settings.buildDefinitionId);
        if (config.isEnabled === false || !Number.isSafeInteger(id) || id <= 0) continue;
        const status = String(e?.status || "");
        if (status === "notApplicable" || typeof e?.evaluationId !== "string") continue;
        const context = e?.context || {};
        const buildId = Number(context.buildId);
        const commit = context.lastMergeSourceCommit;
        const sourceCommit = typeof commit === "string" ? commit : typeof commit?.commitId === "string" ? commit.commitId : null;
        out.push({
            evaluationId: e.evaluationId,
            definitionId: id,
            name: String(settings.displayName || `Pipeline ${id}`),
            blocking: config.isBlocking !== false,
            status,
            buildId: Number.isSafeInteger(buildId) && buildId > 0 ? buildId : null,
            sourceCommit: sourceCommit ? sourceCommit.toLowerCase() : null,
            expired: context.isExpired === true || context.buildIsNotCurrent === true,
            manual: settings.manualQueueOnly === true,
        });
    }
    return out;
}

/** Rerun a PR policy evaluation; for a build policy, ADO queues a new build (and cancels a running one). */
export async function requeuePolicyEvaluation(org: string, projectId: string, evaluationId: string): Promise<void> {
    await adoJson(
        "PATCH",
        `${orgBase(org)}/${enc(projectId)}/_apis/policy/evaluations/${enc(evaluationId)}?api-version=7.1-preview.1`,
    );
}

/** The last lines of one build log, timestamps stripped and long lines cut. */
export async function getBuildLogTail(org: string, project: string, buildId: number, logId: number, lines = 60): Promise<string[]> {
    const url = `${buildsBase(org, project)}/${enc(String(buildId))}/logs/${enc(String(logId))}?${API}`;
    const text = (await adoText(url)) || "";
    return text
        .split(/\r?\n/)
        .map((l) => l.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s?/, "").trimEnd())
        .filter((l) => l.length > 0)
        .slice(-lines)
        .map((l) => (l.length > 400 ? `${l.slice(0, 400)}…` : l));
}

// ---------------------------------------------------------------------------
// Minimal line diff (Myers) with 3-line context folding (no dependency)
// ---------------------------------------------------------------------------
/** Myers' diff keeps about (D+1)² numbers for D changed lines: past this many, a changed middle shows as replaced. */
export const DIFF_MAX_EDITS = 2_000;

const SAME = 0;
const DEL = 1;
const ADD = 2;

/**
 * Myers' shortest edit script from `a` to `b`: SAME, DEL (a line of `a`) or ADD
 * (a line of `b`) per step, deletions before additions in a change. Time is
 * O((N+M)·D) and memory O(D²), so a small edit in a big file stays cheap.
 * Returns null when more than `maxEdits` lines differ.
 */
function editScript(a: string[], b: string[], maxEdits: number): Uint8Array | null {
    const n = a.length;
    const m = b.length;
    const limit = Math.min(n + m, maxEdits);
    const off = limit + 1;
    const v = new Int32Array(2 * limit + 3);
    // trace[d] holds the furthest x on diagonals -d..d after d edits.
    const trace: Int32Array[] = [];
    let found = -1;
    for (let d = 0; d <= limit && found < 0; d++) {
        for (let k = -d; k <= d; k += 2) {
            let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
            let y = x - k;
            while (x < n && y < m && a[x] === b[y]) {
                x++;
                y++;
            }
            v[off + k] = x;
            if (x >= n && y >= m) {
                found = d;
                break;
            }
        }
        trace.push(v.slice(off - d, off + d + 1));
    }
    if (found < 0) return null;

    const script = new Uint8Array(n + m - (n + m - found) / 2);
    let at = script.length;
    let x = n;
    let y = m;
    for (let d = found; d > 0; d--) {
        const prev = trace[d - 1];
        const k = x - y;
        const down = k === -d || (k !== d && prev[k - 1 + d - 1] < prev[k + 1 + d - 1]);
        const pk = down ? k + 1 : k - 1;
        const px = prev[pk + d - 1];
        const py = px - pk;
        while (x > px && y > py) {
            script[--at] = SAME;
            x--;
            y--;
        }
        if (down) {
            script[--at] = ADD;
            y--;
        } else {
            script[--at] = DEL;
            x--;
        }
    }
    while (x > 0 && y > 0) {
        script[--at] = SAME;
        x--;
        y--;
    }
    return script;
}

export function diffLines(a: string[], b: string[]): Hunk[] {
    // Unchanged lines at both ends need no search; most edits leave most of a file alone.
    let head = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) head++;
    let tail = 0;
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    const midA = a.slice(head, a.length - tail);
    const midB = b.slice(head, b.length - tail);
    const n = midA.length;
    const m = midB.length;
    const ops: DiffOp[] = [];
    for (let k = 0; k < head; k++) ops.push({ t: "ctx", text: a[k], o: k + 1, nn: k + 1 });
    const script = n > 0 && m > 0 ? editScript(midA, midB, DIFF_MAX_EDITS) : null;
    if (!script) {
        // One side is empty, or too much changed to align line by line within the budget.
        for (let k = 0; k < n; k++) ops.push({ t: "del", text: midA[k], o: head + k + 1, nn: null });
        for (let k = 0; k < m; k++) ops.push({ t: "add", text: midB[k], o: null, nn: head + k + 1 });
    } else {
        let i = 0;
        let j = 0;
        for (const step of script) {
            if (step === SAME) {
                ops.push({ t: "ctx", text: midA[i], o: head + i + 1, nn: head + j + 1 });
                i++;
                j++;
            } else if (step === DEL) {
                ops.push({ t: "del", text: midA[i], o: head + i + 1, nn: null });
                i++;
            } else {
                ops.push({ t: "add", text: midB[j], o: null, nn: head + j + 1 });
                j++;
            }
        }
    }
    for (let k = 0; k < tail; k++) {
        ops.push({ t: "ctx", text: a[a.length - tail + k], o: a.length - tail + k + 1, nn: b.length - tail + k + 1 });
    }

    // Fold long unchanged runs, keeping 3 lines of context around changes.
    const CTX = 3;
    const keep = new Array(ops.length).fill(false);
    for (let k = 0; k < ops.length; k++) {
        if (ops[k].t !== "ctx") {
            for (let d = -CTX; d <= CTX; d++) {
                const idx = k + d;
                if (idx >= 0 && idx < ops.length) keep[idx] = true;
            }
        }
    }
    const hunks: Hunk[] = [];
    let cur: DiffOp[] | null = null;
    for (let k = 0; k < ops.length; k++) {
        if (keep[k]) {
            if (!cur) {
                cur = [];
                hunks.push(cur);
            }
            cur.push(ops[k]);
        } else {
            cur = null;
        }
    }
    return hunks;
}
