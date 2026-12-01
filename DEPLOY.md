# Cashfree setup, sandbox testing and Render deployment (Stage 2)

PhonePe, the legal pages and the final onboarding checklists come in later stages.

## A. Before you update anything
1. Stop the server. Copy `data/mindscope.db` and your `.env` somewhere safe.
2. The new version ALSO makes an automatic backup the first time it opens an old database
   (`data/backups/pre-migration-v2-....db`; on Render `/var/data/backups/`). Nothing is deleted or reset.
3. Old orders (from the removed fake/mock payments) stay in the database but can never unlock a report.

## B. Environment variables
| Variable | Meaning |
|---|---|
| `PAYMENT_GATEWAYS` | Gateways that are ON. Empty = payments closed (site still works). Now: `cashfree` |
| `PAYMENT_DEFAULT_GATEWAY` | Preselected gateway. `cashfree` |
| `CASHFREE_ENV` | `sandbox` (test money) or `production` (real money) |
| `CASHFREE_SANDBOX_CLIENT_ID` / `_SECRET` | Test keys. Your computer, or a private test deployment |
| `CASHFREE_PRODUCTION_CLIENT_ID` / `_SECRET` | Live keys. ONLY on the live site (Render dashboard) |
| `BASE_URL` | Your website address. Must be `https://...` on a live site (Cashfree needs https for webhooks) |
| `ALLOW_SANDBOX_PAYMENTS` | `1` only for a private sandbox test on Render. Remove before launch |
| `AUTO_REFUND_DUPLICATES` | `1` = refund accidental second payments automatically (default off) |
| `ADMIN_KEY` | 16+ random characters; protects stats and refunds |
| `CASHFREE_API_VERSION` | Optional. Default `2026-01-01` |
| `PAYMENT_MODE` | REMOVED. Delete it from `.env` if present (`mock` makes the server refuse to start) |

The server refuses to start (with a plain-English reason) if: production keys are used outside a live site; sandbox is used on a live site without `ALLOW_SANDBOX_PAYMENTS=1`; sandbox and production keys are both present; keys or `BASE_URL` are missing; `BASE_URL` is not https on a live site.

## C. Cashfree account (you do this; never paste keys into a chat)
1. Create a Cashfree Payments account (cashfree.com). The dashboard gives TEST (sandbox) API keys straight away.
2. Dashboard > Developers > API keys > copy the TEST App ID and Secret into `.env` as `CASHFREE_SANDBOX_CLIENT_ID` / `_SECRET`.
3. Set `PAYMENT_GATEWAYS=cashfree` in `.env`.
4. Run `npm run sandbox:check`. It makes one REAL call to Cashfree's sandbox and tells you if the connection works.
5. Run `npm start` and complete a test payment using the test payment details on Cashfree's testing page. You will see a TEST MODE notice on the pay screen.
6. Going live later: Cashfree must activate your business account (KYC) and you must whitelist your website domain for checkout in the dashboard. Then create PRODUCTION keys.

Webhooks only work with a public https address, so they cannot reach `http://localhost`. On your computer the site still confirms payments by asking Cashfree when the customer returns. To test webhooks, use a private sandbox deployment (section D).
Webhook address to enter in the Cashfree dashboard: `https://YOUR-SITE/api/payments/webhook/cashfree`

## D. Render
1. Put the code on GitHub (private repo). `.env`, `data/*.db` and `data/backups/` are already git-ignored.
2. Existing service: push to GitHub; Render redeploys. Your current settings keep working and payments stay CLOSED until you set `PAYMENT_GATEWAYS`.
3. Private sandbox test on Render: set `PAYMENT_GATEWAYS=cashfree`, `CASHFREE_ENV=sandbox`, `ALLOW_SANDBOX_PAYMENTS=1`, `BASE_URL=https://your-site`, the two SANDBOX keys, and `ADMIN_KEY`. Do not share the site link or run ads while this is on.
4. Add the webhook address in the Cashfree dashboard and test: success, failure, closing the payment window, and a refund.
5. Go live: remove the SANDBOX variables and `ALLOW_SANDBOX_PAYMENTS`; set `CASHFREE_ENV=production`, add the PRODUCTION keys, whitelist the domain, switch webhooks to your live credentials. Pay Rs 49 yourself once, then refund yourself.
6. Reports unlocked during sandbox tests lock again after you switch to production (by design).

## E. Refunds and duplicates
`GET /api/admin/stats` shows `needsAttention`. For a duplicate or a customer refund:
`curl -X POST https://YOUR-SITE/api/admin/refunds -H "x-admin-key: YOUR_ADMIN_KEY" -H "Content-Type: application/json" -d '{"orderId":"MSxxxx","reason":"duplicate payment"}'`
Then `GET /api/admin/refunds/RFxxxx` to check its status. A fully refunded report stops being accessible.
