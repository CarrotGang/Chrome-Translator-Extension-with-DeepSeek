$ErrorActionPreference = "Stop"

$ProjectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$DistDir = Join-Path $ProjectRoot "dist"
$ReleaseDir = Join-Path $ProjectRoot "release"
$PackageJsonPath = Join-Path $ProjectRoot "package.json"

if (!(Test-Path (Join-Path $DistDir "manifest.json"))) {
  throw "dist/manifest.json does not exist. Run npm.cmd run build first."
}

$PackageJson = Get-Content $PackageJsonPath -Raw | ConvertFrom-Json
$ZipName = "$($PackageJson.name)-v$($PackageJson.version).zip"
$ZipPath = Join-Path $ReleaseDir $ZipName

New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
if (Test-Path $ZipPath) {
  Remove-Item $ZipPath
}

Compress-Archive -Path (Join-Path $DistDir "*") -DestinationPath $ZipPath -CompressionLevel Optimal
Write-Host "Created $ZipPath"
