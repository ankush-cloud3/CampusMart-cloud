import { Link, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import type { Transaction } from '../types';
import { inr } from '../lib/format';
import { TAX_RATE } from '../lib/pricing';
import { LogoIcon, LogoWordmark } from '../components/Logo';

const METHOD = { upi: 'UPI', card: 'Card', netbanking: 'Net banking' } as const;

export function Receipt() {
  const { txnId } = useParams();
  const [txn, setTxn] = useState<Transaction | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api<{ transaction: Transaction }>('GET', '/api/transactions/' + encodeURIComponent(txnId || '')).then(data => {
      if (active) setTxn(data.transaction);
    }).catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [txnId]);

  if (!txn || txn.txnId !== txnId) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-32 text-center">
        <p className="font-display text-3xl">{error || 'Loading receipt…'}</p>
        <Link to="/profile?tab=payments" className="mt-6 inline-block font-semibold text-forest underline">Back to payment history</Link>
      </div>
    );
  }

  const p = txn.pricing;
  const date = new Date(txn.placedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  return (
    <div className="mx-auto max-w-2xl px-5 pb-20 pt-10">
      <div className="rounded-2xl border border-line bg-paper p-8 md:p-10">
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2">
            <LogoIcon className="h-9 w-auto" />
            <LogoWordmark className="h-6 w-auto" />
          </div>
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.25em] text-muted">Receipt</p>
          <p className="mt-2 font-display text-5xl">{inr(p.total)}</p>
          <span className="mt-3 rounded-md bg-mintchip px-3 py-1 text-xs font-semibold text-forest">Paid</span>
        </div>

        <dl className="mt-10 grid gap-x-8 gap-y-4 border-y border-line py-6 text-sm sm:grid-cols-2">
          <Field k="Transaction ID" v={txn.txnId} mono />
          <Field k="Date" v={date} />
          <Field k="Payment method" v={METHOD[txn.method]} />
          <Field k="Items" v={String(txn.items.reduce((n, i) => n + i.quantity, 0))} />
        </dl>

        <div className="mt-6 space-y-3 text-sm">
          {txn.items.map((i) => (
            <div key={i.purchaseId} className="flex justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{i.title}{i.quantity > 1 ? ` × ${i.quantity}` : ''}</p>
                <p className="text-xs text-muted">Pickup: {i.pickupSpot} · {i.collected ? 'Collected' : 'Not yet collected'}</p>
              </div>
              <span className="shrink-0">{inr(i.price * i.quantity)}</span>
            </div>
          ))}
        </div>

        <div className="mt-6 space-y-2.5 border-t border-line pt-6 text-sm">
          <div className="flex justify-between"><span className="text-muted">Items subtotal</span><span>{inr(p.subtotal)}</span></div>
          {!txn.simulatedMeetup && <div className="flex justify-between"><span className="text-muted">Campus service fee</span><span>{inr(p.serviceFee)}</span></div>}
          {!txn.simulatedMeetup && <div className="flex justify-between"><span className="text-muted">Tax ({Math.round(TAX_RATE * 100)}% on service fee)</span><span>{inr(p.tax)}</span></div>}
          {p.discount > 0 && <div className="flex justify-between"><span className="text-muted">Offer {p.coupon}</span><span className="text-orange">− {inr(p.discount)}</span></div>}
          <div className="flex justify-between border-t border-line pt-3 font-semibold"><span>Total paid</span><span>{inr(p.total)}</span></div>
        </div>

        <div className="mt-8 flex justify-between gap-3">
          <Link to="/profile?tab=payments" className="rounded-full border border-ink/20 px-5 py-2.5 text-sm font-semibold hover:bg-cream">Payment history</Link>
          <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-cream hover:bg-forest-deep">
            <Printer size={15} /> Print
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted">{k}</dt>
      <dd className={`mt-0.5 font-medium ${mono ? 'font-mono' : ''}`}>{v}</dd>
    </div>
  );
}
