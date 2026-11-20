import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const esc = (s: string | null | undefined) => `"${(s ?? "").replace(/"/g, '""')}"`;

/** CSV of human-approved, not-yet-sent drafts (the "Approve Only" queue). */
export async function GET() {
  const rows = await db.draft.findMany({
    where: { humanVerified: true, sentAt: null },
    include: { company: { include: { contacts: true } } },
  });
  const lines = ["company,domain,contact_name,contact_role,email,verification_status,subject,body"];
  for (const d of rows) {
    const c = d.company.contacts.find((x) => x.id === d.contactId) ?? d.company.contacts.find((x) => x.isPrimary);
    lines.push([d.company.name, d.company.domain, c?.name, c?.role, c?.email, c?.verificationStatus, d.subject, d.body].map(esc).join(","));
  }
  return new Response(lines.join("\n"), {
    headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="approved-queue.csv"' },
  });
}
