import { Pricing } from '../types';

export const SERVICE_FEE = 20;
export const TAX_RATE = 0.18;

interface Coupon {
  label: string;
  percent: number;
  cap: number;
  minSubtotal: number;
}

export const COUPONS: Record<string, Coupon> = {
  CAMPUS10: { label: '10% off, up to ₹200', percent: 10, cap: 200, minSubtotal: 500 }
};

export function computePricing(price: number, coupon: string | null): Pricing {
  const subtotal = price;
  const serviceFee = price > 0 ? SERVICE_FEE : 0;
  const tax = Math.round(serviceFee * TAX_RATE);
  let discount = 0;
  if (coupon && COUPONS[coupon] && subtotal >= COUPONS[coupon].minSubtotal) {
    const c = COUPONS[coupon];
    discount = Math.min(Math.round((subtotal * c.percent) / 100), c.cap);
  }
  const total = subtotal + serviceFee + tax - discount;
  return { subtotal, serviceFee, tax, discount, total, coupon: discount > 0 ? coupon : null };
}

export function couponFor(code: string): Coupon | undefined {
  return COUPONS[code.trim().toUpperCase()];
}
