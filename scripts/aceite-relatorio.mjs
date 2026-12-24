// What the acceptance (aceite-carrossel.mjs) leaves to be read: the folder of each carousel in prontos/, the check of what is on the disk, resumo.md and
// leitura.html. The two reports are made from the folders alone, so they always have everything that is in --pasta, also from earlier runs.
import fs from 'node:fs';
import path from 'node:path';
import { historiaEmTexto, respostaDoTema } from '../lib/apuracao.mjs';
import { tarefaAgora } from '../lib/tarefa.mjs';
import { todosOsFatos } from '../lib/paginas-da-historia.mjs';
import { ehDaWeb, textoDaChamada, visualDe } from '../lib/carrossel.mjs';
import { opcoesDaPostagem } from '../lib/postagem.mjs';

export const lerJSON = (arq, senao) => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return senao; } };
const gravarJSON = (arq, v) => fs.writeFileSync(arq, JSON.stringify(v, null, 2));
export const min = ms => (ms / 60000).toFixed(1).replace('.', ',') + ' min';

// ---- what is on the disk ----
// A PNG that begins and ends as one, with the size of a slide.
function slideInteiro(arq) {
  let b; try { b = fs.readFileSync(arq); } catch { return false; }
  return b.toString('latin1', 1, 4) === 'PNG' && b.readUInt32BE(16) === 1080 && b.readUInt32BE(20) === 1350 && b.toString('latin1', b.length - 8, b.length - 4) === 'IEND';
}
// → everything the carousel mentions and is not there, in words: the pictures, the images in use and the options, the photo, the logo, the copy of the
// style and, while there is a "Desfazer", the same of what it would bring back.
export function conferirNoDisco(app, id) {
  const cs = app.carrosseis, faltas = [], existe = arq => !!fs.statSync(arq, { throwIfNoEntry: false })?.size;
  function olhar(c, onde) {
    const falta = oque => faltas.push(`${onde}${oque}`), daPasta = (nome, oque) => { if (nome && !existe(cs.pasta(id, 'imagens', nome))) falta(`${oque} não está no disco (${nome})`); };
    if (visualDe(c) === 'estilo' && !c.estilo) falta('está em Meu estilo, mas sem estilo');
    if (c.estilo && !existe(cs.pasta(id, 'estilos', `${c.estilo.id}-v${c.estilo.versao}`, 'estilo.json'))) falta('a cópia do estilo não está no disco');
    daPasta(c.fixos.logo, 'o logo'); daPasta(c.fixos.foto, 'a foto do perfil');
    if (!c.slides.length) falta('não tem slides');
    let l = null; try { l = cs.imagens(id, c); } catch (e) { falta(`os slides não abrem: ${e.message}`); }
    for (const i of l || []) { if (!slideInteiro(i.arquivo)) falta(`a imagem do slide ${i.posicao} não saiu inteira`); if (!existe(i.arquivo.replace(/png$/, 'json'))) falta(`a medição do slide ${i.posicao} não está no disco`); }
    c.slides.forEach((s, n) => {
      for (const i of [s.imagem, s.segunda]) if (i) daPasta(i.arquivo, `a imagem ${i.fotoId} do slide ${n + 1}`);
      for (const ref of s.opcoes) {
        if (ehDaWeb(ref)) { if (c.daWeb?.[ref]) daPasta(c.daWeb[ref].arquivo, `a opção ${ref} do slide ${n + 1}`); else falta(`a opção ${ref} do slide ${n + 1} não tem a página de onde veio`); }
        else if (!(app.fotos.foto(ref) && existe(app.fotos.arquivo(ref))) && !cs.copia(id, ref, c)) falta(`a foto ${ref}, opção do slide ${n + 1}, não está no disco`);
      }
    });
  }
  olhar(cs.exigir(id), ''); const antes = cs.json(id, 'antes.json'); if (antes) olhar(antes.carrossel, 'no Desfazer, ');
  return faltas;
}
// What "Desfazer" has to bring back, as the page sees it.
export const comoEsta = (v, ficha) => ({ visual: v.visual, objetivo: v.objetivo, chamada: v.chamada, estilo: v.estilo, historia: v.historia, fatos: v.fatos, recado: v.recado, slides: v.slides, legendas: opcoesDaPostagem(ficha.postagem) });
const NOMES = { visual: 'o visual', objetivo: 'o objetivo', chamada: 'a chamada', estilo: 'o estilo', historia: 'a história', fatos: 'os fatos', recado: 'o recado', slides: 'os slides', legendas: 'as legendas' };
export const oQueMudou = (antes, depois) => Object.keys(NOMES).filter(k => JSON.stringify(antes[k]) !== JSON.stringify(depois[k])).map(k => NOMES[k]);

