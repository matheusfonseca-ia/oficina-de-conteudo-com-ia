import * as THREE from 'three';
// The live monitor on each room's desk: a 512×320 canvas (16:10, as the Oficina's live screens). What it says is drawn once, when it changes.
// While the room works, that same text gets a light behind it and a wave at the bottom that moves; it never takes the place of the words.
const LARGURA = 456, X = 28, A_CADA = 48; // ms between two drawings of what moves
const FUNDO = '#16171B', APAGADO = '#2A2C33';
export function criarTela(cor) {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 320;
  const x = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  let ultimo = '', mostrando = null, vivo = false, parado = false, pintadoEm = -Infinity;
  // At most `max` lines; what does not fit ends in "…". Returns where the last one is.
  function escrever(texto, y, max, altura) {
    const cabe = t => x.measureText(t).width <= LARGURA, linhas = [''];
    for (const p of texto.split(' ')) { const com = linhas.at(-1) ? `${linhas.at(-1)} ${p}` : p; if (cabe(com) || !linhas.at(-1)) linhas[linhas.length - 1] = com; else linhas.push(p); }
    if (linhas.length > max) { linhas.length = max; linhas[max - 1] += '…'; }
    linhas.forEach((l, i) => { while (!cabe(l) && l.length > 2) l = `${l.replace(/…$/, '').slice(0, -1).trimEnd()}…`; x.fillText(l, X, y + i * altura); });
    return y + (linhas.length - 1) * altura;
  }
  // `t`: seconds. A wave of sound with a light that goes along it, and the bar with a shine of its own.
  function movimento(t, progresso) {
    const base = progresso == null ? 286 : 316, alto = progresso == null ? 34 : 20;
    for (let i = 0; i < 38; i++) { const a = 5 + alto * Math.abs(Math.sin(i * 0.7 + t * 4) * Math.sin(i * 0.23 + t * 1.7)), perto = 1 - Math.min(1, Math.abs(i - ((t * 14) % 50)) / 9); x.globalAlpha = 0.45 + 0.55 * perto; x.fillStyle = cor; x.fillRect(X + i * 12, base - a, 7, a); }
    x.globalAlpha = 1;
    if (progresso > 0.02) { const ate = LARGURA * Math.min(1, progresso), onde = X - 60 + ((t * 170) % (ate + 120)), g = x.createLinearGradient(onde - 40, 0, onde + 40, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.save(); x.beginPath(); x.rect(X, 262, ate, 22); x.clip(); x.fillStyle = g; x.fillRect(onde - 40, 262, 80, 22); x.restore(); }
  }
  function pintar(t = 0) {
    const { titulo, linha, progresso, tempo } = mostrando;
    x.fillStyle = FUNDO; x.fillRect(0, 0, 512, 320);
    if (vivo) { const g = x.createLinearGradient(0, 320, 512, 0); g.addColorStop(0.35, `${cor}00`); g.addColorStop(1, `${cor}55`); x.fillStyle = g; x.fillRect(0, 0, 512, 320); }
    x.fillStyle = cor; x.fillRect(0, 0, 512, 10);
    x.fillStyle = '#FFFFFF'; x.font = '700 40px Manrope, sans-serif'; const fim = escrever(titulo, 66, 2, 44);
    x.fillStyle = vivo ? '#E4E6EC' : '#B9BCC4'; x.font = '500 28px Manrope, sans-serif'; escrever(linha, fim + 44, tempo && fim > 66 ? 2 : 3, 34);
    if (tempo) { x.fillStyle = cor; let corpo = 34; do x.font = `700 ${corpo}px Manrope, sans-serif`; while (x.measureText(tempo).width > LARGURA && (corpo -= 2) >= 24); escrever(tempo, 240, 1, 34); }
    if (progresso != null) {
      x.fillStyle = APAGADO; x.fillRect(X, 262, LARGURA, 22);
      x.fillStyle = cor; x.fillRect(X, 262, LARGURA * Math.max(0, Math.min(1, progresso)), 22);
    }
    if (vivo) movimento(t, progresso);
    tex.needsUpdate = true;
  }
  function desenhar({ titulo = '', linha = '', progresso = null, tempo = null } = {}) {
    const chave = `${titulo}|${linha}|${progresso == null ? '' : progresso.toFixed(2)}|${tempo ?? ''}`;
    if (chave === ultimo) return; ultimo = chave; mostrando = { titulo, linha, progresso, tempo }; pintar(pintadoEm > 0 ? pintadoEm / 1000 : 0);
  }
  desenhar({ titulo: '', linha: '' });
  return { tex, canvas, desenhar, mostrando: () => mostrando, vivo: () => vivo && !parado,
    // At every frame of the scene (src/efeitos.js). `parado`: on, without moving.
    animar(agora, { vivo: novo, parado: quieto }) {
      if (novo !== vivo || quieto !== parado) { vivo = novo; parado = quieto; pintadoEm = agora; pintar(agora / 1000); return; }
      if (!vivo || parado || agora - pintadoEm < A_CADA) return; pintadoEm = agora; pintar(agora / 1000);
    } };
}
