#requires -Version 5.1
<#
.SYNOPSIS
  Deploy one ship of a change Devis made to itself, or install a GitHub release of
  Devis; check the new build came up, and roll back to the previous build when it didn't.

.DESCRIPTION
  Devis starts this detached (through WMI, so it outlives the service it replaces).

  A ship (-Ship): right after Devis fast-forwards master in its source folder to a
  change the user shipped. Devis runs the copy from the commit before the ship, which
  is known to work.

  A release (-Release): once Devis has downloaded a release's Setup and checked its
  SHA-512. Devis runs the copy shipped with the build that's running.

  1. Wait a few seconds, so the turn or request that started it can end.
  2. Copy the install folder to Devis.prev: the build to roll back to.
  3. A ship: npm install in the source folder, when the ship changed package.json or
     package-lock.json. Then run scripts\deploy-desktop.ps1 from the source folder in a
     child PowerShell: -Force for "ship now", else it waits up to -WaitMinutes for the
     work in flight. While it waits, <name>.now in StateDir (the service writes it when
     the user clicks Ship now) ends the wait; the deploy learns that file's path from
     DEVIS_DEPLOY_NOW_FILE. It exits 3 when Devis stayed busy and nothing was replaced.
     A release: for "now", stop Devis at once; else wait for the work in flight. Then run
     Setup with /S, which waits up to 10 more minutes and exits 2 when Devis is still busy;
     wait and run it again until -WaitMinutes is up. Then start the new Devis.
  4. Check the new service answers with the shipped commit, or the release's version.
  5. When it doesn't:
     - if nothing was replaced and the old build still runs, leave it running ("failed");
     - otherwise stop what runs, copy Devis.prev back and start it ("rolled-back").
     For a ship, either way, put master back to -Before when it's still at -Commit and
     clean, and write the result before the old build starts, so its service reads it.
  6. Write <name>.result.json, which the service reads to settle the ship or the update.

.PARAMETER Source
  A ship: Devis' source folder, on master at -Commit.

.PARAMETER Ship
  A ship: its number, N.

.PARAMETER Commit
  A ship: master after the ship, the commit the new build must report.

.PARAMETER Before
  A ship: master before the ship, which a failed ship resets to.

.PARAMETER NpmInstall
  A ship: run npm install in the source folder first.

.PARAMETER Release
  A release: its version, which the new build must report.

.PARAMETER Installer
  A release: the downloaded, checked Devis-Setup-<version>.exe.

.PARAMETER Mode
  idle (deploy once the service has no work in flight) or now (stop it at once).

.PARAMETER StateDir
  Where the log and the result go.

.PARAMETER DelaySeconds
  How long to wait before starting. Defaults to 8.

.PARAMETER HealthSeconds
  How long the new service has to come up. Defaults to 120.

.PARAMETER WaitMinutes
  How long to wait for the work in flight. Defaults to 60; Devis passes 720 for a ship
  "when the workers are done".

.PARAMETER InstallDir
  The install folder. Defaults to %LOCALAPPDATA%\Programs\Devis.

.PARAMETER ServiceInfo
  The running service's service.json. Defaults to %APPDATA%\ADO PR Ops\service.json.

.OUTPUTS
  StateDir\<name>.log: the updater's steps, where <name> is ship-N or release-<version>.
  StateDir\<name>.deploy.out.log and <name>.deploy.err.log: the deploy's or Setup's output.
  StateDir\<name>.result.json: {state: live|rolled-back|failed, commit, version, note, retry, logTail}.
  retry is true when a release or a ship didn't install only because Devis stayed busy.
  Exit code 0 when the new build is live, 1 otherwise.
  It reads StateDir\<name>.now (see step 3) and deletes it once the deploy is done.
