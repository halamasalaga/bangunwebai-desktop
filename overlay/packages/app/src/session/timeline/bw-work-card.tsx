// BangunWebAi: kartu "sedang bekerja" di bawah giliran yang berjalan (padanan AgentWorkCard di APK Android).
// Logo BangunWeb beranimasi, judul langkah saat ini, nomor langkah, stopwatch, bilah progres, dan daftar
// langkah yang sudah/sedang dikerjakan (dari pemanggilan alat AI pada giliran ini).
import type { SessionMessageAssistant } from "@opencode/client/promise"
import bwLoading from "./bw-loading.png"
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"

type Assistant = SessionMessageAssistant
type Tool = Extract<Assistant["content"][number], { type: "tool" }>

const LABELS: Record<string, string> = {
  read: "Membaca file",
  write: "Menulis file",
  edit: "Mengubah file",
  patch: "Mengubah file",
  multiedit: "Mengubah file",
  shell: "Menjalankan perintah",
  bash: "Menjalankan perintah",
  execute: "Menjalankan perintah",
  grep: "Mencari di proyek",
  glob: "Mencari file",
  list: "Melihat isi folder",
  ls: "Melihat isi folder",
  todowrite: "Menyusun daftar tugas",
  todo: "Menyusun daftar tugas",
  webfetch: "Membuka halaman web",
  websearch: "Mencari di internet",
  subagent: "Menugaskan sub-agen",
  task: "Menugaskan sub-agen",
  skill: "Memakai keahlian",
  question: "Bertanya kepada Anda",
}

function toolLabel(name: string) {
  const key = name.toLowerCase().replace(/^.*[_.:/]/, "")
  return LABELS[key] ?? LABELS[name.toLowerCase()] ?? `Memakai alat ${name}`
}

type Step = { label: string; count: number; state: "done" | "running" | "error" }

function steps(messages: readonly Assistant[]): Step[] {
  const out: Step[] = []
  for (const message of messages)
    for (const part of message.content) {
      if (part.type !== "tool") continue
      const tool = part as Tool
      const status = tool.state.status as string
      const state: Step["state"] =
        status === "running" || status === "streaming" || status === "pending"
          ? "running"
          : status === "error"
            ? "error"
            : "done"
      const label = toolLabel(tool.name)
      const last = out.at(-1)
      if (last && last.label === label && last.state !== "error" && state !== "error") {
        last.count++
        if (state === "running") last.state = "running"
      } else out.push({ label, count: 1, state })
    }
  return out
}

