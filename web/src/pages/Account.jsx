import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, setToken } from '../api';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { money, num } from '../format.js';
import { Badge, ErrorNote, Field, Notice, Progress, Spinner, Stat, useAction } from '../components/ui.jsx';

function OpenShop({ onDone }) {
  const { t } = useI18n();
  const [f, setF] = useState({ nameAr: '', nameEn: '', city: '', address: '', lat: '', lng: '', phone: '' });
  const a = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setF((x) => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })));
  const submit = (e) => {
    e.preventDefault();
    a.run(async () => {
      await api('/shops', { method: 'POST', body: { nameAr: f.nameAr, nameEn: f.nameEn || undefined, city: f.city || undefined, address: f.address || undefined, phone: f.phone || undefined, lat: Number(f.lat), lng: Number(f.lng) } });
      onDone();
    });
  };
  return (
    <form className="card form" onSubmit={submit}>
      <h2>{t('account.openShop')}</h2>
      <p className="muted">{t('account.openShopSub')}</p>
      <div className="form-row">
        <Field label={t('shop.nameAr')}><input id="nameAr" name="nameAr" value={f.nameAr} onChange={set('nameAr')} required /></Field>
        <Field label={t('shop.nameEn')}><input id="nameEn" name="nameEn" dir="ltr" value={f.nameEn} onChange={set('nameEn')} /></Field>
      </div>
      <div className="form-row">
        <Field label={t('home.city')}><input id="shopCity" name="shopCity" value={f.city} onChange={set('city')} /></Field>
        <Field label={t('shop.address')}><input id="address" name="address" value={f.address} onChange={set('address')} /></Field>
      </div>
      <div className="form-row">
        <Field label={t('shop.lat')}><input id="lat" name="lat" dir="ltr" inputMode="decimal" value={f.lat} onChange={set('lat')} required /></Field>
        <Field label={t('shop.lng')}><input id="lng" name="lng" dir="ltr" inputMode="decimal" value={f.lng} onChange={set('lng')} required /></Field>
        <div className="field" style={{ alignSelf: 'end' }}><button type="button" className="btn btn-ghost" onClick={locate}>{t('home.useLocation')}</button></div>
      </div>
      <ErrorNote error={a.error} />
      <button className="btn" disabled={a.busy || !f.nameAr || !f.lat || !f.lng}>{t('account.createShop')}</button>
    </form>
  );
}

/** Shown until the user proves the number with an SMS code. */
function PhoneCard({ onDone }) {
  const { t } = useI18n();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const a = useAction();
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api('/auth/phone/verify', { method: 'POST', body: { code } }); onDone(); }); }}>
      <h2>{t('account.verifyPhone')}</h2>
      <p className="muted small">{t('account.verifyPhoneHint')}</p>
      <ErrorNote error={a.error} />
      {sent && (
        <Field label={t('auth.code')}>
          <input className="otp-input" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
        </Field>
      )}
      {sent
        ? <button className="btn" disabled={a.busy || code.length !== 6}>{t('account.verifyPhone')}</button>
        : <button type="button" className="btn" disabled={a.busy} onClick={() => a.run(async () => { await api('/auth/phone/request', { method: 'POST' }); setSent(true); })}>{t('account.sendCode')}</button>}
    </form>
  );
}

function PasswordCard({ hasPassword, onDone }) {
  const { t } = useI18n();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [saved, setSaved] = useState(false);
  const a = useAction();
  const submit = (e) => {
    e.preventDefault();
    setSaved(false);
    a.run(async () => {
      const r = await api('/auth/password', { method: 'POST', body: { current: hasPassword ? current : undefined, password: next } });
      if (r?.token) setToken(r.token); // other devices are signed out; this one gets a fresh token
      setCurrent(''); setNext(''); setSaved(true); onDone();
    });
  };
  return (
    <form className="card form" onSubmit={submit}>
      <div>
        <h2>{t('account.password')}</h2>
        <p className="muted small">{hasPassword ? t('account.passwordSet') : t('account.passwordNone')}</p>
      </div>
      {hasPassword && (
        <Field label={t('account.currentPassword')}>
          <input id="currentPassword" type="password" dir="ltr" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </Field>
      )}
      <Field label={t('account.newPassword')} hint={t('auth.passwordHint', { n: 8 })}>
        <input id="newPassword" type="password" dir="ltr" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
      </Field>
      <ErrorNote error={a.error} />
      {saved && <Notice>{t('account.passwordSaved')}</Notice>}
      <button className="btn" disabled={a.busy || next.length < 8 || (hasPassword && !current)}>{t('account.savePassword')}</button>
    </form>
  );
}

