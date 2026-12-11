[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$required = @(
  'FARMABIS_BACKUP_DATABASE_URL',
  'FARMABIS_BACKUP_AGE_RECIPIENT',
  'FARMABIS_BACKUP_BUCKET',
  'FARMABIS_BACKUP_REGION',
  'FARMABIS_STORAGE_S3_ENDPOINT',
  'FARMABIS_STORAGE_ACCESS_KEY_ID',
  'FARMABIS_STORAGE_SECRET_ACCESS_KEY',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY'
)
foreach ($name in $required) {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { throw "Missing required environment variable: $name" }
}

foreach ($tool in @('npx', 'age', 'aws', 'tar')) {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Required tool not found in PATH: $tool" }
}

$timestamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) "farmabis-backup-$([guid]::NewGuid().ToString('N'))"
$dataRoot = Join-Path $tempRoot 'payload'
$storageRoot = Join-Path $dataRoot 'storage'
$credentialsPath = Join-Path $tempRoot 'aws-credentials'
$configPath = Join-Path $tempRoot 'aws-config'
$archivePath = Join-Path $tempRoot "farmabis-$timestamp.tar.gz"
$encryptedPath = Join-Path $tempRoot "farmabis-$timestamp.tar.gz.age"
$bucket = $env:FARMABIS_BACKUP_BUCKET
$prefix = $env:FARMABIS_BACKUP_PREFIX
if ([string]::IsNullOrWhiteSpace($prefix)) { $prefix = 'farmabis/database' }
$region = $env:FARMABIS_BACKUP_REGION

New-Item -ItemType Directory -Path $storageRoot -Force | Out-Null
$credentialText = @"
[backup]
aws_access_key_id=$env:AWS_ACCESS_KEY_ID
aws_secret_access_key=$env:AWS_SECRET_ACCESS_KEY
[storage]
aws_access_key_id=$env:FARMABIS_STORAGE_ACCESS_KEY_ID
aws_secret_access_key=$env:FARMABIS_STORAGE_SECRET_ACCESS_KEY
"@
Set-Content -LiteralPath $credentialsPath -Value $credentialText -NoNewline
Set-Content -LiteralPath $configPath -Value "[profile backup]`nregion=$region`n[profile storage]`nregion=local`n" -NoNewline
$env:AWS_SHARED_CREDENTIALS_FILE = $credentialsPath
$env:AWS_CONFIG_FILE = $configPath

try {
  # Use Supabase's supported logical export. A raw pg_dump includes managed
  # schemas (notably realtime) that cannot be restored with a normal DB role.
  $rolesPath = Join-Path $dataRoot 'roles.sql'
  $schemaPath = Join-Path $dataRoot 'schema.sql'
  $databasePath = Join-Path $dataRoot 'data.sql'
  & npx --no-install supabase db dump --db-url $env:FARMABIS_BACKUP_DATABASE_URL --file $rolesPath --role-only
  if ($LASTEXITCODE -ne 0) { throw 'Supabase role export failed' }
  & npx --no-install supabase db dump --db-url $env:FARMABIS_BACKUP_DATABASE_URL --file $schemaPath
  if ($LASTEXITCODE -ne 0) { throw 'Supabase schema export failed' }
  & npx --no-install supabase db dump --db-url $env:FARMABIS_BACKUP_DATABASE_URL --file $databasePath --use-copy --data-only -x storage.buckets_vectors -x storage.vector_indexes
  if ($LASTEXITCODE -ne 0) { throw 'Supabase data export failed' }

  foreach ($storageBucket in @('product-images', 'tenant-branding')) {
    $targetPath = Join-Path $storageRoot $storageBucket
    New-Item -ItemType Directory -Path $targetPath -Force | Out-Null
    & aws --profile storage --endpoint-url $env:FARMABIS_STORAGE_S3_ENDPOINT s3 sync "s3://$storageBucket" $targetPath --only-show-errors
    if ($LASTEXITCODE -ne 0) { throw "Storage backup failed for $storageBucket" }
  }

  & tar -czf $archivePath -C $dataRoot .
  if ($LASTEXITCODE -ne 0) { throw 'Backup archive creation failed' }
  & age --recipient $env:FARMABIS_BACKUP_AGE_RECIPIENT --output $encryptedPath $archivePath
  if ($LASTEXITCODE -ne 0) { throw 'Backup encryption failed' }

  $objectName = "$prefix/farmabis-$timestamp.tar.gz.age"
  & aws --profile backup s3 cp $encryptedPath "s3://$bucket/$objectName" --only-show-errors --sse AES256
  if ($LASTEXITCODE -ne 0) { throw 'Encrypted backup upload failed' }

  $cutoff = (Get-Date).ToUniversalTime().AddDays(-90)
  $listedJson = & aws --profile backup s3api list-objects-v2 --bucket $bucket --prefix "$prefix/" --output json
  if ($LASTEXITCODE -ne 0) { throw 'Could not list backups for retention cleanup' }
  $listed = ($listedJson -join "`n") | ConvertFrom-Json
  $backupObjects = @($listed.Contents | Where-Object { $_.Key -like '*.age' } | Sort-Object { [datetime]$_.LastModified } -Descending)
  for ($index = 0; $index -lt $backupObjects.Count; $index++) {
    $object = $backupObjects[$index]
    if ($index -ge 3 -and [datetime]$object.LastModified -lt $cutoff) {
      & aws --profile backup s3api delete-object --bucket $bucket --key $object.Key --output json
      if ($LASTEXITCODE -ne 0) { throw "Retention cleanup failed for $($object.Key)" }
    }
  }
  Write-Output "Encrypted database and storage backup uploaded: s3://$bucket/$objectName"
}
finally {
  if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
  Remove-Item Env:AWS_SHARED_CREDENTIALS_FILE -ErrorAction SilentlyContinue
  Remove-Item Env:AWS_CONFIG_FILE -ErrorAction SilentlyContinue
}
