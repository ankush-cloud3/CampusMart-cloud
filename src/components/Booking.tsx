import { ReactNode, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { useChat } from '../lib/chat';
import { inr } from '../lib/format';
import { TradeProgress } from './TradeProgress';
import { TradeDetailsButton } from './TradeDetails';
import type { SellerReview } from './SellerRatings';
import { formatMeetup, type MeetupDetails } from './Meetup';
import { AvailabilityWatch } from './Availability';
import { useStore } from '../lib/store';

export interface BookingDetails {
  title: string;
  productId: number;
  pinVerified: boolean;
  id: string;
  buyerId: number;
  buyerName: string;
  sellerId: number;
  sellerName: string;
  conversationId: number | null;
  image: string | null;
  expiresAt: string;
  meetup: MeetupDetails | null;
  meetupProposal: MeetupDetails | null;
  quantity: number;
  total: number;
  status: 'reserved' | 'completed' | 'cancelled' | 'expired';
  pickupSpot: string;
  receiptId: string | null;
  review: SellerReview | null;
}

interface BookingProps {
  productId: string | number;
  buyerId?: number;
  price: number | null;
  quantity: number;
  canBook: boolean;
  canWatch?: boolean;
  actions?: ReactNode;
}

interface Quote { id: number; unitPrice: number; quantity: number }

export function Booking({ productId, buyerId, price, quantity, canBook, canWatch, actions }: BookingProps) {
  const { user, refreshListings } = useStore();
  const { revision, refresh } = useChat();
  const [bookings, setBookings] = useState<BookingDetails[] | null>(null);
  const inventoryState = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const agreedPrice = quote?.unitPrice ?? price;
  const bookedQuantity = quote?.quantity ?? quantity;
  const request = useRef<{ key: string; id: string } | null>(null);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ productId: String(productId) });
    if (buyerId) query.set('buyerId', String(buyerId));
    api<{ reservations: BookingDetails[]; quote: Quote | null }>('GET', '/api/reservations?' + query).then(data => {
      if (active) {
        const next = data.reservations.map(item => item.id + '/' + item.status).join(',');
        if (inventoryState.current !== null && inventoryState.current !== next) {
          void refreshListings().catch(() => {});
        }
        inventoryState.current = next;
        setBookings(data.reservations);
        setQuote(data.quote);
      }
    }).catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [productId, buyerId, revision, refreshListings]);

  function changed() {
    refresh();
    void refreshListings().catch(() => {});
  }

  async function book() {
    const key = [productId, agreedPrice, bookedQuantity, quote?.id].join('/');
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    setError('');
    try {
      const { reservation } = await api<{ reservation: BookingDetails }>('POST', '/api/reservations', {
        requestId: request.current.id, productId, quantity: bookedQuantity, expectedPrice: agreedPrice, offerId: quote?.id
      });
      setBookings([reservation]);
      request.current = null;
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); changed(); }
  }

  const current = bookings?.filter(b => b.status === 'reserved') ?? [];
  const previous = bookings?.[0];
  const visible = current.length ? current : previous?.status === 'completed' ? [previous] : [];
  return <div className="space-y-2" id="booking">
    {visible.map(booking => <div key={booking.id} className="rounded-xl border border-line bg-cream/65 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-forest">
            {booking.status === 'completed' ? 'Purchase complete' : String(booking.buyerId) === user?.id ? 'Booked for you' : 'Booked for ' + booking.buyerName} · {inr(booking.total)}
          </p>
          {booking.meetup && <p className="mt-0.5 text-xs text-muted">{formatMeetup(booking.meetup)}</p>}
          {!booking.meetup && booking.meetupProposal && <p className="mt-0.5 text-xs text-muted">Meetup proposed</p>}
        </div>
        <TradeDetailsButton booking={booking} />
      </div>
      <div className="mt-2"><TradeProgress booking={booking} /></div>
    </div>)}
    {current.length === 0 && quote && <p className="text-sm font-semibold text-forest">Agreed price {inr(quote.unitPrice * quote.quantity)}{quote.quantity > 1 ? ' for ' + quote.quantity + ' items' : ''}</p>}
    <div className="flex flex-wrap items-center gap-3">
      {current.length === 0 && bookings && canBook && agreedPrice !== null && <button type="button" disabled={busy} onClick={book} className="rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-cream hover:bg-forest-deep disabled:opacity-60">
      {busy ? 'Booking…' : 'Book item'}
      </button>}
      {bookings && !current.length && canWatch && <AvailabilityWatch productId={productId} />}
      {actions}
    </div>
    {error && <p role="alert" className="text-sm text-orange">{error}</p>}
  </div>;
}

