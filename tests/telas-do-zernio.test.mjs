// What the student reads about Zernio: the card of Conexões in each of its states, the approval, a network that is held, the TikTok delivery, the login
// that is over. The clicks are in scripts/fumaca-conexoes.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAMADAS, chamadaDo, contarPorSala, itensEsperando, loginAcabou, redeParada } from '../lib/esperando.mjs';
import { comoEsta } from '../lib/calendario.mjs';
import { criarFicha } from '../lib/ficha.mjs';
import { oQueFica, postsNoZernio } from '../lib/sair-do-servico.mjs';
import { cartaoDoZernio } from '../src/conexoes.js';
import { linhasDoMes } from '../src/estrategia.js';
import { reparoDa } from '../src/janela.js';
import { agendado, aindaPorVir, avisoDaRede, envioPerdido, faltaNoTikTok, foraDoAlcance, linksDosPosts, motivoDaFalha, notaDoPost, porQueNaoSaiu, quandoFoi, quandoSai, redesDaPublicacao } from '../src/publicar.js';
import { telaDoCalendario } from '../src/calendario.js';

const H = 3600e3, daqui = ms => new Date(Date.now() + ms).toISOString();
const conta = (status, mais = {}) => ({ plataforma: 'facebook', usuario: 'Loja', status, postId: 'p1', idNaRede: null, link: null, erro: null, ...mais });
const publicacao = (contas, mais = {}) => ({ pedido: { contas: [], quando: daqui(48 * H) }, tentativas: 1, postIds: ['p1'], contas, pendentes: [], publicadoEm: null, erro: null, servico: 'zernio', ...mais });
const video = (etapa, mais = {}) => ({ ...criarFicha({ id: 'v1', porta: 'bruto', bruto: 'b.mp4', tema: 'Bolo' }), etapa, ...mais });
const POR = { nome: 'Outro Serviço', site: 'outro.exemplo' }; // what lib/servico-antigo.mjs leaves on the record of a send that was not by Zernio
const texto = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const PALAVRAS_DE_DENTRO = /\b(OAuth|token|API|login de dispositivo|endpoint|workspace|link de callback)\b/i;

