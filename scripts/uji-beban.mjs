// Uji beban plugin di mesin JS ASLI aplikasi (PsychoScript). Mesin menghentikan seluruh plugin bila satu potong kerja
// memakai CPU > 250 ms; Node terlalu cepat untuk menangkapnya (bug login Windows, Des 2026).
// Pakai: node scripts/uji-beban.mjs <path contoh "run" psychoscript>   (cargo build --release --example run)
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const run = process.argv[2];
const BATAS_MS = 40; // laptop lambat bisa 4-5x lebih pelan dari server build
const dir = new URL("../plugin/bangunweb/", import.meta.url);
const src = ["const", "config"].map((f) => `mod[${JSON.stringify("./" + f)}]=(()=>{const module={exports:{}};const require=(n)=>mod[n];${readFileSync(new URL(f + ".js", dir), "utf8")}\nreturn module.exports})();`).join("\n");
const uji = `const mod={};${src}
const config=mod["./config"];const models={};
for(let i=0;i<1000;i++)models["model-uji-"+i]={name:"BangunWeb Uji — "+i,limit:{context:128000,output:16384}};
const ukur=(f)=>{const a=Date.now();const r=f();return [Date.now()-a,r]};
const [a,root]=ukur(()=>config.apply({catatan:"Tokó — 😀"},"bwr_live_uji",models,"kunci"));
const [b,text]=ukur(()=>JSON.stringify(root,null,2));
const [c,ascii]=ukur(()=>config.asciiJson(text));
const [d,balik]=ukur(()=>JSON.parse(ascii));
JSON.stringify({apply:a,stringify:b,ascii:c,parse:d,byte:text.length,utuh:JSON.stringify(balik)===JSON.stringify(root),ascii_murni:/^[\\x00-\\x7e]*$/.test(ascii)})`;
writeFileSync("/tmp/uji-beban.js", uji);
const out = execFileSync(run, ["/tmp/uji-beban.js"], { encoding: "utf8" });
const h = JSON.parse(JSON.parse(out.slice(out.indexOf("ok: ") + 4).trim()));
console.log(h);
const lambat = ["apply", "stringify", "ascii", "parse"].filter((k) => h[k] > BATAS_MS);
if (lambat.length || !h.utuh || !h.ascii_murni) { console.error("GAGAL:", lambat.length ? `terlalu berat: ${lambat}` : "hasil JSON tidak utuh"); process.exit(1); }
console.log("LOLOS: 1.000 model, semua langkah <=", BATAS_MS, "ms");
