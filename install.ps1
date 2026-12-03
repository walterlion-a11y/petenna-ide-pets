$ErrorActionPreference = "Stop"

$Repo = "walterlion-a11y/petenna-ide-pets"
$VsixUrl = "https://github.com/$Repo/releases/latest/download/petenna-ide-pets-0.1.0.vsix"
$AgZipUrl = "https://github.com/$Repo/releases/latest/download/petenna-antigravity-plugin-0.1.0.zip"
$TmpDir = Join-Path $env:TEMP "petenna-ide-pets-install"
New-Item -ItemType Directory -Force $TmpDir | Out-Null

Write-Host "`n[Petenna] Installing Photorealistic AI Coding Pets..." -ForegroundColor Yellow

# 1. Install VSIX into detected VS Code / Cursor / Windsurf / Trae IDEs
$VsixPath = Join-Path $TmpDir "petenna-ide-pets-0.1.0.vsix"
$IdeClis = @("cursor", "code", "windsurf", "trae")
$InstalledIdes = @()

foreach ($cli in $IdeClis) {
    if (Get-Command $cli -ErrorAction SilentlyContinue) {
        if (-not (Test-Path $VsixPath)) {
            Write-Host "Downloading VSIX extension..." -ForegroundColor Cyan
            Invoke-WebRequest -Uri $VsixUrl -OutFile $VsixPath -UseBasicParsing
        }
        Write-Host "Installing into $cli ..." -ForegroundColor Cyan
        & $cli --install-extension $VsixPath --force | Out-Null
        $InstalledIdes += $cli
    }
}

# 2. Install Antigravity Native Plugin (MCP App Side Pane)
$GeminiDir = Join-Path $env:USERPROFILE ".gemini"
$InstalledAg = $false
if (Test-Path $GeminiDir) {
    $AgZip = Join-Path $TmpDir "petenna-antigravity-plugin-0.1.0.zip"
    $AgDest = Join-Path $GeminiDir "config\plugins\petenna-pet"
    Write-Host "Downloading Antigravity MCP App plugin..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $AgZipUrl -OutFile $AgZip -UseBasicParsing
    if (Test-Path $AgDest) { Remove-Item -Recurse -Force $AgDest }
    New-Item -ItemType Directory -Force $AgDest | Out-Null
    Expand-Archive -Path $AgZip -DestinationPath $AgDest -Force
    $InstalledAg = $true
}

Write-Host "`n=== Petenna Installation Summary ===" -ForegroundColor Green
if ($InstalledIdes.Count -gt 0) {
    Write-Host "  [OK] IDE Sidebar Extension installed for: $($InstalledIdes -join ', ')" -ForegroundColor Green
    Write-Host "       Click the Paw icon in your Activity Bar to meet your 5 HD pets!"
} else {
    Write-Host "  [--] No Cursor / VS Code CLI found in PATH. Download the .vsix from GitHub Releases and install via 'Install from VSIX...'." -ForegroundColor DarkYellow
}
if ($InstalledAg) {
    Write-Host "  [OK] Antigravity Plugin installed at: $env:USERPROFILE\.gemini\config\plugins\petenna-pet" -ForegroundColor Green
    Write-Host "       Open '+' in the Antigravity side pane and select 'Petenna 萌宠'!"
}
Write-Host "`nWant to turn YOUR OWN real cat or dog photo into a coding & desktop pet?" -ForegroundColor Magenta
Write-Host "  -> https://www.petenna.com/pets/?utm_source=ide_installer_win`n" -ForegroundColor Cyan
