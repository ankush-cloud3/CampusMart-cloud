import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { BadgeCheck, Check, Heart, MapPin, PackageCheck, Pencil, Receipt, ReceiptText, Tag, Trash2, UserRound } from 'lucide-react';
import { useStore } from '../lib/store';
import { TradeDetailsButton } from '../components/TradeDetails';
import { TradeProgress } from '../components/TradeProgress';
import { formatMeetup } from '../components/Meetup';
import type { BookingDetails } from '../components/Booking';
import { useChat } from '../lib/chat';
import { api, errorMessage } from '../lib/api';
import { inr, initials } from '../lib/format';
import { imageFor } from '../lib/images';
import { colleges } from '../data/colleges';
import { Listing } from '../types';

type Tab = 'details' | 'orders' | 'payments' | 'listings' | 'saved';

const TABS: { id: Tab; label: string; Icon: typeof UserRound }[] = [
  { id: 'details', label: 'Personal details', Icon: UserRound },
  { id: 'orders', label: 'Orders', Icon: ReceiptText },
  { id: 'payments', label: 'Payment history', Icon: Receipt },
  { id: 'listings', label: 'My listings', Icon: Tag },
  { id: 'saved', label: 'Saved items', Icon: Heart }
];

const input = 'mt-2 w-full rounded-xl border border-line bg-paper px-4 py-3 text-[15px] outline-none focus:border-forest focus:ring-2 focus:ring-forest/20';

