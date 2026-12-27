import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useBlocker } from 'react-router';
import { ArrowDown, ArrowUp, Plus, Trash2, Upload } from 'lucide-react';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { rupees } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import {
  useAdmin, useApi, useAction, PageHeader, Section, Loading, ErrorNote, Btn, Text, Money, Select, Toggle, Confirm,
  toPaise, fromPaise, COLORS, Swatch, inputCls,
} from '../../components/admin/kit.jsx';

export const meta = ({ params }) => noindex(params.id === 'new' ? 'New product · Admin' : 'Edit product · Admin');

const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 160);
const str = (v) => (v == null ? '' : String(v));
const orNull = (v) => (v === '' || v == null ? null : v);
const intOrNull = (v) => (v === '' || v == null ? null : Number(v));

const blankVariant = (first = false) => ({
  id: undefined, sku: '', label: '', netQtyValue: '', netQtyUnit: 'g', mrp: '', price: '', weightGrams: '', lengthCm: '20', breadthCm: '15', heightCm: '5',
  lowStockThreshold: '5', isDefault: first, isActive: true, cost: '', autoPrice: true,
});

function pricingHint(v) {
  const n = v.pricing;
  if (!n) return 'Turn on in Pricing & combos. Leave cost empty to price by hand.';
  const r = (p) => rupees(p);
  if (n.status === 'above_mrp') return `Needs ${r(n.neededPricePaise)} to cover delivery (${r(n.shipPaise)}), above the MRP. Raise the MRP or sell it in combos.`;
  if (n.separatePaise) return `Combo: ${r(n.savingPaise)} less than buying separately. Profit ${r(n.profitPaise)} after delivery.`;
  return `Profit ${r(n.profitPaise)} (${n.marginPercent}%) after delivery ${r(n.shipPaise)}${n.source === 'Shiprocket live quote' ? '' : ' (estimate)'}.`;
}

const toForm = (p) => ({
  categoryId: str(p.categoryId), name: str(p.name), nameHi: str(p.nameHi), slug: str(p.slug), subtitle: str(p.subtitle),
  shortDescription: str(p.shortDescription), color: p.color || 'haze', description: str(p.description), highlights: p.highlights?.length ? [...p.highlights] : [''],
  ingredients: str(p.ingredients), storageInstructions: str(p.storageInstructions), shelfLifeDays: str(p.shelfLifeDays), reorderDays: str(p.reorderDays), countryOfOrigin: str(p.countryOfOrigin || 'India'),
  hsnCode: str(p.hsnCode), gstRateBp: str(p.gstRateBp ?? 500), seoTitle: str(p.seoTitle), seoDescription: str(p.seoDescription),
  isActive: p.isActive ?? true, isFeatured: p.isFeatured ?? false, sortOrder: str(p.sortOrder ?? 0),
  variants: p.variants?.length
    ? p.variants.map((v) => ({
        id: v.id, sku: v.sku, label: v.label, netQtyValue: str(v.netQtyValue), netQtyUnit: v.netQtyUnit || '', mrp: fromPaise(v.mrpPaise), price: fromPaise(v.pricePaise),
        weightGrams: str(v.weightGrams), lengthCm: str(v.lengthCm), breadthCm: str(v.breadthCm), heightCm: str(v.heightCm), lowStockThreshold: str(v.lowStockThreshold),
        isDefault: v.isDefault, isActive: v.isActive, available: v.available,
        cost: fromPaise(v.costPaise), autoPrice: v.autoPrice ?? true, pricing: v.pricing,
      }))
    : [blankVariant(true)],
});

