// Live icebreaker poll: "Do you know Three.js?"
// Two pools of cube "water" (the cube-field ripple idea from iondrimba/rain-drops, MIT). Each vote falls as a
// drop whose splash follows how a real drop enters water, as described in azabrod1/AStonesThrow: a cavity,
// a crown of droplets, a central jet, then rings. The water level is the live score. Code written fresh.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function initPoll({ isPresenter, room, me, sign, verify, broadcast }) {
  // ---------------- state ----------------
  let open = false, pollId = null, lastSeq = 0;
  const tally = { yes: 0, no: 0 };
  const counted = new Map();          // presenter only: voter -> side
  const votedKey = id => 'deck-poll-voted-' + room + '-' + id;

  // ---------------- DOM: floating glass card ----------------
  const floater = el('div', 'pl-floater'); floater.setAttribute('aria-label', 'Live poll');
  const card = el('div', 'pl-card'); floater.appendChild(card);
  const head = el('div', 'pl-head'); const live = el('span', 'pl-live'); live.append(el('i'), document.createTextNode('Live poll'));
  const count = el('span', 'pl-count', '0 votes'); const min = el('button', 'pl-min', '–'); min.type = 'button'; min.setAttribute('aria-label', 'Minimise poll');
  head.append(live, count, min);
  const q = el('h2', 'pl-q', 'Do you know Three.js?');
  const stage = el('div', 'pl-stage'); const canvas = el('canvas'); stage.appendChild(canvas);
  const mkTag = (label) => { const t = el('div', 'pl-tag'); t.append(el('div', 'pl-n', '0'), el('div', 'pl-l', label), el('div', 'pl-p', '–')); stage.appendChild(t); return t; };
  const tags = { yes: mkTag('Yes'), no: mkTag('Not yet') };
  const bar = el('div', 'pl-bar'); const by = el('div', 'pl-by'), bn = el('div', 'pl-bn'); bar.append(by, bn);
  const btns = el('div', 'pl-btns');
  const vYes = el('button', 'pl-vote pl-yes', 'Yes, I know it'), vNo = el('button', 'pl-vote pl-no', 'Not yet');
  vYes.type = vNo.type = 'button'; vYes.dataset.v = 'yes'; vNo.dataset.v = 'no';
  const note = el('div', 'pl-note', 'Tap one. Your vote falls in as a drop.');
  if (isPresenter) {
    const reset = el('button', 'pl-ctl', 'Reset'), closeB = el('button', 'pl-ctl pl-close', 'Close poll'); reset.type = closeB.type = 'button';
    reset.onclick = () => startPoll(); closeB.onclick = () => stopPoll();
    btns.append(reset, closeB); note.textContent = 'Everyone sees this card. Votes splash in live.';
  } else btns.append(vYes, vNo);
  card.append(head, q, stage, bar, btns, note);
  document.body.appendChild(floater);
  min.onclick = () => { floater.classList.toggle('mini'); min.textContent = floater.classList.contains('mini') ? '+' : '–'; };

  // presenter: a "Start the poll" button on the first slide
  let startBtn = null;
  if (isPresenter) {
    const first = document.querySelector('.slide .content');
    startBtn = el('button', 'pl-start', 'Start the poll'); startBtn.type = 'button';
    startBtn.onclick = () => (open ? stopPoll() : startPoll());
    if (first) first.appendChild(startBtn);
  }

  // ---------------- 3D: two pools ----------------
  let three = null;
  function build() {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.82;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0f0c0b);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.7;
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100); const CAM = new THREE.Vector3(0, 6.6, 8.9);
    const resize = () => { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    new ResizeObserver(resize).observe(stage); resize();
    scene.add(new THREE.HemisphereLight(0xffe8d6, 0x1a1210, 0.6));
    const key = new THREE.DirectionalLight(0xfff1e0, 2.6); key.position.set(-4, 9, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 5, bottom: -5, near: 1, far: 30 }); key.shadow.bias = -0.0004; scene.add(key);
    const rim = new THREE.DirectionalLight(0xe0703f, 1.6); rim.position.set(6, 3, -6); scene.add(rim);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.62; floor.receiveShadow = true; scene.add(floor);

    const CELL = 0.165, GRID = 21, R = (GRID / 2) * CELL;
    const makePool = (name, x, color) => {
      const cells = [];
      for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) { const px = (i - (GRID - 1) / 2) * CELL, pz = (j - (GRID - 1) / 2) * CELL, r = Math.hypot(px, pz); if (r <= R) cells.push({ px, pz }); }
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL * 0.9, 1, CELL * 0.9), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.15 }), cells.length);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.position.x = x; scene.add(mesh);
      return { name, x, cells, mesh, base: new THREE.Color(color), level: 0.08, ripples: [] };
    };
    const P = { yes: makePool('yes', -2.15, 0xb8461c), no: makePool('no', 2.15, 0xcfc6bc) };
    const waterMat = new THREE.MeshPhysicalMaterial({ color: 0xeaf4ff, roughness: 0.03, metalness: 0.1, transmission: 0.55, thickness: 0.3, ior: 1.33, clearcoat: 1, emissive: new THREE.Color(0x30404c), envMapIntensity: 1.6 });
    const dropGeo = new THREE.SphereGeometry(1, 32, 20);
    three = { renderer, scene, camera, CAM, P, R, waterMat, dropGeo, drops: [], bits: [], shown: { yes: 0, no: 0 }, pop: { yes: 0, no: 0 }, t: 0, tx: 0, ty: 0, rx: 0, ry: 0 };

    // finger in the water
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(); let lastTrail = 0;
    stage.addEventListener('pointermove', e => {
      const r = stage.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
      for (const pool of Object.values(P)) { if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -pool.level), hit)) continue;
        const lx = hit.x - pool.x, lz = hit.z; if (Math.hypot(lx, lz) > R) continue; const now = performance.now(); if (now - lastTrail > 90) { lastTrail = now; addRipple(pool, lx, lz, 0.35, 'ring'); } }
    });
    addEventListener('pointermove', e => { const r = floater.getBoundingClientRect(); three.tx = ((e.clientY - (r.top + r.height / 2)) / innerHeight) * -14; three.ty = ((e.clientX - (r.left + r.width / 2)) / innerWidth) * 18;
      floater.style.setProperty('--gx', ((e.clientX - r.left) / r.width * 100) + '%'); floater.style.setProperty('--gy', ((e.clientY - r.top) / r.height * 100) + '%'); });
  }
  const addRipple = (pool, x, z, a, kind) => { pool.ripples.push({ x, z, t: 0, a, kind }); if (pool.ripples.length > 40) pool.ripples.shift(); };
  function heightAt(pool, c) {
    let h = pool.level;
    for (const rp of pool.ripples) {
      const d = Math.hypot(c.px - rp.x, c.pz - rp.z), tt = rp.t;
      if (rp.kind === 'splash') {
        h -= 0.7 * rp.a * Math.exp(-d * d * 9) * Math.max(0, Math.sin(Math.min(tt / 0.28, 1) * Math.PI));
        h += 0.55 * rp.a * Math.exp(-d * d * 14) * Math.max(0, Math.sin(Math.min(Math.max(tt - 0.22, 0) / 0.5, 1) * Math.PI));
      }
      const front = 2.6 * tt;
      if (d < front + 0.25) h += rp.a * 0.3 * Math.exp(-tt * 1.15) * Math.sin(11 * (d - front)) * Math.exp(-Math.max(0, front - d) * 0.9) / (1 + 2.2 * d);
    }
    return h;
  }
  function dropInto(side, mine) {
    if (!three) return;
    const pool = three.P[side], lx = (Math.random() - 0.5) * 1.0, lz = (Math.random() - 0.5) * 1.0, r = mine ? 0.26 : 0.18;
    const m = new THREE.Mesh(three.dropGeo, three.waterMat); m.castShadow = true; m.scale.setScalar(r);
    m.position.set(pool.x + lx, 5.5 + Math.random() * 1.5, lz); three.scene.add(m);
    three.drops.push({ pool, lx, lz, m, r, vy: -2 - Math.random() * 2, mine });
    if (three.drops.length > 40) { const d = three.drops.shift(); three.scene.remove(d.m); }
  }
  function spawnBit(pool, pos, vel, r, jet) {
    const m = new THREE.Mesh(three.dropGeo, three.waterMat); m.scale.setScalar(r); m.position.copy(pos); m.castShadow = true; three.scene.add(m);
    three.bits.push({ pool, m, vel, r, jet });
    if (three.bits.length > 260) { const b = three.bits.shift(); three.scene.remove(b.m); }
  }
  function splash(pool, lx, lz, mine) {
    const s = mine ? 1.35 : 1; addRipple(pool, lx, lz, s, 'splash');
    const n = mine ? 18 : 12;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.random() * 0.2, out = (1.1 + Math.random() * 0.5) * s, up = (3 + Math.random() * 1.2) * s;
      spawnBit(pool, new THREE.Vector3(pool.x + lx + Math.cos(a) * 0.14, pool.level, lz + Math.sin(a) * 0.14), new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out), 0.07 + Math.random() * 0.05); }
    setTimeout(() => three && spawnBit(pool, new THREE.Vector3(pool.x + lx, pool.level + 0.05, lz), new THREE.Vector3(0, 4.6 * s, 0), mine ? 0.11 : 0.085, true), 230);
    three.pop[pool.name] = 1;
  }

  const GLINT = { yes: new THREE.Color(0xffd2a8), no: new THREE.Color(0xffffff) }, DEEP = new THREE.Color(0x120c0a);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), C = new THREE.Color(), pv = new THREE.Vector3();
  let lastT = performance.now();
  function frame() {
    if (!open || !three) return;
    requestAnimationFrame(frame);
    const now = performance.now(), dt = Math.min((now - lastT) / 1000, 1 / 30); lastT = now; const T = three; T.t += dt;
    T.rx += (T.tx - T.rx) * 0.06; T.ry += (T.ty - T.ry) * 0.06;
    floater.style.setProperty('--rx', T.rx.toFixed(2) + 'deg'); floater.style.setProperty('--ry', T.ry.toFixed(2) + 'deg'); floater.style.setProperty('--bob', (Math.sin(T.t * 1.1) * 6).toFixed(1) + 'px');
    if (floater.classList.contains('mini')) return;
    const total = tally.yes + tally.no;
    for (const n of ['yes', 'no']) {
      const pool = T.P[n], target = Math.min(1.15, 0.08 + tally[n] * 0.035);
      pool.level += (target - pool.level) * 0.05;
      for (const rp of pool.ripples) rp.t += dt;
      pool.ripples = pool.ripples.filter(rp => rp.t < 4);
      pool.cells.forEach((c, i) => {
        const h = heightAt(pool, c) + Math.sin(T.t * 1.3 + c.px * 2.1 + c.pz * 1.7) * 0.012, height = h + 0.6;
        V.set(c.px, -0.6 + height / 2, c.pz); SC.set(1, Math.max(0.02, height), 1); M.compose(V, Q, SC); pool.mesh.setMatrixAt(i, M);
        const crest = THREE.MathUtils.clamp((h - pool.level) * 4.5, -1, 1);
        C.copy(pool.base).lerp(crest > 0 ? GLINT[n] : DEEP, Math.abs(crest) * (crest > 0 ? 0.85 : 0.6)); pool.mesh.setColorAt(i, C);
      });
      pool.mesh.instanceMatrix.needsUpdate = true; pool.mesh.instanceColor.needsUpdate = true;
      T.shown[n] += (tally[n] - T.shown[n]) * 0.2; T.pop[n] = Math.max(0, T.pop[n] - dt * 3);
      pv.set(pool.x, -0.6, T.R + 0.55).project(T.camera); const tg = tags[n];
      tg.style.left = ((pv.x + 1) / 2 * stage.clientWidth) + 'px'; tg.style.top = ((1 - pv.y) / 2 * stage.clientHeight) + 'px';
      tg.children[0].textContent = Math.round(T.shown[n]); tg.children[0].style.transform = `scale(${1 + T.pop[n] * 0.35})`;
      tg.children[2].textContent = total ? Math.round(tally[n] / total * 100) + '%' : '–';
    }
    for (let i = T.drops.length - 1; i >= 0; i--) {
      const d = T.drops[i]; d.vy -= 14 * dt; d.m.position.y += d.vy * dt;
      const st = Math.min(1.8, 1 + Math.abs(d.vy) * 0.06); d.m.scale.set(d.r / Math.sqrt(st), d.r * st, d.r / Math.sqrt(st));
      if (d.m.position.y <= d.pool.level + d.r * 0.5) { splash(d.pool, d.lx, d.lz, d.mine); T.scene.remove(d.m); T.drops.splice(i, 1); }
    }
    for (let i = T.bits.length - 1; i >= 0; i--) {
      const b = T.bits[i]; b.vel.y -= 13 * dt; b.m.position.addScaledVector(b.vel, dt);
      if (b.jet) { const st = THREE.MathUtils.clamp(1 + b.vel.y * 0.35, 0.8, 3.2); b.m.scale.set(b.r / Math.sqrt(st), b.r * st, b.r / Math.sqrt(st)); }
      if (b.vel.y < 0 && b.m.position.y <= b.pool.level) { const lx = b.m.position.x - b.pool.x, lz = b.m.position.z;
        if (Math.hypot(lx, lz) < T.R) addRipple(b.pool, lx, lz, b.jet ? 0.55 : 0.18, 'ring'); T.scene.remove(b.m); T.bits.splice(i, 1); }
    }
    T.camera.position.set(T.CAM.x + Math.sin(T.t * 0.2) * 0.8 + T.ry * 0.05, T.CAM.y + T.rx * 0.05, T.CAM.z); T.camera.lookAt(0, -0.25, 0);
    T.renderer.render(T.scene, T.camera);
  }

  // ---------------- UI sync ----------------
  function render() {
    const total = tally.yes + tally.no;
    count.textContent = total + (total === 1 ? ' vote' : ' votes');
    by.style.width = (total ? tally.yes / total * 100 : 50) + '%'; bn.style.width = (total ? tally.no / total * 100 : 50) + '%';
    if (startBtn) startBtn.textContent = open ? 'Close the poll' : 'Start the poll';
  }
  function setVotedUI(side) {
    vYes.disabled = vNo.disabled = !!side;
    if (side) note.textContent = side === 'yes' ? 'Nice. That big drop was you.' : 'Perfect. By the end of this talk you will.';
    else note.textContent = 'Tap one. Your vote falls in as a drop.';
  }
  function show(v) {
    if (v && !open) { open = true; floater.classList.add('show'); if (!three) build(); lastT = performance.now(); requestAnimationFrame(frame); }
    else if (!v && open) { open = false; floater.classList.remove('show'); }
    render();
  }

  // ---------------- voting ----------------
  [vYes, vNo].forEach(b => b.onclick = () => {
    if (!open || !pollId || localStorage.getItem(votedKey(pollId))) return;
    const side = b.dataset.v; localStorage.setItem(votedKey(pollId), side); setVotedUI(side);
    dropInto(side, true);
    broadcast('vote', { id: pollId, side, voter: me });
  });

  // ---------------- presenter: own the poll and the count ----------------
  let tallyTimer = null;
  async function announce() {
    if (!isPresenter) return;
    broadcast('poll', await sign({ room, seq: Date.now(), open, id: pollId, yes: tally.yes, no: tally.no }));
  }
  function startPoll() {
    pollId = Math.random().toString(36).slice(2, 10); counted.clear(); tally.yes = tally.no = 0;
    if (three) for (const p of Object.values(three.P)) p.ripples = [];
    show(true); announce();
  }
  function stopPoll() { show(false); announce(); }
  if (isPresenter) setInterval(() => { if (open) announce(); }, 3000);

  return {
    // signed poll state from the presenter
    async onPoll(payload) {
      if (isPresenter) return;
      const s = await verify(payload); if (!s || s.room !== room || s.seq < lastSeq) return;
      lastSeq = s.seq;
      if (s.id !== pollId) { pollId = s.id; setVotedUI(pollId && localStorage.getItem(votedKey(pollId))); }
      tally.yes = Math.max(0, s.yes | 0); tally.no = Math.max(0, s.no | 0);
      show(!!s.open);
    },
    // a vote from someone: everyone animates it; only the presenter counts it
    onVote(p) {
      if (!p || p.id !== pollId || (p.side !== 'yes' && p.side !== 'no') || !open) return;
      if (isPresenter) {
        const voter = String(p.voter || '').slice(0, 20); if (!voter || counted.has(voter)) return;
        counted.set(voter, p.side); tally[p.side]++; render();
        clearTimeout(tallyTimer); tallyTimer = setTimeout(announce, 250);
      }
      dropInto(p.side, false);
    },
    onHello() { if (isPresenter && pollId) announce(); },
    presenterLeft() { if (!isPresenter) show(false); },
  };
}