// ---- Conexões ----
const cartao = mais => cartaoDoZernio({ ligado: false, acabou: false, conta: null, login: null, abriu: 'sim', redes: null, agendados: 0, outra: { agendados: 0, noAr: 0 }, saiuDe: null, ...mais });
const ESPERANDO = (mais = {}) => ({ id: 'l1', situacao: 'esperando', endereco: 'https://z', erro: null, naoEsta: null, ...mais }), RECUSADO = { id: 'l1', situacao: 'recusado', endereco: null, erro: 'Você não autorizou.', naoEsta: null };
const REDES = contas => ({ contas, redes: [] }), IG = { id: 'i', plataforma: 'instagram', usuario: '@ana' }, TT = { id: 't', plataforma: 'tiktok', usuario: '@ana' }, FB = { id: 'f', plataforma: 'facebook', usuario: 'Loja', precisaReligar: true };
test('Conexões, fora do Zernio: um botão, e o que é grátis', () => {
  const t = texto(cartao()); assert.match(t, /Entrar com o Zernio/); assert.match(t, /duas primeiras redes são grátis. A terceira pede cartão/);
});
test('Conexões, esperando o login: a página que não abriu tem o link e o campo de colar', () => {
  const h = cartao({ login: ESPERANDO({ endereco: 'https://zernio.com/oauth/authorize?a=1&b="2"' }) }); assert.match(texto(h), /Esperando você entrar no Zernio/); assert.match(h, /<details><summary>A página fechou ou não abriu\?/);
  assert.match(h, /href="https:\/\/zernio\.com\/oauth\/authorize\?a=1&amp;b=&quot;2&quot;" target="_blank" rel="noopener"/); assert.match(h, /<input type="text"/); assert.doesNotMatch(h, /data-rascunho/, 'o endereço da volta não fica guardado no navegador');
  assert.match(cartao({ login: ESPERANDO(), abriu: 'nao' }), /<details open>/, 'o navegador segurou a aba: o caminho já aparece aberto');
});
test('Conexões, de outro computador: o campo de colar já aparece, e diz que a última página não vai abrir', () => {
  const h = cartao({ login: ESPERANDO(), longe: true }), t = texto(h); assert.match(t, /Falta trazer o endereço pra cá No fim, a última página não vai abrir\. É assim mesmo: copie o endereço inteiro dela/); assert.equal(h.match(/<input/g).length, 1); assert.ok(h.indexOf('<input') < h.indexOf('<details'), 'fora do que está fechado'); assert.doesNotMatch(t, /muda sozinha/);
  assert.match(texto(cartao({ longe: true })), /a última página não vai abrir.*Entrar com o Zernio/, 'e já avisa antes de ela ir'); assert.doesNotMatch(texto(cartao()), /não vai abrir/);
});
test('o que fica quando ela sai do Zernio: quantos, que saem, e o que a Oficina deixa de fazer', () => {
  const de = (etapa, n) => postsNoZernio([...Array.from({ length: n }, () => video(etapa, { publicacao: publicacao({}) })), video('agendado', { publicacao: publicacao({}, { servico: undefined, por: POR }) })]);
  assert.match(oQueFica(de('agendado', 2)), /^2 posts agendados ainda vão sair pelo Zernio\. Se você sair, eles saem na hora marcada do mesmo jeito, mas a Oficina não consegue mais cancelar.*até você entrar de novo/);
  assert.match(oQueFica(de('agendado', 1)), /^Um post agendado ainda vai sair pelo Zernio\. Se você sair/); assert.match(oQueFica(de('aguardando-numeros', 1)), /números de 1 post.*entrar de novo nesta mesma conta/); assert.equal(oQueFica(de('concluido', 3)), '');
});
test('sair do Zernio: envio que falhou não vai sair, e o que ninguém sabe conta com as palavras dele', () => {
  const servico = 'zernio', com = (etapa, pub = {}, mais = {}) => video(etapa, { publicacao: publicacao({}, pub), ...mais }), erro = { sala: 'postagem', mensagem: 'x', em: 1 }, diz = (...l) => oQueFica(postsNoZernio(l));
  assert.equal(diz(com('publicando', { semResposta: false }, { erro })), '', 'recusado: não há post nenhum lá'); assert.match(diz(com('publicando')), /ainda vai sair/, 'sendo enviado agora');
  const PERDIDO = /^Um envio ficou sem resposta, e ainda não dá pra saber se ele vai sair\. Se você sair, a Oficina para de procurar por ele/;
  for (const f of [com('publicando', { semResposta: true }, { erro }), video('aprovacao-pacote', { envioAnterior: { semResposta: true, em: 1, servico } }), video('aprovacao-pacote', { tardios: [{ nome: 'v1:1', em: 1, contas: [], servico }] }), com('agendado', { pedido: { contas: [], quando: daqui(-3 * H) }, contas: { a: conta('esperando') } })]) { assert.match(diz(f), PERDIDO); assert.doesNotMatch(diz(f), /na hora marcada/); }
  assert.match(diz(com('agendado'), com('publicando', { semResposta: true }, { erro })), /Um post agendado ainda vai sair.*Um envio ficou sem resposta.*mesmo assim\?$/); assert.equal(diz(video('aprovacao-pacote', { envioAnterior: { semResposta: false } })), ''); assert.equal(diz(video('aprovacao-pacote', { envioAnterior: { semResposta: true, em: 1, por: POR } })), '', 'daquele a Oficina já não procurava');
});
test('Conexões, dentro do Zernio: a conta, as redes, a que precisa ser ligada de novo e a que falta', () => {
  let t = texto(cartao({ ligado: true, conta: 'Ana (Loja)', redes: REDES([IG, TT]) })); for (const re of [/Conectado/, /Ana \(Loja\)/, /Não é esta conta\?/, /Instagram · @ana/, /TikTok · @ana/, /duas redes são grátis. A terceira pede cartão/]) assert.match(t, re); assert.doesNotMatch(t, /Ligue o seu Instagram/);
  t = texto(cartao({ ligado: true, conta: 'Ana', redes: REDES([]) })); assert.match(t, /Falta ligar uma rede/); assert.doesNotMatch(t, /Conectado/, 'sem rede nenhuma, nada publica'); assert.match(t, /Ligue o seu Instagram no Zernio.*Connections.*Criador ou Empresa.*duas redes são grátis. A terceira pede cartão/);
  t = texto(cartao({ ligado: true, conta: 'Ana', redes: REDES([TT, FB]) })); assert.doesNotMatch(t, /Ligue o seu Instagram no Zernio/, 'quem tem outras redes pode não querer essa'); assert.match(t, /O Instagram precisa ser uma conta do tipo Criador ou Empresa/); assert.match(t, /Facebook · Loja Precisa ser ligada de novo/);
  assert.match(texto(cartao({ ligado: true, conta: 'Ana', redes: REDES([IG]), outra: { agendados: 2, noAr: 1 } })), /2 posts agendados estão em outra conta do Zernio.*1 post que já saiu está em outra conta do Zernio.*ler os números dele/);
  assert.match(cartao({ ligado: true, conta: '<b>x</b>', redes: { erro: 'Não <i>deu</i>' } }), /&lt;b&gt;x&lt;\/b&gt;[\s\S]*Não &lt;i&gt;deu/);
});
test('Conexões, com o login acabado: entrar de novo, na mesma conta', () => {
  const t = texto(cartao({ ligado: true, acabou: true, conta: 'Ana (Loja)', agendados: 2 })); assert.match(t, /Entre de novo no Zernio/); assert.match(t, /Ana \(Loja\)/); assert.match(t, /2 posts agendados estão nessa conta/); assert.doesNotMatch(t, /Conectado/); assert.match(texto(cartao({ ligado: true, acabou: true, conta: 'Bia', outra: { agendados: 2, noAr: 0 } })), /2 posts agendados estão em outra conta do Zernio/);
});
test('Conexões, o login foi recusado: o porquê e um botão pra começar outro, com ou sem uma conta em uso', () => {
  for (const c of [{}, { ligado: true, conta: 'Ana', redes: REDES([IG]) }, { ligado: true, acabou: true, conta: 'Ana' }]) { const h = cartao({ ...c, login: RECUSADO }); assert.match(texto(h), /Ainda não deu certo Você não autorizou\./); assert.equal(h.match(/data-con="entrar"/g).length, 1); assert.match(texto(h), /Tentar de novo/); assert.doesNotMatch(h, /<details|Esperando/); }
});
test('Conexões: quem está trocando de conta lê que precisa sair dela no site do Zernio, e que a de agora continua', () => { const t = texto(cartao({ ligado: true, conta: 'Bia', login: ESPERANDO({ naoEsta: 'Bia' }) })); assert.match(t, /entrar direto na conta Bia, saia dela por lá, em zernio\.com/); assert.match(t, /a Oficina continua na conta Bia/); assert.match(texto(cartao({ saiuDe: 'Ana' })), /Você saiu da conta Ana\. Se o Zernio entrar direto na conta Ana, saia dela por lá/); });
test('Conexões só diz Conectado depois que o Zernio respondeu', () => { assert.doesNotMatch(texto(cartao({ ligado: true, conta: 'Ana' })), /Conectado/); assert.match(texto(cartao({ ligado: true, conta: 'Ana' })), /Conferindo o login/); assert.doesNotMatch(texto(cartao({ ligado: true, conta: 'Ana', redes: { erro: 'x' } })), /Conectado/); });
test('Conexões, a aba foi fechada cedo demais: não culpa o navegador', () => { assert.doesNotMatch(texto(cartao({ login: ESPERANDO(), abriu: 'fechou' })), /navegador/); });
test('nada do que ela lê ali tem palavra de dentro nem travessão', () => {
  for (const c of [{}, { saiuDe: 'Ana' }, { login: ESPERANDO({ naoEsta: 'Bia' }) }, { login: ESPERANDO(), abriu: 'nao' }, { longe: true, login: ESPERANDO() }, { longe: true }, { login: ESPERANDO(), abriu: 'fechou' }, { login: RECUSADO }, { ligado: true, conta: 'Ana', login: RECUSADO, redes: REDES([IG]) }, { ligado: true, conta: 'Ana', redes: REDES([]) }, { ligado: true, conta: 'Ana', redes: REDES([FB]) }, { ligado: true, acabou: true, conta: 'Ana', agendados: 1 }]) { const t = texto(cartao(c)); assert.doesNotMatch(t, PALAVRAS_DE_DENTRO, t); assert.doesNotMatch(t, /[—–]/); }
});

