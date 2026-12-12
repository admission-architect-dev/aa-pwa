import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage } from "@/components/layout/legal-page";
import { LEGAL_LOCATION, LEGAL_NAME, PRIVACY_EMAIL } from "@/config/legal";
import { COOKIE_LIST } from "@/features/legal/cookie-list";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description:
    "What personal information The Admission Architect collects, why we collect it, who we share it with, how long we keep it, and the choices and rights you have.",
  path: "/privacy",
});

/*
 * SRD 5.4. Describes only what the site does today (Phase 0): every cookie,
 * provider and retention period below is checked against the code. Update this
 * page, LEGAL_LAST_UPDATED and CURRENT_TERMS_VERSION together. Legal review is
 * still required before launch (SRD 11 gate 8, R12).
 */
const mail = <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>;


const SECTIONS = [
  {
    id: "who-we-are",
    heading: "Who we are",
    body: (
      <p>
        {LEGAL_NAME} is a study-abroad service based in {LEGAL_LOCATION}. We decide how your personal information is used on this
        website. For any privacy question or request, email {mail}.
      </p>
    ),
  },
  {
    id: "what-we-collect",
    heading: "What we collect",
    body: (
      <>
        <p>We only collect what each part of the site needs:</p>
        <ul>
          <li>
            <strong>Waitlist and enquiries:</strong> your name, email, where you want to study, anything you write to us, and whether
            you agreed to be contacted and to receive news.
          </li>
          <li>
            <strong>Accounts:</strong> your name, email, date of birth, country of residence, the version of these terms you accepted,
            and your password (stored only in scrambled form we can&apos;t read). If you sign in with Google, we receive your name,
            email and profile picture from Google.
          </li>
          <li>
            <strong>Parents and guardians:</strong> if a student is under 18, the parent or guardian&apos;s name and email, and their
            approval.
          </li>
          <li>
            <strong>Free IELTS test:</strong> your answers, your score and when you took the test.
          </li>
          <li>
            <strong>AI assistant:</strong> the questions you type. We don&apos;t keep a history of your conversations.
          </li>
          <li>
            <strong>Security:</strong> your IP address, browser type, approximate country and sign-in times, used to protect accounts
            and stop abuse. We keep a record of important account actions, such as password resets.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "how-we-use-it",
    heading: "How we use it",
    body: (
      <ul>
        <li>To answer your enquiry and tell you when Admission Architect opens for your destination.</li>
        <li>To run your account, show your test results and answer your questions.</li>
        <li>To keep the site and your account secure, including limits that stop automated abuse.</li>
        <li>To send you news and offers, only if you said yes. You can unsubscribe from any of these emails with one click.</li>
      </ul>
    ),
  },
  {
    id: "who-we-share-it-with",
    heading: "Who we share it with",
    body: (
      <>
        <p>We don&apos;t sell your personal information. Our team sees the enquiries you send so we can reply. We also use these service providers, who handle data only to provide their service to us:</p>
        <ul>
          <li>MongoDB Atlas, which stores our database.</li>
          <li>Our website hosting provider, which runs the site.</li>
          <li>Resend, which sends our emails.</li>
          <li>Groq, which writes the AI assistant&apos;s answers from the questions you type.</li>
          <li>Cloudflare Turnstile, which checks that forms are filled in by people, not bots.</li>
          <li>Google, only if you choose to sign in with Google.</li>
        </ul>
        <p>Some of these providers store data outside Pakistan. We share information with authorities only when the law requires it.</p>
      </>
    ),
  },
  {
    id: "how-long-we-keep-it",
    heading: "How long we keep it",
    body: (
      <ul>
        <li>A free IELTS test taken without an account is deleted 30 days after you start it.</li>
        <li>Your account details are kept until you ask us to delete your account.</li>
        <li>
          If you ask us to delete your account, we close it straight away and erase your personal information within 30 days, except
          records the law requires us to keep.
        </li>
        <li>Waitlist and enquiry details are deleted when you ask us to.</li>
      </ul>
    ),
  },
  {
    id: "your-choices",
    heading: "Your choices and rights",
    body: (
      <>
        <p>
          You can ask us for a copy of your information, ask us to correct it or delete it, and stop marketing emails at any time.
          Email {mail} and we&apos;ll reply as soon as we can.
        </p>
        <p>If you live in the UK or the European Union, you can also complain to your local data protection authority.</p>
      </>
    ),
  },
  {
    id: "young-people",
    heading: "Young people",
    body: (
      <p>
        You must be at least 13 to create an account. If you&apos;re under 18, a parent or guardian must approve your account before
        you can pay, upload documents, book sessions or join internships.
      </p>
    ),
  },
  {
    id: "cookies",
    heading: "Cookies",
    body: (
      <>
        <p>
          We use only the cookies the site needs to work. We don&apos;t use advertising or tracking cookies, so we don&apos;t ask for
          cookie consent. If that changes, we&apos;ll ask you first.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <caption className="sr-only">Cookies and browser storage this site uses</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-4 font-semibold">Name</th>
                <th scope="col" className="py-2 pr-4 font-semibold">What it does</th>
                <th scope="col" className="py-2 font-semibold">How long</th>
              </tr>
            </thead>
            <tbody>
              {COOKIE_LIST.map((cookie) => (
                <tr key={cookie.name} className="border-b border-line align-top">
                  <td className="py-2 pr-4 font-mono text-xs">{cookie.name}</td>
                  <td className="py-2 pr-4">{cookie.purpose}</td>
                  <td className="py-2">{cookie.lasts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>On secure connections, some cookie names start with <span className="font-mono text-sm">__Secure-</span>.</p>
      </>
    ),
  },
  {
    id: "security",
    heading: "How we protect it",
    body: (
      <p>
        The site only works over encrypted connections. Passwords are stored in scrambled form, admin accounts need a second sign-in
        step, and access to personal information is limited to the people who need it.
      </p>
    ),
  },
  {
    id: "changes",
    heading: "Changes to this policy",
    body: (
      <p>
        If we change this policy, we&apos;ll update the date at the top. If the change matters to how we use your information,
        we&apos;ll tell you before it applies. See also our <Link href="/terms">Terms of Use</Link>.
      </p>
    ),
  },
] as const;

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <p>
          This policy explains what personal information {LEGAL_NAME} collects when you use this website, why we collect it, who we
          share it with and the choices you have.
        </p>
      }
      sections={SECTIONS}
    />
  );
}
