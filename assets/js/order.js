/* Order page: status, how to pay, proof-of-payment upload, receipt link. Access is by the private link only. */
(function () {
  'use strict';
  var H = window.H4U, $ = function (s, r) { return (r || document).querySelector(s); };
  var qs = new URLSearchParams(location.search);
  var ref = qs.get('ref') || '', token = qs.get('t') || '';
  var root = $('#order'), file = null;
  var STEPS = [
    ['placed', 'Placed'], ['proof', 'Proof sent'], ['paid', 'Paid'], ['done', 'Collected']
  ];
  var STAGE = { pending_payment: 0, rejected: 1, proof_submitted: 1, paid: 2, completed: 3, cancelled: -1 };
  var HEAD = {
    pending_payment: ['Waiting for payment', 'Pay with mobile money, then upload a screenshot of the payment below.'],
    proof_submitted: ['We are checking your payment', 'We match your proof against our mobile money statement and confirm on WhatsApp, usually the same day.'],
    rejected: ['We could not confirm that payment', 'See the note below, then upload a new proof.'],
    paid: ['Payment confirmed', 'Thank you. Your receipt is ready.'],
    completed: ['All done', 'Thank you for shopping with Hippie4U.'],
    cancelled: ['Order cancelled', 'Message us on WhatsApp if this is a mistake.']
  };

  if (!ref || !token) { showError('This link is incomplete. Open the link from your order confirmation, or message us on WhatsApp with your order number.'); return; }

  function showError(msg) {
    root.innerHTML = '<div class="order-head"><p class="kicker">Order</p><h1>We could not open this order</h1><p class="dek">' + H.esc(msg) + '</p></div>' +
      '<div class="copy-row"><a class="btn btn-ghost" href="shop.html">Back to the shop</a></div>';
  }

  function itemsHtml(o) {
    return '<div class="summary"><h2>Order summary</h2>' + o.items.map(function (it) {
      var p = H.product(it.id);
      return '<div class="item">' + (p ? '<img src="' + H.esc(p.img) + '" alt="" width="56" height="70">' : '<span></span>') +
        '<div><div class="n">' + H.esc(it.name) + '</div><div class="small">' + it.qty + ' x ' + H.money(it.price) + '</div></div><div>' + H.money(it.line) + '</div></div>';
    }).join('') +
      '<div class="sum-row"><span class="muted">Subtotal</span><span>' + H.money(o.subtotal) + '</span></div>' +
      '<div class="sum-row"><span class="muted">' + (o.method === 'delivery' ? 'Delivery' : 'Pickup') + '</span><span>' + (o.method === 'delivery' ? (o.delivery_fee ? H.money(o.delivery_fee) : 'Confirmed on WhatsApp') : 'Free') + '</span></div>' +
      '<div class="sum-row total"><span>Total</span><strong>' + H.money(o.total) + '</strong></div>' +
      '<div class="small" style="margin-top:8px">' + H.esc(o.name) + ', ' + H.esc(o.phone) + '<br>' +
      (o.method === 'delivery' ? 'Deliver to: ' + H.esc(o.address) : 'Pickup' + (o.pickup_details ? ': ' + H.esc(o.pickup_details) : '')) +
      (o.notes ? '<br>Note: ' + H.esc(o.notes) : '') + '</div></div>';
  }

  function payPanel(o) {
    var canUpload = ['pending_payment', 'rejected', 'proof_submitted'].indexOf(o.status) > -1 && o.proofs_left > 0;
    var html = '';
    if (o.status === 'rejected' && o.reject_reason) {
      html += '<div class="notice bad" role="alert"><strong>Why we could not confirm it:</strong> ' + H.esc(o.reject_reason) + '</div>';
    }
    if (o.status !== 'proof_submitted') {
      html += '<div class="panel"><p class="kicker">Amount to pay</p><p class="pay-amount">' + H.money(o.total) + '</p>' +
        (o.method === 'delivery' && !o.delivery_fee ? '<p class="small">Items only. We confirm any delivery fee with you on WhatsApp before you pay it.</p>' : '') +
        (o.payment_details
          ? '<div><p class="small" style="margin-bottom:8px">Pay to</p><div class="pay-details">' + H.esc(o.payment_details) + '</div></div>'
          : '<div class="notice">We will send you our mobile money details on WhatsApp shortly. You can also <a class="text-link" href="' + waLink(o, 'Hi Hippie4U, please send payment details for order ' + o.ref + '.') + '" target="_blank" rel="noopener">ask for them now</a>.</div>') +
        '<p class="small">Use <strong class="ref">' + H.esc(o.ref) + '</strong> as the payment reference so we can match it quickly.</p></div>';
    } else {
      html += '<div class="panel"><div class="status-msg">' + H.icon('clock') + '<div><h2>Proof received</h2><p class="muted">Sent ' + when(o.proof_at) + (o.txn_ref ? '. Transaction ID ' + H.esc(o.txn_ref) : '') + '. You will get a WhatsApp message once it is confirmed.</p></div></div></div>';
    }
    if (canUpload) {
      html += '<form class="panel form-stack" id="proof-form" novalidate>' +
        '<h2>' + (o.status === 'proof_submitted' ? 'Sent the wrong file?' : 'Upload proof of payment') + '</h2>' +
        '<label class="drop" id="drop">' + H.icon('upload') + '<strong>Choose a screenshot or PDF</strong><span class="small">JPG, PNG, WEBP or PDF, up to 5 MB</span>' +
        '<input type="file" name="proof" id="proof" accept="image/jpeg,image/png,image/webp,application/pdf"></label>' +
        '<div class="preview" id="preview" hidden></div>' +
        '<div class="field"><label for="txn_ref">Transaction ID <span class="muted">(optional)</span></label>' +
        '<input class="input" id="txn_ref" name="txn_ref" maxlength="60" autocomplete="off" placeholder="From your mobile money SMS">' +
        '<span class="help">The ID in the confirmation SMS helps us find your payment faster.</span></div>' +
        '<div class="notice bad" id="proof-error" role="alert" tabindex="-1" hidden></div>' +
        '<button class="btn btn-primary btn-block" id="proof-btn" type="submit">' + H.icon('upload') + '<span>' + (o.status === 'proof_submitted' ? 'Replace proof' : 'Send proof') + '</span></button>' +
        '</form>';
    } else if (['pending_payment', 'rejected', 'proof_submitted'].indexOf(o.status) > -1) {
      html += '<div class="notice">You have reached the upload limit for this order. Please send the proof to us on WhatsApp.</div>';
    }
    return html;
  }

  function when(iso) {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString('en-ZM', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return H.esc(iso); }
  }
  function waLink(o, text) { return 'https://wa.me/' + H.whatsapp + '?text=' + encodeURIComponent(text); }

  function render(o) {
    document.title = o.ref + ' | Hippie4U';
    var stage = STAGE[o.status];
    var steps = STEPS.map(function (s, i) {
      var label = i === 3 ? (o.method === 'delivery' ? 'Delivered' : 'Collected') : s[1];
      var cls = stage < 0 ? '' : i < stage ? 'done' : i === stage ? 'now' : '';
      if (o.status === 'completed') cls = 'done';
      return '<li class="' + cls + '">' + label + '</li>';
    }).join('');
    var head = HEAD[o.status];
    var isNew = qs.get('new') === '1';
    var receipt = o.receipt_no && (o.status === 'paid' || o.status === 'completed')
      ? '<div class="panel"><div class="status-msg ok">' + H.icon('ok') + '<div><h2>Receipt ' + H.esc(o.receipt_no) + '</h2><p class="muted">Paid ' + H.money(o.amount_received != null ? o.amount_received : o.total) + ' on ' + when(o.paid_at) + '.</p></div></div>' +
        '<a class="btn btn-primary" href="receipt.html?ref=' + encodeURIComponent(o.ref) + '&t=' + encodeURIComponent(token) + '">' + H.icon('receipt') + 'View and save receipt</a></div>'
      : '';

    root.innerHTML =
      '<div class="order-head">' +
        '<p class="kicker">Order <span class="ref">' + H.esc(o.ref) + '</span></p>' +
        '<h1>' + (isNew && o.status === 'pending_payment' ? 'Thank you, ' + H.esc(o.name.split(' ')[0]) + '.' : head[0]) + '</h1>' +
        '<p class="dek">' + (isNew && o.status === 'pending_payment' ? 'Your order is in. One step left: pay with mobile money and upload a screenshot below.' : head[1]) + '</p>' +
        (stage >= 0 ? '<ol class="track" aria-label="Order progress">' + steps + '</ol>' : '') +
      '</div>' +
      '<div class="order-grid"><div class="form-stack">' + receipt + payPanel(o) +
        '<div class="panel"><h2 style="font-size:26px">Keep this page</h2><p class="muted">This private link is how you check your order and get your receipt. No account needed. It is also saved on this device.</p>' +
        '<div class="copy-row"><button type="button" class="btn btn-ghost btn-sm" id="copy-link">' + H.icon('copy') + 'Copy link</button>' +
        '<a class="btn btn-ghost btn-sm" href="' + waLink(o, 'Hi Hippie4U, about my order ' + o.ref + ':') + '" target="_blank" rel="noopener">' + H.icon('whatsapp') + 'Message us</a></div></div>' +
      '</div>' + itemsHtml(o) + '</div>';

    wireUpload(o);
    $('#copy-link').addEventListener('click', function () {
      var url = location.origin + location.pathname + '?ref=' + encodeURIComponent(o.ref) + '&t=' + encodeURIComponent(token);
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { H.toast('Link copied', false); }, function () { prompt('Copy this link', url); });
    });
    if (isNew) history.replaceState(null, '', location.pathname + '?ref=' + encodeURIComponent(o.ref) + '&t=' + encodeURIComponent(token));
  }

  function wireUpload(o) {
    var form = $('#proof-form');
    if (!form) return;
    var input = $('#proof'), drop = $('#drop'), preview = $('#preview'), err = $('#proof-error');
    function pick(f) {
      err.hidden = true; file = null; preview.hidden = true;
      if (!f) return;
      if (['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].indexOf(f.type) < 0) { fail('That file type is not supported. Upload a JPG, PNG, WEBP or PDF.'); return; }
      if (f.size > 5 * 1024 * 1024) { fail('That file is larger than 5 MB. Take a screenshot instead.'); return; }
      file = f;
      var isImg = f.type.indexOf('image/') === 0;
      var url = isImg ? URL.createObjectURL(f) : '';
      preview.innerHTML = (isImg ? '<img src="' + url + '" alt="Your proof of payment">' : H.icon('receipt')) +
        '<div class="meta"><strong>' + H.esc(f.name) + '</strong><div class="small">' + Math.round(f.size / 1024) + ' KB</div></div>' +
        '<button type="button" class="icon-btn" id="unpick" aria-label="Remove file">' + H.icon('x') + '</button>';
      preview.hidden = false;
      $('#unpick').addEventListener('click', function () { input.value = ''; pick(null); input.focus(); });
    }
    function fail(msg) { err.textContent = msg; err.hidden = false; err.focus(); }
    input.addEventListener('change', function () { pick(input.files[0]); });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('drag'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('drag'); }); });
    drop.addEventListener('drop', function (e) { if (e.dataTransfer.files[0]) pick(e.dataTransfer.files[0]); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!file) { fail('Choose a screenshot or PDF of your payment first.'); return; }
      var btn = $('#proof-btn');
      btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.lastChild.textContent = 'Uploading...';
      var fd = new FormData();
      fd.append('proof', file);
      fd.append('txn_ref', $('#txn_ref').value.trim());
      H.api('/api/orders/' + encodeURIComponent(o.ref) + '/proof?t=' + encodeURIComponent(token), { method: 'POST', form: fd, timeout: 60000 })
        .then(function () { H.toast('Proof sent. We will confirm on WhatsApp.', false); load(); window.scrollTo({ top: 0, behavior: 'smooth' }); })
        .catch(function (x) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.lastChild.textContent = 'Try again'; fail(x.message); });
    });
  }

  function load() {
    return H.api('/api/orders/' + encodeURIComponent(ref) + '?t=' + encodeURIComponent(token)).then(function (o) {
      H.rememberOrder({ ref: o.ref, t: token, total: o.total, at: Date.now() });
      render(o);
    }).catch(function (e) { showError(e.status === 404 && !e.offline ? 'We could not find that order. Check the link, or message us on WhatsApp with your order number.' : e.message); });
  }

  H.ready.then(function (D) { H.whatsapp = D.whatsapp; load(); }, function () { H.whatsapp = '260765653013'; load(); });
})();