// ---- one carousel, in its folder ----
const conferenciaDe = c => c.conferencia && { falhou: c.conferencia.passo === 'falhou', achados: (c.conferencia.achados || []).map(({ slide, ...a }) => ({ slide: c.slides.findIndex(s => s.id === slide) + 1, ...a })) };
// `v`: what GET /api/carrosseis/:id answers. → the numbers of it, and what is wrong
export function guardarCarrossel({ app, id, v, destino }) {
  const cs = app.carrosseis, c = cs.exigir(id), ficha = app.orquestrador.store.carregar(id), problemas = conferirNoDisco(app, id), daWeb = [];
  fs.rmSync(destino, { recursive: true, force: true }); fs.mkdirSync(path.join(destino, 'imagens'), { recursive: true });
  for (const i of cs.imagens(id, c) || []) if (fs.existsSync(i.arquivo)) fs.copyFileSync(i.arquivo, path.join(destino, `slide-${String(i.posicao).padStart(2, '0')}.png`));
  c.slides.forEach((s, n) => {
    const usadas = [s.imagem?.fotoId, s.segunda?.fotoId].filter(Boolean);
    for (const ref of [...new Set([...usadas, ...s.opcoes])]) {
      const w = c.daWeb?.[ref], origem = w ? cs.pasta(id, 'imagens', w.arquivo) : cs.copia(id, ref, c) ? cs.pasta(id, 'imagens', c.deAntes[ref].arquivo) : app.fotos.arquivo(ref); let arquivo = null;
      try { arquivo = `imagens/${ref}${path.extname(origem)}`; fs.copyFileSync(origem, path.join(destino, arquivo)); } catch { arquivo = null; }
      daWeb.push({ slide: n + 1, uso: usadas.includes(ref) ? 'no slide' : 'opção', ref, pagina: w?.pagina ?? null, titulo: w?.titulo ?? null, arquivo });
    }
  });
  const legendas = opcoesDaPostagem(ficha.postagem);
  if (v.slides.length > 10) problemas.push(`são ${v.slides.length} slides`);
  if (legendas.length < 3) problemas.push(`são ${legendas.length} legendas, e não 3`);
  if (v.visual === 'tweet' && v.historia && !v.fatos.length) problemas.push('conta uma história sem nenhum fato com link');
  // Everything the pages were found not to say, solved or not; what nobody solved is also a warning of its slide.
  const conferencia = conferenciaDe(c);
  gravarJSON(path.join(destino, 'carrossel.json'), { tema: ficha.tema, de: c.de, assunto: c.assunto, pedido: cs.origem(id), visual: v.visual, objetivo: v.objetivo, chamada: v.chamada, estilo: v.estilo?.nome ?? null, historia: v.historia, recado: v.recado, conferencia, jeito: c.jeito ?? null,
    slides: v.slides.map(s => ({ tipo: s.tipo, campos: s.campos, foto: s.foto, segunda: s.segunda?.foto ?? null, fotoSua: s.fotoSua, desenho: s.desenho, avisos: s.avisos })), postagem: ficha.postagem });
  // The words of each page, which the screen never gets, go along: whoever checks the facts starts from them.
  const trechos = new Map(todosOsFatos(cs.fatos(id)).map(f => [`${f.fato}\n${f.link}`, f.trecho])); gravarJSON(path.join(destino, 'fatos.json'), v.fatos.map(f => ({ ...f, trecho: trechos.get(`${f.fato}\n${f.link}`) }))); gravarJSON(path.join(destino, 'imagens.json'), daWeb);
  fs.writeFileSync(path.join(destino, 'legendas.md'), legendas.map((o, i) => `## ${i + 1}. ${o.angulo || o.titulo || 'Legenda'}\n\n${o.legenda}\n\n${(o.hashtags || []).join(' ')}\n`).join('\n'));
  return { visual: v.visual, slides: v.slides.length, avisos: v.slides.reduce((n, s) => n + s.avisos.length, 0), fatos: v.fatos.length, achados: conferencia?.achados.length ?? null, lembretes: v.slides.filter(s => s.fotoSua).length, imagens: daWeb.filter(i => i.uso === 'no slide').length, medicao: c.medicao, problemas };
}

