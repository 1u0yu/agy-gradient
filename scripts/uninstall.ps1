# AGY Gradient - Windows Uninstaller (PowerShell 5.1 compatible)
# Removes ~/.gemini/config/plugins/agy-gradient and the dedicated Desktop shortcut.
# Optional -PurgeData also removes sidecar_data/agy-gradient.
# NEVER modifies official shortcuts, app.asar, or config.json, and NEVER kills Antigravity.

[CmdletBinding()]
param(
    [switch]$PurgeData
)

$ErrorActionPreference = 'Stop'

$GeminiDir = Join-Path $env:USERPROFILE '.gemini'
$PluginDir = Join-Path (Join-Path (Join-Path $GeminiDir 'config') 'plugins') 'agy-gradient'

if (Test-Path -LiteralPath $PluginDir) {
    Remove-Item -LiteralPath $PluginDir -Recurse -Force
    Write-Host "[AGY Gradient] Removed plugin directory: $PluginDir"
} else {
    Write-Host "[AGY Gradient] Plugin directory not present: $PluginDir"
}

$DesktopCandidates = @()
$ResolvedDesktop = [Environment]::GetFolderPath('Desktop')
if (-not [string]::IsNullOrWhiteSpace($ResolvedDesktop)) {
    $DesktopCandidates += $ResolvedDesktop
}
$FallbackDesktop = Join-Path $env:USERPROFILE 'Desktop'
if ($DesktopCandidates -notcontains $FallbackDesktop) {
    $DesktopCandidates += $FallbackDesktop
}

foreach ($DesktopDir in $DesktopCandidates) {
    $ShortcutPath = Join-Path $DesktopDir 'Antigravity (AGY Gradient).lnk'
    if (Test-Path -LiteralPath $ShortcutPath) {
        Remove-Item -LiteralPath $ShortcutPath -Force
        Write-Host "[AGY Gradient] Removed dedicated shortcut: $ShortcutPath"
    }
}

if ($PurgeData) {
    $DataDirs = @(
        (Join-Path (Join-Path $GeminiDir 'sidecar_data') 'agy-gradient'),
        (Join-Path (Join-Path (Join-Path $GeminiDir 'antigravity') 'sidecar_data') 'agy-gradient')
    )
    foreach ($DataDir in $DataDirs) {
        if (Test-Path -LiteralPath $DataDir) {
            Remove-Item -LiteralPath $DataDir -Recurse -Force
            Write-Host "[AGY Gradient] Purged sidecar data: $DataDir"
        }
    }
}

Write-Host '[AGY Gradient] Uninstall complete. Official Antigravity files were not modified.'
