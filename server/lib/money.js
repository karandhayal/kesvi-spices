// All money is stored and calculated as integer paise.
export const toPaise = (rupees) => Math.round(Number(rupees) * 100);
export const formatINR = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 ? 2 : 0 }).format(
    paise / 100,
  );
// GST included in an inclusive price: tax = price * r / (100 + r), r in basis points.
export const includedTax = (inclusivePaise, gstRateBp) =>
  Math.round((inclusivePaise * gstRateBp) / (10000 + gstRateBp));
