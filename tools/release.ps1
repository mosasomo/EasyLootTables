# Release Easy Loot Tables: asks for a comment, bumps the patch version, commits and pushes everything,
# zips the app into dist/, and publishes a GitHub release with that zip.
# Run it with release.bat. -DryRun builds the zip only (no version bump, commit, push or release).
param([switch]$DryRun)

$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
$utf8 = New-Object Text.UTF8Encoding $false

function Fail($msg) { Write-Host "`n$msg" -ForegroundColor Red; exit 1 }
function Run {
  & $args[0] $args[1..($args.Count - 1)]
  if ($LASTEXITCODE -ne 0) { Fail "Failed: $($args -join ' ')" }
}

foreach ($c in 'git', 'gh') { if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { Fail "$c is not installed." } }

$comment = Read-Host 'Release comment'
if ([string]::IsNullOrWhiteSpace($comment)) { Fail 'No comment given. Nothing was released.' }

# Next version: bump the patch number of APP_VERSION in js/util.js.
$utilPath = Join-Path $root 'js/util.js'
$util = [IO.File]::ReadAllText($utilPath)
if ($util -notmatch "APP_VERSION = '(\d+)\.(\d+)\.(\d+)'") { Fail "APP_VERSION not found in js/util.js" }
$old = "$($Matches[1]).$($Matches[2]).$($Matches[3])"
$new = "$($Matches[1]).$($Matches[2]).$([int]$Matches[3] + 1)"
if ($DryRun) { $new = $old }
$tag = "v$new"
Write-Host "`nReleasing $old -> $new" -ForegroundColor Cyan

$tmp = Join-Path $env:TEMP "elt-release-$new"
New-Item -ItemType Directory -Force $tmp | Out-Null

if (-not $DryRun) {
  git rev-parse -q --verify "refs/tags/$tag" | Out-Null
  if ($LASTEXITCODE -eq 0) { Fail "Tag $tag already exists." }

  [IO.File]::WriteAllText($utilPath, $util.Replace("APP_VERSION = '$old'", "APP_VERSION = '$new'"), $utf8)
  $readmePath = Join-Path $root 'README.md'
  $readme = [IO.File]::ReadAllText($readmePath)
  [IO.File]::WriteAllText($readmePath, $readme.Replace("<b>Version $old</b>", "<b>Version $new</b>"), $utf8)

  # Commit and push the source.
  $msgFile = Join-Path $tmp 'commit.txt'
  [IO.File]::WriteAllText($msgFile, "Version ${new}: $comment", $utf8)
  Run git add -A
  Run git commit -q -F $msgFile
  Run git pull -q --rebase origin main
  Run git push -q origin main
}

# Build the zip: just the app, no docs or videos.
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$zip = Join-Path $dist "EasyLootTables-$new.zip"
$paths = 'index.html', 'css', 'js', 'icons', 'manifest.webmanifest', 'README.md', 'docs/icon.svg' | Where-Object { Test-Path (Join-Path $root $_) }
Run git archive --format=zip --prefix=EasyLootTables/ -o $zip HEAD @paths
Write-Host "Built $zip"

if ($DryRun) { Write-Host "`nDry run: nothing committed, pushed or released." -ForegroundColor Yellow; exit 0 }

# Publish the release.
$notesFile = Join-Path $tmp 'notes.md'
[IO.File]::WriteAllText($notesFile, "Download **EasyLootTables-$new.zip**, unzip, open ``index.html``.`n`n$comment`n", $utf8)
Run gh release create $tag $zip --target main --title "Easy Loot Tables $new" --notes-file $notesFile

Write-Host "`nReleased $tag" -ForegroundColor Green
gh release view $tag --json url --jq .url
