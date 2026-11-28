import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BadgeCheck } from 'lucide-react';
import { noindex } from '../../lib/seo.js';
import { api } from '../../lib/api.js';
import { dateTime } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import { Stars } from '../../components/Stars.jsx';
import { useAdmin, useApi, useAction, PageHeader, TabLinks, Loading, ErrorNote, Empty, Btn, Block, Confirm, Text, Pager, phone } from '../../components/admin/kit.jsx';

export const meta = () => noindex('Reviews · Admin');

const TABS = [['pending', 'To approve'], ['approved', 'Published'], ['rejected', 'Rejected']];

// Every review waits here until the owner approves it; nothing reaches the shop before that.
export default function Reviews() {
  const { isOwner, summary, refreshSummary } = useAdmin();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || 'pending';
  const page = Number(params.get('page') || 1);
  const { data, error, reload } = useApi(isOwner ? `/admin/reviews?status=${status}&page=${page}` : null);
  const { busy, run } = useAction(toast);
  const [rejecting, setRejecting] = useState(null);
  const [note, setNote] = useState('');

  const decide = (r, decision, why) =>
    run(`${decision}-${r.id}`, () => api(`/admin/reviews/${r.id}/decide`, { method: 'POST', body: { decision, ...(why ? { note: why } : {}) } }), {
      success: decision === 'approve' ? 'Review published.' : 'Review rejected.',
      onDone: () => {
        setRejecting(null);
        setNote('');
        reload();
        refreshSummary();
      },
    });

  if (!isOwner) return <><PageHeader title="Reviews" /><Empty>Only the owner can approve reviews.</Empty></>;

  return (
    <>
      <PageHeader title="Reviews" sub="Customers can review a product once their order is delivered. A review appears on the shop only after you approve it." />
      <TabLinks label="Review status" current={status} tabs={TABS.map(([v, l]) => ({ value: v, label: l, to: `/admin/reviews?status=${v}`, count: v === 'pending' ? summary?.pendingReviews : undefined }))} />
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.reviews.length === 0 ? (
        <Empty>{status === 'pending' ? 'No reviews waiting for approval.' : 'Nothing here yet.'}</Empty>
      ) : (
        <ul className="space-y-3">
          {data.reviews.map((r) => (
            <li key={r.id}>
              <Block className="grid gap-4 md:grid-cols-[1fr_auto]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Stars value={r.rating} />
                    <span className="font-semibold">{r.rating}/5</span>
                    {r.product && <Link to={`/products/${r.product.slug}`} target="_blank" className="font-semibold underline">{r.product.name}</Link>}
                    {r.verified && <span className="inline-flex items-center gap-1 text-[0.8125rem] text-dhania"><BadgeCheck size={14} aria-hidden /> Delivered order</span>}
                  </div>
                  {r.title && <p className="mt-2 font-semibold">{r.title}</p>}
                  {r.body ? <p className="mt-1 max-w-[70ch] whitespace-pre-line">{r.body}</p> : <p className="mt-1 text-slate">Star rating only, no text.</p>}
                  {r.photos?.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {r.photos.map((src) => (
                        <li key={src}>
                          <a href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-control ring-1 ring-rule">
                            <img src={src} alt="Customer photo" width="96" height="96" className="h-24 w-24 object-cover" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-3 text-[0.8125rem] text-slate">
                    Shown as <span className="font-semibold text-neel">{r.name}</span> · {dateTime(r.createdAt)}
                    {r.customer && (
                      <> · <Link to={`/admin/customers/${r.customer.id}`} className="underline">{r.customer.name || r.customer.email || phone(r.customer.phone)}</Link></>
                    )}
                    {r.adminNote && <> · Note: {r.adminNote}</>}
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  {r.status !== 'approved' && <Btn tone="primary" size="sm" busy={busy === `approve-${r.id}`} onClick={() => decide(r, 'approve')}>Approve</Btn>}
                  {r.status !== 'rejected' && <Btn tone="danger" size="sm" onClick={() => setRejecting(r)}>{r.status === 'approved' ? 'Unpublish' : 'Reject'}</Btn>}
                </div>
              </Block>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={page} total={data.total} pageSize={30} onPage={(p) => setParams({ status, page: String(p) })} />}
      <Confirm
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title={rejecting?.status === 'approved' ? 'Unpublish this review?' : 'Reject this review?'}
        body="It will not be shown on the shop, and any photos are deleted. The customer can write a new review later."
        confirmLabel={rejecting?.status === 'approved' ? 'Unpublish' : 'Reject'}
        tone="danger"
        busy={busy === `reject-${rejecting?.id}`}
        onConfirm={() => decide(rejecting, 'reject', note.trim())}
      >
        <Text label="Reason (optional, for your records)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="mt-3" />
      </Confirm>
    </>
  );
}
