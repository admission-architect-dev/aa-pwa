import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { cookies } from "next/headers";
import { connection } from "next/server";

import { EmptyState } from "@/components/feedback/empty-state";
import { buttonClassName } from "@/components/ui/button";
import { getJoinLink } from "@/features/auth/server/join-link";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getServerDeps } from "@/lib/server-deps";

import { getGuestAttemptSummary, getSampleAttemptView } from "../server/sample-attempts";
import { getOwnSampleReview } from "../server/sample-claim";
import { getLiveSampleForm } from "../server/sample-queries";
import { findPublicForm } from "../server/sample-reads";
import { SampleIntro } from "./sample-intro";
import { SampleScore } from "./sample-result";
import { ClaimSamplePrompt, SampleReviewList } from "./sample-review";
import { SampleTest } from "./sample-test";

const counsellorLink = (
  <Link href="/contact?utm_source=ielts-sample" className="font-semibold text-brand-strong">
    Talk to a counsellor
  </Link>
);

/** The page's one h1 when the test itself can't be shown (what a visitor without an attempt, or a crawler, sees). */
function UnavailableHeading() {
  return <h1 className="mb-6 text-3xl font-bold tracking-tight text-balance sm:text-4xl">Free IELTS Reading test</h1>;
}

function Wrapped({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-content px-4 py-12 sm:px-6">{children}</div>;
}

async function Content() {
  const deps = getServerDeps();
  await prepareDatabase(deps);
  const jar = await cookies();
  const user = await getCurrentUser();
  const cookieReader = { get: (name: string) => jar.get(name)?.value };
  const view = await getSampleAttemptView(cookieReader, user, deps);

  if (user && !view) {
    const guest = await getGuestAttemptSummary(cookieReader, deps);
    if (guest) {
      return (
        <Wrapped>
          <ClaimSamplePrompt startedAt={guest.startedAt} finished={guest.status === "submitted"} />
        </Wrapped>
      );
    }
  }

  if (view?.status === "in_progress") {
    const form = await findPublicForm(view.formId);
    if (form) return <SampleTest form={form} attempt={view} />;
  }
  if (view?.status === "submitted") {
    const join = getJoinLink();
    const review = view.owned && user ? await getOwnSampleReview(user.id) : null;
    return (
      <Wrapped>
        <SampleScore score={view.score} />
        {review ? <SampleReviewList review={review} /> : null}
        {!user ? (
          <div className="mt-8 max-w-prose">
            <h2 className="text-xl font-bold">See what you got right</h2>
            <p className="mt-1 text-ink-muted">
              {join.signUpOpen
                ? "Create a free account on this device to unlock the correct answers and explanations."
                : "Correct answers and explanations come with a free account. Accounts open soon: join the waitlist to hear first."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={join.signUpOpen ? "/register" : join.href} className={buttonClassName({ size: "lg" })}>
                {join.signUpOpen ? "Create a free account" : join.label}
              </Link>
              <Link href="/login" className={buttonClassName({ size: "lg", variant: "secondary" })}>
                Log in
              </Link>
            </div>
          </div>
        ) : null}
      </Wrapped>
    );
  }
  const form = await getLiveSampleForm();
  if (!form) {
    return (
      <Wrapped>
        <UnavailableHeading />
        <EmptyState title="The free IELTS sample is coming soon" description="Our teachers are finalising the questions. A counsellor can help with your test preparation in the meantime." action={counsellorLink} />
      </Wrapped>
    );
  }
  return <SampleIntro minutes={form.minutes} questionCount={form.questions.length} />;
}

/** MOCK-13: what this visitor sees depends on their own attempt, so it renders per request. */
export async function SamplePage() {
  await connection();
  try {
    return await Content();
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event: "mock.sample_unavailable", error: error instanceof Error ? error.message : "unknown" }));
    return (
      <Wrapped>
        <UnavailableHeading />
        <EmptyState title="We can't load the test right now" description="Your saved answers are safe. Please try again in a few minutes." action={counsellorLink} />
      </Wrapped>
    );
  }
}
