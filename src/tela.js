import * as THREE from 'three';
// The live monitor on each room's desk: a 512×320 canvas (16:10, as the Oficina's live screens).
const LARGURA = 456, X = 28;
export function criarTela(cor) {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 320;
  const x = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  let ultimo = '', mostrando = null;
  // At most `max` lines; what does not fit ends in "…". Returns where the last one is.
  function escrever(texto, y, max, altura) {
    const cabe = t => x.measureText(t).width <= LARGURA, linhas = [''];
    for (const p of texto.split(' ')) { const com = linhas.at(-1) ? `${linhas.at(-1)} ${p}` : p; if (cabe(com) || !linhas.at(-1)) linhas[linhas.length - 1] = com; else linhas.push(p); }
    if (linhas.length > max) { linhas.length = max; linhas[max - 1] += '…'; }
    linhas.forEach((l, i) => { while (!cabe(l) && l.length > 2) l = `${l.replace(/…$/, '').slice(0, -1).trimEnd()}…`; x.fillText(l, X, y + i * altura); });
    return y + (linhas.length - 1) * altura;
  }
  function desenhar({ titulo = '', linha = '', progresso = null, tempo = null } = {}) {
    const chave = `${titulo}|${linha}|${progresso == null ? '' : progresso.toFixed(2)}|${tempo ?? ''}`;
    if (chave === ultimo) return; ultimo = chave; mostrando = { titulo, linha, progresso, tempo };
    x.fillStyle = '#16171B'; x.fillRect(0, 0, 512, 320);
    x.fillStyle = cor; x.fillRect(0, 0, 512, 10);
    x.fillStyle = '#FFFFFF'; x.font = '700 40px Manrope, sans-serif'; const fim = escrever(titulo, 66, 2, 44);
    x.fillStyle = '#B9BCC4'; x.font = '500 28px Manrope, sans-serif'; escrever(linha, fim + 44, tempo && fim > 66 ? 2 : 3, 34);
    if (tempo) { x.fillStyle = cor; let corpo = 34; do x.font = `700 ${corpo}px Manrope, sans-serif`; while (x.measureText(tempo).width > LARGURA && (corpo -= 2) >= 24); escrever(tempo, 240, 1, 34); }
    if (progresso != null) {
      x.fillStyle = '#2A2C33'; x.fillRect(X, 262, LARGURA, 22);
      x.fillStyle = cor; x.fillRect(X, 262, LARGURA * Math.max(0, Math.min(1, progresso)), 22);
    }
    tex.needsUpdate = true;
  }
  desenhar({ titulo: '', linha: '' });
  return { tex, canvas, desenhar, mostrando: () => mostrando };
}
