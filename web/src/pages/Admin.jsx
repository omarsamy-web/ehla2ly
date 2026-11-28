import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n.jsx';
import { cairoDay, fmtDate, monthStart, money, num } from '../format.js';
import { Badge, ErrorNote, Field, Notice, Spinner, Stat, Tabs, useAction } from '../components/ui.jsx';

const range = () => `from=${monthStart()}&to=${cairoDay(0)}`;

function Overview() {
  const { t, lang } = useI18n();
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api(`/admin/overview?${range()}`).then(setD).catch(setError); }, []);
  if (error) return <ErrorNote error={error} />;
  if (!d) return <Spinner />;
  const count = (rows, key) => rows.find((r) => (r.role || r.status) === key)?.n ?? 0;
  return (
    <div className="stack">
      <h2>{t('admin.thisMonth')}</h2>
      <div className="grid-sm">
        <Stat label={t('owner.revenue')} value={money(d.bookings.revenue_piasters, lang)} />
        <Stat label={t('admin.bookings')} value={num(d.bookings.total, lang)} sub={t('admin.completedN', { n: num(d.bookings.completed, lang) })} />
        <Stat label={t('owner.noShows')} value={num(d.bookings.no_shows, lang)} sub={t('admin.cancelledN', { n: num(d.bookings.cancelled, lang) })} />
      </div>
      <div className="grid-sm">
        {['client', 'barber', 'owner', 'admin'].map((r) => <Stat key={r} label={t('role.' + r)} value={num(count(d.users, r), lang)} />)}
        {['active', 'pending', 'suspended'].map((s) => <Stat key={s} label={t('shopStatus.' + s)} value={num(count(d.shops, s), lang)} />)}
      </div>
      <h2>{t('admin.topBarbers')}</h2>
      {d.topBarbers.length === 0 ? <p className="muted">{t('admin.noData')}</p> : (
        <div className="tablebox"><table>
          <thead><tr><th>{t('owner.barber')}</th><th>{t('admin.shop')}</th><th>{t('owner.visits')}</th><th>{t('owner.revenue')}</th></tr></thead>
          <tbody>{d.topBarbers.map((b) => <tr key={b.id}><td>{b.name}</td><td>{b.shop_name_ar}</td><td>{num(b.completed, lang)}</td><td>{money(b.revenue_piasters, lang)}</td></tr>)}</tbody>
        </table></div>
      )}
    </div>
  );
}

