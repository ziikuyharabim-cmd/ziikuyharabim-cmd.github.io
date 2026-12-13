import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ───────── helpers ───────── */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const sstep = (a, b, v) => smooth(clamp((v - a) / (b - a)));
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const fmt = (sec) => { sec = Math.max(0, Math.ceil(sec)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
const F = 'Heebo, system-ui, sans-serif';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let mobile = matchMedia('(max-width: 820px)').matches;

const GOLD = new THREE.Color('#f1c56b');
const ORANGE = new THREE.Color('#ff9f0a');

/* ───────── page chrome (works even without WebGL) ───────── */
const nav = document.querySelector('.nav');
const sections = [...document.querySelectorAll('.scene')];
const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')), { threshold: 0.3 });
sections.forEach((s) => io.observe(s));
function finishLoading() {
  document.getElementById('loader').classList.add('done');
  sections[0].classList.add('in');
}

/* ───────── renderer ───────── */
const canvas = document.getElementById('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  canvas.style.display = 'none';
  finishLoading();
  throw e;
}
const DPR = () => Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
renderer.setPixelRatio(DPR());
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 0, 6);

// background gradient
{
  const c = document.createElement('canvas'); c.width = 4; c.height = 512;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#0e1838'); gr.addColorStop(0.45, '#070b1a'); gr.addColorStop(1, '#03040a');
  x.fillStyle = gr; x.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  scene.background = t;
}
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

scene.add(new THREE.AmbientLight('#8090c0', 0.25));
const key = new THREE.DirectionalLight('#ffe2b0', 1.6); key.position.set(3, 4, 5); scene.add(key);
const rim = new THREE.DirectionalLight('#6f8cff', 1.4); rim.position.set(-4, 2, -3); scene.add(rim);

const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(DPR());
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.45, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const halfH = (d) => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d;

/* ───────── stars + embers ───────── */
function makePoints(n, spread, zr, size, golden) {
  const pos = new Float32Array(n * 3), ph = new Float32Array(n), col = new Float32Array(n * 3), sz = new Float32Array(n);
  const c1 = new THREE.Color('#ffffff'), c2 = new THREE.Color('#ffd58a'), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spread[0];
    pos[i * 3 + 1] = (Math.random() - 0.5) * spread[1];
    pos[i * 3 + 2] = lerp(zr[0], zr[1], Math.random());
    ph[i] = Math.random() * 100;
    c.copy(c1).lerp(c2, golden ? 0.6 + Math.random() * 0.4 : Math.random() * 0.6);
    col.set([c.r, c.g, c.b], i * 3);
    sz[i] = size * (0.4 + Math.random() * Math.random() * 1.6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: DPR() }, uRise: { value: golden ? 1 : 0 }, uH: { value: spread[1] }, uAlpha: { value: 1 } },
    vertexShader: `
      attribute float aPhase; attribute vec3 aColor; attribute float aSize;
      uniform float uTime, uPR, uRise, uH; varying vec3 vC; varying float vA;
      void main(){
        vec3 p = position;
        p.y = mod(p.y + uTime * 0.12 * uRise * (0.5 + fract(aPhase)) + uH*0.5, uH) - uH*0.5;
        p.x += sin(uTime*0.5 + aPhase) * 0.08 * uRise;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPR * (6.0 / -mv.z);
        vC = aColor; vA = 0.55 + 0.45 * sin(uTime * (0.6 + fract(aPhase*7.0)*1.8) + aPhase);
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA; uniform float uAlpha;
      void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); a *= a;
        gl_FragColor = vec4(vC * 1.4, a * vA * uAlpha); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}
const stars = makePoints(mobile ? 900 : 1700, [26, 18], [-16, -3], 3.2, false);
const embers = makePoints(mobile ? 70 : 140, [8, 6], [-1.5, 2], 2.6, true);
scene.add(stars, embers);

/* ───────── emblem: golden clock arc, ticks, hand ───────── */
const emblem = new THREE.Group();
emblem.position.z = -0.5;
scene.add(emblem);

const arcMat = new THREE.ShaderMaterial({
  transparent: true,
  uniforms: { uColor: { value: GOLD.clone() }, uProgress: { value: 1 }, uI: { value: 2.2 }, uO: { value: 1 } },
  vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){ vUv = uv; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uColor; uniform float uProgress, uI, uO; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){ if (vUv.x > uProgress) discard; float f = 0.55 + 0.45*max(dot(vN, vV),0.); float tip = smoothstep(uProgress-0.04, uProgress, vUv.x);
      gl_FragColor = vec4(uColor * uI * (f + tip*1.5), uO); }`,
});
const ARC = Math.PI * 1.7;
const arc = new THREE.Mesh(new THREE.TorusGeometry(1, 0.014, 16, 260, ARC), arcMat);
arc.rotation.z = Math.PI * 1.4;
emblem.add(arc);
const faint = new THREE.Mesh(new THREE.TorusGeometry(1, 0.004, 8, 200), new THREE.MeshBasicMaterial({ color: '#f1c56b', transparent: true, opacity: 0.16 }));
emblem.add(faint);

const goldMetal = new THREE.MeshStandardMaterial({ color: '#e2ac52', metalness: 1, roughness: 0.28, emissive: '#5a3a08', emissiveIntensity: 0.4 });
const ticks = new THREE.Group();
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2;
  const big = i % 3 === 0;
  const m = new THREE.Mesh(new THREE.BoxGeometry(big ? 0.03 : 0.02, big ? 0.13 : 0.08, 0.02), goldMetal);
  m.position.set(Math.cos(a) * 0.84, Math.sin(a) * 0.84, 0);
  m.rotation.z = a - Math.PI / 2;
  ticks.add(m);
}
emblem.add(ticks);
const hand = new THREE.Group();
{
  const h = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.62, 4), goldMetal); h.position.y = 0.31; hand.add(h);
  const pin = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 16), goldMetal); hand.add(pin);
}
emblem.add(hand);

// snooze orbs ride on the ring
const orbs = [];
for (let i = 0; i < 5; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.034, 24, 16), new THREE.MeshBasicMaterial({ color: '#3a3a3c' }));
  const a = Math.PI / 2 - (i - 2) * 0.34;
  m.position.set(Math.cos(a) * 1.0, Math.sin(a) * 1.0, 0.02);
  m.userData = { s: 0, lit: 0 };
  emblem.add(m); orbs.push(m);
}

