# BangunWebAi Desktop

Aplikasi desktop [BangunWebAi](https://bangunweb.com/bangunwebai?dari=github) untuk Windows, macOS dan Linux:
tulis ide aplikasi, website, atau bot, lalu AI BangunWeb yang mengerjakannya di komputer Anda.
Pasangan dari aplikasi Android BangunWebAi.

- Masuk akun BangunWeb sekali klik (lewat browser), model AI BangunWeb langsung terpasang.
- Saldo token terlihat di layar utama, pengingat saat saldo hampir habis.
- **Terbitkan** sekali klik: AI mengunggah proyek ke Hosting BangunWeb dan memberi link websitenya. Lewat MCP akun,
  AI juga bisa membeli domain/hosting/VPS, mengirim email, dan mengecek saldo (pembayaran selalu atas persetujuan Anda).
- **Akun saya**: saldo, token AI, tagihan (bayar/batalkan), website (buka/perpanjang/ubah lewat AI), domain, VPS. Sesudah
  bayar lunas, AI otomatis melanjutkan pekerjaannya.
- **Ide Proyek** harian hasil riset AI BangunWeb + contoh proyek: klik, lalu AI mulai membuat.
- Ringan: dibangun di atas [OpenCode](https://github.com/anomalyco/opencode) versi Rust (Rune) — tanpa Electron,
  tanpa Chromium saat dibuka.

## Pasang

| Sistem | Cara |
|---|---|
| Windows | PowerShell: `irm https://bangunweb.com/install-desktop.ps1 \| iex` (atau unduh `BangunWebAi-win-x64.exe`) |
| macOS | Terminal: `curl -fsSL https://bangunweb.com/install-desktop \| sh` |
| Linux | Terminal: `curl -fsSL https://bangunweb.com/install-desktop \| sh` (atau `.deb` / `.rpm` / `.AppImage`) |

Unduhan lengkap ada di [Releases](https://github.com/halamasalaga/bangunwebai-desktop/releases/latest).
Aplikasi belum bertanda tangan digital; pemasang satu-baris di atas menghindari peringatan SmartScreen/Gatekeeper.
Kalau mengunduh installer manual: Windows klik **Info lebih lanjut → Tetap jalankan**; Mac klik kanan aplikasi → **Buka**.

**Pembaruan:** aplikasi memberi tahu bila ada versi baru (pasang di atas versi lama; akun & riwayat tetap).
Pengguna BangunWebAi 1.x di Windows dan Linux diperbarui otomatis ke versi ini.

## Cara kerja repo ini

Repo ini **bukan salinan** OpenCode. Isinya hanya bagian BangunWebAi, dipasang ke sumber resmi saat build:

```
upstream.txt            tag OpenCode yang dipakai (mis. v2.6.3)
plugin/bangunweb/       plugin bawaan (JavaScript): login, saldo, Ide Proyek, notifikasi, cek versi
rust/                   potongan kode Rust (logo BangunWebAi di layar sesi baru)
scripts/apply.py        memasang plugin, ikon, dan patch kecil; gagal keras bila upstream berubah
scripts/feed-lama.py    feed pembaruan untuk BangunWebAi 1.x (Electron) -> versi Rust
branding/               logo & ikon
install/                pemasang satu-baris (disalin ke bangunweb.com)
.github/workflows/      rilis.yml (build 5 target + GitHub Release), cek-upstream.yml (harian)
docs/                   catatan arsitektur & pengembangan
```

Patch ke OpenCode (semuanya di `scripts/apply.py`, tiap patch berkomentar):
nama & ikon BangunWebAi, folder data sendiri (tidak bercampur dengan OpenCode resmi), Bahasa Indonesia bawaan,
logo BangunWebAi di layar sesi baru, tanpa tips/promo OpenCode, updater OpenCode dimatikan, dan
migrasi dari BangunWebAi 1.x (Windows: setup menggantikan pemasangan lama; data sesi diimpor).

Detail: [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md) · [docs/PENGEMBANGAN.md](docs/PENGEMBANGAN.md)

### Naik versi OpenCode
`cek-upstream.yml` memeriksa tiap hari. Bila patch masih cocok ia membuka PR yang mengganti `upstream.txt`;
merge, jalankan workflow **Rilis BangunWebAi** sebagai draft, uji, lalu terbitkan. Bila tidak cocok ia membuka issue.

Lisensi: MIT, sama dengan OpenCode (hak cipta asli tetap pada pembuatnya). Tidak berafiliasi dengan proyek OpenCode.
