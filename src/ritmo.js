// How fast the scene is being drawn. Pure: it only gets the time of each frame. Under `minimo` frames per second for some seconds in a row,
// `leve` is true and the effects do less (src/efeitos.js). When the computer has room again it goes back, each time waiting longer to try.
const JANELA = 1000, SUMIU = 1000; // one count per second; a longer silence is a tab that was hidden, not a slow computer
export function criarRitmo({ minimo = 40, bom = 55, ruinsPraCair = 3, bonsPraVoltar = 20 } = {}) {
  let antes = null, desde = 0, quadros = 0, ruins = 0, bons = 0, espera = bonsPraVoltar, leve = false, fps = null;
  return {
    get leve() { return leve; }, get fps() { return fps; },
    quadro(agora) {
      if (antes === null || agora - antes > SUMIU || agora < antes) { antes = desde = agora; quadros = ruins = bons = 0; return leve; }
      antes = agora; quadros++; if (agora - desde < JANELA) return leve;
      fps = quadros * 1000 / (agora - desde); desde = agora; quadros = 0;
      if (!leve) { ruins = fps < minimo ? ruins + 1 : 0; if (ruins >= ruinsPraCair) { leve = true; bons = 0; } }
      else { bons = fps >= bom ? bons + 1 : 0; if (bons >= espera) { leve = false; ruins = 0; espera *= 3; } }
      return leve;
    },
  };
}
