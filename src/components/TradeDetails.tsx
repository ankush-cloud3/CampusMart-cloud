import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Dialog } from './Dialog';
import { Meetup } from './Meetup';
import { ReviewEditor } from './SellerRatings';
import { TradeProgress } from './TradeProgress';
import type { BookingDetails } from './Booking';
import { useChat } from '../lib/chat';
import { api, ApiError, errorMessage } from '../lib/api';
import { inr } from '../lib/format';
import { useStore } from '../lib/store';

export function TradeDetailsButton({ booking }: { booking: BookingDetails }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-forest px-3 py-1.5 text-xs font-semibold text-forest hover:bg-mintchip">View trade</button>
    {open && <Dialog title="Trade details" close={() => setOpen(false)}><TradeDetails booking={booking} /></Dialog>}
  </>;
}

function TradeDetails({ booking }: { booking: BookingDetails }) {
  const { user, refreshListings } = useStore();
  const { refresh } = useChat();
  const buying = String(booking.buyerId) === user?.id;
  const [confirmCancel, setConfirmCancel] = useState(false);

  function changed() {
    refresh();
    void refreshListings().catch(() => {});
  }

  const [pin, setPin] = useState('');
  const [entered, setEntered] = useState('');
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const path = '/api/reservations/' + booking.id;

  async function reveal(email = false, rotate = false) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const result = await api<{ pin: string }>('POST', path + '/pin', { email, rotate });
      setPin(result.pin);
      setLocked(false);
      if (email) setNotice('PIN emailed to your student address.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PIN_LOCKED') {
        setLocked(true);
        setPin('');
      }
      setError(errorMessage(err));
    } finally { setBusy(false); }
  }

  async function verifyPin(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('POST', path + '/verify-pin', { pin: entered });
      setEntered('');
      changed();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      await api('POST', path + '/cancel');
      setConfirmCancel(false);
      changed();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return <div className="space-y-4 text-sm">
    <div className="flex items-start gap-3">
      {booking.image && <img src={booking.image} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{booking.title}</p>
        <p className="text-muted">{buying ? 'Seller' : 'Buyer'} · {buying ? booking.sellerName : booking.buyerName}</p>
        <p className="text-xs text-muted">{booking.quantity} {booking.quantity === 1 ? 'item' : 'items'}</p>
      </div>
      <p className="shrink-0 text-lg font-semibold text-forest">{inr(booking.total)}</p>
    </div>
    <TradeProgress booking={booking} />

    {booking.status === 'completed' && <>
      {booking.receiptId && <Link to={'/receipt/' + booking.receiptId} className="inline-flex rounded-full bg-forest px-4 py-2 font-semibold text-cream">View receipt</Link>}
      {buying && <ReviewEditor bookingId={booking.id} sellerName={booking.sellerName} review={booking.review} changed={changed} />}
    </>}

    {booking.status === 'reserved' && <>
      {!booking.meetup && <p className="text-sm text-muted">Default pickup · {booking.pickupSpot}</p>}
      <Meetup booking={booking} changed={changed} />
      <section aria-label="Meetup verification and payment" className="rounded-xl border border-line bg-cream/60 p-4">
        <h3 className="font-semibold">{booking.pinVerified ? 'Payment' : 'Meetup verification'}</h3>
        {booking.pinVerified ? <div className="mt-2 flex flex-wrap items-center gap-3">
          <p className="font-medium text-forest">{buying ? 'Meetup PIN verified' : 'Meetup PIN verified · awaiting buyer payment'}</p>
          {buying && <Link to={'/payment/' + booking.id} className="inline-block rounded-full bg-forest px-4 py-2 font-semibold text-cream hover:bg-forest-deep">Continue to payment</Link>}
        </div> : buying ? <>
          {pin && <p className="mt-2">Meetup PIN <strong className="ml-2 font-mono tracking-widest">{pin}</strong></p>}
          {pin && <p className="mt-1 text-xs text-muted">Share your PIN in person after checking the item.</p>}
          <div className="mt-2 flex flex-wrap gap-3">
            {locked ? <button type="button" disabled={busy} onClick={() => reveal(false, true)} className="font-semibold text-forest underline">Generate new PIN</button>
              : <>
                {!pin && <button type="button" disabled={busy} onClick={() => reveal()} className="rounded-full bg-forest px-3 py-1.5 font-semibold text-cream">Show meetup PIN</button>}
                <button type="button" disabled={busy} onClick={() => reveal(true)} className="rounded-full border border-forest bg-paper px-3 py-1.5 font-semibold text-forest hover:bg-mintchip disabled:opacity-60">Email my PIN</button>
              </>}
          </div>
        </> : <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={verifyPin}>
          <input aria-label="Buyer's meetup PIN" value={entered} onChange={e => setEntered(e.target.value)} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="Buyer's PIN" required className="w-28 rounded-lg border border-line bg-paper px-2 py-1.5" />
          <button disabled={busy} className="rounded-full bg-forest px-3 py-1.5 font-semibold text-cream disabled:opacity-60">Verify PIN</button>
        </form>}
        {notice && <p role="status" className="mt-2 text-forest">{notice}</p>}
        {error && <p role="alert" className="mt-2 text-orange">{error}</p>}
      </section>
      {!booking.pinVerified && (confirmCancel ? <div className="rounded-xl border border-line p-3">
        <p className="font-medium">Cancel this booking and release the item?</p>
        <div className="mt-2 flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={cancel} className="rounded-full bg-orange px-3 py-1.5 font-semibold text-cream">Confirm cancellation</button>
          <button type="button" disabled={busy} onClick={() => setConfirmCancel(false)} className="text-muted underline">Keep booking</button>
        </div>
      </div> : <button type="button" disabled={busy} onClick={() => setConfirmCancel(true)} className="text-xs font-medium text-orange underline">Cancel booking</button>)}
    </>}
  </div>;
}
