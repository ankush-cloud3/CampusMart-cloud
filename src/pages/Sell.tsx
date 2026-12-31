import { ChangeEvent, FormEvent, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ImagePlus, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { CATEGORIES } from '../lib/categories';
import { colleges } from '../data/colleges';
import { ListingCategory, ListingCondition } from '../types';
import { inr } from '../lib/format';
import { errorMessage } from '../lib/api';

// The server accepts at most 2 photos per listing (see server/src/validation.js).
const MAX_PHOTOS = 2;
const CONDITIONS: ListingCondition[] = ['Like New', 'Good', 'Fair', 'Heavily Used'];
const field = 'mt-2 w-full rounded-xl border border-line bg-paper px-4 py-3 text-[15px] outline-none focus:border-forest focus:ring-2 focus:ring-forest/20';
const fieldError = 'mt-1 text-xs font-medium text-terracotta';

// Used for both "sell an item" and "edit my listing". Every field is checked here for quick feedback
// and again on the server, which has the final say.
export function Sell() {
  const { id } = useParams();
  const { user, listings, addListing, updateListing, uploadPhoto } = useStore();
  const navigate = useNavigate();
  const existing = id ? listings.find((l) => l.id === id) : undefined;

  const college = colleges.find((c) => c.id === user?.collegeId);
  const spots = college?.campusSpots ?? ['Main Gate'];

  const [title, setTitle] = useState(existing?.title ?? '');
  const [category, setCategory] = useState<ListingCategory>(existing?.category ?? 'Electronics');
  const [condition, setCondition] = useState<ListingCondition>(existing?.condition ?? 'Good');
  const [price, setPrice] = useState(existing ? String(existing.price) : '');
  const [original, setOriginal] = useState(existing ? String(existing.originalPrice) : '');
  const [quantity, setQuantity] = useState(existing ? String(existing.totalStock ?? existing.quantity) : '1');
  const [pickup, setPickup] = useState(existing?.campusPickupSpot ?? spots[0]);
  const [description, setDescription] = useState(existing?.description ?? '');
  // undefined = keep the current photos, otherwise the full list of photo URLs for this listing
  const [photos, setPhotos] = useState<string[] | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  if (id && (!existing || existing.seller.id !== user?.id)) return <Navigate to="/profile?tab=listings" replace />;

  const current = photos ?? existing?.images ?? [];

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    setError('');
    const room = MAX_PHOTOS - current.length;
    if (files.length > room) setError(`You can add up to ${MAX_PHOTOS} photos. Extra files were skipped.`);
    const added: string[] = [];
    setUploading(true);
    try {
      for (const f of files.slice(0, room)) {
        if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setError('Photos must be JPEG, PNG or WebP images.'); continue; }
        if (f.size > 3 * 1024 * 1024) { setError('Each photo must be under 3 MB.'); continue; }
        added.push(await uploadPhoto(f));
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      if (added.length) setPhotos([...current, ...added]);
      setUploading(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const f: Record<string, string> = {};
    const p = Number(price);
    const o = Number(original) || p;
    const q = Number(quantity);
    if (title.trim().length < 4) f.title = 'Give your item a clear title (at least 4 characters).';
    if (!p || p <= 0) f.price = 'Enter a price.';
    else if (p > 500000) f.price = 'Price cannot be more than ₹5,00,000.';
    if (p && o < p) f.originalPrice = 'The original price should not be lower than your price.';
    if (!Number.isInteger(q) || q < 1 || q > 99) f.quantity = 'Quantity must be between 1 and 99.';
    setFields(f);
    if (Object.keys(f).length) return;

    const images = current;
    const input = { title: title.trim(), description: description.trim() || 'Listed on CampusMart.', price: p, originalPrice: o, category, condition, pickupSpot: pickup, quantity: q, images };
    setSaving(true);
    const res = existing ? await updateListing(existing.id, input) : await addListing(input);
    setSaving(false);
    if (!res.ok) {
      setFields(res.fields ?? {});
      return setError(res.error ?? 'Could not save the listing.');
    }
    navigate(existing ? `/item/${existing.id}` : `/item/${(res as { listing?: { id: string } }).listing?.id}`);
  };

  return (
    <div className="mx-auto max-w-5xl px-5 md:px-8 pt-10 pb-24">
      <p className="text-sm text-muted">{existing ? 'Manage listing' : 'New listing'}</p>
      <h1 className="mt-2 font-display text-4xl">{existing ? 'Edit your listing' : 'Sell an item'}</h1>
      <p className="mt-2 text-muted">Only students at {college?.shortName ?? 'your college'} can see this.</p>

      <form onSubmit={submit} className="mt-10 grid lg:grid-cols-[320px_1fr] gap-10" noValidate>
        <div>
          <p className="text-sm font-medium">Photos <span className="font-normal text-muted">({current.length}/{MAX_PHOTOS})</span></p>
          <div className="mt-2 grid grid-cols-2 gap-3">
            {Array.from({ length: MAX_PHOTOS }).map((_, k) => {
              const src = current[k];
              if (src)
                return (
                  <div key={k} className="relative aspect-square overflow-hidden rounded-2xl border border-line bg-paper">
                    <img src={src} alt={`Photo ${k + 1}`} className="h-full w-full object-cover" />
                    {k === 0 && <span className="absolute bottom-2 left-2 rounded-full bg-ink/70 px-2.5 py-0.5 text-[11px] font-semibold text-cream">Cover</span>}
                    <button type="button" onClick={() => setPhotos(current.filter((_, j) => j !== k))} className="absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-full bg-cream text-ink hover:bg-paper" aria-label={`Remove photo ${k + 1}`}>
                      <X size={14} />
                    </button>
                  </div>
                );
              const isNext = k === current.length;
              return (
                <div key={k} className={`relative grid aspect-square place-items-center rounded-2xl border border-dashed p-3 text-center ${isNext ? 'border-ink/30 bg-paper' : 'border-line/60 bg-paper/40'}`}>
                  <div className="text-muted">
                    <ImagePlus size={26} className={`mx-auto ${isNext ? 'text-forest' : 'opacity-40'}`} />
                    {isNext && <p className="mt-2 text-sm font-medium text-ink">{uploading ? 'Uploading…' : current.length === 0 ? 'Add photos' : 'Add another'}</p>}
                  </div>
                  {isNext && <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={onFiles} disabled={uploading} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Upload photos" />}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted">Optional. JPEG, PNG or WebP, up to 3 MB each. You can pick more than one file at once.</p>
          {fields.images && <p className={fieldError}>{fields.images}</p>}
        </div>

        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium">Title<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} placeholder="Casio fx-991ES calculator" className={field} /></label>
            {fields.title && <p className={fieldError}>{fields.title}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="block text-sm font-medium">Category<select value={category} onChange={(e) => setCategory(e.target.value as ListingCategory)} className={field}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="block text-sm font-medium">Condition<select value={condition} onChange={(e) => setCondition(e.target.value as ListingCondition)} className={field}>{CONDITIONS.map((c) => <option key={c}>{c}</option>)}</select></label>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium">Your price (₹)<input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="950" className={field} /></label>
              {fields.price && <p className={fieldError}>{fields.price}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium">Original price (₹)<input inputMode="numeric" value={original} onChange={(e) => setOriginal(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="1595" className={field} /></label>
              {fields.originalPrice && <p className={fieldError}>{fields.originalPrice}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium">Quantity<input inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="1" className={field} /></label>
              {fields.quantity && <p className={fieldError}>{fields.quantity}</p>}
            </div>
          </div>
          {Number(price) > 0 && Number(original) > Number(price) && (
            <p className="text-sm font-medium text-forest">Buyers see {Math.round((1 - Number(price) / Number(original)) * 100)}% off, at {inr(Number(price))}</p>
          )}

          <label className="block text-sm font-medium">Campus pickup spot<select value={pickup} onChange={(e) => setPickup(e.target.value)} className={field}>{spots.map((s) => <option key={s}>{s}</option>)}</select></label>

          <label className="block text-sm font-medium">Description<textarea rows={4} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Condition, what's included, how long you used it" className={field + ' resize-none'} /></label>

          {error && <p className="text-sm font-medium text-terracotta">{error}</p>}

          <button type="submit" disabled={saving || uploading} className="w-full rounded-full bg-forest py-3.5 font-semibold text-cream hover:bg-forest-deep transition-colors disabled:opacity-60">
            {saving ? 'Saving…' : existing ? 'Save changes' : 'Publish listing'}
          </button>
        </div>
      </form>
    </div>
  );
}
