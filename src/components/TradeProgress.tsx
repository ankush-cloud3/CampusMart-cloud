import { Check } from 'lucide-react';
import type { BookingDetails } from './Booking';

const labels = ['Booked', 'PIN verified', 'Paid'];

export function TradeProgress({ booking }: { booking: Pick<BookingDetails,'status' | 'pinVerified'> }) {
  if (booking.status === 'expired' || booking.status === 'cancelled') {
    return <span className="inline-block rounded-full bg-cream px-3 py-1 text-xs font-semibold text-muted">
      {booking.status === 'expired' ? 'Booking expired' : 'Booking cancelled'}
    </span>;
  }

  const step = booking.status === 'completed' ? 2 : booking.pinVerified ? 1 : 0;
  return <ol className="flex flex-wrap items-center gap-2 text-xs" aria-label="Trade progress">
    {labels.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined}
      className="inline-flex items-center gap-2">
      {index > 0 && <span className="h-px w-3 bg-line" aria-hidden="true" />}
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 ${step === index ? 'bg-forest text-cream' : index < step ? 'text-forest' : 'text-muted'}`}>
        {index <= step ? <Check size={12} aria-hidden="true" /> : <span className="h-2 w-2 rounded-full border border-current" aria-hidden="true" />}
        {label}
      </span>
    </li>)}
  </ol>;
}
