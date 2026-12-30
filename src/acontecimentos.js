// What just happened, between two readings of the state: what is worth a party (src/festa.js) and what is worth a sound (src/sons.js).
// Pure. The first reading only says how things were, so opening or reloading the page never brings an old one back.
import { soRascunho } from '../lib/calendario.mjs';

// A post that is only a draft in the app of the network is not out yet.
const saiu = v => Object.values(v.publicacao?.contas || {}).some(c => c.status === 'publicado' && !soRascunho(c, v));
export function criarAcontecimentos() {
  // An MP4 is known by the time it was written: the same file in another ficha (Editar de novo) is not a new video.
  const vistos = new Set(); let primeira = true, esperavam = new Map();
  const novo = chave => { if (vistos.has(chave)) return false; vistos.add(chave); return true; };
  // `itens`: what waits for the person (itensEsperando, lib/esperando.mjs). → { festas: [{ sala, frase, id, nome }], som: 'pronto' | 'espera' | null }
  return (estado, itens) => {
    const festas = [];
    for (const v of estado.videos) {
      // While it exports, the file is there but the engine still checks it.
      if (v.exportadoEm && v.etapa !== 'exportando' && novo(`mp4:${v.exportadoEm}`)) festas.push({ sala: 'edicao', frase: 'Vídeo pronto!', id: v.id, nome: v.tema || '' });
      if (v.publicacao?.publicadoEm && novo(`post:${v.id}:${v.publicacao.publicadoEm}`) && saiu(v)) festas.push({ sala: 'postagem', frase: 'Post publicado!', id: v.id, nome: v.tema || '' });
    }
    const agora = new Map(itens.map(i => [i.chave, i.quantos ?? 1])), chegou = [...agora].some(([chave, n]) => n > (esperavam.get(chave) ?? 0));
    esperavam = agora;
    if (primeira) { primeira = false; return { festas: [], som: null }; }
    return { festas, som: festas.length ? 'pronto' : chegou ? 'espera' : null };
  };
}
