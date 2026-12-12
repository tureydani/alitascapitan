<#
.SYNOPSIS
  Crea la base de datos "alitas_capitan" en tu PostgreSQL local y, si quieres,
  rota la contraseña del usuario postgres (recomendado, porque la contraseña
  vieja quedo expuesta en el historial de git del proyecto original).

.USAGE
  Corre esto desde PowerShell, dentro de la carpeta "Alitas Capitan":
    .\scripts\setup-db.ps1

  Te va a pedir la contraseña ACTUAL de postgres para conectarse (prompt
  normal de psql, no queda guardada en ningun lado por este script).
#>

$ErrorActionPreference = "Stop"

$DbName = "alitas_capitan"
$PsqlCandidates = @(
  "C:\Program Files\PostgreSQL\17\bin\psql.exe",
  "C:\Program Files\PostgreSQL\16\bin\psql.exe",
  "C:\Program Files\PostgreSQL\15\bin\psql.exe"
)

$Psql = $PsqlCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $Psql) {
  $cmd = Get-Command psql -ErrorAction SilentlyContinue
  if ($cmd) { $Psql = $cmd.Source }
}
if (-not $Psql) {
  Write-Error "No encontre psql.exe. Ajusta `$PsqlCandidates en este script con tu ruta de instalacion de PostgreSQL."
  exit 1
}

Write-Host "Usando psql en: $Psql" -ForegroundColor Cyan

Write-Host "`nCreando base de datos '$DbName' (si ya existe, este paso falla sin hacer dano; lo puedes ignorar)..." -ForegroundColor Cyan
& $Psql -U postgres -h localhost -c "CREATE DATABASE $DbName;"

Write-Host "`n¿Quieres rotar la contrasena del usuario 'postgres' ahora? (muy recomendado, s/n): " -ForegroundColor Yellow -NoNewline
$rotate = Read-Host
if ($rotate -eq "s" -or $rotate -eq "S") {
  $securePassword = Read-Host "Nueva contrasena para 'postgres'" -AsSecureString
  $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  )
  # Comillas simples escapadas por si la contrasena tiene un apostrofe.
  $escaped = $plainPassword.Replace("'", "''")
  & $Psql -U postgres -h localhost -c "ALTER USER postgres WITH PASSWORD '$escaped';"
  Write-Host "`nContrasena actualizada. Copia esta linea en tu .env (reemplazando TU_PASSWORD):" -ForegroundColor Green
  Write-Host "DATABASE_URL=`"postgresql://postgres:$plainPassword@localhost:5432/$DbName`?schema=public`"" -ForegroundColor Green
} else {
  Write-Host "`nOk, no se cambio la contrasena. Recuerda actualizar DATABASE_URL en .env con tu contrasena actual y el nombre de la DB '$DbName'." -ForegroundColor Yellow
}

Write-Host "`nListo. Siguiente paso: desde la carpeta del proyecto, corre:" -ForegroundColor Cyan
Write-Host "  npx prisma migrate dev --name init" -ForegroundColor White
