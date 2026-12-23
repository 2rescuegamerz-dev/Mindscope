// Tiny in-memory rate limiter (fine for one server; use Redis if you scale out).
module.exports = (max, windowMs) => {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now(), k = req.ip, h = (hits.get(k) || []).filter(t => now - t < windowMs);
    if (h.length >= max) return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    h.push(now); hits.set(k, h); next();
  };
};
