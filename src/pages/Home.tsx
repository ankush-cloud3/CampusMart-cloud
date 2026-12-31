import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'motion/react';
import { ArrowRight, Bike, Wallet, MapPin, ShoppingBag } from 'lucide-react';
import { useStore } from '../lib/store';
import { Reveal } from '../components/Reveal';
import { Carousel, Slide } from '../components/Carousel';
import { Doodle } from '../components/Doodle';
import { imageFor } from '../lib/images';
import { discountOf, inr } from '../lib/format';

const slides: Slide[] = [
  { image: '/images/thinkpad.jpg', eyebrow: 'Laptops', title: 'Engineering laptops, lightly used', text: 'Battery and charger details are written in every listing.' },
  { image: '/images/arduino.jpg', eyebrow: 'Projects', title: 'Starter kits for lab sessions', text: 'Sensors, boards and wires from last semester, ready for the next one.' },
  { image: '/images/labcoat.jpg', eyebrow: 'Lab gear', title: 'Coats and goggles before the practical', text: 'Pick them up at the library lawns or the hostel gate.' }
];

export function Home() {
  const { listings } = useStore();
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const circleY = useTransform(scrollYProgress, [0, 1], [0, 90]);

  const available = listings.filter((l) => l.status === 'Available');
  const cycles = available.filter((l) => l.category === 'Cycles & Commute').length;
  // Feature items that have local photos first, so the tiles always show a picture.
  const featured = [...available]
    .sort((a, b) => Number(imageFor(b).startsWith('/images')) - Number(imageFor(a).startsWith('/images')) || discountOf(b) - discountOf(a))
    .slice(0, 4);
  const hero = available.find((l) => l.id === 'list_008') ?? available[0];

  return (
    <div className="overflow-hidden">
      {/* HERO: layout follows the approved landing design */}
      <section ref={heroRef} className="relative mx-auto max-w-7xl px-5 pb-24 pt-10 md:px-8">
        <p className="text-center text-xs font-semibold uppercase tracking-[0.5em] text-orange">Pass it on, pay less</p>

        <div className="mt-10 grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }} className="font-display text-5xl leading-[1.08] md:text-6xl">
              Gear from seniors, fresh for you.
            </motion.h1>
            <p className="mt-6 max-w-sm text-muted leading-relaxed">Textbooks, laptops, cycles and hostel gear from verified students on your campus.</p>
            <div className="mt-9 flex flex-wrap items-center gap-6">
              <Link to="/browse" className="rounded-full bg-forest px-8 py-3.5 text-sm font-semibold uppercase tracking-[0.15em] text-cream transition-colors hover:bg-forest-deep">
                Explore now
              </Link>
              <Link to="/browse" className="inline-flex items-center gap-3 text-sm font-semibold uppercase tracking-[0.2em] text-orange">
                Browse <span className="h-px w-12 bg-orange" /> <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          <div className="relative lg:col-span-5">
            <Doodle variant="ring" className="-left-6 -top-6 h-40 w-40" />
            <motion.div style={{ y: circleY }} className="relative mx-auto aspect-square w-[min(440px,88vw)]">
              <div className="absolute inset-0 rounded-full bg-paper p-3.5 shadow-[0_30px_60px_-30px_rgba(34,32,28,0.45)]">
                <div className="h-full w-full overflow-hidden rounded-full">
                  <motion.img
                    initial={{ scale: 1.15 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 1.8, ease: [0.22, 1, 0.36, 1] }}
                    src={hero ? imageFor(hero) : '/images/macbook.jpg'}
                    alt="A laptop on a desk"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
              <div className="absolute -inset-5">
                <svg viewBox="0 0 200 200" className="h-full w-full animate-spin-slow">
                  <defs>
                    <path id="badgeRing" d="M100,100 m-94,0 a94,94 0 1,1 188,0 a94,94 0 1,1 -188,0" />
                  </defs>
                  <text className="fill-forest text-[10px] font-semibold uppercase tracking-[0.22em]">
                    <textPath href="#badgeRing">Verified students · Campus only · Verified students · Campus only ·</textPath>
                  </text>
                </svg>
              </div>
            </motion.div>
          </div>

          <div className="lg:col-span-3">
            <div className="mx-auto w-full max-w-[260px] rounded-3xl bg-tan/70 p-6 text-center">
              <div className="mx-auto h-28 w-28 overflow-hidden rounded-full bg-paper p-1.5">
                <img src="/images/bicycle.jpg" alt="" className="h-full w-full rounded-full object-cover" />
              </div>
              <p className="mt-5 font-display text-2xl">Cycles</p>
              <p className="mt-1 text-sm text-muted">{cycles} items nearby</p>
              <Link to="/browse?category=Cycles%20%26%20Commute" className="mt-4 inline-block text-xs font-semibold uppercase tracking-[0.2em] text-orange hover:underline">See cycles</Link>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURED: four circular product tiles, as in the landing design */}
      <section className="mx-auto max-w-7xl px-5 pb-28 md:px-8">
        <div className="grid grid-cols-2 gap-10 md:grid-cols-4">
          {featured.map((l, i) => (
            <Reveal key={l.id} delay={i * 0.08} className="text-center">
              <Link to={`/item/${l.id}`} className="group block">
                <div className="mx-auto aspect-square w-[min(210px,100%)] rounded-full bg-paper p-2.5 shadow-[0_20px_40px_-26px_rgba(34,32,28,0.4)] transition-transform duration-500 group-hover:-translate-y-2">
                  <div className="h-full w-full overflow-hidden rounded-full bg-cream">
                    <img src={imageFor(l)} alt={l.title} className="h-full w-full object-cover transition-transform duration-[900ms] group-hover:scale-110" />
                  </div>
                </div>
                <p className="mx-auto mt-6 max-w-[220px] font-display text-lg leading-snug line-clamp-2">{l.title}</p>
                <p className="mt-2 flex items-center justify-center gap-2 text-sm">
                  <span className="font-bold text-forest">{inr(l.price)}</span>
                  {discountOf(l) > 0 && <span className="rounded bg-mintchip px-1.5 py-0.5 text-[11px] font-semibold text-forest">{discountOf(l)}% OFF</span>}
                </p>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS: green wave band with white cards, as in the landing design */}
      <section className="relative bg-forest-deep pb-24 pt-44 text-cream">
        <svg aria-hidden viewBox="0 0 1440 140" preserveAspectRatio="none" className="absolute inset-x-0 -top-px h-32 w-full text-forest-deep">
          <path d="M0,140 C360,0 1080,0 1440,140 L1440,140 L0,140 Z" fill="currentColor" />
        </svg>
        <div className="relative mx-auto max-w-7xl px-5 md:px-8">
          <Reveal>
            <h2 className="text-center font-display text-4xl md:text-5xl">How a trade works</h2>
          </Reveal>
          <div className="mt-14 grid gap-5 md:grid-cols-3">
            {[
              { n: '1', t: 'Find it', d: 'Search or browse. Every item comes from a student at your own college.', Icon: ShoppingBag },
              { n: '2', t: 'Pay in the app', d: 'Review your cart, see the total with tax and offers, then pay by UPI, card or net banking.', Icon: Wallet },
              { n: '3', t: 'Pick it up', d: 'Meet at the pickup spot in the listing. Your receipt keeps the transaction ID.', Icon: MapPin }
            ].map((s, i) => (
              <Reveal key={s.n} delay={i * 0.1}>
                <div className="h-full rounded-3xl bg-paper p-8 text-ink">
                  <div className="flex items-center justify-between">
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-mintchip font-display text-lg font-semibold text-forest">{s.n}</span>
                    <s.Icon size={20} className="text-forest" />
                  </div>
                  <h3 className="mt-8 font-display text-2xl">{s.t}</h3>
                  <p className="mt-3 leading-relaxed text-muted">{s.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* RELATED IMAGES AND TEXT, rotating */}
      <section className="mx-auto max-w-7xl px-5 py-28 md:px-8">
        <div className="grid items-center gap-14 lg:grid-cols-[1fr_1.3fr]">
          <Reveal>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-orange">Around campus</p>
            <h2 className="mt-4 font-display text-4xl md:text-5xl">What students are buying this week</h2>
            <p className="mt-5 max-w-md leading-relaxed text-muted">Popular picks from your college, with notes from the sellers.</p>
            <Link to="/browse" className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-forest hover:underline">
              Browse all listings <ArrowRight size={15} />
            </Link>
          </Reveal>
          <Reveal delay={0.1}>
            <Carousel slides={slides} />
          </Reveal>
        </div>
      </section>

      {/* SELL CALL TO ACTION */}
      <section className="mx-auto max-w-7xl px-5 pb-28 md:px-8">
        <Reveal>
          <div className="relative grid items-center gap-10 overflow-hidden rounded-3xl bg-tan/70 p-10 md:grid-cols-2 md:p-14">
            <Doodle variant="sun" className="right-12 top-8 h-20 w-20 text-orange/40" />
            <div className="relative">
              <h2 className="font-display text-4xl md:text-5xl">Have something gathering dust?</h2>
              <p className="mt-4 max-w-md leading-relaxed text-muted">List it in a few minutes. Students on your campus are already looking for it.</p>
              <Link to="/sell" className="mt-8 inline-flex items-center gap-2 rounded-full bg-forest px-7 py-3.5 font-semibold text-cream transition-colors hover:bg-forest-deep">
                List an item <ArrowRight size={16} />
              </Link>
            </div>
            <div className="relative flex justify-center">
              <Bike size={64} className="absolute -top-6 left-6 text-forest/30" aria-hidden />
              <div className="h-64 w-full max-w-sm overflow-hidden rounded-3xl">
                <img src="/images/labcoat.jpg" alt="" className="h-full w-full object-cover" />
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
