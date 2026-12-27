import { index, layout, prefix, route } from '@react-router/dev/routes';

export default [
  index('routes/home.jsx'),
  route('products', 'routes/products.jsx', { id: 'products' }),
  route('category/:slug', 'routes/products.jsx', { id: 'category' }),
  route('products/:slug', 'routes/product.jsx'),
  route('about', 'routes/about.jsx'),
  route('atta', 'routes/atta.jsx'),
  route('organic-atta', 'routes/organic-atta.jsx'),
  route('stores', 'routes/stores.jsx'),
  route('distributors', 'routes/distributors.jsx'),
  route('contact', 'routes/contact.jsx'),
  route('faq', 'routes/faq.jsx'),
  route('unsubscribe', 'routes/unsubscribe.jsx'),
  route('privacy', 'routes/legal.jsx', { id: 'privacy' }),
  route('terms', 'routes/legal.jsx', { id: 'terms' }),
  route('refunds', 'routes/legal.jsx', { id: 'refunds' }),
  route('shipping', 'routes/legal.jsx', { id: 'shipping' }),

  route('login', 'routes/login.jsx'),
  route('cart', 'routes/cart.jsx'),
  route('checkout', 'routes/checkout.jsx'),
  route('order/:orderNumber/placed', 'routes/order-placed.jsx'),

  layout('routes/account/layout.jsx', [
    ...prefix('account', [
      index('routes/account/profile.jsx'),
      route('orders', 'routes/account/orders.jsx'),
      route('orders/:orderNumber', 'routes/account/order.jsx'),
      route('addresses', 'routes/account/addresses.jsx'),
      route('wishlist', 'routes/account/wishlist.jsx'),
      route('rewards', 'routes/account/rewards.jsx'),
    ]),
  ]),

  layout('routes/admin/layout.jsx', [
    ...prefix('admin', [
      index('routes/admin/dashboard.jsx'),
      route('orders', 'routes/admin/orders.jsx'),
      route('orders/:orderNumber', 'routes/admin/order.jsx'),
      route('products', 'routes/admin/products.jsx'),
      route('products/:id', 'routes/admin/product-edit.jsx'),
      route('inventory', 'routes/admin/inventory.jsx'),
      route('pricing', 'routes/admin/pricing.jsx'),
      route('coupons', 'routes/admin/coupons.jsx'),
      route('customers', 'routes/admin/customers.jsx'),
      route('customers/:id', 'routes/admin/customer.jsx'),
      route('returns', 'routes/admin/returns.jsx'),
      route('reviews', 'routes/admin/reviews.jsx'),
      route('faqs', 'routes/admin/faqs.jsx'),
      route('analytics', 'routes/admin/analytics.jsx'),
      route('shipping', 'routes/admin/shipping.jsx'),
      route('leads', 'routes/admin/leads.jsx'),
      route('stores', 'routes/admin/stores.jsx'),
      route('settings', 'routes/admin/settings.jsx'),
      route('audit', 'routes/admin/audit.jsx'),
    ]),
  ]),

  route('*', 'routes/not-found.jsx'),
];
