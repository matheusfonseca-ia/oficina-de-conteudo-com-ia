import * as THREE from 'three';
import { makePlinth, makeDesk, makeChair, makeRobot, poseWork, makeWalkway, makeWarnSprite, makePlant, makeServerRack, PLINTH_H } from './builders.js';
import { LAYOUT, ORDEM, CORES, coresDaSala, NOMES, ROBOS, LADO_PLACA, LARGURA_COLUNA } from './layout.js';
import { camadaDeCima } from './camadas.js';
import { sobrouDaJanela } from './cliques.js';
import { criarContorno } from './contorno.js';
import { criarTela } from './tela.js';
import { decorar, mobiliar } from './decor.js';
import { initLeds } from './leds.js';
import { makeIlhaRedonda, makeDomo } from './chefe.js';
import { criarEfeitos } from './efeitos.js';
import { giroDaCadeira, poseDeFolga } from './robos.js';

// The scene, camera, zoom and focus are the Oficina's (projetos/agents-office/src/main.js), trimmed to
// five rooms with one desk each.
const DEPTS = Object.fromEntries(Object.entries(CORES).map(([k, c]) => [k, { chip: c.chip, ink: c.ink, floor: c.piso, led: c.led }]));
// "palco": the first visit (onboarding and guide). No panel, no cards; one box on the right takes its place.
const noPalco = () => document.body.classList.contains('palco');
const larguraDoPalco = () => (document.querySelector('.palco-caixa:not([hidden])')?.offsetWidth || 520) + 48;
// `abertura`: the welcome, before the first question, with the whole screen for the scene (src/abertura.js).
const PAINEL = () => (document.body.classList.contains('abertura') ? 0 : noPalco() ? larguraDoPalco() : document.body.classList.contains('limpo') ? 0 : LARGURA_COLUNA + 30); // tasks.panelWidth() + 30 there

/* ---------- renderer / scene / camera (Oficina main.js 24–107) ---------- */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;

const scene = new THREE.Scene();

const FR = 42; // frustum half-height at zoom 1
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -400, 800);
const ISO = new THREE.Vector3(1, 0.92, 1).normalize();
const CAM_DIST = 220;
// Centre the office beside the panel and fit all island edges into that space.
const OVERVIEW = { base: [-9, 0, -9], zoom: 0.8 }; // (-9,-9) shifts the scene straight DOWN the screen, no sideways drift
const SR_ = new THREE.Vector3(1, 0, -1).normalize();
const overviewXs = Object.values(LAYOUT).flatMap(L => [-1, 1].flatMap(x => [-1, 1].map(z =>
  ((L.pos[0] + x * L.w / 2) - (L.pos[1] + z * L.d / 2)) / Math.SQRT2)));
const overviewWidth = Math.max(...overviewXs) - Math.min(...overviewXs);
// A small window: shorter cards, that leave more room for the scene (.badge.resumida in src/shell.html).
const cartoesMinimos = () => innerWidth < 900; // only the name, the mark and the way in (.badge.minima)
const cartoesResumidos = () => innerHeight < 780 || innerWidth - PAINEL() < 1000;
function overviewZoom() {
  const panel = PAINEL();
  // Side margins leave room for the front room cards and island shadows.
  const fit = (innerWidth - panel - (noPalco() ? 90 : cartoesResumidos() ? 250 : 440)) * (2 * FR) / (overviewWidth * innerHeight);
  return Math.max(0.3, Math.min(OVERVIEW.zoom, fit));
}
function overviewPos() {
  const pw = PAINEL();
  const ppw = overviewZoom() * innerHeight / (2 * FR);
  const sh = (pw / 2) / ppw;
  return [OVERVIEW.base[0] + SR_.x * sh, 0, OVERVIEW.base[2] + SR_.z * sh];
}
const view = { target: new THREE.Vector3(...overviewPos()), zoom: overviewZoom(), arc: 0 };
let tween = null;
const UPV = new THREE.Vector3(0, 1, 0);
const isoWork = new THREE.Vector3();

function applyCamera() {
  const aspect = innerWidth / innerHeight;
  camera.left = -FR * aspect; camera.right = FR * aspect;
  camera.top = FR; camera.bottom = -FR;
  camera.zoom = view.zoom;
  isoWork.copy(ISO);
  if (view.arc) isoWork.applyAxisAngle(UPV, view.arc); // cinematic swing-in, settles back to locked iso
  camera.position.copy(view.target).addScaledVector(isoWork, CAM_DIST);
  camera.lookAt(view.target);
  camera.updateProjectionMatrix();
}

// house easing cubic-bezier(0.2, 0.8, 0.2, 1)
function bezier(t) {
  const cx = 3 * 0.2, bx = 3 * (0.2 - 0.2) - cx, ax = 1 - cx - bx;
  const cy = 3 * 0.8, by = 3 * (1 - 0.8) - cy, ay = 1 - cy - by;
  let u = t;
  for (let i = 0; i < 5; i++) {
    const x = ((ax * u + bx) * u + cx) * u - t;
    const dx = (3 * ax * u + 2 * bx) * u + cx;
    if (Math.abs(dx) < 1e-6) break;
    u -= x / dx;
  }
  return ((ay * u + by) * u + cy) * u;
}

const semVoo = matchMedia('(prefers-reduced-motion: reduce)'); // who asked for less motion gets there at once
function flyTo(targetPos, zoom, dur = 800, opts = {}) {
  if (semVoo.matches) { dur = 1; opts = { ...opts, arc: 0 }; }
  tween = {
    t0: performance.now(), dur,
    fromT: view.target.clone(), toT: new THREE.Vector3(...targetPos),
    fromZ: view.zoom, toZ: zoom,
    arc: opts.arc || 0, onDone: opts.onDone,
  };
}
function voltarPraCasa(dur) { flyTo(overviewPos(), overviewZoom(), dur); tween.praCasa = true; } // to see the whole office
function tickTween(now) {
  if (!tween) return;
  const k = Math.max(0, Math.min(1, (now - tween.t0) / tween.dur)); // a frame may carry an earlier time than the click that came just before it
  const e = bezier(k);
  view.target.lerpVectors(tween.fromT, tween.toT, e);
  view.zoom = tween.fromZ + (tween.toZ - tween.fromZ) * e;
  view.arc = Math.sin(e * Math.PI) * tween.arc;
  if (k >= 1) {
    const cb = tween.onDone;
    view.arc = 0; tween = null;
    if (cb) cb();
    reolhar = true;
  }
}

