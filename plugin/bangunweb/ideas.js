// Ide Proyek di layar sesi baru: ide harian hasil riset AI BangunWeb + proyek contoh.
// Satu sumber dengan APK Android: https://bangunweb.com/api/bangunwebai/ide (field `platform` menyaring).
// Klik ide = isi kotak tulis (Composer.SetText) — tidak langsung dikirim, pengguna masih bisa mengubah.

const ui = require("@opencode/ui");
const cta = require("./tombol");

const H_SMALL = Object.freeze({ size: 11, weight: "semibold", tracking: 0.6, color: "text-interactive" });

function isDesktop(platform) {
    return !Array.isArray(platform) || platform.includes("desktop");
}

/** Ganti {perangkat} dst. sesuai peta `pengganti.desktop` dari API. */
function fillText(feed, text) {
    const map = (feed && feed.pengganti && feed.pengganti.desktop) || { perangkat: "komputer ini" };
    return String(text || "").replace(/\{(\w+)\}/g, (all, key) => (map[key] != null ? map[key] : all));
}

/** Grup yang ditampilkan: riwayat ide harian dulu, lalu grup contoh yang cocok untuk desktop. */
function groups(feed) {
    if (!feed) return [];
    const out = [];
    const daily = feed.harian;
    const past = (feed.riwayat || []).filter((d) => !daily || d.id !== daily.id).slice(0, 12);
    if (past.length) out.push({ nama: "Ide harian sebelumnya", ide: past });
    for (const g of feed.grup || []) {
        if (!isDesktop(g.platform)) continue;
        const ide = (g.ide || []).filter((i) => isDesktop(i.platform));
        if (ide.length) out.push({ nama: g.nama, catatan: g.catatan, ide });
    }
    return out;
}

/**
 * @param {object} s  { feed, tab, seen, onTab(i), onPick(text, id?) }
 */
function render(s) {
    const feed = s.feed;
    if (!feed) return null;
    const list = groups(feed);
    const tab = Math.min(s.tab, Math.max(0, list.length - 1));
    const current = list[tab];
    const daily = feed.harian;
    const kids = [];

    if (daily && daily.judul) {
        const fresh = s.seen !== daily.id;
        kids.push(
            ui.row({ key: "harian", w: "full", pad: 16, gap: 16, radius: 12, align: "center", fill: "accent-subtle", border: "border-weak" }, [
                ui.col({ grow: 1, shrink: true, gap: 4 }, [
                    ui.row({ gap: 8, align: "center" }, [
                        ui.text(daily.tren ? `IDE HARI INI · ${String(daily.tren).toUpperCase()}` : "IDE HARI INI", H_SMALL),
                        fresh ? ui.badge({ text: "Baru" }) : null,
                    ]),
                    ui.text(daily.judul, { size: 16, weight: "semibold", color: "text-strong" }),
                    daily.ringkas ? ui.text(fillText(feed, daily.ringkas), { size: 13, color: "text-weak", maxLines: 3 }) : null,
                ]),
                cta("coba-buat", "Coba buat", () => s.onPick(fillText(feed, daily.prompt), daily.id)),
            ])
        );
    }

    if (list.length) {
        kids.push(ui.text("Mau buat apa?", { size: 13, weight: "semibold", color: "text-base", mt: 4 }));
        kids.push(
            ui.row(
                { gap: 6, wrap: true },
                list.map((g, i) =>
                    ui.box(
                        {
                            key: `tab-${i}`,
                            px: 11,
                            py: 4,
                            radius: 99,
                            fill: i === tab ? "accent" : undefined,
                            border: i === tab ? undefined : "border-base",
                            hover: i === tab ? "accent-hover" : "surface-hover",
                            cursor: "pointer",
                            role: "tab",
                            label: g.nama,
                            onPress: () => s.onTab(i),
                        },
                        [ui.text(g.nama, { size: 12.5, color: i === tab ? "text-on-accent" : "text-base", noWrap: true })]
                    )
                )
            )
        );
    }

    if (current) {
        kids.push(
            ui.box(
                { w: "full", cols: 2, gap: 6 },
                current.ide.slice(0, 6).map((idea, i) =>
                    ui.col(
                        {
                            key: `ide-${tab}-${i}`,
                            px: 12,
                            py: 9,
                            gap: 2,
                            radius: 10,
                            border: "border-weak",
                            hover: "surface-hover",
                            cursor: "pointer",
                            role: "button",
                            label: idea.judul,
                            help: fillText(feed, idea.prompt).slice(0, 400),
                            onPress: () => s.onPick(fillText(feed, idea.prompt)),
                        },
                        [
                            ui.text(idea.judul, { size: 13, weight: "semibold", color: "text-strong", truncate: true }),
                            ui.text(fillText(feed, idea.ringkas || idea.prompt), { size: 12, color: "text-weak", maxLines: 2 }),
                        ]
                    )
                )
            )
        );
        if (current.catatan) kids.push(ui.text(fillText(feed, current.catatan), { size: 12, color: "text-weaker" }));
    }

    return ui.col({ key: "bw-ideas", w: "full", gap: 12, mt: 18 }, kids);
}

module.exports = { render, fillText };
