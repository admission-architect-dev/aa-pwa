import { WaitlistForm } from "./waitlist-form";

/** Launch waitlist on the home page (SRD Phase 0). */
export function HomeWaitlist() {
  return (
    <section id="waitlist" aria-labelledby="home-waitlist-title" className="mx-auto max-w-content scroll-mt-20 px-4 py-14 sm:px-6">
      <div className="grid gap-8 rounded-card border border-line bg-surface p-6 sm:p-10 lg:grid-cols-2">
        <div className="max-w-md">
          <h2 id="home-waitlist-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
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