function Shops() {
  const { t, lang } = useI18n();
  const [list, setList] = useState(null);
  const a = useAction();
  const load = useCallback(() => api('/admin/shops').then(setList).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  const setStatus = (id, status) => a.run(async () => { await api(`/admin/shops/${id}/status`, { method: 'PATCH', body: { status } }); load(); });
  const feature = (id, days) => a.run(async () => { await api(`/admin/shops/${id}/featured`, { method: 'PATCH', body: { days } }); load(); });
  if (!list) return <Spinner />;
  return (
    <div className="stack">
      <ErrorNote error={a.error} />
      <div className="tablebox"><table>
        <thead><tr><th>{t('admin.shop')}</th><th>{t('admin.owner')}</th><th>{t('owner.status')}</th><th></th></tr></thead>
        <tbody>{list.map((s) => {
          const featured = s.featured_until && new Date(s.featured_until) > new Date();
          return (
            <tr key={s.id}>
              <td><strong>{lang === 'ar' ? s.name_ar : s.name_en || s.name_ar}</strong><br /><span className="muted small">{s.city}</span></td>
              <td>{s.owner_name}<br /><span className="muted small ltr">{s.owner_phone}</span></td>
              <td><Badge tone={s.status === 'active' ? 'ok' : s.status === 'pending' ? 'warn' : 'err'}>{t('shopStatus.' + s.status)}</Badge>{featured && <> <Badge tone="accent">{t('home.featured')}</Badge></>}</td>
              <td><div className="row">
                {s.status !== 'active' && <button className="btn btn-sm" disabled={a.busy} onClick={() => setStatus(s.id, 'active')}>{t('admin.approve')}</button>}
                {s.status === 'active' && <button className="btn btn-danger btn-sm" disabled={a.busy} onClick={() => window.confirm(t('admin.confirmSuspend')) && setStatus(s.id, 'suspended')}>{t('admin.suspend')}</button>}
                {s.status === 'active' && (featured
                  ? <button className="btn btn-ghost btn-sm" disabled={a.busy} onClick={() => feature(s.id, 0)}>{t('admin.unfeature')}</button>
                  : <button className="btn btn-ghost btn-sm" disabled={a.busy} onClick={() => feature(s.id, 30)}>{t('admin.feature30')}</button>)}
              </div></td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {list.length === 0 && <p className="muted">{t('admin.noShops')}</p>}
    </div>
  );
}

function Kpis() {
  const { t, lang } = useI18n();
  const [metrics, setMetrics] = useState([]);
  const [defs, setDefs] = useState([]);
  const [shops, setShops] = useState([]);
  const [progress, setProgress] = useState(null);
  const [def, setDef] = useState({ metric: 'completed_visits', nameAr: '', nameEn: '', comparison: 'at_least' });
  const [as, setAs] = useState({ kpiId: '', target: '', periodStart: monthStart(), periodEnd: cairoDay(0), scope: 'all' });
  const [msg, setMsg] = useState('');
  const d = useAction();
  const s = useAction();

  const load = useCallback(() => {
    api('/admin/kpis/metrics').then(setMetrics).catch(() => {});
    api('/admin/kpis').then(setDefs).catch(() => {});
    api('/admin/kpis/progress').then(setProgress).catch(() => setProgress([]));
  }, []);
  useEffect(() => { load(); api('/admin/shops?status=active').then(setShops).catch(() => {}); }, [load]);

  const create = (e) => { e.preventDefault(); d.run(async () => { await api('/admin/kpis', { method: 'POST', body: { ...def, nameEn: def.nameEn || undefined } }); setDef({ ...def, nameAr: '', nameEn: '' }); load(); }); };
  const assign = (e) => {
    e.preventDefault();
    s.run(async () => {
      const body = { target: Number(as.target), periodStart: as.periodStart, periodEnd: as.periodEnd };
      if (as.scope === 'all') body.all = true; else body.shopId = Number(as.scope);
      const r = await api(`/admin/kpis/${as.kpiId}/assign`, { method: 'POST', body });
      setMsg(t('admin.assigned', { n: num(r.assigned, lang) }));
      load();
    });
  };

  return (
    <div className="stack">
      <div className="grid">
        <form className="card form" onSubmit={create}>
          <h3>{t('admin.newKpi')}</h3>
          <Field label={t('admin.metric')}>
            <select id="metric" name="metric" value={def.metric} onChange={(e) => setDef({ ...def, metric: e.target.value })}>{metrics.map((m) => <option key={m} value={m}>{t('metric.' + m)}</option>)}</select>
          </Field>
          <Field label={t('shop.nameAr')}><input id="kpiAr" name="kpiAr" value={def.nameAr} onChange={(e) => setDef({ ...def, nameAr: e.target.value })} required /></Field>
          <Field label={t('shop.nameEn')}><input id="kpiEn" name="kpiEn" dir="ltr" value={def.nameEn} onChange={(e) => setDef({ ...def, nameEn: e.target.value })} /></Field>
          <Field label={t('admin.goal')}>
            <select id="comparison" name="comparison" value={def.comparison} onChange={(e) => setDef({ ...def, comparison: e.target.value })}><option value="at_least">{t('barber.atLeast')}</option><option value="at_most">{t('barber.atMost')}</option></select>
          </Field>
          <ErrorNote error={d.error} />
          <div><button className="btn" disabled={d.busy}>{t('admin.create')}</button></div>
        </form>

        <form className="card form" onSubmit={assign}>
          <h3>{t('admin.assignKpi')}</h3>
          <Field label="KPI">
            <select id="kpiId" name="kpiId" value={as.kpiId} onChange={(e) => setAs({ ...as, kpiId: e.target.value })} required>
              <option value="">—</option>{defs.map((k) => <option key={k.id} value={k.id}>{lang === 'ar' ? k.name_ar : k.name_en || k.name_ar}</option>)}
            </select>
          </Field>
          <Field label={t('admin.target')}><input id="target" name="target" type="number" step="any" value={as.target} onChange={(e) => setAs({ ...as, target: e.target.value })} required /></Field>
          <div className="form-row">
            <Field label={t('owner.from')}><input id="periodStart" name="periodStart" type="date" value={as.periodStart} onChange={(e) => setAs({ ...as, periodStart: e.target.value })} required /></Field>
            <Field label={t('owner.to')}><input id="periodEnd" name="periodEnd" type="date" value={as.periodEnd} onChange={(e) => setAs({ ...as, periodEnd: e.target.value })} required /></Field>
          </div>
          <Field label={t('admin.for')}>
            <select id="scope" name="scope" value={as.scope} onChange={(e) => setAs({ ...as, scope: e.target.value })}>
              <option value="all">{t('admin.allBarbers')}</option>{shops.map((x) => <option key={x.id} value={x.id}>{lang === 'ar' ? x.name_ar : x.name_en || x.name_ar}</option>)}
            </select>
          </Field>
          <ErrorNote error={s.error} />
          {msg && <Notice>{msg}</Notice>}
          <div><button className="btn" disabled={s.busy || !as.kpiId}>{t('admin.assign')}</button></div>
        </form>
      </div>

      <h2>{t('admin.kpiProgress')}</h2>
      {!progress ? <Spinner /> : progress.length === 0 ? <p className="muted">{t('admin.noData')}</p> : (
        <div className="tablebox"><table>
          <thead><tr><th>{t('owner.barber')}</th><th>KPI</th><th>{t('barber.current')}</th><th>{t('admin.target')}</th><th>{t('owner.period')}</th><th></th></tr></thead>
          <tbody>{progress.map((p) => (
            <tr key={p.id}><td>{p.barber_name}</td><td>{lang === 'ar' ? p.name_ar : p.name_en || p.name_ar}</td><td>{p.value === null ? '–' : num(p.value, lang, 1)}</td><td>{num(p.target, lang)}</td><td>{p.period_start} → {p.period_end}</td><td><Badge tone={p.met ? 'ok' : 'warn'}>{p.met ? t('barber.met') : t('barber.inProgress')}</Badge></td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

function Finance() {
  const { t, lang } = useI18n();
  const [fin, setFin] = useState(null);
  const [refunds, setRefunds] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [p, setP] = useState({ periodStart: monthStart(), periodEnd: cairoDay(0), feePct: '0' });
  const [msg, setMsg] = useState('');
  const a = useAction();
  const load = useCallback(() => {
    api(`/admin/finance?${range()}`).then(setFin).catch(() => {});
    api('/admin/payments/needs-refund').then(setRefunds).catch(() => {});
    api('/admin/payouts').then(setPayouts).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const generate = (e) => { e.preventDefault(); a.run(async () => { const r = await api('/admin/payouts/generate', { method: 'POST', body: { ...p, feePct: Number(p.feePct) } }); setMsg(t('admin.payoutsCreated', { n: num(r.created.length, lang) })); load(); }); };
  const paid = (id) => a.run(async () => { await api(`/admin/payouts/${id}/paid`, { method: 'PATCH', body: {} }); load(); });
  const refund = (id) => a.run(async () => { await api(`/admin/payments/${id}/refund`, { method: 'POST' }); load(); });

  return (
    <div className="stack">
      <ErrorNote error={a.error} />
      {fin && (
        <div className="grid-sm">
          <Stat label={t('admin.collected')} value={money(fin.collected.collected, lang)} />
          <Stat label={t('admin.refunded')} value={money(fin.refunded.refunded, lang)} />
          <Stat label={t('admin.fees')} value={money(fin.payouts.fees, lang)} />
          <Stat label={t('admin.owed')} value={money(fin.payouts.owed_pending, lang)} sub={t('admin.owedHint')} />
        </div>
      )}
      {refunds.length > 0 && (
        <section className="stack-sm"><h2>{t('admin.needsRefund')}</h2>
          <div className="tablebox"><table><tbody>{refunds.map((r) => (
            <tr key={r.id}><td>#{r.id}</td><td>{money(r.amount_piasters, lang)}</td><td><button className="btn btn-sm" disabled={a.busy} onClick={() => refund(r.id)}>{t('admin.refund')}</button></td></tr>
          ))}</tbody></table></div>
        </section>
      )}
      <form className="card form" onSubmit={generate}>
        <h3>{t('admin.generatePayouts')}</h3>
        <p className="muted small">{t('admin.generateHint')}</p>
        <div className="form-row">
          <Field label={t('owner.from')}><input type="date" value={p.periodStart} onChange={(e) => setP({ ...p, periodStart: e.target.value })} required /></Field>
          <Field label={t('owner.to')}><input type="date" value={p.periodEnd} onChange={(e) => setP({ ...p, periodEnd: e.target.value })} required /></Field>
          <Field label={t('admin.feePct')}><input type="number" min="0" max="100" step="0.5" value={p.feePct} onChange={(e) => setP({ ...p, feePct: e.target.value })} /></Field>
        </div>
        {msg && <Notice>{msg}</Notice>}
        <div><button className="btn" disabled={a.busy}>{t('admin.generate')}</button></div>
      </form>
      <h2>{t('admin.payouts')}</h2>
      {payouts.length === 0 ? <p className="muted">{t('admin.noData')}</p> : (
        <div className="tablebox"><table>
          <thead><tr><th>{t('admin.shop')}</th><th>{t('owner.period')}</th><th>{t('owner.net')}</th><th>{t('owner.status')}</th><th></th></tr></thead>
          <tbody>{payouts.map((x) => (
            <tr key={x.id}><td>{x.shop_name_ar}</td><td>{fmtDate(x.period_start, lang)} – {fmtDate(x.period_end, lang)}</td><td><strong>{money(x.net_piasters, lang)}</strong></td>
              <td><Badge tone={x.status === 'paid' ? 'ok' : 'warn'}>{t('payout.' + x.status)}</Badge></td>
              <td>{x.status === 'pending' && <button className="btn btn-sm" disabled={a.busy} onClick={() => paid(x.id)}>{t('admin.markPaid')}</button>}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

export default function Admin() {
  const { t } = useI18n();
  const [tab, setTab] = useState('overview');
  return (
    <div className="stack">
      <div className="page-head"><h1>{t('admin.title')}</h1></div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: t('admin.tabOverview') }, { id: 'shops', label: t('admin.tabShops') },
        { id: 'kpis', label: t('admin.tabKpis') }, { id: 'finance', label: t('admin.tabFinance') },
      ]} />
      {tab === 'overview' && <Overview />}
      {tab === 'shops' && <Shops />}
      {tab === 'kpis' && <Kpis />}
      {tab === 'finance' && <Finance />}
    </div>
  );
}
