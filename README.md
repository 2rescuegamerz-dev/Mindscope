# MindScope (Stage 2: Cashfree payments)

20 timed questions (free) -> pay Rs 49 -> estimated IQ range, area scores and career fields. English + Hindi.

## Run on your computer
1. Node.js 22.13 or newer. `npm install`
2. Copy `.env.example` to `.env`. (If your old `.env` has a `PAYMENT_MODE=` line, delete it: fake payments no longer exist.)
3. `npm start` and open http://localhost:3000. `npm test` runs all tests (they use a local FAKE Cashfree, no keys needed).
4. Payments are CLOSED until you set `PAYMENT_GATEWAYS=cashfree` and add Cashfree SANDBOX keys. See DEPLOY.md.

## How payments are protected
- The price is set on the server. The browser only sends phone, optional email and (if two gateways are on) the gateway choice.
- A report unlocks only after the SERVER asks Cashfree for the order and its payments and everything matches: order PAID, a successful
  payment, amount = Rs 49 and currency = INR. The redirect back to the site and webhook bodies are only hints.
- Webhooks must carry a valid Cashfree signature (HMAC-SHA256 over the raw body). Repeated deliveries are harmless.
- Every payment attempt is stored (table `payments`). A second successful payment for one report is kept as `DUPLICATE_PAID` and can be refunded; it is never discarded.
- Every order remembers `sandbox` or `production`. Only orders from the mode the server is currently in can unlock reports.
- Refunds are made by the owner with the admin API (below) and tracked in table `refunds`.

## Owner tools (need ADMIN_KEY, sent as header `x-admin-key`)
- `GET /api/admin/stats` visits, paid orders, refunds, and what needs attention (duplicates to refund, mismatches).
- `GET /api/admin/orders?state=DUPLICATE_PAID` list orders (phone numbers are masked).
- `POST /api/admin/refunds` body `{"orderId":"MS...","reason":"...","amountPaise":4900}` (amount optional = whatever is left).
- `GET /api/admin/refunds/REFUND_ID` re-checks the refund with Cashfree and shows its status.
- `POST /api/admin/orders/ORDER_ID/verify` re-checks an order with Cashfree (for MISMATCH or stuck orders).

## Scripts
- `npm run backup` safe copy of the database into `data/backups/`.
- `npm run sandbox:check` REAL call to Cashfree sandbox with your test keys (creates and reads back one test order).

## Other features
Estimated IQ range heuristic (`IQ_MODEL` in `src/config.js`, not calibrated on real users), time-weighted scoring, results by email, Hindi/English, owner funnel stats.
Legal pages in `public/` still contain [BRACKETED] placeholders and are updated in a later stage.
