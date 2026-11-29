import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/nunito';
import 'lenis/dist/lenis.css';
import './style.css';
import Lenis from 'lenis';
import { createBear, FUR_FRESH, FUR_LOVED } from './bear.js';
import { setSound, soundOn, sfx, startWashSound, stopWashSound, startLullaby, stopLullaby } from './sound.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const html = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const store = {
  get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
};

// ---------- the little flat bear (logo, certificate fallback) ----------
const BEAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="25" cy="31" r="20" fill="#abc6f0"/><circle cx="95" cy="31" r="20" fill="#abc6f0"/><circle cx="25" cy="31" r="11.5" fill="#c1e2ae"/><circle cx="95" cy="31" r="11.5" fill="#c1e2ae"/><ellipse cx="60" cy="66" rx="48" ry="43" fill="#abc6f0"/><ellipse cx="60" cy="80" rx="25" ry="18.5" fill="#f6f1e7"/><ellipse cx="44" cy="58" rx="3.6" ry="4.4" fill="#1d2430"/><ellipse cx="76" cy="58" rx="3.6" ry="4.4" fill="#1d2430"/><ellipse cx="60" cy="70" rx="12" ry="7.5" fill="#cf8f5d"/><path d="M60 77.5v6.5M49 81.5c3 5 7 7.5 11 7.5s8-2.5 11-7.5" fill="none" stroke="#1d2430" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
$$('[data-bear-svg]').forEach((el) => { el.innerHTML = BEAR_SVG; });

// ---------- smooth scroll ----------
let lenis = null;
if (!reduce) {
  try { lenis = new Lenis({ autoRaf: true, anchors: true, lerp: 0.11 }); } catch (e) { /* native scroll is fine */ }
}

// ---------- type: bouncy hero letters, and headlines that rise in word by word ----------
const title = $('#title');
title.innerHTML = [...title.textContent].map((ch, i) => `<span aria-hidden="true" style="--i:${i}">${ch}</span>`).join('');

function splitWords(el) {
  let n = 0;
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(' '); return; }
          const outer = document.createElement('span');
          outer.className = 'w';
          const innerEl = document.createElement('span');
          innerEl.textContent = part;
          innerEl.style.setProperty('--wi', n++);
          outer.append(innerEl);
          frag.append(outer);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === 1) walk(child);
    }
  };
  el.setAttribute('aria-label', el.textContent.trim());
  walk(el);
}
$$('.words').forEach(splitWords);

// ---------- reveal on scroll ----------
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('in');
    io.unobserve(e.target);
    const b = e.target.querySelector('[data-count]');
    if (b) countUp(b);
  }
}, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
$$('.reveal').forEach((el, i) => {
  el.style.setProperty('--d', `${(i % 4) * 70}ms`);
  io.observe(el);
});

function countUp(el) {
  const to = +el.dataset.count;
  const suffix = el.dataset.suffix || '';
  if (reduce || to === 0) { el.textContent = to + suffix; return; }
  const from = el.hasAttribute('data-plain') ? to - 24 : 0;
  const t0 = performance.now();
  const dur = 1300;
  (function tick(now) {
    const p = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - p, 4);
    el.textContent = Math.round(from + (to - from) * e) + suffix;
    if (p < 1) requestAnimationFrame(tick);
  })(t0);
}

// ---------- the page changes colour with each chapter ----------
const toned = $$('main [data-tone]');
const toneIO = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) html.dataset.tone = e.target.dataset.tone;
}, { rootMargin: '-45% 0px -45% 0px' });
toned.forEach((el) => toneIO.observe(el));

