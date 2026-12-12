// Public endpoint: saves an enquiry from the contact form so the owner can see it in the dashboard.
const L = require('./_lib');

function clean(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max); }

module.exports = async function (req, res) {
  if (req.method !== 'POST') return L.send(res, 405, { error: 'Method not allowed' });
  if (!L.configured()) return L.send(res, 503, { error: 'Not configured' });
  const b = L.readBody(req);
  if (b.website) return L.send(res, 200, { ok: true });            // honeypot: bots fill this in
  const row = {
    parent: clean(b.parent, 120), phone: clean(b.phone, 40), child: clean(b.child, 120),
    message: clean(b.message, 3000), contact_pref: clean(b.contact_pref, 60)
  };
  if (!row.parent || !row.phone || !row.message) return L.send(res, 400, { error: 'Missing fields' });
  try {
    await L.rest('enquiries', { method: 'POST', body: row, prefer: 'return=minimal' });
    L.send(res, 200, { ok: true });
  } catch (e) {
    L.send(res, 500, { error: 'Could not save' });
  }
};
