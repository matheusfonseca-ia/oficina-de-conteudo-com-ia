// What the page says about the student's computer when the editing runs there: the card of Conexões, the recordings that are on it and a video that waits
// for it. Only text and HTML: the clicks are in src/computador.js. The Terminal of that computer (lib/ajudante.mjs) uses the same words for the same things.
import { DA_PASTA } from '../lib/comando-pra-abrir.mjs';
import { comoEstaOComputador, faltaNoComputador } from '../lib/esperando.mjs';
import { podeTirarGravacao, salaDaEtapa } from '../lib/ficha.mjs';
import { comeco, esc, plural } from './util.js';

// Written by hand, here and nowhere else in the page: where the recordings are, and the file that the program leaves there to be opened again. Nothing of this comes from the
// computer: she does on hers what the page says, and whoever got hold of its credential would be the one saying it.
export const ABRIR = '<b>Abrir a edicao</b>', PASTA = '<code>Oficina de Conteudo/Gravacoes</code>';
const botao = (faz, texto, classe = '', foco = faz) => `<button type="button"${classe && ` class="${classe}"`} data-pc="${faz}" data-foco="pc-${foco}">${texto}</button>`;
export const copiavel = (texto, rotulo, classe = '') => `<div class="copiavel${classe}"><code>${esc(texto)}</code><button type="button" data-copiar="${esc(texto)}" data-foco="copiar-${rotulo}" aria-label="Copiar ${rotulo}">Copiar</button></div>`;
export const irLigar = texto => `<button type="button" class="forte" data-no-computador="ligar" data-foco="pc-ir">${texto}</button>`;

// What is seldom read is folded. The ones that are open, for when it is drawn again.
export const abertas = new Set();
const dobra = (id, resumo, corpo) => `<details data-dobra="${id}"${abertas.has(id) ? ' open' : ''}><summary>${resumo}</summary>${corpo}</details>`;
export const NA_PASTA = `na pasta ${PASTA}, dentro da pasta do seu usuário (ou na pasta que você escolheu)`;
// Whether the editing runs on her computer: only then the state has it.
export const edicaoNoComputador = () => !!globalThis.ESC?.ultimoEstado?.computador;

export function haQuanto(quando, agora = Date.now()) {
  const min = Math.floor(Math.max(0, agora - quando) / 60_000), h = Math.floor(min / 60), dias = Math.floor(h / 24);
  return min < 1 ? 'há menos de 1 minuto' : h < 1 ? `há ${plural(min, 'minuto', 'minutos')}` : dias < 1 ? `há ${plural(h, 'hora', 'horas')}` : `há ${plural(dias, 'dia', 'dias')}`;
}
// Redrawn on its own: a minute that goes by does not touch what is around it.
const visto = c => (c.visto ? `<span data-parte="visto">Visto ${haQuanto(c.visto)}.</span> ` : '');
const comVirgula = n => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const tamanhoTexto = bytes => (bytes >= 1e9 ? `${comVirgula(bytes / 1e9)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : 'menos de 1 MB');
export function duracaoTexto(seg) { const s = Math.round(seg), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h ${m} min` : m ? `${m} min${s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`; }

// ---- what stops everything, and only she can put right ----
const ATUALIZAR = v => `O seu computador está com a versão ${esc(v.versao ?? 'antiga')}, e a Oficina com a ${esc(v.daqui)}. Nele, feche a janela da edição com Ctrl+C, rode o instalador da Oficina e abra de novo.`;
const ATUALIZAR_OFICINA = v => `O seu computador está com a versão ${esc(v.versao ?? 'mais nova')}, e a Oficina com a ${esc(v.daqui)}. Atualize a Oficina no servidor em que ela está instalada. No computador, a janela pode ficar aberta.`;
const SEM_ESPACO = 'O disco do servidor da Oficina está cheio, e o vídeo não tem onde chegar. Libere espaço lá, e o envio continua sozinho. O que ficou pronto está guardado no seu computador.';
// On top of the room of Edição, whatever is open there. → { titulo, texto, botao } | null. Off is said by the video that waits, and not here.
export function reparoDoComputador(e) {
  const falta = e && faltaNoComputador(e), ver = texto => `<button type="button" class="forte" data-acao="conectar" data-servico="computador" data-foco="reparo">${texto}</button>`;
  if (falta === 'ligar') return { titulo: 'Ligue o seu computador', texto: 'A edição dos vídeos roda no seu computador, e ele ainda não está ligado nesta Oficina.', botao: ver('Ligar o computador') };
  if (falta === 'atualizar') return { titulo: 'Atualize o seu computador', texto: 'Ele está com uma versão mais antiga que a da Oficina. Até você atualizar, nenhum vídeo é editado.', botao: ver('Ver como') };
  if (falta === 'oficina') return { titulo: 'Atualize a Oficina', texto: 'Ela está com uma versão mais antiga que a do seu computador. Até você atualizar, nenhum vídeo é editado.', botao: ver('Ver como') };
  return falta === 'espaco' ? { titulo: 'Falta espaço no servidor da Oficina', texto: SEM_ESPACO, botao: '' } : null;
}

