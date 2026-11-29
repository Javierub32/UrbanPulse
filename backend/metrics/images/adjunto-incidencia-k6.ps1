[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

if (-not $env:K6_PROMETHEUS_RW_SERVER_URL) {
    $env:K6_PROMETHEUS_RW_SERVER_URL = "http://localhost:9090/api/v1/write"
}
if (-not $env:K6_PROMETHEUS_RW_TREND_STATS) {
    $env:K6_PROMETHEUS_RW_TREND_STATS = "min,avg,max,p(50),p(95),p(99)"
}

$runId = Get-Date -Format "yyyyMMdd-HHmmss"
$testId = "adjuntos-png-verificacion-$runId"
$scriptPath = Join-Path $PSScriptRoot "adjunto-incidencia-k6.js"
Write-Host "Ejecutando k6 con testid=$testId"

k6 run -o experimental-prometheus-rw --tag "testid=$testId" $scriptPath
exit $LASTEXITCODE
