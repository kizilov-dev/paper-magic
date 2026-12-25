import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import film from './film.json';

gsap.registerPlugin(ScrollTrigger);

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PORTRAIT = matchMedia('(max-aspect-ratio: 1/1)').matches;
const SET = PORTRAIT && !new URLSearchParams(location.search).has('hq') ? 'm' : 'd';   // m: 900 px, every 2nd frame; d: 1920 px, every frame; ?hq forces d on phones too
const STEP = SET === 'm' ? 2 : 1;
const DPR = Math.min(devicePixelRatio || 1, 2);

/** The film: one image sequence of 15 scenes; scene bounds live in film.json. */
type Clip = { id: string; start: number; end: number };
const CLIPS = film.clips as Clip[];
const COUNT = Math.ceil(film.frames / STEP);
const VH_PER_SECOND = 62;                                  // scroll length: % of viewport height per second of film
const HOLD = 70;                                           // the final frame (three books) holds for another 70% of the viewport
const FILM_VH = Math.round((film.frames / film.fps) * VH_PER_SECOND);
const TOTAL = FILM_VH + HOLD;
const FILM_SHARE = FILM_VH / TOTAL;
/** Book by scene: page colour and menu item (act I = c01–c07, II = c08–c11, III = c12–c15). */
const bookOf = (clipIndex: number): string => (clipIndex < 7 ? '1' : clipIndex < 11 ? '2' : '3');
const BOOK_LEAD = 4;
const clipAt = (frame: number): number => Math.max(0, CLIPS.findIndex((c) => frame <= c.end));
const frameOfClip = (id: string, t: number): number => { const c = CLIPS.find((x) => x.id === id)!; return c.start + (c.end - c.start) * t; };

// ---------- smooth scroll ----------
let lenis: Lenis | null = null;
if (!REDUCED) {
  lenis = new Lenis({ lerp: 0.085 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

// ---------- frames: a load window around the current frame + in-order background loading ----------
const frames: HTMLImageElement[] = new Array(COUNT);
function load(i: number): void {
  if (i < 0 || i >= COUNT || frames[i]) return;
  const img = new Image();
  img.decoding = 'async';
  img.src = `/media/film/${SET}/${String(i).padStart(4, '0')}.avif`;
  img.onload = () => requestDraw();
  frames[i] = img;
}
function nearest(i: number): HTMLImageElement | null {
  for (let d = 0; d < COUNT; d++) {
    for (const k of [i - d, i + d]) {
      const img = frames[k];
      if (img && img.complete && img.naturalWidth) return img;
    }
  }
  return null;
}
let cursor = 0;                    // background loading: at most 6 requests per animation frame
function backgroundLoad(): void {
  let n = 0;
  while (cursor < COUNT && n < 6) { if (!frames[cursor]) { load(cursor); n++; } cursor++; }
  if (cursor < COUNT) requestAnimationFrame(backgroundLoad);
}
for (let i = 0; i < 24; i++) load(i);
addEventListener('load', () => setTimeout(backgroundLoad, 400));

// ---------- drawing ----------
const stage = document.querySelector<HTMLElement>('#stage')!;
const canvas = stage.querySelector<HTMLCanvasElement>('canvas')!;
const ctx = canvas.getContext('2d')!;
let progress = 0;
let pending = false;
function requestDraw(): void { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; draw(); }); } }

