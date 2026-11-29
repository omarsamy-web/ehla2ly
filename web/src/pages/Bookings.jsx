import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useI18n } from '../i18n.jsx';
import { fmtDateTime, fmtTime, money, safeUrl } from '../format.js';
import { Badge, ErrorNote, Notice, Spinner, Stars, useAction } from '../components/ui.jsx';

const TONE = { booked: 'primary', pending_payment: 'warn', in_service: 'primary', completed: 'ok', cancelled: 'err', no_show: 'err' };

function Review({ booking, onDone }) {
  const { t } = useI18n();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const a = useAction();
  const submit = () => a.run(async () => {
    await api(`/bookings/${booking.id}/review`, { method: 'POST', body: { stars, comment: comment || undefined } });
    onDone(t('bookings.thanks'));
  });
  return (
    <div className="card stack-sm" style={{ background: 'var(--soft)' }}>
      <strong>{t('bookings.rate', { name: booking.barber_name || '' })}</strong>
      <Stars value={stars} onChange={setStars} />
      <textarea aria-label={t('bookings.comment')} placeholder={t('bookings.comment')} value={comment} onChange={(e) => setComment(e.target.value)} />
      <ErrorNote error={a.error} />
      <button className="btn btn-sm" disabled={!stars || a.busy} onClick={submit}>{t('bookings.sendReview')}</button>
    </div>
  );
}

function Rebook({ booking, onDone }) {
  const { t, lang } = useI18n();
  const [info, setInfo] = useState(null);
  const a = useAction();
  useEffect(() => { a.run(async () => setInfo(await api(`/bookings/${booking.id}/rebook`))); /* eslint-disable-next-line */ }, [booking.id]);
  const pick = (slot) => a.run(async () => {
    await api('/bookings', { method: 'POST', body: { barberId: info.barberId, serviceIds: info.serviceIds, startsAt: slot } });
    onDone(t('bookings.rebooked'));
  });
  return (
    <div className="card stack-sm" style={{ background: 'var(--soft)' }}>
      <strong>{t('bookings.nextFree')}</strong>
      <ErrorNote error={a.error} />
      {!info ? <Spinner /> : info.nextSlots.length === 0 ? <p className="muted">{t('book.noSlots')}</p> : (
        <div className="chips">{info.nextSlots.map((s) => <button key={s} className="chip" onClick={() => pick(s)} disabled={a.busy}>{fmtDateTime(s, lang)}</button>)}</div>
      )}
    </div>
  );
}

function Item({ b, reload, flash }) {
  const { t, lang } = useI18n();
  const [panel, setPanel] = useState(null);
  const a = useAction();
  const future = new Date(b.starts_at) > new Date();
  const cancelable = ['booked', 'pending_payment'].includes(b.status) && future;

  const cancel = () => window.confirm(t('bookings.confirmCancel')) && a.run(async () => {
    const r = await api(`/bookings/${b.id}/cancel`, { method: 'PATCH' });
    flash(r.refund === 'issued' ? t('bookings.cancelledRefund') : t('bookings.cancelled'));
    reload();
  });
  const confirm = () => a.run(async () => {
    const r = await api(`/bookings/${b.id}/confirm`, { method: 'PATCH' });
    flash(r.loyalty?.voucherEarned ? t('bookings.voucherEarned') : r.loyalty?.counted ? t('bookings.counted', { n: r.loyalty.progress, total: r.loyalty.required }) : t('bookings.confirmedVisit'));
    reload();
  });
  const pay = () => a.run(async () => {
    const p = await api(`/bookings/${b.id}/payment`);
    if (safeUrl(p.payment_url)) window.open(p.payment_url, '_blank', 'noreferrer');
  });
  const done = (msg) => { setPanel(null); flash(msg); reload(); };

  return (
    <div className="card stack-sm">
      <div className="card-title">
        <div>
          <h3>{lang === 'ar' ? b.shop_name_ar : b.shop_name_en || b.shop_name_ar}</h3>
          <p className="muted small">{t('bookings.with', { name: b.barber_name || '' })}</p>
        </div>
        <Badge tone={TONE[b.status]}>{t('status.' + b.status)}</Badge>
      </div>
      <div className="row between">
        <span>{fmtDateTime(b.starts_at, lang)} – {fmtTime(b.ends_at, lang)}</span>
        <strong>{money(b.total_piasters, lang)}</strong>
      </div>
      <ErrorNote error={a.error} />
      <div className="row">
        {b.status === 'pending_payment' && future && <button className="btn btn-sm" onClick={pay}>{t('book.payNow')}</button>}
        {cancelable && <button className="btn btn-danger btn-sm" disabled={a.busy} onClick={cancel}>{t('bookings.cancel')}</button>}
        {b.status === 'completed' && !b.client_confirmed_at && <button className="btn btn-sm" disabled={a.busy} onClick={confirm}>{t('bookings.confirmVisit')}</button>}
        {b.status === 'completed' && !b.reviewed && <button className="btn btn-ghost btn-sm" onClick={() => setPanel(panel === 'review' ? null : 'review')}>{t('bookings.review')}</button>}
        {['completed', 'cancelled'].includes(b.status) && <button className="btn btn-ghost btn-sm" onClick={() => setPanel(panel === 'rebook' ? null : 'rebook')}>{t('bookings.rebook')}</button>}
      </div>
      {panel === 'review' && <Review booking={b} onDone={done} />}
      {panel === 'rebook' && <Rebook booking={b} onDone={done} />}
    </div>
  );
}

export default function Bookings() {
  const { t } = useI18n();
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState('');

  const reload = useCallback(() => api('/bookings/mine').then(setList).catch(setError), []);
  useEffect(() => { reload(); }, [reload]);

  if (error) return <ErrorNote error={error} />;
  if (!list) return <Spinner />;
  const now = new Date();
  const upcoming = list.filter((b) => ['booked', 'pending_payment', 'in_service'].includes(b.status) && new Date(b.ends_at) > now).reverse();
  const past = list.filter((b) => !upcoming.includes(b));

  return (
    <div className="stack">
      <div className="page-head"><h1>{t('bookings.title')}</h1></div>
      {msg && <Notice>{msg}</Notice>}
      {list.length === 0 && (
        <div className="card center pad"><p className="muted">{t('bookings.empty')}</p><Link className="btn" to="/">{t('bookings.find')}</Link></div>
      )}
      {upcoming.length > 0 && <section className="stack"><h2>{t('bookings.upcoming')}</h2>{upcoming.map((b) => <Item key={b.id} b={b} reload={reload} flash={setMsg} />)}</section>}
      {past.length > 0 && <section className="stack"><h2>{t('bookings.past')}</h2>{past.map((b) => <Item key={b.id} b={b} reload={reload} flash={setMsg} />)}</section>}
    </div>
  );
}