/* ───────── candles ───────── */
const candles = new THREE.Group();
scene.add(candles);
const flameTex = (() => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 84, 2, 32, 74, 60);
  g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.25, 'rgba(255,214,120,.95)'); g.addColorStop(0.6, 'rgba(255,140,30,.35)'); g.addColorStop(1, 'rgba(255,100,0,0)');
  x.fillStyle = g;
  x.beginPath(); x.moveTo(32, 4); x.bezierCurveTo(56, 60, 58, 100, 32, 124); x.bezierCurveTo(6, 100, 8, 60, 32, 4); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,200,110,.9)'); g.addColorStop(0.35, 'rgba(255,160,60,.25)'); g.addColorStop(1, 'rgba(255,140,40,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const flames = [];
function makeCandle(h, x) {
  const g = new THREE.Group(); g.position.x = x;
  const prof = [[0, 0], [0.16, 0], [0.17, 0.02], [0.12, 0.05], [0.05, 0.1], [0.035, 0.2], [0.05, 0.28], [0.1, 0.31], [0.1, 0.34], [0.085, 0.35], [0, 0.35]].map(([a, b]) => new THREE.Vector2(a, b));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), goldMetal));
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, h, 40), new THREE.MeshStandardMaterial({ color: '#f4ead6', roughness: 0.55, emissive: '#6b4512', emissiveIntensity: 0.35 }));
  wax.position.y = 0.35 + h / 2; g.add(wax);
  const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), new THREE.MeshBasicMaterial({ color: '#221a10' }));
  wick.position.y = 0.35 + h + 0.02; g.add(wick);
  const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: new THREE.Color(3.2, 2.6, 1.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  fl.position.y = 0.35 + h + 0.09; fl.scale.set(0.09, 0.18, 1); g.add(fl);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(1.4, 1.1, 0.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  glow.position.y = fl.position.y; glow.scale.set(0.7, 0.7, 1); g.add(glow);
  const light = new THREE.PointLight('#ffb35a', 1.2, 3, 1.6); light.position.y = fl.position.y; g.add(light);
  flames.push({ fl, glow, light, ph: Math.random() * 10 });
  return g;
}
candles.add(makeCandle(0.5, -0.17), makeCandle(0.4, 0.17));
candles.children[1].position.y = 0; // second candle slightly shorter

/* ───────── phone ───────── */
const PW = 0.76, PH = 1.56, PD = 0.085;
const phone = new THREE.Group();
const phoneInner = new THREE.Group(); // receives shake
phone.add(phoneInner);
scene.add(phone);
const bodyMat = new THREE.MeshPhysicalMaterial({ color: '#2b2e36', metalness: 0.9, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2 });
phoneInner.add(new THREE.Mesh(new RoundedBoxGeometry(PW, PH, PD, 8, 0.11), bodyMat));

function roundedShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
const glass = new THREE.Mesh(new THREE.ShapeGeometry(roundedShape(PW - 0.012, PH - 0.012, 0.1), 12), new THREE.MeshPhysicalMaterial({ color: '#050506', roughness: 0.05, metalness: 0, clearcoat: 1 }));
glass.position.z = PD / 2 + 0.0008; phoneInner.add(glass);

const SW = 700, SH = 1480;
const SCR_W = 0.705, SCR_H = SCR_W * SH / SW;
const scr = document.createElement('canvas'); scr.width = SW; scr.height = SH;
const g = scr.getContext('2d');
const scrTex = new THREE.CanvasTexture(scr);
scrTex.colorSpace = THREE.SRGBColorSpace;
scrTex.anisotropy = 8;
const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(SCR_W, SCR_H), new THREE.MeshBasicMaterial({ map: scrTex, transparent: true, color: new THREE.Color(0.86, 0.86, 0.86) }));
screenMesh.position.z = PD / 2 + 0.0016; phoneInner.add(screenMesh);

// back camera module
{
  const bump = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.3, 0.02, 4, 0.06), bodyMat);
  bump.position.set(0.19, 0.58, -PD / 2 - 0.006); phoneInner.add(bump);
  const lensMat = new THREE.MeshPhysicalMaterial({ color: '#05060a', roughness: 0.05, metalness: 0.2, clearcoat: 1 });
  const ringMat = new THREE.MeshStandardMaterial({ color: '#9aa0aa', metalness: 1, roughness: 0.2 });
  [[0.13, 0.64], [0.13, 0.52], [0.25, 0.58]].forEach(([x, y]) => {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 32), ringMat); r.rotation.x = Math.PI / 2; r.position.set(x, y, -PD / 2 - 0.022); phoneInner.add(r);
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.022, 32), lensMat); l.rotation.x = Math.PI / 2; l.position.set(x, y, -PD / 2 - 0.024); phoneInner.add(l);
  });
}
// side buttons + silent switch
const btnMat = new THREE.MeshStandardMaterial({ color: '#3a3e47', metalness: 1, roughness: 0.25 });
const addBtn = (x, y, h) => { const b = new THREE.Mesh(new RoundedBoxGeometry(0.014, h, 0.03, 2, 0.006), btnMat); b.position.set(x, y, 0); phoneInner.add(b); };
addBtn(-PW / 2 - 0.004, 0.3, 0.13); addBtn(-PW / 2 - 0.004, 0.14, 0.13); addBtn(PW / 2 + 0.004, 0.26, 0.2);
const groove = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.07, 0.036), new THREE.MeshBasicMaterial({ color: '#050505' }));
groove.position.set(-PW / 2 - 0.001, 0.5, 0); phoneInner.add(groove);
const silentGlow = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.055, 0.014), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.5, 0.1) }));
silentGlow.position.set(-PW / 2 - 0.003, 0.5, 0.009); phoneInner.add(silentGlow);
const slider = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.06, 0.017, 2, 0.005), btnMat);
slider.position.set(-PW / 2 - 0.006, 0.5, 0.009); phoneInner.add(slider);

// floating alarm cards (scene 6)
const cardDefs = [
  { time: '07:30', label: 'קימה לתפילה', on: true },
  { time: '08:45', label: 'קידוש', on: true },
  { time: '15:30', label: 'מנחה', on: false },
];
const ROW_Y0 = 250, ROW_STEP = 226, ROW_H = 200;
const pxU = SCR_W / SW;
const cards = cardDefs.map((d, i) => {
  const c = document.createElement('canvas'); c.width = 620; c.height = ROW_H;
  const x = c.getContext('2d');
  drawRow(x, 0, 0, d, '30 שנ׳ · 3 נודניקים');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(620 * pxU, ROW_H * pxU), new THREE.MeshBasicMaterial({ map: t, transparent: true, color: new THREE.Color(0.9, 0.9, 0.9), depthWrite: false }));
  m.userData.base = new THREE.Vector3(0, (SH / 2 - (ROW_Y0 + i * ROW_STEP + ROW_H / 2)) * pxU, PD / 2 + 0.003);
  m.visible = false;
  phoneInner.add(m);
  return m;
});

