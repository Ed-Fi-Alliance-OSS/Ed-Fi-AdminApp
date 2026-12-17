# SPDX-License-Identifier: Apache-2.0
# Licensed to the Ed-Fi Alliance under one or more agreements.
# The Ed-Fi Alliance licenses this file to you under the Apache License, Version 2.0.
# See the LICENSE and NOTICES files in the project root for more information.
<#
.SYNOPSIS
    Shuts down the Docker Compose services.
#>

param(
  # Removes this compose project's volumes
  [Switch] $V,

  # Keep Keycloak volume
  [Switch] $KeepKeycloakVolume,

  # Stop only local-dev services
  [Switch] $LocalDev,

  # Stop only main services
  [Switch] $MainServices
)

function Remove-Volumes {
  param (
    [Parameter(Mandatory)][string]$ProjectName,
    [string]$KeepVolume
  )
  $volumes = docker volume ls --quiet --filter "label=com.docker.compose.project=$ProjectName"
  if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR! Failed to list volumes for the stack." -ForegroundColor Red
    exit 1
  }

  $volumesToRemove = @($volumes | Where-Object { $_ -ne $KeepVolume })
  if ($volumesToRemove.Count -eq 0) {
    Write-Host "No volumes to remove." -ForegroundColor Yellow
    return
  }

  docker volume rm $volumesToRemove
  if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR! Failed to remove the stack volumes (volume rm)." -ForegroundColor Red
    exit 1
  }
}

$edfiServicesFile = Join-Path $PSScriptRoot "edfi-services.yml"
$nginxServicesFile = Join-Path $PSScriptRoot "nginx-compose.yml"
$adminAppServicesFile = Join-Path $PSScriptRoot "adminapp-services.yml"

$envFile = Join-Path $PSScriptRoot ".env"

$files = @(
  "-f", $edfiServicesFile,
  "-f", $nginxServicesFile,
  "-f", $adminAppServicesFile
)

$projectName = $null
$keycloakVolume = $null
$downArgs = @()
if ($V) {
  $configJson = docker compose $files --env-file $envFile --profile "*" config --format json
  if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR! Failed to read the compose configuration (config)." -ForegroundColor Red
    exit 1
  }
  try {
    $config = $configJson | ConvertFrom-Json -ErrorAction Stop
  }
  catch {
    Write-Host "ERROR! Failed to parse the compose configuration (config)." -ForegroundColor Red
    exit 1
  }
  $projectName = $config.name
  if (-not $projectName) {
    Write-Host "ERROR! Compose configuration has no project name (config)." -ForegroundColor Red
    exit 1
  }
  $keycloakVolume = $config.volumes.'vol-edfiadminapp-keycloak'.name
  if ($KeepKeycloakVolume -and -not $keycloakVolume) {
    Write-Host "ERROR! Keycloak volume not found in the compose configuration; nothing was stopped." -ForegroundColor Red
    exit 1
  }
  # A renamed or removed service's container would keep its volume in use and break the reset.
  $downArgs += "--remove-orphans"
}

docker compose $files --env-file $envFile --profile "*" down @downArgs
if ($LASTEXITCODE -ne 0) {
  Write-Host "ERROR! Services failed to stop (down)." -ForegroundColor Red
  exit 1
}

if ($V) {
  $keepVolume = $null
  if ($KeepKeycloakVolume) {
    $keepVolume = $keycloakVolume
  }
  Remove-Volumes -ProjectName $projectName -KeepVolume $keepVolume
}

Write-Host "SUCCESS! Services stopped successfully." -ForegroundColor Green
exit 0
