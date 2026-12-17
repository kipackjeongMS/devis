// Exercise the Windows shutdown and directory switch on disposable installs. Never run a deploy.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "win32") process.exit(0);
const root = mkdtempSync(join(tmpdir(), "devis-switch-"));
const scripts = fileURLToPath(new URL(".", import.meta.url));
const dest = join(root, "Devis"), pkg = join(root, "package"), legacy = join(root, "old name");
const { PSModulePath, ...env } = process.env;
function ps(code) {
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", code], {
        env: { ...env, ADO_PR_OPS_USER_DATA: join(root, "no-service"), FIXTURE: root, SCRIPTS: scripts },
        encoding: "utf8", windowsHide: true, timeout: 45_000,
    });
    assert.ifError(r.error);
    return { code: r.status, out: r.stdout + r.stderr };
}
// Load only the named function definitions, never the top-level packaging, updater or launch code.
const definitions = `
    $ErrorActionPreference = 'Stop'
    function Read-Definition($file, $name) {
        $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $env:SCRIPTS $file), [ref]$null, [ref]$null)
        $f = $ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name}, $true)
        if (!$f) { throw "Missing $name in $file" }
        [scriptblock]::Create($f.Extent.Text)
    }
    $dest = Join-Path $env:FIXTURE 'Devis'
    $pkg = Join-Path $env:FIXTURE 'package'
`;
const prelude = definitions + ["Get-FolderUser", "Move-InstallFolder", "Install-AppPackage"].map((name) => `. (Read-Definition 'deploy-desktop.ps1' '${name}')\n`).join("");
const ping = join(process.env.SystemRoot, "System32", "ping.exe");
try {
    for (const dir of [dest, pkg, legacy]) mkdirSync(dir);
    writeFileSync(join(dest, "devis.exe"), "old binary");
    writeFileSync(join(dest, "marker"), "old build");
    writeFileSync(join(pkg, "devis.exe"), "new binary");
    writeFileSync(join(pkg, "marker"), "new build");
    // A copy failure must name the locked file, not just an exit code, and must precede downtime.
    let r = ps(prelude + `
        $locked = [IO.File]::Open((Join-Path $pkg 'marker'), 'Open', 'ReadWrite', 'None')
        try { Install-AppPackage -Package $pkg -Destination $dest -StopApp { throw 'shutdown called during staging' } }
        finally { $locked.Dispose() }
    `);
    assert.notEqual(r.code, 0);
    assert.match(r.out, /marker/i, r.out);
    assert.doesNotMatch(r.out, /shutdown called during staging/);
    assert.equal(readFileSync(join(dest, "marker"), "utf8"), "old build");
    // A late owner that prevents the directory rename cannot leave any new files in the old install.
    r = ps(prelude + `
        $here = [Environment]::CurrentDirectory
        try { Install-AppPackage -Package $pkg -Destination $dest -MoveSeconds 2 -StopApp { [Environment]::CurrentDirectory = $dest } }
        finally { [Environment]::CurrentDirectory = $here }
    `);
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /Trying again for up to 2 s/, r.out);
    assert.match(r.out, /Nothing was replaced/, r.out);
    assert.equal(readFileSync(join(dest, "devis.exe"), "utf8"), "old binary");
    assert.equal(readFileSync(join(dest, "marker"), "utf8"), "old build");
    // Windows can hold the old folder a moment longer than the processes in it run (ship 32): wait it out.
    r = ps(prelude + `
        $holder = @{ proc = $null }
        try {
            Install-AppPackage -Package $pkg -Destination $dest -StopApp {
                if (!$holder.proc) { $holder.proc = Start-Process '${ping}' -ArgumentList '-n 3 127.0.0.1' -WorkingDirectory $dest -WindowStyle Hidden -PassThru }
            }
        } finally {
            if ($holder.proc -and !$holder.proc.HasExited) { $holder.proc.Kill(); $holder.proc.WaitForExit() }
        }
    `);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Couldn't move the old install aside yet/, r.out);
    assert.equal(readFileSync(join(dest, "marker"), "utf8"), "new build");
    writeFileSync(join(dest, "marker"), "old build");
    // Reopen a bundled helper immediately after shutdown's initial process snapshot.
    copyFileSync(ping, join(legacy, "fixture-runtime.exe"));
    r = ps(prelude + `
        $late = @{ proc = $null }
        $legacy = Join-Path $env:FIXTURE 'old name'
        function Get-CimInstance($ClassName, $Filter) {
            if ($Filter) { return CimCmdlets\\Get-CimInstance $ClassName -Filter $Filter }
            $snapshot = CimCmdlets\\Get-CimInstance $ClassName
            if (!$late.proc) {
                $late.proc = Start-Process (Join-Path $legacy 'fixture-runtime.exe') -ArgumentList '-t 127.0.0.1' -WindowStyle Hidden -PassThru
            }
            return $snapshot
        }
        try {
            Install-AppPackage -Package $pkg -Destination $dest -StopApp {
                & (Join-Path $env:SCRIPTS '..\\build\\stop-devis.ps1') -InstallDir $dest -LegacyInstallDir $legacy
                if ($LASTEXITCODE -ne 0) { throw "fixture shutdown failed ($LASTEXITCODE)" }
            }
            if (!$late.proc -or !$late.proc.HasExited) { throw 'Reopened helper survived shutdown' }
        } finally {
            if ($late.proc -and !$late.proc.HasExited) { $late.proc.Kill(); $late.proc.WaitForExit() }
        }
    `);
    assert.equal(r.code, 0, r.out);
    assert.equal(readFileSync(join(dest, "marker"), "utf8"), "new build");
    assert.equal(readFileSync(join(dest, "devis.exe"), "utf8"), "new binary");
    assert.ok(existsSync(join(legacy, "fixture-runtime.exe")), "stopping a helper doesn't delete its install");
    assert.deepEqual(readdirSync(root).sort(), ["Devis", "old name", "package"].sort());
    // An old service still answering does not prove that the install was untouched (ship 23).
    r = ps(definitions + `
        . (Read-Definition 'devis-updater.ps1' 'Test-ShipBeforeInstall')
        $log = Join-Path $env:FIXTURE 'deploy.out.log'
        if (Test-ShipBeforeInstall $log) { throw 'No log is not proof of an untouched install' }
        Set-Content -LiteralPath $log '>> Staging the new build...'
        if (!(Test-ShipBeforeInstall $log)) { throw 'Staging does not change the install' }
        Add-Content -LiteralPath $log ">> Installing to $dest"
        if (Test-ShipBeforeInstall $log) { throw 'An attempted install must not be reported as untouched' }
    `);
    assert.equal(r.code, 0, r.out);
} finally {
    rmSync(root, { force: true, recursive: true, maxRetries: 10, retryDelay: 100 });
}
console.log("desktop-install harness: ok");
