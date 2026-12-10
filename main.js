// Kugishi landing page: wires the 3D parlor, the Tsukikage machine and the dialogs together.

// ---- Links: fill these in when they exist ----
const DEVLOG_URL = 'https://www.youtube.com/playlist?list=PLEqVwS-9mFXk';   // Kugishi Dev Log on YouTube
const GAME_URL = 'play/';   // the browser (WebGL) build of the real game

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
soundBtn.addEventListener('click', () => {
  soundOn = !soundOn; localStorage.setItem('kg-sound', soundOn ? '1' : '0'); paintSound();
  if (soundOn && !music.playing) music.start(); else music.setMuted(!soundOn);
});
paintSound();

// ---- background music: an original city-pop loop, made live in the browser ----
// Browsers only allow audio after a click or key press, so it starts on the first one.
import { createMusic } from './music.js';
const music = createMusic();
const firstGesture = () => {
  if (soundOn && !music.playing) music.start();
  window.removeEventListener('pointerdown', firstGesture); window.removeEventListener('keydown', firstGesture);
};
window.addEventListener('pointerdown', firstGesture);
window.addEventListener('keydown', firstGesture);
document.addEventListener('visibilitychange', () => (document.hidden ? music.pause() : (!watching && soundOn && music.resume())));

// ---- actions ----
function openVlog() {
  if (!DEVLOG_URL) { toast('📺 The first dev vlog episode is coming soon. Check back here!'); return; }
  if (parlor && !closeMachine) watchTV();
  else window.open(DEVLOG_URL, '_blank', 'noopener');
}

// ---- the dev vlog plays on the CRT: the camera walks up to the TV and the playlist plays on its screen ----
const tvOv = $('#tvOverlay'), tvFrame = $('#tvFrame');
let watching = false;
function placeTV() {
  if (!watching || !parlor) return;
  const r = parlor.tvScreenRect();
  Object.assign(tvFrame.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
}
async function watchTV() {
  if (watching || busy) return;
  watching = true; busy = true;
  closeDialogs();
  hero.classList.add('away');
  music.pause();
  if (location.hash !== '#vlog') history.pushState(null, '', '#vlog');
  await parlor.watchTV();
  const list = new URL(DEVLOG_URL).searchParams.get('list');
  $('#ytLink').href = DEVLOG_URL;
  tvFrame.innerHTML = `<iframe title="Kugishi dev vlog" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen
    src="https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(list)}&autoplay=1&rel=0&playsinline=1"></iframe>`;
  tvOv.hidden = false; placeTV();
  requestAnimationFrame(() => tvOv.classList.add('on'));
  busy = false;
}
async function leaveTV() {
  if (!watching) return;
  watching = false;
  tvOv.classList.remove('on'); tvOv.hidden = true; tvFrame.innerHTML = '';
  if (location.hash === '#vlog') history.pushState(null, '', location.pathname + location.search);
  if (soundOn) music.resume();
  await standUp();
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && watching) leaveTV(); });
// The game demo needs a mouse and keyboard, so phones and tablets get a "play on a computer" note instead.
const isTouchDevice = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ||
  (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
function openGame() {
  if (GAME_URL && isTouchDevice) {
    $('#gameText').textContent = 'The Kugishi demo is made for a computer with a mouse and keyboard, so it doesn\'t run on phones or tablets yet. Open kugishi.com on a desktop or laptop to play it. In the meantime, Tsukikage, the glowing machine here on the floor, works fine on your phone.';
    $('#gameDlg p:not(#gameText)')?.remove();
    $('#gameDlg .row').innerHTML = '<button class="btn small" data-action="play">Try Tsukikage</button><button class="btn small ghost" data-action="copyLink">Copy the link</button>';
    $('#gameDlg').showModal();
    return;
  }
  if (GAME_URL) { location.href = GAME_URL; return; }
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
    else if (act === 'play') { closeDialogs(); sitDown(); }
    else if (act === 'copyLink') {
      navigator.clipboard?.writeText('https://kugishi.com/').then(() => toast('Link copied. Open it on your computer to play.'), () => toast('kugishi.com'));
    }
    else if (act === 'lookTV') parlor ? parlor.lookAtTV() : openVlog();
    else if (act === 'lookBoard') { if (parlor) parlor.lookAtBoard(); openGuestbook(); }
    else if (act === 'guestbook') openGuestbook();
    else if (act === 'leaveTV') leaveTV();
  }
  const o = e.target.closest('[data-open]');
  if (o) $('#' + o.dataset.open).showModal();
});
const closeDialogs = () => document.querySelectorAll('dialog[open]').forEach((d) => d.close());

// ---- guestbook (Giscus: comments stored in the repo's GitHub Discussions) ----
function openGuestbook() {
  const box = $('#giscus');
  if (!box.dataset.loaded) {
    box.dataset.loaded = '1';
    const sc = document.createElement('script');
    Object.entries({
      src: 'https://giscus.app/client.js', 'data-repo': 'isorry123/kugishi-site', 'data-repo-id': 'R_kgDOWOmufA',
      'data-category': 'Announcements', 'data-category-id': 'DIC_kwDOWOmufM4DNKLv', 'data-mapping': 'specific',
      'data-term': 'Guestbook', 'data-strict': '1', 'data-reactions-enabled': '1', 'data-emit-metadata': '0',
      'data-input-position': 'top', 'data-theme': 'transparent_dark', 'data-lang': 'en', crossorigin: 'anonymous',
    }).forEach(([k, v]) => sc.setAttribute(k, v));
    sc.async = true;
    box.appendChild(sc);
  }
  $('#guestbook').showModal();
}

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
      onMachine: () => { if (!watching) sitDown(); },
      onTV: () => { if (!watching) openVlog(); },
      onBoard: () => { if (!watching) openGuestbook(); },
      onResize: () => placeTV(),
      onLook: () => { hero.classList.add('mini'); $('#swipeHint')?.classList.add('gone'); },
      labelBoard: $('#labelBoard'),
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
  else if (location.hash === '#vlog') openVlog();
}

// ---- sitting down at Tsukikage ----
let closeMachine = null, busy = false;
async function sitDown() {
  if (closeMachine || busy) return;
  busy = true;
  hero.classList.add('away');
  if (parlor) await parlor.sitDown();
  const { openPachinko } = await import('./pachinko.js');
  music.duck(true);
  const host = $('#playHost');
  host.hidden = false;
  if (parlor) parlor.setActive(false);
  if (location.hash !== '#play') history.pushState(null, '', '#play');
  closeMachine = openPachinko({
    host,
    sound: soundOn,
    onJackpot: () => null,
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
  music.duck(false);
  hero.classList.remove('away');
  if (parlor) { parlor.setActive(true); await parlor.standUp(); }
}
window.addEventListener('popstate', () => {
  if (location.hash === '#play') sitDown();
  else if (location.hash === '#vlog') openVlog();
  else { if (closeMachine) closeMachine(); if (watching) leaveTV(); }
});

initParlor();