// ---- a video that waits for it ----
const FALTA_FAZER = { 'bruto-recebido': 'olhar a gravação', editando: 'editar', 'aprovacao-video': 'montar a prévia', exportando: 'fazer o vídeo final' };
export const oQueFalta = v => `Falta ${v.etapa === 'editando' && v.revisao ? 'fazer o ajuste' : FALTA_FAZER[v.etapa] ?? 'editar'}`;
export const oQueFaltaFazer = v => (v.modoDesligado ? 'A edição no seu computador está desligada' : oQueFalta(v));
// Nothing is being done on it now, whatever its last news said.
export const paradoNoComputador = v => !!v.esperandoComputador || (!!v.naFila && !!v.brutoNoComputador);
// What to do for the videos to go on: { texto, botao }.
export function oQueFazer(e) {
  const c = e.computador, como = c && comoEstaOComputador(c);
  if (!c) return { texto: 'A gravação deste vídeo está nele. Quando a edição for ligada de novo nesta Oficina, o vídeo continua de onde parou. Pra não esperar, cancele este vídeo e mande a gravação em <b>Já gravei</b>.', botao: '' };
  if (como === 'ligar') return { texto: 'Ele ainda não está ligado nesta Oficina. Ligue ele, e a edição começa sozinha.', botao: irLigar('Ligar o computador') };
  if (como === 'atualizar') return { texto: 'Ele está com uma versão mais antiga que a da Oficina. Atualize ele, e a edição continua sozinha.', botao: irLigar('Ver como') };
  if (como === 'oficina') return { texto: 'A Oficina está com uma versão mais antiga que a do seu computador. Atualize a Oficina, e a edição continua sozinha.', botao: irLigar('Ver como') };
  return { texto: `Abra ele e deixe a edição ligada: na pasta das gravações, clique duas vezes em ${ABRIR}. ${visto(c)}`, botao: irLigar('Como abrir') };
}
export function esperandoOComputador(v, e) {
  const { texto, botao: b } = noOutro(v, e) ?? oQueFazer(e);
  return `<div class="ficha espera"><h3>${e.computador ? 'Esperando o seu computador' : 'A edição no seu computador está desligada'}</h3><div class="etapa explica">${texto}</div>${b ? `<div class="acoes">${b}</div>` : ''}</div>
    ${v.revisao ? `<div class="ficha"><dl class="pedido-guardado"><dt>O que você pediu</dt><dd>${esc(v.revisao)}</dd></dl></div>` : ''}<div class="etapa explica">Nada se perde, e não tem prazo: ${e.computador ? 'a edição continua sozinha quando ele voltar' : 'o vídeo pode esperar o tempo que for'}.</div>`;
}
// Another computer was linked in the place of the one that has the recording of this video. Known by the name: a computer has no other mark that stays.
export function noOutro(v, e) {
  const { em } = v.brutoNoComputador ?? {}, c = e.computador; if (!em || !c?.ligado || c.nome === em) return null;
  return { texto: `A gravação deste vídeo está no computador “${esc(em)}”, e agora está ligado o “${esc(c.nome)}”. Ligue o outro de novo ou, se a gravação está neste, cancele o vídeo e escolha ela na lista.`, botao: irLigar('Ver os computadores') };
}
// The edit runs there, and so does what went wrong: the same words may be about the login of the Oficina's own Claude. `onde`: the name of the computer that said it, which may not be the one linked now. '' for what went wrong here.
const LA = 'No computador em que a edição roda';
export const ondeDeuErro = v => (v.erro.onde ? `${LA}, “${v.erro.onde}”:` : '');
// Which recording it has, and the way out of the wrong one while nothing was edited.
export const qualGravacao = v => (v.brutoNoComputador && ['bruto-recebido', 'escolhas-edicao'].includes(v.etapa) ? `<div class="qual-gravacao"><span class="etapa">Gravação: <b>${esc(comeco(v.brutoNoComputador.nome))}</b></span>${podeTirarGravacao(v) && edicaoNoComputador() ? '<button class="link" data-acao="tirar-gravacao">Não é esta gravação</button>' : ''}</div>` : '');
// What she asks of this video now is kept, and only starts later: said before she asks. '' when it starts at once.
// `fim`: what comes after the reason.
export function vaiEsperar(v, e, fim = 'O que você pedir fica guardado e começa sozinho depois.') {
  if (!v.brutoNoComputador) return ''; const c = e.computador, como = c && comoEstaOComputador(c); if (como === 'pronto') return '';
  return `${!c ? 'A edição no seu computador está desligada nesta Oficina' : como === 'abrir' ? 'A edição está fechada no seu computador agora' : como === 'ligar' ? 'O seu computador não está ligado nesta Oficina' : como === 'atualizar' ? 'O seu computador precisa ser atualizado' : 'A Oficina precisa ser atualizada'}. ${fim}`;
}

