// BangunWebAi: menu Ide Proyek di layar sesi baru. Sumber: https://bangunweb.com/api/bangunwebai/ide
// (ide harian hasil riset AI BangunWeb + proyek contoh; sama dengan APK Android). Klik = isi kotak tulis.
import { createSignal, For, onMount, Show } from "solid-js"

type Idea = { judul: string; prompt: string; platform?: string[] }
type Daily = Idea & { id: string; tanggal: string; tren?: string; ringkas?: string; kategori?: string; sumber?: { judul: string; url: string }[] }
type Group = { nama: string; catatan?: string | null; platform?: string[]; ide: Idea[] }
type Feed = { harian?: Daily | null; riwayat?: Daily[]; grup?: Group[]; pengganti?: Record<string, Record<string, string>> }

const API = "https://bangunweb.com/api/bangunwebai/ide"
const CACHE = "bwai-ide-cache"
const SEEN = "bwai-ide-dilihat"
const desktop = (p?: string[]) => !p || p.includes("desktop")

type Composer = {
  onInput: (value: string, prompt?: any, cursor?: number) => void
  restoreFocus: () => void
}

const CSS = `
[data-bw-ideas]{margin-top:22px;display:flex;flex-direction:column;gap:12px;pointer-events:auto}
[data-bw-ideas] .bi-day{border:1px solid rgba(99,102,241,.35);border-radius:14px;padding:14px 16px;background:linear-gradient(135deg,rgba(79,70,229,.10),rgba(79,70,229,.02));display:flex;gap:14px;align-items:flex-start}
[data-bw-ideas] .bi-tag{font:700 11px/1.3 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#6366f1;display:flex;gap:8px;align-items:center}
[data-bw-ideas] .bi-new{background:#4f46e5;color:#fff;border-radius:99px;padding:1px 7px;letter-spacing:0;text-transform:none;font-size:10.5px}
[data-bw-ideas] .bi-title{font-weight:700;font-size:16px;margin:3px 0 3px}
[data-bw-ideas] .bi-sum{opacity:.72;font-size:13px;line-height:1.45}
[data-bw-ideas] .bi-src{font-size:11.5px;opacity:.6;margin-top:6px}
[data-bw-ideas] .bi-src a{color:inherit;text-decoration:underline}
[data-bw-ideas] .bi-go{flex-shrink:0;border:0;border-radius:9px;background:#4f46e5;color:#fff;font:600 13px system-ui,sans-serif;padding:9px 14px;cursor:pointer;align-self:center}
[data-bw-ideas] .bi-go:hover{background:#4338ca}
[data-bw-ideas] .bi-h{font-weight:650;font-size:13.5px;opacity:.85}
[data-bw-ideas] .bi-chips{display:flex;gap:6px;flex-wrap:wrap}
[data-bw-ideas] .bi-chip{border:1px solid rgba(127,127,160,.35);background:transparent;color:inherit;border-radius:99px;padding:4px 11px;font-size:12.5px;cursor:pointer}
[data-bw-ideas] .bi-chip[data-on]{background:#4f46e5;border-color:#4f46e5;color:#fff}
[data-bw-ideas] .bi-list{display:grid;gap:6px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}
[data-bw-ideas] .bi-item{text-align:left;border:1px solid rgba(127,127,160,.28);background:transparent;color:inherit;border-radius:10px;padding:9px 12px;cursor:pointer}
[data-bw-ideas] .bi-item:hover{border-color:#6366f1;background:rgba(99,102,241,.06)}
[data-bw-ideas] .bi-item b{display:block;font-size:13px;font-weight:650}
[data-bw-ideas] .bi-item span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12px;opacity:.65;line-height:1.4;margin-top:2px}
[data-bw-ideas] .bi-note{font-size:12px;opacity:.6}
`

