// Menulis provider "bangunweb" ke config global OpenCode (~/.config/opencode/opencode.json).
// Formatnya sama dengan pemasang bangunweb.com/install, APK Android, dan BangunWebAi 1.x (Electron),
// jadi pengguna lama tetap masuk tanpa login ulang. Server OpenCode memuat ulang file ini otomatis.
//
// Server v2 tidak punya API untuk menulis provider/model, dan Workspace hanya boleh menulis di folder
// proyek; jadi file dibaca/ditulis lewat proses kecil (sh di macOS/Linux, PowerShell di Windows).

const C = require("./const");

/**
 * JSON -> JSON ASCII murni (huruf non-ASCII jadi \\uXXXX), aman lewat stdin PowerShell apa pun code page-nya.
 *
 * JANGAN ganti dengan perulangan per huruf (dulu base64 manual): mesin JS plugin menghentikan SELURUH plugin
 * bila satu potong kerja memakai CPU > 250 ms ("Stopped drawing: The program ran longer than 250ms without
 * awaiting"). Config berisi 200+ model = 35 KB; base64 manual butuh +-1.270 ms, cara ini < 1 ms.
 */
function asciiJson(text) {
    return text.replace(/[^\x00-\x7e]/g, (c) => "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4));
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
                      "$s=[Console]::In.ReadToEnd().Trim([char]0xFEFF); if ($s.Trim().Length -lt 2) { throw 'isi config kosong' }; $t=$env:BWAI_FILE+'.tmp-bwai'; " +
                      "[IO.File]::WriteAllText($t,$s,(New-Object Text.UTF8Encoding $false)); Move-Item -LiteralPath $t -Destination $env:BWAI_FILE -Force",
              ]),
              env: { BWAI_FILE: path },
              stdin: asciiJson(text),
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

/** Folder induk, dinormalkan agar C:\A\ dan c:/a dianggap sama di Windows. */
function samakan(path, App) {
    const p = String(path).replace(/[\\/]+$/, "");
    return isWindows(App) ? p.replace(/\\/g, "/").toLowerCase() : p;
}

function induk(path) {
    return String(path).replace(/[\\/][^\\/]*$/, "");
}

/**
 * Pilih lokasi config global dari entri GET /api/config (prioritas terendah ke tertinggi).
 *
 * Entri PERTAMA belum tentu berkas: akun lain yang tersambung (mis. OpenCode Console) dan kebijakan kantor
 * dimuat lebih dulu dan tidak punya path (bug login "Lokasi config OpenCode tidak ditemukan", 25 Des 2026).
 * Entri folder pertama = folder global; berkas global dimuat tepat sebelum foldernya.
 */
function pilihLokasi(list, App) {
    const dir = list.find((e) => e && e.type === "directory" && e.path);
    if (!dir) return null;
    const doc = list.slice(0, list.indexOf(dir)).find((e) => e && e.type === "document" && e.path && samakan(induk(e.path), App) === samakan(dir.path, App));
    return doc ? doc.path : join(dir.path, "opencode.json", App);
}

/** Lokasi config global yang dipakai server: berkas global yang sudah ada, atau opencode.json di folder global. */
async function locate(Server, App) {
    const res = await Server.RequestAsync("GET", "/api/config");
    const list = res && res.ok && Array.isArray(res.json) ? res.json : null;
    if (!list || !list.length) throw new Error("Server OpenCode belum siap. Coba lagi sebentar.");
    const path = pilihLokasi(list, App);
    if (path) return path;
    throw new Error(`Lokasi config OpenCode tidak ditemukan (${list.length} entri: ${list.map((e) => (e && e.type) + (e && e.path ? "+" : "-")).join(",").slice(0, 200)}).`);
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
    const text = JSON.stringify(root, null, 2) + "\n";
    // Antivirus/OneDrive kadang mengunci berkas sesaat: coba sekali lagi sebelum menyerah.
    try {
        await writeText(Process, App, path, text);
    } catch (_) {
        await task.wait(1.5);
        await writeText(Process, App, path, text);
    }
}

/** Baca ulang sesudah menulis: benar-benar tersimpan? */
async function saved(Process, App, path, key) {
    try {
        return currentKey(JSON.parse((await readText(Process, App, path)).trim())) === key;
    } catch (_) {
        return false;
    }
}

module.exports = { load, save, saved, apply, remove, currentKey, hasMcp, mcpKey, asciiJson, pilihLokasi };
