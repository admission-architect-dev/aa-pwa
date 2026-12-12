import Link from "next/link";

import { BrandMark } from "@/components/layout/brand-mark";
import { CONTACT, SOCIAL_LINKS, type SocialNetwork, TAGLINE } from "@/config/contact";
import { FOOTER_NAV, LEGAL_NAV } from "@/constants/navigation";

const LINK = "inline-flex min-h-11 items-center text-on-brand-muted no-underline hover:text-surface hover:underline";

function SocialIcon({ network }: { network: SocialNetwork }) {
  switch (network) {
    case "instagram":
      return (
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
        </svg>
      );
    case "linkedin":
      return (
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
          <rect x="2" y="2" width="20" height="20" rx="4" fill="currentColor" />
          <rect x="6" y="10" width="2.6" height="8" fill="#0B2540" />
          <circle cx="7.3" cy="6.9" r="1.5" fill="#0B2540" />
          <path d="M10.6 10h2.5v1.2c.4-.7 1.3-1.4 2.7-1.4 2.6 0 3.2 1.6 3.2 3.8V18h-2.6v-3.9c0-1-.1-2.2-1.4-2.2-1.4 0-1.7 1-1.7 2.1v4h-2.7z" fill="#0B2540" />
        </svg>
      );
    case "facebook":
      return (
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10" fill="currentColor" />
          <path d="M13.4 22v-7.2h2.4l.4-2.8h-2.8v-1.8c0-.8.2-1.4 1.4-1.4h1.5V6.3c-.3 0-1.1-.1-2.1-.1-2.1 0-3.6 1.3-3.6 3.7V12H8.2v2.8h2.4V22z" fill="#0B2540" />
        </svg>
      );
    case "tiktok":
      return (
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 3v11a4 4 0 1 1-4-4M14 3c.5 3 2.5 5 5 5" />
        </svg>
      );
  }
}

/** Compact public footer (approved content, docs/design/README.md): no destinations column; one link to the hub. */
export function PublicFooter() {
  return (
    <footer className="bg-brand-strong text-sm text-on-brand-muted">
      <div className="mx-auto flex max-w-content flex-wrap justify-between gap-x-12 gap-y-8 px-4 pt-10 sm:px-6">
        <div className="flex max-w-sm min-w-0 flex-[1_1_280px] flex-col gap-3">
          <BrandMark tone="dark" className="self-start" />
          <p>{TAGLINE}</p>
          <div className="flex flex-col">
            <a href={`mailto:${CONTACT.email}`} className={`${LINK} self-start`}>
              {CONTACT.email}
            </a>
            {/* Phone and WhatsApp share one line (review 2026-12-03). */}
            <p className="flex flex-wrap items-center gap-x-4" data-testid="footer-phone-line">
              <a href={CONTACT.phoneHref} className={`${LINK} whitespace-nowrap`}>
                {CONTACT.phone}
              </a>
              <a href={CONTACT.whatsappHref} target="_blank" rel="noopener noreferrer" className={`${LINK} font-bold whitespace-nowrap text-accent hover:text-accent`}>
                WhatsApp us
              </a>
            </p>
          </div>
          <ul className="flex gap-2">
            {SOCIAL_LINKS.map((social) => (
              <li key={social.network}>
                <a
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`The Admission Architect on ${social.label}`}
                  title={social.label}
                  className="inline-flex size-11 items-center justify-center rounded-[10px] bg-white/8 text-surface hover:bg-white/16"
                >
                  <SocialIcon network={social.network} />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="grid flex-[2_1_480px] grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-6">
          {FOOTER_NAV.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <h2 className="mb-1 text-xs font-bold tracking-[0.1em] text-surface uppercase">{group.title}</h2>
              <ul className="flex flex-col">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className={LINK}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>

      <div className="mx-auto mt-8 flex max-w-content flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-white/12 px-4 py-4 text-[0.8125rem] sm:px-6">
        <p>
          © The Admission Architect
        </p>
        <nav aria-label="Legal">
          <ul className="flex flex-wrap gap-x-5">
            {LEGAL_NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={LINK}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