/* ---------- lights (Oficina main.js 108–129; setTema below gives them the mode) ---------- */
const hemi = new THREE.HemisphereLight();
scene.add(hemi);
const key = new THREE.DirectionalLight();
key.position.set(-60, 90, 20);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -95; key.shadow.camera.right = 95;
key.shadow.camera.top = 95; key.shadow.camera.bottom = -95;
key.shadow.camera.far = 400;
key.shadow.radius = 7; key.shadow.blurSamples = 12;
key.shadow.bias = -0.0004;
scene.add(key);

// shadow catcher — makes the pods float over the page
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(500, 500),
  new THREE.ShadowMaterial()
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -7;
ground.receiveShadow = true;
scene.add(ground);

/* ---------- islands (Oficina main.js 140–152) ---------- */
const hud = document.getElementById('hud');
const ilhas = {};
for (const [k, L] of Object.entries(LAYOUT)) {
  const g = new THREE.Group();
  g.position.set(L.pos[0], 0, L.pos[1]);
  const plinth = L.raio ? makeIlhaRedonda(L.raio, DEPTS[k].floor) : makePlinth(L.w, L.d, DEPTS[k].floor);
  g.add(plinth);
  plinth.traverse(o => { if (o.isMesh) o.userData.dept = k; });
  plinth.children[0].userData.part = 'plinth'; plinth.children[1].userData.part = 'floor'; // dark mode re-tints these
  scene.add(g);
  ilhas[k] = { grupo: g, L };
}

/* ---------- the centre: a round island under a neural-network dome (src/chefe.js) ---------- */
const domo = makeDomo(LAYOUT.cerebro.raio - 0.4);
domo.grupo.position.y = 0.12;
domo.grupo.traverse(o => { if (o.isMesh || o.isLine || o.isPoints) o.userData.dept = 'domo'; }); // keeps its own fade, not the dim twins
ilhas.cerebro.grupo.add(domo.grupo);

/* ---------- one straight walkway per room to the Brain (Oficina main.js 183–198) ---------- */
const portas = {}; // portas[k] = { porta: [x,z] at the room's edge, cerebro: [x,z] at the Brain's edge }
for (const k of ORDEM) {
  const L = LAYOUT[k];
  const B = LAYOUT.cerebro;
  const dx = L.pos[0] - B.pos[0], dz = L.pos[1] - B.pos[1];
  const edgeT = (w, d) => 1 / Math.max(Math.abs(dx) / (w / 2), Math.abs(dz) / (d / 2));
  const podT = edgeT(L.w - 2, L.d - 2), brainT = (B.raio - 1) / Math.hypot(dx, dz); // the centre island is round
  const from = [L.pos[0] - dx * podT, L.pos[1] - dz * podT];
  const to = [B.pos[0] + dx * brainT, B.pos[1] + dz * brainT];
  const walk = makeWalkway(from, to);
  walk.userData.dept = k; walk.userData.part = 'walkway';
  scene.add(walk);
  portas[k] = { porta: from, cerebro: to };
}
// tag remaining brain furnishings (plinth) for the focus-dim pass
ilhas.cerebro.grupo.traverse(o => { if ((o.isMesh || o.isSprite) && !o.userData.dept) o.userData.dept = 'cerebro'; });
const leds = initLeds({ scene, LAYOUT: Object.fromEntries(ORDEM.map(k => [k, LAYOUT[k]])), DEPTS }); // the round centre has its own ring

/* ---------- keep each room's decor inside its island ----------
   Every piece (a wall with what hangs on it, a plant, a shelf...) is measured in the island's frame;
   one that pokes past the edge slides back in, and one wider than the island is centred on it. */
const MARGEM_ILHA = 1;
function encaixarNaIlha(decor, ilha) {
  ilha.grupo.updateMatrixWorld(true);
  const limX = ilha.L.w / 2 - MARGEM_ILHA, limZ = ilha.L.d / 2 - MARGEM_ILHA;
  const c = ilha.grupo.position, caixa = new THREE.Box3();
  const pecas = decor.children.flatMap(p => (p.userData.mobilia ? p.children : [p]));
  const desvio = (lo, hi, lim) => (hi - lo > 2 * lim ? -(lo + hi) / 2 : lo < -lim ? -lim - lo : hi > lim ? lim - hi : 0);
  for (const p of pecas) {
    caixa.setFromObject(p);
    if (caixa.isEmpty()) continue;
    const dx = desvio(caixa.min.x - c.x, caixa.max.x - c.x, limX), dz = desvio(caixa.min.z - c.z, caixa.max.z - c.z, limZ);
    if (!dx && !dz) continue;
    const alvo = p.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(dx, 0, dz));
    p.parent.worldToLocal(alvo);
    p.position.copy(alvo);
    p.updateMatrixWorld(true);
  }
}

