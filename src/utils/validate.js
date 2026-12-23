// Accepts "9876543210", "+91 98765 43210", "09876543210". Returns the 10 digits, or null if it is not a valid Indian mobile number.
function normalizePhone(raw) {
  let d = String(raw ?? '').replace(/[\s\-().]/g, '');
  if (d.startsWith('+91')) d = d.slice(3); else if (d.startsWith('91') && d.length === 12) d = d.slice(2); else if (d.startsWith('0') && d.length === 11) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
const validEmail = (e) => typeof e === 'string' && e.length <= 100 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(e);
module.exports = { normalizePhone, validEmail };
