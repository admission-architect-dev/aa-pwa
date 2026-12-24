import type { BuiltChart } from "../practice-test-file";

/**
 * A simple bar chart. The bars run sideways with the label and the exact value in
 * normal text, so it reads well on a phone and a screen reader gets it as a list.
 */
export function BarChart({ chart }: { chart: BuiltChart }) {
  const highest = Math.max(...chart.values, 1);
  return (
    <figure className="mt-4 rounded-card border border-line bg-surface p-4">
      <figcaption className="font-bold">{chart.title}</figcaption>
      <ul aria-label={`Bar chart: ${chart.title}`} className="mt-3 flex flex-col gap-3">
        {chart.labels.map((label, index) => {
          const value = chart.values[index] ?? 0;
          return (
            <li key={label} className="grid grid-cols-[minmax(4rem,auto)_1fr_auto] items-center gap-3">
              <span className="font-semibold">{label}<span className="sr-only">:</span></span>
              <span aria-hidden="true" className="h-6 rounded-sm bg-canvas">
                <span className="block h-full rounded-sm bg-brand" style={{ width: `${(value / highest) * 100}%` }} />
              </span>
              <span className="text-right font-bold tabular-nums">{new Intl.NumberFormat("en-GB").format(value)}</span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
