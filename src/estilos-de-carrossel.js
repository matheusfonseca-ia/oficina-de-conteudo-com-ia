// The carousel styles, inside the room of Edição: the student's brand and photos, where a new style starts from (the brand, or the prints of a
// carousel they admire: src/prints-de-estilo.js), the eight example slides of each style and what to do with them. The brand saves itself; it only goes into the next style that is drawn.
import { api } from './api.js';
import { botaoDeArquivo, campoDeArquivo } from './arquivo.js';
import { TIPOS } from '../lib/carrossel.mjs';
import { segueNoMesmoPonto } from './cliques.js';
import { campo, comBarra, decisao, grupo, inteiro, leitor, NO_TITULO, pastas, voltar } from './cartoes.js';
import { ajustarFoto, campoDoNome, pedirFoto, receberMarca, temFoto, tirarFoto, vezDaMarca } from './perfil-do-tweet.js';
import { esquecerEnvio, htmlDosPrints, iniciarPrints, juntando, NAO_ENXERGA, NOME as DE_UM_CARROSSEL, oComecado, primeiroPrint, recusas, situacaoDosPrints } from './prints-de-estilo.js';
import { avisar, comeco, esc, esquecer, preencherRascunho, rascunho } from './util.js';

export const PASTA = 'carrossel';
const DE_ONDE = `${PASTA}:de-onde`; // the question, in the place of a style
const doEstilo = id => `${PASTA}:${id}`, cada = id => `/api/estilos-de-carrossel/${encodeURIComponent(id)}`, MAX_CORES = 4;
let dados = null, revLida = null, lendo = false, s = null;
let novaCor = false, fotoAberta = null, recusadas = [], enviando = ''; // what is only on this screen

export const estilosAprovados = () => (dados?.estilos || []).filter(e => e.versao);
const versaoDaMarca = () => { const [estilos, marca] = dados.rev.split('|'); return `${estilos.split('-')[0]}-${marca}`; };

// ---- the brand ----
// Each font drawn with itself. The browser only downloads the ones that appear on the screen.
function carregarFontes() {
  let el = document.querySelector('#fontes-da-marca'); if (!el) { el = document.createElement('style'); el.id = 'fontes-da-marca'; document.head.append(el); }
  const css = [...dados.fontes.map(f => [f.id, '1']), ...(dados.marca.minhaFonte ? [['minha', versaoDaMarca()]] : [])].map(([id, v]) => `@font-face { font-family: "ofc-${id}"; src: url("/api/fontes/${id}?v=${v}"); font-display: swap; }`).join('\n');
  if (el.textContent !== css) el.textContent = css;
}
function daMarca() {
  const { marca, fontes } = dados, cores = [...marca.cores, ...(novaCor ? [''] : [])];
  const cor = (c, i) => `<div class="cor"><input type="color" data-cor="${i}" value="${esc(c || '#888888')}" aria-label="Escolher a cor ${i + 1}"><input type="text" data-cor-texto="${i}" data-rascunho="cor-${i}" value="${esc(c)}" placeholder="#1A2B3C" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Código da cor ${i + 1}"><button data-tirar-cor="${i}" aria-label="Tirar a cor ${i + 1}" title="Tirar">×</button></div>`;
  const fonte = (id, nome) => `<label class="fonte"><input type="radio" name="marca-fonte" data-fonte="${esc(id)}" data-foco="fonte-${esc(id)}"${(marca.fonte || '') === id ? ' checked' : ''}><span${id ? ` style="font-family:'ofc-${esc(id)}'"` : ''}>${esc(nome)}</span></label>`;
  return `<div class="ficha marca"><h3>Sua marca</h3><div class="etapa">Preencha o que tiver. O que faltar, a Edição propõe a partir do seu perfil.</div>
    <div class="titulo-campo">Cores</div>${cores.map(cor).join('')}${cores.length < MAX_CORES ? `<button data-carrossel="nova-cor">${cores.length ? 'Mais uma cor' : 'Escolher uma cor'}</button>` : ''}
    <div class="titulo-campo">Fonte dos títulos</div><div class="fontes">${fonte('', 'A Edição escolhe')}${fontes.map(f => fonte(f.id, f.nome)).join('')}${marca.minhaFonte ? fonte('minha', 'A sua fonte') : ''}</div>
    ${botaoDeArquivo('fonte', marca.minhaFonte ? 'Trocar o arquivo da sua fonte' : 'Usar a minha fonte', { classe: 'botao' })}
    <div class="logo-e-foto"><div data-parte="logo"><div class="titulo-campo">Logo</div>${marca.logo ? `<img class="logo-da-marca" src="/api/marca/logo?v=${esc(versaoDaMarca())}" alt="O seu logo">` : ''}
    <div class="acoes">${botaoDeArquivo('logo', marca.logo ? 'Trocar o logo' : 'Mandar o logo')}${marca.logo ? '<button data-carrossel="tirar-logo">Tirar</button>' : ''}</div></div>
    <div data-parte="foto"><div class="titulo-campo">Foto de perfil</div>${temFoto() ? ajustarFoto('<button data-carrossel="tirar-foto">Tirar</button>') : pedirFoto()}</div></div>
    <div data-parte="nome"><div class="titulo-campo">Nome no tweet</div>${campoDoNome()}<div class="etapa">Vem do seu perfil. Troque se quiser usar o nome do negócio. A foto e o nome só aparecem no visual Tweet.</div></div></div>`;
}

