import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShoppingCart, Tag, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { inr } from '../lib/format';
import { imageFor } from '../lib/images';
import { computePricing, couponFor, COUPONS, SERVICE_FEE, TAX_RATE } from '../lib/pricing';
import { CartLine, Listing } from '../types';

// Cart and bill summary. Payment is the next step.
export function Checkout() {
  const navigate = useNavigate();
  const { listings, cart, cartCoupon, removeFromCart, setCartQuantity, setCartCoupon, refreshListings, user } = useStore();
  const [code, setCode] = useState('');
  const [offerMsg, setOfferMsg] = useState('');

  // Make sure stock and prices are current before the student pays.
  useEffect(() => {
    refreshListings().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lines = cart
    .map((line) => ({ line, l: listings.find((x) => x.id === line.listingId) }))
    .filter((x): x is { line: CartLine; l: Listing } => !!x.l);
  const items = lines.map((x) => x.l);
  const isBlocked = (l: Listing) => l.status !== 'Available' || l.seller.id === user?.id;
  const unavailable = lines.filter(({ l }) => isBlocked(l));
  const buyable = lines.filter(({ l }) => !isBlocked(l));
  const unitCount = buyable.reduce((n, { line }) => n + line.quantity, 0);
  const subtotal = buyable.reduce((s, { l, line }) => s + l.price * line.quantity, 0);
  const pricing = computePricing(subtotal, cartCoupon);

  const similar = listings
    .filter((l) => l.status === 'Available' && l.seller.id !== user?.id && !cart.some((c) => c.listingId === l.id))
    .slice(0, 3);

  const applyCoupon = () => {
    const c = couponFor(code);
    if (!c) return setOfferMsg('This offer code is not valid.');
    if (subtotal < c.minSubtotal) return setOfferMsg(`This offer needs a cart total of at least ${inr(c.minSubtotal)}.`);
    setCartCoupon(code.trim().toUpperCase());
    setOfferMsg('Offer applied.');
    setCode('');
  };

  if (cart.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-24 text-center">
        <ShoppingCart size={40} className="mx-auto text-forest" />
        <h1 className="mt-5 font-display text-4xl">Your cart is empty</h1>
        <p className="mt-3 text-muted">Add items from the listings and they will appear here.</p>
        <Link to="/browse" className="mt-8 inline-block rounded-full bg-forest px-7 py-3.5 font-semibold text-cream hover:bg-forest-deep">Browse listings</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 pt-10 md:px-8">
      <p className="text-sm text-muted">{items.length} {items.length === 1 ? 'item' : 'items'} in your cart</p>
      <h1 className="mt-2 font-display text-4xl">Cart</h1>

      <div className="mt-10 grid items-start gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-8">
          <section className="space-y-4">
            {lines.map(({ l, line }) => {
              const blocked = isBlocked(l);
              return (
                <div key={l.id} className="flex items-center gap-5 rounded-2xl border border-line bg-paper p-4">
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-cream">
                    <img src={imageFor(l)} alt="" className="h-full w-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="rounded-md bg-tan px-2 py-0.5 text-xs font-medium">{l.category}</span>
                    <p className="mt-2 font-medium leading-snug line-clamp-2">{l.title}</p>
                    <p className="mt-1 text-xs text-muted">Seller: {l.seller.name} · Pickup: {l.campusPickupSpot}</p>
                    {blocked && <p className="mt-1 text-xs font-semibold text-orange">{l.seller.id === user?.id ? 'Your own listing cannot be bought' : 'No longer available'}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{inr(l.price * line.quantity)}</p>
                    {!blocked && l.quantity > 1 && (
                      <div className="mt-2 inline-flex items-center rounded-full border border-line text-sm">
                        <button type="button" onClick={() => setCartQuantity(l.id, line.quantity - 1)} disabled={line.quantity <= 1} aria-label="Decrease quantity" className="grid h-7 w-7 place-items-center disabled:text-muted"><Minus size={12} /></button>
                        <span className="w-6 text-center font-semibold">{line.quantity}</span>
                        <button type="button" onClick={() => setCartQuantity(l.id, Math.min(l.quantity, line.quantity + 1))} disabled={line.quantity >= l.quantity} aria-label="Increase quantity" className="grid h-7 w-7 place-items-center disabled:text-muted"><Plus size={12} /></button>
                      </div>
                    )}
                    <button onClick={() => removeFromCart(l.id)} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-orange">
                      <X size={13} /> Remove
                    </button>
                  </div>
                </div>
              );
            })}
            {unavailable.length > 0 && (
              <p className="text-sm text-muted">Remove the unavailable items to continue to payment.</p>
            )}
          </section>

          {similar.length > 0 && (
            <section>
              <h2 className="font-display text-xl">You may also like</h2>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {similar.map((l) => (
                  <Link key={l.id} to={`/item/${l.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-paper p-3 transition-colors hover:border-forest">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-cream">
                      <img src={imageFor(l)} alt="" className="h-full w-full object-cover" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.title}</p>
                      <p className="text-sm font-bold">{inr(l.price)}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="rounded-2xl border border-line bg-paper p-7 lg:sticky lg:top-28">
          <h2 className="font-display text-xl">Bill summary</h2>

          <div className="mt-5">
            {pricing.coupon ? (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-mintchip px-4 py-3 text-sm">
                <span className="flex items-center gap-2 font-semibold text-forest"><Tag size={14} /> {pricing.coupon} applied</span>
                <button onClick={() => { setCartCoupon(null); setOfferMsg('Offer removed.'); }} className="text-xs font-semibold text-orange hover:underline">Remove offer</button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Offer code" className="min-w-0 flex-1 rounded-full border border-line bg-cream/60 px-4 py-2.5 text-sm outline-none focus:border-forest" />
                <button onClick={applyCoupon} className="rounded-full bg-ink px-5 text-sm font-semibold text-cream hover:bg-forest">Apply</button>
              </div>
            )}
            {offerMsg && <p className="mt-2 text-xs text-muted">{offerMsg}</p>}
            <p className="mt-2 text-xs text-muted">Try {Object.keys(COUPONS).join(', ')} on carts of {inr(COUPONS.CAMPUS10.minSubtotal)} or more.</p>
          </div>

          <dl className="mt-6 space-y-3 border-t border-line pt-6 text-sm">
            <Row k={`Items (${unitCount})`} v={inr(pricing.subtotal)} />
            <Row k="Campus service fee" v={inr(pricing.serviceFee)} />
            <Row k={`Tax (${Math.round(TAX_RATE * 100)}% on service fee)`} v={inr(pricing.tax)} />
            <Row k="Pickup" v="Free" />
            {pricing.discount > 0 && <Row k={`Offer ${pricing.coupon}`} v={`− ${inr(pricing.discount)}`} accent />}
          </dl>

          <div className="mt-6 flex items-baseline justify-between border-t border-line pt-5">
            <span className="font-semibold">Total payable</span>
            <span className="font-display text-3xl">{inr(buyable.length ? pricing.total : 0)}</span>
          </div>
          <p className="mt-2 text-xs text-muted">Service fee is {inr(SERVICE_FEE)} per order.</p>

          <button
            disabled={buyable.length === 0 || unavailable.length > 0}
            onClick={() => navigate('/checkout/pay')}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest py-3.5 font-semibold text-cream transition-colors hover:bg-forest-deep disabled:cursor-not-allowed disabled:bg-ink/20"
          >
            Proceed to payment <ArrowRight size={16} />
          </button>
        </aside>
      </div>
    </div>
  );
}

function Row({ k, v, accent }: { k: string; v: string; accent?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{k}</dt>
      <dd className={accent ? 'font-semibold text-orange' : 'font-medium'}>{v}</dd>
    </div>
  );
}
