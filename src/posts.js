// The Postagem section: a folder for each post and, inside it, one caption at a time (the Postagem writes three) to
// approve, change or refuse. What is on screen is the chosen one. Where and when to post comes right below.
import { api } from './api.js';
import { avisosDosSlides, cliqueNoCarrossel, doCarrossel, guardarDigitado, iniciarCarrossel, mudandoSlides, pintarCarrossel } from './carrossel.js';
import { comoEditarDeNovo, ehCarrossel, podeDesfazer, podeVoltarPraAprovacao, textoDaEspera } from '../lib/ficha.mjs';
import { escolhidaDaPostagem, opcoesDaPostagem } from '../lib/postagem.mjs';
import { agir } from './acoes.js';
import { criarSecao, pastas, voltar, leitor, grupo, decisao, campo, imagem, paragrafos } from './cartoes.js';
import { agendado, blocoPublicar, linksDosPosts, mudouPublicar, pintarPublicar, quandoCarregarContas, quandoSai, redesDaPublicacao, temFalha } from './publicar.js';
import { aoMudarSecao, secaoAtual } from './secoes.js';
import { esc, avisar, tirarAvisoDe, dois, plural, rascunho, esquecer, horaTexto, diaTexto } from './util.js';

const DA_SALA = ['postagem', 'aprovacao-pacote', 'pronto-pra-postar', 'publicando', 'agendado'];
const parado = v => !v.erro && !v.trabalhando;
export const esperaNaPostagem = v => !!(v.erro && (['postagem', 'publicando'].includes(v.etapa) || mudandoSlides(v))) || temFalha(v) || (parado(v) && ['aprovacao-pacote', 'pronto-pra-postar'].includes(v.etapa));
export const naHora = v => v.etapa === 'pronto-pra-postar' && !!v.postagem?.horario && new Date(v.postagem.horario) <= new Date();
const abertos = new Set(); // <details> the student opened

function resumoDoPost(v) {
  if (v.erro) return 'Precisa de você';
  if (mudandoSlides(v)) return `${v.andamento?.mensagem || textoDaEspera(v)}…`;
  if (v.etapa === 'aprovacao-pacote' && ehCarrossel(v)) return 'Veja os slides e escolha a legenda';
  if (v.etapa === 'postagem') return v.refazerOpcao === undefined ? 'Escrevendo as legendas…' : 'Refazendo a legenda…';
  if (v.etapa === 'aprovacao-pacote') { const n = opcoesDaPostagem(v.postagem).filter(o => !o.recusada).length; return n ? `${plural(n, 'legenda', 'legendas')} pra escolher` : 'Todas as legendas recusadas'; }
  if (v.etapa === 'pronto-pra-postar') return naHora(v) ? 'Hora de postar!' : `Falta postar · sugestão: ${horaTexto(v.postagem.horario)}`;
  if (v.etapa === 'publicando') return 'Enviando pro Post for Me…';
  if (temFalha(v)) return 'Uma rede não deu certo';
  if (v.etapa === 'agendado') return quandoSai(v.publicacao);
  return v.publicacao?.publicadoEm ? `Publicado em ${diaTexto(v.publicacao.publicadoEm)}` : 'Postado na mão';
}

