import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, CreditCard, Lock, Smartphone } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { inr } from '../lib/format';
import { useStore } from '../lib/store';
import { useChat } from '../lib/chat';
import type { BookingDetails } from '../components/Booking';

const METHODS = [
  { id: 'upi', label: 'UPI', icon: Smartphone },
  { id: 'card', label: 'Card', icon: CreditCard }
] as const;
const STEPS = ['Preparing payment', 'Processing payment', 'Confirming your order'];

export function Pay() {
  const { id } = useParams();
  const { user, refreshListings, refreshTransactions } = useStore();
  const { refresh } = useChat();
  const reducedMotion = useReducedMotion();
  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [method, setMethod] = useState<'upi' | 'card'>('upi');
  const [processing, setProcessing] = useState(false);
  const [phase, setPhase] = useState(0);
  const [error, setError] = useState('');
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const inFlight = useRef(false);
  const path = '/api/reservations/' + encodeURIComponent(id || '');

  useEffect(() => {
    let active = true;
    api<{ reservation: BookingDetails }>('GET', path).then(({ reservation }) => {
      if (!active) return;
      if (String(reservation.buyerId) !== user?.id) return setError('Only the buyer can pay for this item.');
      setBooking(reservation);
      setReceiptId(reservation.receiptId);
    }).catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [path, user?.id]);

  async function pay() {
    if (inFlight.current) return;
    inFlight.current = true;
    setError('');
    setPhase(0);
    setProcessing(true);
    const timers = [window.setTimeout(() => setPhase(1), 650), window.setTimeout(() => setPhase(2), 1550)];
    try {
      await new Promise(resolve => window.setTimeout(resolve, 2400));
      const result = await api<{ receiptId: string }>('POST', path + '/pay', { method });
      setReceiptId(result.receiptId);
      refresh();
      void Promise.all([refreshListings(), refreshTransactions()]).catch(() => {});
    } catch (err) { setError(errorMessage(err)); }
    finally {
      timers.forEach(timer => window.clearTimeout(timer));
      inFlight.current = false;
      setProcessing(false);
    }
  }

  const ready = booking?.status === 'reserved' && booking.pinVerified;
  return <main className="mx-auto max-w-5xl px-5 pb-20 pt-10 md:px-8">
    <h1 className="font-display text-4xl">Payment</h1>
    {error && <p role="alert" className="mt-4 text-orange">{error}</p>}
    {!booking && !error && <p role="status" className="mt-4 text-muted">Loading your booking…</p>}
    {booking && <div className="mt-7 grid items-start gap-6 lg:grid-cols-[1fr_320px]">
      <section className="min-h-60 rounded-2xl border border-line bg-paper p-6">
        <AnimatePresence mode="wait" initial={false}>
          {receiptId ? <motion.div key="paid" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <Check size={28} className="text-forest" aria-hidden="true" />
            <p role="status" className="mt-3 font-display text-3xl">Payment complete</p>
            <Link to={'/receipt/' + receiptId} className="mt-4 inline-flex rounded-full bg-forest px-5 py-2.5 font-semibold text-cream">View receipt</Link>
          </motion.div> : processing ? <motion.div key="processing" initial={{ opacity: 0, y: reducedMotion ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <p role="status" className="font-display text-2xl">Processing payment</p>
            <ol className="mt-4 space-y-2 text-sm">
              {STEPS.map((step, index) => <li key={step} className={index === phase ? 'font-semibold text-forest' : 'text-muted'} aria-current={index === phase ? 'step' : undefined}>{step}</li>)}
            </ol>
            <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-mintchip" aria-hidden="true">
              <motion.div className="h-full bg-forest" initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: reducedMotion ? 0 : 2.4, ease: 'easeInOut' }} />
            </div>
          </motion.div> : ready ? <motion.div key="methods" exit={{ opacity: 0, scale: reducedMotion ? 1 : 0.98 }} transition={{ duration: 0.14 }}>
            <fieldset>
              <legend className="text-sm font-semibold">Choose a payment method</legend>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {METHODS.map(({ id, label, icon: Icon }) => <label key={id} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${method === id ? 'border-forest bg-mintchip' : 'border-line bg-cream'}`}>
                  <input type="radio" name="method" value={id} checked={method === id} onChange={() => setMethod(id)} className="accent-forest" />
                  <Icon size={17} aria-hidden="true" /> {label}
                </label>)}
              </div>
            </fieldset>
            <motion.button type="button" onClick={pay} whileTap={reducedMotion ? undefined : { scale: 0.97 }} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest px-5 py-3 font-semibold text-cream hover:bg-forest-deep">
              <Lock size={15} aria-hidden="true" /> Pay {inr(booking.total)}
            </motion.button>
          </motion.div> : <p key="unavailable" className="text-sm text-muted">{booking.status === 'reserved' ? 'The seller must verify your meetup PIN before payment.' : 'This booking is no longer active.'}</p>}
        </AnimatePresence>
      </section>
      <aside className="rounded-2xl border border-line bg-paper p-6">
        <Link to={'/item/' + booking.productId} className="font-semibold text-forest hover:underline">{booking.title}</Link>
        <p className="mt-1 text-sm text-muted">{booking.quantity} {booking.quantity === 1 ? 'item' : 'items'}</p>
        <div className="mt-4 flex justify-between border-t border-line pt-4 font-semibold">
          <span>{receiptId ? 'Total paid' : 'Total payable'}</span><span>{inr(booking.total)}</span>
        </div>
      </aside>
    </div>}
  </main>;
}