#>
[CmdletBinding(DefaultParameterSetName = 'Ship')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Ship')][string]$Source,
    [Parameter(Mandatory, ParameterSetName = 'Ship')][int]$Ship,
    [Parameter(Mandatory, ParameterSetName = 'Ship')][string]$Commit,
    [Parameter(Mandatory, ParameterSetName = 'Ship')][string]$Before,
    [Parameter(ParameterSetName = 'Ship')][switch]$NpmInstall,
    [Parameter(Mandatory, ParameterSetName = 'Release')][string]$Release,
    [Parameter(Mandatory, ParameterSetName = 'Release')][string]$Installer,
    [ValidateSet('idle', 'now')][string]$Mode = 'idle',
    [Parameter(Mandatory)][string]$StateDir,
    [int]$DelaySeconds = 8,
    [int]$HealthSeconds = 120,
    [int]$WaitMinutes = 60,
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\Devis'),
    [string]$ServiceInfo = (Join-Path $env:APPDATA 'ADO PR Ops\service.json')
)

Set-StrictMode -Version Latest
# Native commands report through exit codes here; their stderr must not stop the script.
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$IsRelease = $PSCmdlet.ParameterSetName -eq 'Release'
$PrevDir = Join-Path (Split-Path -Parent $InstallDir) ((Split-Path -Leaf $InstallDir) + '.prev')
$ExeName = 'devis.exe'
$ServiceInfoPath = $ServiceInfo
$Main = 'master'
$Name = if ($IsRelease) { "release-$Release" } else { "ship-$Ship" }

New-Item -ItemType Directory -Force -Path $StateDir | Out-Null
$LogPath = Join-Path $StateDir "$Name.log"
$DeployOut = Join-Path $StateDir "$Name.deploy.out.log"
$DeployErr = Join-Path $StateDir "$Name.deploy.err.log"
$ResultPath = Join-Path $StateDir "$Name.result.json"
$NowFile = Join-Path $StateDir "$Name.now"

function Write-Log([string]$Text) {
    Add-Content -LiteralPath $LogPath -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $Text" -Encoding UTF8
}

function Read-Tail([string]$Path, [int]$Lines) {
    # The deploy's window may still hold its log open, so read with sharing.
    if (-not (Test-Path -LiteralPath $Path)) { return @() }
    try {
        $stream = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite, Delete')
        try { $text = (New-Object IO.StreamReader($stream, $true)).ReadToEnd() } finally { $stream.Dispose() }
        return @($text -split "\r?\n" | Where-Object { $_.Trim() } | Select-Object -Last $Lines)
    } catch { return @() }
}

function Write-Result([string]$State, [string]$Note, [switch]$Retry) {
    $tail = @(Read-Tail $DeployOut 30) + @(Read-Tail $DeployErr 20) + @(Read-Tail $LogPath 15)
    $json = [pscustomobject]@{ state = $State; commit = $Commit; version = $Release; note = $Note; retry = [bool]$Retry; logTail = ($tail -join "`n") } | ConvertTo-Json
    $tmp = "$ResultPath.tmp"
    Set-Content -LiteralPath $tmp -Value $json -Encoding UTF8
    Move-Item -LiteralPath $tmp -Destination $ResultPath -Force
    Write-Log "Result: $State. $Note"
}

function Invoke-Git([string[]]$GitArgs) {
    # stdout of a git command in the source folder, or $null when it fails.
    $out = & git -C $Source -c core.longpaths=true @GitArgs 2>$null
    if ($LASTEXITCODE -ne 0) { return $null }
    return (@($out) -join "`n").Trim()
}

function Get-ServiceStatus {
    # The running service's status, or $null when none answers.
    if (-not (Test-Path -LiteralPath $ServiceInfoPath)) { return $null }
    try { $info = Get-Content -LiteralPath $ServiceInfoPath -Raw | ConvertFrom-Json } catch { return $null }
    if (-not (Get-Process -Id $info.pid -ErrorAction SilentlyContinue)) { return $null }
    try {
        $status = Invoke-RestMethod -Uri "$($info.url)api/service/status" -TimeoutSec 10
        if ($status.pid -eq $info.pid) { return $status }
    } catch { }
    return $null
}

