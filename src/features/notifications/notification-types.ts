/**
 * NOTIF-01: every notification type, with its channels and whether it is
 * transactional (always sent) or optional (respects the person's choices).
 * NOTIF-04: templates take only the fields listed in `fields` and never
 * include passwords, codes, card data or document contents; a test renders
 * each one and scans it. Modules add their types here.
 */
export const NOTIFICATION_CHANNELS = ["in_app", "email"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** Optional categories people can switch off. Transactional messages have no category. */
export const OPTIONAL_CATEGORIES = {
  reminders: { label: "Reminders", help: "Upcoming sessions, deadlines and tasks." },
  updates: { label: "Product updates", help: "New features and tips for using Admission Architect." },
} as const;
export type OptionalCategory = keyof typeof OPTIONAL_CATEGORIES;

export type NotificationContent = {
  title: string;
  body: string;
  /** Path inside the site, e.g. "/bookings/123". */
  href: string | null;
};

type TypeDefinition<TField extends string> = {
  channels: readonly NotificationChannel[];
  /** null = transactional: always sent. */
  category: OptionalCategory | null;
  fields: readonly TField[];
  render: (data: Record<TField, string>) => NotificationContent;
};

function type<const TField extends string>(definition: TypeDefinition<TField>): TypeDefinition<TField> {
  return definition;
}

export const NOTIFICATION_TYPES = {
  "booking.confirmed": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["mentorName", "startsAt", "bookingId"],
    render: (d) => ({
      title: "Session booked",
      body: `Your session with ${d.mentorName} is booked for ${d.startsAt}.`,
      href: `/mentorship/${d.bookingId}`,
    }),
  }),
  "booking.cancelled": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["otherName", "startsAt", "bookingId"],
    render: (d) => ({
      title: "Session cancelled",
      body: `Your session with ${d.otherName} on ${d.startsAt} was cancelled.`,
      href: `/mentorship/${d.bookingId}`,
    }),
  }),
  "booking.rescheduled": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["otherName", "startsAt", "bookingId"],
    render: (d) => ({
      title: "Session moved",
      body: `Your session with ${d.otherName} now starts ${d.startsAt}.`,
      href: `/mentorship/${d.bookingId}`,
    }),
  }),
  "booking.requested": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["studentName", "startsAt", "bookingId"],
    render: (d) => ({
      title: "New session booked with you",
      body: `${d.studentName} booked a session for ${d.startsAt}.`,
      href: `/mentor/bookings/${d.bookingId}`,
    }),
  }),
  "booking.reminder": type({
    channels: ["in_app", "email"],
    category: "reminders",
    fields: ["otherName", "startsAt", "bookingId"],
    render: (d) => ({
      title: "Session tomorrow",
      body: `Reminder: your session with ${d.otherName} starts ${d.startsAt}.`,
      href: `/mentorship/${d.bookingId}`,
    }),
  }),
  "booking.notes_shared": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["mentorName", "bookingId"],
    render: (d) => ({
      title: "Session notes ready",
      body: `${d.mentorName} shared notes from your session.`,
      href: `/mentorship/${d.bookingId}`,
    }),
  }),
  "payment.succeeded": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["productName", "amount", "orderId"],
    render: (d) => ({
      title: "Payment received",
      body: `We received ${d.amount} for ${d.productName}. Your receipt is in Payments.`,
      href: `/payments/${d.orderId}`,
    }),
  }),
  "payment.refunded": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["amount", "orderId"],
    render: (d) => ({
      title: "Refund issued",
      body: `We refunded ${d.amount}. It can take a few days to reach you.`,
      href: `/payments/${d.orderId}`,
    }),
  }),
  "payment.renewal_due": type({
    channels: ["in_app", "email"],
    category: "reminders",
    fields: ["productName", "endsOn"],
    render: (d) => ({
      title: "Subscription ending soon",
      body: `Your ${d.productName} ends on ${d.endsOn}. Renew to keep your access.`,
      href: "/payments",
    }),
  }),
  "payment.flagged": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["orderId"],
    render: (d) => ({
      title: "A payment needs checking",
      body: "A payment didn't match its order and was put on hold. No access was granted.",
      href: `/admin/payments/${d.orderId}`,
    }),
  }),
  "document.reviewed": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["documentType", "status"],
    render: (d) => ({
      title: "Document reviewed",
      body: `Your ${d.documentType} is now marked ${d.status}.`,
      href: "/documents",
    }),
  }),
  "application.deadline": type({
    channels: ["in_app", "email"],
    category: "reminders",
    fields: ["universityName", "courseName", "days", "deadline", "applicationId"],
    render: (d) => ({
      title: d.days === "1" ? "Application deadline tomorrow" : `Application deadline in ${d.days} days`,
      body: `${d.universityName}, ${d.courseName}: the deadline is ${d.deadline}.`,
      href: `/command-center/${d.applicationId}`,
    }),
  }),
  "uni.shortlist_updated": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["count"],
    render: (d) => ({
      title: "Your university shortlist was updated",
      body: `Your counsellor updated your shortlist. It now has ${d.count} course${d.count === "1" ? "" : "s"}.`,
      href: "/university-finder/shortlist",
    }),
  }),
  "service.updated": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["serviceName", "status", "requestId"],
    render: (d) => ({
      title: "Service request update",
      body: `Your ${d.serviceName} request is now ${d.status}.`,
      href: `/services/${d.requestId}`,
    }),
  }),
  "mock.result_ready": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["testName", "attemptId"],
    render: (d) => ({
      title: "Results ready",
      body: `Your estimated results for ${d.testName} are ready.`,
      href: `/mock-tests/attempts/${d.attemptId}`,
    }),
  }),
  "speaking.result_ready": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["testName", "attemptId"],
    render: (d) => ({
      title: "Results ready",
      body: `Your estimated results for ${d.testName} are ready.`,
      href: `/speaking/${d.attemptId}`,
    }),
  }),
  "internship.offer": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["programme", "expiresAt", "applicationId"],
    render: (d) => ({
      title: "Internship offer",
      body: `You've been offered a place on ${d.programme}. Please reply by ${d.expiresAt}.`,
      href: `/internships/applications/${d.applicationId}`,
    }),
  }),
  "internship.update": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["programme", "message"],
    render: (d) => ({ title: d.programme, body: d.message, href: "/internships" }),
  }),
  "certificate.issued": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["programme"],
    render: (d) => ({
      title: "Certificate issued",
      body: `Your certificate for ${d.programme} is ready.`,
      href: "/internships",
    }),
  }),
  "support.ticket_created": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["ticketId", "hours"],
    render: (d) => ({
      title: "We've got your question",
      body: `A counsellor will reply within ${d.hours} hours. You can follow it under Ask Archie.`,
      href: `/ai-assistant/tickets/${d.ticketId}`,
    }),
  }),
  "support.replied": type({
    channels: ["in_app", "email"],
    category: null,
    fields: ["ticketId"],
    render: (d) => ({
      title: "Reply from our team",
      body: "A counsellor replied to your question.",
      href: `/ai-assistant/tickets/${d.ticketId}`,
    }),
  }),
  "account.notice": type({
    channels: ["in_app"],
    category: null,
    fields: ["title", "message"],
    render: (d) => ({ title: d.title, body: d.message, href: null }),
  }),
  "product.update": type({
    channels: ["in_app", "email"],
    category: "updates",
    fields: ["title", "message"],
    render: (d) => ({ title: d.title, body: d.message, href: "/dashboard" }),
  }),
} as const;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;
export type NotificationData<T extends NotificationType> = Record<(typeof NOTIFICATION_TYPES)[T]["fields"][number], string>;

