// Nav scroll
const nav = document.getElementById('nav');
window.addEventListener('scroll', () => {
  nav.classList.toggle('scrolled', window.scrollY > 30);
}, { passive: true });

// Animated counter utility
function animateCount(el, target, suffix = '') {
  if (!el || target === 0) return;
  let start = null;
  const dur = 1600;
  const tick = ts => {
    if (!start) start = ts;
    const p = Math.min((ts - start) / dur, 1);
    const ease = 1 - Math.pow(1 - p, 4);
    el.textContent = Math.floor(ease * target).toLocaleString('cs-CZ') + suffix;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Počet balíčků a donace se berou z objednávek (publikovaná tabulka, jen dvě čísla).
// Hodnoty níže jsou záloha, kdyby se tabulka nenačetla.
const STATS_URL = 'https://docs.google.com/spreadsheets/d/1fasK65A5Zwh-aHG0eG69hJqWcM6_HFLOZG9AfqX-a3k/gviz/tq?tqx=out:csv&headers=0&range=A1:B1';
let BAGS = 35;
let KC = BAGS * 100;

const els = {
  counter:  document.getElementById('counter'),
  bagsSold: document.getElementById('bags-sold'),
  kcSent:   document.getElementById('kc-sent'),
};

// Set zero state text
if (els.counter)  els.counter.textContent  = '0 Kč';
if (els.bagsSold) els.bagsSold.textContent = '0';
if (els.kcSent)   els.kcSent.textContent   = '0 Kč';

// Trigger animation on scroll into view
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    const id = e.target.id;
    if (id === 'counter')   animateCount(els.counter,  KC,   ' Kč');
    if (id === 'bags-sold') animateCount(els.bagsSold, BAGS);
    if (id === 'kc-sent')   animateCount(els.kcSent,   KC,   ' Kč');
    io.unobserve(e.target);
  });
});
Object.values(els).forEach(el => { if (el) io.observe(el); });

function applyStats(bags, extra) {
  BAGS = bags;
  KC   = bags * 100 + extra;
  const pribeh = document.getElementById('pribeh-kc');
  if (pribeh) pribeh.textContent = KC.toLocaleString('cs-CZ') + ' Kč';
  // Znovu spustit animaci, i kdyby už mezitím doběhla se záložními čísly
  Object.values(els).forEach(el => { if (el) { io.unobserve(el); io.observe(el); } });
}
if (STATS_URL) {
  fetch(STATS_URL)
    .then(r => r.ok ? r.text() : Promise.reject(r.status))
    .then(t => {
      const m = t.trim().match(/^"?(\d+)"?,"?(\d+)"?$/);
      if (m && +m[1] >= 35) applyStats(+m[1], +m[2]);
    })
    .catch(() => {});
}

// Duplicate ticker for seamless loop
const ticker = document.querySelector('.ticker-inner');
if (ticker) ticker.innerHTML += ticker.innerHTML;

// Hero product flip - auto-flip every 5 seconds
const heroFlip = document.getElementById('hero-flip');
if (heroFlip) {
  setInterval(() => heroFlip.classList.toggle('is-flipped'), 5000);
}

// ─── Packeta API key ──────────────────────────────────────────────────────────
const PACKETA_API_KEY = '1e13f3ef06a99418';

// ─── Košík ────────────────────────────────────────────────────────────────────
// Nové ceny platí od 18. 12. 2026 00:00. Stejné pravidlo je v netlify/functions/order.js.
const PRICE_SWITCH  = Date.parse('2026-12-18T00:00:00+01:00');
const pricesAt      = t => t >= PRICE_SWITCH
  ? { etiopie: 365, costarica: 345, oba: 699 }
  : { etiopie: 340, costarica: 320, oba: 660 };
let PRICES          = pricesAt(Date.now());
const NAMES_SHORT   = { etiopie: 'Ethiopia', costarica: 'Costa Rica', oba: 'Bundle' };
const SHIPPING_COST = { alzabox: 60, zasilkovna: 60, kuryr: 89 };

