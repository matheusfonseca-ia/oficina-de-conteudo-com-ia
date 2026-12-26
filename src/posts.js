// The room of Postagem: a folder for each post and, inside it, one caption at a time (the Postagem writes three) to
// approve, change or refuse. What is on screen is the chosen one. Where and when to post comes right below.
import { api } from './api.js';
import { avisosDosSlides, cliqueNoCarrossel, doCarrossel, enviarNoCarrossel, guardarDigitado, imagensFalharam, iniciarCarrossel, oQueAnda, pintarCarrossel } from './carrossel.js';
import { dataDe } from '../lib/calendario.mjs';
import { CHAMADAS, esperaNaPostagem, horaDePostar, loginAcabou, mudandoSlides, naHora, naoSaiu, redeParada, temFalha } from '../lib/esperando.mjs';
import { comoEditarDeNovo, ehCarrossel, envioQueSaiu, nomeDoServico, podeCancelar, podeVoltarEMudar, salaDaEtapa, servicoDe, textoDaEspera } from '../lib/ficha.mjs';
import { escolhidaDaPostagem, opcoesDaPostagem } from '../lib/postagem.mjs';
import { agir } from './acoes.js';
import { cliqueNoCalendario, htmlDoCalendario, iniciarCalendario, mudarModo, noCalendario, umaFila } from './calendario.js';
import { blocoDeErro, comBarra, comecarPor, criarSecao, cuidarDosPlayers, duas, enderecoDaImagem, nadaAberto, pastas, voltar, leitor, grupo, decisao, campo, imagem, paragrafos } from './cartoes.js';
import { agendado, barraPublicar, blocoPublicar, comoSaiu, envioPerdido, faltaNoTikTok, foraDoAlcance, levarAoQueFalta, linksDosPosts, mudouPublicar, naoPostei, noSite, pintarPublicar, porQueNaoSaiu, quandoCarregarContas, quandoFoi, quandoSai, redesDaPublicacao, relerRedes, semAsRedes } from './publicar.js';
import { aoAbrirItem } from './janela.js';
import { abrirMudarData, abrirProgramar, atualizarProgramar, iniciarProgramar } from './programar.js';
import { esc, avisar, tirarAvisoDe, dois, plural, rascunho, esquecer, horaTexto } from './util.js';

const DA_SALA = ['postagem', 'aprovacao-pacote', 'pronto-pra-postar', 'publicando', 'agendado'];
const parado = v => !v.erro && !v.trabalhando;
const abertos = new Set(); // <details> the student opened

const enviando = v => `Enviando pro ${nomeDoServico(v.publicacao)}…`;
function resumoDoPost(v) {
  if (v.erro) return 'Precisa de você';
  if (mudandoSlides(v)) return `${v.andamento?.mensagem || textoDaEspera(v)}…`;
  if (envioQueSaiu(v)) return CHAMADAS['envio-anterior']; if (naoSaiu(v)) return CHAMADAS['nao-saiu'];
  if (v.etapa === 'aprovacao-pacote' && ehCarrossel(v)) return 'Veja os slides e escolha a legenda';
  if (v.etapa === 'postagem') return v.refazerOpcao === undefined ? 'Escrevendo as legendas…' : 'Refazendo a legenda…';
  if (v.etapa === 'aprovacao-pacote') { const n = opcoesDaPostagem(v.postagem).filter(o => !o.recusada).length; return n ? `${plural(n, 'legenda', 'legendas')} pra escolher` : 'Todas as legendas recusadas'; }
  if (v.etapa === 'pronto-pra-postar') { const h = horaDePostar(v); return naHora(v) ? CHAMADAS['hora-de-postar'] : `Falta postar${h ? ` · ${v.dataPlanejada ? 'marcado pra' : 'sugestão:'} ${horaTexto(h)}` : ''}`; }
  if (v.etapa === 'publicando') return enviando(v);
  if (temFalha(v)) return 'Uma rede não deu certo'; if (redeParada(v)) return 'Uma rede precisa ser ligada de novo';
  if (v.etapa === 'agendado') return quandoSai(v);
  return quandoFoi(v) || 'Postado na mão';
}

