// What an idea of the bank is already good for. Pure — no node:* imports, because the page (src/) bundles it too.
// `temVideo`: the video made from it is there to be watched (videoPronto, lib/ficha.mjs). Until then nothing says that it became one.
const virou = (i, temVideo) => [temVideo && i.destinos.video && 'vídeo', i.destinos.carrossel && 'carrossel'].filter(Boolean).join(' e ');
export const situacaoDaIdeia = (i, temVideo) => (i.destinos.video && !temVideo ? 'Em produção' : `Virou ${virou(i, temVideo) || 'vídeo'}`);
// Why nothing else can be asked of this idea (a script, a change, trying again), or null while it is open.
export const porQueFechou = (i, temVideo = false) => (i.status === 'aprovada' ? (i.destinos.video && !temVideo ? 'Essa ideia já está em produção.' : `Essa ideia já virou ${virou(i, temVideo) || 'vídeo'}.`) : i.status === 'recusada' ? 'Essa ideia está em Recusadas. Recupere ela primeiro.' : null);
// Is what was asked for (`trabalho`: 'roteiro' or 'angulos') there to be read? The other angles only while the idea is still to be decided: refused, or made
// into a video, meanwhile, the script it has is the old one.
export const chegouOPedido = (i, trabalho) => !!i?.roteiro && !i.erro && (trabalho !== 'angulos' || (i.status === 'nova' && i.roteiros.length > 1));
