# MindScope MVP (logic first)

Paid (₹49) 20-question timed reasoning screening, English + Hindi. Backend logic is complete; UI polish comes later.

## Run (VS Code terminal)
1. Node.js 22.13 or newer.
2. `npm install`
3. Copy `.env.example` to `.env` (default `PAYMENT_MODE=mock`).
4. `npm start`, open http://localhost:3000. `npm test` runs all tests.
Instagram ad link example: `http://localhost:3000/?utm_source=instagram&utm_campaign=reel1`

## Payment modes
- `mock` (default, development only): a fake TEST payment page with Success/Failure links. Never available in production.
- `phonepe`: real PhonePe PG V2. Put sandbox credentials in `.env`, set `BASE_URL` to a public https URL, and register
  `BASE_URL/api/payments/webhook` plus a webhook username/password in the PhonePe dashboard. Verify the OAuth token URL in
  `src/services/phonepeService.js` against PhonePe's Authorization doc, and complete PhonePe's UAT sign-off before live keys.

## User flow
Landing page -> details (age, interests) -> 20 timed questions (free) -> pay Rs 49 -> results with estimated IQ range and career fields.
Results are locked on the server until payment is confirmed; the questions need no payment.

## How the estimated IQ range works (`src/config.js` IQ_MODEL, `src/engines/scoringEngine.js`)
1. Each question has a difficulty weight (1 / 1.5 / 2 / 2.5). Correct answers earn that weight, lightly adjusted for speed.
2. composite = earned / maximum (0 to 1). IQ = 100 + 15 x (composite - 0.5) / 0.2, clamped to 55-145.
3. The page shows a 10-point range (for example 110-120), never a single number.
This is a heuristic with assumed mean and spread. It is NOT calibrated on real test-takers yet. Change `mean`, `sd`, weights
in `IQ_MODEL` once you have real score data.

## Time factor
The server records when each question is shown and answered. Each difficulty has a limit (45/60/90/120 s); answers after the
limit (+5 s grace) or skipped answers are incorrect. Correct answers get a speed factor from 1.0 (within half the limit) down to 0.5.

## Funnel stats
Set `ADMIN_KEY` in `.env`, then `GET /api/admin/stats` with header `x-admin-key`: visits, starts, paid, completes, revenue.