// sound waves
const waves = [];
for (let i = 0; i < 7; i++) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.006, 8, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.9, 0.18), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.userData.life = 1; m.visible = false; scene.add(m); waves.push(m);
}
let waveTimer = 0;
function emitWave() { const w = waves.find((m) => m.userData.life >= 1); if (w) { w.userData.life = 0; w.visible = true; } }

/* ───────── screen drawing ───────── */
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
}
function txt(c, s, x, y, size, weight, color, align = 'right') {
  c.font = `${weight} ${size}px ${F}`; c.fillStyle = color; c.textAlign = align; c.direction = 'rtl'; c.textBaseline = 'alphabetic';
  c.fillText(s, x, y);
}
function rr(c, x, y, w, h, r, fill) { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill(); }
function toggle(c, x, y, on) {
  rr(c, x, y, 100, 60, 30, on ? '#ff9f0a' : '#3a3a3c');
  c.beginPath(); c.arc(on ? x + 30 : x + 70, y + 30, 25, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill();
}
function drawRow(c, x0, y0, d, sub) {
  rr(c, x0, y0, 620, ROW_H, 34, '#1c1c1e');
  txt(c, d.time, x0 + 585, y0 + 100, 92, 300, d.on ? '#f7f7f8' : '#6e6e73', 'right');
  txt(c, d.label, x0 + 585, y0 + 148, 32, 500, d.on ? '#d6d6da' : '#6e6e73');
  txt(c, sub, x0 + 585, y0 + 184, 24, 400, '#9a9aa0');
  toggle(c, x0 + 36, y0 + 70, d.on);
}
function bell(c, x, y, s, color, slash) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = color; c.strokeStyle = color; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-14, 8); c.quadraticCurveTo(-14, -14, 0, -15); c.quadraticCurveTo(14, -14, 14, 8); c.lineTo(18, 12); c.lineTo(-18, 12); c.closePath(); c.fill();
  c.beginPath(); c.arc(0, 15, 4.5, 0, Math.PI); c.fill();
  if (slash) { c.strokeStyle = '#1c1c1e'; c.lineWidth = 7; c.beginPath(); c.moveTo(-18, -16); c.lineTo(18, 18); c.stroke(); c.strokeStyle = color; c.lineWidth = 3; c.beginPath(); c.moveTo(-18, -16); c.lineTo(18, 18); c.stroke(); }
  c.restore();
}
const lockStars = Array.from({ length: 60 }, () => [Math.random() * SW, Math.random() * SH * 0.7, Math.random() * 2 + 0.5, Math.random()]);
const iconImg = new Image(); iconImg.src = 'assets/img/shabbat-alarm-icon.webp';

