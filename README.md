# BangunWebAi Desktop

[OpenCode](https://github.com/anomalyco/opencode) versi desktop (Windows, macOS, Linux) dengan AI
[BangunWeb](https://bangunweb.com/bangunwebai?dari=github): login akun BangunWeb satu klik, model AI
BangunWeb langsung terpasang. Pasangan dari aplikasi Android BangunWebAi.

## Pasang

| Sistem | Cara |
|---|---|
| Windows | PowerShell: `irm https://bangunweb.com/install-desktop.ps1 \| iex` (atau unduh `BangunWebAi-win-x64.exe`) |
| macOS | Terminal: `curl -fsSL https://bangunweb.com/install-desktop \| sh` |
| Linux | Terminal: `curl -fsSL https://bangunweb.com/install-desktop \| sh` (atau `.deb` / `.rpm` / `.AppImage`) |

Aplikasi belum bertanda tangan digital. Pemasang satu-baris di atas menghindari peringatan SmartScreen/Gatekeeper.
Kalau mengunduh installer manual: Windows klik **Info lebih lanjut → Tetap jalankan**; Mac klik kanan aplikasi → **Buka**.

Pembaruan: Windows & Linux memperbarui diri otomatis. Mac memberi tahu bila ada versi baru.

## Cara kerja repo ini

Repo ini **bukan salinan penuh** OpenCode. Isinya hanya perubahan kecil yang dipasang ke sumber resmi saat build:

```
upstream.txt              tag OpenCode yang dipakai (mis. v2.5.1)
scripts/apply.py          memasang semua perubahan; gagal keras bila upstream berubah
overlay/                  berkas baru (modul login & config BangunWeb)
branding/                 logo & ikon
.github/workflows/        rilis.yml (build 3 OS + GitHub Release), cek-upstream.yml (harian)
```

Perubahan ke OpenCode: identitas aplikasi & ikon, feed update ke GitHub Releases repo ini, CLI resmi
diunduh dari npm, updater Mac dimatikan (tanpa tanda tangan Apple), plus satu baris yang memuat
`src/main/bangunweb/` (login device-flow bangunweb.com, menulis provider `bangunweb` ke
`~/.config/opencode/opencode.json` dengan format yang sama seperti `bangunweb.com/install`).

### Naik versi OpenCode
`cek-upstream.yml` memeriksa tiap hari. Bila patch masih cocok ia membuka PR yang mengganti `upstream.txt`;
merge, lalu jalankan workflow **Rilis BangunWebAi** dengan versi baru. Bila gagal ia membuka issue.

### Uji lokal
```
git clone --depth 1 --branch $(cat upstream.txt) https://github.com/anomalyco/opencode.git src
python3 scripts/apply.py src --repo <owner>/<repo> --version 0.0.1
cd src && bun install && cd packages/desktop
OPENCODE_CHANNEL=prod OPENCODE_VERSION=0.0.1 BWAI_CLI_VERSION=$(cat ../../../upstream.txt | tr -d v) bun run build
bunx electron-builder --linux AppImage --x64 --publish never --config electron-builder.config.ts
```

Lisensi: MIT, sama dengan OpenCode (hak cipta asli tetap pada pembuatnya). Tidak berafiliasi dengan proyek OpenCode.
