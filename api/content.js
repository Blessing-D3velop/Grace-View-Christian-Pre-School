// Public endpoint: returns everything the website needs to display.
const L = require('./_lib');

module.exports = async function (req, res) {
  if (req.method !== 'GET') return L.send(res, 405, { error: 'Method not allowed' });
  if (!L.configured()) return L.send(res, 503, { error: 'Not configured' });
  try {
    const vis = 'visible=eq.true&order=sort_order.asc,created_at.asc';
    const r = await Promise.all([
      L.rest('site_settings?select=key,value'),
      L.rest('gallery_items?select=id,media_type,url,caption&' + vis),
      L.rest('fees?select=id,label,amount,cycle&' + vis),
      L.rest('faqs?select=id,question,answer&' + vis),
      L.rest('team_members?select=id,caption,alt,image_url&' + vis),
      L.rest('approach_items?select=id,title,body&' + vis),
      L.rest('stand_items?select=id,text&' + vis)
    ]);
    const settings = {};
    (r[0] || []).forEach(function (s) { settings[s.key] = s.value; });
    L.send(res, 200, {
      settings: settings, gallery: r[1], fees: r[2], faqs: r[3],
      team: r[4], approach: r[5], stand: r[6]
    }, { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=60' });
  } catch (e) {
    L.send(res, 500, { error: 'Could not load content' });
  }
};
