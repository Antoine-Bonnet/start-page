import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MindARThree } from 'mindar-image-three';

const $ = (id) => document.getElementById(id);
const DATA = await (await fetch('data.json')).json();
const JETS = DATA.jets;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- orientation maths ----------
   Each model is put in a common frame: nose +X, left wing +Y, up +Z (matrix M, centre c).
   A "view" R maps that frame to the screen (x right, y down, depth into the page),
   exactly as the poster renderer did. three.js / MindAR use y up and z out of the page,
   so the pose to apply is D·R with D = diag(1,-1,-1). */
const m3 = (r) => new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1);
const D = m3([1, 0, 0, 0, -1, 0, 0, 0, -1]);
const qOf = (r) => new THREE.Quaternion().setFromRotationMatrix(D.clone().multiply(m3(r)));
const SIDE = [1, 0, 0, 0, 0, -1, 0, 1, 0];          // side view, nose right
const TOP = [0, 1, 0, 1, 0, 0, 0, 0, -1];           // from above, nose down
const BOTTOM = [0, 1, 0, -1, 0, 0, 0, 0, 1];        // from below, nose up
const SIDEB = [-1, 0, 0, 0, 0, -1, 0, -1, 0];       // other side, nose left
const KEYS = [BOTTOM, SIDE, TOP, SIDEB, BOTTOM].map(r => new THREE.Matrix4().multiplyMatrices(D, m3(r)));
const KQ = KEYS.map(m => new THREE.Quaternion().setFromRotationMatrix(m));
// u in [0,4): 0 below, 1 side, 2 above, 3 other side, 4 below again (a full loop)
function loopQuat(u) {
  u = ((u % 4) + 4) % 4; const i = Math.floor(u), f = u - i;
  return KQ[i].clone().slerp(KQ[i + 1], f);
}
const posterU = (t) => 2 * t;           // poster rows went from below (t=0) to above (t=1)
const rollQ = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(deg));

/* ---------- AR setup ---------- */
let mind, renderer, scene, camera;
const anchors = [];
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const modelCache = new Map();
const texLoader = new THREE.TextureLoader();

async function startAR() {
  mind = new MindARThree({
    container: $('ar'), imageTargetSrc: 'targets.mind', maxTrack: 1,
    uiLoading: 'no', uiScanning: 'no', uiError: 'yes',
    filterMinCF: 0.0001, filterBeta: 0.001, warmupTolerance: 3, missTolerance: 12
  });
  ({ renderer, scene, camera } = mind);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene.add(new THREE.HemisphereLight(0xf4f0e6, 0x223044, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-1, 2, 3); scene.add(sun);
  scene.add(camera);
  JETS.forEach((jet, idx) => {
    const a = mind.addAnchor(idx);
    a.onTargetFound = () => onFound(idx);
    a.onTargetLost = () => onLost(idx);
    anchors.push(a);
  });
  await mind.start();
  renderer.setAnimationLoop(tick);
}

/* ---------- the stage: one jet at a time ---------- */
const S = { idx: -1, step: 0, t0: 0, busy: false, frozen: false };
let stage = null;   // { root, pose, scaled, outline, model, colorMats, origMats, burner }

function makeStage(idx) {
  const jet = JETS[idx], pl = jet.place, o = jet.orient;
  const root = new THREE.Group();                // lives on the anchor (or frozen in world space)
  root.position.set(pl.cx, pl.cy, 0);
  const outline = new THREE.Mesh(new THREE.PlaneGeometry(pl.ow, pl.oh),
    new THREE.MeshBasicMaterial({ map: texLoader.load(`outline/${jet.key}.png`), transparent: true, depthWrite: false, opacity: 0 }));
  outline.position.z = 0.002;
  root.add(outline);
  const pose = new THREE.Group(); pose.position.z = 0.02; root.add(pose);
  const scaled = new THREE.Group(); pose.add(scaled);
  const s = (Math.max(pl.w, pl.h) * 0.95) / Math.max(o.L, o.span);
  scaled.scale.setScalar(s);
  const fix = new THREE.Group();                 // glTF -> common frame (M, then centre)
  fix.matrixAutoUpdate = false;
  fix.matrix.copy(m3(o.M)).setPosition(new THREE.Vector3(-o.c[0], -o.c[1], -o.c[2]));
  scaled.add(fix);
  const burner = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffb347, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  burner.position.set(-o.L * 0.5, 0, 0); burner.scale.setScalar(o.span * 0.35); scaled.add(burner);
  pose.visible = false;
  return { root, pose, scaled, fix, outline, burner, jet, s };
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

async function loadModel(key) {
  if (!modelCache.has(key)) modelCache.set(key, loader.loadAsync(`models/${key}.glb`));
  const gltf = await modelCache.get(key);
  return gltf.scene.clone(true);
}

function paint(model, color) {
  const orig = [], flat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.25 });
  model.traverse(n => { if (n.isMesh) { orig.push([n, n.material]); n.material = flat; } });
  return orig;
}

