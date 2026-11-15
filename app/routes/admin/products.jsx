import { Link, useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { noindex } from '../../lib/seo.js';
import { rupees } from '../../lib/format.js';
import { useAdmin, useApi, PageHeader, Loading, ErrorNote, Empty, Table, Tr, th, td, Badge, Btn, Swatch } from '../../components/admin/kit.jsx';

export const meta = () => noindex('Products · Admin');

export function Thumb({ product, size = 48 }) {
  const img = product.images?.[0];
  return (
    <span className={`field-${product.color || 'haze'} grid shrink-0 place-items-center rounded-control`} style={{ width: size, height: size }}>
      {img ? <img src={`${img.path}-480.webp`} alt="" width={size} height={size} className="h-[85%] w-[85%] object-contain" loading="lazy" /> : null}
    </span>
  );
}

export default function Products() {
  const { isOwner } = useAdmin();
  const navigate = useNavigate();
  const { data, error, reload } = useApi('/admin/products');
  return (
    <>
      <PageHeader title="Products" sub={data ? `${data.products.length} products · ${data.products.filter((p) => p.isActive).length} on sale` : null}>
        {isOwner && <Btn tone="primary" to="/admin/products/new"><Plus size={18} strokeWidth={1.75} aria-hidden /> New product</Btn>}
      </PageHeader>
      {!isOwner && <p className="mb-4 text-[0.9375rem] text-slate">Only the owner can change products and prices. You can adjust stock on the Stock page.</p>}
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.products.length === 0 ? <Empty>No products yet.</Empty> : (
        <Table label="Products">
          <thead>
            <tr>
              <th className={th} scope="col"><span className="sr-only">Image</span></th>
              <th className={th} scope="col">Product</th>
              <th className={`${th} hidden md:table-cell`} scope="col">Category</th>
              <th className={th} scope="col">Pack sizes · price · available</th>
              <th className={`${th} hidden sm:table-cell`} scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.products.map((p) => (
              <Tr key={p.id} className={isOwner ? 'cursor-pointer' : ''} onClick={isOwner ? (e) => { if (!e.target.closest('a')) navigate(`/admin/products/${p.id}`); } : undefined}>
                <td className={`${td} w-16`}><Thumb product={p} /></td>
                <td className={td}>
                  {isOwner ? <Link to={`/admin/products/${p.id}`} className="font-semibold hover:underline">{p.name}</Link> : <span className="font-semibold">{p.name}</span>}
                  <div className="text-[0.8125rem] text-slate">/{p.slug}</div>
                  <div className="mt-1 flex gap-1.5 sm:hidden">{!p.isActive && <Badge>Hidden</Badge>}</div>
                </td>
                <td className={`${td} hidden md:table-cell`}><span className="inline-flex items-center gap-2"><Swatch color={p.color} />{p.categoryName}</span></td>
                <td className={td}>
                  <ul className="space-y-0.5 text-[0.875rem]">
                    {p.variants.map((v) => (
                      <li key={v.id} className={`grid grid-cols-[4.5rem_4.5rem_auto] gap-2 tnum ${v.isActive ? '' : 'text-slate line-through'}`}>
                        <span>{v.label}{v.isDefault && <span className="sr-only"> (default)</span>}</span>
                        <span className="text-right font-medium">{rupees(v.pricePaise)}</span>
                        <span className={v.available <= v.lowStockThreshold ? 'font-semibold text-mirch' : 'text-slate'}>{v.available} left</span>
                      </li>
                    ))}
                  </ul>
                </td>
                <td className={`${td} hidden sm:table-cell`}>
                  <div className="flex flex-col items-start gap-1">
                    {p.isActive ? <Badge tone="dhania">On sale</Badge> : <Badge>Hidden</Badge>}
                    {p.isFeatured && <Badge tone="haldi">Featured</Badge>}
                  </div>
                </td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
