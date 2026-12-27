import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { rupees } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import {
  useAdmin, useApi, useAction, PageHeader, Loading, ErrorNote, Btn, Text, Money, Toggle, Badge, Block, Section, Table, Tr, th, td, Confirm,
  toPaise, fromPaise,
} from '../../components/admin/kit.jsx';

export const meta = () => noindex('Pricing · Admin');

const kg = (g) => (g == null ? '–' : `${(g / 1000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} kg`);
const money = (p) => (p == null ? '–' : rupees(p));

const STATUS = {
  auto: ['Will be set', 'dhania'],
  keep: ['Already above target', 'aasmani'],
  above_mrp: ['Needs a higher MRP', 'mirch'],
  needs_cost: ['Add cost', 'haldi'],
  manual: ['Price set by hand', 'slate'],
};

// Form fields: [key, label, kind, hint]
const FIELDS = [
  ['targetMarginPercent', 'Profit to keep (% of sale after GST)', 'num', 'After delivery, packing and the gateway fee. 12 means ₹12 of every ₹100 (before GST) is profit.'],
  ['packingPaise', 'Packing cost per parcel', 'money', 'Box, tape, label.'],
  ['packingPerExtraItemPaise', 'Extra packing per pack in a combo', 'money'],
  ['paymentFeePercent', 'Payment gateway fee (%)', 'num', 'Razorpay 2% + 18% GST = 2.36.'],
  ['referencePincode', 'Deliver-to pincode for costing', 'text', '122001 is Gurugram, Haryana.'],
  ['shippingGstPercent', 'GST on courier charges (%)', 'num'],
];
const COMBO_FIELDS = [
  ['comboCount', 'How many combos to keep on sale', 'int'],
  ['comboMaxItems', 'Most packs in one combo', 'int', '2 to 4.'],
  ['comboMaxWeightKg', 'Heaviest combo (kg)', 'num', 'Including packing.'],
  ['comboMinSavingPaise', 'Smallest saving worth showing', 'money', 'A combo must be at least this much cheaper than buying the packs separately.'],
  ['featuredCouponCode', 'Coupon to show in the offers strip', 'text', 'Optional. Must be an active coupon (Admin › Coupons).'],
];

function toForm(s) {
  return {
    ...s,
    targetMarginPercent: String(s.targetMarginPercent),
    packingPaise: fromPaise(s.packingPaise),
    packingPerExtraItemPaise: fromPaise(s.packingPerExtraItemPaise),
    paymentFeePercent: String(s.paymentFeeBp / 100),
    shippingGstPercent: String(s.shippingGstPercent),
    comboCount: String(s.comboCount),
    comboMaxItems: String(s.comboMaxItems),
    comboMaxWeightKg: String(s.comboMaxWeightGrams / 1000),
    comboMinSavingPaise: fromPaise(s.comboMinSavingPaise),
    rateCard: s.rateCard.map((t) => ({ minKg: String(t.minGrams / 1000), base: fromPaise(t.basePaise), stepKg: String(t.stepGrams / 1000), step: fromPaise(t.stepPaise) })),
  };
}
function toBody(f) {
  const n = (x) => (x === '' ? null : Number(x));
  return {
    enabled: f.enabled, deliveryIncluded: f.deliveryIncluded, allowDecrease: f.allowDecrease, useLiveQuotes: f.useLiveQuotes, combosEnabled: f.combosEnabled,
    targetMarginPercent: n(f.targetMarginPercent),
    packingPaise: toPaise(f.packingPaise) ?? 0,
    packingPerExtraItemPaise: toPaise(f.packingPerExtraItemPaise) ?? 0,
    paymentFeeBp: Math.round(Number(f.paymentFeePercent) * 100),
    referencePincode: f.referencePincode,
    shippingGstPercent: n(f.shippingGstPercent),
    comboCount: n(f.comboCount),
    comboMaxItems: n(f.comboMaxItems),
    comboMaxWeightGrams: Math.round(Number(f.comboMaxWeightKg) * 1000),
    comboMinSavingPaise: toPaise(f.comboMinSavingPaise) ?? 0,
    featuredCouponCode: f.featuredCouponCode || '',
    rateCard: f.rateCard.map((t) => ({ minGrams: Math.round(Number(t.minKg) * 1000), basePaise: toPaise(t.base) ?? 0, stepGrams: Math.round(Number(t.stepKg) * 1000), stepPaise: toPaise(t.step) ?? 0 })),
  };
}

