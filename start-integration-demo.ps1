# Run from a normal PowerShell terminal. Keeps all data and services inside this worktree.
$ErrorActionPreference = 'Stop'
$integration = Split-Path -Parent $MyInvocation.MyCommand.Path
# Optional shared runtime checkout; defaults to this checkout for a fresh install.
$primary = if ($env:KANAKKU_RUNTIME_ROOT) { $env:KANAKKU_RUNTIME_ROOT } else { $integration }
$py = Join-Path $primary 'backend\.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $py)) { $py = Join-Path $primary '.tools\python313\python.exe' }
if (-not (Test-Path -LiteralPath $py)) { throw 'Create backend/.venv and install backend/requirements-dev.txt first (see README).' }
$backend = Join-Path $integration 'backend'
$mobile = Join-Path $integration 'mobile'
$lan = (Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -ErrorAction Stop |
    Where-Object { $_.IPAddress -notlike '169.254*' } | Select-Object -First 1).IPAddress
if (-not $lan) { throw 'Connect this computer to Wi-Fi before starting the phone demo.' }
$env:PYTHONPATH = @($backend, (Join-Path $primary 'backend\.venv\Lib\site-packages'),
    (Join-Path $primary '.tools\voice-site'), (Join-Path $env:LOCALAPPDATA 'KANAKKU\integration-deps')) -join ';'
$env:KANAKKU_DATABASE_URL = ''
$env:KANAKKU_LOCAL_DATABASE_DIR = Join-Path $backend 'var\integration-demo-postgres'
$env:KANAKKU_FILES_DIR = Join-Path $backend 'var\integration-demo-files'
$env:KANAKKU_DEMO_MODE = 'true'
$env:KANAKKU_ENABLE_LOCAL_ASR = 'true'
$env:KANAKKU_ASR_CACHE_DIR = Join-Path $primary '.tools\huggingface\hub'
$env:HF_HOME = Join-Path $primary '.tools\huggingface'
$env:KANAKKU_ENABLE_STAGE2_WORKER = 'false'
$env:KANAKKU_CORS_ORIGINS = "http://$lan`:8095,http://localhost:8095,http://127.0.0.1:8095"
$env:KANAKKU_REVIEWER_BASE_URL = "http://$lan`:8015"
$env:EXPO_PUBLIC_API_URL = "http://$lan`:8015"
$env:EXPO_PUBLIC_API_PORT = '8015'
$env:REACT_NATIVE_PACKAGER_HOSTNAME = $lan
$env:EXPO_NO_TELEMETRY = '1'
$env:PYTHONDONTWRITEBYTECODE = '1'
if (-not (Test-Path -LiteralPath (Join-Path $mobile 'node_modules\.bin\expo.cmd'))) {
    throw 'Mobile dependencies are unavailable. Prepare an isolated dependency resolution first.'
}
# Check ports before migrations or demo seeding.
foreach ($port in @(8015,8095)) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $port is occupied. Keep the existing service running or stop it in its own terminal before starting this demo."
    }
}
Set-Location -LiteralPath $backend
& $py -c 'import reportlab; print("ReportLab", reportlab.Version)'
if ($LASTEXITCODE -ne 0) { throw 'ReportLab is unavailable in the integration Python runtime.' }
& $py -m app.db.migrate
if ($LASTEXITCODE -ne 0) { throw 'Database migration failed.' }
& $py -m scripts.seed_integration_demo
if ($LASTEXITCODE -ne 0) { throw 'Integration demo seed failed.' }
& $py -m scripts.seed_demo_whatsapp_drafts
if ($LASTEXITCODE -ne 0) { throw 'Demo draft seed failed.' }
& $py -m scripts.verify_integration_demo
if ($LASTEXITCODE -ne 0) { throw 'Integration demo verification failed.' }
& $py -m scripts.verify_analysis_demo
if ($LASTEXITCODE -ne 0) { throw 'Analysis demo verification failed.' }
$backendListener = Get-NetTCPConnection -LocalPort 8015 -State Listen -ErrorAction SilentlyContinue
if ($backendListener) {
    throw "Port 8015 is occupied by PID $($backendListener.OwningProcess). Stop only this integration process before retrying."
}
$mobileListener = Get-NetTCPConnection -LocalPort 8095 -State Listen -ErrorAction SilentlyContinue
if ($mobileListener) {
    throw "Port 8095 is occupied by PID $($mobileListener.OwningProcess). Stop only this integration process before retrying."
}
$env:KANAKKU_ENABLE_STAGE2_WORKER = 'true'
$backendProcess = Start-Process -FilePath $py -ArgumentList @('-m','uvicorn','app.main:app','--host','0.0.0.0','--port','8015') -WorkingDirectory $backend -WindowStyle Hidden -PassThru
Write-Host "Backend PID $($backendProcess.Id): http://$lan`:8015"
Write-Host "Phone and computer must share Wi-Fi. Expo will start at exp://$lan`:8095"
Write-Host 'Choose Explore demo workspace: Nila for 24-month Insights or Analysis Demo for transaction assurance.'
Set-Location -LiteralPath $mobile
& (Join-Path $mobile 'node_modules\.bin\expo.cmd') start --lan --port 8095
