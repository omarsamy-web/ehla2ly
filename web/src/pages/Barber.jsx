import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n.jsx';
import { cairoDay, fmtDateTime, monthStart, money, num, pct } from '../format.js';
import { Badge, ErrorNote, Notice, Progress, Rating, Spinner, Stat, Tabs, useAction } from '../components/ui.jsx';

function Daily({ rows }) {
  const { lang, t } = useI18n();
  if (!rows.length) return <p className="muted small">{t('barber.noEarnings')}</p>;
  const max = Math.max(...rows.map((r) => r.revenue_piasters), 1);
  return (
    <div className="bars" role="img" aria-label={t('barber.daily')}>
      {rows.map((r) => <div key={r.day} title={`${r.day}: ${money(r.revenue_piasters, lang)}`} style={{ height: `${(r.revenue_piasters / max) * 100}%` }} />)}
    </div>
  );
}

function Dashboard() {
  const { t, lang } = useI18n();
  const [range, setRange] = useState('month');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setData(null);
    const from = range === 'month' ? monthStart() : cairoDay(-29);
    api(`/barbers/me/dashboard?from=${from}&to=${cairoDay(0)}`).then(setData).catch(setError);
  }, [range]);

  return (
    <div className="stack">
      <div className="chips">
        {['month', '30'].map((r) => <button key={r} className={`chip ${range === r ? 'on' : ''}`} onClick={() => setRange(r)}>{t('barber.range.' + r)}</button>)}
      </div>
      <ErrorNote error={error} />
      {!data ? !error && <Spinner /> : data.barbers.map((b) => (
        <div key={b.barberId} className="stack">
          {data.barbers.length > 1 && <h2>{b.shopName}</h2>}
          <div className="grid-sm">
            <Stat label={t('barber.myShare')} value={money(b.earnings.barberSharePiasters, lang)} sub={t('barber.ofRevenue', { amount: money(b.earnings.revenuePiasters, lang), pct: num(b.earnings.commissionPct, lang) })} />
            <Stat label={t('owner.visits')} value={num(b.visits.completed, lang)} sub={t('barber.freeVisits', { n: num(b.visits.free, lang) })} />
            <Stat label={t('owner.rating')} value={b.rating.average === null ? '–' : num(b.rating.average, lang, 1)} sub={t('barber.reviewsCount', { n: num(b.rating.count, lang) })} />
          </div>

          <section className="card stack-sm"><h3>{t('barber.daily')}</h3><Daily rows={b.earnings.daily} /></section>

          <section className="stack-sm">
            <h2>{t('barber.behaviour')}</h2>
            <div className="grid-sm">
              <Stat label={t('barber.onTime')} value={pct(b.behaviour.on_time_rate, lang)} />
              <Stat label={t('barber.noShowRate')} value={pct(b.behaviour.no_show_rate, lang)} />
              <Stat label={t('barber.repeat')} value={pct(b.behaviour.repeat_client_rate, lang)} />
            </div>
          </section>

          <section className="stack-sm">
            <h2>{t('barber.kpis')}</h2>
            {b.kpis.length === 0 ? <p className="muted">{t('barber.noKpis')}</p> : (
              <div className="grid">
                {b.kpis.map((k) => (
                  <div key={k.id} className="card stack-sm">
                    <div className="card-title"><h3>{lang === 'ar' ? k.name_ar : k.name_en || k.name_ar}</h3><Badge tone={k.met ? 'ok' : 'warn'}>{k.met ? t('barber.met') : t('barber.inProgress')}</Badge></div>
                    <Progress value={k.comparison === 'at_least' ? k.value ?? 0 : k.met ? 100 : 40} max={k.comparison === 'at_least' ? k.target : 100} tone={k.met ? 'ok' : undefined} />
                    <div className="row between small muted">
                      <span>{t('barber.current')}: <strong>{k.value === null ? '–' : num(k.value, lang, 1)}</strong></span>
                      <span>{k.comparison === 'at_least' ? t('barber.atLeast') : t('barber.atMost')} {num(k.target, lang)}</span>
                    </div>
                    <span className="muted small">{k.period_start} → {k.period_end}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ))}
    </div>
  );
}

function Schedule() {
  const { t, lang } = useI18n();
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState('');
  const a = useAction();
  const load = useCallback(() => api('/bookings/schedule').then(setList).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);

  const act = (b, status) => a.run(async () => {
    await api(`/bookings/${b.id}/status`, { method: 'PATCH', body: { status } });
    setMsg(t('barber.updated'));
    load();
  });

  if (!list) return <Spinner />;
  if (!list.length) return <div className="card center pad muted">{t('barber.noBookings')}</div>;
  const started = (b) => new Date(b.starts_at) <= new Date();
  return (
    <div className="stack">
      {msg && <Notice>{msg}</Notice>}
      <ErrorNote error={a.error} />
      {list.map((b) => (
        <div key={b.id} className="card stack-sm">
          <div className="card-title"><div><h3>{b.client_name || '—'}</h3><p className="muted small ltr">{b.client_phone}</p></div><Badge tone={b.status === 'completed' ? 'ok' : b.status === 'in_service' ? 'primary' : b.status === 'booked' ? 'primary' : 'err'}>{t('status.' + b.status)}</Badge></div>
          <div className="row between"><span>{fmtDateTime(b.starts_at, lang)}</span><strong>{money(b.total_piasters, lang)}</strong></div>
          <div className="row">
            {b.status === 'booked' && <button className="btn btn-ghost btn-sm" disabled={a.busy} onClick={() => act(b, 'in_service')}>{t('barber.start')}</button>}
            {['booked', 'in_service'].includes(b.status) && started(b) && <button className="btn btn-sm" disabled={a.busy} onClick={() => act(b, 'completed')}>{t('barber.complete')}</button>}
            {b.status === 'booked' && started(b) && <button className="btn btn-danger btn-sm" disabled={a.busy} onClick={() => act(b, 'no_show')}>{t('barber.noShow')}</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Barber() {
  const { t } = useI18n();
  const [tab, setTab] = useState('schedule');
  return (
    <div className="stack">
      <div className="page-head"><h1>{t('barber.title')}</h1></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'schedule', label: t('barber.schedule') }, { id: 'stats', label: t('barber.stats') }]} />
      {tab === 'schedule' ? <Schedule /> : <Dashboard />}
    </div>
  );
}
