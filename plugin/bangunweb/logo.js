// Logo BangunWeb digambar dari kotak (sama dengan branding/logo.svg dan logo di layar sesi baru):
// persegi indigo 48 unit, tiga blok putih, satu blok biru muda. Tanpa berkas gambar.

const ui = require("@opencode/ui");

/** @param {number} size sisi logo dalam poin */
module.exports = function logo(size) {
    const k = size / 48;
    const block = (x, y, c) => ui.box({ pin: { left: x * k, top: y * k }, w: 11 * k, h: 11 * k, radius: 2.5 * k, fill: ui.hex(c) });
    return ui.box({ w: size, h: size, radius: 13 * k, fill: ui.hex("#4F46E5"), label: "BangunWeb", role: "img" }, [
        block(12, 24, "#FFFFFF"),
        block(25, 24, "#FFFFFF"),
        block(12, 11, "#FFFFFF"),
        block(26.5, 9.5, "#C7D2FE"),
    ]);
};