// On the list, who has a day says which one: the one of the calendar.
const DIA_E_MES = { day: '2-digit', month: '2-digit' };
function resumoNaLista(v) {
  const texto = resumoDoPost(v), data = dataDe(v); if (!data || (data.de === 'agendado' && !v.publicacao?.pedido?.quando)) return texto;
  return texto.includes(new Date(data.em).toLocaleDateString('pt-BR', DIA_E_MES)) ? texto : `${texto} · ${horaTexto(data.em)}`;
}

// The captions still alive, as cards. `mexer`: the post waits for the approval.
// A change that is written and was not asked for is on the screen, open: also after the page was loaded again. Cancelar takes it out.
function cartoesDe(s, v, mexer) {
  if (mexer) opcoesDaPostagem(v.postagem).forEach((o, i) => { if (rascunho(`legenda-${v.id}/${i}`).trim()) s.modificando.add(`${v.id}/${i}`); });
  return opcoesDaPostagem(v.postagem).map((o, i) => ({ o, i })).filter(({ o }) => !o.recusada).map(({ o, i }) => {
    const chave = `${v.id}/${i}`, copiar = '<button data-acao="copiar">Copiar legenda</button>', refazendo = v.etapa === 'postagem' && v.refazerOpcao === i;
    const acoes = refazendo ? '<div class="trabalho">Refazendo com o que você pediu…</div>' : !mexer ? `<div class="acoes">${copiar}</div>`
      : s.modificando.has(chave) ? `<div class="mudanca"><textarea data-rascunho="legenda-${esc(chave)}" rows="3" placeholder="O que mudar nesta legenda? Ex.: mais curta, sem emoji" aria-label="O que mudar nesta legenda"></textarea><div class="etapa">A Oficina escreve esta legenda de novo com o que você pedir. Pra usar um texto seu, por enquanto, só postando na mão.</div><div class="acoes"><button data-desistir="${esc(chave)}">Cancelar</button><button class="forte" data-post="modificar" data-opcao="${i}">Pedir a mudança</button></div></div>`
        : `<div class="acoes">${copiar}</div>${decisao([`<button data-modificar="${esc(chave)}">Pedir mudança</button>`, `<button data-post="recusar" data-opcao="${i}">Recusar</button>`])}`;
    return { id: String(i), numero: o.numero, nome: `Legenda ${dois(o.numero)}`, curto: `Legenda ${o.numero}`, acoes,
      corpo: `<dl>${campo('Jeito', esc(o.angulo))}${campo('Título', o.titulo ? `<b>${esc(o.titulo)}</b>` : '')}${campo('Legenda', `<div class="texto-post">${paragrafos(o.legenda)}</div>`)}${campo('Hashtags', esc((o.hashtags || []).join(' ')))}</dl>` };
  });
}

// The finished video, ready to play. The address only changes with a new export, so a reading of the state never touches the player.
const SEM_ARQUIVO = '<div class="sem-video">O arquivo deste vídeo não está mais na pasta da Oficina.</div>';
function doVideo(v) {
  if (!v.exportadoEm) return SEM_ARQUIVO;
  const base = `/api/videos/${encodeURIComponent(v.id)}`;
  return `<video controls playsinline preload="metadata" poster="${esc(enderecoDaImagem(v))}" src="${base}/assistir.mp4?v=${v.exportadoEm}"></video>
    <div class="acoes"><a class="botao" download href="${base}/final.mp4">Baixar vídeo</a><button data-acao="assistir">Ver maior</button>${comoEditarDeNovo(v).refazer ? '' : '<button data-acao="editar-de-novo">Editar de novo</button>'}</div>`;
}