// ---- the recordings ----
export const ondePor = c => `<h3>Onde pôr a gravação</h3><p>${c.nome ? `No computador ligado nesta Oficina (<b>${esc(c.nome)}</b>)` : 'No seu computador'}, ${NA_PASTA}. Pra abrir a pasta, aperte Enter na janela da edição, no Terminal. A gravação aparece aqui sozinha.</p>
  ${dobra('nao-apareceu', 'Pus na pasta e ela não apareceu', '<p>Espere o arquivo terminar de copiar: um vídeo grande leva alguns minutos. Confira se a janela da edição está aberta no computador e se o arquivo termina em .mp4, .mov, .mkv, .webm ou .m4v. A gravação que já virou vídeo sai desta lista.</p>')}
  ${dobra('no-celular', 'Gravei no celular', '<p>Passe o vídeo pro computador (por cabo, AirDrop ou Google Drive) e ponha na mesma pasta. Depois disso, dá pra escolher ele aqui de qualquer aparelho, até do celular.</p>')}`;
const naLista = (g, so, ocupado) => { const sobre = [g.duracao && duracaoTexto(g.duracao), tamanhoTexto(g.tamanho)].filter(Boolean).join(' · ');
  return `<li><span><b>${esc(comeco(g.nome))}</b><small>${esc(sobre)}</small></span><button type="button"${so ? ' class="forte"' : ''} data-usar="${esc(g.id)}" data-foco="usar-${esc(g.id)}" aria-label="Usar esta: ${esc(comeco(g.nome))}"${ocupado ? ' disabled' : ''}>${ocupado === g.id ? 'Usando…' : 'Usar esta'}</button></li>`; };
