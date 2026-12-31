import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, CheckCheck, Package, Send } from 'lucide-react';
import { useChat, type Conversation } from '../lib/chat';
import { useStore } from '../lib/store';
import { api, errorMessage } from '../lib/api';
import { Booking } from '../components/Booking';
import { inr, initials } from '../lib/format';

interface Message {
  id: number;
  senderId: number;
  text: string;
  sentAt: string;
  readAt: string | null;
  offerPrice: number | null;
  offerQuantity: number | null;
  offerStatus: 'open' | 'accepted' | 'closed' | 'booked';
}

export function Messages() {
  const { id } = useParams();
  const { conversations, error, refresh } = useChat();
  const [query, setQuery] = useState('');
  const selected = conversations.find(c => String(c.id) === id);
  useEffect(() => { refresh(); }, [id, refresh]);
  const matches = conversations.filter(c => (c.peer + ' ' + c.title).toLowerCase().includes(query.toLowerCase()));
  return <section className="mx-auto max-w-6xl px-4 py-8 md:px-8">
    <div className="grid min-h-[65vh] overflow-hidden rounded-2xl border border-line bg-paper md:grid-cols-[290px_1fr]">
      <aside className={`border-line p-4 md:block md:border-r ${id ? 'hidden' : ''}`}>
        <h1 className="font-display text-3xl">Messages</h1>
        <input aria-label="Search conversations" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search conversations" className="my-4 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm" />
        {matches.map(c => <Link key={c.id} to={'/messages/' + c.id} className={`mb-1 flex gap-3 rounded-xl p-3 hover:bg-cream ${String(c.id) === id ? 'bg-mintchip' : ''}`}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-tan font-semibold">{initials(c.peer)}</span>
          <span className="min-w-0 flex-1"><strong className="block truncate">{c.peer}</strong><span className="block truncate text-xs text-muted">{c.title}</span><span className="block truncate text-sm">{c.preview}</span></span>
          {c.unread > 0 && <span aria-label={c.unread + ' unread'} className="h-fit rounded-full bg-forest px-2 text-xs text-cream">{c.unread}</span>}
        </Link>)}
        {!matches.length && <p className="text-sm text-muted">{query ? 'No matching conversations.' : 'Start a conversation from a listing.'}</p>}
      </aside>
      <div className={`min-w-0 p-4 sm:p-6 ${id ? '' : 'hidden md:block'}`}>
        {error && <p role="alert" className="text-orange">{error}</p>}
        {id ? <>
          <Link to="/messages" className="mb-3 inline-flex items-center gap-1 text-sm text-forest md:hidden"><ArrowLeft size={15} /> Messages</Link>
          {selected && <header className="mb-4 space-y-3 border-b border-line pb-3">
            <h2 className="font-display text-2xl">{selected.peer}</h2>
            {selected.productId ? <>
              <div className="flex items-center gap-3">
                {selected.image ? <img src={selected.image} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                  : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-cream text-muted"><Package size={19} aria-hidden="true" /></span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{selected.title}</p>
                  {selected.price !== null && <p className="text-sm text-forest">Listed at {inr(selected.price)}</p>}
                </div>
                <Link className="shrink-0 text-sm font-semibold text-forest" to={'/item/' + selected.productId}>View item</Link>
              </div>
              <Booking key={selected.id} productId={selected.productId} buyerId={selected.buyerId} price={selected.price} quantity={1} canBook={!selected.isSeller && Number(selected.available) > 0} />
            </> : <p className="text-sm text-muted">{selected.title}</p>}
          </header>}
          <Thread key={id} id={id} conversation={selected} />
        </> : <p className="text-sm text-muted">Select a conversation.</p>}
      </div>
    </div>
  </section>;
}

function Thread({ id, conversation }: { id: string; conversation?: Conversation }) {
  const { user } = useStore();
  const { revision, refresh } = useChat();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerPrice, setOfferPrice] = useState('');
  const [offerQuantity, setOfferQuantity] = useState('1');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const lastRead = useRef(0);
  const path = '/api/chat/conversations/' + encodeURIComponent(id);
  useEffect(() => {
    let active = true;
    api<{ messages: Message[] }>('GET', path + '/messages').then(async data => {
      if (!active) return;
      setMessages(data.messages);
      const last = data.messages[data.messages.length - 1]?.id ?? 0;
      if (!document.hidden && last > lastRead.current) {
        await api('POST', path + '/read', { through: last });
        if (active) lastRead.current = last;
      }
    }).catch(e => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [path, revision]);
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [messages.length]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy || !draft.trim()) return;
    setBusy(true); setError('');
    try {
      await api('POST', path + '/messages', { text: draft.trim() });
      setDraft(''); refresh();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }
  async function sendOffer(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('POST', path + '/offers', { unitPrice: Number(offerPrice), quantity: Number(offerQuantity) });
      setOfferOpen(false);
      setOfferPrice('');
      setOfferQuantity('1');
      refresh();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function accept(id: number) {
    setBusy(true);
    setError('');
    try {
      await api('POST', path + '/offers/' + id + '/accept');
      refresh();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return <>
    <div ref={list} role="log" aria-label="Conversation" tabIndex={0} className="no-scrollbar flex h-[44vh] flex-col gap-3 overflow-y-auto">
      {messages.map(m => <div key={m.id} className={`max-w-[82%] ${String(m.senderId) === user?.id ? 'self-end' : 'self-start'}`}>
        {m.offerPrice !== null && m.offerQuantity !== null ? <div className="rounded-xl border border-line bg-mintchip p-3 text-sm">
          <p className="font-semibold">{m.senderId === conversation?.buyerId ? 'Counteroffer proposed' : 'Price offer'} · {inr(m.offerPrice * m.offerQuantity)}</p>
          <p className="text-muted">{m.offerQuantity} × {inr(m.offerPrice)}</p>
          {m.offerStatus === 'accepted' && <p className="font-medium text-forest">Accepted</p>}
          {m.offerStatus === 'booked' && <p className="font-medium text-forest">Accepted · booked</p>}
          {m.offerStatus === 'closed' && <p className="text-muted">Offer closed</p>}
          {m.offerStatus === 'open' && String(m.senderId) !== user?.id && <button disabled={busy} onClick={() => accept(m.id)} className="mt-2 rounded-full bg-forest px-3 py-1.5 font-semibold text-cream disabled:opacity-60">{m.senderId === conversation?.buyerId ? 'Accept counteroffer' : 'Accept offer'}</button>}
        </div> : <p className={`whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-sm ${String(m.senderId) === user?.id ? 'bg-forest text-cream' : 'bg-cream'}`}>{m.text}</p>}
        <div className="mt-0.5 flex items-center gap-1.5">
          <time dateTime={m.sentAt} className="text-xs text-muted">{new Date(m.sentAt).toLocaleString([], { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' })}</time>
          {String(m.senderId) === user?.id && (
            m.readAt
              ? <span role="img" aria-label="Read" title="Read"><CheckCheck size={15} className="text-forest" aria-hidden="true" /></span>
              : <span role="img" aria-label="Sent" title="Sent"><Check size={15} className="text-muted" aria-hidden="true" /></span>
          )}
        </div>
      </div>)}
    </div>
    {error && <p role="alert" className="mt-2 text-sm text-orange">{error}</p>}
    {!!conversation?.productId && Number(conversation.available) > 0 && <button type="button" disabled={busy} onClick={() => setOfferOpen(v => !v)} className="mt-3 text-sm font-semibold text-forest underline">{offerOpen ? 'Close offer' : conversation.isSeller ? 'Send offer' : 'Propose counteroffer'}</button>}
    {offerOpen && conversation && Number(conversation.available) > 0 && <form onSubmit={sendOffer} className="mt-2 flex flex-wrap items-end gap-3 rounded-xl border border-line bg-cream p-3">
      <label className="text-xs font-medium">Price per item (₹)
        <input type="number" required min={1} max={500000} value={offerPrice} onChange={e => setOfferPrice(e.target.value)} className="mt-1 block w-32 rounded-lg border border-line bg-paper p-2 text-sm" />
      </label>
      <label className="text-xs font-medium">Quantity
        <input type="number" required min={1} max={99} value={offerQuantity} onChange={e => setOfferQuantity(e.target.value)} className="mt-1 block w-20 rounded-lg border border-line bg-paper p-2 text-sm" />
      </label>
      <button disabled={busy} className="rounded-full bg-forest px-4 py-2 text-sm font-semibold text-cream disabled:opacity-60">{conversation.isSeller ? 'Send price offer' : 'Send counteroffer'}</button>
    </form>}
    <form onSubmit={send} className="mt-4 flex gap-2 rounded-xl border border-line p-2">
      <input aria-label="Message" value={draft} disabled={busy} onChange={e => setDraft(e.target.value)} maxLength={2000} placeholder="Write a message…" className="min-w-0 flex-1 bg-transparent px-2 text-sm" />
      <button aria-label="Send message" disabled={busy || !draft.trim()} className="rounded-lg bg-forest p-2 text-cream disabled:opacity-50"><Send size={18} /></button>
    </form>
  </>;
}
