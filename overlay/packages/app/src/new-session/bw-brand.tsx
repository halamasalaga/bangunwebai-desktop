// BangunWebAi: pengganti logo kata "opencode" di layar sesi baru.
export function BwBrand(props: { ref: (element: HTMLDivElement) => void }) {
  return (
    <div
      ref={props.ref}
      data-component="new-session-wordmark"
      aria-hidden="true"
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
    </div>
  )
}
