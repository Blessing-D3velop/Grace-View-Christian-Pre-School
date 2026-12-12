// Private endpoint used by /admin. Every action except "login" needs a valid session token.
const crypto = require('crypto');
const L = require('./_lib');

const TABLES = {
  gallery_items:  { cols: ['media_type', 'url', 'path', 'caption', 'sort_order', 'visible'], order: 'sort_order.asc,created_at.asc', files: ['path'] },
  fees:           { cols: ['label', 'amount', 'cycle', 'sort_order', 'visible'], order: 'sort_order.asc,created_at.asc' },
  faqs:           { cols: ['question', 'answer', 'sort_order', 'visible'], order: 'sort_order.asc,created_at.asc' },
  team_members:   { cols: ['caption', 'alt', 'image_url', 'path', 'sort_order', 'visible'], order: 'sort_order.asc,created_at.asc', files: ['path'] },
  approach_items: { cols: ['title', 'body', 'sort_order', 'visible'], order: 'sort_order.asc,created_at.asc' },
  stand_items:    { cols: ['text', 'sort_order', 'visible'], order: 'sort_order.asc,created_at.asc' },
  enquiries:      { cols: ['read'], order: 'created_at.desc', noInsert: true }
};

const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const MAX_IMAGE = 12 * 1024 * 1024;
const MAX_VIDEO = 50 * 1024 * 1024;

const SETTING_KEY = /^[a-z0-9_]{1,60}$/;

function pick(obj, cols) {
  const out = {};
  cols.forEach(function (c) { if (Object.prototype.hasOwnProperty.call(obj, c)) out[c] = obj[c]; });
  return out;
}
function uuidOk(id) { return /^[0-9a-f-]{36}$/i.test(String(id || '')); }
function slug(name) {
  return String(name || 'file').replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'file';
}

let lastFail = 0;