/* ---------- one desk + one robot per room (Oficina main.js 207–262, the lead's desk) ---------- */
const ANG = Math.PI / 4;
const rot = v => v.applyAxisAngle(new THREE.Vector3(0, 1, 0), ANG);
// One desk per room on an Oficina-sized island: the whole set (desk, chair, robot, decor) is scaled up
// from the island centre so the room fills its island.
const ESCALA = 1.45;
const salas = {};
for (const k of ORDEM) {
  const L = LAYOUT[k], cor = CORES[k];
  const base = new THREE.Vector3(L.pos[0], 0.12, L.pos[1] - ESCALA);
  // whole station rotated 45° so monitor screens face the camera square-on
  const station = new THREE.Group();
  station.position.copy(base);
  station.rotation.y = ANG;
  station.scale.setScalar(ESCALA);
  const tela = criarTela(cor.chip);
  const { group: desk } = makeDesk(cor.chip, { tex: tela.tex, canvas: tela.canvas });
  station.add(desk);
  const chair = makeChair();
  chair.position.set(0, 0, 1.75);
  station.add(chair);
  station.traverse(o => { if (o.isMesh) o.userData.dept = k; }); // focus-dim tagging
  scene.add(station);

  const robo = makeRobot({ shell: ROBOS[k].shell, head: ROBOS[k].head, chip: cor.chip, ink: cor.ink, lead: true });
  robo.scale.setScalar(ESCALA);
  const assento = base.clone().add(rot(new THREE.Vector3(0, 0, 1.7 * ESCALA)));
  robo.position.copy(assento);
  robo.rotation.y = ANG + Math.PI; // face the monitor
  robo.traverse(o => { if (o.isMesh) o.userData.dept = k; });
  scene.add(robo);

  const aviso = makeWarnSprite();
  aviso.visible = false; aviso.position.copy(assento).add(new THREE.Vector3(0, 6.2 * ESCALA, 0));
  scene.add(aviso);

  // name pill (HTML) — clickable, same as clicking the room
  const pill = document.createElement('div');
  pill.className = 'pill'; pill.dataset.sala = k;
  pill.innerHTML = '<span class="star">★</span>' + ROBOS[k].nome;
  pill.addEventListener('click', () => clicarSala(k));
  hud.appendChild(pill);

  const decor = decorar(k, cor.chip);
  decor.scale.setScalar(ESCALA);
  const mobilia = mobiliar(k, cor.chip, { makePlant, makeServerRack });
  mobilia.userData.mobilia = true;
  decor.add(mobilia);
  decor.traverse(o => { if (o.isMesh) o.userData.dept = k; });
  ilhas[k].grupo.add(decor);
  encaixarNaIlha(decor, ilhas[k]);

  salas[k] = { grupo: ilhas[k].grupo, robo, tela, aviso, estacao: station, assento, pill, decor,
    pe: assento.clone().add(rot(new THREE.Vector3(1.5 * ESCALA, 0, 0.15 * ESCALA))),
    centro: new THREE.Vector3(L.pos[0], 0, L.pos[1]), estado: 'ocioso', bob: Math.random() * 10 };
}

// The boss runs the Cérebro (what the Oficina knows about you): clicking him, or his island, opens that form (src/formularios.js).
const abrirChefe = () => dispatchEvent(new CustomEvent('abrir-chefe'));

/* ---------- the boss: one desk in the middle of the dome, facing the camera ---------- */
const ESCALA_CHEFE = 1.75; // a bigger desk: the boss's island is the widest
const chefe = (() => {
  const base = new THREE.Vector3(0, 0.12, 0);
  const station = new THREE.Group();
  station.position.copy(base);
  station.rotation.y = ANG + Math.PI; // the monitor faces away: the boss looks at you over the desk
  station.scale.setScalar(ESCALA_CHEFE);
  const { group: desk } = makeDesk('#D1DECD');
  station.add(desk);
  const chair = makeChair(); chair.position.set(0, 0, 1.75); station.add(chair);
  station.traverse(o => { if (o.isMesh) o.userData.dept = 'cerebro'; });
  scene.add(station);
  const robo = makeRobot({ shell: '#ECE8DE', head: 'box', chip: '#D1DECD', ink: '#4C7A57', lead: true });
  robo.scale.setScalar(ESCALA_CHEFE);
  const assento = base.clone().add(new THREE.Vector3(0, 0, 1.7 * ESCALA_CHEFE).applyAxisAngle(new THREE.Vector3(0, 1, 0), ANG + Math.PI));
  robo.position.copy(assento);
  robo.rotation.y = ANG; // faces the camera
  robo.traverse(o => { if (o.isMesh) o.userData.dept = 'cerebro'; });
  scene.add(robo);
  // He has no card: his name is the button that opens his window.
  const pill = document.createElement('button');
  pill.type = 'button'; pill.className = 'pill do-chefe da-sala'; pill.dataset.sala = 'cerebro'; pill.style.cssText = coresDaSala('cerebro');
  pill.innerHTML = '<span class="star">★</span>Falar com o chefe ›';
  pill.title = 'O que a Oficina sabe sobre você';
  pill.addEventListener('click', () => clicarSala('cerebro'));
  hud.appendChild(pill);
  return { robo, pill, estado: 'ocioso', bob: Math.random() * 10 };
})();

/* ---------- room cards: the Oficina's compact department badges (main.js 343–378) ----------
   src/painel.js writes what is in them. The button at the end is the way in for the keyboard and stays the same element: a new reading
   of the state never takes the focus from it. */
const placas = {};
for (const k of ORDEM) {
  const b = document.createElement('div');
  b.className = 'badge badge--compact da-sala'; b.style.cssText = coresDaSala(k);
  b.dataset.dept = k; b.dataset.sala = k;
  b.setAttribute('role', 'group'); b.setAttribute('aria-label', NOMES[k]); b.tabIndex = -1;
  b.innerHTML = '<div class="b-corpo"></div><button type="button" class="b-abrir">Abrir ›</button>';
  b.addEventListener('keydown', e => { if (e.target !== b) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clicarNaPlaca(k); } });
  b.addEventListener('click', e => { if (!e.target.closest('button:not(.b-abrir)')) clicarNaPlaca(k); });
  hud.appendChild(b);
  const L = LAYOUT[k];
  placas[k] = {
    el: b, lado: LADO_PLACA[k], caso: null,
    cantos: [-1, 1].flatMap(x => [-1, 1].map(z => new THREE.Vector3(L.pos[0] + x * L.w / 2, PLINTH_H, L.pos[1] + z * L.d / 2))),
  };
}

