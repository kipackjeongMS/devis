// ---- reading PR links ---------------------------------------------------------------

export interface PrRef {
    org: string;
    /** Name or id. */
    project: string;
    /** Name or id. */
    repo: string;
    prId: number;
}

const SEG = String.raw`([^\/\s"'<>()\[\]]+)`;
const PR_LINK_PATTERNS = [
    // https://dev.azure.com/{org}/{project}/_git/{repo}/pullrequest/{id}
    new RegExp(String.raw`https?:\/\/(?:[^@\/\s]+@)?dev\.azure\.com\/${SEG}\/${SEG}\/_git\/${SEG}\/pullrequest\/(\d+)`, "gi"),
    // https://{org}.visualstudio.com/[DefaultCollection/]{project}/_git/{repo}/pullrequest/{id}
    new RegExp(String.raw`https?:\/\/([a-z0-9][a-z0-9-]*)\.visualstudio\.com\/(?:DefaultCollection\/)?${SEG}\/_git\/${SEG}\/pullrequest\/(\d+)`, "gi"),
    // The REST API's own links, as az prints them.
    new RegExp(String.raw`https?:\/\/dev\.azure\.com\/${SEG}\/${SEG}\/_apis\/git\/repositories\/${SEG}\/pullRequests\/(\d+)`, "gi"),
    new RegExp(String.raw`https?:\/\/([a-z0-9][a-z0-9-]*)\.visualstudio\.com\/(?:DefaultCollection\/)?${SEG}\/_apis\/git\/repositories\/${SEG}\/pullRequests\/(\d+)`, "gi"),
];

function decode(part: string): string {
    try {
        return decodeURIComponent(part);
    } catch {
        return part;
    }
}

/** Every Azure DevOps PR link in a text, each once, in order. */
export function parsePrRefs(text: unknown): PrRef[] {
    const source = String(text ?? "").slice(0, 400_000);
    const found: Array<PrRef & { at: number }> = [];
    for (const pattern of PR_LINK_PATTERNS) {
        pattern.lastIndex = 0;
        for (const m of source.matchAll(pattern)) {
            const prId = Number(m[4]);
            if (!Number.isSafeInteger(prId) || prId < 1) continue;
            found.push({ org: decode(m[1]).toLowerCase(), project: decode(m[2]), repo: decode(m[3]), prId, at: m.index ?? 0 });
        }
    }
    const seen = new Set<string>();
    return found
        .sort((a, b) => a.at - b.at)
        .filter((r) => {
            const key = `${r.org}|${r.prId}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        })
        .map(({ at: _at, ...ref }) => ref);
}

export interface RepoRef {
    org: string;
    project: string;
    repo: string;
}

/** An Azure DevOps git remote, over https or ssh. Null for anything else. */
export function parseRemote(url: unknown): RepoRef | null {
    const u = String(url ?? "")
        .trim()
        .replace(/\.git$/i, "")
        .replace(/\/+$/, "");
    const patterns = [
        /^https?:\/\/(?:[^@\/]+@)?dev\.azure\.com\/([^\/]+)\/([^\/]+)\/_git\/([^\/]+)$/i,
        /^https?:\/\/(?:[^@\/]+@)?([a-z0-9][a-z0-9-]*)\.visualstudio\.com\/(?:DefaultCollection\/)?([^\/]+)\/_git\/([^\/]+)$/i,
        /^(?:ssh:\/\/)?[^@\s]+@(?:ssh\.dev\.azure\.com|vs-ssh\.visualstudio\.com):v3\/([^\/]+)\/([^\/]+)\/([^\/]+)$/i,
    ];
    for (const p of patterns) {
        const m = p.exec(u);
        if (m) return { org: decode(m[1]).toLowerCase(), project: decode(m[2]), repo: decode(m[3]) };
    }
    return null;
}
