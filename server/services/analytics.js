// Owner analytics, customer segments and "frequently bought together".
// Figures come straight from orders and carts; nothing extra is tracked about visitors.
import { Op, fn, col } from 'sequelize';
import { Cart, CartItem, Order, OrderItem, User, sequelize } from '../models/index.js';
import { customerCode } from '../lib/customerCode.js';

// Orders that count as sales (money taken or due).
export const SALE_STATUSES = ['placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
const IST_OFFSET_MIN = 330;
const istDay = (d) => new Date(new Date(d).getTime() + IST_OFFSET_MIN * 60e3).toISOString().slice(0, 10);

/** Dashboard for the last `days` days (IST calendar days), with the previous period for comparison. */
export async function overview({ days = 30, now = new Date() } = {}) {
  const start = new Date(now.getTime() - days * 86400e3);
  const prevStart = new Date(start.getTime() - days * 86400e3);
  const [orders, prevOrders] = await Promise.all([
    Order.findAll({ where: { status: { [Op.in]: SALE_STATUSES }, created_at: { [Op.gte]: start } }, attributes: ['id', 'user_id', 'grand_total_paise', 'payment_method', 'created_at'], raw: true }),
    Order.findAll({ where: { status: { [Op.in]: SALE_STATUSES }, created_at: { [Op.gte]: prevStart, [Op.lt]: start } }, attributes: ['grand_total_paise'], raw: true }),
  ]);
  const revenue = orders.reduce((s, o) => s + o.grand_total_paise, 0);
  const prevRevenue = prevOrders.reduce((s, o) => s + o.grand_total_paise, 0);

  // Revenue and orders per day, every day present (zeros included).
  const byDay = new Map();
  for (let i = days - 1; i >= 0; i--) byDay.set(istDay(new Date(now.getTime() - i * 86400e3)), { day: '', revenuePaise: 0, orders: 0 });
  for (const o of orders) {
    const d = byDay.get(istDay(o.created_at));
    if (d) { d.revenuePaise += o.grand_total_paise; d.orders += 1; }
  }
  const series = [...byDay.entries()].map(([day, v]) => ({ ...v, day }));

  // Customers: new (first ever sale in the period) and repeat rate (of buyers in the period, share with 2+ lifetime orders).
  const buyerIds = [...new Set(orders.map((o) => o.user_id))];
  const lifetime = buyerIds.length
    ? await Order.findAll({ where: { user_id: buyerIds, status: { [Op.in]: SALE_STATUSES } }, attributes: ['user_id', [fn('COUNT', col('id')), 'n'], [fn('MIN', col('created_at')), 'first']], group: ['user_id'], raw: true })
    : [];
  const newCustomers = lifetime.filter((r) => new Date(r.first) >= start).length;
  const repeatBuyers = lifetime.filter((r) => Number(r.n) >= 2).length;

  // Bestsellers by units and revenue.
  const best = orders.length
    ? await OrderItem.findAll({
        where: { order_id: orders.map((o) => o.id) },
        attributes: ['product_name', [fn('SUM', col('quantity')), 'units'], [fn('SUM', col('line_total_paise')), 'revenue']],
        group: ['product_name'],
        order: [[fn('SUM', col('line_total_paise')), 'DESC']],
        limit: 8,
        raw: true,
      })
    : [];

  // Carts: logged-in carts touched in the period. "Left" = still holding items now.
  const carts = await Cart.findAll({ where: { user_id: { [Op.ne]: null }, updated_at: { [Op.gte]: start } }, attributes: ['id'], include: [{ model: CartItem, as: 'items', attributes: ['id'], required: false }] });
  const leftWithItems = carts.filter((c) => c.items.length > 0).length;
  const cartBase = leftWithItems + orders.length;

  const [rto, shippedOrDone] = await Promise.all([
    Order.count({ where: { status: { [Op.in]: ['rto', 'rto_received'] }, created_at: { [Op.gte]: start } } }),
    Order.count({ where: { status: { [Op.in]: ['shipped', 'out_for_delivery', 'delivered', 'rto', 'rto_received'] }, created_at: { [Op.gte]: start } } }),
  ]);

  return {
    days,
    revenuePaise: revenue,
    previousRevenuePaise: prevRevenue,
    orders: orders.length,
    previousOrders: prevOrders.length,
    aovPaise: orders.length ? Math.round(revenue / orders.length) : 0,
    newCustomers,
    buyers: buyerIds.length,
    repeatRate: buyerIds.length ? repeatBuyers / buyerIds.length : 0,
    codShare: orders.length ? orders.filter((o) => o.payment_method === 'cod').length / orders.length : 0,
    rtoRate: shippedOrDone ? rto / shippedOrDone : 0,
    cartsLeft: leftWithItems,
    cartAbandonmentRate: cartBase ? leftWithItems / cartBase : 0,
    bestsellers: best.map((b) => ({ name: b.product_name, units: Number(b.units), revenuePaise: Number(b.revenue) })),
    series,
  };
}

// ---- Customer segments ------------------------------------------------------------------------

export const SEGMENTS = {
  all: 'All customers',
  new: 'New (joined in 30 days)',
  repeat: 'Repeat (2+ orders)',
  lapsed: 'Lapsed (no order in 60 days)',
  high_value: 'Top 10% by spend',
  cod_only: 'Cash on delivery only',
  no_orders: 'Signed up, never ordered',
};

/** Every customer with lifetime order stats; filtered by segment. */
export async function customersWithStats({ segment = 'all', q, now = new Date() } = {}) {
  const where = { role: 'customer', deleted_at: null };
  if (q) {
    const like = { [Op.like]: `%${String(q).replace(/[%_\\]/g, (m) => `\\${m}`)}%` };
    where[Op.or] = [{ name: like }, { email: like }, { phone: like }];
  }
  const [users, stats] = await Promise.all([
    User.findAll({ where, order: [['created_at', 'DESC']], raw: true }),
    Order.findAll({
      where: { status: { [Op.in]: SALE_STATUSES }, user_id: { [Op.ne]: null } },
      attributes: [
        'user_id',
        [fn('COUNT', col('id')), 'n'],
        [fn('SUM', col('grand_total_paise')), 'spent'],
        [fn('MAX', col('created_at')), 'last'],
        [fn('SUM', sequelize.literal("CASE WHEN payment_method = 'cod' THEN 1 ELSE 0 END")), 'cod'],
      ],
      group: ['user_id'],
      raw: true,
    }),
  ]);
  const by = new Map(stats.map((s) => [s.user_id, s]));
  let rows = users.map((u) => {
    const s = by.get(u.id);
    return {
      id: u.id, customerCode: customerCode(u.id), name: u.name, email: u.email, phone: u.phone, status: u.status,
      codBlocked: Boolean(u.cod_blocked), rtoCount: u.rto_count, createdAt: u.created_at, marketingOptIn: Boolean(u.marketing_opt_in),
      orders: Number(s?.n || 0), spentPaise: Number(s?.spent || 0), lastOrderAt: s?.last || null, codOrders: Number(s?.cod || 0),
    };
  });
  const day = 86400e3;
  if (segment === 'new') rows = rows.filter((r) => now - new Date(r.createdAt) <= 30 * day);
  if (segment === 'repeat') rows = rows.filter((r) => r.orders >= 2);
  if (segment === 'lapsed') rows = rows.filter((r) => r.orders >= 1 && now - new Date(r.lastOrderAt) > 60 * day);
  if (segment === 'cod_only') rows = rows.filter((r) => r.orders >= 1 && r.codOrders === r.orders);
  if (segment === 'no_orders') rows = rows.filter((r) => r.orders === 0);
  if (segment === 'high_value') {
    const buyers = rows.filter((r) => r.spentPaise > 0).sort((a, b) => b.spentPaise - a.spentPaise);
    rows = buyers.slice(0, Math.max(1, Math.ceil(buyers.length * 0.1)));
  }
  return rows;
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  // Neutralise spreadsheet formulas; quote anything with commas, quotes or line breaks.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export function customersCsv(rows) {
  const head = ['Customer ID', 'Name', 'Email', 'Phone', 'Orders', 'Spent (Rs)', 'Last order', 'Joined', 'Offers opt-in', 'Status'];
  const lines = rows.map((r) => [r.customerCode, r.name, r.email, r.phone, r.orders, (r.spentPaise / 100).toFixed(2), r.lastOrderAt ? istDay(r.lastOrderAt) : '', istDay(r.createdAt), r.marketingOptIn ? 'yes' : 'no', r.status].map(csvCell).join(','));
  return `﻿${[head.join(','), ...lines].join('\r\n')}\r\n`;
}

// ---- Frequently bought together --------------------------------------------------------------

let pairs = { at: 0, map: new Map() };
/** product id → other product ids, most often in the same order first (last 180 days, cached 1 hour). */
async function pairIndex() {
  if (Date.now() - pairs.at < 3600e3) return pairs.map;
  const rows = await OrderItem.findAll({
    attributes: ['order_id', 'product_id'],
    where: { product_id: { [Op.ne]: null } },
    include: [{ model: Order, as: 'order', attributes: [], where: { status: { [Op.in]: SALE_STATUSES }, created_at: { [Op.gte]: new Date(Date.now() - 180 * 86400e3) } } }],
    raw: true,
  });
  const byOrder = new Map();
  for (const r of rows) {
    if (!byOrder.has(r.order_id)) byOrder.set(r.order_id, new Set());
    byOrder.get(r.order_id).add(r.product_id);
  }
  const counts = new Map();
  for (const set of byOrder.values()) {
    for (const a of set) for (const b of set) {
      if (a === b) continue;
      if (!counts.has(a)) counts.set(a, new Map());
      counts.get(a).set(b, (counts.get(a).get(b) || 0) + 1);
    }
  }
  const map = new Map([...counts.entries()].map(([a, m]) => [a, [...m.entries()].filter(([, n]) => n >= 2).sort((x, y) => y[1] - x[1]).map(([b]) => b)]));
  pairs = { at: Date.now(), map };
  return map;
}
export async function boughtTogetherIds(productId, limit = 3) {
  return ((await pairIndex()).get(productId) || []).slice(0, limit);
}
export const resetPairs = () => { pairs = { at: 0, map: new Map() }; };
