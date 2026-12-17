// Hippie4U API: guest checkout, proof-of-payment upload, owner admin and receipts.
// Static pages are served by Workers static assets; only /api/* reaches this code.
import catalog from '../assets/data/catalog.json';
import schemaSql from '../migrations/0001_init.sql';

const PRODUCTS = new Map(catalog.products.filter((p) => p.img).map((p) => [p.id, p]));
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const MAX_PROOFS_PER_ORDER = 5;
const SESSION_HOURS = 12;
const ADMIN_COOKIE = '__Host-h4u_admin';
const STATUSES = ['pending_payment', 'proof_submitted', 'rejected', 'paid', 'completed', 'cancelled'];

/* ---------------- helpers ---------------- */

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...extra },
  });
}

const now = () => new Date().toISOString();

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomToken(len = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(len)));
}

async function sha256Hex(data) {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function safeEqual(a, b) {
  // Compare fixed-length digests so neither length nor content leaks through timing.
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(a))),
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(b))),
  ]);
  return crypto.subtle.timingSafeEqual(x, y);
}

// Order references avoid look-alike characters so they are easy to read out on the phone.
function newRef() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let s = '';
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return 'H4U-' + s;
}

function clientIp(req) {
  return req.headers.get('CF-Connecting-IP') || 'local';
}

async function readJson(req, maxBytes = 16 * 1024) {
  const type = req.headers.get('Content-Type') || '';
  if (!type.toLowerCase().startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, 'Request too large.');
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
    return v;
  } catch {
    throw new HttpError(400, 'Invalid JSON.');
  }
}

function str(v, field, { min = 0, max = 200, required = false } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw new HttpError(400, `${field} must be text.`);
  v = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (required && !v) throw new HttpError(400, `${field} is required.`);
  if (v.length < min || v.length > max) throw new HttpError(400, `${field} must be ${min ? min + '-' : 'at most '}${max} characters.`);
  return v;
}

function onlyKeys(obj, allowed) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) throw new HttpError(400, `Unexpected field: ${k}`);
}

// Zambian mobile numbers: 09x / 07x, with or without +260.
function normalisePhone(raw) {
  const digits = String(raw || '').replace(/[\s\-().]/g, '');
  const m = digits.match(/^(?:\+?260|0)?([79]\d{8})$/);
  if (!m) throw new HttpError(400, 'Enter a Zambian mobile number, for example 0977 123 456.');
  return '+260' + m[1];
}

