const TZ = 'Africa/Cairo';
// One digit system on the whole screen: Western digits (0-9) in both languages, so inputs and text never mix.
const loc = (lang) => (lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');

export const money = (piasters, lang) =>
  `${(Number(piasters || 0) / 100).toLocaleString(loc(lang), { maximumFractionDigits: 2 })} ${lang === 'ar' ? 'ج.م' : 'EGP'}`;

export const fmtDateTime = (iso, lang) =>
  new Intl.DateTimeFormat(loc(lang), { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

export const fmtTime = (iso, lang) =>
  new Intl.DateTimeFormat(loc(lang), { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

export const fmtDate = (iso, lang) =>
  new Intl.DateTimeFormat(loc(lang), { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

/** YYYY-MM-DD in Cairo, n days from now. */
export const cairoDay = (n = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(Date.now() + n * 86400000));

export const monthStart = () => cairoDay(0).slice(0, 8) + '01';
export const num = (n, lang, digits = 0) => Number(n ?? 0).toLocaleString(loc(lang), { maximumFractionDigits: digits });
export const pct = (n, lang) => (n === null || n === undefined ? '–' : `${num(n, lang, 0)}%`);

/** Only https links may be opened from API data (blocks javascript: and data: URLs). */
export const safeUrl = (u) => { try { return new URL(u).protocol === 'https:' ? u : null; } catch { return null; } };