export function BwIdeas(props: { composer: Composer }) {
  if (!document.querySelector("style[data-bangunweb=ideas]")) {
    const el = document.createElement("style")
    el.dataset.bangunweb = "ideas"
    el.textContent = CSS
    document.head.appendChild(el)
  }
  const cached = (() => {
    try {
      return JSON.parse(localStorage.getItem(CACHE) ?? "null") as Feed | null
    } catch {
      return null
    }
  })()
  const [feed, setFeed] = createSignal<Feed | null>(cached)
  const [tab, setTab] = createSignal(0)
  const [seen, setSeen] = createSignal(localStorage.getItem(SEEN) ?? "")

  onMount(() => {
    fetch(`${API}?k=desktop`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Feed | null) => {
        if (!d) return
        setFeed(d)
        localStorage.setItem(CACHE, JSON.stringify(d))
      })
      .catch(() => {})
  })

  const fill = (text: string) => {
    const map = feed()?.pengganti?.desktop ?? { perangkat: "komputer ini", lokasi_kunci: "config OpenCode di komputer ini" }
    const value = text.replace(/\{(\w+)\}/g, (all, key) => map[key] ?? all)
    props.composer.onInput(value, [{ type: "text", content: value, start: 0, end: value.length }], value.length)
    props.composer.restoreFocus()
  }
  const daily = () => feed()?.harian ?? undefined
  const groups = () => {
    const list: Group[] = []
    const past = (feed()?.riwayat ?? []).filter((d) => d.id !== daily()?.id).slice(0, 12)
    if (past.length) list.push({ nama: "Ide harian sebelumnya", ide: past })
    for (const g of feed()?.grup ?? []) if (desktop(g.platform)) list.push({ ...g, ide: g.ide.filter((i) => desktop(i.platform)) })
    return list
  }
  const current = () => groups()[Math.min(tab(), groups().length - 1)]
  const map = () => feed()?.pengganti?.desktop ?? {}
  const show = (t?: string | null) => (t ?? "").replace(/\{(\w+)\}/g, (all, key) => map()[key] ?? all)

  return (
    <Show when={feed()}>
      <div data-bw-ideas>
        <Show when={daily()}>
          {(d) => (
            <div class="bi-day">
              <div style={{ flex: 1, "min-width": 0 }}>
                <div class="bi-tag">
                  Ide hari ini{d().tren ? ` · ${d().tren}` : ""}
                  <Show when={seen() !== d().id}>
                    <span class="bi-new">Baru</span>
                  </Show>
                </div>
                <div class="bi-title">{d().judul}</div>
                <div class="bi-sum">{d().ringkas}</div>
                <Show when={d().sumber?.length}>
                  <div class="bi-src">
                    Sumber:{" "}
                    <For each={d().sumber}>
                      {(s, i) => (
                        <>
                          {i() ? ", " : ""}
                          <a href={s.url} target="_blank" rel="noopener">
                            {s.judul.length > 40 ? s.judul.slice(0, 40) + "…" : s.judul}
                          </a>
                        </>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
              <button
                class="bi-go"
                type="button"
                onClick={() => {
                  localStorage.setItem(SEEN, d().id)
                  setSeen(d().id)
                  fill(d().prompt)
                }}
              >
                Coba buat
              </button>
            </div>
          )}
        </Show>
        <div class="bi-h">Mau buat apa?</div>
        <div class="bi-chips">
          <For each={groups()}>
            {(g, i) => (
              <button class="bi-chip" type="button" data-on={i() === tab() || undefined} onClick={() => setTab(i())}>
                {g.nama}
              </button>
            )}
          </For>
        </div>
        <Show when={current()}>
          {(g) => (
            <>
              <div class="bi-list">
                <For each={g().ide}>
                  {(idea) => (
                    <button class="bi-item" type="button" title={show(idea.prompt)} onClick={() => fill(idea.prompt)}>
                      <b>{idea.judul}</b>
                      <span>{show((idea as Daily).ringkas || idea.prompt)}</span>
                    </button>
                  )}
                </For>
              </div>
              <Show when={g().catatan}>
                <div class="bi-note">{show(g().catatan)}</div>
              </Show>
            </>
          )}
        </Show>
      </div>
    </Show>
  )
}
