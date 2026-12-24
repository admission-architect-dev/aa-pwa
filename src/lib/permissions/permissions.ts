/**
 * Permission keys (SRD 3.2, RBAC-01). A role grants permissions (roles.ts);
 * an ownership rule in each feature's server code decides which records they
 * cover (RBAC-02). Add a key when an action or route needs it; never check
 * role names in feature code.
 */
export const PERMISSIONS = [
  "lead:read",
  "lead:update",
  // Give an enquiry to an admin or mentor, or take it back (Admin and Super Admin only).
  "lead:assign",
  "content:manage",
  "cost-rates:manage",
  "user:read",
  "audit:read",
  "role:assign",
  // SRD 7: business rules (Super Admin).
  "settings:manage",
  // NOTIF-03: see and retry failed deliveries.
  "notification:monitor",
  // PROF-03: mark a score verified after checking the official report.
  "profile:verify-scores",
  // AUTH-10: see deletion requests and restore an account inside the grace period.
  "account:manage",
  // PAY: see orders and invoices; refund up to the Admin limit; refund above it (Super Admin).
  "payment:read",
  "payment:refund",
  "payment:refund-unlimited",
  // PAY-01/04: products, prices and coupons (Super Admin: pricing is a business decision).
  "catalog:manage",
  // BOOK: a mentor's own profile and availability; confirm/complete/notes on their sessions;
  // staff manage session types, listed mentors and every booking.
  "mentor:self",
  "booking:confirm",
  "booking:manage",
  // MOCK: write and send questions for review; publish questions, forms and score tables;
  // grade essays the AI couldn't; see integrity flags.
  "mock:author",
  "mock:publish",
  "mock:grade",
  "mock:monitor",
  // DOC: see and review every student document; edit the document catalogue.
  "document:manage",
  // SVC: quote and run service requests; edit service types.
  "service:manage",
  // UNI: edit universities, courses and fees (and see the stale-fee report); build any student's
  // shortlist (an assigned mentor can build their own students' without this).
  "university:manage",
  // Bulk-import the whole catalogue from Excel (Admin and Super Admin only: one file can change thousands of courses).
  "catalogue:import",
  "shortlist:manage",
  // APP: see and manage any student's applications (an assigned mentor can for their own students).
  "application:manage",
  // VINT: programme manager (partners, programmes, interns, reports); revoke or override certificates (Super Admin).
  "internship:manage",
  "certificate:revoke",
  // PSY-03: unlock a student's full career test report (an assigned mentor can for their own students).
  "psy:unlock",
  // KB-07: answer support questions handed over from the assistant.
  "support:manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}
