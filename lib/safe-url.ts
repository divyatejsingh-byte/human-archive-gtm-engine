/**
 * Links shown in the UI come from scraped pages, search feeds and AI output. Only plain http(s) addresses may become a clickable link;
 * `javascript:`, `data:`, `vbscript:` and the app's own placeholders (such as "google-search:domain") are never rendered as links.
 */
export const safeUrl = (u: string | null | undefined): string => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : "");
