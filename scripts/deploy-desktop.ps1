#requires -Version 5.1
<#
.SYNOPSIS
  Build, package, and install the Devis desktop app (formerly ADO PR Ops) for the current user.

.DESCRIPTION
  1. npm run build (unless -NoBuild)
  2. Package with @electron/packager into out\Devis-win32-x64
  3. Copy the complete package into a private folder beside the install.
  4. If the background service is running, wait until it has no work in flight
     (worker turns, reviews, pipeline runs), printing what it's waiting on. The
     window stays open meanwhile, so questions and approvals can be answered.
     Once -NowFile exists (the user clicked Ship now), stop waiting and act as -Force.
  5. Close the app window (graceful first, then by PID), leaving the service alone.
     A window still running from the old ADO PR Ops install folder closes too.
  6. Stop the service and remaining install processes, then switch the staged folder
     into place. If new work started in the meantime, wait for it first.
  7. Create/refresh the Start menu shortcut (the app removes the old ADO PR Ops one)
  8. Remove the old ADO PR Ops install folder, if there is one
  9. Launch the app (unless -NoLaunch), which starts a fresh service. It's launched
     through Explorer, so it gets the user's own desktop environment rather than this
     shell's (an agent's shell carries flags like TOOL_SEARCH that would change how
     Copilot runs, until the service next restarts without them).

  User data (reviews, settings, the Workspace) stays in %APPDATA%\ADO PR Ops (or
  ADO_PR_OPS_USER_DATA), untouched:
  the app kept that folder's name when it was renamed.
  Exits 3, before anything is replaced, when the work doesn't finish in time.

.PARAMETER Dest
  Install folder. Defaults to %LOCALAPPDATA%\Programs\Devis.

.PARAMETER Force
  Don't wait for work in flight: stop the service at once. Reviews in progress
  are queued again and workers continue from the next message.

.PARAMETER WaitMinutes
  How long to wait for work in flight before giving up. Defaults to 60.

.PARAMETER NowFile
  A file whose appearance ends the wait, as if -Force had been given: the self-change
  updater's ship-N.now, which the service writes when the user clicks Ship now.
  Defaults to $env:DEVIS_DEPLOY_NOW_FILE, which is how the updater passes it, so an
  older copy of this script never meets a parameter it doesn't know.

.OUTPUTS
  Progress lines on the console. Exit code 0 when deployed; 3 when the work in flight
  didn't finish within -WaitMinutes (nothing was replaced); 1 (a thrown error) when
  building, packaging, stopping the service or copying fails.
