import type { StimulusTable } from "../server/engine.model";

/** Writing Task 1 data as a real table. Wide tables scroll sideways inside their box, never the page. */
export function DataTable({ title, table }: { title: string; table: StimulusTable }) {
  return (
    <figure className="mt-4">
      <div className="overflow-x-auto rounded-card border border-line" tabIndex={0} role="region" aria-label={title}>
        <table className="w-full border-collapse bg-surface text-[0.9375rem]">
          <caption className="border-b border-line px-3 py-2 text-left font-bold">{title}</caption>
          <thead>
            <tr>
              {table.columns.map((column, index) => (
                <th key={index} scope="col" className={`border-b border-line bg-canvas px-3 py-2 font-bold ${index === 0 ? "text-left" : "text-right"}`}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-line last:border-0">
                {row.map((cell, index) =>
                  index === 0 ? <th key={index} scope="row" className="px-3 py-2 text-left font-semibold">{cell}</th> : <td key={index} className="px-3 py-2 text-right tabular-nums">{cell}</td>,
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note ? <figcaption className="mt-1 text-sm text-ink-muted">{table.note}</figcaption> : null}
    </figure>
  );
}