async function rateLimit(env, key, limit, windowSec) {
  const t = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, reset_at) VALUES (?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN reset_at <= ?3 THEN 1 ELSE count + 1 END,
       reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END
     RETURNING count, reset_at`
  ).bind(key, t + windowSec, t).first();
  if (row.count > limit) {
    throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.');
  }
}

async function getSettings(env) {
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all();
  const s = Object.fromEntries(results.map((r) => [r.key, r.value]));
  return {
    payment_details: s.payment_details || '',
    pickup_details: s.pickup_details || '',
    delivery_fee: parseInt(s.delivery_fee || '0', 10) || 0,
  };
}

async function logEvent(env, orderId, actor, type, note = '') {
  await env.DB.prepare('INSERT INTO order_events (order_id, at, actor, type, note) VALUES (?, ?, ?, ?, ?)')
    .bind(orderId, now(), actor, type, note.slice(0, 500)).run();
}

/* ---------------- customer access ---------------- */

async function loadOrderForCustomer(env, ref, token) {
  if (!/^H4U-[A-Z2-9]{6}$/.test(ref || '') || !token || token.length > 100) throw new HttpError(404, 'Order not found.');
  const order = await env.DB.prepare('SELECT * FROM orders WHERE ref = ?').bind(ref).first();
  // Same response for a wrong ref and a wrong token, so neither can be probed.
  if (!order || !(await safeEqual(order.token_hash, await sha256Hex(token)))) throw new HttpError(404, 'Order not found.');
  return order;
}

function publicOrder(o, settings) {
  return {
    ref: o.ref,
    status: o.status,
    name: o.name,
    phone: o.phone,
    method: o.method,
    address: o.address,
    notes: o.notes,
    items: JSON.parse(o.items_json),
    subtotal: o.subtotal,
    delivery_fee: o.delivery_fee,
    total: o.total,
    proof_uploaded: !!o.proof_key,
    proof_at: o.proof_at,
    proofs_left: Math.max(0, MAX_PROOFS_PER_ORDER - o.proof_count),
    txn_ref: o.txn_ref,
    reject_reason: o.status === 'rejected' ? o.reject_reason : null,
    receipt_no: o.receipt_no,
    amount_received: o.amount_received,
    paid_at: o.paid_at,
    completed_at: o.completed_at,
    created_at: o.created_at,
    payment_details: settings ? settings.payment_details : undefined,
    pickup_details: settings ? settings.pickup_details : undefined,
  };
}

async function createOrder(req, env) {
  await rateLimit(env, 'order:' + clientIp(req), 10, 3600);
  const body = await readJson(req);
  onlyKeys(body, ['name', 'phone', 'method', 'address', 'notes', 'items', 'website']);
  if (body.website) throw new HttpError(400, 'Could not place order.'); // honeypot field bots fill in

  const name = str(body.name, 'Name', { min: 2, max: 80, required: true });
  const phone = normalisePhone(body.phone);
  if (body.method !== 'pickup' && body.method !== 'delivery') throw new HttpError(400, 'Choose pickup or delivery.');
  const address = str(body.address, 'Delivery address', { max: 300, required: body.method === 'delivery' });
  const notes = str(body.notes, 'Notes', { max: 500 });

  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 30) throw new HttpError(400, 'Your bag is empty.');
  const merged = new Map();
  for (const it of body.items) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) throw new HttpError(400, 'Invalid item.');
    onlyKeys(it, ['id', 'qty']);
    const p = typeof it.id === 'string' ? PRODUCTS.get(it.id) : undefined;
    if (!p) throw new HttpError(400, 'One of the pieces in your bag is no longer available. Please refresh.');
    if (!Number.isInteger(it.qty) || it.qty < 1 || it.qty > 20) throw new HttpError(400, 'Quantities must be between 1 and 20.');
    merged.set(p.id, Math.min(20, (merged.get(p.id) || 0) + it.qty));
  }
  // Prices always come from the server catalogue, never from the browser.
  const items = [...merged].map(([id, qty]) => {
    const p = PRODUCTS.get(id);
    return { id, name: p.name, price: p.price, qty, line: p.price * qty };
  });
  const subtotal = items.reduce((n, i) => n + i.line, 0);
  const settings = await getSettings(env);
  const deliveryFee = body.method === 'delivery' ? settings.delivery_fee : 0;
  const total = subtotal + deliveryFee;

  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const t = now();
  for (let attempt = 0; attempt < 5; attempt++) {
    const ref = newRef();
    try {
      const row = await env.DB.prepare(
        `INSERT INTO orders (ref, token_hash, name, phone, method, address, notes, items_json, subtotal, delivery_fee, total, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
      ).bind(ref, tokenHash, name, phone, body.method, body.method === 'delivery' ? address : '', notes,
        JSON.stringify(items), subtotal, deliveryFee, total, t, t).first();
      await logEvent(env, row.id, 'customer', 'created', `Total K${total}`);
      return json({ ref, token }, 201);
    } catch (e) {
      if (!String(e.message).includes('UNIQUE')) throw e;
    }
  }
  throw new HttpError(503, 'Could not create the order. Please try again.');
}

function sniffProof(bytes) {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: 'image/png', ext: 'png' };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { type: 'image/webp', ext: 'webp' };
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return { type: 'application/pdf', ext: 'pdf' };
  return null;
}

