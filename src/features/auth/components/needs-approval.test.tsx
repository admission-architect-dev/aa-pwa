import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/features/document-vault/server/actions", () => ({ deleteDocument: vi.fn(), getDocumentLink: vi.fn(), reviewDocument: vi.fn(), shareDocument: vi.fn() }));
vi.mock("@/features/profiles/server/actions", () => ({ removePhoto: vi.fn(), updatePersonalDetails: vi.fn() }));
vi.mock("@/features/bookings/server/actions", () => ({}));
vi.mock("@/features/payments/server/actions", () => ({ sandboxPay: vi.fn(), startCheckout: vi.fn() }));
vi.mock("@/features/internships/server/actions", () => ({}));

import { BookSlotButton } from "@/features/bookings/components/booking-forms";
import { UploadButton } from "@/features/document-vault/components/document-controls";
import { ApplyForm } from "@/features/internships/components/internship-forms";
import { BuyForm } from "@/features/payments/components/checkout-controls";
import { PhotoUploader } from "@/features/profiles/components/personal-details-form";

import { GuardianBannerView } from "./guardian-banner";
import { isWaitingForParent, NEEDS_APPROVAL, NeedsApprovalNote } from "./needs-approval";

const APPROVAL = "Needs a parent&#x27;s approval first";

describe("waiting for a parent", () => {
  it("only pending_guardian_consent counts as waiting", () => {
    expect(isWaitingForParent("pending_guardian_consent")).toBe(true);
    for (const status of ["active", "suspended", null, undefined]) expect(isWaitingForParent(status)).toBe(false);
    expect(NEEDS_APPROVAL).toBe("Needs a parent's approval first");
  });

  it("the note says why and links to /guardian with a 44 px target", () => {
    const html = renderToStaticMarkup(<NeedsApprovalNote id="x" />);
    expect(html).toContain('id="x"');
    expect(html).toContain(APPROVAL);
    expect(html).toMatch(/<a(?=[^>]*href="\/guardian")(?=[^>]*min-h-11)[^>]*>/);
  });

  it("the banner is a warning with an icon, readable text and an Ask button", () => {
    const html = renderToStaticMarkup(<GuardianBannerView />);
    expect(html).toContain("bg-warning-soft");
    expect(html).toContain("border-warning/40");
    expect(html).toMatch(/aria-hidden="true"[^>]*>!</);
    expect(html).toContain("A parent or guardian needs to approve your account");
    expect(html).not.toContain("text-sm text-ink\"");
    expect(html).toMatch(/<a[^>]*href="\/guardian"[^>]*>Ask a parent or guardian<\/a>/);
  });
});

describe("blocked actions are disabled up front", () => {
  it("document Upload", () => {
    const open = renderToStaticMarkup(<UploadButton typeKey="passport" slot={1} label="Upload" maxMb={10} />);
    expect(open).not.toContain(APPROVAL);
    expect(open).not.toMatch(/<input[^>]*\sdisabled=""/);
    const waiting = renderToStaticMarkup(<UploadButton typeKey="passport" slot={1} label="Upload" maxMb={10} waitingForParent />);
    expect(waiting).toMatch(/<input(?=[^>]*\sdisabled="")(?=[^>]*aria-describedby="upload-approval-passport-1")[^>]*>/);
    expect(waiting).toContain('id="upload-approval-passport-1"');
    expect(waiting).toContain(APPROVAL);
    expect(waiting).toContain('aria-disabled="true"');
  });

  it("the Upload button keeps its width when a message sits under it", () => {
    const html = renderToStaticMarkup(<UploadButton typeKey="cv" slot={1} label="Upload" maxMb={10} />);
    expect(html).toMatch(/^<span class="[^"]*flex-col[^"]*items-start/);
  });

  it("profile photo", () => {
    const html = renderToStaticMarkup(<PhotoUploader hasPhoto={false} waitingForParent />);
    expect(html).toMatch(/<input(?=[^>]*\sdisabled="")(?=[^>]*aria-describedby="photo-approval")[^>]*>/);
    expect(html).toContain(APPROVAL);
    expect(renderToStaticMarkup(<PhotoUploader hasPhoto={false} />)).not.toContain(APPROVAL);
  });

  it("Book a session", () => {
    const html = renderToStaticMarkup(<BookSlotButton mentorId="m" sessionTypeId="s" startAt="2026-12-10T10:00:00Z" label="Thu 10 Dec, 15:00" hasCredit={false} waitingForParent describedBy="book-approval" />);
    expect(html).toMatch(/<button(?=[^>]*\sdisabled="")(?=[^>]*aria-describedby="book-approval")[^>]*>/);
    const open = renderToStaticMarkup(<BookSlotButton mentorId="m" sessionTypeId="s" startAt="2026-12-10T10:00:00Z" label="Thu 10 Dec, 15:00" hasCredit={false} />);
    expect(open).not.toMatch(/<button[^>]*\sdisabled=""/);
  });

  it("Buy", () => {
    const html = renderToStaticMarkup(<BuyForm productId="p1" prices={[{ currency: "PKR", label: "Rs 5,000" }]} waitingForParent />);
    expect(html).toMatch(/<button(?=[^>]*type="submit")(?=[^>]*\sdisabled="")(?=[^>]*aria-describedby="buy-approval-p1")[^>]*>/);
    expect(html).toContain(APPROVAL);
    expect(renderToStaticMarkup(<BuyForm productId="p1" prices={[{ currency: "PKR", label: "Rs 5,000" }]} />)).not.toContain(APPROVAL);
  });
});

describe("internship apply form", () => {
  it("labels the statement box, and keeps the programme's question as written", () => {
    const html = renderToStaticMarkup(<ApplyForm programmeId="p" questions={["Why do you want to join?"]} cvOptions={[]} />);
    expect(html).toContain("Your statement (at least 50 characters)");
    expect(html).toMatch(/<label[^>]*>Why do you want to join\?<textarea[^>]*name="answer0"/);
  });
});