#>
[CmdletBinding()]
param(
    [switch]$NoBuild,
    [switch]$NoLaunch,
    [switch]$Force,
    [int]$WaitMinutes = 60,
    [string]$NowFile = $env:DEVIS_DEPLOY_NOW_FILE,
    [string]$Dest = (Join-Path $env:LOCALAPPDATA 'Programs\Devis')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ExeName = 'devis.exe'
# The app's first install, under its old name: replaced by this one.
$LegacyRoot = Join-Path $env:LOCALAPPDATA 'Programs\ADO PR Ops'

Push-Location $RepoRoot
try {
    if (-not $NoBuild) {
        Write-Host '>> Building...'
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build failed (exit $LASTEXITCODE)" }
    }

    Write-Host '>> Packaging...'
    $packaged = (node scripts\package-desktop.mjs | Select-Object -Last 1)
    if ($LASTEXITCODE -ne 0 -or -not $packaged -or -not (Test-Path -LiteralPath $packaged)) {
        throw "Packaging failed (exit $LASTEXITCODE)"
    }
    Write-Host "   $packaged"
}
finally {
    Pop-Location
}

# ---- the background service: let its work finish before anything is replaced ----
$dataDir = if ($env:ADO_PR_OPS_USER_DATA) { $env:ADO_PR_OPS_USER_DATA } else { Join-Path $env:APPDATA 'ADO PR Ops' }
$serviceInfoPath = Join-Path $dataDir 'service.json'

function Get-AppServiceStatus {
    # The running service's status, or $null when none answers.
    if (-not (Test-Path -LiteralPath $serviceInfoPath)) { return $null }
    try { $info = Get-Content -LiteralPath $serviceInfoPath -Raw | ConvertFrom-Json } catch { return $null }
    if (-not (Get-Process -Id $info.pid -ErrorAction SilentlyContinue)) { return $null }
    try {
        $status = Invoke-RestMethod -Uri "$($info.url)api/service/status" -TimeoutSec 10
        if ($status.pid -eq $info.pid) { return $status }
    } catch { }
    return $null
}

function Test-ShipNow {
    # True once -NowFile exists: from then on this deploy acts as -Force.
    if (-not $NowFile -or -not (Test-Path -LiteralPath $NowFile)) { return $false }
    if (-not $script:Force) {
        Write-Host '>> You asked to ship now: stopping the work in flight.'
        $script:Force = $true
    }
    return $true
}

function Wait-AppServiceIdle {
    # Waits until the service has no work in flight (or is gone), or until the user asks to ship now.
    # Exits 3 when it takes too long: nothing was replaced.
    $last = ''
    while ($true) {
        if (Test-ShipNow) { return }
        $status = Get-AppServiceStatus
        if (-not $status -or -not @($status.work).Count) { return }
        $now = (@($status.work) | ForEach-Object { $_.label }) -join '; '
        if ($now -ne $last) {
            Write-Host "   Waiting for work in flight: $now"
            $last = $now
        }
        if ((Get-Date) -gt $deadline) {
            [Console]::Error.WriteLine("The background service still has work in flight after $WaitMinutes minutes ($now). Nothing was replaced. Rerun later, or with -Force to stop it now.")
            exit 3
        }
        Start-Sleep -Seconds 10
    }
}

function Install-AppPackage([string]$Package, [string]$Destination, [scriptblock]$StopApp) {
    $target = [IO.Path]::GetFullPath($Destination).TrimEnd('\')
    if (-not [IO.Path]::GetDirectoryName($target)) { throw "Expected an install folder, not a drive root: $Destination" }
    if ([IO.Directory]::Exists($target) -and -not [IO.File]::Exists((Join-Path $target 'devis.exe')) -and
        (Get-ChildItem -LiteralPath $target -Force | Select-Object -First 1)) { throw "Not an existing Devis install: $target" }
    $id = [guid]::NewGuid().ToString('N')
    $stage = "$target.staging-$id"
    $retired = "$target.retired-$id"
    [void][IO.Directory]::CreateDirectory($stage)
    try {
        Write-Host '>> Staging the new build...'
        robocopy $Package $stage /E /NFL /NDL /NJH /NJS /NP /R:3 /W:1 | Out-Host
        if ($LASTEXITCODE -ge 8) { throw "Staging the package failed (robocopy exit $LASTEXITCODE). The install was not changed." }
        if (-not [IO.File]::Exists((Join-Path $stage 'devis.exe'))) { throw 'The staged package has no devis.exe.' }
        & $StopApp
        $hadInstall = [IO.Directory]::Exists($target)
        if ($hadInstall) { [IO.Directory]::Move($target, $retired) }
        # Also the updater's boundary between a pre-install failure and one requiring rollback.
        Write-Host ">> Installing to $target"
        try { [IO.Directory]::Move($stage, $target) }
        catch {
            if ($hadInstall) { [IO.Directory]::Move($retired, $target) }
            throw
        }
        if ($hadInstall) {
            try { Remove-Item -LiteralPath $retired -Force -Recurse }
            catch { Write-Warning "Installed the new build, but couldn't remove ${retired}: $_" }
        }
    } finally {
        if ([IO.Directory]::Exists($stage)) {
            try { Remove-Item -LiteralPath $stage -Force -Recurse }
            catch { Write-Warning "Couldn't remove staging folder ${stage}: $_" }
        }
    }
}

$stopScript = Join-Path $RepoRoot 'build\stop-devis.ps1'
Install-AppPackage $packaged $Dest {
    $deadline = (Get-Date).AddMinutes($WaitMinutes)
    do {
        if (-not $Force) { Wait-AppServiceIdle }
        Write-Host '>> Closing Devis and its background service...'
        & $stopScript -InstallDir $Dest -LegacyInstallDir $LegacyRoot -Force:$Force | Out-Host
        $code = $LASTEXITCODE
        if ($code -notin 0, 2) { throw "Could not stop the install processes (exit $code). No files were replaced." }
        if ($code -eq 2 -and (Get-Date) -ge $deadline -and -not (Test-ShipNow)) { exit 3 }
    } while ($code -eq 2)
}
$global:LASTEXITCODE = 0

$exe = Join-Path $Dest $ExeName
Write-Host '>> Refreshing the Start menu shortcut...'
$shortcut = Start-Process -FilePath $exe -ArgumentList '--install-shortcut' -Wait -PassThru
if ($shortcut.ExitCode -ne 0) { throw "Shortcut install failed (exit $($shortcut.ExitCode))" }

# The app's first install, under its old name, is replaced by this one. Its data folder isn't touched.
if ((Test-Path -LiteralPath $LegacyRoot) -and [IO.Path]::GetFullPath($LegacyRoot).TrimEnd('\') -ne [IO.Path]::GetFullPath($Dest).TrimEnd('\')) {
    Write-Host ">> Removing the old install at $LegacyRoot"
    try { Remove-Item -LiteralPath $LegacyRoot -Recurse -Force }
    catch { Write-Warning "Couldn't remove all of $LegacyRoot ($($_.Exception.Message)). Delete it once nothing uses it." }
}

if (-not $NoLaunch) {
    Write-Host '>> Launching...'
    # Explorer starts it with the desktop's environment, not this shell's.
    Start-Process -FilePath (Join-Path $env:WINDIR 'explorer.exe') -ArgumentList "`"$exe`"" | Out-Null
}
Write-Host 'Deployed.'
