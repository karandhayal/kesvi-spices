import { Star } from 'lucide-react';

// Five stars filled to the rating; the number is read out, the stars are decoration.
export function Stars({ value = 0, size = 16, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`} aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star size={size} strokeWidth={1.5} className="absolute inset-0 text-rule" fill="currentColor" />
            {fill > 0 && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star size={size} strokeWidth={1.5} className="text-sarson" fill="currentColor" />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export const ratingText = (r) => `${r.average.toFixed(1)} out of 5, ${r.count} ${r.count === 1 ? 'review' : 'reviews'}`;

export function RatingSummary({ rating, href, className = '' }) {
  if (!rating?.count) return null;
  const inner = (
    <>
      <Stars value={rating.average} />
      <span className="tnum font-semibold">{rating.average.toFixed(1)}</span>
      <span className="text-slate">({rating.count})</span>
      <span className="sr-only">{ratingText(rating)}</span>
    </>
  );
  return href ? (
    <a href={href} className={`inline-flex items-center gap-1.5 hover:underline ${className}`}>{inner}</a>
  ) : (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>{inner}</span>
  );
}