async function uploadProof(req, env, ref, token) {
  await rateLimit(env, 'proof:' + clientIp(req), 15, 3600);
  const order = await loadOrderForCustomer(env, ref, token);
  if (!['pending_payment', 'rejected', 'proof_submitted'].includes(order.status)) {
    throw new HttpError(409, 'This order is no longer waiting for payment.');
  }
  if (order.proof_count >= MAX_PROOFS_PER_ORDER) throw new HttpError(429, 'Upload limit reached for this order. Please message us on WhatsApp.');
  const len = parseInt(req.headers.get('Content-Length') || '0', 10);
  if (len > MAX_PROOF_BYTES + 64 * 1024) throw new HttpError(413, 'The file is too large. Keep it under 5 MB.');

  let form;
  try { form = await req.formData(); } catch { throw new HttpError(400, 'Upload failed. Please try again.'); }
  const file = form.get('proof');
  const txnRef = str(form.get('txn_ref'), 'Transaction ID', { max: 60 });
  if (!file || typeof file === 'string') throw new HttpError(400, 'Choose a screenshot or PDF of your payment.');
  if (file.size === 0 || file.size > MAX_PROOF_BYTES) throw new HttpError(413, 'The file must be under 5 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffProof(bytes);
  if (!kind) throw new HttpError(415, 'Upload a JPG, PNG, WEBP or PDF.');

  const hash = await sha256Hex(bytes);
  const key = `proofs/${order.ref}/${Date.now()}-${randomToken(8)}.${kind.ext}`; // server-chosen name, never the client's
  await env.PROOFS.put(key, bytes, { httpMetadata: { contentType: kind.type } });

  const t = now();
  const res = await env.DB.prepare(
    `UPDATE orders SET proof_key = ?, proof_type = ?, proof_sha256 = ?, proof_count = proof_count + 1, proof_at = ?,
       txn_ref = ?, status = 'proof_submitted', reject_reason = NULL, updated_at = ?
     WHERE id = ? AND status IN ('pending_payment','rejected','proof_submitted') AND proof_count < ?`
  ).bind(key, kind.type, hash, t, txnRef || null, t, order.id, MAX_PROOFS_PER_ORDER).run();
  if (!res.meta.changes) {
    await env.PROOFS.delete(key);
    throw new HttpError(409, 'This order changed while you were uploading. Please refresh.');
  }
  await logEvent(env, order.id, 'customer', 'proof_uploaded', txnRef ? `Transaction ID ${txnRef}` : '');
  return json({ ok: true });
}

/* ---------------- admin auth ---------------- */

function getCookie(req, name) {
  const c = req.headers.get('Cookie') || '';
  for (const part of c.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

async function requireAdmin(req, env) {
  const token = getCookie(req, ADMIN_COOKIE);
  if (!token || token.length > 100) throw new HttpError(401, 'Please sign in.');
  const row = await env.DB.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).first();
  if (!row || row.expires_at < Date.now()) throw new HttpError(401, 'Your session has ended. Please sign in again.');
}

function checkOrigin(req) {
  // State-changing admin requests must come from this site (CSRF defence on top of SameSite=Strict).
  const origin = req.headers.get('Origin');
  const self = new URL(req.url).origin;
  if (!origin || origin !== self) throw new HttpError(403, 'Request blocked.');
}

async function adminLogin(req, env) {
  checkOrigin(req);
  const ip = clientIp(req);
  await rateLimit(env, 'login:' + ip, 5, 900);
  await rateLimit(env, 'login:all', 30, 900);
  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12) {
    throw new HttpError(503, 'Admin password is not configured.'); // fail closed
  }
  const body = await readJson(req, 2048);
  onlyKeys(body, ['password']);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!(await safeEqual(password, env.ADMIN_PASSWORD))) {
    console.warn(JSON.stringify({ event: 'admin_login_failed', ip }));
    throw new HttpError(401, 'Wrong password.');
  }
  const token = randomToken();
  const expires = Date.now() + SESSION_HOURS * 3600 * 1000;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(Date.now()),
    env.DB.prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)').bind(await sha256Hex(token), now(), expires),
  ]);
  console.log(JSON.stringify({ event: 'admin_login', ip }));
  return json({ ok: true }, 200, {
    'Set-Cookie': `${ADMIN_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`,
  });
}

