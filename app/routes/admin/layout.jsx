import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router';
import { ExternalLink, LogOut, Menu } from 'lucide-react';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { AdminCtx, Btn, Dialog, Loading, inputCls } from '../../components/admin/kit.jsx';

export const handle = { bare: true };
export const meta = () => noindex('Admin');

const NAV = (s, owner) => [
  {
    label: 'Run the shop',
    items: [
      { to: '/admin', label: 'Overview', end: true },
      { to: '/admin/orders', label: 'Orders', end: true, exactSearch: '' },
      { to: '/admin/orders?queue=to_confirm', label: 'To confirm', count: s?.queues?.placed, sub: true },
      { to: '/admin/orders?queue=to_pack', label: 'To pack', count: s?.queues?.confirmed, sub: true },
      { to: '/admin/orders?queue=to_ship', label: 'To ship', count: s?.queues?.packed, sub: true },
      { to: '/admin/shipping', label: 'Shipping', count: s?.shippingExceptions },
      { to: '/admin/returns', label: 'Returns', count: s?.openReturns },
      owner && { to: '/admin/reviews', label: 'Reviews', count: s?.pendingReviews },
      { to: '/admin/leads', label: 'Leads', count: s?.newLeads },
    ].filter(Boolean),
  },
  {
    label: 'Catalogue',
    items: [
      { to: '/admin/products', label: 'Products' },
      { to: '/admin/inventory', label: 'Stock' },
      owner && { to: '/admin/pricing', label: 'Pricing & combos' },
      { to: '/admin/faqs', label: 'Questions (FAQ)' },
      owner && { to: '/admin/coupons', label: 'Coupons' },
    ].filter(Boolean),
  },
  owner && {
    label: 'Business',
    items: [
      owner && { to: '/admin/analytics', label: 'Analytics' },
      { to: '/admin/customers', label: 'Customers' },
      { to: '/admin/stores', label: 'Store finder' },
      { to: '/admin/settings', label: 'Settings' },
      { to: '/admin/audit', label: 'Audit log' },
    ],
  },
].filter(Boolean);

