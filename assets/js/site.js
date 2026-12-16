(function () {
  'use strict';
  var D = window.H4U;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var live = D.products.filter(function (p) { return p.img; });
  var byId = {};
  D.products.forEach(function (p) { byId[p.id] = p; });
  var catName = {};
  D.categories.forEach(function (c) { catName[c.id] = c.name; });

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(name) { return '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"></use></svg>'; }
  function money(n) { return 'K' + n; }

  /* ---------- Dialog helpers ---------- */
  function openDialog(d, opener) {
    if (!d || d.open) return;
    d._opener = opener || document.activeElement;
    d.showModal();
  }
  function closeDialog(d) {
    if (!d || !d.open) return;
    d.close();
  }
  $$('dialog').forEach(function (d) {
    d.addEventListener('close', function () { if (d._opener && d._opener.focus) d._opener.focus(); });
    // click on the backdrop closes
    d.addEventListener('click', function (e) { if (e.target === d && d.dataset.backdropClose !== 'false') closeDialog(d); });
  });
  document.addEventListener('click', function (e) {
    var c = e.target.closest('[data-close]');
    if (c) closeDialog(c.closest('dialog'));
  });

  /* ---------- Mobile menu ---------- */
  var menu = $('#menu');
  var menuBtn = $('#menu-btn');
  if (menuBtn) menuBtn.addEventListener('click', function () { openDialog(menu, menuBtn); });
  if (menu) $$('a', menu).forEach(function (a) { a.addEventListener('click', function () { closeDialog(menu); }); });

  /* ---------- Cart ---------- */
  var KEY = 'hippie4u_cart';
  var cart = {};
  try { cart = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { cart = {}; }
  Object.keys(cart).forEach(function (id) { if (!byId[id] || !(cart[id] > 0)) delete cart[id]; });

  function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
  function count() { return Object.keys(cart).reduce(function (n, k) { return n + cart[k]; }, 0); }
  function total() { return Object.keys(cart).reduce(function (n, k) { return n + cart[k] * byId[k].price; }, 0); }

  function waLink() {
    var lines = ['Hi Hippie4U, I would like to order:', ''];
    Object.keys(cart).forEach(function (k) {
      var p = byId[k];
      lines.push('- ' + cart[k] + ' x ' + p.name + ' (' + money(p.price * cart[k]) + ')');
    });
    lines.push('', 'Total: ' + money(total()));
    return 'https://wa.me/' + D.whatsapp + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  var drawer = $('#cart');
  function renderCart() {
    var n = count();
    $$('.cart-count').forEach(function (b) {
      b.textContent = n;
      b.classList.toggle('has-items', n > 0);
    });
    $$('[data-cart-open]').forEach(function (b) { b.setAttribute('aria-label', n ? 'Open cart, ' + n + ' item' + (n === 1 ? '' : 's') : 'Open cart'); });
    if (!drawer) return;
    var body = $('.drawer-body', drawer);
    var foot = $('.drawer-foot', drawer);
    var ids = Object.keys(cart);
    if (!ids.length) {
      body.innerHTML = '<div class="cart-empty">' + icon('bag') +
        '<p>Your cart is empty</p><p>Add a few pieces and send the order to us on WhatsApp.</p>' +
        '<a class="btn btn-ghost" href="shop.html">Browse the shop</a></div>';
      foot.hidden = true;
      return;
    }
    foot.hidden = false;
    body.innerHTML = ids.map(function (k) {
      var p = byId[k];
      return '<div class="cart-line">' +
        '<img src="' + esc(p.img) + '" alt="" width="72" height="90" loading="lazy">' +
        '<div><div class="cart-line-name">' + esc(p.name) + '</div>' +
        '<div class="cart-line-price">' + money(p.price) + ' each</div>' +
        '<div class="qty"><button type="button" data-dec="' + k + '" aria-label="One less ' + esc(p.name) + '">' + icon('minus') + '</button>' +
        '<span aria-live="polite">' + cart[k] + '</span>' +
        '<button type="button" data-inc="' + k + '" aria-label="One more ' + esc(p.name) + '">' + icon('plus') + '</button></div></div>' +
        '<button type="button" class="icon-btn cart-remove" data-remove="' + k + '" aria-label="Remove ' + esc(p.name) + '">' + icon('trash') + '</button>' +
        '</div>';
    }).join('');
    $('#cart-total').textContent = money(total());
    $('#checkout').href = waLink();
  }

  function setAddedState(id) {
    $$('[data-add="' + id + '"]').forEach(function (b) {
      if (b.classList.contains('quick-add')) return;
      b.classList.add('added');
      b.innerHTML = icon('plus') + 'Added';
      clearTimeout(b._t);
      b._t = setTimeout(function () { b.classList.remove('added'); b.innerHTML = icon('plus') + 'Add to cart'; }, 1600);
    });
  }

  function add(id) {
    if (!byId[id]) return;
    cart[id] = (cart[id] || 0) + 1;
    save(); renderCart(); setAddedState(id);
    toast('Added ' + byId[id].name);
  }

  document.addEventListener('click', function (e) {
    var t;
    if ((t = e.target.closest('[data-add]'))) { e.preventDefault(); add(t.dataset.add); return; }
    if ((t = e.target.closest('[data-inc]'))) { cart[t.dataset.inc]++; save(); renderCart(); return; }
    if ((t = e.target.closest('[data-dec]'))) {
      var k = t.dataset.dec;
      cart[k]--; if (cart[k] <= 0) delete cart[k];
      save(); renderCart(); return;
    }
    if ((t = e.target.closest('[data-remove]'))) { delete cart[t.dataset.remove]; save(); renderCart(); return; }
    if ((t = e.target.closest('[data-cart-open]'))) { closeDialog($('dialog.quick[open]')); openDialog(drawer, t); return; }
    if ((t = e.target.closest('[data-quick]'))) { e.preventDefault(); quickView(t.dataset.quick, t); return; }
  });
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    try { cart = JSON.parse(e.newValue || '{}') || {}; } catch (x) { cart = {}; }
    renderCart();
  });

  /* ---------- Toast (transition based, so rapid adds retarget smoothly) ---------- */
  var toastEl;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      toastEl.innerHTML = '<span></span><button type="button" data-cart-open>View cart</button>';
      document.body.appendChild(toastEl);
    }
    toastEl.firstChild.textContent = msg;
    requestAnimationFrame(function () { toastEl.classList.add('show'); });
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  /* ---------- Product card markup ---------- */
  function card(p, eager) {
    return '<article class="card">' +
      '<button type="button" class="card-media" data-quick="' + p.id + '" aria-label="View ' + esc(p.name) + '">' +
      '<img src="' + esc(p.img) + '" alt="' + esc(p.name) + '" width="800" height="1000"' + (eager ? '' : ' loading="lazy"') + ' decoding="async"></button>' +
      '<div class="card-row"><div><div class="card-name">' + esc(p.name) + '</div><div class="card-cat">' + esc(catName[p.cat]) + '</div></div>' +
      '<div class="card-price">' + money(p.price) + '</div></div>' +
      '<button type="button" class="card-add" data-add="' + p.id + '">' + icon('plus') + 'Add to cart</button>' +
      '</article>';
  }

  /* ---------- Quick view ---------- */
  var quick = $('#quick');
  function quickView(id, opener) {
    var p = byId[id];
    if (!quick || !p) return;
    $('.quick-media img', quick).src = p.img;
    $('.quick-media img', quick).alt = p.name;
    $('.quick-cat', quick).textContent = catName[p.cat];
    $('#quick-title').textContent = p.name;
    $('.quick-price', quick).textContent = money(p.price);
    $('.quick-desc', quick).textContent = p.desc;
    $('.quick-add', quick).dataset.add = p.id;
    openDialog(quick, opener);
  }

  /* ---------- Featured rail (home) ---------- */
  var rail = $('#rail');
  if (rail) {
    rail.innerHTML = live.map(function (p) { return card(p); }).join('');
    var prev = $('#rail-prev'), next = $('#rail-next');
    var step = function () { var c = rail.firstElementChild; return c ? c.getBoundingClientRect().width + 20 : 300; };
    var sync = function () {
      prev.disabled = rail.scrollLeft < 4;
      next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4;
    };
    prev.addEventListener('click', function () { rail.scrollBy({ left: -step(), behavior: 'smooth' }); });
    next.addEventListener('click', function () { rail.scrollBy({ left: step(), behavior: 'smooth' }); });
    rail.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  }

  /* ---------- Shop grid ---------- */
  var grid = $('#grid');
  if (grid) {
    var state = { cat: 'all', q: '' };
    var hash = location.hash.replace('#', '');
    if (catName[hash]) state.cat = hash;
    var chips = $('#chips');
    chips.innerHTML = [{ id: 'all', name: 'All' }].concat(D.categories).map(function (c) {
      var n = c.id === 'all' ? live.length : live.filter(function (p) { return p.cat === c.id; }).length;
      return '<button type="button" class="chip" data-cat="' + c.id + '" aria-pressed="' + (state.cat === c.id) + '">' + esc(c.name) + ' <span aria-hidden="true">' + n + '</span></button>';
    }).join('');
    chips.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]'); if (!b) return;
      state.cat = b.dataset.cat;
      $$('.chip', chips).forEach(function (c) { c.setAttribute('aria-pressed', c === b); });
      history.replaceState(null, '', state.cat === 'all' ? location.pathname : '#' + state.cat);
      draw();
    });
    var input = $('#q');
    input.addEventListener('input', function () { state.q = input.value.trim().toLowerCase(); draw(); });

    var draw = function () {
      var list = live.filter(function (p) {
        if (state.cat !== 'all' && p.cat !== state.cat) return false;
        if (!state.q) return true;
        return (p.name + ' ' + p.desc + ' ' + catName[p.cat]).toLowerCase().indexOf(state.q) > -1;
      });
      $('#meta').textContent = list.length + (list.length === 1 ? ' piece' : ' pieces');
      if (!list.length) {
        grid.innerHTML = '';
        $('#empty').hidden = false;
        return;
      }
      $('#empty').hidden = true;
      grid.innerHTML = list.map(function (p, i) { return card(p, i < 4); }).join('');
    };
    $('#reset').addEventListener('click', function () {
      input.value = ''; state.q = ''; state.cat = 'all';
      $$('.chip', chips).forEach(function (c) { c.setAttribute('aria-pressed', c.dataset.cat === 'all'); });
      history.replaceState(null, '', location.pathname);
      draw(); input.focus();
    });
    draw();
  }

  /* ---------- Lightbox (shoots + lookbook) ---------- */
  var lb = $('#lightbox');
  if (lb) {
    var set = [], idx = 0;
    var img = $('.lightbox-stage img', lb);
    var show = function () {
      var it = set[idx];
      img.src = it.src; img.alt = it.alt;
      $('.lightbox-title', lb).textContent = it.title;
      $('#lb-line').textContent = it.line || '';
      $('#lb-count').textContent = set.length > 1 ? (idx + 1) + ' / ' + set.length : '';
      $('.lightbox-nav', lb).hidden = set.length < 2;
    };
    var go = function (d) { idx = (idx + d + set.length) % set.length; show(); };
    $('#lb-prev').addEventListener('click', function () { go(-1); });
    $('#lb-next').addEventListener('click', function () { go(1); });
    lb.addEventListener('keydown', function (e) {
      if (set.length < 2) return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    });
    var sx = null;
    lb.addEventListener('pointerdown', function (e) { sx = e.clientX; });
    lb.addEventListener('pointerup', function (e) {
      if (sx === null || set.length < 2) return;
      var dx = e.clientX - sx; sx = null;
      if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    });
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-shoot],[data-photo]');
      if (!t) return;
      if (t.dataset.shoot) {
        var s = D.shoots.filter(function (x) { return x.id === t.dataset.shoot; })[0];
        set = s.photos.map(function (src, i) { return { src: src, alt: s.name + ' shoot, photo ' + (i + 1), title: s.name, line: s.line }; });
      } else {
        set = $$('[data-photo]').map(function (el) { return { src: el.dataset.photo, alt: el.querySelector('img').alt, title: 'Lookbook', line: el.querySelector('img').alt }; });
        idx = $$('[data-photo]').indexOf(t);
        show(); openDialog(lb, t); return;
      }
      idx = 0; show(); openDialog(lb, t);
    });
  }

  /* ---------- Scroll reveal ---------- */
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    $$('[data-reveal]').forEach(function (el) { io.observe(el); });
  } else {
    $$('[data-reveal]').forEach(function (el) { el.classList.add('in'); });
  }

  var y = $('#year'); if (y) y.textContent = new Date().getFullYear();
  renderCart();
})();