const toBody = (f) => ({
  categoryId: Number(f.categoryId) || undefined, name: f.name, nameHi: orNull(f.nameHi), slug: f.slug, subtitle: orNull(f.subtitle),
  shortDescription: orNull(f.shortDescription), color: f.color || null, description: orNull(f.description),
  highlights: f.highlights.map((h) => h.trim()).filter(Boolean), ingredients: orNull(f.ingredients), storageInstructions: orNull(f.storageInstructions),
  shelfLifeDays: intOrNull(f.shelfLifeDays), reorderDays: intOrNull(f.reorderDays), countryOfOrigin: f.countryOfOrigin || 'India', hsnCode: orNull(f.hsnCode), gstRateBp: Number(f.gstRateBp),
  seoTitle: orNull(f.seoTitle), seoDescription: orNull(f.seoDescription), isActive: f.isActive, isFeatured: f.isFeatured, sortOrder: Number(f.sortOrder) || 0,
  variants: f.variants.map((v) => ({
    ...(v.id ? { id: v.id } : {}), sku: v.sku, label: v.label, netQtyValue: v.netQtyValue === '' ? null : Number(v.netQtyValue), netQtyUnit: v.netQtyValue === '' ? null : v.netQtyUnit || null,
    mrpPaise: toPaise(v.mrp), pricePaise: toPaise(v.price), weightGrams: v.weightGrams, lengthCm: v.lengthCm, breadthCm: v.breadthCm, heightCm: v.heightCm,
    lowStockThreshold: v.lowStockThreshold === '' ? 5 : v.lowStockThreshold, isDefault: v.isDefault, isActive: v.isActive,
    costPaise: toPaise(v.cost), autoPrice: v.autoPrice,
  })),
});

