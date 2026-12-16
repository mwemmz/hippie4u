/* Owner admin: sign in, check proofs of payment, confirm or reject, issue receipts, update payment details. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n) { return '<svg class="icon" aria-hidden="true"><use href="assets/img/icons.svg#i-' + n + '"></use></svg>'; }
  function money(n) { return 'K' + Number(n).toLocaleString('en-ZM'); }
  function when(iso) { try { return new Date(iso).toLocaleString('en-ZM', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return esc(iso); } }
  function ago(iso) {
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return Math.floor(s / 86400) + ' d ago';
  }
  var LABEL = { proof_submitted: 'To check', pending_payment: 'Awaiting payment', rejected: 'Needs new proof', paid: 'Paid', completed: 'Completed', cancelled: 'Cancelled' };
  var TABS = ['proof_submitted', 'pending_payment', 'rejected', 'paid', 'completed', 'cancelled', 'all'];

  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opts.json !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.json); }
    return fetch(path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401 && path !== '/api/admin/login') { showLogin('Your session ended. Please sign in again.'); throw new Error('auth'); }
        if (!r.ok) throw new Error(d.error || 'Request failed.');
        return d;
      });
    });
  }
  function toast(msg) {
    var t = $('#admin-toast'); t.textContent = msg;
    // A manual popover sits in the top layer, so the message shows above open dialogs.
    if (t.showPopover) { try { t.hidePopover(); } catch (e) {} t.showPopover(); }
    requestAnimationFrame(function () { t.classList.add('show'); });
    clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('show'); setTimeout(function () { if (t.hidePopover && !t.classList.contains('show')) try { t.hidePopover(); } catch (e) {} }, 300); }, 2600);
  }

  /* ---------- auth ---------- */
  function showLogin(msg) {
    $('#app').hidden = true; $('#login').hidden = false;
    $('#login-error').hidden = !msg; $('#login-error').textContent = msg || '';
    $('#password').focus();
  }
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('#login-btn'); btn.disabled = true;
    api('/api/admin/login', { method: 'POST', json: { password: $('#password').value } }).then(function () {
      $('#password').value = ''; start();
    }).catch(function (x) { $('#login-error').textContent = x.message; $('#login-error').hidden = false; }).finally(function () { btn.disabled = false; });
  });
  $('#signout').addEventListener('click', function () { api('/api/admin/logout', { method: 'POST' }).finally(function () { showLogin(); }); });

  /* ---------- list ---------- */
  var state = { status: 'proof_submitted', q: '' }, counts = {};
  function renderTabs() {
    $('#tabs').innerHTML = TABS.map(function (s) {
      var n = s === 'all' ? Object.keys(counts).reduce(function (a, k) { return a + counts[k]; }, 0) : (counts[s] || 0);
      return '<button type="button" class="tab" data-status="' + s + '" aria-pressed="' + (state.status === s) + '">' + (s === 'all' ? 'All' : LABEL[s]) + '<span>' + n + '</span></button>';
    }).join('');
  }
  function loadList() {
    var qs = '?status=' + encodeURIComponent(state.status) + (state.q ? '&q=' + encodeURIComponent(state.q) : '');
    return api('/api/admin/orders' + qs).then(function (d) {
      counts = d.counts; renderTabs();
      var list = $('#list');
      if (!d.orders.length) {
        list.innerHTML = '<div class="a-empty"><p class="a-empty-title">' + (state.q ? 'No orders match that search.' : state.status === 'proof_submitted' ? 'Nothing to check right now.' : 'No orders here yet.') + '</p><p class="muted">' + (state.status === 'proof_submitted' ? 'New proofs of payment will appear here.' : '') + '</p></div>';
        return;
      }
      list.innerHTML = d.orders.map(function (o) {
        return '<button type="button" class="row" data-ref="' + o.ref + '">' +
          '<span class="r-ref">' + o.ref + '</span>' +
          '<span class="r-name">' + esc(o.name) + '<small>' + esc(o.phone) + ' · ' + (o.method === 'delivery' ? 'Delivery' : 'Pickup') + '</small></span>' +
          '<span class="r-total">' + money(o.total) + '</span>' +
          '<span class="badge s-' + o.status + '">' + LABEL[o.status] + '</span>' +
          '<span class="r-time">' + ago(o.updated_at) + '</span></button>';
      }).join('');
    }).catch(function (e) { if (e.message !== 'auth') $('#list').innerHTML = '<div class="notice bad">' + esc(e.message) + '</div>'; });
  }
  $('#tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-status]'); if (!b) return; state.status = b.dataset.status; loadList(); });
  var qTimer;
  $('#search').addEventListener('input', function (e) { clearTimeout(qTimer); qTimer = setTimeout(function () { state.q = e.target.value.trim(); if (state.q) state.status = 'all'; loadList(); }, 250); });
  $('#refresh').addEventListener('click', function () { loadList(); toast('Updated'); });
  $('#list').addEventListener('click', function (e) { var r = e.target.closest('[data-ref]'); if (r) openOrder(r.dataset.ref, r); });

  /* ---------- detail ---------- */
  var panel = $('#detail'), current = null;
  function waNumber(phone) { return phone.replace(/\D/g, ''); }
  function waHref(o, text) { return 'https://wa.me/' + waNumber(o.phone) + '?text=' + encodeURIComponent(text); }

  function openOrder(ref, opener) {
    api('/api/admin/orders/' + ref).then(function (d) {
      renderDetail(d);
      if (!panel.open) { panel._opener = opener; panel.showModal(); }
      history.replaceState(null, '', '#' + ref);
    }).catch(function (e) { if (e.message !== 'auth') toast(e.message); });
  }
  panel.addEventListener('close', function () { history.replaceState(null, '', location.pathname); if (panel._opener && document.contains(panel._opener)) panel._opener.focus(); });
  panel.addEventListener('click', function (e) { if (e.target === panel) panel.close(); });

  function renderDetail(d) {
    var o = d.order; current = o;
    var proof = '';
    if (o.proof_uploaded) {
      var src = '/api/admin/orders/' + o.ref + '/proof?v=' + encodeURIComponent(o.proof_at);
      proof = '<section class="d-sec"><h3>Proof of payment</h3><p class="muted">Uploaded ' + when(o.proof_at) + (o.txn_ref ? '. Transaction ID <strong>' + esc(o.txn_ref) + '</strong>' : '. No transaction ID given') + '.</p>' +
        '<a class="proof" href="' + src + '" target="_blank" rel="noopener"><img src="' + src + '" alt="Proof of payment for ' + o.ref + '"></a>' +
        '<p class="small">Check your mobile money statement for this amount and reference before confirming. A screenshot alone can be edited.</p></section>';
    }
    var warn = d.warnings.map(function (w) { return '<div class="notice warn">' + icon('warn') + ' ' + esc(w) + '</div>'; }).join('');
    var actions = '';
    if (['proof_submitted', 'pending_payment', 'rejected'].indexOf(o.status) > -1) {
      actions += '<form class="d-sec act" data-act="confirm"><h3>Confirm payment</h3>' +
        '<div class="two"><div class="field"><label for="amt">Amount received (K)</label><input class="input" id="amt" name="amount" inputmode="numeric" pattern="[0-9]*" value="' + o.total + '" required></div>' +
        '<div class="field"><label for="cnote">Note <span class="muted">(optional)</span></label><input class="input" id="cnote" name="note" maxlength="300" placeholder="e.g. Airtel Money, checked statement"></div></div>' +
        '<button class="btn btn-primary" type="submit">' + icon('ok') + 'Confirm and issue receipt</button></form>';
    }
    if (o.status === 'proof_submitted') {
      actions += '<form class="d-sec act" data-act="reject"><h3>Reject this proof</h3><div class="field"><label for="reason">Reason the customer will see</label>' +
        '<textarea class="input" id="reason" name="note" maxlength="300" required placeholder="e.g. We could not find this payment. Please check the number you paid to."></textarea></div>' +
        '<button class="btn btn-danger" type="submit">' + icon('bad') + 'Reject and ask for new proof</button></form>';
    }
    if (o.status === 'paid') {
      actions += '<form class="d-sec act" data-act="complete"><h3>' + (o.method === 'delivery' ? 'Delivered?' : 'Collected?') + '</h3>' +
        '<button class="btn btn-primary" type="submit">' + icon('check') + 'Mark ' + (o.method === 'delivery' ? 'delivered' : 'collected') + '</button></form>';
    }
    if (['proof_submitted', 'pending_payment', 'rejected'].indexOf(o.status) > -1) {
      actions += '<form class="d-sec act" data-act="cancel"><button class="text-link danger" type="submit">Cancel this order</button></form>';
    }

    var msgFor = {
      paid: 'Hi ' + o.name.split(' ')[0] + ', your payment of ' + money(o.amount_received != null ? o.amount_received : o.total) + ' for order ' + o.ref + ' is confirmed. Thank you! Your receipt: ',
      rejected: 'Hi ' + o.name.split(' ')[0] + ', we could not confirm the payment for order ' + o.ref + '. ' + (o.reject_reason || '') + ' Please upload a new proof here: ',
      pending_payment: 'Hi ' + o.name.split(' ')[0] + ', thank you for order ' + o.ref + ' (' + money(o.total) + '). Your order page with payment details: ',
      proof_submitted: 'Hi ' + o.name.split(' ')[0] + ', we received your proof for order ' + o.ref + ' and are checking it. Your order page: ',
      completed: 'Hi ' + o.name.split(' ')[0] + ', thank you for shopping with Hippie4U. Your receipt for order ' + o.ref + ': ',
      cancelled: 'Hi ' + o.name.split(' ')[0] + ', about your order ' + o.ref + ': '
    }[o.status];

    $('#detail-body').innerHTML =
      '<header class="d-head"><div><p class="kicker">' + o.ref + '</p><h2>' + esc(o.name) + '</h2><span class="badge s-' + o.status + '">' + LABEL[o.status] + '</span>' +
        (o.receipt_no ? ' <span class="badge">Receipt ' + o.receipt_no + '</span>' : '') + '</div>' +
        '<button type="button" class="icon-btn" data-close aria-label="Close">' + icon('x') + '</button></header>' +
      warn +
      '<section class="d-sec"><div class="kv"><span>Phone</span><a href="tel:' + esc(o.phone) + '">' + esc(o.phone) + '</a>' +
        '<span>Getting it by</span><span>' + (o.method === 'delivery' ? 'Delivery to ' + esc(o.address) : 'Pickup') + '</span>' +
        (o.notes ? '<span>Note</span><span>' + esc(o.notes) + '</span>' : '') +
        '<span>Placed</span><span>' + when(o.created_at) + '</span></div>' +
        '<div class="wa-row"><button type="button" class="btn btn-ghost btn-sm" id="wa-prep">' + icon('whatsapp') + 'Message with order link</button>' +
        '<a class="btn btn-ghost btn-sm" href="' + waHref(o, 'Hi ' + o.name.split(' ')[0] + ', about your Hippie4U order ' + o.ref + ': ') + '" target="_blank" rel="noopener">' + icon('whatsapp') + 'Message</a>' +
        (o.receipt_no ? '<a class="btn btn-ghost btn-sm" href="receipt.html?ref=' + o.ref + '&admin=1">' + icon('receipt') + 'Receipt</a>' : '') + '</div>' +
        '<p class="small" id="wa-note" hidden></p></section>' +
      '<section class="d-sec"><h3>Items</h3>' + o.items.map(function (it) { return '<div class="sum-row"><span>' + it.qty + ' x ' + esc(it.name) + '</span><span>' + money(it.line) + '</span></div>'; }).join('') +
        (o.delivery_fee ? '<div class="sum-row"><span>Delivery</span><span>' + money(o.delivery_fee) + '</span></div>' : '') +
        '<div class="sum-row total"><span>Total</span><strong>' + money(o.total) + '</strong></div>' +
        (o.amount_received != null ? '<div class="sum-row"><span>Received</span><span>' + money(o.amount_received) + '</span></div>' : '') + '</section>' +
      proof + actions +
      '<section class="d-sec"><h3>History</h3><ol class="events">' + d.events.map(function (ev) {
        return '<li><span>' + when(ev.at) + '</span><span><strong>' + esc(ev.actor) + '</strong> ' + esc(ev.note || ev.type.replace('_', ' ')) + '</span></li>';
      }).join('') + '</ol></section>';

    var pimg = $('.proof img', panel);
    if (pimg) pimg.addEventListener('error', function () {
      var s = document.createElement('span'); s.className = 'pdf'; s.textContent = 'PDF proof: open it in a new tab';
      pimg.replaceWith(s);
    });
    $$('.act', panel).forEach(function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var act = f.dataset.act, body = { action: act };
        var note = f.elements.note; if (note) body.note = note.value.trim();
        if (act === 'confirm') {
          var amt = parseInt(f.elements.amount.value, 10);
          if (!(amt >= 0)) { toast('Enter the amount you received.'); f.elements.amount.focus(); return; }
          if (amt !== o.total && !confirm('You received ' + money(amt) + ' but the order total is ' + money(o.total) + '. Confirm anyway?')) return;
          body.amount = amt;
        }
        if (act === 'reject' && !body.note) { toast('Add a reason for the customer.'); return; }
        if (act === 'cancel' && !confirm('Cancel order ' + o.ref + '? The customer will not be able to pay for it.')) return;
        var btn = f.querySelector('button[type="submit"]'); btn.disabled = true;
        api('/api/admin/orders/' + o.ref + '/action', { method: 'POST', json: body }).then(function (res) {
          renderDetail(res); loadList();
          toast({ confirm: 'Payment confirmed. Receipt issued.', reject: 'Proof rejected.', complete: 'Order completed.', cancel: 'Order cancelled.' }[act]);
          var prep = $('#wa-prep'); if (prep && act !== 'cancel') prep.classList.add('btn-accent');
        }).catch(function (x) { btn.disabled = false; if (x.message !== 'auth') toast(x.message); });
      });
    });
    $('#wa-prep').addEventListener('click', function () {
      if (!confirm('This creates a new private link for the customer and sends it on WhatsApp. Any older link they have will stop working. Continue?')) return;
      api('/api/admin/orders/' + o.ref + '/link', { method: 'POST' }).then(function (res) {
        var page = (o.receipt_no ? 'receipt.html' : 'order.html') + '?ref=' + o.ref + '&t=' + encodeURIComponent(res.token);
        var link = location.origin + '/' + page;
        var btn = $('#wa-prep');
        var a = document.createElement('a');
        a.className = 'btn btn-accent btn-sm'; a.target = '_blank'; a.rel = 'noopener';
        a.href = waHref(o, msgFor + link);
        a.innerHTML = icon('whatsapp') + 'Open WhatsApp';
        btn.replaceWith(a); a.focus();
        var note = $('#wa-note'); note.hidden = false; note.textContent = 'Link ready. Tap Open WhatsApp to send it.';
      }).catch(function (x) { if (x.message !== 'auth') toast(x.message); });
    });
  }

  /* ---------- settings ---------- */
  var settingsDlg = $('#settings');
  $('#open-settings').addEventListener('click', function () {
    api('/api/admin/settings').then(function (s) {
      var f = $('#settings-form');
      f.elements.payment_details.value = s.payment_details;
      f.elements.pickup_details.value = s.pickup_details;
      f.elements.delivery_fee.value = s.delivery_fee;
      settingsDlg.showModal();
    }).catch(function (e) { if (e.message !== 'auth') toast(e.message); });
  });
  settingsDlg.addEventListener('click', function (e) { if (e.target === settingsDlg || e.target.closest('[data-close]')) settingsDlg.close(); });
  $('#settings-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    var fee = parseInt(f.elements.delivery_fee.value || '0', 10);
    api('/api/admin/settings', { method: 'PUT', json: { payment_details: f.elements.payment_details.value, pickup_details: f.elements.pickup_details.value, delivery_fee: isNaN(fee) ? 0 : fee } })
      .then(function () { settingsDlg.close(); toast('Settings saved.'); })
      .catch(function (x) { if (x.message !== 'auth') toast(x.message); });
  });
  panel.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) panel.close(); });

  /* ---------- boot ---------- */
  function start() {
    $('#login').hidden = true; $('#app').hidden = false;
    loadList().then(function () { var h = location.hash.replace('#', ''); if (/^H4U-[A-Z2-9]{6}$/.test(h)) openOrder(h); });
    clearInterval(start._i);
    start._i = setInterval(function () { if (!document.hidden && !panel.open) loadList(); }, 60000);
  }
  fetch('/api/admin/me', { credentials: 'same-origin' }).then(function (r) { if (r.ok) start(); else showLogin(); }, function () { showLogin('Could not reach the server.'); });
})();