/* ---------- what a click can hit: one invisible volume per room, from the bottom of the island to the top of its walls ----------
   They are never drawn and are not in the scene. The nearest one wins, so whoever is in front on the screen gets the click. The boss has
   his island and the dome over it. */
const ALTURA_SALA = 7.6; // the walls and the TVs end at 7.5
const volumes = Object.entries(LAYOUT).flatMap(([k, L]) => {
  const alto = L.raio ? PLINTH_H : PLINTH_H + ALTURA_SALA, base = new THREE.Mesh(L.raio ? new THREE.CylinderGeometry(L.raio, L.raio, alto, 32) : new THREE.BoxGeometry(L.w, alto, L.d));
  base.position.set(L.pos[0], alto / 2 - PLINTH_H, L.pos[1]);
  const partes = [base];
  if (L.raio) { const cupula = new THREE.Mesh(new THREE.SphereGeometry(L.raio, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2)); cupula.position.set(L.pos[0], 0, L.pos[1]); partes.push(cupula); }
  for (const m of partes) { m.userData.sala = k; m.updateMatrixWorld(); }
  return partes;
});

/* ---------- focus dim: the other rooms go back towards the page (Oficina main.js 280–314) ----------
   On the dark page that is darker, as in the Oficina. On the light one it is a mist of the colour of the page over them: a paler material is
   not enough, because what gets no sun (the walls) stays dark whatever its colour is. The mist is the glow of the twin; a picture (a screen,
   a board) has none and goes transparent instead, over its own frame. */
let focusDimTarget = 0, focusDim = 0, temaClaro = false;
const NEVOA = 0.74, PAGINA = new THREE.Color(0xfdfff8); // how much of the page is over them; --cream of the light page
const dimSwapped = [], nevoa = new THREE.Color();
const dimCache = new Map(); // material → its twin
function dimTwin(m) {
  if (!dimCache.has(m)) {
    const d = m.clone(); d.userData = { baseColor: new THREE.Color(), dimColor: new THREE.Color(), dimGlow: new THREE.Color(), dimOpacity: 1 };
    if (m.map) d.transparent = true; // from the start: turning it on later would be another shader
    dimCache.set(m, d); coresDoGemeo(m, d);
  }
  return dimCache.get(m);
}
function coresDoGemeo(m, d) {
  const u = d.userData, l = (m.color.r + m.color.g + m.color.b) / 3;
  u.baseColor.copy(m.color); if (m.emissive) u.dimGlow.copy(m.emissive); u.dimOpacity = m.opacity; u.nevoa = 0;
  if (!temaClaro) return void u.dimColor.setRGB(l * 0.40 + 0.10, l * 0.40 + 0.10, l * 0.38 + 0.09);
  if (m.map) { u.dimColor.copy(m.color); u.dimOpacity = m.opacity * (1 - NEVOA); return; }
  u.dimColor.setScalar(l * (1 - NEVOA));
  if (m.emissive) { u.dimGlow.multiplyScalar(1 - NEVOA); u.nevoa = NEVOA; } else u.dimColor.add(nevoa.copy(PAGINA).multiplyScalar(NEVOA));
}
function applySceneDim(deptKey) {
  restoreSceneDim();
  scene.traverse(o => {
    if (!(o.isMesh || o.isLine || o.isSprite) || !o.material || o.material.isShadowMaterial || !o.userData.dept) return;
    if (!o.material.color || o.userData.dept === deptKey) return;
    if (o.userData.dept === 'domo') return; // the dome fades on its own (domo.tick)
    dimSwapped.push({ mesh: o, orig: o.material });
    o.material = dimTwin(o.material);
  });
}
function restoreSceneDim() {
  for (const s of dimSwapped) s.mesh.material = s.orig;
  dimSwapped.length = 0;
}
function tickDim(dt) {
  focusDim += (focusDimTarget - focusDim) * (1 - Math.exp(-dt * 5));
  if (focusDimTarget === 0 && focusDim < 0.02 && dimSwapped.length) restoreSceneDim();
  for (const [m, d] of dimCache) {
    const u = d.userData; d.color.copy(u.baseColor).lerp(u.dimColor, focusDim);
    d.emissive?.copy(m.emissive).lerp(u.dimGlow, focusDim);
    if (u.nevoa) d.emissive.add(nevoa.copy(PAGINA).multiplyScalar(u.nevoa * focusDim / d.emissiveIntensity)); // its own intensity, now: the antenna changes it (src/painel.js)
    d.opacity = m.opacity + (u.dimOpacity - m.opacity) * focusDim;
  }
}

/* ---------- dark and light (Oficina main.js 545–571) ----------
   The materials of the islands and walkways are cloned once, here: builders' mat() shares them by colour with the decor of the rooms.
   Changing the mode only writes colours, also in the twins of a room in focus: nothing is created, and going back gives the same ones.
   The TVs and the monitors stay dark in both, like real screens. */
const ESCURO = { plinth: 0x2c2d2b, walkway: 0x303230, floor: 0x09090a }; // floor: black — the island's colour lives in its LED strip
const LUZ = {
  escuro: { ceu: 0x8e95a3, chao: 0x14151a, hemi: 0.75, sol: 0xe4e9f2, key: 1.5, sombra: 0.35 },
  claro: { ceu: 0xfdfff8, chao: 0xd8d4c8, hemi: 0.85, sol: 0xfff1dd, key: 2.2, sombra: 0.13 },
};
const doChao = [];
scene.traverse(o => { if (!o.isMesh || !o.userData.part) return; const m = o.material = o.material.clone(); doChao.push({ m, claro: m.color.clone(), escuro: new THREE.Color(ESCURO[o.userData.part]) }); });
let contorno = null; // made below, with ESC
function setTema(claro) {
  const luz = LUZ[claro ? 'claro' : 'escuro']; temaClaro = claro;
  document.body.classList.toggle('claro', claro);
  for (const c of doChao) c.m.color.copy(claro ? c.claro : c.escuro);
  for (const [m, d] of dimCache) coresDoGemeo(m, d);
  leds.setDark(!claro); domo.tema(claro); contorno?.tema(claro); window.ESC?.efeitos.tema(claro);
  hemi.color.set(luz.ceu); hemi.groundColor.set(luz.chao); hemi.intensity = luz.hemi;
  key.color.set(luz.sol); key.intensity = luz.key; ground.material.opacity = luz.sombra;
}
setTema(document.body.classList.contains('claro')); // the page comes from the server with the one that was chosen