// ---- the approval ----
test('o aviso de cada rede', () => {
  const de = (plataforma, carrossel = false) => avisoDaRede({ plataforma }, carrossel) ?? '';
  assert.match(de('x'), /o Zernio cobra cada post no X/i); assert.equal(de('linkedin'), '');
  assert.match(de('tiktok'), /notificações do app.*legenda não vai junto/); assert.match(de('tiktok', true), /como rascunho, com a legenda/, 'a do carrossel chega (conta de verdade, 26/12/2026)'); assert.doesNotMatch(de('tiktok', true), /não vai junto|copiar/);
  for (const p of ['x', 'tiktok', 'instagram']) for (const c of [true, false]) assert.doesNotMatch(de(p, c), PALAVRAS_DE_DENTRO);
});

// ---- where it went ----
test('o que se diz de cada envio: do Zernio, ou de quem ficou com o de antes', () => {
  assert.equal(quandoSai({ etapa: 'agendado', publicacao: publicacao({ a: conta('esperando') }, { cancelando: 1 }), historico: [] }), 'Cancelando no Zernio…');
  assert.equal(motivoDaFalha(null, { servico: 'zernio' }), 'O Zernio não conseguiu postar.'); assert.equal(motivoDaFalha(null), 'O Zernio não conseguiu postar.'); assert.equal(motivoDaFalha(null, { por: POR }), 'O Outro Serviço não conseguiu postar.');
  const erro = 'O Zernio não conseguiu postar: Invalid media'; assert.match(porQueNaoSaiu(video('aprovacao-pacote', { publicacao: publicacao({ a: conta('falhou', { erro: 'Invalid media' }) }, { erro }) })), /Não saiu.*Facebook · Loja\. A rede recusou: Invalid media/);
  const tela = v => telaDoCalendario({ videos: [v] }, { agora: Date.now() }), daSemana = mais => video('agendado', { publicacao: publicacao({ a: conta('esperando') }, { pedido: { contas: [], quando: daqui(5 * 60_000) }, ...mais }) });
  assert.match(tela(daSemana({ cancelando: 1 })), /Cancelando no Zernio…/); assert.match(tela(video('aprovacao-pacote', { envioAnterior: { semResposta: true, em: 1, servico: 'zernio' } })), /envio antigo no Zernio/); assert.match(tela(video('aprovacao-pacote', { envioAnterior: { semResposta: true, em: 1, por: POR } })), /envio antigo no Outro Serviço/);
});

