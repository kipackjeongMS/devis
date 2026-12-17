import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [panel, jarvis, styles] = await Promise.all([
    readFile(new URL("../web/src/prPanel.ts", import.meta.url), "utf8"),
    readFile(new URL("../web/src/jarvis.ts", import.meta.url), "utf8"),
    readFile(new URL("../web/style.css", import.meta.url), "utf8"),
]);

// The aggregate Pull requests page is gone; its bulk actions live in the Workspace panel.
assert.match(panel, /function bulkBar\(queuing: ReadonlySet<string>\)/);
assert.match(panel, /role="toolbar" aria-label="Selected pull requests"/);
assert.match(panel, /data-act="pr-select-all"/);
assert.match(panel, /data-act="pr-bulk-clear"/);
assert.match(panel, /data-act="pr-bulk-copy"/);
assert.match(panel, /data-act="pr-bulk-review"/);
assert.match(panel, /\(selecting \? bulkBar\(ctx\.queuing\) : ""\)/, "the bar shows only in select mode");
assert.match(jarvis, /case "pr-bulk-review":\s*return void bulkReview\(selectedPrs\(\)\)/);
assert.match(jarvis, /reviewPhase\(p\) !== "active"/, "PRs already being reviewed are skipped");
assert.match(styles, /\.pp-bulk\s*\{[\s\S]*display:\s*flex/);

// The Copilot review queue can be stopped: per PR, for the selection, or all at once.
assert.match(panel, /data-act="pr-bulk-stop"/);
assert.match(panel, /data-act="review-stop-all"/);
assert.match(panel, /data-act="copilot-review-stop"/);
assert.match(panel, /reviewQueueStrip\(ctx\) \+/, "the queue strip shows above the list");
assert.match(jarvis, /case "pr-bulk-stop":\s*return void stopReviews\(selectedPrs\(\)\.filter\(\(p\) => reviewPhase\(p\) === "active"\)\)/);
assert.match(jarvis, /case "review-stop-all":\s*return void stopReviews\("all"\)/);
assert.match(styles, /\.pp-queue\s*\{[\s\S]*display:\s*flex/);

console.log("Filter bulk actions harness passed");
