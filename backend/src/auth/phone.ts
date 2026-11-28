/** Accepts 010xxxxxxxx, 2010xxxxxxxx, +2010xxxxxxxx; returns +20 format or null. */
export function normalizeEgyptPhone(input: string): string | null {
  const d = String(input ?? '').replace(/[\s\-()]/g, '');
  let local: string;
  if (/^\+20\d{10}$/.test(d)) local = d.slice(3);
  else if (/^20\d{10}$/.test(d)) local = d.slice(2);
  else if (/^0\d{10}$/.test(d)) local = d.slice(1);
  else return null;
  return /^(10|11|12|15)\d{8}$/.test(local) ? `+20${local}` : null;
}