export function Profile() {
  const { user, transactions, listings, saved } = useStore();
  const [params, setParams] = useSearchParams();
  if (!user) return null;

  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'details') as Tab;
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });
  const myListings = listings.filter((l) => l.seller.id === user.id);
  const spent = transactions.reduce((sum, t) => sum + t.pricing.total, 0);
  const boughtCount = transactions.reduce((sum, t) => sum + t.items.reduce((n, i) => n + i.quantity, 0), 0);

  return (
    <div className="mx-auto max-w-7xl px-5 md:px-8 pt-10 pb-24">
      <div className="rounded-2xl bg-forest-deep p-7 md:p-9 text-cream">
        <div className="flex flex-col md:flex-row md:items-center gap-6">
          <div className="grid h-16 w-16 place-items-center rounded-full bg-cream text-forest font-display text-2xl font-semibold">{initials(user.name)}</div>
          <div className="flex-1">
            <p className="flex items-center gap-2 font-display text-3xl">{user.name} <BadgeCheck size={20} className="text-forest" /></p>
            <p className="mt-1 text-sm text-cream/70">{user.collegeName} · {user.email}</p>
          </div>
          <div className="grid grid-cols-4 gap-3 text-center">
            <Stat n={boughtCount} label="Bought" />
            <Stat n={myListings.length} label="Listed" />
            <Stat n={saved.length} label="Saved" />
            <Stat n={inr(spent)} label="Spent" small />
          </div>
        </div>
      </div>

      <div className="mt-8 grid lg:grid-cols-[260px_1fr] gap-8">
        <aside>
          <nav className="no-scrollbar flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible rounded-2xl border border-line bg-paper p-2.5">
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex shrink-0 items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-medium transition-colors ${tab === id ? 'bg-tan text-ink' : 'text-ink/70 hover:bg-cream hover:text-ink'}`}
              >
                <Icon size={17} /> {label}
              </button>
            ))}
          </nav>
        </aside>

        <div className="min-w-0">
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
              {tab === 'details' && <DetailsTab />}
              {tab === 'orders' && <OrdersTab />}
              {tab === 'payments' && <PaymentsTab />}
              {tab === 'listings' && <ListingsTab />}
              {tab === 'saved' && <SavedTab />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function Stat({ n, label, small }: { n: number | string; label: string; small?: boolean }) {
  return (
    <div className="rounded-2xl bg-paper/10 px-4 py-3">
      <p className={small ? 'text-base font-semibold' : 'font-display text-2xl'}>{n}</p>
      <p className="text-[11px] uppercase tracking-wider text-cream/60">{label}</p>
    </div>
  );
}

function Card({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-paper p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl">{title}</h2>
        {aside}
      </div>
      <div className="mt-6">{children}</div>
    </div>
  );
}

// Personal details are read-only until the user re-enters their password to confirm each change.
function DetailsTab() {
  const { user, updateDetails } = useStore();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user!.name);
  const [branch, setBranch] = useState(user!.branch);
  const [hostel, setHostel] = useState(user!.hostel);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const college = colleges.find((c) => c.id === user!.collegeId);

  const startEdit = () => {
    setName(user!.name);
    setBranch(user!.branch);
    setHostel(user!.hostel);
    setPassword('');
    setError('');
    setSaved(false);
    setEditing(true);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Enter your full name.');
    setBusy(true);
    const res = await updateDetails({ name, branch, hostel }, password);
    setBusy(false);
    if (!res.ok) return setError(res.error ?? 'Could not save.');
    setEditing(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const Row = ({ k, v, locked }: { k: string; v: string; locked?: boolean }) => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 py-4 border-b border-line last:border-0">
      <p className="text-sm text-muted">{k}</p>
      <p className="flex items-center gap-2 text-sm font-medium">{v || '-'} {locked && <span className="text-xs text-muted">(locked)</span>}</p>
    </div>
  );

  return (
    <Card
      title="Personal details"
      aside={
        !editing && (
          <button onClick={startEdit} className="inline-flex items-center gap-2 rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold hover:bg-cream">
            <Pencil size={14} /> Edit details
          </button>
        )
      }
    >
      {!editing ? (
        <>
          <Row k="Full name" v={user!.name} />
          <Row k="Branch or course" v={user!.branch} />
          <Row k="Hostel or area" v={user!.hostel} />
          <Row k="College" v={college?.name ?? user!.collegeName} locked />
          <Row k="College email" v={user!.email} locked />
          <p className="mt-4 text-xs text-muted">
            {user!.detailsUpdatedAt ? `Last changed ${new Date(user!.detailsUpdatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.` : 'Details have not been changed yet.'}
          </p>
          <AnimatePresence>
            {saved && (
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-4 flex items-center gap-1.5 text-sm font-medium text-forest">
                <Check size={15} /> Details updated
              </motion.p>
            )}
          </AnimatePresence>
        </>
      ) : (
        <form onSubmit={save} className="space-y-5">
          <div className="grid md:grid-cols-2 gap-5">
            <label className="block text-sm font-medium">Full name<input className={input} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="block text-sm font-medium">Branch or course<input className={input} value={branch} onChange={(e) => setBranch(e.target.value)} /></label>
            <label className="block text-sm font-medium md:col-span-2">Hostel or area<input className={input} value={hostel} onChange={(e) => setHostel(e.target.value)} /></label>
          </div>
          <div className="rounded-2xl bg-cream p-5">
            <label className="block text-sm font-medium">Confirm with your password
              <input type="password" className={input} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Current password" />
            </label>
            <p className="mt-2 text-xs text-muted">Changes are saved only after your password is confirmed.</p>
          </div>
          {error && <p className="text-sm font-medium text-terracotta">{error}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={busy} className="rounded-full bg-forest px-6 py-3 font-semibold text-cream hover:bg-forest-deep transition-colors disabled:opacity-60">{busy ? 'Saving…' : 'Save changes'}</button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-full border border-ink/20 px-6 py-3 font-semibold hover:bg-cream">Cancel</button>
          </div>
        </form>
      )}
    </Card>
  );
}

function OrdersTab() {
  const { user, transactions, markCollected } = useStore();
  const { revision } = useChat();
  const [view, setView] = useState<'buying' | 'selling'>('buying');
  const [bookings, setBookings] = useState<BookingDetails[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api<{ reservations: BookingDetails[] }>('GET', '/api/reservations').then(result => {
      if (active) { setBookings(result.reservations); setError(''); }
    }).catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [revision]);

  const trades = bookings?.filter(booking => String(view === 'buying' ? booking.buyerId : booking.sellerId) === user?.id);
  const items = view === 'buying' ? transactions.filter(t => !t.simulatedMeetup).flatMap(t => t.items.map(i => ({ ...i, txnId: t.txnId }))) : [];

  const switcher = <div className="flex gap-1 rounded-full bg-cream p-1" role="group" aria-label="Order view">
    {(['buying','selling'] as const).map(side => <button key={side} type="button" aria-pressed={view === side} onClick={() => setView(side)}
      className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize ${view === side ? 'bg-forest text-cream' : 'text-muted hover:text-forest'}`}>{side}</button>)}
  </div>;

  return <Card title="Orders" aside={switcher}>
    {error && <p className="mb-3 text-sm text-orange" role="alert">{error}</p>}
    {!trades && !error && <p className="text-sm text-muted" role="status">Loading orders…</p>}
    {trades?.length === 0 && !items.length && <Empty
      text={view === 'buying' ? 'Items you book will appear here.' : 'Bookings on your listings will appear here.'}
      cta={view === 'buying' ? 'Browse listings' : 'List an item'} to={view === 'buying' ? '/browse' : '/sell'} />}
    {!!trades?.length && <div className="space-y-3">
      {trades.map(booking => <article key={booking.id} className="flex gap-3 rounded-2xl bg-cream p-4">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-paper">{booking.image && <img src={booking.image} alt="" className="h-full w-full object-cover" />}</div>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <Link to={'/item/' + booking.productId} className="font-semibold hover:underline">{booking.title}</Link>
            <p className="text-xs text-muted">{booking.quantity} × {inr(booking.total / booking.quantity)} · {view === 'buying' ? booking.sellerName : booking.buyerName}</p>
          </div>
          <TradeProgress booking={booking} />
          {booking.meetup && <p className="text-xs text-muted">{formatMeetup(booking.meetup)}</p>}
          {booking.status === 'reserved' && view === 'selling' && booking.pinVerified && <p className="text-xs font-medium text-forest">Awaiting buyer payment</p>}
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-forest">
            {booking.receiptId && <Link to={'/receipt/' + booking.receiptId} className="underline">View receipt</Link>}
            <TradeDetailsButton booking={booking} />
            {booking.conversationId && <Link to={'/messages/' + booking.conversationId} className="underline">Open chat</Link>}
          </div>
        </div>
      </article>)}
    </div>}
    {items.length > 0 && <div className={trades?.length ? 'mt-4' : undefined}>
        <div className="space-y-3">
          {items.map((i) => (
            <div key={i.purchaseId} className="flex flex-col gap-3 rounded-2xl bg-cream p-4 sm:flex-row sm:items-center">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-paper">{i.image && <img src={i.image} alt="" className="h-full w-full object-cover" />}</div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug line-clamp-1">{i.title}{i.quantity > 1 ? ` × ${i.quantity}` : ''}</p>
                <p className="text-xs text-muted">{inr(i.price * i.quantity)} · {i.txnId} · <span className="inline-flex items-center gap-1"><MapPin size={11} /> {i.pickupSpot}</span></p>
              </div>
              {i.collected ? (
                <span className="flex items-center gap-1.5 text-xs font-semibold text-forest"><PackageCheck size={14} /> Collected</span>
              ) : (
                <button onClick={() => markCollected(i.purchaseId)} className="rounded-full bg-ink px-4 py-2 text-xs font-semibold text-cream hover:bg-forest transition-colors">I've collected it</button>
              )}
            </div>
          ))}
        </div>
    </div>}
  </Card>;
}