const cart = { etiopie: 0, costarica: 0, oba: 0 };

function renderPrices() {
  PRICES = pricesAt(Date.now());
  document.querySelectorAll('[data-price]').forEach(el => { el.textContent = PRICES[el.dataset.price]; });
  Object.keys(cart).forEach(k => {
    const subEl = document.getElementById('sub-' + k);
    if (subEl) subEl.textContent = cart[k] > 0 ? (PRICES[k] * cart[k]) + ' Kč' : '';
  });
  updateCart();
}
renderPrices();
if (Date.now() < PRICE_SWITCH && PRICE_SWITCH - Date.now() < 2147483647) {
  setTimeout(renderPrices, PRICE_SWITCH - Date.now() + 500);
}

function changeQty(key, delta) {
  cart[key] = Math.max(0, (cart[key] || 0) + delta);
  const qtyEl = document.getElementById('qty-' + key);
  const inpEl = document.getElementById('inp-' + key);
  const subEl = document.getElementById('sub-' + key);
  const ciEl  = document.getElementById('ci-' + key);
  if (qtyEl) qtyEl.textContent = cart[key];
  if (inpEl) inpEl.value = cart[key];
  if (subEl) subEl.textContent = cart[key] > 0 ? (PRICES[key] * cart[key]) + ' Kč' : '';
  if (ciEl)  ciEl.classList.toggle('ci-active', cart[key] > 0);
  updateCart();
}

