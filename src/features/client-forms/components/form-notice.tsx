/** R149: says why a form can't be signed right now. Not an error: the reader has nothing to fix. */
export function FormNotice({ children }: { children: string }) {
  return <p className="max-w-prose rounded-card border border-accent-line bg-accent-soft p-4 text-ink">{children}</p>;
}
