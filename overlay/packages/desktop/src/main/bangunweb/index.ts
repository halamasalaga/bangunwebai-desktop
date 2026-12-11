// BangunWebAi desktop: login akun BangunWeb (device flow) + menulis provider "bangunweb" ke config OpenCode.
// Sengaja satu modul mandiri supaya fork tetap tipis: upstream hanya diberi satu baris import di main/index.ts.
// Format config sama dengan pemasang bangunweb.com/install dan APK Android, jadi ketiganya saling cocok.
import { app, BrowserWindow, dialog, Notification, session, shell } from "electron"
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, copyFileSync, chmodSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { loginPage } from "./page"

const SITE = "https://bangunweb.com"
const ROUTER = "https://router.bangunweb.com/v1"
const PROVIDER = "bangunweb"
const DEFAULT_MODEL = "bw-swift"
const AGENT_MD = `${SITE}/bangunweb-agent.md`
// Diisi skrip apply saat build (owner/repo GitHub tempat rilis); kosong = cek versi Mac dimatikan.
const RELEASE_REPO = "__BWAI_REPO__"
const DOWNLOAD_PAGE = `${SITE}/bangunwebai?dari=app-desktop`

type Json = Record<string, any>

const clientName = () =>
  `Desktop ${process.platform === "win32" ? "Windows" : process.platform === "darwin" ? "Mac" : "Linux"}`

function configFile() {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config")
  return path.join(base, "opencode", "opencode.json")
}

function readConfig(): Json | null {
  const file = configFile()
  if (!existsSync(file)) return {}
  const text = readFileSync(file, "utf8").trim()
  if (!text) return {}
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null // JSONC/rusak: jangan ditimpa
  }
}

function writeConfig(next: Json) {
  const file = configFile()
  mkdirSync(path.dirname(file), { recursive: true })
  if (existsSync(file)) {
    const old = readConfig()
    // Cadangan sekali, sebelum BangunWebAi pertama kali menyentuh config pengguna.
    if (!old?.provider?.[PROVIDER]) copyFileSync(file, `${file}.bak-bangunwebai-${Date.now()}`)
  }
  const tmp = `${file}.tmp-${process.pid}`
  writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 })
  renameSync(tmp, file)
  try {
    chmodSync(file, 0o600)
  } catch {}
}

function currentKey(): string | undefined {
  const key = readConfig()?.provider?.[PROVIDER]?.options?.apiKey
  return typeof key === "string" && key.startsWith("bwr_live_") ? key : undefined
}

async function http(url: string, init: RequestInit & { key?: string } = {}) {
  const headers: Record<string, string> = { Accept: "application/json", "User-Agent": `BangunWebAi/${app.getVersion()}` }
  if (init.key) headers.Authorization = `Bearer ${init.key}`
  if (init.body) headers["Content-Type"] = "application/x-www-form-urlencoded"
  const res = await fetch(url, { ...init, headers, redirect: "error", signal: AbortSignal.timeout(30_000) })
  let body: Json = {}
  try {
    body = (await res.json()) as Json
  } catch {}
  return { status: res.status, body }
}

async function fetchModels(): Promise<Json | undefined> {
  const { status, body } = await http(`${ROUTER}/setup/opencode`)
  const models = body?.config?.provider?.[PROVIDER]?.models
  return status === 200 && models && typeof models === "object" && Object.keys(models).length ? models : undefined
}

