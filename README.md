# CampusMart

CampusMart is a campus marketplace for BMSCE students. Students can list second-hand items, negotiate in chat, book a listing, arrange an in-person meetup, and complete the trade with a meetup PIN and a simulated payment.

**Course project** · Cloud Computing elective · BMS College of Engineering

## What CampusMart does

| Feature | How it works |
| --- | --- |
| Student accounts | Sign up with an exact `@bmsce.ac.in` address and verify it with a six-digit code sent through Brevo. Verified students sign in with email and password. Forgot password uses a separate email code and signs out existing sessions after a successful reset. |
| Listings and discovery | Create and manage listings with photos, a price, condition, quantity, and a campus pickup spot. Browse by category, condition, price, or seller rating, and save items for later. |
| Real-time chat | Each buyer and listing has a conversation. The chat shows the listing photo and price, unread counts, and sent and read ticks. Buyers and sellers can propose prices and counteroffers. |
| Booking | Select **Book item** directly or accept an offer first and then book. The booking saves the exact agreed price and holds the chosen quantity for up to 48 hours. Cancellation or expiry releases the hold. |
| Meetup | Either participant can propose a date, time in IST, and campus pickup spot. The other can accept or suggest a change. The agreed meetup appears on both users’ trade cards. |
| Handoff and checkout | The buyer can reveal or email their meetup PIN. The seller verifies it after the in-person handoff. The buyer then selects UPI or Card in the payment simulator, and both participants can open the receipt. |
| Orders and trade progress | Listings, chat, and **Profile → Orders** show the trade stage. **View trade** opens the meetup, PIN, payment, and receipt controls for the signed-in participant. Orders has **Buying** and **Selling** views. |
| Availability alerts | Watch a booked listing to get an in-app alert when a unit becomes available again. |
| Seller reviews | After a completed trade, the buyer can rate the seller from 1 to 5 and leave an optional comment. Editing a review updates the same rating. Browse can filter by the seller’s rating. |

## Trade workflow

1. Open a listing and click **Book item**, or start a chat and negotiate a price.
2. If you negotiate, one participant proposes a price and the other accepts it. The buyer then clicks **Book item**. Accepting an offer saves the price for booking.
3. Open **View trade** to plan the meetup. Check the item in person before the buyer shares the meetup PIN.
4. The seller enters the buyer’s PIN. Once the PIN is verified, **Continue to payment** becomes available to the buyer.
5. The buyer chooses UPI or Card and completes the simulated payment. CampusMart records the payment, updates stock, and generates a receipt for both participants.
6. The buyer can review the seller from the completed trade.

For example, a listing can stay at **₹850** while a buyer and seller agree on **₹740** for one unit. That booking, payment, and receipt all use **₹740**.

The payment simulator records the chosen method and amount locally. No money is transferred, and the checkout asks for no card numbers, CVVs, or UPI IDs.

## Technology

| Layer | Stack |
| --- | --- |
| Frontend | React, TypeScript, Vite, React Router, Tailwind CSS, Motion, and Lucide icons |
| Backend | Node.js, Express, Zod validation, and JSON HTTP APIs |
| Data | MySQL 8 with InnoDB and the `mysql2` driver |
| Live updates | Authenticated WebSockets using `ws`. HTTP and MySQL handle message history and writes. |
| Accounts and email | Bcrypt password hashes, HttpOnly JWT session cookies, and Brevo transactional email |
| Tests | Node.js test runner with a separate MySQL schema and a test mailbox |

## Run on Windows

### 1. Install the prerequisites

- Node.js 20 or later, with npm.
- MySQL Community Server 8 running locally. Note the MySQL username, password, and port. The default MySQL port is `3306`.
- For real email delivery, a Brevo API key and an approved sender address from that account.

Open PowerShell in the CampusMart folder, where `package.json` is located.

### 2. Install dependencies and set up the environment

```powershell
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Edit `.env` and set the values for your machine. Paste the generated value into `JWT_SECRET` and keep it stable between restarts.

| Variable | Local value |
| --- | --- |
| `NODE_ENV` | `development` |
| `PORT` | `4000` for the Express API |
| `CLIENT_ORIGIN` | `http://localhost:3000` for Vite |
| `DB_HOST` and `DB_PORT` | Usually `127.0.0.1` and `3306`. Use the port your MySQL server actually listens on. |
| `DB_USER` and `DB_PASSWORD` | Your local MySQL account. The setup command requires permission to create the project database. |
| `DB_NAME` | `campusmart`, or another local schema name |
| `DB_NAME_TEST` | `campusmart_test` by default. Use a separate schema reserved for tests. |
| `JWT_SECRET` | The random value generated above |
| `EMAIL_API_KEY` | Your Brevo API key |
| `EMAIL_SENDER` | The approved Brevo sender address |

