// Menulis provider "bangunweb" ke config global OpenCode (~/.config/opencode/opencode.json).
// Formatnya sama dengan pemasang bangunweb.com/install, APK Android, dan BangunWebAi 1.x (Electron),
// jadi pengguna lama tetap masuk tanpa login ulang. Server OpenCode memuat ulang file ini otomatis.
//
// Server v2 tidak punya API untuk menulis provider/model, dan Workspace hanya boleh menulis di folder
// proyek; jadi file dibaca/ditulis lewat proses kecil (sh di macOS/Linux, PowerShell di Windows).

const C = require("./const");

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** UTF-8 -> base64 (tanpa btoa/TextEncoder). */
function base64Utf8(text) {
    // UTF-8 manual: mesin JS plugin tidak punya unescape/TextEncoder.
    const bytes = [];
    for (let i = 0; i < text.length; i++) {
        let c = text.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
            const d = text.charCodeAt(i + 1);
            if (d >= 0xdc00 && d <= 0xdfff) {
                c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
                i++;
            }
        }
        if (c < 0x80) bytes.push(c);
        else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i];
        const b = bytes[i + 1];
        const c = bytes[i + 2];
        out += B64[a >> 2] + B64[((a & 3) << 4) | ((b || 0) >> 4)];
        out += b === undefined ? "=" : B64[((b & 15) << 2) | ((c || 0) >> 6)];
        out += c === undefined ? "=" : B64[c & 63];
    }
    return out;
}

function isWindows(App) {
    return String(App.Platform || "").toLowerCase().startsWith("win");
}

const PS = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command"];

async function readText(Process, App, path) {
    const r = isWindows(App)
        ? await Process.RunAsync({
              program: "powershell.exe",
              args: PS.concat([
                  "[Console]::OutputEncoding=[Text.Encoding]::UTF8; if (Test-Path -LiteralPath $env:BWAI_FILE) { [IO.File]::ReadAllText($env:BWAI_FILE) }",
              ]),
              env: { BWAI_FILE: path },
              timeout: 30,
          })
        : await Process.RunAsync({ program: "/bin/sh", args: ["-c", '[ ! -f "$BWAI_FILE" ] || cat "$BWAI_FILE"'], env: { BWAI_FILE: path }, timeout: 15 });
    if (!r.ok) throw new Error(`Config OpenCode tidak bisa dibaca: ${r.error || r.stderr || r.code}`);
    return r.stdout || "";
}

/** Tulis atomik (berkas sementara lalu ganti nama); folder dibuat bila belum ada; izin 600 di Unix. */
async function writeText(Process, App, path, text) {
    const r = isWindows(App)
        ? await Process.RunAsync({
              program: "powershell.exe",
              args: PS.concat([
                  "$ErrorActionPreference='Stop'; $d=[IO.Path]::GetDirectoryName($env:BWAI_FILE); [IO.Directory]::CreateDirectory($d) | Out-Null; " +
                      "$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); $t=$env:BWAI_FILE+'.tmp-bwai'; " +
                      "[IO.File]::WriteAllBytes($t,$b); Move-Item -LiteralPath $t -Destination $env:BWAI_FILE -Force",
              ]),
              env: { BWAI_FILE: path },
              stdin: base64Utf8(text),
              timeout: 30,
          })
        : await Process.RunAsync({
              program: "/bin/sh",
              args: ["-c", 'set -e; mkdir -p "$(dirname "$BWAI_FILE")"; umask 077; cat > "$BWAI_FILE.tmp-bwai"; mv -f "$BWAI_FILE.tmp-bwai" "$BWAI_FILE"'],
              env: { BWAI_FILE: path },
              stdin: text,
              timeout: 15,
          });
    if (!r.ok) throw new Error(`Config OpenCode tidak bisa ditulis: ${r.error || r.stderr || r.code}`);
}

function join(dir, name, App) {
    const sep = isWindows(App) ? "\\" : "/";
    return dir.endsWith("/") || dir.endsWith("\\") ? dir + name : dir + sep + name;
}

/**
 * Lokasi config global yang dipakai server: dokumen global yang sudah ada, atau opencode.json di folder global.
 * GET /api/config mengembalikan entri dari prioritas terendah (global) ke tertinggi (proyek).
 */
async function locate(Server, App) {
    const res = await Server.RequestAsync("GET", "/api/config");
    const list = res && res.ok && Array.isArray(res.json) ? res.json : null;
    if (!list || !list.length) throw new Error("Server OpenCode belum siap. Coba lagi sebentar.");
    const first = list[0];
    if (first.type === "document" && first.path) return first.path;
    if (first.type === "directory" && first.path) return join(first.path, "opencode.json", App);
    throw new Error("Lokasi config OpenCode tidak ditemukan.");
}

