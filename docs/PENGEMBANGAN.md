# Pengembangan

## Plugin (paling sering diubah) — tanpa kompilasi Rust

Plugin bisa diuji di aplikasi OpenCode Rune resmi mana pun dengan `--plugin-dir`:

```sh
# Linux: AppImage resmi OpenCode versi upstream.txt
gh release download $(cat upstream.txt) -R anomalyco/opencode -p 'opencode-desktop-linux-x86_64.AppImage'
chmod +x opencode-desktop-linux-x86_64.AppImage && ./opencode-desktop-linux-x86_64.AppImage --appimage-extract
mkdir -p /tmp/pl && cp -r plugin/bangunweb /tmp/pl/

# Gambar layar sesi baru tanpa jendela (server tidak usah; data contoh bawaan). Tanpa GPU: pasang lavapipe
# (mesa-vulkan-drivers / mesa-vulkan-drivers) lalu jalankan biasa.
squashfs-root/usr/bin/opencode --snap /tmp/a.png --size 1280x900 --scale 1 --scene draft --at 5 --realtime --plugin-dir /tmp/pl

# Dialog login pada langkah tertentu: masuk | kode | galat | selesai
squashfs-root/usr/bin/opencode --snap /tmp/b.png --scene draft --at 3 --realtime --plugin-dir /tmp/pl --bwai-uji kode

# Aplikasi sungguhan dengan muat-ulang otomatis saat berkas plugin disimpan
squashfs-root/usr/bin/opencode --plugin-dir /tmp/pl --plugin-hot
```

`--plugin-index` (butuh layar/X) mencetak status plugin dan semua kontribusinya.
Cek tipe: salin plugin ke `packages/desktop/plugins/` checkout upstream, lalu
`npx -p typescript@5 tsc -p <tsconfig dengan checkJs:true, include bangunweb/*.js>`.

Aturan plugin: CommonJS (`require`/`module.exports`), folder hanya `.js`, `plugin.toml`, `locales/*.json`,
`icons/*.svg` (gambar lain tidak ikut tertanam). Nama `Store.Value` harus didaftarkan di `[[stores]]`.

## Batas beban (WAJIB)

Mesin JS plugin menghentikan SELURUH plugin bila satu potong kerja memakai CPU > 250 ms tanpa `await`. Jangan
memproses config/daftar model per huruf. `node scripts/uji-beban.mjs <psychoscript run>` menguji di mesin asli
(otomatis di CI `uji-plugin.yml`). Galat login dilaporkan `plugin/bangunweb/galat.js` ke bangunweb.com/api/bangunwebai/galat.

## Patch Rust

```sh
git clone --depth 1 --branch $(cat upstream.txt) https://github.com/anomalyco/opencode.git src
python3 scripts/apply.py src
cd src/packages/desktop
export OPENCODE_RUNE_BUILD_CHANNEL=stable OPENCODE_RUNE_VERSION=2.0.0 OPENCODE_RUNE_WINDOW_TITLE=BangunWebAi \
  OPENCODE_RUNE_BUNDLE_ID=com.bangunweb.bangunwebai OPENCODE_RUNE_URL_SCHEME=bangunwebai OPENCODE_RUNE_EMBED_PLUGINS=1
cargo build --locked -p opencode-desktop --profile release-quick   # Linux: clang cmake nasm + -devel fontconfig/xkbcommon/wayland/x11/xcb/dbus/udev/openssl
target/release-quick/opencode-desktop --snap /tmp/c.png --scene draft --at 5 --realtime
```

Build pertama ±30–60 menit (8 inti); berikutnya hanya crate yang berubah. Paket lengkap: lihat `.github/workflows/rilis.yml`.

## Rilis
1. Actions → **Rilis BangunWebAi** → versi `X.Y.Z`, draft ✔.
2. Unduh installer dari draft, uji minimal: pasang, login, kirim satu pesan, Ide Proyek, saldo.
3. Terbitkan draft (Edit → Publish). Sejak saat itu: pengguna 2.x mendapat pemberitahuan, pengguna 1.x
   Windows/Linux diperbarui otomatis.
4. Bila `install/*` berubah: salin ke bangunweb.com (`/install-desktop`, `/install-desktop.ps1`).
