import { FormEvent, useState } from 'react';
import { api, errorMessage } from '../lib/api';

interface Props {
  initialEmail: string;
  close: (email: string, completed: boolean) => void;
}

export function PasswordRecovery({ initialEmail, close }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const field = 'mt-1 block w-full rounded-lg border border-line bg-paper px-3.5 py-2.5 text-sm outline-none focus:border-forest focus:ring-2 focus:ring-forest/20';

  async function requestCode() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ message: string }>('POST', '/api/auth/forgot-password', { email });
      setNotice(result.message + ' Codes expire in 10 minutes. Allow one minute between requests.');
      setSent(true);
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!sent) return requestCode();
    if (password !== confirm) return setError('The passwords do not match.');
    setBusy(true);
    setError('');
    try {
      await api('POST', '/api/auth/reset-password', { email, code, password });
      close(email, true);
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return <>
    <h2 className="font-display text-3xl font-semibold">Reset password</h2>
    <form onSubmit={submit} className="mt-5 space-y-3.5">
      <label className="block text-sm">BMSCE email
        <input className={field} type="email" autoComplete="email" required readOnly={sent}
          placeholder="yourname@bmsce.ac.in" value={email} onChange={e => setEmail(e.target.value)} />
      </label>
      {sent && <>
        <p role="status" className="text-sm text-muted">{notice}</p>
        <label className="block text-sm">Recovery code
          <input className={field} required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value)} />
        </label>
        <label className="block text-sm">New password
          <input className={field} type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        <label className="block text-sm">Confirm new password
          <input className={field} type="password" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} />
        </label>
        <button type="button" disabled={busy} onClick={requestCode} className="text-sm text-forest underline">Send a new code</button>
      </>}
      {error && <p role="alert" className="text-sm text-orange">{error}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-forest-deep py-3 text-sm font-semibold text-cream hover:bg-forest disabled:opacity-60">
        {busy ? 'Please wait…' : sent ? 'Save new password' : 'Email recovery code'}
      </button>
    </form>
    <button disabled={busy} onClick={() => close(email, false)} className="mt-5 text-sm font-medium text-orange underline">Back to sign in</button>
  </>;
}