/* ---------- wheel zoom, drag pan, click (Oficina main.js 419–546) ---------- */
const ray = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function worldAt(nx, ny) {
  ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
  const p = new THREE.Vector3();
  ray.ray.intersectPlane(groundPlane, p);
  return p;
}
// The room under a point of the screen (null: the floor).
function salaEm(x, y) {
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  return ray.intersectObjects(volumes, false)[0]?.object.userData.sala || null;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let focused = null; // room key when zoomed into a room
let travada = false; // the camera belongs to the onboarding / the guide: mouse and keys do not move it

addEventListener('wheel', (e) => {
  if (e.target.closest && e.target.closest('#painel, #sala, #modal, .janela, .palco-caixa')) return; // let the panel and the windows scroll
  e.preventDefault();
  if (travada) return;
  tween = null;
  view.arc = 0;
  const nx = (e.clientX / innerWidth) * 2 - 1, ny = -(e.clientY / innerHeight) * 2 + 1;
  const before = worldAt(nx, ny);
  view.zoom = clamp(view.zoom * Math.exp(-e.deltaY * 0.0032), Math.min(0.72, overviewZoom()), 5.2);
  applyCamera();
  const after = worldAt(nx, ny);
  if (before && after) view.target.add(before.sub(after));
  if (view.zoom < 1.6 && focused) exitFocus(false);
  syncOverviewBtn();
}, { passive: false });

let drag = null;
canvas.addEventListener('pointerdown', (e) => { if (travada) return; drag = { x: e.clientX, y: e.clientY, moved: false }; });
addEventListener('blur', () => { drag = null; });
addEventListener('pointercancel', () => { drag = null; });
addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.moved) {
    tween = null;
    const a = worldAt((drag.x / innerWidth) * 2 - 1, -(drag.y / innerHeight) * 2 + 1);
    const b = worldAt((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    if (a && b) view.target.add(a.sub(b));
    drag.x = e.clientX; drag.y = e.clientY;
  }
});
// The same on a card, a name, the boss's button or the balloon: the browser would still call it a click. Their other buttons do not open a room.
let puxando = null;
hud.addEventListener('pointerdown', (e) => { puxando = { x: e.clientX, y: e.clientY, moveu: false }; }, true);
addEventListener('pointermove', (e) => { if (puxando && Math.abs(e.clientX - puxando.x) + Math.abs(e.clientY - puxando.y) > 4) puxando.moveu = true; });
hud.addEventListener('click', (e) => { // detail 0: the keyboard
  if (e.detail && puxando?.moveu && !e.target.closest('[data-acao]')) { e.stopPropagation(); e.preventDefault(); }
  puxando = null;
}, true);
const ouvintesClique = [];
addEventListener('pointerup', (e) => {
  if (!drag) return;
  const wasDrag = drag.moved;
  drag = null;
  if (wasDrag || e.target !== canvas || sobrouDaJanela(e)) return;
  const k = salaEm(e.clientX, e.clientY);
  if (k) clicarSala(k);
});
// double-click empty space → straight back to overview
canvas.addEventListener('dblclick', (e) => {
  if (travada || sobrouDaJanela(e)) return;
  if (!salaEm(e.clientX, e.clientY)) zoomOut();
});

/* ---------- the room under the mouse: its outline, its card and "Abrir Edição" ----------
   Looked up at most once per frame, and only after the mouse, the zoom or the end of a flight changed what may be under it. */
const dica = document.createElement('div');
dica.id = 'dica'; dica.hidden = true; dica.setAttribute('aria-hidden', 'true'); hud.appendChild(dica); // the cards already say it to who does not see
let mouse = null, reolhar = false, sobre = null;
addEventListener('pointermove', (e) => { mouse = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY, alvo: e.target }; reolhar = true; });
for (const ev of ['pointerup', 'wheel', 'blur']) addEventListener(ev, () => { reolhar = true; }, { passive: true });
document.documentElement.addEventListener('pointerleave', () => { mouse = null; reolhar = true; });
function olhar() {
  reolhar = false;
  const livre = mouse && !drag?.moved && !travada && !noPalco() && !camadaDeCima(), naCena = livre && mouse.alvo === canvas;
  const k = naCena ? salaEm(mouse.x, mouse.y) : (livre && mouse.alvo.closest?.('#hud [data-sala]')?.dataset.sala) || null;
  if (k !== sobre) {
    for (const [sala, liga] of [[sobre, false], [k, true]]) for (const el of sala ? [placas[sala]?.el, salas[sala]?.pill || chefe.pill] : []) el?.classList.toggle('sobre', liga);
    sobre = k; dica.textContent = k === 'cerebro' ? 'Falar com o chefe' : k ? `Abrir ${NOMES[k]}` : '';
  }
  canvas.style.cursor = naCena && k ? 'pointer' : '';
  dica.hidden = !(naCena && k); // on a card or a name, the button is right there
  if (!dica.hidden) dica.style.transform = `translate(${Math.min(mouse.x + 16, innerWidth - 170)}px,${Math.min(mouse.y + 20, innerHeight - 44)}px)`;
}
addEventListener('keydown', (e) => {
  if (travada) return;
  const cima = camadaDeCima()?.id; if (cima && !(cima === 'sala' && e.key >= '1' && e.key <= '5')) return; // under a window nothing moves; from a room the numbers go to another
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return; // typing never fires a hotkey
  if (e.key === 'Escape') zoomOut(); // with a window open, it never gets here (src/camadas.js)
  else if (e.key === '+' || e.key === '=') zoomStep(1.5);
  else if (e.key === '-' || e.key === '_') zoomStep(1 / 1.5);
  else if (e.key === '0') zoomOut();
  else if (e.key >= '1' && e.key <= '5') { e.preventDefault(); clicarSala(ORDEM[+e.key - 1]); } // the room may put the focus in a field: the number does not go into it
});