function chrome(c, clock = '07:29', light = true) {
  txt(c, clock, 92, 74, 32, 600, light ? '#fff' : '#fff', 'left');
  // battery + signal (right side)
  c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2.5; c.beginPath(); c.roundRect(574, 52, 50, 24, 7); c.stroke();
  rr(c, 578, 56, 36, 16, 4, '#fff'); rr(c, 626, 59, 4, 10, 2, 'rgba(255,255,255,.85)');
  for (let i = 0; i < 4; i++) rr(c, 520 + i * 11, 70 - i * 6, 7, 6 + i * 6, 2, '#fff');
  // island
  rr(c, SW / 2 - 98, 26, 196, 58, 29, '#000');
  // home bar
  rr(c, SW / 2 - 115, SH - 28, 230, 9, 5, 'rgba(255,255,255,.75)');
}
function lockBase(c, clock, date, silent, t) {
  const gr = c.createLinearGradient(0, 0, 0, SH); gr.addColorStop(0, '#13204a'); gr.addColorStop(0.55, '#070b1a'); gr.addColorStop(1, '#020308');
  c.fillStyle = gr; c.fillRect(0, 0, SW, SH);
  for (const [x, y, r, p] of lockStars) { c.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + p * 10); c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = '#fff'; c.fill(); }
  c.globalAlpha = 1;
  if (silent) {
    rr(c, SW / 2 - 120, 112, 240, 56, 28, 'rgba(28,28,30,.9)');
    bell(c, SW / 2 + 78, 140, 0.8, '#ff9f0a', true);
    txt(c, 'מצב שקט', SW / 2 + 48, 151, 28, 600, '#fff', 'right');
  }
  txt(c, date, SW / 2, 268, 34, 500, 'rgba(255,255,255,.8)', 'center');
  txt(c, clock, SW / 2, 460, 196, 700, 'rgba(255,255,255,.96)', 'center');
}
function wrap(c, s, maxW) {
  const words = s.split(' '); const lines = []; let line = '';
  for (const w of words) { const test = line ? line + ' ' + w : w; if (c.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test; }
  if (line) lines.push(line); return lines;
}

const MODE_LABELS = { both: 'צליל + רטט', sound: 'צליל', vibrate: 'רטט' };
const SOUND_LABELS = { classic: 'צלצול', bell: 'פעמון', soft: 'עדין', melody: 'מנגינה', chirp: 'צפצוף' };

function drawScreen(v, t) {
  const c = g;
  c.save();
  c.clearRect(0, 0, SW, SH);
  c.beginPath(); c.roundRect(0, 0, SW, SH, 92); c.clip();
  c.fillStyle = '#0c0c0e'; c.fillRect(0, 0, SW, SH);

  if (v.mode === 'list') {
    txt(c, 'שעון שבת', 650, 196, 60, 800, '#f7f7f8');
    c.beginPath(); c.arc(86, 176, 36, 0, 7); c.fillStyle = '#ff9f0a'; c.fill();
    txt(c, '+', 86, 194, 54, 500, '#1a1203', 'center');
    const rows = v.rows || cardDefs;
    rows.forEach((d, i) => { if (!v.hideRows) drawRow(c, 40, ROW_Y0 + i * ROW_STEP, d, d.sub || '30 שנ׳ · 3 נודניקים'); });
    chrome(c);
  } else if (v.mode === 'lock') {
    lockBase(c, v.clock || '07:29', 'שבת', v.silent, t);
    chrome(c, v.clock || '07:29');
  } else if (v.mode === 'ring' || v.mode === 'stopped') {
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    const ringing = v.mode === 'ring';
    if (ringing) {
      const gr = c.createRadialGradient(SW / 2, 760, 40, SW / 2, 760, 620);
      gr.addColorStop(0, `rgba(255,159,10,${0.22 + 0.14 * pulse})`); gr.addColorStop(1, 'rgba(255,159,10,0)');
      c.fillStyle = gr; c.fillRect(0, 0, SW, SH);
    }
    txt(c, 'שעון מעורר', SW / 2, 236, 34, 600, '#ff9f0a', 'center');
    txt(c, v.time || '07:30', SW / 2, 420, 176, 300, '#f7f7f8', 'center');
    txt(c, v.label || 'קימה לתפילה', SW / 2, 496, 40, 500, '#d6d6da', 'center');
    const cx = SW / 2, cy = 760, R = 150;
    c.lineWidth = 16; c.lineCap = 'round';
    c.strokeStyle = '#2c2c2e'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
    if (ringing) {
      const f = clamp(v.left / v.total);
      c.strokeStyle = '#ff9f0a'; c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); c.stroke();
      txt(c, 'נעצר לבד בעוד', cx, cy - 34, 26, 400, '#9a9aa0', 'center');
      txt(c, fmt(v.left), cx, cy + 50, 84, 700, '#f7f7f8', 'center');
    } else {
      c.strokeStyle = '#ff9f0a'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
      c.lineWidth = 18; c.beginPath(); c.moveTo(cx - 60, cy + 4); c.lineTo(cx - 14, cy + 50); c.lineTo(cx + 66, cy - 42); c.stroke();
    }
    if (ringing) {
      if (v.snoozesLeft > 0) {
        rr(c, 60, 1030, 580, 126, 63, '#2c2c2e');
        txt(c, 'נודניק', SW / 2, 1088, 40, 700, '#f7f7f8', 'center');
        txt(c, `נשארו ${v.snoozesLeft}`, SW / 2, 1132, 26, 400, '#9a9aa0', 'center');
      }
      rr(c, 60, 1186, 580, 132, 66, '#ff9f0a');
      txt(c, 'עצור צלצול', SW / 2, 1268, 46, 800, '#1a1203', 'center');
    } else {
      txt(c, v.manual ? 'נעצר' : 'נעצר לבד', SW / 2, 1040, 64, 800, '#f7f7f8', 'center');
      txt(c, v.manual ? 'הנודניקים בוטלו' : 'בלי לגעת בטלפון', SW / 2, 1100, 32, 400, '#9a9aa0', 'center');
    }
    chrome(c, v.clock || '07:30');
  } else if (v.mode === 'snooze') {
    lockBase(c, v.clock || '07:31', 'שבת', true, t);
    rr(c, 44, 560, 612, 330, 44, 'rgba(28,28,30,.88)');
    txt(c, 'נודניק הבא בעוד', 612, 636, 32, 500, '#9a9aa0');
    txt(c, fmt(v.left), 612, 748, 104, 700, '#ff9f0a');
    for (let i = 0; i < v.count; i++) {
      const x = 600 - i * 58, y = 830;
      const used = i < v.used, cur = i === v.used;
      c.beginPath(); c.arc(x, y, cur ? 18 + 4 * Math.sin(t * 6) : 16, 0, 7);
      c.fillStyle = used ? '#ff9f0a' : cur ? 'rgba(255,159,10,.55)' : '#3a3a3c'; c.fill();
    }
    txt(c, `${Math.min(v.used + 1, v.count)} מתוך ${v.count}`, 92, 842, 30, 600, '#d6d6da', 'left');
    chrome(c, v.clock || '07:31');
  } else if (v.mode === 'edit' || v.mode === 'sounds') {
    const cfg = v.cfg;
    txt(c, 'ביטול', 650, 170, 32, 400, '#9a9aa0');
    txt(c, 'עריכת שעון', SW / 2, 170, 34, 700, '#f7f7f8', 'center');
    txt(c, 'שמור', 50, 170, 32, 700, '#ff9f0a', 'left');
    let y;
    if (v.mode === 'edit') {
      const [h, m] = cfg.time.split(':').map(Number);
      const adj = (d) => { let mm = h * 60 + m + d; mm = (mm + 1440) % 1440; return `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`; };
      txt(c, adj(-1), SW / 2, 258, 52, 300, '#3a3a3c', 'center');
      rr(c, 40, 280, 620, 140, 30, '#1c1c1e');
      txt(c, cfg.time, SW / 2, 395, 128, 300, '#f7f7f8', 'center');
      txt(c, adj(1), SW / 2, 482, 52, 300, '#3a3a3c', 'center');
      rr(c, 40, 516, 620, 92, 24, '#1c1c1e');
      txt(c, 'שם', 620, 574, 30, 400, '#9a9aa0');
      txt(c, cfg.label || '—', 80, 574, 30, 600, '#f7f7f8', 'left');
      y = 636;
      const rowV = (title, val, yy, extra) => {
        rr(c, 40, yy, 620, extra ? 150 : 100, 24, '#1c1c1e');
        txt(c, title, 620, yy + 62, 30, 500, '#d6d6da');
        txt(c, val, 80, yy + 62, 30, 700, '#ff9f0a', 'left');
        return yy + (extra ? 168 : 118);
      };
      const ry = y;
      y = rowV('משך הצלצול', `${cfg.ring} שנ׳`, y, true);
      const f = (cfg.ring - 5) / 175;
      rr(c, 80, ry + 100, 540, 10, 5, '#3a3a3c'); rr(c, 620 - 540 * f, ry + 100, 540 * f, 10, 5, '#ff9f0a');
      c.beginPath(); c.arc(620 - 540 * f, ry + 105, 18, 0, 7); c.fillStyle = '#fff'; c.fill();
      y = rowV('נודניק', cfg.count ? `${cfg.count} × כל ${cfg.gap} דק׳` : 'כבוי', y);
      y = rowV('צליל', SOUND_LABELS[cfg.sound], y);
      y = rowV('סוג ההתראה', MODE_LABELS[cfg.mode], y);
      rr(c, 40, SH - 170, 620, 110, 55, '#ff9f0a');
      txt(c, 'שמור', SW / 2, SH - 100, 42, 800, '#1a1203', 'center');
    } else {
      // sounds showcase
      txt(c, 'צליל', 620, 290, 34, 600, '#d6d6da');
      const keys = Object.keys(SOUND_LABELS);
      const sel = Math.floor(t * 0.9) % keys.length;
      let x = 620, yy = 330;
      keys.forEach((k, i) => {
        c.font = `600 32px ${F}`; const w = c.measureText(SOUND_LABELS[k]).width + 64;
        if (x - w < 40) { x = 620; yy += 96; }
        rr(c, x - w, yy, w, 78, 39, i === sel ? '#ff9f0a' : '#1c1c1e');
        txt(c, SOUND_LABELS[k], x - w / 2, yy + 51, 32, 600, i === sel ? '#1a1203' : '#f7f7f8', 'center');
        x -= w + 16;
      });
      txt(c, 'נגיעה בצליל משמיעה דוגמה', 620, yy + 140, 26, 400, '#6e6e73');
      // equalizer
      for (let i = 0; i < 18; i++) {
        const hh = 20 + 90 * Math.abs(Math.sin(t * 7 + i * 0.7) * Math.sin(t * 3.1 + i));
        rr(c, 70 + i * 32, 720 - hh, 18, hh * 2, 9, `rgba(255,159,10,${0.45 + 0.5 * (i % 3 === 0)})`);
      }
      txt(c, 'סוג ההתראה', 620, 940, 34, 600, '#d6d6da');
      rr(c, 40, 970, 620, 96, 26, '#1c1c1e');
      const modes = ['both', 'sound', 'vibrate'];
      const ms = modes.indexOf(v.modeSel);
      modes.forEach((m, i) => {
        const w = 620 / 3, xx = 660 - (i + 1) * w;
        if (i === ms) rr(c, xx + 6, 976, w - 12, 84, 22, '#3a3a3c');
        txt(c, MODE_LABELS[m], xx + w / 2, 1030, 30, i === ms ? 700 : 400, i === ms ? '#f7f7f8' : '#9a9aa0', 'center');
      });
      txt(c, 'עוצמה', 620, 1170, 34, 600, '#d6d6da');
      txt(c, '80%', 80, 1170, 32, 700, '#ff9f0a', 'left');
      rr(c, 80, 1210, 540, 10, 5, '#3a3a3c'); rr(c, 188, 1210, 432, 10, 5, '#ff9f0a');
      c.beginPath(); c.arc(188, 1215, 20, 0, 7); c.fillStyle = '#fff'; c.fill();
    }
    chrome(c);
  } else if (v.mode === 'notify') {
    lockBase(c, '12:00', 'יום שישי', false, t);
    const e = 1 - Math.pow(1 - clamp(v.slide), 3);
    const y = lerp(-260, 560, e);
    rr(c, 34, y, 632, 236, 42, 'rgba(44,44,48,.94)');
    c.save(); c.beginPath(); c.roundRect(560, y + 32, 76, 76, 18); c.clip();
    if (iconImg.complete && iconImg.naturalWidth) c.drawImage(iconImg, 560, y + 32, 76, 76); else { c.fillStyle = '#0b1533'; c.fill(); }
    c.restore();
    txt(c, 'שעון שבת', 538, y + 62, 26, 500, '#9a9aa0');
    txt(c, 'עכשיו', 68, y + 62, 26, 400, '#9a9aa0', 'left');
    txt(c, 'שבת שלום! 🕯️', 538, y + 112, 36, 700, '#f7f7f8');
    c.font = `400 28px ${F}`;
    wrap(c, 'זה הזמן לכוון את השעון המעורר לקראת שבת.', 470).forEach((l, i) => txt(c, l, 538, y + 160 + i * 38, 28, 400, '#d6d6da'));
    chrome(c, '12:00');
  }
  c.restore();
  scrTex.needsUpdate = true;
}

