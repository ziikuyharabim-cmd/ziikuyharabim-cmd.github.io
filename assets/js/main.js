import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ── helpers ── */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const sstep = (a, b, v) => ease(clamp((v - a) / (b - a)));
const outCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mq = matchMedia('(max-width: 820px)');
let mobile = mq.matches;

/* ── story steps ── */
// 0 icon · 1 icon opens into the app · 2 main · 3 ringing · 4 ring length · 5 snoozes · 6 sound · 7 Friday · 8 download
const STEPS = 9, STEP_VH = 0.85;
const SCREEN_OF = ['main', 'main', 'main', 'ring', 'edit1', 'edit1', 'edit2', 'friday', 'main'];
const SPOT_OF = { 4: [60, 1190, 960, 440], 5: [60, 1690, 960, 660], 6: [60, 1310, 960, 520] }; // px in 1080×2424 screenshots
// [x, y] in viewport units (-1..1), h = phone height as a share of viewport height, then rotations
const POSE_D = [
  [0, 0.04, 0.7, 0, 0, 0], [0, -0.02, 0.72, 0, 0, 0],
  [-0.3, -0.03, 0.74, 0.02, 0.3, 0], [-0.3, -0.03, 0.74, 0, -0.24, 0], [-0.3, -0.03, 0.74, 0.02, 0.22, 0],
  [-0.3, -0.03, 0.74, 0.03, 0.1, 0], [-0.3, -0.03, 0.74, 0, -0.2, 0], [-0.3, -0.03, 0.74, 0.03, 0.24, 0], [-0.28, -0.03, 0.72, 0, -0.14, 0],
];
const POSE_M = [
  [0, 0.14, 0.56, 0, 0, 0], [0, 0.15, 0.58, 0, 0, 0],
  [0, 0.17, 0.56, 0.02, 0.18, 0], [0, 0.17, 0.56, 0, -0.16, 0], [0, 0.17, 0.56, 0.02, 0.14, 0],
  [0, 0.17, 0.56, 0.02, 0.06, 0], [0, 0.17, 0.56, 0, -0.14, 0], [0, 0.17, 0.56, 0.02, 0.16, 0], [0, 0.26, 0.46, 0, -0.1, 0],
];
const ICON_D = [0, 0.08, 0.3], ICON_M = [0, 0.16, 0.26];

/* ── page: hero logo, top bar, captions ── */
const story = document.getElementById('story');
story.style.setProperty('--steps', STEPS);
const bar = document.getElementById('bar');
const logo = document.getElementById('logo');
const caps = [...document.querySelectorAll('.cap')];
const dotsEl = document.getElementById('dots');
for (let i = 2; i <= 7; i++) dotsEl.appendChild(document.createElement('i'));
const dots = [...dotsEl.children];
let storyTop = 0, stepPx = 1;
function measure() { storyTop = story.getBoundingClientRect().top + scrollY; stepPx = innerHeight * STEP_VH; }
measure();
const scrollToStep = (i) => scrollTo({ top: storyTop + i * stepPx + 2, behavior: reduced ? 'auto' : 'smooth' });
document.getElementById('getLink').addEventListener('click', (e) => { e.preventDefault(); scrollToStep(STEPS - 1); });

let shownStep = -1;
function chrome() {
  const y = scrollY, vh = innerHeight;
  const h = clamp(y / vh);
  logo.style.opacity = String(1 - clamp(h * 1.6));
  logo.style.transform = `translateY(${-y * 0.22}px) scale(${1 - h * 0.06})`;
  bar.classList.toggle('show', y > vh * 0.7);
}
function setStep(step, s) {
  const intro = s > -0.6 && s < 0.45;
  const active = intro ? 0 : step === 1 || s < 0 ? -1 : step;
  if (active === shownStep) return;
  shownStep = active;
  caps.forEach((c) => c.classList.toggle('on', +c.dataset.step === active));
  dots.forEach((d, i) => d.classList.toggle('on', i + 2 === active));
  dotsEl.classList.toggle('show', active >= 2 && active <= 7);
}
addEventListener('scroll', chrome, { passive: true });
chrome();

