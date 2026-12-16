// Negative and happy-path tests for the order API. Run against a local dev server:
//   npm run db:migrate:local && npx wrangler dev   (in one terminal, with ADMIN_PASSWORD in .dev.vars)
//   BASE=http://127.0.0.1:8787 ADMIN_PASSWORD=... npm test
// Uses a fresh local database; the login lockout test runs last.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const PASS = process.env.ADMIN_PASSWORD || 'local-test-pass-123';
const ORIGIN = { Origin: BASE };
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89]);

const post = (path, body, headers = {}) => fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const order = { name: 'Test Customer', phone: '0977 123 456', method: 'pickup', items: [{ id: 'shell-drop-earrings', qty: 2 }] };
let ref, token, cookie;

async function upload(r, t, bytes, name = 'p.png', type = 'image/png') {
  const fd = new FormData();
  fd.append('proof', new Blob([bytes], { type }), name);
  fd.append('txn_ref', 'MP2612160001');
  return fetch(`${BASE}/api/orders/${r}/proof?t=${encodeURIComponent(t)}`, { method: 'POST', body: fd });
}

test('creates an order and prices it on the server', async () => {
  const res = await post('/api/orders', order);
  assert.equal(res.status, 201);
  ({ ref, token } = await res.json());
  assert.match(ref, /^H4U-[A-Z2-9]{6}$/);
  const o = await (await fetch(`${BASE}/api/orders/${ref}?t=${token}`)).json();
  assert.equal(o.total, 64);
  assert.equal(o.phone, '+260977123456');
  assert.equal(o.status, 'pending_payment');
});

test('rejects client-sent prices, unknown products, bad quantities and bad phones', async () => {
  assert.equal((await post('/api/orders', { ...order, items: [{ id: 'shell-drop-earrings', qty: 1, price: 1 }] })).status, 400);
  assert.equal((await post('/api/orders', { ...order, total: 1 })).status, 400);
  assert.equal((await post('/api/orders', { ...order, items: [{ id: 'ocean-stud-earrings', qty: 1 }] })).status, 400); // draft, not for sale
  assert.equal((await post('/api/orders', { ...order, items: [{ id: 'shell-drop-earrings', qty: 999 }] })).status, 400);
  assert.equal((await post('/api/orders', { ...order, items: [{ id: 'shell-drop-earrings', qty: '2' }] })).status, 400);
  assert.equal((await post('/api/orders', { ...order, phone: '12345' })).status, 400);
  assert.equal((await post('/api/orders', { ...order, method: 'delivery', address: '' })).status, 400);
  assert.equal((await post('/api/orders', { ...order, website: 'http://spam' })).status, 400);
});

test('an order cannot be read without its private token', async () => {
  assert.equal((await fetch(`${BASE}/api/orders/${ref}`)).status, 404);
  assert.equal((await fetch(`${BASE}/api/orders/${ref}?t=wrong`)).status, 404);
  assert.equal((await fetch(`${BASE}/api/orders/H4U-ZZZZZZ?t=${token}`)).status, 404);
});

test('proof upload checks file contents, not the name or type header', async () => {
  const fake = new TextEncoder().encode('<script>alert(1)</script>');
  assert.equal((await upload(ref, token, fake, 'x.png', 'image/png')).status, 415);
  assert.equal((await upload(ref, 'wrong', PNG)).status, 404);
  const ok = await upload(ref, token, PNG);
  assert.equal(ok.status, 200);
  const o = await (await fetch(`${BASE}/api/orders/${ref}?t=${token}`)).json();
  assert.equal(o.status, 'proof_submitted');
});

test('admin API refuses requests without a session', async () => {
  for (const p of ['/api/admin/orders', `/api/admin/orders/${ref}`, `/api/admin/orders/${ref}/proof`, '/api/admin/settings']) {
    assert.equal((await fetch(BASE + p)).status, 401, p);
  }
  assert.equal((await fetch(BASE + '/api/admin/orders', { headers: { Cookie: '__Host-h4u_admin=forged' } })).status, 401);
  assert.equal((await post(`/api/admin/orders/${ref}/action`, { action: 'confirm', amount: 64 }, ORIGIN)).status, 401);
});

