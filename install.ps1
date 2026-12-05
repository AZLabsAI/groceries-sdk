# AZ Labs Groceries CLI + Agent Skill zero-clone installer (Windows PowerShell 5.1+ / 7+, Node 18+)
# Usage: irm https://azlabs.ai/install/groceries.ps1 | iex
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$BaseUrl = if ($env:AZLABS_INSTALL_BASE_URL) { $env:AZLABS_INSTALL_BASE_URL } else { 'https://azlabs.ai/install' }
$FallbackRaw = 'https://raw.githubusercontent.com/AZLabsAI/groceries-sdk/main'
$LocalAppData = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $HOME 'AppData\Local' }
$BinDir = if ($env:AZLABS_BIN_DIR) { $env:AZLABS_BIN_DIR } else { Join-Path $LocalAppData 'azlabs\bin' }
$MjsPath = Join-Path $BinDir 'azlabs-groceries.mjs'
$CmdPath = Join-Path $BinDir 'azlabs-groceries.cmd'
$SkillDirs = @(
  (Join-Path $HOME '.agents\skills\azlabs-groceries'),
  (Join-Path $HOME '.claude\skills\azlabs-groceries')
)

# 1. Verify Node 18+
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw 'Node.js 18+ is required (not found on PATH). Install it from https://nodejs.org and re-run.' }
$nodeMajor = [int](& node -p "parseInt(process.versions.node.split('.')[0], 10)")
if ($nodeMajor -lt 18) { throw "Node.js 18+ is required (found $(& node -v))." }

function Get-AzFile([string]$Primary, [string]$Fallback, [string]$Dest) {
  foreach ($url in @($Primary, $Fallback)) {
    if (-not $url) { continue }
    try {
      Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $Dest
      return
    } catch { }
  }
  throw "Failed to download $Primary"
}

# 2. Download the prebuilt zero-dependency CLI and Agent Skill into a private temp folder
$Tmp = Join-Path ([IO.Path]::GetTempPath()) ("azlabs-groceries-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $Tmp | Out-Null
try {
  Get-AzFile "$BaseUrl/azlabs-groceries.mjs" "$FallbackRaw/dist/cli.mjs" (Join-Path $Tmp 'azlabs-groceries.mjs')
  Get-AzFile "$BaseUrl/SKILL.md" "$FallbackRaw/skills/azlabs-groceries/SKILL.md" (Join-Path $Tmp 'SKILL.md')

  # 3. Install the CLI, a .cmd shim and the skills
  New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
  Copy-Item (Join-Path $Tmp 'azlabs-groceries.mjs') $MjsPath -Force
  # The shim lets cmd.exe, PowerShell and Git Bash run `azlabs-groceries` directly.
  $shim = "@echo off`r`nnode `"%~dp0azlabs-groceries.mjs`" %*`r`n"
  [IO.File]::WriteAllText($CmdPath, $shim, (New-Object Text.ASCIIEncoding))
  foreach ($dir in $SkillDirs) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    Copy-Item (Join-Path $Tmp 'SKILL.md') (Join-Path $dir 'SKILL.md') -Force
  }
} finally {
  Remove-Item -Recurse -Force $Tmp -ErrorAction SilentlyContinue
}

# 4. Add the bin folder to the User PATH (no admin needed) and to this session
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$parts = @(); if ($userPath) { $parts = $userPath.Split(';') | Where-Object { $_ } }
if ($parts -notcontains $BinDir) {
  [Environment]::SetEnvironmentVariable('Path', (($parts + $BinDir) -join ';'), 'User')
  Write-Host "Added $BinDir to your User PATH (open a new terminal to pick it up)."
}
if (($env:Path.Split(';')) -notcontains $BinDir) { $env:Path = "$env:Path;$BinDir" }

# 5. Verify immediately
$version = (& $CmdPath --version) 2>&1
if ($LASTEXITCODE -ne 0) { throw "Installed CLI failed its --version check: $version" }
Write-Host "Installed $version"
Write-Host "  CLI:    $CmdPath"
foreach ($dir in $SkillDirs) { Write-Host "  Skill:  $(Join-Path $dir 'SKILL.md')" }
Write-Host ''
Write-Host 'Next: create a free key at https://azlabs.ai/account, then store it without printing it:'
Write-Host '  setx AZLABS_API_KEY "sk-azl-live-..."     (open a new terminal afterwards)'
Write-Host '  azlabs-groceries compare "2L Coke" --country ZA'
