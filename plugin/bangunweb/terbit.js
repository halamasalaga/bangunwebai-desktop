// "Terbitkan": satu klik meminta agen menerbitkan proyek yang sedang dibuka ke Hosting BangunWeb lewat
// MCP akun (alat bangunweb_hosting_*). Teks diisikan ke kotak tulis; pengguna tinggal menekan Enter.
// Aturan detail (pilih situs, bayar lewat tautan, uji alamat) ada di bangunweb.com/bangunweb-agent.md.

const PROMPT =
    "Terbitkan proyek di folder ini ke Hosting BangunWeb sekarang, pakai alat MCP bangunweb. " +
    "Cek dulu situs hosting yang sudah saya punya; kalau belum ada, tunjukkan pilihan paket dan harganya lalu tunggu pilihan saya " +
    "(bayar lewat tautan, jangan pakai saldo tanpa izin). Build dulu bila perlu, unggah hasilnya, " +
    "pastikan alamatnya bisa dibuka, lalu beri saya link websitenya.";

const DOMAIN =
    "Bantu saya memasang domain sendiri untuk website ini lewat alat MCP bangunweb: " +
    "cek ketersediaan dan harga nama yang saya mau, tunggu persetujuan saya, lalu pasang ke situs hosting saya.";

const AKUN =
    "Tampilkan ringkasan akun BangunWeb saya lewat alat MCP bangunweb: saldo dompet, saldo token AI, situs hosting, domain, " +
    "dan VPS beserta masa aktifnya. Beri tahu yang akan segera habis.";

module.exports = { PROMPT, DOMAIN, AKUN };
