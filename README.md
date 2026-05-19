# Payment API (Razorpay + MongoDB) — Railway

This service replaces Supabase Edge Functions for creating Razorpay orders, verifying signatures, and storing payment rows plus optional server-side credit totals in MongoDB.

## Flow

1. **App** calls `POST /api/payments/create-order` with `{ amount, currency, device_id }` (amount in **paise**).
2. Server creates an order via Razorpay and returns `order_id`.
3. User pays in the Razorpay checkout (same as today).
4. **App** calls `POST /api/payments/verify` with `razorpay_*` fields from checkout plus `device_id`.
5. Server verifies HMAC, fetches the order from Razorpay, inserts a **Payment** document (idempotent on `razorpay_payment_id`), increments **Wallet.credits** for that `device_id`.

## Environment variables (Railway)

| Variable | Description |
|----------|-------------|
| `MONGODB_URI` | MongoDB connection string (Railway Mongo plugin or Atlas). |
| `RAZORPAY_KEY_ID` | Same family as `EXPO_PUBLIC_RAZORPAY_KEY_ID` in the app (test/live). |
| `RAZORPAY_KEY_SECRET` | **Server only** — from Razorpay dashboard. |
| `PAYMENT_API_SECRET` | Long random string; app sends `Authorization: Bearer <value>`. |
| `PORT` | Set automatically by Railway; defaults to `8080` locally. |

## Local run

```bash
cd server
cp .env.example .env
# edit .env
npm install
npm run dev
```

## Railway deploy

1. New **Project** → **Deploy from GitHub** (or CLI) pointing at this repo.
2. Set **Root Directory** to `server`.
3. Add variables above; provision **MongoDB** or paste Atlas URI into `MONGODB_URI`.
4. Start command: `npm start` (default).

Public URL example: `https://your-service.up.railway.app`.

## Wire the Expo app

In the project root `.env` (then restart Metro with cache clear, e.g. `bunx expo start -c`):

| Variable | Example | Notes |
|----------|---------|--------|
| `EXPO_PUBLIC_PAYMENT_API_URL` | `https://your-service.up.railway.app` | No trailing slash. |
| `EXPO_PUBLIC_PAYMENT_API_SECRET` | same as server `PAYMENT_API_SECRET` | Embedded in the client bundle (same tradeoff as exposing Supabase anon key). |
| `EXPO_PUBLIC_RAZORPAY_KEY_ID` | `rzp_test_…` or `rzp_live_…` | Must match the **same** Razorpay mode as `RAZORPAY_KEY_ID` on the server. |

When **both** `EXPO_PUBLIC_PAYMENT_API_URL` and `EXPO_PUBLIC_PAYMENT_API_SECRET` are set, `paymentService` uses Railway automatically. If they are unset, it falls back to Supabase Edge Functions (`create-razorpay-order`, `verify-razorpay-payment`).

For EAS builds you can also set `extra.paymentApiUrl` and `extra.paymentApiSecret` in `app.json` if you prefer not to use `.env`.

**Note:** Credits are still applied on-device via `aiCreditsService` after verify. The server also keeps `Wallet` in MongoDB; adjust one side if you want a single source of truth.

## Razorpay dashboard

- Enable the payment methods you need (UPI, cards).
- Use **test keys** until production is verified.
- Optionally configure **Webhooks** (`payment.captured`) for reconciliation; this server uses checkout verification only (same pattern as your Supabase function).