function Get-StatusCommit($Status) {
    if (-not $Status) { return $null }
    $prop = $Status.PSObject.Properties['commit']
    if ($prop) { return [string]$prop.Value }
    return $null
}

function Get-StatusVersion($Status) {
    if (-not $Status) { return $null }
    $prop = $Status.PSObject.Properties['version']
    if ($prop) { return [string]$prop.Value }
    return $null
}

function Test-IsNew($Status) {
    # Whether a service status is the new build: the shipped commit, or the release's version.
    if ($IsRelease) { return (Get-StatusVersion $Status) -eq $Release }
    return (Get-StatusCommit $Status) -eq $Commit
}

function Test-ShipBeforeInstall([string]$Log) {
    # Older deploy scripts printed the same install line before their in-place mirror.
    # An old service can still answer after some of those files have already been replaced.
    if (-not (Test-Path -LiteralPath $Log -PathType Leaf)) { return $false }
    try { $lines = @(Get-Content -LiteralPath $Log -ErrorAction Stop) }
    catch { Write-Warning "Couldn't determine the deploy phase from ${Log}: $_"; return $false }
    return ($lines -match '^>> (Building|Packaging|Staging the new build)\.\.\.$').Count -gt 0 -and
        ($lines -match '^>> Installing to ').Count -eq 0
}

function Wait-NewService {
    # True once a running service reports the new build.
    $deadline = (Get-Date).AddSeconds($HealthSeconds)
    while ((Get-Date) -lt $deadline) {
        $status = Get-ServiceStatus
        if ($status -and $status.state -eq 'running' -and (Test-IsNew $status)) { return $true }
        Start-Sleep -Seconds 3
    }
    return $false
}

function Start-Hidden([string]$File, [string]$Arguments, [string]$WorkDir, [string]$OutLog, [string]$ErrLog) {
    # Start a process and wait for it alone. Start-Process -Wait would also wait for the app the deploy launches.
    $p = Start-Process -FilePath $File -ArgumentList $Arguments -WorkingDirectory $WorkDir -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput $OutLog -RedirectStandardError $ErrLog
    $null = $p.Handle  # Keep the handle, or ExitCode is empty once it exits.
    $p.WaitForExit()
    return $p.ExitCode
}

function Invoke-Npm([string]$What) {
    Write-Log "npm install ($What)..."
    $out = Join-Path $StateDir "$Name.npm.out.log"
    $err = Join-Path $StateDir "$Name.npm.err.log"
    $code = Start-Hidden 'cmd.exe' '/d /c npm install --no-audit --no-fund' $Source $out $err
    Write-Log "npm install exited $code."
    if ($code -ne 0) { foreach ($line in @(Read-Tail $err 15)) { Write-Log "npm: $line" } }
    return $code -eq 0
}

function Stop-Running {
    # Stop the service and every window of the installed app.
    $status = Get-ServiceStatus
    if ($status) {
        Write-Log "Stopping the service (PID $($status.pid))..."
        try { Invoke-RestMethod -Method Post -Uri "$($status.url)api/service/stop" -ContentType 'application/json' -Body '{}' -TimeoutSec 10 | Out-Null } catch { }
        $deadline = (Get-Date).AddSeconds(30)
        while ((Get-Date) -lt $deadline -and (Get-Process -Id $status.pid -ErrorAction SilentlyContinue)) { Start-Sleep -Milliseconds 250 }
        Stop-Process -Id $status.pid -Force -ErrorAction SilentlyContinue
    }
    $root = [IO.Path]::GetFullPath($InstallDir).TrimEnd('\') + '\'
    $procs = @(Get-CimInstance Win32_Process -Filter "Name = '$ExeName'" |
        Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) })
    foreach ($proc in $procs) { Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue }
    $deadline = (Get-Date).AddSeconds(15)
    while ((Get-Date) -lt $deadline -and @($procs | Where-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }).Count) {
        Start-Sleep -Milliseconds 250
    }
}

