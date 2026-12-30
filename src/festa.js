// The party of what just got ready: confetti, a ring that leaves the island, the robot jumping and what happened written under the room. One at
// a time, about four seconds. What it draws exists only while it lasts. The words are for who looks at the scene: the notice at the bottom
// (avisar, src/util.js) says the same thing, with the way to it, and is the one that is read out loud.
import * as THREE from 'three';
import { CORES, LARGURA_COLUNA, coresDaSala } from './layout.js';
import { comeco } from '../lib/comeco.mjs';

export const DURA = 4000, NA_FILA = 3;
const OURO = '#FFD23F';
export function criarFesta(ESC, { claro = () => false } = {}) {
  const hud = document.getElementById('hud'), fila = []; let atual = null, soma = 0;
  const cor = new THREE.Color(), o = new THREE.Object3D(), ponta = new THREE.Vector3();
  function montar({ sala, frase, nome }, leve) {
    const quantos = leve ? 90 : 280, { x, z } = ESC.salas[sala].centro, tons = [...['edicao', 'pesquisa', 'roteiro', 'postagem'].map(k => CORES[k][claro() ? 'ink' : 'led']), OURO, claro() ? CORES.edicao.chip : '#FFFFFF'];
    const papel = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.2, 0.72), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false, depthTest: false, transparent: true }), quantos);
    papel.renderOrder = 21; papel.frustumCulled = false; papel.name = 'confete';
    const pecas = Array.from({ length: quantos }, (_, i) => { papel.setColorAt(i, cor.set(tons[i % tons.length])); const a = Math.random() * Math.PI * 2, f = 5 + Math.random() * 22; return { x: Math.cos(a) * f, z: Math.sin(a) * f, y: 17 + Math.random() * 25, rx: Math.random() * 9, ry: Math.random() * 9, d: Math.random() * 0.25 }; });
    const anel = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 80).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: claro() ? CORES[sala].ink : CORES[sala].led, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false }));
    anel.position.set(x, 0.3, z); anel.name = 'anel';
    const el = document.createElement('div'); el.className = 'festa da-sala'; el.style.cssText = coresDaSala(sala); el.setAttribute('aria-hidden', 'true');
    const b = document.createElement('b'), s = document.createElement('span'); b.textContent = frase; s.textContent = comeco(nome); el.append(b, ...(nome ? [s] : [])); hud.append(el);
    ESC.cena.add(papel, anel); ESC.posar(sala, 'cheer'); soma++;
    return { sala, papel, pecas, anel, el, x, z, ini: null };
  }
  function acabar() {
    if (!atual) return; const { papel, anel, el, sala } = atual; atual = null;
    ESC.cena.remove(papel, anel); papel.geometry.dispose(); papel.material.dispose(); papel.dispose(); anel.geometry.dispose(); anel.material.dispose(); el.remove(); ESC.posar(sala, null);
  }
  function andar(f, t) { // t in seconds
    f.pecas.forEach((p, i) => {
      const u = Math.max(0, t - p.d), freio = u * (1 - Math.min(u, 3.5) * 0.14); o.position.set(f.x + p.x * freio, 3 + p.y * u - 8.5 * u * u, f.z + p.z * freio);
      o.rotation.set(p.rx * u * 1.6, p.ry * u * 1.6, p.rx); o.scale.setScalar(t > 2.6 ? Math.max(0, 1 - (t - 2.6) / 0.9) : 1); o.updateMatrix(); f.papel.setMatrixAt(i, o.matrix);
    });
    f.papel.instanceMatrix.needsUpdate = true;
    const a = Math.min(1, t / 1.3); f.anel.scale.setScalar(6 + 17 * a); f.anel.material.opacity = 1 - a; f.anel.visible = a < 1;
    // Under the island, whole on the screen and over neither the column nor the notice at the bottom.
    const [x, y] = ESC.toScreen(ponta.set(f.x + 11.5, -3, f.z + 11.5)), w = f.el.offsetWidth / 2 + 10, direita = innerWidth - (innerWidth > 560 ? LARGURA_COLUNA + 26 : 0);
    f.el.style.transform = `translate(${Math.max(w, Math.min(direita - w, x)).toFixed(1)}px,${Math.max(60, Math.min(innerHeight - f.el.offsetHeight - 84, y + 14)).toFixed(1)}px) translate(-50%,0)`;
  }
  return {
    // Asked for with the scene covered, there is only the notice. More than some at once: the oldest ones are only told by it too.
    festejar(festa) { fila.push(festa); if (fila.length > NA_FILA) fila.shift(); },
    // `pode`: nothing over the scene and nobody asked for less motion.
    tick(agora, { pode = true, leve = false } = {}) {
      if (!pode) { fila.length = 0; acabar(); return; }
      if (!atual && fila.length) atual = montar(fila.shift(), leve);
      if (!atual) return;
      atual.ini ??= agora; const t = (agora - atual.ini) / 1000; if (t * 1000 >= DURA) acabar(); else andar(atual, t);
    },
    estado: () => ({ sala: atual?.sala || null, naFila: fila.length, soma }),
  };
}
