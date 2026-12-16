import "server-only";

/**
 * Loads every file that defines a model, so the index job covers all of them.
 * tests/integration/sync-indexes.test.ts fails if a new model isn't listed here.
 */
import "@/features/applications/server/application.model";
import "@/features/auth/server/email-verification";
import "@/features/bookings/server/booking.model";
import "@/features/client-forms/server/client-form.model";
import "@/features/document-vault/server/document.model";
import "@/features/help/server/help.model";
import "@/features/internships/server/internship.model";
import "@/features/lab/server/lab.model";
import "@/features/content/server/article.model";
import "@/features/cost/server/cost-rate-table.model";
import "@/features/knowledge-base/server/kb-chunk.model";
import "@/features/leads/server/lead-assignment";
import "@/features/leads/server/lead.model";
import "@/features/mock-engine/server/engine.model";
import "@/features/mock-tests/server/mock.model";
import "@/features/notifications/server/notification.model";
import "@/features/notifications/server/push";
import "@/features/payments/server/payment.model";
import "@/features/profiles/server/privacy.model";
import "@/features/psychometric/server/psy.model";
import "@/features/profiles/server/profile.model";
import "@/features/service-requests/server/service.model";
import "@/features/settings/server/setting.model";
import "@/features/university-finder/server/catalogue-import.model";
import "@/features/university-finder/server/catalogue-visibility.model";
import "@/features/university-finder/server/university.model";
import "@/features/speaking-ai/server/speaking.model";
import "@/features/support/server/support.model";
import "@/features/test-prep-tutor/server/tutor.model";
import "@/lib/audit/audit-entry.model";
import "@/lib/auth/auth-indexes";
import "@/lib/auth/guardian.model";
import "@/lib/auth/mfa.model";
import "@/lib/auth/revoked-sessions";
import "@/lib/auth/user.model";
import "@/lib/guard/spend.model";
import "@/lib/rate-limit/rate-limit";