// ---- the photos ----
function dasFotos() {
  const { fotos, enxerga } = dados, aberta = fotos.find(f => f.id === fotoAberta), semTexto = fotos.filter(f => !f.descricao).length;
  const estadoDa = f => (f.descricao ? '' : f.erro || !enxerga ? '<i>Falta descrever</i>' : '<i>Olhando…</i>');
  const mini = f => `<button data-foto="${esc(f.id)}" data-foco="foto-${esc(f.id)}" class="${f === aberta ? 'aqui' : ''}" aria-label="${esc(comeco(f.descricao, 200) || f.nome || 'Foto')}"><img src="/api/fotos/${encodeURIComponent(f.id)}?v=1" alt="" loading="lazy">${estadoDa(f)}</button>`;
  const detalhe = aberta ? `<div class="foto-aberta">${aberta.erro && enxerga ? `<div class="erro">${esc(aberta.erro)}</div>` : ''}<label>O que aparece nessa foto<textarea data-rascunho="foto-${esc(aberta.id)}" rows="4" placeholder="Ex.: eu de meio corpo, sorrindo, com a parede clara atrás">${esc(aberta.descricao || '')}</textarea></label>
      <div class="acoes"><button class="forte" data-carrossel="descrever">Guardar a descrição</button>${aberta.erro && enxerga ? '<button data-carrossel="olhar-foto">Tentar de novo</button>' : ''}<button data-carrossel="excluir-foto">Excluir a foto</button></div></div>` : '';
  return `<div class="ficha fotos"><h3>Suas fotos</h3><div class="etapa">${enxerga ? 'O Claude olha cada foto e escreve o que aparece nela, pra saber em que slide usar. Clique numa foto pra corrigir.' : `O agente que você usa não enxerga imagens. Clique em cada foto e escreva o que aparece nela: sem isso, a Oficina não sabe onde usar.${semTexto ? ` Faltam ${semTexto}.` : ''}`}</div>
    ${fotos.length ? `<div class="grade-de-fotos">${fotos.map(mini).join('')}</div>` : ''}${detalhe}
    ${recusas(recusadas)}
    <div class="acoes">${botaoDeArquivo('fotos', enviando || 'Mandar fotos', { classe: 'botao', ocupado: !!enviando })}</div></div>`;
}

