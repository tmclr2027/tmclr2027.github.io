$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$public = Join-Path $PSScriptRoot 'public'
New-Item -ItemType Directory -Path $public -Force | Out-Null
$pages = @('index.html','theme.html','stephen-crain.html','keynote-speakers.html','invited-speakers.html','program.html','tribute.html','contact.html')
$files = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($page in $pages) { [void]$files.Add($page) }
[void]$files.Add('styles.css')
[void]$files.Add('script.js')
foreach ($page in $pages) {
  $content = Get-Content -LiteralPath (Join-Path $source $page) -Raw
  foreach ($match in [regex]::Matches($content, '(?:src|href)="([^"]+)"')) {
    $value = $match.Groups[1].Value
    if ($value -match '^(https?:|mailto:|#)') { continue }
    [void]$files.Add($value)
  }
}
$css = Get-Content -LiteralPath (Join-Path $source 'styles.css') -Raw
foreach ($match in [regex]::Matches($css, 'url\([\x27\x22]?([^\)\x27\x22]+)')) {
  $value = $match.Groups[1].Value
  if ($value -match '^(data:|https?:)') { continue }
  [void]$files.Add($value)
}
foreach ($relative in $files) {
  $inputPath = Join-Path $source $relative
  if (-not (Test-Path -LiteralPath $inputPath -PathType Leaf)) { throw "Missing site asset: $relative" }
  $outputPath = Join-Path $public $relative
  New-Item -ItemType Directory -Path (Split-Path -Parent $outputPath) -Force | Out-Null
  Copy-Item -LiteralPath $inputPath -Destination $outputPath -Force
}
Write-Output "Prepared $($files.Count) public files in $public"