/** Gabung ke config yang ada: setelan lain milik pengguna tetap utuh. */
function applyConfig(root: Json, key: string, models: Json | undefined, hostingKey?: string) {
  const providers = (root.provider ??= {})
  const old = providers[PROVIDER] ?? {}
  const list = models ?? old.models ?? { [DEFAULT_MODEL]: { name: "BangunWeb Swift" } }
  providers[PROVIDER] = {
    ...old,
    npm: "@ai-sdk/openai-compatible",
    name: "BangunWeb AI",
    options: { ...(old.options ?? {}), baseURL: ROUTER, apiKey: key },
    models: list,
  }
  const known = new Set(Object.keys(list).map((id) => `${PROVIDER}/${id}`))
  const fallback = known.has(`${PROVIDER}/${DEFAULT_MODEL}`) ? `${PROVIDER}/${DEFAULT_MODEL}` : [...known][0]
  for (const field of ["model", "small_model"]) {
    const value = root[field]
    if (!value || (typeof value === "string" && value.startsWith(`${PROVIDER}/`) && !known.has(value))) root[field] = fallback
  }
  // Katalog OpenCode Zen ditagih di luar BangunWeb; sembunyikan supaya pengguna awam tidak salah pilih.
  const disabled = new Set<string>(Array.isArray(root.disabled_providers) ? root.disabled_providers : [])
  disabled.add("opencode")
  disabled.delete(PROVIDER)
  root.disabled_providers = [...disabled]
  if (Array.isArray(root.enabled_providers) && !root.enabled_providers.includes(PROVIDER))
    root.enabled_providers.push(PROVIDER)
  const instructions = Array.isArray(root.instructions) ? root.instructions : []
  if (!instructions.includes(AGENT_MD)) root.instructions = [...instructions, AGENT_MD]
  root.share ??= "disabled"
  root.$schema ??= "https://opencode.ai/config.json"
  if (hostingKey) {
    root.mcp ??= {}
    root.mcp["bangunweb-hosting"] = {
      type: "remote",
      url: `${SITE}/api/mcp`,
      headers: { Authorization: `Bearer ${hostingKey}` },
      enabled: true,
    }
  }
  return root
}

async function connect(key: string, hostingKey?: string) {
  const { status } = await http(`${ROUTER}/account`, { key })
  if (status === 401 || status === 403) throw new Error("Kunci ditolak. Buat kunci baru di bangunweb.com/akun/ai")
  if (status !== 200) throw new Error(`Kunci belum bisa diperiksa (HTTP ${status}). Coba lagi.`)
  const root = readConfig()
  if (root === null) throw new Error(`Config OpenCode tidak bisa dibaca (bukan JSON murni): ${configFile()}`)
  writeConfig(applyConfig(root, key, await fetchModels().catch(() => undefined), hostingKey))
}

// ---------- jendela login ----------

let win: BrowserWindow | undefined
let polling: AbortController | undefined

function render(state: Json) {
  if (!win || win.isDestroyed()) return
  void win.webContents.executeJavaScript(`window.render(${JSON.stringify(state)})`).catch(() => {})
}

async function startDeviceFlow() {
  polling?.abort()
  const ctrl = (polling = new AbortController())
  try {
    render({ step: "starting" })
    const start = await http(`${SITE}/api/device/start`, { method: "POST", body: `client=${encodeURIComponent(clientName())}` })
    if (start.status !== 200) throw new Error(`Server BangunWeb sedang sibuk (HTTP ${start.status}).`)
    const url = String(start.body.verification_url ?? "")
    if (!url.startsWith(`${SITE}/`)) throw new Error("Alamat login tidak dikenal.")
    render({ step: "waiting", code: start.body.user_code, url })
    void shell.openExternal(url)
    const interval = Math.min(Math.max(Number(start.body.interval) || 3, 2), 15) * 1000
    const deadline = Date.now() + (Number(start.body.expires_in) || 600) * 1000
    while (Date.now() < deadline && !ctrl.signal.aborted) {
      await new Promise((r) => setTimeout(r, interval))
      if (ctrl.signal.aborted) return
      const poll = await http(`${SITE}/api/device/poll`, {
        method: "POST",
        body: `device_code=${encodeURIComponent(String(start.body.device_code))}`,
      }).catch(() => undefined) // koneksi putus saat browser di depan itu wajar
      if (!poll) continue
      if (poll.body.status === "ok") {
        render({ step: "checking" })
        const hosting = typeof poll.body.hosting_key === "string" ? poll.body.hosting_key : undefined
        await connect(String(poll.body.api_key), hosting)
        render({ step: "done", name: poll.body.account?.name ?? "" })
        void refreshAccount()
        setTimeout(() => win?.close(), 1800)
        return
      }
      if (poll.status === 403) throw new Error("Sambungan ditolak di browser.")
      if (poll.status === 410) throw new Error("Kode kedaluwarsa. Coba lagi.")
    }
    if (!ctrl.signal.aborted) throw new Error("Kode kedaluwarsa. Coba lagi.")
  } catch (error) {
    if (!ctrl.signal.aborted) render({ step: "error", message: error instanceof Error ? error.message : String(error) })
  }
}