/* ───────── scroll choreography ───────── */
// p: [x, y, heightFrac, rx, ry, rz]  e: [x, y, diameterFrac, hand]  c: [x, y, heightFrac]
const OUT = [-0.95, -2.4, 0.4];
const KD = [
  { p: [-0.42, -2.3, 0.62, 0.7, 0.6, 0.15], e: [-0.42, 0.04, 0.84, 1], c: [-0.43, -0.2, 0.44] },
  { p: [-0.42, 0, 0.66, 0.06, 0.38, 0], e: [-0.42, 0, 0.85, 0], c: OUT },
  { p: [-0.4, 0, 0.66, 0.04, 1.1, 0.02], e: [-0.4, 0, 0.85, 0], c: OUT },
  { p: [-0.42, 0, 0.68, 0, -0.12, 0], e: [-0.42, 0, 0.88, 0], c: OUT },
  { p: [-0.42, 0, 0.62, 0.1, 0.18, 0], e: [-0.42, 0, 0.92, 0], c: OUT },
  { p: [-0.42, 0, 0.64, -0.05, -0.3, -0.05], e: [-0.42, 0, 0.85, 0], c: OUT },
  { p: [-0.44, -0.02, 0.6, 0.16, 0.6, 0.03], e: [-0.44, 0, 0.85, 0], c: OUT },
  { p: [-0.34, 0, 0.64, 0, -0.18, 0], e: [-0.34, 0, 0.85, 0], c: [-0.7, -0.34, 0.34] },
  { p: [-0.5, 0, 0.72, 0, 0, 0], e: [-0.5, 0, 0.9, 0], c: OUT },
  { p: [-0.1, -2.4, 0.6, 0.8, -0.6, 0], e: [0, 0.3, 0.29, 0], c: OUT },
];
const MOUT = [0, -2.4, 0.26];
const KM = [
  { p: [0, -2.3, 0.5, 0.7, 0.6, 0.15], e: [0, 0.5, 0.4, 1], c: [0, 0.38, 0.21] },
  { p: [0, 0.32, 0.46, 0.06, 0.38, 0], e: [0, 0.32, 0.58, 0], c: MOUT },
  { p: [0, 0.36, 0.44, 0.04, 1.1, 0.02], e: [0, 0.36, 0.6, 0], c: MOUT },
  { p: [0, 0.36, 0.46, 0, -0.12, 0], e: [0, 0.36, 0.62, 0], c: MOUT },
  { p: [0, 0.36, 0.42, 0.1, 0.18, 0], e: [0, 0.36, 0.63, 0], c: MOUT },
  { p: [0, 0.36, 0.44, -0.05, -0.3, -0.05], e: [0, 0.36, 0.6, 0], c: MOUT },
  { p: [0, 0.36, 0.41, 0.16, 0.6, 0.03], e: [0, 0.36, 0.58, 0], c: MOUT },
  { p: [0.12, 0.36, 0.44, 0, -0.18, 0], e: [0.12, 0.36, 0.6, 0], c: [-0.62, 0.12, 0.2] },
  { p: [0, 0.6, 0.33, 0, 0, 0], e: [0, 0.6, 0.42, 0], c: MOUT },
  { p: [0, -2.4, 0.5, 0.8, -0.6, 0], e: [0, 0.4, 0.26, 0], c: MOUT },
];

