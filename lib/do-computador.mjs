// What comes up from the student's computer (lib/computador.mjs), made again here from a closed list of fields, types and sizes. The panel, the page and the rooms only
// read what this file wrote: whoever has the credential of the computer writes no word that this server did not expect.
import { limparCores } from './estilos-de-edicao.mjs';
import { ehPasso, passosConhecidos } from './passos.mjs';
import { semAspas } from './runner-sala.mjs';

const objeto = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), lista = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const texto = (v, max) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, max) : '');
const id = v => (typeof v === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(v) && v.length <= 80 ? v : null);
const numero = v => { const n = typeof v === 'boolean' || v === null || v === '' ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? n : undefined; };
// Only what has a value: a field that is missing is what the panel already knows how to read.
const comValor = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
// The name of a file, without the folder it was in; '' when it is not one.
export const nomeDeArquivo = v => { const n = texto(typeof v === 'string' ? v.split(/[\\/]/).at(-1) : '', 255); return /^\.*$/.test(n) ? '' : n; };

const PASTAS = ['broll', 'imagens', 'roteiro'], FERRAMENTAS = ['node', 'ffmpeg', 'python', 'hyperframes'], DO_ZERO = ['proporcao', 'nivel', 'legendas', 'estilo', 'musica', 'efeitos', 'verificar'];
const arquivos = (v, mais = () => ({})) => lista(v, 50).flatMap(a => { const nome = nomeDeArquivo(a?.arquivo); return nome ? [comValor({ arquivo: nome, caminho: nome, ...mais(a) })] : []; });
function preferencias(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const x = objeto(p.exportacao), zero = objeto(p.zero);
  return { resumo: lista(p.resumo, 40).filter(l => Array.isArray(l) && l.length === 2 && l.every(t => typeof t === 'string')).map(l => l.map(t => texto(t, 300))), formato: id(p.formato), estiloVisual: id(p.estiloVisual), corMarca: limparCores({ destaque: p.corMarca })?.destaque ?? null,
    ...(p.zero && { zero: comValor(Object.fromEntries(DO_ZERO.map(k => [k, id(zero[k])]))) }), ajustesFixos: lista(p.ajustesFixos, 100).map(a => texto(a, 1000)).filter(Boolean), musicaDaPasta: p.musicaDaPasta === true,
    ...(p.exportacao && { exportacao: comValor({ resolucao: /^\d{3,4}p?$/.test(x.resolucao) ? String(x.resolucao) : null, fps: numero(x.fps) }) }) };
}
// edit/painel-contexto.json, as the panel of this server reads it (motor/.../referencias/painel.md). `pasta` stays out: here the panel goes by its own folder.
export function contextoDoComputador(c) {
  const pastas = objeto(c.pastas), ferramentas = objeto(c.ferramentas);
  return { ...(Array.isArray(c.videos) && { videos: arquivos(c.videos, v => ({ orientacao: ['vertical', 'horizontal'].includes(v.orientacao) ? v.orientacao : null, resolucao: /^\d{1,5}x\d{1,5}$/i.test(v.resolucao) ? String(v.resolucao) : null, fps: numero(v.fps), duracao: numero(v.duracao) })) }),
    audios: arquivos(c.audios), pastas: Object.fromEntries(PASTAS.map(k => [k, pastas[k] === true])), ...(Array.isArray(c.formatos) && { formatos: lista(c.formatos, 200).map(id).filter(Boolean) }),
    estilosVisuais: lista(c.estilosVisuais, 300).flatMap(e => (id(e?.id) ? [comValor({ id: e.id, nome: texto(e.nome, 120) || e.id, resumo: texto(e.resumo, 400), origem: e.origem === 'pessoa' ? 'pessoa' : 'maquina', cores: limparCores(e.cores) })] : [])),
    preferencias: preferencias(c.preferencias), ferramentas: comValor(Object.fromEntries(FERRAMENTAS.map(k => [k, texto(ferramentas[k], 40)]))) };
}
// edit/estado.json. `projeto` stays out: the project is there.
export const estadoDoComputador = ({ etapa, progresso, mensagem, erro, passo, passos }) => ({ etapa: texto(etapa, 60), progresso: Math.min(1, numero(progresso) ?? 0), mensagem: texto(mensagem, 500), erro: texto(erro, 4000) || null, passo: ehPasso(passo) ? passo : null, passos: passosConhecidos(passos) });
// In a request to the AI this goes between <<< and >>>, sometimes by hands that do not clean it (the carousel of a video): nothing in it can close them.
const MAIORES = { 'resumo.md': 20_000 }; // letters; a real one has some 600
export const textoDoComputador = (nome, t) => semAspas(t).slice(0, MAIORES[nome]);
// The small JSON files, by the name they come with. null: it is not one.
export function jsonDoComputador(nome, j) {
  if (nome === 'transcript.json') return Array.isArray(j) ? j.filter(x => typeof x?.text === 'string').map(x => comValor({ text: semAspas(x.text), start: numero(x.start), end: numero(x.end) })) : null;
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  return nome === 'cores.json' ? limparCores(j) ?? {} : contextoDoComputador(j);
}