// The captions still alive, as cards. `mexer`: the post waits for the approval.
function cartoesDe(s, v, mexer, pfm) {
  return opcoesDaPostagem(v.postagem).map((o, i) => ({ o, i })).filter(({ o }) => !o.recusada).map(({ o, i }) => {
    const chave = `${v.id}/${i}`, copiar = '<button data-acao="copiar">Copiar legenda</button>', refazendo = v.etapa === 'postagem' && v.refazerOpcao === i;
    const acoes = refazendo ? '<div class="trabalho">Refazendo com o que você pediu…</div>' : !mexer ? `<div class="acoes">${copiar}</div>`
      : s.modificando.has(chave) ? `<div class="mudanca"><textarea data-rascunho="legenda-${esc(chave)}" rows="3" placeholder="O que mudar nesta legenda? Ex.: mais curta, sem emoji" aria-label="O que mudar nesta legenda"></textarea><div class="acoes"><button data-desistir="${esc(chave)}">Cancelar</button><button class="forte" data-post="modificar" data-opcao="${i}">Pedir a mudança</button></div></div>`
        : `<div class="acoes">${copiar}</div>${decisao([...(pfm || ehCarrossel(v) ? [] : ['<button class="forte" data-acao="aprovar">Aprovar</button>']), `<button data-modificar="${esc(chave)}">Modificar</button>`, `<button data-post="recusar" data-opcao="${i}">Recusar</button>`])}`;
    return { id: String(i), numero: o.numero, nome: `Legenda ${dois(o.numero)}`, acoes,
      corpo: `<dl>${campo('Jeito', esc(o.angulo))}${campo('Título', o.titulo ? `<b>${esc(o.titulo)}</b>` : '')}${campo('Legenda', `<div class="texto-post">${paragrafos(o.legenda)}</div>`)}${campo('Hashtags', esc((o.hashtags || []).join(' ')))}</dl>` };
  });
}

