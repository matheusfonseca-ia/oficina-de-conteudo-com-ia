// The room of Análise: a folder for each video with a report and, inside it, the readings of 48 hours and 7 days. What a
// reading teaches only goes to the other rooms when the student approves it.
import { api } from './api.js';
import { decidirAprendizado, resumoNovo as haResumoNovo } from '../lib/esperando.mjs';
import { LIMITE_APRENDIZADO } from '../lib/ficha.mjs';
import { abrirTexto } from './formularios.js';
import { agir } from './acoes.js';
import { blocoDeErro, criarSecao, pastas, voltar, leitor, grupo, selo, decisao, campo, imagem } from './cartoes.js';
import { aoAbrirItem } from './janela.js';
import { linksDosPosts } from './publicar.js';
import { esc, avisar, plural, rascunho, preencherRascunho, diaTexto } from './util.js';

const NUMEROS = [['visualizacoes', 'visualizações'], ['curtidas', 'curtidas'], ['comentarios', 'comentários'], ['compartilhamentos', 'compartilhamentos'], ['salvamentos', 'salvamentos']];
const MARCOS = { '48h': '48 horas', '7d': '7 dias' };
const estrelas = nota => { const n = Math.min(5, Math.max(0, Math.round(Number(nota)) || 0)); return n ? `<div class="estrelas" role="img" aria-label="Nota ${n} de 5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</div>` : ''; };
export function numerosHtml(l) {
  const total = l?.numeros?.total || {}, itens = NUMEROS.filter(([k]) => total[k] !== null && total[k] !== undefined);
  return itens.length ? `<div class="placar">${itens.map(([k, r]) => `<div><b>${Number(total[k]).toLocaleString('pt-BR')}</b><small>${r}</small></div>`).join('')}</div>` : '';
}
const itensDe = (rotulo, itens) => campo(rotulo, Array.isArray(itens) && itens.length ? `<ul>${itens.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '');
const corpoDaLeitura = l => (l.naoAchou ? `<dl>${campo('Resultado', esc(l.resumo))}</dl>`
  : `${numerosHtml(l)}<dl>${campo('Resumo', esc(l.resumo))}${campo('Nota', estrelas(l.nota))}${itensDe('O que funcionou', l.funcionou)}${itensDe('O que melhorar', l.melhorar)}</dl>`);

// The lesson: approving puts it in the Cérebro, which every room reads.
function aprendizado(s, v, l) {
  if (!l.aprendizado || l.decisao === undefined) return '';
  const chave = `${v.id}/${l.marco}`, b = (acao, texto, forte = false) => `<button data-aprendizado="${acao}" data-marco="${esc(l.marco)}"${forte ? ' class="forte"' : ''}>${texto}</button>`;
  const titulo = '<div class="titulo-bloco">O que levar pros próximos vídeos</div>', texto = `<p>${esc(l.aprendizado)}</p>`;
  if (l.decisao === 'aprovado') return `<div class="aprendizado ok">${titulo}${texto}<div class="etapa">Aprovado. As outras salas já usam.</div></div>`;
  if (l.decisao === 'recusado') return `<div class="aprendizado">${titulo}${texto}<div class="etapa">Recusado. Nenhuma sala usa.</div><div class="acoes">${b('recuperar', 'Recuperar')}</div></div>`;
  if (s.modificando.has(chave)) return `<div class="aprendizado mudanca">${titulo}<textarea data-rascunho="aprendizado-${esc(chave)}" rows="4" maxlength="${LIMITE_APRENDIZADO}" aria-label="O aprendizado, do seu jeito"></textarea><div class="acoes"><button data-desistir="${esc(chave)}">Cancelar</button>${b('aprovar', 'Salvar e aprovar', true)}</div></div>`;
  return `<div class="aprendizado">${titulo}${texto}${decisao([b('aprovar', 'Aprovar', true), `<button data-modificar="${esc(chave)}">Modificar</button>`, b('recusar', 'Recusar')])}</div>`;
}
const leiturasDe = v => v.analise?.leituras || [];
const daSala = v => ['analise', 'aguardando-numeros'].includes(v.etapa);

// ---- the weekly summaries ----
// The week that was already opened is remembered here, with a fallback when the browser blocks storage.
const CHAVE_RESUMO = 'ofc-resumo-aberto';
export let resumoVisto = (() => { try { return localStorage.getItem(CHAVE_RESUMO) || ''; } catch { return ''; } })();
const resumoNovo = e => haResumoNovo(e, resumoVisto);
const diaDa = semana => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(semana || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(semana); };
// Written in Markdown; the reading window shows plain text, so the "#" of the headings go away.
const semMarcacao = texto => String(texto ?? '').replace(/^#{1,6}\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1');
async function abrirResumo(semana) {
  try {
    const r = await api.get(`/api/resumos/${encodeURIComponent(semana)}`);
    abrirTexto('Resumo da semana', semMarcacao(r.texto), { compacto: true });
    if (r.semana > resumoVisto) { resumoVisto = r.semana; try { localStorage.setItem(CHAVE_RESUMO, r.semana); } catch {} await window.ESC.lerEstado(); }
  } catch (e) { avisar(e.message); }
}

function html(s, e) {
  const v = e.videos.find(x => x.id === s.aberta), semanas = e.semanas || [];
  if (s.aberta === 'resumos' && semanas.length) return voltar('Resumos da semana', 'O que os seus posts ensinaram, semana por semana.') + `<div class="pastas">${semanas.map(w => `<button class="pasta" data-resumo="${esc(w)}"><span class="pasta-topo"><b>Semana de ${esc(diaDa(w))}</b>${w === e.resumo && resumoNovo(e) ? '<span class="conta">novo</span>' : ''}</span></button>`).join('')}</div>`;
  if (v) {
    const lista = leiturasDe(v), cartoes = lista.map((l, i) => ({ id: String(i), nome: MARCOS[l.marco] || l.marco, curto: MARCOS[l.marco] || l.marco, corpo: corpoDaLeitura(l), acoes: aprendizado(s, v, l),
      ok: l.decisao === 'aprovado', selo: l.decisao === 'aprovado' ? selo('Aprovado', true) : '' }));
    const espera = v.etapa === 'analise' ? (v.erro ? blocoDeErro(v) : '<div class="trabalho">Lendo os números…</div>')
      : v.etapa === 'aguardando-numeros' ? `<div class="etapa">${lista.length ? 'O próximo relatório sai 7 dias depois do post.' : 'O primeiro relatório sai 48 horas depois do post.'} A Oficina precisa estar aberta pra ler.</div>` : '';
    return `<div data-id="${esc(v.id)}">${voltar(v.tema || v.id, v.publicacao?.publicadoEm ? `Publicado em ${diaTexto(v.publicacao.publicadoEm)}` : '')}${linksDosPosts(v)}${leitor(cartoes, s.naTela.get(v.id) ?? String(lista.length - 1))}${espera}${v.exportadoEm ? '<div class="acoes"><button data-acao="assistir">Ver o vídeo e a legenda</button></div>' : ''}</div>`;
  }
  s.aberta = null;
  const doVideo = (x, espera = false) => { const n = leiturasDe(x).length; return { id: x.id, nome: x.tema || x.id, espera, img: imagem(x), conta: espera ? 'aprovar' : '', etapa: x.erro ? 'Não deu certo ler os números' : x.etapa === 'analise' ? 'Lendo os números…' : n ? `${plural(n, 'relatório', 'relatórios')}` : 'Esperando 48 horas de post' }; };
  const decidir = e.videos.filter(x => decidirAprendizado(x) || (x.erro && x.etapa === 'analise'));
  const comRelatorio = e.videos.filter(x => !decidir.includes(x) && leiturasDe(x).length), esperando = e.videos.filter(x => !decidir.includes(x) && daSala(x) && !leiturasDe(x).length);
  const ligar = e.conexoes && !e.conexoes.postForMe ? '<div class="ficha"><h3>Ligue o Post for Me</h3><div class="etapa explica">É por ele que a Análise lê as views e as curtidas dos seus posts. Sem ele não dá pra fazer o relatório.</div><div class="acoes"><button data-conectar="postForMe">Conectar o Post for Me</button></div></div>' : '';
  const resumos = semanas.length ? pastas([{ id: 'resumos', nome: 'Resumos da semana', etapa: plural(semanas.length, 'semana', 'semanas'), conta: resumoNovo(e) ? 'novo' : '', espera: resumoNovo(e) }]) : '';
  const nada = !decidir.length && !comRelatorio.length && !esperando.length && !semanas.length;
  return ligar + grupo('Esperando você', pastas(decidir.map(x => doVideo(x, true)))) + (resumos ? grupo('Toda semana', resumos) : '')
    + grupo('Relatórios', pastas(comRelatorio.map(x => doVideo(x)))) + grupo('Esperando os números', pastas(esperando.map(x => doVideo(x))))
    + (nada ? '<div class="etapa explica">Nenhum relatório ainda. Depois que um post sai pela Oficina, a Análise lê os números com 48 horas e com 7 dias e conta aqui o que funcionou.</div>' : '');
}

export function iniciarAnalise() {
  const s = criarSecao('analise', { html, tem: v => daSala(v) || leiturasDe(v).length > 0, clique(d, b) {
    const e = window.ESC.ultimoEstado, v = e.videos.find(x => x.id === s.aberta), doMarco = m => leiturasDe(v).find(l => l.marco === m);
    if (d.abrirMudanca) { const m = d.abrirMudanca.split('/').at(-1); if (!rascunho('aprendizado-' + d.abrirMudanca)) preencherRascunho('aprendizado-' + d.abrirMudanca, doMarco(m)?.aprendizado || ''); }
    else if (d.resumo) abrirResumo(d.resumo);
    else if (d.conectar) dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes', servico: d.conectar } }));
    else if (d.acao) agir(b);
    else if (d.aprendizado) {
      const chave = `${v.id}/${d.marco}`, texto = s.modificando.has(chave) ? rascunho('aprendizado-' + chave) : undefined;
      s.fazer(async () => {
        await api.post(`/api/videos/${encodeURIComponent(v.id)}/evento`, { tipo: 'decidiu-aprendizado', marco: d.marco, decisao: d.aprendizado, ...(texto === undefined ? {} : { texto }) });
        s.modificando.delete(chave); if (d.aprendizado === 'aprovar') avisar('Anotado. As outras salas já usam no próximo vídeo.');
      }, b);
    }
  } });
  // The newest reading is the one that waits for an answer.
  aoAbrirItem('analise', ({ item, chave }) => { s.aberta = item || (chave === 'resumo' ? 'resumos' : null); if (item) s.naTela.delete(item); });
  return s;
}