/* ---------- once found, the jet leaves the poster and comes to the middle of the screen ---------- */
function detach() {
  const r = stage.root;
  r.updateWorldMatrix(true, false);
  r.matrixAutoUpdate = true;
  camera.attach(r);                               // keeps its on-screen place as the starting point
  const pl = stage.jet.place;
  const d = 1000, h = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), w = h * camera.aspect;
  const size = Math.min(w * 0.82, h * 0.42);
  stage.from = { p: r.position.clone(), q: r.quaternion.clone(), s: r.scale.x };
  stage.to = { p: new THREE.Vector3(0, h * 0.17, -d), q: new THREE.Quaternion(), s: size / Math.max(pl.w, pl.h) };
  stage.detached = true; S.frozen = false;
}
function settle(k) {
  const r = stage.root, a = stage.from, b = stage.to;
  r.position.lerpVectors(a.p, b.p, k);
  r.quaternion.slerpQuaternions(a.q, b.q, k);
  r.scale.setScalar(a.s + (b.s - a.s) * k);
}

/* ---------- events from the tracker ---------- */
async function onFound(idx) {
  if (S.busy && stage && stage.detached) return;   // already floating in front of the camera
  if (S.busy && S.idx === idx && S.frozen) {     // came back to the same jet: re-attach to the poster
    reattach(idx); return;
  }
  if (S.busy) return;                            // already showing another jet
  S.busy = true; S.idx = idx; S.frozen = false; S.answered = false; S.good = false;
  const jet = JETS[idx], col = DATA.countries[jet.country];
  $('scanUI').hidden = true;
  $('chip').hidden = false; $('chip').textContent = `${col.name.toUpperCase()} · N°${(idx % 8) + 1}`;
  $('chip').style.background = col.color;
  toast('Avion repéré !');
  stage = makeStage(idx);
  anchors[idx].group.add(stage.root);
  go(1);
  try {
    const model = await loadModel(jet.key);
    stage.model = model; stage.orig = paint(model, col.color);
    stage.flat = []; model.traverse(n => { if (n.isMesh) stage.flat.push([n, n.material]); });
    stage.fix.add(model);
  } catch (e) { toast('Modèle indisponible'); }
}

function onLost(idx) {
  if (!S.busy || S.idx !== idx || !stage || stage.detached || S.step >= 8) return;
  // keep the jet where it was: move it from the anchor to world space
  stage.root.updateWorldMatrix(true, false);
  const m = stage.root.matrixWorld.clone();
  scene.add(stage.root);
  stage.root.matrixAutoUpdate = false; stage.root.matrix.copy(m);
  S.frozen = true;
}
function reattach(idx) {
  stage.root.matrixAutoUpdate = true;
  const pl = JETS[idx].place; stage.root.position.set(pl.cx, pl.cy, 0); stage.root.quaternion.identity(); stage.root.scale.setScalar(1);
  anchors[idx].group.add(stage.root); S.frozen = false;
}

/* ---------- the story, step by step ---------- */
// 1 outline · 2 loop in poster colour · 3 quiz · 4 reveal name · 5 performance · 6 barrel roll · 7 combat · 8 fly-by
const STEPS = 7;
function go(step) {
  S.step = step; S.t0 = performance.now();
  const jet = JETS[S.idx];
  if (step === 1 || step === 2) hideSheet();
  if (step === 3) showQuiz(jet);
  if (step === 4) { reveal(); showSheet(nameHTML(jet)); }
  if (step === 5) showSheet(perfHTML(jet));
  if (step === 6) showSheet(rollHTML(jet));
  if (step === 7) showSheet(combatHTML(jet), true);
  if (step === 8) { hideSheet(); startFlyby(); }
}
$('next').onclick = () => { if (S.step >= 4 && S.step < 7) go(S.step + 1); };

function showSheet(html, last = false) {
  $('sheetBody').innerHTML = html;
  $('dots').innerHTML = Array.from({ length: STEPS - 1 }, (_, i) => `<i class="${i < S.step - 1 ? 'on' : ''}"></i>`).join('');
  $('next').hidden = last;
  $('sheet').hidden = false;
  const again = $('again'); if (again) again.onclick = () => go(8);
  const replay = $('replay'); if (replay) replay.onclick = () => { unreveal(); go(2); };
}
function reveal() { if (stage && stage.orig && !stage.real) { stage.orig.forEach(([n, m]) => n.material = m); stage.real = true; } }
function unreveal() { if (stage && stage.real) { stage.flat.forEach(([n, m]) => n.material = m); stage.real = false; } }