// ---- a held network ----
const presa = (mais = {}, parada = 'account_inactive') => video('agendado', { publicacao: publicacao({ a: conta('esperando', { parada }) }, mais) });
test('rede parada: diz o que fazer, com o link, e não é uma falha', () => {
  const h = redesDaPublicacao(presa()); assert.match(texto(h), /Ligue de novo o Facebook no Zernio, senão este post não sai lá/); assert.match(h, /href="https:\/\/zernio\.com"/); assert.doesNotMatch(h, /Tentar de novo|não deu certo/);
  assert.match(texto(redesDaPublicacao(presa({}, 'account_parked'))), /Tire o Facebook da pausa no Zernio, senão este post não sai lá/);
});
test('rede parada: espera a pessoa na coluna, na sala e no calendário, também antes da hora', () => {
  const v = presa(); assert.ok(redeParada(v)); assert.equal(chamadaDo(v), CHAMADAS['rede-parada']); assert.equal(comoEsta(v).texto, CHAMADAS['rede-parada']); assert.equal(comoEsta(v).cor, 'espera'); assert.equal(redeParada(video('agendado', { publicacao: publicacao({ a: conta('esperando') }) })), false);
});
test('rede parada e a hora já passou: não é "sem confirmação", e só há o caminho que o servidor aceita', () => {
  const v = presa({ pedido: { contas: [], quando: daqui(-5 * H) } }), h = agendado(v); assert.doesNotMatch(texto(h), /Sem confirmação|não disse se/); assert.doesNotMatch(h, /data-acao="ja-saiu"/); assert.match(h, /data-acao="nao-saiu"/); assert.match(texto(h), /7 dias/);
});

