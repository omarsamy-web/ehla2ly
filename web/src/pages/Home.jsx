import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useI18n } from '../i18n.jsx';
import { num } from '../format.js';
import { Badge, ErrorNote, Field, Rating } from '../components/ui.jsx';
import { LogoMark } from '../components/Logo.jsx';

// Tahrir Square, central Cairo: used until the visitor shares their location
const CAIRO = { lat: 30.0444, lng: 31.2357 };

export default function Home() {
  const { t, lang } = useI18n();
  const [pos, setPos] = useState(CAIRO);
  const [located, setLocated] = useState(false);
  const [radius, setRadius] = useState('10');
  const [city, setCity] = useState('');
  const [shops, setShops] = useState(null);
  const [error, setError] = useState(null);
  const [geoMsg, setGeoMsg] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const q = new URLSearchParams({ lat: pos.lat, lng: pos.lng, radiusKm: radius });
      if (city.trim()) q.set('city', city.trim());
      setShops(await api(`/shops/nearby?${q}`));
    } catch (e) { setError(e); setShops([]); }
  }, [pos, radius, city]);

  useEffect(() => { load(); }, [load]);

  const locate = () => {
    if (!navigator.geolocation) { setGeoMsg(t('home.noGeo')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocated(true); setGeoMsg(''); },
      () => setGeoMsg(t('home.geoDenied')),
      { timeout: 8000 },
    );
  };

  const shopName = (s) => (lang === 'ar' ? s.name_ar : s.name_en || s.name_ar);

  return (
    <div className="stack">
      <section className="hero">
        <LogoMark className="hero-mark" />
        <h1>{t('home.title')}</h1>
        <p className="hero-sub">{t('home.sub')}</p>
        <div className="search">
          <Field label={t('home.city')}>
            <input id="city" name="city" value={city} onChange={(e) => setCity(e.target.value)} placeholder={t('home.cityPlaceholder')} />
          </Field>
          <Field label={t('home.radius')}>
            <select id="radius" name="radius" value={radius} onChange={(e) => setRadius(e.target.value)}>
              {[3, 5, 10, 20, 50].map((r) => <option key={r} value={r}>{t('home.km', { n: num(r, lang) })}</option>)}
            </select>
          </Field>
          <button className="btn" onClick={locate}>📍 {located ? t('home.located') : t('home.useLocation')}</button>
        </div>
        {(geoMsg || !located) && <p className="muted small" style={{ marginTop: '0.75rem' }}>{geoMsg || t('home.defaultArea')}</p>}
      </section>

      <div className="list-head">
        <h2>{t('nav.shops')}</h2>
        {shops && shops.length > 0 && <span className="muted small">{t('home.count', { n: num(shops.length, lang) })}</span>}
      </div>

      <ErrorNote error={error} />
      {shops === null ? (
        <div className="grid" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="skeleton" />)}</div>
      ) : shops.length === 0 && !error ? (
        <div className="empty">
          <div className="icon" aria-hidden="true">💈</div>
          <strong>{t('home.empty')}</strong>
          <button className="btn btn-ghost btn-sm" onClick={() => setRadius('50')} disabled={radius === '50'}>{t('home.widen')}</button>
        </div>
      ) : (
        <div className="grid" aria-live="polite">
          {shops.map((s) => (
            <Link key={s.id} to={`/shops/${s.id}`} className="card link shop-card">
              <span className="avatar sq" aria-hidden="true">{shopName(s).trim().charAt(0)}</span>
              <div style={{ minWidth: 0 }}>
                <div className="card-title">
                  <h3>{shopName(s)}</h3>
                  {s.featured && <Badge tone="accent">{t('home.featured')}</Badge>}
                </div>
                <p className="muted small" style={{ margin: 0 }}>{[s.city, s.address].filter(Boolean).join(' · ') || '—'}</p>
              </div>
              <div className="meta">
                <Rating value={s.avg_rating} count={s.review_count} />
                <Badge>{t('home.away', { n: num(s.distance_km, lang, 1) })}</Badge>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
