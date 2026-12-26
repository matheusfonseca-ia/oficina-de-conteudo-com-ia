// The room of Análise: a folder for each video with a report and, inside it, the readings of 48 hours and 7 days. What a
// reading teaches only goes to the other rooms when the student approves it.
import { api } from './api.js';
import { decidirAprendizado, resumoNovo as haResumoNovo } from '../lib/esperando.mjs';
import { abrirTexto } from './formularios.js';
import { agir } from './acoes.js';
import { blocoDeErro, comecarPor, criarSecao, duas, nadaAberto, pastas, voltar, leitor, grupo, leitura, selo, decisao, campo, imagem } from './cartoes.js';
import { aoAbrirItem } from './janela.js';
import { aindaPorVir, foraDoAlcance, linksDosPosts } from './publicar.js';
import { esc, avisar, esquecer, plural, rascunho, preencherRascunho, diaTexto } from './util.js';

const NUMEROS = [['visualizacoes', 'visualizações'], ['curtidas', 'curtidas'], ['comentarios', 'comentários'], ['compartilhamentos', 'compartilhamentos'], ['salvamentos', 'salvamentos']];
const MARCOS = { '48h': '48 horas', '7d': '7 dias' };
const estrelas = nota => { const n = Math.min(5, Math.max(0, Math.round(Number(nota)) || 0)); return n ? `<div class="estrelas" role="img" aria-label="Nota ${n} de 5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</div>` : ''; };
export function numerosHtml(l) {
  const total = l?.numeros?.total || {}, itens = NUMEROS.filter(([k]) => total[k] !== null && total[k] !== undefined);
  return itens.length ? `<div class="placar">${itens.map(([k, r]) => `<div><b>${Number(total[k]).toLocaleString('pt-BR')}</b><small>${r}</small></div>`).join('')}</div>${aindaPorVir(l.numeros.aindaNao, NUMEROS).map(t => `<div class="etapa">${esc(t)}</div>`).join('')}` : '';
}
const itensDe = (rotulo, itens) => campo(rotulo, Array.isArray(itens) && itens.length ? `<ul>${itens.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '');
const corpoDaLeitura = l => (l.naoAchou ? `<dl>${campo('Resultado', esc(l.resumo))}</dl>`
  : `<dl class="relatorio">${campo('Resumo', esc(l.resumo))}${itensDe('O que funcionou', l.funcionou)}${itensDe('O que melhorar', l.melhorar)}</dl>`);

// The lesson: approving puts it in the Cérebro, which every room reads.
function aprendizado(s, v, l) {
  if (!l.aprendizado || l.decisao === undefined) return '';
  const chave = `${v.id}/${l.marco}`, b = (acao, texto, forte = false) => `<button data-aprendizado="${acao}" data-marco="${esc(l.marco)}"${forte ? ' class="forte"' : ''}>${texto}</button>`;
  const titulo = '<div class="titulo-bloco">O que levar pros próximos vídeos</div>', texto = `<p>${esc(l.aprendizado)}</p>`;
  if (l.decisao === 'aprovado') return `<div class="aprendizado ok">${titulo}${texto}<div class="etapa">Aprovado. As outras salas já usam.</div></div>`;
  if (l.decisao === 'recusado') return `<div class="aprendizado">${titulo}${texto}<div class="etapa">Recusado. Nenhuma sala usa.</div><div class="acoes">${b('recuperar', 'Recuperar')}</div></div>`;
  if (s.modificando.has(chave)) return `<div class="aprendizado mudanca">${titulo}<textarea data-rascunho="aprendizado-${esc(chave)}" rows="4" aria-label="O aprendizado, do seu jeito"></textarea><div class="acoes"><button data-desistir="${esc(chave)}">Cancelar</button>${b('aprovar', 'Salvar e aprovar', true)}</div></div>`;
  return `<div class="aprendizado">${titulo}${texto}${decisao([b('aprovar', 'Aprovar', true), `<button data-modificar="${esc(chave)}">Modificar</button>`, b('recusar', 'Recusar')])}</div>`;
}
// The numbers on top; under them, the report and, next to it, what to decide.
const daLeitura = (s, v, l) => { const licao = aprendizado(s, v, l), nota = !l.naoAchou && estrelas(l.nota); return `${l.naoAchou ? '' : numerosHtml(l)}${nota ? `<div class="nota">Nota ${nota}</div>` : ''}${licao ? leitura(corpoDaLeitura(l), licao) : corpoDaLeitura(l)}`; };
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
// On the right side it keeps the headings, the lists and the bold. The first heading is the name of the week, already on top.
const emTela = texto => String(texto ?? '').trim().replace(/^#[^\n]*\n+/, '').split(/\n{2,}/).map(bloco => {
  const forte = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'), partes = [];
  for (const l of bloco.split('\n').filter(x => x.trim())) {
    const [, tipo] = /^(#|[-*]\s|\d+\.\s)?/.exec(l.trim()), t = forte(l.trim().replace(/^(#{1,6}\s*|[-*]\s+|\d+\.\s+)/, '')), marca = tipo === '#' ? 'h4' : tipo ? 'li' : 'p';
    if (partes.at(-1)?.marca === marca && marca !== 'h4') partes.at(-1).itens.push(t); else partes.push({ marca, itens: [t] });
  }
  return partes.map(({ marca, itens }) => (marca === 'li' ? `<ul>${itens.map(i => `<li>${i}</li>`).join('')}</ul>` : `<${marca}>${itens.join('<br>')}</${marca}>`)).join('');
}).join('');
const RESUMOS = 'resumos', lidos = new Map(); // week → its text, { erro } or null while it is being read
async function lerResumo(s, semana) {
  if (lidos.has(semana)) return; lidos.set(semana, null);
  try { lidos.set(semana, (await api.get(`/api/resumos/${encodeURIComponent(semana)}`)).texto); } catch (e) { lidos.set(semana, { erro: e.message }); }
  s.desenhar();
}
const semanaNaTela = (s, semanas) => (semanas.includes(s.naTela.get(RESUMOS)) ? s.naTela.get(RESUMOS) : semanas[0]);
function dosResumos(s, semanas) {
  const cartoes = semanas.map(w => {
    const texto = lidos.get(w);
    return { id: w, nome: `Semana de ${diaDa(w)}`, curto: diaDa(w).slice(0, 5), corpo: texto?.erro ? `<div class="erro">${esc(texto.erro)}</div>` : texto ? `<div class="resumo-da-semana">${emTela(texto)}</div>` : '<div class="trabalho">Abrindo…</div>',
      acoes: typeof texto === 'string' ? `<div class="acoes"><button data-resumo="${esc(w)}">Ler em tela cheia</button></div>` : '' };
  });
  return voltar('Resumos da semana', 'O que os seus posts ensinaram, semana por semana.') + leitor(cartoes, semanaNaTela(s, semanas));
}
// What is on the screen counts as read.
function marcarLido(semana) {
  if (typeof lidos.get(semana) !== 'string' || semana <= resumoVisto) return;
  resumoVisto = semana; try { localStorage.setItem(CHAVE_RESUMO, semana); } catch {} window.ESC.lerEstado();
}

function doVideo(s, v) {
  const lista = leiturasDe(v), cartoes = lista.map((l, i) => ({ id: String(i), nome: MARCOS[l.marco] || l.marco, curto: MARCOS[l.marco] || l.marco, corpo: daLeitura(s, v, l),
    ok: l.decisao === 'aprovado', selo: l.decisao === 'aprovado' ? selo('Aprovado', true) : '' }));
  const espera = v.etapa === 'analise' ? (v.erro ? blocoDeErro(v) : '<div class="trabalho">Lendo os números…</div>')
    : v.etapa === 'aguardando-numeros' ? foraDoAlcance(v, window.ESC.ultimoEstado) || `<div class="etapa explica">${lista.length ? 'O próximo relatório sai 7 dias depois do post.' : 'O primeiro relatório sai 48 horas depois do post.'} A Oficina precisa estar aberta pra ler.</div>` : '';
  return `<div data-id="${esc(v.id)}"><div class="topo-da-pasta"><div>${voltar(v.tema || v.id, v.publicacao?.publicadoEm ? `Publicado em ${diaTexto(v.publicacao.publicadoEm)}` : '')}${linksDosPosts(v)}</div>${v.exportadoEm ? '<button data-acao="assistir">Ver o vídeo e a legenda</button>' : ''}</div>${leitor(cartoes, s.naTela.get(v.id) ?? String(lista.length - 1))}${espera && `<div class="ficha">${espera}</div>`}</div>`;
}
const LIGAR = '<button data-conectar>Ligar as suas redes</button>', POR_ELAS = 'Com as redes ligadas, a Análise lê as views e as curtidas dos seus posts. Sem isso não dá pra fazer o relatório.';
function html(s, e, foi) {
  const semanas = e.semanas || [], daqui = e.videos.filter(x => daSala(x) || leiturasDe(x).length), decidir = daqui.filter(x => decidirAprendizado(x) || (x.erro && x.etapa === 'analise'));
  const comRelatorio = daqui.filter(x => !decidir.includes(x) && leiturasDe(x).length), esperando = daqui.filter(x => !decidir.includes(x) && !leiturasDe(x).length), semServico = e.conexoes && !e.servicoAtivo;
  if (!foi) s.escolher([...daqui.map(x => x.id), ...(semanas.length ? [RESUMOS] : [])]);
  const v = daqui.find(x => x.id === s.aberta), noResumo = s.aberta === RESUMOS && semanas.length;
  const doVideoNaLista = (x, espera = false) => { const n = leiturasDe(x).length; return { id: x.id, nome: x.tema || x.id, espera, aqui: x === v, img: imagem(x), conta: espera && !x.erro ? 'aprovar' : '', etapa: x.erro ? 'Não deu certo ler os números' : x.etapa === 'analise' ? 'Lendo os números…' : n ? plural(n, 'relatório', 'relatórios') : x.deOutraConta ? 'Está em outra conta do Zernio' : 'Esperando 48 horas de post' }; };
  const pasta = (l, sim) => pastas(l.map(x => doVideoNaLista(x, sim))), novo = resumoNovo(e);
  const resumos = semanas.length ? pastas([{ id: RESUMOS, nome: 'Resumos da semana', etapa: plural(semanas.length, 'semana', 'semanas'), conta: novo ? 'novo' : '', espera: novo, aqui: noResumo }]) : '';
  const lista = grupo('Esperando você', pasta(decidir, true)) + grupo('Toda semana', resumos) + grupo('Relatórios', pasta(comRelatorio)) + grupo('Esperando os números', pasta(esperando));
  const nada = () => (decidir.length ? nadaAberto(decidir.length === 1 ? 'Um relatório espera você' : `${decidir.length} relatórios esperam você`, 'Veja o que funcionou e diga o que as outras salas devem levar pros próximos vídeos.', comecarPor(decidir))
    : lista ? nadaAberto('Escolha um post', 'Clique num post da lista pra ver os números e o que funcionou nele.')
    : semServico ? nadaAberto('Ligue as suas redes', POR_ELAS, LIGAR.replace('<button', '<button class="forte"'))
    : nadaAberto('Nenhum relatório ainda', 'Depois que um post sai pela Oficina, a Análise lê os números com 48 horas e com 7 dias e conta aqui o que funcionou.'));
  return duas({ aberto: !s.naLista && !!s.aberta, detalhe: foi || (noResumo ? dosResumos(s, semanas) : v ? doVideo(s, v) : nada()),
    lista: lista && lista + (semServico ? `<div class="ficha ligar"><h3>Ligue as suas redes</h3><div class="etapa">${POR_ELAS}</div><div class="acoes">${LIGAR}</div></div>` : '') });
}

export function iniciarAnalise() {
  const s = criarSecao('analise', { html, colunas: true, tem: v => daSala(v) || leiturasDe(v).length > 0,
    depois(_, e) { if (!s.vendo(RESUMOS)) return; const w = semanaNaTela(s, e.semanas); lerResumo(s, w); marcarLido(w); },
    clique(d, b) {
    const e = window.ESC.ultimoEstado, v = e.videos.find(x => x.id === s.aberta), doMarco = m => leiturasDe(v).find(l => l.marco === m);
    if (d.abrirMudanca) { const m = d.abrirMudanca.split('/').at(-1); if (!rascunho('aprendizado-' + d.abrirMudanca)) preencherRascunho('aprendizado-' + d.abrirMudanca, doMarco(m)?.aprendizado || '', { daPagina: true }); }
    else if (d.fecharMudanca) esquecer('aprendizado-' + d.fecharMudanca);
    else if (d.resumo) abrirTexto('Resumo da semana', semMarcacao(lidos.get(d.resumo)), { compacto: true });
    else if (d.conectar !== undefined) dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes' } }));
    else if (d.acao) agir(b);
    else if (d.aprendizado) {
      const chave = `${v.id}/${d.marco}`, texto = s.modificando.has(chave) ? rascunho('aprendizado-' + chave) : undefined;
      s.fazer(async () => {
        await api.post(`/api/videos/${encodeURIComponent(v.id)}/evento`, { tipo: 'decidiu-aprendizado', marco: d.marco, decisao: d.aprendizado, ...(texto === undefined ? {} : { texto }) });
        s.modificando.delete(chave); esquecer('aprendizado-' + chave); if (d.aprendizado === 'aprovar') avisar('Anotado. As outras salas já usam no próximo vídeo.');
      }, b);
    }
  } });
  // The newest reading is the one that waits for an answer.
  aoAbrirItem('analise', ({ item, chave }) => {
    s.chegar(item || (chave === 'resumo' ? RESUMOS : null), chave); if (item) s.naTela.delete(item);
    if (chave === 'resumo') s.naTela.delete(RESUMOS);
    for (const [w, texto] of lidos) if (texto?.erro) lidos.delete(w); // coming back is trying again
  });
  return s;
}
