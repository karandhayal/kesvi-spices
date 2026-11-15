import { Link } from 'react-router';

// Visible on every screen size; the same items feed the BreadcrumbList JSON-LD.
export function Breadcrumbs({ items, className = '', onField = false }) {
  return (
    <nav aria-label="Breadcrumb" className={`t-meta ${onField ? 'text-neel' : 'text-slate'} ${className}`}>
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={it.to} className="flex items-center gap-2">
              {last ? (
                <span aria-current="page" className={onField ? 'font-semibold' : 'text-neel'}>{it.name}</span>
              ) : (
                <>
                  <Link to={it.to} className="underline-offset-2 hover:text-neel hover:underline">{it.name}</Link>
                  <span aria-hidden>/</span>
                </>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