// ---- TikTok ----
test('TikTok entregue pelo Zernio: onde está, que a legenda não foi, e o botão de copiar', () => {
  const t = { a: conta('publicado', { plataforma: 'tiktok', usuario: '@ana' }) }, v = video('aguardando-numeros', { publicacao: publicacao(t) });
  for (const h of [redesDaPublicacao(v), linksDosPosts(v)]) { assert.match(texto(h), /Chegou no seu TikTok, nas notificações do app. A legenda não vai junto/); assert.match(h, /data-acao="copiar"[^>]*>Copiar legenda</); }
  assert.doesNotMatch(linksDosPosts(v, { copiar: false }), /data-acao="copiar"/, 'em Prontos o botão já está ao lado da legenda');
  for (const h of [redesDaPublicacao(v), linksDosPosts(v), linksDosPosts(v, { copiar: false })]) assert.match(h, /data-acao="publiquei-no-tiktok" data-conta="a"/); assert.equal(quandoFoi({ ...v, publicacao: { ...v.publicacao, publicadoEm: daqui(0) } }), 'No app do TikTok, falta você publicar');
  const disse = { ...v, publicacao: publicacao({ a: conta('publicado', { plataforma: 'tiktok', usuario: '@ana', publicou: true }) }, { publicadoEm: '2026-12-20T12:00:00.000Z' }) }; assert.equal(texto(redesDaPublicacao(disse)), 'TikTok · @ana · no ar'); assert.match(quandoFoi(disse), /^Publicado em 20\/12\/2026 às \d\d:\d\d$/);
  { const velho = { ...v, publicacao: { ...v.publicacao, publicadoEm: daqui(-8 * 24 * H) } }; assert.match(quandoFoi(velho), /^Enviado pro TikTok em \d\d\/\d\d\/\d{4}$/); assert.deepEqual([faltaNoTikTok(velho), faltaNoTikTok({ ...v, publicacao: { ...v.publicacao, publicadoEm: daqui(-6 * 24 * H) } })], [false, true], 'quem atualiza não ganha uma lista de posts antigos'); assert.match(redesDaPublicacao(velho), /publiquei-no-tiktok/); assert.equal(comoEsta(velho).texto, 'Enviado pro TikTok'); }
  assert.match(quandoFoi({ ...disse, publicacao: { ...disse.publicacao, publicadoEm: daqui(-H), contas: { a: conta('publicado'), b: t.a } } }), /^Publicado em .* · No app do TikTok, falta você publicar$/);
  const c = { ...v, tipo: 'carrossel' }; assert.doesNotMatch(texto(redesDaPublicacao(c)), /não vai junto/); for (const h of [redesDaPublicacao(c), linksDosPosts(c), linksDosPosts(c, { copiar: false })]) { assert.match(texto(h), /Chegou no seu TikTok, nas notificações do app, com a legenda\. Abra lá, escolha a música e publique\./); assert.doesNotMatch(texto(h), /Copie|Confira se/, 'copiar não é um passo'); } assert.match(redesDaPublicacao(c), /data-acao="copiar"[^>]*>Copiar legenda</);
  const antigo = { ...v, publicacao: { ...v.publicacao, servico: undefined, por: POR } }; assert.equal(texto(redesDaPublicacao(antigo)), 'TikTok · @ana · chegou como rascunho: no app do TikTok, falta você publicar Já publiquei'); assert.doesNotMatch(linksDosPosts(antigo), /Copiar/);
});

