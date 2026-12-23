import { StartSpeakingButton } from "./speaking-controls";

export const PART2_TITLE = "Speaking Part 2: cue card practice";

/** What a student can start on the Speaking page. */
export function SpeakingOptions({ showFull }: { showFull: boolean }) {
  return (
    <div className="flex flex-wrap gap-4">
      <div className="rounded-card border border-line bg-surface p-5">
        <h2 className="font-bold">{PART2_TITLE}</h2>
        <p className="mt-1 max-w-sm text-ink-muted">
          This is one part of the three-part IELTS Speaking test. You get one cue card: plan for a minute, then speak for up to two.
        </p>
        <div className="mt-3"><StartSpeakingButton mode="part2" label="Practise Part 2" /></div>
      </div>
      {showFull ? (
        <div className="rounded-card border border-line bg-surface p-5">
          <h2 className="font-bold">Full Speaking test</h2>
          <p className="mt-1 max-w-sm text-ink-muted">All three parts, about 11 to 14 minutes. Part of Speaking premium.</p>
          <div className="mt-3"><StartSpeakingButton mode="full" label="Start a full test" /></div>
        </div>
      ) : null}
    </div>
  );
}
