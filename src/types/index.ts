export type ListingCondition = 'Like New' | 'Good' | 'Fair' | 'Heavily Used';

// Available: in stock and shown. Sold: stock reached 0. Hidden: the seller turned it off.
export type ListingStatus = 'Available' | 'Reserved' | 'Sold' | 'Hidden';

export type ListingCategory =
  | 'Textbooks'
  | 'Electronics'
  | 'Cycles & Commute'
  | 'Hostel Essentials'
  | 'Lab & Drafting'
  | 'Audio & Gadgets'
  | 'Fashion & Sports';

export interface College {
  id: string;
  name: string;
  shortName: string;
  city: string;
  campusSpots: string[];
}

export interface SellerInfo {
  id: string;
  name: string;
  collegeId: string;
  collegeName: string;
  branch: string;
  isVerified: boolean;
  rating?: number | null;
  reviewCount?: number;
  hostelOrArea: string;
}

export interface Listing {
  id: string;
  title: string;
  description: string;
  price: number;
  originalPrice: number;
  category: ListingCategory;
  condition: ListingCondition;
  status: ListingStatus;
  collegeId: string;
  collegeName: string;
  campusPickupSpot: string;
  seller: SellerInfo;
  images: string[];
  specs: Record<string, string>;
  tags: string[];
  postedAt: string; // ISO timestamp
  quantity: number;
  totalStock?: number; // units in stock
}

/** The signed-in session. Never contains the password hash. */
export interface User {
  id: string;
  name: string;
  email: string;
  collegeId: string;
  collegeName: string;
  branch: string;
  hostel: string;
  detailsUpdatedAt: string | null;
}

export interface Pricing {
  subtotal: number;
  serviceFee: number;
  tax: number;
  discount: number;
  total: number;
  coupon: string | null;
}

export type PaymentMethod = 'upi' | 'card' | 'netbanking';

export interface TransactionItem {
  purchaseId: string;
  listingId: string;
  title: string;
  image: string;
  category: ListingCategory;
  price: number; // unit price at the time of sale
  quantity: number;
  pickupSpot: string;
  sellerName: string;
  collected: boolean;
}

/** One payment, which can cover several cart items. */
export interface Transaction {
  txnId: string;
  simulatedMeetup?: boolean;
  placedAt: string;
  method: PaymentMethod;
  pricing: Pricing;
  items: TransactionItem[];
}

export interface CartLine {
  listingId: string;
  quantity: number;
}

export type PaymentDetails =
  | { method: 'upi'; upiId: string }
  | { method: 'card'; cardNumber: string; expiry: string; cvv: string }
  | { method: 'netbanking'; bank: string };
