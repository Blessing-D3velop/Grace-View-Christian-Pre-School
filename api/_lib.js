// Shared helpers for the Graceview API functions (Vercel serverless, Node 18+).
// Required environment variables (set them in Vercel > Settings > Environment Variables):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL, ADMIN_PASSWORD
// Optional: SESSION_SECRET (any long random text; if missing one is derived from the others)
const crypto = require('crypto');

const BUCKET = 'media';

function baseUrl() { return String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, ''); }
function serviceKey() { return String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(); }

function configured() { return !!(baseUrl() && serviceKey()); }

function headers(extra) {
  const h = { apikey: serviceKey(), 'Content-Type': 'application/json' };
  // Old-style service_role keys are JWTs (start with "eyJ") and go in Authorization too.
  // New-style "sb_secret_..." keys must only be sent as the apikey header.
  if (/^eyJ/.test(serviceKey())) h.Authorization = 'Bearer ' + serviceKey();
  return Object.assign(h, extra || {});
}

async function rest(path, opts) {
  opts = opts || {};
  const res = await fetch(baseUrl() + '/rest/v1/' + path, {
    method: opts.method || 'GET',
    headers: headers(opts.prefer ? { Prefer: opts.prefer } : {}),
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body)
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  if (!res.ok) {
    const err = new Error((data && (data.message || data.hint)) || ('Database error ' + res.status));
    err.status = res.status; err.detail = data;
    throw err;
  }
  return data;
}

function publicUrl(path) {
  return baseUrl() + '/storage/v1/object/public/' + BUCKET + '/' + path.split('/').map(encodeURIComponent).join('/');
}

async function signedUpload(path) {
  const res = await fetch(baseUrl() + '/storage/v1/object/upload/sign/' + BUCKET + '/' + path.split('/').map(encodeURIComponent).join('/'), {
    method: 'POST', headers: headers(), body: '{}'
  });
  const data = await res.json().catch(function () { return {}; });
  if (!res.ok || !data.url) {
    const err = new Error(data.message || data.error || ('Storage error ' + res.status));
    err.status = res.status; throw err;
  }
  let u = data.url;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf('/storage/v1') === 0) return baseUrl() + u;
  return baseUrl() + '/storage/v1' + (u.charAt(0) === '/' ? '' : '/') + u;
}

async function removeObjects(paths) {
  paths = (paths || []).filter(Boolean);
  if (!paths.length) return;
  await fetch(baseUrl() + '/storage/v1/object/' + BUCKET, {
    method: 'DELETE', headers: headers(), body: JSON.stringify({ prefixes: paths })
  }).catch(function () {});
}

/* ---------- admin session tokens (HMAC signed, no database needed) ---------- */
function secret() {
  return process.env.SESSION_SECRET ||
    crypto.createHash('sha256').update('gv|' + (process.env.ADMIN_PASSWORD || '') + '|' + serviceKey()).digest('hex');
}
function b64u(buf) { return Buffer.from(buf).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function sign(payload) {
  const body = b64u(JSON.stringify(payload));
  const sig = b64u(crypto.createHmac('sha256', secret()).update(body).digest());
  return body + '.' + sig;
}
function verify(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') < 0) return null;
  const parts = token.split('.');
  const expect = b64u(crypto.createHmac('sha256', secret()).update(parts[0]).digest());
  const a = Buffer.from(parts[1] || ''), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    if (!p.exp || p.exp < Date.now()) return null;
    return p;
  } catch (e) { return null; }
}
function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

function readBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b && typeof b === 'object' ? b : {};
}

function send(res, status, data, extraHeaders) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  Object.keys(extraHeaders || {}).forEach(function (k) { res.setHeader(k, extraHeaders[k]); });
  res.end(JSON.stringify(data));
}

module.exports = { BUCKET, configured, rest, publicUrl, signedUpload, removeObjects, sign, verify, safeEqual, readBody, send };
