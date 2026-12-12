import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage } from "@/components/layout/legal-page";
import { LEGAL_LOCATION, LEGAL_NAME, PRIVACY_EMAIL } from "@/config/legal";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Terms of Use",
  description:
    "The rules for using The Admission Architect website and its free tools, including accounts, under-18s, fair use, our content and the limits of our guidance.",
  path: "/terms",
});

/*
 * Covers the Phase 0 site only (no payments, bookings or internships yet).
 * No governing-law clause on purpose: that needs legal advice (R12, SRD 11 gate 8).
 * Update LEGAL_LAST_UPDATED and CURRENT_TERMS_VERSION with any change.
 */
const SECTIONS = [
  {
    id: "about",
    heading: "About these terms",
    body: (
      <p>
        These terms are an agreement between you and {LEGAL_NAME}, based in {LEGAL_LOCATION}. By using this website or creating an
        account, you agree to them. Our <Link href="/privacy">Privacy Policy</Link> explains how we handle your information.
      </p>
    ),
  },
  {
    id: "who-can-use",
    heading: "Who can use the site",
    body: (
      <p>
        Anyone can use the free tools. You must be at least 13 to create an account. If you&apos;re under 18, a parent or guardian
        must approve your account before you can pay, upload documents, book sessions or join internships.
      </p>
    ),
  },
  {
    id: "your-account",
    heading: "Your account",
    body: (
      <ul>
        <li>Give accurate details and keep them up to date.</li>
        <li>Keep your password private. You&apos;re responsible for what happens in your account.</li>
        <li>Tell us straight away at <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a> if you think someone else has used it.</li>
        <li>We may suspend or close an account that breaks these terms or puts other people at risk.</li>
      </ul>
    ),
  },
  {
    id: "guidance-not-guarantees",
    heading: "Our guidance is not a guarantee",
    body: (
      <ul>
        <li>Universities decide admissions and governments decide visas. We can&apos;t guarantee an offer or a visa.</li>
        <li>The cost calculator gives estimates. Real costs depend on where and how you live.</li>
        <li>
          The free IELTS test is practice. Its score is a guide, not an official IELTS result, and we aren&apos;t connected with the
          organisations that run IELTS.
        </li>
        <li>The AI assistant can make mistakes. Check important details with us or with the university before you act.</li>
      </ul>
    ),
  },
  {
    id: "fair-use",
    heading: "Using the site fairly",
    body: (
      <>
        <p>Please don&apos;t:</p>
        <ul>
          <li>break the law, or harm, harass or pretend to be someone else;</li>
          <li>try to get into accounts or parts of the site you aren&apos;t allowed to use;</li>
          <li>use bots or scripts to copy content, send forms or get around usage limits;</li>
          <li>upload or send anything harmful, such as viruses.</li>
        </ul>
      </>
    ),
  },
  {
    id: "our-content",
    heading: "Our content",
    body: (
      <p>
        The guides, tests and other content on this site belong to {LEGAL_NAME} or the people who license them to us. You can use them
        for your own study planning, but not copy or sell them.
      </p>
    ),
  },
  {
    id: "paid-services",
    heading: "Paid services",
    body: <p>Everything on the site is free at the moment. If we add paid services, we&apos;ll show their terms and prices before you pay.</p>,
  },
  {
    id: "changes",
    heading: "Changes to the site and these terms",
    body: (
      <p>
        We may change or pause parts of the site. If we change these terms, we&apos;ll update the date at the top. If the change is
        important, we&apos;ll tell you before it applies.
      </p>
    ),
  },
  {
    id: "contact",
    heading: "Contact us",
    body: (
      <p>
        Email <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a> or use our <Link href="/contact">contact form</Link>.
      </p>
    ),
  },
] as const;

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Use"
      intro={<p>These terms explain the rules for using the {LEGAL_NAME} website and its free tools. Please read them before you create an account.</p>}
      sections={SECTIONS}
    />
  );
}