function draw(): void {
  const w = Math.round(canvas.clientWidth * DPR); const h = Math.round(canvas.clientHeight * DPR);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const i = Math.round(progress * (COUNT - 1));
  for (let k = i - 6; k <= i + 30; k++) load(k);           // window ahead in the scroll direction
  const img = nearest(i);
  if (!img) return;                                         // no frame yet: keep the previous one
  const iw = img.naturalWidth; const ih = img.naturalHeight;
  let scale: number; let x: number; let y: number;
  if (PORTRAIT) { // phone: frame at 1.7× width, on top; its bottom edge fades into the page
    scale = (w / iw) * 1.7; x = (w - iw * scale) / 2; y = h * 0.06;
  } else {
    scale = Math.max(w / iw, h / ih); x = (w - iw * scale) / 2; y = (h - ih * scale) / 2;
  }
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, x, y, iw * scale, ih * scale);
  if (PORTRAIT) {
    const bottom = y + ih * scale; const top = bottom - ih * scale * 0.3;
    const tint = getComputedStyle(document.body).backgroundColor;
    const grad = ctx.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, tint.replace('rgb(', 'rgba(').replace(')', ', 0)'));
    grad.addColorStop(1, tint);
    ctx.fillStyle = grad; ctx.fillRect(0, top, w, bottom - top + 2);
    ctx.fillStyle = tint; ctx.fillRect(0, bottom, w, h - bottom);
  }
}

// ---------- copy, page colour, menu ----------
const navLinks = [...document.querySelectorAll<HTMLAnchorElement>('[data-nav]')];
function setBook(b: string): void {
  if (document.body.dataset.book === b) return;
  document.body.dataset.book = b;
  navLinks.forEach((l) => l.setAttribute('aria-current', String(l.dataset.nav === b)));
}
setBook('1');

const clamp01 = (v: number): number => Math.min(Math.max(v, 0), 1);
const heroCopy = stage.querySelector<HTMLElement>('.hero-copy')!;
const hint = stage.querySelector<HTMLElement>('.scroll-hint')!;
// book copy: from scene data-from to scene data-to (as a share of the whole film)
const copies = [...stage.querySelectorAll<HTMLElement>('.book-copy')].map((el) => ({
  el, a: frameOfClip(el.dataset.from!, 0.2) / (film.frames - 1), b: frameOfClip(el.dataset.to!, 0.85) / (film.frames - 1),
}));
const heroEnd = frameOfClip('c02', 0.5) / (film.frames - 1);
const outro = stage.querySelector<HTMLElement>('.outro')!;
const outroAt = FILM_SHARE * 0.985;                         // as a share of the whole pinned stage
let rawProgress = 0;
function updateCopies(): void {
  for (const { el, a, b } of copies) {
    const fade = 0.012;
    const k = clamp01((progress - a) / fade) * clamp01((b - progress) / fade);
    el.style.opacity = String(k);
    el.style.transform = `translateY(${(1 - k) * 30}px)`;
    el.style.filter = k > 0 && k < 1 ? `blur(${(1 - k) * 8}px)` : '';
    el.style.visibility = k > 0 ? 'visible' : 'hidden';
  }
  const k = 1 - clamp01((progress - heroEnd * 0.5) / (heroEnd * 0.5));
  heroCopy.style.opacity = String(k);
  heroCopy.style.transform = `translateY(${(1 - k) * -60}px)`;
  heroCopy.style.filter = k > 0 && k < 1 ? `blur(${(1 - k) * 6}px)` : '';
  hint.style.opacity = String(Math.max(0, 1 - progress / (heroEnd * 0.2)));
  const o = clamp01((rawProgress - outroAt) / 0.03);           // outro: over the three books, during the hold
  outro.style.opacity = String(o);
  outro.style.transform = `translateY(${(1 - o) * 24}px)`;
  outro.style.visibility = o > 0 ? 'visible' : 'hidden';
}

