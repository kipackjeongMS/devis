// Exercise the public entry point without Electron, a database, a login or live services.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";
import { CopilotClient } from "@github/copilot-sdk";
import { listCalendar, listMeetings, readProfile, scanTeams, stopCopilotClient, summarize, withMcp } from "../core/index.mjs";

const closed = [];
const now = Date.parse("2026-08-03T08:00:00Z");
const at = new Date(now).toISOString();
const chatId = "user@unq.gbl.spaces";
const open = async (server) => ({
    async call(name) {
        switch (name) {
            case "GetMyDetails": return { json: { id: "me", displayName: "Alex" } };
            case "ListChats": return { json: { chats: [{ id: chatId, lastMessagePreview: { createdDateTime: at } }] } };
            case "ListChatMessages": return { json: { messages: [{
                id: "1", createdDateTime: at, from: { user: { id: "other" } },
                body: { content: "Please review https://dev.azure.com/demo/project/_git/repo/pullrequest/42" },
            }] } };
            default: throw new Error(`Unexpected call: ${name}`);
        }
    },
    close() { closed.push(server); },
});

const profile = await withMcp("m365-user", readProfile, open);
const scan = cursor => withMcp("teams", client => scanTeams(client, profile, cursor, now), open);
const first = await scan(() => null);
assert.deepEqual(first.asks.map(ask => ask.ref), [{ org: "demo", project: "project", repo: "repo", prId: 42 }]);
assert.deepEqual((await scan(id => first.cursors.get(id))).lines, [], "a second scan uses the consumer's own cursor");
await assert.rejects(withMcp("mail", client => client.call("fail"), open), /Unexpected call: fail/);
assert.deepEqual(closed, ["m365-user", "teams", "teams", "mail"]);

const end = new Date(now + 3600_000).toISOString();
const event = { start: { dateTime: at }, end: { dateTime: end } };
const calendar = { call: async () => ({ json: { value: [
    { ...event, id: "1", subject: "Read code" },
    { ...event, id: "2", subject: "Cancelled", isCancelled: true },
    { ...event, id: "3", subject: "Sync", isOnlineMeeting: true, onlineMeeting: { joinUrl: "https://teams.microsoft.com/meet/123" } },
] } }) };
assert.deepEqual((await listCalendar(calendar, at, end)).map(e => e.subject), ["Read code", "Sync"]);
assert.deepEqual((await listMeetings(calendar, at, end)).map(e => e.subject), ["Sync"], "the desktop still reads Teams meetings only");

const root = mkdtempSync(join(tmpdir(), "devis-core-"));
process.env.ADO_PR_OPS_WORK_DIR = root;
process.env.ADO_PR_OPS_NO_SHARED_PLAYWRIGHT = "1";
process.env.ADO_PR_OPS_NO_LOW_PRIORITY = "1";
process.env.ADO_PR_OPS_AGENCY_PATH = process.execPath;
const events = [];
const sdk = CopilotClient.prototype;
mock.method(sdk, "start", async () => {});
mock.method(sdk, "getStatus", async () => ({ version: "1.0.99" }));
mock.method(sdk, "stop", async () => []);
mock.method(sdk, "deleteSession", async id => events.push(`delete ${id}`));
mock.method(sdk, "createSession", async config => {
    assert.deepEqual(config.excludedTools, ["builtin:*", "custom:*", "mcp:*"]);
    assert.equal((await config.onPermissionRequest({ kind: "mcp" })).kind, "reject");
    assert.equal(config.systemMessage.content, "Extract the request.");
    assert.equal(config.skipCustomInstructions, true);
    return {
        sessionId: "summary",
        async sendAndWait({ prompt }) {
            if (prompt === "fail") throw new Error("Model unavailable");
            return { type: "assistant.message", data: { content: "Review the PR" } };
        },
        async disconnect() { events.push("disconnect"); },
        async abort() { events.push("abort"); },
    };
});
try {
    assert.equal(await summarize(first.lines[0].text, "Extract the request."), "Review the PR");
    await assert.rejects(summarize("fail", "Extract the request."), /Model unavailable/);
    assert.deepEqual(events, ["disconnect", "delete summary", "abort", "disconnect", "delete summary"]);
} finally {
    await stopCopilotClient();
    mock.restoreAll();
    rmSync(root, { recursive: true, force: true });
}
console.log("Devis Core harness passed");
