import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * SSRF guard for every page the app downloads on a user's behalf (prospect sites, competitor pages, event pages).
 * Without it a "domain" such as 169.254.169.254, localhost or an internal name that resolves to a private address would make the server fetch
 * its own network (cloud metadata, internal services) and the text could end up in the analysis or the UI.
 */

const MAX_BYTES = 2_000_000; // a real company home page is far smaller; this only stops a hostile or broken server streaming forever
const MAX_REDIRECTS = 5;

/** True for addresses that are not on the public internet (loopback, private, link-local, CGNAT, multicast, reserved). */
export function isPrivateIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b, c] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return true;
    const mapped = x.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/); // IPv4 hidden inside an IPv6 literal
    if (mapped) return isPrivateIp(mapped[1]);
    const hex = x.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) {
      const n = (parseInt(hex[1], 16) << 16) | parseInt(hex[2], 16);
      return isPrivateIp(`${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`);
    }
    return /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith("ff");
  }
  return true; // not an IP at all: caller must resolve first
}

/** Throws unless the URL is plain http(s) to a public host. Resolves the name and rejects if ANY answer is a private address. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("blocked: not a valid URL"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("blocked: only http(s) pages can be fetched");
  if (u.username || u.password) throw new Error("blocked: URLs with credentials are not allowed");
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan")) throw new Error("blocked: local host name");
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("blocked: private address");
    return u;
  }
  if (!host.includes(".")) throw new Error("blocked: single-label host name");
  const answers = await lookup(host, { all: true }).catch(() => []);
  if (!answers.length) throw new Error("blocked: host does not resolve");
  if (answers.some((a) => isPrivateIp(a.address))) throw new Error("blocked: host resolves to a private address");
  return u;
}

/** Reads a body but stops (and returns what it has) once `max` bytes have arrived. */
export async function readCapped(r: Response, max = MAX_BYTES): Promise<string> {
  if (!r.body) return "";
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.byteLength;
    if (n >= max) { await reader.cancel().catch(() => {}); break; }
  }
  return new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, max));
}

/**
 * fetch() that re-checks every redirect hop (a public page may redirect to http://169.254.169.254/...), gives up after MAX_REDIRECTS,
 * and returns the Response with the body still unread (use readCapped). Throws on a blocked address.
 */
export async function safeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(current);
    const r = await fetch(current, { ...init, redirect: "manual" });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      await r.body?.cancel().catch(() => {});
      current = new URL(r.headers.get("location")!, current).toString();
      continue;
    }
    return r;
  }
  throw new Error("blocked: too many redirects");
}
