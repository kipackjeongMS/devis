// How the app starts Copilot: through Agency when it's installed; without it, the runtime
// built into Devis, else the plain CLI, with a warning; the same for the terminal buttons;
// every session's MCP servers on and callable; and the runtime without the app's data paths.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "copilot-runtime-"));
const agency = join(root, "agency.exe");
const copilot = join(root, "copilot.exe");
writeFileSync(agency, "");
writeFileSync(copilot, "");
process.env.ADO_PR_OPS_WORK_DIR = join(root, "sessions");
process.env.ADO_PR_OPS_COPILOT_PATH = copilot;
const id = "0a1b2c3d-0000-4000-8000-000000000000";

// Each import with its own query is a fresh module, so each reads the environment again.
let fresh = 0;
const load = () => import(`../copilot-runtime.mjs?case=${++fresh}`);

try {
    // ---- with Agency: pointed at the Copilot built into Devis, the version the SDK is built for ----
    process.env.ADO_PR_OPS_AGENCY_PATH = agency;
    let rt = await load();
    const builtIn = rt.bundledRuntimePath();
    assert.deepEqual(await rt.resolveCopilotRuntime(), {
        via: "agency",
        command: agency,
        args: ["copilot"],
        env: { AGENCY_COPILOT_PATH: builtIn },
        builtIn: true,
        warning: null,
    });
    assert.deepEqual(await rt.resumeCommand(id), { command: agency, args: ["copilot", "--resume", id] }, "terminals reopen through Agency too");
    assert.deepEqual(Object.keys(rt.reviewMcpServers("msazure", "Azure AppConfig")).sort(), ["ado", "bluebird"], "PR sessions scope ado and bluebird to the PR");
    // Opting out leaves Agency to its own Copilot.
    process.env.ADO_PR_OPS_AGENCY_OWN_COPILOT = "1";
    rt = await load();
    assert.deepEqual(await rt.resolveCopilotRuntime(), { via: "agency", command: agency, args: ["copilot"], builtIn: false, warning: null });
    delete process.env.ADO_PR_OPS_AGENCY_OWN_COPILOT;

    // ---- versions: older than 1.0.51 lacks session.options.update ----
    assert.equal(rt.olderThan("1.0.50", rt.MIN_COPILOT_VERSION), true);
    assert.equal(rt.olderThan("1.0.51", rt.MIN_COPILOT_VERSION), false);
    assert.equal(rt.olderThan("1.0.112", rt.MIN_COPILOT_VERSION), false);
    assert.equal(rt.olderThan("0.0.419-0", rt.MIN_COPILOT_VERSION), true);
    assert.equal(rt.olderThan("v1.1.0", rt.MIN_COPILOT_VERSION), false);
    assert.equal(rt.olderThan("unknown", rt.MIN_COPILOT_VERSION), false, "an unreadable version isn't called old");
    assert.match(rt.explainCopilotError("Unhandled method session.options.update"), /^Copilot is too old for Devis: it needs 1\.0\.51 or newer\. Run copilot update/);
    assert.equal(rt.explainCopilotError("something else"), "something else");

    // ---- without it: the runtime built into Devis, and a warning that says what's missing ----
    process.env.ADO_PR_OPS_AGENCY_PATH = join(root, "missing", "agency.exe");
    rt = await load();
    const bundledExe = rt.bundledRuntimePath();
    assert.match(bundledExe ?? "", /copilot-sdk-win32-x64[\\/]prebuilds[\\/]win32-x64[\\/]copilot-runtime\.exe$/, "the SDK's runtime ships in node_modules");
    const bundled = await rt.resolveCopilotRuntime();
    assert.deepEqual([bundled.via, bundled.command, bundled.args, bundled.builtIn], ["bundled", bundledExe, [], true]);
    assert.match(bundled.warning, /Agency isn't installed \(looked for .+missing.+agency\.exe\), so Copilot runs on the runtime built into Devis/);
    assert.deepEqual(await rt.resumeCommand(id), { command: copilot, args: ["--resume", id] }, "the built-in runtime has no terminal: the CLI reopens it");
    delete process.env.ADO_PR_OPS_COPILOT_PATH;
    const path = process.env.PATH;
    process.env.PATH = root;
    rt = await load();
    await assert.rejects(rt.resumeCommand(id), /needs Agency or the Copilot CLI/);
    process.env.PATH = path;
    process.env.ADO_PR_OPS_COPILOT_PATH = copilot;

    // ---- nor that: the plain CLI ----
    process.env.ADO_PR_OPS_NO_BUNDLED_COPILOT = "1";
    rt = await load();
    const plain = await rt.resolveCopilotRuntime();
    assert.equal(plain.via, "copilot");
    assert.equal(plain.command, copilot);
    assert.deepEqual(plain.args, []);
    assert.match(plain.warning, /Agency isn't installed \(looked for .+missing.+agency\.exe\), so Copilot runs on the Copilot CLI/);
    assert.deepEqual(await rt.resumeCommand(id), { command: copilot, args: ["--resume", id] });
    assert.deepEqual(rt.reviewMcpServers("msazure", "P"), {}, "no Agency, no Agency MCP servers");

    // ---- Agency refuses an MCP server name in the user's config: say what to rename, and run without it ----
    const refused = [
        "🔌 Loaded 1 MCP server(s) from C:\\home\\.copilot/mcp-config.json",
        "Error: MCP server 'microsoft.docs.mcp' in C:\\home\\.copilot/mcp-config.json contains invalid characters: '..'. Only alphanumeric characters, underscores, and hyphens are allowed. Consider renaming to 'microsoft-docs-mcp'.",
    ].join("\n");
    const disposed = `Pending response rejected since connection got disposed\n${refused}`;
    assert.deepEqual(rt.agencyMcpNameError(disposed), { server: "microsoft.docs.mcp", file: "C:\\home\\.copilot/mcp-config.json", rename: "microsoft-docs-mcp" });
    assert.equal(rt.agencyMcpNameError("Pending response rejected since connection got disposed"), null);
    const viaAgency = { via: "agency", command: agency, args: ["copilot"], builtIn: true, warning: null };
    const fell = rt.agencyFallback(viaAgency, disposed, "C:\\devis\\copilot-runtime.exe");
    assert.deepEqual([fell.runtime.via, fell.runtime.command, fell.runtime.args, fell.runtime.builtIn], ["bundled", "C:\\devis\\copilot-runtime.exe", [], true]);
    assert.equal(fell.runtime.warning, fell.runtime.agencyError);
    assert.match(fell.runtime.warning, /^Agency won't start: rename MCP server 'microsoft\.docs\.mcp' to 'microsoft-docs-mcp' in .+mcp-config\.json, then restart Devis\. Agency allows only .+ Until then Copilot runs on the runtime built into Devis, without Agency's MCP servers and plugins\.$/);
    const stuck = rt.agencyFallback(viaAgency, disposed, null);
    assert.equal(stuck.runtime, null, "no built-in runtime to fall back to");
    assert.match(stuck.error.message, /^Agency won't start: rename MCP server 'microsoft\.docs\.mcp' to 'microsoft-docs-mcp' in .+, then restart Devis\. Agency allows only letters, digits, _ and - in these names\.$/);
    for (const other of ["Pending response rejected since connection got disposed", "Not authenticated", "CLI server exited with code 1\nstderr: boom"]) {
        assert.equal(rt.agencyFallback(viaAgency, other, "C:\\devis\\copilot-runtime.exe"), null, `no fallback on: ${other}`);
    }
    assert.equal(rt.agencyFallback({ ...viaAgency, via: "bundled" }, disposed, "C:\\devis\\copilot-runtime.exe"), null, "only Agency's failures");

    // ... from a real start: an Agency that prints that and exits, with no built-in runtime here.
    process.env.ADO_PR_OPS_NO_SHARED_PLAYWRIGHT = "1";
    const fakeAgency = (name, stderr) => {
        const file = join(root, name);
        writeFileSync(file, `process.stderr.write(${JSON.stringify(stderr)}); process.exit(1);\n`);
        return file;
    };
    process.env.ADO_PR_OPS_AGENCY_PATH = fakeAgency("agency-refuses.js", refused);
    rt = await load();
    await assert.rejects(rt.getCopilotClient(), /^Error: Agency won't start: rename MCP server 'microsoft\.docs\.mcp' to 'microsoft-docs-mcp'/, "not a generic disconnect");
    await assert.rejects(rt.activeCopilotRuntime(), /Agency won't start/, "the banner and Setup say why");
    // Any other failure is left as it was.
    process.env.ADO_PR_OPS_AGENCY_PATH = fakeAgency("agency-fails.js", "Error: something else\n");
    rt = await load();
    await assert.rejects(rt.getCopilotClient(), (error) => !/Agency won't start/.test(error.message));
    assert.equal((await rt.activeCopilotRuntime()).via, "agency");
    delete process.env.ADO_PR_OPS_NO_SHARED_PLAYWRIGHT;

    // ---- every MCP server on in every session, and callable ----
    const options = rt.prSessionOptions("msazure", "P");
    assert.equal("disabledMcpServers" in options, false, "no MCP server is turned off");
    // ... found by tool search, so their definitions can't fill the prompt and block every turn.
    assert.deepEqual(rt.withToolSearch({ model: "m" }), { model: "m", toolSearch: { enabled: true } }, "tool search is on by default");
    assert.deepEqual(rt.withToolSearch({ toolSearch: { enabled: false } }), { toolSearch: { enabled: false } }, "a session's own choice stands");
    const allow = rt.reviewPermissionHandler;
    assert.deepEqual(allow({ kind: "mcp", serverName: "mail", toolName: "SendEmailWithAttachments", readOnly: false }), { kind: "approve-once" }, "writes included");
    assert.deepEqual(allow({ kind: "mcp", serverName: "ado", toolName: "repo_pull_request", readOnly: true }), { kind: "approve-once" });
    assert.deepEqual(allow({ kind: "read", path: "x" }), { kind: "approve-once" });
    for (const kind of ["shell", "write", "url"]) {
        assert.equal(allow({ kind }).kind, "reject", `PR sessions still refuse ${kind}: they read untrusted PR text`);
    }

    // ---- the runtime's environment: everything but the app's own settings ----
    // A worker's shell inherits it, and a harness run there must not open the running app's data.
    const { outsideEnv } = await import("../outside-env.mjs");
    const appEnv = { ADO_PR_OPS_DB_PATH: "live.db", ado_pr_ops_jarvis_dir: "live", DEVIS_X: "1", ELECTRON_RUN_AS_NODE: "1" };
    assert.deepEqual(outsideEnv({ ...appEnv, PATH: "p", TOOL_SEARCH: "true", UNSET: undefined }), { PATH: "p", TOOL_SEARCH: "true" });
    const source = readFileSync(new URL("../src/copilot-runtime.mts", import.meta.url), "utf8");
    assert.match(source, /const env = \{ \.\.\.outsideEnv\(\), \.\.\.runtime\.env \};/, "the runtime always starts on the outside environment");
    assert.match(source, /RuntimeConnection\.forStdio\(\{ path: runtime\.command, args: runtime\.args, env \}\)/);
    console.log("copilot-runtime harness: ok");
} finally {
    rmSync(root, { recursive: true, force: true });
}
