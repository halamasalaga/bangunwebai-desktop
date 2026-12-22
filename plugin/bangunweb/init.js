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
const akunMod = require("./akun");
const cta = require("./tombol");
const galat = require("./galat");

const HOUR = 3600 * 1000;

module.exports = plugin.defineWindow((ctx) => {
    const { Models, Http, Store, Composer, Server, Process, App, System, Dialog, Toast, Notifications, Sessions, Tabs } = ctx.services;
    const changed = ctx.CreateSignal();

    const ideCache = Store.Value("ide-cache", null);
    const ideSeen = Store.Value("ide-dilihat", "");
    const ideNotified = Store.Value("ide-diberitahu", "");
    const akun = Store.Value("akun", /** @type {any} */ ({ status: "memeriksa" }));
    const lowNotified = Store.Value("saldo-diberitahu", "");
    const versiSeen = Store.Value("versi-diberitahu", "");
    const lastCheck = Store.Memory("cek-terakhir", 0);
    const askedLogin = Store.Memory("login-ditawarkan", false);
    const langkah = Store.Value("langkah-login", "");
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
    let mcpKey = null;
    async function readKey() {
        const { root } = await config.load(Server, Process, App);
        mcpOn = config.hasMcp(root);
        mcpKey = config.mcpKey(root);
        return config.currentKey(root);
    }

    // ---------- Akun saya & tagihan (REST API v1, kunci MCP akun) ----------

    const tagihan = Store.Memory("tagihan", /** @type {any[]} */ ([]));
    const sembunyi = Store.Value("tagihan-sembunyi", /** @type {string[]} */ ([]));
    const akunData = Store.Memory("akun-data", /** @type {any} */ (null));
    /** token -> { b: tagihan, follow?: perintah lanjutan khusus, sid?: sesi asal }. Disimpan. */
    const pantau = Store.Value("pantau", /** @type {any} */ ({}));
    /** Token yang lunasnya sudah diumumkan (dibagi semua jendela, disimpan). */
    const lunasSudah = Store.Value("lunas", /** @type {string[]} */ ([]));
    const dipantau = {};

    function catat(token, isi) {
        const p = Object.assign({}, pantau.Get());
        p[token] = Object.assign({}, p[token] || {}, isi);
        pantau.Set(p);
    }

    /** Ganti akun / keluar: lupakan kunci akun, data akun, dan tagihan akun lama. */
    function lupakanAkun() {
        mcpKeyBaru = null;
        mcpKey = null;
        akunData.Set(null);
        tagihan.Set([]);
        pantau.Set({});
        changed.Fire();
    }

    function lepas(token) {
        const p = Object.assign({}, pantau.Get());
        delete p[token];
        pantau.Set(p);
    }
    /** Label rinci tagihan yang dibuat dari aplikasi (mis. "Hosting Web · nama.bwsites.com · 1 bulan"); menang atas label umum server. */
    const labelLokal = {};
    let akunLoading = false;
    let akunError = "";
    const rest = akunMod.klien({ Http, App, key: () => mcpKeyBaru || mcpKey });

    async function refreshBills() {
        if (!(mcpKeyBaru || mcpKey)) return;
        const r = await rest.get("payments");
        if (r.status !== 200 || !Array.isArray(r.body.data)) return;
        const now = r.body.data.filter((o) => o.pay_url).map(akunMod.bill).map((b) => (labelLokal[b.token] ? Object.assign({}, b, { label: labelLokal[b.token] }) : b));
        const routed = Sessions.Routed();
        for (const b of now) {
            const e = pantau.Get()[b.token];
            if (!e) catat(b.token, { b, sid: routed ? routed.id : undefined });
            else if (!e.sid && routed) catat(b.token, { sid: routed.id });
        }
        tagihan.Set(now);
        changed.Fire();
        // Yang hilang dari daftar: cek status. Hanya status FINAL yang melepas pantauan; galat jaringan dicek lagi nanti.
        for (const token of Object.keys(pantau.Get())) {
            if (now.some((x) => x.token === token)) continue;
            const st = await rest.get(`payments/${token}`);
            const s = st.status === 200 && st.body.data ? st.body.data.status : null;
            if (s === "paid") await onPaid(pantau.Get()[token].b);
            else if (s && s !== "pending") lepas(token);
        }
    }

    async function onPaid(b) {
        if (!b) return;
        // Tandai SEBELUM await apa pun: jendela lain / putaran lain tidak mengumumkan dua kali.
        const sudah = lunasSudah.Get();
        if (sudah.indexOf(b.token) >= 0) return lepas(b.token);
        lunasSudah.Set(sudah.concat([b.token]).slice(-60));
        const e = pantau.Get()[b.token] || {};
        lepas(b.token);
        Toast.Success("Pembayaran lunas", `${b.label} · ${akunMod.rupiah(b.amount)}. AI melanjutkan pekerjaanmu.`);
        Notifications.Notify({ id: `bwai-lunas-${b.token}`, title: "Pembayaran BangunWeb lunas", body: `${b.label} · ${akunMod.rupiah(b.amount)}` });
        const sid = e.sid || (Sessions.Routed() && Sessions.Routed().id);
        const text = e.follow || akunMod.continuePrompt(b);
        let sent = false;
        if (sid) {
            const r = await Server.RequestAsync("POST", `/api/session/${Server.EncodeUri(sid)}/prompt`, { text });
            sent = !!(r && r.ok);
        }
        if (!sent) fillComposer(text);
        void refreshBills();
        void refreshAkun();
    }

    /** Buka halaman bayar di browser lalu pantau sampai lunas (maks 30 menit). */
    function payBill(b) {
        if (b.label && !labelLokal[b.token]) labelLokal[b.token] = b.label;
        const routed = Sessions.Routed();
        const e = pantau.Get()[b.token];
        catat(b.token, { b: e && e.b && e.b.label !== "Pembayaran BangunWeb" ? e.b : b, sid: (e && e.sid) || (routed ? routed.id : undefined) });
        System.OpenExternal(b.url);
        Toast.Info("Bayar di browser", "Sesudah lunas, BangunWebAi otomatis melanjutkan.");
        if (dipantau[b.token]) return;
        dipantau[b.token] = true;
        task.spawn(async () => {
            for (let i = 0; i < 360 && lunasSudah.Get().indexOf(b.token) < 0; i++) {
                await task.wait(5);
                const st = await rest.get(`payments/${b.token}`);
                const s = st.body && st.body.data && st.body.data.status;
                if (s === "paid") return onPaid(b);
                if (s && s !== "pending") {
                    lepas(b.token);
                    break;
                }
            }
            dipantau[b.token] = false;
        });
    }

    async function cancelBill(b) {
        const ok = await Dialog.ConfirmAsync({ title: "Batalkan tagihan?", body: `${b.label}\n${akunMod.rupiah(b.amount)}\n\nTagihan dihapus dan tidak bisa dibayar lagi.`, confirmLabel: "Batalkan tagihan", destructive: true });
        if (!ok) return;
        const r = await rest.post(`payments/${b.token}/cancel`);
        const s = r.body && r.body.data && r.body.data.status;
        if (s === "paid") {
            akunError = "Tagihan ini ternyata sudah lunas, jadi tidak dibatalkan. AI melanjutkan pekerjaanmu.";
            await onPaid(b);
        } else if (r.status === 200 && s && s !== "pending") {
            akunError = "";
            lepas(b.token);
        } else akunError = (r.body && r.body.message) || "Tagihan belum bisa dibatalkan. Coba lagi sebentar.";
        await refreshBills();
        changed.Fire();
    }

    async function payFrom(r, label) {
        const d = r.body && r.body.data;
        if (r.status < 200 || r.status > 299 || !d || !d.pay_url) {
            akunError = (r.body && r.body.message) || `Belum bisa dibuat (HTTP ${r.status || "tanpa jawaban"}).`;
            return changed.Fire();
        }
        akunError = "";
        payBill({ token: d.order_id, label, amount: Number(d.amount) || 0, url: d.pay_url, created: Date.now() });
        void refreshBills();
    }

    async function refreshAkun() {
        if (!(mcpKeyBaru || mcpKey)) return;
        akunLoading = true;
        changed.Fire();
        const [me, ai, situs, domain, vps] = await Promise.all(["me", "ai/balance", "hosting/sites", "domains", "vps/servers"].map((p) => rest.get(p)));
        const m = me.body && me.body.data;
        if (m) {
            akunData.Set({
                name: m.name || "",
                email: m.email || "",
                saldo: Number(m.balance) || 0,
                token: Number(ai.body && ai.body.data && ai.body.data.tokens_remaining) || 0,
                situs: (situs.body && situs.body.data) || [],
                // false = daftar situs GAGAL dimuat (bukan "belum punya"): Terbitkan tidak menawarkan hosting baru.
                situsMuat: situs.status === 200 && Array.isArray(situs.body.data),
                domain: (domain.body && domain.body.data) || [],
                vps: (vps.body && vps.body.data) || [],
            });
        }
        akunLoading = false;
        await refreshBills();
        changed.Fire();
    }

    function askAi(kind, situs) {
        if (kind === "hosting") return bukaHosting();
        Dialog.Close();
        const text =
            kind === "terbit" ? terbit.PROMPT
            : kind === "domain" ? terbit.DOMAIN
            : `Saya mau mengubah website ${situs.url} (hosting ${situs.name}, id ${situs.id}). Tanyakan dulu apa yang ingin diubah, lalu kerjakan dan unggah ulang lewat alat MCP BangunWeb.`;
        if (!Composer.Active()) Tabs.Open({});
        task.delay(0.6, () => {
            Composer.SetText(text);
            Composer.Focus();
        });
    }

    function openAkun() {
        if (!(mcpKeyBaru || mcpKey)) return openLogin(MCP_REASON);
        Dialog.Open("akun");
        void refreshAkun();
    }

    ctx.AddDialog({
        id: "akun",
        title: "Akun saya",
        size: "x-large",
        render: (view) =>
            view.Memo("akun", `${changed.Version()}:${akunData.Version()}:${tagihan.Version()}`, () =>
                akunMod.render(
                    { data: akunData.Get(), bills: tagihan.Get(), loading: akunLoading, error: akunError, ready: !!(mcpKeyBaru || mcpKey) },
                    {
                        refresh: () => void refreshAkun(),
                        pay: payBill,
                        cancel: (b) => void cancelBill(b),
                        topup: (n) => void rest.post("wallet/topup", { amount: n }).then((r) => payFrom(r, "Isi saldo dompet")),
                        renewSite: (x) => void rest.post(`hosting/sites/${x.id}/renew`, { pay: "link", months: 1 }).then((r) => payFrom(r, `Perpanjang hosting ${x.name} · 1 bulan`)),
                        renewVps: (x) => void rest.post(`vps/servers/${x.id}/renew`, { pay: "link", months: 1 }).then((r) => payFrom(r, `Perpanjang VPS ${x.name} · 1 bulan`)),
                        open: (u) => System.OpenExternal(u),
                        askAi,
                        web: () => System.OpenExternal(`${C.SITE}/akun?dari=bangunwebai-desktop`),
                    }
                )
            ),
    });

    // Tagihan BARU (< 1 jam, mis. pesanan yang baru dibuat AI) tampil sebagai pill di atas kotak tulis sesi.
    ctx.AddComposerPill({
        id: "tagihan",
        show: () => {
            const b = akunMod.segar(tagihan.Get(), sembunyi.Get())[0];
            return b ? { label: `Tagihan ${akunMod.rupiah(b.amount)} · Bayar`, title: `Menunggu pembayaran: ${b.label}`, icon: "terbit", tone: "warning" } : null;
        },
        renderMenu: (view) => {
            const b = akunMod.segar(tagihan.Get(), sembunyi.Get())[0];
            if (!b) return null;
            return ui.col({ w: 300, pad: 12, gap: 8 }, [
                ui.text("Menunggu pembayaran", { size: 12, color: "text-weak" }),
                ui.text(b.label, { size: 14, weight: "semibold", color: "text-strong" }),
                ui.text(akunMod.rupiah(b.amount), { size: 18, weight: "bold", color: "text-strong" }),
                ui.row({ gap: 8, wrap: true }, [
                    cta("pill-bayar", "Bayar", () => payBill(b), { size: "small" }),
                    ui.button({ text: "Sembunyikan", variant: "ghost", size: "small", onPress: () => { sembunyi.Set(sembunyi.Get().concat([b.token])); changed.Fire(); } }),
                    ui.button({ text: "Semua tagihan", variant: "ghost", size: "small", onPress: openAkun }),
                ]),
            ]);
        },
    });

    // ---------- Pilih hosting (Terbitkan selalu punya hosting) ----------

    const namaEditor = ctx.CreateEditor("");
    const host = { plans: [], pilih: "hosting-web", bulan: 1, busy: false, error: "" };
    /** Idempotency-Key per isi pesanan hosting (tekan Bayar lagi sesudah koneksi putus = pesanan yang sama). */
    let idemHosting = null;

    async function bukaHosting() {
        if (!(mcpKeyBaru || mcpKey)) return openLogin(MCP_REASON);
        host.error = "";
        Dialog.Open("pilih-hosting");
        if (!host.plans.length) {
            const r = await rest.get("hosting/plans");
            host.plans = (r.body && r.body.data) || [];
        }
        changed.Fire();
    }

    async function bayarHosting() {
        const nama = String(namaEditor.Text() || "").trim().toLowerCase();
        if (!/^[a-z0-9]([a-z0-9-]{1,28})[a-z0-9]$/.test(nama)) {
            host.error = "Nama alamat 3-30 huruf kecil, angka, atau tanda minus (tidak diawali/diakhiri minus).";
            return changed.Fire();
        }
        const p = host.plans.find((x) => x.slug === host.pilih) || host.plans[0];
        host.busy = true;
        host.error = "";
        changed.Fire();
        const isi = `${p.slug}|${nama}|${host.bulan}`;
        if (!idemHosting || idemHosting.isi !== isi) idemHosting = { isi, key: `bwai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}` };
        const r = await rest.post("hosting/sites", { plan: p.slug, name: nama, months: host.bulan, pay: "link" }, idemHosting.key);
        host.busy = false;
        const d = r.body && r.body.data;
        if (r.status < 200 || r.status > 299 || !d || !d.pay_url) {
            host.error = (r.body && r.body.message) || `Pesanan hosting belum bisa dibuat (HTTP ${r.status || "tanpa jawaban"}).`;
            return changed.Fire();
        }
        idemHosting = null;
        const alamat = `${nama}.bwsites.com`;
        catat(d.order_id, {
            follow: `Hosting baru saya (${p.name}, nama yang saya pilih: ${alamat}) sudah LUNAS. Tunggu situsnya aktif dan ambil alamat sebenarnya dari hosting_list_sites / hosting_site_info (bisa berbeda sedikit bila nama itu keburu dipakai orang), lalu terbitkan website yang sedang saya kerjakan ke situs itu: build dulu bila perlu, unggah hasilnya, pastikan alamatnya bisa dibuka, lalu beri saya link websitenya.`,
        });
        Dialog.Close();
        payBill({ token: d.order_id, label: `${p.name} · ${alamat} · ${host.bulan} bulan`, amount: Number(d.amount) || 0, url: d.pay_url, created: Date.now() });
        void refreshBills();
    }

    ctx.AddDialog({
        id: "pilih-hosting",
        title: "Pilih hosting",
        size: "large",
        render: (view) =>
            view.Memo("pilih-hosting", `${changed.Version()}:${namaEditor.Version()}`, () =>
                akunMod.renderHosting(
                    host,
                    {
                        pilih: (slug) => { host.pilih = slug; changed.Fire(); },
                        bulan: (m) => { host.bulan = m; changed.Fire(); },
                        bayar: () => void bayarHosting(),
                        tutup: () => Dialog.Close(),
                    },
                    namaEditor
                )
            ),
    });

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
        else if (r.status === 200) akun.Set({ status: "masuk", email: r.body.email || "", saldo: Number(r.body.tokens_remaining || 0), mcp: mcpOn, tagihan: tagihan.Get().length });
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

    /**
     * Pindahkan kotak tulis ke model BangunWeb bila masih memakai model OpenCode (butuh akun lain, gagal dengan
     * "Reconnect OpenCode Console"). Penyedia lain yang disambung sendiri oleh pengguna tidak disentuh.
     */
    async function pakaiModelBangunWeb() {
        for (let i = 0; i < 20; i++) {
            const punya = Models.List().filter((m) => m.providerId === C.PROVIDER);
            if (punya.length && Composer.Active()) {
                const kini = Composer.Model();
                if (kini && String(kini.providerId).indexOf("opencode") !== 0) return;
                const m = punya.find((x) => x.modelId === C.DEFAULT_MODEL) || punya[0];
                Composer.SetModel(C.PROVIDER, m.modelId);
                return;
            }
            await task.wait(1.5); // server memuat ulang config beberapa detik sesudah ditulis
        }
    }

    let mcpKeyBaru = null;
    async function connect(key, mcpKey) {
        langkah.Set("periksa");
        try {
            const r = await sambungkan(key, mcpKey);
            langkah.Set("");
            task.spawn(pakaiModelBangunWeb);
            return r;
        } catch (e) {
            langkah.Set("");
            throw e;
        }
    }

    async function sambungkan(key, mcpKey) {
        const chk = await api.account(Http, App, key);
        if (chk.status === 401 || chk.status === 403) throw new Error("Kunci ditolak. Buat kunci baru di bangunweb.com/akun/ai");
        if (chk.status !== 200) throw new Error(`Kunci belum bisa diperiksa (HTTP ${chk.status || "tanpa jawaban"}). Periksa internet lalu coba lagi.`);
        const { path, root } = await config.load(Server, Process, App);
        if (root === null) throw new Error(`Config OpenCode bukan JSON murni (ada komentar?), tidak ditimpa: ${path}`);
        const models = await api.models(Http, App).catch(() => null);
        const kunciLama = config.currentKey(root);
        config.apply(root, key, models, mcpKey);
        // Ganti akun lewat kunci tempel (tanpa kunci akun): MCP akun LAMA dilepas, jangan diam-diam dipakai.
        if (!mcpKey && kunciLama !== key && root.mcp) {
            delete root.mcp[C.MCP];
            delete root.mcp["bangunweb-hosting"];
        }
        langkah.Set("simpan");
        await config.save(Process, App, path, root);
        if (!(await config.saved(Process, App, path, key))) throw new Error("Login belum tersimpan di komputer ini. Tutup antivirus sebentar atau coba lagi.");
        if (kunciLama !== key) lupakanAkun();
        if (mcpKey) mcpKeyBaru = mcpKey;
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
            const pesan = e && e.message ? e.message : String(e);
            // Pengguna menolak / kode basi itu wajar; sisanya galat yang perlu kami ketahui.
            if (!/ditolak di browser|kedaluwarsa/.test(pesan)) void galat.lapor(Http, App, "desktop-login", pesan);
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
            lupakanAkun();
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
                        akun: openAkun,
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
        task.spawn(async () => {
            // Selalu data segar: hosting yang baru lunas harus terhitung (jangan sampai terbeli dua kali).
            await refreshAkun();
            const d = akunData.Get();
            if (d && d.situsMuat && !(d.situs || []).length) return bukaHosting();
            fillComposer(terbit.PROMPT);
        });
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
    ctx.AddCommand({ id: "hosting", title: "BangunWeb: Pilih / beli hosting", keywords: "hosting beli paket website online bwsites", run: () => void bukaHosting() });
    ctx.AddCommand({ id: "akun-saya", title: "BangunWeb: Akun saya (saldo, tagihan, website, domain, VPS)", keywords: "akun tagihan bayar saldo website hosting domain vps perpanjang", featured: true, run: () => openAkun() });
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
            else if (uji === "pilih-hosting") {
                Dialog.Close();
                mcpKey = "uji";
                host.plans = [
                    { slug: "hosting-web", name: "Hosting Web", description: "Website statis & PHP", price_monthly: 9900, prices: { "1m": 9900, "3m": 26700, "6m": 50500, "12m": 99000 }, features: ["Disk 2 GB SSD", "HTML, PHP 8.3, database MySQL", "SSL gratis + CDN Cloudflare"] },
                    { slug: "hosting-pro", name: "Hosting Pro", description: "Website + aplikasi Node.js 24 jam", price_monthly: 29000, prices: { "1m": 29000, "3m": 78300, "6m": 147900, "12m": 290000 }, features: ["Disk 5 GB SSD", "Semua fitur Hosting Web", "1 aplikasi Node.js/Python 24 jam"] },
                ];
                Dialog.Open("pilih-hosting");
                changed.Fire();
            } else if (uji === "buka-akun") {
                Dialog.Close();
                task.delay(15, openAkun);
            } else if (uji === "akun-saya" || uji === "tagihan") {
                Dialog.Close();
                mcpKey = "uji";
                tagihan.Set([{ token: "uji1", label: "Hosting · Pro (1 bulan)", amount: 49000, url: C.SITE, created: Date.now() - 60000 }]);
                akunData.Set({
                    name: "Demo Tutorial",
                    email: "demo@bangunweb.com",
                    saldo: 125000,
                    token: 42380165,
                    situs: [{ id: 21, name: "tokokue", url: "https://tokokue.bwsites.com", status: "active", plan: "hosting-pro", expires_at: new Date(System.Now() + 5 * 86400000).toISOString() }],
                    domain: [{ domain: "tokokue.id", status: "active", expires_at: "2027-12-18" }],
                    vps: [],
                });
                changed.Fire();
                if (uji === "akun-saya") Dialog.Open("akun");
            } else if (uji === "akun") {
                Dialog.Close();
                akun.Set({ status: "masuk", email: "demo@bangunweb.com", saldo: 4200, mcp: false });
            }
        });
    }
    task.spawn(async () => {
        // Login sebelumnya terputus di tengah jalan (plugin berhenti / aplikasi ditutup paksa).
        const sisa = langkah.Get();
        if (sisa) {
            langkah.Set("");
            await galat.lapor(Http, App, "desktop-login-putus", `Login berhenti di langkah: ${sisa}`);
        }
    });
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
    task.spawn(async () => {
        for (;;) {
            await task.wait(15);
            await refreshBills();
        }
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