// The buttons of the bar take turns in the same place ("Aprovar", then "Já postei"): the one that just arrived waits a moment before
// it answers (the discreet one next to it too), so the second click of who approved does not go on by itself. It looks the same meanwhile. Only when there was another
// one to click there a moment ago: after "Carregando suas redes…", or on opening a post, it answers at once (unless it was "Tentar de novo" that loaded them).
const DESCANSO = 600;
let naBarra = { id: null, acao: '', ate: 0 }, ate = 0; // the last button that could be clicked, and until when it was there
function descansar(el, v) {
  const botoes = [...el.querySelectorAll('.barra-do-post button')], b = botoes.find(x => x.matches('.forte')), acao = b?.dataset.acao || b?.dataset.post || '', agora = performance.now(), falta = () => ate - performance.now();
  if (naBarra.id !== v?.id) { ate = 0; naBarra = { id: v?.id, acao: '', ate: 0 }; }
  if (naBarra.acao === 'tentar-contas' && !acao) return; // she asked for the networks again, and may still be clicking when they arrive
  if (acao && naBarra.acao && acao !== naBarra.acao && (naBarra.ate === null || agora - naBarra.ate < DESCANSO)) ate = agora + DESCANSO;
  if (acao) naBarra = { id: v?.id, acao, ate: null }; else if (naBarra.ate === null) naBarra.ate = agora;
  if (falta() > 0) for (const x of botoes) { x.ariaDisabled = 'true'; setTimeout(() => { x.ariaDisabled = null; }, falta()); }
}

