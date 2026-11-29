import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { ErrorNote, Field, useAction } from '../components/ui.jsx';
import { LogoMark } from '../components/Logo.jsx';

const MIN_PASSWORD = 8;

function PasswordInput({ id, value, onChange, autoComplete }) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  return (
    <div className="input-wrap">
      <input id={id} name={id} spellCheck={false} type={show ? 'text' : 'password'} dir="ltr" autoComplete={autoComplete} value={value} onChange={onChange} required minLength={autoComplete === 'new-password' ? MIN_PASSWORD : undefined} />
      <button type="button" className="input-action" onClick={() => setShow(!show)} aria-pressed={show} aria-label={show ? t('auth.hide') : t('auth.show')}>
        {show ? t('auth.hide') : t('auth.show')}
      </button>
    </div>
  );
}

/** Sign in and sign up share one page; `mode` comes from the route. */
export default function Login({ mode = 'login' }) {
  const { t } = useI18n();
  const { user, signIn } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const from = loc.state?.from || '/';
  const isRegister = mode === 'register';
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState('');
  const [referral, setReferral] = useState(new URLSearchParams(loc.search).get('ref') || '');
  const { busy, error, run, setError } = useAction();

  if (user) return <Navigate to={from} replace />;

  const mismatch = isRegister && confirm.length > 0 && confirm !== password;
  const canSubmit = phone && password && (!isRegister || (password.length >= MIN_PASSWORD && confirm === password));

  const submit = (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    run(async () => {
      const r = isRegister
        ? await api('/auth/register', { method: 'POST', body: { phone, password, name: name || undefined, referralCode: referral || undefined } })
        : await api('/auth/login', { method: 'POST', body: { phone, password } });
      await signIn(r.token);
      nav(from, { replace: true });
    });
  };

  const other = isRegister ? '/login' : '/register';

  return (
    <div className="auth">
      <aside className="auth-side" aria-hidden="true">
        <LogoMark className="auth-logo" />
        <LogoMark className="auth-watermark" />
        <div>
          <p className="auth-kicker" translate="no">{t('brand')}</p>
          <h2>{t('auth.sideTitle')}</h2>
          <ul className="auth-points">
            <li>{t('auth.point1')}</li>
            <li>{t('auth.point2')}</li>
            <li>{t('auth.point3')}</li>
          </ul>
        </div>
      </aside>

      <div className="auth-main">
        <div className="seg" role="tablist">
          <Link role="tab" aria-selected={!isRegister} className={!isRegister ? 'on' : ''} to="/login" state={loc.state} replace onClick={() => setError(null)}>{t('auth.signIn')}</Link>
          <Link role="tab" aria-selected={isRegister} className={isRegister ? 'on' : ''} to={`/register${loc.search}`} state={loc.state} replace onClick={() => setError(null)}>{t('auth.signUp')}</Link>
        </div>

        <div>
          <h1>{isRegister ? t('auth.registerTitle') : t('auth.loginTitle')}</h1>
          <p className="muted">{isRegister ? t('auth.registerSub') : t('auth.loginSub')}</p>
        </div>

        <form className="form" onSubmit={submit} noValidate>
          {isRegister && (
            <Field label={t('login.name')}>
              <input id="name" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </Field>
          )}
          <Field label={t('login.phone')} hint={t('login.phoneHint')}>
            <input id="phone" name="phone" spellCheck={false} dir="ltr" inputMode="tel" autoComplete="tel" placeholder="01012345678" value={phone} onChange={(e) => setPhone(e.target.value)} required autoFocus={!isRegister} />
          </Field>
          <Field label={t('auth.password')} hint={isRegister ? t('auth.passwordHint', { n: MIN_PASSWORD }) : undefined}>
            <PasswordInput id="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isRegister ? 'new-password' : 'current-password'} />
          </Field>
          {isRegister && (
            <>
              <Field label={t('auth.confirm')}>
                <PasswordInput id="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
              </Field>
              {mismatch && <p className="field-error" role="alert">{t('auth.mismatch')}</p>}
              <details className="more" open={!!referral}>
                <summary>{t('login.referral')}</summary>
                <Field label={t('login.referral')} hint={t('login.referralHint')}>
                  <input id="referral" name="referral" spellCheck={false} dir="ltr" value={referral} onChange={(e) => setReferral(e.target.value.toUpperCase())} />
                </Field>
              </details>
            </>
          )}
          <ErrorNote error={error} />
          <button className="btn btn-block btn-lg" disabled={busy || !canSubmit}>
            {busy ? t('loading') : isRegister ? t('auth.createAccount') : t('auth.signIn')}
          </button>
        </form>

        <p className="muted center small">
          {isRegister ? t('auth.haveAccount') : t('auth.noAccount')}{' '}
          <Link to={other + (isRegister ? '' : loc.search)} state={loc.state} replace onClick={() => setError(null)}>{isRegister ? t('auth.signIn') : t('auth.signUp')}</Link>
        </p>
      </div>
    </div>
  );
}
