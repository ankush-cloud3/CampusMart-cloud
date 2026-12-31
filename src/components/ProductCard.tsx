import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Listing } from '../types';
import { useStore } from '../lib/store';
import { discountOf, inr } from '../lib/format';
import { SellerRating } from './SellerRatings';
import { imageFor } from '../lib/images';

// Card layout follows the approved listing design: image, category tag, title, price with discount, seller line.
export function ProductCard({ listing }: { listing: Listing }) {
  const { saved, toggleSave, user } = useStore();
  const [preview, setPreview] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const isSaved = saved.includes(listing.id);
  const isOwn = user?.id === listing.seller.id;
  const off = discountOf(listing);
  const sold = listing.status !== 'Available';
  const img = imageFor(listing);

  return (
    <article
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-paper transition-shadow duration-300 hover:shadow-[0_18px_40px_-22px_rgba(34,32,28,0.35)]"
      onMouseEnter={() => (timer.current = window.setTimeout(() => setPreview(true), 450))}
      onMouseLeave={() => {
        window.clearTimeout(timer.current);
        setPreview(false);
      }}
    >
      <div className="relative aspect-[5/4] overflow-hidden bg-cream">
        <Link to={`/item/${listing.id}`} className="block h-full w-full">
          {img ? (
            <img src={img} alt={listing.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-105" />
          ) : (
            <div className="grid h-full place-items-center font-display text-5xl text-forest/30">{listing.title[0]}</div>
          )}
        </Link>
        {sold && <span className="pointer-events-none absolute inset-0 grid place-items-center bg-ink/55 font-display text-2xl text-cream">{listing.status === 'Reserved' ? 'Booked' : listing.status}</span>}
        <button
          onClick={() => toggleSave(listing.id)}
          aria-label={isSaved ? 'Remove from saved' : 'Save item'}
          className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-paper text-ink shadow-sm transition-transform hover:scale-110"
        >
          <Heart size={16} fill={isSaved ? 'currentColor' : 'none'} className={isSaved ? 'text-orange' : ''} />
        </button>
        <AnimatePresence>
          {preview && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="pointer-events-none absolute inset-x-3 bottom-3 rounded-xl bg-paper p-3 text-xs shadow-lg">
              <p className="font-semibold">{listing.condition} · {listing.seller.name}</p>
              <p className="mt-0.5 text-muted">Pickup: {listing.campusPickupSpot}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Link to={`/item/${listing.id}`} className="flex flex-1 flex-col gap-2 p-4">
        <span className="w-fit rounded-md bg-tan px-2.5 py-1 text-xs font-medium text-ink/80">{listing.category}</span>
        <h3 className="font-medium leading-snug line-clamp-2 min-h-[2.75rem]">{listing.title}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-lg font-bold">{inr(listing.price)}</span>
          {listing.originalPrice > listing.price && <span className="text-sm text-muted line-through">{inr(listing.originalPrice)}</span>}
          {off > 0 && <span className="rounded-md bg-mintchip px-2 py-0.5 text-xs font-semibold text-forest">{off}% OFF</span>}
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-2 text-xs text-muted">
          <span>{listing.condition} · by {listing.seller.name.split(' ')[0]}</span>
          <SellerRating {...listing.seller} />
          {isOwn ? <span className="font-semibold text-orange">Your listing</span> : listing.seller.isVerified && <ShieldCheck size={14} className="text-forest" aria-label="Verified student" />}
        </div>
      </Link>
    </article>
  );
}
