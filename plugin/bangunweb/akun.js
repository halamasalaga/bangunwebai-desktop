// "Akun saya" + tagihan BangunWeb di desktop (setara APK 1.0.8, 18 Des 2026).
// Data dari REST API v1 bangunweb.com dengan kunci MCP akun (config: mcp.bangunweb.headers.Authorization).
// Bayar: halaman bayar BangunWeb di browser; status dipantau di sini, lunas → agen otomatis melanjutkan.

const ui = require("@opencode/ui");
const C = require("./const");
const api = require("./api");
const cta = require("./tombol");

const FRESH_MS = 60 * 60 * 1000;

function ribuan(n) {
    return String(Math.max(0, Math.round(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function rupiah(n) {
    return `Rp${ribuan(n)}`;
}

function token(n) {
    const v = Number(n) || 0;
    if (v >= 1e9) return `${(v / 1e9).toFixed(1).replace(".", ",").replace(",0", "")} M token`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(".", ",").replace(",0", "")} jt token`;
    return `${ribuan(v)} token`;
}

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function tanggal(iso) {
    const t = Date.parse(iso || "");
    if (!t) return "";
    const d = new Date(t + 7 * 3600 * 1000); // WIB
    return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function sisaHari(iso) {
    const t = Date.parse(iso || "");
    return t ? Math.floor((t - Date.now()) / 86400000) : 9999;
}

/** Klien REST API v1 akun. s = { Http, App, key() } */
function klien(s) {
    const go = (method, path, form, headers) => api.call(s.Http, s.App, `${C.SITE}/api/v1/${path}`, { key: s.key(), method, form, headers, timeout: 25 });
    return {
        get: (path) => go("GET", path),
        // idem: Idempotency-Key untuk POST berbayar (dicoba ulang sesudah koneksi putus = pesanan yang sama).
        post: (path, form, idem) => go("POST", path, form || {}, idem ? { "Idempotency-Key": idem } : undefined),
    };
}

function bill(o) {
    return { token: o.order_id, label: o.label || "Pembayaran BangunWeb", amount: Number(o.amount) || 0, url: o.pay_url, created: Date.parse(o.created_at || "") || Date.now() };
}

function segar(list, hidden) {
    const now = Date.now();
    return (list || []).filter((b) => hidden.indexOf(b.token) < 0 && now - b.created < FRESH_MS);
}

function continuePrompt(b) {
    return `Pembayaran ${b.label} (order ${b.token}) sudah LUNAS. Lanjutkan pekerjaan sebelumnya: cek status pesanan dengan alat MCP BangunWeb, lalu teruskan sampai selesai dan beri saya hasilnya.`;
}

const STATUS = { active: "Online", pending: "Menunggu bayar", provisioning: "Sedang disiapkan", suspended: "Nonaktif", expired: "Nonaktif", running: "Menyala", stopped: "Mati" };

function seksi(text) {
    return ui.text(text, { size: 14, weight: "semibold", color: "text-strong", mt: 8 });
}

function kartu(key, kids) {
    return ui.col({ key, w: "full", px: 14, py: 12, gap: 6, radius: 10, border: "border-weak", fill: "surface-1" }, kids);
}

function tombol(key, text, onPress, variant) {
    return ui.button({ key, text, size: "small", variant: variant || "outline", onPress });
}

/**
 * Isi dialog "Akun saya".
 * d = { data, bills, loading, error }, a = aksi { refresh, pay, cancel, topup, renewSite, renewVps, open, askAi, web }
 */
function render(d, a) {
    const data = d.data;
    const rows = [];
    rows.push(
        ui.row({ w: "full", align: "center", gap: 8 }, [
            ui.text("Akun saya", { size: 20, weight: "bold", color: "text-strong", grow: 1 }),
            d.loading ? ui.loader({}) : null,
            ui.button({ text: "Muat ulang", size: "small", variant: "ghost", onPress: a.refresh }),
        ])
    );
    if (!d.ready) {
        rows.push(ui.text("Masuk ulang sekali (perintah 'BangunWeb: Masuk / ganti akun') agar akun bisa dikelola dari aplikasi.", { color: "text-weak" }));
        return ui.col({ w: "full", pad: 24, gap: 12 }, rows);
    }
    rows.push(
        ui.row({ w: "full", pad: 16, gap: 32, radius: 12, fill: "accent-subtle", border: "border-weak" }, [
            ui.col({ gap: 2 }, [ui.text("Saldo dompet", { size: 12, color: "text-weak" }), ui.text(data ? rupiah(data.saldo) : "…", { size: 22, weight: "bold", color: "text-strong" })]),
            ui.col({ gap: 2 }, [ui.text("Token AI", { size: 12, color: "text-weak" }), ui.text(data ? token(data.token) : "…", { size: 22, weight: "bold", color: "text-strong" })]),
            ui.col({ grow: 1, gap: 2 }, [ui.text(data ? data.name || data.email : "", { size: 13, color: "text-base", truncate: true }), ui.text("Saldo untuk hosting, domain, VPS. Token dipakai AI saat bekerja.", { size: 12, color: "text-weaker" })]),
        ])
    );

    rows.push(seksi("Tagihan menunggu"));
    if (!d.bills.length) rows.push(ui.text("Tidak ada tagihan yang menunggu.", { size: 13, color: "text-weak" }));
    d.bills.forEach((b, i) =>
        rows.push(
            kartu(`b-${i}`, [
                ui.text(b.label, { size: 14, weight: "semibold", color: "text-strong" }),
                ui.text(`${rupiah(b.amount)} · dibuat ${tanggal(new Date(b.created).toISOString())}`, { size: 12, color: "text-weak" }),
                ui.row({ gap: 8, align: "center" }, [cta(`bb-${i}`, "Bayar", () => a.pay(b), { size: "small" }), tombol(`bc-${i}`, "Batalkan", () => a.cancel(b))]),
            ])
        )
    );

    rows.push(seksi("Website saya"));
    const situs = (data && data.situs) || [];
    if (data && !situs.length) {
        rows.push(ui.text("Belum ada website online. Pilih hosting dulu (mulai Rp9.900/bulan); sesudah lunas AI langsung menerbitkan websitemu.", { w: "full", size: 13, color: "text-weak", wrap: true }));
        rows.push(ui.row({}, [cta("pertama", "Pilih hosting & terbitkan", () => a.askAi("hosting"))]));
    }
    situs.forEach((s, i) => {
        const hari = sisaHari(s.expires_at);
        rows.push(
            kartu(`s-${i}`, [
                ui.text(s.name, { size: 14, weight: "semibold", color: "text-strong" }),
                ui.text(String(s.url || "").replace("https://", ""), { size: 13, color: "text-interactive" }),
                ui.text(`${STATUS[s.status] || s.status} · paket ${String(s.plan || "").replace("hosting-", "")}${s.expires_at ? ` · aktif s/d ${tanggal(s.expires_at)}` : ""}`, {
                    size: 12,
                    color: hari <= 7 ? "status-danger" : "text-weak",
                }),
                hari <= 7 ? ui.text(hari < 0 ? "Masa aktif sudah lewat: perpanjang agar website online lagi." : "Segera habis: perpanjang agar website tidak mati.", { size: 12, color: "status-danger" }) : null,
                ui.row({ gap: 8, wrap: true }, [
                    cta(`so-${i}`, "Buka", () => a.open(s.url), { size: "small" }),
                    tombol(`sr-${i}`, "Perpanjang", () => a.renewSite(s)),
                    tombol(`sa-${i}`, "Ubah lewat AI", () => a.askAi("ubah", s), "ghost"),
                ]),
            ])
        );
    });

    if (situs.length) rows.push(ui.row({}, [tombol("tambah-host", "Tambah hosting untuk website lain", () => a.askAi("hosting"), "ghost")]));
    const dom = (data && data.domain) || [];
    if (dom.length) {
        rows.push(seksi("Domain saya"));
        dom.forEach((x, i) => rows.push(kartu(`d-${i}`, [ui.text(x.domain, { size: 14, weight: "semibold", color: "text-strong" }), ui.text(`${x.status}${x.expires_at ? ` · aktif s/d ${x.expires_at}` : ""}`, { size: 12, color: "text-weak" })])));
    }
    rows.push(ui.row({}, [tombol("domain", "Cari & pasang domain sendiri", () => a.askAi("domain"), "ghost")]));

    const vps = (data && data.vps) || [];
    if (vps.length) {
        rows.push(seksi("VPS saya"));
        vps.forEach((v, i) =>
            rows.push(
                kartu(`v-${i}`, [
                    ui.text(v.name, { size: 14, weight: "semibold", color: "text-strong" }),
                    ui.text(`${STATUS[v.status] || v.status} · ${v.ip || ""}${v.expires_at ? ` · aktif s/d ${tanggal(v.expires_at)}` : ""}`, { size: 12, color: "text-weak" }),
                    ui.row({ gap: 8 }, [v.panel_url ? tombol(`vk-${i}`, "Kelola", () => a.open(v.panel_url)) : null, tombol(`vr-${i}`, "Perpanjang", () => a.renewVps(v))]),
                ])
            )
        );
    }

    rows.push(seksi("Isi saldo dompet"));
    rows.push(ui.row({ gap: 8, wrap: true }, [50000, 100000, 250000, 500000].map((n) => tombol(`t-${n}`, rupiah(n), () => a.topup(n)))));
    rows.push(ui.text("Saldo dipakai AI untuk membeli hosting, domain, atau token hanya setelah kamu setuju di chat.", { size: 12, color: "text-weaker" }));
    if (d.error) rows.push(ui.text(d.error, { size: 13, color: "status-danger" }));
    rows.push(ui.row({}, [ui.button({ text: "Kelola lengkap di bangunweb.com", size: "small", variant: "ghost-muted", onPress: a.web })]));
    return ui.col({ w: "full", h: "full", scrollY: true, pad: 24, gap: 10 }, rows);
}

module.exports = { klien, bill, segar, continuePrompt, render, rupiah, FRESH_MS };

/** Isi dialog "Pilih hosting". h = { plans, pilih, bulan, busy, error }, a = { pilih(slug), bulan(m), bayar(), tutup() }, editor = nama */
function renderHosting(h, a, editor) {
    const plans = h.plans || [];
    const p = plans.find((x) => x.slug === h.pilih) || plans[0];
    const rows = [
        ui.text("Pilih hosting", { size: 20, weight: "bold", color: "text-strong" }),
        ui.text("Websitemu perlu hosting agar bisa dibuka siapa saja. Pilih paket dan bayar; sesudah lunas AI langsung menerbitkannya.", { w: "full", size: 13, color: "text-weak", wrap: true }),
        ui.text("Nama alamat website", { size: 13, weight: "semibold", color: "text-base", mt: 4 }),
        ui.row({ w: "full", gap: 8, align: "center" }, [ui.field({ editor, placeholder: "tokokue", grow: 1 }), ui.text(".bwsites.com", { size: 14, color: "text-weak" })]),
        ui.text("Huruf kecil, angka, atau tanda minus (3-30). Domain sendiri bisa dipasang nanti.", { size: 12, color: "text-weaker" }),
    ];
    if (!plans.length) rows.push(ui.row({ w: "full", py: 16, center: true }, [ui.loader({})]));
    plans.forEach((x, i) => {
        const on = p && x.slug === p.slug;
        rows.push(
            ui.col(
                {
                    key: `p-${i}`,
                    w: "full",
                    px: 14,
                    py: 12,
                    gap: 4,
                    radius: 10,
                    border: on ? "accent" : "border-weak",
                    borderWidth: on ? 2 : 1,
                    fill: on ? "accent-subtle" : "surface-1",
                    hover: "surface-hover",
                    cursor: "pointer",
                    role: "radio",
                    label: x.name,
                    onPress: () => a.pilih(x.slug),
                },
                [
                    ui.row({ w: "full", align: "center" }, [ui.text(x.name, { size: 15, weight: "semibold", color: "text-strong", grow: 1 }), ui.text(`${rupiah(x.prices["1m"] || x.price_monthly)}/bln`, { size: 15, weight: "bold", color: "text-interactive" })]),
                    ui.text(x.description || "", { size: 12, color: "text-weak" }),
                    ...(x.features || []).slice(0, 3).map((f, j) => ui.text(`• ${f}`, { key: `f-${i}-${j}`, size: 12, color: "text-base" })),
                ]
            )
        );
    });
    if (p) {
        rows.push(ui.text("Lama langganan", { size: 13, weight: "semibold", color: "text-base", mt: 4 }));
        rows.push(
            ui.row(
                { gap: 8, wrap: true },
                [1, 3, 6, 12].map((m) =>
                    h.bulan === m
                        ? cta(`m-${m}`, `${m} bulan · ${rupiah(p.prices[`${m}m`] || p.price_monthly * m)}`, () => a.bulan(m), { size: "small" })
                        : ui.button({ key: `m-${m}`, text: `${m} bulan · ${rupiah(p.prices[`${m}m`] || p.price_monthly * m)}`, size: "small", variant: "outline", onPress: () => a.bulan(m) })
                )
            )
        );
    }
    if (h.error) rows.push(ui.text(h.error, { size: 13, color: "status-danger" }));
    rows.push(
        ui.row({ w: "full", gap: 8, justify: "end", mt: 6 }, [
            ui.button({ text: "Batal", variant: "ghost", onPress: a.tutup }),
            h.busy ? ui.loader({}) : cta("bayar-hosting", p ? `Bayar ${rupiah(p.prices[`${h.bulan}m`] || p.price_monthly * h.bulan)}` : "Memuat…", a.bayar, { disabled: !p }),
        ])
    );
    return ui.col({ w: "full", h: "full", scrollY: true, pad: 24, gap: 10 }, rows);
}

module.exports.renderHosting = renderHosting;
