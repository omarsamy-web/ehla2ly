import { Suspense, lazy } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { useI18n } from './i18n.jsx';
import { Spinner } from './components/ui.jsx';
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
  return (
    <header className="topbar">
      <div className="topbar-in">
        <Link to="/" className="brand"><span className="pole" aria-hidden="true" /><span translate="no">7la2</span></Link>
        <nav className="nav" aria-label="main">
          <NavLink to="/" end className={link}>{t('nav.shops')}</NavLink>
          {user && <NavLink to="/bookings" className={link}>{t('nav.bookings')}</NavLink>}
          {user && <NavLink to="/account" className={link}>{t('nav.account')}</NavLink>}
          {user && ['barber'].includes(user.role) && <NavLink to="/barber" className={link}>{t('nav.barber')}</NavLink>}
          {user && user.role === 'owner' && <NavLink to="/owner" className={link}>{t('nav.owner')}</NavLink>}
          {user && user.role === 'admin' && <NavLink to="/admin" className={link}>{t('nav.admin')}</NavLink>}
        </nav>
        <button className="btn btn-ghost btn-sm" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label="language">
          {lang === 'ar' ? 'English' : 'العربية'}
        </button>
        {user ? (
          <button className="btn btn-ghost btn-sm" onClick={signOut}>{t('nav.logout')}</button>
        ) : (
          <Link className="btn btn-sm" to="/login">{t('nav.login')}</Link>
        )}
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
          <Route path="/login" element={<Login />} />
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
