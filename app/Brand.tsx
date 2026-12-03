"use client";
import { useState } from "react";

/** Official Human Archive logo with clean geometric fallback if local asset fails to load. */
export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  const [imgError, setImgError] = useState(false);

  if (!imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/human-archive-logo.png"
        alt="Human Archive"
        style={{ height: size, width: "auto" }}
        className={`block shrink-0 select-none object-contain ${className}`}
        onError={() => setImgError(true)}
      />
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={`shrink-0 text-cobalt ${className}`}>
      <rect x="3" y="3" width="26" height="26" rx="7.5" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="16" cy="16" r="5.5" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="16" cy="16" r="2.2" fill="currentColor" />
      <circle cx="23.5" cy="8.5" r="2" className="fill-amber-500" />
    </svg>
  );
}

export function Wordmark({
  className = "",
  showSubtitle = false,
}: {
  className?: string;
  showSubtitle?: boolean;
}) {
  return (
    <span className={`inline-flex flex-col text-left ${className}`}>
      <span className="text-[15.5px] font-semibold leading-tight tracking-[-0.02em] text-ink">
        Human Archive <span className="text-cobalt">GTM Engine</span>
      </span>
      {showSubtitle && (
        <span className="text-[10.5px] font-medium leading-tight text-slate-500">
          Autonomous BD &amp; Partnerships Platform
        </span>
      )}
    </span>
  );
}
