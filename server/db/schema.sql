-- CampusMart schema: 5 tables linked by keys (users, categories, products, product_images, purchases).
-- Works on MySQL 8.0.16+ (Cloud SQL) and MariaDB 10.5+. CHECK constraints enforce the rules inside the database,
-- so bad data is rejected even if it bypasses the API.

CREATE TABLE IF NOT EXISTS users (
  user_id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name          VARCHAR(100) NOT NULL,
  email              VARCHAR(254) NOT NULL,
  password_hash      VARCHAR(100) NOT NULL,
  college_id         VARCHAR(20)  NOT NULL,
  branch             VARCHAR(120) NOT NULL DEFAULT '',
  hostel             VARCHAR(120) NOT NULL DEFAULT '',
  details_updated_at DATETIME NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_email (email),
  CONSTRAINT chk_users_name  CHECK (CHAR_LENGTH(TRIM(full_name)) >= 2),
  CONSTRAINT chk_users_email CHECK (email LIKE '%_@_%.%' AND BINARY email = LOWER(email))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS categories (
  category_id TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(40) NOT NULL,
  PRIMARY KEY (category_id),
  UNIQUE KEY uq_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS products (
  product_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  seller_id      INT UNSIGNED NOT NULL,
  category_id    TINYINT UNSIGNED NOT NULL,
  title          VARCHAR(150) NOT NULL,
  description    TEXT NOT NULL,
  price          DECIMAL(10,2) NOT NULL,
  original_price DECIMAL(10,2) NOT NULL,
  stock          INT UNSIGNED NOT NULL DEFAULT 1,
  is_active      TINYINT(1) NOT NULL DEFAULT 1,           -- 1 = shown, 0 = hidden by the seller
  condition_label VARCHAR(20) NOT NULL,
  college_id     VARCHAR(20) NOT NULL,
  pickup_spot    VARCHAR(120) NOT NULL,
  specs          JSON NULL,
  tags           JSON NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (product_id),
  KEY ix_products_college_active (college_id, is_active, created_at),
  KEY ix_products_category (category_id),
  KEY ix_products_seller (seller_id),
  CONSTRAINT fk_products_seller   FOREIGN KEY (seller_id)   REFERENCES users (user_id)       ON DELETE RESTRICT,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories (category_id) ON DELETE RESTRICT,
  CONSTRAINT chk_products_title     CHECK (CHAR_LENGTH(TRIM(title)) >= 4),
  CONSTRAINT chk_products_price     CHECK (price > 0 AND price <= 500000),
  CONSTRAINT chk_products_original  CHECK (original_price >= price),
  CONSTRAINT chk_products_stock     CHECK (stock <= 999),
  CONSTRAINT chk_products_active    CHECK (is_active IN (0, 1)),
  CONSTRAINT chk_products_condition CHECK (condition_label IN ('Like New', 'Good', 'Fair', 'Heavily Used'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS product_images (
  image_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id INT UNSIGNED NOT NULL,
  image_url  VARCHAR(500) NOT NULL,
  position   TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (image_id),
  UNIQUE KEY uq_image_slot (product_id, position),
  CONSTRAINT fk_images_product FOREIGN KEY (product_id) REFERENCES products (product_id) ON DELETE CASCADE,
  CONSTRAINT chk_images_position CHECK (position IN (1, 2))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per product bought. A cart checkout writes several rows sharing one txn_id.
-- request_id is UNIQUE, so the same click sent twice can never create a second purchase.
-- service_fee / tax_amount / discount_amount belong to the whole payment and are stored on its first row only.
CREATE TABLE IF NOT EXISTS purchases (
  purchase_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id      VARCHAR(100) NOT NULL,
  txn_id          VARCHAR(20)  NOT NULL,
  buyer_id        INT UNSIGNED NOT NULL,
  product_id      INT UNSIGNED NOT NULL,
  quantity        INT UNSIGNED NOT NULL,
  unit_price      DECIMAL(10,2) NOT NULL,
  total_amount    DECIMAL(12,2) AS (quantity * unit_price) STORED,
  service_fee     DECIMAL(8,2) NOT NULL DEFAULT 0,
  tax_amount      DECIMAL(8,2) NOT NULL DEFAULT 0,
  discount_amount DECIMAL(8,2) NOT NULL DEFAULT 0,
  coupon_code     VARCHAR(20) NULL,
  payment_method  VARCHAR(12) NOT NULL,
  collected       TINYINT(1) NOT NULL DEFAULT 0,
  purchased_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (purchase_id),
  UNIQUE KEY uq_purchases_request (request_id),
  KEY ix_purchases_txn (txn_id),
  KEY ix_purchases_buyer (buyer_id, purchased_at),
  KEY ix_purchases_product (product_id),
  CONSTRAINT fk_purchases_buyer   FOREIGN KEY (buyer_id)   REFERENCES users (user_id)       ON DELETE RESTRICT,
  CONSTRAINT fk_purchases_product FOREIGN KEY (product_id) REFERENCES products (product_id) ON DELETE RESTRICT,
  CONSTRAINT chk_purchases_qty     CHECK (quantity > 0),
  CONSTRAINT chk_purchases_price   CHECK (unit_price > 0),
  CONSTRAINT chk_purchases_method  CHECK (payment_method IN ('upi', 'card', 'netbanking'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS verified_mailboxes (
  user_id INT UNSIGNED PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  verified_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS email_challenges (
  email VARCHAR(254) PRIMARY KEY,
  challenge_id CHAR(36) UNIQUE,
  user_id INT UNSIGNED,
  signup_name VARCHAR(100),
  signup_hash VARCHAR(100),
  code_hash BINARY(32),
  attempts TINYINT UNSIGNED,
  sent_at DATETIME,
  expires_at DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS password_recovery (
  user_id INT UNSIGNED PRIMARY KEY,
  code_hash BINARY(32),
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME,
  sent_at DATETIME,
  window_start DATETIME,
  send_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  session_version INT UNSIGNED NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS conversations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NULL,
  title VARCHAR(150) NOT NULL,
  buyer_id INT UNSIGNED NOT NULL,
  seller_id INT UNSIGNED NOT NULL,
  UNIQUE KEY buyer_listing (buyer_id,product_id),
  INDEX (seller_id),
  FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE SET NULL,
  FOREIGN KEY (buyer_id) REFERENCES users(user_id),
  FOREIGN KEY (seller_id) REFERENCES users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS chat_messages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT UNSIGNED NOT NULL,
  sender_id INT UNSIGNED NOT NULL,
  body VARCHAR(2000) NOT NULL,
  sent_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
  read_at TIMESTAMP(3) NULL,
  INDEX conversation_messages (conversation_id,id),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id),
  FOREIGN KEY (sender_id) REFERENCES users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS chat_offers (
  message_id INT UNSIGNED PRIMARY KEY,
  conversation_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  expires_at DATETIME NOT NULL,
  withdrawn BOOLEAN NOT NULL DEFAULT FALSE,
  INDEX (conversation_id),
  FOREIGN KEY (message_id) REFERENCES chat_messages(id),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id),
  CHECK (quantity > 0 AND unit_price > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reservations (
  id CHAR(36) PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  title VARCHAR(150) NOT NULL,
  buyer_id INT UNSIGNED NOT NULL,
  seller_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  pickup_spot VARCHAR(120) NOT NULL,
  offer_id INT UNSIGNED UNIQUE,
  state VARCHAR(16) NOT NULL DEFAULT 'reserved',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  INDEX stock_holds (product_id,state,expires_at),
  INDEX (buyer_id),
  INDEX (seller_id),
  FOREIGN KEY (product_id) REFERENCES products(product_id),
  FOREIGN KEY (buyer_id) REFERENCES users(user_id),
  FOREIGN KEY (seller_id) REFERENCES users(user_id),
  FOREIGN KEY (offer_id) REFERENCES chat_offers(message_id),
  CHECK (quantity > 0 AND unit_price > 0 AND buyer_id <> seller_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS booking_handoffs (
  reservation_id CHAR(36) PRIMARY KEY,
  pin_nonce BINARY(32) NULL,
  attempts_left TINYINT UNSIGNED NOT NULL DEFAULT 5,
  last_emailed_at DATETIME,
  rotated_at DATETIME,
  purchase_id INT UNSIGNED UNIQUE,
  FOREIGN KEY (reservation_id) REFERENCES reservations(id),
  FOREIGN KEY (purchase_id) REFERENCES purchases(purchase_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS accepted_chat_offers (
  conversation_id INT UNSIGNED PRIMARY KEY,
  offer_id INT UNSIGNED NOT NULL UNIQUE,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id),
  FOREIGN KEY (offer_id) REFERENCES chat_offers(message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS booking_verifications (
  reservation_id CHAR(36) PRIMARY KEY,
  verified_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (reservation_id) REFERENCES booking_handoffs(reservation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS booking_meetups (
  id CHAR(36) PRIMARY KEY,
  reservation_id CHAR(36) NOT NULL,
  proposed_by INT UNSIGNED NOT NULL,
  occurs_at_ms BIGINT UNSIGNED NOT NULL,
  pickup_spot VARCHAR(120) NOT NULL,
  status ENUM('pending','confirmed','replaced') NOT NULL DEFAULT 'pending',
  INDEX (reservation_id,status),
  FOREIGN KEY (reservation_id) REFERENCES reservations(id),
  FOREIGN KEY (proposed_by) REFERENCES users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS availability_alerts (
  product_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  status ENUM('watching','unread','read') NOT NULL DEFAULT 'watching',
  notified_at DATETIME NULL,
  PRIMARY KEY (product_id,user_id),
  INDEX (user_id,status),
  INDEX (status,product_id),
  FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS seller_reviews (
  reservation_id CHAR(36) PRIMARY KEY,
  rating TINYINT UNSIGNED NOT NULL,
  comment VARCHAR(500) NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (reservation_id) REFERENCES reservations(id),
  CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Optional ratings for local demonstrations. Real reviews live in seller_reviews.
CREATE TABLE IF NOT EXISTS demo_seller_ratings (
  seller_id INT UNSIGNED PRIMARY KEY,
  rating DECIMAL(2,1) NOT NULL,
  FOREIGN KEY (seller_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
