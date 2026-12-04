import { open } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import { ARTIFACT_IMAGE_MAX, JarvisError, artifactFile, artifactImageType, artifactVideoType } from "./jarvis-store.mjs";

/** The single byte range requested by native media players, including suffix and open-ended ranges. */
function byteRange(header: string, size: number): { start: number; end: number } | null {
    const m = /^bytes=(\d*)-(\d*)$/i.exec(header);
    if (!m || (!m[1] && !m[2])) return null;
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    return start <= end ? { start, end } : null;
}

export async function serveArtifactMedia(req: IncomingMessage, res: ServerResponse, id: string, name: string, version: string | null): Promise<void> {
    const file = await artifactFile(id, name);
    const image = artifactImageType(file.name);
    const type = image ?? artifactVideoType(file.name);
    if (!type) throw new JarvisError(`${file.name} isn't a supported picture or video.`, 415);

    const handle = await open(file.path, "r").catch((err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") throw new JarvisError(`There is no artifact named ${file.name}.`, 404);
        throw err;
    });
    try {
        const { size, mtime } = await handle.stat();
        if (image && size > ARTIFACT_IMAGE_MAX) throw new JarvisError(`${file.name} is too large to show.`, 413);
        const requested = req.method === "GET" && req.headers.range;
        const range = requested ? byteRange(requested, size) : null;
        if (requested && !range) {
            res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
            return;
        }
        res.writeHead(range ? 206 : 200, {
            "Content-Type": type,
            "Content-Length": range ? range.end - range.start + 1 : size,
            "Accept-Ranges": "bytes",
            ...(range && { "Content-Range": `bytes ${range.start}-${range.end}/${size}` }),
            "Cache-Control": version === `${mtime.toISOString()}-${size}` ? "private, max-age=31536000, immutable" : "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
        });
        if (req.method === "HEAD" || !size) {
            res.end();
            return;
        }
        // A seek or closing the window cancels the old request; pipeline also closes the file stream.
        await pipeline(handle.createReadStream(range ?? { end: size - 1 }), res).catch((error: Error) => res.destroy(error));
    } finally {
        await handle.close();
    }
}
