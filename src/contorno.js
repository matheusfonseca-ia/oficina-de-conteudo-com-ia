// The line around an island that says "this one": on the room under the mouse and, pulsing, on the one the invitation points to.
// One plane and one material for all of them, moved to the island in question: no shadow, no light, nothing drawn while it is off.
import * as THREE from 'three';
import { CORES, LAYOUT } from './layout.js';

const FOLGA = 6; // how far past the island the glow may reach
const CANTO = 0.9; // the corner of an island (makePlinth)
const VERT = `varying vec2 vP;
void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// d: distance to the edge of the island, in its own units (> 0 outside). The line is never thinner than two pixels.
const FRAG = `uniform vec3 uCor; uniform float uNivel, uCanto; uniform vec2 uMeia; varying vec2 vP;
void main() {
  vec2 q = abs(vP) - uMeia + uCanto;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uCanto, px = fwidth(d);
  float linha = 1.0 - smoothstep(0.0, px, abs(d - 0.95) - max(0.32, px));
  float brilho = d > 0.0 ? 0.42 * exp(-d / 1.5) * smoothstep(${FOLGA.toFixed(1)}, 3.0, d) : 0.13;
  gl_FragColor = vec4(uCor, max(linha, brilho) * uNivel);
}`;
// As the LEDs do: the colour goes out as it is written, without a colour-space pass.
// The neon of the LEDs glows on the dark floor; on the light page it is the dark one of the room that shows.
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
const cores = Object.fromEntries(Object.entries(CORES).map(([k, c]) => [k, { escuro: rgb(c.led.startsWith('#') ? c.led : c.chip), claro: rgb(c.ink) }]));

export function criarContorno(ESC, { claro = false } = {}) {
  const uniforms = { uCor: { value: new THREE.Vector3() }, uNivel: { value: 0 }, uCanto: { value: CANTO }, uMeia: { value: new THREE.Vector2() } };
  const plano = new THREE.Mesh(undefined, new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }));
  plano.name = 'contorno'; plano.visible = false; plano.renderOrder = 2; ESC.cena.add(plano);
  const calmo = matchMedia('(prefers-reduced-motion: reduce)'), formas = new Map();
  // The shader measures in the units of the scene: the plane has the real size, one for the rooms and one for the round centre.
  function forma(L) {
    const lado = L.w + 2 * FOLGA; if (!formas.has(lado)) formas.set(lado, new THREE.PlaneGeometry(lado, lado).rotateX(-Math.PI / 2));
    return formas.get(lado);
  }
  let sala = null, pulsa = false, desde = 0;
  const pintar = () => { if (sala) uniforms.uCor.value.copy(cores[sala][claro ? 'claro' : 'escuro']); };
  return {
    acender(nova, { pulsar = false } = {}) {
      pulsa = pulsar; if (nova === sala) return;
      sala = nova; plano.visible = !!sala; desde = performance.now(); if (!sala) return;
      const L = LAYOUT[sala];
      plano.geometry = forma(L); plano.position.set(L.pos[0], 0.14, L.pos[1]); // a hair over the glow of the LEDs
      uniforms.uMeia.value.set(L.w / 2, L.d / 2); uniforms.uCanto.value = L.raio || CANTO; pintar();
    },
    tema(novo) { claro = novo; pintar(); },
    tick(agora) {
      if (!sala) return;
      const t = Math.max(0, agora - desde);
      uniforms.uNivel.value = calmo.matches ? 1 : Math.min(1, t / 160) * (pulsa ? 0.62 + 0.38 * Math.cos(t / 420) : 1); // one beat every 2.6 s
    },
    estado: () => ({ sala, pulsando: !!sala && pulsa && !calmo.matches, nivel: uniforms.uNivel.value }),
  };
}
