import { FormEvent, useId, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { colleges } from '../data/colleges';
import { useStore } from '../lib/store';
import { api, errorMessage } from '../lib/api';
import type { BookingDetails } from './Booking';

export interface MeetupDetails {
  id: string;
  proposedBy: number;
  scheduledAt: string;
  pickupSpot: string;
}

const campusTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short'
});
const DAY = 24 * 60 * 60000;
const campusDate = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const asInput = (ms: number) => new Date(ms + 330 * 60000).toISOString().slice(0,16);
const hours = Array.from({ length:12 }, (_,index) => String(index + 1));
const minutes = Array.from({ length:60 }, (_,index) => String(index).padStart(2,'0'));
const input = 'mt-1 w-full rounded-lg border border-line bg-paper px-2.5 py-2 text-sm focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20';
const primary = 'rounded-full bg-forest px-4 py-2 font-semibold text-cream hover:bg-forest-deep disabled:opacity-60';
const secondary = 'rounded-full border border-forest bg-paper px-4 py-2 font-semibold text-forest hover:bg-mintchip disabled:opacity-60';

function bookingDays(deadline: number) {
  const start = Date.parse(asInput(Date.now()).slice(0,10) + 'T00:00:00Z');
  const end = Date.parse(asInput(deadline - 1).slice(0,10) + 'T00:00:00Z');
  return Array.from({ length: Math.max(0, Math.floor((end - start) / DAY) + 1) }, (_,index) => {
    const day = new Date(start + index * DAY);
    return { value: day.toISOString().slice(0,10), label: campusDate.format(day) };
  });
}

export function formatMeetup(meetup: MeetupDetails) {
  return campusTime.format(new Date(meetup.scheduledAt)) + ' · ' + meetup.pickupSpot;
}

export function Meetup({ booking, changed }: { booking: BookingDetails; changed: () => void }) {
  const { user } = useStore();
  const fields = useId();
  const [editing, setEditing] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [hour, setHour] = useState('');
  const [minute, setMinute] = useState('00');
  const [period, setPeriod] = useState<'AM' | 'PM'>('AM');
  const [spot, setSpot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const proposal = booking.meetupProposal;
  const confirmed = booking.meetup;
  const spots = colleges.find(college => college.id === user?.collegeId)?.campusSpots ?? [];
  const canEdit = booking.status === 'reserved' && !booking.pinVerified;
  const ownProposal = proposal && String(proposal.proposedBy) === user?.id;
  const isUpcoming = proposal && Date.parse(proposal.scheduledAt) > Date.now();
  const endpoint = '/api/reservations/' + booking.id + '/meetup';
  const deadline = Date.parse(booking.expiresAt);

  function startEdit() {
    setEditing(true);
    setError('');
    setSpot(proposal?.pickupSpot ?? confirmed?.pickupSpot ?? booking.pickupSpot);
    const now = Date.now();
    const nearestHalfHour = (Math.floor(now / 1800000) + 1) * 1800000;
    const defaultTime = nearestHalfHour < deadline ? nearestHalfHour : (Math.floor(now / 60000) + 1) * 60000;
    const existingTime = Date.parse(proposal?.scheduledAt ?? confirmed?.scheduledAt ?? '');
    const chosen = existingTime > now && existingTime < deadline ? existingTime : defaultTime;
    const [date, time] = asInput(chosen).split('T');
    const [hours24, mins] = time.split(':');
    setSelectedDate(chosen < deadline ? date : '');
    setHour(String(Number(hours24) % 12 || 12));
    setMinute(mins);
    setPeriod(Number(hours24) < 12 ? 'AM' : 'PM');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const hour24 = Number(hour) % 12 + (period === 'PM' ? 12 : 0);
    const date = new Date(selectedDate + 'T' + String(hour24).padStart(2,'0') + ':' + minute + ':00+05:30');
    const time = date.getTime();
    if (!Number.isFinite(time) || time <= Date.now() || time >= deadline) return setError('Choose a future time before the booking expires.');
    setBusy(true);
    setError('');
    try {
      await api('POST', endpoint, { scheduledAt: date.toISOString(), pickupSpot:spot });
      setEditing(false);
      changed();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function accept(id: string) {
    setBusy(true);
    setError('');
    try {
      await api('POST', endpoint + '/accept', { proposalId:id });
      setEditing(false);
      changed();
    } catch (err) { setError(errorMessage(err)); changed(); }
    finally { setBusy(false); }
  }

  if (!canEdit && !confirmed) return null;

  return <section aria-label="Meetup" className="mt-3 rounded-lg border border-line bg-paper/70 p-3">
    {confirmed && <p className="flex items-start gap-2">
      <CalendarDays size={15} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" />
      <span><strong>Meetup confirmed</strong><br />{formatMeetup(confirmed)}</span>
    </p>}
    {canEdit && proposal && <div className={confirmed ? 'mt-2' : ''}>
      <p><strong>{ownProposal ? 'You proposed' : 'Meetup proposed'}</strong> · {formatMeetup(proposal)}</p>
      {ownProposal && isUpcoming && <p className="text-xs text-muted">Waiting for the other student to accept.</p>}
      {!isUpcoming && <p className="text-xs text-muted">That time has passed. Suggest a new time.</p>}
    </div>}
    {canEdit && !editing && <div className="mt-1.5 flex flex-wrap gap-3">
      {proposal && !ownProposal && isUpcoming && <button type="button" disabled={busy} onClick={() => accept(proposal.id)} className={primary}>Accept meetup</button>}
      <button type="button" disabled={busy} onClick={startEdit} className={proposal && !ownProposal ? secondary : primary}>{proposal || confirmed ? 'Suggest a change' : 'Plan meetup'}</button>
    </div>}
    {canEdit && editing && <form onSubmit={submit} className="mt-2 space-y-2">
      <div>
        <label htmlFor={fields + '-date'} className="text-sm font-medium">Meetup date</label>
        <select id={fields + '-date'} required value={selectedDate} onChange={event => setSelectedDate(event.target.value)} className={input}>
          <option value="" disabled>Choose a date</option>
          {bookingDays(deadline).map(day => <option key={day.value} value={day.value}>{day.label}</option>)}
        </select>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Time (IST)</legend>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label htmlFor={fields + '-hour'} className="text-xs text-muted">Hour</label>
            <select id={fields + '-hour'} required value={hour} onChange={event => setHour(event.target.value)} className={input}>
              {hours.map(value => <option key={value}>{value}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={fields + '-minute'} className="text-xs text-muted">Minute</label>
            <select id={fields + '-minute'} value={minute} onChange={event => setMinute(event.target.value)} className={input}>
              {minutes.map(value => <option key={value}>{value}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={fields + '-period'} className="text-xs text-muted">AM or PM</label>
            <select id={fields + '-period'} value={period} onChange={event => setPeriod(event.target.value === 'PM' ? 'PM' : 'AM')} className={input}>
              <option>AM</option><option>PM</option>
            </select>
          </div>
        </div>
      </fieldset>
      <div>
        <label htmlFor={fields + '-spot'} className="text-sm font-medium">Campus pickup spot</label>
        <select id={fields + '-spot'} required value={spot} onChange={e => setSpot(e.target.value)} className={input}>
          <option value="" disabled>Choose a pickup spot</option>
          {spots.map(place => <option key={place}>{place}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} className={primary}>Send meetup proposal</button>
        <button type="button" disabled={busy} onClick={() => setEditing(false)} className={secondary}>Cancel</button>
      </div>
    </form>}
    {error && <p role="alert" className="mt-2 text-xs text-orange">{error}</p>}
  </section>;
}