test('agendado: muda a data ali mesmo, e sai sozinho', () => {
  const v = video('agendado', { publicacao: publicacao({ a: conta('esperando') }) }), h = agendado(v); assert.match(h, /data-acao="mudar-data">Mudar a data</); assert.match(texto(h), /Sai sozinho, na hora marcada, mesmo com a Oficina fechada\./); assert.doesNotMatch(texto(h), /Zernio/);
  assert.doesNotMatch(agendado(v, { fora: true }), /<button/, 'daqui não dá pra mexer nele');
  assert.doesNotMatch(agendado(video('agendado', { publicacao: publicacao({ a: conta('esperando') }, { pedido: { contas: [], quando: null } }) })), /mudar-data|na hora marcada/, 'publicar agora não tem data');
});

test('YouTube que já recebeu o vídeo: sem Cancelar, e com o porquê', () => {
  const v = video('agendado', { publicacao: publicacao({ a: conta('esperando', { plataforma: 'youtube' }) }, { pedido: { contas: [], quando: daqui(10 * 60_000) } }) }), h = agendado(v); assert.doesNotMatch(h, /cancelar-agendamento/); assert.match(texto(h), /O YouTube recebe o vídeo uns minutos antes/);
});

// ---- the login over ----
const estado = (mais = {}) => ({ videos: [], resumo: null, ideias: { novas: {}, erros: {}, ideiasComErro: {} }, estilos: {}, estilosDeCarrossel: {}, conexoes: { zernio: true }, avisos: { zernio: 'reconectar' }, ...mais });
test('login acabado: aparece na coluna, e não conta em sala nenhuma', () => {
  assert.ok(loginAcabou(estado())); assert.ok(!loginAcabou(estado({ conexoes: { zernio: false } })), 'saiu do Zernio: não há login nenhum pra renovar');
  const [i] = itensEsperando(estado()); assert.deepEqual([i.sala, i.chave, i.falta], ['chefe', 'login-do-zernio', 'Entre de novo no Zernio']); assert.equal(Object.values(contarPorSala([i])).reduce((a, b) => a + b), 0); assert.deepEqual(itensEsperando(estado({ avisos: {} })), []);
});
test('o topo da Postagem e o da Análise pedem pra entrar de novo, e só com o login acabado', () => {
  for (const sala of ['postagem', 'analise']) { const r = reparoDa(sala, estado()); assert.equal(r.titulo, 'Entre de novo no Zernio'); assert.match(r.botao, /data-acao="conectar"/); assert.equal(reparoDa(sala, estado({ avisos: {} })), null); assert.equal(reparoDa(sala, estado({ conexoes: { zernio: false } })), null); } assert.equal(reparoDa('pesquisa', estado()), null);
});

