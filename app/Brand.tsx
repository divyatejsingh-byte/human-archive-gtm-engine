/** Sortment mark: a three-stroke asterisk with an accent dot, followed by the wordmark. Colours follow the theme. */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="text-ink">
      <g stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
        <path d="M5 16h18" />
        <path d="M9.5 8.2l9 15.6" />
        <path d="M18.5 8.2l-9 15.6" />
      </g>
      <circle cx="25.5" cy="7.5" r="3.2" className="fill-cobalt" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`text-[20px] font-semibold leading-none tracking-[-0.02em] text-ink ${className}`}>Sortment <span className="text-cobalt">Pulse</span></span>;
}