Keep `.env` private. `.env.example` is the shareable template. Automated tests use a test mailbox and do not need Brevo credentials.

### 3. Initialize MySQL and start the app

```powershell
npm.cmd run db:setup
npm.cmd run dev
```

Open [CampusMart on port 3000](http://localhost:3000). Vite proxies API, upload, and WebSocket requests to Express on port 4000. To check that Express can reach MySQL, open the [health endpoint](http://localhost:4000/api/health).

Database setup applies the schema and loads sample catalog data into a fresh database. To try the full browser workflow on a fresh install, use BMSCE mailboxes you control for signup and verification. Use two browser profiles or a regular and a private window for the buyer and seller.

### Run the built frontend locally

Stop the dev command with **Ctrl+C**, then run:

```powershell
npm.cmd run build
npm.cmd run server
```

Open [CampusMart on port 4000](http://localhost:4000). Express serves the compiled frontend and API together.

## Inventory and concurrent booking

A booking holds units until payment, cancellation, or expiry. Available quantity is the physical stock minus the active booking holds. Once payment succeeds, one transaction records the purchase, marks the booking completed, and reduces physical stock.

When three buyers try to book the final unit:

1. Each request enters a MySQL transaction and attempts to lock the same product row with `SELECT … FOR UPDATE`.
2. One request acquires the lock, checks availability, and commits the booking. The other requests wait for the product row lock.
3. Each waiting request rechecks availability after acquiring the lock. Both find that the unit is held and receive `409 Conflict` with `INSUFFICIENT_STOCK`.

The result is **one successful booking and zero units available to book**. Repeating the same booking request returns the saved booking. Retrying payment returns the existing receipt, so a second request cannot reduce stock again or create a duplicate payment.

## API overview

| Area | Endpoints |
| --- | --- |
| Account | `POST /api/auth/signup`, `/verify`, `/login`, `/logout`, `/forgot-password`, `/reset-password` and `GET /api/auth/me` |
| Catalog | `GET /api/products`, `GET /api/products/:id`, `GET /api/products/mine` and `POST /api/uploads`. The catalog API accepts `minSellerRating`. |
| Messages and offers | `/api/chat/conversations` and its messages, read, and offers routes. WebSocket updates use `/api/chat/live`. |
| Bookings and meetups | `/api/reservations` and booking actions for proposals, cancellation, PIN verification, and payment |
| Receipts | `GET /api/transactions` and `GET /api/transactions/:txnId` |
| Availability and reviews | `/api/availability`, `GET /api/sellers/:id/reviews` and `PUT /api/reservations/:id/review` |
| Health | `GET /api/health` |

## Project layout

```text
campusmart/
├── src/                  React pages, UI components, state, and API client
├── public/               Static images and public assets
├── server/
│   ├── src/              Express routes, WebSocket service, and business logic
│   ├── db/               MySQL schema, setup script, and sample catalog data
│   ├── test/             Integration and database tests
│   └── uploads/          Local listing photos
├── shared/               Campus data shared by the frontend and backend
├── index.html            Vite frontend entry
├── vite.config.ts        Frontend and local proxy configuration
├── package.json          Dependencies and run commands
└── .env.example          Environment template
```

MySQL stores accounts, listings, messages, offers, bookings, meetup proposals, alerts, reviews, and purchase history. Uploaded photos live under `server/uploads/` by default. Local SQL backups are archived under `work/backups/`. The `work/` directory, Floci state, database dumps, uploads, and environment secrets are excluded from version control.

## Tests

```powershell
npm.cmd test
```

Use a dedicated `DB_NAME_TEST`. The test command recreates that schema and leaves the application database in place when the names are distinct.

The tests cover signup and recovery, listing and chat permissions, WebSocket updates, offer acceptance, last-unit booking contention, PIN verification, duplicate payment prevention, meetup proposals, availability alerts, and seller reviews.

## Cloud implementation

The next phase will expand this section with Docker and Floci setup, persistent MySQL and upload storage, and end-to-end checks for WebSockets and trades in the containerized environment. The Windows deployment and restart instructions will be documented in that phase.
