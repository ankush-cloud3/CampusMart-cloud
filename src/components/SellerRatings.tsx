import { FormEvent, useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { Dialog } from './Dialog';

interface RatingSummary { rating?: number | null; reviewCount?: number }
export interface SellerReview { rating:number; comment:string }
interface PublicReview extends SellerReview { id:string; reviewer:string }

export function SellerRating({ rating, reviewCount = 0 }: RatingSummary) {
  if (rating == null) return null;
  const score = rating.toFixed(1);
  const label = score + ' out of 5' + (reviewCount ? ' from ' + reviewCount + (reviewCount === 1 ? ' review' : ' reviews') : '');
  return <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-forest" aria-label={label}>
    <Star size={13} className="fill-current" aria-hidden="true" /> {score}
    {reviewCount > 0 && <span className="font-normal text-muted">({reviewCount})</span>}
  </span>;
}

export function SellerReviews({ seller }: { seller:RatingSummary & { id:string; name:string } }) {
  const [open,setOpen] = useState(false);
  if (!seller.reviewCount) return <p className="mt-1 text-xs text-muted">
    {seller.rating != null ? <SellerRating {...seller} /> : 'No reviews yet'}
  </p>;
  return <>
    <button type="button" onClick={() => setOpen(true)} className="mt-1 inline-flex items-center gap-2 rounded text-xs font-semibold text-forest hover:underline">
      <SellerRating {...seller} /> Read reviews
    </button>
    {open && <Dialog title={'Reviews for ' + seller.name} close={() => setOpen(false)}>
      <SellerRating {...seller} />
      <ReviewsList sellerId={seller.id} />
    </Dialog>}
  </>;
}

function ReviewsList({ sellerId }: { sellerId:string }) {
  const [reviews,setReviews] = useState<PublicReview[] | null>(null);
  const [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    api<{ reviews:PublicReview[] }>('GET','/api/sellers/' + sellerId + '/reviews')
      .then(data => { if (active) setReviews(data.reviews); })
      .catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [sellerId]);

  if (error) return <p className="mt-3 text-sm text-orange" role="alert">{error}</p>;
  if (!reviews) return <p className="mt-3 text-sm text-muted" role="status">Loading reviews…</p>;
  if (!reviews.length) return <p className="mt-3 text-sm text-muted">No reviews yet</p>;
  return <ul className="mt-4 divide-y divide-line">
    {reviews.map(review => <li key={review.id} className="py-3">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="font-semibold">{review.reviewer}</span>
        <span className="inline-flex items-center gap-1 font-semibold text-forest"><Star size={14} className="fill-current" aria-hidden="true" /> {review.rating}/5</span>
      </div>
      {review.comment && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{review.comment}</p>}
    </li>)}
  </ul>;
}

export function ReviewEditor({ bookingId, sellerName, review, changed }: {
  bookingId:string; sellerName:string; review:SellerReview | null; changed:() => void;
}) {
  const [saved,setSaved] = useState(review);
  const [editing,setEditing] = useState(!review);
  const [rating,setRating] = useState(review?.rating ?? 0);
  const [comment,setComment] = useState(review?.comment ?? '');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');

  async function submit(event:FormEvent) {
    event.preventDefault();
    if (!rating) return setError('Choose a star rating.');
    setBusy(true);
    setError('');
    try {
      const data = await api<{ review:SellerReview }>('PUT','/api/reservations/' + bookingId + '/review',{rating,comment});
      setSaved(data.review);
      setEditing(false);
      changed();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return <section className="rounded-xl border border-line bg-cream/55 p-4" aria-label="Seller review">
    <h3 className="font-semibold">{saved && !editing ? 'Your review' : 'Review ' + sellerName}</h3>
    {saved && !editing ? <>
      <p className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-forest">
        <Star size={15} className="fill-current" aria-hidden="true" /> {saved.rating}/5
      </p>
      {saved.comment && <p className="mt-1 break-words text-sm text-muted">{saved.comment}</p>}
      <button type="button" onClick={() => setEditing(true)} className="mt-2 text-sm font-semibold text-forest underline">Edit review</button>
    </> : <form onSubmit={submit} className="mt-2 space-y-3">
      <fieldset>
        <legend className="text-sm font-medium">Seller rating</legend>
        <div className="mt-1 flex gap-1">
          {[1,2,3,4,5].map(value => <label key={value} className="cursor-pointer rounded-lg p-2 focus-within:ring-2 focus-within:ring-forest">
            <input type="radio" name="seller-rating" className="sr-only" checked={rating === value} onChange={() => setRating(value)} aria-label={value + (value === 1 ? ' star' : ' stars')} />
            <Star size={23} aria-hidden="true" className={value <= rating ? 'fill-orange text-orange' : 'text-muted'} />
          </label>)}
        </div>
      </fieldset>
      <label className="block text-sm font-medium">Comment (optional)
        <textarea value={comment} onChange={event => setComment(event.target.value)} rows={3} maxLength={500} className="mt-1 w-full rounded-lg border border-line bg-paper p-2.5 text-sm" />
      </label>
      {error && <p role="alert" className="text-sm text-orange">{error}</p>}
      <button disabled={busy} className="rounded-full bg-forest px-4 py-2 text-sm font-semibold text-cream disabled:opacity-60">Save review</button>
    </form>}
  </section>;
}
