/** Sortment mark: a three-stroke asterisk with a cobalt dot, followed by the lowercase wordmark. */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <g stroke="#17140F" strokeWidth="3.2" strokeLinecap="round">
        <path d="M5 16h18" />
        <path d="M9.5 8.2l9 15.6" />
        <path d="M18.5 8.2l-9 15.6" />
      </g>
      <circle cx="25.5" cy="7.5" r="3.2" fill="#1D3CE0" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-display text-[22px] font-semibold leading-none tracking-[-0.03em] text-ink ${className}`}>Sortment <span className="text-cobalt">Pulse</span></span>;
}
