// Server-side source of truth for bill totals. The frontend mirrors these rules for display only.
export const SERVICE_FEE = 20;
export const TAX_RATE = 0.18;

export const COUPONS = {
  CAMPUS10: { percent: 10, cap: 200, minSubtotal: 500 }
};

export function normalizeCoupon(code) {
  return code ? String(code).trim().toUpperCase() : null;
}

// Returns { ok:false, reason } for a coupon that cannot be applied, so checkout can reject it clearly.
export function computePricing(subtotal, couponCode) {
  const code = normalizeCoupon(couponCode);
  const serviceFee = subtotal > 0 ? SERVICE_FEE : 0;
  const tax = Math.round(serviceFee * TAX_RATE);
  let discount = 0;
  if (code) {
    const c = COUPONS[code];
    if (!c) return { ok: false, reason: 'INVALID_COUPON', message: 'This offer code is not valid.' };
    if (subtotal < c.minSubtotal) return { ok: false, reason: 'COUPON_MIN_NOT_MET', message: `This offer needs a cart total of at least ₹${c.minSubtotal}.` };
    discount = Math.min(Math.round((subtotal * c.percent) / 100), c.cap);
  }
  return { ok: true, subtotal, serviceFee, tax, discount, total: subtotal + serviceFee + tax - discount, coupon: discount > 0 ? code : null };
}