function NavList({ summary, owner, onNavigate }) {
  const location = useLocation();
  const here = location.pathname + location.search;
  return (
    <nav aria-label="Admin">
      {NAV(summary, owner).map((group) => (
        <div key={group.label} className="mb-5">
          <p className="mb-1 px-3 text-[0.8125rem] font-medium text-slate">{group.label}</p>
          <ul>
            {group.items.map((it) => {
              const active = it.to.includes('?')
                ? here === it.to
                : it.end
                  ? location.pathname === it.to && (it.exactSearch === undefined || !location.search.includes('queue='))
                  : location.pathname.startsWith(it.to);
              return (
                <li key={it.to}>
                  <NavLink
                    to={it.to}
                    end={it.end}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-10 items-center justify-between gap-2 rounded-control px-3 text-[0.9375rem] hover:bg-dhundh ${it.sub ? 'pl-6 text-[0.875rem]' : ''} ${active ? 'bg-dhundh font-semibold' : 'font-medium'}`}
                  >
                    <span>{it.label}</span>
                    {it.count > 0 && (
                      <span className={`tnum min-w-6 rounded-full px-1.5 text-center text-[0.8125rem] font-semibold ${it.sub ? 'bg-haldi text-neel' : 'bg-neel text-chuna'}`} aria-label={`${it.count} waiting`}>
                        {it.count}
                      </span>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function UserBox({ user, onLogout }) {
  return (
    <div className="border-t border-rule px-3 pt-3">
      <p className="truncate text-[0.875rem] font-semibold" title={user.email}>{user.name || user.email}</p>
      <p className="text-[0.8125rem] text-slate">{user.role === 'admin' ? 'Owner' : 'Staff'}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        <Btn size="sm" tone="ghost" href="/" target="_blank" rel="noopener" className="-ml-3">
          <ExternalLink size={16} strokeWidth={1.75} aria-hidden /> View shop
        </Btn>
        <Btn size="sm" tone="ghost" onClick={onLogout}>
          <LogOut size={16} strokeWidth={1.75} aria-hidden /> Log out
        </Btn>
      </div>
    </div>
  );
}

function Gate({ title, children }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-dhundh px-4">
      <div className="w-full max-w-sm rounded-control bg-chuna p-6">
        <p className="mb-4 text-[0.9375rem] font-semibold">Parosa admin</p>
        <h1 className="text-[1.5rem] font-bold leading-tight">{title}</h1>
        {children}
      </div>
    </div>
  );
}

function MfaForm({ onDone, onLogout, setup = false }) {
  const [code, setCode] = useState('');
  const [secret, setSecret] = useState(null);
  const [setupError, setSetupError] = useState('');
  useEffect(() => {
    if (!setup) return;
    api('/auth/admin/mfa/setup', { method: 'POST' })
      .then(setSecret)
      .catch((err) => setSetupError(err.message));
  }, [setup]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/auth/admin/mfa', { method: 'POST', body: { code: code.replace(/\s/g, '') } });
      onDone();
    } catch (err) {
      setError(err.message);
      setCode('');
      ref.current?.focus();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Gate title={setup ? 'Set up your authenticator app' : 'Enter the 6-digit code from your authenticator app'}>
      {setup ? (
        <div className="mt-4 text-[0.9375rem] text-slate">
          <p>The dashboard needs a second code from an app on your phone, so a stolen email login is not enough to get in. This is a one-time setup.</p>
          <ol className="mt-3 list-decimal space-y-1 pl-5">
            <li>Install Google Authenticator, Microsoft Authenticator or Authy.</li>
            <li>In the app, choose <strong>Add account → Enter a setup key</strong> (type: time based) and enter the key below. On this phone you can tap “Open in authenticator app” instead.</li>
            <li>Type the 6-digit code the app shows.</li>
          </ol>
          {setupError ? <p className="field-error mt-3" role="alert">{setupError}</p> : null}
          {secret ? (
            <div className="mt-3 rounded-lg border border-rule p-3">
              <p className="text-[0.8125rem]">Setup key (keep it private)</p>
              <p className="tnum mt-1 break-all font-mono text-[1rem] font-semibold">{secret.setupKey.replace(/(.{4})/g, '$1 ').trim()}</p>
              <a href={secret.uri} className="mt-2 inline-flex min-h-11 items-center font-medium underline">Open in authenticator app</a>
            </div>
          ) : !setupError ? <p className="mt-3">Preparing your key…</p> : null}
        </div>
      ) : null}
      <form onSubmit={submit} className="mt-5" noValidate>
        <label htmlFor="mfa" className="label">Code</label>
        <input
          ref={ref}
          id="mfa"
          className={`${inputCls} tnum text-[1.375rem] font-semibold [letter-spacing:0.2em]`}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'mfa-error' : 'mfa-hint'}
        />
        {error ? <p id="mfa-error" className="field-error" role="alert">{error}</p> : <p id="mfa-hint" className="hint">Google Authenticator, Microsoft Authenticator or Authy. The code changes every 30 seconds.</p>}
        <Btn type="submit" tone="primary" busy={busy} disabled={code.replace(/\D/g, '').length !== 6} className="mt-4 w-full">Continue</Btn>
      </form>
      <button type="button" onClick={onLogout} className="mt-3 min-h-11 text-[0.875rem] font-medium text-slate underline">Log out</button>
    </Gate>
  );
}

export default function AdminLayout() {
  const [me, setMe] = useState({ loading: true, user: null, error: null });
  const [summary, setSummary] = useState(null);
  const [sheet, setSheet] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const loadMe = useCallback(() => {
    api('/me')
      .then(({ user }) => setMe({ loading: false, user, error: null }))
      .catch((error) => setMe({ loading: false, user: null, error }));
  }, []);
  useEffect(loadMe, [loadMe]);

  const ready = me.user && me.user.isStaff && me.user.mfaVerified;
  const refreshSummary = useCallback(() => {
    api('/admin/summary').then(setSummary).catch(() => {});
  }, []);
  useEffect(() => {
    if (!ready) return undefined;
    refreshSummary();
    const t = setInterval(refreshSummary, 60_000);
    return () => clearInterval(t);
  }, [ready, refreshSummary]);

  useEffect(() => {
    if (!me.loading && !me.error && !me.user) {
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    }
  }, [me, navigate, location.pathname, location.search]);

  // Move focus to the page heading after navigation so screen-reader users land on the new screen.
  useEffect(() => {
    setSheet(false);
    const h = document.querySelector('#admin-main h1');
    if (h) {
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
    }
  }, [location.pathname]);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.assign('/login');
  };

  const ctx = useMemo(
    () => ({ user: me.user, isOwner: me.user?.role === 'admin', summary, refreshSummary }),
    [me.user, summary, refreshSummary],
  );

  if (me.loading || (!me.user && !me.error)) {
    return <div className="grid min-h-dvh place-items-center"><Loading label="Checking your access" /></div>;
  }
  if (me.error) {
    return (
      <Gate title="Could not reach the server">
        <p className="mt-3 text-slate">{me.error.message}</p>
        <Btn tone="primary" className="mt-4" onClick={loadMe}>Try again</Btn>
      </Gate>
    );
  }
  if (!me.user.isStaff) {
    return (
      <Gate title="No access">
        <p className="mt-3 text-[0.9375rem] text-slate">
          You are logged in as {me.user.email || me.user.phone}. This account is not set up for the shop dashboard. Ask the owner to add you as staff.
        </p>
        <div className="mt-5 flex gap-2">
          <Btn tone="primary" to="/">Go to the shop</Btn>
          <Btn tone="ghost" onClick={logout}>Log out</Btn>
        </div>
      </Gate>
    );
  }
  if (!me.user.mfaVerified) return <MfaForm onDone={loadMe} onLogout={logout} setup={Boolean(me.user.mfaSetupNeeded)} />;

  const owner = me.user.role === 'admin';
  return (
    <AdminCtx.Provider value={ctx}>
      <div className="min-h-dvh text-[0.9375rem] lg:grid lg:grid-cols-[232px_1fr]">
        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-dvh flex-col border-r border-rule py-4 lg:flex">
          <Link to="/admin" className="mx-3 mb-5 flex min-h-10 items-center gap-2 rounded-control px-3 text-[1.0625rem] font-bold hover:bg-dhundh">
            Parosa <span className="font-medium text-slate">admin</span>
          </Link>
          <div className="min-h-0 flex-1 overflow-y-auto px-3">
            <NavList summary={summary} owner={owner} />
          </div>
          <UserBox user={me.user} onLogout={logout} />
        </aside>

        {/* Mobile top bar */}
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-rule bg-chuna px-2 lg:hidden">
          <button type="button" onClick={() => setSheet(true)} className="grid h-11 w-11 place-items-center rounded-control hover:bg-dhundh" aria-label="Open admin menu" aria-expanded={sheet}>
            <Menu size={20} strokeWidth={1.75} />
          </button>
          <Link to="/admin" className="font-bold">Parosa <span className="font-medium text-slate">admin</span></Link>
          <div className="ml-auto flex gap-1 pr-1">
            {[['to_confirm', 'Confirm', summary?.queues?.placed], ['to_pack', 'Pack', summary?.queues?.confirmed], ['to_ship', 'Ship', summary?.queues?.packed]]
              .filter(([, , n]) => n > 0)
              .map(([q, l, n]) => (
                <Link key={q} to={`/admin/orders?queue=${q}`} className="inline-flex min-h-9 items-center gap-1 rounded-control bg-dhundh px-2 text-[0.8125rem] font-semibold">
                  {l} <span className="tnum">{n}</span>
                </Link>
              ))}
          </div>
        </header>
        <Dialog open={sheet} onClose={() => setSheet(false)} title="Menu" side="left">
          <NavList summary={summary} owner={owner} onNavigate={() => setSheet(false)} />
          <UserBox user={me.user} onLogout={logout} />
        </Dialog>

        <div id="admin-main" className="min-w-0 px-4 pt-5 pb-24 sm:px-6 lg:px-8 lg:pt-7">
          <div className="mx-auto max-w-[1180px]">
            <Outlet context={ctx} />
          </div>
        </div>
      </div>
    </AdminCtx.Provider>
  );
}
