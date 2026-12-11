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

# 10. Indikator aktivitas AI = logo BangunWeb beranimasi (APNG berwarna, satu elemen tanpa animasi CSS,
#     sama ringannya dengan Soft Radar bawaan).
patch("packages/ui/src/components/spinner.tsx", [
    ('import { splitProps, type ComponentProps, type JSX } from "solid-js"\n',
     'import { splitProps, type ComponentProps, type JSX } from "solid-js"\nimport bwLoading from "./bangunweb/bw-loading.png"\n'),
    ('      data-slot="spinner-dots"\n', '      data-slot="spinner-bw"\n'),
])
regex("packages/ui/src/components/spinner.tsx",
      r'      style=\{\{\n        \.\.\.local\.style,\n        "--spinner-width".*?\n      \}\}\n',
      '      style={{\n'
      '        width: `${local.width ?? 18}px`,\n'
      '        height: `${local.height ?? local.width ?? 18}px`,\n'
      '        "background-image": `url(${bwLoading})`,\n'
      '        ...local.style,\n'
      '      }}\n')

# 11. Kartu kerja BangunWeb di bawah giliran yang berjalan; teks "Bekerja" bawaan disembunyikan.
TL = "packages/app/src/session/timeline/message-timeline.tsx"
patch(TL, [
    ('import { TextShimmer } from "@opencode/ui/text-shimmer"\n',
     'import { TextShimmer } from "@opencode/ui/text-shimmer"\nimport { BwWorkCard } from "./bw-work-card"\n'),
    ('      <Show\n        when={props.next}\n        fallback={\n          <div class={`flex h-9 items-center gap-2 pt-3',
     '      <div class={turnPadding()}>\n'
     '        <BwWorkCard\n'
     '          active={() => live() && sessionStatus().type === "busy" && !!projection.activeMessageID()}\n'
     '          messages={() => projection.assistantMessagesByParent().get(projection.activeMessageID() ?? "") ?? []}\n'
     '          status={() => nextStatus()}\n'
     '        />\n'
     '      </div>\n'
     '      <Show\n        when={props.next}\n        fallback={\n          <div class={`flex h-9 items-center gap-2 pt-3'),
    ('            <Show when={live() && showWorking()}>\n              <div data-component="session-working" role="status">',
     '            <Show when={false && live() && showWorking()}>\n              <div data-component="session-working" role="status">'),
    ('          label={live() && working() ? language.t(`session.timeline.status.${nextStatus() ?? "working"}`) : undefined}',
     '          label={undefined && live() && working() ? language.t(`session.timeline.status.${nextStatus() ?? "working"}`) : undefined}'),
])

# 12. Layar sesi baru: logo & nama BangunWebAi menggantikan logo kata "opencode".
patch("packages/app/src/new-session/view.tsx", [
    ('import { NewSessionWordmark } from "./wordmark"\n',
     'import { NewSessionWordmark } from "./wordmark"\nimport { BwBrand } from "./bw-brand"\n'),
    ('            <NewSessionWordmark\n              ref={setLogo}\n              state={wordmark}\n              onEvent={dispatchWordmark}\n              play\n              sound={settings.sounds.interfaceEnabled}\n            />\n',
     '            <BwBrand ref={setLogo} />\n'),
])

# 13. Bahasa Indonesia jadi bawaan (pengguna tetap bisa mengganti di Pengaturan).
patch("packages/app/src/runtime/i18n/language.tsx", [(
    '  return detectDesktopNativeLocale(navigator.languages?.length ? navigator.languages : [navigator.language])\n}',
    '  // BangunWebAi: bawaan Bahasa Indonesia, apa pun bahasa sistemnya.\n  return "id"\n}',
)])

# 14. Ukuran/tampilan spinner lewat CSS berprioritas rendah, supaya aturan sembunyi (mis. tanda "busy"
#     di tab yang display:none saat tidak bekerja) tetap menang.
with open(os.path.join(SRC, "packages/ui/src/components/spinner.css"), "a", encoding="utf-8") as fh:
    fh.write('\n/* BangunWebAi: logo beranimasi (APNG) menggantikan Soft Radar. */\n'
             '[data-slot="spinner-bw"] {\n  display: block;\n  flex-shrink: 0;\n  aspect-ratio: 1;\n'
             '  background-size: contain;\n  background-repeat: no-repeat;\n  background-position: center;\n}\n')

# 15. Menu Ide Proyek (ide harian riset AI + proyek contoh) di bawah kotak tulis sesi baru; tips penyedia lain dibuang.
patch("packages/app/src/new-session/view.tsx", [
    ('import { BwBrand } from "./bw-brand"\n', 'import { BwBrand } from "./bw-brand"\nimport { BwIdeas } from "./bw-ideas"\n'),
    ('              <Show when={props.project.empty()}>\n                <PromptProjectAddButton controller={props.project} />\n              </Show>\n            </div>\n',
     '              <Show when={props.project.empty()}>\n                <PromptProjectAddButton controller={props.project} />\n              </Show>\n'
     '              <BwIdeas composer={props.composer} />\n            </div>\n'),
    ('<div class="absolute inset-x-0 top-[25.375%] flex justify-center px-6">',
     '<div class="absolute inset-x-0 top-0 bottom-0 flex justify-center overflow-y-auto px-6 pt-[9vh] pb-10">'),
    ('        <NewSessionTips selection={props.composer.model.selection} onDone={props.composer.restoreFocus} />\n', ''),
])

if fails:
    print("GAGAL menerapkan patch BangunWebAi (upstream berubah?):", file=sys.stderr)
    for f in fails:
        print("  - " + f, file=sys.stderr)
    sys.exit(1)
print(f"OK: {NAME} {a.version} diterapkan ke {SRC} (feed {a.repo})")
