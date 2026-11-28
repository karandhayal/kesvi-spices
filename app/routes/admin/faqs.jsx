import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { noindex } from '../../lib/seo.js';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/toast.jsx';
import { useAdmin, useApi, useAction, PageHeader, Loading, ErrorNote, Empty, Btn, Block, Dialog, Confirm, Text, Select, Toggle, Badge } from '../../components/admin/kit.jsx';

export const meta = () => noindex('FAQs · Admin');

const blank = { question: '', answer: '', sortOrder: 0, isActive: true };

// Site-wide questions show on /faq; product questions show on that product's page.
export default function Faqs() {
  const { isOwner } = useAdmin();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const productId = params.get('product') || '';
  const products = useApi('/admin/products');
  const { data, error, reload } = useApi(`/admin/faqs${productId ? `?productId=${productId}` : ''}`);
  const { busy, errors, setErrors, run } = useAction(toast);
  const [editing, setEditing] = useState(null); // { id?, question, answer, sortOrder, isActive }
  const [deleting, setDeleting] = useState(null);

  const where = productId ? products.data?.products.find((p) => String(p.id) === productId)?.name : null;

  function save() {
    const body = { question: editing.question, answer: editing.answer, sortOrder: Number(editing.sortOrder) || 0, isActive: editing.isActive };
    return run('save', () => (editing.id
      ? api(`/admin/faqs/${editing.id}`, { method: 'PUT', body })
      : api('/admin/faqs', { method: 'POST', body: { ...body, productId: productId ? Number(productId) : null } })), {
      success: 'Saved.',
      onDone: () => {
        setEditing(null);
        reload();
      },
    });
  }

  const toggle = (f) => run(`t-${f.id}`, () => api(`/admin/faqs/${f.id}`, { method: 'PUT', body: { isActive: !f.isActive } }), { success: f.isActive ? 'Hidden from the shop.' : 'Shown on the shop.', onDone: reload });

  return (
    <>
      <PageHeader title="Questions and answers" sub="Site-wide questions appear on the FAQ page. Product questions appear on that product's page.">
        {isOwner && <Btn tone="primary" onClick={() => { setErrors({}); setEditing({ ...blank, sortOrder: (data?.faqs.length || 0) * 10 }); }}>Add question</Btn>}
      </PageHeader>
      <Select label="Show questions for" value={productId} onChange={(e) => setParams(e.target.value ? { product: e.target.value } : {})} className="mb-5 max-w-md">
        <option value="">FAQ page (site-wide)</option>
        {products.data?.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.faqs.length === 0 ? (
        <Empty>No questions yet for {where || 'the FAQ page'}.</Empty>
      ) : (
        <ul className="space-y-2">
          {data.faqs.map((f) => (
            <li key={f.id}>
              <Block className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{f.question} {!f.isActive && <Badge>Hidden</Badge>}</p>
                  <p className="mt-1 max-w-[75ch] whitespace-pre-line text-[0.9375rem] text-slate">{f.answer}</p>
                </div>
                {isOwner && (
                  <div className="flex gap-1">
                    <Btn size="sm" tone="ghost" busy={busy === `t-${f.id}`} onClick={() => toggle(f)}>{f.isActive ? 'Hide' : 'Show'}</Btn>
                    <Btn size="sm" onClick={() => { setErrors({}); setEditing(f); }}>Edit</Btn>
                    <Btn size="sm" tone="danger" onClick={() => setDeleting(f)}>Delete</Btn>
                  </div>
                )}
              </Block>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit question' : `New question${where ? ` for ${where}` : ' for the FAQ page'}`}
        wide
        footer={<><Btn tone="ghost" onClick={() => setEditing(null)}>Cancel</Btn><Btn tone="primary" busy={busy === 'save'} onClick={save}>Save</Btn></>}
      >
        {editing && (
          <div className="grid gap-4">
            <Text label="Question" value={editing.question} onChange={(e) => setEditing({ ...editing, question: e.target.value })} maxLength={300} counter={300} error={errors.question} />
            <Text label="Answer" rows={6} value={editing.answer} onChange={(e) => setEditing({ ...editing, answer: e.target.value })} maxLength={4000} error={errors.answer} hint="Plain words. Facts only: no health claims you cannot back up." />
            <Text label="Order" type="number" min={0} max={1000} value={editing.sortOrder} onChange={(e) => setEditing({ ...editing, sortOrder: e.target.value })} hint="Lower numbers show first." className="max-w-40" />
            <Toggle label="Show on the shop" checked={editing.isActive} onChange={(v) => setEditing({ ...editing, isActive: v })} />
            {errors._ && <p className="field-error">{errors._}</p>}
          </div>
        )}
      </Dialog>
      <Confirm
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this question?"
        body={deleting?.question}
        confirmLabel="Delete"
        tone="danger"
        busy={busy === 'del'}
        onConfirm={() => run('del', () => api(`/admin/faqs/${deleting.id}`, { method: 'DELETE' }), { success: 'Deleted.', onDone: () => { setDeleting(null); reload(); } })}
      />
    </>
  );
}