function doPost(s, v, pfm) {
  const carrossel = ehCarrossel(v), mudando = mudandoSlides(v), mexer = v.etapa === 'aprovacao-pacote' && parado(v), todas = opcoesDaPostagem(v.postagem), escolhida = escolhidaDaPostagem(v.postagem);
  // Out of the approval only the chosen one matters (the others stay in the ficha).
  let cartoes = cartoesDe(s, v, mexer, pfm); if (!mexer && v.etapa !== 'postagem') cartoes = cartoes.filter(c => c.id === String(escolhida));
  const vista = cartoes.some(c => c.id === s.naTela.get(v.id)) ? s.naTela.get(v.id) : String(v.etapa === 'postagem' ? v.refazerOpcao ?? escolhida : escolhida);
  const recusadas = mexer ? todas.map((o, i) => ({ o, i })).filter(({ o }) => o.recusada) : [], chaveLixo = 'recusadas-' + v.id;
  const lixo = recusadas.length ? `<details data-guardado="${esc(chaveLixo)}"${abertos.has(chaveLixo) ? ' open' : ''}><summary class="grupo">Recusadas (${recusadas.length})</summary>${recusadas.map(({ o, i }) => `<div class="recusada"><span>Legenda ${dois(o.numero)} · ${esc(o.titulo || o.legenda.slice(0, 60))}</span><button data-post="recuperar" data-opcao="${i}">Recuperar</button></div>`).join('')}</details>` : '';
  const sugestao = v.postagem?.horario && ['aprovacao-pacote', 'pronto-pra-postar'].includes(v.etapa) ? `<div class="etapa explica">Melhor horário: <b>${esc(horaTexto(v.postagem.horario))}</b>${v.postagem.motivoHorario ? '. ' + esc(v.postagem.motivoHorario) : ''}</div>` : '';
  const video = carrossel ? doCarrossel(s, v, mexer) : v.exportadoEm ? `<div class="video-do-post"><button class="mini tocar" data-acao="assistir" aria-label="Assistir o vídeo">${imagem(v)}</button><div class="acoes"><button data-acao="assistir">Assistir</button><a class="botao" download href="/api/videos/${encodeURIComponent(v.id)}/final.mp4">Baixar vídeo</a>${comoEditarDeNovo(v).refazer ? '' : '<button data-acao="editar-de-novo">Editar de novo</button>'}</div></div>` : '';
  let extra = '';
  if (v.erro) extra = `<div class="erro">${esc(v.erro.mensagem)}</div><div class="acoes"><button class="forte" data-acao="tentar">Tentar de novo</button>${podeDesfazer(v) ? '<button data-acao="desfazer-carrossel">Desfazer</button>' : ''}${v.etapa === 'publicando' && podeVoltarPraAprovacao(v.publicacao) ? '<button data-acao="voltar-pra-aprovacao">Voltar pra aprovação</button>' : ''}</div>`;
  else if (mudando) extra = `<div class="trabalho">${esc(resumoDoPost(v))}</div>`;
  else if (v.etapa === 'postagem' && v.refazerOpcao === undefined) extra = `<div class="trabalho">${todas.length ? 'Escrevendo outras três…' : 'Escrevendo três legendas…'}</div>`;
  else if (v.etapa === 'publicando') extra = '<div class="trabalho">Enviando pro Post for Me…</div>';
  else if (v.etapa === 'pronto-pra-postar') extra = `${naHora(v) ? '<div class="hora">Hora de postar!</div>' : ''}<div class="acoes"><button class="forte" data-acao="postado">Já postei</button>${carrossel ? '<button data-acao="voltar-pra-aprovacao">Voltar e mudar</button>' : ''}</div>`;
  else if (v.etapa === 'agendado') extra = agendado(v);
  else if (v.etapa === 'aguardando-numeros') extra = redesDaPublicacao(v);
  else if (v.etapa === 'concluido') extra = linksDosPosts(v);
  if (extra) extra = `<div class="ficha">${extra}</div>`;
  // A carousel has a single approval, for the slides and for the caption on screen; it closes the page.
  const velhas = mexer && carrossel && v.carrossel?.legendasVelhas ? '<div class="aviso-sala">Os slides mudaram depois que estas legendas foram escritas.<div class="acoes"><button data-acao="refazer-legendas">Refazer as legendas</button></div></div>' : '';
  const final = !mexer || !carrossel ? '' : `<div class="ficha aprovacao-final">${avisosDosSlides()}${!cartoes.length ? '<div class="etapa">Escolha uma legenda pra poder aprovar.</div>' : pfm ? blocoPublicar(v) : '<div class="etapa">Vale pros slides e pra legenda que está na tela.</div><div class="acoes"><button class="forte" data-acao="aprovar" data-trava>Aprovar</button></div>'}<button class="link" data-acao="recusar-carrossel">Recusar o carrossel</button></div>`;
  const aprovar = !mexer ? '' : `${v.publicacao?.erro ? `<div class="erro">${esc(v.publicacao.erro)}</div>` : ''}${pfm && cartoes.length && !carrossel ? `<div class="ficha">${blocoPublicar(v)}</div>` : ''}`
    + `${cartoes.length ? '' : '<div class="etapa explica">Você recusou todas. Recupere uma ou peça outras três.</div>'}${lixo}`
    + `<form class="ficha" data-outras><h3>Quer outras legendas?</h3><textarea data-rascunho="outras-${esc(v.id)}" rows="2" placeholder="Diga o que você quer. Ex.: mais engraçada, falando com quem está começando" aria-label="Como você quer as outras legendas"></textarea><div class="acoes"><button>Pedir outras três</button></div></form>`
    + final + (pfm ? '' : '<button class="link" data-acao="conectar-pfm">Conectar o Post for Me pra publicar daqui</button>');
  // data-opcao: which caption the approval is about.
  return `<div data-id="${esc(v.id)}"${cartoes.length ? ` data-opcao="${esc(vista)}"` : ''}>${voltar(v.tema || v.id, resumoDoPost(v))}${carrossel && !mexer ? extra + video : video + (v.etapa === 'aprovacao-pacote' ? '' : extra)}${velhas}${carrossel && cartoes.length ? grupo('Legendas', leitor(cartoes, vista)) : leitor(cartoes, vista)}${sugestao}${v.etapa === 'aprovacao-pacote' ? extra : ''}${aprovar}</div>`;
}

const temPost = v => DA_SALA.includes(v.etapa) || mudandoSlides(v) || (['aguardando-numeros', 'analise', 'concluido'].includes(v.etapa) && !!(v.postagem || v.publicacao));
function html(s, e) {
  const v = e.videos.find(x => x.id === s.aberta && temPost(x)), pfm = !!e.conexoes?.postForMe;
  if (v) return doPost(s, v, pfm);
  s.aberta = null;
  const posts = e.videos.filter(temPost), espera = posts.filter(esperaNaPostagem), resto = posts.filter(x => !espera.includes(x));
  const cartao = (x, sim = false) => ({ id: x.id, nome: x.tema || x.id, sobre: ehCarrossel(x) ? 'Carrossel' : '', etapa: resumoDoPost(x), espera: sim, img: imagem(x) });
  const de = (...etapas) => pastas(resto.filter(x => etapas.includes(x.etapa)).map(x => cartao(x)));
  return grupo('Esperando você', pastas(espera.map(x => cartao(x, true)))) + grupo('Trabalhando', de('roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote', 'pronto-pra-postar', 'publicando')) + grupo('Agendados', de('agendado')) + grupo('Já saíram', de('aguardando-numeros', 'analise', 'concluido'))
    + (posts.length ? '' : '<div class="etapa explica">Nenhum post ainda. Quando você aprova um vídeo ou um carrossel fica montado, a Postagem escreve três legendas e tudo aparece aqui pra você aprovar.</div>');
}

