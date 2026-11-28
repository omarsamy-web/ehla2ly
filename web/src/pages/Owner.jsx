import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useI18n } from '../i18n.jsx';
import { cairoDay, fmtDate, monthStart, money, num } from '../format.js';
import { Badge, ErrorNote, Field, Notice, Rating, Spinner, Stat, Tabs, useAction } from '../components/ui.jsx';

const STATUS_TONE = { active: 'ok', pending: 'warn', suspended: 'err' };

function Overview({ shop, reload }) {
  const { t, lang } = useI18n();
  const [dash, setDash] = useState(null);
  const [sub, setSub] = useState(null);
  const [n, setN] = useState(shop.loyalty.visits_required);
  const a = useAction();

  useEffect(() => {
    api(`/shops/${shop.id}/dashboard?from=${monthStart()}&to=${cairoDay(0)}`).then(setDash).catch(() => setDash({ barbers: [], totalRevenuePiasters: 0, loyalty: {} }));
    api(`/shops/${shop.id}/subscription`).then(setSub).catch(() => {});
  }, [shop.id]);

  const saveLoyalty = (enabled) => a.run(async () => {
    await api(`/shops/${shop.id}/loyalty`, { method: 'PUT', body: { enabled, visitsRequired: Number(n) } });
    reload();
  });

  return (
    <div className="stack">
      {shop.status === 'pending' && <Notice tone="warn">{t('owner.pending')}</Notice>}
      {shop.status === 'suspended' && <Notice tone="warn">{t('owner.suspended')}</Notice>}

      <section className="stack">
        <h2>{t('owner.thisMonth')}</h2>
        {!dash ? <Spinner /> : (
          <>
            <div className="grid-sm">
              <Stat label={t('owner.revenue')} value={money(dash.totalRevenuePiasters, lang)} />
              <Stat label={t('owner.visits')} value={num(dash.barbers.reduce((x, b) => x + b.completed, 0), lang)} />
              <Stat label={t('owner.vouchers')} value={`${num(dash.loyalty?.vouchers_used ?? 0, lang)} / ${num(dash.loyalty?.vouchers_issued ?? 0, lang)}`} sub={t('owner.vouchersHint')} />
            </div>
            {dash.barbers.length > 0 && (
              <div className="tablebox"><table>
                <thead><tr><th>{t('owner.barber')}</th><th>{t('owner.visits')}</th><th>{t('owner.revenue')}</th><th>{t('owner.noShows')}</th><th>{t('owner.rating')}</th></tr></thead>
                <tbody>{dash.barbers.map((b) => (
                  <tr key={b.id}><td>{b.name}</td><td>{num(b.completed, lang)}</td><td>{money(b.revenue_piasters, lang)}</td><td>{num(b.no_shows, lang)}</td><td><Rating value={b.avg_rating} count={b.avg_rating ? 1 : 0} /></td></tr>
                ))}</tbody>
              </table></div>
            )}
          </>
        )}
      </section>

      <section className="card stack-sm">
        <h2>{t('owner.loyalty')}</h2>
        <p className="muted">{t('owner.loyaltySub')}</p>
        <div className="row">
          <Field label={t('owner.visitsNeeded')}><input id="visitsNeeded" name="visitsNeeded" type="number" min="2" max="50" value={n} onChange={(e) => setN(e.target.value)} style={{ width: 110 }} /></Field>
          {shop.loyalty.enabled
            ? <><Badge tone="ok">{t('owner.on')}</Badge><button className="btn btn-sm" disabled={a.busy} onClick={() => saveLoyalty(true)}>{t('save')}</button><button className="btn btn-danger btn-sm" disabled={a.busy} onClick={() => saveLoyalty(false)}>{t('owner.turnOff')}</button></>
            : <><Badge>{t('owner.off')}</Badge><button className="btn btn-sm" disabled={a.busy} onClick={() => saveLoyalty(true)}>{t('owner.turnOn')}</button></>}
        </div>
        <ErrorNote error={a.error} />
      </section>

      {sub && (
        <section className="card stack-sm">
          <h2>{t('owner.plan')}</h2>
          {sub.current
            ? <p>{lang === 'ar' ? sub.current.name_ar : sub.current.name_en || sub.current.name_ar} · {t('owner.until', { date: fmtDate(sub.current.ends_at, lang) })}</p>
            : <p className="muted">{t('owner.noPlan')}</p>}
        </section>
      )}
    </div>
  );
}

