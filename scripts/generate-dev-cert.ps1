$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$certDirectory = Join-Path $projectRoot 'certs'
New-Item -ItemType Directory -Path $certDirectory -Force | Out-Null

$openssl = Get-Command openssl -ErrorAction SilentlyContinue
if (-not $openssl) {
    throw 'No se encontró openssl. Instalá OpenSSL o generá un certificado local por otro medio.'
}

$keyPath = Join-Path $certDirectory 'localhost-key.pem'
$certPath = Join-Path $certDirectory 'localhost-cert.pem'
& $openssl.Source req -x509 -newkey rsa:2048 -sha256 -nodes `
    -keyout $keyPath `
    -out $certPath `
    -days 365 `
    -subj '/CN=localhost' `
    -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1'

if ($LASTEXITCODE -ne 0) {
    throw 'OpenSSL no pudo generar el certificado local.'
}

Write-Output 'Certificado local generado. Los archivos privados están excluidos de Git.'