// on-screen zoom controls
function zoomStep(f) {
  flyTo([view.target.x, 0, view.target.z], clamp(view.zoom * f, Math.min(0.72, overviewZoom()), 5.2), 350);
  if (view.zoom * f < 1.6 && focused) exitFocus(false);
  syncOverviewBtn();
}
document.getElementById('zIn').addEventListener('click', () => zoomStep(1.5));
document.getElementById('zOut').addEventListener('click', () => zoomStep(1 / 1.5));
document.getElementById('zHome').addEventListener('click', zoomOut);

function zoomOut() {
  if (focused) { exitFocus(true); return; }
  voltarPraCasa(550);
  syncOverviewBtn();
}
document.getElementById('overviewBtn').addEventListener('click', zoomOut);
function syncOverviewBtn() {
  document.getElementById('overviewBtn').classList.toggle('show',
    (view.zoom > 1.45 && !(tween && tween.toZ <= OVERVIEW.zoom + 0.05)) || !!focused);
}

/* ---------- focus on a room (Oficina main.js 676–743, without the chat rail) ---------- */
const SCREEN_RIGHT = new THREE.Vector3(1, 0, -1).normalize();
const vignette = document.getElementById('vignette');
function focusTarget(k) {
  const base = [LAYOUT[k].pos[0], 0, LAYOUT[k].pos[1] + 1];
  const boardW = PAINEL();
  const zoom = 2.5;
  const pxPerWorld = zoom * innerHeight / (2 * FR);
  // the room sits in the middle of whatever screen is left beside the panel
  const shift = ((0 - boardW) / 2 + (boardW ? 0 : 30)) / pxPerWorld;
  const dir = -shift;
  return { pos: [base[0] + SCREEN_RIGHT.x * dir, 0, base[2] + SCREEN_RIGHT.z * dir], zoom };
}
function enterFocus(k) {
  if (focused === k) return;
  placas[focused]?.el.classList.remove('foco');
  focused = k;
  focusDimTarget = 1;
  applySceneDim(k);
  vignette.classList.add('on');
  const t = focusTarget(k);
  flyTo(t.pos, t.zoom, 950, { arc: 0.10 });
  placas[k]?.el.classList.add('foco');
  syncOverviewBtn();
}
// What a click on a room asks for, always: the camera and, for who listens (src/janela.js), the window. The centre is the boss's.
// `daPlaca`: the card names what waits first, so that is what it opens.
function clicarSala(k, daPlaca = false) { enterFocus(k); if (k === 'cerebro') abrirChefe(); else ouvintesClique.forEach(f => f(k, daPlaca)); reolhar = true; }
const clicarNaPlaca = k => clicarSala(k, true);
function exitFocus(flyOut = true) {
  if (!focused) return;
  placas[focused]?.el.classList.remove('foco');
  focused = null;
  focusDimTarget = 0;
  vignette.classList.remove('on');
  if (flyOut) voltarPraCasa(700);
  syncOverviewBtn();
}
// the panel opening/closing (L) re-frames without leaving focus
function enquadrar() {
  if (focused) { const t = focusTarget(focused); flyTo(t.pos, t.zoom, 600); }
  else voltarPraCasa(550);
}

/* ---------- pose by state (Oficina poses: type · wave · slump · sip) ---------- */
const FACE_CAM = Math.PI / 4;
const POSE = { trabalhando: 'type', esperando: 'wave', problema: 'slump', inativa: 'read' };
let acenando = null; // whose turn it is in the guide: that robot stands up and waves
const mandadas = {}; // a pose asked for from outside (a party, the welcome), over the one of the state
const DE_PE = ['wave', 'cheer']; // looking at the person
// With nothing to do, each one does its own thing (src/robos.js). Who asked for less motion sees them still.
function posar(k, s, agora, dt) {
  const aceno = acenando === k, quieto = semVoo.matches, folga = s.estado === 'ocioso' && !aceno && !mandadas[k] && !quieto ? poseDeFolga(ORDEM.indexOf(k), agora) : null;
  const pose = aceno ? 'wave' : mandadas[k] || folga?.pose || POSE[s.estado] || (s.estado === 'ocioso' ? 'sip' : 'read'); s.pose = pose;
  poseWork(s.robo, pose, quieto ? 0 : agora + s.bob * 500, dt);
  const sk = s.robo.userData.cur?.standK || 0;
  s.robo.position.x = s.assento.x + (s.pe.x - s.assento.x) * sk;
  s.robo.position.z = s.assento.z + (s.pe.z - s.assento.z) * sk;
  const alvo = DE_PE.includes(pose) ? FACE_CAM : ANG + Math.PI + (pose === 'spin' ? giroDaCadeira(folga.parte) : 0);
  let d = alvo - s.robo.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  s.robo.rotation.y += d * (1 - Math.exp(-dt * 6));
  s.aviso.visible = s.estado === 'problema';
  if (s.aviso.visible) s.aviso.position.y = 6.2 * ESCALA + (quieto ? 0 : Math.sin(agora / 300) * 0.25);
}