let tops = [];
function measure() {
  tops = sections.map((s) => s.getBoundingClientRect().top + scrollY);
}
function scrollPos() {
  const y = scrollY;
  for (let i = 0; i < tops.length - 1; i++) {
    if (y < tops[i + 1]) return i + clamp((y - tops[i]) / (tops[i + 1] - tops[i]), 0, 1);
  }
  return tops.length - 1;
}
const kf = (list, s, key, idx) => {
  const k = clamp(Math.floor(s), 0, list.length - 1), k2 = clamp(k + 1, 0, list.length - 1);
  const f = sstep(0.12, 0.88, s - k);
  return lerp(list[k][key][idx], list[k2][key][idx], f);
};
const weight = (s, i) => clamp(1 - Math.abs(s - i) * 1.6);
const local = (s, i) => clamp((s - (i - 0.42)) / 0.84);

/* ───────── simulator ───────── */
const $ = (id) => document.getElementById(id);
const cfg = { time: '07:30', label: 'קימה לתפילה', ring: 30, count: 3, gap: 5, sound: 'classic', mode: 'both' };
const sim = { running: false, t: 0, segs: [], total: 0, end: null, endT: 0, seg: -1 };
function setRangeFill(el) { const p = ((el.value - el.min) / (el.max - el.min)) * 100; el.style.setProperty('--p', p + '%'); }
function syncUI() {
  $('ringOut').textContent = `${cfg.ring} שנ׳`;
  $('snoozeOut').textContent = cfg.count;
  $('gapOut').textContent = `${cfg.gap} דק׳`;
  $('simGap').disabled = cfg.count === 0;
  setRangeFill($('simRing')); setRangeFill($('simGap'));
  buildSegs(); renderTrack();
}
function ringReal() { return cfg.ring <= 6 ? cfg.ring : clamp(4 + cfg.ring / 60, 4, 7); }
function buildSegs() {
  const segs = [{ type: 'ring', real: ringReal(), sim: cfg.ring, i: 0 }];
  for (let i = 0; i < cfg.count; i++) {
    segs.push({ type: 'wait', real: 2.2, sim: cfg.gap * 60, i: i + 1 });
    segs.push({ type: 'ring', real: ringReal(), sim: cfg.ring, i: i + 1 });
  }
  sim.segs = segs; sim.total = segs.reduce((a, s) => a + s.real, 0);
}
function renderTrack() {
  const tr = $('track'); tr.innerHTML = '';
  sim.segs.forEach((s) => { const i = document.createElement('i'); i.className = s.type === 'ring' ? 'r' : ''; i.style.flexGrow = s.real; tr.appendChild(i); });
}
$('simRing').addEventListener('input', (e) => { cfg.ring = +e.target.value; syncUI(); });
$('simGap').addEventListener('input', (e) => { cfg.gap = +e.target.value; syncUI(); });
$('snoozeMinus').addEventListener('click', () => { cfg.count = Math.max(0, cfg.count - 1); syncUI(); });
$('snoozePlus').addEventListener('click', () => { cfg.count = Math.min(5, cfg.count + 1); syncUI(); });
$('simTime').addEventListener('input', (e) => { if (e.target.value) cfg.time = e.target.value; });
$('simLabel').addEventListener('input', (e) => { cfg.label = e.target.value.trim(); });
function radio(groupId, attr, onPick) {
  const btns = [...$(groupId).querySelectorAll('button')];
  btns.forEach((b) => b.addEventListener('click', () => {
    btns.forEach((x) => x.setAttribute('aria-checked', x === b ? 'true' : 'false'));
    onPick(b.dataset[attr]);
  }));
}
radio('soundChips', 'sound', (v) => { cfg.sound = v; if (!sim.running) playSound(v, false); });
radio('modeSeg', 'mode', (v) => { cfg.mode = v; });

// audio (Web Audio so later rings are allowed on iOS once unlocked by a tap)
let actx = null, cur = null, token = 0;
const bufs = {};
function ensureAudio() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
}
function getBuf(n) {
  if (!bufs[n]) bufs[n] = fetch(`assets/audio/${n}.mp3`).then((r) => r.arrayBuffer()).then((b) => new Promise((res, rej) => actx.decodeAudioData(b, res, rej)));
  return bufs[n];
}
function stopSound() {
  token++;
  if (cur && actx) { try { cur.g.gain.setTargetAtTime(0, actx.currentTime, 0.04); cur.s.stop(actx.currentTime + 0.25); } catch (e) { /* already stopped */ } }
  cur = null;
}
async function playSound(n, loop) {
  ensureAudio(); stopSound();
  const my = ++token;
  try {
    const buf = await getBuf(n);
    if (my !== token) return;
    const s = actx.createBufferSource(); s.buffer = buf; s.loop = loop;
    const gn = actx.createGain(); gn.gain.value = 0.75;
    s.connect(gn).connect(actx.destination); s.start();
    cur = { s, g: gn };
  } catch (e) { /* audio unavailable */ }
}

function startSim() {
  ensureAudio();
  buildSegs(); renderTrack();
  sim.running = true; sim.t = 0; sim.seg = -1; sim.end = null;
  $('simRun').hidden = true; $('simStop').hidden = false;
  $('timeline').classList.add('run');
}
function endSim(manual) {
  stopSound();
  if (navigator.vibrate) navigator.vibrate(0);
  sim.running = false; sim.end = manual ? 'manual' : 'auto'; sim.endT = 0;
  $('simRun').hidden = false; $('simStop').hidden = true;
  $('timeline').classList.remove('run');
  [...$('track').children].forEach((el) => el.classList.remove('done'));
}
$('simRun').addEventListener('click', startSim);
$('simStop').addEventListener('click', () => endSim(true));
syncUI();

