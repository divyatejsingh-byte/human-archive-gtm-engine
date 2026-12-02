import { assertApolloBudget, assertCreditBudget, logCredit } from "./credits";
import { db } from "./db";
import { withLock } from "./locks";
import { titleMatcher } from "./icp";
import { PARTNER_TITLES, QUALIFY_SCORE } from "./partner-logic";
import { sleep } from "./scraper";
import { Verification } from "./types";

/**
 * "Get Email & Phone": a ON-DEMAND waterfall, never run during discovery or scanning.
 *   Tier 1  Hunter.io (free credits first): Email Finder when the decision-maker's name is known, else Domain Search by leadership title.
 *   Tier 2  Apollo.io (APOLLO_API_KEY): People Match with phone reveal. Runs automatically when Hunter is out of credits, or when the
 *           contact still lacks an email or a phone after Hunter.
 * Each provider is charged at most once per contact: re-clicking returns what was saved with zero calls.
 */

type Http = (url: string, init?: RequestInit) => Promise<Response>;
const realHttp: Http = (url, init) => fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(20000) });
let http: Http = realHttp;
let wait: (ms: number) => Promise<unknown> = sleep;
/** Tests swap the network (and the poll delay); production always uses the real one. */
export function setWaterfallIO(io: { http?: Http | null; sleep?: ((ms: number) => Promise<unknown>) | null }) {
  http = io.http ?? realHttp;
  wait = io.sleep ?? sleep;
}

const hunterKey = () => (process.env.HUNTER_TEST_MODE === "true" ? "test-api-key" : process.env.HUNTER_API_KEY || "");
export const hunterIsLive = () => process.env.HUNTER_TEST_MODE !== "true" && !!process.env.HUNTER_API_KEY;
const hunterUsable = () => !!hunterKey();
export const apolloConfigured = () => !!process.env.APOLLO_API_KEY;

export interface WfSubject {
  domain: string;
  firstName?: string | null; lastName?: string | null; title?: string | null;
  email?: string | null; emailStatus?: string | null; phone?: string | null; phoneSource?: string | null;
  hunterDone: boolean; apolloDone: boolean;
}
export interface WfResult {
  cached: boolean;
  calls: { hunter: number; apollo: number };
  hunterExhausted: boolean;
  notes: string[];
  firstName: string | null; lastName: string | null; title: string | null;
  email: string | null; emailStatus: Verification | null; emailSource: "hunter" | "apollo" | null;
  phone: string | null; phoneSource: "hunter" | "apollo" | "website" | null;
  hunterDone: boolean; apolloDone: boolean;
}

