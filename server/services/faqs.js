// Questions and answers: per product (shown on the product page) or site-wide (product_id null, shown on /faq).
import { Faq, Product } from '../models/index.js';
import { notFound } from '../lib/errors.js';

const serialize = (f) => ({ id: f.id, question: f.question, answer: f.answer, sortOrder: f.sort_order, isActive: Boolean(f.is_active), productId: f.product_id });

export async function publicFaqs(productId = null) {
  const rows = await Faq.findAll({ where: { product_id: productId, is_active: true }, order: [['sort_order', 'ASC'], ['id', 'ASC']] });
  return rows.map((f) => ({ id: f.id, question: f.question, answer: f.answer }));
}

export async function adminFaqs(productId = null) {
  const rows = await Faq.findAll({ where: { product_id: productId }, order: [['sort_order', 'ASC'], ['id', 'ASC']] });
  return rows.map(serialize);
}

export async function createFaq({ productId = null, question, answer, sortOrder = 0, isActive = true }) {
  if (productId && !(await Product.count({ where: { id: productId } }))) throw notFound('Product not found.');
  return serialize(await Faq.create({ product_id: productId, question, answer, sort_order: sortOrder, is_active: isActive }));
}

export async function updateFaq(id, { question, answer, sortOrder, isActive }) {
  const f = await Faq.findByPk(id);
  if (!f) throw notFound('Question not found.');
  const before = serialize(f);
  await f.update({
    ...(question !== undefined ? { question } : {}),
    ...(answer !== undefined ? { answer } : {}),
    ...(sortOrder !== undefined ? { sort_order: sortOrder } : {}),
    ...(isActive !== undefined ? { is_active: isActive } : {}),
  });
  return { before, after: serialize(f) };
}

export async function deleteFaq(id) {
  const f = await Faq.findByPk(id);
  if (!f) throw notFound('Question not found.');
  const before = serialize(f);
  await f.destroy();
  return before;
}
