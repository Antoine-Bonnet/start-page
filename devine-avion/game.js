// VINCENT vs LES MUTINES — cartoon arcade game shown after the riddle.
// Level 1: the Mutines (slow little drones, slow munitions). Level 2: the Poop Spreader flees across a mini Europe.
// Then: lock, Street-Fighter super move (hypersonic cruise missile), Champs-Élysées parade, sunset with A321neo escort.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const W = 10;                    // world units per map unit
const ALT = 7;                   // flight altitude
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a)*t;
const ease = (x) => x < .5 ? 4*x*x*x : 1 - Math.pow(-2*x + 2, 3)/2;
const rnd = (a, b) => a + Math.random()*(b - a);

/* ---------------- toon look ---------------- */
const GRAD = (() => { const t = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 200, 200, 200, 255, 255, 255, 255, 255]), 3, 1); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: GRAD, ...extra });
const INK = new THREE.Color(0x15172a);
function outline(root, thick = 0.06) {
  root.updateMatrixWorld(true);
  const ws = new THREE.Vector3(), add = [];
  root.traverse(n => { if (n.isMesh && !n.userData.noOutline && !n.userData.isHull) add.push(n); });
  for (const n of add) {
    const g = n.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    const mg = mergeVertices(g, 1e-4); mg.computeVertexNormals();
    n.getWorldScale(ws);
    const hull = new THREE.Mesh(mg, new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { k: { value: thick/Math.max(1e-6, ws.x) }, c: { value: INK } },
      vertexShader: 'uniform float k; void main(){ vec3 p = position + normalize(normal)*k; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }',
      fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c,1.0); }' }));
    hull.userData.isHull = true; hull.raycast = () => { };
    n.add(hull);
  }
  return root;
}
function mesh(geo, color, opts) { const m = new THREE.Mesh(geo, toon(color, opts)); return m; }