// `soltou`: the files she dropped on the page, that did not go anywhere: [{ name, size }]. `para`: the name of the video that waits for it. `ocupado`: the id of the one being used.
// `videos`: to know a recording that is in one already.
export function gravacoesHtml(c, { soltou = [], para = null, ocupado = null, videos = [] } = {}) {
  const como = comoEstaOComputador(c), n = c.gravacoes.length, mesma = g => g?.nome === soltou[0]?.name && g.tamanho === soltou[0].size, so = soltou.length === 1, ja = so && c.gravacoes.some(mesma), usada = so && !ja && videos.find(v => v.etapa !== 'cancelado' && mesma(v.brutoNoComputador));
  const nada = soltou.length ? `<div class="falta-rede" role="status"><b>${soltou.length === 1 ? `“${esc(comeco(soltou[0].name))}” não foi enviado` : `Os ${soltou.length} arquivos não foram enviados`}</b><p>A edição roda no seu computador, e a gravação fica nele. ${ja ? 'Esta já está na pasta: clique em <b>Usar esta</b>.' : usada ? `Esta já está no vídeo “${esc(comeco(usada.tema || usada.id))}”.` : `Ponha ${soltou.length === 1 ? 'o arquivo' : 'os arquivos'} na pasta de gravações e escolha aqui.`}</p></div>` : '';
  if (como === 'ligar') return `${nada}<div class="falta-rede"><b>Falta ligar o seu computador</b><p>A edição roda nele, e as gravações não saem de lá. Ligue ele nesta Oficina, e o que estiver na pasta de gravações aparece aqui.</p><div class="acoes">${irLigar('Ligar o computador')}</div></div>${caixaDeAntes(c)}`;
  const parado = como === 'pronto' ? '' : `<div class="falta-rede"><b>${como === 'abrir' ? 'A edição está fechada no seu computador' : como === 'atualizar' ? 'O seu computador precisa ser atualizado' : 'A Oficina precisa ser atualizada'}</b><p>${como === 'abrir' ? visto(c) : ''}${n ? 'Dá pra escolher mesmo assim: o vídeo começa sozinho depois. ' : ''}Gravação nova só aparece aqui com ${como === 'abrir' ? 'ela aberta' : 'as duas versões iguais'}.${como === 'abrir' ? ` Pra abrir, clique duas vezes em ${ABRIR}, na pasta das gravações.` : ''}</p><div class="acoes">${irLigar(como === 'abrir' ? 'Como abrir' : 'Ver como')}</div></div>`;
  const lista = n ? `<ul class="gravacoes" data-parte="lista">${c.gravacoes.map(g => naLista(g, n === 1, ocupado)).join('')}</ul>` : `<div class="sem-gravacao" data-parte="lista"><b>${como === 'pronto' ? 'Nenhuma gravação nova na pasta' : como === 'abrir' ? 'A lista aparece quando a edição abrir' : 'A lista aparece depois de atualizar'}</b></div>`;
  return `${para ? `<p class="pra-qual">Pro vídeo <b>“${esc(comeco(para))}”</b></p>` : ''}${nada}${parado}${lista}<div class="onde-por">${ondePor(c)}</div>${caixaDeAntes(c)}`;
}
// Recordings that were in the inbox of the server when the editing went to the computer: nobody takes them now.
const quais = l => `${l.slice(0, 3).map(x => `“${esc(comeco(x))}”`).join(', ')}${l.length > 3 ? ` e mais ${l.length - 3}` : ''}`;
const caixaDeAntes = ({ naCaixa: l }) => (l.length ? `<p class="aviso-sala">${l.length === 1 ? 'Uma gravação ficou' : `${l.length} gravações ficaram`} no servidor da Oficina, sem virar vídeo: ${quais(l)}. Pra usar, ponha ${l.length === 1 ? 'ela' : 'elas'} na pasta do seu computador.</p>` : '');

// ---- the card of Conexões ----
const noTerminal = () => `<li><b>Abra o Terminal na pasta da Oficina</b>, no computador que vai editar. A Oficina precisa estar instalada nele também.
  ${dobra('terminal', 'Como abrir o Terminal na pasta?', '<p>No Mac, clique na pasta da Oficina com o botão direito e escolha <b>Novo Terminal na Pasta</b> (em alguns, fica dentro de Serviços).</p><p>No Windows, abra a pasta, clique com o botão direito num espaço vazio e escolha <b>Abrir no Terminal</b>.</p>')}</li>
  <li>Cole este comando e aperte Enter:${copiavel(DA_PASTA, 'o comando')}</li>`;
// Opening it again: two clicks on what the program left there. The command is for who does not find it.
const praAbrir = () => `<ol class="passos-pra-ligar"><li>No computador, abra a pasta <b>Oficina de Conteudo</b> e, dentro dela, <b>Gravacoes</b> (ou a pasta que você escolheu).</li><li>Clique duas vezes em ${ABRIR} e deixe aberta a janela que aparecer.</li></ol>
  ${dobra('sem-arquivo', 'Esse arquivo não está lá', `<ol class="passos-pra-ligar">${noTerminal()}</ol>`)}`;
const comEspaco = codigo => `${codigo.slice(0, 4)} ${codigo.slice(4)}`;
// `codigo`: the one this page asked for: { codigo, valeu } (`valeu` false: it was used or is over), or null.
const passosPraLigar = (codigo, endereco) => `<ol class="passos-pra-ligar">${noTerminal()}
  <li>Ele pergunta o endereço da Oficina. Cole este e aperte Enter:${copiavel(endereco, 'o endereço')}</li>
  <li>Ele pede um código. ${codigo?.valeu ? `Digite este e aperte Enter:${copiavel(comEspaco(codigo.codigo), 'o código', ' codigo')}<p class="etapa">Ele vale 10 minutos e serve uma vez. Quando o computador entrar, esta tela muda sozinha.</p>${botao('codigo', 'Gerar outro código', 'link', 'outro-codigo')}`
    : `${codigo ? '<span class="aviso-rede">O código de antes não vale mais.</span>' : 'Gere ele quando chegar aqui:'}<div class="acoes">${botao('codigo', codigo ? 'Gerar outro código' : 'Gerar o código', 'forte')}</div>`}</li></ol>`;
