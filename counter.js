// Retro flip-digit visitor counter on the hero panel.
// Reads the public total from GoatCounter ("Allow adding visitor counts on your website" must be on in its settings).
// If the request fails or is blocked, the counter just stays hidden.
(() => {
  const box = document.getElementById('visitors');
  const digits = document.getElementById('visitorDigits');
  if (!box || !digits) return;
  const MIN_DIGITS = 6;

  fetch('https://kugishi.goatcounter.com/counter/TOTAL.json', { credentials: 'omit' })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((data) => {
      const n = String(data.count || '').replace(/\D/g, '');
      if (!n) return;
      const text = n.padStart(MIN_DIGITS, '0');
      digits.setAttribute('aria-label', Number(n).toLocaleString() + ' visitors');
      digits.innerHTML = '';
      const tiles = [...text].map(() => {
        const t = document.createElement('span');
        t.className = 'tile';
        t.textContent = '0';
        digits.appendChild(t);
        return t;
      });
      box.hidden = false;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      tiles.forEach((t, i) => {
        const target = text[i];
        if (still) { t.textContent = target; return; }
        // Each tile rattles through a few numbers, then flips onto its digit, left to right like a parlor counter.
        let spins = 6 + i * 2;
        const tick = () => {
          t.classList.remove('flipping'); void t.offsetWidth; t.classList.add('flipping');
          t.textContent = spins > 0 ? String((Number(t.textContent) + 1) % 10) : target;
          if (spins-- > 0) setTimeout(tick, 70);
        };
        setTimeout(tick, 400 + i * 60);
      });
    })
    .catch(() => {});
})();
