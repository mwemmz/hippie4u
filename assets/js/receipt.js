/* Printable receipt. Opened by the customer (private order link) or by the owner from the admin. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var root = $('#receipt');
  var qs = new URLSearchParams(location.search);
  var ref = qs.get('ref') || '', token = qs.get('t') || '', admin = qs.get('admin') === '1';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return 'K' + Number(n).toLocaleString('en-ZM'); }
  function date(iso) { try { return new Date(iso).toLocaleDateString('en-ZM', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return esc(iso); } }

  function fail(msg) { root.innerHTML = '<p class="r-error">' + esc(msg) + '</p>'; }

  if (!/^H4U-[A-Z2-9]{6}$/.test(ref) || (!admin && !token)) { fail('This receipt link is incomplete.'); return; }
  var url = admin ? '/api/admin/orders/' + ref : '/api/orders/' + ref + '?t=' + encodeURIComponent(token);

  fetch(url, { credentials: 'same-origin' }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || 'Receipt not available.'); return d; });
  }).then(function (d) {
    var o = admin ? d.order : d;
    if (!o.receipt_no || (o.status !== 'paid' && o.status !== 'completed')) { fail('A receipt is issued once payment is confirmed.'); return; }
    document.title = 'Receipt ' + o.receipt_no + ' | Hippie4U';
    var paid = o.amount_received != null ? o.amount_received : o.total;
    root.innerHTML =
      '<header class="r-head"><div><img src="assets/img/logo-160.jpg" alt="" width="56" height="56"><div><div class="r-brand">Hippie4U</div><div class="r-sub">Hand-beaded jewellery, Zambia</div></div></div>' +
        '<div class="r-meta"><div class="r-title">Receipt</div><div>' + esc(o.receipt_no) + '</div></div></header>' +
      '<section class="r-grid">' +
        '<div><div class="r-label">Billed to</div><div>' + esc(o.name) + '</div><div>' + esc(o.phone) + '</div>' + (o.method === 'delivery' ? '<div>' + esc(o.address) + '</div>' : '<div>Pickup</div>') + '</div>' +
        '<div><div class="r-label">Order</div><div>' + esc(o.ref) + '</div><div>Placed ' + date(o.created_at) + '</div><div>Paid ' + date(o.paid_at) + '</div></div>' +
        '<div><div class="r-label">Payment</div><div>Mobile money</div>' + (o.txn_ref ? '<div>Transaction ' + esc(o.txn_ref) + '</div>' : '') + '</div>' +
      '</section>' +
      '<table class="r-table"><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>' +
        o.items.map(function (it) { return '<tr><td>' + esc(it.name) + '</td><td>' + it.qty + '</td><td>' + money(it.price) + '</td><td>' + money(it.line) + '</td></tr>'; }).join('') +
        (o.delivery_fee ? '<tr><td>Delivery</td><td></td><td></td><td>' + money(o.delivery_fee) + '</td></tr>' : '') +
      '</tbody><tfoot><tr><td colspan="3">Order total</td><td>' + money(o.total) + '</td></tr>' +
        '<tr class="r-paid"><td colspan="3">Amount paid</td><td>' + money(paid) + '</td></tr>' +
        (paid !== o.total ? '<tr><td colspan="3">' + (paid > o.total ? 'Paid over total' : 'Balance due') + '</td><td>' + money(Math.abs(o.total - paid)) + '</td></tr>' : '') +
      '</tfoot></table>' +
      '<div class="r-end"><footer class="r-foot">Thank you for supporting handmade work. Questions about this receipt: WhatsApp +260 76 565 3013, Instagram @_hippie4u.</footer>' +
      '<div class="r-stamp">Paid</div></div>';
  }).catch(function (e) { fail(e.message); });

  $('#print').addEventListener('click', function () { window.print(); });
  var back = $('#back');
  if (admin) back.href = 'admin.html#' + ref;
  else back.href = 'order.html?ref=' + encodeURIComponent(ref) + '&t=' + encodeURIComponent(token);
})();