/* ── 3D ── */
const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) {
  // No WebGL: captions still work, step by step.
  addEventListener('scroll', () => { const s = clamp((scrollY - storyTop) / stepPx, 0, STEPS - 1); setStep(Math.round(s), s); }, { passive: true });
  throw e;
}
const DPR = () => Math.min(devicePixelRatio || 1, mobile ? 1.75 : 2);
renderer.setPixelRatio(DPR());
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
camera.position.set(0, 0, 7);
const halfH = Math.tan(THREE.MathUtils.degToRad(15)) * 7;
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.75;
const keyL = new THREE.DirectionalLight('#fff1d8', 1.4); keyL.position.set(3, 4, 6); scene.add(keyL);
const rimL = new THREE.DirectionalLight('#8aa4ff', 1.2); rimL.position.set(-5, 1, -3); scene.add(rimL);

function size() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setPixelRatio(DPR());
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

// textures (the app's real screens)
const loader = new THREE.TextureLoader();
const tex = {};
const loadTex = (k, url) => new Promise((res) => loader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex[k] = t; res(t); }, undefined, () => res(null)));
const ready = Promise.all([loadTex('main', 'assets/screens/main.webp'), loadTex('icon', 'assets/img/icon-512.webp')]);
['ring', 'edit1', 'edit2', 'friday'].forEach((k) => loadTex(k, `assets/screens/${k}.webp`));

// soft light behind the phone
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
})();
const backGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#3b57b8', transparent: true, opacity: 0.55, depthWrite: false }));
const ringGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ff7a00', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
scene.add(backGlow, ringGlow);

/* phone */
const SCR_W = 0.7, SCR_H = SCR_W * 2424 / 1080;
const PW = SCR_W + 0.06, PH = SCR_H + 0.064, PD = 0.082;
const phone = new THREE.Group(), inner = new THREE.Group();
phone.add(inner); scene.add(phone);
const frameMat = new THREE.MeshPhysicalMaterial({ color: '#4a4d55', metalness: 1, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.25 });
inner.add(new THREE.Mesh(new RoundedBoxGeometry(PW, PH, PD, 8, 0.12), frameMat));
function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(s, 16);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getY(i) + h / 2) / h);
  return g;
}
const glass = new THREE.Mesh(roundedRect(PW - 0.014, PH - 0.014, 0.108), new THREE.MeshPhysicalMaterial({ color: '#030304', roughness: 0.08, clearcoat: 1 }));
glass.position.z = PD / 2 + 0.0006; inner.add(glass);
const scrGeo = roundedRect(SCR_W, SCR_H, 0.085);
const mkScreen = (z) => { const m = new THREE.Mesh(scrGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, toneMapped: false, depthWrite: false })); m.position.z = z; inner.add(m); return m; };
const scrA = mkScreen(PD / 2 + 0.0014), scrB = mkScreen(PD / 2 + 0.0018);
// spotlight on the feature being explained
const spotC = document.createElement('canvas'); spotC.width = 540; spotC.height = 1212;
const spotX = spotC.getContext('2d');
const spotT = new THREE.CanvasTexture(spotC); spotT.colorSpace = THREE.SRGBColorSpace;
const spot = new THREE.Mesh(scrGeo, new THREE.MeshBasicMaterial({ map: spotT, transparent: true, toneMapped: false, depthWrite: false }));
spot.position.z = PD / 2 + 0.0022; inner.add(spot);
const island = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.052, 0.006, 4, 0.0259), new THREE.MeshBasicMaterial({ color: '#000' }));
island.position.set(0, SCR_H / 2 - 0.05, PD / 2 + 0.0026); inner.add(island);
// side keys + silent switch
const keyMat = new THREE.MeshStandardMaterial({ color: '#5a5e67', metalness: 1, roughness: 0.25 });
const sideKey = (x, y, h) => { const b = new THREE.Mesh(new RoundedBoxGeometry(0.012, h, 0.03, 2, 0.005), keyMat); b.position.set(x, y, 0); inner.add(b); };
sideKey(-PW / 2 - 0.003, 0.34, 0.14); sideKey(-PW / 2 - 0.003, 0.17, 0.14); sideKey(PW / 2 + 0.003, 0.28, 0.22);
const silent = new THREE.Mesh(new RoundedBoxGeometry(0.012, 0.065, 0.026, 2, 0.005), new THREE.MeshBasicMaterial({ color: '#5a5e67' }));
silent.position.set(-PW / 2 - 0.003, 0.52, 0); inner.add(silent);
// back camera
{
  const bump = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.3, 0.02, 4, 0.065), frameMat);
  bump.position.set(0.19, PH / 2 - 0.2, -PD / 2 - 0.006); inner.add(bump);
  const lens = new THREE.MeshPhysicalMaterial({ color: '#06070b', roughness: 0.05, clearcoat: 1 });
  [[0.13, 0.06], [0.13, -0.06], [0.25, 0]].forEach(([x, dy]) => {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.03, 32), lens);
    l.rotation.x = Math.PI / 2; l.position.set(x, PH / 2 - 0.2 + dy, -PD / 2 - 0.02); inner.add(l);
  });
}