/** @returns {Promise<{path:string, root:object|null}>} root null = bukan JSON murni (JSONC berkomentar): jangan ditimpa. */
async function load(Server, Process, App) {
    const path = await locate(Server, App);
    const text = (await readText(Process, App, path)).trim();
    if (!text) return { path, root: {} };
    try {
        const parsed = JSON.parse(text);
        return { path, root: parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null };
    } catch (_) {
        return { path, root: null };
    }
}

function currentKey(root) {
    const p = root && root.provider && root.provider[C.PROVIDER];
    const key = p && p.options && p.options.apiKey;
    return typeof key === "string" && key.indexOf("bwr_live_") === 0 ? key : null;
}

/** MCP akun BangunWeb sudah terpasang (nama baru atau lama)? */
function hasMcp(root) {
    const m = root && root.mcp;
    return !!(m && ((m[C.MCP] && m[C.MCP].enabled !== false) || (m["bangunweb-hosting"] && m["bangunweb-hosting"].enabled !== false)));
}

/** Kunci MCP akun (Bearer) dari config, untuk REST API v1 (Akun saya & tagihan). */
function mcpKey(root) {
    const m = root && root.mcp;
    const e = m && (m[C.MCP] || m["bangunweb-hosting"]);
    const h = e && e.headers && (e.headers.Authorization || e.headers.authorization);
    return typeof h === "string" && h.indexOf("Bearer ") === 0 ? h.slice(7) : null;
}

/** Gabungkan ke config yang ada: setelan lain milik pengguna tetap utuh. */
function apply(root, key, models, mcpKey) {
    const providers = root.provider || (root.provider = {});
    const old = providers[C.PROVIDER] || {};
    const list = models || old.models || { [C.DEFAULT_MODEL]: { name: "BangunWeb Swift" } };
    providers[C.PROVIDER] = Object.assign({}, old, {
        npm: "@ai-sdk/openai-compatible",
        name: "BangunWeb AI",
        options: Object.assign({}, old.options || {}, { baseURL: C.ROUTER, apiKey: key }),
        models: list,
    });
    const known = {};
    for (const id of Object.keys(list)) known[`${C.PROVIDER}/${id}`] = true;
    const fallback = known[`${C.PROVIDER}/${C.DEFAULT_MODEL}`] ? `${C.PROVIDER}/${C.DEFAULT_MODEL}` : Object.keys(known)[0];
    for (const field of ["model", "small_model"]) {
        const v = root[field];
        if (!v || (typeof v === "string" && v.indexOf(`${C.PROVIDER}/`) === 0 && !known[v])) root[field] = fallback;
    }
    // Katalog OpenCode Zen ditagih di luar BangunWeb: sembunyikan supaya pengguna awam tidak salah pilih.
    const disabled = (Array.isArray(root.disabled_providers) ? root.disabled_providers : []).filter((p) => p !== C.PROVIDER);
    if (disabled.indexOf("opencode") < 0) disabled.push("opencode");
    root.disabled_providers = disabled;
    if (Array.isArray(root.enabled_providers) && root.enabled_providers.indexOf(C.PROVIDER) < 0) root.enabled_providers.push(C.PROVIDER);
    const ins = Array.isArray(root.instructions) ? root.instructions : [];
    if (ins.indexOf(C.AGENT_MD) < 0) root.instructions = ins.concat([C.AGENT_MD]);
    if (root.share === undefined) root.share = "disabled";
    if (root.$schema === undefined) root.$schema = "https://opencode.ai/config.json";
    if (mcpKey) {
        // MCP akun BangunWeb: hosting, domain, VPS, email, backlink, saldo & token AI (78+ alat).
        // Nama lama "bangunweb-hosting" (1.x, kunci hanya hosting) diganti.
        root.mcp = root.mcp || {};
        delete root.mcp["bangunweb-hosting"];
        root.mcp[C.MCP] = { type: "remote", url: `${C.SITE}/api/mcp`, headers: { Authorization: `Bearer ${mcpKey}` }, enabled: true };
    }
    return root;
}

function remove(root) {
    if (!root.provider || !root.provider[C.PROVIDER]) return false;
    delete root.provider[C.PROVIDER];
    if (root.mcp) {
        delete root.mcp["bangunweb-hosting"];
        delete root.mcp[C.MCP];
    }
    for (const field of ["model", "small_model"]) {
        if (typeof root[field] === "string" && root[field].indexOf(`${C.PROVIDER}/`) === 0) delete root[field];
    }
    return true;
}

async function save(Process, App, path, root) {
    await writeText(Process, App, path, JSON.stringify(root, null, 2) + "\n");
}

module.exports = { load, save, apply, remove, currentKey, hasMcp, mcpKey, base64Utf8 };