function simStep(dt) {
  if (!sim.running) return null;
  sim.t += dt;
  if (sim.t >= sim.total) { endSim(false); return null; }
  let acc = 0, idx = 0;
  for (; idx < sim.segs.length; idx++) { if (sim.t < acc + sim.segs[idx].real) break; acc += sim.segs[idx].real; }
  const seg = sim.segs[idx], lt = (sim.t - acc) / seg.real;
  if (idx !== sim.seg) {
    sim.seg = idx;
    [...$('track').children].forEach((el, i) => el.classList.toggle('done', i < idx));
    if (seg.type === 'ring') {
      if (cfg.mode !== 'vibrate') playSound(cfg.sound, true); else stopSound();
      if (cfg.mode !== 'sound' && navigator.vibrate) navigator.vibrate(Array(20).fill(400).map((v, i) => (i % 2 ? 250 : v)));
    } else { stopSound(); if (navigator.vibrate) navigator.vibrate(0); }
  }
  $('playhead').style.right = `calc(${(sim.t / sim.total) * 100}% - 1px)`;
  return { seg, lt, idx };
}

// drag to rotate in the simulator
const drag = { on: false, x: 0, y: 0, ry: 0, rx: 0 };
const stage = $('stage');
stage.addEventListener('pointerdown', (e) => { drag.on = true; drag.x = e.clientX; drag.y = e.clientY; stage.classList.add('drag'); stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', (e) => {
  if (!drag.on) return;
  drag.ry += (e.clientX - drag.x) * 0.012; drag.rx = clamp(drag.rx + (e.clientY - drag.y) * 0.006, -0.6, 0.6);
  drag.x = e.clientX; drag.y = e.clientY;
});
const endDrag = () => { drag.on = false; stage.classList.remove('drag'); };
stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);

/* ───────── loop ───────── */
const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('pointermove', (e) => { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });

let sSmooth = 0, last = performance.now(), T = 0, silentV = 0, shakeV = 0, frame = 0, lastKey = '';
const v3 = new THREE.Vector3();

