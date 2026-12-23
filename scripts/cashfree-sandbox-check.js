// REAL test against Cashfree's SANDBOX (test money only). Needs your sandbox keys in .env. Run:  npm run sandbox:check
// It creates one test order and reads it back. It never prints your keys. It does not make a payment.
const crypto = require('crypto');
const { paymentEnvironment } = require('../src/utils/environment'), cf = require('../src/services/payments/cashfree');
(async () => {
  if (paymentEnvironment() !== 'sandbox') { console.error('Refusing to run: this check only works in sandbox mode (CASHFREE_ENV=sandbox, and NODE_ENV not production).'); process.exit(1); }
  if (!cf.isConfigured()) { console.error('Missing CASHFREE_SANDBOX_CLIENT_ID / CASHFREE_SANDBOX_CLIENT_SECRET in your .env file.'); process.exit(1); }
  const orderId = 'CHECK' + crypto.randomBytes(6).toString('hex');
  try {
    const o = await cf.createOrder({ orderId, amountPaise: 4900, customerId: 'Ccheck' + crypto.randomBytes(4).toString('hex'), phone: '9999999999', returnUrl: (process.env.BASE_URL || 'http://localhost:3000') + '/?order=' + orderId, notifyUrl: null, note: 'MindScope sandbox check' });
    console.log('1. Cashfree accepted the test order and returned a payment session:', !!o.sessionRef);
    const f = await cf.fetchOrder(orderId);
    console.log('2. Read it back: status =', f.orderStatus, '| amount (paise) =', f.amountPaise, '| currency =', f.currency, '| payments so far =', f.payments.length);
    console.log(f.amountPaise === 4900 && f.currency === 'INR' ? 'RESULT: sandbox connection works.' : 'RESULT: amount/currency came back unexpected: do not go live.');
  } catch (e) { console.error('FAILED:', e.message, e.status ? `(HTTP ${e.status}${e.code ? ', ' + e.code : ''})` : ''); process.exit(1); }
})();
