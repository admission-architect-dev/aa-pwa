import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { buttonClassName } from "@/components/ui/button";

const FILTERS = [
  { name: "action", label: "Action", placeholder: "Starts with, e.g. payment." },
  { name: "targetId", label: "Target ID", placeholder: "e.g. a user or payment ID" },
  { name: "actorId", label: "Actor ID", placeholder: "The ID of who did it" },
] as const;

/** The audit log's three filters, each with a visible label. Same field names as before. */
export function AuditFilters({ values }: { values: { action: string; targetId: string; actorId: string } }) {
  return (
    <form className="mt-6 flex flex-wrap items-end gap-3" role="search" aria-label="Filter the audit log">
      {FILTERS.map((filter) => (
        <label key={filter.name} className={`${LABEL_CLASS} w-full sm:w-64`}>
          {filter.label}
          <input name={filter.name} defaultValue={values[filter.name]} placeholder={filter.placeholder} className={inputClassName()} />
        </label>
      ))}
      <button type="submit" className={buttonClassName({ variant: "secondary" })}>
        Filter
      </button>
    </form>
  );
}
