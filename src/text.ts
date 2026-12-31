const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapes text for HTML templates; restored save text must never become markup. */
export function escapeHtml(value: string | number): string { return String(value).replace(/[&<>"']/g, c => ENTITIES[c]); }
export const upper = (text: string) => text[0].toUpperCase() + text.slice(1);
/** Hull to a tenth, the same on every screen. A damaged ship never reads as full, nor one still afloat as 0. */
export function hullText(hull: number, max: number): string {
  if (hull <= 0) return '0';
  if (hull >= max) return String(max);
  // The nudge keeps 179.59999999999 at 179.6.
  return String(Math.min((max * 10 - 1) / 10, Math.max(1, Math.floor(hull * 10 + 1e-6)) / 10));
}
/** What a repair adds, matching the two hulls `hullText` shows. A sliver is named, never rounded to nothing. */
export function hullGainText(before: number, after: number, max: number): string {
  if (after - before < .1 - 1e-6) return '+0.1 hull or less';
  return `+${Math.round((Number(hullText(after, max)) - Number(hullText(before, max))) * 10) / 10} hull`;
}
