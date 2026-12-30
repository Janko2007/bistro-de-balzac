/* Obim Kupatila — ponuda (pretraga, kategorije, redosled) */
(() => {
  const { $, $$, esc, card, catName } = APP;
  const norm = s => String(s).toLowerCase().replace(/[čć]/g, 'c').replace(/š/g, 's').replace(/ž/g, 'z').replace(/đ/g, 'dj').replace(/×/g, 'x');
  const state = { q: '', cat: 'sve', sort: 'def', sale: false };
  const grid = $('#grid'), chips = $('#chips');

  /* traka sa filterima: kad se zakači gore, postaje bela pilula odmah ispod zaglavlja.
     Visina mesta ostaje ista, pa se strana ne trza dok se traka menja. */
  const bar = $('.bar');
  if (bar) {
    const check = () => {
      const cs = getComputedStyle(bar);
      if (cs.position !== 'sticky') { bar.classList.remove('stuck'); document.documentElement.classList.remove('bar-stuck'); return; } // telefon: traka se ne kači
      const top = parseFloat(cs.top) || 0;
      const on = scrollY > 0 && bar.getBoundingClientRect().top <= top + 1;
      bar.classList.toggle('stuck', on);
      // zamućenje zaglavlja se produži do dna ove pilule, pa je i razmak između njih zamućen
      const root = document.documentElement;
      root.classList.toggle('bar-stuck', on);
      if (on) { const w = bar.querySelector('.wrap'), h = w.offsetHeight; root.style.setProperty('--fog-h', (parseFloat(cs.top) + h) + 'px'); root.style.setProperty('--fog-r', (h / 2) + 'px'); root.style.setProperty('--fog-w', w.offsetWidth + 'px'); }    };
    const measure = () => { bar.classList.remove('stuck'); bar.style.minHeight = ''; bar.style.minHeight = bar.offsetHeight + 'px'; check(); };
    addEventListener('scroll', check, { passive: true });
    addEventListener('resize', measure);
    requestAnimationFrame(measure); // posle iscrtavanja kategorija
    if (document.fonts) document.fonts.ready.then(measure);
  }

  // mala fotografija uz svaku kategoriju (iste kao na početnoj)
  const FOTO = {
    plocice: 'onix-zid.webp',
    sanitarije: 'lavabo-ovalni-beli.jpg',
    kade: 'kada-samostojeca-ovalna.jpg',
    namestaj: 'ogledalo-ovalno-led.jpg',
    baterije: 'zlatna-baterija.webp',
    dodaci: 'travertin-detalji.webp',
  };  const counts = {}; PROIZVODI.forEach(p => counts[p.kategorija] = (counts[p.kategorija] || 0) + 1);
  chips.innerHTML = [{ id: 'sve', naziv: L('Sve', 'All') }, ...KATEGORIJE.filter(k => counts[k.id])]
    .map(k => `<button type="button" role="tab" data-cat="${k.id}">${k.id === 'sve' ? `<span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg></span>` : FOTO[k.id] ? `<img src="${FOTO[k.id]}" alt="" loading="lazy">` : ''}${esc(k.naziv)}<i>${k.id === 'sve' ? PROIZVODI.length : counts[k.id]}</i></button>`).join('');
  const syncChips = () => $$('button', chips).forEach(b => b.setAttribute('aria-selected', b.dataset.cat === state.cat));
  // računar: desni kraj pretrage/redosleda/akcija poravnat sa krajem poslednje kategorije
  const alignTools = () => {
    const bar = chips.closest('.bar'), wrap = chips.closest('.wrap'), last = chips.lastElementChild;
    const end = Math.max(...[...chips.children].map(c => c.getBoundingClientRect().right)); // najdalja kategorija (i kad se prelome u dva reda)
    if (!bar || !wrap || !last || bar.classList.contains('stuck')) return;
    const gap = Math.max(0, Math.round(wrap.getBoundingClientRect().right - end));
    wrap.style.setProperty('--tools-r', gap + 'px');
  };
  alignTools();
  // ako je strana otvorena dok je traka zakačena: poravnaj čim se traka vrati na mesto
  new MutationObserver(alignTools).observe(chips.closest('.bar'), { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', alignTools);
  if (document.fonts) document.fonts.ready.then(alignTools);
  $$('img', chips).forEach(im => im.complete || im.addEventListener('load', alignTools, { once: true }));

  const readHash = () => {
    const h = decodeURIComponent(location.hash.slice(1));
    state.cat = KATEGORIJE.some(k => k.id === h) ? h : 'sve';
  };
  const writeHash = () => history.replaceState(null, '', location.pathname + (state.cat !== 'sve' ? '#' + state.cat : ''));

  const sorters = {
    'cena-asc': (a, b) => (a.cena || 1e12) - (b.cena || 1e12),
    'cena-desc': (a, b) => (b.cena || -1) - (a.cena || -1),
    'naziv': (a, b) => a.naziv.localeCompare(b.naziv, JEZIK.en ? 'en' : 'sr'),
  };
  const filtered = () => {
    const terms = norm(state.q).split(/\s+/).filter(Boolean);
    let list = PROIZVODI.filter(p => {
      if (state.cat !== 'sve' && p.kategorija !== state.cat) return false;
      if (state.sale && !(p.staraCena > p.cena)) return false;
      if (!terms.length) return true;
      const hay = norm([p.naziv, p.opis, catName(p.kategorija), ...Object.values(p.karakteristike || {})].join(' '));
      return terms.every(t => hay.includes(t));
    });
    return sorters[state.sort] ? [...list].sort(sorters[state.sort]) : list;
  };
  const render = () => {
    const list = filtered(), n = list.length;
    grid.innerHTML = list.map(card).join('');
    $('#empty').hidden = n > 0;
    $('#resCount').textContent = n ? `${n} ${L(n % 10 === 1 && n % 100 !== 11 ? 'proizvod' : 'proizvoda', n === 1 ? 'product' : 'products')}${state.cat !== 'sve' ? ' · ' + catName(state.cat) : ''}` : '';
    $('#reset').hidden = !(state.q || state.cat !== 'sve' || state.sale || state.sort !== 'def');
  };

  chips.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state.cat = b.dataset.cat; syncChips(); render(); writeHash();
    b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  });
  let qt; $('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { state.q = e.target.value; render(); }, 120); });
  $('#sort').addEventListener('change', e => { state.sort = e.target.value; render(); });
  $('#onlySale').addEventListener('change', e => { state.sale = e.target.checked; render(); });
  const reset = () => {
    Object.assign(state, { q: '', cat: 'sve', sort: 'def', sale: false });
    $('#q').value = ''; $('#sort').value = 'def'; $('#onlySale').checked = false;
    syncChips(); render(); writeHash();
  };
  $('#reset').addEventListener('click', reset); $('#reset2').addEventListener('click', reset);
  addEventListener('hashchange', () => { readHash(); syncChips(); render(); scrollTo({ top: 0 }); });

  readHash(); syncChips(); render();
  const sel = chips.querySelector('[aria-selected="true"]'); if (sel && state.cat !== 'sve') sel.scrollIntoView({ inline: 'center', block: 'nearest' });
})();
