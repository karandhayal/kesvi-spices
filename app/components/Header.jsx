import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
import { Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useCart } from './cart.jsx';
import { SearchPanel } from './SearchPanel.jsx';
import { MegaItem } from './MegaMenu.jsx';

const NAV = [
  { to: '/category/combos', label: 'Combos', hi: 'कॉम्बो', slug: 'combos' },
  { to: '/category/atta', label: 'Atta', hi: 'आटा', slug: 'atta' },
  { to: '/category/spices', label: 'Spices', hi: 'मसाले', slug: 'spices' },
  { to: '/category/mustard-oil', label: 'Mustard oil', hi: 'सरसों का तेल', slug: 'mustard-oil' },
  { to: '/about', label: 'Our mill', hi: 'हमारी चक्की' },
];

export function Logo({ className = '' }) {
  return (
    <Link to="/" className={`flex items-center gap-2 ${className}`} aria-label="Parosa home">
      <img src="/brand/logo-mark.webp" alt="" width="44" height="30" className="h-[30px] w-auto" />
      <img src="/brand/logo-word.webp" alt="Parosa" width="104" height="22" className="h-[18px] w-auto md:h-[20px]" />
    </Link>
  );
}

export function Header({ user }) {
  const { count, setOpen, cartIconRef, bump } = useCart();
  const [menu, setMenu] = useState(false);
  const [searching, setSearching] = useState(false);
  const location = useLocation();
  const controls = useAnimationControls();

  useEffect(() => {
    setMenu(false);
    setSearching(false);
  }, [location.pathname]);
  // "/" opens search from anywhere, as on most shops.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (bump) controls.start({ scale: [1, 1.25, 1], transition: { type: 'spring', stiffness: 420, damping: 32 } });
  }, [bump, controls]);

  return (
    <header className="sticky top-0 z-50 bg-chuna">
      <div className="page flex h-[var(--header-h)] items-center gap-2">
        <button className="-ml-2 grid h-11 w-11 place-items-center rounded-control hover:bg-dhundh md:hidden" onClick={() => setMenu(true)} aria-label="Open menu" aria-expanded={menu}>
          <Menu size={20} strokeWidth={1.75} />
        </button>
        <Logo />
        <nav aria-label="Main" className="ml-8 hidden md:block">
          <ul className="flex items-center gap-1">
            {NAV.map((n) => (n.slug ? (
              <MegaItem key={n.to} to={n.to} label={n.label} slug={n.slug} />
            ) : (
              <li key={n.to}>
                <NavLink to={n.to} className={({ isActive }) => `rounded-control px-3 py-2 font-medium hover:bg-dhundh ${isActive ? 'underline decoration-2 underline-offset-[10px]' : ''}`}>
                  {n.label}
                </NavLink>
              </li>
            )))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center">
          <a
            href="/products#search"
            onClick={(e) => {
              e.preventDefault();
              setSearching(true);
            }}
            className="grid h-11 w-11 place-items-center rounded-control hover:bg-dhundh"
            aria-label="Search products"
            aria-haspopup="dialog"
          >
            <Search size={20} strokeWidth={1.75} />
          </a>
          {user?.role === 'customer' && (
            <Link to="/account/wishlist" className="hidden h-11 w-11 place-items-center rounded-control hover:bg-dhundh sm:grid" aria-label="Wishlist">
              <Heart size={20} strokeWidth={1.75} />
            </Link>
          )}
          <Link to={user ? (user.role === 'customer' ? '/account' : '/admin') : '/login'} className="hidden h-11 items-center gap-2 rounded-control px-3 font-medium hover:bg-dhundh sm:flex" aria-label={user ? 'Your account' : 'Log in'}>
            <User size={20} strokeWidth={1.75} />
            <span className="hidden lg:inline">{user ? (user.name?.split(' ')[0] || 'Account') : 'Log in'}</span>
          </Link>
          <button ref={cartIconRef} onClick={() => setOpen(true)} className="relative -mr-2 grid h-11 w-11 place-items-center rounded-control hover:bg-dhundh" aria-label={`Cart, ${count} item${count === 1 ? '' : 's'}`}>
            <ShoppingBag size={20} strokeWidth={1.75} />
            {count > 0 && (
              <motion.span animate={controls} className="tnum absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-haldi px-1 text-xs font-bold text-neel">
                {count > 99 ? '99+' : count}
              </motion.span>
            )}
          </button>
        </div>
      </div>
      <div className="leheriya" aria-hidden />
      <SearchPanel open={searching} onClose={() => setSearching(false)} />
      <AnimatePresence>
        {menu && (
          <div className="fixed inset-0 z-[70] md:hidden">
            <motion.div className="absolute inset-0 bg-neel/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenu(false)} />
            <motion.nav
              aria-label="Menu"
              className="absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col bg-chuna shadow-float"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="flex h-[var(--header-h)] items-center justify-between px-4">
                <Logo />
                <button className="grid h-11 w-11 place-items-center rounded-control hover:bg-dhundh" onClick={() => setMenu(false)} aria-label="Close menu">
                  <X size={20} strokeWidth={1.75} />
                </button>
              </div>
              <div className="leheriya" aria-hidden />
              <ul className="flex-1 overflow-y-auto px-2 py-4 text-lg">
                <li><NavLink to="/products" className="block rounded-control px-3 py-3 font-semibold hover:bg-dhundh">Shop all</NavLink></li>
                {NAV.map((n) => (
                  <li key={n.to}>
                    <NavLink to={n.to} className="flex items-baseline justify-between gap-3 rounded-control px-3 py-3 font-medium hover:bg-dhundh">
                      {n.label}
                      <span lang="hi" className="deva text-base text-slate">{n.hi}</span>
                    </NavLink>
                  </li>
                ))}
                <li><NavLink to="/stores" className="block rounded-control px-3 py-3 font-medium hover:bg-dhundh">Find a shop</NavLink></li>
                <li><NavLink to="/faq" className="block rounded-control px-3 py-3 font-medium hover:bg-dhundh">Questions</NavLink></li>
                <li><NavLink to="/contact" className="block rounded-control px-3 py-3 font-medium hover:bg-dhundh">Contact</NavLink></li>
              </ul>
              <div className="border-t border-dhundh p-4">
                <NavLink to={user ? '/account' : '/login'} className="flex min-h-12 items-center justify-center rounded-control bg-neel font-semibold text-chuna">
                  {user ? 'Your account' : 'Log in or sign up'}
                </NavLink>
                {user && <NavLink to="/account/orders" className="mt-2 flex min-h-12 items-center justify-center rounded-control font-semibold hover:bg-dhundh">My orders</NavLink>}
                {user && <NavLink to="/account/wishlist" className="mt-2 flex min-h-12 items-center justify-center rounded-control font-semibold hover:bg-dhundh">Wishlist</NavLink>}
              </div>
            </motion.nav>
          </div>
        )}
      </AnimatePresence>
    </header>
  );
}
