// GST tax invoice: numbered per financial year when the order ships, rendered as a PDF
// on request from the stored order snapshot (so it never changes after issue).
import PDFDocument from 'pdfkit';
import { Counter, Order, OrderItem, sequelize } from '../models/index.js';
import { getSettings } from './settings.js';

function financialYear(d = new Date()) {
  // Indian FY runs April–March, e.g. 2026-27.
  const ist = new Date(d.getTime() + 5.5 * 3600e3);
  const y = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

export async function issueInvoice(orderId) {
  return sequelize.transaction(async (transaction) => {
    const order = await Order.findByPk(orderId, { transaction, lock: transaction.LOCK?.UPDATE });
    if (!order || order.invoice_number) return order?.invoice_number;
    const fy = financialYear();
    const name = `invoice:${fy}`;
    if (!(await Counter.findByPk(name, { transaction }))) await Counter.create({ name, value: 0 }, { transaction });
    await Counter.increment('value', { where: { name }, transaction });
    const counter = await Counter.findByPk(name, { transaction });
    const number = `PRS/${fy}/${String(counter.value).padStart(5, '0')}`;
    await order.update({ invoice_number: number, invoiced_at: new Date() }, { transaction });
    return number;
  });
}

const rs = (paise) => `Rs. ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function renderInvoicePdf(orderId) {
  const settings = await getSettings();
  const order = await Order.findByPk(orderId, { include: [{ model: OrderItem, as: 'items' }] });
  if (!order?.invoice_number) return null;
  const store = settings.store;
  const intraState = (store.state || '').toLowerCase() === (order.ship_state || '').toLowerCase();

  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Invoice ${order.invoice_number}`, Author: store.legalName || 'Parosa' } });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const ink = '#1D2B4F';
  const muted = '#5B6478';
  doc.fillColor(ink).font('Helvetica-Bold').fontSize(20).text('Tax Invoice', { align: 'right' });
  doc.moveUp().fontSize(18).text(store.brandName || 'Parosa');
  doc.font('Helvetica').fontSize(9).fillColor(muted);
  doc.text(store.legalName || '');
  doc.text([store.addressLine, store.city, store.state, store.pincode].filter(Boolean).join(', '));
  if (store.gstin) doc.text(`GSTIN: ${store.gstin}`);
  if (store.fssaiLicense) doc.text(`FSSAI Lic. No.: ${store.fssaiLicense}`);
  doc.moveDown();

  const top = doc.y;
  doc.fillColor(ink).font('Helvetica-Bold').fontSize(10).text('Bill to / Ship to', 48, top);
  doc.font('Helvetica').fontSize(9).fillColor(ink);
  doc.text(order.ship_name);
  doc.text([order.ship_line1, order.ship_line2, order.ship_landmark].filter(Boolean).join(', '), { width: 260 });
  doc.text(`${order.ship_city}, ${order.ship_state} ${order.ship_pincode}`);
  doc.text(`Phone: ${order.ship_phone}`);
  if (order.billing_gstin) doc.text(`GSTIN: ${order.billing_gstin}`);

  doc.font('Helvetica').fontSize(9);
  const meta = [
    ['Invoice no.', order.invoice_number],
    ['Invoice date', new Date(order.invoiced_at).toLocaleDateString('en-IN')],
    ['Order no.', order.order_number],
    ['Order date', new Date(order.created_at).toLocaleDateString('en-IN')],
    ['Place of supply', order.ship_state],
    ['Payment', order.payment_method === 'cod' ? 'Cash on delivery' : 'Prepaid'],
  ];
  meta.forEach(([k, v], i) => {
    doc.fillColor(muted).text(k, 330, top + i * 14, { width: 90 });
    doc.fillColor(ink).text(v, 420, top + i * 14, { width: 130, align: 'right' });
  });
  doc.y = Math.max(doc.y, top + meta.length * 14) + 18;

  const cols = [
    { k: 'Item', w: 170 }, { k: 'HSN', w: 50 }, { k: 'Qty', w: 30, a: 'right' }, { k: 'Taxable', w: 70, a: 'right' },
    { k: intraState ? 'CGST+SGST' : 'IGST', w: 80, a: 'right' }, { k: 'Total', w: 99, a: 'right' },
  ];
  const drawRow = (vals, bold = false) => {
    const y = doc.y;
    let x = 48;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(ink);
    let h = 0;
    cols.forEach((c, i) => {
      doc.text(vals[i], x, y, { width: c.w, align: c.a || 'left' });
      h = Math.max(h, doc.y - y);
      x += c.w;
    });
    doc.y = y + h + 6;
    doc.moveTo(48, doc.y - 3).lineTo(547, doc.y - 3).strokeColor('#EEF1F6').stroke();
  };
  drawRow(cols.map((c) => c.k), true);
  for (const i of order.items) {
    const taxable = i.line_total_paise - i.line_tax_paise;
    const rate = i.gst_rate_bp / 100;
    drawRow([
      `${i.product_name} (${i.variant_label})\nSKU ${i.sku}`,
      i.hsn_code || '-',
      String(i.quantity),
      rs(taxable),
      `${rs(i.line_tax_paise)}\n@ ${intraState ? `${rate / 2}%+${rate / 2}%` : `${rate}%`}`,
      rs(i.line_total_paise),
    ]);
  }
  const charges = order.shipping_fee_paise + order.cod_fee_paise;
  if (charges) {
    const itemTax = order.items.reduce((s, i) => s + i.line_tax_paise, 0);
    const chargeTax = order.tax_total_paise - itemTax;
    drawRow(['Delivery & handling charges', '996812', '1', rs(charges - chargeTax), rs(chargeTax), rs(charges)]);
  }
  doc.moveDown(0.5);
  const totalsRows = [
    ['Items total', rs(order.items_subtotal_paise)],
    ...(order.discount_paise ? [[`Coupon ${order.coupon_code || ''}`.trim(), `- ${rs(order.discount_paise)}`]] : []),
    ...(order.points_discount_paise ? [[`Parosa points (${order.points_redeemed})`, `- ${rs(order.points_discount_paise)}`]] : []),
    ...(order.shipping_fee_paise ? [['Delivery', rs(order.shipping_fee_paise)]] : []),
    ...(order.cod_fee_paise ? [['Cash on delivery fee', rs(order.cod_fee_paise)]] : []),
    ['Tax included (GST)', rs(order.tax_total_paise)],
    ['Invoice total', rs(order.grand_total_paise)],
  ];
  totalsRows.forEach(([k, v], idx) => {
    const last = idx === totalsRows.length - 1;
    const y = doc.y;
    doc.font(last ? 'Helvetica-Bold' : 'Helvetica').fontSize(last ? 11 : 9).fillColor(ink);
    doc.text(k, 330, y, { width: 120 });
    doc.text(v, 450, y, { width: 97, align: 'right' });
    doc.moveDown(0.3);
  });
  doc.moveDown(2);
  doc.font('Helvetica').fontSize(8).fillColor(muted).text('Prices are inclusive of GST. This is a computer-generated invoice and does not need a signature.', 48);
  doc.end();
  return done;
}
