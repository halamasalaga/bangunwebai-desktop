// BangunWebAi: pengganti logo kata "opencode" di layar sesi baru + baris akun (saldo, isi saldo, ganti akun).
// Data akun dikirim proses utama (main/bangunweb) ke localStorage "bwai-akun"; aksi lewat fetch /__bwai/<aksi>.
import { createSignal, onCleanup, onMount, Show } from "solid-js"

type Account = { status: "masuk" | "keluar" | "ditolak"; email?: string; saldo?: number }

const act = (name: string) => void fetch(`https://bangunweb.com/__bwai/${name}`).catch(() => {})

function read(): Account | null {
  try {
    return JSON.parse(localStorage.getItem("bwai-akun") ?? "null")
  } catch {
    return null
  }
}

const LINK = "background:none;border:0;padding:0;color:#4f46e5;font:inherit;font-weight:600;cursor:pointer"

export function BwBrand(props: { ref: (element: HTMLDivElement) => void }) {
  const [account, setAccount] = createSignal<Account | null>(read())
  onMount(() => {
    const on = () => setAccount(read())
    window.addEventListener("bwai-akun", on)
    onCleanup(() => window.removeEventListener("bwai-akun", on))
    act("segarkan")
  })
  const low = () => (account()?.saldo ?? 0) < 10_000
  return (
    <div
      ref={props.ref}
      data-component="new-session-wordmark"
      class="pointer-events-none mx-auto flex w-full max-w-[720px] flex-col items-center gap-3 select-none"
    >
      <svg viewBox="0 0 48 48" width="64" height="64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="48" height="48" rx="13" fill="#4F46E5" />
        <rect x="12" y="24" width="11" height="11" rx="2.5" fill="#fff" />
        <rect x="25" y="24" width="11" height="11" rx="2.5" fill="#fff" />
        <rect x="12" y="11" width="11" height="11" rx="2.5" fill="#fff" />
        <rect x="26.5" y="9.5" width="11" height="11" rx="2.5" fill="#C7D2FE" transform="rotate(12 32 15)" />
      </svg>
      <div style={{ "font-size": "34px", "font-weight": 800, "letter-spacing": "-0.035em", "line-height": 1.1 }}>
        BangunWebAi
      </div>
      <div style={{ "font-size": "15px", opacity: 0.6 }}>Tulis idemu, AI BangunWeb yang mengerjakannya.</div>
      <Show when={account()}>
        {(a) => (
          <div
            style={{ "pointer-events": "auto", "font-size": "13px", display: "flex", gap: "10px", "flex-wrap": "wrap", "justify-content": "center", "align-items": "center" }}
          >
            <Show
              when={a().status === "masuk"}
              fallback={
                <>
                  <span style={{ opacity: 0.7 }}>
                    {a().status === "ditolak" ? "Kunci BangunWeb tidak berlaku lagi." : "Belum masuk ke akun BangunWeb."}
                  </span>
                  <button type="button" style={LINK} onClick={() => act("masuk")}>
                    Masuk
                  </button>
                </>
              }
            >
              <span style={{ opacity: 0.6 }}>{a().email}</span>
              <span style={{ opacity: 0.35 }}>·</span>
              <span style={{ color: low() ? "#dc2626" : undefined, "font-weight": 600 }}>
                Saldo {(a().saldo ?? 0).toLocaleString("id-ID")} token
              </span>
              <button type="button" style={LINK} onClick={() => act("isi-saldo")}>
                Isi saldo
              </button>
              <span style={{ opacity: 0.35 }}>·</span>
              <button type="button" style={LINK + ";color:inherit;opacity:.6;font-weight:500"} onClick={() => act("masuk")}>
                Ganti akun
              </button>
              <button type="button" style={LINK + ";color:inherit;opacity:.6;font-weight:500"} onClick={() => act("keluar")}>
                Keluar
              </button>
            </Show>
          </div>
        )}
      </Show>
    </div>
  )
}
