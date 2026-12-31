import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { MessageCircle, LogOut, User as UserIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useStore } from '../lib/store';
import { useChat } from '../lib/chat';
import { AvailabilityBell } from './Availability';
import { BrandLink } from './Logo';

export function Nav() {
  const { conversations } = useChat();
  const unread = conversations.reduce((n, c) => n + Number(c.unread), 0);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const iconBtn = 'relative grid h-8 w-8 place-items-center sm:h-10 sm:w-10 rounded-full text-ink hover:bg-paper transition-colors';

  return (
    <>
      <header className={`sticky top-0 z-40 bg-cream transition-shadow ${scrolled ? 'shadow-[0_1px_0_var(--color-line)]' : ''}`}>
        <div className="mx-auto grid h-20 max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-3 sm:px-5 md:px-8">
          <nav className="flex items-center gap-2 text-sm sm:gap-7 sm:text-[15px] font-medium">
            <NavLink to="/browse" className={({ isActive }) => (isActive ? 'text-forest' : 'hover:text-forest')}>Shop</NavLink>
            <NavLink to="/sell" className={({ isActive }) => (isActive ? 'text-forest' : 'hover:text-forest')}>Sell</NavLink>
          </nav>

          <BrandLink stacked={false} />

          <div className="flex items-center justify-end gap-1">
            <Link to="/messages" className={iconBtn} aria-label={'Messages, ' + unread + ' unread'} title="Messages">
              <MessageCircle size={19} />
              {unread > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-orange px-1.5 text-xs font-bold text-cream">{unread}</span>}
            </Link>
            <AvailabilityBell className={iconBtn} />
            <Link to="/profile" className={iconBtn} aria-label="Account">
              <UserIcon size={19} />
            </Link>
            <LogoutButton className={iconBtn} />
          </div>
        </div>
      </header>
    </>
  );
}

// Direct logout with a confirmation. If the cart has items, the dialog says so.
function LogoutButton({ className }: { className: string }) {
  const { logout } = useStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const confirm = async () => {
    await logout();
    setOpen(false);
    navigate('/');
  };

  return (
    <>
      <button onClick={() => setOpen(true)} className={className} aria-label="Log out" title="Log out">
        <LogOut size={19} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
            <motion.div role="dialog" aria-modal="true" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="w-full max-w-md rounded-3xl bg-paper p-7 shadow-2xl">
              <h2 className="font-display text-2xl">Log out of CampusMart?</h2>
              <p className="mt-3 text-sm text-muted">You will need to sign in again to buy or sell.</p>
              <div className="mt-6 flex justify-end gap-3">
                <button onClick={() => setOpen(false)} className="rounded-full border border-ink/20 px-5 py-2.5 text-sm font-semibold hover:bg-cream">Stay signed in</button>
                <button onClick={confirm} className="rounded-full bg-orange px-5 py-2.5 text-sm font-semibold text-cream hover:bg-ink transition-colors">Log out</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
