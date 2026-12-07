// Live scenes, one per slide. Each takes ctx and returns { update(dt, t), render?, resize?, dispose? }.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RGBShiftShader } from 'three/addons/shaders/RGBShiftShader.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const CREAM = 0xe9dfd4, ACCENT = 0xe0703f, ACCENT2 = 0xc2552f, DARK = 0x120f0e;

function warmLights(scene, k = 1) {
  scene.add(new THREE.HemisphereLight(0xffe8d6, 0x2a1d18, 1.1 * k));
  const key = new THREE.DirectionalLight(0xfff1e0, 2.2 * k); key.position.set(4, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(ACCENT2, 2.4 * k); rim.position.set(-6, -2, -4); scene.add(rim);
  return { key, rim };
}

// pointer -> point on the z = 0 plane (or any plane)
function pointerOnPlane(ctx, plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)) {
  const ray = new THREE.Raycaster(); ray.setFromCamera(ctx.pointer, ctx.camera);
  const out = new THREE.Vector3(); return ray.ray.intersectPlane(plane, out) ? out : null;
}

function textTexture(draw, w = 1024, h = 576) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const redraw = () => { g.clearRect(0, 0, w, h); draw(g, w, h); tex.needsUpdate = true; };
  redraw(); if (document.fonts) document.fonts.ready.then(redraw);
  return tex;
}
function wrap(g, text, x, y, maxW, lh) {
  const words = text.split(' '); let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh; } else line = test;
  }
  if (line) g.fillText(line, x, y);
  return y;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function fpsMeter() { let ema = 1 / 60; return dt => { ema += (dt - ema) * 0.05; return ema; }; }

// soft glowing points (bokeh, lantern glow)
function glowMaterial(pr) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: pr } },
    vertexShader: `uniform float uTime; uniform float uPR; attribute float aSize; attribute vec3 aColor; attribute float aPhase;
      varying vec3 vC; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPR * (10.0 / -mv.z); vC = aColor; vA = 0.6 + 0.4 * sin(uTime * 0.5 + aPhase); }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main(){ float r = length(gl_PointCoord - 0.5); float a = (smoothstep(0.5, 0.42, r) * 0.28 + smoothstep(0.5, 0.0, r) * 0.22) * vA;
        if (a < 0.003) discard; gl_FragColor = vec4(vC, a); }`,
  });
}