// What is left of a send that got no answer: it went out after all, or the Oficina still does not know (the clock asks).
function doEnvioAnterior(v, ligado) {
  const e = v.envioAnterior; if (!e?.saiu) return envioPerdido(v, ligado);
  return `<div class="aviso-sala">O envio anterior ${esc(comoSaiu(e.saiu))} em ${esc(horaTexto(e.saiu.em))}. Veja no ${noSite(e.registro ?? e)}.${v.etapa === 'agendado' && podeCancelar(v.publicacao) ? ' Se não quiser que saia de novo, cancele este agendamento.' : ''}</div>`;
}
// "Já postei" is never where "Postar na mão" was: the second click of who was in a hurry would say that it went out. What takes that place is the next thing to do, and doing it
// twice changes nothing.
function jaPosteiEOResto(v, semLegenda) {
  const proximo = ehCarrossel(v) ? '<button class="forte" data-acao="baixar-slides">Baixar os slides</button>' : v.exportadoEm ? '<button class="forte" data-acao="baixar-video">Baixar o vídeo</button>' : semLegenda ? '' : '<button class="forte" data-acao="copiar">Copiar legenda</button>';
  return `<button class="${proximo ? 'ja-postei' : 'forte'}" data-acao="postado">Já postei</button>${proximo}`;
}
// `servico`: the one new posts go through, or null. `acabou`: its login is over. `qual`: the posts did not all go by the same one.
function doPost(s, v, { servico, acabou, conexoes, qual }) {
  const alcance = foraDoAlcance(v, { servicoAtivo: servico, conexoes });
  const osDois = servico === 'zernio' && conexoes.postForMe;
  const carrossel = ehCarrossel(v), mudando = mudandoSlides(v), velho = envioQueSaiu(v), mexer = v.etapa === 'aprovacao-pacote' && parado(v) && !velho, todas = opcoesDaPostagem(v.postagem), escolhida = escolhidaDaPostagem(v.postagem);
  // Out of the approval only the chosen one matters (the others stay in the ficha).
  let cartoes = cartoesDe(s, v, mexer); if (!mexer && v.etapa !== 'postagem') cartoes = cartoes.filter(c => c.id === String(escolhida));
  const vista = cartoes.some(c => c.id === s.naTela.get(v.id)) ? s.naTela.get(v.id) : String(v.etapa === 'postagem' ? v.refazerOpcao ?? escolhida : escolhida);
  const recusadas = mexer ? todas.map((o, i) => ({ o, i })).filter(({ o }) => o.recusada) : [], chaveLixo = 'recusadas-' + v.id;
  const lixo = recusadas.length ? `<details data-guardado="${esc(chaveLixo)}"${abertos.has(chaveLixo) ? ' open' : ''}><summary class="grupo">Recusadas (${recusadas.length})</summary>${recusadas.map(({ o, i }) => `<div class="recusada"><span>Legenda ${dois(o.numero)} · ${esc(o.titulo || o.legenda.slice(0, 60))}</span><button data-post="recuperar" data-opcao="${i}">Recuperar</button></div>`).join('')}</details>` : '';
  const sugestao = v.postagem?.horario && !velho && ['aprovacao-pacote', 'pronto-pra-postar'].includes(v.etapa) ? `<div class="etapa explica">Melhor horário: <b>${esc(horaTexto(v.postagem.horario))}</b>${v.postagem.motivoHorario ? '. ' + esc(v.postagem.motivoHorario) : ''}</div>` : '';
  const passou = new Date(v.dataPlanejada) <= new Date(), marcado = !velho && v.dataPlanejada && ['aprovacao-pacote', 'pronto-pra-postar'].includes(v.etapa) ? `<div class="etapa explica">${passou ? 'Estava marcado' : 'Marcado'} pra <b>${esc(horaTexto(v.dataPlanejada))}</b></div>` : ''; // the day chosen wins over the suggestion, while it is still to come
  const { slides, textos, geral = '' } = carrossel ? doCarrossel(s, v, mexer) : { slides: doVideo(v), textos: '' };
  const semLegenda = !carrossel && v.etapa === 'pronto-pra-postar' && !todas.length; // she skipped the Postagem, with a day marked
  let extra = '';
  if (v.erro) extra = blocoDeErro(v);
  else if (mudando) extra = `<div class="trabalho">${esc(resumoDoPost(v))}</div>${oQueAnda(v)}`;
  else if (v.etapa === 'postagem' && v.refazerOpcao === undefined) extra = `<div class="trabalho">${todas.length ? 'Escrevendo outras três…' : 'Escrevendo três legendas…'}</div>`;
  else if (v.etapa === 'publicando') extra = `<div class="trabalho">${enviando(v)}</div>`;
  else if (velho) extra = '';
  else if (v.etapa === 'pronto-pra-postar') extra = podeVoltarEMudar(v) ? `<div class="etapa">${carrossel ? 'Quer mudar algum slide ou a legenda antes de postar?' : 'Quer trocar a legenda, ou publicar por aqui?'}</div><div class="acoes"><button data-acao="voltar-pra-aprovacao">Voltar e mudar</button></div>` : semLegenda ? '<div class="etapa">Você pulou a legenda deste vídeo.</div>' : '';
  else if (v.etapa === 'agendado') extra = agendado(v, { fora: !!alcance, qual });
  else if (v.etapa === 'aguardando-numeros') extra = `${redesDaPublicacao(v)}${qual ? `<p class="etapa explica">Foi pelo ${nomeDoServico(v.publicacao)}.</p>` : ''}`;
  else if (v.etapa === 'concluido') extra = linksDosPosts(v) + naoPostei(v);
  if (extra) extra = `<div class="ficha">${extra}</div>`;
  // The Edição is making the slides again, or stopped halfway: this is where the carousel is, so this is where it is cancelled.
  if (salaDaEtapa(v.etapa) === 'edicao') extra += '<button class="link" data-acao="cancelar-edicao">Cancelar este carrossel</button>';
  // A carousel has a single approval, for the slides and for the caption on screen.
  const velhas = mexer && carrossel && v.carrossel?.legendasVelhas ? '<div class="aviso-sala">Os slides mudaram depois que estas legendas foram escritas.<div class="acoes"><button data-acao="refazer-legendas">Refazer as legendas</button></div></div>' : '';
  const final = !mexer || !carrossel ? '' : `<div class="ficha aprovacao-final"><div data-parte="quantos-avisos">${avisosDosSlides()}</div>${!cartoes.length ? '<div class="etapa">Escolha uma legenda pra poder aprovar.</div>' : servico ? blocoPublicar(v, osDois) : '<div class="etapa">Aprovar vale pros slides e pra legenda que está na tela.</div>'}<button class="link" data-acao="recusar-carrossel">Recusar o carrossel</button></div>`;
  const aprovar = !mexer ? '' : `${cartoes.length ? '' : '<div class="etapa explica">Você recusou todas. Recupere uma ou peça outras três.</div>'}${lixo}`
    + (carrossel ? final : servico && cartoes.length ? `<div class="ficha">${blocoPublicar(v, osDois)}</div>` : '')
    + `<form class="ficha" data-outras><h3>Quer outras legendas?</h3><textarea data-rascunho="outras-${esc(v.id)}" rows="2" placeholder="Diga o que você quer. Ex.: mais engraçada, falando com quem está começando" aria-label="Como você quer as outras legendas"></textarea><div class="acoes"><button>Pedir outras três</button></div></form>`
    + (servico ? '' : '<button class="link" data-acao="abrir-conexoes">Ligar as suas redes pra publicar daqui</button>');
  // The bar at the bottom: the one thing to do now, always in view. While a change is being written, that is the thing to do.
  const mudandoAqui = s.modificando.has(`${v.id}/${vista}`) || s.modificando.has(`slides-${v.id}`), legenda = `<b>Legenda ${todas[Number(vista)]?.numero}</b>`, daBarra = (recado, botao) => `<span>${recado}</span>${botao}`;
  const barra = velho && parado(v) ? daBarra(`O envio anterior ${esc(comoSaiu(velho))}. Clique em <b>Já saiu</b>.`, '<button class="link" data-acao="publicar-mesmo-assim">Publicar mesmo assim</button><button class="forte" data-acao="ja-saiu">Já saiu</button>')
    : v.etapa === 'pronto-pra-postar' && parado(v) ? daBarra(`${naHora(v) ? `<b class="hora">${CHAMADAS['hora-de-postar']}</b> ` : ''}Baixe ${carrossel ? 'os slides' : 'o vídeo'}${semLegenda ? '' : ', copie a legenda'} e poste. Depois, avise aqui.`, jaPosteiEOResto(v, semLegenda))
    : !mexer || mudandoAqui || (carrossel && imagensFalharam(v)) ? '' : !cartoes.length ? daBarra('Falta uma legenda pra aprovar.', '<button class="forte" data-post="ir-pras-outras">Pedir outras legendas</button>')
    : daBarra(servico && acabou ? 'O seu login no Zernio acabou.' : servico && semAsRedes(v) ? 'As suas redes não carregaram.' : `${carrossel ? `Os slides e a ${legenda}` : `Vai com a ${legenda}`}${servico ? '<span class="pra-onde" data-pra-onde></span>' : ''}`, servico ? barraPublicar(v, acabou) : `<button class="forte" data-acao="aprovar"${carrossel ? ' data-trava' : ''}>Aprovar</button>`);
  // Pieces, each redrawn on its own: a new caption does not touch the video. data-opcao: which caption the approval is about.
  return comBarra(v.id, `<div data-parte="topo">${voltar(v.tema || v.id, resumoDoPost(v))}</div><div data-parte="o-que-houve">${naoSaiu(v) ? porQueNaoSaiu(v) : ''}${doEnvioAnterior(v, x => !servico || !!conexoes[x])}${alcance}</div><div data-parte="geral">${geral}</div><div class="post-lados${carrossel ? ' de-slides' : ''}"><div class="post-midia" data-parte="midia">${slides}</div>
    <div data-parte="texto"><div${cartoes.length ? ` data-opcao="${esc(vista)}"` : ''}>${extra}${textos}<div data-parte="velhas">${velhas}</div>${carrossel && cartoes.length ? grupo('Legendas', leitor(cartoes, vista)) : leitor(cartoes, vista)}${marcado}${marcado && !passou ? '' : sugestao}${aprovar}</div></div></div>`, barra && `<div${cartoes.length ? ` data-opcao="${esc(vista)}"` : ''}>${barra}</div>`);
}