// Only the text, before any image (--so-texto): what there is to read, in one file, and the facts as above. → the numbers of it
export function guardarTexto({ app, id, destino }) {
  const cs = app.carrosseis, c = cs.exigir(id), f = cs.fatos(id), ficha = app.orquestrador.store.carregar(id), fatos = todosOsFatos(f), conferencia = conferenciaDe(c), partes = [`# ${ficha.tema}`, [c.objetivo, textoDaChamada(c.chamada), `${c.slides.length} slides`, c.jeito?.entrada && `capa pedida: ${c.jeito.entrada}`, c.chamada.entrega ? `entrega: ${c.chamada.entrega}` : 'sem entrega'].filter(Boolean).join(' · ')], por = (titulo, ...l) => partes.push(`## ${titulo}`, ...l);
  if (c.recado) partes.push(`Recado na tela: ${c.recado}`);
  por('Slides', ...c.slides.flatMap((s, i) => [`### ${i + 1}`, Object.values(s.campos).flat().filter(Boolean).join('\n\n')]));
  if (c.de === 'texto') por('O que o dono escreveu', cs.origem(id));
  const tarefa = tarefaAgora(c.tarefa, c.slides); if (tarefa || f?.gesto) por('A tarefa', tarefa ? `Slide ${c.slides.findIndex(s => s.id === tarefa.slide) + 1}: ${tarefa.frase}` : 'A Oficina não sabe dizer qual é.', ...(f?.gesto ? [`Gesto: ${f.gesto}`] : []));
  if (f?.pergunta) por('A resposta do tema', respostaDoTema(f) || 'As páginas não respondem.');
  if (f?.achou) por('A história', historiaEmTexto(f));
  if (f?.candidatas?.length) por('Candidatas', ...(f.palavrasDoTema?.length ? [`Palavras do tema: ${f.palavrasDoTema.join(', ')}`] : []), f.candidatas.map((x, i) => `${i + 1}. ${x}`).join('\n'));
  const listar = l => l.map((x, i) => `${i + 1}. ${x.fato}\n   ${x.link}${x.semTexto ? '\n   A Oficina não conseguiu baixar esta página: o trecho é o que o agente anotou.' : ''}${x.trecho ? `\n   Na página: ${x.trecho}` : ''}`).join('\n');
  if (f?.fatos.length) por(f.achou ? 'Fatos' : 'Fatos de apoio', listar(f.fatos)); if (f?.orientacao?.length) por('Orientação pra tarefa', listar(f.orientacao)); // a folder of before the sixth round
  if (conferencia) por('Conferência nas páginas', conferencia.falhou ? 'Não deu pra conferir.' : conferencia.achados.map(a => `- Slide ${a.slide || 'que saiu'}${a.sobre ? ` (${a.sobre})` : ''}, ${a.gravidade}: “${a.frase}” ${a.motivo ? `A tarefa ${a.motivo}.` : a.oQueAPaginaDiz ? `A página diz: ${a.oQueAPaginaDiz}` : 'Nenhuma página fala disso.'}`).join('\n') || 'Nada a corrigir.');
  // The end of the assembling, which this run does not get to, is who would check them.
  const mudados = c.slides.flatMap((s, i) => (c.conferencia?.passo === 'feita' && c.conferencia.slides.includes(s.id) ? [i + 1] : [])); if (mudados.length) por('Sem conferir de novo', `O último conserto mudou ${mudados.length > 1 ? 'os slides' : 'o slide'} ${mudados.join(', ')}, e nesta rodada ninguém conferiu depois.`);
  fs.mkdirSync(destino, { recursive: true }); fs.writeFileSync(path.join(destino, 'texto.md'), `${partes.join('\n\n')}\n`); gravarJSON(path.join(destino, 'fatos.json'), fatos);
  return { slides: c.slides.length, fatos: fatos.length, achados: conferencia?.achados.length ?? null };
}