/* ---------- cards + pills follow the islands (Oficina main.js 1337–1391, tickLOD) ---------- */
const v3 = new THREE.Vector3();
function toScreen(p) {
  v3.copy(p).project(camera);
  return [(v3.x * 0.5 + 0.5) * innerWidth, (-v3.y * 0.5 + 0.5) * innerHeight];
}
function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function vestir(d, resumida, minima) {
  if (d.resumida !== resumida) d.el.classList.toggle('resumida', d.resumida = resumida);
  if (d.minima !== minima) d.el.classList.toggle('minima', d.minima = minima);
}
// The size a card has next to its room, also while it is the small one on the floor. Measured again only when what it says or the
// window changes.
function tamanhoAoLado(d, resumida, minima) {
  const caso = `${resumida} ${minima}`;
  if (d.caso !== caso) { const antes = [d.resumida, d.minima]; vestir(d, resumida, minima); d.tamanho = { w: d.el.offsetWidth, h: d.el.offsetHeight }; d.caso = caso; if (antes[0] !== undefined) vestir(d, ...antes); }
  return d.tamanho;
}
function tickLOD() {
  const z = view.zoom;
  const limpo = document.body.classList.contains('limpo') || noPalco();
  const rightEdge = innerWidth - (limpo ? 0 : LARGURA_COLUNA + 26);
  // Cards are drawn at their real size at any zoom, so what they say can always be read. Next to their rooms while the whole office is in
  // view, shorter in a small window (.resumida). Close, or when the edge of the screen would push one away from its room, it becomes the
  // smallest one (.minima: name, mark and the way in) and goes on the floor of its own room, where it covers no other.
  const resumida = cartoesResumidos(), minima = cartoesMinimos(), perto = z > 1.25, topo = 12 + 46 * smooth(1.2, 1.45, z), gap = minima ? 8 : resumida ? 12 : 22;
  // The corners belong to the buttons of the page: the way back, the help and the zoom.
  const segura = (l, t, w, h, embaixo) => [clamp(l, 8, Math.max(8, rightEdge - w)), clamp(t, topo, Math.max(topo, innerHeight - h - embaixo))];
  const doChefe = (([x, y], w, h) => ({ x: x - w / 2, y: y - h * 0.6, w, h }))(toScreen(new THREE.Vector3(1, 0, 1).setLength(LAYOUT.cerebro.raio)), chefe.pill.offsetWidth, chefe.pill.offsetHeight);
  { // the boss's button, on the front edge of his island: over the dome it would cover him, and the room behind
    chefe.pill.style.display = limpo ? 'none' : 'block';
    chefe.pill.style.transform = `translate(${doChefe.x}px,${doChefe.y}px)`; // a button: always at its real size
    chefe.pill.style.opacity = focused && focused !== 'cerebro' ? 1 - 0.85 * focusDim : 1;
  }
  const bate = (a, b, folga = 4) => a.x < b.x + b.w + folga && a.x + a.w + folga > b.x && a.y < b.y + b.h + folga && a.y + a.h + folga > b.y;
  // His button is always whole: in a small window a card over it goes a little up or down.
  const semCobrir = (x, y, w, h) => (!bate({ x, y, w, h }, doChefe) ? y : y + h / 2 < doChefe.y + doChefe.h / 2 ? doChefe.y - h - 4 : doChefe.y + doChefe.h + 4);
  const lugares = limpo ? [] : ORDEM.map(k => {
    const d = placas[k], corners = d.cantos.map(toScreen);
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    // Each card stays on its room's assigned side, including during pan and zoom.
    const { w, h } = tamanhoAoLado(d, resumida, minima), fora = resumida ? 0.64 : 0.38; // how much of a corner card is past its room
    let left, top;
    if (d.lado.startsWith('top')) {
      left = (minX + maxX - w) / 2;
      if (d.lado === 'top-left') left = minX - w * fora;
      if (d.lado === 'top-right') left = maxX - w * (1 - fora);
      top = minY - h - gap;
    } else {
      left = d.lado === 'left' ? minX - w - gap : maxX + gap;
      top = minY + (maxY - minY) * 0.3 - (minima ? 14 : 50); // from the title down: a taller card never climbs over the room behind
    }
    // Stop at the viewport edge continuously; never jump to another free slot.
    const [x, seguro] = segura(left, top, w, h, d.lado.endsWith('right') ? 170 : 62), y = semCobrir(x, seguro, w, h);
    return { k, d, minX, maxX, minY, maxY, x, y, w, h, noChao: perto || Math.abs(x - left) > w * 0.35 || Math.abs(y - top) > h * 0.25 };
  });
  for (const [i, l] of lugares.entries()) if (!l.noChao) l.noChao = lugares.slice(0, i).some(o => !o.noChao && bate(o, l)); // pushed against another at the edge
  const postas = [doChefe]; // the ones next to their rooms choose first
  for (const l of lugares.sort((a, b) => a.noChao - b.noChao)) {
    const { k, d, noChao } = l, [cx, cy] = toScreen(salas[k].centro);
    vestir(d, resumida || noChao, minima || noChao);
    const w = d.el.offsetWidth, h = d.el.offsetHeight;
    // A room out of the view has no card: it would only cover another one. Who is there leaves a little later than it arrives: on the
    // line between the two, a slow drag would make it blink.
    const some = d.mostra ? 12 : 0;
    let { x, y } = l, aVista = cx >= -some && cx <= rightEdge + some && cy >= -some && cy <= innerHeight + some;
    if (noChao) { // the front half of the floor: the robot and its name are at the back
      [x, y] = segura(cx - w / 2, cy + (l.maxY - l.minY) * 0.12 - h / 2, w, h, 62);
      if (y + h > innerHeight - 165) x = Math.min(x, rightEdge - 72 - w);
      const largo = l.maxX - l.minX, folgada = largo > w * 1.2, livre = semCobrir(x, y, w, h);
      // Over a smaller room it could end on the next one: not on the middle of it.
      const meioDe = o => ({ x: o.minX + (o.maxX - o.minX) * 0.35, y: o.minY + (o.maxY - o.minY) * 0.35, w: (o.maxX - o.minX) * 0.3, h: (o.maxY - o.minY) * 0.3 });
      if (folgada || !lugares.some(o => o !== l && bate(meioDe(o), { x, y: livre, w, h }, 0))) y = livre;
      // From afar a card is bigger than a room: one that left its own, or that would cover another card, helps nobody. Over a room with
      // place to spare, the column and the buttons of the page may push it a little past the edge.
      const mx = x + w / 2, my = y + h / 2, longe = folgada ? largo * (d.mostra ? 0.28 : 0.22) : 0;
      aVista &&= mx >= l.minX - longe && mx <= l.maxX + longe && my >= l.minY - (l.maxY - l.minY) && my <= l.maxY + h && !postas.some(p => bate(p, { x, y, w, h }, d.mostra ? 0 : 8));
    }
    d.mostra = aVista;
    if (aVista) postas.push({ x, y, w, h });
    // During the way back from a room, the card is there without being seen: the focus returns to the one that opened the room.
    const volta = !!focused || !!tween?.praCasa;
    d.el.style.transform = `translate(${x}px,${y}px)`;
    d.el.style.visibility = aVista || volta ? '' : 'hidden';
    d.el.style.pointerEvents = aVista ? '' : 'none';
    d.el.style.opacity = !aVista ? 0 : focused === k ? 1 : 1 - 0.75 * focusDim; // unfocused cards recede with the scene
    d.caixa = { x, y, w, h, noAlto: noChao || d.lado.startsWith('top'), direita: rightEdge, aVista };
  }
  // The names of the robots are always at their real size too, so they only show up where they fit: when a room is more than twice as wide as
  // the longest of them, and over nothing else. In the whole office the cards already say whose each room is. Who is there leaves a little
  // later, as the cards do.
  const nomes = [...postas], maior = Math.max(...Object.values(salas).map(s => s.pill.offsetWidth));
  for (const [k, s] of Object.entries(salas)) {
    const p = s.robo.position, [sx, sy] = toScreen(v3.set(p.x, p.y + 5.9 * 1.12 * ESCALA, p.z).clone()), sala = lugares.find(l => l.k === k);
    s.pill.style.display = limpo ? 'none' : 'block';
    const w = s.pill.offsetWidth, h = s.pill.offsetHeight, eu = { x: sx - w / 2, y: sy - h, w, h };
    s.comNome = !!sala && sala.maxX - sala.minX > maior * (s.comNome ? 2 : 2.15) && !nomes.some(o => bate(o, eu, s.comNome ? 0 : 8));
    if (s.comNome) nomes.push(eu);
    s.pill.style.transform = `translate(${sx}px,${sy}px) translate(-50%,-100%)`;
    s.pill.style.visibility = s.comNome ? '' : 'hidden';
    s.pill.style.opacity = focused && focused !== k ? 1 - 0.85 * focusDim : 1;
  }
}

