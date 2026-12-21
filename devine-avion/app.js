import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MindARThree } from 'mindar-image-three';

const $ = (id) => document.getElementById(id);
const DATA = await (await fetch('data.json?v=5')).json();
const JETS = DATA.jets;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DWELL = 2.0;                      // seconds to hold a jet in view before it is selected

/* ---------- orientation maths ----------
   Every model is put in a common frame: nose +X, left wing +Y, up +Z.
   A view R maps it to the screen (x right, y down, depth into the page) as on the poster;
   three.js uses y up / z toward the viewer, so the pose is D·R with D = diag(1,-1,-1). */
const m3 = (r) => new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1);
const D = m3([1, 0, 0, 0, -1, 0, 0, 0, -1]);
const VIEWS = [
  [0, 1, 0, -1, 0, 0, 0, 0, 1],   // from below, nose up
  [1, 0, 0, 0, 0, -1, 0, 1, 0],   // side, nose right
  [0, 1, 0, 1, 0, 0, 0, 0, -1],   // from above, nose down
  [-1, 0, 0, 0, 0, -1, 0, -1, 0], // other side, nose left
  [0, 1, 0, -1, 0, 0, 0, 0, 1]];  // below again
const KQ = VIEWS.map(r => new THREE.Quaternion().setFromRotationMatrix(D.clone().multiply(m3(r))));
function loopQuat(u) {             // u: 0 below · 1 side · 2 above · 3 other side · 4 below
  u = ((u % 4) + 4) % 4; const i = Math.floor(u), f = u - i;
  return KQ[i].clone().slerp(KQ[i + 1], f);
}
const posterU = (t) => 2 * t;
const rollQ = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(deg));
const ease = (x) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// fixed pose of each scrolling slide: name · performance (3rd poster row) · combat
const SLIDE_Q = [loopQuat(1.12), loopQuat(posterU(0.72 * 2 / 7)), loopQuat(1.6)];

/* ---------- modes ---------- */
// 'idle' → 'scan' → 'quiz' → 'intro' → 'story' → 'flyby' → 'scan'
const S = { mode: 'idle', cand: -1, t0: 0, idx: -1, good: false };
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 1800); }

/* ---------- AR: scanning the poster ---------- */
let mind, arRenderer, arScene, arCamera, processing = true;
const anchors = [], outlines = [];
const texLoader = new THREE.TextureLoader();

