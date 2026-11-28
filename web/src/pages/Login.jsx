import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { ErrorNote, Field, useAction } from '../components/ui.jsx';

export default function Login() {
  const { t } = useI18n();
  const { user, signIn } = useAuth();
  const nav = useNavigate();
  const from = useLocation().state?.from || '/';
  const ref = new URLSearchParams(window.location.search).get('ref') || '';
  const [mode, setMode] = useState(ref ? 'up' : 'in');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [name, setName] = useState('');
  const [referral, setReferral] = useState(ref);
  const { busy, error, run, setError } = useAction();

  if (user) return <Navigate to={from} replace />;
  const up = mode === 'up';

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const body = up
        ? { phone, password, name: name || undefined, referralCode: referral || undefined }
        : { phone, password };
      const r = await api(up ? '/auth/register' : '/auth/login', { method: 'POST', body });
      await signIn(r.token);
      nav(from, { replace: true });
    });
  };
  const switchTo = (m) => { setMode(m); setError(null); };

  return (
    <div className="auth">
      <aside className="auth-side" aria-hidden="true">
        <span className="pole pole-lg" />
        <p className="auth-logo" translate="no">7la2</p>
        <ul>
          <li>{t('login.side1')}</li>
          <li>{t('login.side2')}</li>
          <li>{t('login.side3')}</li>
        </ul>
      </aside>
      <div className="auth-main">
        <div className="seg" role="tablist" aria-label={t('login.tabIn') + ' / ' + t('login.tabUp')}>
          <button type="button" role="tab" aria-selected={!up} className={!up ? 'on' : ''} onClick={() => switchTo('in')}>{t('login.tabIn')}</button>
          <button type="button" role="tab" aria-selected={up} className={up ? 'on' : ''} onClick={() => switchTo('up')}>{t('login.tabUp')}</button>
        </div>
        <div>
          <h1>{up ? t('login.titleNew') : t('login.title')}</h1>
          <p className="muted">{up ? t('login.subNew') : t('login.sub')}</p>
        </div>
        <form className="form" onSubmit={submit}>
          {up && (
            <Field label={t('login.name')} hint={t('login.nameHint')}>
              <input id="name" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          <Field label={t('login.phone')} hint={up ? t('login.phoneHint') : undefined}>
            <input id="phone" name="phone" spellCheck={false} dir="ltr" inputMode="tel" autoComplete="tel" placeholder="01012345678" value={phone} onChange={(e) => setPhone(e.target.value)} required autoFocus />
          </Field>
          <Field label={t('login.password')} hint={up ? t('login.passwordHint') : undefined}>
            <span className="pw">
              <input id="password" name="password" dir="ltr" type={show ? 'text' : 'password'} autoComplete={up ? 'new-password' : 'current-password'} minLength={up ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" className="pw-toggle" onClick={() => setShow(!show)} aria-pressed={show}>{show ? t('login.hide') : t('login.show')}</button>
            </span>
          </Field>
          {up && (
            <Field label={t('login.referral')} hint={t('login.referralHint')}>
              <input id="referral" name="referral" spellCheck={false} dir="ltr" value={referral} onChange={(e) => setReferral(e.target.value.toUpperCase())} />
            </Field>
          )}
          <ErrorNote error={error} />
          <button className="btn btn-lg btn-block" disabled={busy || !phone || !password}>{up ? t('login.submitUp') : t('login.submitIn')}</button>
        </form>
        <p className="muted small center">
          {up ? t('login.haveAccount') : t('login.noAccount')}{' '}
          <button type="button" className="linklike" onClick={() => switchTo(up ? 'in' : 'up')}>{up ? t('login.tabIn') : t('login.tabUp')}</button>
        </p>
      </div>
    </div>
  );
}
