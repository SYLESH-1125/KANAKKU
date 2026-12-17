# Start the existing local backend without changing the machine PATH or file ACLs.
$ErrorActionPreference = 'Stop'
$backend = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $backend
$python = Join-Path $root '.tools\python313\python.exe'
$venvPackages = Join-Path $backend '.venv\Lib\site-packages'
$extraPackages = Join-Path $backend '.tools\site-packages'
if (-not (Test-Path -LiteralPath $python)) { throw "Project Python is missing: $python" }
if (-not (Test-Path -LiteralPath $venvPackages)) { throw "Project packages are missing: $venvPackages" }
$occupied = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
if ($occupied) { throw 'Port 8000 is already in use. Check the existing backend terminal before starting another process.' }
Set-Location -LiteralPath $backend
$env:PYTHONPATH = $venvPackages + ';' + $extraPackages
$env:HF_HOME = Join-Path $root '.tools\huggingface'
& $python -c 'import click, uvicorn, fastapi; print("Backend imports OK:", click.__file__)'
if ($LASTEXITCODE -ne 0) { throw 'Backend package imports failed.' }
& $python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
