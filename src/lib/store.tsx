import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { CartLine, Listing, ListingCategory, ListingCondition, PaymentDetails, Transaction, User } from '../types';
import { api, ApiError, errorMessage } from './api';

// Accounts, listings and purchases live in MySQL behind the API. Only the cart and saved items stay in the
// browser (per user), because they are private shopping state; the server re-checks everything at checkout.

export interface ListingInput {
  title: string;
  description: string;
  price: number;
  originalPrice: number;
  category: ListingCategory;
  condition: ListingCondition;
  pickupSpot: string;
  quantity: number;
  images: string[];
}

export interface Result {
  ok: boolean;
  error?: string;
  fields?: Record<string, string>;
}

const fail = (e: unknown): Result => ({ ok: false, error: errorMessage(e), fields: e instanceof ApiError ? e.fields : undefined });

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

interface StoreValue {
  user: User | null;
  booting: boolean;
  listings: Listing[];
  transactions: Transaction[];
  saved: string[];
  cart: CartLine[];
  cartCoupon: string | null;
  login: (email: string, password: string) => Promise<Result>;
  verify: (challengeId: string, code: string) => Promise<Result>;
  logout: () => Promise<void>;
  updateDetails: (patch: { name: string; branch: string; hostel: string }, password: string) => Promise<Result>;
  refreshListings: () => Promise<void>;
  refreshTransactions: () => Promise<void>;
  addToCart: (listingId: string, quantity?: number) => void;
  setCartQuantity: (listingId: string, quantity: number) => void;
  removeFromCart: (listingId: string) => void;
  setCartCoupon: (code: string | null) => void;
  checkout: (requestId: string, payment: PaymentDetails, expectedTotal: number) => Promise<Transaction>;
  uploadPhoto: (file: File) => Promise<string>;
  addListing: (input: ListingInput) => Promise<Result & { listing?: Listing }>;
  updateListing: (id: string, input: ListingInput) => Promise<Result>;
  removeListing: (id: string) => Promise<Result & { hidden?: boolean }>;
  setListingHidden: (id: string, hidden: boolean) => Promise<Result>;
  markCollected: (purchaseId: string) => Promise<void>;
  toggleSave: (listingId: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [listings, setListings] = useState<Listing[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartCoupon, setCoupon] = useState<string | null>(null);
  const loadedFor = useRef<string | null>(null);

  const loadListings = useCallback(async () => {
    const [all, mine] = await Promise.all([api<{ listings: Listing[] }>('GET', '/api/products'), api<{ listings: Listing[] }>('GET', '/api/products/mine')]);
    const byId = new Map<string, Listing>();
    for (const l of [...all.listings, ...mine.listings]) byId.set(l.id, l);
    const merged = [...byId.values()].sort((a, b) => b.postedAt.localeCompare(a.postedAt));
    setListings(merged);
    // Keep the cart in step with the database: drop deleted items, never ask for more than is in stock.
    setCart((c) => {
      const next = c
        .filter((line) => byId.has(line.listingId))
        .map((line) => {
          const l = byId.get(line.listingId)!;
          return l.status === 'Available' ? { ...line, quantity: Math.max(1, Math.min(line.quantity, l.quantity)) } : line;
        });
      return JSON.stringify(next) === JSON.stringify(c) ? c : next;
    });
  }, []);

  const loadTransactions = useCallback(async () => {
    const res = await api<{ transactions: Transaction[] }>('GET', '/api/transactions');
    setTransactions(res.transactions);
  }, []);

  const enter = useCallback(
    async (u: User) => {
      loadedFor.current = u.id;
      setSaved(read(`campusmart.saved.${u.id}`, []));
      setCart(read(`campusmart.cart.${u.id}`, []));
      setCoupon(read(`campusmart.coupon.${u.id}`, null));
      setUser(u);
      await Promise.all([loadListings(), loadTransactions()]);
    },
    [loadListings, loadTransactions]
  );

  // On first load, resume the session if the cookie is still valid.
  useEffect(() => {
    (async () => {
      try {
        const res = await api<{ user: User }>('GET', '/api/auth/me');
        await enter(res.user);
      } catch {
        /* not signed in */
      } finally {
        setBooting(false);
      }
    })();
  }, [enter]);

  // Persist the private shopping state for the signed-in user.
  useEffect(() => {
    if (!user || loadedFor.current !== user.id) return;
    localStorage.setItem(`campusmart.saved.${user.id}`, JSON.stringify(saved));
    localStorage.setItem(`campusmart.cart.${user.id}`, JSON.stringify(cart));
    localStorage.setItem(`campusmart.coupon.${user.id}`, JSON.stringify(cartCoupon));
  }, [user, saved, cart, cartCoupon]);

  // Stock changes when other students buy, so refresh when the tab regains focus and every minute.
  useEffect(() => {
    if (!user) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') loadListings().catch(() => {});
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, [user, loadListings]);

  const login = useCallback(async (email: string, password: string): Promise<Result> => {
    try {
      const res = await api<{ user: User }>('POST', '/api/auth/login', { email, password });
      await enter(res.user);
      return { ok: true };
    } catch (e) { return fail(e); }
  }, [enter]);

  const verify = useCallback(async (challengeId: string, code: string): Promise<Result> => {
    try {
      const res = await api<{ user: User }>('POST', '/api/auth/verify', { challengeId, code });
      await enter(res.user);
      return { ok: true };
    } catch (e) { return fail(e); }
  }, [enter]);

  const logout = useCallback(async () => {
    try {
      await api('POST', '/api/auth/logout', {});
    } catch {
      /* the cookie will expire on its own */
    }
    loadedFor.current = null;
    setUser(null);
    setListings([]);
    setTransactions([]);
    setCart([]);
    setSaved([]);
    setCoupon(null);
  }, []);

  const updateDetails = useCallback(async (patch: { name: string; branch: string; hostel: string }, password: string): Promise<Result> => {
    try {
      const res = await api<{ user: User }>('PUT', '/api/auth/me', { ...patch, password });
      setUser(res.user);
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  }, []);

  const addToCart = useCallback((listingId: string, quantity = 1) => {
    setCart((c) => (c.some((l) => l.listingId === listingId) ? c.map((l) => (l.listingId === listingId ? { ...l, quantity } : l)) : [...c, { listingId, quantity }]));
  }, []);

  const setCartQuantity = useCallback((listingId: string, quantity: number) => {
    setCart((c) => c.map((l) => (l.listingId === listingId ? { ...l, quantity: Math.max(1, quantity) } : l)));
  }, []);

  const removeFromCart = useCallback((listingId: string) => setCart((c) => c.filter((l) => l.listingId !== listingId)), []);
  const setCartCoupon = useCallback((code: string | null) => setCoupon(code), []);

  // The server does the real work: stock check, saving the purchase and reducing stock as one all-or-nothing step.
  const checkout = useCallback(
    async (requestId: string, payment: PaymentDetails, expectedTotal: number) => {
      try {
        const res = await api<{ transaction: Transaction }>('POST', '/api/checkout', {
          requestId,
          items: cart.map((l) => ({ productId: Number(l.listingId), quantity: l.quantity })),
          coupon: cartCoupon,
          expectedTotal,
          payment
        });
        setTransactions((t) => (t.some((x) => x.txnId === res.transaction.txnId) ? t : [res.transaction, ...t]));
        setCart([]);
        setCoupon(null);
        loadListings().catch(() => {});
        return res.transaction;
      } catch (e) {
        // A definite refusal (stock, price, validation) means the screen is out of date, so reload it.
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) loadListings().catch(() => {});
        throw e;
      }
    },
    [cart, cartCoupon, loadListings]
  );

  const uploadPhoto = useCallback(async (file: File) => {
    const form = new FormData();
    form.append('photo', file);
    const res = await api<{ url: string }>('POST', '/api/uploads', form);
    return res.url;
  }, []);

  const addListing = useCallback(
    async (input: ListingInput) => {
      try {
        const res = await api<{ listing: Listing }>('POST', '/api/products', input);
        await loadListings();
        return { ok: true, listing: res.listing };
      } catch (e) {
        return fail(e);
      }
    },
    [loadListings]
  );

  const updateListing = useCallback(
    async (id: string, input: ListingInput): Promise<Result> => {
      try {
        await api('PUT', `/api/products/${id}`, input);
        await loadListings();
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },
    [loadListings]
  );

  const removeListing = useCallback(
    async (id: string) => {
      try {
        const res = await api<{ deleted: boolean; hidden: boolean }>('DELETE', `/api/products/${id}`);
        setSaved((s) => s.filter((x) => x !== id));
        setCart((c) => c.filter((l) => l.listingId !== id));
        await loadListings();
        return { ok: true, hidden: res.hidden };
      } catch (e) {
        return fail(e);
      }
    },
    [loadListings]
  );

  const setListingHidden = useCallback(
    async (id: string, hidden: boolean): Promise<Result> => {
      try {
        await api('PATCH', `/api/products/${id}/visibility`, { isActive: !hidden });
        await loadListings();
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },
    [loadListings]
  );

  const markCollected = useCallback(
    async (purchaseId: string) => {
      await api('PATCH', `/api/transactions/items/${purchaseId}/collected`, {});
      await loadTransactions();
    },
    [loadTransactions]
  );

  const toggleSave = useCallback((listingId: string) => {
    setSaved((s) => (s.includes(listingId) ? s.filter((x) => x !== listingId) : [...s, listingId]));
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      user, booting, listings, transactions, saved, cart, cartCoupon,
      login, verify, logout, updateDetails, refreshListings: loadListings, refreshTransactions: loadTransactions, addToCart, setCartQuantity, removeFromCart, setCartCoupon,
      checkout, uploadPhoto, addListing, updateListing, removeListing, setListingHidden, markCollected, toggleSave
    }),
    [user, booting, listings, transactions, saved, cart, cartCoupon, login, verify, logout, updateDetails, loadListings, loadTransactions, addToCart, setCartQuantity, removeFromCart, setCartCoupon, checkout, uploadPhoto, addListing, updateListing, removeListing, setListingHidden, markCollected, toggleSave]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
