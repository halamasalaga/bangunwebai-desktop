#!/usr/bin/env python3
"""Tulis feed electron-updater (latest.yml, latest-linux.yml, latest-linux-arm64.yml) untuk rilis Rust.

BangunWebAi 1.x (Electron) memeriksa feed ini di GitHub Release terbaru. Dengan feed ini:
- Windows: installer Rust diunduh & dijalankan (--updated); setup Rune menggantikan pemasangan Electron
  (ChannelSpec BangunWebAi di crates/win-install, dipasang scripts/apply.py).
- Linux: AppImage diganti AppImage baru; pemasangan .deb/.rpm memakai paket baru bernama sama.
- macOS 1.x tidak memperbarui otomatis (tanpa tanda tangan Apple): ia menampilkan dialog unduh.

Pakai: python3 scripts/feed-lama.py <folder-artefak> <versi>
"""
import base64
import datetime
import hashlib
import os
import sys

art, version = sys.argv[1], sys.argv[2]
date = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def entry(name):
    path = os.path.join(art, name)
    data = open(path, "rb").read()
    return {"url": name, "sha512": base64.b64encode(hashlib.sha512(data).digest()).decode(), "size": len(data)}


def write(feed, names):
    files = [entry(n) for n in names if os.path.exists(os.path.join(art, n))]
    if not files:
        print(f"lewati {feed}: tidak ada berkas", file=sys.stderr)
        return
    lines = [f"version: {version}", "files:"]
    for f in files:
        lines += [f"  - url: {f['url']}", f"    sha512: {f['sha512']}", f"    size: {f['size']}"]
    lines += [f"path: {files[0]['url']}", f"sha512: {files[0]['sha512']}", f"releaseDate: '{date}'", ""]
    open(os.path.join(art, feed), "w").write("\n".join(lines))
    print(f"{feed}: {', '.join(f['url'] for f in files)}")


write("latest.yml", ["BangunWebAi-win-x64.exe"])
write("latest-linux.yml", ["BangunWebAi-linux-x86_64.AppImage", "BangunWebAi-linux-amd64.deb", "BangunWebAi-linux-x86_64.rpm"])
write("latest-linux-arm64.yml", ["BangunWebAi-linux-arm64.AppImage", "BangunWebAi-linux-arm64.deb", "BangunWebAi-linux-aarch64.rpm"])
