/* Obim Kupatila — početna strana */
(() => {
  const { $, $$, cfg, esc, card, tel, MAPS } = APP;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const counts = {}; PROIZVODI.forEach(p => counts[p.kategorija] = (counts[p.kategorija] || 0) + 1);
  const word = n => L(n % 10 === 1 && n % 100 !== 11 ? 'proizvod' : 'proizvoda', n === 1 ? 'product' : 'products');

  /* ---------- Telefon: kad postoji, dugme "Pozovite" ---------- */
  if (tel) {
    $$('[data-nophone]').forEach(a => { a.href = 'tel:' + tel; a.removeAttribute('target'); a.querySelector('span').textContent = L('Pozovite nas', 'Call us'); });
    $('#rowTel dd').innerHTML = `<a href="tel:${tel}">${esc(cfg.telefon)}</a>`;
    $('#rowTel').hidden = false;
  }
  $('#mapsLink').href = MAPS;

  /* ---------- Radno vreme ---------- */
  if (cfg.radnoVreme && cfg.radnoVreme.length) {
    $('#rowHours dd').innerHTML = cfg.radnoVreme.map(([d, h]) => `<span>${esc(d)}: ${esc(h)}</span>`).join('');
    $('#rowHours').hidden = false;
  }

  /* ---------- Brze veze ka kategorijama ---------- */

  /* ---------- Kategorije ---------- */
  const OPIS = {
    plocice: L('Zidne i podne pločice u svim dezenima — mermer, drvo, beton, mozaik.', 'Wall and floor tiles in every style — marble, wood, concrete, mosaic.'),
    sanitarije: L('WC šolje, lavaboi i bidei — moderni i klasični oblici.', 'Toilets, basins and bidets — modern and classic shapes.'),
    kade: L('Kade, tuš kade i staklene kabine za svaku veličinu kupatila.', 'Baths, shower trays and glass enclosures for any bathroom size.'),
    namestaj: L('Lavabo ormarići i ogledala, i ona sa LED osvetljenjem.', 'Vanity units and mirrors, including ones with LED lighting.'),
    baterije: L('Slavine za lavabo i kadu, tuš setovi i kišni tuševi.', 'Basin and bath taps, shower sets and rain showers.'),
    dodaci: L('Sitnice koje kupatilo čine završenim — od držača do ukrasa.', 'The small things that finish a bathroom — from holders to decor.'),
  };
  // fotografija za svaku kategoriju (zamenite kad stignu bolje)
  const FOTO = {
    plocice: 'onix-zid.webp',
    sanitarije: 'lavabo-ovalni-beli.jpg',
    kade: 'kada-samostojeca-ovalna.jpg',
    namestaj: 'ogledalo-ovalno-led.jpg',
    baterije: 'zlatna-baterija.webp',
    dodaci: 'travertin-detalji.webp',
  };
  $('#cats').innerHTML = KATEGORIJE.map(k => `<a class="cat" href="ponuda.html#${k.id}">
      <span class="cat-img">${FOTO[k.id] ? `<img src="${FOTO[k.id]}" alt="" loading="lazy">` : ''}</span>
      <span class="cat-body">
        <h3>${esc(k.naziv)}</h3>
        <i class="cat-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 12h15"/><path d="M13 6l6 6-6 6"/></svg></i>
      </span>
    </a>`).join('');

  /* ---------- Izdvajamo: akcije i novo ---------- */
  const score = p => (p.staraCena > p.cena ? 2 : 0) + (p.novo ? 1 : 0) + (p.slika ? 1.5 : 0); // prvo oni sa fotografijom
  const rail = $('#featured');
  const picks = [...PROIZVODI].filter(p => p.naStanju !== false).sort((a, b) => score(b) - score(a)).slice(0, 12);
  // traka bez kraja: proizvodi su složeni tri puta, a gledamo srednji komplet;
  // kad se dođe do ivice, traka neprimetno skoči nazad u sredinu
  const set = picks.map(card).join('');
  rail.innerHTML = set + set + set;
  const n = picks.length;
  const cardW = () => { const c = rail.querySelector('.card'); const gap = parseFloat(getComputedStyle(rail).columnGap) || 0; return c ? c.offsetWidth + gap : rail.clientWidth; };
  const setW = () => n * cardW();
  const jump = x => { rail.style.scrollSnapType = 'none'; rail.scrollLeft = x; rail.offsetWidth; rail.style.scrollSnapType = ''; };
  const recenter = () => {
    const w = setW(); if (!w) return;
    if (rail.scrollLeft < w * 0.5) jump(rail.scrollLeft + w);
    else if (rail.scrollLeft >= w * 1.5) jump(rail.scrollLeft - w);
  };
  const step = () => { const cw = cardW(); return Math.max(1, Math.round((rail.clientWidth + 1) / cw)) * cw; };
  $$('.rb').forEach(b => b.addEventListener('click', () => { recenter(); rail.scrollBy({ left: +b.dataset.dir * step(), behavior: reduce ? 'auto' : 'smooth' }); }));
  let idle;
  rail.addEventListener('scroll', () => { clearTimeout(idle); idle = setTimeout(recenter, 140); }, { passive: true });
  // strelice stoje na sredini fotografije
  const mid = () => { const im = rail.querySelector('.card-media'); if (im) rail.parentNode.style.setProperty('--mid', (im.offsetTop + im.offsetHeight / 2) + 'px'); };
  const start = () => { jump(setW()); mid(); };
  addEventListener('resize', () => { mid(); jump(setW()); });
  start();
  /* ---------- Mozaik u uvodu: fotografija složena od pločica ---------- */
  (() => {
    const m = $('#mosaic'); if (!m) return;
    const img = m.dataset.img, pos = m.dataset.pos || '50% 50%';
    m.style.setProperty('--img', `url("${new URL(img, location.href).href}")`);
    m.style.setProperty('--pos', pos);
    let cols = 0, rows = 0;
    const layout = () => {
      const W = m.clientWidth, H = m.clientHeight; if (!W || !H) return;
      const c = W > H ? 7 : (W < 420 ? 4 : 5);
      const r = Math.max(3, Math.round(c * H / W));
      if (c !== cols || r !== rows) {
        cols = c; rows = r;
        m.style.setProperty('--cols', c); m.style.setProperty('--rows', r);
        $$('.t', m).forEach(t => t.remove());
        const frag = document.createDocumentFragment();
        for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) {
          const t = document.createElement('span'); t.className = 't';
          t.style.setProperty('--d', Math.round((x + y * 0.85) * 55 + Math.random() * 90) + 'ms');
          t.dataset.x = x; t.dataset.y = y; t.appendChild(document.createElement('i'));
          frag.appendChild(t);
        }
        m.prepend(frag);
      }
      const gap = parseFloat(getComputedStyle(m).getPropertyValue('--gap')) || 3;
      const tw = (W - gap * (cols - 1)) / cols, th = (H - gap * (rows - 1)) / rows;
      $$('.t', m).forEach(t => {
        const i = t.firstChild, x = +t.dataset.x, y = +t.dataset.y;
        i.style.cssText = `width:${W}px;height:${H}px;left:${-x * (tw + gap)}px;top:${-y * (th + gap)}px`;
      });
    };
    new ResizeObserver(layout).observe(m);
    layout();
    const go = () => requestAnimationFrame(() => m.classList.add('go'));
    // dolazak sa druge strane ovog sajta (meni, logo, nazad): bez animacije, kao da se ništa nije promenilo
    let inSite = false;
    try { inSite = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
    const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (nav && nav.type === 'back_forward') inSite = true;
    if (inSite) m.classList.add('instant', 'go');
    else if (reduce) m.classList.add('go');
    else if (!inSite) { const pre = new Image(); pre.onload = go; pre.onerror = go; pre.src = img; if (pre.complete) go(); }
    // blag odsjaj koji prati pokazivač
    m.addEventListener('pointermove', e => {
      const r = m.getBoundingClientRect();
      m.style.setProperty('--mx', (e.clientX - r.left) + 'px'); m.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  })();

  /* ---------- Galerija (iz config.js → slike) ---------- */
  (() => {
    const grid = $('#gal'); if (!grid) return;
    const list = (cfg.slike || []).map(s => typeof s === 'string' ? { src: s, alt: '' } : s);
    if (!list.length) { $('#galerija').hidden = true; return; }
    const src = s => (/^(https?:|\/|slike\/)/.test(s) ? '' : '') + s;
    grid.innerHTML = list.map((s, i) => `<button type="button" data-i="${i}" aria-label="${L('Povećaj sliku', 'Enlarge image')} ${i + 1} ${L('od', 'of')} ${list.length}"><img src="${esc(src(s.src))}" alt="${esc(s.alt || '')}" decoding="async"></button>`).join('');

    // telefon: brojač i traka dok se prevlači
    $('#galAll').textContent = list.length;
    const items = $$('button', grid);
    const sync = () => {
      const c = grid.scrollLeft + grid.clientWidth / 2; let best = 0, bd = 1e9;
      items.forEach((b, i) => { const d = Math.abs(b.offsetLeft + b.offsetWidth / 2 - c); if (d < bd) { bd = d; best = i; } });
      $('#galNow').textContent = best + 1;
      const bar = $('#galBar'); bar.style.width = (100 / list.length) + '%'; bar.style.left = (best * 100 / list.length) + '%';
    };
    grid.addEventListener('scroll', sync, { passive: true }); addEventListener('resize', sync); sync();

    // pregled preko celog ekrana: zatamnjena pozadina, zaobljena slika, sličice ispod
    const box = $('#lb'), big = $('img', box), cnt = $('.cnt', box), thumbs = $('.lb-thumbs', box); let cur = 0;
    thumbs.innerHTML = list.map((s, i) => `<button type="button" data-t="${i}" aria-label="${L('Slika', 'Image')} ${i + 1}"><img src="${esc(src(s.src))}" alt="" decoding="async"></button>`).join('');
    const show = i => {
      cur = (i + list.length) % list.length;
      const im = $$('img', grid)[cur];
      big.classList.remove('ready'); big.alt = im.alt; big.src = im.currentSrc || im.src;
      cnt.textContent = `${cur + 1} / ${list.length}`;
      box.classList.toggle('single', list.length < 2);
      $$('button', thumbs).forEach((b, j) => b.classList.toggle('on', j === cur));
      const on = thumbs.children[cur]; if (on && box.open) on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      if (big.complete && big.naturalWidth) requestAnimationFrame(() => big.classList.add('ready'));
    };
    big.addEventListener('load', () => big.classList.add('ready'));
    grid.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (!b) return; show(+b.dataset.i); box.showModal(); });
    let swiped = false;
    box.addEventListener('click', e => {
      if (swiped) { swiped = false; return; }
      const t = e.target.closest('[data-t]');
      if (t) show(+t.dataset.t);
      else if (e.target.closest('.prev')) show(cur - 1);
      else if (e.target.closest('.next')) show(cur + 1);
      else if (e.target.closest('.x') || e.target === box || e.target.classList.contains('lb-stage') || e.target.classList.contains('lb-top')) box.close();
    });
    box.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(cur - 1); else if (e.key === 'ArrowRight') show(cur + 1); });
    let x0 = null, y0 = 0;
    box.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    box.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = true; show(cur + (dx < 0 ? 1 : -1)); setTimeout(() => (swiped = false), 400); }
    }, { passive: true });
  })();
})();

// mapa: prava Google mapa samo kad sajt nije prikazan unutar tuđeg okvira (tamo je Google blokira) — inače ostaje lepa kartica sa linkom
(() => {
  const f = document.querySelector('.map iframe[data-src]');
  if (!f) return;
  let framed = true;
  try { framed = window.self !== window.top; } catch (e) {}
  if (framed) return;
  f.src = f.dataset.src;
  f.addEventListener('load', () => { f.hidden = false; f.closest('.map').classList.add('live'); }, { once: true });
})();
