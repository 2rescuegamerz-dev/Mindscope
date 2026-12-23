// All tunable numbers live here.
// Owner / customer-support contact details shown on the website. These are the defaults; CONTACT_NAME, CONTACT_EMAIL and
// SUPPORT_PHONE in .env / the Render dashboard override them. An invalid SUPPORT_PHONE is ignored and the default is used.
const DEFAULT_CONTACT = { name: 'Tanishk Singh Solanki', email: 'tanishksinghsolanki86@gmail.com', phone: '+91 79764 60960' };
const contact = () => {
  const phone = String(process.env.SUPPORT_PHONE || '').trim();
  return { name: process.env.CONTACT_NAME || DEFAULT_CONTACT.name, email: process.env.CONTACT_EMAIL || DEFAULT_CONTACT.email,
    phone: /^[+\d][\d\s()-]{6,19}$/.test(phone) ? phone : DEFAULT_CONTACT.phone };
};
module.exports = {
  contact,
  // Developer tools (reset button). On locally, always off when NODE_ENV=production. Set DEV_TOOLS=0 to hide.
  devToolsOn: () => process.env.NODE_ENV !== 'production' && process.env.DEV_TOOLS !== '0',
  PRICE_PAISE: 4900,                       // Rs 49
  TOTAL_QUESTIONS: 20,
  // Seconds allowed per question, by difficulty (1 easy .. 4 very hard). Preliminary values.
  TIME_LIMIT_SEC: { 1: 45, 2: 60, 3: 90, 4: 120 },
  LATE_GRACE_MS: 5000,                     // network slack before an answer counts as timed out
  // Time weighting for CORRECT answers: factor = clamp(1.5 - timeUsed/limit, 0.5, 1)
  SPEED: { fullCreditUntil: 0.5, minFactor: 0.5 },
  MEMORY_SCALE: Number(process.env.MEMORY_DISPLAY_SCALE || 1), // tests shrink this
  CURRENCY: 'INR',
  ORDER_EXPIRY_MIN: 30,                    // how long a gateway order stays payable
  ORDER_REUSE_MS: 25 * 60 * 1000,         // an open order younger than this is reused instead of creating a new one
  // Estimated-IQ heuristic. NOT norm-based: tune these numbers when you have real user data.
  // composite (0..1) = difficulty-weighted share of correct answers, lightly adjusted for speed.
  // IQ = 100 + 15 * (composite - mean) / sd, clamped, then shown as a 10-point range.
  IQ_MODEL: { diffWeight: { 1: 1, 2: 1.5, 3: 2, 4: 2.5 }, speedWeight: 0.3, mean: 0.5, sd: 0.2, min: 55, max: 145 },
  INTERESTS: {                              // field -> domains that support it (rule-based, not predictive)
    'Software & IT': ['logical', 'numerical'],
    'Data Science & AI': ['numerical', 'logical'],
    'Mechanical & Civil Engineering': ['numerical', 'visual'],
    'Electronics & Electrical': ['logical', 'visual'],
    'Architecture & Design': ['visual', 'verbal'],
    'Game & Animation Design': ['visual', 'logical'],
    'Business & Entrepreneurship': ['numerical', 'verbal'],
    'Finance & Accounting': ['numerical', 'logical'],
    'Marketing & Media': ['verbal', 'visual'],
    'Teaching & Education': ['verbal', 'memory'],
    'Healthcare & Medicine': ['memory', 'logical'],
    'Science & Research': ['logical', 'memory'],
    'Government & Civil Services': ['verbal', 'memory'],
    'Law & Policy': ['verbal', 'logical'],
    'Writing & Journalism': ['verbal', 'memory'],
    'Aviation & Defence': ['visual', 'memory'],
    'Hospitality & Travel': ['verbal', 'memory']
  }
};