// ---- a style ----
const imagemDo = (e, tipo) => `/api/estilos-de-carrossel/${encodeURIComponent(e.id)}/${e.exemplos.versao}/${tipo}.png?v=${e.exemplos.em}`;
const combinacoes = lista => (lista?.length ? `<div class="cores">${lista.map(c => `<span>${['fundo', 'texto', 'destaque', 'apoio'].map(k => `<i style="background:${esc(c[k])}"></i>`).join('')}${esc(c.nome)}</span>`).join('')}</div>` : '');
function situacao(e) {
  const r = e.rascunho;
  if (r?.estado === 'desenhando') return r.passo || 'Na fila da Edição';
  if (juntando(e)) return situacaoDosPrints(e);
  return r?.estado === 'pra-ver' ? 'Veja os slides e aprove' : r?.estado === 'erro' ? 'Precisa de você' : 'Aprovado';
}
function htmlDoEstilo(e) {
  const r = e.rascunho, id = `carrossel-${e.id}`, novo = r?.estado === 'pra-ver';
  const pedido = r?.pedido ? `<div class="etapa">Você pediu: “${esc(comeco(r.pedido, NO_TITULO))}”</div>${inteiro(r.pedido)}` : '';
  let topo = voltar(e.nome, e.padrao && e.versao ? 'É o padrão: os carrosséis novos saem com ele.' : '', PASTA), acoes = '';
  if (r?.estado === 'desenhando') topo += `<div class="ficha andando"><div class="trabalho">${esc(situacao(e))}…</div>${pedido}<div class="etapa">A Edição desenha os oito slides, testa cada um com pouco e com muito texto e corrige o que não passar.${e.versao ? ' Enquanto isso, o estilo aprovado continua valendo.' : ' Você pode fechar esta tela: eu aviso quando ficar pronto.'}</div><button class="link" data-carrossel="recusar">Cancelar</button></div>`;
  if (r?.estado === 'erro') topo += `<div class="ficha"><div class="erro">${esc(r.erro)}</div>${pedido}<div class="acoes"><button class="forte" data-carrossel="tentar">Tentar de novo</button><button data-carrossel="recusar">${e.versao ? 'Desistir da mudança' : 'Desistir'}</button></div></div>`;
  const dele = html => `<div data-id="${esc(doEstilo(e.id))}">${html}</div>`; // whose Aprovar and Recusar are: another style may open in this place
  if (!e.exemplos) return dele(topo);
  if (s.modificando.has(id)) acoes = `<div class="mudanca"><textarea data-rascunho="${esc(id)}" rows="4" placeholder="O que mudar no estilo? Ex.: fundo mais escuro, título menor, menos enfeite" aria-label="O que mudar no estilo"></textarea><div class="acoes"><button data-desistir="${esc(id)}">Cancelar</button><button class="forte" data-carrossel="modificar">Pedir a mudança</button></div></div>`;
  else if (novo) acoes = `${pedido}${decisao([`<button data-modificar="${esc(id)}">Pedir mudança</button>`, '<button data-carrossel="recusar">Recusar</button>'])}${e.versao ? '<div class="etapa explica">Até você aprovar, vale o estilo de antes.</div>' : ''}`;
  else if (!r) acoes = decisao([...(e.padrao ? [] : ['<button class="forte" data-carrossel="padrao">Usar como padrão</button>']), `<button data-modificar="${esc(id)}">Pedir mudança</button>`, '<button data-carrossel="excluir">Excluir</button>']);
  const cartoes = Object.entries(TIPOS).map(([tipo, t], i) => ({ id: tipo, numero: i + 1, nome: t.nome, corpo: `<img class="slide-exemplo" src="${esc(imagemDo(e, tipo))}" alt="Exemplo de slide: ${esc(t.nome)}">`, acoes }));
  const corpo = `${topo}${leitor(cartoes, s.naTela.get(doEstilo(e.id)))}<div class="ficha"><dl>${campo('Como é', esc(e.resumo))}${campo('Combinações de cor', combinacoes(e.combinacoes))}</dl></div>`;
  return novo && !s.modificando.has(id) ? comBarra(doEstilo(e.id), corpo, '<div><span>Passe pelos oito slides. Gostou?</span><button class="forte" data-carrossel="aprovar">Aprovar</button></div>') : dele(corpo);
}