export function iniciarPosts() {
  const evento = async (id, ev) => { await guardarDigitado(id); return api.post(`/api/videos/${encodeURIComponent(id)}/evento`, ev); };
  const doVideo = () => window.ESC.ultimoEstado?.videos.find(x => x.id === s.aberta);
  const s = criarSecao('postagem', { html,
    depois: el => { const v = doVideo(); pintarPublicar(el, v); pintarCarrossel(el, v); larguraDoPainel(); tirarAvisoDe(v?.id); },
    // The caption on screen is the chosen one: the copy button of the other sections and a reload agree with it.
    aoTrocar(_, opcao) { const v = doVideo(); if (v?.etapa === 'aprovacao-pacote' && parado(v)) evento(v.id, { tipo: 'escolheu-legenda', opcao: Number(opcao) }).catch(err => console.warn('legenda:', err.message)); },
    clique(d, b) {
      if (cliqueNoCarrossel(d, b)) return;
      if (d.acao) return void agir(b);
      const v = doVideo(), opcao = Number(d.opcao); if (!d.post || !v) return;
      if (d.post === 'modificar') {
        const chave = `${v.id}/${opcao}`, texto = rascunho('legenda-' + chave).trim();
        if (!texto) return avisar('Escreva o que mudar.');
        s.fazer(async () => { await evento(v.id, { tipo: 'revisar', opcao, texto }); s.modificando.delete(chave); esquecer('legenda-' + chave); s.naTela.set(v.id, String(opcao)); }, b);
      } else if (d.post === 'recusar') s.fazer(async () => { await evento(v.id, { tipo: 'recusou-legenda', opcao }); s.naTela.delete(v.id); avisar('A legenda foi pra Recusadas.', 'Desfazer', () => s.fazer(async () => { await evento(v.id, { tipo: 'recuperou-legenda', opcao }); s.naTela.set(v.id, String(opcao)); })); }, b);
      else if (d.post === 'recuperar') s.fazer(async () => { await evento(v.id, { tipo: 'recuperou-legenda', opcao }); s.naTela.set(v.id, String(opcao)); }, b);
    },
    enviar(form) {
      const v = doVideo(), chave = 'outras-' + v?.id, texto = rascunho(chave).trim(); if (!v || form.dataset.outras === undefined) return;
      s.fazer(async () => { await evento(v.id, { tipo: 'revisar', texto: texto || 'Quero outras opções, diferentes destas.' }); esquecer(chave); s.naTela.delete(v.id); }, form.querySelector('button'));
    } });
  // The final screen needs room for the slide and its texts side by side.
  const larguraDoPainel = () => { const v = doVideo(); document.body.classList.toggle('painel-largo', secaoAtual() === 'postagem' && !!v && ehCarrossel(v) && v.etapa === 'aprovacao-pacote' && parado(v)); };
  aoMudarSecao(larguraDoPainel); iniciarCarrossel(s);
  quandoCarregarContas(s.desenhar);
  const mudou = e => { const campo = e.target.closest?.('.publicar input'), v = doVideo(); if (campo && v) mudouPublicar(campo, s.el, v); };
  s.el.addEventListener('change', mudou); s.el.addEventListener('input', mudou);
  s.el.addEventListener('toggle', e => { const n = e.target.dataset?.guardado; if (n) abertos[e.target.open ? 'add' : 'delete'](n); }, true);
  return s;
}