export function isNotificationType(value: string): value is NotificationType {
  return Object.hasOwn(NOTIFICATION_TYPES, value);
}

/** Renders a type with its data. Missing or extra fields are a programming error. */
export function renderNotification<T extends NotificationType>(kind: T, data: NotificationData<T>): NotificationContent {
  const definition: TypeDefinition<string> = NOTIFICATION_TYPES[kind];
  const record: Record<string, string> = data;
  for (const field of definition.fields) {
    if (typeof record[field] !== "string") throw new Error(`Notification ${kind} is missing ${field}`);
  }
  const content = definition.render(record);
  // Values come from our own code, but trim to sensible lengths anyway.
  return { title: content.title.slice(0, 120), body: content.body.slice(0, 1_000), href: content.href };
}

/** The email for a notification: plain text with a link back to the site. */
export function renderEmail(content: NotificationContent, appUrl: string, name: string): { subject: string; text: string } {
  const lines = [`Hi ${name},`, "", content.body];
  if (content.href) lines.push("", `${appUrl}${content.href}`);
  lines.push("", "You can change which emails you get in Notifications on your account.");
  return { subject: content.title, text: lines.join("\n") };
}

/** Notification page copy. Parents follow their child's progress, so theirs says so (the list itself is the same). */
export function notificationCopy(role: string): { description: string; empty: string } {
  return role === "parent"
    ? { description: "Updates about your child's applications, sessions and payments.", empty: "Updates about your child's sessions, payments and applications will appear here." }
    : { description: "Updates on your applications, bookings and requests.", empty: "Updates about your bookings, payments and applications will appear here." };
}
