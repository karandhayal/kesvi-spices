import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, redirect, useLocation, useNavigate, useRevalidator, useRouteLoaderData } from 'react-router';
import { LogOut } from 'lucide-react';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { useCart } from '../../components/cart.jsx';
import { useToast } from '../../components/toast.jsx';
import { loginUrl } from '../../components/account/kit.jsx';

export const meta = () => noindex('Your account');

export function loader({ context, request }) {
  if (!context.user) {
    const url = new URL(request.url);
    throw redirect(loginUrl(url.pathname + url.search));
  }
  return null;
}

const NAV = [
  { to: '/account', label: 'Profile', end: true },
  { to: '/account/orders', label: 'My orders' },
  { to: '/account/wishlist', label: 'Wishlist' },
  { to: '/account/rewards', label: 'Rewards', rewardsOnly: true },
  { to: '/account/addresses', label: 'Addresses' },
];

export default function AccountLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const revalidator = useRevalidator();
  const { refresh } = useCart();
  const rewardsOn = Boolean(useRouteLoaderData('root')?.settings?.rewards?.enabled);
  const { toast } = useToast();
  const [me, setMe] = useState(null);
  const [leaving, setLeaving] = useState(false);

  const reloadMe = useCallback(
    () =>
      api('/me')
        .then(({ user }) => {
          if (!user) navigate(loginUrl(location.pathname), { replace: true });
          else setMe(user);
          return user;
        })
        .catch(() => null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate],
  );

  useEffect(() => {
    reloadMe();
  }, [reloadMe]);

  /** Shared by the pages: a 401 anywhere sends you to log in and back here. */
  const onApiError = useCallback(
    (err) => {
      if (err?.status === 401) {
        navigate(loginUrl(location.pathname), { replace: true });
        return true;
      }
      return false;
    },
    [navigate, location.pathname],
  );

  const signedOut = useCallback(async () => {
    await refresh();
    await revalidator.revalidate();
    navigate('/', { replace: true });
  }, [refresh, revalidator, navigate]);

  async function logout() {
    if (leaving) return;
    setLeaving(true);
    try {
      await api('/auth/logout', { method: 'POST' });
      toast('You are logged out.');
      await signedOut();
    } catch (err) {
      toast(err.message, { tone: 'error' });
      setLeaving(false);
    }
  }

  const first = me?.name?.split(' ')[0];

  return (
    <div className="page pb-20 pt-8 md:pt-12">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 md:grid-cols-12">
        <nav aria-label="Account" className="min-w-0 md:col-span-3">
          <p className="t-meta mb-2 text-slate md:mb-6 md:pt-4 md:text-base md:font-semibold md:text-neel" aria-hidden={!me}>
            {me ? (first ? `Namaste, ${first}` : 'Your account') : '\u00a0'}
          </p>
          {/* Phones: a row of tabs that scrolls sideways if it must */}
          <ul className="-mx-4 flex gap-1 overflow-x-auto border-b border-rule px-4 md:mx-0 md:block md:space-y-1 md:border-0 md:px-0">
            {NAV.filter((n) => !n.rewardsOnly || rewardsOn).map((n) => (
              <li key={n.to} className="shrink-0">
                <NavLink
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    `flex min-h-12 items-center whitespace-nowrap px-3 font-semibold transition-colors duration-[120ms] md:rounded-control md:px-4 ${
                      isActive ? 'border-b-2 border-neel text-neel md:border-0 md:bg-dhundh' : 'border-b-2 border-transparent text-slate hover:text-neel md:border-0 md:hover:bg-dhundh'
                    }`
                  }
                >
                  {n.label}
                </NavLink>
              </li>
            ))}
            <li className="shrink-0 md:mt-4 md:border-t md:border-rule md:pt-4">
              <button
                type="button"
                onClick={logout}
                disabled={leaving}
                className="flex min-h-12 items-center gap-2 whitespace-nowrap border-b-2 border-transparent px-3 font-semibold text-slate hover:text-neel md:w-full md:rounded-control md:border-0 md:px-4 md:hover:bg-dhundh"
              >
                <LogOut size={18} strokeWidth={1.75} aria-hidden className="hidden md:block" />
                Log out
              </button>
            </li>
          </ul>
        </nav>

        <div className="min-w-0 pt-8 md:col-span-9 md:pt-0">
          <Outlet context={{ me, setMe, reloadMe, onApiError, signedOut }} />
        </div>
      </div>
    </div>
  );
}