// ---- the accounts ----
export const chamadasDe = (base, nome) => { try { return fs.readFileSync(path.join(base, nome, 'chamadas.jsonl'), 'utf8').split('\n').flatMap(l => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } }); } catch { return []; } };
const soma = (l, k) => l.reduce((n, c) => n + (c[k] || 0), 0);
export const gastoAteAgora = (base, nomes) => nomes.reduce((n, p) => n + soma(chamadasDe(base, p), 'dolares'), 0);
// → one line for each thing: { chave, oque, ms, pronto, l }. A call is of the folder it ran in; the ones of a change made afterwards are of that change.
function linhasDe(base, nome, a) {
  const chamadas = chamadasDe(base, nome), da = id => chamadas.filter(x => id && x.onde.split(path.sep).includes(id)), linhas = [], contadas = new Set();
  const por = (chave, oque, ms, l, pronto = !!ms) => { l.forEach(x => contadas.add(x)); linhas.push({ chave, oque, ms, pronto, l }); };
  for (const [chave, e] of [['estilo', a.estilo], ['estilo-referencia', a.referencia]]) if (e) por(chave, `${chave === 'estilo' ? 'estilo' : 'estilo a partir dos prints'} ${e.nome || ''}`.trim(), e.ms, da(e.id));
  for (const c of a.carrosseis || []) {
    const dele = da(c.id), trocas = c.trocas || [], daTroca = x => trocas.find(t => Date.parse(x.em) >= t.inicio && Date.parse(x.em) <= (t.fim || Infinity));
    const soTexto = c.texto && !c.ms;
    por(c.chave, `${c.pasta}: ${c.slides || 0} slides, ${c.fatos ?? 0} fato(s)${c.achados != null ? `, ${c.achados} achado(s) na conferência` : ''}${soTexto ? ', só o texto' : `, ${c.imagens ?? 0} imagem(ns), ${c.avisos ?? '-'} aviso(s)${c.lembretes ? `, ${c.lembretes} lembrete(s) de foto` : ''}`}`, c.ms || c.texto, dele.filter(x => !daTroca(x)));
    for (const t of trocas) por(`${c.chave}/${t.nome}`, `${c.pasta}, ${t.titulo}`, t.levou, dele.filter(x => daTroca(x) === t), !!t.fim && !t.erro);
  }
  const outras = chamadas.filter(x => !contadas.has(x)); if (outras.length) por('resto', 'fotos, refeitos e o resto', null, outras, true);
  return linhas;
}
const uma = t => String(t ?? '').replace(/\s+/g, ' ').replaceAll('|', '/').trim();
// → { texto, ruim }
export function montarResumo({ base, nomes, naoPedidos = [], teto = null, falso = false }) {
  const linhas = ['| Perfil | O quê | Pronto em | Trabalho | Chamadas | Entrada | Do cache | Saída | A preço de tabela |', '|---|---|---|---|---|---|---|---|---|'], recados = [], tudo = []; let ruim = naoPedidos.length > 0;
  const linha = (nome, oque, tempo, l) => linhas.push(`| ${nome} | ${uma(oque)} | ${tempo} | ${min(soma(l, 'segundos') * 1000)} | ${l.length} | ${soma(l, 'entrada')} | ${soma(l, 'doCache')} | ${soma(l, 'saida')} | US$ ${soma(l, 'dolares').toFixed(2)} |`);
  for (const nome of nomes) {
    const a = lerJSON(path.join(base, nome, 'aceite.json'), null); if (!a) continue;
    for (const x of linhasDe(base, nome, a)) { linha(nome, x.oque, x.ms ? min(x.ms) : x.pronto ? '' : 'não ficou pronto', x.l); tudo.push(...x.l); if (!x.pronto) ruim = true; }
    for (const [l, oque] of [[a.tentativas, 'parou, e foi tentado de novo'], [a.erros, 'parou de novo, e ficou assim naquela rodada']]) for (const e of l || []) recados.push(`- ${nome}, ${uma(e.chave)} ${oque}: ${uma(e.mensagem)}`);
    const comProblema = (oque, l) => { for (const p of l || []) { ruim = true; recados.push(`- ${nome}, ${oque}: ${uma(p)}`); } };
    comProblema('falta fazer', a.trocasQueFaltam); comProblema('estilo a partir dos prints', a.referencia?.problemas);
    for (const c of a.carrosseis || []) { comProblema(c.pasta, c.problemas); for (const t of c.trocas || []) { comProblema(`${c.pasta}, ${t.titulo}`, t.problemas); if (t.resultado) recados.push(`- ${nome}, ${c.pasta}, ${t.titulo}: ${uma(t.resultado)}`); } }
  }
  linha('Todos', 'total', '', tudo);
  for (const { nome, oque } of naoPedidos) recados.push(`- ${nome}, ${oque}: não foi pedido, porque o gasto passou do teto de US$ ${teto}`);
  const motor = tudo.filter(c => c.motor), instalado = motor.filter(c => c.motor.instalado), nenhuma = !falso && motor.length > 0 && !motor.some(c => c.motor.daBranch); if (instalado.length || nenhuma) ruim = true;
  if (motor.length) recados.push(`- Motor: ${motor.length} chamada(s), ${motor.filter(c => c.motor.daBranch).length} com a leitura do motor desta branch${nenhuma ? ' (ATENÇÃO: nenhuma leu)' : ''}${instalado.length ? `. ATENÇÃO: ${instalado.length} abriram o motor instalado em ~/.claude/skills` : ' e nenhuma com o motor instalado'}`);
  const texto = `${falso ? 'Rodada com o Claude FALSO: textos, tempos e custos não valem nada.\n\n' : ''}${linhas.join('\n')}\n\n"Pronto em" conta a espera na fila da sala; "Trabalho" é a soma do tempo das chamadas.\n${recados.length ? `\n${recados.join('\n')}\n` : ''}`;
  fs.writeFileSync(path.join(base, 'resumo.md'), texto); return { texto, ruim };
}

