// The light of the rooms. A room at work has a light running round its edge, its own colour on the floor and on the furniture; one that waits
// for the person keeps its LED on, and one with nothing to do dims it. On the light page there is no glow: the same thing is said with the
// dark colour of the room on the edge and its colour on the floor.
// The LED strips are of src/leds.js, a copy that is not changed here: it writes their level at every frame, and this multiplies it afterwards.
import * as THREE from 'three';
import { CORES, LAYOUT, ORDEM } from './layout.js';

const SOBRA = 2.4, CANTO = 0.9; // how far past the island the glow of the edge goes; the corner of an island (makePlinth)
export const LED = { trabalhando: 1.1, espera: 0.85, parada: 0.34 };
const PLANO = `varying vec2 vP; varying vec2 vU;
void main() { vP = position.xz; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// d: distance to the middle of the LED strip. s: where along the edge, from 0 to 1 all the way round; two lights run on it, one in front of the other.
const BORDA = `uniform vec3 uCor; uniform float uNivel, uT, uCorre, uBranco; uniform vec2 uMeia; varying vec2 vP;
void main() {
  vec2 q = abs(vP) - uMeia + ${CANTO}, u = vP / uMeia;
  float d = abs(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ${CANTO} + 0.18);
  float s = abs(u.x) > abs(u.y) ? (u.x > 0.0 ? 0.125 + u.y * 0.125 : 0.625 - u.y * 0.125) : (u.y > 0.0 ? 0.375 - u.x * 0.125 : 0.875 + u.x * 0.125);
  float f = fract(s * 2.0 - uT), luz = uCorre * exp((f - 1.0) * 5.5) * smoothstep(1.0, 0.985, f);
  float linha = 1.0 - smoothstep(0.08, 0.3, d), halo = exp(-d / 0.55) * smoothstep(${SOBRA.toFixed(1)}, 1.2, d);
  gl_FragColor = vec4(mix(uCor, vec3(1.0), uBranco * luz * linha), min(1.0, linha * (0.5 + luz) + halo * (0.28 + 0.8 * luz)) * uNivel);
}`;
const CHAO = `uniform vec3 uCor; uniform float uNivel, uForca; varying vec2 vU;
void main() { float r = length(vU - 0.5) * 2.0; gl_FragColor = vec4(uCor, uForca * uNivel * (0.35 + 0.65 * exp(-r * r * 2.2))); }`;
const CORTINA = `uniform vec3 uCor; uniform float uNivel, uT; varying vec2 vU;
void main() { float ponta = smoothstep(0.0, 0.08, vU.x) * smoothstep(1.0, 0.92, vU.x);
  gl_FragColor = vec4(uCor, 0.4 * exp(-vU.y * 4.2) * (1.0 - vU.y) * ponta * (0.82 + 0.18 * sin(vU.x * 20.0 + uT * 5.0)) * uNivel); }`;
// As the LEDs do: the colour goes out as it is written, without a colour-space pass.
export const rgb = hex => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };

export function criarBrilho(ESC, renderer, { claro = false } = {}) {
  const faixas = []; ESC.cena.traverse(o => { if (o.name === 'islandLedStrip') faixas.push(o.material.uniforms); }); // in the order of ORDEM (initLeds, src/main.js)
  const { w, d } = LAYOUT.pesquisa, lado = w - 0.4, ALTO = 5; // the five are the same size
  const geos = { borda: new THREE.PlaneGeometry(w + 2 * SOBRA, d + 2 * SOBRA).rotateX(-Math.PI / 2), chao: new THREE.PlaneGeometry(w - 0.8, d - 0.8).rotateX(-Math.PI / 2), cortina: new THREE.PlaneGeometry(lado, ALTO).translate(0, ALTO / 2, 0) };
  const luzes = new THREE.Group(); luzes.name = 'luzes'; // together: with or without them each material is another program, and only these two exist
  const material = (fragmento, uniforms, mais = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: PLANO, fragmentShader: fragmento, transparent: true, depthWrite: false, ...mais });
  const salas = ORDEM.map((k, i) => {
    const L = LAYOUT[k], grupo = new THREE.Group(), nivel = { value: 0 }, t = { value: 0 }; grupo.name = 'brilho'; grupo.visible = false; grupo.position.set(L.pos[0], 0, L.pos[1]);
    const borda = new THREE.Mesh(geos.borda, material(BORDA, { uCor: { value: new THREE.Vector3() }, uNivel: nivel, uT: t, uCorre: { value: 1 }, uBranco: { value: 0.8 }, uMeia: { value: new THREE.Vector2(L.w / 2, L.d / 2) } })); borda.position.y = 0.2; borda.renderOrder = 2;
    const chao = new THREE.Mesh(geos.chao, material(CHAO, { uCor: { value: new THREE.Vector3() }, uNivel: nivel, uForca: { value: 0.4 } })); chao.position.y = 0.19; chao.renderOrder = 1; // over the rug
    const cortina = new THREE.Group(), pano = material(CORTINA, { uCor: { value: rgb(CORES[k].led) }, uNivel: nivel, uT: t }, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    for (const [x, z, giro] of [[0, -1, 0], [0, 1, 0], [-1, 0, Math.PI / 2], [1, 0, Math.PI / 2]]) { const m = new THREE.Mesh(geos.cortina, pano); m.position.set(x * lado / 2, 0, z * lado / 2); m.rotation.y = giro; m.renderOrder = 5; cortina.add(m); }
    const luz = new THREE.PointLight(CORES[k].led, 0, 40, 1.9); luz.position.set(L.pos[0] + 1, 9, L.pos[1] + 2); luzes.add(luz);
    grupo.add(chao, borda, cortina); ESC.cena.add(grupo);
    return { k, grupo, nivel, t, borda, chao, cortina, luz, led: faixas[i].uLevel, n: 0, nLed: LED.parada, foco: 1 };
  });
  ESC.cena.add(luzes); renderer.compile(ESC.cena, ESC.camera); luzes.visible = false; // compiled now, and not in the middle of the first job
  function tema(novo) {
    claro = novo;
    for (const s of salas) {
      const { led, chip, ink } = CORES[s.k];
      for (const m of [s.borda.material, s.chao.material]) m.blending = claro ? THREE.NormalBlending : THREE.AdditiveBlending;
      s.borda.material.uniforms.uCor.value.copy(rgb(claro ? ink : led)); s.borda.material.uniforms.uBranco.value = claro ? 0 : 0.8;
      s.chao.material.uniforms.uCor.value.copy(rgb(claro ? chip : led)); s.chao.material.uniforms.uForca.value = claro ? 0.5 : 0.4;
    }
  }
  tema(claro);
  const rumo = (de, para, dt, pressa) => { const v = de + (para - de) * (1 - Math.exp(-dt * pressa)); return Math.abs(v - para) < 0.003 ? para : v; };
  return {
    tema,
    // `acesas`: only for the welcome (src/abertura.js), the rooms that are already on; null, each one says what it is doing.
    tick(agora, dt, { calmo = false, leve = false, acesas = null } = {}) {
      const foco = ESC.focada(); let alguma = false;
      for (const s of salas) {
        const sala = ESC.salas[s.k], liga = acesas ? acesas.includes(s.k) : !!sala.trabalhando;
        const led = acesas ? (liga ? LED.trabalhando : 0.05) : liga ? LED.trabalhando : ['esperando', 'problema'].includes(sala.estado) ? LED.espera : LED.parada;
        s.n = rumo(s.n, liga ? 1 : 0, dt, 5); s.nLed = rumo(s.nLed, led, dt, 5); s.foco = rumo(s.foco, foco && foco !== s.k ? 0.12 : 1, dt, 5);
        s.led.value *= s.nLed; // what src/leds.js just wrote, which already fades with the focus
        s.nivel.value = s.n * s.foco; s.grupo.visible = s.nivel.value > 0; if (!s.grupo.visible) { s.luz.intensity = 0; continue; }
        alguma = true; s.t.value = calmo ? 0 : agora / 2600; s.borda.material.uniforms.uCorre.value = calmo || leve ? 0 : 1;
        s.cortina.visible = !claro && !leve; s.luz.intensity = (claro ? 130 : 260) * s.nivel.value;
      }
      luzes.visible = alguma && !leve;
    },
    estado: () => ({ luzes: luzes.visible, salas: Object.fromEntries(salas.map(s => [s.k, { nivel: +s.nivel.value.toFixed(3), led: +s.nLed.toFixed(3), corre: s.grupo.visible && s.borda.material.uniforms.uCorre.value > 0, t: s.t.value }])) }),
  };
}