// ---- where a new one starts from ----
function deOndePartir() {
  const { enxerga } = dados, opcao = (faz, nome, sobre, pode = true) => `<button class="partida" data-carrossel="${faz}"${pode ? '' : ' disabled'}><b>${nome}</b><small>${sobre}</small></button>`;
  return `<div class="de-carrossel">${voltar('De onde partir?', 'Dos dois jeitos, a Edição desenha oito tipos de slide e você aprova antes de usar.', PASTA)}
    <div class="partidas">${opcao('da-marca', 'Da minha marca', 'A Edição usa as suas cores, a sua fonte e o seu perfil. O que faltar, ela propõe.')}${opcao('de-referencia', DE_UM_CARROSSEL, enxerga ? 'Você manda de 3 a 10 prints dele, e a Edição desenha o seu com esse jeito.' : NAO_ENXERGA, enxerga)}</div></div>`;
}

// ---- the folder ----
const aberto = () => (s.aberta?.startsWith(`${PASTA}:`) ? dados?.estilos.find(e => doEstilo(e.id) === s.aberta) : null);
export const dosEstilosDeCarrossel = id => id === PASTA || !!id?.startsWith(`${PASTA}:`);
// The style being drawn now (missing `passo`: it waits for its turn).
export const estiloAndando = () => { const e = (dados?.estilos || []).find(x => x.rascunho?.estado === 'desenhando' && x.rascunho.passo); return e ? { id: doEstilo(e.id), nome: e.nome, passo: e.rascunho.passo } : null; };
// null: what is open does not belong here.
export function htmlDosEstilosDeCarrossel() {
  if (!dosEstilosDeCarrossel(s.aberta)) return null;
  if (!dados) return voltar('Estilos de carrossel', 'Abrindo…');
  if (s.aberta === DE_ONDE) return deOndePartir();
  const e = aberto(); if (e) return juntando(e) ? htmlDosPrints(e, { ...dados, dono: doEstilo(e.id), pasta: PASTA }) : htmlDoEstilo(e);
  s.aberta = PASTA; carregarFontes();
  const { estilos } = dados, feitos = estilos.some(x => !juntando(x)), comecado = !feitos && oComecado(estilos), lista = estilos.map(x => ({ id: doEstilo(x.id), nome: juntando(x) ? DE_UM_CARROSSEL : x.nome, sobre: x.padrao && x.versao ? 'Padrão' : '', etapa: situacao(x), espera: ['pra-ver', 'erro'].includes(x.rascunho?.estado), img: x.exemplos ? `<img src="${esc(imagemDo(x, 'capa'))}" alt="">` : primeiroPrint(x) }));
  // The first style: creating it is what there is to do here, unless a photo is being described.
  const criar = estilos.length ? '' : `<button${fotoAberta ? '' : ' class="forte"'} data-carrossel="criar">Criar meu estilo</button>`;
  const corpo = `<div class="de-carrossel">${voltar('Estilos de carrossel', 'A cara dos seus carrosséis, feita a partir da sua marca ou de um carrossel que você admira.')}${grupo('Seus estilos', pastas(lista))}${daMarca()}${dasFotos()}
    <div class="ficha"><h3>${feitos ? 'Outro estilo' : 'Agora é com a Edição'}</h3><div class="etapa">Ela desenha oito tipos de slide, testa todos e mostra pra você aprovar.${feitos ? ' As cores e a fonte que você mudou entram no próximo estilo ou na próxima mudança que você pedir.' : ''}</div>${criar ? '' : `<div class="acoes"><button data-carrossel="criar">${feitos ? 'Criar outro estilo' : 'Criar meu estilo'}</button></div>`}</div></div>`;
  // Only one that was left halfway: what there is to do is to go on with it.
  if (comecado) return comBarra(null, corpo, `<div><span>Você começou um estilo: ${esc(situacao(comecado)).toLowerCase()}.</span><button class="forte" data-pasta="${esc(doEstilo(comecado.id))}">Continuar</button></div>`);
  return criar ? comBarra(null, corpo, `<div><span>Preencha o que tiver da sua marca. O resto a Edição propõe.</span>${criar}</div>`) : corpo;
}
// The folder on the first screen of the room.
export function pastaDosEstilosDeCarrossel() {
  const l = dados?.estilos || [], padrao = l.find(e => e.padrao && e.exemplos), espera = l.find(e => ['pra-ver', 'erro'].includes(e.rascunho?.estado)), andando = l.find(e => e.rascunho?.estado === 'desenhando'), comecado = oComecado(l);
  return pastas([{ id: PASTA, nome: 'Estilos de carrossel', etapa: espera || andando ? situacao(espera || andando) : padrao ? `Padrão: ${comeco(padrao.nome)}` : comecado ? `Você começou um: ${situacao(comecado).toLowerCase()}` : 'Crie o seu', espera: !!espera, aqui: dosEstilosDeCarrossel(s.aberta), img: padrao ? `<img src="${esc(imagemDo(padrao, 'capa'))}" alt="">` : '' }]);
}
// What a style looks like in the window that asks for a carousel: the first slides of the one that new carousels use or, without any, a sketch
// in the colours of the brand.
export function miniaturasDoEstilo() {
  const e = estilosAprovados().find(x => x.padrao && x.exemplos) || estilosAprovados().find(x => x.exemplos), [a, b] = dados?.marca.cores || [];
  if (e) return ['capa', 'lista', 'numero', 'frase'].map(t => `<img src="${esc(imagemDo(e, t))}" alt="">`).join('');
  const cor = (nome, c) => (c ? `--${nome}:${esc(c)};` : ''); return ['com-foto', 'com-lista', 'com-numero', 'com-frase'].map(t => `<span class="esboco ${t}" style="${cor('esboco-a', a)}${cor('esboco-b', b || a)}"><i></i><i></i><i></i></span>`).join('');
}
// Where the style that waits for the student is (`estado`: 'pra-ver' or 'erro').
export const estiloQuePede = estado => { const e = (dados?.estilos || []).find(x => x.rascunho?.estado === estado); return e ? doEstilo(e.id) : null; }; // null: not read yet
// From a carousel that waits: straight to the style that needs the student, or to where one is created.
export function abrirEstilosDeCarrossel(id = null) { const l = dados?.estilos || [], e = l.find(x => x.id === id) || (id ? null : l.find(x => x.rascunho && !juntando(x)) || oComecado(l)) || null; s.abrir(e ? doEstilo(e.id) : PASTA); }

