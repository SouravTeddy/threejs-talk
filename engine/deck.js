// Deck engine: slide navigation (pattern adapted from web-presenter, MIT, schlunsen)
// plus a scene manager that mounts one live Three.js scene per slide on a shared canvas.
import * as THREE from 'three';
import { SCENES } from './scenes.js';
import { initLive } from './live.js';

const slides = [...document.querySelectorAll('.slide')];
const dotsEl = document.querySelector('.dots');
const counter = document.querySelector('.counter .num');
const notes = document.querySelector('.notes');
const notesBody = notes.querySelector('.body');

// stagger index for entry animations
slides.forEach(s => s.querySelectorAll('.in').forEach((el, i) => el.style.setProperty('--i', i)));

// dots, with a gap at the start of each act
const dots = slides.map((s, i) => {
  const d = document.createElement('button');
  d.className = 'dot' + (s.dataset.actStart && i ? ' act-start' : '');
  d.setAttribute('aria-label', 'Go to slide ' + (i + 1));
  d.onclick = () => go(i);
  dotsEl.appendChild(d);
  return d;
});

// ---------- renderer ----------
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight, false);

const pointer = new THREE.Vector2(0, 0);
const pointerVel = new THREE.Vector2();
let hover = false;
addEventListener('pointermove', e => {
  const x = (e.clientX / innerWidth) * 2 - 1, y = -(e.clientY / innerHeight) * 2 + 1;
  pointerVel.set(x - pointer.x, y - pointer.y);
  pointer.set(x, y); hover = true;
});
document.addEventListener('pointerleave', () => { hover = false; });

let active = null, ctx = null;

function applyFocus(camera, focus) {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  // shift the scene's centre to the right (or left) of the screen, so text and scene share it
  const shift = focus === 'right' ? -0.2 : focus === 'left' ? 0.2 : 0;
  if (shift) camera.setViewOffset(w, h, shift * w, 0, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

function disposeScene(scene) {
  scene.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const m = o.material; if (!m) return;
    (Array.isArray(m) ? m : [m]).forEach(mm => {
      for (const k in mm) { const v = mm[k]; if (v && v.isTexture) v.dispose(); }
      if (mm.uniforms) for (const k in mm.uniforms) { const v = mm.uniforms[k].value; if (v && v.isTexture) v.dispose(); }
      mm.dispose();
    });
  });
}

function mount(slide) {
  if (active) { active.dispose && active.dispose(); disposeScene(ctx.scene); }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 200);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x120f0e, 1);
  scene.background = new THREE.Color(0x120f0e);
  const focus = slide.dataset.focus || (slide.classList.contains('left') ? 'right' : 'center');
  applyFocus(camera, focus);
  ctx = {
    THREE, renderer, scene, camera, pointer, pointerVel, slide, focus,
    opts: slide.dataset, isHover: () => hover,
    $: sel => slide.querySelector(sel), $$: sel => [...slide.querySelectorAll(sel)],
  };
  const make = SCENES[slide.dataset.scene || 'drift'] || SCENES.drift;
  active = make(ctx) || {};
}

// ---------- navigation ----------
let cur = -1, busy = false, locked = false;
const changeListeners = [];
function go(i, dir, force) {
  if (locked && !force) return;
  if (i < 0 || i >= slides.length || i === cur || busy) return;
  dir = dir || (i > cur ? 'next' : 'prev');
  const prev = slides[cur], next = slides[i];
  busy = true;
  if (prev) {
    prev.classList.remove('slide-active');
    if (dir === 'next') prev.classList.add('slide-exit-left');
  }
  next.classList.remove('slide-exit-left');
  next.style.transform = dir === 'next' ? 'translateX(60px)' : 'translateX(-60px)';
  void next.offsetWidth;
  next.style.transform = '';
  next.classList.add('slide-active');
  if (prev) setTimeout(() => prev.classList.remove('slide-exit-left'), 650);
  dots.forEach((d, k) => d.classList.toggle('active', k === i));
  cur = i;
  counter.textContent = (i + 1) + ' / ' + slides.length;
  const sp = next.querySelector('aside.speaker');
  notesBody.innerHTML = sp ? sp.innerHTML : '<i>No notes for this slide.</i>';
  history.replaceState(null, '', '#' + (i + 1));
  mount(next);
  changeListeners.forEach(f => f(i));
  setTimeout(() => { busy = false; }, 120);
}
const nextSlide = () => go(cur + 1, 'next');
const prevSlide = () => go(cur - 1, 'prev');
document.querySelector('.nav-next').onclick = nextSlide;
document.querySelector('.nav-prev').onclick = prevSlide;

addEventListener('keydown', e => {
  const t = e.target;
  if (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'range')) return;
  if (t.tagName === 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
  if (['ArrowRight', 'PageDown', ' ', 'ArrowDown'].includes(e.key)) { e.preventDefault(); nextSlide(); }
  else if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key)) { e.preventDefault(); prevSlide(); }
  else if (e.key === 'Home') go(0); else if (e.key === 'End') go(slides.length - 1);
  else if (e.key === 'n' || e.key === 'N') notes.classList.toggle('show');
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
});

// clicking a slide button shouldn't keep keyboard focus (so Space / arrows still change slides)
document.addEventListener('click', e => { const b = e.target.closest('.slide button'); if (b) b.blur(); });

// swipe
let tx = null;
addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
addEventListener('touchend', e => {
  if (tx === null) return; const dx = e.changedTouches[0].clientX - tx; tx = null;
  if (Math.abs(dx) > 60) (dx < 0 ? nextSlide : prevSlide)();
});

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  if (ctx) { applyFocus(ctx.camera, ctx.focus); active.resize && active.resize(innerWidth, innerHeight); }
});

// ---------- loop ----------
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  const t = clock.elapsedTime;
  if (!active) return;
  active.update && active.update(dt, t);
  if (active.render) active.render(dt); else renderer.render(ctx.scene, ctx.camera);
  pointerVel.multiplyScalar(0.85);
});

addEventListener('hashchange', () => { const n = parseInt(location.hash.slice(1), 10); if (n && n - 1 !== cur) go(Math.max(0, Math.min(slides.length - 1, n - 1))); });
const start = Math.max(0, Math.min(slides.length - 1, (parseInt(location.hash.slice(1), 10) || 1) - 1));
go(start, 'next');

// ---------- live mode ----------
function forceGo(i) { if (busy) { setTimeout(() => forceGo(i), 140); return; } go(i, undefined, true); }
if (!new URLSearchParams(location.search).has('print')) initLive({
  go: i => forceGo(i),
  getCur: () => cur,
  onChange: f => changeListeners.push(f),
  setLocked: v => { locked = v; document.body.classList.toggle('locked', v); },
}).catch(err => console.warn('Live mode unavailable:', err));
