import { csvCell } from "@/lib/csv";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** CSV of human-approved, not-yet-sent drafts (the "Approve Only" queue). */
export async function GET() {
  const rows = await db.draft.findMany({
    where: { humanVerified: true, sentAt: null },
    include: { company: { include: { contacts: true } } },
  });
  const lines = ["company,domain,contact_name,contact_role,email,verification_status,subject,body"];
  for (const d of rows) {
    const c = d.company.contacts.find((x) => x.id === d.contactId) ?? d.company.contacts.find((x) => x.isPrimary);
    lines.push([d.company.name, d.company.domain, c?.name, c?.role, c?.email, c?.verificationStatus, d.subject, d.body].map(csvCell).join(","));
  }
  return new Response("﻿" + lines.join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="approved-queue.csv"', "cache-control": "private, no-store" },
  });
}
