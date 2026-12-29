# AGY Gradient - Windows Installer (PowerShell 5.1 compatible)
# Builds dist/, installs plugin into ~/.gemini/config/plugins/agy-gradient,
# and optionally creates a dedicated Desktop shortcut passing ONLY --remote-debugging-port=0.
# NEVER modifies official shortcuts, app.asar, or config.json, and NEVER kills Antigravity.

[CmdletBinding()]
param(
    [switch]$NoShortcut,
    [string]$AntigravityExe = ''
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BuildScript = Join-Path (Join-Path $RepoRoot 'scripts') 'build.mjs'

# 1. Verify Node.js >= 20
$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($null -eq $NodeCmd) {
    throw 'Node.js >= 20 is required but "node" was not found in PATH.'
}

$NodeVersionRaw = (& node -p "process.versions.node").Trim()
if ($LASTEXITCODE -ne 0) {
    throw 'Failed to query Node.js version.'
}
$NodeMajor = [int]($NodeVersionRaw.Split('.')[0])
if ($NodeMajor -lt 20) {
    throw "Node.js >= 20 is required (found v$NodeVersionRaw)."
}

# 2. Build runtime & style bundle
if (-not (Test-Path -LiteralPath $BuildScript)) {
    throw "Build script not found: $BuildScript"
}
Write-Host '[AGY Gradient] Building dist/ bundle...'
& node $BuildScript
if ($LASTEXITCODE -ne 0) {
    throw "Build failed with exit code $LASTEXITCODE."
}

# 3. Copy plugin payload into ~/.gemini/config/plugins/agy-gradient
$GeminiDir = Join-Path $env:USERPROFILE '.gemini'
$ConfigDir = Join-Path $GeminiDir 'config'
$PluginsDir = Join-Path $ConfigDir 'plugins'
$TargetDir = Join-Path $PluginsDir 'agy-gradient'

if (-not (Test-Path -LiteralPath $TargetDir)) {
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

$CopyItems = @('plugin.json', 'package.json', 'assets', 'bin', 'dist', 'sidecars', 'src')
Write-Host "[AGY Gradient] Installing plugin files to $TargetDir ..."

foreach ($Item in $CopyItems) {
    $SrcPath = Join-Path $RepoRoot $Item
    $DstPath = Join-Path $TargetDir $Item
    if (-not (Test-Path -LiteralPath $SrcPath)) {
        throw "Required plugin artifact missing: $SrcPath"
    }
    $SrcItem = Get-Item -LiteralPath $SrcPath
    if (-not $SrcItem.PSIsContainer) {
        Copy-Item -LiteralPath $SrcPath -Destination $DstPath -Force
        continue
    }
    if (-not (Test-Path -LiteralPath $DstPath)) {
        New-Item -ItemType Directory -Path $DstPath -Force | Out-Null
    }
    $ExpectedFiles = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
    Get-ChildItem -LiteralPath $SrcPath -Recurse -File | ForEach-Object {
        $Rel = $_.FullName.Substring($SrcPath.Length).TrimStart('\', '/')
        [void]$ExpectedFiles.Add($Rel)
        $DstFile = Join-Path $DstPath $Rel
        $DstParent = Split-Path -Parent $DstFile
        if (-not (Test-Path -LiteralPath $DstParent)) {
            New-Item -ItemType Directory -Path $DstParent -Force | Out-Null
        }
        Copy-Item -LiteralPath $_.FullName -Destination $DstFile -Force
    }
    Get-ChildItem -LiteralPath $DstPath -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
        $DstRel = $_.FullName.Substring($DstPath.Length).TrimStart('\', '/')
        if (-not $ExpectedFiles.Contains($DstRel)) {
            Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
        }
    }
}

# 4. Optionally create dedicated Desktop shortcut (never touching official Antigravity.lnk)
$CreatedShortcut = ''
if (-not $NoShortcut) {
    $ResolvedExe = ''
    if (-not [string]::IsNullOrWhiteSpace($AntigravityExe)) {
        if (Test-Path -LiteralPath $AntigravityExe) {
            $ResolvedExe = (Resolve-Path -LiteralPath $AntigravityExe).Path
        } else {
            Write-Warning "Specified Antigravity executable not found: $AntigravityExe"
        }
    } else {
        $Candidates = @(
            (Join-Path (Join-Path (Join-Path $env:LOCALAPPDATA 'Programs') 'Antigravity') 'Antigravity.exe'),
            (Join-Path (Join-Path $env:LOCALAPPDATA 'Antigravity') 'Antigravity.exe'),
            (Join-Path (Join-Path $env:ProgramFiles 'Antigravity') 'Antigravity.exe')
        )
        if ($env:ProgramFiles -ne ${env:ProgramFiles(x86)} -and -not [string]::IsNullOrWhiteSpace(${env:ProgramFiles(x86)})) {
            $Candidates += (Join-Path (Join-Path ${env:ProgramFiles(x86)} 'Antigravity') 'Antigravity.exe')
        }
        foreach ($Cand in $Candidates) {
            if (Test-Path -LiteralPath $Cand) {
                $ResolvedExe = $Cand
                break
            }
        }
    }

    if (-not [string]::IsNullOrWhiteSpace($ResolvedExe)) {
        $DesktopDir = [Environment]::GetFolderPath('Desktop')
        if ([string]::IsNullOrWhiteSpace($DesktopDir) -or -not (Test-Path -LiteralPath $DesktopDir)) {
            $DesktopDir = Join-Path $env:USERPROFILE 'Desktop'
        }
        $ShortcutPath = Join-Path $DesktopDir 'Antigravity (AGY Gradient).lnk'
        $WshShell = New-Object -ComObject WScript.Shell
        $Shortcut = $WshShell.CreateShortcut($ShortcutPath)
        $Shortcut.TargetPath = $ResolvedExe
        $Shortcut.Arguments = '--remote-debugging-port=0'
        $Shortcut.WorkingDirectory = Split-Path -Parent $ResolvedExe
        $Shortcut.IconLocation = "$ResolvedExe,0"
        $Shortcut.Description = 'Launch Google Antigravity with loopback port for AGY Gradient'
        $Shortcut.Save()
        $CreatedShortcut = $ShortcutPath
        Write-Host "[AGY Gradient] Created dedicated shortcut: $ShortcutPath"
    } else {
        Write-Warning 'Antigravity.exe not found in default locations; skipped Desktop shortcut creation.'
        Write-Host '  Create it later with: node bin/agy-gradient.mjs shortcut --exe "<path-to-Antigravity.exe>"'
    }
}

Write-Host ''
Write-Host '[AGY Gradient] Installation complete.'
Write-Host "  Plugin dir : $TargetDir"
if (-not [string]::IsNullOrWhiteSpace($CreatedShortcut)) {
    Write-Host "  Shortcut   : $CreatedShortcut"
}
Write-Host '  Next step  : Restart Antigravity via "Antigravity (AGY Gradient)" when ready.'
