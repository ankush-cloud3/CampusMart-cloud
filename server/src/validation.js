import { z } from 'zod';
import { AppError } from './errors.js';

export const CATEGORIES = ['Textbooks', 'Electronics', 'Cycles & Commute', 'Hostel Essentials', 'Lab & Drafting', 'Audio & Gadgets', 'Fashion & Sports'];
export const CONDITIONS = ['Like New', 'Good', 'Fair', 'Heavily Used'];
export const METHODS = ['upi', 'card', 'netbanking'];
export const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank'];

const clean = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ''); // strip control characters
const text = (min, max, label) =>
  z.string({ error: `${label} is required.` }).transform((s) => clean(s).trim()).pipe(z.string().min(min, `${label} must be at least ${min} characters.`).max(max, `${label} must be at most ${max} characters.`));

export const emailSchema = z
  .string({ error: 'Email is required.' })
  .transform((s) => s.trim().toLowerCase())
  .pipe(
    z.string().max(254, 'Email is too long.')
      .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.')
      .regex(/^[^\s@]+@bmsce\.ac\.in$/, 'Use your @bmsce.ac.in student email.')
  );

export const passwordSchema = z
  .string({ error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.')
  .regex(/[A-Za-z]/, 'Password needs at least one letter.')
  .regex(/\d/, 'Password needs at least one number.');

const nameSchema = text(2, 100, 'Name').pipe(z.string().regex(/^[\p{L}][\p{L}\p{M}\s.'-]*$/u, 'Name can only contain letters, spaces, dots, hyphens and apostrophes.'));
const collegeSchema = z.literal('bmsce').default('bmsce');

export const signupSchema = z.object({ name: nameSchema, email: emailSchema, password: passwordSchema, collegeId: collegeSchema }).strict();
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, 'Password is required.').max(72), collegeId: collegeSchema }).strict();
export const updateDetailsSchema = z
  .object({ name: nameSchema, branch: text(0, 120, 'Branch'), hostel: text(0, 120, 'Hostel'), password: z.string().min(1, 'Confirm with your password.').max(72) })
  .strict();

const rupees = (label) =>
  z.number({ error: `${label} must be a number.` }).int(`${label} must be a whole number of rupees.`).positive(`${label} must be more than 0.`).max(500000, `${label} cannot be more than ₹5,00,000.`);

export const productSchema = z
  .object({
    title: text(4, 150, 'Title'),
    description: text(0, 2000, 'Description'),
    price: rupees('Price'),
    originalPrice: rupees('Original price'),
    category: z.enum(CATEGORIES, { error: 'Choose a valid category.' }),
    condition: z.enum(CONDITIONS, { error: 'Choose a valid condition.' }),
    pickupSpot: text(1, 120, 'Pickup spot'),
    quantity: z.number({ error: 'Quantity must be a number.' }).int('Quantity must be a whole number.').min(0, 'Quantity cannot be negative.').max(99, 'Quantity cannot be more than 99.'),
    images: z.array(z.string().max(500)).max(2, 'You can add at most 2 photos.').default([])
  })
  .strict()
  .refine((p) => p.originalPrice >= p.price, { path: ['originalPrice'], message: 'The original price should not be lower than your price.' });

export const visibilitySchema = z.object({ isActive: z.boolean({ error: 'isActive must be true or false.' }) }).strict();

export const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  condition: z.enum(CONDITIONS).optional(),
  minSellerRating: z.coerce.number().min(1).max(5).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  availableOnly: z.enum(['true', 'false']).optional(),
  sort: z.enum(['newest', 'price_low', 'price_high', 'discount']).default('newest'),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0)
});

// ---- Payment (demo gateway: validated and discarded, never stored or logged) ----
const luhn = (num) => {
  let sum = 0;
  let alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if (alt) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    alt = !alt;
  }
  return sum % 10 === 0;
};

const upiPayment = z.object({ method: z.literal('upi'), upiId: z.string().trim().regex(/^[\w.-]{2,}@[A-Za-z][A-Za-z0-9]{1,}$/, 'Enter a valid UPI ID, like name@bank.') }).strict();
const cardPayment = z
  .object({
    method: z.literal('card'),
    cardNumber: z.string().transform((s) => s.replace(/[\s-]/g, '')).pipe(z.string().regex(/^\d{16}$/, 'Card number must be 16 digits.').refine(luhn, 'Card number is not valid.')),
    expiry: z.string().trim().regex(/^(0[1-9]|1[0-2])\s?\/\s?\d{2}$/, 'Expiry should look like MM / YY.'),
    cvv: z.string().regex(/^\d{3}$/, 'CVV must be 3 digits.')
  })
  .strict()
  .superRefine((p, ctx) => {
    const m = /^(\d{2})\s?\/\s?(\d{2})$/.exec(p.expiry);
    if (!m) return;
    const expires = new Date(2000 + Number(m[2]), Number(m[1]), 1); // first day of the month after expiry
    if (expires <= new Date()) ctx.addIssue({ code: 'custom', path: ['expiry'], message: 'This card has expired.' });
  });
const bankPayment = z.object({ method: z.literal('netbanking'), bank: z.enum(BANKS, { error: 'Choose a bank from the list.' }) }).strict();

export const checkoutSchema = z
  .object({
    requestId: z.string({ error: 'requestId is required.' }).uuid('requestId must be a UUID.'),
    items: z
      .array(
        z.object({ productId: z.number().int().positive(), quantity: z.number({ error: 'Quantity must be a number.' }).int('Quantity must be a whole number.').min(1, 'Quantity must be at least 1.').max(99, 'Quantity cannot be more than 99.') }).strict()
      )
      .min(1, 'Your cart is empty.')
      .max(20, 'You can buy at most 20 different items at once.')
      .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, 'The same item appears twice in the cart.'),
    coupon: z.string().trim().max(20).nullable().optional(),
    expectedTotal: z.number().nonnegative().optional(),
    payment: z.discriminatedUnion('method', [upiPayment, cardPayment, bankPayment], { error: 'Choose a payment method.' })
  })
  .strict();

// Parses with a schema and throws one 400 listing every field problem.
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) {
    let key = issue.path.join('.') || '_';
    if (issue.code === 'unrecognized_keys') key = '_';
    if (!fields[key]) fields[key] = issue.code === 'unrecognized_keys' ? `Unexpected field: ${issue.keys.join(', ')}.` : issue.message;
  }
  const first = Object.values(fields)[0];
  throw new AppError(400, 'VALIDATION_ERROR', first, { fields });
}