export const SCENES = {

  // ---------------------------------------------------------------- rain on glass, warm lights behind
  rain(ctx) {
    const { scene, camera, renderer } = ctx;
    camera.position.set(0, 0, 10);
    const N = 170, pos = new Float32Array(N * 3), size = new Float32Array(N), col = new Float32Array(N * 3), ph = new Float32Array(N);
    const palette = [new THREE.Color(0xffb46b), new THREE.Color(0xff8a4c), new THREE.Color(0xffd7a0), new THREE.Color(0xc2552f)];
    for (let i = 0; i < N; i++) {
      pos.set([(Math.random() - 0.5) * 30, (Math.random() - 0.5) * 16, -2 - Math.random() * 12], i * 3);
      size[i] = 30 + Math.random() * 90; ph[i] = Math.random() * 6.28;
      palette[i % 4].toArray(col, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3)); g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const bokeh = new THREE.Points(g, glowMaterial(renderer.getPixelRatio())); scene.add(bokeh);

    const R = 1300, streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.012, 0.7),
      new THREE.MeshBasicMaterial({ color: 0xd8dde2, transparent: true, opacity: 0.2, depthWrite: false }), R);
    const rp = [], sp = [], m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.12)), s = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < R; i++) { rp.push(new THREE.Vector3((Math.random() - 0.5) * 26, (Math.random() - 0.5) * 16, -1 - Math.random() * 6)); sp.push(7 + Math.random() * 7); }
    scene.add(streaks);
    return {
      update(dt, t) {
        bokeh.material.uniforms.uTime.value = t;
        for (let i = 0; i < R; i++) {
          const p = rp[i]; p.y -= sp[i] * dt; p.x -= sp[i] * dt * 0.12;
          if (p.y < -8) { p.y = 8; p.x = (Math.random() - 0.5) * 26; }
          m.compose(p, q, s); streaks.setMatrixAt(i, m);
        }
        streaks.instanceMatrix.needsUpdate = true;
        camera.position.x = ctx.pointer.x * 0.4; camera.position.y = ctx.pointer.y * 0.25; camera.lookAt(0, 0, -4);
      },
    };
  },

  // ---------------------------------------------------------------- quiet ambient shapes for text slides
  drift(ctx) {
    const { scene, camera } = ctx;
    camera.position.set(0, 0, 12);
    warmLights(scene, 0.55);
    const items = [];
    for (let i = 0; i < 9; i++) {
      const accent = i === 2 || i === 6;
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35 + Math.random() * 0.9, i % 3 === 0 ? 1 : 0),
        new THREE.MeshStandardMaterial({ color: accent ? ACCENT2 : 0x5a4a42, roughness: 0.5, flatShading: true }));
      mesh.position.set((Math.random() - 0.3) * 12, (Math.random() - 0.5) * 7, -3 - Math.random() * 6);
      scene.add(mesh); items.push({ mesh, y: mesh.position.y, ph: Math.random() * 6.28, sp: 0.1 + Math.random() * 0.2 });
    }
    return {
      update(dt, t) {
        for (const it of items) { it.mesh.rotation.x += it.sp * dt; it.mesh.rotation.y += it.sp * 0.7 * dt; it.mesh.position.y = it.y + Math.sin(t * 0.3 + it.ph) * 0.3; }
        camera.position.x += (ctx.pointer.x * 0.6 - camera.position.x) * 0.02; camera.position.y += (ctx.pointer.y * 0.4 - camera.position.y) * 0.02; camera.lookAt(0, 0, -5);
      },
    };
  },

  // ---------------------------------------------------------------- the basics: one lit cube, the "hello world" of Three.js
  basics(ctx) {
    const { scene, camera } = ctx;
    camera.position.set(0, 1.4, 9); camera.lookAt(0, -0.2, 0);
    warmLights(scene);
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), new THREE.MeshStandardMaterial({ color: ACCENT2, roughness: 0.35 }));
    const wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.72, 1.72, 1.72)), new THREE.LineBasicMaterial({ color: CREAM, transparent: true, opacity: 0.35 }));
    cube.add(wire); cube.rotation.set(0.45, 0.75, 0); scene.add(cube);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.6, 64), new THREE.MeshStandardMaterial({ color: 0x2a221e })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.9; scene.add(floor);
    return { update(dt, t) { cube.rotation.y += dt * 0.5; cube.rotation.x = 0.45 + Math.sin(t * 0.4) * 0.15 + ctx.pointer.y * 0.25; cube.position.y = Math.sin(t * 0.8) * 0.12; } };
  },

  // ---------------------------------------------------------------- the cursor becomes a ray
  ray(ctx) {
    const { scene, camera, opts } = ctx;
    camera.position.set(0, 0, ctx.focus === 'center' ? 17 : 14);
    warmLights(scene);
    const N = 320, mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.1 }), N);
    scene.add(mesh);
    const spreadX = ctx.focus === 'center' ? 13 : 9;
    const home = [], pos = [], vel = [], rot = [], spin = [], base = [];
    const hot = new THREE.Color(0xffc48a), tmpC = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const h = new THREE.Vector3((Math.random() - 0.5) * spreadX, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6);
      home.push(h); pos.push(h.clone()); vel.push(new THREE.Vector3());
      rot.push(new THREE.Euler(Math.random() * 6, Math.random() * 6, 0)); spin.push((Math.random() - 0.5) * 0.6);
      base.push(new THREE.Color(i % 9 === 0 ? ACCENT2 : CREAM)); mesh.setColorAt(i, base[i]);
    }
    const highlight = opts.highlight === '1';
    const ray = new THREE.Raycaster(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), tmp = new THREE.Vector3(), cp = new THREE.Vector3();
    return {
      update(dt, t) {
        ray.setFromCamera(ctx.pointer, camera);
        for (let i = 0; i < N; i++) {
          const p = pos[i], v = vel[i];
          ray.ray.closestPointToPoint(p, cp); tmp.subVectors(p, cp); const d = tmp.length();
          if (ctx.isHover() && d < 1.8) v.addScaledVector(tmp.normalize(), (1.8 - d) * 40 * dt);
          if (highlight) { tmpC.copy(base[i]).lerp(hot, ctx.isHover() ? (1 - THREE.MathUtils.smoothstep(d, 0.5, 2.4)) : 0); mesh.setColorAt(i, tmpC); }
          tmp.subVectors(home[i], p); v.addScaledVector(tmp, 6 * dt); v.multiplyScalar(Math.exp(-3.2 * dt));
          p.addScaledVector(v, dt);
          rot[i].x += spin[i] * dt; rot[i].y += spin[i] * 0.7 * dt;
          q.setFromEuler(rot[i]); m.compose(p, q, s); mesh.setMatrixAt(i, m);
        }
        mesh.instanceMatrix.needsUpdate = true; if (highlight) mesh.instanceColor.needsUpdate = true;
        camera.position.x = Math.sin(t * 0.1) * 0.6; camera.lookAt(0, 0, 0);
      },
    };
  },

  // ---------------------------------------------------------------- keyframe vs spring
  spring(ctx) {
    const { scene, camera, $ } = ctx;
    camera.position.set(0, 0, 12);
    warmLights(scene, 0.9);
    const ball = c => new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 32), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 }));
    const kf = ball(0xb9ada3), sp = ball(ACCENT2);
    kf.position.y = 1.4; sp.position.y = -1.4; scene.add(kf, sp);
    const lm = new THREE.LineBasicMaterial({ color: 0x4a3b34 });
    for (const y of [1.4, -1.4]) scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-7, y, 0), new THREE.Vector3(7, y, 0)]), lm));
    const fr = $('[data-freq]'), dm = $('[data-damp]'), fv = $('[data-freqval]'), dv = $('[data-dampval]');
    const upd = () => { if (fv) fv.textContent = (+fr.value).toFixed(1) + ' Hz'; if (dv) dv.textContent = (+dm.value).toFixed(2); };
    if (fr) { fr.oninput = dm.oninput = upd; upd(); }
    let kfFrom = 0, kfTo = 0, kfT = 1, last = 0, v = 0;
    return {
      update(dt) {
        const hit = pointerOnPlane(ctx); const target = THREE.MathUtils.clamp(hit ? hit.x : 0, -6.5, 6.5);
        if (Math.abs(target - last) > 0.25) { kfFrom = kf.position.x; kfTo = target; kfT = 0; last = target; }
        kfT = Math.min(1, kfT + dt / 0.5);
        const e = kfT < 0.5 ? 2 * kfT * kfT : 1 - Math.pow(-2 * kfT + 2, 2) / 2;
        kf.position.x = kfFrom + (kfTo - kfFrom) * e;
        const w = 2 * Math.PI * (fr ? +fr.value : 1), z = dm ? +dm.value : 0.6;
        const steps = 4, h = dt / steps;
        for (let i = 0; i < steps; i++) { const a = -w * w * (sp.position.x - target) - 2 * z * w * v; v += a * h; sp.position.x += v * h; }
        sp.scale.set(1 + Math.min(Math.abs(v) * 0.03, 0.35), 1 - Math.min(Math.abs(v) * 0.015, 0.2), 1);
      },
    };
  },

  // ---------------------------------------------------------------- instanced grass the cursor parts
  grass(ctx) {
    const { scene, camera, $, $$, renderer } = ctx;
    camera.position.set(0, 4.4, 8.6); camera.lookAt(0, -0.4, -1.2);
    scene.background = new THREE.Color(0x1c1612);
    scene.fog = new THREE.Fog(0x1c1612, 8, 16);
    const MAX = 300000, AREA_X = 18, AREA_Z = 12;
    const blade = new THREE.PlaneGeometry(0.055, 1, 1, 4); blade.translate(0, 0.5, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = blade.index; geo.attributes.position = blade.attributes.position; geo.attributes.uv = blade.attributes.uv;
    const off = new Float32Array(MAX * 3), rnd = new Float32Array(MAX);
    for (let i = 0; i < MAX; i++) { off[i * 3] = (Math.random() - 0.5) * AREA_X; off[i * 3 + 2] = (Math.random() - 0.5) * AREA_Z; rnd[i] = Math.random(); }
    geo.setAttribute('offset', new THREE.InstancedBufferAttribute(off, 3));
    geo.setAttribute('rnd', new THREE.InstancedBufferAttribute(rnd, 1));
    let count = +(ctx.opts.count || 80000); geo.instanceCount = count;
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uPointer: { value: new THREE.Vector3(99, 0, 99) }, uPush: { value: 0 } }]),
      vertexShader: `#include <fog_pars_vertex>
        attribute vec3 offset; attribute float rnd; uniform float uTime; uniform vec3 uPointer; uniform float uPush; varying float vH; varying float vR;
        void main(){
          vec3 p = position; float h = uv.y; vH = h; vR = rnd;
          p.x *= (1.0 - h * 0.9); float height = 0.45 + rnd * 0.65; p.y *= height;
          float a = rnd * 6.2831; p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
          vec3 w = offset + p; float bend = h * h;
          w.x += sin(uTime * 1.5 + offset.x * 0.55 + offset.z * 0.35) * 0.11 * bend;
          vec2 d = offset.xz - uPointer.xz; float dist = length(d);
          float push = smoothstep(1.5, 0.0, dist) * uPush;
          w.xz += normalize(d + 0.0001) * push * bend * 0.85; w.y -= push * bend * 0.3 * height;
          vec4 mvPosition = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <fog_pars_fragment>
        varying float vH; varying float vR;
        void main(){
          vec3 base = vec3(0.025, 0.04, 0.015); vec3 tip = mix(vec3(0.30, 0.42, 0.13), vec3(0.66, 0.44, 0.18), vR * 0.45);
          gl_FragColor = vec4(mix(base, tip, vH), 1.0);
          #include <fog_fragment>
        }`,
    });
    const grass = new THREE.Mesh(geo, mat); grass.frustumCulled = false; scene.add(grass);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshBasicMaterial({ color: 0x14110b })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
    const ground_plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const fpsEl = $('[data-fps]'), cntEl = $('[data-countlabel]'), callsEl = $('[data-calls]');
    const setCount = n => { count = n; geo.instanceCount = n; if (cntEl) cntEl.textContent = n.toLocaleString(); $$('[data-count]').forEach(b => b.classList.toggle('on', +b.dataset.count === n)); };
    $$('[data-count]').forEach(b => { b.onclick = () => setCount(+b.dataset.count); });
    setCount(count);
    const fps = fpsMeter(); const target = new THREE.Vector3(99, 0, 99); let tick = 0;
    return {
      update(dt, t) {
        mat.uniforms.uTime.value = t;
        const hit = pointerOnPlane(ctx, ground_plane);
        if (hit && ctx.isHover()) target.copy(hit);
        mat.uniforms.uPointer.value.lerp(target, 1 - Math.exp(-10 * dt));
        mat.uniforms.uPush.value += ((ctx.isHover() ? 1 : 0) - mat.uniforms.uPush.value) * (1 - Math.exp(-4 * dt));
        const f = fps(dt);
        if (++tick % 15 === 0) { if (fpsEl) fpsEl.textContent = Math.round(1 / f) + ' fps'; if (callsEl) callsEl.textContent = renderer.info.render.calls; }
      },
    };
  },

  // ---------------------------------------------------------------- a fragment shader you can paint with
  shader(ctx) {
    const { scene, camera, $ } = ctx;
    camera.position.set(0, 0, 5);
    const full = ctx.focus === 'center';
    const hgt = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 5;
    const w = full ? hgt * camera.aspect * 1.02 : hgt * 0.92, h = full ? hgt * 1.02 : hgt * 0.92;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMouse: { value: new THREE.Vector2(0.5, 0.5) }, uSpeed: { value: 1 }, uWaves: { value: 6 }, uAspect: { value: w / h } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uTime; uniform vec2 uMouse; uniform float uSpeed; uniform float uWaves; uniform float uAspect; varying vec2 vUv;
        void main(){
          vec2 p = vUv;
          float wave = sin(p.x * uWaves + uTime * uSpeed) * cos(p.y * uWaves - uTime * uSpeed * 0.7);
          vec2 d = (p - uMouse) * vec2(uAspect, 1.0);
          float glow = 0.05 / length(d);
          vec3 col = mix(vec3(0.07, 0.05, 0.05), vec3(0.76, 0.33, 0.18), wave * 0.5 + 0.5);
          col += vec3(1.0, 0.8, 0.6) * glow;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); scene.add(plane);
    const sp = $('[data-speed]'), wv = $('[data-waves]'), spv = $('[data-speedval]'), wvv = $('[data-wavesval]');
    const upd = () => { if (sp) { mat.uniforms.uSpeed.value = +sp.value; spv.textContent = (+sp.value).toFixed(1); } if (wv) { mat.uniforms.uWaves.value = +wv.value; wvv.textContent = (+wv.value).toFixed(0); } };
    if (sp) { sp.oninput = wv.oninput = upd; upd(); }
    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(0.5, 0.5);
    return {
      update(dt, t) {
        mat.uniforms.uTime.value = t;
        ray.setFromCamera(ctx.pointer, camera); const hit = ray.intersectObject(plane)[0];
        if (hit) mouse.copy(hit.uv);
        mat.uniforms.uMouse.value.lerp(mouse, 1 - Math.exp(-8 * dt));
      },
    };
  },

  // ---------------------------------------------------------------- paint with light: trails that linger, drift and fade
  paint(ctx) {
    const { scene, camera, renderer } = ctx;
    camera.position.set(0, 0, 5);
    const hgt = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 5;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(hgt * camera.aspect * 1.02, hgt * 1.02));
    scene.add(plane);
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    const size = () => [Math.max(2, Math.floor(innerWidth / 2)), Math.max(2, Math.floor(innerHeight / 2))];
    let [W, H] = size();
    let rtA = new THREE.WebGLRenderTarget(W, H, opts), rtB = new THREE.WebGLRenderTarget(W, H, opts);
    const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), simScene = new THREE.Scene();
    const simMat = new THREE.ShaderMaterial({
      uniforms: { uPrev: { value: null }, uMouse: { value: new THREE.Vector2(-1, -1) }, uPrevMouse: { value: new THREE.Vector2(-1, -1) }, uStrength: { value: 0 }, uAspect: { value: innerWidth / innerHeight }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform sampler2D uPrev; uniform vec2 uMouse; uniform vec2 uPrevMouse; uniform float uStrength; uniform float uAspect; uniform float uTime; varying vec2 vUv;
        void main(){
          vec2 uv = vUv;
          // the old paint drifts upward and swirls a little, like warm air
          vec2 drift = vec2(sin(uv.y * 9.0 + uTime * 0.7) * 0.0012, -0.0011);
          vec3 c = texture2D(uPrev, uv + drift).rgb * 0.988;
          // new paint along the stroke from last frame's mouse to this frame's
          vec2 a = vec2(uAspect, 1.0); vec2 pa = (uv - uPrevMouse) * a, ba = (uMouse - uPrevMouse) * a;
          float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
          float d = length(pa - ba * h);
          float brush = smoothstep(0.06, 0.0, d) * uStrength;
          vec3 warm = mix(vec3(1.0, 0.42, 0.16), vec3(1.0, 0.82, 0.55), 0.5 + 0.5 * sin(uTime * 0.6 + uv.x * 3.0));
          c += warm * brush * 0.45;
          gl_FragColor = vec4(min(c, vec3(4.0)), 1.0);
        }`,
    });
    simScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), simMat));
    plane.material = new THREE.ShaderMaterial({
      uniforms: { uPaint: { value: rtA.texture }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D uPaint; uniform float uTime; varying vec2 vUv;
        void main(){
          vec3 p = texture2D(uPaint, vUv).rgb;
          vec3 bg = vec3(0.07, 0.055, 0.05) + 0.015 * sin(vUv.y * 6.0 + uTime * 0.3);
          vec3 col = bg + (1.0 - exp(-p * 1.6));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(-1, -1), prev = new THREE.Vector2(-1, -1);
    let has = false;
    return {
      update(dt, t) {
        ray.setFromCamera(ctx.pointer, camera); const hit = ray.intersectObject(plane)[0];
        if (hit && ctx.isHover()) { if (!has) { prev.copy(hit.uv); has = true; } else prev.copy(mouse); mouse.copy(hit.uv); }
        const speed = mouse.distanceTo(prev) / Math.max(dt, 1e-3);
        simMat.uniforms.uStrength.value = has ? Math.min(1, 0.03 + speed * 0.7) : 0;
        simMat.uniforms.uMouse.value.copy(mouse); simMat.uniforms.uPrevMouse.value.copy(prev);
        simMat.uniforms.uTime.value = t; simMat.uniforms.uPrev.value = rtA.texture;
        renderer.setRenderTarget(rtB); renderer.render(simScene, simCam); renderer.setRenderTarget(null);
        [rtA, rtB] = [rtB, rtA];
        plane.material.uniforms.uPaint.value = rtA.texture; plane.material.uniforms.uTime.value = t;
        if (!has) prev.copy(mouse); else prev.copy(mouse);
      },
      resize(w, h) { [W, H] = size(); rtA.setSize(W, H); rtB.setSize(W, H); simMat.uniforms.uAspect.value = w / h; },
      dispose() { rtA.dispose(); rtB.dispose(); simMat.dispose(); },
    };
  },

  // ---------------------------------------------------------------- motion design vs real time: a video plays, a scene listens
  react(ctx) {
    const { scene, camera } = ctx;
    camera.position.set(0, 0.4, 12); camera.lookAt(0, 0, 0);
    warmLights(scene, 0.9);
    const ball = c => new THREE.Mesh(new THREE.SphereGeometry(0.6, 48, 32), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 }));
    const A = ball(0xb9ada3), B = ball(ACCENT2); scene.add(A, B);
    const floorMat = new THREE.LineBasicMaterial({ color: 0x4a3b34 });
    for (const x of [-3.6, 3.6]) scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x - 2.6, -1.6, 0), new THREE.Vector3(x + 2.6, -1.6, 0)]), floorMat));
    let bx = 0, bv = 0, by = 0, byv = 0;
    return {
      update(dt, t) {
        const bounce = y => -1 + Math.abs(Math.sin(t * Math.PI / 1.1)) * 2.4;
        A.position.set(-3.6, bounce(), 0);
        const sq = 1 - Math.max(0, 0.3 - Math.abs(Math.sin(t * Math.PI / 1.1))) * 0.9;
        A.scale.set(1 / Math.sqrt(sq), sq, 1);
        // B: same bounce, but it listens to the cursor
        const hit = pointerOnPlane(ctx);
        let tx = 0, ty = 0;
        if (hit && ctx.isHover()) {
          const dx = 3.6 + bx - hit.x, dy = B.position.y - hit.y, d = Math.hypot(dx, dy);
          if (d < 2.4) { tx = Math.sign(dx || 1) * (2.4 - d) * 1.2; ty = (2.4 - d) * 0.6; }
        }
        const k = 60, c = 9;
        bv += (-k * (bx - tx) - c * bv) * dt; bx += bv * dt;
        byv += (-k * (by - ty) - c * byv) * dt; by += byv * dt;
        B.position.set(3.6 + THREE.MathUtils.clamp(bx, -2.2, 2.2), bounce() + by, 0);
        B.scale.set(1 / Math.sqrt(sq), sq, 1);
      },
    };
  },

  // ---------------------------------------------------------------- they choose the camera
  orbit(ctx) {
    const { scene, camera, renderer } = ctx;
    camera.position.set(4, 2.6, 7);
    warmLights(scene);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2, 0.4, 64), new THREE.MeshStandardMaterial({ color: 0x2c2420, roughness: 0.8 }));
    ped.position.y = -1.2; scene.add(ped);
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.8, 0.28, 220, 32), new THREE.MeshStandardMaterial({ color: ACCENT2, roughness: 0.25, metalness: 0.2 }));
    knot.position.y = 0.3; scene.add(knot);
    const moons = [];
    for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 16), new THREE.MeshStandardMaterial({ color: CREAM })); scene.add(m); moons.push(m); }
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.enableZoom = false; controls.enablePan = false; controls.target.set(0, 0, 0); controls.minPolarAngle = 0.35; controls.maxPolarAngle = Math.PI * 0.52;
    return {
      update(dt, t) {
        knot.rotation.y += dt * 0.3;
        moons.forEach((m, i) => { const a = t * 0.6 + i * 1.256; m.position.set(Math.cos(a) * 2.4, 0.3 + Math.sin(a * 2) * 0.4, Math.sin(a) * 2.4); });
        controls.update();
      },
      dispose() { controls.dispose(); },
    };
  },

  // ---------------------------------------------------------------- frame budget: every object costs, every frame
  budget(ctx) {
    const { scene, camera, renderer, $ } = ctx;
    camera.position.set(0, 0, 13);
    warmLights(scene);
    const geo = new THREE.BoxGeometry(0.22, 0.22, 0.22), mat = new THREE.MeshStandardMaterial({ color: CREAM, roughness: 0.4 });
    const group = new THREE.Group(); scene.add(group);
    let n = 200, instanced = false;
    const build = () => {
      group.children.slice().forEach(c => { group.remove(c); if (c.isInstancedMesh) c.dispose(); });
      const pts = []; for (let i = 0; i < n; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(1.5 + Math.random() * 3.2); pts.push(v); }
      if (instanced) {
        const im = new THREE.InstancedMesh(geo, mat, n); const m = new THREE.Matrix4();
        pts.forEach((p, i) => { m.makeRotationFromEuler(new THREE.Euler(p.x, p.y, 0)); m.setPosition(p); im.setMatrixAt(i, m); });
        group.add(im);
      } else pts.forEach(p => { const me = new THREE.Mesh(geo, mat); me.position.copy(p); me.rotation.set(p.x, p.y, 0); group.add(me); });
      const o = $('[data-objects]'); if (o) o.textContent = n.toLocaleString();
      const ib = $('[data-instanced]'); if (ib) ib.classList.toggle('on', instanced);
    };
    const add = $('[data-add]'), reset = $('[data-reset]'), inst = $('[data-instanced]');
    if (add) add.onclick = () => { n = Math.min(n * 2, 40000); build(); };
    if (reset) reset.onclick = () => { n = 200; build(); };
    if (inst) inst.onclick = () => { instanced = !instanced; build(); };
    build();
    const msEl = $('[data-ms]'), bar = $('[data-bar]'), callsEl = $('[data-calls]');
    let ema = 16.7, tick = 0;
    return {
      update(dt, t) {
        group.rotation.y += dt * 0.25; group.rotation.x = Math.sin(t * 0.2) * 0.2;
        ema += (dt * 1000 - ema) * 0.08;
        if (++tick % 6 === 0) {
          if (msEl) msEl.textContent = ema.toFixed(1) + ' ms · ' + Math.round(1000 / ema) + ' fps';
          if (bar) { bar.style.width = Math.min(100, (ema / 33.3) * 100) + '%'; bar.style.background = ema > 18 ? '#e0703f' : '#e9dfd4'; }
          if (callsEl) callsEl.textContent = renderer.info.render.calls.toLocaleString();
        }
      },
      dispose() { geo.dispose(); mat.dispose(); },
    };
  },

  // ---------------------------------------------------------------- a loop repeats, a simulation never does
  noloop(ctx) {
    const { scene, camera, $ } = ctx;
    camera.position.set(0, 0, 12);
    warmLights(scene, 0.9);
    const mk = c => new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 16), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 }));
    const A = mk(CREAM), B = mk(ACCENT); scene.add(A, B);
    const L = 420;
    const trail = color => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L * 3), 3)); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55 })); scene.add(l); return l; };
    const ta = trail(0xb9ada3), tb = trail(ACCENT);
    const push = (line, p, first) => { const a = line.geometry.attributes.position.array; if (first) for (let i = 0; i < L; i++) p.toArray(a, i * 3); else { a.copyWithin(0, 3); p.toArray(a, (L - 1) * 3); } line.geometry.attributes.position.needsUpdate = true; };
    const loopsEl = $('[data-loops]'); let first = true, lastLoop = -1;
    const P = 4;
    return {
      update(dt, t) {
        const w = 2 * Math.PI / P;
        A.position.set(-3.6 + Math.sin(w * t) * 1.9, Math.sin(2 * w * t) * 1.5, 0);
        // incommensurate frequencies: never exactly repeats
        const x = Math.sin(t * 0.83) * 1.2 + Math.sin(t * Math.SQRT2 * 0.9 + 1.3) * 0.7;
        const y = Math.cos(t * 0.61 + 0.4) * 1.0 + Math.sin(t * Math.PI * 0.37) * 0.6;
        B.position.set(3.6 + x, y, 0);
        push(ta, A.position, first); push(tb, B.position, first); first = false;
        const loop = Math.floor(t / P) + 1;
        if (loopsEl && loop !== lastLoop) { loopsEl.textContent = 'loop #' + loop; lastLoop = loop; }
      },
    };
  },

  // ---------------------------------------------------------------- one canvas, not a page: layers pull apart
  layers(ctx) {
    const { scene, camera } = ctx;
    camera.position.set(0, 0, 11);
    const W = 5.4, H = 3.04;
    const bg = textTexture((g, w, h) => {
      g.fillStyle = '#efe7dc'; rr(g, 0, 0, w, h, 26); g.fill();
      g.fillStyle = '#c2552f'; g.font = '600 30px Inter'; g.fillText('PAGE  ·  plain background', 40, h - 40);
    });
    const gl = textTexture((g, w, h) => {
      const gr = g.createRadialGradient(w * 0.6, h * 0.55, 20, w * 0.6, h * 0.55, w * 0.6);
      gr.addColorStop(0, '#5b2a17'); gr.addColorStop(1, '#130e0c'); g.fillStyle = gr; rr(g, 0, 0, w, h, 26); g.fill();
      for (let i = 0; i < 26; i++) { g.fillStyle = i % 5 ? 'rgba(233,223,212,.75)' : '#e0703f'; const x = 420 + Math.random() * 560, y = 70 + Math.random() * 440, s = 14 + Math.random() * 34; g.save(); g.translate(x, y); g.rotate(Math.random() * 3); g.fillRect(-s / 2, -s / 2, s, s); g.restore(); }
      g.fillStyle = '#e0703f'; g.font = '600 30px Inter'; g.textAlign = 'right'; g.fillText('WEBGL CANVAS  ·  the 3D scene', w - 40, h - 40); g.textAlign = 'left';
    });
    const html = textTexture((g, w, h) => {
      g.strokeStyle = 'rgba(243,235,227,.5)'; g.lineWidth = 3; g.setLineDash([12, 10]); rr(g, 4, 4, w - 8, h - 8, 26); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#e0703f'; g.font = '600 30px Inter'; g.fillText('HTML  ·  text, buttons, links', 40, 60);
      g.fillStyle = '#f3ebe3'; g.font = '84px "Instrument Serif"'; g.fillText('We make', 60, 230); g.fillText('things move.', 60, 320);
      g.font = '28px Inter'; g.fillStyle = 'rgba(243,235,227,.75)'; g.fillText('A studio portfolio, say.', 64, 380);
      g.fillStyle = '#f3ebe3'; rr(g, 60, 430, 230, 70, 35); g.fill(); g.fillStyle = '#120f0e'; g.font = '600 28px Inter'; g.fillText('See work', 112, 475);
    });
    const mk = (tex, transparent) => new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, transparent, side: THREE.DoubleSide }));
    const group = new THREE.Group(); const layers = [mk(bg, true), mk(gl, true), mk(html, true)];
    layers.forEach(l => group.add(l)); scene.add(group);
    let ry = 0, rx = 0;
    return {
      update(dt, t) {
        const cyc = (Math.sin(t * 0.55 + 1.2) + 1) / 2; const sep = THREE.MathUtils.smoothstep(cyc, 0.15, 0.85);
        layers.forEach((l, i) => { l.position.z = (i - 1) * 1.5 * sep; });
        const ty = -0.15 - sep * 0.6 + ctx.pointer.x * 0.25, tx = 0.05 + sep * 0.22 - ctx.pointer.y * 0.12;
        ry += (ty - ry) * 0.05; rx += (tx - rx) * 0.05; group.rotation.set(rx, ry, 0);
      },
    };
  },

  // ---------------------------------------------------------------- one triangle -> 50,000 points
  points(ctx) {
    const { scene, camera, renderer, $ } = ctx;
    camera.position.set(0, 0, 9);
    const N = 50000, tri = new Float32Array(N * 3), gal = new Float32Array(N * 3), col = new Float32Array(N * 3);
    const A = [-2.4, -1.7], B = [2.4, -1.7], C = [0, 2.3], c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      let r1 = Math.random(), r2 = Math.random(); const s = Math.sqrt(r1);
      const a = 1 - s, b = s * (1 - r2), cc = s * r2;
      tri.set([a * A[0] + b * B[0] + cc * C[0], a * A[1] + b * B[1] + cc * C[1], 0], i * 3);
      const rad = Math.pow(Math.random(), 0.7) * 3.6, arm = (i % 3) * (Math.PI * 2 / 3), ang = rad * 1.4 + arm + (Math.random() - 0.5) * 0.5;
      gal.set([Math.cos(ang) * rad, (Math.random() - 0.5) * 0.35 * (1 - rad / 4), Math.sin(ang) * rad], i * 3);
      c.set(CREAM).lerp(new THREE.Color(ACCENT), Math.min(1, rad / 3.6) * 0.9 * (0.6 + Math.random() * 0.4)); c.toArray(col, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(tri, 3)); g.setAttribute('aGal', new THREE.BufferAttribute(gal, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uMix: { value: 0 }, uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() } },
      vertexShader: `attribute vec3 aGal; attribute vec3 aColor; uniform float uMix; uniform float uTime; uniform float uPR; varying vec3 vC;
        void main(){ vec3 g = aGal; float a = uTime * 0.12; g.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * g.xz;
          mat3 tilt = mat3(1.0,0.0,0.0, 0.0,cos(0.9),sin(0.9), 0.0,-sin(0.9),cos(0.9)); g = tilt * g;
          vec3 p = mix(position, g, smoothstep(0.0, 1.0, uMix)); vC = mix(vec3(0.91,0.87,0.83), aColor, uMix);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = (1.6 + uMix * 0.8) * uPR; }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 0.55); }`,
    });
    scene.add(new THREE.Points(g, mat));
    const btn = $('[data-morph]'), label = $('[data-label]'); let target = 0;
    if (btn) btn.onclick = () => { target = target ? 0 : 1; btn.textContent = target ? 'Back to one triangle' : 'Now draw 50,000 points'; if (label) label.textContent = target ? '50,000 points, moving, every frame' : 'One triangle'; };
    return { update(dt, t) { mat.uniforms.uTime.value = t; mat.uniforms.uMix.value += (target - mat.uniforms.uMix.value) * (1 - Math.exp(-2.2 * dt)); } };
  },

  // ---------------------------------------------------------------- every scene is four things
  anatomy(ctx) {
    const { scene, camera, $$ } = ctx;
    camera.position.set(0, 1.2, 8); camera.lookAt(0, 0, 0);
    const hemi = new THREE.HemisphereLight(0xffe8d6, 0x2a1d18, 1.1); scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff1e0, 2.6); key.position.set(4, 6, 6); scene.add(key);
    const mat = new THREE.MeshStandardMaterial({ color: ACCENT2, roughness: 0.3, metalness: 0.15 });
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(1, 0.32, 200, 32), mat); scene.add(knot);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 64), new THREE.MeshStandardMaterial({ color: 0x2a221e })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.6; scene.add(floor);
    const st = { light: true, object: true, camera: false, wire: false };
    const sync = () => {
      hemi.intensity = st.light ? 1.1 : 0; key.intensity = st.light ? 2.6 : 0;
      knot.visible = st.object; mat.wireframe = st.wire;
      $$('[data-toggle]').forEach(b => b.classList.toggle('on', !!st[b.dataset.toggle]));
    };
    $$('[data-toggle]').forEach(b => { b.onclick = () => { st[b.dataset.toggle] = !st[b.dataset.toggle]; sync(); }; });
    sync(); let ang = 0;
    return {
      update(dt) {
        knot.rotation.y += dt * 0.35;
        if (st.camera) { ang += dt * 0.6; camera.position.set(Math.sin(ang) * 8, 1.2 + Math.sin(ang * 0.7) * 1.5, Math.cos(ang) * 8); camera.lookAt(0, 0, 0); }
      },
    };
  },

  // ---------------------------------------------------------------- the render loop: drawings per second
  loop(ctx) {
    const { scene, camera, $ } = ctx;
    camera.position.set(0, 0, 8);
    warmLights(scene);
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), new THREE.MeshStandardMaterial({ color: ACCENT2, roughness: 0.35 }));
    scene.add(cube);
    const r = $('[data-rate]'), rv = $('[data-rateval]'), drawn = $('[data-drawn]');
    let acc = 0, count = 0, tt = 0;
    const upd = () => { if (rv) rv.textContent = r.value + ' / sec'; }; if (r) { r.oninput = upd; upd(); }
    return {
      update(dt) {
        const rate = r ? +r.value : 60; acc += dt;
        if (acc >= 1 / rate) { const step = 1 / rate; acc = Math.min(acc - step, step); tt += step; count++;
          cube.rotation.set(tt * 0.6, tt * 0.9, 0); cube.position.x = Math.sin(tt * 1.4) * 1.6;
          if (drawn && count % 3 === 0) drawn.textContent = count.toLocaleString(); }
      },
    };
  },

  // ---------------------------------------------------------------- fake physics: spheres that bump, no engine
  fakephys(ctx) {
    const { scene, camera } = ctx;
    camera.position.set(0, 0, 13);
    warmLights(scene);
    const N = 44, balls = [];
    for (let i = 0; i < N; i++) {
      const r = 0.3 + Math.random() * 0.35;
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), new THREE.MeshStandardMaterial({ color: i % 7 === 0 ? ACCENT2 : CREAM, roughness: 0.35 }));
      m.position.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 5, 0); scene.add(m);
      balls.push({ m, r, v: new THREE.Vector3() });
    }
    const d = new THREE.Vector3();
    return {
      update(dt) {
        const hit = ctx.isHover() ? pointerOnPlane(ctx) : null;
        for (const b of balls) {
          b.v.addScaledVector(b.m.position, -2.2 * dt);                       // pull to the centre
          if (hit) { d.subVectors(b.m.position, hit); d.z = 0; const l = d.length(); if (l < 1.6) b.v.addScaledVector(d.normalize(), (1.6 - l) * 30 * dt); }
          b.v.multiplyScalar(Math.exp(-1.6 * dt));                            // bleed speed
        }
        for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {          // bump pairs apart
          const a = balls[i], b = balls[j]; d.subVectors(b.m.position, a.m.position); const l = d.length(), min = a.r + b.r;
          if (l < min && l > 1e-4) { d.multiplyScalar((min - l) / l * 0.5); a.m.position.sub(d); b.m.position.add(d); const rv = d.normalize().dot(new THREE.Vector3().subVectors(b.v, a.v)); if (rv < 0) { a.v.addScaledVector(d, rv * 0.9); b.v.addScaledVector(d, -rv * 0.9); } }
        }
        for (const b of balls) { b.m.position.addScaledVector(b.v, dt); b.m.position.z = 0; }
      },
    };
  },

  // ---------------------------------------------------------------- post-processing: the colour grade pass
  post(ctx) {
    const { scene, camera, renderer, $$, pointerVel } = ctx;
    camera.position.set(0, 0, 10);
    renderer.toneMapping = THREE.NoToneMapping;
    scene.add(new THREE.AmbientLight(0xffffff, 0.15));
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(1.2 + i * 0.7, 0.05 + i * 0.02, 16, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(i === 1 ? 0xffd2a8 : 0xff8a4c).multiplyScalar(2.4) }));
      r.rotation.set(Math.random() * 3, Math.random() * 3, 0); scene.add(r); rings.push(r);
    }
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0dd).multiplyScalar(3) })); scene.add(core);
    for (let i = 0; i < 120; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc48a).multiplyScalar(2) })); s.position.randomDirection().multiplyScalar(3.5 + Math.random() * 3); scene.add(s); }
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 1.15, 0.55, 0.2); composer.addPass(bloom);
    const rgb = new ShaderPass(RGBShiftShader); composer.addPass(rgb);
    composer.addPass(new OutputPass());
    const st = { bloom: false, rgb: false };
    const sync = () => { bloom.enabled = st.bloom; rgb.enabled = st.rgb; $$('[data-toggle]').forEach(b => b.classList.toggle('on', !!st[b.dataset.toggle])); };
    $$('[data-toggle]').forEach(b => { b.onclick = () => { st[b.dataset.toggle] = !st[b.dataset.toggle]; sync(); }; });
    sync(); let amt = 0;
    return {
      update(dt, t) {
        rings.forEach((r, i) => { r.rotation.x += dt * (0.2 + i * 0.1); r.rotation.y += dt * (0.15 - i * 0.05); });
        amt += (Math.min(0.02, pointerVel.length() * 0.25 + 0.0015) - amt) * 0.2; rgb.uniforms.amount.value = amt;
        camera.position.x = ctx.pointer.x * 0.6; camera.position.y = ctx.pointer.y * 0.4; camera.lookAt(0, 0, 0);
      },
      render(dt) { composer.render(dt); },
      resize(w, h) { composer.setSize(w, h); },
      dispose() { composer.dispose(); },
    };
  },

  // ---------------------------------------------------------------- the live AI build: lanterns over dark water
  lanterns(ctx) {
    const { scene, camera, renderer } = ctx;
    camera.position.set(0, 0.2, 9); camera.lookAt(0, 1, 0);
    renderer.toneMapping = THREE.NoToneMapping;
    const N = 90, WATER = -1.3;
    const box = new THREE.BoxGeometry(0.2, 0.26, 0.2);
    const lamp = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
    const refl = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false }), N);
    scene.add(lamp, refl);
    const L = [], gpos = new Float32Array(N * 2 * 3), gsize = new Float32Array(N * 2), gcol = new Float32Array(N * 2 * 3), gph = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const l = { p: new THREE.Vector3((Math.random() - 0.5) * 16, WATER + 0.3 + Math.random() * 7, -1 - Math.random() * 10), sp: 0.18 + Math.random() * 0.25, ph: Math.random() * 6.28, rot: Math.random() * 6 };
      L.push(l);
      const c = new THREE.Color().setHSL(0.045 + Math.random() * 0.035, 0.92, 0.52 + Math.random() * 0.1);
      lamp.setColorAt(i, c); refl.setColorAt(i, c);
      c.toArray(gcol, i * 3); c.clone().multiplyScalar(0.5).toArray(gcol, (N + i) * 3);
      gsize[i] = 70; gsize[N + i] = 50; gph[i] = gph[N + i] = l.ph;
    }
    const gg = new THREE.BufferGeometry(); const gattr = new THREE.BufferAttribute(gpos, 3);
    gg.setAttribute('position', gattr); gg.setAttribute('aSize', new THREE.BufferAttribute(gsize, 1)); gg.setAttribute('aColor', new THREE.BufferAttribute(gcol, 3)); gg.setAttribute('aPhase', new THREE.BufferAttribute(gph, 1));
    const glow = new THREE.Points(gg, glowMaterial(renderer.getPixelRatio())); glow.frustumCulled = false; scene.add(glow);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshBasicMaterial({ color: 0x0c0a0a, transparent: true, opacity: 0.55, depthWrite: false }));
    water.rotation.x = -Math.PI / 2; water.position.y = WATER; water.renderOrder = 2; scene.add(water);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), rp = new THREE.Vector3();
    return {
      update(dt, t) {
        glow.material.uniforms.uTime.value = t;
        L.forEach((l, i) => {
          l.p.y += l.sp * dt; l.p.x += Math.sin(t * 0.4 + l.ph) * 0.06 * dt;
          if (l.p.y > 7) { l.p.y = WATER + 0.25; l.p.x = (Math.random() - 0.5) * 16; }
          e.set(0, l.rot + t * 0.2, Math.sin(t + l.ph) * 0.08); q.setFromEuler(e);
          m.compose(l.p, q, one); lamp.setMatrixAt(i, m);
          rp.set(l.p.x + Math.sin(t * 2.2 + l.p.y * 3) * 0.04, 2 * WATER - l.p.y, l.p.z); m.compose(rp, q, one); refl.setMatrixAt(i, m);
          l.p.toArray(gpos, i * 3); rp.toArray(gpos, (N + i) * 3);
        });
        lamp.instanceMatrix.needsUpdate = true; refl.instanceMatrix.needsUpdate = true; gattr.needsUpdate = true;
        camera.position.x += (ctx.pointer.x * 0.8 - camera.position.x) * 0.02; camera.lookAt(0, 1, 0);
      },
    };
  },

  // ---------------------------------------------------------------- what you can build: ideas you push with the ray
  ideas(ctx) {
    const { scene, camera } = ctx;
    camera.position.set(0, 0, 11.5);
    const IDEAS = [
      ['3D presentations', 'Like this one. Slides people can touch.'],
      ['Product configurators', 'Spin the chair, swap the fabric, see it change.'],
      ['Data you can walk through', 'A globe of live activity instead of a bar chart.'],
      ['Calm shared spaces', 'Rooms where people just sit together, like The Quiet Room.'],
      ['Living brand marks', 'A logo that breathes and reacts to the cursor or to sound.'],
      ['Moments inside apps', 'A 3D hello on first launch. A reward that has weight.'],
      ['Music visuals', 'Sound drives the shader. Every song paints itself.'],
      ['Scroll stories', 'Editorial pieces where the camera moves as you read.'],
      ['Tiny games & portfolios', 'Drive through someone’s work, like Bruno Simon.'],
      ['Try it in your room', 'WebXR: put the product on your real table, from a browser.'],
      ['Stages & installations', 'Projection walls, event screens, live visuals.'],
      ['Motion prototypes', 'Feel the spring before you hand it to engineers.'],
    ];
    const cards = [];
    IDEAS.forEach(([title, line], i) => {
      const tex = textTexture((g, w, h) => {
        g.fillStyle = 'rgba(36,29,26,0.94)'; rr(g, 0, 0, w, h, 34); g.fill();
        g.strokeStyle = 'rgba(243,235,227,0.18)'; g.lineWidth = 3; rr(g, 2, 2, w - 4, h - 4, 34); g.stroke();
        g.fillStyle = '#e0703f'; g.font = '600 30px Inter'; g.fillText(String(i + 1).padStart(2, '0'), 56, 86);
        g.fillStyle = '#f3ebe3'; g.font = '96px "Instrument Serif"'; const ty = wrap(g, title, 56, 200, w - 110, 96);
        g.fillStyle = 'rgba(243,235,227,0.78)'; g.font = '40px Inter'; wrap(g, line, 56, ty + 88, w - 110, 52);
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.69), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      const col = i % 4, row = Math.floor(i / 4);
      const home = new THREE.Vector3((col - 1.5) * 3.15 + (Math.random() - 0.5) * 0.2, (1 - row) * 2.05 - 0.45 + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 1.6);
      mesh.position.copy(home); scene.add(mesh);
      cards.push({ mesh, home, v: new THREE.Vector3(), ph: Math.random() * 6.28 });
    });
    const ray = new THREE.Raycaster(), cp = new THREE.Vector3(), d = new THREE.Vector3();
    return {
      update(dt, t) {
        ray.setFromCamera(ctx.pointer, camera);
        for (const c of cards) {
          const p = c.mesh.position;
          if (ctx.isHover()) { ray.ray.closestPointToPoint(p, cp); d.subVectors(p, cp); const l = d.length(); if (l < 1.5) c.v.addScaledVector(d.normalize(), (1.5 - l) * 22 * dt); }
          d.subVectors(c.home, p); d.y += Math.sin(t * 0.5 + c.ph) * 0.12; c.v.addScaledVector(d, 7 * dt); c.v.multiplyScalar(Math.exp(-3.5 * dt));
          p.addScaledVector(c.v, dt);
          c.mesh.rotation.y = c.v.x * 0.08 + ctx.pointer.x * 0.08; c.mesh.rotation.x = -c.v.y * 0.08 - ctx.pointer.y * 0.05;
        }
      },
    };
  },
};