const actions = {
  async login(b) {
    const wait = Math.max(0, 1200 - (Date.now() - lastFail));
    if (wait) await new Promise(function (r) { setTimeout(r, wait); });
    const okUser = !process.env.ADMIN_EMAIL || L.safeEqual(String(b.email || '').trim().toLowerCase(), String(process.env.ADMIN_EMAIL).trim().toLowerCase());
    const okPass = !!process.env.ADMIN_PASSWORD && L.safeEqual(b.password || '', process.env.ADMIN_PASSWORD);
    if (!okUser || !okPass) { lastFail = Date.now(); return { status: 401, data: { error: 'Wrong email or password.' } }; }
    const exp = Date.now() + 1000 * 60 * 60 * 24 * 14;
    return { data: { token: L.sign({ u: 'admin', exp: exp }), exp: exp } };
  },

  async me() { return { data: { ok: true } }; },

  async list(b) {
    const t = TABLES[b.table];
    if (!t) return { status: 400, data: { error: 'Unknown table' } };
    const rows = await L.rest(b.table + '?select=*&order=' + t.order + '&limit=2000');
    return { data: { rows: rows } };
  },

  async save(b) {
    const t = TABLES[b.table];
    if (!t) return { status: 400, data: { error: 'Unknown table' } };
    const row = pick(b.row || {}, t.cols);
    if (b.table === 'gallery_items' && row.media_type && ['image', 'video'].indexOf(row.media_type) < 0) return { status: 400, data: { error: 'Bad media type' } };
    if (row.sort_order !== undefined) row.sort_order = parseInt(row.sort_order, 10) || 0;
    if (row.visible !== undefined) row.visible = !!row.visible;
    if (row.read !== undefined) row.read = !!row.read;
    const id = b.row && b.row.id;
    if (id) {
      if (!uuidOk(id)) return { status: 400, data: { error: 'Bad id' } };
      const out = await L.rest(b.table + '?id=eq.' + id, { method: 'PATCH', body: row, prefer: 'return=representation' });
      return { data: { row: out && out[0] } };
    }
    if (t.noInsert) return { status: 400, data: { error: 'Not allowed' } };
    if (row.sort_order === undefined || b.append) {
      const last = await L.rest(b.table + '?select=sort_order&order=sort_order.desc&limit=1');
      row.sort_order = (last && last[0] ? last[0].sort_order : 0) + 1;
    }
    const out = await L.rest(b.table, { method: 'POST', body: row, prefer: 'return=representation' });
    return { data: { row: out && out[0] } };
  },

  async remove(b) {
    const t = TABLES[b.table];
    if (!t || !uuidOk(b.id)) return { status: 400, data: { error: 'Bad request' } };
    if (t.files) {
      const rows = await L.rest(b.table + '?select=' + t.files.join(',') + '&id=eq.' + b.id);
      const paths = [];
      (rows || []).forEach(function (r) { t.files.forEach(function (f) { if (r[f]) paths.push(r[f]); }); });
      await L.removeObjects(paths);
    }
    await L.rest(b.table + '?id=eq.' + b.id, { method: 'DELETE', prefer: 'return=minimal' });
    return { data: { ok: true } };
  },

  async reorder(b) {
    const t = TABLES[b.table];
    if (!t || !Array.isArray(b.items)) return { status: 400, data: { error: 'Bad request' } };
    const items = b.items.slice(0, 500).filter(function (i) { return i && uuidOk(i.id); });
    await Promise.all(items.map(function (i) {
      return L.rest(b.table + '?id=eq.' + i.id, { method: 'PATCH', body: { sort_order: parseInt(i.sort_order, 10) || 0 }, prefer: 'return=minimal' });
    }));
    return { data: { ok: true } };
  },

  async settings_get() {
    const rows = await L.rest('site_settings?select=key,value');
    const s = {};
    (rows || []).forEach(function (r) { s[r.key] = r.value; });
    return { data: { settings: s } };
  },

  async settings_save(b) {
    const v = b.values && typeof b.values === 'object' ? b.values : {};
    const rows = Object.keys(v).filter(function (k) { return SETTING_KEY.test(k); }).map(function (k) {
      return { key: k, value: v[k] == null ? '' : String(v[k]).slice(0, 8000), updated_at: new Date().toISOString() };
    });
    if (!rows.length) return { data: { ok: true } };
    await L.rest('site_settings?on_conflict=key', { method: 'POST', body: rows, prefer: 'resolution=merge-duplicates,return=minimal' });
    return { data: { ok: true } };
  },

  // Gives the browser a one-time URL so the file goes straight to Supabase Storage
  // (this is what lets large videos upload without hitting Vercel's size limit).
  async sign_upload(b) {
    const type = String(b.contentType || '').toLowerCase();
    const size = Number(b.size) || 0;
    const isImg = !!IMAGE_TYPES[type], isVid = !!VIDEO_TYPES[type];
    if (!isImg && !isVid) return { status: 400, data: { error: 'That file type is not allowed. Use JPG, PNG, WebP, GIF, MP4, WebM or MOV.' } };
    if (isImg && size > MAX_IMAGE) return { status: 400, data: { error: 'Photo is too large (max 12 MB).' } };
    if (isVid && size > MAX_VIDEO) return { status: 400, data: { error: 'Video is too large (max 50 MB). Please compress it or trim it shorter.' } };
    const folder = ['gallery', 'team', 'site'].indexOf(b.folder) >= 0 ? b.folder : 'site';
    const ext = IMAGE_TYPES[type] || VIDEO_TYPES[type];
    const d = new Date();
    const path = folder + '/' + d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' +
      Date.now() + '-' + crypto.randomBytes(3).toString('hex') + '-' + slug(b.filename) + '.' + ext;
    const uploadUrl = await L.signedUpload(path);
    return { data: { uploadUrl: uploadUrl, path: path, publicUrl: L.publicUrl(path), mediaType: isVid ? 'video' : 'image' } };
  }
};

module.exports = async function (req, res) {
  if (req.method !== 'POST') return L.send(res, 405, { error: 'Method not allowed' });
  if (!L.configured()) return L.send(res, 503, { error: 'The server is missing its Supabase settings. Add them in Vercel > Settings > Environment Variables, then redeploy.' });
  const b = L.readBody(req);
  const name = String(b.action || '');
  if (!Object.prototype.hasOwnProperty.call(actions, name)) return L.send(res, 400, { error: 'Unknown action' });
  if (name !== 'login') {
    const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!L.verify(auth)) return L.send(res, 401, { error: 'Please log in again.' });
  }
  try {
    const out = await actions[name](b);
    L.send(res, out.status || 200, out.data, { 'Cache-Control': 'no-store' });
  } catch (e) {
    L.send(res, e.status && e.status < 500 ? e.status : 500, { error: e.message || 'Something went wrong' }, { 'Cache-Control': 'no-store' });
  }
};
