import Image from "next/image";
import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { TAGLINE } from "@/config/contact";
import { getJoinLink } from "@/features/auth/server/join-link";

import { joinLabel } from "./home-hero";

export function HomeCallToAction() {
  // While sign-up is closed the waitlist sits just above, so this offers a conversation instead.
  const join = getJoinLink();
  const { signUpOpen } = join;
  return (
    <section aria-labelledby="home-cta-title" className="mx-auto max-w-content px-4 pb-6 sm:px-6">
      <div className="grid overflow-hidden rounded-[32px] bg-brand md:grid-cols-2">
        <div className="flex flex-col justify-center gap-5 px-6 py-12 sm:px-12 sm:py-16">
          <h2 id="home-cta-title" className="text-[clamp(30px,4vw,46px)] leading-[1.1] font-extrabold tracking-[-0.02em] text-white">
            {TAGLINE}
          </h2>
          <p className="max-w-[460px] text-[1.0625rem] leading-relaxed text-on-brand-muted">
            {signUpOpen
              ? "Create your free account and get your first next steps in minutes."
              : "Talk to our team, or ask the AI assistant about studying abroad."}
          </p>
          <div className="flex flex-wrap gap-3">
            {signUpOpen ? (
              <>
                <Link href={join.href} className={buttonClassName({ variant: "gold", size: "lg" })}>
                  {joinLabel(join)}
                </Link>
                <Link href="/contact" className={buttonClassName({ variant: "outline-inverse", size: "lg" })}>
                  Book a free call
                </Link>
              </>
            ) : (
              <>
                <Link href="/contact" className={buttonClassName({ variant: "gold", size: "lg" })}>
                  Talk to us
                </Link>
                <Link href="/assistant" className={buttonClassName({ variant: "outline-inverse", size: "lg" })}>
                  Ask the AI assistant
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="relative min-h-[280px] sm:min-h-[360px]">
          <Image src="/images/aa-grad.jpg" alt="Graduates celebrating" fill sizes="(min-width: 768px) 600px, 100vw" className="object-cover" />
        </div>
      </div>
    </section>
  );
}
