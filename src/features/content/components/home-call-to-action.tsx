import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { getJoinLink } from "@/features/auth/server/join-link";

const SECONDARY_LINK =
  "inline-flex min-h-12 items-center rounded-lg px-6 font-semibold text-surface underline-offset-4 hover:underline";

export function HomeCallToAction() {
  // While sign-up is closed the waitlist sits just above, so this offers a conversation instead.
  const { signUpOpen } = getJoinLink();
  return (
    <section aria-labelledby="home-cta-title" className="mx-auto max-w-content px-4 sm:px-6">
      <div className="flex flex-col items-start gap-6 rounded-card bg-ink px-6 py-10 text-surface sm:px-10 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <h2 id="home-cta-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
            {signUpOpen ? "Ready to start your plan?" : "Have a question first?"}
          </h2>
          <p className="mt-2 text-line">
            {signUpOpen
              ? "Create an account to save your progress and keep your plan in one place."
              : "Talk to our team, or ask the AI assistant about studying abroad."}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {signUpOpen ? (
            <Link href="/register" className={buttonClassName({ size: "lg" })}>
              Create an account
            </Link>
          ) : (
            <Link href="/contact" className={buttonClassName({ size: "lg" })}>
              Talk to us
            </Link>
          )}
          <Link href={signUpOpen ? "/contact" : "/assistant"} className={SECONDARY_LINK}>
            {signUpOpen ? "Talk to us" : "Ask the AI assistant"}
          </Link>
        </div>
      </div>
    </section>
  );
}