function Services({ shop, reload }) {
  const { t, lang } = useI18n();
  const [f, setF] = useState({ nameAr: '', nameEn: '', durationMin: '30', price: '' });
  const a = useAction();
  const add = (e) => {
    e.preventDefault();
    a.run(async () => {
      await api(`/shops/${shop.id}/services`, { method: 'POST', body: { nameAr: f.nameAr, nameEn: f.nameEn || undefined, durationMin: Number(f.durationMin), pricePiasters: Math.round(Number(f.price) * 100) } });
      setF({ nameAr: '', nameEn: '', durationMin: '30', price: '' });
      reload();
    });
  };
  return (
    <div className="stack">
      {shop.services.length > 0 && (
        <div className="tablebox"><table>
          <thead><tr><th>{t('owner.service')}</th><th>{t('owner.duration')}</th><th>{t('owner.price')}</th></tr></thead>
          <tbody>{shop.services.map((s) => <tr key={s.id}><td>{lang === 'ar' ? s.name_ar : s.name_en || s.name_ar}</td><td>{t('book.minutes', { n: num(s.duration_min, lang) })}</td><td>{money(s.price_piasters, lang)}</td></tr>)}</tbody>
        </table></div>
      )}
      <form className="card form" onSubmit={add}>
        <h3>{t('owner.addService')}</h3>
        <div className="form-row">
          <Field label={t('shop.nameAr')}><input id="svcAr" name="svcAr" value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} required /></Field>
          <Field label={t('shop.nameEn')}><input id="svcEn" name="svcEn" dir="ltr" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
          <Field label={t('owner.durationMin')}><input id="svcMin" name="svcMin" type="number" min="5" max="480" step="5" value={f.durationMin} onChange={(e) => setF({ ...f, durationMin: e.target.value })} required /></Field>
          <Field label={t('owner.priceEgp')}><input id="svcPrice" name="svcPrice" type="number" min="0" step="1" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} required /></Field>
        </div>
        <ErrorNote error={a.error} />
        <div><button className="btn" disabled={a.busy}>{t('owner.add')}</button></div>
      </form>
    </div>
  );
}

function Hours({ barber, reload }) {
  const { t } = useI18n();
  const first = barber.hours[0];
  const [days, setDays] = useState(barber.hours.map((h) => h.weekday));
  const [start, setStart] = useState(first?.start || '10:00');
  const [end, setEnd] = useState(first?.end || '22:00');
  const [open, setOpen] = useState(false);
  const a = useAction();
  const toggle = (d) => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]));
  const save = () => a.run(async () => {
    await api(`/barbers/${barber.id}/working-hours`, { method: 'PUT', body: { hours: days.map((weekday) => ({ weekday, start, end })) } });
    setOpen(false);
    reload();
  });
  return (
    <div className="stack-sm">
      <div className="row between">
        <span className="muted small">{barber.hours.length ? `${first.start} – ${first.end} · ${t('owner.daysCount', { n: barber.hours.length })}` : t('owner.noHours')}</span>
        <button className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)}>{t('owner.editHours')}</button>
      </div>
      {open && (
        <div className="card stack-sm" style={{ background: 'var(--soft)' }}>
          <div className="chips">{[6, 0, 1, 2, 3, 4, 5].map((d) => <button type="button" key={d} className={`chip ${days.includes(d) ? 'on' : ''}`} aria-pressed={days.includes(d)} onClick={() => toggle(d)}>{t('day.' + d)}</button>)}</div>
          <div className="form-row">
            <Field label={t('owner.from')}><input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label={t('owner.to')}><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
          <ErrorNote error={a.error} />
          <div><button className="btn btn-sm" disabled={a.busy || end <= start} onClick={save}>{t('save')}</button></div>
        </div>
      )}
    </div>
  );
}

