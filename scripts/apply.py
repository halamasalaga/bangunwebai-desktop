#!/usr/bin/env python3
"""Pasang merek & fitur BangunWebAi ke checkout OpenCode upstream (aplikasi desktop Rust "Rune").

Pakai:  python3 scripts/apply.py <folder-upstream>

Yang dipasang:
  1. plugin/bangunweb  -> packages/desktop/plugins/bangunweb (plugin bawaan: login, saldo, Ide Proyek, cek versi)
  2. branding/icons    -> ikon aplikasi (Windows/macOS/Linux)
  3. patch Rust/skrip kecil di bawah: nama & data terpisah dari OpenCode, bahasa Indonesia bawaan,
     logo BangunWebAi di layar sesi baru, tanpa promo OpenCode, updater OpenCode dimatikan,
     dan migrasi dari BangunWebAi 1.x (Electron).

Setiap patch harus cocok TEPAT sejumlah yang diminta (bawaan 1x). Kalau upstream berubah, skrip
berhenti dengan daftar pola yang gagal (tidak dilewati diam-diam) supaya build rusak ketahuan
sebelum rilis. Identitas lain (nama jendela, bundle id, skema URL) diberikan lewat variabel
lingkungan saat build: lihat .github/workflows/rilis.yml.
"""
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

APP_ID = "com.bangunweb.bangunwebai"  # sama dengan appId BangunWebAi 1.x (Electron)
NAME = "BangunWebAi"
SLUG = "bangunwebai"                  # nama paket deb/rpm 1.x, data folder, /usr/bin
DATA_DIR = "bangunwebai"

if len(sys.argv) != 2:
    sys.exit(__doc__)
SRC = os.path.abspath(sys.argv[1])
D = os.path.join(SRC, "packages/desktop")
if not os.path.isdir(os.path.join(D, "apps/desktop")):
    sys.exit(f"{D}/apps/desktop tidak ada: bukan checkout OpenCode v2.6+ (Rune)?")
fails = []


def patch(rel, pairs, count=1):
    f = os.path.join(D, rel)
    try:
        s = open(f, encoding="utf-8").read()
    except FileNotFoundError:
        fails.append(f"{rel}: berkas tidak ada")
        return
    for old, new in pairs:
        n = s.count(old)
        if n != count:
            fails.append(f"{rel}: pola ditemukan {n}x (harus {count}x): {old[:90]!r}")
            continue
        s = s.replace(old, new)
    open(f, "w", encoding="utf-8").write(s)


def append(rel, text):
    with open(os.path.join(D, rel), "a", encoding="utf-8") as fh:
        fh.write(text)


# 1. Plugin bawaan "bangunweb" (build.rs menanam semua plugins/<id>/ yang punya plugin.toml).
dst = os.path.join(D, "plugins/bangunweb")
shutil.rmtree(dst, ignore_errors=True)
shutil.copytree(os.path.join(ROOT, "plugin/bangunweb"), dst)

# 2. Ikon (stable memakai assets/icon-prod). icon.icon (Liquid Glass macOS 26) milik OpenCode dibuang
#    supaya build-app.sh memakai icon.icns kita.
prod = os.path.join(D, "apps/desktop/assets/icon-prod")
icons = os.path.join(ROOT, "branding/icons")
for base, _, files in os.walk(icons):
    for name in files:
        rel = os.path.relpath(os.path.join(base, name), icons)
        os.makedirs(os.path.dirname(os.path.join(prod, rel)), exist_ok=True)
        shutil.copyfile(os.path.join(base, name), os.path.join(prod, rel))
shutil.rmtree(os.path.join(prod, "icon.icon"), ignore_errors=True)

# 3. Layar sesi baru: logo BangunWebAi menggantikan logo kata "opencode"; tips "75+ penyedia" dibuang
#    (provider BangunWeb sudah tersambung lewat login).
patch("apps/desktop/src/shell/view/draft.rs", [
    ("        .child(crate::egg::view::wordmark(s, p, width, above_h.map(|a| 48.0 + a), p.dark))\n",
     "        .child(bw_brand(p))\n"),
    ("        .child(el().key(\"below\").grow(0.7))\n        .children(super::home::tip::new_session(s, p));\n",
     "        .child(el().key(\"below\").grow(0.7));\n"),
])
append("apps/desktop/src/shell/view/draft.rs", open(os.path.join(ROOT, "rust/draft-brand.rs"), encoding="utf-8").read())