/* app icon tile */
const iconG = new THREE.Group(); scene.add(iconG);
const tileMat = new THREE.MeshPhysicalMaterial({ color: '#0e1a3e', metalness: 0.5, roughness: 0.3, clearcoat: 1, transparent: true });
const tile = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 0.14, 6, 0.2), tileMat);
iconG.add(tile);
const face = new THREE.Mesh(new THREE.PlaneGeometry(0.985, 0.985), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false }));
face.position.z = 0.0705; iconG.add(face);

/* screen switching */
let curKey = null, nextKey = null, fade = 1;
function showScreen(k) {
  if (!tex[k] || k === nextKey) return;
  if (curKey === null) { curKey = nextKey = k; scrA.material.map = tex[k]; scrA.material.needsUpdate = true; fade = 1; return; }
  if (fade < 1) { curKey = nextKey; scrA.material.map = tex[curKey]; scrA.material.needsUpdate = true; }
  nextKey = k; scrB.material.map = tex[k]; scrB.material.needsUpdate = true; fade = 0;
}
const spotNow = { x: 60, y: 1190, w: 960, h: 440, a: 0 };
let spotDirty = true;
function drawSpot() {
  const k = 0.5, { x, y, w, h, a } = spotNow;
  spotX.clearRect(0, 0, 540, 1212);
  if (a > 0.003) {
    spotX.fillStyle = `rgba(0,0,0,${0.5 * a})`; spotX.fillRect(0, 0, 540, 1212);
    spotX.globalCompositeOperation = 'destination-out';
    spotX.beginPath(); spotX.roundRect(x * k, y * k, w * k, h * k, 22); spotX.fill();
    spotX.globalCompositeOperation = 'source-over';
    spotX.strokeStyle = `rgba(255,159,10,${0.9 * a})`; spotX.lineWidth = 3;
    spotX.shadowColor = `rgba(255,159,10,${0.8 * a})`; spotX.shadowBlur = 14;
    spotX.beginPath(); spotX.roundRect(x * k, y * k, w * k, h * k, 22); spotX.stroke();
    spotX.shadowBlur = 0;
  }
  spotT.needsUpdate = true;
}