/* ---------------- text sprites ---------------- */
function textSprite(text, { size = 64, color = '#fff', stroke = '#15172a', font = 'Bangers', scale = 1 } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = `${size}px ${font}, Impact, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + size; c.width = w; c.height = size*1.6;
  g.font = `${size}px ${font}, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = size*0.16; g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(text, w/2, c.height/2);
  g.fillStyle = color; g.fillText(text, w/2, c.height/2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(w/c.height*scale, scale, 1); return s;
}

/* ---------------- props built from primitives ---------------- */
function mutine() {                       // little red drone with angry eyes
  const g = new THREE.Group();
  const body = mesh(new THREE.CapsuleGeometry(0.35, 1.0, 6, 12), 0xd8343f); body.rotation.x = Math.PI/2; g.add(body);
  const wing = mesh(new THREE.BoxGeometry(2.4, 0.08, 0.6), 0x2a2a3a); wing.position.z = 0.1; g.add(wing);
  const fin = mesh(new THREE.BoxGeometry(0.08, 0.6, 0.45), 0x2a2a3a); fin.position.set(0, 0.35, 0.55); g.add(fin);
  for (const s of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.13, 10, 8), 0xffffff); eye.position.set(0.14*s, 0.12, -0.72); g.add(eye);
    const pupil = mesh(new THREE.SphereGeometry(0.06, 8, 6), 0x111111); pupil.position.set(0.14*s, 0.13, -0.83); pupil.userData.noOutline = true; g.add(pupil);
    const brow = mesh(new THREE.BoxGeometry(0.22, 0.04, 0.04), 0x111111); brow.position.set(0.14*s, 0.27, -0.8); brow.rotation.z = 0.5*s; g.add(brow);
  }
  return outline(g, 0.04);
}
function poopSwirl(color = 0x7a4a26) {
  const g = new THREE.Group();
  [[0.62, 0], [0.47, 0.32], [0.32, 0.6]].forEach(([r, y]) => { const t = mesh(new THREE.TorusGeometry(r, r*0.42, 10, 20), color); t.rotation.x = Math.PI/2; t.position.y = y; g.add(t); });
  const tip = mesh(new THREE.ConeGeometry(0.22, 0.45, 12), color); tip.position.y = 0.88; tip.rotation.z = 0.3; g.add(tip);
  for (const s of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(0.12, 10, 8), 0xffffff); e.position.set(0.16*s, 0.36, 0.5); g.add(e);
    const p = mesh(new THREE.SphereGeometry(0.055, 8, 6), 0x111111); p.position.set(0.16*s, 0.36, 0.61); p.userData.noOutline = true; g.add(p); }
  return g;
}
function poopSpreader() {                 // the boss: fat brown cargo plane with a poop on its back
  const g = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(1, 20, 14), 0x8a5a2b); body.scale.set(1.25, 1.1, 3.1); g.add(body);
  const belly = mesh(new THREE.SphereGeometry(1, 16, 12), 0xd9b48a); belly.scale.set(1.0, 0.75, 2.6); belly.position.y = -0.35; g.add(belly);
  const wing = mesh(new THREE.BoxGeometry(8.5, 0.22, 1.5), 0x6b4220); wing.position.set(0, 0.1, 0.2); g.add(wing);
  const tail = mesh(new THREE.BoxGeometry(3.4, 0.16, 0.9), 0x6b4220); tail.position.set(0, 0.4, 2.8); g.add(tail);
  const fin = mesh(new THREE.BoxGeometry(0.16, 1.6, 1.1), 0x6b4220); fin.position.set(0, 1.2, 2.7); g.add(fin);
  const props = [];
  for (const s of [-1, 1]) {
    const eng = mesh(new THREE.CylinderGeometry(0.42, 0.5, 1.6, 14), 0x4a2c14); eng.rotation.x = Math.PI/2; eng.position.set(2.6*s, -0.15, -0.2); g.add(eng);
    const prop = mesh(new THREE.BoxGeometry(2.2, 0.12, 0.06), 0x222222); prop.position.set(2.6*s, -0.15, -1.05); prop.userData.noOutline = true; g.add(prop); props.push(prop);
    const eye = mesh(new THREE.SphereGeometry(0.33, 14, 10), 0xffffff); eye.position.set(0.48*s, 0.42, -2.75); g.add(eye);
    const pup = mesh(new THREE.SphereGeometry(0.15, 10, 8), 0x111111); pup.position.set(0.48*s, 0.42, -3.06); pup.userData.noOutline = true; g.add(pup);
    const brow = mesh(new THREE.BoxGeometry(0.6, 0.1, 0.1), 0x2a1608); brow.position.set(0.48*s, 0.85, -2.9); brow.rotation.z = -0.45*s; g.add(brow);
  }
  const grin = mesh(new THREE.TorusGeometry(0.55, 0.07, 6, 16, Math.PI), 0x2a1608); grin.position.set(0, -0.2, -3.0); grin.rotation.set(0, 0, Math.PI); g.add(grin);
  const poo = poopSwirl(0x6e3f1c); poo.scale.setScalar(1.6); poo.position.set(0, 0.95, 0.6); poo.rotation.y = Math.PI; g.add(poo);
  outline(g, 0.07); g.userData.props = props;
  return g;
}
function coffee(kind) {                   // espresso or cappuccino with little wings
  const g = new THREE.Group();
  const big = kind === 'cappuccino';
  const cup = mesh(new THREE.CylinderGeometry(big ? 0.75 : 0.5, big ? 0.55 : 0.4, big ? 0.9 : 0.6, 16), 0xffffff); g.add(cup);
  const top = mesh(new THREE.CylinderGeometry(big ? 0.7 : 0.46, big ? 0.7 : 0.46, 0.06, 16), big ? 0xf3e2c7 : 0x4a2812); top.position.y = big ? 0.43 : 0.29; g.add(top);
  if (big) { const heart = mesh(new THREE.SphereGeometry(0.2, 10, 8), 0xb07a4a); heart.scale.set(1, 0.2, 0.8); heart.position.y = 0.48; heart.userData.noOutline = true; g.add(heart); }
  const handle = mesh(new THREE.TorusGeometry(0.22, 0.07, 6, 12), 0xffffff); handle.position.x = big ? 0.8 : 0.55; g.add(handle);
  const saucer = mesh(new THREE.CylinderGeometry(big ? 1.0 : 0.75, big ? 0.9 : 0.65, 0.08, 20), 0xffffff); saucer.position.y = big ? -0.47 : -0.32; g.add(saucer);
  for (const s of [-1, 1]) { const w = mesh(new THREE.SphereGeometry(0.5, 10, 6), 0xfff6d8); w.scale.set(1.4, 0.18, 0.7); w.position.set(s*(big ? 1.3 : 1.0), 0.1, 0); w.rotation.z = 0.4*s; g.add(w); }
  const label = textSprite(big ? 'CAPPUCCINO' : 'ESPRESSO', { size: 48, color: '#ffd23f', scale: 0.7 }); label.position.y = 1.4; g.add(label);
  outline(g, 0.05); return g;
}
function a321(livery = 0x1d4e9e) {        // simple A321neo for the escort
  const g = new THREE.Group();
  const f = mesh(new THREE.CapsuleGeometry(0.42, 5.6, 8, 16), 0xf5f6f8); f.rotation.x = Math.PI/2; g.add(f);
  const w = mesh(new THREE.BoxGeometry(7.4, 0.1, 1.2), 0xe8eaee); w.position.set(0, -0.15, 0.1); w.rotation.y = 0; g.add(w);
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.CylinderGeometry(0.32, 0.3, 1.1, 14), livery); e.rotation.x = Math.PI/2; e.position.set(1.4*s, -0.5, -0.4); g.add(e);
    const tip = mesh(new THREE.BoxGeometry(0.06, 0.5, 0.4), livery); tip.position.set(3.7*s, 0.1, 0.3); g.add(tip);
  }
  const fin = mesh(new THREE.BoxGeometry(0.1, 1.7, 1.3), livery); fin.position.set(0, 1.0, 2.7); g.add(fin);
  const st = mesh(new THREE.BoxGeometry(2.8, 0.08, 0.8), 0xe8eaee); st.position.set(0, 0.2, 2.9); g.add(st);
  const cock = mesh(new THREE.BoxGeometry(0.5, 0.12, 0.2), 0x1a2238); cock.position.set(0, 0.25, -3.05); cock.userData.noOutline = true; g.add(cock);
  return outline(g, 0.05);
}
function landmark(city) {
  const g = new THREE.Group(); const stone = 0xf1e3c2;
  if (city === 'Paris') {
    for (let i = 0; i < 4; i++) { const leg = mesh(new THREE.BoxGeometry(0.35, 3.2, 0.35), 0x8a6a4a); const a = i*Math.PI/2 + Math.PI/4; leg.position.set(Math.cos(a)*0.9, 1.4, Math.sin(a)*0.9); leg.rotation.set(Math.sin(a)*0.28, 0, -Math.cos(a)*0.28); g.add(leg); }
    const deck = mesh(new THREE.BoxGeometry(1.5, 0.2, 1.5), 0x8a6a4a); deck.position.y = 2.6; g.add(deck);
    const spire = mesh(new THREE.ConeGeometry(0.55, 4.2, 4), 0x8a6a4a); spire.position.y = 4.8; g.add(spire);
  } else if (city === 'Rome') {
    const ring = mesh(new THREE.CylinderGeometry(2.2, 2.2, 1.6, 24, 1, true), stone, { side: THREE.DoubleSide }); ring.position.y = 0.8; g.add(ring);
    const broke = mesh(new THREE.BoxGeometry(1.2, 0.6, 0.6), stone); broke.position.set(1.6, 1.8, 0.9); g.add(broke);
  } else if (city === 'Madrid') {
    const pal = mesh(new THREE.BoxGeometry(3.2, 1.4, 2), stone); pal.position.y = 0.7; g.add(pal);
    const dome = mesh(new THREE.SphereGeometry(0.7, 14, 10, 0, Math.PI*2, 0, Math.PI/2), 0x6aa6c8); dome.position.y = 1.4; g.add(dome);
  } else if (city === 'Berlin') {
    for (let i = -2; i <= 2; i++) { const col = mesh(new THREE.CylinderGeometry(0.16, 0.16, 2, 10), stone); col.position.set(i*0.7, 1, 0); g.add(col); }
    const top = mesh(new THREE.BoxGeometry(3.6, 0.6, 0.8), stone); top.position.y = 2.3; g.add(top);
    const quad = mesh(new THREE.BoxGeometry(0.8, 0.6, 0.5), 0x3f8f6a); quad.position.y = 2.9; g.add(quad);
  } else if (city === 'Varsovie') {
    [[2, 1.4], [1.4, 1.4], [0.9, 1.6], [0.5, 1.4]].reduce((y, [w, h]) => { const b = mesh(new THREE.BoxGeometry(w, h, w), stone); b.position.y = y + h/2; g.add(b); return y + h; }, 0);
    const sp = mesh(new THREE.ConeGeometry(0.2, 1.6, 6), stone); sp.position.y = 6.6; g.add(sp);
  } else if (city === 'Londres') {
    const t = mesh(new THREE.BoxGeometry(1, 5, 1), 0xd6b878); t.position.y = 2.5; g.add(t);
    for (const [x, z, ry] of [[0, 0.52, 0], [0, -0.52, Math.PI], [0.52, 0, Math.PI/2], [-0.52, 0, -Math.PI/2]]) {
      const face = mesh(new THREE.CircleGeometry(0.34, 18), 0xffffff); face.position.set(x, 4.1, z); face.rotation.y = ry; face.userData.noOutline = true; g.add(face);
    }
    const roof = mesh(new THREE.ConeGeometry(0.75, 1.8, 4), 0x3b4a5a); roof.position.y = 5.9; roof.rotation.y = Math.PI/4; g.add(roof);
  }
  outline(g, 0.05);
  const lab = textSprite(city.toUpperCase(), { size: 56, color: '#fff', scale: 1.3 }); lab.position.y = 8.2; g.add(lab);
  return g;
}

