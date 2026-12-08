@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if not errorlevel 1 (
  node.exe tools\serve.mjs --open
) else (
  powershell.exe -NoProfile -Command "$pkg=Get-AppxPackage '*CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1; if ($pkg) { $runtime=Join-Path $pkg.InstallLocation 'dependencies\node\bin\node.exe'; if(Test-Path -LiteralPath $runtime) { & $runtime 'tools\serve.mjs' '--open'; exit $LASTEXITCODE } }; Write-Host 'Install Node.js 20+ and run start-local.cmd again.'; exit 1"
)
if errorlevel 1 pause
