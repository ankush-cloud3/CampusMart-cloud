import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, BellRing } from 'lucide-react';
import { useChat, type AvailabilityAlert } from '../lib/chat';
import { useStore } from '../lib/store';
import { api, errorMessage } from '../lib/api';

export function AvailabilityWatch({ productId }: { productId: string | number }) {
  const { alerts, refresh } = useChat();
  const { refreshListings } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const watching = alerts.some(alert => alert.productId === Number(productId) && alert.status === 'watching');

  async function toggle() {
    setError('');
    setBusy(true);
    try {
      await api(watching ? 'DELETE' : 'POST', '/api/availability/' + productId + '/watch');
      refresh();
    } catch (err) {
      setError(errorMessage(err));
      void refreshListings().catch(() => {});
    } finally { setBusy(false); }
  }

  return <div>
    <button type="button" aria-pressed={watching} title={watching ? 'Stop watching this item' : undefined} disabled={busy} onClick={toggle}
      className="inline-flex items-center gap-2 rounded-full border border-forest px-4 py-2.5 text-sm font-semibold text-forest hover:bg-mintchip disabled:opacity-60">
      {watching ? <BellRing size={16} aria-hidden="true" /> : <Bell size={16} aria-hidden="true" />}
      {watching ? 'Watching availability' : 'Notify me if available'}
    </button>
    {error && <p role="alert" className="mt-1 text-xs text-orange">{error}</p>}
  </div>;
}

export function AvailabilityBell({ className }: { className: string }) {
  const { alerts, alertsError, refresh } = useChat();
  const { refreshListings } = useStore();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const count = alerts.filter(alert => alert.status === 'unread').length;

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',escape);
    return () => {
      document.removeEventListener('pointerdown',dismiss);
      document.removeEventListener('keydown',escape);
    };
  }, [open]);

  function openItem(alert: AvailabilityAlert) {
    setOpen(false);
    if (alert.status === 'unread') {
      void api('POST','/api/availability/' + alert.productId + '/read').then(refresh).catch(err => setError(errorMessage(err)));
    }
    void refreshListings().catch(() => {});
  }

  return <div ref={root}>
    <button type="button" className={className} aria-expanded={open} aria-controls="availability-alerts" aria-label={'Availability alerts, ' + count + ' unread'} title="Availability alerts"
      onClick={() => setOpen(value => !value)}>
      <Bell size={18} aria-hidden="true" />
      {count > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-orange px-1.5 text-xs font-bold text-cream">{count}</span>}
    </button>
    {open && <section id="availability-alerts" aria-label="Availability alerts" className="absolute right-3 top-full z-50 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-paper p-4 shadow-xl md:right-8">
      <h2 className="font-display text-xl">Availability alerts</h2>
      {(alertsError || error) && <p className="mt-2 text-sm text-orange" role="alert">{alertsError || error}</p>}
      {!alerts.length && <p className="mt-2 text-sm text-muted">Watch a booked item to get an alert when a unit opens up.</p>}
      {alerts.length > 0 && <ul className="mt-2 max-h-72 divide-y divide-line overflow-y-auto">
        {alerts.map(alert => <li key={alert.productId}>
          <Link to={'/item/' + alert.productId} onClick={() => openItem(alert)} className="block rounded-lg px-2 py-2.5 text-sm hover:bg-cream">
            <span className="block font-semibold">{alert.title}</span>
            <span className={alert.status === 'unread' ? 'font-semibold text-forest' : 'text-muted'}>{alert.status === 'watching' ? 'Watching availability' : 'Available again'}</span>
          </Link>
        </li>)}
      </ul>}
    </section>}
  </div>;
}
