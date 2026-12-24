// What an idea of the bank is already good for. Pure — no node:* imports, because the page (src/) bundles it too.
export const viraQue = i => [i.destinos.video && 'vídeo', i.destinos.carrossel && 'carrossel'].filter(Boolean).join(' e ') || 'vídeo';
// Why nothing else can be asked of this idea (a script, a change, trying again), or null while it is open.
export const porQueFechou = i => (i.status === 'aprovada' ? `Essa ideia já virou ${viraQue(i)}.` : i.status === 'recusada' ? 'Essa ideia está em Recusadas. Recupere ela primeiro.' : null);