/* ---------- the quiz: 6 look-alikes, one try ---------- */
let score = { ok: 0, n: 0 };
try { score = JSON.parse(localStorage.getItem('devine-score')) || score; } catch (e) { }
const saveScore = () => { try { localStorage.setItem('devine-score', JSON.stringify(score)); } catch (e) { } };
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; }
function showQuiz(j) {
  const opts = shuffle([j.quiz.answer, ...j.quiz.decoys]);
  $('sheetBody').innerHTML = `<div class="kicker">QUEL EST CET AVION ? · UN SEUL ESSAI</div>
    <div class="quiz">${opts.map((o, i) => `<button class="opt" data-i="${i}">${esc(o)}</button>`).join('')}</div>
    <div class="kicker" style="text-align:right">SCORE ${score.ok}/${score.n}</div>`;
  $('dots').innerHTML = ''; $('next').hidden = true; $('sheet').hidden = false;
  $('sheetBody').querySelectorAll('.opt').forEach(b => b.onclick = () => {
    const pick = opts[+b.dataset.i], good = pick === j.quiz.answer;
    if (!S.answered) { score.n++; if (good) score.ok++; saveScore(); }
    S.answered = true; S.good = good;
    $('sheetBody').querySelectorAll('.opt').forEach(x => {
      x.disabled = true;
      const o = opts[+x.dataset.i];
      if (o === j.quiz.answer) x.classList.add('right'); else if (x === b) x.classList.add('wrong');
    });
    toast(good ? 'Bien vu, pilote !' : 'Raté !');
    setTimeout(() => go(4), 1600);
  });
}

function hideSheet() { $('sheet').hidden = true; }

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function nameHTML(j) {
  const verdict = S.good ? '<span class="ok">✓ TROUVÉ</span>' : '<span class="ko">✗ RATÉ</span>';
  return `<div class="kicker">C’ÉTAIT… ${verdict} · SCORE ${score.ok}/${score.n}</div><div class="name">${esc(j.name.toUpperCase())}</div>
  <div class="sub">${esc(j.maker)}</div><div class="subi">Premier vol en ${j.first} · ${esc(j.role)}</div>`;
}
function perfHTML(j) {
  const c = (k, v, s, d) => `<div class="card" style="animation-delay:${d}s"><div class="k">${k}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div>`;
  return `<div class="kicker">PERFORMANCES</div><div class="grid">
    ${c('VITESSE MAX', j.speed, j.speedSub, .2)}${c('EMPORT', j.payload, j.payloadSub, .35)}
    ${c('CANON', j.gun, j.gunSub, .5)}${c('EMPREINTE RADAR', j.rcs, 'estimation non officielle', .65)}</div>
    <div class="card" style="animation-delay:.8s"><div class="k">VU PAR UN RADAR, IL RESSEMBLE À…</div>
    <div class="gauge"><i style="left:calc(${(j.rcsLog * 100).toFixed(1)}% - 2px)"></i></div>
    <div class="gl"><span>un insecte (furtif)</span><span>un gros avion</span></div></div>`;
}
function rollHTML(j) {
  return `<div class="kicker">VOLTIGE</div><div class="h2">Tonneau barriqué</div>
  <p class="p">Il roule sur lui-même en décrivant une spirale, comme s’il volait à l’intérieur d’un tonneau. Les pilotes s’en servent pour faire dépasser un poursuivant.</p>`;
}
function combatHTML(j) {
  const tl = j.conflicts.length ? j.conflicts.map(([y, n]) => `<div><b>${esc(y)}</b><span>${esc(n)}</span></div>`).join('')
    : '<div><span>Jamais engagé au combat.</span></div>';
  return `<div class="kicker">AU COMBAT</div><div class="tl">${tl}</div>
  <div class="loss"><div class="row"><div><div class="k kicker">CONSTRUITS</div><div class="big">${esc(j.built)}</div></div></div>
  <p class="p" style="font-size:16px">${esc(j.lossText)}</p></div>
  <div class="btns"><button id="again" class="btn primary" style="flex:1">SCANNER UN AUTRE AVION</button><button id="replay" class="btn ghost">REVOIR</button></div>`;
}

let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 1800); }

/* ---------- animation ---------- */
const ease = (x) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const tmpQ = new THREE.Quaternion();

