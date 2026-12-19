param(
  [string]$SourceDirectory = 'D:\Downloads',
  [string]$DestinationDirectory = 'D:\Documents\ChatGPT\DimsTasks\DimsTasks backups sync',
  [switch]$Pause
)

$ErrorActionPreference = 'Stop'
$moved = 0
$failed = 0

try {
  if (-not (Test-Path -LiteralPath $SourceDirectory -PathType Container)) {
    throw "Папку завантажень не знайдено: $SourceDirectory"
  }
  if (-not (Test-Path -LiteralPath $DestinationDirectory -PathType Container)) {
    throw "Папку Syncthing не знайдено: $DestinationDirectory"
  }

  foreach ($file in Get-ChildItem -LiteralPath $SourceDirectory -File -Filter '*.json') {
    if (-not ($file.Name.StartsWith('JIMS Tasks', [StringComparison]::OrdinalIgnoreCase) -or
              $file.Name.StartsWith('Dimstasks', [StringComparison]::OrdinalIgnoreCase))) {
      continue
    }

    try {
      # Firefox may still be writing the file. Leave it in Downloads for the next click.
      $stream = [System.IO.File]::Open($file.FullName, 'Open', 'ReadWrite', 'None')
      $stream.Dispose()

      $target = Join-Path $DestinationDirectory $file.Name
      $suffix = 2
      while (Test-Path -LiteralPath $target) {
        $target = Join-Path $DestinationDirectory ("{0} ({1}){2}" -f $file.BaseName, $suffix, $file.Extension)
        $suffix++
      }

      Move-Item -LiteralPath $file.FullName -Destination $target -ErrorAction Stop
      Write-Host "Перенесено: $($file.Name)"
      $moved++
    } catch {
      Write-Warning "Не вдалося перенести $($file.Name): $($_.Exception.Message)"
      $failed++
    }
  }

  Write-Host "Готово. Перенесено: $moved. Не вдалося: $failed."
} catch {
  Write-Error $_.Exception.Message
  exit 1
} finally {
  if ($Pause) { Read-Host 'Натисніть Enter, щоб закрити вікно' | Out-Null }
}
