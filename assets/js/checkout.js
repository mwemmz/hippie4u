/* Guest checkout: no account, just a name, a WhatsApp number and pickup or delivery. */
(function () {
  'use strict';
  var H = window.H4U, $ = function (s) { return document.querySelector(s); };
  var form = $('#checkout-form'), summary = $('#summary'), errBox = $('#form-error');
  var config = { delivery_fee: 0, pickup_details: '' }, online = true;

  function method() { var r = form.querySelector('input[name="method"]:checked'); return r ? r.value : 'pickup'; }

  function renderSummary() {
    var items = H.bag.items();
    if (!items.length) {
      $('#checkout-main').hidden = true;
      $('#checkout-empty').hidden = false;
      return;
    }
    var fee = method() === 'delivery' ? config.delivery_fee : 0;
    var sub = H.bag.total();
    summary.innerHTML = '<h2>Your order</h2>' + items.map(function (it) {
      return '<div class="item"><img src="' + H.esc(it.p.img) + '" alt="" width="56" height="70"><div><div class="n">' + H.esc(it.p.name) + '</div><div class="small">' + it.qty + ' x ' + H.money(it.p.price) + '</div></div><div>' + H.money(it.qty * it.p.price) + '</div></div>';
    }).join('') +
      '<div class="sum-row"><span class="muted">Subtotal</span><span>' + H.money(sub) + '</span></div>' +
      '<div class="sum-row"><span class="muted">' + (method() === 'delivery' ? 'Delivery' : 'Pickup') + '</span><span>' + (method() === 'delivery' ? (fee ? H.money(fee) : 'Confirmed on WhatsApp') : 'Free') + '</span></div>' +
      '<div class="sum-row total"><span>Total</span><strong>' + H.money(sub + fee) + '</strong></div>' +
      '<button type="button" class="text-link" data-bag-open style="justify-self:start">Edit bag</button>';
    $('#place-label').textContent = 'Place order, ' + H.money(sub + fee);
    $('#delivery-fee-text').textContent = config.delivery_fee ? H.money(config.delivery_fee) + ' delivery fee' : 'Fee confirmed on WhatsApp';
    $('#pickup-text').textContent = config.pickup_details ? config.pickup_details : 'We send the pickup point on WhatsApp';
  }

  function showFieldError(name, msg) {
    var input = form.elements[name], el = document.getElementById(name + '-err');
    if (input && input.setAttribute) input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (el) { el.textContent = msg || ''; el.hidden = !msg; }
  }

  function validate() {
    var ok = true, first = null;
    var name = form.elements.name.value.trim();
    var phone = form.elements.phone.value.replace(/[\s\-().]/g, '');
    var address = form.elements.address.value.trim();
    function fail(f, msg) { showFieldError(f, msg); ok = false; first = first || form.elements[f]; }
    ['name', 'phone', 'address'].forEach(function (f) { showFieldError(f, ''); });
    if (name.length < 2) fail('name', 'Enter your name.');
    if (!/^(?:\+?260|0)?[79]\d{8}$/.test(phone)) fail('phone', 'Enter a Zambian mobile number, for example 0977 123 456.');
    if (method() === 'delivery' && address.length < 5) fail('address', 'Tell us where to deliver: area, street and a landmark.');
    if (first) first.focus();
    return ok;
  }

  function offlineMode() {
    online = false;
    $('#offline').hidden = false;
    var lines = ['Hi Hippie4U, I would like to order:', ''];
    H.bag.items().forEach(function (it) { lines.push('- ' + it.qty + ' x ' + it.p.name + ' (' + H.money(it.qty * it.p.price) + ')'); });
    lines.push('', 'Total: ' + H.money(H.bag.total()));
    $('#wa-order').href = 'https://wa.me/' + H.whatsapp + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  form.addEventListener('input', function (e) {
    if (['name', 'phone', 'address'].indexOf(e.target.name) > -1 && e.target.getAttribute('aria-invalid') === 'true') showFieldError(e.target.name, '');
  });
  form.addEventListener('change', function (e) {
    if (e.target.name === 'method') { $('#address-field').hidden = method() !== 'delivery'; renderSummary(); }
  });
  document.addEventListener('bag:change', renderSummary);
  document.addEventListener('click', function (e) { if (e.target.closest('[data-inc],[data-dec],[data-remove]')) setTimeout(renderSummary, 0); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    errBox.hidden = true;
    if (!online || !validate()) return;
    var btn = $('#place');
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    $('#place-label').textContent = 'Placing your order...';
    var payload = {
      name: form.elements.name.value.trim(),
      phone: form.elements.phone.value.trim(),
      method: method(),
      address: method() === 'delivery' ? form.elements.address.value.trim() : '',
      notes: form.elements.notes.value.trim(),
      items: H.bag.items().map(function (it) { return { id: it.id, qty: it.qty }; }),
      website: form.elements.website.value
    };
    H.api('/api/orders', { method: 'POST', json: payload }).then(function (res) {
      var total = H.bag.total() + (payload.method === 'delivery' ? config.delivery_fee : 0);
      H.rememberOrder({ ref: res.ref, t: res.token, total: total, at: Date.now() });
      try { localStorage.setItem('hippie4u_last_name', payload.name); localStorage.setItem('hippie4u_last_phone', payload.phone); } catch (x) {}
      H.bag.clear();
      location.href = 'order.html?ref=' + encodeURIComponent(res.ref) + '&t=' + encodeURIComponent(res.token) + '&new=1';
    }).catch(function (err) {
      btn.disabled = false; btn.removeAttribute('aria-busy');
      renderSummary();
      errBox.textContent = err.message;
      errBox.hidden = false;
      errBox.focus();
      if (err.offline && err.status === 404) offlineMode();
    });
  });

  H.ready.then(function (D) {
    H.whatsapp = D.whatsapp;
    try {
      form.elements.name.value = localStorage.getItem('hippie4u_last_name') || '';
      form.elements.phone.value = localStorage.getItem('hippie4u_last_phone') || '';
    } catch (x) {}
    renderSummary();
    return H.api('/api/config', { timeout: 8000 }).then(function (c) { config = c; renderSummary(); }, function () { offlineMode(); });
  });
})();
