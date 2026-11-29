import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { cairoDay, fmtDateTime, fmtTime, money, num, safeUrl } from '../format.js';
import { LogoMark } from '../components/Logo.jsx';
import { Badge, ErrorNote, Field, Notice, Progress, Rating, Spinner, useAction } from '../components/ui.jsx';

export default function Shop() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const nav = useNavigate();

  const [shop, setShop] = useState(null);
  const [error, setError] = useState(null);
  const [loyalty, setLoyalty] = useState(null);
  const [mine, setMine] = useState(null); // loyalty progress and vouchers
  const [credits, setCredits] = useState(0);
  const [reviews, setReviews] = useState({});

  const [services, setServices] = useState([]);
  const [barberId, setBarberId] = useState(null);
  const [date, setDate] = useState(cairoDay(1));
  const [slots, setSlots] = useState(null);
  const [slot, setSlot] = useState('');
  const [method, setMethod] = useState('cash');
  const [promo, setPromo] = useState('');
  const [useVoucher, setUseVoucher] = useState(false);
  const [useCredits, setUseCredits] = useState(false);
  const [done, setDone] = useState(null);
  const book = useAction();

  useEffect(() => {
    api(`/shops/${id}`).then(setShop).catch(setError);
    api(`/shops/${id}/loyalty`).then(setLoyalty).catch(() => {});
  }, [id]);

  useEffect(() => {
    if (!user) return;
    api('/loyalty/mine').then(setMine).catch(() => {});
    api('/credits/me').then((c) => setCredits(c.balancePiasters)).catch(() => {});
  }, [user]);

  const chosen = useMemo(() => (shop?.services || []).filter((s) => services.includes(Number(s.id))), [shop, services]);
  const subtotal = chosen.reduce((a, s) => a + s.price_piasters, 0);
  const minutes = chosen.reduce((a, s) => a + s.duration_min, 0);

  useEffect(() => {
    setSlot('');
    setSlots(null);
    if (!barberId || !services.length || !date) return;
    let live = true;
    api(`/barbers/${barberId}/availability?date=${date}&serviceIds=${services.join(',')}`)
      .then((r) => live && setSlots(r.slots))
      .catch(() => live && setSlots([]));
    return () => { live = false; };
  }, [barberId, services, date]);

  useEffect(() => {
    if (barberId && !reviews[barberId]) api(`/barbers/${barberId}/reviews`).then((r) => setReviews((x) => ({ ...x, [barberId]: r }))).catch(() => {});
  }, [barberId, reviews]);

  if (error) return <ErrorNote error={error} />;
  if (!shop) return <Spinner />;

  const name = lang === 'ar' ? shop.name_ar : shop.name_en || shop.name_ar;
  const account = mine?.accounts?.find((a) => Number(a.shop_id) === Number(id));
  const voucher = mine?.vouchers?.find((v) => Number(v.shop_id) === Number(id));
  const toggle = (sid) => setServices((s) => (s.includes(sid) ? s.filter((x) => x !== sid) : [...s, sid]));

  const confirm = () => {
    if (!user) { nav('/login', { state: { from: `/shops/${id}` } }); return; }
    book.run(async () => {
      const body = { barberId, serviceIds: services, startsAt: slot, paymentMethod: method };
      if (useVoucher && voucher) body.voucherId = Number(voucher.id);
      else {
        if (promo.trim()) body.promoCode = promo.trim();
        if (useCredits) body.useCredits = true;
      }
      setDone(await api('/bookings', { method: 'POST', body }));
    });
  };

  if (done) {
    return (
      <div className="page-narrow stack" style={{ margin: '0 auto' }}>
        <Notice>{done.status === 'pending_payment' ? t('book.pendingPayment') : t('book.confirmed')}</Notice>
        <div className="card stack-sm">
          <h2>{name}</h2>
          <p>{fmtDateTime(done.starts_at, lang)}</p>
          <p><strong>{money(done.total_piasters, lang)}</strong> · {done.payment_method === 'online' && done.total_piasters > 0 ? t('book.online') : t('book.cash')}</p>
          {done.discount_piasters > 0 && <p className="muted small">{t('book.saved', { amount: money(done.discount_piasters + done.credit_piasters, lang) })}</p>}
          {done.payment && safeUrl(done.payment.paymentUrl) && (
            <>
              <p className="muted small">{t('book.payWithin')}</p>
              <a className="btn" href={safeUrl(done.payment.paymentUrl)} target="_blank" rel="noreferrer">{t('book.payNow')}</a>
            </>
          )}
          <Link className="btn btn-ghost" to="/bookings">{t('book.viewBookings')}</Link>
        </div>
      </div>
    );
  }

  const ready = barberId && services.length && slot;
  const barber = shop.barbers.find((b) => Number(b.id) === barberId);

  return (
    <div className="stack">
      <div className={`hero shop-hero stack-sm cv${Number(id) % 4}`}>
        <LogoMark className="hero-mark" />
        <div className="row between">
          <h1>{name}</h1>
          <Rating value={shop.avg_rating} count={shop.review_count} />
        </div>
        <p className="muted">{[shop.city, shop.address].filter(Boolean).join(' · ')}</p>
        <div className="row">
          <a className="btn btn-ghost btn-sm" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${shop.lat},${shop.lng}`}>{t('shop.openMap')}</a>
          {loyalty?.enabled && <Badge tone="ok">{t('shop.loyaltyOn', { n: num(loyalty.visits_required, lang) })}</Badge>}
        </div>
        {loyalty?.enabled && account && (
          <div className="stack-sm">
            <Progress value={account.progress} max={account.required} tone="ok" />
            <span className="small muted">{t('shop.progress', { n: num(account.progress, lang), total: num(account.required, lang) })}</span>
          </div>
        )}
        {voucher && <Notice>{t('shop.voucherReady')}</Notice>}
      </div>

      <section className="step">
        <h2>{t('book.step1').replace(/^[0-9]+[.\s]+/, '')}</h2>
        {shop.services.length === 0 ? <p className="muted">{t('book.noServices')}</p> : (
          <div className="stack-sm">
            {shop.services.map((s) => {
              const on = services.includes(Number(s.id));
              return (
                <label key={s.id} className={`option ${on ? 'on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(Number(s.id))} />
                  <span className="grow">{lang === 'ar' ? s.name_ar : s.name_en || s.name_ar}<br /><span className="muted small">{t('book.minutes', { n: num(s.duration_min, lang) })}</span></span>
                  <strong>{money(s.price_piasters, lang)}</strong>
                </label>
              );
            })}
          </div>
        )}
      </section>

      <section className="step">
        <h2>{t('book.step2').replace(/^[0-9]+[.\s]+/, '')}</h2>
        {shop.barbers.length === 0 ? <p className="muted">{t('book.noBarbers')}</p> : (
          <div className="grid">
            {shop.barbers.map((b) => (
              <label key={b.id} className={`option ${barberId === Number(b.id) ? 'on' : ''}`}>
                <input type="radio" name="barber" checked={barberId === Number(b.id)} onChange={() => setBarberId(Number(b.id))} />
                <span className="grow"><strong>{b.name || t('book.barber')}</strong><br /><Rating value={b.avg_rating} count={b.review_count} /></span>
              </label>
            ))}
          </div>
        )}
        {barber && reviews[barberId]?.length > 0 && (
          <details style={{ marginTop: '12px' }}>
            <summary className="muted">{t('book.reviews')}</summary>
            <div className="stack-sm" style={{ marginTop: '8px' }}>
              {reviews[barberId].slice(0, 5).map((r) => (
                <div key={r.id} className="card"><Rating value={r.stars} count={1} /> <span className="muted small">{r.client_name}</span>{r.comment && <p>{r.comment}</p>}</div>
              ))}
            </div>
          </details>
        )}
      </section>

      <section className="step">
        <h2>{t('book.step3').replace(/^[0-9]+[.\s]+/, '')}</h2>
        <Field label={t('book.date')}>
          <input id="date" name="date" type="date" min={cairoDay(0)} value={date} onChange={(e) => setDate(e.target.value)} style={{ maxWidth: 220 }} />
        </Field>
        <div style={{ marginTop: '12px' }}>
          {!barberId || !services.length ? <p className="muted">{t('book.pickFirst')}</p> : slots === null ? <Spinner /> : slots.length === 0 ? <p className="muted">{t('book.noSlots')}</p> : (
            <div className="slots" role="radiogroup" aria-label={t('book.step3').replace(/^[0-9]+[.\s]+/, '')}>
              {slots.map((s) => <button key={s} type="button" role="radio" aria-checked={slot === s} className={`chip ${slot === s ? 'on' : ''}`} onClick={() => setSlot(s)}>{fmtTime(s, lang)}</button>)}
            </div>
          )}
        </div>
      </section>

      {ready && (
        <section className="step stack">
          <h2>{t('book.step4').replace(/^[0-9]+[.\s]+/, '')}</h2>
          <div className="grid">
            <label className={`option ${method === 'cash' ? 'on' : ''}`}>
              <input type="radio" name="pay" checked={method === 'cash'} onChange={() => setMethod('cash')} />
              <span className="grow"><strong>{t('book.cash')}</strong><br /><span className="muted small">{t('book.cashHint')}</span></span>
            </label>
            <label className={`option ${method === 'online' ? 'on' : ''}`}>
              <input type="radio" name="pay" checked={method === 'online'} onChange={() => setMethod('online')} />
              <span className="grow"><strong>{t('book.online')}</strong><br /><span className="muted small">{t('book.onlineHint')}</span></span>
            </label>
          </div>
          {voucher && (
            <label className="check"><input type="checkbox" checked={useVoucher} onChange={(e) => setUseVoucher(e.target.checked)} /> {t('book.useVoucher')}</label>
          )}
          {!useVoucher && (
            <div className="form-row">
              <Field label={t('book.promo')}><input id="promo" name="promo" spellCheck={false} dir="ltr" value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} /></Field>
              {credits > 0 && (
                <label className="check" style={{ alignSelf: 'end', paddingBottom: '12px' }}>
                  <input type="checkbox" checked={useCredits} onChange={(e) => setUseCredits(e.target.checked)} /> {t('book.useCredits', { amount: money(credits, lang) })}
                </label>
              )}
            </div>
          )}
          <div className="summary">
            <div className="line"><span>{t('book.services')}</span><span>{chosen.length}</span></div>
            <div className="line"><span>{t('book.duration')}</span><span>{t('book.minutes', { n: num(minutes, lang) })}</span></div>
            <div className="line"><span>{t('book.when')}</span><span>{fmtDateTime(slot, lang)}</span></div>
            <div className="line total"><span>{t('book.total')}</span><span>{useVoucher ? money(0, lang) : money(subtotal, lang)}</span></div>
            {!useVoucher && (promo || useCredits) && <p className="muted small">{t('book.discountsNote')}</p>}
          </div>
          <ErrorNote error={book.error} />
          <div className="sticky-cta"><button className="btn btn-lg btn-block" onClick={confirm} disabled={book.busy}>{user ? t('book.confirm') : t('book.loginToBook')}</button></div>
        </section>
      )}
    </div>
  );
}
