// Kugishi landing page: wires the 3D parlor, the Golden Dragon machine and the dialogs together.

// ---- Links ----
const TRAILER_URL = 'https://youtu.be/nlf1p_ifwoo';   // the only place it's written: every trailer link and the TV use it
const DEVLOG_ON_TV = false;   // true brings the dev vlog playlist back to the TV's screen, in place of the trailer link
const DEVLOG_URL = 'https://www.youtube.com/playlist?list=PLEqVwS-9mFXk';   // Kugishi Dev Log on YouTube
// The demo and the alpha are on itch.io; the buttons in index.html are plain links to it. play/ only forwards old links there.

const $ = (s) => document.querySelector(s);
const toastEl = $('#toast');
function toast(text, ms = 3200) {
  toastEl.textContent = text; toastEl.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ---- sound preference (shared with the machine) ----
let soundOn = localStorage.getItem('kg-sound') !== '0';
const soundBtn = $('#soundBtn');
const paintSound = () => {
  soundBtn.textContent = soundOn ? '🔊' : '🔇'; soundBtn.setAttribute('aria-pressed', String(soundOn));
  soundBtn.title = soundOn ? 'Music on (click to mute)' : 'Music off (click to play)'; soundBtn.setAttribute('aria-label', soundOn ? 'Mute music' : 'Play music');
};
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

// ---- the game page under the parlor ----
// The 3D room rests while the page covers it. Sitting down or watching the TV goes back up and holds the scroll there.
const root = document.documentElement;
function toParlor() { root.classList.add('locked'); window.scrollTo({ top: 0, behavior: 'instant' }); parlor?.setActive(true); }
function restParlor() {
  root.classList.toggle('reading', window.scrollY > window.innerHeight * 0.9);
  if (parlor && !busy && !watching && !closeMachine) parlor.setActive(window.scrollY < window.innerHeight * 0.98);
}
window.addEventListener('scroll', restParlor, { passive: true });
const clips = document.querySelectorAll('#tour video');
if (matchMedia('(prefers-reduced-motion: reduce)').matches) clips.forEach((v) => { v.controls = true; });
else {
  const seen = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause())), { threshold: 0.2 });
  clips.forEach((v) => seen.observe(v));
}

// ---- actions ----
document.querySelectorAll('[data-trailer]').forEach((a) => { a.href = TRAILER_URL; });
function openTV() {
  if (!DEVLOG_ON_TV) { window.open(TRAILER_URL, '_blank', 'noopener'); return; }
  openVlog();
}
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
  toParlor();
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
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-action]');
  if (a) {
    const act = a.dataset.action;
    if (act === 'vlog') openTV();
    else if (act === 'play') { closeDialogs(); sitDown(); }
    else if (act === 'lookTV') parlor ? parlor.lookAtTV() : openTV();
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
      document.fonts.load('40px "Dela Gothic One"', '釘師パチンコ景品調整中開発日誌月影予告編'),
      new Promise((r) => setTimeout(r, 1200)),
    ]);
  } catch (e) { /* fonts are a nicety */ }
  try {
    const { createParlor } = await import('./parlor.js');
    parlor = createParlor($('#parlor'), {
      onMachine: () => { if (!watching) sitDown(); },
      onTV: () => { if (!watching) openTV(); },
      onBoard: () => { if (!watching) openGuestbook(); },
      onResize: () => placeTV(),
      onTinkle: () => music.tinkle(),
      onLook: () => { hero.classList.add('mini'); $('#swipeHint')?.classList.add('gone'); },
      labelBoard: $('#labelBoard'),
      onOtherMachine: () => toast('調整中: the kugishi is still tuning this one. Try the Golden Dragon, the glowing machine.'),
      labelMachine: $('#labelMachine'),
      labelTV: $('#labelTV'),
      vlogReady: !!DEVLOG_URL,
      tvTitle: DEVLOG_ON_TV ? ['開発日誌', 'DEV VLOG'] : ['予告編', 'TRAILER'],
    });
  } catch (err) {
    console.warn('3D parlor unavailable:', err);
    document.body.classList.add('no3d');
  }
  loading?.classList.add('done');
  restParlor();
  if (location.hash === '#play') sitDown();
  else if (location.hash === '#vlog' && DEVLOG_ON_TV) openVlog();
}

// ---- sitting down at the Golden Dragon ----
let closeMachine = null, busy = false;
async function sitDown() {
  if (closeMachine || busy) return;
  busy = true;
  toParlor();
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
  root.classList.remove('locked');
  if (parlor) { parlor.setActive(true); await parlor.standUp(); }
}
window.addEventListener('popstate', () => {
  if (location.hash === '#play') sitDown();
  else if (location.hash === '#vlog' && DEVLOG_ON_TV) openVlog();
  else { if (closeMachine) closeMachine(); if (watching) leaveTV(); }
});

initParlor();
