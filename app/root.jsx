import { Links, Meta, Outlet, Scripts, ScrollRestoration, isRouteErrorResponse, useLoaderData, useRouteLoaderData, useMatches, Link } from 'react-router';
import { MotionConfig } from 'framer-motion';
import './styles/app.css';
import { CartProvider } from './components/cart.jsx';
import { Header } from './components/Header.jsx';
import { Footer } from './components/Footer.jsx';
import { ToastProvider } from './components/toast.jsx';
import { WishlistProvider } from './components/wishlist.jsx';
import { AdConsent } from './components/AdConsent.jsx';
import { NavProgress } from './components/NavProgress.jsx';
import { WhatsAppButton } from './components/WhatsAppButton.jsx';

export const links = () => [
  { rel: 'preload', href: '/fonts/anek-latin.woff2', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
  { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
  { rel: 'icon', href: '/brand/icon-192.png', type: 'image/png', sizes: '192x192' },
  { rel: 'apple-touch-icon', href: '/brand/apple-touch-icon.png' },
  { rel: 'manifest', href: '/manifest.webmanifest' },
];

export async function loader({ context }) {
  const settings = await context.services.publicSettings();
  return {
    user: context.user,
    settings,
    appUrl: context.appUrl,
    razorpayKeyId: context.razorpayKeyId,
    metaPixelId: context.metaPixelId || null,
    nonce: context.nonce,
  };
}

export function useRootData() {
  return useRouteLoaderData('root');
}

export function Layout({ children }) {
  const data = useRouteLoaderData('root');
  const matches = useMatches();
  const bare = matches.some((m) => m.handle?.bare);
  const nonce = data?.nonce;
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        {/* Home's shelf arrival plays once per session: mark repeat visits before first paint. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: "try{if(sessionStorage.getItem('parosa:shelf'))document.documentElement.dataset.shelf='seen'}catch(e){}" }} />
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#1D2B4F" />
        <meta name="format-detection" content="telephone=no" />
        <Meta />
        <Links nonce={nonce} />
      </head>
      <body className="min-h-dvh flex flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:bg-chuna focus:px-4 focus:py-2 focus:rounded-control">
          Skip to content
        </a>
        <MotionConfig reducedMotion="user">
          <ToastProvider>
            <CartProvider>
              <WishlistProvider user={data?.user}>
                {!bare && <Header user={data?.user} settings={data?.settings} />}
                <main id="main" className="flex-1">
                  {children}
                </main>
                {!bare && <Footer settings={data?.settings} />}
                {!bare && <WhatsAppButton number={data?.settings?.store?.whatsappNumber} />}
                <AdConsent pixelId={data?.metaPixelId} />
              </WishlistProvider>
            </CartProvider>
          </ToastProvider>
        </MotionConfig>
        <ScrollRestoration nonce={nonce} />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

export default function App() {
  useLoaderData();
  return (
    <>
      <NavProgress />
      <Outlet />
    </>
  );
}

const ERROR_SHELF = [
  { to: '/category/atta', label: 'Atta', hi: 'आटा', field: 'field-aasmani' },
  { to: '/category/spices', label: 'Spices', hi: 'मसाले', field: 'field-haldi' },
  { to: '/category/mustard-oil', label: 'Mustard oil', hi: 'सरसों तेल', field: 'field-sarson' },
];

export function ErrorBoundary({ error }) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const title = notFound ? 'We could not find that page' : 'Something went wrong';
  return (
    <section className="page py-16 md:py-24">
      <title>{`${title} | Parosa`}</title>
      <meta name="robots" content="noindex" />
      <div className="grid gap-12 md:grid-cols-12">
        <div className="md:col-span-6">
          <p className="t-meta text-slate">{notFound ? 'Error 404' : 'Error'}</p>
          <h1 className="t-h1 mt-2 max-w-[16ch]">{title}</h1>
          <p className="mt-4 max-w-[46ch] text-slate">
            {notFound
              ? 'The link may be old or mistyped. Everything we sell is on the shop page, or start from one of the shelves.'
              : 'Please try again in a moment. If it keeps happening, write to us and we will sort it out.'}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/products" className="inline-flex min-h-12 items-center rounded-control bg-neel px-5 font-semibold text-chuna hover:bg-neel-soft">
              Go to the shop
            </Link>
            <Link to={notFound ? '/' : '/contact'} className="inline-flex min-h-12 items-center rounded-control px-5 font-semibold text-neel hover:bg-dhundh">
              {notFound ? 'Home page' : 'Contact us'}
            </Link>
          </div>
        </div>
        {notFound && (
          <ul className="grid grid-cols-3 gap-2 md:col-span-6">
            {ERROR_SHELF.map((c) => (
              <li key={c.to}>
                <Link to={c.to} className={`${c.field} flex aspect-[3/4] flex-col justify-end p-3 text-neel hover:underline md:p-4`}>
                  <span lang="hi" className="deva-display text-xl md:text-3xl">{c.hi}</span>
                  <span className="font-semibold">{c.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