async function adminLogout(req, env) {
  checkOrigin(req);
  const token = getCookie(req, ADMIN_COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
  return json({ ok: true }, 200, { 'Set-Cookie': `${ADMIN_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
}

/* ---------------- admin orders ---------------- */

async function adminList(req, env) {
  const url = new URL(req.url);
  const status = url.searchParams.get('status') || 'all';
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const where = [];
  const args = [];
  if (status !== 'all') {
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
    where.push('status = ?'); args.push(status);
  }
  if (q) {
    where.push('(ref LIKE ? OR name LIKE ? OR phone LIKE ? OR txn_ref LIKE ?)');
    const like = '%' + q.replace(/[%_\\]/g, (c) => '\\' + c) + '%';
    args.push(like, like, like, like);
  }
  const sql = `SELECT ref, status, name, phone, method, total, proof_key IS NOT NULL AS has_proof, txn_ref, receipt_no, created_at, updated_at
    FROM orders ${where.length ? 'WHERE ' + where.join(' AND ').replace(/LIKE \?/g, "LIKE ? ESCAPE '\\'") : ''}
    ORDER BY CASE status WHEN 'proof_submitted' THEN 0 WHEN 'pending_payment' THEN 1 WHEN 'rejected' THEN 2 WHEN 'paid' THEN 3 ELSE 4 END, created_at DESC
    LIMIT 200`;
  const { results } = await env.DB.prepare(sql).bind(...args).all();
  const counts = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all();
  return json({ orders: results, counts: Object.fromEntries(counts.results.map((r) => [r.status, r.n])) });
}

async function loadOrderByRef(env, ref) {
  if (!/^H4U-[A-Z2-9]{6}$/.test(ref || '')) throw new HttpError(404, 'Order not found.');
  const o = await env.DB.prepare('SELECT * FROM orders WHERE ref = ?').bind(ref).first();
  if (!o) throw new HttpError(404, 'Order not found.');
  return o;
}

async function adminDetail(env, ref) {
  const o = await loadOrderByRef(env, ref);
  const { results: events } = await env.DB.prepare('SELECT at, actor, type, note FROM order_events WHERE order_id = ? ORDER BY id DESC').bind(o.id).all();
  const warnings = [];
  if (o.proof_sha256) {
    const { results } = await env.DB.prepare('SELECT ref FROM orders WHERE proof_sha256 = ? AND id != ? LIMIT 5').bind(o.proof_sha256, o.id).all();
    if (results.length) warnings.push(`The same proof file was uploaded on ${results.map((r) => r.ref).join(', ')}.`);
  }
  if (o.txn_ref) {
    const { results } = await env.DB.prepare('SELECT ref FROM orders WHERE txn_ref = ? AND id != ? LIMIT 5').bind(o.txn_ref, o.id).all();
    if (results.length) warnings.push(`Transaction ID ${o.txn_ref} was also given on ${results.map((r) => r.ref).join(', ')}.`);
  }
  return json({ order: publicOrder(o), events, warnings });
}

async function adminProof(env, ref) {
  const o = await loadOrderByRef(env, ref);
  if (!o.proof_key) throw new HttpError(404, 'No proof uploaded.');
  const obj = await env.PROOFS.get(o.proof_key);
  if (!obj) throw new HttpError(404, 'Proof file missing.');
  const type = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(o.proof_type) ? o.proof_type : 'application/octet-stream';
  return new Response(obj.body, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': `inline; filename="${o.ref}-proof.${type.split('/')[1].replace('jpeg', 'jpg')}"`,
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      ...SECURITY_HEADERS,
      'Cache-Control': 'private, no-store',
    },
  });
}

async function adminAction(req, env, ref) {
  checkOrigin(req);
  const body = await readJson(req);
  onlyKeys(body, ['action', 'note', 'amount']);
  const o = await loadOrderByRef(env, ref);
  const note = str(body.note, 'Note', { max: 300 });
  const t = now();
  let sql, args, from, event;

  switch (body.action) {
    case 'confirm': {
      if (!Number.isInteger(body.amount) || body.amount < 0 || body.amount > 1000000) throw new HttpError(400, 'Enter the amount you received in kwacha.');
      from = ['pending_payment', 'proof_submitted', 'rejected'];
      sql = `UPDATE orders SET status = 'paid', amount_received = ?, paid_at = ?, reject_reason = NULL, updated_at = ? WHERE id = ? AND status IN (${from.map(() => '?').join(',')})`;
      args = [body.amount, t, t, o.id, ...from];
      event = `Payment confirmed: K${body.amount} received` + (body.amount !== o.total ? ` (order total K${o.total})` : '') + (note ? `. ${note}` : '');
      break;
    }
    case 'reject': {
      if (!note) throw new HttpError(400, 'Tell the customer why the proof was not accepted.');
      from = ['proof_submitted'];
      sql = `UPDATE orders SET status = 'rejected', reject_reason = ?, updated_at = ? WHERE id = ? AND status = ?`;
      args = [note, t, o.id, 'proof_submitted'];
      event = `Proof rejected: ${note}`;
      break;
    }
    case 'complete': {
      sql = `UPDATE orders SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ? AND status = 'paid'`;
      args = [t, t, o.id];
      event = o.method === 'delivery' ? 'Marked delivered' : 'Marked collected';
      if (note) event += `. ${note}`;
      break;
    }
    case 'cancel': {
      from = ['pending_payment', 'proof_submitted', 'rejected'];
      sql = `UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ? AND status IN (${from.map(() => '?').join(',')})`;
      args = [t, o.id, ...from];
      event = 'Order cancelled' + (note ? `: ${note}` : '');
      break;
    }
    default:
      throw new HttpError(400, 'Unknown action.');
  }

  const res = await env.DB.prepare(sql).bind(...args).run();
  if (!res.meta.changes) throw new HttpError(409, 'This order changed since you opened it. Refresh and try again.');

  if (body.action === 'confirm' && !o.receipt_no) {
    const c = await env.DB.prepare("UPDATE counters SET value = value + 1 WHERE name = 'receipt' RETURNING value").first();
    const receiptNo = 'R' + String(c.value).padStart(5, '0');
    await env.DB.prepare('UPDATE orders SET receipt_no = ? WHERE id = ? AND receipt_no IS NULL').bind(receiptNo, o.id).run();
  }
  await logEvent(env, o.id, 'admin', body.action, event);
  console.log(JSON.stringify({ event: 'admin_action', action: body.action, ref: o.ref }));
  return adminDetail(env, ref);
}

async function adminNewLink(req, env, ref) {
  // Issues a fresh private link for the customer (for example when they lost it). The old link stops working.
  checkOrigin(req);
  const o = await loadOrderByRef(env, ref);
  const token = randomToken();
  await env.DB.prepare('UPDATE orders SET token_hash = ?, updated_at = ? WHERE id = ?').bind(await sha256Hex(token), now(), o.id).run();
  await logEvent(env, o.id, 'admin', 'new_link', 'New customer link created');
  return json({ token });
}

async function adminSettings(req, env) {
  if (req.method === 'GET') return json(await getSettings(env));
  checkOrigin(req);
  const body = await readJson(req);
  onlyKeys(body, ['payment_details', 'pickup_details', 'delivery_fee']);
  const payment = str(body.payment_details, 'Payment details', { max: 1000 });
  const pickup = str(body.pickup_details, 'Pickup details', { max: 500 });
  if (!Number.isInteger(body.delivery_fee) || body.delivery_fee < 0 || body.delivery_fee > 10000) throw new HttpError(400, 'Delivery fee must be a whole number of kwacha.');
  await env.DB.batch([
    env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'payment_details'").bind(payment),
    env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'pickup_details'").bind(pickup),
    env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'delivery_fee'").bind(String(body.delivery_fee)),
  ]);
  console.log(JSON.stringify({ event: 'admin_settings_changed' }));
  return json(await getSettings(env));
}

/* ---------------- schema ---------------- */

// Creates the tables on first start so a fresh deploy works without a manual migration step.
// The SQL is idempotent (IF NOT EXISTS / INSERT OR IGNORE), so running it again is harmless.
let schemaReady = null;
function ensureSchema(env) {
  if (!schemaReady) {
    schemaReady = (async () => {
      const found = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'rate_limits'").first();
      if (found) return;
      const statements = schemaSql
        .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
        .split(';').map((x) => x.trim()).filter(Boolean);
      await env.DB.batch(statements.map((q) => env.DB.prepare(q)));
      console.log(JSON.stringify({ event: 'schema_created' }));
    })().catch((e) => { schemaReady = null; throw e; });
  }
  return schemaReady;
}

/* ---------------- router ---------------- */

async function route(req, env) {
  const url = new URL(req.url);
  const p = url.pathname;
  const m = req.method;
  let match;

  if (p === '/api/config' && m === 'GET') {
    const s = await getSettings(env);
    return json({ online: true, delivery_fee: s.delivery_fee, pickup_details: s.pickup_details, has_payment_details: !!s.payment_details });
  }
  if (p === '/api/orders' && m === 'POST') return createOrder(req, env);
  if ((match = p.match(/^\/api\/orders\/(H4U-[A-Z2-9]{6})$/)) && m === 'GET') {
    const o = await loadOrderForCustomer(env, match[1], url.searchParams.get('t'));
    return json(publicOrder(o, await getSettings(env)));
  }
  if ((match = p.match(/^\/api\/orders\/(H4U-[A-Z2-9]{6})\/proof$/)) && m === 'POST') {
    return uploadProof(req, env, match[1], url.searchParams.get('t'));
  }

  if (p === '/api/admin/login' && m === 'POST') return adminLogin(req, env);
  if (p === '/api/admin/logout' && m === 'POST') return adminLogout(req, env);

  if (p.startsWith('/api/admin/')) {
    await requireAdmin(req, env);
    if (p === '/api/admin/me' && m === 'GET') return json({ ok: true });
    if (p === '/api/admin/orders' && m === 'GET') return adminList(req, env);
    if (p === '/api/admin/settings' && (m === 'GET' || m === 'PUT')) return adminSettings(req, env);
    if ((match = p.match(/^\/api\/admin\/orders\/(H4U-[A-Z2-9]{6})$/)) && m === 'GET') return adminDetail(env, match[1]);
    if ((match = p.match(/^\/api\/admin\/orders\/(H4U-[A-Z2-9]{6})\/proof$/)) && m === 'GET') return adminProof(env, match[1]);
    if ((match = p.match(/^\/api\/admin\/orders\/(H4U-[A-Z2-9]{6})\/action$/)) && m === 'POST') return adminAction(req, env, match[1]);
    if ((match = p.match(/^\/api\/admin\/orders\/(H4U-[A-Z2-9]{6})\/link$/)) && m === 'POST') return adminNewLink(req, env, match[1]);
  }
  throw new HttpError(404, 'Not found.');
}

export default {
  async fetch(req, env) {
    try {
      await ensureSchema(env);
      return await route(req, env);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      const id = randomToken(6);
      console.error(JSON.stringify({ event: 'error', id, message: String(e && e.message), path: new URL(req.url).pathname }));
      return json({ error: `Something went wrong. Reference ${id}.` }, 500);
    }
  },
};