test('número que ainda não chegou diz isso, no lugar de um zero', () => {
  const campos = [['visualizacoes', 'visualizações'], ['curtidas', 'curtidas'], ['salvamentos', 'salvamentos']];
  assert.deepEqual(aindaPorVir({ tiktok: ['salvamentos'], instagram: ['visualizacoes', 'curtidas', 'salvamentos'] }, campos), ['Ainda não chegaram do TikTok: salvamentos.', 'Os números do Instagram ainda não chegaram.']); assert.deepEqual(aindaPorVir(undefined, campos), []);
});
test('a estratégia sabe que as redes estão ligadas', () => { assert.ok(linhasDoMes({ resumoDoMes: { mes: '2026-12', postados: 1 }, atual: null }, true).some(l => /depois que a Análise ler/.test(l))); });
test('ela saiu do Zernio com posts nele: cada um diz o que não dá pra fazer, e o caminho', () => {
  const v = etapa => video(etapa, { publicacao: publicacao({}) }), h = foraDoAlcance(v('agendado'), false); assert.match(texto(h), /foi pelo Zernio, que não está ligado aqui\. Pra cancelar, mudar a data ou ler os números, ligue ele de novo\. Ligar o Zernio/); assert.match(h, /data-acao="abrir-conexoes"/);
  assert.match(texto(foraDoAlcance(v('aguardando-numeros'), false)), /Pra ler os números dele/); assert.equal(foraDoAlcance(v('concluido'), false), ''); assert.equal(foraDoAlcance(v('agendado'), true), '', 'com o login acabado, quem diz é o topo da sala');
});
test('envio perdido: o do Zernio, a Oficina procura; o do serviço de antes, só ela pode olhar', () => {
  const com = x => video('agendado', { tardios: [{ nome: 'v1:1', em: 1, contas: [], arriscou: true, ...x }], publicacao: publicacao({ a: conta('esperando') }) }), velho = com({ por: POR }), seu = com({ servico: 'zernio' });
  for (const ligado of [true, false]) { const t = texto(envioPerdido(velho, ligado)); assert.match(t, /Pode haver um envio antigo no Outro Serviço ?\. A Oficina não consegue conferir: veja lá se ficou agendado/); assert.match(envioPerdido(velho, ligado), /https:\/\/outro\.exemplo/); }
  assert.equal(envioPerdido(seu, true), '', 'ligado, o relógio procura sozinho'); assert.match(texto(envioPerdido(seu, false)), /no Zernio ?\. Ele não está ligado aqui/); assert.match(texto(envioPerdido(video('aprovacao-pacote', { envioAnterior: { semResposta: true, em: 1, servico: 'zernio' } }), true)), /A Oficina está conferindo/);
});
test('o aviso do serviço de antes aparece no post como texto, e não como código', () => { assert.equal(notaDoPost(video('concluido')), ''); assert.equal(notaDoPost(video('concluido', { nota: 'a <b>' })), '<div class="aviso-sala">a &lt;b&gt;</div>'); });
test('post de outra conta: não oferece cancelar nem mudar a data, e o que diz combina com a hora', () => {
  const v = (quando, mais = {}) => video('agendado', { deOutraConta: true, publicacao: publicacao({ a: conta('esperando') }, { pedido: { contas: [], quando } }), ...mais }), z = true;
  assert.doesNotMatch(agendado(v(daqui(48 * H))), /cancelar-agendamento/); assert.match(texto(foraDoAlcance(v(daqui(48 * H)), z)), /sai na hora marcada/); assert.doesNotMatch(texto(foraDoAlcance(v(daqui(-5 * H)), z)), /sai na hora marcada/); assert.match(texto(foraDoAlcance(v(daqui(-5 * H)), z)), /não dá pra saber se ele saiu/);
  assert.match(texto(foraDoAlcance(v(daqui(-50 * H), { etapa: 'aguardando-numeros' }), z)), /só lê os números dele depois que você entrar naquela conta/); assert.doesNotMatch(telaDoCalendario({ videos: [v(daqui(60_000 * 10))] }, { agora: Date.now() }), /data-mudar-data/);
});