export default function Pricing() {
  const { isOwner } = useAdmin();
  const { data, error, reload } = useApi(isOwner ? '/admin/pricing/preview' : null);
  if (!isOwner) return <><PageHeader title="Pricing" /><p>Only the owner can change prices.</p></>;
  if (error) return <><PageHeader title="Pricing" /><ErrorNote error={error} onRetry={reload} /></>;
  if (!data) return <Loading label="Working out prices" />;
  return <PricingBody data={data} reload={reload} />;
}

function PricingBody({ data, reload }) {
  const { toast } = useToast();
  const { busy, errors, run } = useAction(toast);
  const initial = useMemo(() => toForm(data.settings), [data.settings]);
  const [f, setF] = useState(initial);
  const [confirm, setConfirm] = useState(null);
  useEffect(() => setF(initial), [initial]);
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });

  const rows = data.rows;
  const counts = rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {});
  const changing = rows.filter((r) => r.status === 'auto' && r.newPricePaise !== r.currentPricePaise);
  const live = rows.some((r) => r.shipSource === 'Shiprocket live quote');

  const save = (e) => {
    e?.preventDefault();
    return run('save', () => api('/admin/settings/pricing', { method: 'PUT', body: toBody(f) }), { success: 'Pricing rules saved.', onDone: reload });
  };
  const apply = () => run('apply', () => api('/admin/pricing/apply', { method: 'POST' }), {
    success: 'Prices updated.',
    onDone: (out) => {
      setConfirm(null);
      toast(`${out.updated} ${out.updated === 1 ? 'price' : 'prices'} changed${out.combos ? `, ${out.combos.active} combos on sale` : ''}.`);
      reload();
    },
  });
  const combos = () => run('combos', () => api('/admin/pricing/combos', { method: 'POST' }), {
    onDone: (out) => {
      setConfirm(null);
      toast(`${out.active} combos on sale (from ${out.candidates} possible).`);
      reload();
    },
  });

  return (
    <>
      <PageHeader
        title="Pricing"
        sub={<>Enter what each pack costs you on its <Link to="/admin/products" className="underline">product page</Link>. Prices here cover delivery to {data.settings.referencePincode}, packing, the gateway fee and GST, and keep {data.settings.targetMarginPercent}% profit.</>}
      >
        <Badge tone={data.settings.enabled ? 'dhania' : 'slate'}>{data.settings.enabled ? 'Automatic pricing on' : 'Automatic pricing off'}</Badge>
        <Badge tone={live ? 'dhania' : 'haldi'}>{live ? 'Live Shiprocket rates' : 'Delivery from your rate card (estimate)'}</Badge>
      </PageHeader>

      {!data.shiprocketConnected && (
        <Block className="mb-6 max-w-3xl text-[0.9375rem]">
          Shiprocket is not connected, so delivery costs come from the rate card below. Once SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD are set in hPanel and the
          store pincode is filled in Settings, the real cheapest courier rate to {data.settings.referencePincode} is used instead, and prices refresh every day.
        </Block>
      )}

      <div className="grid gap-10 2xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <form onSubmit={save} noValidate className="max-w-2xl space-y-5">
          <Section title="Rules">
            <div className="space-y-3">
              <Toggle label="Set prices automatically from cost" hint="Prices refresh when you save a product and once a day. Packs with no cost are left alone." checked={f.enabled} onChange={set('enabled')} />
              <Toggle label="Delivery is free on every order" hint="Delivery is already inside every price, so no delivery fee is added at checkout." checked={f.deliveryIncluded} onChange={set('deliveryIncluded')} />
              <Toggle label="Also lower prices that are above the target" hint="Off: prices only go up to reach the target, never down." checked={f.allowDecrease} onChange={set('allowDecrease')} />
              <Toggle label="Use live Shiprocket rates when connected" checked={f.useLiveQuotes} onChange={set('useLiveQuotes')} />
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {FIELDS.map(([k, label, kind, hint]) =>
                kind === 'money'
                  ? <Money key={k} label={label} hint={hint} error={errors[k]} value={f[k]} onChange={set(k)} />
                  : <Text key={k} label={label} hint={hint} error={errors[k === 'paymentFeePercent' ? 'paymentFeeBp' : k]} inputMode="decimal" value={f[k]} onChange={set(k)} />,
              )}
            </div>
          </Section>

          <Section title="Courier rate card">
            <p className="mb-3 text-[0.875rem] text-slate">Before GST. Each row: price for the first weight, then per extra step. The cheapest row wins. Defaults are Delhivery surface rates, Rajasthan to Haryana.</p>
            <Table label="Rate card">
              <thead><tr><th className={th}>First</th><th className={th}>Price</th><th className={th}>Then per</th><th className={th}>Price</th><th className={th}><span className="sr-only">Remove</span></th></tr></thead>
              <tbody>
                {f.rateCard.map((t, i) => {
                  const upd = (k) => (e) => setF({ ...f, rateCard: f.rateCard.map((x, j) => (j === i ? { ...x, [k]: e?.target ? e.target.value : e } : x)) });
                  return (
                    <Tr key={i}>
                      <td className="px-1 py-1.5"><Text label={<span className="sr-only">First (kg)</span>} inputMode="decimal" value={t.minKg} onChange={upd('minKg')} /></td>
                      <td className="px-1 py-1.5"><Money label={<span className="sr-only">Price</span>} value={t.base} onChange={upd('base')} /></td>
                      <td className="px-1 py-1.5"><Text label={<span className="sr-only">Step (kg)</span>} inputMode="decimal" value={t.stepKg} onChange={upd('stepKg')} /></td>
                      <td className="px-1 py-1.5"><Money label={<span className="sr-only">Step price</span>} value={t.step} onChange={upd('step')} /></td>
                      <td className="px-1 py-1.5 align-bottom">{f.rateCard.length > 1 && <Btn size="sm" tone="ghost" onClick={() => setF({ ...f, rateCard: f.rateCard.filter((_, j) => j !== i) })}>Remove</Btn>}</td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
            <p className="mt-1 text-[0.8125rem] text-slate">Weights in kg.</p>
            {f.rateCard.length < 6 && <Btn size="sm" className="mt-2" onClick={() => setF({ ...f, rateCard: [...f.rateCard, { minKg: '1', base: '', stepKg: '0.5', step: '' }] })}>Add a row</Btn>}
            {errors.rateCard && <p className="field-error">{errors.rateCard}</p>}
          </Section>

          <Section title="Combos">
            <Toggle label="Make combos automatically" hint="Packs of different products in one parcel share one delivery charge, so they sell for less while keeping your profit." checked={f.combosEnabled} onChange={set('combosEnabled')} />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {COMBO_FIELDS.map(([k, label, kind, hint]) =>
                kind === 'money'
                  ? <Money key={k} label={label} hint={hint} error={errors[k]} value={f[k]} onChange={set(k)} />
                  : <Text key={k} label={label} hint={hint} error={errors[k === 'comboMaxWeightKg' ? 'comboMaxWeightGrams' : k]} inputMode={kind === 'text' ? undefined : 'decimal'} value={f[k]} onChange={set(k)} />,
              )}
            </div>
          </Section>

          {errors._ && <p className="field-error" role="alert">{errors._}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Btn type="submit" tone="primary" busy={busy === 'save'} disabled={!dirty}>Save rules</Btn>
            {dirty && <span className="text-[0.875rem] text-slate">Save to see the new prices.</span>}
          </div>
        </form>

        <div className="min-w-0 space-y-10">
          <Section
            title="Prices"
            actions={<Btn tone="primary" disabled={!data.settings.enabled || dirty} onClick={() => setConfirm('apply')}>Apply prices now</Btn>}
          >
            <p className="mb-3 text-[0.9375rem] text-slate">
              {changing.length} will change · {counts.keep || 0} already above target · {counts.above_mrp || 0} need a higher MRP · {counts.needs_cost || 0} need a cost
              {!data.settings.enabled && ' · Turn on automatic pricing and save to apply.'}
            </p>
            {counts.above_mrp > 0 && (
              <Block className="mb-3 text-[0.9375rem]">
                <strong>Needs a higher MRP:</strong> the price that covers cost and delivery is above the MRP printed on the pack, and nothing can be sold above its MRP.
                These keep today’s price (shown with today’s profit). Raise the MRP on the pack and on the product page, sell them only inside combos, or stop selling that size online.
              </Block>
            )}
            <Table label="Price for every pack">
              <thead>
                <tr>
                  <th className={th}>Pack</th><th className={th}>Cost</th><th className={th}>Delivery</th><th className={th}>Now</th>
                  <th className={th}>New</th><th className={th}>MRP</th><th className={th}>Profit / order</th><th className={th}>₹ / kg</th><th className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <Tr key={r.variantId}>
                    <td className={`${td} min-w-[11rem]`}><Link to={`/admin/products/${r.productId}`} className="font-medium underline-offset-2 hover:underline">{r.product}</Link><div className="text-[0.8125rem] text-slate">{r.label} · {r.sku}</div></td>
                    <td className={`${td} tnum`}>{money(r.costPaise)}</td>
                    <td className={`${td} tnum`}>{r.shipPaise != null ? <>{money(r.shipPaise)}<div className="text-[0.8125rem] text-slate">{kg(r.billedGrams)}{r.shipSource !== 'Shiprocket live quote' ? ' · est.' : ''}</div></> : '–'}</td>
                    <td className={`${td} tnum`}>{money(r.currentPricePaise)}</td>
                    <td className={`${td} tnum font-semibold`}>
                      {r.newPricePaise != null ? money(r.newPricePaise) : '–'}
                      {r.status === 'above_mrp' && <div className="text-[0.8125rem] font-normal text-mirch">needs {money(r.neededPricePaise)}</div>}
                    </td>
                    <td className={`${td} tnum`}>{money(r.mrpPaise)}</td>
                    <td className={`${td} tnum ${r.profitPaise < 0 ? 'text-mirch' : ''}`}>{r.profitPaise != null ? <>{money(r.profitPaise)}<div className="text-[0.8125rem] text-slate">{r.marginPercent}%</div></> : '–'}</td>
                    <td className={`${td} tnum`}>{r.netGrams && (r.newPricePaise ?? r.currentPricePaise) ? money(Math.round(((r.newPricePaise ?? r.currentPricePaise) * 1000) / r.netGrams)) : '–'}</td>
                    <td className={td}><Badge tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Badge></td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </Section>

          <Section
            title="Combos"
            actions={<Btn disabled={!data.settings.combosEnabled || dirty} onClick={() => setConfirm('combos')}>Put these on sale</Btn>}
          >
            <p className="mb-3 text-[0.9375rem] text-slate">
              {data.combos.chosen.length} chosen from {data.combos.candidates} possible. Half are the cheapest to buy; half save the most for the money (they fill a courier weight
              slab best). Savings are against buying the same packs one by one at the prices above.
            </p>
            {data.combos.chosen.length === 0 ? (
              <Block className="text-[0.9375rem]">No combos yet. Enter costs for at least two products{!data.settings.combosEnabled && ' and turn on “Make combos automatically”'}.</Block>
            ) : (
              <Table label="Combos">
                <thead><tr><th className={th}>Combo</th><th className={th}>Price</th><th className={th}>Separately</th><th className={th}>Saving</th><th className={th}>Delivery</th><th className={th}>Profit / order</th><th className={th}>₹ / kg</th></tr></thead>
                <tbody>
                  {data.combos.chosen.map((c) => (
                    <Tr key={c.sku}>
                      <td className={td}><div className="font-medium">{c.name}</div><div className="mt-0.5"><Badge tone={c.pick === 'affordable' ? 'aasmani' : 'sarson'}>{c.pick === 'affordable' ? 'Most affordable' : 'Best saving'}</Badge></div></td>
                      <td className={`${td} tnum font-semibold`}>{money(c.pricePaise)}</td>
                      <td className={`${td} tnum`}>{money(c.separatePaise)}</td>
                      <td className={`${td} tnum text-dhania`}>{money(c.savingPaise)}<div className="text-[0.8125rem] text-slate">{c.savingPercent}%</div></td>
                      <td className={`${td} tnum`}>{money(c.shipPaise)}<div className="text-[0.8125rem] text-slate">{kg(c.billedGrams)}</div></td>
                      <td className={`${td} tnum`}>{money(c.profitPaise)}<div className="text-[0.8125rem] text-slate">{c.marginPercent}%</div></td>
                      <td className={`${td} tnum`}>{c.perKgPaise ? money(c.perKgPaise) : '–'}</td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Section>
        </div>
      </div>

      <Confirm
        open={confirm === 'apply'}
        onClose={() => setConfirm(null)}
        title={`Change ${changing.length} ${changing.length === 1 ? 'price' : 'prices'} on the shop?`}
        body={<>New prices show on the shop straight away. Orders already placed keep their price.{data.settings.combosEnabled && ' Combos are rebuilt too.'}</>}
        confirmLabel="Apply prices"
        busy={busy === 'apply'}
        onConfirm={apply}
      />
      <Confirm
        open={confirm === 'combos'}
        onClose={() => setConfirm(null)}
        title={`Put ${data.combos.chosen.length} combos on sale?`}
        body="Combos made earlier that are not in this list are taken off sale (kept for past orders). A combo has no stock of its own: it is in stock while every pack inside it is."
        confirmLabel="Put on sale"
        busy={busy === 'combos'}
        onConfirm={combos}
      />
    </>
  );
}