if (REDUCED) {
  [...copies.map((c) => c.el), outro].forEach((el) => { el.style.opacity = '1'; el.style.visibility = 'visible'; });
  stage.classList.add('static');
  requestDraw();
} else {
  const st = ScrollTrigger.create({
    trigger: stage, start: 'top top', end: `+=${TOTAL}%`, pin: true, scrub: true,
    onUpdate: (self) => {
      rawProgress = self.progress;
      progress = Math.min(1, self.progress / FILM_SHARE);
      setBook(bookOf(clipAt(progress * (film.frames - 1) + BOOK_LEAD)));   // menu and colour switch while the next book is still lying closed
      updateCopies(); requestDraw();
    },
  });
  // menu: jump to the frame where the book still lies closed on the desk, at the end of the previous scene
  // (4 frames early: before the crossfade; in the scene's first frame the cover is already lifting)
  const target = (clip: string): number => {
    const c = CLIPS.find((x) => x.id === clip)!;
    const f = Math.max(0, c.start - BOOK_LEAD);
    return st.start + (st.end - st.start) * FILM_SHARE * (f / (film.frames - 1));
  };
  const links: Record<string, string> = { '#s02': 'c01', '#s04': 'c08', '#s05': 'c12' };
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const href = a.getAttribute('href')!;
    e.preventDefault();
    const y = links[href] ? target(links[href]) : href === '#stage' ? 0 : (document.querySelector<HTMLElement>(href)?.offsetTop ?? 0);
    lenis!.scrollTo(y, { duration: 2.4 });
  }));
  updateCopies();
}
addEventListener('resize', requestDraw);
ScrollTrigger.addEventListener('refresh', requestDraw);   // a pin refresh resizes the canvas and clears it

// ---------- one orchestrated entrance on load: the title resolves out of a blur ----------
const title = document.querySelector<HTMLElement>('.hero-title')!;
title.setAttribute('aria-label', title.textContent!.replace(/\s+/g, ' ').trim());
title.querySelectorAll<HTMLElement>('.line').forEach((line) => {
  line.innerHTML = line.textContent!.split(' ')
    .map((w) => `<span class="word" aria-hidden="true">${[...w].map((ch) => `<span class="char">${ch}</span>`).join('')}</span>`).join(' ');
});
if (!REDUCED) {
  gsap.from('.hero-title .char', { opacity: 0, yPercent: 60, filter: 'blur(14px)', duration: 1.3, ease: 'expo.out', stagger: 0.028, delay: 0.25 });
  gsap.from('.hero-lede, .scroll-hint > *', { opacity: 0, y: 18, duration: 1, ease: 'power3.out', delay: 1.1, stagger: 0.15 });
}

// ---------- cursor: gold sparks trail the pointer (mouse only) ----------
if (!REDUCED && matchMedia('(pointer: fine)').matches) {
  const c = document.querySelector<HTMLCanvasElement>('.sparks')!;
  const sctx = c.getContext('2d')!;
  type P = { x: number; y: number; vx: number; vy: number; life: number; r: number };
  const ps: P[] = [];
  let mx = -99; let my = -99; let lx = -99; let ly = -99;
  addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; });
  const resize = (): void => { c.width = innerWidth * DPR; c.height = innerHeight * DPR; };
  resize(); addEventListener('resize', resize);
  gsap.ticker.add(() => {
    const n = Math.min(Math.floor(Math.hypot(mx - lx, my - ly) / 9), 4);
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(n, 1);
      ps.push({ x: lx + (mx - lx) * t, y: ly + (my - ly) * t, vx: (Math.random() - 0.5) * 0.6, vy: Math.random() * 0.5 + 0.15, life: 1, r: Math.random() * 1.4 + 0.5 });
    }
    lx = mx; ly = my;
    sctx.clearRect(0, 0, c.width, c.height);
    sctx.fillStyle = '#e3bd78';
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= 0.022; p.x += p.vx; p.y += p.vy;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      sctx.globalAlpha = p.life * 0.9;
      sctx.beginPath(); sctx.arc(p.x * DPR, p.y * DPR, p.r * DPR * (0.6 + p.life * 0.6), 0, Math.PI * 2); sctx.fill();
    }
    sctx.globalAlpha = 1;
    sctx.beginPath(); sctx.arc(mx * DPR, my * DPR, 3 * DPR, 0, Math.PI * 2); sctx.fill();
  });
}

(window as unknown as { __site: unknown }).__site = { frames, ScrollTrigger, lenis, film, FILM_SHARE };