const saindoAgora = v => v.etapa === 'agendado' && !(Date.parse(v.publicacao?.pedido?.quando ?? '') > Date.now());
// The posts that already went out stay here too.
const temPost = v => DA_SALA.includes(v.etapa) || mudandoSlides(v) || (['aguardando-numeros', 'analise', 'concluido'].includes(v.etapa) && !!(v.postagem || v.publicacao));
function html(s, e, foi) {
  const posts = e.videos.filter(temPost), espera = posts.filter(esperaNaPostagem), resto = posts.filter(x => !espera.includes(x)), servico = e.servicoAtivo ?? null;
  if (!foi) s.escolher(posts.map(x => x.id));
  const v = posts.find(x => x.id === s.aberta);
  const cartao = (x, sim = false) => ({ id: x.id, nome: x.tema || x.id, sobre: ehCarrossel(x) ? 'Carrossel' : '', etapa: resumoNaLista(x), espera: sim, aqui: x === v, img: imagem(x) });
  const de = (...etapas) => pastas(resto.filter(x => etapas.includes(x.etapa)).map(x => cartao(x)));
  const nada = () => (espera.length ? nadaAberto(espera.length === 1 ? 'Um post espera você' : `${espera.length} posts esperam você`, 'Assista, escolha a legenda e aprove. Os outros continuam na lista.', comecarPor(espera))
    : posts.length ? nadaAberto('Nada esperando você', 'Clique num post da lista pra ver o vídeo e a legenda dele.')
    : nadaAberto('Nenhum post ainda', 'Quando você aprova um vídeo ou um carrossel fica montado, a Postagem escreve três legendas e tudo aparece aqui pra você aprovar.'));
  return duas({ aberto: !s.naLista && !!s.aberta, detalhe: foi || (v ? doPost(s, v, { servico, acabou: loginAcabou(e), conexoes: e.conexoes || {}, qual: new Set(e.videos.filter(x => x.publicacao?.pedido).map(x => servicoDe(x.publicacao))).size > 1 }) : nada()),
    lista: grupo('Esperando você', pastas(espera.map(x => cartao(x, true)))) + grupo('Trabalhando', de('roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote', 'pronto-pra-postar', 'publicando')) + grupo('Saindo agora', pastas(resto.filter(saindoAgora).map(x => cartao(x)))) + grupo('Agendados', pastas(resto.filter(x => x.etapa === 'agendado' && !saindoAgora(x)).map(x => cartao(x)))) + grupo('Falta publicar no TikTok', pastas(resto.filter(faltaNoTikTok).map(x => cartao(x)))) + grupo('Já saíram', pastas(resto.filter(x => ['aguardando-numeros', 'analise', 'concluido'].includes(x.etapa) && !faltaNoTikTok(x)).map(x => cartao(x)))) });
}

