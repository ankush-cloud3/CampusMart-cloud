import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, BadgeCheck, MapPin, Search, ShieldCheck, Star, Tag, Wallet } from 'lucide-react';
import { LogoIcon, LogoWordmark } from '../components/Logo';
import { Reveal } from '../components/Reveal';
import { BANNERS } from '../components/PromoBanners';
import { loginColleges } from '../data/colleges';

const HEAD = "'Fraunces', Georgia, serif";

// Sample reviews for the prototype. Replace with real student feedback once you have it.
const REVIEWS = [
  { name: 'Ananya R.', where: 'BMSCE, 3rd year', rating: 5, text: 'Sold my old engineering drawing kit in one evening. The buyer lived two blocks away, so pickup took five minutes.' },
  { name: 'Karthik S.', where: 'RVCE, 1st year', rating: 5, text: 'Got a second-hand cycle for less than half the shop price. Knowing the seller is a senior from my own college made it feel safe.' },
  { name: 'Meghana P.', where: 'PES, 2nd year', rating: 4, text: 'I cleared my hostel room before going home and made enough for next semester\'s books. So easy.' },
  { name: 'Rohit D.', where: 'MSRIT, 4th year', rating: 5, text: 'Every listing says exactly where on campus to meet. No strangers, no long travel, no haggling over chats.' },
  { name: 'Sneha K.', where: 'UVCE, 2nd year', rating: 4, text: 'Found a lab coat and a scientific calculator before the practicals. Paid inside the app and collected the same day.' }
];

const STEPS = [
  { Icon: ShieldCheck, t: 'Sign up with your college', d: 'Pick your college and use your college email. Only students from your own campus can see your listings.' },
  { Icon: Search, t: 'Find what you need', d: 'Search or browse textbooks, laptops, cycles, lab gear and hostel essentials from seniors.' },
  { Icon: Wallet, t: 'Pay in the app', d: 'Check your cart, see the total with offers, and pay by UPI, card or net banking.' },
  { Icon: MapPin, t: 'Pick it up on campus', d: 'Meet at the pickup spot written in the listing. Your receipt keeps the transaction ID.' }
];

const FAQ = [
  { q: 'Who can use CampusMart?', a: 'Students with a valid college email. You choose your college when you sign up.' },
  { q: 'Is it free to sell?', a: 'Listing an item is free. You set the price and the pickup spot.' },
  { q: 'How do I get my item?', a: 'Every listing has a campus pickup spot, like a canteen or library steps. You meet the seller there.' },
  { q: 'Can I add more than one photo?', a: 'Yes. Add photos from different angles so buyers know exactly what they get.' }
];

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

export function Landing() {
  return (
    <div className="min-h-screen overflow-x-hidden bg-cream">
      <PublicNav />
      <Hero />
      <Showcase />
      <HowItWorks />
      <Why />
      <Reviews />
      <Faq />
      <FinalCta />
      <footer className="border-t border-line bg-paper">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-3 px-5 py-10 text-center md:px-8">
          <LogoWordmark className="h-8 w-auto" />
          <p className="max-w-md text-sm text-muted">Second-hand books, laptops, cycles and hostel gear, traded only between students of the same campus.</p>
          <p className="text-xs text-muted">© {new Date().getFullYear()} CampusMart.</p>
        </div>
      </footer>
    </div>
  );
}

function PublicNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-cream/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 md:px-8">
        <Link to="/" className="flex items-center gap-2"><LogoIcon className="h-8 w-auto" /><LogoWordmark className="h-6 w-auto" /></Link>
        <nav className="hidden items-center gap-8 text-sm font-medium md:flex">
          <button onClick={() => go('how')} className="hover:text-forest">How it works</button>
          <button onClick={() => go('why')} className="hover:text-forest">Why CampusMart</button>
          <button onClick={() => go('reviews')} className="hover:text-forest">Reviews</button>
          <button onClick={() => go('faq')} className="hover:text-forest">FAQ</button>
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/login" className="rounded-full px-4 py-2 text-sm font-semibold hover:bg-paper">Log in</Link>
          <Link to="/login?mode=signup" className="rounded-full bg-forest px-5 py-2 text-sm font-semibold text-cream hover:bg-forest-deep">Sign up</Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-forest-deep text-white">
      <img src="/images/campus-building.jpg" alt="" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-35" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-forest-deep via-forest-deep/80 to-forest-deep/30" />
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 py-20 md:px-8 md:py-28 lg:grid-cols-[1.2fr_0.8fr]">
        <div>
          <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-xs font-semibold uppercase tracking-[0.4em] text-tan">Your campus marketplace</motion.p>
          <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }} className="mt-5 max-w-3xl text-5xl font-bold leading-[1.03] md:text-7xl" style={{ fontFamily: HEAD, textShadow: '0 2px 20px rgba(0,0,0,0.35)' }}>
            Gear from seniors, <em className="font-semibold italic" style={{ color: '#F2B987' }}>fresh for you.</em>
          </motion.h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/85">Buy and sell textbooks, laptops, cycles and hostel essentials with verified students from your own college. Pay less, pass it on.</p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Link to="/login?mode=signup" className="inline-flex items-center gap-2 rounded-full bg-cream px-8 py-3.5 text-sm font-semibold uppercase tracking-[0.12em] text-forest-deep hover:bg-white">Get started <ArrowRight size={15} /></Link>
            <button onClick={() => go('how')} className="rounded-full border border-white/50 px-8 py-3.5 text-sm font-semibold uppercase tracking-[0.12em] hover:bg-white/10">See how it works</button>
          </div>
          <div className="mt-12 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-white/80">
            <span className="font-semibold text-tan">Open to students of</span>
            {loginColleges.map((c) => <span key={c.id} className="rounded-full border border-white/30 px-3 py-1">{c.shortName}</span>)}
          </div>
        </div>

        <div className="relative mx-auto aspect-square w-[min(360px,78vw)]">
          <div className="h-full w-full rounded-full bg-paper p-3 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.45)]">
            <div className="h-full w-full overflow-hidden rounded-full bg-white">
              <motion.img
                initial={{ scale: 1.12 }}
                animate={{ scale: 1 }}
                transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
                src="/images/hero-doodle.jpg"
                alt="CampusMart marketplace illustration"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
          <div className="pointer-events-none absolute -inset-6">
            <svg viewBox="0 0 200 200" className="h-full w-full animate-spin-slow">
              <defs>
                <path id="landingBadgeRing" d="M100,100 m-92,0 a92,92 0 1,1 184,0 a92,92 0 1,1 -184,0" />
              </defs>
              <text className="fill-tan text-[9.5px] font-semibold uppercase tracking-[0.23em]">
                <textPath href="#landingBadgeRing">Verified students · Campus only · Verified students · Campus only ·</textPath>
              </text>
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}