async function ler() {
  if (lendo) return;
  lendo = true;
  try {
    const antes = new Map((dados?.estilos || []).map(e => [e.id, e.rascunho?.estado])); const vez = vezDaMarca(); dados = await api.get('/api/estilos-de-carrossel'); receberMarca(dados.marca, vez);
    const pronto = dados.estilos.find(e => e.rascunho?.estado === 'pra-ver' && antes.get(e.id) === 'desenhando');
    if (pronto && s.aberta !== doEstilo(pronto.id)) avisar(`O estilo “${comeco(pronto.nome)}” está pronto pra você ver.`, 'Ver', () => s.abrir(doEstilo(pronto.id)));
  } finally { lendo = false; }
}
export async function atualizarEstilosDeCarrossel(estado) {
  const rev = `${estado.estilosDeCarrossel?.rev}|${estado.fotos?.rev}`; if (rev === revLida || lendo) return;
  await ler(); revLida = rev; s.desenhar();
}

// ---- the clicks ----
const fazer = (fn, b = null) => s.fazer(async () => { await fn(); await ler(); }, b);
function salvarMarca(mudanca) {
  const { cores, fonte } = dados.marca;
  return fazer(async () => { await api.post('/api/marca', { cores, fonte, ...mudanca }); if (mudanca.cores) { dados.marca.cores = mudanca.cores; novaCor = false; for (let i = 0; i < MAX_CORES; i++) esquecer(`cor-${i}`); s.desenhar(); } });
}
function mudarCor(i, valor) { const cores = [...dados.marca.cores]; if (valor === (cores[i] || '')) return; cores[i] = valor; return salvarMarca({ cores }); }
async function mandarFotos(arquivos) {
  recusadas = [];
  for (const [i, f] of arquivos.entries()) {
    enviando = arquivos.length > 1 ? `Enviando ${i + 1} de ${arquivos.length}…` : 'Enviando…'; s.desenhar();
    try { await api.uploadFoto(f); } catch (e) { recusadas.push({ nome: f.name, motivo: e.message }); }
  }
  enviando = ''; await fazer(async () => {});
}
const CLIQUES = {
  'nova-cor': () => { novaCor = true; s.desenhar(); s.el.querySelector(`[data-cor-texto="${dados.marca.cores.length}"]`)?.focus(); },
  'tirar-logo': b => fazer(() => api.del('/api/marca/logo'), b),
  'tirar-foto': b => fazer(tirarFoto, b),
  descrever: b => fazer(async () => { const id = fotoAberta, texto = s.el.querySelector('.foto-aberta textarea').value; await api.post(`/api/fotos/${encodeURIComponent(id)}/descricao`, { texto }); esquecer(`foto-${id}`); avisar(texto.trim() ? 'Descrição guardada.' : 'Sem descrição, essa foto não entra sozinha nos slides.'); }, b),
  'olhar-foto': b => fazer(() => api.post(`/api/fotos/${encodeURIComponent(fotoAberta)}/tentar`), b),
  'excluir-foto': b => { if (confirm('Excluir esta foto?\n\nOs carrosséis que já usam ela continuam iguais.')) fazer(async () => { await api.del(`/api/fotos/${encodeURIComponent(fotoAberta)}`); fotoAberta = null; }, b); },
  criar: () => s.abrir(DE_ONDE),
  'da-marca': b => { let e; fazer(async () => { e = await api.post('/api/estilos-de-carrossel'); }, b).then(ok => { if (ok) s.abrir(doEstilo(e.id)); }); },
  // Asked for again with nothing sent yet: it goes on in the same one, instead of leaving empty ones behind.
  'de-referencia': b => { let e = dados.estilos.find(x => juntando(x) && !x.prints.length); if (e) return s.abrir(doEstilo(e.id)); fazer(async () => { e = await api.post('/api/estilos-de-carrossel', { de: 'referencia' }); }, b).then(ok => { if (ok) s.abrir(doEstilo(e.id)); }); },
  desenhar: (b, e) => fazer(async () => { await api.post(`${cada(e.id)}/desenhar`); esquecerEnvio(e.id); }, b),
  'cancelar-prints': (b, e) => { if (confirm(`Jogar fora este estilo que você começou?\n\n${e.prints.length ? 'Os prints que você mandou são apagados daqui. ' : 'Nenhum print foi mandado ainda. '}A sua marca e as suas fotos continuam.`)) fazer(async () => { await api.post(`${cada(e.id)}/recusar`); esquecerEnvio(e.id); }, b); },
  aprovar: (b, e) => fazer(async () => { await api.post(`${cada(e.id)}/aprovar`); avisar('Estilo aprovado. Os carrosséis que esperavam por ele já estão andando.'); }, b),
  recusar: (b, e) => { if (confirm(e.versao ? 'Desistir desta mudança?\n\nO estilo aprovado continua como está.' : `Desistir deste estilo?\n\nEle é apagado${e.prints ? ', com os prints que você mandou' : ''}. A sua marca e as suas fotos continuam aqui.`)) fazer(() => api.post(`${cada(e.id)}/recusar`), b); },
  tentar: (b, e) => fazer(() => api.post(`${cada(e.id)}/tentar`), b),
  padrao: (b, e) => fazer(() => api.post(`${cada(e.id)}/padrao`), b),
  modificar: (b, e) => fazer(async () => { const chave = `carrossel-${e.id}`; await api.post(`${cada(e.id)}/modificar`, { texto: rascunho(chave) }); esquecer(chave); s.modificando.delete(chave); }, b),
  excluir: (b, e) => { if (confirm(`Excluir o estilo “${comeco(e.nome)}”?\n\nOs carrosséis feitos com ele continuam aqui, iguais. O estilo não volta.`)) fazer(() => api.del(cada(e.id)), b); },
};
// true: the click was from here.
export function cliqueNosEstilosDeCarrossel(d, b) {
  if (d.foto) { fotoAberta = fotoAberta === d.foto ? null : d.foto; s.desenhar(); }
  else if (d.tirarCor !== undefined) {
    if (segueNoMesmoPonto()) return true; // the second click of a double click: the × there is already the one of the next colour
    // The next colour takes this place, and its × too: the same key again would take it away. So the focus waits in the field, or in "Mais uma cor".
    const i = Number(d.tirarCor), campo = () => s.el.querySelector(`[data-cor-texto="${i}"]`), seguir = () => { if (!campo()) s.el.querySelector('[data-carrossel="nova-cor"]')?.focus({ preventScroll: true }); }; campo().focus({ preventScroll: true });
    if (i < dados.marca.cores.length) salvarMarca({ cores: dados.marca.cores.filter((_, n) => n !== i) }).then(seguir); else { novaCor = false; esquecer(`cor-${i}`); s.desenhar(); seguir(); }
  }
  // The next print takes this place: the keyboard waits in the button that sends more.
  else if (d.tirarPrint !== undefined) { const { id } = aberto(); fazer(async () => { const { prints } = await api.del(`${cada(id)}/prints/${d.tirarPrint}`), e = dados.estilos.find(x => x.id === id); if (e) e.prints = prints; }, b).then(() => s.el.querySelector('button[data-arquivo="prints"]')?.focus({ preventScroll: true })); }
  else if (d.carrossel) CLIQUES[d.carrossel]?.(b, aberto());
  else return false;
  return true;
}
export function iniciarEstilosDeCarrossel(secao) {
  s = secao;
  s.el.addEventListener('change', e => {
    const c = e.target, d = c.dataset;
    if (d.cor !== undefined) { c.blur(); preencherRascunho(`cor-${d.cor}`, c.value, { salvaSozinho: true }); mudarCor(Number(d.cor), c.value); }
    else if (d.corTexto !== undefined) { if (c.value.trim()) mudarCor(Number(d.corTexto), c.value.trim()); }
    else if (d.fonte !== undefined) salvarMarca({ fonte: d.fonte || null });
  });
  iniciarPrints({ s, estilo: id => dados?.estilos.find(e => e.id === id), aberto, enxerga: () => dados?.enxerga });
  campoDeArquivo('fonte', { aceita: '.ttf,.otf,.woff2', enviar: ([f]) => fazer(() => api.uploadFonte(f)) });
  campoDeArquivo('logo', { aceita: 'image/*', enviar: ([f]) => fazer(() => api.uploadLogo(f)) });
  campoDeArquivo('fotos', { aceita: 'image/*', varios: true, enviar: mandarFotos });
  // Enter in a colour: the browser only tells about the change when the field loses the focus.
  s.el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset?.corTexto !== undefined) { e.preventDefault(); if (e.target.value !== e.target.defaultValue) e.target.dispatchEvent(new Event('change', { bubbles: true })); } });
}
