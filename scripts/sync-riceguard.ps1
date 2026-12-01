[CmdletBinding()]
param([string]$BoardHost = "cat@10.124.127.127")

$ErrorActionPreference = "Stop"
$repo = "https://github.com/zhang-hn-1/shawn.git"
$branch = "riceguard-endpoint"
$root = Join-Path $env:LOCALAPPDATA "RiceGuard"
$checkout = Join-Path $root "endpoint"
$env:GIT_TERMINAL_PROMPT = "0"
$env:GCM_INTERACTIVE = "never"
if ($BoardHost -notmatch '^[a-zA-Z0-9_.]+@[a-zA-Z0-9.-]+$') { throw "Invalid board SSH address." }

# Only the user's running service on a known SSH host can supply an address.
$probe = @'
for service in riceguard-quick-link riceguard-remote-link; do
    if systemctl --user is-active --quiet "$service"; then
        journalctl --user -b -u "$service" --no-pager -o cat |
            grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
        break
    fi
done
'@
$wire = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($probe.Replace([string][char]13, "")))
$address = $wire | ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=4 $BoardHost 'base64 -di | bash'
if ($LASTEXITCODE -ne 0 -or !$address) { Write-Output "Board offline or tunnel still starting."; return }
$address = ([string]$address).Trim()
if ($address -notmatch '^https://[a-z0-9]+(-[a-z0-9]+)*\.trycloudflare\.com$') { throw "Unexpected board origin." }

function RunGit([string[]]$Arguments) {
    & git @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Git operation failed." }
}
New-Item -ItemType Directory -Force $root | Out-Null
if (!(Test-Path -LiteralPath (Join-Path $checkout ".git"))) {
    RunGit -Arguments @("clone","--depth=1","--single-branch","--branch",$branch,$repo,$checkout)
}
$actualRepo = (& git -C $checkout remote get-url origin)
$actualBranch = (& git -C $checkout branch --show-current)
if ($actualRepo -ne $repo -or $actualBranch -ne $branch) { throw "Unexpected endpoint checkout." }
$file = Join-Path $checkout "connection.json"
$ahead = (& git -C $checkout rev-list --count "origin/$branch..HEAD")
if ($LASTEXITCODE -ne 0) { throw "Cannot check publication state." }
if ((Get-Content -Raw $file | ConvertFrom-Json).origin -eq $address -and $ahead -eq "0") { return }
$headers = & curl.exe --silent --max-time 8 --dump-header - --output NUL "$address/api/v1/rk3588/telemetry"
if ($LASTEXITCODE -ne 0 -or !($headers -match '^HTTP/\S+\s+401\b') -or !($headers -match '^www-authenticate:\s*Basic\b')) {
    Write-Output "Waiting for the authenticated board gateway."
    return
}
RunGit -Arguments @("-C",$checkout,"pull","--ff-only","origin",$branch)
if ((Get-Content -Raw $file | ConvertFrom-Json).origin -ne $address) {
    $json = ConvertTo-Json @{ origin = $address }
    [IO.File]::WriteAllText($file, $json + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    RunGit -Arguments @("-C",$checkout,"add","--","connection.json")
    RunGit -Arguments @("-C",$checkout,"commit","--only","-m","Refresh RiceGuard board address","--","connection.json")
}
RunGit -Arguments @("-C",$checkout,"push","origin","HEAD:refs/heads/$branch")
