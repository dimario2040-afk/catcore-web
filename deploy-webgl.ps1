param(
  [string]$BuildDir = "D:\DEV\MeowOpWeb",
  [string]$RepoDir = "D:\DEV\catcore-web"
)
$ErrorActionPreference = "Stop"
if (-not (Test-Path (Join-Path $BuildDir "index.html"))) {
  throw "No WebGL index.html in $BuildDir"
}
Set-Location $RepoDir
# Keep repo metadata/scripts, replace only the built payload.
Get-ChildItem $RepoDir -Force | Where-Object {
  $_.Name -notin @(".git", ".nojekyll", "README.md", "deploy-webgl.ps1", "postprocess-index.ps1")
} | Remove-Item -Recurse -Force
Copy-Item (Join-Path $BuildDir "index.html") $RepoDir -Force
foreach ($d in @("Build", "TemplateData", "StreamingAssets")) {
  $src = Join-Path $BuildDir $d
  if (Test-Path $src) { Copy-Item $src $RepoDir -Recurse -Force }
}
"--- WebGL payload ---"
Get-ChildItem $RepoDir -Recurse -File | Where-Object { $_.FullName -notmatch '\\.git\\' } |
  Sort-Object Length -Descending | Select-Object -First 20 FullName, @{n='MB';e={[math]::Round($_.Length/1MB,2)}} |
  Format-Table -AutoSize
git add -A
git -c user.email="dimario2040@gmail.com" -c user.name="Dimario" commit -m "Deploy WebGL browser build" 2>&1 | Select-Object -Last 6
git push 2>&1 | Select-Object -Last 6
Write-Host "Pushed. Wait for GitHub Pages, then open https://admatic.pro/catcore/play/"
