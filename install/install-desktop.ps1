# BangunWebAi Desktop untuk Windows.
#   irm https://bangunweb.com/install-desktop.ps1 | iex
# Diunduh lewat PowerShell sehingga tidak diblokir SmartScreen (aplikasi belum bertanda tangan).
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $repo = 'halamasalaga/bangunwebai-desktop'
  if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { Write-Host 'Windows ARM: memakai versi x64 (berjalan lewat emulasi).' }
  $url = "https://github.com/$repo/releases/latest/download/BangunWebAi-win-x64.exe"
  $exe = Join-Path $env:TEMP 'BangunWebAi-setup.exe'
  Write-Host '==> Mengunduh BangunWebAi...' -ForegroundColor Cyan
  Invoke-WebRequest -Uri $url -OutFile $exe -UseBasicParsing
  Unblock-File -Path $exe -ErrorAction SilentlyContinue
  Get-Process BangunWebAi -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Write-Host '==> Memasang...' -ForegroundColor Cyan
  Start-Process -FilePath $exe -ArgumentList '/S' -Wait
  Remove-Item $exe -Force -ErrorAction SilentlyContinue
  $app = Join-Path $env:LOCALAPPDATA 'Programs\com.bangunweb.bangunwebai\BangunWebAi.exe'
  if (Test-Path $app) { Write-Host '==> Selesai. Membuka BangunWebAi...' -ForegroundColor Green; Start-Process $app }
  else { Write-Host '==> Selesai. Buka BangunWebAi dari menu Start.' -ForegroundColor Green }
}
