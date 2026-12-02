// Regras puras do modo lote da Máquina de Edição: nomes de pasta, escolhas de
// cada vídeo, o lote.json e o lote.md. Sem acesso a disco (a CLI em lote.mjs faz isso).
import path from 'node:path';

export const ESTADOS = {
  'na-fila': 'na fila',
  'editando': 'editando',
  'pronto-pra-revisar': 'pronto pra revisar',
  'em-revisao': 'em revisão',
  'aprovado': 'aprovado, esperando exportar',
  'exportando': 'exportando',
  'exportado': 'exportado',
  'falhou': 'falhou',
};

const ROTULO_REVISAO = { revisar: 'assistir e aprovar cada vídeo antes de exportar', direto: 'exportar tudo direto' };
const ROTULO_RITMO = { fila: 'um vídeo por vez', paralelo: 'vários ao mesmo tempo' };

export function nomeSeguro(nome) {
  const base = String(nome || '').normalize('NFC');
  const limpo = base.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 80);
  return limpo || 'video';
}

// Nome da subpasta de um vídeo: o nome do arquivo sem extensão. Se já existir uma
// pasta com esse nome, ou outro vídeo do lote já usou, acrescenta " 2", " 3"...
// `usados` guarda nomes em minúsculas (Windows não diferencia maiúscula).
export function subpastaLivre(arquivo, existe, usados) {
  const raiz = nomeSeguro(path.parse(arquivo).name);
  let nome = raiz;
  for (let i = 2; existe(nome) || usados.has(nome.toLowerCase()); i++) nome = `${raiz} ${i}`;
  return nome;
}

export function exportacaoPara(exp, saida) {
  if (!exp) return exp;
  const lado = parseInt(exp.resolucao, 10);
  const longo = Math.round((lado * 16) / 9);
  const vertical = saida !== 'horizontal';
  return { ...exp, largura: vertical ? lado : longo, altura: vertical ? longo : lado };
}

// Rótulos de ZERO.proporcao em painel/dados.js (copiados aqui de propósito: este arquivo não importa o painel).
const ROTULO_PROPORCAO = { vertical: 'Vertical 9:16', horizontal: 'Horizontal 16:9' };

const daRaiz = (caminho) => `../${caminho}`;
const linhaDoLote = ([k]) => k === 'Vídeos' || k === 'Revisão' || k === 'Ritmo' || k.startsWith('Só ');
const TROCADAS_PELA_EXCECAO = new Set(['Formato', 'Estilo visual', 'Caminho', 'Proporção', 'Nível', 'Legendas', 'B-roll', 'Quantos cortes', 'Duração de cada corte']);

// O edit/escolhas.json de um vídeo: igual ao de uma edição avulsa, com a exceção
// dele aplicada e os arquivos compartilhados apontando pra pasta do lote (..).
export function resolverVideo(escolhas, item) {
  const { modo, lote, salvoEm, ...comum } = escolhas;
  const v = {
    ...comum,
    video: item.arquivo,
    audios: (comum.audios || []).flatMap(({ video, ...a }) => {
      if (a.uso === 'voz') return (item.audios || []).includes(a.arquivo) ? [{ ...a, caminho: a.arquivo }] : [];
      return [{ ...a, caminho: daRaiz(a.arquivo) }];
    }),
    observacoes: [comum.observacoes, item.observacoes && `Só deste vídeo: ${item.observacoes}`].filter(Boolean).join('\n') || null,
    imagensEnviadas: (comum.imagensEnviadas || []).map(daRaiz),
    brollEnviados: (comum.brollEnviados || []).map(daRaiz),
    exportacao: exportacaoPara(comum.exportacao, item.saida),
    lote: { pastaDoLote: '..', revisao: lote.revisao, ritmo: lote.ritmo },
  };
  let resumo = (comum.resumo || []).filter((linha) => !linhaDoLote(linha));
  if (item.formato) {
    const herdar = comum.caminho === 'formato-pronto' && comum.respostas;
    v.caminho = 'formato-pronto';
    v.formato = item.formato;
    v.estiloVisual = item.estiloVisual;
    v.respostas = {
      musica: herdar ? comum.respostas.musica : (comum.audios || []).some((a) => a.uso === 'musica') ? 'Usar a música que está na pasta' : 'A do estilo',
      efeitos: herdar ? comum.respostas.efeitos : 'Os do estilo',
      corDestaque: herdar ? comum.respostas.corDestaque : 'A do estilo',
      corMarca: herdar ? comum.respostas.corMarca : null,
      aplicarAjustesFixos: herdar ? comum.respostas.aplicarAjustesFixos : comum.caminho === 'repetir-ultimo' ? true : null,
      cortes: null,
      broll: item.formato.id === 'reels-com-broll' ? (herdar && comum.respostas.broll) || 'Buscar clipes na internet' : null,
    };
    delete v.padraoCompleto;
    resumo = [['Formato', item.formato.nome], ['Estilo visual', item.estiloVisual?.nome || ''], ...resumo.filter(([k]) => !TROCADAS_PELA_EXCECAO.has(k))];
  }
  // Do zero, a proporção de cada vídeo é a da própria gravação (a escolha comum não decide).
  if (v.caminho === 'do-zero') {
    const rotuloProporcao = ROTULO_PROPORCAO[item.saida === 'horizontal' ? 'horizontal' : 'vertical'];
    v.respostas = { ...(v.respostas || {}), proporcao: rotuloProporcao };
    resumo = resumo.map((linha) => (linha[0] === 'Proporção' ? ['Proporção', rotuloProporcao] : linha));
  }
  v.resumo = [['Vídeo', item.arquivo], ...resumo];
  return v;
}

