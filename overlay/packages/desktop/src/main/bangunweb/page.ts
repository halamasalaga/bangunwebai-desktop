// Halaman jendela "Masuk ke BangunWeb". Tanpa skrip/berkas luar; tombol memanggil bwai-act://… (lihat index.ts).
const LOGO = `<svg viewBox="0 0 48 48" width="56" height="56" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="48" height="48" rx="13" fill="#4F46E5"/><rect x="12" y="24" width="11" height="11" rx="2.5" fill="#fff"/><rect x="25" y="24" width="11" height="11" rx="2.5" fill="#fff"/><rect x="12" y="11" width="11" height="11" rx="2.5" fill="#fff"/><rect x="26.5" y="9.5" width="11" height="11" rx="2.5" fill="#C7D2FE" transform="rotate(12 32 15)"/></svg>`

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)

export function loginPage(reason: string) {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">
<title>Masuk ke BangunWeb</title><style>
*{box-sizing:border-box;margin:0}
body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#17152f;color:#fff;height:100vh;display:flex;flex-direction:column;padding:36px 32px 24px;-webkit-user-select:none;user-select:none}
h1{font-size:27px;font-weight:800;letter-spacing:-.03em;line-height:1.15;margin:22px 0 10px}
p{color:#c9c8e6}.muted{color:#a9a8c9;font-size:13px}
.btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:50px;border-radius:10px;border:0;background:#4f46e5;color:#fff;font:700 16px system-ui,sans-serif;cursor:pointer;text-decoration:none;margin-top:14px}
.btn:hover{background:#4338ca}.btn.ghost{background:transparent;border:1px solid #3b3870;color:#d5d4ee;font-weight:600}.btn.ghost:hover{background:#221f45}
.code{font:800 38px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;text-align:center;background:#0f0d24;border:1px solid #2c2956;border-radius:12px;padding:18px 0;margin:18px 0 6px;-webkit-user-select:all;user-select:all}
.warn{background:#3a1f2b;border:1px solid #6b2a3f;color:#ffd0dc;border-radius:10px;padding:10px 12px;font-size:14px;margin-top:16px}
input{width:100%;min-height:46px;border-radius:10px;border:1px solid #3b3870;background:#0f0d24;color:#fff;padding:0 12px;font:14px ui-monospace,Menlo,Consolas,monospace;margin-top:12px}
.grow{flex:1}.spin{width:28px;height:28px;border:3px solid #3b3870;border-top-color:#a5b4fc;border-radius:50%;animation:r 1s linear infinite;margin:26px auto 12px}
@keyframes r{to{transform:rotate(360deg)}}
details{margin-top:14px;color:#a9a8c9;font-size:13px}summary{cursor:pointer}
</style></head><body>${LOGO}<div id="v" class="grow"></div>
<p class="muted">BangunWebAi memakai OpenCode dengan AI BangunWeb. Kunci disimpan di komputer ini saja.</p>
<script>
const reason=${JSON.stringify(esc(reason))};
const go=(u)=>{location.href=u};
const intro=()=>\`<h1>Masuk ke BangunWeb</h1><p>Sambungkan akun BangunWeb supaya AI langsung bisa dipakai. Saldo token sama dengan akun web Anda.</p>
\${reason?'<div class="warn">'+reason+'</div>':''}
<button class="btn" onclick="go('bwai-act://login')">Masuk lewat browser</button>
<details><summary>Punya kunci API (bwr_live_…)?</summary><input id="k" placeholder="bwr_live_..." spellcheck="false"><button class="btn ghost" onclick="go('bwai-act://key?v='+encodeURIComponent(document.getElementById('k').value))">Pakai kunci ini</button></details>
<button class="btn ghost" onclick="go('bwai-act://close')">Nanti saja</button>\`;
window.render=(s)=>{const v=document.getElementById('v');
 if(s.step==='starting'||s.step==='checking'){v.innerHTML='<h1>'+(s.step==='checking'?'Memeriksa akun…':'Menyiapkan…')+'</h1><div class="spin"></div>';return}
 if(s.step==='waiting'){v.innerHTML='<h1>Izinkan di browser</h1><p>Browser sudah dibuka. Pastikan kode di sana sama, lalu klik <b>Izinkan</b>.</p><div class="code">'+s.code+'</div><p class="muted" style="text-align:center">Menunggu persetujuan…</p><button class="btn ghost" id="o">Buka browser lagi</button><button class="btn ghost" onclick="go(\\'bwai-act://close\\')">Batal</button>';document.getElementById('o').onclick=()=>go('bwai-act://open?u='+encodeURIComponent(s.url));return}
 if(s.step==='done'){v.innerHTML='<h1>Tersambung'+(s.name?', '+String(s.name).replace(/[<>&]/g,''):'')+'</h1><p>AI BangunWeb siap dipakai. Pilih folder proyek lalu mulai mengobrol.</p>';return}
 if(s.step==='error'){v.innerHTML='<h1>Belum berhasil</h1><div class="warn">'+String(s.message).replace(/[<>&]/g,'')+'</div><button class="btn" onclick="go(\\'bwai-act://login\\')">Coba lagi</button><button class="btn ghost" onclick="go(\\'bwai-act://close\\')">Tutup</button>';return}
 v.innerHTML=intro()};
render({step:'intro'});
</script></body></html>`
}
