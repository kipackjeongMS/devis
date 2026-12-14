import assert from "node:assert/strict";
import { mkdtempSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "artifact-media-"));
process.env.ADO_PR_OPS_DB_PATH = join(root, "data", "reviews.db");
process.env.ADO_PR_OPS_JARVIS_DIR = join(root, "workspace");
const { closeDb } = await import("../store.mjs");
const store = await import("../jarvis-store.mjs");
const { handleJarvisApi } = await import("../jarvis-api.mjs");
const server = createServer((req, res) => void handleJarvisApi(req, res, new URL(req.url, "http://localhost")));
try {
    const { domain } = await store.createDomain({ title: "Media" });
    const { domain: other } = await store.createDomain({ title: "Other domain" });
    const dir = store.artifactsDir(domain.id);
    writeFileSync(join(dir, "Walk through.WEBM"), "0123456789");
    writeFileSync(join(dir, "map.svg"), "<svg/>");
    writeFileSync(join(dir, "huge.png"), "");
    truncateSync(join(dir, "huge.png"), store.ARTIFACT_IMAGE_MAX + 1);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const raw = (name, range, id = domain.id) => fetch(
        `http://127.0.0.1:${server.address().port}/api/jarvis/artifact/raw?` + new URLSearchParams({ name, id }),
        { headers: range ? { Range: range } : {} },
    );
    const clip = "Walk through.WEBM";
    const full = await raw(clip);
    assert.equal(full.status, 200, "a video in this domain can be previewed");
    assert.equal(full.headers.get("content-type"), "video/webm");
    assert.equal(full.headers.get("accept-ranges"), "bytes");
    assert.match(full.headers.get("cache-control"), /no-store/, "a Markdown reference is not pinned to a version");
    assert.equal(await full.text(), "0123456789");
    for (const [range, span, expected] of [["bytes=2-5", "2-5", "2345"], ["bytes=8-", "8-9", "89"], ["bytes=-3", "7-9", "789"], ["bytes=7-99", "7-9", "789"]]) {
        const part = await raw(clip, range);
        assert.equal(part.status, 206, range);
        assert.equal(part.headers.get("content-range"), `bytes ${span}/10`);
        assert.equal(part.headers.get("content-length"), String(expected.length));
        assert.equal(await part.text(), expected);
    }
    const beyond = await raw(clip, "bytes=10-");
    assert.equal(beyond.status, 416);
    assert.equal(beyond.headers.get("content-range"), "bytes */10");
    assert.equal((await raw(clip, undefined, other.id)).status, 404);
    // A linked folder is not a way to serve another domain's media.
    const otherDir = store.artifactsDir(other.id);
    renameSync(otherDir, `${otherDir}.saved`);
    symlinkSync(dir, otherDir, "junction");
    assert.equal((await raw(clip, undefined, other.id)).status, 404);
    assert.equal((await raw("../map.svg")).status, 400);
    assert.equal((await raw("note.md")).status, 415);
    assert.equal((await raw("huge.png", "bytes=0-9")).status, 413);
    const svg = await raw("map.svg");
    assert.match(svg.headers.get("content-security-policy"), /sandbox/);
    assert.equal(svg.headers.get("x-content-type-options"), "nosniff");
    assert.equal(await svg.text(), "<svg/>");
    assert.equal((await store.readArtifact(domain.id, clip)).kind, "video");
    await assert.rejects(store.writeArtifact(domain.id, clip, "replacement"), /isn't a text file/);
    console.log("artifact-media-harness: ok");
} finally {
    await new Promise((resolve) => server.close(resolve));
    closeDb();
    rmSync(root, { recursive: true, force: true });
}