export function montarLote(escolhas, planos, criadoEm) {
  return {
    versao: 1,
    criadoEm,
    revisao: escolhas.lote.revisao,
    ritmo: escolhas.lote.ritmo,
    comum: (escolhas.resumo || []).filter((linha) => !linhaDoLote(linha)).map(([k, val]) => `${k}: ${val}`).join('; '),
    exportacao: escolhas.exportacao || null,
    videos: planos.map(({ item, sub }) => ({
      arquivo: item.arquivo,
      subpasta: sub,
      formato: item.formato?.nome || null,
      estilo: item.estiloVisual?.nome || null,
      observacoes: item.observacoes || null,
      estado: 'na-fila',
      motivo: null,
    })),
  };
}

const celula = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\r?\n/g, ' ');

export function gerarMd(lote) {
  const linhas = lote.videos.map((v, n) => `| ${n + 1} | ${celula(v.arquivo)} | ${celula(v.subpasta)} | ${celula(v.formato || 'comum')} | ${celula(v.estilo || 'comum')} | ${ESTADOS[v.estado] || v.estado}${v.motivo ? `: ${celula(v.motivo)}` : ''} | ${celula(v.observacoes)} |`);
  return [
    '# Lote de edição',
    '',
    `Criado em ${String(lote.criadoEm).slice(0, 10)}. Revisão: ${ROTULO_REVISAO[lote.revisao] || lote.revisao}. Ritmo: ${ROTULO_RITMO[lote.ritmo] || lote.ritmo}.`,
    `Escolha comum: ${celula(lote.comum)}.`,
    '',
    'Este arquivo é gerado pela Máquina de Edição a partir de `edit-lote/lote.json`. Não edite à mão.',
    '',
    '| # | Vídeo | Pasta | Formato | Estilo | Estado | Observações |',
    '|---|---|---|---|---|---|---|',
    ...linhas,
    '',
  ].join('\n');
}

// Ao retomar um lote interrompido, o que estava no meio volta um passo.
const VOLTA = { editando: 'na-fila', 'em-revisao': 'pronto-pra-revisar', exportando: 'aprovado' };

export function retomar(lote) {
  return { ...lote, videos: lote.videos.map((v) => (VOLTA[v.estado] ? { ...v, estado: VOLTA[v.estado], motivo: null } : v)) };
}

export function resumir(lote) {
  const porEstado = {};
  for (const v of lote.videos) porEstado[v.estado] = (porEstado[v.estado] || 0) + 1;
  return { total: lote.videos.length, porEstado, faltam: lote.videos.filter((v) => v.estado !== 'exportado').map((v) => v.subpasta) };
}
