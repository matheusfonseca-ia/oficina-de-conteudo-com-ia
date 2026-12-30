// What goes from one room to the next: a card with the cover of the video, in the colours of the two rooms, over the dome of the boss. And the
// boxes that wait at the door of a room.
import * as THREE from 'three';
import { rbox } from './builders.js';
import { rgb } from './brilho.js';
import { ICONES } from './icones.js';
import { CORES } from './layout.js';

const DURA = 3400, JUNTOS = 4, RASTRO = 70, ALTO = 17; // ALTO: over the dome
const suave = t => t * t * (3 - 2 * t);
export function criarPacotes(ESC) {
  const vivos = [], filas = {}, claro = () => document.body.classList.contains('claro');
  const caixa = () => { const g = new THREE.Group(); const c = rbox(1.4, 1, 0.9, '#151414', 0.12); g.add(c); const t = rbox(1.4, 0.2, 0.25, '#F7F7F2', 0.06); t.position.y = 0.95; g.add(t); ESC.cena.add(g); return g; };
  // Up from the middle of one room, over the boss and down into the other. Not along the walkways: the button of the boss is a piece of the page, over the
  // scene, and the card would go by behind it. The rooms in front rise more, because it is between them and the dome, and still more from far: it keeps its size.
  function rota(de, para) {
    if (!ESC.portas[de] || !ESC.portas[para]) return null;
    const longe = Math.max(0, 0.8 / ESC.view.zoom - 1) * 11, p = (k, perto) => { const { x, z } = ESC.salas[k].centro, naFrente = Math.max(0, (x + z) / Math.hypot(x, z) / Math.SQRT2); return new THREE.Vector3(x * perto, (perto === 1 ? 6 + 10 * naFrente * Math.min(1, longe / 6) : 11 + 10 * naFrente) + longe * naFrente, z * perto); };
    return new THREE.CatmullRomCurve3([p(de, 1), p(de, 0.78), p(de, 0.36), new THREE.Vector3(0, ALTO, 0), p(para, 0.36), p(para, 0.78), p(para, 1)], false, 'centripetal');
  }
  // The card: the cover inside a frame that glows in the colour of where it goes; without a cover, the colour and the drawing of what it is.
  function desenhar(x, cor, { tipo, img }) {
    const slide = tipo === 'Carrossel', w = 216, h = slide ? 270 : 384, l = (300 - w) / 2, t = (480 - h) / 2;
    x.clearRect(0, 0, 300, 480); x.save(); x.shadowColor = cor; x.shadowBlur = 34; x.fillStyle = cor; x.beginPath(); x.roundRect(l - 9, t - 9, w + 18, h + 18, 32); x.fill(); x.fill(); x.restore();
    x.save(); x.beginPath(); x.roundRect(l, t, w, h, 25); x.clip(); x.fillStyle = '#15161A'; x.fillRect(l, t, w, h);
    if (img) { const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k; x.drawImage(img, l + (w - iw) / 2, t + (h - ih) / 2, iw, ih); }
    else { const g = x.createLinearGradient(l, t, l + w, t + h); g.addColorStop(0, `${cor}99`); g.addColorStop(1, `${cor}22`); x.fillStyle = g; x.fillRect(l, t, w, h); x.translate(150 - 60, 240 - 60); x.scale(5, 5); x.strokeStyle = '#FFFFFF'; x.lineWidth = 1.8; x.lineCap = x.lineJoin = 'round'; x.stroke(new Path2D(ICONES[tipo])); }
    x.restore();
  }
  function rastroDe(de, para) {
    const g = new THREE.BufferGeometry(), n = i => 1 - i / RASTRO, vetor = (nome, tam, f) => g.setAttribute(nome, new THREE.BufferAttribute(Float32Array.from({ length: RASTRO * tam }, f), tam));
    vetor('position', 3, () => 0); vetor('aF', 1, (_, i) => n(i)); vetor('aQ', 1, () => -1);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: claro() ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: { uDe: { value: rgb(de) }, uPara: { value: rgb(para) }, uPx: { value: 20 }, uForca: { value: claro() ? 0.42 : 0.7 } },
      vertexShader: 'attribute float aF, aQ; uniform float uPx; varying float vF, vQ; void main() { vF = aQ < 0.0 ? 0.0 : aF; vQ = aQ; gl_PointSize = uPx * (0.3 + 0.7 * aF); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uDe, uPara; uniform float uForca; varying float vF, vQ; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(uDe, uPara, vQ), pow(max(0.0, 1.0 - r), 1.5) * vF * uForca); }' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 18; p.name = 'rastro'; return p;
  }
  function soltar(v) { ESC.cena.remove(v.g); v.acabou = true; v.tex.dispose(); v.cartao.material.dispose(); if (v.rastro) { v.rastro.geometry.dispose(); v.rastro.material.dispose(); } }
  return {
    // `conteudo`: { tipo: 'Vídeo' | 'Carrossel', capa: address or null }.
    aoMudar(id, de, para, { tipo = 'Vídeo', capa = null } = {}) {
      const curva = !ESC.efeitos.calmo() && vivos.length < JUNTOS && rota(de, para); if (!curva) return;
      const tom = k => CORES[k][claro() ? 'ink' : 'led'], c = document.createElement('canvas'); c.width = 300; c.height = 480;
      const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; desenhar(x, tom(para), { tipo });
      const cartao = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false })); cartao.renderOrder = 20; cartao.name = 'cartao';
      const g = new THREE.Group(), rastro = ESC.efeitos.leve() ? null : rastroDe(tom(de), tom(para)); g.name = 'viagem'; g.add(cartao, ...(rastro ? [rastro] : [])); ESC.cena.add(g);
      const v = { g, cartao, rastro, tex, curva, t: 0, para, de }; vivos.push(v);
      if (capa) { const img = new Image(); img.onload = () => { if (v.acabou) return; desenhar(x, tom(para), { tipo, img }); tex.needsUpdate = true; }; img.src = capa; } // it leaves without waiting for the picture
    },
    fila(sala, n) { // boxes waiting at the room's door
      filas[sala] = filas[sala] || [];
      while (filas[sala].length < n) filas[sala].push(caixa());
      while (filas[sala].length > n) ESC.cena.remove(filas[sala].pop());
      const c = ESC.salas[sala].centro, L = ESC.ilhas[sala].L;
      filas[sala].forEach((g, i) => g.position.set(c.x + L.w / 2 - 1.5, 0.12 + i * 1.05, c.z + L.d / 2 - 1.5));
    },
    tick(agora, dt) {
      for (let i = vivos.length - 1; i >= 0; i--) {
        const v = vivos[i]; v.t += dt * 1000 / DURA; if (v.t >= 1 || ESC.efeitos.calmo()) { soltar(v); vivos.splice(i, 1); continue; }
        const e = suave(v.t), p = v.curva.getPointAt(e), nasce = Math.min(1, v.t / 0.1, (1 - v.t) / 0.1); // it grows at one door and goes into the other
        v.cartao.position.copy(p); v.cartao.position.y += Math.sin(agora / 260) * 0.25; v.cartao.scale.set(6 * nasce, 9.6 * nasce, 1);
        if (!v.rastro) continue;
        const pos = v.rastro.geometry.attributes.position, quem = v.rastro.geometry.attributes.aQ;
        for (let j = 0; j < RASTRO; j++) { const q = e - j * 0.0085; quem.setX(j, q > 0 ? q : -1); if (q > 0) { const r = v.curva.getPointAt(q); pos.setXYZ(j, r.x, r.y - 0.4, r.z); } }
        pos.needsUpdate = quem.needsUpdate = true; v.rastro.material.uniforms.uPx.value = 6.4 * ESC.view.zoom * innerHeight / 84 * Math.min(devicePixelRatio, 2); // 84: the height of the view at zoom 1 (src/main.js)
      }
    },
    estado: () => vivos.map(v => ({ de: v.de, para: v.para, t: v.t, em: v.cartao.position.toArray() })),
  };
}