# 4. Bahasa Indonesia jadi bawaan (pengguna tetap bisa mengganti di Pengaturan).
patch("apps/desktop/src/shell/appearance/language.rs", [
    ("        None => opencode_i18n::detect(),\n", "        None => \"id\", // BangunWebAi: bawaan Bahasa Indonesia\n"),
], count=2)

# 5. Updater OpenCode mati: feed opencode.ai akan memasang OpenCode resmi di atas BangunWebAi dan
#    build tanpa tanda tangan ditolak verifikasinya. Versi baru diberitahukan plugin bangunweb.
patch("features/updater/src/config.rs", [(
    "pub(crate) fn env_autoupdate_disabled() -> bool {\n",
    "pub(crate) fn env_autoupdate_disabled() -> bool {\n    // BangunWebAi: selalu mati (lihat plugin bangunweb/versi.js).\n    if true {\n        return true;\n    }\n",
)])
patch("plugins/updater/init.js", [(
    "    const notesEnabled = boolPref(releaseNotes.Get(), true);\n",
    "    // BangunWebAi: catatan rilis OpenCode (opencode.ai/changelog.json) tidak relevan.\n    const notesEnabled = false && boolPref(releaseNotes.Get(), true);\n",
)])

# 6. Tanpa tips produk OpenCode (ekstensi Chrome, Hex, aplikasi HP OpenCode).
patch("features/tips/src/queue.rs", [(
    "    fn applies(self, installed: &Installed) -> bool {\n        match self {\n",
    "    fn applies(self, installed: &Installed) -> bool {\n        // BangunWebAi: tanpa tips produk OpenCode.\n        if true {\n            return false;\n        }\n        match self {\n",
)])

# 7. Folder data sendiri (bukan rune-opencode.stable milik OpenCode resmi) + impor data BangunWebAi 1.x.
patch("apps/desktop/src/workspace/system/dirs.rs", [
    ('            Some(c @ ("stable" | "beta")) => format!("{APP_ID}.{c}"),\n',
     f'            Some("stable") => "{DATA_DIR}".to_owned(),\n            Some(c @ "beta") => format!("{{APP_ID}}.{{c}}"),\n'),
    ('            Some("stable") => &["ai.opencode.desktop"],\n',
     f'            Some("stable") => &["{APP_ID}"],\n'),
])
patch("apps/desktop/src/workspace/system/install.rs", [(
    "    if id == win_install::STABLE_ID || id == \"anomaly.opencode-rune.stable\" {\n",
    f"    if id == \"{APP_ID}\" {{\n        return \"{DATA_DIR}\".to_owned();\n    }}\n"
    "    if id == win_install::STABLE_ID || id == \"anomaly.opencode-rune.stable\" {\n",
)])

# 8. Windows: penerbit, kunci instance sendiri, folder pasang = folder BangunWebAi 1.x (NSIS per-user
#    %LOCALAPPDATA%\Programs\<appId>), dan setup Rune menggantikan pemasangan Electron 1.x.
patch("crates/win-install/src/product.rs", [
    ('pub const PUBLISHER: &str = "OpenCode";\npub const HOMEPAGE: &str = "https://opencode.ai";\n',
     'pub const PUBLISHER: &str = "BangunWeb";\npub const HOMEPAGE: &str = "https://bangunweb.com/bangunwebai";\n'),
    ('pub(crate) const FAMILY: &str = "anomaly.opencode-rune";\n', 'pub(crate) const FAMILY: &str = "bangunweb.bangunwebai";\n'),
    ("        let folder = if id == STABLE_ID || id == DEV_ID {\n",
     f"        let folder = if id == STABLE_ID || id == DEV_ID || id == \"{APP_ID}\" {{\n"),
])
patch("crates/win-install/src/win/electron.rs", [(
    "pub(super) const CHANNELS: &[ChannelSpec] = &[\n",
    "pub(super) const CHANNELS: &[ChannelSpec] = &[\n"
    "    // BangunWebAi 1.x (Electron, electron-builder NSIS one-click per-user). GUID = UUIDv5 appId\n"
    "    // menurut electron-builder.\n"
    "    ChannelSpec {\n"
    f"        app_id: \"{APP_ID}\",\n"
    f"        exe: \"{NAME}.exe\",\n"
    f"        uninstaller: \"Uninstall {NAME}.exe\",\n"
    "        guid: \"1f1815c1-a42d-5878-97ea-347bcc013564\",\n"
    "    },\n",
)])
patch("apps/installer/build.rs", [('"opencode-setup.exe"', f'"{NAME}-setup.exe"')])

