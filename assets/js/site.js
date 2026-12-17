/* Hippie4U storefront: catalogue, bag, quick view, shop filters, editorials lightbox. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(name) { return '<svg class="icon" aria-hidden="true"><use href="assets/img/icons.svg#i-' + name + '"></use></svg>'; }
  function money(n) { return 'K' + Number(n).toLocaleString('en-ZM'); }

  var MAX_QTY = 20;
  var BAG_KEY = 'hippie4u_cart';
  var ORDERS_KEY = 'hippie4u_orders';
  var D, live = [], byId = {}, catName = {};

  /* ---------- storage ---------- */
  function readJSON(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function writeJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  var bag = readJSON(BAG_KEY, {});
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) bag = {};

  function cleanBag() {
    Object.keys(bag).forEach(function (id) {
      var q = parseInt(bag[id], 10);
      if (!byId[id] || !(q > 0)) delete bag[id]; else bag[id] = Math.min(q, MAX_QTY);
    });
  }
  function saveBag() { writeJSON(BAG_KEY, bag); }
  function bagCount() { return Object.keys(bag).reduce(function (n, k) { return n + bag[k]; }, 0); }
  function bagTotal() { return Object.keys(bag).reduce(function (n, k) { return n + bag[k] * byId[k].price; }, 0); }
  function bagItems() { return Object.keys(bag).map(function (k) { return { id: k, qty: bag[k], p: byId[k] }; }); }

  /* ---------- dialogs ---------- */
  function openDialog(d, opener) { if (!d || d.open) return; d._opener = opener || document.activeElement; d.showModal(); }
  function closeDialog(d) { if (d && d.open) d.close(); }
  function wireDialogs() {
    $$('dialog').forEach(function (d) {
      if (d._wired) return; d._wired = true;
      d.addEventListener('close', function () { if (d._opener && d._opener.focus && document.contains(d._opener)) d._opener.focus(); });
      d.addEventListener('click', function (e) { if (e.target === d) closeDialog(d); });
    });
  }
  document.addEventListener('click', function (e) { var c = e.target.closest('[data-close]'); if (c) closeDialog(c.closest('dialog')); });

  /* ---------- menu ---------- */
  var menu = $('#menu');
  $$('[data-menu-open]').forEach(function (b) { b.addEventListener('click', function () { openDialog(menu, b); }); });
  if (menu) $$('a', menu).forEach(function (a) { a.addEventListener('click', function () { closeDialog(menu); }); });

  /* ---------- toast (transition-based so rapid adds retarget) ---------- */
  var toastEl;
  function toast(msg, withBag) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('popover', 'manual');
      toastEl.innerHTML = '<span></span><button type="button" data-bag-open>View bag</button>';
      document.body.appendChild(toastEl);
    }
    toastEl.firstChild.textContent = msg;
    toastEl.lastChild.hidden = withBag === false;
    // Top-layer popover so the message is visible above an open quick view or bag.
    if (toastEl.showPopover) { try { toastEl.hidePopover(); } catch (e) {} toastEl.showPopover(); }
    requestAnimationFrame(function () { requestAnimationFrame(function () { toastEl.classList.add('show'); }); });
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () {
      toastEl.classList.remove('show');
      setTimeout(function () { if (toastEl.hidePopover && !toastEl.classList.contains('show')) try { toastEl.hidePopover(); } catch (e) {} }, 300);
    }, 2600);
  }

  /* ---------- bag drawer ---------- */
  var drawer = $('#bag');
  function recentOrdersHtml() {
    var list = readJSON(ORDERS_KEY, []);
    if (!Array.isArray(list) || !list.length) return '';
    return '<div class="recent"><h3>Your recent orders</h3>' + list.slice(0, 5).map(function (o) {
      return '<a href="order.html?ref=' + encodeURIComponent(o.ref) + '&t=' + encodeURIComponent(o.t) + '"><span class="ref">' + esc(o.ref) + '</span><span>' + money(o.total) + '</span></a>';
    }).join('') + '</div>';
  }
  function renderBag() {
    var n = bagCount();
    $$('.count').forEach(function (b) { b.textContent = n; b.classList.toggle('has-items', n > 0); });
    $$('[data-bag-open]').forEach(function (b) { if (b.closest('.toast')) return; b.setAttribute('aria-label', n ? 'Open bag, ' + n + ' item' + (n === 1 ? '' : 's') : 'Open bag'); });
    if (!drawer) return;
    var body = $('.drawer-body', drawer), foot = $('.drawer-foot', drawer);
    var items = bagItems();
    if (!items.length) {
      body.innerHTML = '<div class="bag-empty"><h3>Your bag is empty</h3><p>Add a few pieces, then check out in under a minute. No account needed.</p><a class="btn btn-ghost" href="shop.html">Browse the shop</a></div>' + recentOrdersHtml();
      foot.hidden = true;
      return;
    }
    foot.hidden = false;
    body.innerHTML = items.map(function (it) {
      var p = it.p;
      return '<div class="line"><img src="' + esc(p.img) + '" alt="" width="76" height="96" loading="lazy">' +
        '<div><div class="line-name">' + esc(p.name) + '</div><div class="line-price">' + money(p.price) + '</div>' +
        '<div class="qty"><button type="button" data-dec="' + p.id + '" aria-label="One less ' + esc(p.name) + '">' + icon('minus') + '</button>' +
        '<span>' + it.qty + '</span>' +
        '<button type="button" data-inc="' + p.id + '" aria-label="One more ' + esc(p.name) + '"' + (it.qty >= MAX_QTY ? ' disabled' : '') + '>' + icon('plus') + '</button></div></div>' +
        '<button type="button" class="icon-btn" data-remove="' + p.id + '" aria-label="Remove ' + esc(p.name) + '">' + icon('trash') + '</button></div>';
    }).join('');
    $('#bag-total').textContent = money(bagTotal());
  }

  function setAdded(id) {
    $$('.card-add[data-add="' + id + '"]').forEach(function (b) {
      b.classList.add('added'); b.innerHTML = icon('check') + 'In your bag';
      clearTimeout(b._t);
      b._t = setTimeout(function () { b.classList.remove('added'); b.innerHTML = icon('plus') + 'Add to bag'; }, 1600);
    });
  }
  function add(id) {
    if (!byId[id]) return;
    if ((bag[id] || 0) >= MAX_QTY) { toast('Maximum ' + MAX_QTY + ' of one piece per order', false); return; }
    bag[id] = (bag[id] || 0) + 1;
    saveBag(); renderBag(); setAdded(id);
    toast('Added ' + byId[id].name);
  }

  document.addEventListener('click', function (e) {
    var t;
    if ((t = e.target.closest('[data-add]'))) { e.preventDefault(); add(t.dataset.add); return; }
    if ((t = e.target.closest('[data-inc]'))) { var k = t.dataset.inc; bag[k] = Math.min(MAX_QTY, (bag[k] || 0) + 1); saveBag(); renderBag(); return; }
    if ((t = e.target.closest('[data-dec]'))) { var d = t.dataset.dec; bag[d]--; if (bag[d] <= 0) delete bag[d]; saveBag(); renderBag(); return; }
    if ((t = e.target.closest('[data-remove]'))) { delete bag[t.dataset.remove]; saveBag(); renderBag(); return; }
    if ((t = e.target.closest('[data-bag-open]'))) { closeDialog($('dialog.quick[open]')); openDialog(drawer, t); return; }
    if ((t = e.target.closest('[data-quick]'))) { e.preventDefault(); quickView(t.dataset.quick, t); }
  });
  window.addEventListener('storage', function (e) {
    if (e.key !== BAG_KEY) return;
    bag = readJSON(BAG_KEY, {}); cleanBag(); renderBag();
    document.dispatchEvent(new CustomEvent('bag:change'));
  });

  /* ---------- product markup ---------- */
  function card(p, opts) {
    opts = opts || {};
    return '<article class="card' + (opts.feature ? ' feature' : '') + '"' + (opts.reveal ? ' data-reveal style="--i:' + (opts.i % 4) + '"' : '') + '>' +
      '<button type="button" class="card-media" data-quick="' + p.id + '" aria-label="View ' + esc(p.name) + '">' +
      '<img src="' + esc(p.img) + '" alt="' + esc(p.name) + '" width="800" height="1000"' + (opts.eager ? '' : ' loading="lazy"') + ' decoding="async"></button>' +
      '<div class="card-row"><div><div class="card-name">' + esc(p.name) + '</div><div class="card-cat">' + esc(catName[p.cat]) + '</div></div>' +
      '<div class="card-price">' + money(p.price) + '</div></div>' +
      '<button type="button" class="card-add" data-add="' + p.id + '">' + icon('plus') + 'Add to bag</button></article>';
  }

  var quick = $('#quick');
  function quickView(id, opener) {
    var p = byId[id];
    if (!quick || !p) return;
    var img = $('.quick-media img', quick);
    img.src = p.img; img.alt = p.name;
    $('.quick-cat', quick).textContent = catName[p.cat];
    $('#quick-title').textContent = p.name;
    $('.quick-price', quick).textContent = money(p.price);
    $('.quick-desc', quick).textContent = p.desc;
    $('.quick-add', quick).dataset.add = p.id;
    openDialog(quick, opener);
  }

  /* ---------- page features ---------- */
  function initRail() {
    var rail = $('#rail');
    if (!rail) return;
    rail.innerHTML = live.map(function (p) { return card(p); }).join('');
    var prev = $('#rail-prev'), next = $('#rail-next');
    var step = function () { var c = rail.firstElementChild; return c ? c.getBoundingClientRect().width + 20 : 300; };
    var sync = function () { prev.disabled = rail.scrollLeft < 4; next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4; };
    prev.addEventListener('click', function () { rail.scrollBy({ left: -step(), behavior: 'smooth' }); });
    next.addEventListener('click', function () { rail.scrollBy({ left: step(), behavior: 'smooth' }); });
    rail.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  }

  function initLook() {
    $$('[data-look]').forEach(function (el) {
      el.innerHTML = el.dataset.look.split(',').map(function (id) { return byId[id] ? card(byId[id]) : ''; }).join('');
    });
    $$('[data-count-cat]').forEach(function (el) {
      var n = live.filter(function (p) { return p.cat === el.dataset.countCat; }).length;
      el.textContent = n + (n === 1 ? ' piece' : ' pieces');
    });
  }

  function initShop() {
    var grid = $('#grid');
    if (!grid) return;
    var state = { cat: 'all', q: '' };
    var hash = location.hash.replace('#', '');
    if (catName[hash]) state.cat = hash;
    var chips = $('#chips');
    chips.innerHTML = [{ id: 'all', name: 'All' }].concat(D.categories).map(function (c) {
      var n = c.id === 'all' ? live.length : live.filter(function (p) { return p.cat === c.id; }).length;
      return '<button type="button" class="chip" data-cat="' + c.id + '" aria-pressed="' + (state.cat === c.id) + '">' + esc(c.name) + ' <span aria-hidden="true">' + n + '</span></button>';
    }).join('');
    var input = $('#q');
    function draw() {
      var list = live.filter(function (p) {
        if (state.cat !== 'all' && p.cat !== state.cat) return false;
        if (!state.q) return true;
        return (p.name + ' ' + p.desc + ' ' + catName[p.cat]).toLowerCase().indexOf(state.q) > -1;
      });
      $('#meta').textContent = list.length + (list.length === 1 ? ' piece' : ' pieces');
      $('#empty').hidden = list.length > 0;
      grid.innerHTML = list.map(function (p, i) { return card(p, { eager: i < 4, feature: i === 0 && !state.q && list.length > 3 }); }).join('');
    }
    function setCat(c) {
      state.cat = c;
      $$('.chip', chips).forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.cat === c); });
      history.replaceState(null, '', c === 'all' ? location.pathname : '#' + c);
      draw();
    }
    chips.addEventListener('click', function (e) { var b = e.target.closest('[data-cat]'); if (b) setCat(b.dataset.cat); });
    input.addEventListener('input', function () { state.q = input.value.trim().toLowerCase(); draw(); });
    $('#reset').addEventListener('click', function () { input.value = ''; state.q = ''; setCat('all'); input.focus(); });
    window.addEventListener('hashchange', function () { var h = location.hash.replace('#', ''); if (catName[h]) setCat(h); });
    draw();
  }

  function initLightbox() {
    var lb = $('#lightbox');
    if (!lb) return;
    var set = [], idx = 0, img = $('.lightbox-stage img', lb);
    function show() {
      var it = set[idx];
      img.src = it.src; img.alt = it.alt;
      $('#lb-title').textContent = it.title;
      $('#lb-line').textContent = it.line || '';
      $('#lb-count').textContent = set.length > 1 ? (idx + 1) + ' of ' + set.length : '';
      $('.lightbox-nav', lb).hidden = set.length < 2;
    }
    function go(d) { idx = (idx + d + set.length) % set.length; show(); }
    $('#lb-prev').addEventListener('click', function () { go(-1); });
    $('#lb-next').addEventListener('click', function () { go(1); });
    lb.addEventListener('keydown', function (e) { if (set.length > 1 && e.key === 'ArrowRight') go(1); if (set.length > 1 && e.key === 'ArrowLeft') go(-1); });
    var sx = null;
    lb.addEventListener('pointerdown', function (e) { sx = e.clientX; });
    lb.addEventListener('pointerup', function (e) { if (sx === null || set.length < 2) return; var dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); });
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-shoot],[data-photo]');
      if (!t) return;
      if (t.dataset.shoot) {
        var s = D.shoots.filter(function (x) { return x.id === t.dataset.shoot; })[0];
        if (!s) return;
        set = s.photos.map(function (src, i) { return { src: src, alt: s.name + ', photo ' + (i + 1), title: s.name, line: s.line }; });
        idx = 0;
      } else {
        var all = $$('[data-photo]');
        set = all.map(function (el) { var im = el.querySelector('img'); return { src: el.dataset.photo, alt: im.alt, title: 'Lookbook', line: im.alt }; });
        idx = all.indexOf(t);
      }
      show(); openDialog(lb, t);
    });
  }

  function initReveal() {
    var els = $$('[data-reveal]:not(.in)');
    if (!('IntersectionObserver' in window)) { els.forEach(function (el) { el.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    els.forEach(function (el) { io.observe(el); });
  }

  /* ---------- API helper for checkout / order pages ---------- */
  function api(path, opts) {
    opts = opts || {};
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, opts.timeout || 20000);
    var init = { method: opts.method || 'GET', headers: {}, signal: ctrl.signal, credentials: 'same-origin' };
    if (opts.json) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.json); }
    if (opts.form) init.body = opts.form;
    return fetch(path, init).then(function (r) {
      clearTimeout(timer);
      return r.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        if (!r.ok) {
          var err = new Error((data && data.error) || (r.status === 404 && !data ? 'Online ordering is not available right now.' : 'Something went wrong. Please try again.'));
          err.status = r.status; err.offline = !data;
          throw err;
        }
        return data;
      });
    }, function (e) {
      clearTimeout(timer);
      var err = new Error(e.name === 'AbortError' ? 'The connection timed out. Check your data and try again.' : 'Could not reach the shop. Check your connection and try again.');
      err.offline = true;
      throw err;
    });
  }

  function rememberOrder(o) {
    var list = readJSON(ORDERS_KEY, []);
    if (!Array.isArray(list)) list = [];
    list = list.filter(function (x) { return x && x.ref !== o.ref; });
    list.unshift(o);
    writeJSON(ORDERS_KEY, list.slice(0, 10));
  }

  /* Hero slideshow: advances when the progress bar finishes; pauses on hover, focus or the pause button. */
  function initHero() {
    var h = $('.hero'); if (!h) return;
    var slides = $$('.slide', h), bars = $$('.hero-bar', h), n = slides.length, cur = 0;
    var count = $('#hero-cur');
    function hydrate() { $$('img[data-src]', h).forEach(function (im) { im.src = im.dataset.src; im.removeAttribute('data-src'); }); }
    if (document.readyState === 'complete') hydrate(); else window.addEventListener('load', hydrate);
    function go(i) {
      cur = (i + n) % n;
      slides.forEach(function (s, k) { s.classList.toggle('is-on', k === cur); s.inert = k !== cur; s.setAttribute('aria-hidden', k === cur ? 'false' : 'true'); });
      bars.forEach(function (b, k) { b.classList.toggle('is-on', k === cur); b.classList.toggle('done', k < cur); });
      if (count) count.textContent = ('0' + (cur + 1)).slice(-2);
    }
    slides.forEach(function (s, k) { s.inert = k !== 0; s.setAttribute('aria-hidden', k === 0 ? 'false' : 'true'); });
    bars.forEach(function (b, k) {
      b.addEventListener('click', function () { go(k); });
      b.addEventListener('animationend', function () { if (k === cur) go(cur + 1); });
    });
    h.addEventListener('mouseenter', function () { h.classList.add('hold'); });
    h.addEventListener('mouseleave', function () { h.classList.remove('hold'); });
    h.addEventListener('focusin', function () { h.classList.add('hold'); });
    h.addEventListener('focusout', function () { h.classList.remove('hold'); });
    h.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') go(cur + 1); if (e.key === 'ArrowLeft') go(cur - 1); });
    var sx = null;
    h.addEventListener('pointerdown', function (e) { sx = e.clientX; });
    h.addEventListener('pointerup', function (e) { if (sx === null) return; var dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 60) go(dx < 0 ? cur + 1 : cur - 1); });
  }
  initHero();

  /* Home: nav sits clear over the hero photo, then turns solid once you scroll. */
  function initNav() {
    var nav = $('.nav');
    if (!nav || !document.body.classList.contains('home')) return;
    var f = function () { nav.classList.toggle('solid', window.scrollY > 40); };
    f(); window.addEventListener('scroll', f, { passive: true });
  }
  initNav();

  /* Shop by piece: the photograph follows the name you point at; it also turns by itself until you do. */
  function initReel() {
    var r = $('[data-reel]');
    if (!r) return;
    var imgs = $$('.reel-stage img', r), items = $$('.reel-item', r), cur = 0, timer = null, still = false;
    function set(i) {
      cur = i;
      imgs.forEach(function (im, k) { im.classList.toggle('on', k === i); });
      items.forEach(function (it, k) { it.classList.toggle('on', k === i); });
    }
    function stop() { still = true; clearInterval(timer); timer = null; }
    function play() {
      if (still || timer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      timer = setInterval(function () { set((cur + 1) % items.length); }, 3800);
    }
    items.forEach(function (it, k) {
      it.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { stop(); set(k); } });
      it.addEventListener('focus', function () { stop(); set(k); });
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { if (en[0].isIntersecting) play(); else { clearInterval(timer); timer = null; } }, { threshold: 0.35 }).observe(r);
    } else play();
  }
  initReel();

  /* ---------- boot ---------- */
  var ready = fetch('assets/data/catalog.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('catalog'); return r.json(); })
    .then(function (data) {
      D = data;
      live = D.products.filter(function (p) { return p.img; });
      live.forEach(function (p) { byId[p.id] = p; });
      D.categories.forEach(function (c) { catName[c.id] = c.name; });
      cleanBag(); saveBag();
      wireDialogs();
      renderBag(); initRail(); initLook(); initShop(); initLightbox(); initReveal();
      return D;
    });
  ready.catch(function () { wireDialogs(); initReveal(); });

  var y = $('#year'); if (y) y.textContent = new Date().getFullYear();

  window.H4U = {
    ready: ready, esc: esc, icon: icon, money: money, api: api, toast: toast,
    rememberOrder: rememberOrder, readJSON: readJSON,
    bag: {
      items: bagItems, total: bagTotal, count: bagCount,
      clear: function () { bag = {}; saveBag(); renderBag(); },
      render: renderBag
    },
    product: function (id) { return byId[id]; },
    initReveal: initReveal, openDialog: openDialog, closeDialog: closeDialog
  };
})();
