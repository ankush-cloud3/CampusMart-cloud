import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Filter, LayoutGrid, List, Search, ChevronDown } from 'lucide-react';
import { useStore } from '../lib/store';
import { CATEGORIES } from '../lib/categories';
import { ListingCategory, ListingCondition, Listing } from '../types';
import { SellerRating } from '../components/SellerRatings';
import { ProductCard } from '../components/ProductCard';
import { PromoBanners } from '../components/PromoBanners';
import { imageFor } from '../lib/images';
import { discountOf, inr } from '../lib/format';

const CONDITIONS: ListingCondition[] = ['Like New', 'Good', 'Fair', 'Heavily Used'];
const PAGE = 8;
type Sort = 'newest' | 'price_low' | 'price_high' | 'discount';

export function Browse() {
  const { listings } = useStore();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const initialCat = params.get('category') as ListingCategory | null;
  const [cats, setCats] = useState<ListingCategory[]>(initialCat ? [initialCat] : []);
  const [conds, setConds] = useState<string[]>([]);
  const [minRating, setMinRating] = useState(0);
  const [maxPrice, setMaxPrice] = useState(50000);
  const [sort, setSort] = useState<Sort>((params.get('sort') as Sort) || 'newest');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [shown, setShown] = useState(PAGE);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const pickCategory = (c: ListingCategory | null) => {
    setCats(c ? [c] : []);
    setShown(PAGE);
    const next = new URLSearchParams(params);
    if (c) next.set('category', c);
    else next.delete('category');
    setParams(next, { replace: true });
  };
  const toggleCat = (c: ListingCategory) => {
    setCats((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
    setShown(PAGE);
  };
  const toggleCond = (c: string) => {
    setConds((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
    setShown(PAGE);
  };

  const available = listings.filter((l) => l.status === 'Available');
  const countFor = (c: ListingCategory) => available.filter((l) => l.category === c).length;

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = listings.filter((l) => {
      if (l.status === 'Hidden' || l.status === 'Sold') return false;
      if (cats.length && !cats.includes(l.category)) return false;
      if (conds.length && !conds.includes(l.condition)) return false;
      if (l.price > maxPrice) return false;
      if (minRating && (l.seller.rating ?? 0) < minRating) return false;
      if (!q) return true;
      return l.title.toLowerCase().includes(q) || l.description.toLowerCase().includes(q) || l.tags.some((t) => t.toLowerCase().includes(q));
    });
    const sorted: Listing[] = [...filtered];
    if (sort === 'price_low') sorted.sort((a, b) => a.price - b.price);
    if (sort === 'price_high') sorted.sort((a, b) => b.price - a.price);
    if (sort === 'discount') sorted.sort((a, b) => discountOf(b) - discountOf(a));
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listings, query, cats, conds, maxPrice, minRating, sort]);

  const visible = results.slice(0, shown);

  const sidebar = (
    <aside className="rounded-2xl border border-line bg-paper p-6">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 font-semibold"><Filter size={16} /> Filter listings</p>
        <button onClick={() => { setCats([]); setConds([]); setMaxPrice(50000); setMinRating(0); setQuery(''); setShown(PAGE); }} className="text-sm font-medium text-orange hover:underline">Clear all</button>
      </div>

      <FilterGroup title="Category">
        {CATEGORIES.map((c) => (
          <Check key={c} checked={cats.includes(c)} onChange={() => toggleCat(c)} label={c} count={countFor(c)} />
        ))}
      </FilterGroup>

      <FilterGroup title="Condition">
        {CONDITIONS.map((c) => (
          <Check key={c} checked={conds.includes(c)} onChange={() => toggleCond(c)} label={c} />
        ))}
      </FilterGroup>

      <FilterGroup title="Price range">
        <input type="range" min={100} max={50000} step={100} value={maxPrice} onChange={(e) => { setMaxPrice(Number(e.target.value)); setShown(PAGE); }} className="w-full accent-forest" />
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="rounded-lg border border-line px-3 py-1.5">₹0</span>
          <span className="rounded-lg border border-line px-3 py-1.5">{inr(maxPrice)}</span>
        </div>
      </FilterGroup>

      <FilterGroup title="Seller rating">
        <select aria-label="Minimum seller rating" value={minRating} onChange={event => { setMinRating(Number(event.target.value)); setShown(PAGE); }}
          className="w-full rounded-lg border border-line bg-paper px-2.5 py-2 text-sm">
          <option value={0}>Any rating</option>
          <option value={3}>3 stars and up</option>
          <option value={4}>4 stars and up</option>
          <option value={4.5}>4.5 stars and up</option>
        </select>
      </FilterGroup>

      <FilterGroup title="Location">
        <Check checked onChange={() => {}} label="On my campus" disabled />
        <p className="mt-2 text-xs text-muted">Every listing is from your college.</p>
      </FilterGroup>
    </aside>
  );

  return (
    <div>
      {/* Ad-style banners that move on their own; tapping one filters the list */}
      <div className="relative overflow-visible">
        <PromoBanners onPick={(c) => { pickCategory(c); window.scrollTo({ top: 520, behavior: 'smooth' }); }} />
        <div
          style={{ right: 'calc(4rem + 165px)' }}
          className="pointer-events-none absolute top-[calc(50%+1px)] z-20 hidden -translate-y-1/2 sm:block"
        >
          <div className="relative h-[290px] w-[290px] max-w-[42vw] max-h-[42vw]">
            <div className="h-full w-full rounded-full border-2 border-tan bg-paper p-3 shadow-2xl">
              <img
                src="/images/hero-doodle.jpg"
                alt="CampusMart"
                className="h-full w-full rounded-full object-cover"
              />
            </div>
            <svg viewBox="0 0 340 340" className="pointer-events-none absolute -inset-5 h-[calc(100%+40px)] w-[calc(100%+40px)] animate-spin-slow">
              <defs>
                <path id="browseCarouselBadgeRing" d="M170,170 m-154,0 a154,154 0 1,1 308,0 a154,154 0 1,1 -308,0" />
              </defs>
              <text className="fill-cream text-[11px] font-semibold uppercase tracking-[0.23em]">
                <textPath href="#browseCarouselBadgeRing">Verified students · Campus only · Verified students · Campus only ·</textPath>
              </text>
            </svg>
          </div>
        </div>
      </div>

      {/* Search band, as in the listing design */}
      <section className="relative overflow-hidden bg-forest-deep text-cream">
        <img src="/images/campus-building.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-r from-forest-deep via-forest-deep/85 to-forest-deep/40" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-5 py-14 md:px-8 lg:grid-cols-[1fr_1fr]">
          <div>
            <h1 className="font-display text-4xl tracking-[0.06em] md:text-5xl">BROWSE CAMPUS FINDS</h1>
            <p className="mt-3 text-xs font-medium uppercase tracking-[0.35em] text-tan">Buy. Sell. Exchange.</p>
          </div>
          <label className="flex items-center gap-2 rounded-full bg-paper py-2 pl-6 pr-2 text-ink shadow-lg">
            <Search size={18} className="text-muted" />
            <input value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} placeholder="Search textbooks, electronics, cycles..." className="w-full bg-transparent py-2 outline-none placeholder:text-muted/70" />
            <button type="button" className="rounded-full bg-forest px-7 py-2.5 text-sm font-semibold text-cream hover:bg-forest-deep">Search</button>
          </label>
        </div>
      </section>

      {/* Category pills */}
      <div className="mx-auto mt-8 max-w-7xl px-5 md:px-8">
        <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-2">
          <Pill active={cats.length === 0} onClick={() => pickCategory(null)} count={available.length}>All items</Pill>
          {CATEGORIES.map((c) => (
            <Pill key={c} active={cats.length === 1 && cats[0] === c} onClick={() => pickCategory(c)} count={countFor(c)}>{c}</Pill>
          ))}
        </div>
      </div>

      <div className="mx-auto mt-8 grid max-w-7xl gap-8 px-5 pb-24 md:px-8 lg:grid-cols-[260px_1fr]">
        <div className="hidden lg:block lg:sticky lg:top-24 h-fit">{sidebar}</div>

        <div className="min-w-0">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button onClick={() => setFiltersOpen(true)} className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-4 py-2 text-sm font-medium lg:hidden"><Filter size={15} /> Filters</button>
              <p className="font-semibold">All listings <span className="text-muted">· {results.length} items</span></p>
            </div>
            <div className="flex items-center gap-3">
              <label className="relative">
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="appearance-none rounded-full border border-line bg-paper py-2 pl-4 pr-9 text-sm font-medium outline-none">
                  <option value="newest">Newest first</option>
                  <option value="price_low">Price: low to high</option>
                  <option value="price_high">Price: high to low</option>
                  <option value="discount">Biggest discount</option>
                </select>
                <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
              </label>
              <div className="flex rounded-full border border-line bg-paper p-1">
                <button onClick={() => setView('grid')} className={`grid h-8 w-8 place-items-center rounded-full ${view === 'grid' ? 'bg-forest text-cream' : 'text-muted'}`} aria-label="Grid view"><LayoutGrid size={15} /></button>
                <button onClick={() => setView('list')} className={`grid h-8 w-8 place-items-center rounded-full ${view === 'list' ? 'bg-forest text-cream' : 'text-muted'}`} aria-label="List view"><List size={15} /></button>
              </div>
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-2xl bg-tan/60 p-12 text-center">
              <p className="font-display text-2xl">Nothing matches that yet</p>
              <p className="mt-2 text-muted">Try a broader search or clear the filters.</p>
            </div>
          ) : view === 'grid' ? (
            <div className="grid grid-cols-2 gap-5 xl:grid-cols-3">
              <AnimatePresence>
                {visible.map((l, i) => (
                  <motion.div key={l.id} initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, delay: Math.min(i, 8) * 0.05, ease: [0.22, 1, 0.36, 1] }}>
                    <ProductCard listing={l} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          ) : (
            <div className="space-y-3">
              <AnimatePresence>
                {visible.map((l, i) => (
                  <motion.div key={l.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, delay: Math.min(i, 8) * 0.04 }}>
                    <ListRow listing={l} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}

          {shown < results.length && (
            <div className="mt-12 flex justify-center">
              <button onClick={() => setShown((n) => n + PAGE)} className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-7 py-3 text-sm font-semibold hover:bg-tan/50">
                <ChevronDown size={15} /> Load more listings
              </button>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {filtersOpen && (
          <motion.div className="fixed inset-0 z-50 bg-ink/40 p-5 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setFiltersOpen(false)}>
            <div className="max-h-full overflow-y-auto" onClick={(e) => e.stopPropagation()}>{sidebar}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Pill({ active, onClick, count, children }: { active: boolean; onClick: () => void; count: number; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`flex shrink-0 items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition-colors ${active ? 'bg-forest text-cream' : 'bg-tan/70 text-ink/80 hover:bg-tan'}`}>
      {children} <span className={`rounded-full px-2 py-0.5 text-xs ${active ? 'bg-cream/20' : 'bg-paper'}`}>{count}</span>
    </button>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-6 border-t border-line pt-6">
      <p className="mb-3 text-sm font-semibold">{title}</p>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

function Check({ checked, onChange, label, count, disabled }: { checked: boolean; onChange: () => void; label: string; count?: number; disabled?: boolean }) {
  return (
    <label className={`flex items-center justify-between gap-3 text-sm ${disabled ? 'opacity-80' : 'cursor-pointer'}`}>
      <span className="flex items-center gap-3">
        <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} className="h-4 w-4 accent-forest" />
        {label}
      </span>
      {count !== undefined && <span className="text-xs text-muted">{count}</span>}
    </label>
  );
}

// Compact row for list view, same pattern as the profile rows.
function ListRow({ listing }: { listing: Listing }) {
  const off = discountOf(listing);
  return (
    <div className="flex items-center gap-5 rounded-2xl border border-line bg-paper p-4">
      <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-cream">
        <img src={imageFor(listing)} alt="" className="h-full w-full object-cover" />
      </div>
      <div className="min-w-0 flex-1">
        <span className="rounded-md bg-tan px-2 py-0.5 text-xs font-medium">{listing.category}</span>
        <p className="mt-1.5 font-medium line-clamp-1">{listing.title}</p>
        <p className="text-xs text-muted">{listing.condition} · by {listing.seller.name}</p>
      </div>
      <SellerRating {...listing.seller} />
      <div className="text-right">
        <p className="font-bold">{inr(listing.price)}</p>
        {off > 0 && <p className="text-xs font-semibold text-forest">{off}% OFF</p>}
      </div>
    </div>
  );
}
