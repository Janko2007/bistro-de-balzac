/* =========================================================
   OBIM KUPATILA — zajednički kod za sve strane
   (zaglavlje, meni, podnožje, korpa, kartice proizvoda, patkice)
   Podaci: config.js (kontakt, slike) i products.js (asortiman).
   Jezik: js/jezik.js — tekst se piše kao L('srpski', 'english').
   ========================================================= */
const APP = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const cfg = (typeof OBIM !== 'undefined' && OBIM) || {};
  const { lang, locale, unitName } = JEZIK;
  const CUR = cfg.valuta || 'RSD';
  const fmt = new Intl.NumberFormat(JEZIK.en ? 'en-GB' : 'sr-RS');
  const money = n => fmt.format(n) + ' ' + CUR;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const byId = id => PROIZVODI.find(p => p.id === id);
  const catName = id => (KATEGORIJE.find(k => k.id === id) || {}).naziv || '';
  const page = document.body.dataset.page || '';
  const tel = (cfg.telefon || '').replace(/[^\d+]/g, '');
  const IG = 'https://www.instagram.com/obim_kupatila_lazarevac/';
  const IG_DM = 'https://ig.me/m/obim_kupatila_lazarevac';
  const ADDR = 'Janka Stajičića 34/a, Lazarevac';
  const BEHIND = L('iza gvožđare Trio', 'behind the Trio hardware store');
  const MAPS = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Janka Stajičića 34a, Lazarevac');

  /* ---------- Proizvod bez fotografije: miran prostor sa nazivom kategorije ---------- */
  const art = p => `<div class="art"><span>${esc(catName(p.kategorija))}</span><small>${L('Fotografija uskoro', 'Photo coming soon')}</small></div>`;
  window.__obimArt = id => art(byId(id));
  const picture = (p, lazy = true) => p.slika
    ? `<img src="${esc(p.slika)}" alt="${esc(p.naziv)}"${lazy ? ' loading="lazy"' : ''} onerror="this.outerHTML=window.__obimArt('${p.id}')">`
    : art(p);
  const tags = p => {
    const sale = p.staraCena > p.cena, out = p.naStanju === false;
    return `<span class="tags">${sale ? `<span class="tag sale">−${Math.round((1 - p.cena / p.staraCena) * 100)}%</span>` : ''}${p.novo ? `<span class="tag new">${L('Novo', 'New')}</span>` : ''}${out ? `<span class="tag out">${L('Nema na stanju', 'Out of stock')}</span>` : ''}</span>`;
  };
  const unit = p => p.jedinica && p.jedinica !== 'kom' ? ' / ' + esc(unitName(p.jedinica)) : '';
  const ON_REQUEST = L('Cena na upit', 'Price on request');
  const card = p => {
    const out = p.naStanju === false, url = 'proizvod.html?p=' + encodeURIComponent(p.id);
    return `<article class="card${out ? ' is-out' : ''}">
      <a class="card-media" href="${url}" aria-label="${esc(p.naziv)}">${picture(p)}${tags(p)}</a>
      <div class="card-body">
        <p class="card-cat">${esc(catName(p.kategorija))}</p>
        <h3><a href="${url}">${esc(p.naziv)}</a></h3>
        <div class="card-buy">
          <p class="price">${p.cena ? `<b>${fmt.format(p.cena)}</b><small>${CUR}${unit(p)}</small>${p.staraCena > p.cena ? `<s>${fmt.format(p.staraCena)} ${CUR}</s>` : ''}` : `<b class="q">${ON_REQUEST}</b>`}</p>
          <button class="add" type="button" data-add="${p.id}" aria-label="${L('Dodaj u korpu', 'Add to cart')}: ${esc(p.naziv)}"${out ? ' disabled' : ''}><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
        </div>
      </div>
    </article>`;
  };

  /* ---------- Nalog (probno, u ovom pregledaču) ---------- */
  const ACC = 'obim-nalog-v1';
  const account = () => { try { const a = JSON.parse(localStorage.getItem(ACC)); return a && a.in ? a : null; } catch { return null; } };
  const firstName = a => { const f = (a.ime ? a.ime.trim().split(/\s+/)[0] : (a.email || '').split('@')[0]) || L('Nalog', 'Account'); return f.charAt(0).toUpperCase() + f.slice(1); };

  /* ---------- Zaglavlje, meni, podnožje ---------- */
  const ICON = {
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.2" r="3.8"/><path d="M4.6 20c.7-4 3.8-6.1 7.4-6.1s6.7 2.1 7.4 6.1"/></svg>',
    bag: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 11.2a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3z"/><path d="M9 10V6.8a3 3 0 0 1 6 0V10"/></svg>',
    ig: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".6" fill="currentColor"/></svg>',
  };
  const RING = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="14" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="14.6" cy="14.6" r="2.6" fill="#a8834a"/></svg>';
  const brand = href => `<a class="brand" href="${href}" aria-label="Obim Kupatila — ${L('početna', 'home')}">${RING}<span class="brand-t"><b>Obim</b><small>kupatila</small></span></a>`;
  const T = {
    home: L('Početna', 'Home'), shop: L('Ponuda', 'Shop'), gallery: L('Galerija', 'Gallery'), contact: L('Kontakt', 'Contact'),
    account: L('Moj nalog', 'My account'), login: L('Prijava', 'Sign in'),
  };
  const NAV = [['index.html', T.home, 'pocetna'], ['ponuda.html', T.shop, 'ponuda']];
  const on = k => (k === page || (k === 'ponuda' && page === 'proizvod')) ? ' class="on" aria-current="page"' : '';
  const langSwitch = (cls = 'lang') => `<div class="${cls}" role="group" aria-label="${L('Jezik', 'Language')}">
      <a href="${JEZIK.href('sr')}" data-lang="sr" hreflang="sr" lang="sr"${lang === 'sr' ? ' aria-current="true"' : ''} title="Srpski">SR</a><a href="${JEZIK.href('en')}" data-lang="en" hreflang="en" lang="en"${lang === 'en' ? ' aria-current="true"' : ''} title="English">EN</a></div>`;

  const buildHeader = () => {
    const h = $('#hdr'); if (!h) return;
    const a = account();
    const me = a
      ? `<a class="me${page === 'nalog' ? ' on' : ''}" href="nalog.html"${page === 'nalog' ? ' aria-current="page"' : ''} aria-label="${T.account}: ${esc(a.ime || a.email)}"><span class="av">${a.slika ? `<img src="${a.slika}" alt="">` : ICON.user}</span><span class="nm">${esc(firstName(a))}</span></a>`
      : `<a class="me${page === 'nalog' ? ' on' : ''}" href="nalog.html"${page === 'nalog' ? ' aria-current="page"' : ''} aria-label="${L('Prijava / moj nalog', 'Sign in / my account')}"><span class="av">${ICON.user}</span></a>`;
    h.innerHTML = `<div class="hdr-fog" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="hdr-in">
      ${brand('index.html')}
      <nav class="nav" aria-label="${L('Glavni meni', 'Main menu')}"><span class="nav-ind" aria-hidden="true"></span>${NAV.map(([u, t, k]) => `<a href="${u}" data-k="${k}"${on(k)}>${t}</a>`).join('')}</nav>
      <div class="tools">
        ${langSwitch()}
        ${me}
        <button class="ic" id="cartOpen" type="button" aria-label="${L('Korpa', 'Cart')}">${ICON.bag}<span class="badge" id="cartCount" hidden>0</span></button>
        <button class="burger" id="burger" type="button" aria-label="${L('Otvori meni', 'Open menu')}" aria-expanded="false"><span></span><span></span></button>
      </div></div>`;
    const sheet = document.createElement('div');
    sheet.className = 'sheet'; sheet.id = 'sheet';
    // telefon: mali, čist meni — samo strane, bez kategorija, jezika i adrese
    const here = (location.pathname.split('/').pop() || 'index.html');
    const go = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
    sheet.innerHTML = `<nav aria-label="${L('Meni', 'Menu')}">${[...NAV.map(([u, t]) => [u, t]), ['nalog.html', a ? T.account : T.login]].map(([u, t]) =>
        `<a href="${u}"${u === here ? ' aria-current="page"' : ''}><span>${t}</span>${go}</a>`).join('')}</nav>`;
    h.after(sheet);
    const burger = $('#burger');
    const setMenu = open => {
      document.body.classList.toggle('menu-open', open);
      burger.setAttribute('aria-expanded', open);
      burger.setAttribute('aria-label', open ? L('Zatvori meni', 'Close menu') : L('Otvori meni', 'Open menu'));
    };
    burger.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
    $$('a', sheet).forEach(l => l.addEventListener('click', () => setMenu(false)));
    addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
    document.addEventListener('click', e => { if (document.body.classList.contains('menu-open') && !e.target.closest('#sheet,#burger')) setMenu(false); });
    matchMedia('(min-width:901px)').addEventListener('change', e => e.matches && setMenu(false));
  };

  const buildFooter = () => {
    const f = $('#ftr'); if (!f) return;
    f.className = 'foot';
    f.innerHTML = `<div class="wrap">
      <div class="foot-top">
        ${brand('index.html')}
        <a class="foot-ig" href="${IG}" target="_blank" rel="noopener" aria-label="Instagram"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".6" fill="currentColor"/></svg></a>
      </div>
      <p class="foot-addr">${ADDR} · ${BEHIND}${tel ? ` · <a href="tel:${tel}">${esc(cfg.telefon)}</a>` : ''}</p>
      <div class="foot-bot"><span>© ${new Date().getFullYear()} Obim Kupatila</span>${langSwitch('lang lang-foot')}
        <a class="credit" href="https://www.instagram.com/emjay.rs/" target="_blank" rel="noopener" title="emjay — Instagram" aria-label="${L('Izrada sajta', 'Website by')}: emjay — Instagram"><img src="emjay-logo.png" alt="emjay" width="697" height="161" loading="lazy"><span class="credit-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 16L16 8M9 8h7v7"/></svg></span></a></div>
    </div>`;
  };
  /* ---------- Obaveštenje ---------- */
  let toastEl, tt;
  const toast = msg => {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('show'), 2400);
  };

  /* ---------- Korpa (ista na svim stranama) ---------- */
  const KEY = 'obim-korpa-v1', ORD = 'obim-porudzbine-v1';
  const readCart = () => { let c = {}; try { c = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {} Object.keys(c).forEach(id => { if (!byId(id)) delete c[id]; }); return c; };
  let cart = readCart();
  const saveCart = () => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch {} };
  const count = () => Object.values(cart).reduce((a, b) => a + b, 0);
  const total = () => Object.entries(cart).reduce((s, [id, q]) => s + (byId(id).cena || 0) * q, 0);
  const quote = () => Object.keys(cart).some(id => !byId(id).cena);
  const items = n => L(`${n} ${n % 10 === 1 && n % 100 !== 11 ? 'stavka' : 'stavki'}`, `${n} ${n === 1 ? 'item' : 'items'}`);

  let drawer, scrim;
  const openCart = () => {
    renderCart();
    scrim.hidden = false; requestAnimationFrame(() => scrim.classList.add('on'));
    drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('lock');
    setTimeout(() => $('.dr-x', drawer).focus({ preventScroll: true }), 50);
  };
  const closeCart = () => {
    drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true');
    scrim.classList.remove('on'); setTimeout(() => (scrim.hidden = true), 300);
    document.body.classList.remove('lock');
  };

  // načini plaćanja: vrednost ide u porudžbinu na jeziku kupca
  const PAY = { cod: L('Pouzećem', 'Cash on delivery'), store: L('Lično u radnji', 'In store') };

  const buildCart = () => {
    scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.hidden = true;
    drawer = document.createElement('aside');
    drawer.className = 'drawer'; drawer.setAttribute('aria-hidden', 'true'); drawer.setAttribute('aria-label', L('Korpa', 'Cart'));
    drawer.innerHTML = `
      <div class="dr-h"><h2>${L('Korpa', 'Cart')}</h2><span class="dr-n" id="drCount"></span><button class="dr-x" type="button" aria-label="${L('Zatvori korpu', 'Close cart')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="dr-b">
        <div class="dr-empty" id="drEmpty"><span class="dr-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg></span><p><b>${L('Korpa je prazna.', 'Your cart is empty.')}</b><br>${L('Pogledajte ponudu i dodajte šta vam treba.', 'Browse the shop and add what you need.')}</p><a class="btn btn-dark" href="ponuda.html"><span>${L('Pogledajte ponudu', 'Browse the shop')}</span><span class="ar">→</span></a></div>
        <div id="drFull">
          <ul id="drItems"></ul>
          <form class="form" id="orderForm" novalidate>
            <h3><i>1</i>${L('Podaci za porudžbinu', 'Your details')}</h3>
            <label class="fld">${L('Ime i prezime', 'Full name')}<input name="ime" autocomplete="name" required></label>
            <label class="fld">${L('Telefon', 'Phone')}<input name="tel" type="tel" autocomplete="tel" inputmode="tel" required></label>
            <label class="fld">${L('Napomena (adresa, termin, pitanje…)', 'Note (address, time, question…)')}<textarea name="napomena" rows="3"></textarea></label>
            <fieldset class="pay"><legend><i>2</i>${L('Način plaćanja', 'Payment')}</legend>
              <label class="po"><input type="radio" name="placanje" value="${PAY.cod}" checked> ${L('Pouzećem, pri preuzimanju', 'Cash on delivery')}</label>
              <label class="po"><input type="radio" name="placanje" value="${PAY.store}"> ${L('Lično u radnji', 'In store')}</label>
              <label class="po off"><input type="radio" name="placanje" value="card" disabled> ${L('Kartica', 'Card')} <span class="brands"><i class="v">VISA</i><i class="m">MC</i></span><span class="soon">${L('Uskoro', 'Soon')}</span></label>
              <label class="po off"><input type="radio" name="placanje" value="wallet" disabled> Apple Pay / Google Pay <span class="soon">${L('Uskoro', 'Soon')}</span></label>
            </fieldset>
            <p class="err" id="ordErr" hidden></p>
            <div id="sendBox"></div>
            <p class="fine">${L('Porudžbina je upit: javljamo se radi potvrde cene, isporuke ili preuzimanja. Plaćanje karticom na sajtu još nije uključeno — sajt ne traži niti čuva podatke sa kartica.',
              'An order is a request: we get back to you to confirm the price, delivery or pickup. Card payment on the site is not enabled yet — the site never asks for or stores card details.')}</p>
          </form>
        </div>
      </div>
      <div class="dr-f" id="drFoot"><div class="dr-tot"><span>${L('Ukupno', 'Total')}</span><b id="drTotal"></b></div><button class="btn btn-dark btn-block" type="submit" form="orderForm"><span>${L('Pošalji porudžbinu', 'Send order')}</span><span class="ar">→</span></button></div>`;
    document.body.append(scrim, drawer);
    $('.dr-x', drawer).addEventListener('click', closeCart);
    scrim.addEventListener('click', closeCart);
    addEventListener('keydown', e => { if (e.key === 'Escape' && drawer.classList.contains('open')) closeCart(); });
    $('#drItems').addEventListener('click', e => {
      const b = e.target.closest('[data-d]');
      if (b) { const id = b.closest('[data-id]').dataset.id; setQty(id, (cart[id] || 0) + +b.dataset.d); return; }
      const d = e.target.closest('[data-del]'); if (d) setQty(d.dataset.del, 0);
    });
    $('#orderForm').addEventListener('submit', submitOrder);
    // popuni podatke iz naloga
    const a = account(), f = $('#orderForm');
    if (a) { f.ime.value = a.ime || ''; f.tel.value = a.tel || ''; if (a.adresa) f.napomena.value = L('Adresa za isporuku: ', 'Delivery address: ') + a.adresa + (a.grad ? ', ' + a.grad : ''); }
  };

  const paintCount = () => {
    const n = count(), b = $('#cartCount');
    if (b) { b.textContent = n; b.hidden = !n; }
  };
  const renderCart = () => {
    paintCount();
    if (!drawer) return;
    const n = count();
    $('#drCount').textContent = n ? items(n) : '';
    $('#drEmpty').hidden = n > 0; $('#drFull').hidden = !n; $('#drFoot').hidden = !n;
    $('#drItems').innerHTML = Object.entries(cart).map(([id, q]) => {
      const p = byId(id);
      return `<li class="ci" data-id="${id}">
        <a class="ci-m" href="proizvod.html?p=${encodeURIComponent(id)}">${picture(p, false)}</a>
        <div class="ci-t"><b>${esc(p.naziv)}</b><small>${p.cena ? money(p.cena) + unit(p) : ON_REQUEST}</small>
          <span class="qty"><button type="button" data-d="-1" aria-label="${L('Manje', 'Less')}">−</button><output>${q}</output><button type="button" data-d="1" aria-label="${L('Više', 'More')}">+</button></span></div>
        <div class="ci-r"><button class="ci-x" type="button" data-del="${id}" aria-label="${L('Ukloni', 'Remove')}: ${esc(p.naziv)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><span class="ci-p">${p.cena ? money(p.cena * q) : L('na upit', 'on request')}</span></div>
      </li>`;
    }).join('');
    $('#drTotal').textContent = money(total()) + (quote() ? L(' + na upit', ' + on request') : '');
  };
  const setQty = (id, n) => {
    n = Math.max(0, Math.min(99, n));
    if (n) cart[id] = n; else delete cart[id];
    const sb = $('#sendBox'); if (sb) sb.innerHTML = '';
    saveCart(); renderCart();
    document.dispatchEvent(new CustomEvent('cart:change'));
  };
  const add = (id, n = 1) => {
    const p = byId(id); if (!p || p.naStanju === false) return;
    setQty(id, (cart[id] || 0) + n);
    toast(L('Dodato u korpu: ', 'Added to cart: ') + p.naziv);
    const b = $('#cartOpen'); if (b) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
  };

  const payChoice = f => (f.querySelector('input[name="placanje"]:checked') || {}).value || PAY.cod;
  const orderText = f => {
    const R = [L('Porudžbina — Obim Kupatila', 'Order — Obim Kupatila'), ''];
    Object.entries(cart).forEach(([id, q], i) => {
      const p = byId(id);
      R.push(`${i + 1}. ${p.naziv} — ${q} ${unitName(p.jedinica)}` + (p.cena ? ` × ${money(p.cena)} = ${money(p.cena * q)}` : L(' (cena na upit)', ' (price on request)')));
    });
    R.push('', L('Ukupno: ', 'Total: ') + money(total()) + (quote() ? L(' + stavke na upit', ' + items on request') : ''), '',
      L('Ime: ', 'Name: ') + f.ime.value.trim(), L('Telefon: ', 'Phone: ') + f.tel.value.trim(), L('Način plaćanja: ', 'Payment: ') + payChoice(f));
    if (f.napomena.value.trim()) R.push(L('Napomena: ', 'Note: ') + f.napomena.value.trim());
    if (JEZIK.en) R.push('', '(Language: English)');
    return R.join('\n');
  };
  const saveOrder = (text, pay) => {
    try {
      const all = JSON.parse(localStorage.getItem(ORD)) || [];
      if (all[0] && all[0].tekst === text && Date.now() - all[0].t < 120000) return;
      all.unshift({ id: 'P-' + Date.now().toString(36).toUpperCase().slice(-6), t: Date.now(), tekst: text, placanje: pay, ukupno: total(), naUpit: quote(),
        stavke: Object.entries(cart).map(([id, q]) => { const p = byId(id); return { id, naziv: p.naziv, q, jedinica: p.jedinica || 'kom', cena: p.cena || 0 }; }) });
      localStorage.setItem(ORD, JSON.stringify(all.slice(0, 30)));
    } catch {}
  };
  async function submitOrder(e) {
    e.preventDefault();
    const f = e.target, er = $('#ordErr');
    if (f.ime.value.trim().length < 2) { er.textContent = L('Upišite ime i prezime.', 'Please enter your full name.'); er.hidden = false; f.ime.focus(); return; }
    if (f.tel.value.replace(/\D/g, '').length < 6) { er.textContent = L('Upišite broj telefona da bismo vas pozvali.', 'Please enter a phone number so we can call you.'); er.hidden = false; f.tel.focus(); return; }
    er.hidden = true;
    const text = orderText(f);
    saveOrder(text, payChoice(f));
    let copied = false; try { await navigator.clipboard.writeText(text); copied = true; } catch {}
    const enc = encodeURIComponent(text);
    const wa = (cfg.whatsapp || '').replace(/\D/g, ''), vb = (cfg.viber || '').replace(/[^\d+]/g, '');
    const o = [];
    if (cfg.email) o.push(`<a class="btn btn-dark btn-sm" href="mailto:${esc(cfg.email)}?subject=${encodeURIComponent(L('Porudžbina — Obim Kupatila', 'Order — Obim Kupatila'))}&body=${enc}">${L('E-pošta', 'Email')}</a>`);
    if (wa) o.push(`<a class="btn btn-dark btn-sm" href="https://wa.me/${wa}?text=${enc}" target="_blank" rel="noopener">WhatsApp</a>`);
    if (vb) o.push(`<a class="btn btn-dark btn-sm" href="viber://chat?number=${encodeURIComponent(vb)}">Viber</a>`);
    o.push(`<a class="btn ${o.length ? 'btn-line' : 'btn-dark'} btn-sm" href="${IG_DM}" target="_blank" rel="noopener">${L('Instagram poruka', 'Instagram message')}</a>`);
    if (tel) o.push(`<a class="btn btn-line btn-sm" href="tel:${tel}">${L('Pozovite', 'Call')}</a>`);
    $('#sendBox').innerHTML = `<div class="ready">
      <p><b>${L('Porudžbina je spremna.', 'Your order is ready.')}</b> ${copied
        ? L('Tekst je kopiran — nalepite ga u poruku i pošaljite nam:', 'The text is copied — paste it into a message and send it to us:')
        : L('Kopirajte tekst ispod i pošaljite nam ga porukom:', 'Copy the text below and send it to us in a message:')}</p>
      <textarea readonly rows="6" aria-label="${L('Tekst porudžbine', 'Order text')}">${esc(text)}</textarea>
      <div class="send-opts">${o.join('')}</div>
      <button type="button" class="linkbtn" id="copyAgain">${L('Kopiraj ponovo', 'Copy again')}</button></div>`;
    $('#sendBox').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    $('#copyAgain').addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); toast(L('Kopirano', 'Copied')); } catch { $('#sendBox textarea').select(); } });
  }


  /* ---------- Meni: oznaka klizi do strane ili sekcije koju gledate ---------- */
  const navSpy = () => {
    const nav = $('.nav'), ind = nav && $('.nav-ind', nav); if (!ind) return;
    const links = $$('a', nav);
    let cur = links.find(l => l.classList.contains('on'));
    const place = l => {
      links.forEach(x => x.classList.toggle('hot', x === l));
      if (!l) { ind.style.opacity = 0; return; }
      ind.style.width = l.offsetWidth + 'px'; ind.style.transform = `translateX(${l.offsetLeft}px)`; ind.style.opacity = 1;
    };
    const setCur = l => {
      if (l === cur) return;
      links.forEach(x => { x.classList.toggle('on', x === l); if (x === l) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
      cur = l; place(cur);
    };
    // prelaz mišem: oznaka „proba" link, pa se vrati
    links.forEach(l => l.addEventListener('mouseenter', () => place(l)));
    nav.addEventListener('mouseleave', () => place(cur));
    // klik: oznaka prvo sklizne ispod slova (slova ostaju vidljiva), pa se tek onda otvara strana
    links.forEach(l => l.addEventListener('click', e => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const same = new URL(l.href).pathname === location.pathname;
      if (same) { setCur(l); scrollTo({ top: 0, behavior: 'smooth' }); return; }
      place(l);
      const me = $('.hdr .me'); if (me) me.classList.remove('on');
      // strana se otvara tek kad oznaka potpuno stigne — tako je stara i nova strana imaju na istom mestu, bez trzaja
      let gone = false;
      const go = () => { if (!gone) { gone = true; location.href = l.href; } };
      if (!ind.classList.contains('slide')) return go();
      const t0 = performance.now();
      const wait = () => {
        const m = new DOMMatrix(getComputedStyle(ind).transform);
        if (Math.abs(m.m41 - l.offsetLeft) < .5 && Math.abs(ind.offsetWidth - l.offsetWidth) < .5) return go();
        if (performance.now() - t0 > 520) return go();
        requestAnimationFrame(wait);
      };
      requestAnimationFrame(wait);
      setTimeout(go, 600); // rezerva ako je kartica u pozadini
    }));
    const me = $('.hdr .me');
    if (me && page !== 'nalog') me.addEventListener('click', e => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      cur = null; place(null); me.classList.add('on');
      setTimeout(() => { location.href = me.href; }, ind.classList.contains('slide') ? 280 : 0);
    });
    // promena veličine ili učitan font: oznaka se samo postavi na mesto, bez klizanja (da ne "skoči")
    const again = () => {
      const had = ind.classList.contains('slide');
      ind.classList.remove('slide'); place(cur); void ind.offsetWidth;
      if (had) ind.classList.add('slide');
    };
    addEventListener('resize', again);
    if (document.fonts) document.fonts.ready.then(again);
    // povratak dugmetom "nazad" (stranica iz keša): oznaka na pravo mesto odmah
    addEventListener('pageshow', e => { if (e.persisted) again(); });
    nav.classList.add('spy');
    place(cur); requestAnimationFrame(() => requestAnimationFrame(() => ind.classList.add('slide')));
  };

  /* ---------- Pokretanje ---------- */
  document.documentElement.classList.add('js');
  buildHeader(); navSpy(); buildFooter(); buildCart(); renderCart();
  // klik na logo: animacija kruga; na početnoj glatko na vrh, sa drugih strana posle animacije otvara početnu
  $$('.brand').forEach(b => b.addEventListener('click', e => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    b.classList.remove('tap'); void b.offsetWidth; b.classList.add('tap');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (page === 'pocetna') { scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); return; }
    setTimeout(() => { location.href = b.href; }, still ? 0 : 420);
  }));
  // Instagram ikonice: kratak "pop" na klik, ikonica ostaje na mestu (Instagram se otvara u novoj kartici)
  $$('.ig-ic, .foot-ig').forEach(b => {
    b.addEventListener('click', () => { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); });
    b.addEventListener('animationend', () => b.classList.remove('pop'));
  });  $$('.brand').forEach(b => b.addEventListener('animationend', e => { if (e.target === b.querySelector('svg')) b.classList.remove('tap'); }));  document.addEventListener('click', e => {
    const a = e.target.closest('[data-add]'); if (a && !a.disabled) { e.preventDefault(); add(a.dataset.add); return; }
    if (e.target.closest('#cartOpen,[data-cart]')) { e.preventDefault(); openCart(); }
  });
  addEventListener('storage', e => { if (e.key === KEY) { cart = readCart(); renderCart(); } });
  if (location.hash === '#korpa') { history.replaceState(null, '', location.pathname + location.search); openCart(); }

  return { $, $$, cfg, esc, fmt, money, byId, catName, picture, tags, card, unit, unitName, add, openCart, toast, account, firstName, IG, IG_DM, MAPS, ADDR, BEHIND, tel, ICON, locale, ON_REQUEST };
})();