function Reset-Master {
    # Put master back where it was, when it's still on the ship and nothing else is in the way. A release has no master.
    if ($IsRelease) { return }
    $head = Invoke-Git @('rev-parse', 'HEAD')
    $branch = Invoke-Git @('symbolic-ref', '--short', '-q', 'HEAD')
    $dirty = Invoke-Git @('status', '--porcelain', '--untracked-files=no')
    if ($head -ne $Commit -or $branch -ne $Main -or $dirty) {
        Write-Log "Master left as is (HEAD $head on '$branch'$(if ($dirty) { ', with changes' }))."
        return
    }
    & git -C $Source reset -q --keep $Before 2>&1 | ForEach-Object { Write-Log "git: $_" }
    if ($LASTEXITCODE -eq 0) {
        Write-Log "Master is back at $Before."
        if ($NpmInstall) { [void](Invoke-Npm 'back to the previous dependencies') }
    } else {
        Write-Log "Couldn't reset master (exit $LASTEXITCODE)."
    }
}

function Restore-Previous([string]$Why) {
    if (-not (Test-Path -LiteralPath (Join-Path $PrevDir $ExeName))) {
        Reset-Master
        Write-Result 'failed' "$Why There was no previous build to roll back to; deploy it again by hand."
        return
    }
    Write-Log "Rolling back: $Why"
    Stop-Running
    robocopy $PrevDir $InstallDir /MIR /NFL /NDL /NJH /NJS /NP /R:3 /W:1 | Out-Null
    $copied = $LASTEXITCODE -lt 8
    Reset-Master
    if (-not $copied) {
        Write-Result 'failed' "$Why Copying the previous build back failed too (robocopy exit $LASTEXITCODE); deploy it again by hand."
        return
    }
    # The result goes first: the old service reads it as it starts.
    Write-Result 'rolled-back' $Why
    Start-Process -FilePath (Join-Path $InstallDir $ExeName) | Out-Null
}

function Wait-Idle([datetime]$Deadline) {
    # Until the running service has no work in flight, or the deadline. Setup checks again itself.
    $told = $false
    while ((Get-Date) -lt $Deadline) {
        $status = Get-ServiceStatus
        if (-not $status) { return }
        $work = if ($status.PSObject.Properties['work']) { @($status.work) } else { @() }
        if ($work.Count -eq 0) { return }
        if (-not $told) {
            Write-Log "Waiting for the work in flight: $((@($work | ForEach-Object { $_.label }) | Select-Object -First 5) -join '; ')"
            $told = $true
        }
        Start-Sleep -Seconds 15
    }
}

function Install-Release {
    # Run Setup silently; its exit code: 0 installed, 2 Devis was still busy and nothing was replaced.
    $deadline = (Get-Date).AddMinutes($WaitMinutes)
    $round = 0
    while ($true) {
        $round++
        if ($Mode -eq 'now') { Stop-Running } else { Wait-Idle $deadline }
        Write-Log "Running Setup /S (round $round)..."
        $code = Start-Hidden $Installer '/S' (Split-Path -Parent $Installer) $DeployOut $DeployErr
        Write-Log "Setup exited $code."
        if ($code -ne 2 -or $Mode -eq 'now' -or (Get-Date) -ge $deadline) { return $code }
        Write-Log 'Devis was still busy, so Setup left it as it was. Waiting again.'
    }
}

