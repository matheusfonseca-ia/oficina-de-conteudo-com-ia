// Regras do modo lote (editar vários vídeos de uma vez), usadas pela página (app.js)
// e pelo servidor. Não usa DOM nem Node: roda nos dois.

// Formatos que param no meio da edição pra pessoa escolher algo: travariam a fila.
export const SO_UM_POR_VEZ = ['cortes-de-video-longo'];

export function orientacaoDe(v) {
  if (!v) return null;
  if (v.orientacao === 'vertical' || v.orientacao === 'horizontal') return v.orientacao;
  const [w, h] = String(v.resolucao || '').split(/x/i).map(Number);
  if (w && h && w !== h) return w > h ? 'horizontal' : 'vertical';
  return null;
}

export function orientacaoLote(videos) {
  const os = new Set(videos.map(orientacaoDe).filter(Boolean));
  if (os.size > 1) return 'misto';
  return os.size ? [...os][0] : null;
}

export function formatoServe(f, orientacao) {
  if (!f || SO_UM_POR_VEZ.includes(f.id)) return false;
  if (orientacao === 'vertical') return f.orient === 'v';
  if (orientacao === 'horizontal') return f.orient === 'h';
  return true;
}

export function faltaLote({ videos, audios, usoAudio, lote, formatoComum, formatos }) {
  if (lote.marcados.length < 2) return 'Marque pelo menos dois vídeos, ou escolha editar um vídeo só';
  if (SO_UM_POR_VEZ.includes(formatoComum)) return 'O Cortes de Vídeo Longo é editado um vídeo por vez. Escolha outro formato pro lote';
  for (let j = 0; j < (audios || []).length; j++) {
    if (usoAudio[j] !== 'voz') continue;
    const dono = lote.audioVideo[j];
    if (dono === undefined || dono === null || !lote.marcados.includes(Number(dono))) return `Diga de qual vídeo é a voz do arquivo ${audios[j].arquivo}`;
  }
  for (const i of lote.marcados) {
    const x = lote.excecoes[i];
    if (x?.formato && !x.estilo) return `Escolha o estilo visual do vídeo ${videos[i].arquivo}`;
    const fid = x?.formato || formatoComum;
    if (!fid) continue;
    if (!formatoServe(formatos.find((f) => f.id === fid), orientacaoDe(videos[i]))) {
      return `O formato não combina com ${videos[i].arquivo}: troque o formato dele em "Ajustes por vídeo"`;
    }
  }
  return '';
}

export function saidaLote({ videos, audios, usoAudio, lote, formatos, nomeEstilo, saidaDoVideo }) {
  return {
    videos: lote.marcados.map((i) => {
      const x = lote.excecoes[i];
      const f = x?.formato ? formatos.find((ff) => ff.id === x.formato) : null;
      return {
        arquivo: videos[i].arquivo,
        orientacao: orientacaoDe(videos[i]),
        saida: saidaDoVideo(i),
        audios: (audios || []).filter((a, j) => usoAudio[j] === 'voz' && Number(lote.audioVideo[j]) === i).map((a) => a.arquivo),
        formato: f ? { id: f.id, nome: f.nome } : null,
        estiloVisual: f && x.estilo ? { id: x.estilo, nome: nomeEstilo(x.estilo) } : null,
        observacoes: (lote.obs[i] || '').trim() || null,
      };
    }),
    revisao: lote.revisao,
    ritmo: lote.ritmo,
  };
}

// Conferência do servidor: a página já impede tudo isso, mas o arquivo de escolhas
// é a entrada da edição e não pode chegar torto.
export function validarLote(corpo, contexto, formatoComum) {
  const l = corpo.lote;
  if (!l || !Array.isArray(l.videos)) return 'Faltou a lista de vídeos do lote.';
  if (l.videos.length < 2) return 'Marque pelo menos dois vídeos, ou escolha editar um vídeo só.';
  if (SO_UM_POR_VEZ.includes(formatoComum)) return 'O Cortes de Vídeo Longo é editado um vídeo por vez.';
  if (!['revisar', 'direto'].includes(l.revisao)) return 'Escolha como fica a revisão.';
  if (!['fila', 'paralelo'].includes(l.ritmo)) return 'Escolha o ritmo do lote.';
  if (l.ritmo === 'paralelo' && !contexto.podeParalelo) return 'Este agente não consegue editar vídeos ao mesmo tempo. Escolha um vídeo por vez.';
  const naPasta = new Set((contexto.videos || []).map((v) => v.arquivo));
  const audiosNaPasta = new Set((contexto.audios || []).map((a) => a.arquivo));
  const vistos = new Set();
  const audiosUsados = new Set();
  for (const v of l.videos) {
    if (!naPasta.has(v.arquivo)) return `O vídeo ${v.arquivo} não está na pasta.`;
    if (vistos.has(v.arquivo)) return `O vídeo ${v.arquivo} apareceu duas vezes.`;
    vistos.add(v.arquivo);
    for (const a of v.audios || []) {
      if (!audiosNaPasta.has(a)) return `O áudio ${a} não está na pasta.`;
      if (audiosUsados.has(a)) return `O áudio ${a} foi ligado a dois vídeos.`;
      audiosUsados.add(a);
    }
    if (v.formato) {
      if (SO_UM_POR_VEZ.includes(v.formato.id)) return 'O Cortes de Vídeo Longo é editado um vídeo por vez.';
      if (!(contexto.formatos || []).includes(v.formato.id)) return `O formato ${v.formato.id} não está instalado.`;
      if (!v.estiloVisual?.id) return `Falta o estilo visual do vídeo ${v.arquivo}.`;
    }
  }
  return '';
}