export default function ProductEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const { isOwner } = useAdmin();
  const { toast } = useToast();
  const navigate = useNavigate();
  const cats = useApi('/admin/categories');
  const prod = useApi(isNew ? null : `/admin/products/${id}`);
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const { busy, errors, run } = useAction(toast);

  useEffect(() => {
    if (isNew && cats.data && !form) {
      const f = toForm({ categoryId: cats.data.categories[0]?.id, color: cats.data.categories[0]?.color });
      setForm(f);
      setSaved(JSON.stringify(f));
    }
  }, [isNew, cats.data, form]);
  useEffect(() => {
    if (prod.data) {
      const f = toForm(prod.data.product);
      setForm(f);
      setSaved(JSON.stringify(f));
    }
  }, [prod.data]);

  const dirty = form && saved !== JSON.stringify(form);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => Boolean(dirty) && currentLocation.pathname !== nextLocation.pathname);

  if (!isOwner) return <><PageHeader title="Product" back={{ to: '/admin/products', label: 'Products' }} /><p>Only the owner can edit products.</p></>;
  if (cats.error || prod.error) return <ErrorNote error={cats.error || prod.error} onRetry={() => { cats.reload(); prod.reload(); }} />;
  if (!form) return <Loading />;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const bind = (k) => ({ value: form[k], onChange: (e) => set({ [k]: e.target.value }), error: errors[k], name: k });
  const setVar = (i, patch) => setForm((f) => ({ ...f, variants: f.variants.map((v, j) => (j === i ? { ...v, ...patch } : patch.isDefault ? { ...v, isDefault: false } : v)) }));
  const vErr = (i, k) => errors[`variants.${i}.${k}`];

  const save = (e) => {
    e.preventDefault();
    const body = toBody(form);
    run('save', () => api(isNew ? '/admin/products' : `/admin/products/${id}`, { method: isNew ? 'POST' : 'PUT', body }), {
      success: isNew ? 'Product created. Add photos next.' : 'Product saved.',
      onDone: (out) => {
        if (out?.pricing?.updated) toast(`Automatic pricing changed ${out.pricing.updated} ${out.pricing.updated === 1 ? 'price' : 'prices'}.`);
        setSaved(JSON.stringify(form));
        if (isNew) navigate(`/admin/products/${out.id}`, { replace: true });
        else prod.reload();
      },
    }).then((out) => {
      if (!out) setTimeout(() => document.querySelector('[aria-invalid="true"]')?.focus(), 50);
    });
  };

  const def = form.variants.find((v) => v.isDefault) || form.variants[0];
  const errorCount = Object.keys(errors).length;

  return (
    <>
      <PageHeader title={isNew ? 'New product' : form.name || 'Product'} back={{ to: '/admin/products', label: 'Products' }}>
        {!isNew && prod.data?.product.isActive && <Btn tone="ghost" href={`/products/${prod.data.product.slug}`} target="_blank" rel="noopener">View in shop</Btn>}
        <Btn tone="primary" type="submit" form="product-form" busy={busy === 'save'} disabled={!isNew && !dirty}>{isNew ? 'Create product' : dirty ? 'Save changes' : 'Saved'}</Btn>
      </PageHeader>

      {errorCount > 0 && (
        <div role="alert" className="mb-5 rounded-control bg-dhundh px-4 py-3">
          <p className="font-semibold">Fix {errorCount === 1 ? 'this' : `these ${errorCount}`} before saving:</p>
          <ul className="mt-1 list-disc pl-5 text-[0.9375rem]">
            {Object.entries(errors).map(([k, m]) => <li key={k}>{k !== '_' && <span className="text-slate">{k.replace(/^variants\.(\d+)\./, (_, n) => `Pack size ${Number(n) + 1} · `)}: </span>}{m}</li>)}
          </ul>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <form id="product-form" onSubmit={save} noValidate className="min-w-0 space-y-10">
          <Section title="Basics">
            <div className="grid gap-4 sm:grid-cols-2">
              <Text label="Name" required maxLength={160} {...bind('name')} onChange={(e) => set({ name: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) })} />
              <Text label="Name in Hindi (optional)" lang="hi" maxLength={160} {...bind('nameHi')} />
              <Text label="Web address" hint={`parosa.co.in/products/${form.slug || '…'}`} maxLength={160} {...bind('slug')} onChange={(e) => { setSlugTouched(true); set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') }); }} />
              <Select label="Category" {...bind('categoryId')} error={errors.categoryId}>
                {cats.data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Text label="Subtitle" hint="One line under the name, e.g. “Stone-ground, high curcumin”." maxLength={160} {...bind('subtitle')} />
              <fieldset>
                <legend className="label">Pack colour</legend>
                <div className="flex flex-wrap gap-1.5">
                  {COLORS.map((c) => (
                    <label key={c} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-control px-2.5 text-[0.875rem] ring-1 ring-inset ${form.color === c ? 'font-semibold ring-neel' : 'ring-rule'}`}>
                      <input type="radio" name="color" value={c} checked={form.color === c} onChange={() => set({ color: c })} className="sr-only" />
                      <Swatch color={c} className="h-4 w-4" /> {c === 'haze' ? 'none' : c}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </Section>

          <Section title="Description">
            <div className="space-y-4">
              <Text label="Short description" hint="Shown on product cards." rows={2} counter={300} maxLength={300} {...bind('shortDescription')} />
              <Text label="Full description" rows={6} maxLength={10000} {...bind('description')} />
              <fieldset>
                <legend className="label">Highlights <span className="font-normal text-slate">(up to 8 short points)</span></legend>
                <ul className="space-y-2">
                  {form.highlights.map((h, i) => (
                    <li key={i} className="flex gap-2">
                      <label htmlFor={`hl-${i}`} className="sr-only">Highlight {i + 1}</label>
                      <input id={`hl-${i}`} className={inputCls} maxLength={120} value={h} aria-invalid={errors[`highlights.${i}`] ? true : undefined} onChange={(e) => set({ highlights: form.highlights.map((x, j) => (j === i ? e.target.value : x)) })} />
                      <Btn tone="ghost" aria-label={`Remove highlight ${i + 1}`} onClick={() => set({ highlights: form.highlights.length > 1 ? form.highlights.filter((_, j) => j !== i) : [''] })}><Trash2 size={18} strokeWidth={1.75} aria-hidden /></Btn>
                    </li>
                  ))}
                </ul>
                {form.highlights.length < 8 && <Btn size="sm" tone="ghost" className="mt-2 -ml-3" onClick={() => set({ highlights: [...form.highlights, ''] })}><Plus size={16} aria-hidden /> Add highlight</Btn>}
              </fieldset>
            </div>
          </Section>

          <Section title="Label details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Text label="Ingredients" rows={2} maxLength={2000} {...bind('ingredients')} className="sm:col-span-2" />
              <Text label="Storage" rows={2} maxLength={1000} {...bind('storageInstructions')} className="sm:col-span-2" />
              <Text label="Shelf life (days)" inputMode="numeric" {...bind('shelfLifeDays')} />
              <Text label="Reorder reminder after (days)" inputMode="numeric" {...bind('reorderDays')} hint="How long one pack usually lasts a family. Empty means no reminder." />
              <Text label="Country of origin" maxLength={60} {...bind('countryOfOrigin')} />
              <Text label="HSN code" inputMode="numeric" hint="4–8 digits, for GST invoices." {...bind('hsnCode')} />
              <Select label="GST rate" {...bind('gstRateBp')}>
                {[0, 500, 1200, 1800, 2800].map((bp) => <option key={bp} value={bp}>{bp / 100}%</option>)}
              </Select>
            </div>
          </Section>

          <Section title="Pack sizes" actions={form.variants.length < 12 && <Btn size="sm" tone="ghost" onClick={() => set({ variants: [...form.variants, blankVariant(false)] })}><Plus size={16} aria-hidden /> Add pack size</Btn>}>
            {errors.variants && <p className="field-error mb-2">{errors.variants}</p>}
            <ol className="space-y-3">
              {form.variants.map((v, i) => (
                <li key={v.id || `n${i}`} className="rounded-control bg-dhundh p-3">
                  <fieldset>
                    <legend className="sr-only">Pack size {i + 1}</legend>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span className="font-semibold">{v.label || `Pack size ${i + 1}`}</span>
                        {v.available != null && <span className="text-[0.8125rem] text-slate tnum">{v.available} in stock</span>}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4">
                        <label className="flex min-h-9 items-center gap-2 text-[0.875rem] font-medium">
                          <input type="radio" name="default-variant" checked={v.isDefault} onChange={() => setVar(i, { isDefault: true })} className="h-4 w-4 accent-[var(--color-neel)]" /> Default
                        </label>
                        <label className="flex min-h-9 items-center gap-2 text-[0.875rem] font-medium">
                          <input type="checkbox" checked={v.isActive} onChange={(e) => setVar(i, { isActive: e.target.checked })} className="h-4 w-4 accent-[var(--color-neel)]" /> On sale
                        </label>
                        {form.variants.length > 1 && (
                          <Btn size="sm" tone="ghost" aria-label={`Remove pack size ${v.label || i + 1}`} onClick={() => set({ variants: form.variants.filter((_, j) => j !== i) })}>
                            <Trash2 size={16} strokeWidth={1.75} aria-hidden /> Remove
                          </Btn>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Text label="SKU" value={v.sku} onChange={(e) => setVar(i, { sku: e.target.value.toUpperCase() })} error={vErr(i, 'sku')} className="tnum" />
                      <Text label="Label" placeholder="500 g" value={v.label} onChange={(e) => setVar(i, { label: e.target.value })} error={vErr(i, 'label')} />
                      <div>
                        <span className="label" id={`nq-${i}`}>Net quantity</span>
                        <div className="flex gap-1" role="group" aria-labelledby={`nq-${i}`}>
                          <input aria-label="Net quantity value" inputMode="decimal" className={`${inputCls} tnum`} value={v.netQtyValue} onChange={(e) => setVar(i, { netQtyValue: e.target.value.replace(/[^\d.]/g, '') })} aria-invalid={vErr(i, 'netQtyValue') ? true : undefined} />
                          <select aria-label="Unit" className={`${inputCls} w-[4.5rem] px-2`} value={v.netQtyUnit} onChange={(e) => setVar(i, { netQtyUnit: e.target.value })}>
                            {['g', 'kg', 'ml', 'l'].map((u) => <option key={u}>{u}</option>)}
                          </select>
                        </div>
                        {vErr(i, 'netQtyValue') && <p className="field-error">{vErr(i, 'netQtyValue')}</p>}
                      </div>
                      <Money label="MRP" value={v.mrp} onChange={(x) => setVar(i, { mrp: x })} error={vErr(i, 'mrpPaise')} />
                      <Money label="Price" value={v.price} onChange={(x) => setVar(i, { price: x })} error={vErr(i, 'pricePaise')} hint={toPaise(v.mrp) > toPaise(v.price) && toPaise(v.price) > 0 ? `${Math.round((1 - toPaise(v.price) / toPaise(v.mrp)) * 100)}% off MRP` : undefined} />
                      <Money label="Your cost per pack" value={v.cost} onChange={(x) => setVar(i, { cost: x })} error={vErr(i, 'costPaise')} hint="Product + pouch. Used for automatic pricing." />
                      <div className="col-span-2 sm:col-span-2">
                        <Toggle label="Price automatically from cost" checked={v.autoPrice} onChange={(x) => setVar(i, { autoPrice: x })} hint={pricingHint(v)} />
                      </div>
                      <Text className="sm:order-last" label="Alert below" inputMode="numeric" value={v.lowStockThreshold} onChange={(e) => setVar(i, { lowStockThreshold: e.target.value.replace(/\D/g, '') })} error={vErr(i, 'lowStockThreshold')} />
                      <Text label="Weight (g)" inputMode="numeric" value={v.weightGrams} onChange={(e) => setVar(i, { weightGrams: e.target.value.replace(/\D/g, '') })} error={vErr(i, 'weightGrams')} />
                      <div className="col-span-2">
                        <span className="label" id={`dim-${i}`}>Box L × B × H (cm)</span>
                        <div className="flex items-center gap-1" role="group" aria-labelledby={`dim-${i}`}>
                          {[['lengthCm', 'Length'], ['breadthCm', 'Breadth'], ['heightCm', 'Height']].map(([k, l], n) => (
                            <span key={k} className="contents">
                              {n > 0 && <span aria-hidden className="text-slate">×</span>}
                              <input aria-label={`${l} in cm`} inputMode="numeric" className={`${inputCls} tnum`} value={v[k]} onChange={(e) => setVar(i, { [k]: e.target.value.replace(/\D/g, '') })} aria-invalid={vErr(i, k) ? true : undefined} />
                            </span>
                          ))}
                        </div>
                        {(vErr(i, 'lengthCm') || vErr(i, 'breadthCm') || vErr(i, 'heightCm')) && <p className="field-error">{vErr(i, 'lengthCm') || vErr(i, 'breadthCm') || vErr(i, 'heightCm')}</p>}
                      </div>
                    </div>
                  </fieldset>
                </li>
              ))}
            </ol>
            <p className="hint">Removing a pack size hides it from the shop; past orders keep their record. Stock is changed on the Stock page.</p>
          </Section>

          <Section title="Search engines">
            <div className="space-y-4">
              <Text label="Page title" counter={70} hint="Leave empty to use the product name." {...bind('seoTitle')} />
              <Text label="Description" rows={2} counter={170} hint="Leave empty to use the short description." {...bind('seoDescription')} />
            </div>
          </Section>

          <Section title="Visibility">
            <div className="grid gap-2 sm:grid-cols-2">
              <Toggle label="On sale" hint="Hidden products are not shown or sold." checked={form.isActive} onChange={(x) => set({ isActive: x })} />
              <Toggle label="Featured" hint="Shown on the home page." checked={form.isFeatured} onChange={(x) => set({ isFeatured: x })} />
              <Text label="Sort order" inputMode="numeric" hint="Lower numbers come first." className="max-w-40" {...bind('sortOrder')} />
            </div>
          </Section>

          {!isNew && <Images productId={id} images={prod.data?.product.images || []} onChange={prod.reload} />}
          {isNew && <p className="rounded-control bg-dhundh px-4 py-3 text-[0.9375rem]">You can add photos after the product is created.</p>}
        </form>

        <aside className="max-w-[16rem] lg:sticky lg:top-6 lg:max-w-none lg:self-start" aria-label="Preview">
          <p className="mb-2 text-[0.875rem] font-medium text-slate">Preview</p>
          <div className={`field-${form.color || 'haze'} grid aspect-square place-items-center rounded-control`}>
            {prod.data?.product.images?.[0] ? (
              <img src={`${prod.data.product.images[0].path}-480.webp`} alt="" className="h-[80%] w-[80%] object-contain" />
            ) : <span className="text-[0.875rem] text-neel/70">No photo yet</span>}
          </div>
          <p className="mt-3 text-[1.125rem] font-semibold leading-tight">{form.name || 'Product name'}</p>
          {form.subtitle && <p className="text-[0.875rem] text-slate">{form.subtitle}</p>}
          {def && toPaise(def.price) > 0 && (
            <p className="mt-1 flex items-baseline gap-2">
              <span className="t-price text-[1.25rem]">{rupees(toPaise(def.price))}</span>
              {toPaise(def.mrp) > toPaise(def.price) && <s className="tnum text-slate">{rupees(toPaise(def.mrp))}</s>}
              <span className="text-[0.875rem] text-slate">{def.label}</span>
            </p>
          )}
        </aside>
      </div>

      <Confirm
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Leave without saving?"
        body="Your changes to this product will be lost."
        confirmLabel="Leave"
        tone="danger"
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}

function Images({ productId, images, onChange }) {
  const { toast } = useToast();
  const { busy, errors, run } = useAction(toast);
  const [list, setList] = useState(images);
  const [alt, setAlt] = useState('');
  const [files, setFiles] = useState([]);
  const fileRef = useRef(null);
  useEffect(() => setList(images), [images]);
  const changed = JSON.stringify(list.map((i) => [i.id, i.alt])) !== JSON.stringify(images.map((i) => [i.id, i.alt]));
  const move = (i, d) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setList(next);
  };
  const upload = () => {
    const fd = new FormData();
    for (const f of files) fd.append('images', f);
    fd.append('alt', alt);
    run('upload', () => api(`/admin/products/${productId}/images`, { method: 'POST', body: fd }), {
      success: `${files.length} photo${files.length === 1 ? '' : 's'} added.`,
      onDone: () => {
        setFiles([]);
        setAlt('');
        if (fileRef.current) fileRef.current.value = '';
        onChange();
      },
    });
  };
  return (
    <Section title="Photos" actions={changed && <Btn size="sm" tone="primary" busy={busy === 'images'} onClick={() => run('images', () => api(`/admin/products/${productId}/images`, { method: 'PUT', body: { images: list.map((i) => ({ id: i.id, alt: i.alt })) } }), { success: 'Photos saved.', onDone: onChange })}>Save photo changes</Btn>}>
      <p className="mb-3 text-[0.875rem] text-slate">The first photo is the one on product cards. Use a cut-out on a transparent background; the pack colour is added behind it.</p>
      {list.length > 0 && (
        <ol className="mb-4 space-y-2">
          {list.map((img, i) => (
            <li key={img.id} className="flex items-center gap-3 rounded-control bg-dhundh p-2">
              <img src={`${img.path}-480.webp`} alt="" width="56" height="56" className="h-14 w-14 shrink-0 rounded-control bg-chuna object-contain" />
              <div className="min-w-0 flex-1">
                <label htmlFor={`alt-${img.id}`} className="sr-only">Alt text for photo {i + 1}</label>
                <input id={`alt-${img.id}`} className={inputCls} value={img.alt} maxLength={200} onChange={(e) => setList(list.map((x) => (x.id === img.id ? { ...x, alt: e.target.value } : x)))} aria-invalid={errors[`images.${i}.alt`] ? true : undefined} />
              </div>
              <div className="flex shrink-0">
                <Btn size="sm" tone="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} aria-hidden /></Btn>
                <Btn size="sm" tone="ghost" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} aria-hidden /></Btn>
                <Btn size="sm" tone="ghost" aria-label="Remove photo" onClick={() => setList(list.filter((x) => x.id !== img.id))}><Trash2 size={16} strokeWidth={1.75} aria-hidden /></Btn>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="grid gap-3 rounded-control p-3 ring-1 ring-inset ring-rule sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="img-files" className="label">Add photos (JPEG, PNG or WebP, up to 6)</label>
          <input id="img-files" ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setFiles([...e.target.files])} className="block min-h-11 w-full text-[0.875rem] file:mr-3 file:min-h-10 file:rounded-control file:border-0 file:bg-dhundh file:px-3 file:font-semibold file:text-neel" />
        </div>
        <Text label="Describe the photo" placeholder="Parosa turmeric powder, 200 g pouch" value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={200} />
        <Btn tone="primary" busy={busy === 'upload'} disabled={!files.length || alt.trim().length < 3} onClick={upload}><Upload size={18} strokeWidth={1.75} aria-hidden /> Upload</Btn>
      </div>
    </Section>
  );
}
