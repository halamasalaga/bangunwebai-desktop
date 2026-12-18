# Arsitektur BangunWebAi Desktop 2.x

BangunWebAi 2.x = OpenCode Desktop resmi versi Rust ("Rune", `packages/desktop` di anomalyco/opencode)
\+ satu plugin bawaan + patch kecil. Versi 1.x memakai OpenCode Electron v2.5.1; OpenCode membuang Electron
sejak v2.6.0, sehingga 2.x ditulis ulang di atas Rune.

## Plugin `plugin/bangunweb` (JavaScript "Psychoscript")

Folder ini disalin ke `packages/desktop/plugins/bangunweb/`; `apps/desktop/build.rs` menanamnya ke dalam
aplikasi sebagai plugin bawaan (tepercaya, tanpa dialog izin). API: `packages/desktop/crates/opencode-plugin-spec/docs/api.md`.

| Berkas | Isi |
|---|---|
| `init.js` | Babak jendela: slot di bawah kotak tulis sesi baru, dialog login, perintah palet, tugas berkala |
| `config.js` | Membaca/menulis config global OpenCode (`~/.config/opencode/opencode.json`) |
| `api.js` | Panggilan ke bangunweb.com (device flow, ide) dan router.bangunweb.com (akun, model) |
| `login.js` | Tampilan dialog "Masuk ke BangunWeb" |
| `account.js` | Baris akun: email, saldo, Isi saldo, Ganti akun, Keluar |
| `ideas.js` | Ide Proyek: ide hari ini + tab grup contoh (API `bangunweb.com/api/bangunwebai/ide`) |
| `versi.js` | Pemberitahuan versi baru dari GitHub Release terbaru repo ini |
| `akun.js` | Akun saya (saldo, token AI, tagihan, website, domain, VPS, isi saldo) + pill tagihan baru; REST API v1 dengan kunci MCP |
| `terbit.js` | Teks perintah Terbitkan / Domain / Ringkasan akun (tombol di header sesi, `/terbitkan`, `/domain`, `/akun`) |
| `icons/` | Ikon SVG plugin (`terbit.svg`) |
| `logo.js` | Logo BangunWeb digambar dari kotak (tanpa berkas gambar) |
| `const.js` | Alamat tetap |

### Config provider
Format sama dengan pemasang `bangunweb.com/install`, APK Android, dan 1.x:
`provider.bangunweb` (`@ai-sdk/openai-compatible`, `options.baseURL` = router, `options.apiKey` = kunci `bwr_live_…`,
`models` dari `router.bangunweb.com/v1/setup/opencode`), `model`/`small_model` = `bangunweb/bw-swift`,
`disabled_providers: ["opencode"]`, `instructions: [bangunweb-agent.md]`, `share: disabled`, dan MCP
`bangunweb` (`https://bangunweb.com/api/mcp`, Bearer `mcp_key` dari login) — 78 alat akun: hosting, domain, VPS, email,
backlink, saldo dompet, token AI. Aturan pakai (bayar lewat tautan, saldo hanya dengan persetujuan) ada di bangunweb-agent.md. Server OpenCode v2 mengubah format v1 ini sendiri dan
memuat ulang file saat berubah.

Server v2 tidak punya API untuk menulis provider, dan layanan Workspace plugin hanya boleh menulis di folder
proyek, jadi file ditulis lewat proses kecil: `/bin/sh` (macOS/Linux) atau PowerShell (Windows, isi lewat stdin
base64). Lokasi file diambil dari `GET /api/config` (entri global pertama). Config berkomentar (JSONC) tidak ditimpa.

### Login (device flow)
`POST bangunweb.com/api/device/start` (client `Desktop Windows|Mac|Linux`) → browser dibuka ke `verification_url`
→ poll `POST /api/device/poll` tiap `interval` detik → `api_key` (+ `hosting_key`). Alternatif: tempel kunci.

### Tagihan & pembayaran
`GET /api/v1/payments` (tagihan pending 3 hari) dipantau tiap 15 dtk. Tagihan < 1 jam tampil sebagai pill di atas kotak
tulis sesi (Bayar / Sembunyikan / Semua tagihan). Bayar = halaman `bangunweb.com/bayar/<token>` di browser; status
`/payments/<token>` dipantau tiap 5 dtk; lunas → toast + notifikasi + `POST /api/session/<id>/prompt` (server OpenCode lokal)
berisi "…sudah LUNAS. Lanjutkan…" ke sesi tempat tagihan dibuat. Batal: `POST /payments/<token>/cancel`. Sama dengan APK 1.0.8.

**Terbitkan selalu punya hosting:** tombol/perintah Terbitkan memeriksa `hosting/sites`; belum ada → dialog "Pilih hosting"
(`GET /hosting/plans`, nama `<nama>.bwsites.com`, durasi, `POST /hosting/sites` pay=link). Sesudah lunas, pesan lanjut khusus:
"Hosting baru … sudah LUNAS … terbitkan website ke situs itu". Sama dengan APK 1.0.9 (Hosting.kt).

## Patch (`scripts/apply.py`)

| Bagian | Alasan |
|---|---|
| Identitas lewat env build (`OPENCODE_RUNE_WINDOW_TITLE/BUNDLE_ID/URL_SCHEME/APP_NAME/EXECUTABLE`) | nama BangunWebAi, id `com.bangunweb.bangunwebai` = appId 1.x |
| `dirs.rs`, `install.rs` | folder data `bangunwebai` (bukan `rune-opencode.stable` milik OpenCode); impor data 1.x dari folder `com.bangunweb.bangunwebai` |
| `win-install` | penerbit BangunWeb, kunci instance sendiri, folder pasang = folder 1.x, `ChannelSpec` 1.x supaya setup menggantikan Electron |
| `package-linux.sh` | paket `bangunwebai` (nama sama dengan 1.x), tidak menggantikan paket `opencode` |
| `build-app.sh`, installer `build.rs` | nama produk & nama berkas setup |
| `draft.rs` + `rust/draft-brand.rs` | logo BangunWebAi menggantikan logo "opencode" di sesi baru; tips "75+ penyedia" dibuang |
| `language.rs` | Bahasa Indonesia bawaan |
| `updater/config.rs`, `plugins/updater` | updater & catatan rilis OpenCode mati (feed opencode.ai akan memasang OpenCode resmi; build tanpa tanda tangan ditolak) |
| `tips/queue.rs` | tanpa tips produk OpenCode |

## Rilis & pembaruan
- `rilis.yml`: 5 target (Linux x64/arm64, Windows x64, macOS arm64/x64), profil `release-thin`, CLI OpenCode
  versi upstream diunduh dari npm oleh skrip paket resmi. Nama berkas tetap sama dengan 1.x
  (`BangunWebAi-win-x64.exe`, `BangunWebAi-mac-<arch>.dmg/.zip`, `BangunWebAi-linux-*.AppImage/.deb/.rpm`)
  supaya pemasang satu-baris & halaman unduhan tidak perlu diubah.
- 1.x → 2.x: `scripts/feed-lama.py` menulis `latest.yml`/`latest-linux*.yml`; electron-updater 1.x mengunduh
  installer 2.x. Mac 1.x menampilkan dialog unduh (tanpa tanda tangan Apple tidak bisa update sendiri).
- 2.x: plugin memberi tahu versi baru (toast + notifikasi) dan membuka halaman unduhan.
- Mesin browser & Office (opsional, diunduh saat dipakai) tetap dari feed OpenCode, diverifikasi tanda tangan Anomaly.
