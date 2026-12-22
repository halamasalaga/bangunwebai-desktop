// Laporan galat desktop ke bangunweb.com (kontrak bersama dengan APK: POST /api/bangunwebai/galat).
// Dibaca bwai-galat-pantau -> temuan di pusat kerja. Tanpa email, kunci, nama folder, atau isi obrolan.

const C = require("./const");
const api = require("./api");

const sudah = {};

/** Buang kunci dan jalur berkas (memuat nama pengguna Windows/Mac) dari pesan. */
function bersih(text) {
    return String(text || "")
        .replace(/bwr_live_[A-Za-z0-9_-]+/g, "bwr_live_***")
        .replace(/Bearer\s+\S+/gi, "Bearer ***")
        .replace(/[A-Za-z]:\\[^\r\n"']*/g, "<berkas>")
        .replace(/\/(?:home|Users|root)\/[^\s"']*/g, "<berkas>")
        .slice(0, 1500);
}

/** Kirim sekali per (jenis, pesan) selama aplikasi terbuka. Tidak pernah melempar galat. */
async function lapor(Http, App, jenis, pesan) {
    const p = bersih(pesan);
    const kunci = `${jenis}|${p}`;
    if (!p || sudah[kunci]) return;
    sudah[kunci] = true;
    try {
        await api.call(Http, App, `${C.SITE}/api/bangunwebai/galat`, { form: { jenis, pesan: p, versi: String(App.Version || ""), perangkat: api.clientName(App) }, timeout: 15 });
    } catch (_) {}
}

module.exports = { lapor, bersih };