export const dependemDele = videos => videos.filter(v => v.brutoNoComputador && salaDaEtapa(v.etapa) === 'edicao'); // still to be edited there
// The ones from before the editing went to the computer: their recording is on the server, and so is their edit.
const daqui = videos => videos.filter(v => !v.brutoNoComputador && !v.tipo && salaDaEtapa(v.etapa) === 'edicao');
// `trocando`: she asked for another computer. `versao`: the one of the Oficina.
// The known limit of this mode, said where it is turned on and for as long as it is on.
const RISCO = '<p class="etapa">Use só com um servidor que é seu e bem cuidado: quem invadir o servidor pode mandar na IA que edita no seu computador, e ela abre arquivos e roda programas nele.</p>';
export function cartaoDoComputador({ computador: c, videos, versao }, { codigo = null, trocando = false, endereco }) {
  const como = comoEstaOComputador(c), n = c.gravacoes.length, aqui = daqui(videos).length, esperam = videos.filter(v => v.esperandoComputador).length, nome = `<b>${esc(c.nome)}</b>`;
  const deAntes = aqui ? `<p class="etapa">${aqui === 1 ? '1 vídeo começou' : `${aqui} vídeos começaram`} antes, com a gravação no servidor, e ${aqui === 1 ? 'continua sendo editado' : 'continuam sendo editados'} lá.</p>` : '', antes = `${caixaDeAntes(c)}${deAntes}`, fim = `${antes}${RISCO}`;
  const espaco = c.semEspaco ? `<div class="falta-rede"><b>Falta espaço no servidor da Oficina</b><p>${SEM_ESPACO}</p></div>` : '';
  if (como === 'ligar') return `<p>A edição dos vídeos roda no seu computador, e as gravações não saem dele. Ligue ele uma vez. Fica mais fácil se você abrir esta página nele, pra copiar e colar.</p>${RISCO}${passosPraLigar(codigo, endereco)}${antes}`;
  if (trocando) return `<p>Agora está ligado o computador ${nome}. Quando o outro entrar, este sai sozinho.</p>${dependemDele(videos).length ? `<p class="aviso-sala">${plural(dependemDele(videos).length, 'vídeo que já começou precisa', 'vídeos que já começaram precisam')} da gravação que está em ${esc(c.nome)}. Termine antes de trocar.</p>` : ''}${RISCO}
    ${passosPraLigar(codigo, endereco)}${botao('deixar', 'Continuar com este computador', 'link')}`;
  const acoes = `<div class="acoes">${botao('trocar', 'Ligar outro computador')}${botao('desligar', 'Desligar da Oficina')}</div>`;
  if (como === 'atualizar' || como === 'oficina') return `<div class="quem-entrou"><span>${nome}</span></div><div class="falta-rede"><b>${como === 'oficina' ? 'Atualize a Oficina' : 'Atualize este computador'}</b><p>${(como === 'oficina' ? ATUALIZAR_OFICINA : ATUALIZAR)({ versao: c.versao, daqui: versao })}</p>${como === 'oficina' ? '' : praAbrir()}</div>${espaco}${fim}${acoes}`;
  if (como === 'abrir') return `<div class="aviso-rede">A edição está fechada</div><div class="quem-entrou"><span>${nome}</span>${visto(c)}</div><p>${esperam ? `${plural(esperam, 'vídeo espera', 'vídeos esperam')} por ele. ` : ''}Pra editar, abra ela no computador e deixe a janela aberta. Não precisa de código de novo.</p>${praAbrir()}${espaco}${fim}${acoes}`;
  return `<div class="ok">Ligado agora</div><div class="quem-entrou"><span>${nome}</span></div>${espaco}<p>Os vídeos são editados nele: deixe a janela da edição aberta, com o computador na tomada e a tampa aberta.</p>
    <p>As gravações ficam ${NA_PASTA}. ${n ? `${n === 1 ? 'Tem 1 pronta' : `Tem ${n} prontas`} pra usar.` : 'Nenhuma nova agora.'}</p>${fim}<div class="acoes">${botao('gravacoes', 'Ver as gravações')}${botao('trocar', 'Ligar outro computador')}${botao('desligar', 'Desligar da Oficina')}</div>`;
}