const ticks = [];
window.ESC = { salas, cena: scene, camera, toScreen, portas, ilhas, placas: Object.fromEntries(ORDEM.map(k => [k, placas[k].el])),
  aoClicarSala: f => ouvintesClique.push(f), clicarNaPlaca, placaMudou: k => { placas[k].caso = null; }, caixaDaPlaca: k => placas[k].caixa, convidar: k => { convidada = k; }, aoTick: f => ticks.push(f), tema: setTema, enquadrar, entrar: enterFocus, visaoGeral: zoomOut,
  focada: () => focused, parada: () => !tween, view, posar: (k, pose) => { if (pose) mandadas[k] = pose; else delete mandadas[k]; },
  // For the onboarding and the guide: lock the camera, show a room (null = the whole Oficina) and make its robot wave.
  travar: sim => { travada = sim; drag = null; },
  apresentar: k => { acenando = k; if (k) enterFocus(k); else if (focused) exitFocus(true); else enquadrar(); } };
let convidada = null; // the room the invitation points to (src/convite.js)
contorno = window.ESC.contorno = criarContorno(window.ESC, { claro: document.body.classList.contains('claro') });
window.ESC.efeitos = criarEfeitos(window.ESC, renderer, { claro: document.body.classList.contains('claro') });

/* ---------- boot ---------- */
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  // On the way back, the place it was flying to was for the size before.
  if (!focused && (!tween || tween.praCasa)) { tween = null; view.arc = 0; reolhar = true; view.target.set(...overviewPos()); view.zoom = overviewZoom(); }
  applyCamera();
}
addEventListener('resize', resize);
resize();
document.fonts?.ready.then(() => { for (const k of ORDEM) placas[k].caso = null; }); // the cards were measured with another letter
{ // deterministic view hooks for headless screenshots: #view=edicao | #zoom=2.2
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('zoom')) view.zoom = parseFloat(h.get('zoom')) || 1;
  if (h.get('view') && salas[h.get('view')]) enterFocus(h.get('view'));
  syncOverviewBtn();
}

let ultimo = performance.now();
function loop(agora) {
  const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora;
  tickTween(agora);
  applyCamera();
  tickDim(dt);
  leds.tick(agora, camera, focused);
  const centroApagado = !!focused && focused !== 'cerebro';
  domo.tick(agora, dt, centroApagado);
  const doChefe = acenando === 'cerebro' ? 'wave' : semVoo.matches ? 'read' : poseDeFolga(ORDEM.length, agora).pose;
  poseWork(chefe.robo, ['spin', 'stretch'].includes(doChefe) ? 'read' : doChefe, semVoo.matches ? 0 : agora + chefe.bob * 500, dt); // he does not leave his desk
  for (const [k, s] of Object.entries(salas)) posar(k, s, agora, dt);
  tickLOD();
  for (const f of ticks) f(agora, dt);
  if (reolhar) olhar();
  contorno.acender(sobre || convidada, { pulsar: !sobre }); contorno.tick(agora);
  syncOverviewBtn();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
import('./painel.js').then(m => m.iniciarPainel(window.ESC)).catch(e => console.error(e));