function tick() {
  const now = performance.now(), el = (now - S.t0) / 1000;
  if (stage && S.busy) {
    const jet = stage.jet, u0 = posterU(jet.place.t), uI3 = posterU(0.72 * 2 / 7);
    const { pose, outline } = stage;
    if (S.step === 1) {                               // outline lights up and pulses
      outline.material.opacity = clamp01(el / 0.4) * (0.75 + 0.25 * Math.sin(el * 9));
      if (el > 1.4 && stage.model) go(2);
    }
    if (S.step === 2) {                               // jet lifts off in poster colours and loops
      outline.material.opacity = Math.max(0, 1 - el / 0.6);
      pose.visible = true;
      if (!stage.detached) detach();
      settle(ease(clamp01(el / 1.1)));
      const lift = ease(clamp01(el / 0.8));
      pose.position.z = 0.02 + 0.25 * lift;
      pose.scale.setScalar(0.9 + 0.1 * lift);
      const loop = REDUCE ? 0 : ease(clamp01((el - 0.6) / 4.2)) * 4;
      pose.quaternion.copy(loopQuat(u0 + loop));
      if (el > 5.4) go(3);
    }
    if (S.step === 3) {                               // quiz: keeps turning slowly, still in poster colour
      pose.quaternion.copy(loopQuat(u0 + (REDUCE ? 0 : el * 0.25)));
      pose.position.z = 0.27;
    }
    if (S.step === 4) { pose.quaternion.slerp(loopQuat(u0), 0.08); pose.position.z = 0.27 + 0.02 * Math.sin(el * 1.5); }
    if (S.step === 5) {                               // turn to the 3rd-row pose
      const k = ease(clamp01(el / 1.4));
      pose.quaternion.copy(loopQuat(u0 + (uI3 - u0) * k));
    }
    if (S.step === 6) {                               // barrel roll on a small spiral
      const p = REDUCE ? 0 : (el % 2.6) / 2.6, a = p * Math.PI * 2;
      tmpQ.copy(loopQuat(1)).multiply(rollQ(p * 360));
      pose.quaternion.copy(tmpQ);
      pose.position.set(0.18 * Math.sin(a), 0.12 * (1 - Math.cos(a)), 0.27 + 0.08 * Math.sin(a));
    }
    if (S.step === 7) { pose.position.set(0, 0, 0.27); pose.quaternion.copy(loopQuat(1 + 0.15 * Math.sin(el * 0.8))); }
    if (S.step === 8) flybyTick(el);
  }
  renderer.render(scene, camera);
}

/* ---------- closing: the jet comes from bottom-right, skims over the camera with a half roll, and blasts off ---------- */
const SCR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(35));
// MindAR's camera works in pixels (an anchor's unit is the target width, ~500 px), hence U
const U = 600;
const P0 = new THREE.Vector3(1.4, -2.6, -5.5).multiplyScalar(U), P1 = new THREE.Vector3(0.25, 0.1, -1.7).multiplyScalar(U), P2 = new THREE.Vector3(-1.2, 3.2, 0.6).multiplyScalar(U);
function startFlyby() {
  // move the jet into camera space
  if (!stage.model) { endFlyby(); return; }
  camera.add(stage.root);
  stage.root.matrixAutoUpdate = true; stage.root.position.set(0, 0, 0); stage.root.quaternion.identity(); stage.root.scale.setScalar(1);
  stage.outline.visible = false;
  stage.scaled.scale.setScalar(1.6 * U / Math.max(stage.jet.orient.L, stage.jet.orient.span));
  stage.pose.scale.setScalar(1);
  stage.burner.material.opacity = 0;
}
function flybyTick(el) {
  const T = 2.4, k = clamp01((el - 0.2) / T), e = k * k * (1.6 - 0.6 * k); // speeds up as it goes
  const a = P0.clone().lerp(P1, e), b = P1.clone().lerp(P2, e);
  stage.pose.position.copy(a.lerp(b, e));
  const half = ease(clamp01((e - 0.25) / 0.6)) * 180;  // half barrel roll near the camera
  stage.pose.quaternion.copy(SCR).multiply(KQ[0]).multiply(rollQ(half));
  stage.burner.material.opacity = clamp01(e * 3) * (0.8 + 0.2 * Math.sin(el * 60));
  if (el > T + 0.4) endFlyby();
}
function endFlyby() {
  if (stage) stage.root.removeFromParent();
  stage = null; S.busy = false; S.idx = -1; S.step = 0;
  $('chip').hidden = true; $('scanUI').hidden = false; hideSheet();
  toast('À toi : vise le suivant !');
}

/* ---------- start ---------- */
$('start').onclick = async () => {
  $('start').disabled = true; $('introMsg').textContent = 'Chargement…';
  try {
    await startAR();
    $('intro').hidden = true; $('scanUI').hidden = false;
  } catch (e) {
    $('start').disabled = false;
    $('introMsg').textContent = 'Impossible d’ouvrir la caméra. Autorise-la dans le navigateur, puis réessaie.';
    console.error(e);
  }
};
