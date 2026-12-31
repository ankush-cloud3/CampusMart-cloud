import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MessageCircle, Heart, MapPin, ShieldCheck, BadgeCheck, ArrowLeft, Minus, Plus } from 'lucide-react';
import { useStore } from '../lib/store';
import { SellerReviews } from '../components/SellerRatings';
import { Booking } from '../components/Booking';
import { api, errorMessage } from '../lib/api';
import { imageFor } from '../lib/images';
import { discountOf, inr, initials, timeAgo } from '../lib/format';
import { ProductCard } from '../components/ProductCard';
import { Reveal } from '../components/Reveal';

export function ItemPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { listings, saved, toggleSave, user, refreshListings } = useStore();
  const listing = listings.find((l) => l.id === id);
  const [chatError, setChatError] = useState('');
  const [startingChat, setStartingChat] = useState(false);
  const [qty, setQty] = useState(1);
  const [photoIdx, setPhotoIdx] = useState(0);

  useEffect(() => {
    setQty(1);
    window.scrollTo(0, 0);
    void refreshListings().catch(() => {});
  }, [id, refreshListings]);

  const related = useMemo(
    () => (listing ? listings.filter((l) => l.id !== listing.id && l.category === listing.category && l.status === 'Available').slice(0, 4) : []),
    [listings, listing]
  );

  if (!listing) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-32 text-center">
        <p className="font-display text-3xl">This item is no longer available</p>
        <Link to="/browse" className="mt-6 inline-block font-semibold text-forest underline">Back to browse</Link>
      </div>
    );
  }

  const off = discountOf(listing);
  const isSaved = saved.includes(listing.id);
  const available = listing.status === 'Available';
  const isOwn = user?.id === listing.seller.id;

  async function startChat() {
    setStartingChat(true);
    setChatError('');
    try {
      const conversation = await api<{ id: number }>('POST', '/api/chat/conversations', { productId: id });
      navigate('/messages/' + conversation.id);
    } catch (err) {
      setChatError(errorMessage(err));
    } finally {
      setStartingChat(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-5 pb-16 pt-8 md:px-8">
      <button onClick={() => navigate(-1)} className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft size={15} /> Back
      </button>

      <div className="mt-6 grid gap-12 lg:grid-cols-[1fr_1fr] lg:gap-16">
        <div className="lg:sticky lg:top-28 h-fit">
          <div className="relative aspect-[5/4] overflow-hidden rounded-3xl bg-cream">
            {imageFor(listing) ? (
              <img src={listing.images[photoIdx] ?? imageFor(listing)} alt={listing.title} className="h-full w-full object-cover" />
            ) : (
              <div role="img" aria-label="No listing photo" className="grid h-full place-items-center font-display text-5xl text-forest/30">{listing.title[0]}</div>
            )}
            {!available && <div className="absolute inset-0 grid place-items-center bg-ink/60 font-display text-4xl text-cream">{listing.status === 'Reserved' ? 'Booked' : listing.status}</div>}
          </div>
          {listing.images.length > 1 && (
            <div className="mt-3 flex gap-3">
              {listing.images.map((src, k) => (
                <button key={src} type="button" onClick={() => setPhotoIdx(k)} aria-label={`Show photo ${k + 1}`} className={`h-16 w-16 overflow-hidden rounded-xl border-2 ${k === photoIdx ? 'border-forest' : 'border-transparent opacity-70 hover:opacity-100'}`}>
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <Reveal>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-tan px-2.5 py-1 text-xs font-medium">{listing.category}</span>
              <span className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-muted">{listing.condition}</span>
              <span className="text-xs text-muted">Posted {timeAgo(listing.postedAt)}</span>
            </div>
            <h1 className="mt-4 font-display text-3xl leading-tight md:text-4xl">{listing.title}</h1>
            <p className="mt-2 text-sm text-muted">{listing.collegeName}</p>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="mt-8 rounded-2xl border border-line bg-paper p-6">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="text-4xl font-bold">{inr(listing.price)}</span>
                {listing.originalPrice > listing.price && <span className="text-base text-muted line-through">{inr(listing.originalPrice)}</span>}
                {off > 0 && <span className="rounded-md bg-mintchip px-2.5 py-1 text-xs font-semibold text-forest">{off}% OFF</span>}
              </div>

              {available && !isOwn && (
                <div className="mt-5 flex items-center gap-4">
                  <div className="inline-flex items-center rounded-full border border-line">
                    <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity" className="grid h-10 w-10 place-items-center disabled:text-muted"><Minus size={15} /></button>
                    <span className="w-8 text-center font-semibold" aria-live="polite">{qty}</span>
                    <button type="button" onClick={() => setQty((q) => Math.min(listing.quantity, q + 1))} disabled={qty >= listing.quantity} aria-label="Increase quantity" className="grid h-10 w-10 place-items-center disabled:text-muted"><Plus size={15} /></button>
                  </div>
                  <span className={`text-sm ${listing.quantity <= 3 ? 'font-semibold text-orange' : 'text-muted'}`}>{listing.quantity <= 3 ? `Only ${listing.quantity} left` : `${listing.quantity} available`}</span>
                </div>
              )}

              <div className="mt-6 flex flex-wrap gap-3">
                {isOwn && (
                  <Link to="/profile?tab=listings" className="flex-1 rounded-full bg-ink py-3.5 text-center font-semibold text-cream hover:bg-forest">Your listing. Manage it</Link>
                )}
                <button onClick={() => toggleSave(listing.id)} aria-label={isSaved ? 'Remove from saved' : 'Save'} className={`grid h-[52px] w-[52px] place-items-center rounded-full border transition-colors ${isSaved ? 'border-orange bg-orange text-cream' : 'border-line hover:border-ink'}`}>
                  <Heart size={18} fill={isSaved ? 'currentColor' : 'none'} />
                </button>
              </div>

              <div className="mt-4">
                <Booking key={listing.id} productId={listing.id} price={listing.price}
                  quantity={Math.max(1, Math.min(qty, listing.quantity))} canBook={!isOwn && available} canWatch={!isOwn && listing.status === 'Reserved'}
                  actions={!isOwn && (
                    <button type="button" disabled={startingChat} onClick={startChat} className="inline-flex items-center gap-2 rounded-full border border-forest px-4 py-2.5 text-sm font-semibold text-forest hover:bg-mintchip">
                      <MessageCircle size={16} /> Chat with seller
                    </button>
                  )} />
              </div>
              {chatError && <p role="alert" className="mt-2 text-sm text-orange">{chatError}</p>}

              <div className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-xl bg-cream p-4">
                  <MapPin size={17} className="mt-0.5 shrink-0 text-forest" />
                  <div>
                    <p className="font-semibold">Default campus pickup</p>
                    <p className="text-muted">{listing.campusPickupSpot}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl bg-cream p-4">
                  <ShieldCheck size={17} className="mt-0.5 shrink-0 text-forest" />
                  <div>
                    <p className="font-semibold">Meetup purchase</p>
                    <p className="text-muted">The buyer pays after the seller verifies the PIN</p>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.15}>
            <div className="mt-5 flex items-center gap-4 rounded-2xl border border-line bg-paper p-5">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-tan font-semibold">{initials(listing.seller.name)}</div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 font-semibold">{listing.seller.name} {listing.seller.isVerified && <BadgeCheck size={15} className="text-forest" />}</p>
                <p className="truncate text-sm text-muted">{listing.seller.branch}</p>
                <SellerReviews seller={listing.seller} />
              </div>
            </div>

          </Reveal>

          <Reveal delay={0.2}>
            <div className="mt-10">
              <h2 className="font-display text-xl">About this item</h2>
              <p className="mt-3 leading-relaxed text-muted">{listing.description}</p>
            </div>
            <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line">
              {Object.entries(listing.specs).map(([k, v]) => (
                <div key={k} className="bg-paper p-4">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="mt-1 font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-24">
          <h2 className="font-display text-3xl">More in {listing.category}</h2>
          <div className="mt-8 grid grid-cols-2 gap-5 lg:grid-cols-4">
            {related.map((l) => <ProductCard key={l.id} listing={l} />)}
          </div>
        </section>
      )}
    </div>
  );
}
