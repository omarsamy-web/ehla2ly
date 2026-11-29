import { BadRequestException } from '@nestjs/common';

/** Accepts 12 or "12" (the API returns ids as strings, so clients send them back that way). */
export function toId(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isSafeInteger(v) && v > 0) return v;
  if (typeof v === 'string' && /^[1-9]\d{0,15}$/.test(v)) return Number(v);
  return undefined;
}

/** Optional text with a length limit. Returns null when absent; rejects non-strings and over-long text. */
export function text(v: unknown, max: number, field = 'text'): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || v.length > max) throw new BadRequestException(`invalid_${field}`);
  return v.trim() || null;
}

/** First name plus the initial of the next word: "Mona Ali Hassan" becomes "Mona A.". */
export function publicName(name: string | null): string {
  const w = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '—';
  return w.length > 1 ? `${w[0]} ${[...w[1]][0]}.` : w[0];
}
