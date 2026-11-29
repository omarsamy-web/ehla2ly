import { useState } from 'react';
import { useI18n } from '../i18n.jsx';

export function Spinner() {
  const { t } = useI18n();
  return <div className="muted center pad" role="status">{t('loading')}</div>;
}

/** Shows a backend error code in the user's language. */
export function ErrorNote({ error, onRetry }) {
  const { t } = useI18n();
  if (!error) return null;
  const code = error.code || String(error);
  const msg = t('err.' + code, {}, t('err.server_error'));
  if (!onRetry) return <div className="alert alert-error" role="alert">{msg}</div>;
  return (
    <div className="alert alert-error alert-row" role="alert">
      <span>{msg}</span>
      <button type="button" className="btn btn-sm" onClick={onRetry}>{t('retry')}</button>
    </div>
  );
}

export function Notice({ children, tone = 'ok' }) {
  return <div className={`alert alert-${tone}`} role="status">{children}</div>;
}

export function Stars({ value, onChange, size = 'md' }) {
  const v = Math.round(value || 0);
  return (
    <span className={`stars stars-${size}`} role={onChange ? 'radiogroup' : 'img'} aria-label={`${v} / 5`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button type="button" key={n} className={n <= v ? 'on' : ''} onClick={() => onChange(n)} aria-label={`${n}`} role="radio" aria-checked={n === v}>★</button>
        ) : (
          <span key={n} className={n <= v ? 'on' : ''} aria-hidden="true">★</span>
        ),
      )}
    </span>
  );
}

export function Rating({ value, count }) {
  const { t, lang } = useI18n();
  if (!count) return <span className="muted small">{t('noReviews')}</span>;
  return (
    <span className="rating">
      <Stars value={value} size="sm" />
      <strong>{Number(value).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { maximumFractionDigits: 1 })}</strong>
      <span className="muted small">({count})</span>
    </span>
  );
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

export function Progress({ value, max = 100, tone }) {
  const w = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  return (
    <div className={`progress ${tone || ''}`} role="progressbar" aria-valuenow={Math.round(w)} aria-valuemin="0" aria-valuemax="100">
      <div style={{ width: `${w}%` }} />
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  // Arrow keys move between tabs (roving tabindex), as in the WAI-ARIA tabs pattern.
  const onKey = (e) => {
    const i = tabs.findIndex((x) => x.id === value);
    const rtl = document.documentElement.dir === 'rtl';
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    if (e.key === 'Home' || e.key === 'End' || step) {
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + step + tabs.length) % tabs.length;
      onChange(tabs[next].id);
      e.currentTarget.querySelectorAll('[role=tab]')[next]?.focus();
    }
  };
  return (
    <div className="tabs" role="tablist" onKeyDown={onKey}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" role="tab" tabIndex={value === tab.id ? 0 : -1} aria-selected={value === tab.id} className={value === tab.id ? 'active' : ''} onClick={() => onChange(tab.id)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/** Runs an async action and tracks busy and error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try { return await fn(); } catch (e) { setError(e); return undefined; } finally { setBusy(false); }
  };
  return { busy, error, run, setError };
}

export function Stat({ label, value, sub }) {
  return (
    <div className="stat">
      <div className="muted small">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="muted small">{sub}</div>}
    </div>
  );
}