function title(messages: readonly Assistant[], status: string | undefined) {
  if (status === "waitingApproval") return "Menunggu persetujuan Anda"
  if (status === "waitingAnswer") return "Menunggu jawaban Anda"
  if (status === "waitingShell") return "Menjalankan perintah"
  const last = messages.at(-1)
  const part = last?.content.at(-1)
  if (!part) return "Sedang berpikir"
  if (part.type === "tool") {
    const s = (part as Tool).state.status as string
    if (s === "running" || s === "streaming" || s === "pending") return toolLabel((part as Tool).name)
    return "Sedang berpikir"
  }
  if (part.type === "reasoning") return "Sedang berpikir"
  return last?.time.completed === undefined ? "Menulis jawaban" : "Sedang berpikir"
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

const CSS = `
[data-bw-card]{margin:14px 0 4px;border:1px solid rgba(99,102,241,.35);border-radius:14px;padding:14px 16px;
 background:linear-gradient(135deg,rgba(79,70,229,.10),rgba(79,70,229,.03));max-width:560px}
[data-bw-card] .bw-h{display:flex;align-items:center;gap:14px}
[data-bw-card] .bw-logo{width:44px;height:44px;flex-shrink:0;border-radius:12px;background-size:contain;background-repeat:no-repeat}
[data-bw-card] .bw-t{font-weight:650;font-size:15px;line-height:1.3}
[data-bw-card] .bw-s{opacity:.62;font-size:12.5px;margin-top:2px}
[data-bw-card] .bw-c{margin-left:auto;font:600 14px ui-monospace,Menlo,Consolas,monospace;color:#6366f1;font-variant-numeric:tabular-nums}
[data-bw-card] .bw-bar{position:relative;height:3px;border-radius:3px;background:rgba(99,102,241,.18);overflow:hidden;margin:12px 0 4px}
[data-bw-card] .bw-bar::after{content:"";position:absolute;inset:0;width:40%;border-radius:3px;
 background:linear-gradient(90deg,transparent,#6366f1,#a5b4fc);animation:bw-slide 1.6s ease-in-out infinite}
@keyframes bw-slide{from{transform:translateX(-100%)}to{transform:translateX(250%)}}
@media (prefers-reduced-motion:reduce){[data-bw-card] .bw-bar::after{animation:none;width:100%;opacity:.5}}
[data-bw-card] ul{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:5px}
[data-bw-card] li{display:flex;align-items:center;gap:8px;font-size:13px}
[data-bw-card] li[data-state=done]{color:#16a34a}
[data-bw-card] li[data-state=error]{color:#dc2626}
[data-bw-card] li[data-state=running]{opacity:.85}
[data-bw-card] li svg{width:15px;height:15px;flex-shrink:0}
[data-bw-card] li .bw-mini{width:15px;height:15px;flex-shrink:0;background-size:contain}
`

let styled = false
function ensureStyle() {
  if (styled || typeof document === "undefined") return
  styled = true
  const el = document.createElement("style")
  el.dataset.bangunweb = "work-card"
  el.textContent = CSS
  document.head.appendChild(el)
}

export function BwWorkCard(props: {
  active: () => boolean
  messages: () => readonly Assistant[]
  status: () => string | undefined
}) {
  ensureStyle()
  const [now, setNow] = createSignal(Date.now())
  const timer = setInterval(() => setNow(Date.now()), 1000)
  onCleanup(() => clearInterval(timer))
  const list = createMemo(() => steps(props.messages()).slice(-5))
  const started = () => props.messages()[0]?.time.created
  const steps_ = () => props.messages().reduce((n, m) => n + m.content.filter((p) => p.type === "tool").length, 0)
  // Kartu ini tumbuh di bawah giliran; bila pengguna sedang di dasar percakapan, ikut gulir agar tidak
  // tertutup kotak tulis. Bila ia sedang membaca ke atas, biarkan.
  let card: HTMLDivElement | undefined
  const scroller = (el: HTMLElement | undefined) => {
    for (let p = el?.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY
      if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p
    }
  }
  const follow = () => {
    const sc = scroller(card)
    if (sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 320) sc.scrollTop = sc.scrollHeight
  }
  createEffect(() => {
    if (!props.active()) return
    list()
    props.messages().length
    requestAnimationFrame(follow)
  })
  return (
    <Show when={props.active()}>
      <div data-bw-card role="status" aria-live="polite" ref={(el) => (card = el)}>
        <div class="bw-h">
          <span class="bw-logo" style={{ "background-image": `url(${bwLoading})` }} />
          <div style={{ "min-width": 0 }}>
            <div class="bw-t">{title(props.messages(), props.status())}</div>
            <div class="bw-s">Langkah {steps_() + 1}</div>
          </div>
          <Show when={started()}>{(at) => <span class="bw-c">{clock(now() - at())}</span>}</Show>
        </div>
        <div class="bw-bar" />
        <Show when={list().length}>
          <ul>
            <For each={list()}>
              {(step) => (
                <li data-state={step.state}>
                  <Show
                    when={step.state !== "running"}
                    fallback={<span class="bw-mini" style={{ "background-image": `url(${bwLoading})` }} />}
                  >
                    <Show
                      when={step.state === "done"}
                      fallback={
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                          <path d="M4 4l8 8M12 4l-8 8" />
                        </svg>
                      }
                    >
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M3 8.5l3.2 3L13 4.5" />
                      </svg>
                    </Show>
                  </Show>
                  <span>
                    {step.label}
                    {step.count > 1 ? ` (${step.count}x)` : ""}
                  </span>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </div>
    </Show>
  )
}