function outlineMaterial(jet) {
  const pl = jet.place;
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: texLoader.load(`outline/${jet.key}.png`) }, p: { value: 0 }, vert: { value: pl.oh > pl.ow ? 1 : 0 }, a: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float p, vert, a; varying vec2 vUv;
      void main(){
        vec4 c = texture2D(map, vUv);
        float s = mix(vUv.x, 1.0 - vUv.y, vert);          // sweeps along the long side, nose end first
        float drawn = smoothstep(p, p - 0.02, s);
        float edge = smoothstep(0.06, 0.0, abs(s - p)) * step(0.001, p) * step(p, 0.999);
        gl_FragColor = vec4(c.rgb + edge * 0.8, c.a * max(drawn, edge * c.a) * a);
      }`
  });
}

async function startAR() {
  mind = new MindARThree({
    container: $('ar'), imageTargetSrc: 'targets.mind', maxTrack: 1,
    uiLoading: 'no', uiScanning: 'no', uiError: 'yes',
    filterMinCF: 0.0001, filterBeta: 0.001, warmupTolerance: 3, missTolerance: 8
  });
  ({ renderer: arRenderer, scene: arScene, camera: arCamera } = mind);
  JETS.forEach((jet, idx) => {
    const a = mind.addAnchor(idx), pl = jet.place;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(pl.ow, pl.oh), outlineMaterial(jet));
    m.position.set(pl.cx, pl.cy, 0.002);
    a.group.add(m); outlines.push(m);
    a.onTargetFound = () => onFound(idx);
    a.onTargetLost = () => onLost(idx);
    anchors.push(a);
  });
  await mind.start();
  arRenderer.setAnimationLoop(tick);
}

function onFound(idx) {
  if (S.mode !== 'scan') return;
  S.cand = idx; S.t0 = performance.now();
  const jet = JETS[idx], col = DATA.countries[jet.country];
  $('chip').hidden = false; $('chip').textContent = `${col.name.toUpperCase()} · N°${(idx % 8) + 1}`; $('chip').style.background = col.color;
  $('hintB').textContent = 'Ne bouge plus…';
  loadModel(jet.key).catch(() => { });                 // warm the cache while the outline draws
}
function onLost(idx) {
  if (S.mode !== 'scan' || S.cand !== idx) return;
  S.cand = -1; outlines[idx].material.uniforms.p.value = 0; $('ring').hidden = true;
  $('chip').hidden = true; $('hintB').textContent = 'Vise un avion de l’affiche';
}

function setScanning(on) {
  S.mode = on ? 'scan' : S.mode; S.cand = -1;
  outlines.forEach(o => o.material.uniforms.p.value = 0); $('ring').hidden = true;
  $('ar').style.visibility = on ? 'visible' : 'hidden';
  $('scanUI').hidden = !on;
  if (on) { $('chip').hidden = true; $('hintB').textContent = 'Vise un avion de l’affiche'; }
  try {
    const v = mind.video;                            // camera only while scanning
    v.srcObject && v.srcObject.getVideoTracks().forEach(t => t.enabled = on);
    if (on) v.play().catch(() => { });
    if (on && !processing) mind.controller.processVideo(v);
    if (!on && processing) mind.controller.stopProcessVideo();
    processing = on;
  } catch (e) { }
}

/* ---------- quiz: no camera, only the static shape and six look-alikes ---------- */
let score = { ok: 0, n: 0 };
try { score = JSON.parse(localStorage.getItem('devine-score')) || score; } catch (e) { }
const saveScore = () => { try { localStorage.setItem('devine-score', JSON.stringify(score)); } catch (e) { } };
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; }

// after the hold: is this the jet you meant?
function select(idx) {
  S.idx = idx; S.mode = 'confirm';
  setScanning(false);
  const j = JETS[idx], col = DATA.countries[j.country];
  $('csil').src = `sil/${j.key}.png`;
  $('ctag').textContent = `${col.name.toUpperCase()} · N°${(idx % 8) + 1}`; $('ctag').style.background = col.color;
  $('confirm').hidden = false;
  $('cyes').onclick = () => { $('confirm').hidden = true; quiz(idx); };
  $('cno').onclick = () => { $('confirm').hidden = true; S.mode = 'scan'; setScanning(true); };
  loadModel(j.key).catch(() => { });
}

// the riddle: six look-alikes, three shots
function quiz(idx) {
  S.mode = 'quiz';
  const j = JETS[idx], opts = shuffle([j.quiz.answer, ...j.quiz.decoys]);
  let shots = 3;
  $('qsil').src = `sil/${j.key}.png`; $('qsil').className = 'qsil';
  $('qopts').innerHTML = opts.map((o, i) => `<button class="opt" data-i="${i}">${esc(o)}</button>`).join('');
  const head = () => $('qhead').innerHTML = `QUEL EST CET AVION ? · ${'<b class="shot">✈</b>'.repeat(shots)}${'<b class="shot used">✈</b>'.repeat(3 - shots)} ${shots} ESSAI${shots > 1 ? 'S' : ''}`;
  head(); $('qscore').textContent = `SCORE ${score.ok}/${score.n}`;
  $('reveal').hidden = true; $('quiz').hidden = false;
  $('qopts').querySelectorAll('.opt').forEach(b => b.onclick = () => {
    const good = opts[+b.dataset.i] === j.quiz.answer;
    if (!good) {
      shots--; b.classList.add('wrong'); b.disabled = true; head();
      if (shots > 0) { toast(shots === 2 ? 'Raté ! Encore deux essais.' : 'Raté ! Dernier essai…'); return; }
    }
    score.n++; if (good) score.ok++; saveScore(); S.good = good;
    $('qopts').querySelectorAll('.opt').forEach(x => { x.disabled = true; if (opts[+x.dataset.i] === j.quiz.answer) x.classList.add('right'); });
    $('qscore').textContent = `SCORE ${score.ok}/${score.n}`;
    setTimeout(() => reveal(j, good, 3 - shots), 900);
  });
  loadModel(j.key).then(m => prepareViewer(j, m)).catch(() => { });
}

function reveal(j, good, misses) {
  const col = DATA.countries[j.country];
  $('reveal').innerHTML = `<div class="kicker">${good ? (misses ? `TROUVÉ AU ${misses + 1}<sup>E</sup> ESSAI` : 'DU PREMIER COUP !') : 'TROIS RATÉS… C’ÉTAIT'}</div>
    <div class="name">${esc(j.name.toUpperCase())}</div><div class="sub">${esc(j.maker)} · ${j.first}</div>
    <button id="takeoff" class="gbtn">DÉCOLLER !</button>`;
  $('reveal').hidden = false; $('reveal').style.setProperty('--c', col.color);
  $('takeoff').onclick = async () => {
    $('quiz').hidden = true; S.mode = 'game';
    const { startGame } = await import('./game.js?v=5');
    startGame({ jet: j, country: col, onEnd: (next) => { if (next === 'card') startIntro(); else { S.mode = 'scan'; setScanning(true); } } })
      .catch(e => { console.error(e); toast('Le jeu n’a pas pu démarrer'); S.mode = 'scan'; setScanning(true); });
  };
}

/* ---------- the 3D viewer (no camera) ---------- */
const vRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
vRenderer.outputColorSpace = THREE.SRGBColorSpace;
vRenderer.setPixelRatio(Math.min(devicePixelRatio, 2));
$('view').appendChild(vRenderer.domElement);
const vScene = new THREE.Scene();
const vCam = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
vScene.add(new THREE.HemisphereLight(0xf4f0e6, 0x223044, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-2, 4, 5); vScene.add(sun);
const pivot = new THREE.Group(); vScene.add(pivot);
const SIZE = 2.4;                    // longest dimension of the jet in the viewer
let V = null;                        // { jet, holder, model, orig, flat, burner }

function resizeViewer() {
  const w = innerWidth, h = innerHeight;
  vRenderer.setSize(w, h); vCam.aspect = w / h;
  const t = Math.tan(THREE.MathUtils.degToRad(vCam.fov / 2));
  const dist = Math.max(SIZE / 0.86 / (2 * t * vCam.aspect), SIZE / 0.5 / (2 * t));
  vCam.position.set(0, 0, dist); vCam.lookAt(0, 0, 0); vCam.updateProjectionMatrix();
  pivot.userData.home = new THREE.Vector3(0, dist * t * 0.36, 0);   // upper part of the screen, above the text
}
addEventListener('resize', resizeViewer); resizeViewer();

const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const modelCache = new Map();
async function loadModel(key) {
  if (!modelCache.has(key)) modelCache.set(key, loader.loadAsync(`models/${key}.glb`));
  return (await modelCache.get(key)).scene.clone(true);
}

let _glow;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,250,230,1)'); gr.addColorStop(0.3, 'rgba(255,180,80,.9)'); gr.addColorStop(1, 'rgba(255,90,30,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return (_glow = new THREE.CanvasTexture(c));
}

function prepareViewer(jet, model) {
  if (S.idx !== JETS.indexOf(jet)) return;
  pivot.clear();
  const o = jet.orient, col = DATA.countries[jet.country];
  const scaled = new THREE.Group(); scaled.scale.setScalar(SIZE / Math.max(o.L, o.span));
  const fix = new THREE.Group(); fix.matrixAutoUpdate = false;
  fix.matrix.copy(m3(o.M)).setPosition(new THREE.Vector3(-o.c[0], -o.c[1], -o.c[2]));
  scaled.add(fix); fix.add(model); pivot.add(scaled);
  const orig = [], flat = [], mat = new THREE.MeshStandardMaterial({ color: col.color, roughness: 0.55, metalness: 0.2 });
  model.traverse(n => { if (n.isMesh) { orig.push([n, n.material]); n.material = mat; flat.push([n, mat]); } });
  const burner = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffb347, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  burner.position.set(-o.L * 0.5, 0, 0); burner.scale.setScalar(o.span * 0.35); scaled.add(burner);
  V = { jet, model, orig, flat, burner, real: false };
  pivot.visible = false;
}
const realColours = (on) => { if (!V || V.real === on) return; (on ? V.orig : V.flat).forEach(([n, m]) => n.material = m); V.real = on; };

/* ---------- after the quiz: loop in poster colour, real colours, then the scrolling story ---------- */
function startIntro() {
  if (!V) { setTimeout(startIntro, 200); return; }
  S.mode = 'intro'; S.t0 = performance.now();
  $('view').hidden = false; pivot.visible = true; realColours(false);
  $('quiz').hidden = true;
}

function buildStory(j) {
  const c = (k, v, s) => `<div class="card"><div class="k">${k}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div>`;
  const verdict = S.good ? '<span class="ok">✓ TROUVÉ</span>' : '<span class="ko">✗ RATÉ</span>';
  const tl = j.conflicts.length ? j.conflicts.map(([y, n]) => `<div><b>${esc(y)}</b><span>${esc(n)}</span></div>`).join('')
    : '<div><span>Jamais engagé au combat.</span></div>';
  $('story').innerHTML = `
  <section class="slide"><div class="body">
    <div class="kicker">C’ÉTAIT… ${verdict} · SCORE ${score.ok}/${score.n}</div>
    <div class="name">${esc(j.name.toUpperCase())}</div>
    <div class="sub">${esc(j.maker)}</div><div class="subi">Premier vol en ${j.first} · ${esc(j.role)}</div>
    <div class="more">▼ fais défiler</div></div></section>
  <section class="slide"><div class="body">
    <div class="kicker">PERFORMANCES</div><div class="grid">
    ${c('VITESSE MAX', j.speed, j.speedSub)}${c('EMPORT', j.payload, j.payloadSub)}
    ${c('CANON', j.gun, j.gunSub)}${c('EMPREINTE RADAR', j.rcs, 'estimation non officielle')}</div>
    <div class="card"><div class="k">VU PAR UN RADAR, IL RESSEMBLE À…</div>
    <div class="gauge"><i style="left:calc(${(j.rcsLog * 100).toFixed(1)}% - 2px)"></i></div>
    <div class="gl"><span>un insecte (furtif)</span><span>un gros avion</span></div></div></div></section>
  <section class="slide"><div class="body">
    <div class="kicker">AU COMBAT</div><div class="tl">${tl}</div>
    <div class="loss"><div class="kicker">CONSTRUITS</div><div class="big">${esc(j.built)}</div>
    <p class="p">${esc(j.lossText)}</p></div>
    <button id="again" class="btn primary">SCANNER UN AUTRE AVION</button></div></section>`;
  $('story').scrollTop = 0;
  $('again').onclick = startFlyby;
}

// pose from the scroll position: static on each slide, rotation between them,
// and a barrel roll as the transition from performance to combat
function storyPose() {
  const p = Math.min(2, Math.max(0, $('story').scrollTop / innerHeight));
  const seg = Math.min(1, Math.floor(p)), f = ease(p - seg);
  const q = SLIDE_Q[seg].clone().slerp(SLIDE_Q[seg + 1], f);
  const off = new THREE.Vector3();
  if (seg === 1 && f > 0 && f < 1 && !REDUCE) {
    q.multiply(rollQ(360 * f));
    const a = f * Math.PI * 2;
    off.set(0.45 * Math.sin(a), 0.3 * (1 - Math.cos(a)), 0.5 * Math.sin(a));
  }
  return { q, off };
}

/* ---------- closing: comes from bottom-right off screen, skims over the camera with a half roll, then blasts off ---------- */
const SCR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(35));
function startFlyby() {
  S.mode = 'flyby'; S.t0 = performance.now();
  $('story').hidden = true; realColours(true);
}
function flybyTick(el) {
  const T = 2.3, k = clamp01((el - 0.15) / T), e = k * k * (1.6 - 0.6 * k);   // keeps accelerating
  const z = vCam.position.z;
  const P0 = new THREE.Vector3(2.6, -4.2, -6), P1 = new THREE.Vector3(0.35, 0.25, z * 0.55), P2 = new THREE.Vector3(-2.2, 4.5, z + 3);
  const a = P0.clone().lerp(P1, e), b = P1.clone().lerp(P2, e);
  pivot.position.copy(a.lerp(b, e));
  pivot.quaternion.copy(SCR).multiply(KQ[0]).multiply(rollQ(ease(clamp01((e - 0.25) / 0.6)) * 180));
  V.burner.material.opacity = clamp01(e * 3) * (0.8 + 0.2 * Math.sin(el * 60));
  if (el > T + 0.4) endFlyby();
}
function endFlyby() {
  V.burner.material.opacity = 0; pivot.visible = false; pivot.clear(); V = null;
  $('view').hidden = true;
  setScanning(true); S.mode = 'scan';
  toast('À toi : vise le suivant !');
}

/* ---------- main loop ---------- */
function tick() {
  const now = performance.now(), el = (now - S.t0) / 1000;
  if (S.mode === 'scan') {
    if (S.cand >= 0) {
      const k = clamp01(el / DWELL);
      outlines[S.cand].material.uniforms.p.value = ease(k);
      $('ring').style.setProperty('--p', k); $('ring').hidden = false;
      if (k >= 1) select(S.cand);
    }
    arRenderer.render(arScene, arCamera);
    return;
  }
  if (S.mode === 'quiz' || S.mode === 'idle' || S.mode === 'confirm' || S.mode === 'game') return;

  const home = pivot.userData.home;
  if (S.mode === 'intro' && V) {
    const u0 = posterU(V.jet.place.t);
    const lift = ease(clamp01(el / 0.5));
    pivot.scale.setScalar(0.92 + 0.08 * lift);
    pivot.position.copy(home);
    if (el < 4.3) pivot.quaternion.copy(loopQuat(u0 + (REDUCE ? 0 : ease(clamp01((el - 0.4) / 3.8)) * 4)));
    else { realColours(true); pivot.quaternion.copy(loopQuat(u0).slerp(SLIDE_Q[0], ease(clamp01((el - 4.3) / 1.0)))); }
    if (el > 5.4) { buildStory(V.jet); $('story').hidden = false; S.mode = 'story'; }
  }
  if (S.mode === 'story' && V) {
    const { q, off } = storyPose();
    pivot.quaternion.copy(q); pivot.position.copy(home).add(off); pivot.scale.setScalar(1);
  }
  if (S.mode === 'flyby' && V) flybyTick(el);
  vRenderer.render(vScene, vCam);
}

/* ---------- start ---------- */
$('start').onclick = async () => {
  $('start').disabled = true; $('introMsg').textContent = 'Chargement…';
  try {
    await startAR();
    $('intro').hidden = true; setScanning(true);
  } catch (e) {
    $('start').disabled = false;
    $('introMsg').textContent = 'Impossible d’ouvrir la caméra. Autorise-la dans le navigateur, puis réessaie.';
    console.error(e);
  }
};
