import { WaitlistForm } from "./waitlist-form";

/** Launch waitlist on the home page (SRD Phase 0). */
export function HomeWaitlist() {
  return (
    <section id="waitlist" aria-labelledby="home-waitlist-title" className="mx-auto max-w-content scroll-mt-20 px-4 pb-16 sm:px-6 md:pb-22">
      <div className="grid gap-8 rounded-[24px] border border-accent-line bg-accent-soft p-6 sm:p-10 lg:grid-cols-2">
        <div className="max-w-md">
          <p className="text-[0.8125rem] font-bold tracking-[0.14em] text-gold-ink uppercase">Waitlist</p>
          <h2 id="home-waitlist-title" className="mt-3 text-[1.875rem] leading-[1.15] font-extrabold tracking-[-0.02em] text-brand sm:text-[2.375rem]">
            Be first through the door
          </h2>
          <p className="mt-3 text-ink-muted">
            Join the waitlist and we&apos;ll tell you when Admission Architect opens for your destination.
          </p>
        </div>
        <WaitlistForm />
      </div>
    </section>
  );
}
