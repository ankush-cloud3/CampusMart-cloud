import { existsSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { collegeById } from './colleges.js';
import { parseJson } from './db.js';

export function availableImage(url) {
  if (!url?.startsWith('/uploads/')) return url ?? null;
  const filename = path.posix.basename(url);
  return url === '/uploads/' + filename && existsSync(path.join(config.uploadDir, filename)) ? url : null;
}

export const toUser = (u) => ({
  id: String(u.user_id),
  name: u.full_name,
  email: u.email,
  collegeId: u.college_id,
  collegeName: collegeById(u.college_id)?.name ?? 'Your college',
  branch: u.branch,
  hostel: u.hostel,
  detailsUpdatedAt: u.details_updated_at ? new Date(u.details_updated_at).toISOString() : null
});

const statusOf = (p) => (!p.is_active ? 'Hidden' : p.stock === 0 ? 'Sold' : Number(p.available_stock) === 0 ? 'Reserved' : 'Available');

// Expects a products row joined with: category_name, seller_name, seller_college_id, seller_branch, seller_hostel, images (array)
export const toListing = (p) => {
  const college = collegeById(p.college_id);
  return {
    id: String(p.product_id),
    title: p.title,
    description: p.description,
    price: p.price,
    originalPrice: p.original_price,
    category: p.category_name,
    condition: p.condition_label,
    status: statusOf(p),
    collegeId: p.college_id,
    collegeName: college?.name ?? '',
    campusPickupSpot: p.pickup_spot,
    seller: {
      id: String(p.seller_id),
      name: p.seller_name,
      collegeId: p.seller_college_id,
      collegeName: collegeById(p.seller_college_id)?.shortName ?? '',
      branch: p.seller_branch,
      hostelOrArea: p.seller_hostel || 'Campus',
      isVerified: true,
      rating: p.seller_rating ?? null,
      ratingIsDemo: Boolean(p.rating_is_demo),
      reviewCount: Number(p.review_count ?? 0)
    },
    images: p.images ?? [],
    quantity: Number(p.available_stock ?? p.stock),
    totalStock: p.stock,
    specs: parseJson(p.specs, {}),
    tags: parseJson(p.tags, []),
    postedAt: new Date(p.created_at).toISOString()
  };
};

export const AVAILABLE_STOCK = `GREATEST(0, CAST(p.stock AS SIGNED) - (SELECT COALESCE(SUM(r.quantity),0)
  FROM reservations r WHERE r.product_id=p.product_id AND r.state='reserved' AND r.expires_at>NOW()))`;

export const PRODUCT_SELECT = `
  SELECT p.*, ${AVAILABLE_STOCK} AS available_stock, c.name AS category_name,
         u.full_name AS seller_name, u.college_id AS seller_college_id, u.branch AS seller_branch, u.hostel AS seller_hostel, COALESCE(sr.rating, demo.rating) AS seller_rating,
         (sr.rating IS NULL AND demo.rating IS NOT NULL) AS rating_is_demo, sr.review_count
  FROM products p
  JOIN categories c ON c.category_id = p.category_id
  JOIN users u ON u.user_id = p.seller_id
  LEFT JOIN (
    SELECT r.seller_id, ROUND(AVG(rv.rating),1) AS rating, COUNT(*) AS review_count
    FROM seller_reviews rv JOIN reservations r ON r.id=rv.reservation_id
    GROUP BY r.seller_id
  ) sr ON sr.seller_id=p.seller_id
  LEFT JOIN demo_seller_ratings demo ON demo.seller_id=p.seller_id`;

// Attaches ordered image URLs to product rows with one extra query.
export async function withImages(conn, rows) {
  if (rows.length === 0) return rows;
  const ids = rows.map((r) => r.product_id);
  const [imgs] = await conn.query('SELECT product_id, image_url FROM product_images WHERE product_id IN (?) ORDER BY product_id, position', [ids]);
  const map = new Map();
  for (const i of imgs) {
    const url = availableImage(i.image_url);
    if (url) (map.get(i.product_id) ?? map.set(i.product_id, []).get(i.product_id)).push(url);
  }
  return rows.map((r) => ({ ...r, images: map.get(r.product_id) ?? [] }));
}
