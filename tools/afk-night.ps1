<#
  Launches the nightly session of the userscript in the real browser.

  Chrome freezes timers of a background tab, discards it
  when memory is low and pauses requestAnimationFrame when the window
  is covered. All three kill a night of racing: the typer stays
  waiting for a frame that does not arrive and the game treats it as inactive after 12 s. The
  flags below disarm the three brakes.

  Usage:
    pwsh -File tools/afk-night.ps1              # detects the browser and launches
    pwsh -File tools/afk-night.ps1 -DryRun      # only shows the command line
    pwsh -File tools/afk-night.ps1 -Browser brave
    pwsh -File tools/afk-night.ps1 -Reuse       # one is already open: only opens the tab

  Leaves the window visible. Minimizing it breaks nothing with these flags, but
  covering it with another fullscreen window is exactly the case Chrome treats
  as hidden, and that is what --disable-features=CalculateNativeWinOcclusion is for.
#>
[CmdletBinding()]
param(
  [ValidateSet('auto', 'chrome', 'brave', 'edge')][string]$Browser = 'auto',
  [string]$Url = 'https://www.nitrotype.com/garage',
  [switch]$Install,
  [switch]$Reuse,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$candidates = [ordered]@{
  chrome = @(
    (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe')
  )
  brave  = @(
    (Join-Path $env:ProgramFiles 'BraveSoftware\Brave-Browser\Application\brave.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'BraveSoftware\Brave-Browser\Application\brave.exe')
  )
  edge   = @(
    (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
  )
}

$exe = $null
$chosen = $null
foreach ($name in $candidates.Keys) {
  if ($Browser -ne 'auto' -and $Browser -ne $name) { continue }
  foreach ($path in $candidates[$name]) {
    if ($path -and (Test-Path -LiteralPath $path)) { $exe = $path; $chosen = $name; break }
  }
  if ($exe) { break }
}
if (-not $exe) { throw "could not find the browser ($Browser)" }

# Profiles live outside the install tree; if the folder does not exist the
# browser starts from zero and the userscript is not installed.
$profileRoot = switch ($chosen) {
  'chrome' { Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data' }
  'brave' { Join-Path $env:LOCALAPPDATA 'BraveSoftware\Brave-Browser\User Data' }
  'edge' { Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\User Data' }
}

$flags = @(
  '--disable-background-timer-throttling'   # hidden tab timers
  '--disable-backgrounding-occluded-windows' # covered windows
  '--disable-renderer-backgrounding'         # renderer priority
  '--disable-features=CalculateNativeWinOcclusion,MemorySaverMode'
  '--no-first-run'
  '--no-default-browser-check'
)

$running = @(Get-Process -Name $chosen -ErrorAction SilentlyContinue)
if ($running.Count -gt 0 -and -not $Reuse) {
  Write-Warning "$chosen is already open ($($running.Count) processes): a second instance reuses the first and drops the flags. Close $chosen and launch again, or use -Reuse to open only the tab."
}

if (-not (Test-Path -LiteralPath $profileRoot)) {
  Write-Warning "no profile for $chosen at $profileRoot"
  Write-Host '  Before leaving the night running:' -ForegroundColor Yellow
  Write-Host '   1. install Tampermonkey (or Violentmonkey) in that browser' -ForegroundColor Yellow
  Write-Host '   2. open nitro-wraith.user.js and confirm the install' -ForegroundColor Yellow
  Write-Host '   3. sign in to nitrotype.com with the userscript account' -ForegroundColor Yellow
}

if ($Reuse) {
  Write-Host "opening $Url in the already open instance of $chosen"
  if (-not $DryRun) { Start-Process -FilePath $exe -ArgumentList @($Url) | Out-Null }
  return
}

# -Install opens the install page in the same window with flags, so
# you do not have to close the browser after installing.
$targets = @()
if ($Install) {
  $targets += 'https://raw.githubusercontent.com/ezurinho/nitro-wraith/main/nitro-wraith.user.js'
}
$targets += $Url

$args = $flags + $targets
Write-Host ("{0} -> {1}" -f $chosen, $exe)
Write-Host ("arguments: {0}" -f ($args -join ' '))
if ($DryRun) { return }

$proc = Start-Process -FilePath $exe -ArgumentList $args -PassThru
Write-Host "pid $($proc.Id)  -  the window stays visible; do not close it until morning" -ForegroundColor Green
Write-Host 'Check in 30 s: the panel has to say  state  waiting - starts by itself' -ForegroundColor DarkGray
