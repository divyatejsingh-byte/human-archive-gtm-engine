import raw from "./demo/legal-partners.json";

/**
 * Demo Mode "Channel Partners": real US agencies and consultancies that serve law firms, from their own pages (each fact carries a page URL and a quote
 * checked by scripts/build-demo-data.ts). Scored on the same four criteria as the live tab; the co-sell draft uses only these facts. Static, offline.
 */
interface Q { quote: string; url: string }
export interface RawPartner {
  name: string; domain: string; hq_city?: string | null; hq_state?: string | null; hq_evidence?: Q | null;
  partner_type: string;
  serves_legal?: Q | null;
  services?: ({ items?: string[] } & Q) | null;
  tech_ecosystems?: ({ name: string } & Q)[];
  headcount?: ({ value: number } & Q) | null;
  service_model?: ({ model: string | null } & Q) | null;
  legal_clients_named?: ({ count: number } & Q) | null;
  leader?: ({ name: string; title: string } & Q) | null;
  leadership?: ({ name: string; title: string } & Q)[];
}
export interface DemoPartner {
  id: string; name: string; domain: string; type: string; typeLabel: string; location: string; score: number;
  criteria: { id: string; name: string; points: number; max: number; reason: string }[];
  ecosystems: string[]; sources: { title: string; url: string; quote: string }[]; leader: { name: string; title: string } | null; leadership: { name: string; title: string }[];
  draft: { subject: string; body: string };
}

export const PARTNER_TYPE_LABEL: Record<string, string> = {
  legal_systems_integrator: "Legal systems integrator", vertical_marketing_agency: "Legal marketing agency", martech_revops_consultancy: "MarTech / RevOps consultancy",
  warehouse_implementation_partner: "Data warehouse implementation partner", fractional_cmo: "Fractional CMO / growth consultancy",
};
const WAREHOUSE = /snowflake|bigquery|databricks|redshift|dbt|fivetran|warehouse/i;
const CRM = /hubspot|salesforce|clio|intapp|marketo|pardot|zoho|activecampaign/i;
/** Tools that compete with Sortment: never named in an email, even when the partner itself works with them. */
const COMPETITOR_TOOL = /\b(lawmatics|clio|hightouch|census|growthloop|braze|moengage|hubspot|salesforce|marketing cloud|mailchimp|activecampaign|levitate|servicetitan marketing|intapp|karbon|taxdome|canopy)\b/i;
const short = (n: string) => n.replace(/\s*,?\s*\b(LLC|Inc\.?|Co\.?|Ltd\.?|LLP)\s*$/i, "").trim();

export function scorePartner(p: RawPartner) {
  const c: DemoPartner["criteria"] = [];
  const add = (id: string, name: string, max: number, points: number, reason: string) => c.push({ id, name, max, points: Math.max(0, Math.min(max, Math.round(points))), reason });
  add("vertical_overlap", "Vertical client overlap", 30, p.serves_legal ? (p.legal_clients_named ? 30 : 24) : 0, p.serves_legal ? (p.legal_clients_named ? "Its site says it serves law firms and names law-firm clients or case studies." : "Its site says it serves law firms.") : "No page says it serves law firms.");
  const eco = p.tech_ecosystems ?? [];
  const wh = eco.some((e) => WAREHOUSE.test(e.name)), crm = eco.some((e) => CRM.test(e.name));
  add("ecosystem_fit", "Warehouse and CRM ecosystem fit", 25, wh && crm ? 25 : wh ? 20 : crm ? 14 : 0, eco.length ? `Names ${eco.map((e) => e.name).join(", ")}.` : "No warehouse or CRM tools named on the pages checked.");
  const hc = p.headcount?.value ?? null;
  add("scale", "Boutique-to-midsize scale", 25, hc == null ? 10 : hc >= 10 && hc <= 250 ? 25 : hc < 10 ? 12 : 8, hc == null ? "Team size not stated on the pages checked (partial credit)." : `${hc} people stated by the firm (ideal range 10 to 250).`);
  const sm = p.service_model?.model ?? null;
  add("service_model", "Service and implementation model", 20, sm == null ? 6 : sm === "project" ? 12 : 20, sm == null ? "Service model not stated (partial credit)." : `${sm} work stated on its site.`);
  return { criteria: c, total: c.reduce((a, x) => a + x.points, 0) };
}

export function composePartnerDraft(p: RawPartner): { subject: string; body: string } {
  const nm = short(p.name);
  const first = p.leader?.name.trim().split(/\s+/)[0];
  const eco = (p.tech_ecosystems ?? []).filter((e) => !COMPETITOR_TOOL.test(e.name)).slice(0, 2).map((e) => e.name);
  const hook = p.legal_clients_named ? `I saw that ${nm} works with law firms and shows legal clients on its site.` : `I saw that ${nm} says it serves law firms.`;
  const peer = eco.length ? `Your team works with ${eco.join(" and ")}, so you probably see firms whose client data is already in a warehouse or CRM but rarely reaches their campaigns.` : `Agencies that serve law firms often meet clients whose client data sits in separate systems and rarely reaches their campaigns.`;
  const value = `Sortment activates that existing data without SQL bottlenecks, with partner sign-off on every campaign, and it leaves a retainer-sized service layer for agencies like yours.`;
  return { subject: `${nm}: a co-sell idea for law-firm clients`, body: `${first ? `Hi ${first},` : "Hi there,"}\n\n${hook} ${peer}\n\n${value}\n\nWould a 15-minute conversation about co-selling next week be useful?\n\nAlex` };
}

export function buildDemoPartners(rows: RawPartner[] = raw as unknown as RawPartner[]): DemoPartner[] {
  return rows.map((p) => {
    const { criteria, total } = scorePartner(p);
    const src: DemoPartner["sources"] = [];
    const add = (title: string, q?: Q | null) => { if (q?.url && q.quote) src.push({ title, url: q.url, quote: q.quote }); };
    add("Serves law firms", p.serves_legal); add("Services", p.services); for (const e of p.tech_ecosystems ?? []) add(`Works with ${e.name}`, e);
    add("Team size", p.headcount); add("Service model", p.service_model); add("Legal clients", p.legal_clients_named); for (const l of p.leadership ?? []) add(`${l.name}, ${l.title}`, l); if (!p.leadership?.length && p.leader) add(`${p.leader.name}, ${p.leader.title}`, p.leader);
    if (p.hq_city && p.hq_evidence) add("Headquarters", p.hq_evidence);
    return {
      id: `demo-partner-${p.domain}`, name: short(p.name), domain: p.domain, type: p.partner_type, typeLabel: PARTNER_TYPE_LABEL[p.partner_type] ?? p.partner_type,
      location: p.hq_evidence && p.hq_city ? [p.hq_city, p.hq_state].filter(Boolean).join(", ") : "", score: total, criteria,
      ecosystems: (p.tech_ecosystems ?? []).map((e) => e.name), sources: src, leader: p.leader ? { name: p.leader.name, title: p.leader.title } : null, leadership: (p.leadership ?? []).map((l) => ({ name: l.name, title: l.title })), draft: composePartnerDraft(p),
    };
  }).sort((a, b) => b.score - a.score);
}
