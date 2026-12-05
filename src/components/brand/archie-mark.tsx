/**
 * Archie's mark (Concept A, "Arch bubble"): a speech bubble with an arched top and a star.
 * Decorative only: whatever it sits next to carries the words ("Ask Archie").
 *
 * - navy:   navy bubble, gold star (light backgrounds)
 * - light:  white bubble, gold star (navy backgrounds)
 * - onGold: navy bubble, white star (the gold button)
 */
export type ArchieTone = "navy" | "light" | "onGold";

const NAVY = "#0F3152";
const GOLD = "#CFA96E";
const WHITE = "#FFFFFF";

const COLOURS: Record<ArchieTone, { bubble: string; star: string }> = {
  navy: { bubble: NAVY, star: GOLD },
  light: { bubble: WHITE, star: GOLD },
  onGold: { bubble: NAVY, star: WHITE },
};

export function ArchieMark({ size = 24, tone = "navy", className }: { size?: number; tone?: ArchieTone; className?: string }) {
  const { bubble, star } = COLOURS[tone];
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false" className={className}>
      <path d="M12 30a20 20 0 0 1 40 0v16a8 8 0 0 1-8 8H25l-10 8v-8.6A4 4 0 0 1 12 50Z" fill={bubble} />
      <path d="M32 23C32.88 30.37 35.63 33.12 43 34C35.63 34.88 32.88 37.63 32 45C31.12 37.63 28.37 34.88 21 34C28.37 33.12 31.12 30.37 32 23Z" fill={star} />
    </svg>
  );
}
