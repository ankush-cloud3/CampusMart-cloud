import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { ChevronDown, Eye, EyeOff, Mail, Lock, ShoppingCart, User as UserIcon } from 'lucide-react';
import { useStore } from '../lib/store';
import { api, errorMessage } from '../lib/api';
import { PasswordRecovery } from './PasswordRecovery';
import { LogoWordmark } from '../components/Logo';

type Mode = 'signin' | 'signup';

const field = 'mt-1.5 flex items-center gap-3 rounded-lg border border-line bg-paper px-3.5 focus-within:border-forest focus-within:ring-2 focus-within:ring-forest/20';
const inputCls = 'w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-muted/70';

export function Login() {
  const { user, booting, login, verify } = useStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.get('mode') === 'signup' ? 'signup' : 'signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [notice, setNotice] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [code, setCode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (booting) return null;
  if (user) return <Navigate to="/" replace />;

  const requestCode = async () => {
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@bmsce\.ac\.in$/.test(address)) return setError('Use your @bmsce.ac.in student email.');
    if (mode === 'signup' && password !== confirm) return setError('The passwords do not match.');
    setError('');
    setBusy(true);
    try {
      if (mode === 'signin') {
        const result = await login(address, password);
        if (!result.ok) return setError(result.error || 'Could not sign in.');
        navigate('/');
        return;
      }
      const result = await api<{ challengeId: string }>('POST', '/api/auth/signup', { name, email: address, password });
      setChallengeId(result.challengeId);
      setCode('');
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!challengeId) return requestCode();
    setBusy(true);
    setError('');
    const result = await verify(challengeId, code);
    setBusy(false);
    if (!result.ok) return setError(result.error || 'Could not verify the code.');
    navigate('/');
  };

  return (
    <div className="login-original flex min-h-screen flex-col bg-paper">
      <header className="border-b border-line bg-paper">
        <div className="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-5 md:px-8">
          <nav className="flex items-center gap-6 text-sm font-medium">
            <span>Shop</span>
            <span className="inline-flex items-center gap-1">About <ChevronDown size={14} /></span>
          </nav>
          <Link to="/" aria-label="Back to home" className="justify-self-center"><LogoWordmark className="h-9 w-auto" /></Link>
          <div className="flex items-center justify-end gap-5 text-sm font-medium">
            <span className="hidden items-center gap-1 sm:inline-flex">Account <ChevronDown size={14} /></span>
            <ShoppingCart size={18} />
          </div>
        </div>
      </header>

      <main className="relative flex flex-1 items-center overflow-hidden">
        <img src="/images/login-hero.jpg" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/images/campus-building.jpg'; }} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/45 via-black/15 to-transparent" />

        <div className="relative mx-auto grid w-full max-w-7xl items-center gap-10 px-5 py-12 md:px-8 lg:grid-cols-[1fr_400px] lg:gap-24">
          <div className="hidden text-white lg:block">
            <h1 className="font-display text-7xl font-semibold leading-[1.02] tracking-tight">Buy. Sell.<br />Exchange.</h1>
            <p className="mt-6 text-lg">Your campus marketplace</p>
            <svg width="150" height="12" viewBox="0 0 150 12" className="mt-1" aria-hidden><path d="M2 8 C 30 1, 80 1, 148 7" fill="none" stroke="#E07A2F" strokeWidth="2.5" strokeLinecap="round" /></svg>
          </div>

          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="w-full rounded-2xl bg-paper p-7 shadow-2xl sm:p-8 lg:max-w-none">
            {recovering ? <PasswordRecovery initialEmail={email} close={(address, completed) => {
              setEmail(address);
              setPassword('');
              setRecovering(false);
              setNotice(completed ? 'Password updated. Sign in with your new password.' : '');
            }} /> : <>
            {notice && <p role="status" className="mb-3 text-sm text-forest">{notice}</p>}
            <h2 className="font-display text-3xl font-semibold">{mode === 'signin' ? 'Welcome Back!' : 'Create account'}</h2>
            <p className="mt-1 text-sm">{mode === 'signin' ? 'Sign in to continue to CampusMart' : 'Join with your college email'}</p>

            <form onSubmit={submit} className="mt-5 space-y-3.5">
              {challengeId ? <>
                <p className="text-sm">Enter the six-digit code sent to {email}. It expires in 10 minutes.</p>
                <span className={field}><Mail size={16} /><input aria-label="Email verification code" autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value)} className={inputCls} /></span>
                <button type="button" disabled={busy} className="text-sm text-forest underline" onClick={requestCode}>Send a new code</button>
              </> : <>
              {mode === 'signup' && (
                <span className={field}><UserIcon size={16} className="text-muted" /><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className={inputCls} /></span>
              )}
              <div>
                <span className={field}><Mail size={16} className="text-muted" /><input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="yourname@bmsce.ac.in" type="email" required autoComplete="email" className={inputCls} /></span>
                <p className="mt-1.5 px-1 text-xs text-muted">Use your BMSCE student email ending in @bmsce.ac.in.</p>
              </div>
              <span className={field}>
                <Lock size={16} className="text-muted" />
                <input type={showPass ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className={inputCls} />
                <button type="button" onClick={() => setShowPass((v) => !v)} className="text-muted hover:text-ink" aria-label={showPass ? 'Hide password' : 'Show password'}>
                  {showPass ? <Eye size={16} /> : <EyeOff size={16} />}
                </button>
              </span>
              {mode === 'signin' && <button type="button" disabled={busy} onClick={() => {
                setError(''); setNotice(''); setRecovering(true);
              }} className="text-sm font-medium text-orange underline underline-offset-4">Forgot password?</button>}
              {mode === 'signup' && (
                <span className={field}><Lock size={16} className="text-muted" /><input type={showPass ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm password" className={inputCls} /></span>
              )}


              </>}
              {error && <p className="text-sm font-medium text-orange">{error}</p>}

              <button type="submit" disabled={busy} className="w-full rounded-lg bg-forest-deep py-3 text-sm font-semibold text-cream transition-colors hover:bg-forest disabled:opacity-60">
                {busy ? 'Please wait…' : challengeId ? 'Verify and sign in' : mode === 'signin' ? 'Sign In' : 'Create account'}
              </button>
            </form>

            <p className="mt-5 text-center text-xs">
              {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
              <button type="button" disabled={busy} onClick={() => { setChallengeId(''); setCode(''); setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); }} className="font-medium text-orange underline underline-offset-4">
                {mode === 'signin' ? 'Sign Up' : 'Sign In'}
              </button>
            </p>
            </>}
          </motion.div>
        </div>
      </main>
    </div>
  );
}