function animate(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt; frame++;
  const sT = scrollPos();
  sSmooth = reduced ? sT : damp(sSmooth, sT, 5, dt);
  const s = sSmooth;
  nav.classList.toggle('solid', scrollY > 40);
  const K = mobile ? KM : KD;
  const aspect = innerWidth / innerHeight;

  // camera parallax
  pointer.sx = damp(pointer.sx, pointer.x, 2.5, dt); pointer.sy = damp(pointer.sy, pointer.y, 2.5, dt);
  camera.position.x = pointer.sx * 0.12; camera.position.y = -pointer.sy * 0.08;
  camera.lookAt(camera.position.x * 0.5, camera.position.y * 0.5, 0);

  // stars drift with scroll
  stars.position.y = s * 0.55; stars.rotation.z = T * 0.004;
  stars.material.uniforms.uTime.value = T; embers.material.uniforms.uTime.value = T;
  embers.material.uniforms.uAlpha.value = 0.4 + 0.6 * Math.max(weight(s, 0), weight(s, 7));

  // simulator
  const st = simStep(dt);
  if (!st && sim.end) sim.endT += dt;
  if (sim.running && Math.abs(s - 8) > 0.7) endSim(true);
  const inSim = weight(s, 8);

  // ── screen state
  const near = Math.round(s);
  let view, ringing = false, vibrating = false, haloP = 1, orbCount = 0, orbUsed = 0, orbW = 0;
  const p2 = local(s, 2), p3 = local(s, 3), p4 = local(s, 4);
  if (near === 2) {
    const on = p2 > 0.5;
    view = on ? { mode: 'ring', left: 30, total: 30, snoozesLeft: 3 } : { mode: 'lock', silent: silentV > 0.5 };
    ringing = on; vibrating = on;
  } else if (near === 3) {
    const left = 30 * (1 - sstep(0.08, 0.78, p3));
    view = left > 0 ? { mode: 'ring', left, total: 30, snoozesLeft: 3 } : { mode: 'stopped' };
    ringing = left > 0; haloP = left / 30;
  } else if (near === 4) {
    const used = Math.min(5, Math.floor(p4 * 6));
    view = { mode: 'snooze', count: 5, used, left: (1 - ((p4 * 6) % 1)) * 300 };
    orbCount = 5; orbUsed = used; orbW = weight(s, 4);
  } else if (near === 5) {
    const modes = ['both', 'sound', 'vibrate'];
    const m = modes[Math.floor(T / 2.4) % 3];
    view = { mode: 'sounds', cfg, modeSel: m };
    ringing = m !== 'vibrate'; vibrating = m !== 'sound';
  } else if (near === 7) {
    view = { mode: 'notify', slide: sstep(0.15, 0.55, local(s, 7)) };
  } else if (near === 8) {
    if (st) {
      if (st.seg.type === 'ring') {
        const left = st.seg.sim * (1 - st.lt);
        view = { mode: 'ring', time: cfg.time, label: cfg.label, left, total: st.seg.sim, snoozesLeft: cfg.count - st.seg.i };
        ringing = cfg.mode !== 'vibrate'; vibrating = cfg.mode !== 'sound'; haloP = 1 - st.lt;
      } else {
        view = { mode: 'snooze', count: cfg.count, used: st.seg.i - 1, left: st.seg.sim * (1 - st.lt), clock: cfg.time };
      }
      orbUsed = st.seg.type === 'ring' ? st.seg.i : st.seg.i - 1;
    } else if (sim.end && sim.endT < 2.6) {
      view = { mode: 'stopped', manual: sim.end === 'manual', time: cfg.time, label: cfg.label };
    } else {
      view = { mode: 'edit', cfg };
    }
    orbCount = cfg.count; orbW = inSim;
  } else {
    view = { mode: 'list' };
    if (near === 6) view.hideRows = weight(s, 6) > 0.05;
  }
  if (view.mode === 'list' && near >= 8) view.rows = [{ time: cfg.time, label: cfg.label || 'שעון', on: true, sub: `${cfg.ring} שנ׳ · ${cfg.count} נודניקים` }, ...cardDefs.slice(1)];

  const animated = ['ring', 'snooze', 'sounds', 'notify', 'lock'].includes(view.mode);
  const keyStr = JSON.stringify(view) + (animated ? Math.floor(T * 20) : '');
  if (keyStr !== lastKey && (frame % (mobile ? 2 : 1) === 0)) { drawScreen(view, T); lastKey = keyStr; }

  // ── phone transform
  const hP = halfH(6), wP = hP * aspect;
  const pf = kf(K, s, 'p', 2), scaleP = (pf * 2 * hP) / PH;
  phone.position.set(kf(K, s, 'p', 0) * wP, kf(K, s, 'p', 1) * hP + Math.sin(T * 0.8) * 0.02, 0);
  phone.scale.setScalar(scaleP);
  if (!drag.on) { drag.ry = damp(drag.ry, 0, 1.6, dt); drag.rx = damp(drag.rx, 0, 1.6, dt); }
  const sway = reduced ? 0 : 1;
  phone.rotation.set(
    kf(K, s, 'p', 3) + Math.sin(T * 0.45) * 0.03 * sway + drag.rx * inSim,
    kf(K, s, 'p', 4) + Math.sin(T * 0.6) * 0.07 * sway + drag.ry * inSim,
    kf(K, s, 'p', 5),
  );
  // vibration
  const buzz = vibrating && (T % 0.9) < 0.55 ? 1 : 0;
  shakeV = damp(shakeV, buzz, 20, dt);
  phoneInner.position.x = reduced ? 0 : Math.sin(T * 95) * 0.012 * shakeV;
  phoneInner.rotation.z = reduced ? 0 : Math.sin(T * 80) * 0.02 * shakeV;

  // silent switch
  const silentTarget = s > 1.9 + 0.3 ? 1 : (near === 2 ? (p2 > 0.22 ? 1 : 0) : 0);
  silentV = damp(silentV, near === 2 ? (p2 > 0.22 ? 1 : 0) : silentTarget, 8, dt);
  slider.position.z = lerp(0.009, -0.009, silentV);
  silentGlow.material.color.setRGB(3 * silentV, 1.5 * silentV, 0.1 * silentV);

  // cards
  const w6 = weight(s, 6);
  cards.forEach((m, i) => {
    m.visible = w6 > 0.02;
    const e = sstep(0, 1, w6);
    m.position.copy(m.userData.base);
    m.position.z += e * (0.3 + i * 0.22);
    m.position.x += e * (0.1 - i * 0.16);
    m.position.y += e * (1 - i) * 0.05;
    m.rotation.y = e * -0.35;
    m.material.opacity = 0.4 + 0.6 * e;
  });

  // ── emblem
  const hE = halfH(6.5), wE = hE * aspect;
  emblem.position.set(kf(K, s, 'e', 0) * wE, kf(K, s, 'e', 1) * hE + Math.sin(T * 0.8) * 0.02, -0.5);
  emblem.scale.setScalar((kf(K, s, 'e', 2) * 2 * hE) / 2.1);
  emblem.rotation.y = Math.sin(T * 0.3) * 0.12 * sway + phone.rotation.y * 0.15;
  emblem.rotation.x = Math.sin(T * 0.25) * 0.06 * sway;
  const handS = kf(K, s, 'e', 3);
  hand.scale.setScalar(Math.max(0.001, handS));
  hand.rotation.z = -T * 0.25 - 0.9;
  ticks.scale.setScalar(lerp(0.9, 1, handS));
  ticks.children.forEach((m) => { m.visible = handS > 0.05 || near < 9; });
  arcMat.uniforms.uProgress.value = damp(arcMat.uniforms.uProgress.value, haloP, 10, dt);
  arcMat.uniforms.uI.value = 1.2 + (ringing ? 0.35 + 0.3 * Math.sin(T * 6) : 0);

  // orbs
  orbs.forEach((m, i) => {
    const show = i < orbCount ? orbW : 0;
    m.userData.s = damp(m.userData.s, show, 8, dt);
    const lit = i < orbUsed ? 1 : 0, curr = i === orbUsed;
    m.userData.lit = damp(m.userData.lit, lit, 8, dt);
    m.scale.setScalar(Math.max(0.001, m.userData.s * (curr ? 1.25 + 0.2 * Math.sin(T * 6) : 1)));
    const L = m.userData.lit;
    m.material.color.setRGB(lerp(0.25, 2.2, L) + (curr ? 0.5 : 0), lerp(0.25, 1.15, L) + (curr ? 0.25 : 0), lerp(0.27, 0.08, L));
  });

  // ── candles
  const hC = halfH(5.7), wC = hC * aspect;
  candles.position.set(kf(K, s, 'c', 0) * wC, kf(K, s, 'c', 1) * hC, near >= 6 ? -0.3 : 0.3);
  candles.scale.setScalar((kf(K, s, 'c', 2) * 2 * hC) / 1.0);
  candles.rotation.y = Math.sin(T * 0.3) * 0.2;
  candles.visible = candles.position.y > -hC * 1.8;
  flames.forEach((f) => {
    const n = Math.sin(T * 9 + f.ph) * 0.5 + Math.sin(T * 23 + f.ph * 2) * 0.3 + Math.sin(T * 3.7 + f.ph) * 0.2;
    f.fl.scale.set(0.09 * (1 + n * 0.06), 0.18 * (1 + n * 0.12), 1);
    f.glow.material.opacity = 0.75 + n * 0.15;
    f.light.intensity = 1.1 + n * 0.3;
  });

  // ── waves
  if (ringing && !reduced) { waveTimer -= dt; if (waveTimer <= 0) { emitWave(); waveTimer = 0.42; } } else waveTimer = 0;
  phone.getWorldPosition(v3);
  waves.forEach((w) => {
    if (w.userData.life >= 1) { w.visible = false; return; }
    w.userData.life = Math.min(1, w.userData.life + dt / 1.7);
    const L = w.userData.life;
    w.position.set(v3.x, v3.y, -0.15);
    w.scale.setScalar(scaleP * lerp(0.62, 1.7, 1 - Math.pow(1 - L, 2)));
    w.material.opacity = Math.pow(1 - L, 1.6) * 0.6;
  });

  composer.render(dt);
  requestAnimationFrame(animate);
}

/* ───────── resize + boot ───────── */
function resize() {
  mobile = matchMedia('(max-width: 820px)').matches;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setPixelRatio(DPR()); renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(DPR()); composer.setSize(innerWidth, innerHeight);
  stars.material.uniforms.uPR.value = DPR(); embers.material.uniforms.uPR.value = DPR();
  measure();
}
addEventListener('resize', resize);
addEventListener('load', measure);

(async () => {
  try {
    await Promise.race([
      Promise.all(['300', '400', '500', '600', '700', '800'].map((w) => document.fonts.load(`${w} 40px Heebo`, 'שעון 07:30'))),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch (e) { /* fonts optional */ }
  measure();
  sSmooth = scrollPos();
  requestAnimationFrame((t) => { last = t; animate(t); setTimeout(finishLoading, 250); });
})();