/* ── loop ── */
const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('pointermove', (e) => { pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
let sS = 0, T = 0, last = 0, running = false, visible = false;
const P = (list, s, j) => {
  const a = clamp(Math.floor(s), 0, STEPS - 1), b = clamp(a + 1, 0, STEPS - 1);
  return lerp(list[a][j], list[b][j], sstep(0.2, 0.8, s - a));
};

function frame(now) {
  if (!visible) { running = false; return; }
  const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; T += dt;
  const sT = clamp((scrollY - storyTop) / stepPx, -1.2, STEPS - 1);
  sS = reduced ? sT : damp(sS, sT, 6, dt);
  const s = sS, step = clamp(Math.round(s), 0, STEPS - 1);
  setStep(step, s);
  const hw = halfH * camera.aspect;
  const POSE = mobile ? POSE_M : POSE_D, ICON = mobile ? ICON_M : ICON_D;
  const sway = reduced ? 0 : 1;

  // icon → app opening
  const o = clamp((s - 0.5) / 1.0);
  const grow = outCubic(o / 0.7);
  const appIn = sstep(0.45, 0.9, o);
  // the icon rises in from below as the story arrives
  const enter = outCubic(clamp(s + 1.1));

  // phone
  const hf = P(POSE, s, 2);
  const scaleP = (hf * 2 * halfH) / PH * lerp(0.3, 1, grow);
  phone.visible = o > 0.001;
  phone.scale.setScalar(scaleP);
  phone.position.set(P(POSE, s, 0) * hw, P(POSE, s, 1) * halfH + Math.sin(T * 0.9) * 0.012 * sway, 0);
  pointer.sx = damp(pointer.sx, mobile ? 0 : pointer.x, 3, dt); pointer.sy = damp(pointer.sy, mobile ? 0 : pointer.y, 3, dt);
  phone.rotation.set(P(POSE, s, 3) + pointer.sy * 0.05 + Math.sin(T * 0.5) * 0.015 * sway, P(POSE, s, 4) + pointer.sx * 0.08 + Math.sin(T * 0.4) * 0.03 * sway, P(POSE, s, 5));

  // icon tile
  const iconVis = 1 - appIn;
  iconG.visible = iconVis > 0.002;
  if (iconG.visible) {
    const ip = mobile ? POSE_M[1] : POSE_D[1];
    const toward = sstep(0, 0.5, o);
    const iscale = (ICON[2] * 2 * halfH) * lerp(1, 0.6, toward) * lerp(0.7, 1, enter);
    iconG.scale.set(iscale, iscale, iscale * lerp(1, 0.25, toward));
    iconG.position.set(
      lerp(ICON[0], ip[0], toward) * hw,
      lerp(ICON[1], ip[1], toward) * halfH + Math.sin(T * 0.9) * 0.02 * sway * (1 - toward) - (1 - enter) * halfH * 0.9,
      lerp(0.2, (PD / 2) * scaleP + 0.05, toward),
    );
    iconG.rotation.set(
      Math.sin(T * 0.6) * 0.05 * sway * (1 - toward) + pointer.sy * 0.06 * (1 - toward) + (1 - enter) * 0.5,
      Math.sin(T * 0.5) * 0.22 * sway * (1 - toward) + pointer.sx * 0.1 * (1 - toward),
      0,
    );
    face.material.map = tex.icon || null; face.material.needsUpdate = true;
    face.material.opacity = iconVis; tileMat.opacity = iconVis;
  }

  // screens
  const want = SCREEN_OF[step];
  if (tex[want] && want !== nextKey) showScreen(want);
  if (fade < 1) {
    fade = Math.min(1, fade + dt / 0.38);
    if (fade >= 1) { curKey = nextKey; scrA.material.map = tex[curKey]; scrA.material.needsUpdate = true; }
  }
  const base = s < 1.6 ? appIn : 1;
  scrA.material.opacity = base;
  scrB.material.opacity = fade < 1 ? ease(fade) * base : 0;
  const ss = lerp(0.9, 1, s < 1.6 ? sstep(0.45, 0.95, o) : 1);
  scrA.scale.setScalar(ss); scrB.scale.setScalar(ss);

  // spotlight
  const target = SPOT_OF[step];
  const ta = target && Math.abs(s - step) < 0.3 ? 1 : 0;
  if (target) ['x', 'y', 'w', 'h'].forEach((k, i) => { const v = damp(spotNow[k], target[i], 7, dt); if (Math.abs(v - spotNow[k]) > 0.2) spotDirty = true; spotNow[k] = v; });
  const na = damp(spotNow.a, ta, 7, dt); if (Math.abs(na - spotNow.a) > 0.002) spotDirty = true; spotNow.a = na;
  if (spotDirty) { drawSpot(); spotDirty = false; }

  // ringing: warm pulse + short buzzes, silent switch shows orange
  const ringW = clamp(1 - Math.abs(s - 3) * 2.2);
  const buzz = !reduced && ringW > 0.5 && (T % 1.3) < 0.45 ? 1 : 0;
  inner.position.x = buzz ? Math.sin(T * 110) * 0.006 : 0;
  inner.rotation.z = buzz ? Math.sin(T * 90) * 0.01 : 0;
  ringGlow.material.opacity = ringW * (0.22 + 0.1 * Math.sin(T * 5));
  silent.material.color.setRGB(lerp(0.1, 1, ringW), lerp(0.11, 0.37, ringW), lerp(0.13, 0.0, ringW));

  const gx = phone.visible ? phone.position.x : iconG.position.x, gy = phone.visible ? phone.position.y : iconG.position.y;
  backGlow.position.set(gx, gy, -1.2);
  backGlow.scale.setScalar(hf * 2 * halfH * 1.7);
  backGlow.material.opacity = 0.55 * enter;
  ringGlow.position.set(phone.position.x, phone.position.y, -0.6);
  ringGlow.scale.setScalar(hf * 2 * halfH * 1.3);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
function start() { if (!running && visible) { running = true; last = 0; requestAnimationFrame(frame); } }
new IntersectionObserver((es) => { visible = es[0].isIntersecting; start(); }, { rootMargin: '50% 0px' }).observe(story);

addEventListener('resize', () => { mobile = mq.matches; measure(); size(); chrome(); });
addEventListener('load', measure);
size();
ready.then(() => { sS = clamp((scrollY - storyTop) / stepPx, -1.2, STEPS - 1); showScreen('main'); start(); });
