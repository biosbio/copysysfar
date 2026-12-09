[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]
param(
  [Parameter(Mandatory = $true)][string]$EncryptedBackupPath,
  [Parameter(Mandatory = $true)][string]$TargetDatabaseUrl,
  [Parameter(Mandatory = $true)][string]$AgeIdentityFile,
  [switch]$RestoreStorage
)

$ErrorActionPreference = 'Stop'
foreach ($path in @($EncryptedBackupPath, $AgeIdentityFile)) {
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "File not found: $path" }
}
foreach ($tool in @('age', 'tar', 'pg_restore')) {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Required tool not found in PATH: $tool" }
}

$tempRoot = Join-Path ([IO.Path]::GetTempPath()) "farmabis-restore-$([guid]::NewGuid().ToString('N'))"
$archivePath = Join-Path $tempRoot 'backup.tar.gz'
$payloadPath = Join-Path $tempRoot 'payload'
New-Item -ItemType Directory -Path $payloadPath -Force | Out-Null
try {
  & age --decrypt --identity $AgeIdentityFile --output $archivePath $EncryptedBackupPath
  if ($LASTEXITCODE -ne 0) { throw 'Backup decryption failed' }
  & tar -xzf $archivePath -C $payloadPath
  if ($LASTEXITCODE -ne 0) { throw 'Backup archive extraction failed' }
  $dumpPath = Join-Path $payloadPath 'database.dump'
  if (-not (Test-Path -LiteralPath $dumpPath -PathType Leaf)) { throw 'Database dump was not found in the archive' }

  if ($RestoreStorage) {
    foreach ($name in @('FARMABIS_STORAGE_S3_ENDPOINT', 'FARMABIS_STORAGE_ACCESS_KEY_ID', 'FARMABIS_STORAGE_SECRET_ACCESS_KEY')) {
      if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { throw "Missing required environment variable for Storage restore: $name" }
    }
    if (-not (Get-Command aws -ErrorAction SilentlyContinue)) { throw 'Required tool not found in PATH: aws' }
  }

  if ($PSCmdlet.ShouldProcess($TargetDatabaseUrl, 'Restore into an empty isolated database')) {
    & pg_restore --exit-on-error --no-owner --no-acl --dbname $TargetDatabaseUrl $dumpPath
    if ($LASTEXITCODE -ne 0) { throw 'Database restore failed; inspect the isolated target before retrying' }
    if ($RestoreStorage) {
      $credentialsPath = Join-Path $tempRoot 'aws-credentials'
      $configPath = Join-Path $tempRoot 'aws-config'
      Set-Content -LiteralPath $credentialsPath -Value "[storage]`naws_access_key_id=$env:FARMABIS_STORAGE_ACCESS_KEY_ID`naws_secret_access_key=$env:FARMABIS_STORAGE_SECRET_ACCESS_KEY`n" -NoNewline
      Set-Content -LiteralPath $configPath -Value "[profile storage]`nregion=local`n" -NoNewline
      $env:AWS_SHARED_CREDENTIALS_FILE = $credentialsPath
      $env:AWS_CONFIG_FILE = $configPath
      foreach ($storageBucket in @('product-images', 'tenant-branding')) {
        $sourcePath = Join-Path (Join-Path $payloadPath 'storage') $storageBucket
        if (Test-Path -LiteralPath $sourcePath) {
          & aws --profile storage --endpoint-url $env:FARMABIS_STORAGE_S3_ENDPOINT s3 sync $sourcePath "s3://$storageBucket" --only-show-errors
          if ($LASTEXITCODE -ne 0) { throw "Storage restore failed for $storageBucket" }
        }
      }
    }
    Write-Output 'Restore completed. Validate Auth, RLS, Storage links and application flows in the isolated environment.'
  }
}
finally {
  if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
  Remove-Item Env:AWS_SHARED_CREDENTIALS_FILE -ErrorAction SilentlyContinue
  Remove-Item Env:AWS_CONFIG_FILE -ErrorAction SilentlyContinue
}
