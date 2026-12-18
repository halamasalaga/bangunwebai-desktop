// BangunWebAi: akun BangunWeb (login device flow, saldo), Ide Proyek harian, dan pemberitahuan versi baru.
// Satu babak jendela saja: yang berkala (saldo, ide, versi) memakai Store bersama + id notifikasi supaya
// beberapa jendela tidak saling menggandakan.

const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const C = require("./const");
const api = require("./api");
const config = require("./config");
const ideas = require("./ideas");
const account = require("./account");
const login = require("./login");
const versi = require("./versi");
const terbit = require("./terbit");

const HOUR = 3600 * 1000;

module.exports = plugin.defineWindow((ctx) => {
    const { Http, Store, Composer, Server, Process, App, System, Dialog, Toast, Notifications } = ctx.services;
    const changed = ctx.CreateSignal();

    const ideCache = Store.Value("ide-cache", null);
    const ideSeen = Store.Value("ide-dilihat", "");
    const ideNotified = Store.Value("ide-diberitahu", "");
    const akun = Store.Value("akun", /** @type {any} */ ({ status: "memeriksa" }));
    const lowNotified = Store.Value("saldo-diberitahu", "");
    const versiSeen = Store.Value("versi-diberitahu", "");
    const lastCheck = Store.Memory("cek-terakhir", 0);
    const askedLogin = Store.Memory("login-ditawarkan", false);
    const keyEditor = ctx.CreateEditor("");

    let tab = 0;
    let flow = { step: "intro" };
    let flowGen = 0;

    function setFlow(next) {
        flow = next;
        changed.Fire();
    }

    // ---------- akun & config ----------

    let mcpOn = false;
    async function readKey() {
        const { root } = await config.load(Server, Process, App);
        mcpOn = config.hasMcp(root);
        return config.currentKey(root);
    }

    async function refreshAccount() {
        let key = null;
        try {
            key = await readKey();
        } catch (_) {
            return; // server belum siap: coba lagi di putaran berikutnya
        }
        if (!key) {
            akun.Set({ status: "keluar" });
            return changed.Fire();
        }
        const r = await api.account(Http, App, key);
        if (r.status === 401 || r.status === 403) akun.Set({ status: "ditolak" });
        else if (r.status === 200) akun.Set({ status: "masuk", email: r.body.email || "", saldo: Number(r.body.tokens_remaining || 0), mcp: mcpOn });
        else return; // offline/server sibuk: biarkan data lama
        changed.Fire();
        const a = akun.Get();
        const today = new Date(System.Now()).toISOString().slice(0, 10);
        if (a.status === "masuk" && a.saldo < C.LOW_BALANCE && lowNotified.Get() !== today) {
            lowNotified.Set(today);
            const title = a.saldo <= 0 ? "Saldo token BangunWeb habis" : "Saldo token BangunWeb hampir habis";
            const body = `Sisa ${account.ribuan(a.saldo)} token. Isi saldo agar AI tetap bekerja.`;
            Notifications.Notify({ id: `bwai-saldo-${today}`, title, body, onClick: () => System.OpenExternal(C.TOPUP) });
            Toast.Show({ title, description: body, variant: "default", duration: 12, actions: [{ label: "Isi saldo", openUrl: C.TOPUP }] });
        }
    }

    /** Kunci sudah ada: segarkan daftar model diam-diam (tulis hanya bila berubah). */
    async function refreshModels() {
        try {
            const { path, root } = await config.load(Server, Process, App);
            const key = config.currentKey(root);
            if (!root || !key) return;
            const models = await api.models(Http, App);
            const old = root.provider[C.PROVIDER].models;
            if (models && JSON.stringify(old) !== JSON.stringify(models)) await config.save(Process, App, path, config.apply(root, key, models));
        } catch (_) {}
    }

    async function connect(key, mcpKey) {
        const chk = await api.account(Http, App, key);
        if (chk.status === 401 || chk.status === 403) throw new Error("Kunci ditolak. Buat kunci baru di bangunweb.com/akun/ai");
        if (chk.status !== 200) throw new Error(`Kunci belum bisa diperiksa (HTTP ${chk.status || "tanpa jawaban"}). Periksa internet lalu coba lagi.`);
        const { path, root } = await config.load(Server, Process, App);
        if (root === null) throw new Error(`Config OpenCode bukan JSON murni (ada komentar?), tidak ditimpa: ${path}`);
        const models = await api.models(Http, App).catch(() => null);
        await config.save(Process, App, path, config.apply(root, key, models, mcpKey));
        akun.Set({ status: "masuk", email: chk.body.email || "", saldo: Number(chk.body.tokens_remaining || 0), mcp: !!mcpKey || config.hasMcp(root) });
        return chk.body;
    }

    async function startDeviceFlow() {
        const gen = ++flowGen;
        const alive = () => gen === flowGen && Dialog.IsOpen("masuk");
        try {
            setFlow({ step: "starting" });
            const start = await api.deviceStart(Http, App);
            if (start.status !== 200) throw new Error(`Server BangunWeb sedang sibuk (HTTP ${start.status || "tanpa jawaban"}). Coba lagi.`);
            const url = String(start.body.verification_url || "");
            if (url.indexOf(`${C.SITE}/`) !== 0) throw new Error("Alamat login tidak dikenal.");
            setFlow({ step: "waiting", code: start.body.user_code, url });
            System.OpenExternal(url);
            const interval = Math.min(Math.max(Number(start.body.interval) || 3, 2), 15);
            const deadline = System.Now() + (Number(start.body.expires_in) || 600) * 1000;
            while (System.Now() < deadline) {
                await task.wait(interval);
                if (!alive()) return;
                const poll = await api.devicePoll(Http, App, String(start.body.device_code));
                if (!alive()) return;
                if (poll.status === 0) continue; // koneksi putus sesaat saat browser di depan itu wajar
                if (poll.body.status === "ok") {
                    setFlow({ step: "checking" });
                    // mcp_key (sejak 18 Des) = hosting_key: kunci MCP akun untuk semua produk.
                    const mcp = [poll.body.mcp_key, poll.body.hosting_key].find((k) => typeof k === "string" && k);
                    await connect(String(poll.body.api_key), mcp);
                    setFlow({ step: "done", name: (poll.body.account && poll.body.account.name) || "" });
                    return;
                }
                if (poll.status === 403) throw new Error("Sambungan ditolak di browser.");
                if (poll.status === 410) throw new Error("Kode kedaluwarsa. Coba lagi.");
            }
            throw new Error("Kode kedaluwarsa. Coba lagi.");
        } catch (e) {
            if (gen === flowGen) setFlow({ step: "error", message: e && e.message ? e.message : String(e) });
        }
    }

    async function useKey(raw) {
        const key = String(raw || "").replace(/\s+/g, "");
        if (key.indexOf("bwr_live_") !== 0) return setFlow({ step: "error", message: "Kunci BangunWeb diawali bwr_live_" });
        const gen = ++flowGen;
        try {
            setFlow({ step: "checking" });
            await connect(key);
            keyEditor.SetText("");
            if (gen === flowGen) setFlow({ step: "done", name: "" });
        } catch (e) {
            if (gen === flowGen) setFlow({ step: "error", message: e && e.message ? e.message : String(e) });
        }
    }

    function openLogin(reason) {
        flowGen++;
        setFlow({ step: "intro", reason: reason || "" });
        Dialog.Open("masuk");
    }

    async function logout() {
        const ok = await Dialog.ConfirmAsync({
            title: "Keluar dari akun BangunWeb?",
            body: "AI BangunWeb tidak bisa dipakai di komputer ini sampai Anda masuk lagi.",
            confirmLabel: "Keluar",
            destructive: true,
        });
        if (!ok) return;
        try {
            const { path, root } = await config.load(Server, Process, App);
            if (root && config.remove(root)) await config.save(Process, App, path, root);
            akun.Set({ status: "keluar" });
            changed.Fire();
            openLogin();
        } catch (e) {
            Toast.Error("Gagal keluar", e && e.message ? e.message : String(e));
        }
    }

    ctx.AddDialog({
        id: "masuk",
        title: "Masuk ke BangunWeb",
        size: "normal",
        render: (view) =>
            view.Memo("masuk", `${changed.Version()}:${keyEditor.Version()}`, () =>
                login.render(flow, { start: startDeviceFlow, useKey, open: (u) => System.OpenExternal(u), close: () => Dialog.Close() }, keyEditor)
            ),
        onDismiss: () => {
            flowGen++;
            void refreshAccount();
        },
    });

    // ---------- ide proyek ----------

    async function refreshIdeas(notify) {
        const r = await api.ideas(Http, App, notify ? "desktop-notif" : "desktop");
        if (r.status !== 200 || !r.body || !r.body.grup) return;
        ideCache.Set(r.body);
        changed.Fire();
        const d = r.body.harian;
        if (!notify || !d || !d.id || !d.judul || ideNotified.Get() === d.id) return;
        ideNotified.Set(d.id);
        // Hanya ide yang masih segar (maks 2 hari) yang diberitahukan; pertama kali dipasang: diam.
        if (System.Now() - Date.parse(`${d.tanggal}T00:00:00+07:00`) > 2 * 24 * HOUR) return;
        Notifications.Notify({ id: `bwai-ide-${d.id}`, title: `Ide proyek hari ini: ${d.judul}`, body: ideas.fillText(r.body, d.ringkas || "Buka BangunWebAi untuk mencobanya.").slice(0, 180) });
    }

    // ---------- tampilan sesi baru ----------

    ctx.AddSlot({
        id: "beranda",
        at: "new-session.composer.after",
        render: (view) =>
            view.Memo("beranda", `${changed.Version()}:${tab}:${ideSeen.Version()}:${akun.Version()}:${ideCache.Version()}`, () =>
                ui.col({ w: "full", gap: 4 }, [
                    account.render(akun.Get(), {
                        login: () => openLogin(),
                        topup: () => System.OpenExternal(C.TOPUP),
                        logout,
                        mcp: () => openLogin(MCP_REASON),
                    }),
                    ideas.render({
                        feed: ideCache.Get(),
                        tab,
                        seen: ideSeen.Get(),
                        onTab: (i) => {
                            tab = i;
                            changed.Fire();
                        },
                        onPick: (text, id) => {
                            if (id) ideSeen.Set(id);
                            Composer.SetText(text);
                            Composer.Focus();
                        },
                    }),
                ])
            ),
    });

    // ---------- terbitkan & alat akun (MCP) ----------

    const MCP_REASON = "Masuk sekali lagi untuk mengaktifkan alat akun: AI bisa menerbitkan website, membeli domain & hosting, dan mengecek saldo. Pembayaran tetap lewat tautan.";

    function fillComposer(text) {
        if (!Composer.Active()) {
            Toast.Info("Buka sesi dulu", "Pilih folder proyek atau buka sesi, lalu coba lagi.");
            return;
        }
        Composer.SetText(text);
        Composer.Focus();
    }

    function publish() {
        const a = akun.Get();
        if (a.status !== "masuk") return openLogin();
        if (!a.mcp) return openLogin(MCP_REASON);
        fillComposer(terbit.PROMPT);
    }

    ctx.AddSlot({
        id: "terbitkan",
        at: "session.header",
        render: (view) =>
            view.Memo("terbitkan", `${akun.Version()}`, () =>
                akun.Get().status === "masuk"
                    ? ui.button({ key: "bw-terbitkan", text: "Terbitkan", icon: "terbit", size: "small", variant: "ghost", help: "Terbitkan proyek ini ke Hosting BangunWeb", onPress: publish })
                    : null
            ),
    });

    // ---------- perintah ----------

    ctx.AddCommand({ id: "masuk", title: "BangunWeb: Masuk / ganti akun", keywords: "login akun bangunweb kunci", run: () => openLogin() });
    ctx.AddCommand({ id: "isi-saldo", title: "BangunWeb: Isi saldo token", keywords: "topup saldo token bayar", run: () => System.OpenExternal(C.TOPUP) });
    ctx.AddCommand({ id: "keluar", title: "BangunWeb: Keluar dari akun", keywords: "logout", run: () => void logout() });
    ctx.AddCommand({ id: "terbitkan", title: "BangunWeb: Terbitkan proyek ini ke internet", keywords: "publish deploy hosting online website terbit", slash: { name: "terbitkan" }, featured: true, run: () => publish() });
    ctx.AddCommand({ id: "domain", title: "BangunWeb: Pasang domain sendiri", keywords: "domain beli .com .id", slash: { name: "domain" }, run: () => fillComposer(terbit.DOMAIN) });
    ctx.AddCommand({ id: "akun", title: "BangunWeb: Ringkasan akun (saldo, hosting, domain, VPS)", keywords: "saldo hosting domain vps akun", slash: { name: "akun" }, run: () => fillComposer(terbit.AKUN) });
    ctx.AddCommand({ id: "versi", title: "BangunWebAi: Periksa versi baru", keywords: "update pembaruan", run: () => void versi.check({ Http, App, Toast, Notifications, System, seen: versiSeen }, true) });
    ctx.AddCommand({ id: "bantuan", title: "BangunWebAi: Panduan & bantuan", keywords: "help bantuan panduan", run: () => System.OpenExternal(C.DOWNLOAD) });

    // ---------- berkala ----------

    task.spawn(() => refreshIdeas(false));
    // Uji tampilan: `--bwai-uji masuk|galat|kode` membuka dialog login pada langkah itu.
    const uji = App.Arg("bwai-uji");
    if (uji) {
        task.delay(0.5, () => {
            Dialog.Open("masuk");
            if (uji === "alasan") setFlow({ step: "intro", reason: MCP_REASON });
            else if (uji === "galat") setFlow({ step: "error", message: "Kode kedaluwarsa. Coba lagi." });
            else if (uji === "kode") setFlow({ step: "waiting", code: "QX7-4KD", url: C.SITE });
            else if (uji === "selesai") setFlow({ step: "done", name: "Deni" });
            else if (uji === "akun") {
                Dialog.Close();
                akun.Set({ status: "masuk", email: "demo@bangunweb.com", saldo: 4200, mcp: false });
            }
        });
    }
    task.spawn(async () => {
        // Server lokal butuh beberapa detik saat aplikasi baru dibuka.
        for (let i = 0; i < 20 && akun.Get().status === "memeriksa"; i++) {
            await refreshAccount();
            if (akun.Get().status !== "memeriksa") break;
            await task.wait(3);
        }
        const st = akun.Get().status;
        if ((st === "keluar" || st === "ditolak") && !askedLogin.Get()) {
            askedLogin.Set(true);
            openLogin(st === "ditolak" ? "Kunci BangunWeb di komputer ini sudah tidak berlaku. Masuk lagi untuk melanjutkan." : "");
        }
        if (System.Now() - lastCheck.Get() < 5 * 60 * 1000) return; // jendela lain baru saja memeriksa
        lastCheck.Set(System.Now());
        void refreshModels();
        await task.wait(20);
        await versi.check({ Http, App, Toast, Notifications, System, seen: versiSeen }, false);
        await refreshIdeas(true);
    });
    let ticks = 0;
    const loop = async () => {
        for (;;) {
            await task.wait(10 * 60);
            ticks++;
            await refreshAccount();
            if (ticks % 18 === 0) {
                await refreshIdeas(true);
                await versi.check({ Http, App, Toast, Notifications, System, seen: versiSeen }, false);
            }
        }
    };
    task.spawn(loop);
});
