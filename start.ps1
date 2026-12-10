# Waste2Wealth local startup script (runs FastAPI backend + Vite web app)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

$python = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) {
    $python = Join-Path $root "backend\venv\Scripts\python.exe"
}

Write-Host "Starting Waste2Wealth FastAPI backend on http://127.0.0.1:8000 ..." -ForegroundColor Green
$backend = Start-Process -FilePath $python -ArgumentList "-m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload" -WorkingDirectory $root -PassThru

Write-Host "Starting Waste2Wealth Web App on http://localhost:5173 ..." -ForegroundColor Green
try {
    Set-Location (Join-Path $root "web")
    npm run dev -- --host --port 5173
} finally {
    if ($backend -and -not $backend.HasExited) {
        Stop-Process -Id $backend.Id -Force -ErrorAction SilentlyContinue
    }
}
