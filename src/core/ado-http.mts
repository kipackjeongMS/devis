// Shared transport for Azure DevOps queries and the desktop app's writes.
// Auth: local user's credential via `az account get-access-token` (no PAT).
// Dependency-free: node built-ins only.

import https from "node:https";
import type { IncomingHttpHeaders, OutgoingHttpHeaders } from "node:http";
import { getAzToken } from "./azauth.mjs";

export const ADO_RESOURCE = "499b84ac-1321-427f-aa17-267ca6975798"; // Azure DevOps app id
export const API = "api-version=7.1";

// ---------------------------------------------------------------------------
// Token acquisition — delegated to the shared az-login helper (azauth.mts)
// ---------------------------------------------------------------------------
const getToken = (): Promise<string> => getAzToken(ADO_RESOURCE);

/** An Azure DevOps access token from the az login, for git over HTTPS. */
export const getAdoToken = getToken;

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------
interface RawResponse {
    status: number;
    headers: IncomingHttpHeaders;
    text: string;
}

interface RawOptions {
    token?: string;
    accept?: string;
    body?: unknown;
    /** Socket-idle limit for this call; REQUEST_TIMEOUT_MS when unset. */
    timeoutMs?: number;
}

// Socket-idle limit for one ADO call: a stalled request would otherwise hold its
// caller (and the UI spinner waiting on it) forever.
const REQUEST_TIMEOUT_MS = 120_000;
/** The largest ADO response read into memory; anything bigger is cut off with an error. */
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;

export function rawRequest(method: string, url: string, opts: RawOptions = {}, retried = false): Promise<RawResponse> {
    const { token, accept, body } = opts;
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        const payload = body != null ? Buffer.from(JSON.stringify(body)) : null;
        const headers: OutgoingHttpHeaders = {
            Authorization: `Bearer ${token}`,
            Accept: accept || "application/json",
        };
        if (payload) {
            headers["Content-Type"] = "application/json";
            headers["Content-Length"] = payload.length;
        }
        const req = https.request(
            u,
            { method, headers },
            (res) => {
                const chunks: Buffer[] = [];
                let size = 0;
                res.on("data", (c: Buffer) => {
                    size += c.length;
                    if (size > MAX_RESPONSE_BYTES) {
                        chunks.length = 0;
                        req.destroy(new Error(`ADO ${method} response is larger than ${MAX_RESPONSE_BYTES / 1024 / 1024} MB`));
                        return;
                    }
                    chunks.push(c);
                });
                res.on("error", reject);
                res.on("end", () =>
                    resolve({
                        status: res.statusCode || 0,
                        headers: res.headers,
                        text: Buffer.concat(chunks).toString("utf8"),
                    }),
                );
            },
        );
        const timeoutMs = opts.timeoutMs ?? REQUEST_TIMEOUT_MS;
        req.setTimeout(timeoutMs, () => req.destroy(new Error(`ADO ${method} timed out after ${timeoutMs / 1000}s`)));
        req.on("error", (err: NodeJS.ErrnoException) => {
            // The server may close an idle keep-alive socket just as we reuse it.
            // A GET is safe to replay once on a fresh socket; writes never are.
            if (!retried && method === "GET" && req.reusedSocket && err.code === "ECONNRESET") {
                rawRequest(method, url, opts, true).then(resolve, reject);
                return;
            }
            reject(err);
        });
        if (payload) req.write(payload);
        req.end();
    });
}

export async function adoJson(method: string, url: string, body?: unknown, timeoutMs?: number): Promise<any> {
    const token = await getToken();
    const r = await rawRequest(method, url, { token, body, timeoutMs });
    if (r.status < 200 || r.status >= 300) {
        throw new Error(`ADO ${method} ${r.status}: ${r.text.slice(0, 500)}`);
    }
    return r.text ? JSON.parse(r.text) : null;
}

export async function adoText(url: string): Promise<string | null> {
    const token = await getToken();
    const r = await rawRequest("GET", url, { token, accept: "text/plain" });
    if (r.status === 404) return null; // added/deleted file has no content on one side
    if (r.status < 200 || r.status >= 300) {
        throw new Error(`ADO GET(text) ${r.status}: ${r.text.slice(0, 300)}`);
    }
    // ADO returns JSON metadata if it thinks the client wants it; guard against that.
    const ct = r.headers["content-type"] || "";
    if (ct.includes("application/json") && r.text.startsWith("{")) {
        try {
            const j = JSON.parse(r.text);
            return typeof j.content === "string" ? j.content : r.text;
        } catch {
            return r.text;
        }
    }
    return r.text;
}

export const enc = encodeURIComponent;
export const orgBase = (org: string): string => `https://dev.azure.com/${enc(org)}`;
export const repoBase = (org: string, project: string, repoId: string): string =>
    `${orgBase(org)}/${enc(project)}/_apis/git/repositories/${enc(repoId)}`;
