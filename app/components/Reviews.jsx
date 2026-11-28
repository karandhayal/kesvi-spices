import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { BadgeCheck, Camera, Star, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { date } from '../lib/format.js';
import { Button, Field } from './ui.jsx';
import { Stars, ratingText } from './Stars.jsx';
import { useToast } from './toast.jsx';

// Reviews on the product page. Only approved reviews are listed; customers with a delivered
// order can write one, and it appears once the Parosa team has approved it.
export function ReviewsSection({ product, initial, eligibility }) {
  const [list, setList] = useState(initial.reviews);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [elig, setElig] = useState(eligibility);
  const [writing, setWriting] = useState(false);
  const { total, distribution } = initial;
  const rating = product.rating;

  async function more() {
    setLoading(true);
    try {
      const r = await api(`/products/${product.slug}/reviews?page=${page + 1}`);
      setList((l) => [...l, ...r.reviews]);
      setPage(page + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="page mt-20 scroll-mt-[calc(var(--header-h)+16px)] md:mt-28">
      <div className="grid gap-10 md:grid-cols-12 md:gap-8">
        <div className="md:col-span-4">
          <h2 id="reviews-title" className="t-h2">Customer reviews</h2>
          {rating?.count ? (
            <>
              <div className="mt-4 flex items-center gap-3">
                <span className="t-price text-5xl leading-none">{rating.average.toFixed(1)}</span>
                <span>
                  <Stars value={rating.average} size={20} />
                  <span className="t-meta block text-slate">{rating.count} {rating.count === 1 ? 'review' : 'reviews'}</span>
                </span>
                <span className="sr-only">{ratingText(rating)}</span>
              </div>
              <Distribution distribution={distribution} count={rating.count} />
            </>
          ) : (
            <p className="mt-3 text-slate">No reviews yet. Reviews come from customers whose order has been delivered.</p>
          )}
          <div className="mt-6">
            <ReviewCta elig={elig} onWrite={() => setWriting(true)} />
          </div>
        </div>

        <div className="md:col-span-8">
          {writing && (
            <ReviewForm
              product={product}
              onCancel={() => setWriting(false)}
              onDone={() => {
                setWriting(false);
                setElig({ canReview: false, reason: 'reviewed', review: { status: 'pending' } });
              }}
            />
          )}
          {list.length > 0 && (
            <ul className="divide-y divide-rule">
              {list.map((r) => <ReviewItem key={r.id} r={r} />)}
            </ul>
          )}
          {list.length < total && (
            <Button variant="secondary" onClick={more} busy={loading} className="mt-6">
              Show more reviews
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

function Distribution({ distribution, count }) {
  return (
    <ul className="mt-5 space-y-1.5" aria-label="Ratings by star">
      {[5, 4, 3, 2, 1].map((s) => {
        const n = distribution?.[s] || 0;
        const pct = count ? Math.round((n / count) * 100) : 0;
        return (
          <li key={s} className="flex items-center gap-2 t-meta">
            <span className="w-12 tnum">{s} star</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-dhundh" aria-hidden>
              <span className="block h-full rounded-full bg-sarson" style={{ width: `${pct}%` }} />
            </span>
            <span className="w-10 text-right tnum text-slate">{pct}%</span>
            <span className="sr-only">{n} {n === 1 ? 'review' : 'reviews'}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ReviewCta({ elig, onWrite }) {
  const location = useLocation();
  if (!elig) return null;
  if (elig.canReview) return <Button onClick={onWrite}>Write a review</Button>;
  if (elig.reason === 'login')
    return (
      <p className="t-meta text-slate">
        Bought this? <Link to={`/login?next=${encodeURIComponent(`${location.pathname}#reviews`)}`} className="link font-semibold text-neel">Log in</Link> to review it.
      </p>
    );
  if (elig.reason === 'reviewed')
    return (
      <p className="t-meta text-slate" role="status">
        {elig.review?.status === 'approved' ? 'Thank you, your review is published.' : 'Thank you. Your review will appear here once our team has checked it.'}
      </p>
    );
  return <p className="t-meta text-slate">You can review this once an order with it has been delivered.</p>;
}

function ReviewItem({ r }) {
  return (
    <li className="py-6 first:pt-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars value={r.rating} />
        <span className="sr-only">{r.rating} out of 5 stars</span>
        {r.title && <h3 className="font-semibold">{r.title}</h3>}
      </div>
      {r.body && <p className="mt-2 max-w-[65ch] whitespace-pre-line">{r.body}</p>}
      {r.photos?.length > 0 && (
        <ul className="mt-3 flex gap-2">
          {r.photos.map((src, i) => (
            <li key={src}>
              <a href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-control ring-1 ring-rule">
                <img src={src} alt={`Customer photo ${i + 1}`} width="88" height="88" loading="lazy" decoding="async" className="h-[88px] w-[88px] object-cover" />
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="t-meta mt-3 flex flex-wrap items-center gap-x-3 text-slate">
        <span className="font-medium text-neel">{r.name}</span>
        {r.verified && (
          <span className="inline-flex items-center gap-1 text-dhania">
            <BadgeCheck size={16} strokeWidth={1.75} aria-hidden /> Verified purchase
          </span>
        )}
        <span>{date(r.createdAt)}</span>
      </p>
    </li>
  );
}

function ReviewForm({ product, onCancel, onDone }) {
  const { toast } = useToast();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function addPhotos(e) {
    const files = [...(e.target.files || [])].filter((f) => f.size <= 8 * 1024 * 1024);
    setPhotos((p) => [...p, ...files].slice(0, 3));
    e.target.value = '';
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!rating) {
      setError('Choose a star rating.');
      return;
    }
    const fd = new FormData();
    fd.set('rating', String(rating));
    if (title.trim()) fd.set('title', title.trim());
    if (body.trim()) fd.set('body', body.trim());
    for (const f of photos) fd.append('photos', f);
    setBusy(true);
    try {
      await api(`/products/${product.slug}/reviews`, { method: 'POST', body: fd });
      toast('Thank you. Your review will appear once our team has checked it.');
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const shown = hover || rating;
  return (
    <form onSubmit={submit} className="mb-10 rounded-control bg-dhundh p-5 md:p-6" noValidate>
      <h3 className="t-h3">Review {product.name}</h3>
      <fieldset className="mt-4">
        <legend className="label">Your rating</legend>
        <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((s) => (
            <label key={s} className="cursor-pointer rounded-control p-1 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus" onMouseEnter={() => setHover(s)}>
              <input type="radio" name="rating" value={s} checked={rating === s} onChange={() => setRating(s)} className="sr-only" />
              <Star size={32} strokeWidth={1.5} className={s <= shown ? 'text-sarson' : 'text-rule'} fill="currentColor" aria-hidden />
              <span className="sr-only">{s} {s === 1 ? 'star' : 'stars'}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 grid gap-4">
        <Field label="Headline (optional)" id="rv-title">
          <input id="rv-title" className="input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Fresh aroma, good colour" />
        </Field>
        <Field label="Your review (optional)" id="rv-body" hint="What did you cook with it? How was the taste, aroma, packing?">
          <textarea id="rv-body" className="input min-h-28 py-3" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <div>
          <span className="label">Photos (optional, up to 3)</span>
          <div className="flex flex-wrap items-center gap-2">
            {photos.map((f, i) => (
              <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-control bg-chuna px-2 py-1 t-meta">
                {f.name.slice(0, 24)}
                <button type="button" onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="grid h-8 w-8 place-items-center rounded-control hover:bg-dhundh">
                  <X size={14} aria-hidden />
                </button>
              </span>
            ))}
            {photos.length < 3 && (
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control bg-chuna px-3 font-semibold ring-1 ring-inset ring-rule hover:ring-neel has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus">
                <Camera size={18} strokeWidth={1.75} aria-hidden /> Add photo
                <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple onChange={addPhotos} className="sr-only" />
              </label>
            )}
          </div>
        </div>
      </div>
      {error && <p className="field-error mt-4" role="alert">{error}</p>}
      <p className="t-meta mt-4 text-slate">Reviews are checked by our team before they appear. We show your first name and last initial.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="submit" busy={busy}>Submit review</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
