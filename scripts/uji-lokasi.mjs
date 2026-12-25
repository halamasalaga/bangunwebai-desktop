// Uji pemilihan lokasi config global. Pakai: node scripts/uji-lokasi.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert";
const mod = { exports: {} };
new Function("module", "exports", "require", readFileSync(new URL("../plugin/bangunweb/config.js", import.meta.url), "utf8"))(mod, mod.exports, () => ({ PROVIDER: "bangunweb" }));
const { pilihLokasi } = mod.exports;
const W = { Platform: "windows" }, L = { Platform: "linux" };
const G = "C:\\Users\\A\\.config\\opencode", d = (p) => ({ type: "document", path: p, info: {} }), f = (p) => ({ type: "directory", path: p }), tanpa = { type: "document", info: {} };
const cek = (nama, list, App, harap) => { assert.strictEqual(pilihLokasi(list, App), harap, nama); console.log("ok", nama); };
cek("berkas global ada", [d(G + "\\opencode.json"), f(G)], W, G + "\\opencode.json");
cek("belum ada berkas", [f(G)], W, G + "\\opencode.json");
cek("Console tersambung, ada berkas", [tanpa, d(G + "\\opencode.json"), f(G)], W, G + "\\opencode.json");
cek("Console tersambung, belum ada berkas", [tanpa, f(G)], W, G + "\\opencode.json");
cek("kebijakan sistem lebih dulu", [d("C:\\ProgramData\\opencode\\opencode.json"), tanpa, d(G + "\\opencode.jsonc"), f(G)], W, G + "\\opencode.jsonc");
cek("beda huruf & garis miring", [tanpa, d("c:/users/a/.config/opencode/opencode.json"), f(G + "\\")], W, "c:/users/a/.config/opencode/opencode.json");
cek("proyek sesudah global", [tanpa, f("/home/a/.config/opencode"), d("/p/opencode.json"), f("/p/.opencode")], L, "/home/a/.config/opencode/opencode.json");
cek("tanpa folder", [tanpa], L, null);