/* ---------------- the game ---------------- */
export async function startGame({ jet, country, onEnd, vincentSrc = 'game/vincent.jpg', root = document.body }) {
  const ui = document.createElement('div'); ui.id = 'game'; root.appendChild(ui);
  ui.innerHTML = `
    <canvas id="gcv"></canvas>
    <div class="ghud" hidden><div class="gl"><span id="glvl"></span><span id="gobj"></span></div><div class="gr"><span id="ghearts"></span><span id="gboost"></span></div></div>
    <div id="gcities" class="gcities" hidden></div>
    <div id="greticle" class="greticle" hidden><i></i><b>LOCK</b></div>
    <div id="gmsg" class="gmsg" hidden></div>
    <div id="gstick" class="gstick" hidden><i></i></div>
    <button id="gfire" class="gfire" hidden>FEU</button>
    <div id="gbars" class="gbars"><i></i><i></i></div>
    <div id="gflash" class="gflash"></div>
    <div id="gvs" class="gvs" hidden></div>
    <div id="gsuper" class="gsuper" hidden></div>
    <div id="gend" class="gend" hidden></div>`;
  const $ = (id) => ui.querySelector('#' + id);
  const renderer = new THREE.WebGLRenderer({ canvas: $('gcv'), antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
  const resize = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();
  let scene = new THREE.Scene();
  const clock = new THREE.Clock();
  let alive = true, update = () => { };
  const loop = () => { if (!alive) return; requestAnimationFrame(loop); const dt = Math.min(0.05, clock.getDelta()); update(dt); renderer.render(scene, camera); };
  loop();

  // ---- player jet (cartoon bake: nose +X, left +Y, up +Z, length 10) ----
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gl = await loader.loadAsync(`game/jets/${jet.key}.glb`);
  const jetModel = new THREE.Group();
  const inner = gl.scene; inner.traverse(n => { if (n.isMesh) { n.geometry.computeVertexNormals(); n.material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRAD }); } });
  const conv = new THREE.Group(); conv.matrixAutoUpdate = false;
  conv.matrix.set(0, -1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, 0, 0, 0, 1);   // nose -> -Z, up -> +Y
  conv.add(inner); jetModel.add(conv); jetModel.scale.setScalar(0.16);
  outline(jetModel, 0.035);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.6, 12), new THREE.MeshBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.85 }));
  flame.rotation.x = -Math.PI/2; flame.position.z = 0.16*5 + 0.7; jetModel.add(flame);
  const player = new THREE.Group(); player.add(jetModel); player.rotation.order = 'YXZ';

  // ---- shared state & input ----
  const S = { hdg: 0, speed: 14, boost: 0, hearts: 5, turn: 0, fire: false, god: false, lockT: 0, target: null, autoT: 0 };
  const input = { x: 0, active: false, keys: {} };
  const stick = $('gstick');
  const onDown = (e) => { if (e.target.closest('.gfire,.gend button,.gvs button')) return; input.active = true; input.x0 = e.clientX; input.x = 0; stick.hidden = false; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; };
  const onMove = (e) => { if (!input.active) return; input.x = clamp((e.clientX - input.x0)/70, -1, 1); stick.querySelector('i').style.transform = `translateX(${input.x*34}px)`; };
  const onUp = () => { input.active = false; input.x = 0; stick.hidden = true; };
  ui.addEventListener('pointerdown', onDown); addEventListener('pointermove', onMove); addEventListener('pointerup', onUp);
  const kd = (e) => { input.keys[e.key] = true; secretKeys(e.key); }, ku = (e) => { input.keys[e.key] = false; };
  addEventListener('keydown', kd); addEventListener('keyup', ku);
  $('gfire').addEventListener('pointerdown', (e) => { e.stopPropagation(); S.fire = true; });

  // ---- secret: the ICON mode (triple-tap Vincent on the VS screen, ↑↑↓↓ on a keyboard, or 5 taps on the level name) ----
  let code = [];
  function secretKeys(k) { code.push(k); code = code.slice(-4); if (code.join() === 'ArrowUp,ArrowUp,ArrowDown,ArrowDown') activateIcon(); }
  let taps = 0, tapT = 0;
  $('glvl').addEventListener('pointerdown', (e) => { e.stopPropagation(); const t = performance.now(); taps = t - tapT < 600 ? taps + 1 : 1; tapT = t; if (taps >= 5) activateIcon(); });
  let iconCb = null;
  function activateIcon() { if (S.god) return; S.god = true; flash('#ffd23f'); say('MODE ICÔNE', 1400); iconCb && iconCb(); }

  // ---- helpers for overlays ----
  function say(html, ms = 1800, cls = '') {
    const m = $('gmsg'); m.className = 'gmsg ' + cls; m.innerHTML = html; m.hidden = false;
    clearTimeout(m._t); if (ms) m._t = setTimeout(() => m.hidden = true, ms);
  }
  function flash(color = '#fff') { const f = $('gflash'); f.style.background = color; f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); }
  const bars = (on) => $('gbars').classList.toggle('on', on);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  function hud(on) { ui.querySelector('.ghud').hidden = !on; $('gfire').hidden = !on; }
  function hearts() { $('ghearts').textContent = '♥'.repeat(S.hearts) + '♡'.repeat(5 - S.hearts); $('gboost').textContent = S.boost > 0 ? '☕ TURBO' : ''; }

  // ---- VS screen (Street Fighter style) ----
  const vincentImg = await new Promise(res => { const im = new Image(); im.onload = () => res(vincentSrc); im.onerror = () => res(null); im.src = vincentSrc; });
  const vincentFace = vincentImg ? `<img src="${vincentImg}" alt="Vincent">` : `<div class="helmet"><i></i></div>`;
  function vs(left, right, rightFace, sub) {
    return new Promise(resolve => {
      const v = $('gvs'); v.hidden = false;
      v.innerHTML = `<div class="side l"><div class="face" id="gvface">${vincentFace}</div><div class="nm">${left}</div></div>
        <div class="vsw">VS</div>
        <div class="side r"><div class="face">${rightFace}</div><div class="nm">${right}</div></div>
        <div class="sub">${sub}</div><button class="gbtn">C’EST PARTI !</button>`;
      let n = 0, t0 = 0;
      v.querySelector('#gvface').addEventListener('pointerdown', (e) => { e.stopPropagation(); const t = performance.now(); n = t - t0 < 700 ? n + 1 : 1; t0 = t; if (n >= 3) activateIcon(); });
      v.querySelector('button').onclick = (e) => { e.stopPropagation(); v.hidden = true; resolve(); };
    });
  }

  // ---- world: mini Europe ----
  const MAP = await (await fetch('game/map.json')).json();
  const mapTex = await new THREE.TextureLoader().loadAsync('game/map.jpg'); mapTex.colorSpace = THREE.SRGBColorSpace; mapTex.anisotropy = 4;
  const city = (name) => { const [x, y] = MAP.cities[name]; return new THREE.Vector3(x*W, 0, -y*W); };
  function europe() {
    const s = new THREE.Scene();
    s.background = new THREE.Color(0x8fd3ff); s.fog = new THREE.Fog(0x8fd3ff, 120, 320);
    s.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.5)); const sun = new THREE.DirectionalLight(0xffffff, 2.0); sun.position.set(40, 80, 30); s.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP.size[0]*W, MAP.size[1]*W), new THREE.MeshBasicMaterial({ map: mapTex }));
    ground.rotation.x = -Math.PI/2; s.add(ground);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshBasicMaterial({ color: 0x55b2ea })); sea.rotation.x = -Math.PI/2; sea.position.y = -0.05; s.add(sea);
    const lm = {}; for (const c of Object.keys(MAP.cities)) { const l = landmark(c); l.position.copy(city(c)); s.add(l); lm[c] = l; }
    // a few puffy cartoon clouds
    for (let i = 0; i < 26; i++) {
      const cl = new THREE.Group();
      for (let k = 0; k < 4; k++) { const p = mesh(new THREE.SphereGeometry(rnd(1.2, 2.4), 10, 8), 0xffffff); p.position.set(k*1.6 - 2.4, rnd(-0.3, 0.5), rnd(-0.6, 0.6)); cl.add(p); }
      cl.position.set(rnd(-120, 120), rnd(11, 16), rnd(-120, 120)); s.add(cl);
    }
    return { s, lm };
  }

  // chase camera
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  function chase(dt, back = 4.2, up = 1.6, k = 4) {
    const fwd = new THREE.Vector3(Math.sin(S.hdg), 0, -Math.cos(S.hdg));
    const want = player.position.clone().addScaledVector(fwd, -back).add(new THREE.Vector3(0, up, 0));
    camPos.lerp(want, 1 - Math.exp(-k*dt)); camera.position.copy(camPos);
    camLook.lerp(player.position.clone().addScaledVector(fwd, 6), 1 - Math.exp(-k*dt)); camera.lookAt(camLook);
  }
  function fly(dt, bounds = 125) {
    let tx = input.x + (input.keys.ArrowRight || input.keys.d ? 1 : 0) - (input.keys.ArrowLeft || input.keys.a ? 1 : 0);
    tx = clamp(tx, -1, 1);
    const p = player.position;
    if (Math.abs(p.x) > bounds || Math.abs(p.z) > bounds) {   // turn back towards the middle
      const want = Math.atan2(-p.x, p.z); let d = want - S.hdg; d = Math.atan2(Math.sin(d), Math.cos(d)); tx = clamp(d*2, -1, 1);
    }
    S.turn = lerp(S.turn, tx, 1 - Math.exp(-6*dt));
    S.hdg += S.turn*1.5*dt;
    S.boost = Math.max(0, S.boost - dt);
    const sp = S.speed + (S.boost > 0 ? 18 : 0);
    p.x += Math.sin(S.hdg)*sp*dt; p.z += -Math.cos(S.hdg)*sp*dt; p.y = ALT + Math.sin(performance.now()/700)*0.15;
    player.rotation.y = -S.hdg; player.rotation.z = -S.turn*0.75;
    flame.scale.set(1, S.boost > 0 ? 1.9 + Math.random()*0.3 : 1 + Math.random()*0.2, 1);
    return sp;
  }
  function inCone(pos, deg = 26, range = 70) {
    const to = pos.clone().sub(player.position); to.y = 0; const d = to.length(); if (d > range) return false;
    const fwd = new THREE.Vector3(Math.sin(S.hdg), 0, -Math.cos(S.hdg));
    return fwd.dot(to.normalize()) > Math.cos(THREE.MathUtils.degToRad(deg));
  }
  function reticle(pos, locked) {
    const r = $('greticle'); if (!pos) { r.hidden = true; return; }
    const v = pos.clone().project(camera); if (v.z > 1) { r.hidden = true; return; }
    r.hidden = false; r.style.left = ((v.x + 1)/2*innerWidth) + 'px'; r.style.top = ((1 - v.y)/2*innerHeight) + 'px';
    r.classList.toggle('locked', locked);
  }

  // missiles
  const missiles = [];
  function launch(target, onHit, speed = 46) {
    const m = new THREE.Group();
    const body = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 8), 0xffffff); body.rotation.x = Math.PI/2; m.add(body);
    const tip = mesh(new THREE.ConeGeometry(0.08, 0.25, 8), 0xe03b3b); tip.rotation.x = -Math.PI/2; tip.position.z = -0.55; m.add(tip);
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc040 })); fl.position.z = 0.5; m.add(fl);
    m.position.copy(player.position).add(new THREE.Vector3(0, -0.3, 0));
    scene.add(m); missiles.push({ m, target, onHit, speed, vel: new THREE.Vector3(Math.sin(S.hdg), 0, -Math.cos(S.hdg)).multiplyScalar(speed*0.6), t: 0 });
  }
  function stepMissiles(dt) {
    for (let i = missiles.length - 1; i >= 0; i--) {
      const q = missiles[i]; q.t += dt;
      const to = q.target.position.clone().sub(q.m.position); const d = to.length();
      q.vel.lerp(to.normalize().multiplyScalar(q.speed), 1 - Math.exp(-5*dt));
      q.m.position.addScaledVector(q.vel, dt); q.m.lookAt(q.m.position.clone().sub(q.vel));
      puff(q.m.position, 0xffffff, 0.35, 0.6);
      if (d < 1.4 || q.t > 6) { scene.remove(q.m); missiles.splice(i, 1); if (d < 1.4) q.onHit(); }
    }
  }
  // puffs & explosions
  const puffs = [];
  function puff(pos, color, size = 0.5, life = 0.8, vel) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), new THREE.MeshBasicMaterial({ color, transparent: true }));
    p.position.copy(pos); scene.add(p); puffs.push({ p, life, t: 0, vel: vel || new THREE.Vector3() });
  }
  function boom(pos, big = 1) {
    for (let i = 0; i < 14*big; i++) puff(pos, [0xffffff, 0xffd23f, 0xff7a2a, 0xe03b3b][i % 4], rnd(0.4, 1.1)*big, rnd(0.6, 1.2), new THREE.Vector3(rnd(-1, 1), rnd(-0.4, 1), rnd(-1, 1)).multiplyScalar(6*big));
  }
  function stepPuffs(dt) {
    for (let i = puffs.length - 1; i >= 0; i--) {
      const q = puffs[i]; q.t += dt; q.p.position.addScaledVector(q.vel, dt); q.vel.multiplyScalar(0.94);
      q.p.scale.setScalar(1 + q.t*1.5); q.p.material.opacity = Math.max(0, 1 - q.t/q.life);
      if (q.t > q.life) { scene.remove(q.p); q.p.geometry.dispose(); puffs.splice(i, 1); }
    }
  }

  /* ================= LEVEL 1: the Mutines ================= */
  async function level1() {
    const { s } = europe(); scene = s; scene.add(player);
    player.position.copy(city('Paris')).add(new THREE.Vector3(0, ALT, 30)); S.hdg = 0; camPos.copy(player.position).add(new THREE.Vector3(0, 2, 6));
    const foes = [];
    for (let i = 0; i < 6; i++) {
      const m = mutine(); const a = i/6*Math.PI*2;
      m.position.copy(city('Paris')).add(new THREE.Vector3(Math.cos(a)*24, ALT, Math.sin(a)*24 - 10));
      scene.add(m); foes.push({ m, a, r: rnd(14, 26), c: city('Paris').clone().add(new THREE.Vector3(rnd(-8, 8), 0, rnd(-14, 0))), shootT: rnd(2, 5), alive: true });
    }
    const orbs = [];
    $('glvl').textContent = 'NIVEAU 1'; $('gobj').textContent = 'Abats les Mutines'; hud(true); hearts();
    say('NIVEAU 1<br><small>Vise une Mutine : le viseur se verrouille, puis FEU (ou tir auto)</small>', 3200);
    return new Promise(resolve => {
      iconCb = () => { foes.forEach(f => { if (f.alive) { f.alive = false; boom(f.m.position); scene.remove(f.m); } }); };
      update = (dt) => {
        fly(dt); chase(dt);
        let best = null, bd = 1e9;
        for (const f of foes) {
          if (!f.alive) continue;
          f.a += dt*0.25; const c = f.c;
          f.m.position.set(c.x + Math.cos(f.a)*f.r, ALT + Math.sin(f.a*2)*0.8, c.z + Math.sin(f.a)*f.r);
          f.m.lookAt(c.x + Math.cos(f.a + 0.1)*f.r, ALT, c.z + Math.sin(f.a + 0.1)*f.r); f.m.rotateY(Math.PI);
          f.shootT -= dt;
          if (f.shootT < 0 && f.m.position.distanceTo(player.position) < 45) {   // slow, easy-to-dodge munitions
            f.shootT = rnd(3.5, 6);
            const o = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff4fd8 }));
            o.position.copy(f.m.position); scene.add(o);
            orbs.push({ o, v: player.position.clone().sub(f.m.position).normalize().multiplyScalar(5.5), t: 0 });
          }
          const d = f.m.position.distanceTo(player.position);
          if (inCone(f.m.position) && d < bd) { bd = d; best = f; }
        }
        for (let i = orbs.length - 1; i >= 0; i--) {
          const q = orbs[i]; q.t += dt; q.o.position.addScaledVector(q.v, dt); q.o.scale.setScalar(1 + 0.15*Math.sin(q.t*12));
          if (q.o.position.distanceTo(player.position) < 1.0 && !S.god) { S.hearts = Math.max(1, S.hearts - 1); hearts(); flash('#ff4fd8'); scene.remove(q.o); orbs.splice(i, 1); continue; }
          if (q.t > 9) { scene.remove(q.o); orbs.splice(i, 1); }
        }
        if (best !== S.target) { S.target = best; S.lockT = 0; }
        if (best) S.lockT += dt;
        const locked = best && S.lockT > 0.45;
        reticle(best ? best.m.position : null, locked);
        if (locked && (S.fire || S.lockT > 1.6) && !best.hunted) {
          best.hunted = true; const f = best;
          launch(f.m, () => { f.alive = false; boom(f.m.position); scene.remove(f.m); say('BOUM !', 700, 'small'); });
        }
        S.fire = false;
        stepMissiles(dt); stepPuffs(dt);
        $('gobj').textContent = `Mutines : ${foes.filter(f => f.alive).length}`;
        if (foes.every(f => !f.alive) && !missiles.length) { update = (d) => { fly(d); chase(d); stepPuffs(d); }; reticle(null); orbs.forEach(q => scene.remove(q.o)); setTimeout(resolve, 1500); say('MUTINES DÉTRUITES !', 1500); }
      };
    });
  }

  /* ================= LEVEL 2: the Poop Spreader ================= */
  async function level2() {
    const { s, lm } = europe(); scene = s; scene.add(player);
    const route = ['Rome', 'Madrid', 'Paris', 'Berlin', 'Varsovie', 'Londres'];
    const boss = poopSpreader(); boss.scale.setScalar(0.55); scene.add(boss);
    const B = { leg: 0, pos: city('Rome').clone().add(new THREE.Vector3(0, ALT + 1.5, 0)), speed: 19, drop: 0, hit: new Set(), done: false };
    boss.position.copy(B.pos);
    player.position.copy(city('Rome')).add(new THREE.Vector3(-10, ALT, 30)); S.hdg = Math.atan2(boss.position.x - player.position.x, -(boss.position.z - player.position.z));
    camPos.copy(player.position).add(new THREE.Vector3(0, 2, 6));
    const cups = [];
    function spawnCup(at) { const k = Math.random() < 0.5 ? 'espresso' : 'cappuccino'; const c = coffee(k); c.position.copy(at); c.position.y = ALT; scene.add(c); cups.push({ c, k, t: Math.random()*6 }); }
    // cups along the whole route, plenty of them: the boss is fast, coffee makes you faster
    for (let i = 0; i < route.length; i++) {
      const a = i === 0 ? player.position.clone() : city(route[i - 1]), b = city(route[i]);
      for (let k = 1; k <= 5; k++) spawnCup(a.clone().lerp(b, k/6).add(new THREE.Vector3(rnd(-4, 4), 0, rnd(-4, 4))));
    }
    const cl = $('gcities'); cl.hidden = false;
    const drawCities = () => cl.innerHTML = route.map(c => `<span class="${B.hit.has(c) ? 'hit' : ''}">${B.hit.has(c) ? '💩' : '🏛️'} ${c}</span>`).join('');
    drawCities();
    $('glvl').textContent = 'NIVEAU 2'; $('gobj').textContent = 'Rattrape l’Étaleur de caca !'; hud(true); hearts();
    say('IL S’ENFUIT !<br><small>Attrape les cafés volants pour le TURBO, rattrape-le et verrouille-le</small>', 3600);
    const poops = [];
    return new Promise(resolve => {
      iconCb = () => { };
      let lockHold = 0;
      update = (dt) => {
        // icon mode: autopilot straight onto the boss's tail
        if (S.god) {
          const want = boss.position.clone().sub(player.position); let d = Math.atan2(want.x, -want.z) - S.hdg; d = Math.atan2(Math.sin(d), Math.cos(d));
          input.x = clamp(d*3, -1, 1); S.boost = 1;
        }
        fly(dt, 140); chase(dt);
        // boss along the route, slowing down over each capital to drop its "strategic" poop
        if (!B.done) {
          const tgt = city(route[B.leg]).add(new THREE.Vector3(0, ALT + 1.5, 0));
          const to = tgt.clone().sub(B.pos); const d = to.length();
          if (d < 2.5) {
            B.drop += dt; boss.rotation.z = Math.sin(B.drop*8)*0.15;
            if (B.drop > 0.6 && !B.hit.has(route[B.leg])) {
              const p = poopSwirl(); p.scale.setScalar(0.9); p.position.copy(B.pos); outline(p, 0.04); scene.add(p); poops.push({ p, c: route[B.leg], v: 0 });
              say(`💩 ${route[B.leg].toUpperCase()} !`, 1200, 'small');
              B.hit.add(route[B.leg]); drawCities();
            }
            if (B.drop > 1.8) { B.drop = 0; if (B.leg < route.length - 1) B.leg++; else { B.leg = 0; } }
          } else {
            const sp = B.speed*(S.god ? 0.6 : 1);
            B.pos.addScaledVector(to.normalize(), Math.min(d, sp*dt));
            boss.lookAt(B.pos.clone().add(to)); boss.rotateY(Math.PI);
          }
          boss.position.copy(B.pos); boss.position.y += Math.sin(performance.now()/400)*0.3;
          boss.userData.props.forEach(p => p.rotation.z += dt*30);
          if (Math.random() < 0.5) puff(boss.position.clone().add(new THREE.Vector3(rnd(-0.3, 0.3), -0.2, 0)), 0x7a4a26, 0.35, 0.9);
        }
        for (let i = poops.length - 1; i >= 0; i--) {
          const q = poops[i]; q.v += 18*dt; q.p.position.y -= q.v*dt; q.p.rotation.y += dt*4;
          if (q.p.position.y < 0.3) { q.p.position.y = 0.3; poops.splice(i, 1); boom(q.p.position, 0.5); }
        }
        for (let i = cups.length - 1; i >= 0; i--) {
          const q = cups[i]; q.t += dt; q.c.rotation.y += dt*1.5; q.c.position.y = ALT + Math.sin(q.t*2)*0.6;
          q.c.children.forEach(w => { if (w.scale.x > 1.3) w.rotation.z = Math.sign(w.position.x)*(0.4 + Math.sin(q.t*14)*0.4); });
          if (q.c.position.distanceTo(player.position) < 2.6) { scene.remove(q.c); cups.splice(i, 1); S.boost = q.k === 'cappuccino' ? 4.5 : 3; hearts(); say(q.k === 'cappuccino' ? '☕ CAPPUCCINO !' : '☕ ESPRESSO !', 900, 'small'); flash('#ffd23f'); }
        }
        // more cups appear in front of the player when they run low
        if (cups.length < 6) spawnCup(player.position.clone().add(new THREE.Vector3(Math.sin(S.hdg), 0, -Math.cos(S.hdg)).multiplyScalar(rnd(25, 40))).add(new THREE.Vector3(rnd(-6, 6), 0, rnd(-6, 6))));
        hearts();
        const close = boss.position.distanceTo(player.position);
        const cone = inCone(boss.position, 34, 30);
        lockHold = cone ? lockHold + dt : Math.max(0, lockHold - dt*0.5);
        reticle(close < 60 ? boss.position : null, lockHold > 0.4);
        $('gobj').textContent = close < 30 ? `Verrouillage… ${Math.min(100, Math.round(lockHold/1.1*100))} %` : `Distance : ${Math.round(close*10)} km`;
        stepPuffs(dt);
        if (lockHold > 1.1) { update = () => { }; reticle(null); resolve({ boss, hit: B.hit }); }
      };
    });
  }

  /* ================= cinematic lock + super move ================= */
  async function finale({ boss }) {
    hud(false); $('gcities').hidden = true; bars(true);
    let t = 0; const side = new THREE.Vector3();
    const bp = boss.position.clone();
    // 1. slow-motion lock, camera swings to the side
    say('<span class="lock">LOCK</span>', 1300, 'big');
    await new Promise(res => {
      update = (dt) => {
        t += dt; const k = clamp(t/1.4, 0, 1);
        player.position.lerp(bp.clone().add(new THREE.Vector3(Math.sin(S.hdg), 0, -Math.cos(S.hdg)).multiplyScalar(-9)), dt*0.8);
        side.set(Math.cos(S.hdg), 0, Math.sin(S.hdg)).multiplyScalar(lerp(4, 9, ease(k)));
        camera.position.copy(player.position).add(side).add(new THREE.Vector3(0, lerp(1.6, 0.8, k), 0));
        camera.lookAt(player.position.clone().lerp(bp, 0.5));
        boss.position.y = bp.y + Math.sin(t*3)*0.2; boss.userData.props.forEach(p => p.rotation.z += dt*6);
        stepPuffs(dt);
        if (t > 1.5) res();
      };
    });
    // 2. Street-Fighter super: cut-in with Vincent, giant lettering, energy ball
    flash('#fff');
    const sp = $('gsuper'); sp.hidden = false;
    sp.innerHTML = `<div class="band"><div class="cut">${vincentFace}</div><div class="txt"><span>MISSILE DE CROISIÈRE</span><b>HYPERSONIQUE !!!</b></div></div>`;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), new THREE.MeshBasicMaterial({ color: 0x8ff3ff, transparent: true, opacity: 0.9 }));
    orb.position.copy(player.position).add(new THREE.Vector3(0, -0.6, 0)); scene.add(orb);
    t = 0;
    await new Promise(res => {
      update = (dt) => {
        t += dt; orb.scale.setScalar(1 + t*1.6 + Math.sin(t*40)*0.15);
        if (Math.random() < 0.7) puff(orb.position.clone().add(new THREE.Vector3(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2))), 0xbff8ff, 0.12, 0.4, orb.position.clone().sub(camera.position).multiplyScalar(0));
        camera.position.lerp(player.position.clone().add(new THREE.Vector3(Math.cos(S.hdg)*5, 0.5, Math.sin(S.hdg)*5)), dt*2); camera.lookAt(orb.position);
        stepPuffs(dt);
        if (t > 2.4) res();
      };
    });
    sp.hidden = true; scene.remove(orb); flash('#bff8ff');
    // 3. launch: hypersonic missile with shock rings, camera chases it
    const mis = new THREE.Group();
    const mb = mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.6, 12), 0xf5f6f8); mb.rotation.x = Math.PI/2; mis.add(mb);
    const mt = mesh(new THREE.ConeGeometry(0.22, 0.8, 12), 0xe03b3b); mt.rotation.x = -Math.PI/2; mt.position.z = -1.7; mis.add(mt);
    const fr = mesh(new THREE.BoxGeometry(1.0, 0.05, 0.4), 0x2c3550); fr.position.z = 1.0; mis.add(fr);
    outline(mis, 0.04); mis.position.copy(player.position).add(new THREE.Vector3(0, -0.6, 0)); scene.add(mis);
    const rings = [];
    t = 0;
    await new Promise(res => {
      update = (dt) => {
        t += dt; const to = boss.position.clone().sub(mis.position); const d = to.length();
        mis.position.addScaledVector(to.normalize(), Math.min(d, (8 + t*80)*dt)); mis.lookAt(boss.position); mis.rotateY(Math.PI);
        if (Math.random() < 0.9) puff(mis.position, 0xffffff, 0.5, 1.2);
        if (t % 0.12 < dt) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.06, 6, 24), new THREE.MeshBasicMaterial({ color: 0xbff8ff, transparent: true })); r.position.copy(mis.position); r.lookAt(boss.position); scene.add(r); rings.push(r); }
        rings.forEach(r => { r.scale.multiplyScalar(1 + dt*3); r.material.opacity *= 0.93; });
        camera.position.lerp(mis.position.clone().add(new THREE.Vector3(Math.cos(S.hdg)*3, 1.2, Math.sin(S.hdg)*3)), dt*5); camera.lookAt(mis.position);
        stepPuffs(dt);
        if (d < 1.2) res();
      };
    });
    scene.remove(mis); rings.forEach(r => scene.remove(r));
    // 4. KO
    flash('#fff'); boom(boss.position, 3);
    const bits = []; boss.children.slice(0, 8).forEach(c => { const w = c.clone(); boss.localToWorld(w.position.copy(c.position)); w.scale.multiplyScalar(0.55); scene.add(w); bits.push({ w, v: new THREE.Vector3(rnd(-1, 1), rnd(0.3, 1.2), rnd(-1, 1)).multiplyScalar(14) }); });
    for (let i = 0; i < 18; i++) { const p = poopSwirl(); p.scale.setScalar(0.35); p.position.copy(boss.position); scene.add(p); bits.push({ w: p, v: new THREE.Vector3(rnd(-1, 1), rnd(0.2, 1.4), rnd(-1, 1)).multiplyScalar(12) }); }
    scene.remove(boss);
    say('<span class="ko">K.O. !</span>', 1500, 'big');
    t = 0;
    await new Promise(res => {
      update = (dt) => {
        t += dt; bits.forEach(b => { b.v.y -= 20*dt; b.w.position.addScaledVector(b.v, dt); b.w.rotation.x += dt*5; b.w.rotation.y += dt*3; });
        camera.position.lerp(bp.clone().add(new THREE.Vector3(Math.cos(S.hdg)*14, 6, Math.sin(S.hdg)*14)), dt*1.5); camera.lookAt(bp);
        stepPuffs(dt); if (t > 2.6) res();
      };
    });
    say('<span class="won">FREEDOM<br>WON</span>', 2600, 'big');
    await wait(2600); bars(false);
  }

  /* ================= Champs-Élysées parade ================= */
  async function parade() {
    const s = new THREE.Scene(); scene = s;
    s.background = new THREE.Color(0x9fd8ff); s.fog = new THREE.Fog(0x9fd8ff, 80, 260);
    s.add(new THREE.HemisphereLight(0xffffff, 0x9a8a70, 1.5)); const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.position.set(-30, 60, 20); s.add(sun);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(16, 400), toon(0xbcb6ad)); road.rotation.x = -Math.PI/2; road.position.z = -150; s.add(road);
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(60, 400), toon(0xe8dcc4)); walk.rotation.x = -Math.PI/2; walk.position.set(0, -0.02, -150); s.add(walk);
    // Haussmann blocks with mansard roofs and windows
    const facade = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
      g.fillStyle = '#f1e6cf'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#5b6b80';
      for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) g.fillRect(14 + x*41, 20 + y*46, 22, 32);
      g.fillStyle = '#2b2f3a'; for (let y = 1; y < 5; y += 2) g.fillRect(0, 54 + y*46, 256, 4);
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const blocks = new THREE.Group(); s.add(blocks);
    let cupola = null;
    for (const side of [-1, 1]) for (let i = 0; i < 14; i++) {
      const w = 22, h = rnd(13, 16), d = 18;
      const tex = facade.clone(); tex.repeat.set(2, 1.4); tex.needsUpdate = true;
      const b = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), [toon(0xf1e6cf, { map: tex }), toon(0xf1e6cf, { map: tex }), toon(0xf1e6cf), toon(0xf1e6cf), toon(0xf1e6cf, { map: tex }), toon(0xf1e6cf, { map: tex })]);
      b.position.set(side*(30 + d/2), h/2, -i*(w + 2)); blocks.add(b);
      const roof = mesh(new THREE.CylinderGeometry(0.1, 1, 1, 4, 1), 0x5d6f86); roof.scale.set(d*0.72, 4, w*0.72); roof.rotation.y = Math.PI/4; roof.position.set(b.position.x, h + 2, b.position.z); blocks.add(roof);
      if (side === 1 && i === 5) {   // corner cupola with a fan on top
        const dome = mesh(new THREE.SphereGeometry(3, 16, 10, 0, Math.PI*2, 0, Math.PI/2), 0x4f6482); dome.position.set(31, h + 4, b.position.z + 8); blocks.add(dome);
        const drum = mesh(new THREE.CylinderGeometry(3, 3, 3, 16), 0xf1e6cf); drum.position.set(31, h + 2.5, b.position.z + 8); blocks.add(drum);
        cupola = new THREE.Vector3(31, h + 7, b.position.z + 8);
      }
    }
    outline(blocks, 0.12);
    // Arc de Triomphe at the end
    const arc = new THREE.Group(); const st = 0xefe2c4;
    for (const x of [-7, 7]) { const p = mesh(new THREE.BoxGeometry(6, 20, 8), st); p.position.set(x, 10, 0); arc.add(p); }
    const top = mesh(new THREE.BoxGeometry(20, 8, 8), st); top.position.y = 24; arc.add(top);
    const cap = mesh(new THREE.BoxGeometry(21, 1.4, 9), st); cap.position.y = 28.7; arc.add(cap);
    arc.position.z = -330; outline(arc, 0.18); s.add(arc);
    // trees, crowd, dachshunds, flags
    const tree = new THREE.InstancedMesh(new THREE.SphereGeometry(2.2, 10, 8), toon(0x5fb05a), 60);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.4, 3, 6), toon(0x7a5a3a), 60);
    const M4 = new THREE.Matrix4();
    for (let i = 0; i < 60; i++) { const x = (i % 2 ? 1 : -1)*(i % 4 < 2 ? 10 : 24), z = -Math.floor(i/4)*20; M4.makeTranslation(x, 4.5, z); tree.setMatrixAt(i, M4); M4.makeTranslation(x, 1.5, z); trunk.setMatrixAt(i, M4); }
    s.add(tree, trunk);
    const N = 900, crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.35, 0.8, 4, 8), new THREE.MeshToonMaterial({ gradientMap: GRAD }), N);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 8, 6), toon(0xf2c9a0), N);
    const cols = [0x1f3fa0, 0xffffff, 0xe03b3b, 0xffd23f, 0x2a9d8f, 0xff8fab], spots = [];
    for (let i = 0; i < N; i++) { const side = i % 2 ? 1 : -1; const x = side*rnd(8.6, 15 + (i % 3)*5), z = -rnd(0, 300); spots.push([x, z, rnd(0, 6)]); crowd.setColorAt(i, new THREE.Color(cols[i % cols.length])); }
    s.add(crowd, heads);
    const dogs = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.22, 1.1, 4, 8), toon(0x8a4a1c), 40), dogSpots = [];
    for (let i = 0; i < 40; i++) { const side = i % 2 ? 1 : -1; dogSpots.push([side*rnd(8.4, 9.6), -rnd(5, 290)]); }
    s.add(dogs);
    const flagTex = (() => { const c = document.createElement('canvas'); c.width = 3; c.height = 1; const g = c.getContext('2d'); ['#1f3fa0', '#ffffff', '#e03b3b'].forEach((f, i) => { g.fillStyle = f; g.fillRect(i, 0, 1, 1); }); const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; })();
    for (let i = 0; i < 26; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide })); f.position.set((i % 2 ? 1 : -1)*28.5, 9, -i*12 - 6); f.rotation.y = Math.PI/2; s.add(f); }
    const banner = textSprite('VINCENT, HÉROS DE L’HUMANITÉ', { size: 90, color: '#ffd23f', scale: 4 }); banner.position.set(0, 21, -220); s.add(banner);
    scene.add(player); player.position.set(0, 16, 40); player.rotation.set(0, 0, 0); player.scale.setScalar(2.6); S.hdg = 0;
    // the fan's beret
    const beret = new THREE.Group(); const bb = mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.18, 16), 0x1f3fa0); beret.add(bb); const nub = mesh(new THREE.SphereGeometry(0.1, 6, 6), 0x1f3fa0); nub.position.y = 0.12; beret.add(nub); outline(beret, 0.03);
    const fan = new THREE.Group(); const fb = mesh(new THREE.CapsuleGeometry(0.45, 1, 4, 8), 0xffffff); const fh = mesh(new THREE.SphereGeometry(0.38, 10, 8), 0xf2c9a0); fh.position.y = 1.1; fan.add(fb, fh);
    for (let k = 0; k < 3; k++) { const stripe = mesh(new THREE.TorusGeometry(0.47, 0.06, 4, 16), 0x1f3fa0); stripe.rotation.x = Math.PI/2; stripe.position.y = -0.3 + k*0.3; stripe.userData.noOutline = true; fan.add(stripe); }
    outline(fan, 0.04); fan.scale.setScalar(1.6); if (cupola) { fan.position.copy(cupola); s.add(fan); beret.position.copy(cupola).add(new THREE.Vector3(0, 2.4, 0)); s.add(beret); }
    say('PARIS ACCLAME SON HÉROS<br><small>…comme De Gaulle à la Libération</small>', 3800);
    let t = 0, thrown = false, stuck = false; const bv = new THREE.Vector3();
    const smoke = [0x1f3fa0, 0xffffff, 0xe03b3b];
    await new Promise(res => {
      update = (dt) => {
        t += dt;
        player.position.z -= 26*dt; player.position.y = lerp(player.position.y, 9, dt*0.8); player.rotation.z = Math.sin(t*1.2)*0.08;
        if ((t*30 | 0) % 2 === 0) smoke.forEach((c, k) => puff(player.position.clone().add(new THREE.Vector3((k - 1)*0.9, -0.3, 3.2)), c, 0.3, 1.3));
        // crowd jumps when the jet passes
        for (let i = 0; i < N; i++) {
          const [x, z, ph] = spots[i]; const near = Math.exp(-Math.abs(z - player.position.z)/25);
          const j = Math.abs(Math.sin(t*8 + ph))*(0.15 + near*1.2);
          M4.makeTranslation(x, 0.75 + j, z); crowd.setMatrixAt(i, M4); M4.makeTranslation(x, 1.55 + j, z); heads.setMatrixAt(i, M4);
        }
        crowd.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
        dogSpots.forEach(([x, z], i) => { const hop = Math.abs(Math.sin(t*10 + i))*0.5; M4.makeRotationX(Math.PI/2).setPosition(x, 0.35 + hop, z); dogs.setMatrixAt(i, M4); });
        dogs.instanceMatrix.needsUpdate = true;
        // the fan on the cupola throws a beret that lands on the jet's nose
        if (cupola && !thrown && player.position.z < cupola.z + 55) { thrown = true; say('🎉 Une fan lui lance son béret !', 2200, 'small'); }
        if (thrown && !stuck) {
          const nose = player.localToWorld(new THREE.Vector3(0, 0.12, -0.75));
          bv.copy(nose).sub(beret.position).multiplyScalar(3.2*dt); beret.position.add(bv); beret.rotation.y += dt*12;
          if (beret.position.distanceTo(nose) < 0.4) { stuck = true; player.add(beret); beret.position.set(0, 0.12, -0.75); beret.rotation.set(0.3, 0, 0); beret.scale.setScalar(0.25); }
        }
        const back = new THREE.Vector3(Math.sin(t*0.35)*1.5 + 1.2, 2.0, 10);
        camera.position.copy(player.position).add(back); camera.lookAt(player.position.clone().add(new THREE.Vector3(0, 0.6, -8)));
        stepPuffs(dt);
        if (t > 13) res();
      };
    });
  }

  /* ================= sunset departure, GTA style ================= */
  async function sunset() {
    const s = new THREE.Scene(); scene = s;
    const sky = (() => { const c = document.createElement('canvas'); c.width = 2; c.height = 256; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#2a1b5c'); gr.addColorStop(0.45, '#c2407a'); gr.addColorStop(0.75, '#ff8a3d'); gr.addColorStop(1, '#ffd07a'); g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    s.background = sky; s.fog = new THREE.Fog(0xff9a5a, 120, 600);
    s.add(new THREE.HemisphereLight(0xffc48a, 0x3a2a5a, 1.6)); const sun = new THREE.DirectionalLight(0xffa060, 2.2); sun.position.set(0, 10, -100); s.add(sun);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0xffe08a, fog: false })); disc.position.set(0, 25, -520); s.add(disc);
    // Paris skyline silhouette
    const sil = new THREE.MeshBasicMaterial({ color: 0x3a1f4a });
    for (let i = 0; i < 70; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(rnd(8, 18), rnd(8, 22), 8), sil); b.position.set(rnd(-300, 300), 0, rnd(-380, -300)); s.add(b); }
    const eiffel = new THREE.Mesh(new THREE.ConeGeometry(14, 90, 4), sil); eiffel.position.set(-60, 45, -340); s.add(eiffel);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(16, 16, 10, 0, Math.PI*2, 0, Math.PI/2), sil); dome.position.set(70, 14, -330); s.add(dome);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshBasicMaterial({ color: 0x2b1a3c })); ground.rotation.x = -Math.PI/2; s.add(ground);
    scene.add(player); player.position.set(0, 30, 0); player.rotation.set(0, 0, 0); player.scale.setScalar(2.6);
    const escort = [[-8, -0.5, 7], [8, -0.5, 7], [-15, -1, 14], [15, -1, 14]].map(([x, y, z], i) => { const a = a321(i % 2 ? 0x1d4e9e : 0xc8102e); a.position.set(x, 30 + y, z); a.userData.off = new THREE.Vector3(x, y, z); a.scale.setScalar(0.9); s.add(a); return a; });
    // skywriting
    const words = ['LIBERTÉ,', 'FRATERNITÉ,', 'BROXITÉ'];
    const sw = words.map((w, i) => { const sp = textSprite(w, { size: 120, color: '#ffffff', stroke: 'rgba(255,255,255,0.35)', font: 'Bangers', scale: 26 }); sp.position.set(0, 78 - i*22, -260); sp.material.opacity = 0; s.add(sp); return sp; });
    let t = 0;
    await new Promise(res => {
      update = (dt) => {
        t += dt;
        player.position.z -= 30*dt; player.position.y += 2*dt; player.rotation.x = 0.06;
        escort.forEach((a, i) => { a.position.copy(player.position).add(a.userData.off); a.position.y += Math.sin(t*1.5 + i)*0.3; });
        sw.forEach((sp, i) => { sp.material.opacity = clamp((t - 2 - i*1.6)/1.2, 0, 0.95); sp.position.z = player.position.z - 260; sp.position.y = player.position.y + 70 - i*28; });
        camera.position.set(player.position.x + 2.5 - t*0.3, player.position.y + 3, player.position.z + 19); camera.lookAt(player.position.x, player.position.y + 9, player.position.z - 60);
        stepPuffs(dt);
        if (t > 9.5) res();
      };
    });
    const e = $('gend'); e.hidden = false;
    e.innerHTML = `<div class="passed">MISSION ACCOMPLIE</div><div class="respect">RESPECT +</div>
      <p>Le Poop Spreader est vaincu. L’Europe est propre. Liberté, Fraternité, Broxité.</p>
      <div class="row"><button class="gbtn" id="gcard">FICHE DE L’AVION</button><button class="gbtn ghost" id="gscan">SCANNER UN AUTRE AVION</button></div>`;
    return new Promise(res => { e.querySelector('#gcard').onclick = () => res('card'); e.querySelector('#gscan').onclick = () => res('scan'); });
  }

  function cleanup() {
    alive = false; removeEventListener('resize', resize); removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp);
    removeEventListener('keydown', kd); removeEventListener('keyup', ku); renderer.dispose(); ui.remove();
  }

  // ---------------- run ----------------
  const mutFace = '<div class="mut">😈</div>', bossFace = '<div class="mut">💩</div>';
  await vs('VINCENT', 'LES MUTINES', mutFace, `aux commandes de son ${jet.name}`);
  if (!S.god) await level1();
  await vs('VINCENT', 'L’ÉTALEUR DE CACA', bossFace, 'Il veut souiller toutes les capitales d’Europe. Londres sera la dernière.');
  const r = await level2();
  await finale(r);
  await parade();
  const next = await sunset();
  cleanup();
  onEnd && onEnd(next);
}