# 9. macOS: nama produk di teks izin & hak cipta.
patch("apps/desktop/scripts/build-app.sh", [
    ("  stable)\n    PRODUCT_NAME=OpenCode\n    DEFAULT_EXE_NAME=OpenCode\n",
     f"  stable)\n    PRODUCT_NAME={NAME}\n    DEFAULT_EXE_NAME={NAME}\n"),
    ("Copyright © $(date +%Y) OpenCode</string>", "Copyright © $(date +%Y) BangunWeb (berbasis OpenCode, MIT)</string>"),
])

# 10. Linux: paket "bangunwebai" (sama dengan deb/rpm 1.x, jadi terpasang sebagai pembaruan), tidak
#     mengganti/menghapus paket opencode resmi, tanpa .desktop kompat milik OpenCode.
patch("apps/desktop/scripts/package-linux.sh", [
    ("    app_name=${OPENCODE_RUNE_APP_NAME:-OpenCode}\n    wm_class=${OPENCODE_RUNE_BUNDLE_ID:-ai.opencode.desktop}\n"
     "    icon_assets=$(dirname \"$0\")/../assets/icon-prod\n    slug=opencode\n    deb_replaces=$'Replaces: opencode\\n'\n"
     "    compat_relaunch_dir=opt/OpenCode\n    compat_relaunch_link=opt/OpenCode/ai.opencode\n",
     f"    app_name=${{OPENCODE_RUNE_APP_NAME:-{NAME}}}\n    wm_class=${{OPENCODE_RUNE_BUNDLE_ID:-{APP_ID}}}\n"
     f"    icon_assets=$(dirname \"$0\")/../assets/icon-prod\n    slug={SLUG}\n    deb_replaces=\n"
     f"    compat_relaunch_dir=opt/{NAME}\n    compat_relaunch_link=opt/{NAME}/{SLUG}\n"),
    ("compat_desktop=share/applications/opencode-desktop.desktop\n", f"compat_desktop=share/applications/{SLUG}-compat.desktop\n"),
    ("  stable) rpm_obsoletes=$'Obsoletes: opencode < '$pkg_version$'\\n' ;;\n", "  stable) rpm_obsoletes= ;;\n"),
    ("Maintainer: Anomaly <support@opencode.ai>\n", "Maintainer: BangunWeb <halo@bangunweb.com>\n"),
])

# 11. Warna merek: aksen biru OpenCode -> indigo BangunWeb (#4F46E5, sama dengan logo, situs, dan APK).
#     theme.json (palet desain) skala blue-* dan tema bawaan oc-2 di themes.json (icon-interactive-base).
INDIGO = {
    "blue-100": "#eef2ffff", "blue-200": "#e0e7ffff", "blue-300": "#c7d2feff", "blue-400": "#a5b4fcff",
    "blue-500": "#818cf8ff", "blue-600": "#4f46e5ff", "blue-700": "#4338caff", "blue-800": "#3730a3ff",
    "blue-900": "#312e81ff", "blue-1000": "#2e2a78ff", "blue-1100": "#272466ff", "blue-1200": "#1e1b4bff",
}
tj = os.path.join(D, "apps/desktop/assets/theme.json")
theme = json.load(open(tj, encoding="utf-8"))
missing = [k for k in INDIGO if k not in theme.get("palette", {})]
if missing:
    fails.append(f"theme.json: palet tidak punya {missing}")
else:
    theme["palette"].update(INDIGO)
    with open(tj, "w", encoding="utf-8") as fh:
        json.dump(theme, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
tsj = os.path.join(D, "apps/desktop/assets/themes.json")
themes = json.load(open(tsj, encoding="utf-8"))
oc2 = next((t for t in themes if t.get("id") == "oc-2"), None)
if not oc2 or "icon-interactive-base" not in oc2.get("light", {}) or "icon-interactive-base" not in oc2.get("dark", {}):
    fails.append("themes.json: tema oc-2 / icon-interactive-base tidak ditemukan")
else:
    oc2["name"] = "BangunWeb"
    oc2["light"]["icon-interactive-base"] = "#4f46e5ff"
    oc2["dark"]["icon-interactive-base"] = "#6366f1ff"
    with open(tsj, "w", encoding="utf-8") as fh:
        json.dump(themes, fh, ensure_ascii=False, indent=2)
        fh.write("\n")

if fails:
    print("GAGAL menerapkan patch BangunWebAi (upstream berubah?):", file=sys.stderr)
    for f in fails:
        print("  - " + f, file=sys.stderr)
    sys.exit(1)
print(f"OK: {NAME} diterapkan ke {SRC}")