const mapHunter = (s?: string | null): Verification | null => (!s ? null : s === "valid" ? "valid" : s === "accept_all" ? "accept_all" : s === "invalid" || s === "disposable" ? "invalid" : "unknown");
const mapApollo = (s?: string | null): Verification => (s === "verified" ? "valid" : s === "likely to engage" ? "accept_all" : "unknown");
const cleanPhone = (v?: string | null) => { const d = (v ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : v && v.replace(/\D/g, "").length >= 8 ? v.trim() : null; };

/* ---------------- Hunter exhaustion memory ---------------- */

async function markHunterExhausted(reason: string, until?: Date | null) {
  const when = until ?? new Date(Date.now() + 15 * 60_000);
  await db.providerState.upsert({ where: { provider: "hunter" }, update: { exhaustedUntil: when, note: reason, checkedAt: new Date() }, create: { provider: "hunter", exhaustedUntil: when, note: reason, checkedAt: new Date() } });
}
async function hunterExhaustedNow(): Promise<boolean> {
  const st = await db.providerState.findUnique({ where: { provider: "hunter" } });
  return !!st?.exhaustedUntil && st.exhaustedUntil.getTime() > Date.now();
}
/** Free call: how many Hunter searches are left, and when the allowance resets. */
async function hunterAccount(): Promise<{ available: number | null; resetDate: Date | null }> {
  try {
    const r = await http("https://api.hunter.io/v2/account", { headers: { "X-API-KEY": hunterKey() } });
    if (!r.ok) return { available: null, resetDate: null };
    const d = ((await r.json()) as { data?: { reset_date?: string; requests?: { searches?: { available?: number; used?: number } } } }).data;
    return { available: d?.requests?.searches?.available ?? null, resetDate: d?.reset_date ? new Date(d.reset_date) : null };
  } catch { return { available: null, resetDate: null }; }
}

/** Status for the header pill. With `check`, asks Hunter's free account endpoint and updates what we remember. */
export async function providerStatus(check = false) {
  const live = hunterIsLive();
  if (check && live) {
    const a = await hunterAccount();
    if (a.available === 0) await markHunterExhausted("Hunter reports 0 searches available", a.resetDate);
    else if (a.available != null && a.available > 0) await db.providerState.upsert({ where: { provider: "hunter" }, update: { exhaustedUntil: null, available: a.available, checkedAt: new Date() }, create: { provider: "hunter", available: a.available, checkedAt: new Date() } });
    if (a.available != null) await db.providerState.update({ where: { provider: "hunter" }, data: { available: a.available } }).catch(() => {});
  }
  const st = await db.providerState.findUnique({ where: { provider: "hunter" } });
  const exhausted = !!st?.exhaustedUntil && st.exhaustedUntil.getTime() > Date.now();
  return {
    hunter: { mode: process.env.HUNTER_TEST_MODE === "true" ? "test" : live ? "live" : "off", exhausted, until: exhausted ? st!.exhaustedUntil : null, available: st?.available ?? null },
    apollo: { configured: apolloConfigured() },
  };
}

/* ---------------- Tier 1: Hunter ---------------- */

interface HunterOut { email?: string; status?: Verification | null; phone?: string | null; first?: string; last?: string; title?: string; done: boolean; exhausted: boolean; note?: string }

async function tierHunter(s: WfSubject, calls: { hunter: number }): Promise<HunterOut> {
  const live = hunterIsLive();
  const key = hunterKey();
  try { if (live) await assertCreditBudget(); } catch (e) { return { done: false, exhausted: true, note: (e as Error).message }; }

  const exhaustedFrom = async (r: Response): Promise<boolean> => {
    let body = "";
    try { body = (await r.clone().text()).toLowerCase(); } catch { /* ignore */ }
    const quota = r.status === 402 || r.status === 429 || /insufficient|usage_limit|quota|no credits|credits? (are )?(exhausted|used)/.test(body);
    if (!quota) return false;
    const a = await hunterAccount(); // free
    await markHunterExhausted(`Hunter returned ${r.status}`, a.available === 0 || r.status === 402 ? a.resetDate : null); // a plain rate-limit 429 only pauses Hunter for a few minutes, not until the monthly reset
    return true;
  };

  const verifyIfNeeded = async (email: string, status: Verification | null): Promise<Verification | null> => {
    if (status) return status;
    calls.hunter++;
    const vr = await http(`https://api.hunter.io/v2/email-verifier?${new URLSearchParams({ email, api_key: key })}`);
    await logCredit("email-verifier", s.domain, !live);
    if (!vr.ok) return (await exhaustedFrom(vr)) ? null : "unknown";
    return mapHunter(((await vr.json()) as { data?: { status?: string } }).data?.status) ?? "unknown";
  };

  if (s.firstName && s.lastName) {
    calls.hunter++;
    const r = await http(`https://api.hunter.io/v2/email-finder?${new URLSearchParams({ domain: s.domain, first_name: s.firstName, last_name: s.lastName, api_key: key })}`);
    await logCredit("email-finder", s.domain, !live);
    if (!r.ok) return (await exhaustedFrom(r)) ? { done: false, exhausted: true, note: `Hunter returned ${r.status} (out of free credits)` } : { done: false, exhausted: false, note: `Hunter Email Finder HTTP ${r.status}` };
    const d = ((await r.json()) as { data?: { email?: string | null; position?: string | null; phone_number?: string | null; verification?: { status?: string | null } } }).data;
    if (!d?.email) return { done: true, exhausted: false, note: "Hunter found no email for that name" };
    const status = await verifyIfNeeded(d.email, mapHunter(d.verification?.status));
    return { email: d.email, status: status ?? "unknown", phone: cleanPhone(d.phone_number), title: d.position ?? undefined, done: true, exhausted: false };
  }

  // No name on the site: Domain Search filtered by leadership titles.
  calls.hunter++;
  const r = await http(`https://api.hunter.io/v2/domain-search?${new URLSearchParams({ domain: s.domain, limit: "10", job_titles: PARTNER_TITLES.join(","), api_key: key })}`);
  await logCredit("domain-search", s.domain, !live);
  if (!r.ok) return (await exhaustedFrom(r)) ? { done: false, exhausted: true, note: `Hunter returned ${r.status} (out of free credits)` } : { done: false, exhausted: false, note: `Hunter Domain Search HTTP ${r.status}` };
  const match = titleMatcher(PARTNER_TITLES);
  const emails = ((await r.json()) as { data?: { emails?: { value: string; first_name: string | null; last_name: string | null; position: string | null; confidence: number; phone_number?: string | null; verification?: { status?: string | null } }[] } }).data?.emails ?? [];
  const best = emails.map((e) => ({ e, rank: match(e.position) })).filter((x) => x.rank !== 99).sort((a, b) => a.rank - b.rank || b.e.confidence - a.e.confidence)[0]?.e;
  if (!best) return { done: true, exhausted: false, note: "Hunter found no partnership or leadership contact" };
  const status = await verifyIfNeeded(best.value, mapHunter(best.verification?.status));
  return { email: best.value, status: status ?? "unknown", phone: cleanPhone(best.phone_number), first: best.first_name ?? undefined, last: best.last_name ?? undefined, title: best.position ?? undefined, done: true, exhausted: false };
}

/* ---------------- Tier 2: Apollo ---------------- */

interface ApolloOut { email?: string; status?: Verification; phone?: string | null; first?: string; last?: string; title?: string; done: boolean; note?: string }
interface ApolloPerson { id?: string; first_name?: string; last_name?: string; title?: string; email?: string | null; email_status?: string | null; phone_numbers?: { sanitized_number?: string; raw_number?: string }[] }
const aPhone = (p?: ApolloPerson | null) => cleanPhone(p?.phone_numbers?.[0]?.sanitized_number ?? p?.phone_numbers?.[0]?.raw_number);
const realEmail = (e?: string | null) => (e && !/email_not_unlocked|not_unlocked/i.test(e) ? e : undefined);

async function tierApollo(s: WfSubject, first: string | null | undefined, last: string | null | undefined, calls: { apollo: number }): Promise<ApolloOut> {
  const headers = { "content-type": "application/json", "Cache-Control": "no-cache", "x-api-key": process.env.APOLLO_API_KEY! };
  const post = async (path: string, body: unknown) => { await assertApolloBudget(); calls.apollo++; await logCredit(`apollo-${path}`, s.domain, false, "apollo"); return http(`https://api.apollo.io/api/v1/${path}`, { method: "POST", headers, body: JSON.stringify(body) }); };
  const fail = (r: Response): ApolloOut => ({ done: false, note: r.status === 401 || r.status === 403 ? "Apollo rejected the API key" : r.status === 402 ? "Apollo is out of credits" : r.status === 429 ? "Apollo rate limit reached; try again shortly" : `Apollo HTTP ${r.status}` });

  let body: Record<string, unknown> = { domain: s.domain, reveal_personal_emails: false, reveal_phone_number: true };
  if (first && last) body = { ...body, first_name: first, last_name: last };
  else {
    // No name: Apollo People Search for a leadership title, then match that person to reveal the details.
    const sr = await post("mixed_people/api_search", { q_organization_domains_list: [s.domain], person_titles: PARTNER_TITLES, per_page: 5 });
    if (!sr.ok) return fail(sr);
    const match = titleMatcher(PARTNER_TITLES);
    const people = ((await sr.json()) as { people?: ApolloPerson[] }).people ?? [];
    const top = people.map((p) => ({ p, rank: match(p.title ?? null) })).filter((x) => x.rank !== 99).sort((a, b) => a.rank - b.rank)[0]?.p;
    if (!top) return { done: true, note: "Apollo found no partnership or leadership contact" };
    body = { ...body, ...(top.id ? { id: top.id } : {}), first_name: top.first_name, last_name: top.last_name };
  }

  const mr = await post("people/match", body);
  if (!mr.ok) return fail(mr);
  let j = (await mr.json()) as { person?: ApolloPerson | null; phone_enrichment?: { status?: string; request_id_str?: string } };
  let person = j.person ?? undefined;
  // Phone reveal can be asynchronous: a short, bounded poll (3 tries, 2 s apart).
  for (let i = 0; i < 3 && person && !aPhone(person) && j.phone_enrichment?.status === "pending" && j.phone_enrichment.request_id_str; i++) {
    await wait(2000);
    const pr = await post("people/match", { poll_only: true, request_id_str: j.phone_enrichment.request_id_str, reveal_phone_number: true });
    if (!pr.ok) break;
    j = (await pr.json()) as typeof j;
    person = j.person ?? person;
  }
  if (!person) return { done: true, note: "Apollo found no match" };
  const email = realEmail(person.email);
  return { email, status: email ? mapApollo(person.email_status) : undefined, phone: aPhone(person), first: person.first_name, last: person.last_name, title: person.title, done: true };
}

/* ---------------- the waterfall ---------------- */

export async function runWaterfall(s: WfSubject): Promise<WfResult> {
  const r: WfResult = {
    cached: false, calls: { hunter: 0, apollo: 0 }, hunterExhausted: false, notes: [],
    firstName: s.firstName ?? null, lastName: s.lastName ?? null, title: s.title ?? null,
    email: s.email ?? null, emailStatus: (s.emailStatus as Verification | null) ?? null, emailSource: null,
    phone: s.phone ?? null, phoneSource: (s.phoneSource as WfResult["phoneSource"]) ?? null,
    hunterDone: s.hunterDone, apolloDone: s.apolloDone,
  };
  // Zero-repeat guardrail: nothing is called again for a contact that is complete or already tried with both providers.
  if ((s.email && s.phone) || (s.hunterDone && s.apolloDone)) {
    r.cached = true;
    r.notes.push(s.email && s.phone ? "Email and phone are already saved; no calls made" : "Hunter and Apollo were both already tried for this contact; no calls made");
    return r;
  }

  // Tier 1: Hunter
  if (!s.hunterDone) {
    if (!hunterUsable()) r.notes.push("Hunter is not configured");
    else if (hunterIsLive() && (await hunterExhaustedNow())) { r.hunterExhausted = true; r.notes.push("Hunter's free credits are used up for this cycle; going straight to Apollo"); }
    else {
      if (hunterIsLive()) {
        const a = await hunterAccount(); // free pre-check
        if (a.available === 0) { await markHunterExhausted("Hunter reports 0 searches available", a.resetDate); r.hunterExhausted = true; r.notes.push("Hunter has 0 searches left; going to Apollo"); }
      }
      if (!r.hunterExhausted) {
        const h = await tierHunter(s, r.calls);
        if (h.note) r.notes.push(h.note);
        r.hunterExhausted = h.exhausted;
        if (h.done) r.hunterDone = true;
        if (h.first && !r.firstName) { r.firstName = h.first; r.lastName = h.last ?? r.lastName; }
        if (h.title && !r.title) r.title = h.title;
        if (h.email) { r.email = h.email; r.emailStatus = h.status ?? "unknown"; r.emailSource = "hunter"; }
        if (h.phone) { r.phone = h.phone; r.phoneSource = "hunter"; }
      }
    }
  }

  // Tier 2: Apollo, automatically, when Hunter ran dry or the contact still lacks an email or a phone
  const incomplete = !(r.email && r.phone);
  if (!s.apolloDone && incomplete) {
    if (!apolloConfigured()) r.notes.push("Apollo is not configured (set APOLLO_API_KEY) so there is no fallback");
    else {
      // An Apollo failure (timeout, budget, bad reply) must not throw away what Hunter already found and charged for.
      const a = await tierApollo(s, r.firstName, r.lastName, r.calls).catch((e: Error): ApolloOut => ({ done: false, note: `Apollo: ${e.message}` }));
      if (a.note) r.notes.push(a.note);
      if (a.done) r.apolloDone = true;
      if (a.email && !r.email) { r.email = a.email; r.emailStatus = a.status ?? "unknown"; r.emailSource = "apollo"; }
      // Apollo's direct phone is better than a generic website line, so it replaces it.
      if (a.phone && (!r.phone || r.phoneSource === "website")) { r.phone = a.phone; r.phoneSource = "apollo"; }
      if (a.first && !r.firstName) { r.firstName = a.first; r.lastName = a.last ?? r.lastName; }
      if (a.title && !r.title) r.title = a.title;
    }
  }
  if (!r.email && !r.phone && !r.notes.length) r.notes.push("No email or phone found");
  return r;
}

/* ---------------- adapters ---------------- */

/** Partner: the waterfall on a QUALIFIED channel partner (score 60+), saving what it found. */
export function enrichPartner(id: string): Promise<{ result: WfResult; saved: boolean }> {
  return withLock(`partner:${id}`, () => enrichPartnerNow(id)); // a double click must not pay Hunter/Apollo twice
}
async function enrichPartnerNow(id: string): Promise<{ result: WfResult; saved: boolean }> {
  const p = await db.channelPartner.findUniqueOrThrow({ where: { id } });
  if ((p.partnerFitScore ?? 0) < QUALIFY_SCORE || p.status === "rejected") throw new Error(`Only qualified partners (fit score ${QUALIFY_SCORE}+) can be enriched; this one scored ${p.partnerFitScore ?? "n/a"}.`);
  const result = await runWaterfall({
    domain: p.domain, firstName: p.pocFirstName, lastName: p.pocLastName, title: p.pocTitle, email: p.pocEmail, emailStatus: p.emailStatus,
    phone: p.pocPhone, phoneSource: p.phoneSource, hunterDone: p.hunterLookupDone, apolloDone: p.apolloLookupDone,
  });
  if (result.cached) return { result, saved: false };
  const name = [result.firstName, result.lastName].filter(Boolean).join(" ") || p.pocName;
  await db.channelPartner.update({
    where: { id: p.id },
    data: {
      hunterLookupDone: result.hunterDone, apolloLookupDone: result.apolloDone,
      pocFirstName: result.firstName ?? p.pocFirstName, pocLastName: result.lastName ?? p.pocLastName, pocName: name ?? null, pocTitle: result.title ?? p.pocTitle,
      ...(result.email ? { pocEmail: result.email, emailStatus: result.emailStatus, enrichmentSource: result.emailSource ?? p.enrichmentSource } : {}),
      ...(result.phone ? { pocPhone: result.phone, phoneSource: result.phoneSource } : {}),
      // A person approved the text for the recipient they saw. A different recipient needs a fresh approval.
      ...(result.email && result.email !== p.pocEmail && p.status === "approved_to_send" ? { status: "qualified", approvedAt: null } : {}),
    },
  });
  return { result, saved: true };
}

/** Direct lead: the same waterfall, saving the contact the way the rest of the app expects (Contact row + company POC fields). */
export function enrichLead(companyId: string): Promise<{ result: WfResult; saved: boolean }> {
  return withLock(`lead:${companyId}`, () => enrichLeadNow(companyId)); // a double click must not pay Hunter/Apollo twice
}
async function enrichLeadNow(companyId: string): Promise<{ result: WfResult; saved: boolean }> {
  const c = await db.company.findUniqueOrThrow({ where: { id: companyId }, include: { contacts: true } });
  if (c.rejected) throw new Error("This lead was rejected. Restore it before looking up contact details (no credits were spent).");
  const primary = c.contacts.find((k) => k.isPrimary) ?? c.contacts[0];
  const full = primary?.name ?? c.pocName ?? "";
  const [first, ...rest] = full.trim().split(/\s+/).filter(Boolean);
  const result = await runWaterfall({
    domain: c.domain, firstName: first && rest.length ? first : null, lastName: rest.length ? rest.join(" ") : null, title: primary?.role ?? c.pocTitle,
    email: primary?.email ?? c.pocEmail, emailStatus: primary?.verificationStatus ?? null, phone: c.pocPhone, phoneSource: c.phoneSource,
    hunterDone: !!c.hunterEnrichedAt, apolloDone: c.apolloLookupDone,
  });
  if (result.cached) return { result, saved: false };
  const name = [result.firstName, result.lastName].filter(Boolean).join(" ") || primary?.name || c.pocName || "";
  if (result.email) {
    const status = result.emailStatus ?? "unknown";
    const sendable = status === "valid" || status === "accept_all";
    const otherPrimary = await db.contact.count({ where: { companyId, isPrimary: true, email: { not: result.email } } });
    const isPrimary = sendable || otherPrimary === 0;
    if (isPrimary) await db.contact.updateMany({ where: { companyId, email: { not: result.email } }, data: { isPrimary: false } });
    const data = { name: name || result.email.split("@")[0], role: result.title ?? primary?.role ?? null, verificationStatus: status, source: result.emailSource ?? "hunter", isPrimary };
    await db.contact.upsert({ where: { companyId_email: { companyId, email: result.email } }, create: { companyId, email: result.email, ...data }, update: data });
  }
  await db.company.update({
    where: { id: companyId },
    data: {
      apolloLookupDone: result.apolloDone,
      ...(result.hunterDone && !c.hunterEnrichedAt ? { hunterEnrichedAt: new Date() } : {}),
      ...(result.email ? { pocEmail: result.email, pocName: name || c.pocName, pocTitle: result.title ?? c.pocTitle } : {}),
      ...(result.phone ? { pocPhone: result.phone, phoneSource: result.phoneSource } : {}),
    },
  });
  return { result, saved: true };
}
