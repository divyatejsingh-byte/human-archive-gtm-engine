"use client";

import { avatarTint, initials } from "@/lib/friendly";

/** Initials in a soft coloured circle. No image is requested, so nothing leaves the page. */
export function CompanyAvatar({ name, size = 28 }: { name: string; domain?: string | null; size?: number }) {
  return (
    <span style={{ width: size, height: size, fontSize: Math.max(10, size * 0.38) }} className={`flex shrink-0 select-none items-center justify-center rounded-full font-semibold ${avatarTint(name)}`} aria-hidden="true">{initials(name)}</span>
  );
}

/** A friendly empty state in the current step's colour. */
export function EmptyArt({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-tint text-accent-text">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 13.5 6.6 5.8A2 2 0 0 1 8.5 4.5h7a2 2 0 0 1 1.9 1.3L20 13.5" /><path d="M4 13.5h4.2a1 1 0 0 1 1 .8 2.9 2.9 0 0 0 5.6 0 1 1 0 0 1 1-.8H20V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18v-4.5Z" /></svg>
      </span>
      <div className="mt-4 text-[16px] font-semibold text-ink">{title}</div>
      <p className="mt-1 max-w-sm text-[13.5px] text-slate-500">{hint}</p>
    </div>
  );
}
