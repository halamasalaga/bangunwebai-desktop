#!/bin/sh
# BangunWebAi Desktop untuk macOS & Linux.
#   curl -fsSL https://bangunweb.com/install-desktop | sh
# Mac: aplikasi belum bertanda tangan Apple. Diunduh lewat terminal (tanpa tanda karantina),
# jadi langsung bisa dibuka tanpa "aplikasi rusak / tidak dapat diverifikasi".
set -eu
REPO="halamasalaga/bangunwebai-desktop"
BASE="https://github.com/$REPO/releases/latest/download"
say() { printf '\033[1;34m==>\033[0m %s\n' "$1"; }
fail() { printf '\033[1;31mGagal:\033[0m %s\n' "$1" >&2; exit 1; }
command -v curl >/dev/null 2>&1 || fail "butuh curl"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
case "$(uname -s)" in
  Darwin)
    case "$(uname -m)" in arm64) A=arm64 ;; *) A=x64 ;; esac
    say "Mengunduh BangunWebAi untuk Mac ($A)..."
    curl -fL --progress-bar -o "$TMP/app.zip" "$BASE/BangunWebAi-mac-$A.zip" || fail "unduhan gagal"
    DEST=/Applications; [ -w "$DEST" ] || DEST="$HOME/Applications"; mkdir -p "$DEST"
    pkill -x BangunWebAi 2>/dev/null || true
    rm -rf "$DEST/BangunWebAi.app"
    ditto -x -k "$TMP/app.zip" "$DEST" || fail "gagal membuka zip"
    xattr -dr com.apple.quarantine "$DEST/BangunWebAi.app" 2>/dev/null || true
    say "Terpasang di $DEST/BangunWebAi.app"
    open "$DEST/BangunWebAi.app" ;;
  Linux)
    case "$(uname -m)" in aarch64|arm64) A=arm64 ;; *) A=x86_64 ;; esac
    DIR="$HOME/.local/share/bangunwebai"; mkdir -p "$DIR" "$HOME/.local/bin" "$HOME/.local/share/applications"
    say "Mengunduh BangunWebAi untuk Linux ($A)..."
    curl -fL --progress-bar -o "$DIR/BangunWebAi.AppImage.new" "$BASE/BangunWebAi-linux-$A.AppImage" || fail "unduhan gagal"
    mv "$DIR/BangunWebAi.AppImage.new" "$DIR/BangunWebAi.AppImage"; chmod +x "$DIR/BangunWebAi.AppImage"
    curl -fsSL -o "$DIR/icon.png" "https://raw.githubusercontent.com/$REPO/main/branding/icons/icon.png" || true
    ln -sf "$DIR/BangunWebAi.AppImage" "$HOME/.local/bin/bangunwebai"
    cat > "$HOME/.local/share/applications/bangunwebai.desktop" <<D
[Desktop Entry]
Name=BangunWebAi
Comment=AI pembuat aplikasi dari BangunWeb
Exec=$DIR/BangunWebAi.AppImage %U
Icon=$DIR/icon.png
Type=Application
Categories=Development;
StartupWMClass=com.bangunweb.bangunwebai
D
    say "Terpasang. Buka dari menu aplikasi, atau ketik: bangunwebai"
    command -v fusermount >/dev/null 2>&1 || echo "Catatan: bila tidak mau terbuka, pasang libfuse2 (Ubuntu: sudo apt install libfuse2t64)." ;;
  *) fail "sistem ini belum didukung. Windows: irm https://bangunweb.com/install-desktop.ps1 | iex" ;;
esac