export default function Account() {
  const { t, lang } = useI18n();
  const { user, refresh, signOut } = useAuth();
  const [ref, setRef] = useState(null);
  const [credits, setCredits] = useState(null);
  const [loyal, setLoyal] = useState(null);
  const [fav, setFav] = useState(null);
  const [copied, setCopied] = useState(false);
  const [created, setCreated] = useState(false);

  useEffect(() => {
    api('/referrals/me').then(setRef).catch(() => {});
    api('/credits/me').then(setCredits).catch(() => {});
    api('/loyalty/mine').then(setLoyal).catch(() => {});
    api('/favourites').then(setFav).catch(() => {});
  }, []);

  const link = ref ? `${window.location.origin}/register?ref=${ref.code}` : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <h1>{user.name || t('account.title')}</h1>
        <p className="muted ltr">{user.phone} · <Badge>{t('role.' + user.role)}</Badge></p>
      </div>

      <section className="grid">
        <div className="card stack-sm">
          <h2>{t('account.refer')}</h2>
          {!ref ? <Spinner /> : (
            <>
              <p className="muted">{ref.creditPerReferralPiasters > 0 ? t('account.referSub', { amount: money(ref.creditPerReferralPiasters, lang) }) : t('account.referSubNone')}</p>
              <div className="row"><code className="badge" style={{ fontSize: '18px', letterSpacing: '0.08em' }}>{ref.code}</code><button className="btn btn-ghost btn-sm" onClick={copy}>{copied ? t('account.copied') : t('account.copyLink')}</button></div>
              <p className="small muted ltr" style={{ wordBreak: 'break-all' }}>{link}</p>
              <p className="small muted">{t('account.referStats', { joined: num(ref.joined, lang), rewarded: num(ref.rewarded, lang) })}</p>
            </>
          )}
        </div>
        <Stat label={t('account.credit')} value={credits ? money(credits.balancePiasters, lang) : '…'} sub={t('account.creditHint')} />
      </section>

      <section className="stack">
        <h2>{t('account.loyalty')}</h2>
        {!loyal ? <Spinner /> : loyal.accounts.length === 0 && loyal.vouchers.length === 0 ? <p className="muted">{t('account.noLoyalty')}</p> : (
          <div className="grid">
            {loyal.accounts.map((a) => (
              <div key={a.shop_id} className="card stack-sm">
                <div className="card-title"><h3>{lang === 'ar' ? a.name_ar : a.name_en || a.name_ar}</h3>{!a.enabled && <Badge>{t('account.paused')}</Badge>}</div>
                <Progress value={a.progress} max={a.required} tone="ok" />
                <span className="small muted">{t('shop.progress', { n: num(a.progress, lang), total: num(a.required, lang) })}</span>
              </div>
            ))}
            {loyal.vouchers.map((v) => (
              <Link key={v.id} to={`/shops/${v.shop_id}`} className="card link"><Badge tone="ok">{t('account.voucher')}</Badge><p className="small muted">{t('account.voucherUse')}</p></Link>
            ))}
          </div>
        )}
      </section>

      {fav && (fav.shops.length > 0 || fav.barbers.length > 0) && (
        <section className="stack"><h2>{t('account.favourites')}</h2>
          <div className="grid">{fav.shops.map((s) => <Link key={s.id} to={`/shops/${s.id}`} className="card link"><h3>{lang === 'ar' ? s.name_ar : s.name_en || s.name_ar}</h3><p className="muted small">{s.city}</p></Link>)}</div>
        </section>
      )}

      {user.phone_verified === false && <PhoneCard onDone={refresh} />}
      <PasswordCard hasPassword={!!user.has_password} onDone={refresh} />
      {user.role === 'client' && !created && <OpenShop onDone={async () => { await refresh(); setCreated(true); }} />}
      {created && <Notice>{t('account.shopCreated')}</Notice>}
      <button className="btn btn-ghost btn-block signout-mobile" onClick={signOut}>{t('nav.logout')}</button>
      <button className="btn btn-plain btn-sm" onClick={async () => { try { await api('/auth/logout-all', { method: 'POST' }); } finally { signOut(); } }}>{t('account.logoutAll')}</button>
    </div>
  );
}