async function useKey(raw: string) {
  const key = raw.replace(/\s+/g, "")
  if (!key.startsWith("bwr_live_")) return render({ step: "error", message: "Kunci BangunWeb diawali bwr_live_" })
  try {
    render({ step: "checking" })
    await connect(key)
    render({ step: "done", name: "" })
    void refreshAccount()
    setTimeout(() => win?.close(), 1500)
  } catch (error) {
    render({ step: "error", message: error instanceof Error ? error.message : String(error) })
  }
}

export function openLogin(reason?: string) {
  if (win && !win.isDestroyed()) return win.focus()
  const parent = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible())
  win = new BrowserWindow({
    width: 460,
    height: 600,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: "Masuk ke BangunWeb",
    backgroundColor: "#17152f",
    parent,
    show: false,
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  win.once("ready-to-show", () => win?.show())
  win.on("closed", () => {
    polling?.abort()
    win = undefined
  })
  // Tombol halaman = navigasi ke bwai-act://…; ditangkap di sini, tanpa preload/IPC tambahan.
  win.webContents.on("will-navigate", (event, target) => {
    event.preventDefault()
    const url = new URL(target)
    if (url.protocol === "bwai-act:") {
      if (url.hostname === "login") void startDeviceFlow()
      else if (url.hostname === "key") void useKey(url.searchParams.get("v") ?? "")
      else if (url.hostname === "close") win?.close()
      else if (url.hostname === "open") {
        const to = url.searchParams.get("u") ?? ""
        if (to.startsWith(`${SITE}/`)) void shell.openExternal(to)
      }
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`${SITE}/`)) void shell.openExternal(url)
    return { action: "deny" }
  })
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(loginPage(reason ?? ""))}`)
}

// ---------- cek versi (khusus Mac: aplikasi tanpa tanda tangan tidak bisa update otomatis) ----------

async function macUpdateNotice() {
  if (process.platform !== "darwin" || !app.isPackaged || RELEASE_REPO.startsWith("__")) return
  try {
    const res = await fetch(`https://github.com/${RELEASE_REPO}/releases/latest`, {
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    })
    const tag = (res.headers.get("location") ?? "").split("/tag/")[1]
    const latest = tag?.replace(/^v/, "")
    if (!latest || !newer(latest, app.getVersion())) return
    const { response } = await dialog.showMessageBox({
      type: "info",
      buttons: ["Unduh", "Nanti"],
      defaultId: 0,
      message: `BangunWebAi ${latest} sudah tersedia`,
      detail: `Versi Anda ${app.getVersion()}. Unduh versi baru lalu ganti aplikasi lama di folder Applications.`,
    })
    if (response === 0) void shell.openExternal(DOWNLOAD_PAGE)
  } catch {}
}

function newer(a: string, b: string) {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0)
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0)
  return false
}



// ---------- akun & saldo di UI ----------
// Renderer (bw-brand.tsx) membaca localStorage "bwai-akun" dan mendengar event "bwai-akun".
// Aksi dari renderer: fetch("https://bangunweb.com/__bwai/<aksi>") ditangkap di sini (tanpa IPC baru).

const TOPUP = `${SITE}/akun/ai?dari=bangunwebai-desktop`
let account: Json = { status: "keluar" }
let lowNotified = ""

function pushAccount() {
  const js = `try{localStorage.setItem("bwai-akun",${JSON.stringify(JSON.stringify(account))});window.dispatchEvent(new Event("bwai-akun"))}catch(e){}`
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w !== win) void w.webContents.executeJavaScript(js).catch(() => {})
}

export async function refreshAccount() {
  const key = currentKey()
  if (!key) {
    account = { status: "keluar" }
    return pushAccount()
  }
  const res = await http(`${ROUTER}/account`, { key }).catch(() => undefined)
  if (!res) return
  if (res.status === 401 || res.status === 403) account = { status: "ditolak" }
  else if (res.status === 200)
    account = { status: "masuk", email: res.body.email ?? "", saldo: Number(res.body.tokens_remaining ?? 0) }
  else return
  pushAccount()
  const today = new Date().toISOString().slice(0, 10)
  if (account.status === "masuk" && account.saldo < 10_000 && lowNotified !== today && Notification.isSupported()) {
    lowNotified = today
    const n = new Notification({
      title: account.saldo <= 0 ? "Saldo token BangunWeb habis" : "Saldo token BangunWeb hampir habis",
      body: `Sisa ${account.saldo.toLocaleString("id-ID")} token. Klik untuk isi saldo agar AI tetap bekerja.`,
    })
    n.on("click", () => void shell.openExternal(TOPUP))
    n.show()
  }
}