// Faded-photo tiles with a pun on top, same look as the banners students see after they log in.
function Showcase() {
  const tiles = BANNERS.slice(0, 4);
  return (
    <section className="mx-auto max-w-7xl px-5 py-20 md:px-8">
      <Reveal>
        <h2 className="text-center font-display text-4xl md:text-5xl">Everything a campus needs</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-muted">Sign up to browse live listings from your own college.</p>
      </Reveal>
      <div className="mt-12 grid gap-5 sm:grid-cols-2">
        {tiles.map((b, i) => (
          <Reveal key={b.kicker} delay={i * 0.07}>
            <Link to="/login?mode=signup" className="group relative block h-56 overflow-hidden rounded-3xl bg-forest-deep text-white">
              <img src={b.image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45 transition-transform duration-700 group-hover:scale-105" />
              <div className="absolute inset-0" style={{ background: `linear-gradient(100deg, rgba(${b.tint},0.92), rgba(${b.tint},0.2))` }} />
              <div className="relative flex h-full flex-col justify-end p-7">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-tan">{b.kicker}</p>
                <p className="mt-2 text-3xl font-bold leading-tight" style={{ fontFamily: HEAD }}>{b.line} <em className="italic" style={{ color: '#F2B987' }}>{b.accent}</em></p>
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="bg-forest-deep py-24 text-cream">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <Reveal><h2 className="text-center font-display text-4xl md:text-5xl">How CampusMart works</h2></Reveal>
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <Reveal key={s.t} delay={i * 0.08}>
              <div className="h-full rounded-3xl bg-paper p-7 text-ink">
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-mintchip font-display text-lg font-semibold text-forest">{i + 1}</span>
                  <s.Icon size={20} className="text-forest" />
                </div>
                <h3 className="mt-7 font-display text-xl">{s.t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.d}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Why() {
  const items = [
    { Icon: BadgeCheck, t: 'Verified students', d: 'Every account uses a college email, so you know who you are dealing with.' },
    { Icon: MapPin, t: 'Campus only', d: 'You only see items from your own college. Pickup is a short walk away.' },
    { Icon: Tag, t: 'Honest prices', d: 'Each listing shows the original price and your saving, so a good deal is easy to spot.' },
    { Icon: Wallet, t: 'Pay in the app', d: 'UPI, card or net banking, with a receipt for every order.' }
  ];
  return (
    <section id="why" className="mx-auto max-w-7xl px-5 py-24 md:px-8">
      <Reveal><h2 className="text-center font-display text-4xl md:text-5xl">Why students pick us</h2></Reveal>
      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((it, i) => (
          <Reveal key={it.t} delay={i * 0.07}>
            <div className="h-full rounded-3xl bg-tan/60 p-7">
              <it.Icon size={26} className="text-forest" />
              <h3 className="mt-5 font-display text-xl">{it.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{it.d}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

// Moves on its own every 5 seconds; stops while the mouse is over it.
const CARD_BORDERS = [
  'border-orange',
  'border-forest',
  'border-[#2B4C7E]',
  'border-[#8B4C62]',
  'border-[#9A6B1F]'
];

function Reviews() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = REVIEWS.length;

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setI((k) => (k + 1) % n), 5000);
    return () => clearInterval(t);
  }, [paused, n]);

  const offset = (idx: number) => {
    let d = idx - i;
    if (d > n / 2) d -= n;
    if (d < -n / 2) d += n;
    return d;
  };

  return (
    <section id="reviews" className="bg-paper py-24" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="mx-auto max-w-6xl px-5 text-center md:px-8">
        <Reveal><h2 className="font-display text-4xl md:text-5xl">What students say</h2></Reveal>

        <div className="relative mx-auto mt-14 flex h-[340px] max-w-4xl items-center justify-center sm:h-[310px]">
          {REVIEWS.map((r, idx) => {
            const d = offset(idx);
            const isCenter = d === 0;
            const visible = Math.abs(d) <= 2;
            const borderCls = CARD_BORDERS[idx % CARD_BORDERS.length];

            return (
              <motion.figure
                key={r.name}
                onClick={() => setI(idx)}
                initial={false}
                animate={{
                  x: d * 195,
                  y: isCenter ? -6 : Math.abs(d) * 14,
                  rotate: d * 6,
                  scale: isCenter ? 1.04 : Math.abs(d) === 1 ? 0.92 : 0.84,
                  opacity: visible ? (isCenter ? 1 : Math.abs(d) === 1 ? 0.88 : 0.45) : 0
                }}
                transition={{ type: 'spring', stiffness: 240, damping: 24 }}
                style={{ zIndex: isCenter ? 30 : 20 - Math.abs(d) * 5, pointerEvents: visible ? 'auto' : 'none' }}
                className={`absolute w-[min(310px,82vw)] cursor-pointer rounded-3xl border-2 ${borderCls} bg-white p-6 text-left text-ink shadow-xl sm:w-[330px] sm:p-7`}
              >
                <div className="flex items-center gap-1 text-[#E5A91C]" aria-label={`${r.rating} out of 5 stars`}>
                  {Array.from({ length: 5 }).map((_, sIdx) => (
                    <Star
                      key={sIdx}
                      size={16}
                      fill={sIdx < r.rating ? 'currentColor' : 'none'}
                      className={sIdx < r.rating ? 'text-[#E5A91C]' : 'text-line'}
                    />
                  ))}
                </div>

                <blockquote className="mt-4 font-display text-base leading-relaxed text-ink sm:text-lg">
                  “{r.text}”
                </blockquote>

                <figcaption className="mt-5 flex items-center gap-3 border-t border-line/60 pt-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-forest font-semibold text-cream">{r.name[0]}</span>
                  <span className="min-w-0 text-sm">
                    <span className="block truncate font-semibold text-ink">{r.name}</span>
                    <span className="block truncate text-xs text-muted">{r.where}</span>
                  </span>
                </figcaption>
              </motion.figure>
            );
          })}
        </div>

        <div className="mt-6 flex justify-center gap-2">
          {REVIEWS.map((_, k) => (
            <button key={k} aria-label={`Review ${k + 1}`} onClick={() => setI(k)} className={`h-2 rounded-full transition-all duration-500 ${k === i ? 'w-7 bg-forest' : 'w-2 bg-line'}`} />
          ))}
        </div>
        <p className="mt-6 text-xs text-muted">Sample reviews for the prototype.</p>
      </div>
    </section>
  );
}
function Faq() {
  return (
    <section id="faq" className="mx-auto max-w-3xl px-5 py-24 md:px-8">
      <Reveal><h2 className="text-center font-display text-4xl md:text-5xl">Questions</h2></Reveal>
      <div className="mt-10 divide-y divide-line rounded-3xl border border-line bg-paper">
        {FAQ.map((f) => (
          <details key={f.q} className="group p-6">
            <summary className="cursor-pointer list-none font-display text-lg">{f.q}</summary>
            <p className="mt-2 text-sm leading-relaxed text-muted">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="mx-auto max-w-7xl px-5 pb-24 md:px-8">
      <div className="rounded-3xl bg-forest-deep p-10 text-center text-cream md:p-16">
        <h2 className="text-4xl font-bold md:text-5xl" style={{ fontFamily: HEAD }}>Ready to <em className="italic" style={{ color: '#F2B987' }}>pass it on?</em></h2>
        <p className="mx-auto mt-4 max-w-md text-cream/80">Join with your college email and start buying or selling in minutes.</p>
        <Link to="/login?mode=signup" className="mt-8 inline-flex items-center gap-2 rounded-full bg-cream px-8 py-3.5 text-sm font-semibold uppercase tracking-[0.12em] text-forest-deep hover:bg-white">Create your account <ArrowRight size={15} /></Link>
      </div>
    </section>
  );
}
