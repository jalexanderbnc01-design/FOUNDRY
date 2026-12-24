# Creates one local student sign-in account. Type the password at the hidden prompts yourself.
#   powershell -ExecutionPolicy Bypass -File scripts\create-student-account.ps1 <studentId>
param([Parameter(Mandatory = $true)][string]$StudentId)
$ErrorActionPreference = 'Stop'
Set-Location -Path (Join-Path $PSScriptRoot '..')

$secure1 = Read-Host "Password (at least 6 characters, hidden)" -AsSecureString
$secure2 = Read-Host "Type it again" -AsSecureString
$plain1 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure1))
$plain2 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure2))
if ($plain1 -ne $plain2) {
    Write-Host "The two entries do not match. No account was created."
    exit 1
}
try {
    $env:FOUNDRY_NEW_ACCOUNT_PASSWORD = $plain1
    npx tsx scripts/create-student-account.ts $StudentId
    exit $LASTEXITCODE
}
finally {
    Remove-Item Env:FOUNDRY_NEW_ACCOUNT_PASSWORD -ErrorAction SilentlyContinue
    $plain1 = $null
    $plain2 = $null
}