test('login needs the right password and a same-site origin', async () => {
  assert.equal((await post('/api/admin/login', { password: PASS })).status, 403);
  assert.equal((await post('/api/admin/login', { password: 'nope' }, ORIGIN)).status, 401);
  const res = await post('/api/admin/login', { password: PASS }, ORIGIN);
  assert.equal(res.status, 200);
  const set = res.headers.get('set-cookie');
  assert.match(set, /HttpOnly/); assert.match(set, /SameSite=Strict/); assert.match(set, /Secure/);
  cookie = set.split(';')[0];
});

test('admin sees the proof, rejects cross-site actions and confirms payment with a receipt', async () => {
  const list = await (await fetch(`${BASE}/api/admin/orders?status=proof_submitted`, { headers: { Cookie: cookie } })).json();
  assert.ok(list.orders.some((o) => o.ref === ref));
  const proof = await fetch(`${BASE}/api/admin/orders/${ref}/proof`, { headers: { Cookie: cookie } });
  assert.equal(proof.status, 200);
  assert.equal(proof.headers.get('content-type'), 'image/png');
  assert.equal(proof.headers.get('x-content-type-options'), 'nosniff');

  assert.equal((await post(`/api/admin/orders/${ref}/action`, { action: 'confirm', amount: 64 }, { Cookie: cookie })).status, 403);
  assert.equal((await post(`/api/admin/orders/${ref}/action`, { action: 'confirm', amount: 64, status: 'paid' }, { Cookie: cookie, ...ORIGIN })).status, 400);
  const res = await post(`/api/admin/orders/${ref}/action`, { action: 'confirm', amount: 64 }, { Cookie: cookie, ...ORIGIN });
  assert.equal(res.status, 200);
  const d = await res.json();
  assert.equal(d.order.status, 'paid');
  assert.match(d.order.receipt_no, /^R\d{5}$/);
  // Confirming twice is refused, so a receipt is never issued twice.
  assert.equal((await post(`/api/admin/orders/${ref}/action`, { action: 'confirm', amount: 64 }, { Cookie: cookie, ...ORIGIN })).status, 409);
});

test('a paid order no longer accepts proof uploads', async () => {
  assert.equal((await upload(ref, token, PNG)).status, 409);
});

test('the same proof file on a second order is flagged to the admin', async () => {
  const r2 = await (await post('/api/orders', order)).json();
  assert.equal((await upload(r2.ref, r2.token, PNG)).status, 200);
  const d = await (await fetch(`${BASE}/api/admin/orders/${r2.ref}`, { headers: { Cookie: cookie } })).json();
  assert.ok(d.warnings.some((w) => w.includes(ref)), 'duplicate proof warning');
  const rej = await post(`/api/admin/orders/${r2.ref}/action`, { action: 'reject', note: 'Duplicate screenshot.' }, { Cookie: cookie, ...ORIGIN });
  assert.equal(rej.status, 200);
  const c = await (await fetch(`${BASE}/api/orders/${r2.ref}?t=${r2.token}`)).json();
  assert.equal(c.status, 'rejected');
  assert.equal(c.reject_reason, 'Duplicate screenshot.');
});

test('a new customer link replaces the old one', async () => {
  const res = await fetch(`${BASE}/api/admin/orders/${ref}/link`, { method: 'POST', headers: { Cookie: cookie, ...ORIGIN } });
  const { token: fresh } = await res.json();
  assert.equal((await fetch(`${BASE}/api/orders/${ref}?t=${token}`)).status, 404);
  assert.equal((await fetch(`${BASE}/api/orders/${ref}?t=${fresh}`)).status, 200);
});

test('search treats wildcards as text', async () => {
  const res = await fetch(`${BASE}/api/admin/orders?status=all&q=%25`, { headers: { Cookie: cookie } });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).orders.length, 0);
});

test('logout ends the session', async () => {
  await fetch(BASE + '/api/admin/logout', { method: 'POST', headers: { Cookie: cookie, ...ORIGIN } });
  assert.equal((await fetch(BASE + '/api/admin/orders', { headers: { Cookie: cookie } })).status, 401);
});

test('repeated wrong passwords are locked out', async () => {
  let last;
  for (let i = 0; i < 6; i++) last = await post('/api/admin/login', { password: 'wrong-' + i }, ORIGIN);
  assert.equal(last.status, 429);
});