if ($IsRelease) { Write-Log "Release $Release from $Installer, mode $Mode, into $InstallDir." }
else { Write-Log "Ship $Ship of $Commit (before: $Before), mode $Mode, from $Source." }
$deploying = $false
try {
    Start-Sleep -Seconds $DelaySeconds

    if (Test-Path -LiteralPath (Join-Path $InstallDir $ExeName)) {
        Write-Log 'Keeping the running build in Devis.prev...'
        robocopy $InstallDir $PrevDir /MIR /NFL /NDL /NJH /NJS /NP /R:3 /W:1 | Out-Null
        if ($LASTEXITCODE -ge 8) {
            Reset-Master
            Write-Result 'failed' "Couldn't keep a copy of the running build (robocopy exit $LASTEXITCODE), so nothing was deployed."
            exit 1
        }
    } else {
        Write-Log "There's no installed build to keep."
    }

    if ($IsRelease) {
        if (-not (Test-Path -LiteralPath $Installer)) {
            Write-Result 'failed' "Setup isn't at $Installer any more, so nothing was installed."
            exit 1
        }
        $deploying = $true
        $code = Install-Release
        if ($code -eq 0) {
            Write-Log 'Starting the new build...'
            Start-Process -FilePath (Join-Path $InstallDir $ExeName) | Out-Null
        }
    } else {
        if ($NpmInstall -and -not (Invoke-Npm 'the ship changed the dependencies')) {
            Reset-Master
            Write-Result 'failed' 'npm install failed, so nothing was deployed.'
            exit 1
        }

        $deploy = Join-Path $Source 'scripts\deploy-desktop.ps1'
        $wait = if ($Mode -eq 'now') { '-Force' } else { "-WaitMinutes $WaitMinutes" }
        Write-Log "Deploying ($wait)..."
        $deploying = $true
        # Through the environment, not a parameter: a ship of an older deploy script wouldn't know it.
        $env:DEVIS_DEPLOY_NOW_FILE = $NowFile
        $code = Start-Hidden 'powershell.exe' "-NoProfile -ExecutionPolicy Bypass -File `"$deploy`" $wait" $Source $DeployOut $DeployErr
        Write-Log "The deploy exited $code."
        if (Test-Path -LiteralPath $NowFile) {
            Write-Log 'You asked to ship now while it waited.'
            Remove-Item -LiteralPath $NowFile -Force -ErrorAction SilentlyContinue
        }
    }

    if ($code -eq 0 -and (Wait-NewService)) {
        Write-Result 'live' ''
        exit 0
    }

    $old = Get-ServiceStatus
    if ($code -ne 0 -and $old -and -not (Test-IsNew $old) -and ($IsRelease -or $code -eq 3 -or (Test-ShipBeforeInstall $DeployOut))) {
        # It stopped before anything was replaced: the running build stays.
        Reset-Master
        if ($IsRelease -and $code -eq 2) {
            Write-Result 'failed' "Devis was still busy after $WaitMinutes minutes, so Setup didn't replace anything. It tries again at the next check." -Retry
        } elseif ($IsRelease) {
            Write-Result 'failed' "Setup stopped (exit $code) before replacing anything, so the running build stayed."
        } elseif ($code -eq 3) {
            $waited = if ($WaitMinutes -ge 120 -and $WaitMinutes % 60 -eq 0) { "$($WaitMinutes / 60) hours" } else { "$WaitMinutes minutes" }
            Write-Result 'failed' "Devis was still busy after $waited, so nothing was replaced." -Retry
        } else {
            Write-Result 'failed' 'The deploy stopped before replacing anything, so the running build stayed.'
        }
        exit 1
    }
    $what = if ($IsRelease) { 'Setup' } else { 'The deploy' }
    $why = if ($code -ne 0) { "$what failed (exit $code) partway." } else { "The new build didn't come up within $HealthSeconds seconds." }
    Restore-Previous $why
    exit 1
} catch {
    $message = $_.Exception.Message
    Write-Log "Updater error: $message"
    try {
        if (-not (Test-Path -LiteralPath $ResultPath)) {
            if ($deploying) { Restore-Previous "The updater hit an error: $message" }
            else {
                Reset-Master
                Write-Result 'failed' "The updater hit an error before deploying, so the running build stayed: $message"
            }
        }
    } catch { Write-Log "Rollback error: $($_.Exception.Message)" }
    exit 1
}
