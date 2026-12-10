// Kugishi landing page: wires the 3D parlor, the Tsukikage machine and the dialogs together.

// ---- Links: fill these in when they exist ----
const DEVLOG_URL = '';   // TODO(Spencer): paste the dev vlog URL (YouTube playlist etc.) when the first episode is up
const GAME_URL = '';     // TODO: the browser (WebGL) demo, e.g. 'play/' once it's approved and uploaded

const $ = (s) => document.querySelector(s);
const toastEl = $('#toast');
function toast(text, ms = 3200) {
  toastEl.textContent = text; toastEl.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ---- sound preference (shared with the machine) ----
let soundOn = localStorage.getItem('kg-sound') !== '0';
const soundBtn = $('#soundBtn');
const paintSound = () => { soundBtn.textContent = soundOn ? '🔊' : '🔇'; soundBtn.setAttribute('aria-pressed', String(soundOn)); };
soundBtn.addEventListener('click', () => { soundOn = !soundOn; localStorage.setItem('kg-sound', soundOn ? '1' : '0'); paintSound(); });
paintSound();

// ---- actions ----
function openVlog() {
  if (DEVLOG_URL) window.open(DEVLOG_URL, '_blank', 'noopener');
  else toast('📺 The first dev vlog episode is coming soon. Check back here!');
}
function openGame() {
  const link = $('#gameLink');
  if (GAME_URL) { link.href = GAME_URL; link.hidden = false; $('#gameText').textContent = 'The browser demo of the real game runs right here, with nothing to download or install.'; }
  $('#gameDlg').showModal();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-action]');
  if (a) {
    const act = a.dataset.action;
    if (act === 'vlog') openVlog();
    else if (act === 'game') { closeDialogs(); openGame(); }
    else if (act === 'play') sitDown();
  }
  const o = e.target.closest('[data-open]');
  if (o) $('#' + o.dataset.open).showModal();
});
const closeDialogs = () => document.querySelectorAll('dialog[open]').forEach((d) => d.close());

// ---- the 3D parlor (falls back gracefully if WebGL or the CDN fails) ----
let parlor = null;
const loading = $('#loading');
if (new URLSearchParams(location.search).has('still')) loading.remove();   // for preview screenshots
const hero = $('#hero');
async function initParlor() {
  try {
    await Promise.race([
      document.fonts.load('40px "Dela Gothic One"', '釘師パチンコ景品調整中開発日誌月影'),
      new Promise((r) => setTimeout(r, 1200)),
    ]);
  } catch (e) { /* fonts are a nicety */ }
  try {
    const { createParlor } = await import('./parlor.js');
    parlor = createParlor($('#parlor'), {
      onMachine: sitDown,
      onTV: openVlog,
      onOtherMachine: () => toast('調整中: the kugishi is still tuning this one. Try Tsukikage, the glowing machine.'),
      labelMachine: $('#labelMachine'),
      labelTV: $('#labelTV'),
      vlogReady: !!DEVLOG_URL,
    });
  } catch (err) {
    console.warn('3D parlor unavailable:', err);
    document.body.classList.add('no3d');
  }
  loading?.classList.add('done');
  if (location.hash === '#play') sitDown();
}

// ---- sitting down at Tsukikage ----
let closeMachine = null, busy = false;
async function sitDown() {
  if (closeMachine || busy) return;
  busy = true;
  hero.classList.add('away');
  if (parlor) await parlor.sitDown();
  const { openPachinko } = await import('./pachinko.js');
  const host = $('#playHost');
  host.hidden = false;
  if (parlor) parlor.setActive(false);
  if (location.hash !== '#play') history.pushState(null, '', '#play');
  closeMachine = openPachinko({
    host,
    sound: soundOn,
    onJackpot: () => null,
    onFeverEnd: ({ jackpots }) => { if (jackpots === 1) setTimeout(showReward, 1800); },
    onClose: () => {
      closeMachine = null;
      host.hidden = true;
      if (location.hash === '#play') history.pushState(null, '', location.pathname);
      standUp();
    },
  });
  busy = false;
}
async function standUp() {
  hero.classList.remove('away');
  if (parlor) { parlor.setActive(true); await parlor.standUp(); }
}
window.addEventListener('popstate', () => {
  if (location.hash === '#play') sitDown();
  else if (closeMachine) closeMachine();
});

