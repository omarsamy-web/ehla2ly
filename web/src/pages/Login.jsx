import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth.jsx';
import { useI18n } from '../i18n.jsx';
import { ErrorNote, Field, Notice, useAction } from '../components/ui.jsx';

export default function Login() {
  const { t } = useI18n();
  const { user, signIn } = useAuth();
  const nav = useNavigate();
  const from = useLocation().state?.from || '/';
  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [referral, setReferral] = useState(new URLSearchParams(window.location.search).get('ref') || '');
  const { busy, error, run, setError } = useAction();

  if (user) return <Navigate to={from} replace />;

  const sendCode = (e) => {
    e.preventDefault();
    run(async () => {
      await api('/auth/otp/request', { method: 'POST', body: { phone } });
      setStep('code');
    });
  };
  const verify = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await api('/auth/otp/verify', { method: 'POST', body: { phone, code, name: name || undefined, referralCode: referral || undefined } });
      await signIn(r.token);
      nav(from, { replace: true });
    });
  };

  return (
    <div className="page-narrow" style={{ margin: '16px auto' }}>
      <div className="card stack">
        <div>
          <h1>{t('login.title')}</h1>
          <p className="muted">{t('login.sub')}</p>
        </div>
        {step === 'phone' ? (
          <form className="form" onSubmit={sendCode}>
            <Field label={t('login.phone')} hint={t('login.phoneHint')}>
              <input id="phone" name="phone" spellCheck={false} dir="ltr" inputMode="tel" autoComplete="tel" placeholder="01012345678" value={phone} onChange={(e) => setPhone(e.target.value)} required autoFocus />
            </Field>
            <ErrorNote error={error} />
            <button className="btn btn-block" disabled={busy || !phone}>{t('login.sendCode')}</button>
          </form>
        ) : (
          <form className="form" onSubmit={verify}>
            <Notice>{t('login.sent', { phone })}</Notice>
            <Field label={t('login.code')}>
              <input id="code" name="code" spellCheck={false} className="otp-input" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required autoFocus />
            </Field>
            <Field label={t('login.name')} hint={t('login.nameHint')}>
              <input id="name" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label={t('login.referral')} hint={t('login.referralHint')}>
              <input id="referral" name="referral" spellCheck={false} dir="ltr" value={referral} onChange={(e) => setReferral(e.target.value.toUpperCase())} />
            </Field>
            <ErrorNote error={error} />
            <button className="btn btn-block" disabled={busy || code.length !== 6}>{t('login.verify')}</button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => { setStep('phone'); setCode(''); setError(null); }}>{t('login.changeNumber')}</button>
          </form>
        )}
      </div>
    </div>
  );
}
