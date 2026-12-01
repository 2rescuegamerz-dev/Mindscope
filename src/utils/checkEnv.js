// Refuses to start with an unsafe or incomplete payment configuration, and says exactly what to fix.
const KNOWN = ['cashfree'];          // PhonePe is added in Stage 3
module.exports = function checkEnv(env = process.env) {
  const errors = [], prod = env.NODE_ENV === 'production';
  const gws = (env.PAYMENT_GATEWAYS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const cfEnv = env.CASHFREE_ENV || (prod ? 'production' : 'sandbox');

  if (env.PAYMENT_MODE === 'mock') errors.push('PAYMENT_MODE=mock no longer exists: fake payments were removed. Delete PAYMENT_MODE and use PAYMENT_GATEWAYS=cashfree with Cashfree SANDBOX keys for testing.');
  if (env.PAYMENT_MODE === 'phonepe') errors.push('PAYMENT_MODE=phonepe is not supported in this version. Delete PAYMENT_MODE (PhonePe returns in the next stage as a PAYMENT_GATEWAYS option).');
  for (const g of gws) if (!KNOWN.includes(g)) errors.push(`PAYMENT_GATEWAYS contains "${g}", which is not available yet. Allowed now: ${KNOWN.join(', ')}.`);
  if (env.PAYMENT_DEFAULT_GATEWAY && gws.length && !gws.includes(env.PAYMENT_DEFAULT_GATEWAY.toLowerCase())) errors.push('PAYMENT_DEFAULT_GATEWAY must be one of the gateways listed in PAYMENT_GATEWAYS.');
  if (env.CASHFREE_ENV && !['sandbox', 'production'].includes(env.CASHFREE_ENV)) errors.push('CASHFREE_ENV must be "sandbox" or "production".');

  // Sandbox/production separation
  if (cfEnv === 'production' && !prod) errors.push('CASHFREE_ENV=production is only allowed when NODE_ENV=production. Real-money keys must never run on your computer.');
  if (prod && cfEnv === 'sandbox' && env.ALLOW_SANDBOX_PAYMENTS !== '1') errors.push('A live site (NODE_ENV=production) is using Cashfree SANDBOX. That is only for private testing. Set CASHFREE_ENV=production, or ALLOW_SANDBOX_PAYMENTS=1 for a private test deployment.');
  if (env.CASHFREE_SANDBOX_CLIENT_ID || env.CASHFREE_SANDBOX_CLIENT_SECRET) { if (cfEnv === 'production') errors.push('Remove CASHFREE_SANDBOX_* variables from the live site: only production keys may be present there.'); }
  if (env.CASHFREE_PRODUCTION_CLIENT_ID || env.CASHFREE_PRODUCTION_CLIENT_SECRET) { if (cfEnv === 'sandbox') errors.push('Remove CASHFREE_PRODUCTION_* variables from this environment: while testing in sandbox, real-money keys must not be present.'); }

  if (gws.includes('cashfree')) {
    const E = cfEnv.toUpperCase();
    for (const k of [`CASHFREE_${E}_CLIENT_ID`, `CASHFREE_${E}_CLIENT_SECRET`, 'BASE_URL']) if (!env[k]) errors.push(`${k} is required when PAYMENT_GATEWAYS includes cashfree.`);
    if (env.BASE_URL && prod && !/^https:\/\//.test(env.BASE_URL)) errors.push('BASE_URL must start with https:// on a live site (Cashfree needs an https webhook address).');
  }
  if (env.ADMIN_KEY && env.ADMIN_KEY.length < 16) errors.push('ADMIN_KEY must be at least 16 characters (it protects refunds).');
  return errors;
};