// ---- the jackpot reward: regulars' club card + wallpaper ----
function memberNo() {
  let n = localStorage.getItem('kg-member');
  if (!n) { n = String(Math.floor(1000 + Math.random() * 9000)) + '-' + String(Math.floor(100 + Math.random() * 900)); localStorage.setItem('kg-member', n); }
  return n;
}
function drawCard() {
  const c = document.createElement('canvas'); c.width = 1050; c.height = 600;
  const g = c.getContext('2d');
  g.fillStyle = '#f3e6c8'; g.beginPath(); g.roundRect(0, 0, 1050, 600, 36); g.fill();
  g.fillStyle = '#b3121c'; g.fillRect(0, 70, 1050, 130);
  g.fillStyle = '#f2c14e'; g.fillRect(0, 200, 1050, 8);
  g.fillStyle = '#fff3d0'; g.font = '86px "Dela Gothic One"'; g.textBaseline = 'middle';
  g.fillText('釘師', 60, 138);
  g.font = '40px "Dela Gothic One"'; g.fillText('KUGISHI PARLOR', 300, 120);
  g.font = '22px "Zen Kaku Gothic New"'; g.fillText('常連会員証  ·  REGULARS CLUB', 302, 166);
  g.fillStyle = '#2a1a22'; g.font = '28px "Zen Kaku Gothic New"';
  g.fillText('Member No.', 60, 290); g.font = '64px "Dela Gothic One"'; g.fillText(memberNo(), 60, 350);
  g.font = '28px "Zen Kaku Gothic New"';
  g.fillText('Machine: 月影 Tsukikage', 60, 440);
  const d = new Date();
  g.fillText(`Jackpot: Shōwa 52 · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, 60, 488);
  g.fillStyle = '#8a7a58'; g.font = '20px "Zen Kaku Gothic New"';
  g.fillText('Present this card for a warm towel and the best seat in the house.', 60, 552);
  // the red hanko stamp
  g.save(); g.translate(860, 400); g.rotate(-0.18);
  g.strokeStyle = 'rgba(200,20,30,.85)'; g.lineWidth = 10; g.beginPath(); g.arc(0, 0, 105, 0, 7); g.stroke();
  g.fillStyle = 'rgba(200,20,30,.85)'; g.font = '84px "Dela Gothic One"'; g.textAlign = 'center';
  g.fillText('大当', 0, 4);
  g.font = '20px "Zen Kaku Gothic New"'; g.fillText('MIZUNO-GUMI', 0, 70);
  g.restore();
  return c;
}
function drawWallpaper() {
  const W = 1920, H = 1080;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  let gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#0b0820'); gr.addColorStop(0.6, '#2a1240'); gr.addColorStop(1, '#5a1d3a');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(255,250,220,${Math.random() * 0.7})`; g.fillRect(Math.random() * W, Math.random() * H * 0.7, 2, 2); }
  // moon
  g.save(); g.shadowColor = '#ffe9a0'; g.shadowBlur = 80;
  gr = g.createRadialGradient(1440, 300, 20, 1460, 320, 190); gr.addColorStop(0, '#fffbe6'); gr.addColorStop(1, '#e2c26a');
  g.fillStyle = gr; g.beginPath(); g.arc(1460, 320, 190, 0, 7); g.fill(); g.restore();
  // nail field
  g.fillStyle = 'rgba(232,196,90,.5)';
  for (let y = 560; y < H; y += 34) for (let x = ((y / 34) % 2) * 19; x < W; x += 38) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
  // neon title
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = '#ff4fa3'; g.shadowBlur = 40; g.fillStyle = '#ffd1ea';
  g.font = '260px "Dela Gothic One"'; g.fillText('釘師', 620, 420);
  g.shadowColor = '#59f0ff'; g.fillStyle = '#d8fcff';
  g.font = '96px "Dela Gothic One"'; g.fillText('KUGISHI', 620, 640);
  g.shadowBlur = 0; g.fillStyle = '#f2c14e'; g.font = '40px "Zen Kaku Gothic New"'; g.fillText('YAKUZA  TYCOON', 620, 730);
  g.fillStyle = 'rgba(246,234,208,.7)'; g.font = '28px "Zen Kaku Gothic New"'; g.fillText('kugishi.com', 620, 1010);
  return c;
}
function download(canvas, name) {
  canvas.toBlob((b) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
}
let card = null;
function showReward() {
  card = drawCard();
  $('#cardImg').src = card.toDataURL('image/png');
  $('#reward').showModal();
}
$('#saveCard').addEventListener('click', () => download(card || drawCard(), 'kugishi-regulars-card.png'));
$('#saveWall').addEventListener('click', () => download(drawWallpaper(), 'kugishi-wallpaper.png'));

// ?reward shows the reward dialog straight away (handy for checking it)
if (new URLSearchParams(location.search).has('reward')) document.fonts.ready.then(showReward);

initParlor();