function PaymentsTab() {
  const { transactions } = useStore();
  const METHOD = { upi: 'UPI', card: 'Card', netbanking: 'Net banking' } as const;
  return (
    <Card title="Payment history">
      {transactions.length === 0 ? (
        <Empty text="Your payments appear here, with the transaction ID for each one." cta="Browse listings" to="/browse" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                <th className="py-3 font-medium">Transaction ID</th>
                <th className="py-3 font-medium">Items</th>
                <th className="py-3 font-medium">Date</th>
                <th className="py-3 font-medium">Method</th>
                <th className="py-3 text-right font-medium">Amount</th>
                <th className="py-3 text-right font-medium">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((t) => (
                <tr key={t.txnId} className="border-b border-line last:border-0">
                  <td className="py-3.5 font-mono text-xs">{t.txnId}</td>
                  <td className="max-w-[220px] truncate py-3.5 pr-3">{t.items.map((i) => i.title).join(', ')}</td>
                  <td className="py-3.5 text-muted">{new Date(t.placedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                  <td className="py-3.5 text-muted">{METHOD[t.method]}</td>
                  <td className="py-3.5 text-right font-semibold">{inr(t.pricing.total)}</td>
                  <td className="py-3.5 text-right"><Link to={`/receipt/${t.txnId}`} className="font-semibold text-forest hover:underline">View</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ListingsTab() {
  const { user, listings, setListingHidden, removeListing } = useStore();
  const [message, setMessage] = useState('');
  const mine: Listing[] = listings.filter((l) => l.seller.id === user!.id);

  const remove = async (l: Listing) => {
    if (!window.confirm(`Remove "${l.title}"?`)) return;
    const res = await removeListing(l.id);
    setMessage(!res.ok ? res.error ?? 'Could not remove the listing.' : res.hidden ? `"${l.title}" already has orders, so it was hidden instead of deleted to keep the order history correct.` : '');
  };
  const toggle = async (l: Listing) => {
    const res = await setListingHidden(l.id, l.status !== 'Hidden');
    setMessage(res.ok ? '' : res.error ?? 'Could not update the listing.');
  };

  return (
    <Card
      title="My listings"
      aside={
        <Link to="/sell" className="inline-flex items-center gap-2 rounded-full bg-terracotta px-5 py-2.5 text-sm font-semibold text-cream hover:bg-ink transition-colors">
          Sell an item
        </Link>
      }
    >
      {message && <p className="mb-4 rounded-xl bg-cream p-4 text-sm font-medium text-ink">{message}</p>}
      {mine.length === 0 ? (
        <Empty text="You haven't listed anything yet. Your listings show up here." cta="List an item" to="/sell" />
      ) : (
        <div className="space-y-3">
          {mine.map((l) => {
            const img = imageFor(l);
            return (
              <div key={l.id} className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-2xl bg-cream p-4">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-mint">{img && <img src={img} alt="" className="h-full w-full object-cover" />}</div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug line-clamp-1">{l.title}</p>
                  <p className="text-sm text-muted">{inr(l.price)} · {l.totalStock ?? l.quantity} in stock · <span className={l.status === 'Available' ? 'font-medium text-forest' : 'font-medium text-terracotta'}>{l.status === 'Available' ? 'Live' : l.status === 'Sold' ? 'Sold out' : l.status === 'Reserved' ? 'Booked' : l.status}</span></p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/sell/${l.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-paper px-4 py-2 text-sm font-semibold hover:bg-ink hover:text-cream transition-colors">
                    <Pencil size={13} /> Edit
                  </Link>
                  <button onClick={() => toggle(l)} className="rounded-full bg-paper px-4 py-2 text-sm font-semibold hover:bg-ink hover:text-cream transition-colors">
                    {l.status === 'Hidden' ? 'Show' : 'Hide'}
                  </button>
                  <button onClick={() => remove(l)} className="grid h-9 w-9 place-items-center rounded-full bg-paper text-terracotta hover:bg-terracotta hover:text-cream transition-colors" aria-label="Remove listing">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// Compact rows, the same pattern as the listings list.
function SavedTab() {
  const { listings, saved, toggleSave } = useStore();
  const items = listings.filter((l) => saved.includes(l.id));
  return (
    <Card title="Saved items">
      {items.length === 0 ? (
        <Empty text="Tap the heart on anything you like and it will be saved here." cta="Browse listings" to="/browse" />
      ) : (
        <div className="space-y-3">
          {items.map((l) => {
            const img = imageFor(l);
            return (
              <div key={l.id} className="flex items-center gap-4 rounded-2xl bg-cream p-4">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-mint">{img && <img src={img} alt="" className="h-full w-full object-cover" />}</div>
                <Link to={`/item/${l.id}`} className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug line-clamp-1">{l.title}</p>
                  <p className="text-sm font-medium text-forest">{inr(l.price)}</p>
                </Link>
                <button onClick={() => toggleSave(l.id)} className="grid h-9 w-9 place-items-center rounded-full bg-paper text-terracotta hover:bg-terracotta hover:text-cream transition-colors" aria-label="Remove from saved">
                  <Heart size={14} fill="currentColor" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function Empty({ text, cta, to }: { text: string; cta: string; to: string }) {
  return (
    <div className="rounded-2xl bg-mint p-10 text-center">
      <p className="text-muted">{text}</p>
      <Link to={to} className="mt-5 inline-block rounded-full bg-forest px-6 py-3 font-semibold text-cream hover:bg-forest-deep transition-colors">{cta}</Link>
    </div>
  );
}