function logout() {
  const root = readConfig()
  if (!root?.provider?.[PROVIDER]) return
  delete root.provider[PROVIDER]
  if (root.mcp) delete root.mcp["bangunweb-hosting"]
  for (const field of ["model", "small_model"])
    if (typeof root[field] === "string" && root[field].startsWith(`${PROVIDER}/`)) delete root[field]
  writeConfig(root)
}

function wireActions(target: Electron.Session) {
  target.webRequest.onBeforeRequest({ urls: [`${SITE}/__bwai/*`] }, (details, callback) => {
    callback({ cancel: true })
    const action = new URL(details.url).pathname.split("/")[2]
    if (action === "masuk") openLogin()
    else if (action === "isi-saldo") void shell.openExternal(TOPUP)
    else if (action === "segarkan") void refreshAccount()
    else if (action === "keluar") {
      void dialog
        .showMessageBox({
          type: "question",
          buttons: ["Keluar", "Batal"],
          defaultId: 1,
          message: "Keluar dari akun BangunWeb?",
          detail: "AI BangunWeb tidak bisa dipakai di komputer ini sampai Anda masuk lagi.",
        })
        .then(({ response }) => {
          if (response !== 0) return
          logout()
          void refreshAccount()
          openLogin()
        })
    }
  })
}

// ---------- ide proyek harian (riset AI BangunWeb) -> notifikasi ----------

const IDEA_API = `${SITE}/api/bangunwebai/ide`

function stateFile() {
  return path.join(app.getPath("userData"), "bangunwebai.json")
}

function readState(): Json {
  try {
    return JSON.parse(readFileSync(stateFile(), "utf8"))
  } catch {
    return {}
  }
}

async function ideaNotice() {
  try {
    const { status, body } = await http(`${IDEA_API}?k=desktop-notif`)
    const daily = status === 200 ? body?.harian : undefined
    if (!daily?.id || !daily.judul) return
    const state = readState()
    if (state.ide === daily.id) return
    writeFileSync(stateFile(), JSON.stringify({ ...state, ide: daily.id }))
    // Hanya ide yang masih segar (maks 2 hari) yang diberitahukan.
    if (Date.now() - Date.parse(`${daily.tanggal}T00:00:00+07:00`) > 2 * 86_400_000) return
    if (!Notification.isSupported()) return
    const note = new Notification({
      title: `Ide proyek hari ini: ${daily.judul}`,
      body: String(daily.ringkas ?? "Buka BangunWebAi untuk mencobanya.").slice(0, 180),
    })
    note.on("click", () => {
      const main = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w !== win)
      if (!main) return
      if (main.isMinimized()) main.restore()
      main.show()
      main.focus()
    })
    note.show()
  } catch {}
}

// ---------- titik masuk ----------

export async function start() {
  wireActions(session.defaultSession)
  for (const w of BrowserWindow.getAllWindows()) w.webContents.on("did-finish-load", () => pushAccount())
  app.on("browser-window-created", (_e, w) => {
    w.webContents.on("did-finish-load", () => pushAccount())
  })
  try {
    const key = currentKey()
    if (!key) {
      openLogin()
    } else {
      const { status } = await http(`${ROUTER}/account`, { key }).catch(() => ({ status: 0, body: {} }))
      if (status === 401 || status === 403) openLogin("Kunci BangunWeb di komputer ini sudah tidak berlaku. Masuk lagi.")
      else if (status === 200) {
        // Segarkan daftar model diam-diam; tulis hanya bila berubah (watcher OpenCode memuat ulang config).
        const models = await fetchModels().catch(() => undefined)
        const root = readConfig()
        if (models && root && JSON.stringify(root.provider?.[PROVIDER]?.models) !== JSON.stringify(models))
          writeConfig(applyConfig(root, key, models))
      }
    }
  } catch {}
  setTimeout(() => void macUpdateNotice(), 15_000)
  void refreshAccount()
  setInterval(() => void refreshAccount(), 10 * 60_000)
  setTimeout(() => void ideaNotice(), 25_000)
  setInterval(() => void ideaNotice(), 3 * 3_600_000)
}