// ---------- stitched progress thread ----------
const thread = $('#thread');
const chapters = $$('main [data-chapter]');
const dots = chapters.map((sec, i) => {
  const a = document.createElement('a');
  a.href = '#' + sec.id;
  a.tabIndex = -1;
  a.innerHTML = `<span>${sec.dataset.chapter}</span>`;
  thread.appendChild(a);
  return a;
});
// each knot sits at the point on the thread where its chapter actually begins
function layoutThread() {
  const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  chapters.forEach((sec, i) => {
    const at = sec.getBoundingClientRect().top + scrollY - innerHeight * 0.45;
    dots[i].style.top = `${(Math.min(1, Math.max(0, at / max)) * 100).toFixed(2)}%`;
  });
}
function onScroll() {
  const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const p = Math.min(1, Math.max(0, scrollY / max));
  thread.style.setProperty('--p', p.toFixed(4));
  let current = -1;
  chapters.forEach((sec, i) => { if (sec.getBoundingClientRect().top < innerHeight * 0.55) current = i; });
  dots.forEach((d, i) => { d.classList.toggle('past', i <= current); d.classList.toggle('now', i === current); });
  html.classList.toggle('scrolled', scrollY > 30);
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', () => { layoutThread(); onScroll(); });
addEventListener('load', () => { layoutThread(); onScroll(); });
document.fonts?.ready?.then(() => { layoutThread(); onScroll(); });
layoutThread();
onScroll();

// ---------- the bear ----------
const parts = $$('#parts li');
const hotLayer = $('#hotspots');
const hotItems = parts.map((li, i) => {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'hotspot';
  el.textContent = i + 1;
  el.tabIndex = -1;
  el.setAttribute('aria-label', li.querySelector('h3').textContent);
  hotLayer.appendChild(el);
  return { key: li.dataset.key, el, li };
});

const bear = createBear($('#stage'), {
  slots: $$('.bear-slot'),
  fx: $('#fx'),
  hot: { layer: hotLayer, items: hotItems, slot: 'anatomy' },
});
if (!bear) html.classList.add('no-webgl');

function focusPart(item) {
  hotItems.forEach((it) => {
    it.li.classList.toggle('active', it === item);
    it.el.classList.toggle('active', it === item);
  });
  bear?.setTurn(item ? parseFloat(item.li.dataset.turn) : 0);
}
hotItems.forEach((it) => {
  it.li.addEventListener('pointerenter', () => focusPart(it));
  it.li.addEventListener('pointerleave', () => focusPart(null));
  it.li.addEventListener('click', () => focusPart(it));
  it.el.addEventListener('pointerenter', () => focusPart(it));
  it.el.addEventListener('pointerleave', () => focusPart(null));
  it.el.addEventListener('click', () => { focusPart(it); it.li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
});

// a soft studio glow that follows him around the page
const halo = $('#halo');
if (bear) {
  bear.onFrame = ({ x, y, s, show }) => {
    halo.style.opacity = show && s > 30 ? 1 : 0;
    if (s > 30) {
      const d = s * 1.55;
      halo.style.width = halo.style.height = d.toFixed(0) + 'px';
      halo.style.translate = `${(x - d / 2).toFixed(1)}px ${(y - d / 2).toFixed(1)}px`;
    }
  };
}

// a little label by the cursor that says what you can do with him
const chip = $('#chip');
const CHIP = { bear: 'pick me up', nose: 'boop!', carry: 'wheee', wash: 'start the wash' };
if (bear && !coarse) {
  bear.onHover = (kind) => {
    chip.textContent = CHIP[kind] || '';
    chip.classList.toggle('show', !!CHIP[kind]);
    chip.dataset.kind = kind || '';
  };
  addEventListener('pointermove', (e) => { chip.style.translate = `${e.clientX + 18}px ${e.clientY + 20}px`; }, { passive: true });
}
if (coarse) $('#hint').textContent = 'tap his nose, or press and hold to lift him';

// ---------- sound ----------
const soundBtn = $('#sound');
function renderSound() {
  const live = soundOn();
  soundBtn.setAttribute('aria-pressed', String(live));
  soundBtn.querySelector('.pill-label').textContent = live ? 'Sound on' : 'Sound off';
}
soundBtn.classList.add('nudge');
soundBtn.addEventListener('click', () => {
  soundBtn.classList.remove('nudge');
  const live = setSound(!soundOn());
  renderSound();
  if (live) {
    sfx.pop();
    if (html.dataset.theme === 'night') startLullaby();
  }
});
addEventListener('bluebeary:grab', () => sfx.grab());
addEventListener('bluebeary:release', () => sfx.whee());
addEventListener('bluebeary:land', (e) => sfx.plop(e.detail.v));
addEventListener('bluebeary:solve', (e) => {
  const { phase } = e.detail;
  if (phase === 'start') sfx.pop();
  else if (phase === 'scribble') sfx.scribble();
  else if (phase === 'solved') { sfx.ding(); setTimeout(() => sfx.sparkle(), 300); }
});

// ---------- bedtime mode ----------
const themeBtn = $('#theme');
function setTheme(night) {
  html.dataset.theme = night ? 'night' : 'day';
  themeBtn.setAttribute('aria-pressed', String(night));
  themeBtn.querySelector('.pill-label').textContent = night ? 'Wake up' : 'Bedtime';
  document.querySelector('meta[name="theme-color"]').content = night ? '#0d1828' : '#e9f0fa';
  bear?.setNight(night);
  store.set('bb-theme', night ? 'night' : 'day');
  if (night) startLullaby(); else stopLullaby();
}
setTheme(html.dataset.theme === 'night');
themeBtn.addEventListener('click', () => setTheme(html.dataset.theme !== 'night'));

// ---------- tricks ----------
const skillBtns = $$('#skills button');
let skillLock = 0; // while the visitor is choosing, stop the automatic demo
let skillHover = false;
let skillAuto = -1;
function showSkill(btn, manual) {
  skillBtns.forEach((b) => b.classList.toggle('active', b === btn));
  if (btn) $('#trickNow').textContent = btn.querySelector('b').textContent;
  bear?.setPose(btn ? btn.dataset.pose : 'rest');
  if (manual) skillLock = performance.now() + 7000;
}
skillBtns.forEach((btn) => {
  btn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') showSkill(btn, true); });
  btn.addEventListener('focus', () => showSkill(btn, true));
  btn.addEventListener('click', () => {
    showSkill(btn, true);
    if (btn.dataset.pose === 'hug') bear?.hug();
    if (btn.dataset.pose === 'factor') runFactor();
  });
});
const skillList = $('#skills');
skillList.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') skillHover = true; });
skillList.addEventListener('pointerleave', () => { skillHover = false; skillLock = performance.now() + 2500; });
const tricksSlot = $('.bear-slot[data-name="tricks"]');
let tricksOn = false;
new IntersectionObserver(([e]) => {
  tricksOn = e.isIntersecting;
  if (!tricksOn) { skillAuto = -1; showSkill(null, false); }
}, { threshold: 0.55 }).observe(tricksSlot);
// ---------- factoring in polynomial time (small numbers only) ----------
const PROBLEMS = [
  { q: '2002', a: '2 × 7 × 11 × 13', note: 'the year he arrived' },
  { q: 'x² + 5x + 6', a: '(x + 2)(x + 3)', note: 'showed his work' },
  { q: '3221', op: 'is', a: 'prime!', note: 'his style number' },
  { q: 'x² − 1', a: '(x − 1)(x + 1)', note: 'difference of squares' },
  { q: '91', a: '7 × 13', note: 'a classic trick question' },
  { q: 'x³ − x', a: 'x(x − 1)(x + 1)', note: 'no calculator' },
  { q: '9', a: '3 × 3', note: 'his height in inches' },
];
let probAt = 0;
function nextProblem() { return PROBLEMS[probAt++ % PROBLEMS.length]; }
(function autoDemo() {
  // left alone, he runs through his repertoire by himself
  let wait = 2600;
  if (!tricksOn || skillHover || performance.now() < skillLock || document.hidden) wait = 700;
  else {
    skillAuto = (skillAuto + 1) % skillBtns.length;
    const btn = skillBtns[skillAuto];
    showSkill(btn, false);
    if (btn.dataset.pose === 'factor' && bear) wait = Math.max(wait, bear.solve(nextProblem()) + 700);
  }
  setTimeout(autoDemo, wait);
})();

const narrow = matchMedia('(max-width: 860px)');
function runFactor() {
  if (!bear) return;
  const go = () => { const ms = bear.solve(nextProblem()); if (ms) skillLock = performance.now() + ms + 2500; };
  // on phones the bear sits above the list of tricks: bring him back into view first, with room for his thought bubble
  const r = tricksSlot.getBoundingClientRect();
  const seenFrac = (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height;
  if (narrow.matches && seenFrac < 0.75) {
    const top = r.top + scrollY - 150;
    if (lenis) lenis.scrollTo(top, { duration: 0.9 });
    else scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    setTimeout(go, reduce ? 50 : 950);
  } else go();
}

// ---------- bath day ----------
const washBtn = $('#washBtn');
const washStatus = $('#washStatus');
let washes = parseInt(store.get('bb-washes', '0'), 10) || 0;
washBtn.addEventListener('click', () => {
  if (!bear) return;
  if (!bear.startWash()) washStatus.textContent = 'Hold on, he is still climbing in.';
});
addEventListener('bluebeary:wash', (e) => {
  const { phase, left } = e.detail;
  if (phase === 'start') {
    washBtn.disabled = true;
    washBtn.textContent = 'Washing…';
    washStatus.textContent = 'Gentle cycle, cool water, lots of bubbles.';
    sfx.click();
    startWashSound();
  } else if (phase === 'tick') {
    if (left > 0) washBtn.textContent = `Washing… 0:0${left}`;
    if (left === 3) washStatus.textContent = 'And back the other way.';
  } else {
    washBtn.disabled = false;
    stopWashSound();
    if (phase === 'end') {
      washes += 1;
      store.set('bb-washes', String(washes));
      washBtn.textContent = 'Wash him again';
      washStatus.textContent = washes === 1
        ? 'Fresh, extra fluffy, and only slightly dizzy.'
        : `Fresh and fluffy. That's wash number ${washes}.`;
      sfx.ding();
      setTimeout(() => sfx.sparkle(), 350);
    } else {
      washBtn.textContent = 'Start a gentle cycle';
      washStatus.textContent = 'He hopped out early. He does that.';
    }
  }
});

// ---------- years of love ----------
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + hex2rgb(a).map((v, i) => Math.round(v + (hex2rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const loveInput = $('#love');
$('#swFresh').style.background = FUR_FRESH;
$('#swLoved').style.background = FUR_LOVED;
function setLove() {
  const years = +loveInput.value;
  const t = years / +loveInput.max;
  const hex = mix(FUR_FRESH, FUR_LOVED, t);
  $('#loveYears').textContent = years;
  $('#swNow').style.background = hex;
  $('#swHex').textContent = hex;
  loveInput.style.setProperty('--p', `${t * 100}%`);
  bear?.setLove(t);
}
loveInput.addEventListener('input', setLove);
setLove();

// ---------- polaroid tilt ----------
const pol = $('#polaroid');
pol.addEventListener('pointermove', (e) => {
  const r = pol.getBoundingClientRect();
  pol.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 14}deg`);
  pol.style.setProperty('--rx', `${-((e.clientY - r.top) / r.height - 0.5) * 12}deg`);
});
pol.addEventListener('pointerleave', () => { pol.style.setProperty('--ry', '0deg'); pol.style.setProperty('--rx', '0deg'); });

// ---------- hugs ----------
let hugs = parseInt(store.get('bb-hugs', '0'), 10) || 0;
const hugCount = $('#hugCount');
const hugMsg = $('#hugMsg');
const milestones = [
  [1, 'First hug. He will remember this one.'],
  [3, 'He has decided you are his person.'],
  [5, 'Five hugs. Stuffing: redistributed.'],
  [10, 'Ten! He is now 4% floppier.'],
  [25, 'Twenty-five. This is what he was made for.'],
  [50, 'Fifty hugs. Certified very good at this.'],
  [100, 'One hundred. He loves you too.'],
];
function renderHugs(bump) {
  hugCount.textContent = hugs.toLocaleString();
  $('#hugWord').textContent = hugs === 1 ? 'hug' : 'hugs';
  if (bump) {
    hugCount.classList.remove('bump');
    void hugCount.offsetWidth;
    hugCount.classList.add('bump');
    const m = milestones.find(([n]) => n === hugs);
    if (m) hugMsg.textContent = m[1];
  } else if (hugs > 0) {
    hugMsg.textContent = 'Welcome back. He saved your spot.';
  }
}
renderHugs(false);
addEventListener('bluebeary:hug', (e) => {
  hugs += 1;
  store.set('bb-hugs', String(hugs));
  renderHugs(true);
  if (e.detail.nose) sfx.boop(); else sfx.squeak();
});
$('#hugBtn').addEventListener('click', () => {
  if (bear) bear.hug();
  else dispatchEvent(new CustomEvent('bluebeary:hug', { detail: {} }));
});

// ---------- certificate ----------
const cert = $('#cert');
const certName = $('#certName');
const certBear = $('#certBear');
const bearImg = new Image();
bearImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(BEAR_SVG);
let portrait = null; // a real 3D portrait of him, taken once he has settled down
const DISPLAY = '"Fraunces Variable", Georgia, serif';
const BODY = '"Nunito Variable", system-ui, sans-serif';

function fitText(g, text, weight, family, max, maxWidth) {
  let size = max;
  do { g.font = `${weight} ${size}px ${family}`; size -= 2; } while (g.measureText(text).width > maxWidth && size > 24);
}
function drawCert() {
  const g = cert.getContext('2d');
  const W = cert.width, H = cert.height;
  g.fillStyle = '#fffaf0';
  g.fillRect(0, 0, W, H);
  // soft corner glows
  for (const [x, y, c] of [[0, 0, 'rgba(171,198,240,.5)'], [W, H, 'rgba(193,226,174,.45)']]) {
    const gr = g.createRadialGradient(x, y, 0, x, y, 620);
    gr.addColorStop(0, c);
    gr.addColorStop(1, 'rgba(255,250,240,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  g.strokeStyle = '#3f6fae';
  g.lineWidth = 6;
  g.strokeRect(44, 44, W - 88, H - 88);
  g.lineWidth = 1.5;
  g.strokeRect(62, 62, W - 124, H - 124);
  // scalloped dots along the frame
  g.fillStyle = '#abc6f0';
  for (let x = 96; x < W - 80; x += 34) { g.beginPath(); g.arc(x, 82, 4, 0, 7); g.arc(x, H - 82, 4, 0, 7); g.fill(); }

  if (portrait) g.drawImage(portrait, W / 2 - 128, 62, 256, 256);
  else if (bearImg.complete && bearImg.naturalWidth) g.drawImage(bearImg, W / 2 - 84, 108, 168, 168);

  g.textAlign = 'center';
  g.fillStyle = '#3f6fae';
  g.font = `800 26px ${BODY}`;
  try { g.letterSpacing = '9px'; } catch (e) {}
  g.fillText('CERTIFICATE OF BEAR GUARDIANSHIP', W / 2, 344);
  try { g.letterSpacing = '0px'; } catch (e) {}

  g.fillStyle = '#4a6272';
  g.font = `500 30px ${BODY}`;
  g.fillText('This certifies that', W / 2, 414);

  const name = certName.value.trim() || 'Your Name Here';
  g.fillStyle = '#1c3140';
  fitText(g, name, 600, DISPLAY, 112, W - 360);
  g.fillText(name, W / 2, 530);
  g.strokeStyle = 'rgba(28,49,64,.25)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(W / 2 - 380, 562); g.lineTo(W / 2 + 380, 562); g.stroke();

  g.fillStyle = '#4a6272';
  g.font = `500 30px ${BODY}`;
  g.fillText('is the official and devoted guardian of', W / 2, 628);

  const bn = (certBear.value.trim() || 'Bluebeary') + ' the Bear';
  g.fillStyle = '#3f6fae';
  fitText(g, bn, 600, DISPLAY, 78, W - 420);
  g.fillText(bn, W / 2, 724);

  g.fillStyle = '#4a6272';
  g.font = `500 27px ${BODY}`;
  g.fillText('and has solemnly promised to provide hugs on demand, gentle wash cycles,', W / 2, 800);
  g.fillText('and a warm spot on the bed, for as long as there are bedtimes.', W / 2, 840);

  // footer: date, seal, signature
  const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  g.font = `600 26px ${BODY}`;
  g.fillStyle = '#1c3140';
  g.fillText(date, 360, 978);
  g.font = `600 44px ${DISPLAY}`;
  g.fillText('B.', W - 360, 972);
  g.beginPath(); g.moveTo(210, 996); g.lineTo(510, 996); g.moveTo(W - 510, 996); g.lineTo(W - 210, 996); g.stroke();
  g.font = `700 18px ${BODY}`;
  g.fillStyle = '#4a6272';
  try { g.letterSpacing = '4px'; } catch (e) {}
  g.fillText('DATE ISSUED', 360, 1030);
  g.fillText('SIGNED, THE BEAR', W - 360, 1030);
  // seal
  g.save();
  g.translate(W / 2, 968);
  g.fillStyle = '#f4b6b0';
  g.beginPath();
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; const r = i % 2 ? 66 : 74; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fill();
  g.strokeStyle = '#fffaf0'; g.lineWidth = 2;
  g.beginPath(); g.arc(0, 0, 54, 0, 7); g.stroke();
  g.fillStyle = '#7c3b3b';
  g.font = `800 15px ${BODY}`;
  g.fillText('CERTIFIED', 0, -14);
  try { g.letterSpacing = '0px'; } catch (e) {}
  g.font = `600 34px ${DISPLAY}`;
  g.fillText('soft', 0, 20);
  g.restore();
}
const certImg = $('#certImg');
const certNote = $('#certNote');
const editCert = () => { cert.hidden = false; certImg.hidden = true; drawCert(); };
bearImg.onload = drawCert;
certName.addEventListener('input', editCert);
certBear.addEventListener('input', editCert);
drawCert();
if (document.fonts?.ready) {
  Promise.all([document.fonts.load(`600 80px ${DISPLAY}`), document.fonts.load(`500 30px ${BODY}`), document.fonts.load(`800 26px ${BODY}`)])
    .then(drawCert).catch(() => {});
  document.fonts.ready.then(drawCert);
}
if (bear) {
  // wait until he is sitting calmly, then take his portrait for the certificate
  const shoot = setInterval(() => {
    if (document.hidden || !bear.isCalm()) return;
    const shot = bear.portrait(512);
    clearInterval(shoot);
    if (!shot) return;
    portrait = shot;
    if (certImg.hidden) drawCert();
  }, 700);
}
$('#certForm').addEventListener('submit', (e) => {
  e.preventDefault();
  drawCert();
  const url = cert.toDataURL('image/png');
  // swap the live canvas for a real image, so "save image" works anywhere a download can't start
  certImg.src = url;
  certImg.hidden = false;
  cert.hidden = true;
  certNote.hidden = false;
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bluebeary-certificate.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (err) { /* the image fallback above still works */ }
});