function Barbers({ shop, reload }) {
  const { t, lang } = useI18n();
  const [f, setF] = useState({ phone: '', name: '', commissionPct: '60' });
  const a = useAction();
  const add = (e) => {
    e.preventDefault();
    a.run(async () => {
      await api(`/shops/${shop.id}/barbers`, { method: 'POST', body: { phone: f.phone, name: f.name || undefined, commissionPct: Number(f.commissionPct) } });
      setF({ phone: '', name: '', commissionPct: '60' });
      reload();
    });
  };
  return (
    <div className="stack">
      <div className="grid">
        {shop.barbers.map((b) => (
          <div key={b.id} className="card stack-sm">
            <div className="card-title"><h3>{b.name || '—'}</h3><Badge>{t('owner.commission', { n: num(b.commission_pct, lang) })}</Badge></div>
            <p className="muted small ltr">{b.phone}</p>
            <Rating value={b.avg_rating} count={b.review_count} />
            <Hours barber={b} reload={reload} />
          </div>
        ))}
      </div>
      <form className="card form" onSubmit={add}>
        <h3>{t('owner.addBarber')}</h3>
        <p className="muted small">{t('owner.addBarberHint')}</p>
        <div className="form-row">
          <Field label={t('login.phone')}><input id="barberPhone" name="barberPhone" dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
          <Field label={t('login.name')}><input id="barberName" name="barberName" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={t('owner.commissionLabel')}><input id="barberPct" name="barberPct" type="number" min="0" max="100" value={f.commissionPct} onChange={(e) => setF({ ...f, commissionPct: e.target.value })} /></Field>
        </div>
        <ErrorNote error={a.error} />
        <div><button className="btn" disabled={a.busy}>{t('owner.add')}</button></div>
      </form>
    </div>
  );
}

function Payouts({ shop }) {
  const { t, lang } = useI18n();
  const [rows, setRows] = useState(null);
  useEffect(() => { api(`/shops/${shop.id}/payouts`).then(setRows).catch(() => setRows([])); }, [shop.id]);
  if (!rows) return <Spinner />;
  if (!rows.length) return <div className="card muted">{t('owner.noPayouts')}</div>;
  return (
    <div className="tablebox"><table>
      <thead><tr><th>{t('owner.period')}</th><th>{t('owner.gross')}</th><th>{t('owner.fee')}</th><th>{t('owner.net')}</th><th>{t('owner.status')}</th></tr></thead>
      <tbody>{rows.map((p) => (
        <tr key={p.id}><td>{fmtDate(p.period_start, lang)} – {fmtDate(p.period_end, lang)}</td><td>{money(p.gross_piasters, lang)}</td><td>{money(p.fee_piasters, lang)}</td><td><strong>{money(p.net_piasters, lang)}</strong></td>
          <td><Badge tone={p.status === 'paid' ? 'ok' : 'warn'}>{t('payout.' + p.status)}</Badge></td></tr>
      ))}</tbody>
    </table></div>
  );
}

function ShopPanel({ shop, reload }) {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState('overview');
  return (
    <div>
      <div className="row between" style={{ marginBottom: '12px' }}>
        <h2>{lang === 'ar' ? shop.name_ar : shop.name_en || shop.name_ar}</h2>
        <div className="row"><Badge tone={STATUS_TONE[shop.status]}>{t('shopStatus.' + shop.status)}</Badge>{shop.status === 'active' && <Link className="btn btn-ghost btn-sm" to={`/shops/${shop.id}`}>{t('owner.preview')}</Link>}</div>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: t('owner.tabOverview') }, { id: 'services', label: t('owner.tabServices') },
        { id: 'barbers', label: t('owner.tabBarbers') }, { id: 'money', label: t('owner.tabMoney') },
      ]} />
      {tab === 'overview' && <Overview shop={shop} reload={reload} />}
      {tab === 'services' && <Services shop={shop} reload={reload} />}
      {tab === 'barbers' && <Barbers shop={shop} reload={reload} />}
      {tab === 'money' && <Payouts shop={shop} />}
    </div>
  );
}

export default function Owner() {
  const { t } = useI18n();
  const [shops, setShops] = useState(null);
  const [error, setError] = useState(null);
  const reload = useCallback(() => api('/shops/mine').then(setShops).catch(setError), []);
  useEffect(() => { reload(); }, [reload]);
  if (error) return <ErrorNote error={error} />;
  if (!shops) return <Spinner />;
  return (
    <div className="stack">
      <div className="page-head"><h1>{t('owner.title')}</h1></div>
      {shops.length === 0 ? <div className="card center pad muted">{t('owner.none')}</div> : shops.map((s) => <ShopPanel key={s.id} shop={s} reload={reload} />)}
    </div>
  );
}
