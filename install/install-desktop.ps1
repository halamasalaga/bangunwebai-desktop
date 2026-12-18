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
  Write-Host '==> Memasang...' -ForegroundColor Cyan
  # Setup menutup BangunWebAi yang sedang berjalan sendiri, menggantikan versi 1.x (Electron) bila ada,
  # membuat pintasan Start + desktop, lalu membuka aplikasi.
  $p = Start-Process -FilePath $exe -ArgumentList '--silent', '--desktop-shortcut', '--launch' -Wait -PassThru
  Remove-Item $exe -Force -ErrorAction SilentlyContinue
  if ($p.ExitCode -ne 0) { throw "Pemasangan gagal (kode $($p.ExitCode))." }
  Write-Host '==> Selesai. BangunWebAi ada di menu Start dan desktop.' -ForegroundColor Green
}