// ---- the reading page ----
const esc = t => String(t ?? '').replace(/[&<>"'`]/g, c => `&#${c.charCodeAt(0)};`);
const emNegrito = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
// Only an address that opens a page becomes a link; anything else is text.
function link(endereco, texto = endereco) { const u = typeof endereco === 'string' ? URL.parse(endereco) : null; return u && /^https?:$/.test(u.protocol) ? `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(texto || u.href)}</a>` : esc(texto || endereco); }
const nosPedacos = p => p.split('/').map(encodeURIComponent).join('/');
const CHAMADA = c => (c?.para === 'comentar' ? `comentar ${c.palavra}` : c?.para);
const listar = (dir, qual) => { try { return fs.readdirSync(dir).filter(n => qual.test(n)).sort(); } catch { return []; } };
const contasEm = x => (x ? `${x.ms ? `pronto em ${min(x.ms)} · ` : ''}${x.l.length} chamada(s), ${min(soma(x.l, 'segundos') * 1000)} de trabalho · US$ ${soma(x.l, 'dolares').toFixed(2)}` : '');

function conferidos(x) {
  if (!x) return '';
  return `<h4>Conferência nas páginas</h4>${x.falhou ? '<p class="erro">Não deu pra conferir.</p>' : x.achados.length ? '' : '<p>Nada a corrigir.</p>'}${x.achados.length ? `<ol>${x.achados.map(a => `<li>${a.slide ? `Slide ${a.slide}` : 'Slide que saiu'}, ${esc(a.gravidade)}: “${esc(a.frase)}”<br><small>${a.noFim ? 'Ainda estava no fim: virou aviso.' : 'Mandado corrigir.'} ${a.oQueAPaginaDiz ? `A página diz: ${esc(a.oQueAPaginaDiz)}` : 'Nenhuma página fala disso.'}</small></li>`).join('')}</ol>` : ''}`;
}
function umCarrossel(base, rel, titulo, contas, problemas, extra = '') {
  const dir = path.join(base, rel), c = lerJSON(path.join(dir, 'carrossel.json'), null); if (!c) return '';
  const fatos = lerJSON(path.join(dir, 'fatos.json'), []), imagens = lerJSON(path.join(dir, 'imagens.json'), []), aqui = nome => esc(nosPedacos(`${rel}/${nome}`)), pngs = new Set(listar(dir, /^slide-\d+\.png$/));
  const slides = c.slides.map((s, i) => {
    const png = `slide-${String(i + 1).padStart(2, '0')}.png`, dele = imagens.filter(x => x.slide === i + 1), textos = Object.values(s.campos).flat().filter(Boolean);
    return `<figure>${pngs.has(png) ? `<a href="${aqui(png)}" target="_blank"><img src="${aqui(png)}" alt="Slide ${i + 1}" loading="lazy"></a>` : '<div class="sem">Sem imagem</div>'}
<figcaption><small>${i + 1} · ${esc(s.tipo)}${s.desenho ? ' · desenho' : ''}</small>${textos.map(t => `<p>${emNegrito(t)}</p>`).join('')}
${s.avisos.map(a => `<p class="aviso">${esc(a.motivo)}</p>`).join('')}
${s.fotoSua ? `<p class="lembrete">Uma foto sua cabe bem aqui: ${esc(s.fotoSua)}.</p>` : ''}
${dele.map(x => `<p class="origem">${x.arquivo ? `<a href="${aqui(x.arquivo)}" target="_blank"><img src="${aqui(x.arquivo)}" alt="" loading="lazy"></a>` : ''}<span>${x.uso === 'no slide' ? '<b>No slide</b>' : 'Opção'}: ${x.pagina ? `${link(x.pagina, x.titulo || x.pagina)}<br><small>${esc(x.pagina)}</small>` : `foto ${esc(x.ref)}`}</span></p>`).join('')}</figcaption></figure>`;
  }).join('\n');
  const legendas = opcoesDaPostagem(c.postagem);
  return `<section class="carrossel"><h3>${esc(titulo)}</h3>
<p class="dados">${esc(c.visual === 'tweet' ? 'Tweet' : `Meu estilo${c.estilo ? ` (${c.estilo})` : ''}`)} · ${esc(c.objetivo)} · ${esc(CHAMADA(c.chamada))} · ${c.slides.length} slides<br>${esc(contas)}</p>
<details${c.de === 'tema' ? ' open' : ''}><summary>O que foi pedido (${esc(c.de)})</summary><p>${emNegrito(c.de === 'tema' ? c.tema : [c.assunto && `Assunto: ${c.assunto}`, c.pedido].filter(Boolean).join('\n\n'))}</p></details>
${c.recado ? `<p class="recado">Recado na tela: ${esc(c.recado)}</p>` : ''}${(problemas || []).map(p => `<p class="erro">${esc(p)}</p>`).join('')}
<div class="corpo"><div class="slides">${slides}</div>
<aside><h4>Fatos</h4>${c.historia ? `<p><i>${esc(c.historia)}</i></p>` : ''}${fatos.length ? `<ol>${fatos.map(f => `<li>${esc(f.fato)}<br>${link(f.link, f.pagina || f.link)}<br><small>${esc(f.link)}</small></li>`).join('')}</ol>` : '<p>Sem fatos da internet.</p>'}${conferidos(c.conferencia)}</aside></div>
<details><summary>Legendas (${legendas.length})</summary>${legendas.map(o => `<article><b>${esc(o.angulo || o.titulo)}</b><p>${emNegrito(o.legenda)}</p><p>${esc((o.hashtags || []).join(' '))}</p></article>`).join('')}</details>${extra}</section>`;
}
function soOTexto(base, rel, titulo, contas) {
  let t; try { t = fs.readFileSync(path.join(base, rel, 'texto.md'), 'utf8'); } catch { return ''; }
  return `<section class="carrossel"><h3>${esc(titulo)}</h3><p class="dados">Só o texto · ${esc(contas)}</p><p class="texto">${emNegrito(t)}</p></section>`;
}
function umEstilo(base, rel, titulo, contas, problemas) {
  const dir = path.join(base, rel); if (!fs.existsSync(dir)) return '';
  const fila = (sub, nome) => { const l = listar(path.join(dir, sub), /\.(png|jpe?g|webp)$/i); return l.length ? `<p>${nome}</p><div class="slides">${l.map(n => { const src = esc(nosPedacos(`${rel}/${sub}/${n}`)); return `<figure><a href="${src}" target="_blank"><img src="${src}" alt="" loading="lazy"></a><figcaption><small>${esc(n)}</small></figcaption></figure>`; }).join('')}</div>` : ''; };
  return `<section class="carrossel"><h3>${esc(titulo)}</h3><p class="dados">${esc(contas)}</p>${(problemas || []).map(p => `<p class="erro">${esc(p)}</p>`).join('')}${fila('prints', 'Os prints que foram mandados')}${fila('exemplos', 'O estilo que saiu')}</section>`;
}
export function montarLeitura({ base, nomes, pessoas, falso = false }) {
  const partes = nomes.map(nome => {
    const a = lerJSON(path.join(base, nome, 'aceite.json'), null); if (!a) return '';
    const contas = new Map(linhasDe(base, nome, a).map(x => [x.chave, x])), dele = `prontos/${nome}`;
    return `<h2>${esc(nome)}</h2><p>${esc(pessoas[nome].perfil.quem)} ${esc(pessoas[nome].perfil.empresa)}</p>
${a.estilo ? umEstilo(base, `${dele}/estilo`, `Estilo ${a.estilo.nome || ''}`, contasEm(contas.get('estilo'))) : ''}${a.referencia ? umEstilo(base, `${dele}/estilo-referencia`, `Estilo a partir dos prints ${a.referencia.nome || ''}`, contasEm(contas.get('estilo-referencia')), a.referencia.problemas) : ''}
${(a.carrosseis || []).map(c => umCarrossel(base, `${dele}/${c.pasta}`, c.pasta, contasEm(contas.get(c.chave)), c.problemas, (c.trocas || []).map(t => `<details class="troca"><summary>${esc(t.titulo)}: ${t.erro ? 'parou com erro' : !t.fim ? 'não terminou' : t.problemas.length ? `${t.problemas.length} problema(s)` : 'certo'}</summary><p>${esc(t.resultado || '')}</p>${umCarrossel(base, `${dele}/${c.pasta}/trocas/${t.pasta}`, t.titulo, contasEm(contas.get(`${c.chave}/${t.nome}`)), t.problemas) || t.problemas.map(p => `<p class="erro">${esc(p)}</p>`).join('')}</details>`).join('')) || (c.texto && soOTexto(base, `${dele}/${c.pasta}`, c.pasta, contasEm(contas.get(c.chave)))) || `<section class="carrossel"><h3>${esc(c.pasta)}</h3><p class="erro">Não ficou pronto. ${esc(c.erro || '')}</p></section>`).join('\n')}`;
  }).join('\n');
  fs.writeFileSync(path.join(base, 'leitura.html'), `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Leitura do aceite</title><style>
body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:24px;background:#f4f4f2;color:#1b1b1b}h2{margin:48px 0 4px;font-size:28px}h3{margin:0;font-size:20px}h4{margin:0 0 8px}a{color:#0b57a4}
.carrossel{background:#fff;border:1px solid #ddd;border-radius:10px;padding:20px;margin:20px 0}.dados,small{color:#666}.corpo{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:24px;margin:16px 0}
.slides{display:flex;gap:16px;overflow-x:auto;padding-bottom:12px;align-items:flex-start}figure{margin:0;flex:0 0 300px}figure>a>img,.sem{width:300px;aspect-ratio:4/5;object-fit:contain;border:1px solid #ddd;border-radius:6px;background:#eee;display:block}
figcaption p{margin:8px 0;overflow-wrap:anywhere}.origem{display:flex;gap:8px;font-size:13px}.origem img{width:64px;height:64px;object-fit:cover;border-radius:4px}.origem span{min-width:0;overflow-wrap:anywhere}
aside{border-left:3px solid #ddd;padding-left:16px;font-size:14px;overflow-wrap:anywhere}aside ol{padding-left:20px}aside li{margin-bottom:10px}.aviso,.recado{background:#fff3d6;padding:6px 10px;border-radius:6px;font-size:14px}.lembrete{background:#e4eefb;padding:6px 10px;border-radius:6px;font-size:14px}.erro{background:#ffdfdb;padding:6px 10px;border-radius:6px}
details{margin:10px 0}summary{cursor:pointer;font-weight:600}article{border-top:1px solid #eee;padding:10px 0;max-width:720px}.texto{max-width:720px;overflow-wrap:anywhere}.troca{border-top:1px solid #ddd;padding-top:10px}@media(max-width:900px){.corpo{grid-template-columns:1fr}}
</style></head><body><h1>Leitura do aceite</h1>${falso ? '<p class="erro">Rodada com o Claude falso: serve só pra testar o roteiro.</p>' : ''}<p>Confira cada fato no link, veja se a imagem tem a ver com o texto e leia tudo em voz alta. Clique num slide pra ver grande.</p>${partes}</body></html>\n`);
}