function updateCart() {
  const summary   = document.getElementById('order-summary');
  const emptyHint = document.getElementById('cart-empty-hint');
  const subtotal  = Object.entries(cart).reduce((s, [k, v]) => s + PRICES[k] * v, 0);
  // Počet balíčků pro dopravu zdarma (bundle = 2 balíčky)
  const totalBags = cart.etiopie + cart.costarica + cart.oba * 2;
  const extra     = parseInt(document.querySelector('input[name="prispevek"]:checked')?.value) || 0;
  const donated   = (cart.etiopie + cart.costarica) * 100 + cart.oba * 200 + extra;
  const freeShip  = totalBags >= 2;
  const doprava   = document.getElementById('doprava')?.value || 'zasilkovna';
  const shipCost  = freeShip ? 0 : (SHIPPING_COST[doprava] || 60);
  const total     = subtotal + shipCost + extra;
  const isEmpty   = subtotal === 0;

  if (emptyHint) emptyHint.style.display = 'none';
  if (!summary) return;
  summary.classList.toggle('active', !isEmpty);

  if (!isEmpty) {
    const lines = Object.entries(cart)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${NAMES_SHORT[k]} ${v}×`);
    document.getElementById('summary-product').textContent       = lines.join(', ');
    document.getElementById('summary-product-price').textContent = subtotal + ' Kč';
    document.getElementById('summary-shipping').textContent      = freeShip ? 'zdarma' : shipCost + ' Kč';
    document.getElementById('summary-extra-row').hidden          = extra === 0;
    document.getElementById('summary-extra').textContent         = extra + ' Kč';
    document.getElementById('summary-total').textContent         = total + ' Kč';
    document.getElementById('summary-donation').textContent      = donated + ' Kč';
  }
}

// ─── Výběr způsobu platby ─────────────────────────────────────────────────────
function updatePaymentBtn() {
  const platba = document.querySelector('input[name="platba"]:checked')?.value;
  const btn = document.getElementById('submit-btn');
  if (btn) btn.textContent = platba === 'prevod' ? 'Odeslat objednávku →' : 'Zaplatit kartou →';
}

// ─── Zásilkovna toggle ────────────────────────────────────────────────────────
function togglePickup(val) {
  const pickupWrap   = document.getElementById('pickup-wrap');
  const addressWrap  = document.getElementById('address-wrap');
  const vydejnaInput = document.getElementById('vydejna-name');
  const adresaInput  = document.getElementById('adresa');

  if (val === 'zasilkovna' || val === 'alzabox') {
    const alza = val === 'alzabox';
    if (vydejnaInput.dataset.mode !== val) {
      vydejnaInput.value = '';
      document.getElementById('vydejna-id').value = '';
      document.getElementById('pickup-hint').style.display = 'none';
      vydejnaInput.dataset.mode = val;
    }
    vydejnaInput.readOnly    = !alza;
    vydejnaInput.placeholder = alza ? 'Např. Opava, Olomoucká 8' : 'Klikni na tlačítko a vyber výdejní místo';
    document.getElementById('pickup-label').textContent = alza ? 'Který AlzaBox? *' : 'Výdejní místo *';
    document.getElementById('pickup-btn').style.display   = alza ? 'none' : '';
    document.getElementById('alzabox-help').style.display = alza ? '' : 'none';
    pickupWrap.style.display  = '';
    addressWrap.style.display = 'none';
    vydejnaInput.required = true;
    if (adresaInput) adresaInput.required = false;
  } else {
    pickupWrap.style.display  = 'none';
    addressWrap.style.display = '';
    vydejnaInput.required = false;
    if (adresaInput) adresaInput.required = true;
  }
}

// Nastavit pole podle výchozí dopravy
if (document.getElementById('doprava')) togglePickup(document.getElementById('doprava').value);

// ─── Zásilkovna widget - otevřít a zobrazit výsledek ─────────────────────────
function openPacketa() {
  const options = { country: 'cz', language: 'cs' };
  Packeta.Widget.pick(PACKETA_API_KEY, function(point) {
    if (!point) return;
    const label = point.name + ', ' + point.place;
    document.getElementById('vydejna-name').value = label;
    document.getElementById('vydejna-id').value   = point.id;
    // Zobrazit hint s potvrzením výběru
    const hint = document.getElementById('pickup-hint');
    const lbl  = document.getElementById('pickup-selected-label');
    if (hint && lbl) { lbl.textContent = label; hint.style.display = ''; }
  }, options);
}

// ─── Objednávkový formulář ────────────────────────────────────────────────────
// ─── Inline form validation ───────────────────────────────────────────────────
function showFieldError(name, msg) {
  const input = document.querySelector(`[name="${name}"]`);
  if (!input) return;
  let errEl = input.parentElement.querySelector('.field-err');
  if (!errEl) {
    errEl = document.createElement('p');
    errEl.className = 'field-err';
    errEl.style.cssText = 'color:#c0392b;font-size:0.8rem;margin:0.3rem 0 0;font-weight:600';
    input.parentElement.appendChild(errEl);
  }
  errEl.textContent = msg;
  input.style.borderColor = '#c0392b';
}

function clearFieldErrors() {
  document.querySelectorAll('.field-err').forEach(el => el.remove());
  document.querySelectorAll('.order-form input, .order-form textarea').forEach(el => {
    el.style.borderColor = '';
  });
}

function validateForm(data) {
  const errors = [];
  if (!data.jmeno?.trim()) errors.push({ name: 'jmeno', msg: 'Zadejte jméno a příjmení.' });
  if (!data.email?.trim()) {
    errors.push({ name: 'email', msg: 'Zadejte emailovou adresu.' });
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
    errors.push({ name: 'email', msg: 'Email nemá správný formát (např. jan@email.cz).' });
  }
  if (!data.telefon?.trim()) {
    errors.push({ name: 'telefon', msg: 'Zadejte telefonní číslo.' });
  } else if (!/^[+\d\s\-()]{9,}$/.test(data.telefon.trim())) {
    errors.push({ name: 'telefon', msg: 'Telefon nemá správný formát (min. 9 číslic).' });
  }
  if (data.doprava === 'zasilkovna' && !data['vydejna']?.trim()) {
    errors.push({ name: 'vydejna', msg: 'Vyberte výdejní místo Zásilkovny.' });
  }
  if (data.doprava === 'alzabox' && !data['vydejna']?.trim()) {
    errors.push({ name: 'vydejna', msg: 'Napište, do kterého AlzaBoxu to máme poslat.' });
  }
  if (data.doprava === 'kuryr' && !data.adresa?.trim()) {
    errors.push({ name: 'adresa', msg: 'Zadejte doručovací adresu.' });
  }
  return errors;
}

const form = document.getElementById('order-form');
if (form) {
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn  = document.getElementById('submit-btn');
    const orig = btn.textContent;

    clearFieldErrors();
    const fd   = new FormData(form);
    const data = Object.fromEntries(fd.entries());

    // Validace polí
    const fieldErrors = validateForm(data);
    if (fieldErrors.length > 0) {
      fieldErrors.forEach(({ name, msg }) => showFieldError(name, msg));
      document.querySelector('.field-err')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    btn.textContent = 'Odesílám...';
    btn.disabled = true;

    try {
      // Validace košíku
      const totalItems = cart.etiopie + cart.costarica + cart.oba;
      if (totalItems === 0) {
        const hint = document.getElementById('cart-empty-hint');
        if (hint) hint.style.display = '';
        btn.textContent = orig;
        btn.disabled = false;
        document.getElementById('ci-etiopie')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      const res = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ ...data, shown_total: parseInt(document.getElementById('summary-total').textContent) }),
      });

      const json = await res.json().catch(() => null);
      const platbaVal = data.platba || 'karta';

      if (res.status === 409 && json?.error === 'price_changed') {
        renderPrices();
        throw new Error('Ceny se právě změnily. Zkontroluj prosím novou částku a odešli objednávku znovu. Pokud se částka nezměnila, obnov stránku.');
      }

      if (json?.paymentUrl) {
        // Přesměrovat na Comgate platební bránu
        window.location.href = json.paymentUrl;
      } else if (res.ok && platbaVal !== 'karta') {
        // Bankovní převod - instrukce přijdou emailem, zobraz QR blok na stránce
        btn.textContent       = '✓ Objednávka přijata - platební instrukce a QR kód dorazí na email.';
        btn.style.background  = '#1a6e35';
        btn.style.borderColor = '#1a6e35';
        if (json?.qrDataUrl) {
          const qrBlock = document.getElementById('qr-block');
          if (qrBlock) {
            document.getElementById('qr-img').src           = json.qrDataUrl;
            document.getElementById('qr-vs').textContent    = json.vs || '';
            document.getElementById('qr-total').textContent = json.total ? json.total + ' Kč' : '';
            qrBlock.style.display = '';
            qrBlock.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
        form.reset();
        Object.keys(cart).forEach(k => {
          cart[k] = 0;
          document.getElementById('qty-' + k).textContent = '0';
          document.getElementById('inp-' + k).value = '0';
          document.getElementById('ci-' + k).classList.remove('ci-active');
        });
        renderPrices();
        togglePickup(document.getElementById('doprava').value);
        const hint = document.getElementById('pickup-hint');
        if (hint) hint.style.display = 'none';
      } else if (!res.ok && json?.error === 'payment_gateway_error') {
        const detail = json.detail === 'missing_credentials' ? 'Platební brána není nakonfigurována.' : 'Platební brána vrátila chybu.';
        throw new Error(`${detail} Zkus bankovní převod nebo napiš na info@coffeeforua.cz`);
      } else {
        throw new Error('server error');
      }
    } catch (err) {
      btn.textContent = orig;
      btn.disabled    = false;
      const errEl = document.getElementById('form-error');
      if (errEl) {
        const customMsg = err?.message && !err.message.includes('server') ? err.message : null;
        if (customMsg) {
          errEl.innerHTML = customMsg;
        }
        errEl.style.display = '';
      }
    }
  });
}