export function iniciarPosts() {
  const evento = async (id, ev) => { await guardarDigitado(id); return api.post(`/api/videos/${encodeURIComponent(id)}/evento`, ev); };
  const oPost = () => window.ESC.ultimoEstado?.videos.find(x => x.id === s.aberta);
  const s = criarSecao('postagem', { html: (s, e, foi) => (noCalendario() ? htmlDoCalendario(e) : html(s, e, foi)), tem: temPost, colunas: true,
    depois: el => { if (noCalendario()) { umaFila(el); return atualizarProgramar(); } const v = oPost(); pintarPublicar(el, v); pintarCarrossel(el, v); descansar(el, v); if (s.vendo(v?.id)) tirarAvisoDe(v.id); },
    // The caption on screen is the chosen one: the copy button of the other sections and a reload agree with it.
    aoTrocar(_, opcao) { const v = oPost(); if (v?.etapa === 'aprovacao-pacote' && parado(v)) evento(v.id, { tipo: 'escolheu-legenda', opcao: Number(opcao) }).catch(err => console.warn('legenda:', err.message)); },
    clique(d, b) {
      if (noCalendario()) return d.acao ? void agir(b) : cliqueNoCalendario(d);
      if (cliqueNoCarrossel(d, b)) return;
      const v = oPost(); if (d.acao === 'publicar' && levarAoQueFalta(s.el, v)) return;
      if (d.acao === 'mudar-data') return abrirMudarData(v);
      if (d.acao) return void agir(b);
      if (d.post === 'ir-pras-outras') return s.el.querySelector('[data-outras] textarea').focus();
      if (d.fecharMudanca) return void esquecer(d.fecharMudanca.includes('/') ? `legenda-${d.fecharMudanca}` : d.fecharMudanca.replace('slides-', 'pedido-'));
      const opcao = Number(d.opcao); if (!d.post || !v) return;
      if (d.post === 'modificar') {
        const chave = `${v.id}/${opcao}`, texto = rascunho('legenda-' + chave).trim();
        if (!texto) return avisar('Escreva o que mudar.');
        s.fazer(async () => { await evento(v.id, { tipo: 'revisar', opcao, texto }); s.modificando.delete(chave); esquecer('legenda-' + chave); s.naTela.set(v.id, String(opcao)); }, b);
      } else if (d.post === 'recusar') s.fazer(async () => { await evento(v.id, { tipo: 'recusou-legenda', opcao }); s.naTela.delete(v.id); avisar('A legenda foi pra Recusadas.', 'Desfazer', () => s.fazer(async () => { await evento(v.id, { tipo: 'recuperou-legenda', opcao }); s.naTela.set(v.id, String(opcao)); })); }, b);
      else if (d.post === 'recuperar') s.fazer(async () => { await evento(v.id, { tipo: 'recuperou-legenda', opcao }); s.naTela.set(v.id, String(opcao)); }, b);
    },
    enviar(form) {
      if (enviarNoCarrossel(form)) return;
      const v = oPost(), chave = 'outras-' + v?.id, texto = rascunho(chave).trim(); if (!v || form.dataset.outras === undefined) return;
      s.fazer(async () => { await evento(v.id, { tipo: 'revisar', texto: texto || 'Quero outras opções, diferentes destas.' }); esquecer(chave); s.naTela.delete(v.id); }, form.querySelector('button'));
    } });
  iniciarCalendario(s, { programar: abrirProgramar, mudarData: abrirMudarData }); iniciarProgramar();
  aoAbrirItem('postagem', ({ item, chave, sozinho }) => { if (item && !sozinho && noCalendario()) mudarModo('posts'); s.chegar(item, chave); });
  cuidarDosPlayers(s, ' Baixe pra assistir.');
  iniciarCarrossel(s);
  quandoCarregarContas(s.desenhar);
  let relidas = 0; const voltou = () => { if (document.visibilityState === 'visible' && Date.now() - relidas > 5000) { relidas = Date.now(); relerRedes(); } }; addEventListener('focus', voltou); document.addEventListener('visibilitychange', voltou);
  const mudou = e => { const campo = e.target.closest?.('.publicar input'), v = oPost(); if (campo && v) mudouPublicar(campo, s.el, v); };
  s.el.addEventListener('change', mudou); s.el.addEventListener('input', mudou);
  s.el.addEventListener('toggle', e => { const n = e.target.dataset?.guardado; if (n) abertos[e.target.open ? 'add' : 'delete'](n); }, true);
  return s;
}
