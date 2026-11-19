export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex min-h-[50dvh] max-w-content items-center justify-center px-4"
    >
      <span
        aria-hidden="true"
        className="size-8 animate-spin rounded-full border-4 border-line border-t-brand"
      />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
