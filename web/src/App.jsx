import { Suspense, lazy } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { useI18n } from './i18n.jsx';
import { Spinner } from './components/ui.jsx';
import { LogoMark } from './components/Logo.jsx';
import Icon from './components/Icons.jsx';
import Home from './pages/Home.jsx';
import Shop from './pages/Shop.jsx';
import Login from './pages/Login.jsx';
import Bookings from './pages/Bookings.jsx';
import Account from './pages/Account.jsx';
const Owner = lazy(() => import('./pages/Owner.jsx'));
const Barber = lazy(() => import('./pages/Barber.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));

function Header() {
  const { user, signOut } = useAuth();
  const { t, lang, setLang } = useI18n();
  const link = ({ isActive }) => (isActive ? 'active' : undefined);
  const initial = (user?.name || '').trim().charAt(0) || '★';
  return (
    <header className="topbar">
      <div className="topbar-in">
        <Link to="/" className="brand" aria-label={t('brand')}><LogoMark className="brand-mark" /><span className="brand-name" translate="no">{t('brand')}</span></Link>
        <nav className="nav" aria-label="main">
          <NavLink to="/" end className={link}><Icon name="shops" /><span>{t('nav.shops')}</span></NavLink>
          {user && <NavLink to="/bookings" className={link}><Icon name="calendar" /><span>{t('nav.bookings')}</span></NavLink>}
          {user && user.role === 'barber' && <NavLink to="/barber" className={link}><Icon name="work" /><span>{t('nav.barber')}</span></NavLink>}
          {user && user.role === 'owner' && <NavLink to="/owner" className={link}><Icon name="work" /><span>{t('nav.owner')}</span></NavLink>}
          {user && user.role === 'admin' && <NavLink to="/admin" className={link}><Icon name="admin" /><span>{t('nav.admin')}</span></NavLink>}
          {user ? <NavLink to="/account" className={({ isActive }) => 'tab-only' + (isActive ? ' active' : '')}><Icon name="user" /><span>{t('nav.account')}</span></NavLink>
                : <NavLink to="/login" className={({ isActive }) => 'tab-only' + (isActive ? ' active' : '')}><Icon name="login" /><span>{t('nav.login')}</span></NavLink>}
        </nav>
        <div className="top-actions">
          <button className="btn btn-plain btn-sm" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label={lang === 'ar' ? 'English' : 'العربية'} lang={lang === 'ar' ? 'en' : 'ar'}>
            <span aria-hidden="true">{lang === 'ar' ? 'EN' : 'ع'}</span>
          </button>
          {user ? (
            <>
              <Link to="/account" className="user-chip" title={t('nav.account')}>
                <span className="avatar" aria-hidden="true">{initial}</span>
                <span className="name">{user.name || t('nav.account')}</span>
              </Link>
              <button className="btn btn-plain btn-sm signout" onClick={signOut}>{t('nav.logout')}</button>
            </>
          ) : (
            <>
              <Link className="btn btn-plain btn-sm" to="/login">{t('nav.login')}</Link>
              <Link className="btn btn-sm" to="/register">{t('auth.signUp')}</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/** Sends signed-out visitors to login, and people with the wrong role home. */
function Guard({ roles, children }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { t } = useI18n();
  return (
    <>
      <a className="skip" href="#main">{t('skip')}</a>
      <Header />
      <main id="main" className="page">
        <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/shops/:id" element={<Shop />} />
          <Route path="/login" element={<Login mode="login" />} />
          <Route path="/register" element={<Login mode="register" />} />
          <Route path="/bookings" element={<Guard><Bookings /></Guard>} />
          <Route path="/account" element={<Guard><Account /></Guard>} />
          <Route path="/barber" element={<Guard roles={['barber']}><Barber /></Guard>} />
          <Route path="/owner" element={<Guard roles={['owner']}><Owner /></Guard>} />
          <Route path="/admin" element={<Guard roles={['admin']}><Admin /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </main>
      <footer className="footer">{t('footer')}</footer>
    </>
  );
}
