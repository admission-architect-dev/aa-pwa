const SCRIPT_OR_STYLE = /<(script|style)\b[^>]*>[\s\S]*?(<\/\1\s*>|$)/gi;
// Only a closed tag: ordinary text like "IELTS <7 for UK" must survive.
const TAG = /<\/?[a-z!?][^<>]*>/gi;
// Control characters except tab and newline.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Plain text from untrusted input: removes HTML tags and script/style blocks,
 * repeating until stable so nested tricks like `<scr<b>ipt>` can't survive.
 * React still escapes the result when it is displayed.
 */
export function toPlainText(value: string): string {
  let current = value.replace(CONTROL, "");
  for (let pass = 0; pass < 5; pass += 1) {
    const next = current.replace(SCRIPT_OR_STYLE, "").replace(TAG, "");
    if (next === current) break;
    current = next;
  }
  return current.trim();
}
