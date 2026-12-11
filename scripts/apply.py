#!/usr/bin/env python3
"""Pasang merek & fitur BangunWebAi ke checkout OpenCode upstream.

Pakai:  python3 scripts/apply.py <folder-upstream> --repo owner/nama --version 1.0.0
Setiap patch harus cocok TEPAT satu kali. Kalau upstream berubah, skrip berhenti dengan
pesan jelas (jangan dilewati diam-diam) supaya build rusak ketahuan sebelum rilis.
"""
import argparse, json, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

APP_ID = "com.bangunweb.bangunwebai"
NAME = "BangunWebAi"

ap = argparse.ArgumentParser()
ap.add_argument("src")
ap.add_argument("--repo", required=True, help="owner/repo GitHub tempat rilis (feed update)")
ap.add_argument("--version", required=True)
a = ap.parse_args()
SRC = os.path.abspath(a.src)
OWNER, REPO = a.repo.split("/", 1)
D = os.path.join(SRC, "packages/desktop")
fails = []


def patch(rel, pairs, count=1):
    f = os.path.join(SRC, rel)
    s = open(f, encoding="utf-8").read()
    for old, new in pairs:
        n = s.count(old)
        if n != count:
            fails.append(f"{rel}: pola ditemukan {n}x (harus {count}x): {old[:80]!r}")
            continue
        s = s.replace(old, new)
    open(f, "w", encoding="utf-8").write(s)


def regex(rel, pattern, repl, flags=re.S):
    f = os.path.join(SRC, rel)
    s = open(f, encoding="utf-8").read()
    s2, n = re.subn(pattern, lambda m: repl, s, flags=flags)
    if n != 1:
        fails.append(f"{rel}: regex cocok {n}x (harus 1x): {pattern[:80]!r}")
    open(f, "w", encoding="utf-8").write(s2)


# 1. Modul BangunWeb (overlay)
for base, _, files in os.walk(os.path.join(ROOT, "overlay")):
    for name in files:
        src = os.path.join(base, name)
        dst = os.path.join(SRC, os.path.relpath(src, os.path.join(ROOT, "overlay")))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(src, dst)
patch("packages/desktop/src/main/bangunweb/index.ts", [('"__BWAI_REPO__"', json.dumps(a.repo))])

# 2. Jalankan login/config BangunWeb sesudah aplikasi utama dimuat
patch("packages/desktop/src/main/index.ts", [(
    '    return import("./desktop")\n',
    '    return import("./desktop").then((loaded) => {\n'
    '      void import("./bangunweb").then((bangunweb) => bangunweb.start())\n'
    '      return loaded\n'
    '    })\n',
)])

# 3. Identitas aplikasi (nama, folder data, AppUserModelID)
patch("packages/desktop/src/main/identity.ts", [
    ('  prod: "OpenCode",\n', f'  prod: "{NAME}",\n'),
    ('  prod: "ai.opencode.desktop",\n', f'  prod: "{APP_ID}",\n'),
])

# 4. electron-builder: id, nama berkas, feed update GitHub, paket Linux
patch("packages/desktop/electron-builder.config.ts", [
    ('  prod: "ai.opencode.desktop",\n', f'  prod: "{APP_ID}",\n'),
    ('artifactName: "opencode-desktop-${os}-${arch}.${ext}"', f'artifactName: "{NAME}-${{os}}-${{arch}}.${{ext}}"'),
    ('      ? { desktopName, version: process.env.OPENCODE_VERSION }\n      : { desktopName },',
     '      ? { desktopName, name: "bangunwebai", version: process.env.OPENCODE_VERSION }\n      : { desktopName, name: "bangunwebai" },'),
    ('        productName: "OpenCode",\n        protocols: { name: "OpenCode", schemes: ["opencode"] },',
     f'        productName: "{NAME}",\n        protocols: {{ name: "{NAME}", schemes: ["opencode"] }},'),
    ('        mac: { ...base.mac, icon: "resources/icons/icon.icon" },\n', ''),
    ('        deb: { fpm: [metainfoFpm(appId), legacyDesktopEntryFpm] },\n        rpm: { packageName: "opencode", fpm: [rpmNoBuildIdLinksFpm, metainfoFpm(appId), legacyDesktopEntryFpm] },',
     '        deb: { fpm: [metainfoFpm(appId)] },\n        rpm: { packageName: "bangunwebai", fpm: [rpmNoBuildIdLinksFpm, metainfoFpm(appId)] },'),
])
regex("packages/desktop/electron-builder.config.ts",
      r'function updateFeed\(feed: "dev" \| "beta" \| "latest"\) \{\n  return \{.*?\n  \}\n\}',
      'function updateFeed(_feed: "dev" | "beta" | "latest") {\n'
      f'  return {{ provider: "github", owner: "{OWNER}", repo: "{REPO}", releaseType: "release" }} as const\n'
      '}')

# 5. Metainfo Linux
patch("packages/desktop/script/copy-metainfo.ts", [
    ('channel === "prod" ? "ai.opencode.desktop" :', f'channel === "prod" ? "{APP_ID}" :'),
    ('channel === "prod" ? "OpenCode" :', f'channel === "prod" ? "{NAME}" :'),
])

# 6. Build: unduh CLI resmi versi upstream dari npm (tanpa membangun CLI sendiri)
patch("packages/desktop/script/build.ts", [
    ('if (channel === "prod" && !built)\n  throw new Error(`Production desktop builds bundle the CLI from ${cli}; build it first`)\n', ''),
    ('if (!built) await downloadCliToResources(channel === "beta" ? "beta" : undefined)',
     'if (!built) await downloadCliToResources(process.env.BWAI_CLI_VERSION ?? (channel === "beta" ? "beta" : undefined))'),
])

# 7. Mac tanpa tanda tangan: Squirrel.Mac menolak update tak bertanda tangan -> updater mati,
#    diganti pemberitahuan "versi baru" di modul bangunweb.
patch("packages/gui-plugins/src/updater/main.ts", [(
    '  const enabled = build.packaged && existsSync(join(process.resourcesPath, "app-update.yml"))\n',
    '  // BangunWebAi: build Mac tanpa tanda tangan Apple tidak bisa memasang update sendiri.\n'
    '  const enabled =\n    build.packaged && process.platform !== "darwin" && existsSync(join(process.resourcesPath, "app-update.yml"))\n',
)])

# 8. Ikon
prod = os.path.join(D, "icons/prod")
for name in os.listdir(os.path.join(ROOT, "branding/icons")):
    shutil.copyfile(os.path.join(ROOT, "branding/icons", name), os.path.join(prod, name))
shutil.rmtree(os.path.join(prod, "icon.icon"), ignore_errors=True)

# 9. package.json desktop: versi & penulis (maintainer deb/rpm)
pj = os.path.join(D, "package.json")
pkg = json.load(open(pj))
pkg["version"] = a.version
pkg["author"] = {"name": "BangunWeb", "email": "halo@bangunweb.com"}
pkg["homepage"] = "https://bangunweb.com/bangunwebai"
pkg["description"] = "BangunWebAi: OpenCode dengan AI BangunWeb"
with open(pj, "w") as fh:
    json.dump(pkg, fh, indent=2)
    fh.write("\n")

if fails:
    print("GAGAL menerapkan patch BangunWebAi (upstream berubah?):", file=sys.stderr)
    for f in fails:
        print("  - " + f, file=sys.stderr)
    sys.exit(1)
print(f"OK: {NAME} {a.version} diterapkan ke {SRC} (feed {a.repo})")
