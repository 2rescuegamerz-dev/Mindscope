// Which payment environment may this running app use? Exactly ONE: "sandbox" (test money) or "production" (real money).
// Every order remembers the environment it was created in, and only orders from the CURRENT environment can unlock a report.
const paymentEnvironment = () => {
  const e = process.env.CASHFREE_ENV;
  if (e === 'production' || e === 'sandbox') return e;
  return process.env.NODE_ENV === 'production' ? 'production' : 'sandbox';
};
module.exports = { paymentEnvironment };
