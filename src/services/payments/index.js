// Registry of payment gateways. Which ones are ON is decided only by the PAYMENT_GATEWAYS environment variable
// (comma-separated, e.g. "cashfree"). Empty = payments closed; the rest of the website keeps working.
const registry = { cashfree: require('./cashfree') };   // PhonePe is added here in Stage 3
const requested = () => (process.env.PAYMENT_GATEWAYS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const enabled = () => requested().filter(n => registry[n]);
const defaultGateway = () => { const e = enabled(), d = (process.env.PAYMENT_DEFAULT_GATEWAY || 'cashfree').toLowerCase(); return e.includes(d) ? d : (e[0] || null); };
module.exports = { registry, requested, enabled, defaultGateway, get: (n) => registry[n], isEnabled: (n) => enabled().includes(n), register: (n, a) => { registry[n] = a; } };
