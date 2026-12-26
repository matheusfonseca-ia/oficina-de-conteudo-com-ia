// Smoke test of a post that goes out by Zernio, all the way: a video from the approval to the numbers in the Análise; scheduling, another day in the calendar and
// cancelling; one network that fails and is sent again alone; a carousel, with its pictures really drawn; a scheduled post held because its network was lost, until
// she connects it again; someone who had a post in Post for Me and signs in to Zernio, with each one going on by its own; and the Oficina killed while the post was being created (the real
// serve.mjs, in a process of its own). Signing in, and what each screen says, is in fumaca-conexoes. `--partes=a,b` runs only those; `--capturas=pasta` leaves the
// pictures there, in the two modes. Fake services, temp data folder, real Chrome/Edge: nothing is ever asked to the real ones.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { andar, dataDe, semanaDe } from '../lib/calendario.mjs';
import { diaLocal } from '../lib/dia.mjs';
import { CHAVE_PFM, iniciarPostForMeFalso } from '../tests/fixtures/postforme-falso.mjs';
import { criarZernioFalso } from '../tests/fixtures/zernio-falso.mjs';
import { abrir, abrirNaSala, capturas, dizerQueSim, estiloPronto, fecharASala, ferramentas, fichasDeTeste, pastaTemporaria, semRascunhos, videoDeTeste } from './comum.mjs';

const dados = pastaTemporaria('zernio'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4')), z = await criarZernioFalso(), pfm = await iniciarPostForMeFalso();
Object.assign(process.env, { OFC_TEST_MP4: MP4, OFC_ZERNIO_URL: z.base, OFC_ZERNIO_LOGIN_URL: z.login, OFC_POSTFORME_URL: pfm.base, OFC_RELOGIO_MS: '3600000' }); // the clock only turns when this test says so
const { app, page: p, ok, ate, esperar, url, terminar } = await abrir({ dados }), { por, postagem, store } = fichasDeTeste(app, dados, MP4, '{}'), { chamar, foco } = ferramentas({ nome: 'zernio', store, ok, ate, url }), captar = capturas(p, 'fumaca-zernio');
const S = '#sec-postagem', A = '#sec-analise', CAL = `${S} .calendario`, forte = `${S} .barra-do-post .forte`, C = id => `${CAL} .cartao-do-dia[data-id="${id}"]`, DIA = d => `${CAL} [data-dia="${d}"]`, HOJE = diaLocal(), PROX = semanaDe(andar(HOJE, 'semana', 1));
const as = (dia, h) => { const [a, m, d] = dia.split('-').map(Number); return new Date(a, m - 1, d, h); }, noCampo = d => new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const texto = s => p.locator(s).first().innerText().then(t => t.replace(/\s+/g, ' ').trim()), quantos = s => p.locator(s).count(), lerDeNovo = () => p.evaluate(() => window.ESC.lerEstado()), config = c => fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify(c));
const quieto = () => app.orquestrador.esperarOcioso(), volta = async () => { await quieto(); await app.relogio.volta(); await quieto(); await lerDeNovo(); }, ficha = id => store.carregar(id), espera = ms => new Promise(r => setTimeout(r, ms));
const criados = () => z.feitos('POST /posts').map(x => JSON.parse(x.corpo)), mudancas = () => z.feitos('PATCH /posts/:id').map(x => JSON.parse(x.corpo)), noPfm = (metodo, onde) => pfm.chamadas.filter(x => x.metodo === metodo && x.caminho.startsWith(onde)).length;
const fugas = [], contexto = p.context(); await contexto.route(/^https?:\/\/([^/]*\.)?(zernio\.com|postforme\.dev)\//, x => { fugas.push(x.request().url()); return x.abort(); });
const REDES = structuredClone(z.contas), entrar = async () => { const { endereco } = await chamar('api/zernio/entrar'); await fetch(z.oauth.autorizar(endereco)); await lerDeNovo(); };
const praAprovar = (tema, mais = {}) => por(tema, 'aprovacao-pacote', { postagem, ...mais }), marcar = nome => p.check(`${S} .publicar .rede:has-text("${nome}") input`);
const abrirPost = async id => { await lerDeNovo(); if (await quantos(CAL)) await p.click('#sala-modos [data-modo="posts"]'); await abrirNaSala(p, 'postagem', id); };
// What she does at the approval. `quando`: a date, or null for now.
async function aprovar(id, redes, quando = null) {
  await abrirPost(id); await p.waitForSelector(`${S} .publicar input[data-conta]`); for (const r of redes) await marcar(r);
  await p.click(`${S} [data-quando="${quando ? 'agendar' : 'agora'}"]`); if (quando) await p.fill(`${S} [data-campo="quando"]`, noCampo(quando)); await p.waitForTimeout(650); await p.click(forte); if (!quando) await dizerQueSim(p);
}
const agendar = async (id, redes, quando) => { await aprovar(id, redes, quando); await p.waitForSelector(`${S} .redes-agendadas:has-text("esperando sair")`); await quieto(); };
const noCalendario = async dia => { if (!await p.locator(S).isVisible()) await abrirNaSala(p, 'postagem'); if (!await quantos(CAL)) await p.click('#sala-modos [data-modo="calendario"]'); await p.click(`${CAL} [data-cal="hoje"]`); if (!await quantos(DIA(dia))) await p.click(`${CAL} [data-cal="depois"]`); await p.waitForSelector(DIA(dia)); };
// Time goes by for everybody: what is written on the ficha and what the services have get that much older.
const HORA = 3600e3, DIA_MS = 24 * HORA;
function passar(ms) {
  const antes = iso => (iso ? new Date(Date.parse(iso) - ms).toISOString() : iso);
  for (const f of store.listar()) { for (const h of f.historico) h.em -= ms; if (f.dataPlanejada) f.dataPlanejada = antes(f.dataPlanejada); if (f.publicacao) { f.publicacao.pedido.quando = antes(f.publicacao.pedido.quando); f.publicacao.publicadoEm = antes(f.publicacao.publicadoEm); if (f.publicacao.perdido) f.publicacao.perdido.em -= ms; } store.salvar(f); }
  for (const x of z.vivos()) if (x.status === 'scheduled') x.scheduledFor = antes(x.scheduledFor); for (const x of pfm.vivos()) if (x.scheduled_at) pfm.mudarPost(x.id, { scheduled_at: antes(x.scheduled_at) });
}
// The two readings, each one when its time comes. → the text of the last one on the screen
async function lerOsNumeros(id) { for (const ms of [49 * HORA, 6 * DIA_MS]) { passar(ms); await volta(); } await fecharASala(p); await abrirNaSala(p, 'analise', id); return texto(`${A} .lado-detalhe`); }
const partes = process.argv.find(a => a.startsWith('--partes='))?.slice(9).split(',');
async function passo(nome, fn) {
  if (partes && !partes.includes(nome)) return;
  try {
    await quieto(); for (const f of store.listar()) fs.rmSync(store.pasta(f.id), { recursive: true, force: true }); config({}); z.contas.splice(0, z.contas.length, ...structuredClone(REDES)); z.posts.length = z.pedidos.length = pfm.chamadas.length = 0; z.defeito = null; for (const x of pfm.vivos()) pfm.apagar(x.id);
    await semRascunhos(p); await p.goto(url); await p.waitForFunction(() => !!window.ESC?.ultimoEstado && window.ESC.parada()); await fn();
  } catch (e) { ok(false, `parou em "${nome}": ${String(e.message || e).split(/\r?\n/).slice(0, 4).join(' ')}`); await p.screenshot({ path: path.join(process.env.TMPDIR || '/tmp', `oficina-fumaca-zernio-erro-${nome}.png`) }).catch(() => {}); }
}

await passo('video', async () => {
  await entrar(); const id = praAprovar('Três erros no preço'); await aprovar(id, ['TikTok', 'YouTube', 'Instagram']); await p.waitForSelector(`${S} .redes-agendadas`); await quieto();
  const [c] = criados(); ok(criados().length === 1 && c.publishNow === true && !('scheduledFor' in c) && c.externalId === `${id}:1` && c.content === 'Legenda um\n\n#a' && c.mediaItems.map(m => m.type).join() === 'video' && c.platforms.map(x => x.platform).sort().join() === 'instagram,tiktok,youtube', `aprovou pra agora: um post só, pra sair na hora, com o vídeo, a legenda e as três redes (${JSON.stringify(c)})`);
  await volta(); await ate(p.waitForSelector(`${S} a[href="https://exemplo.com/acc_yt/post_1"]`), 'saiu, e o post mostra o link de cada rede'); ok(await quantos(`${S} a[href="https://exemplo.com/acc_ig/post_1"]`) === 1 && ficha(id).etapa === 'aguardando-numeros', 'e vai esperar os números'); ok(/No app do TikTok, falta você publicar/.test(await texto(`${S} .topo-da-pasta, ${S} [data-parte="topo"]`)), 'no TikTok, falta ela publicar no app');
  z.publicarRascunho('post_1', 'fora'); // she does it in the app, with the caption she copied: the video gets there as a post of the account, with an id of its own
  passar(47 * HORA); await volta(); ok(ficha(id).etapa === 'aguardando-numeros' && !z.feitos('GET /metrics/posts').length, 'antes de 48 horas, não pergunta nada'); passar(2 * HORA); await volta(); await fecharASala(p); await abrirNaSala(p, 'analise', id); let t = await texto(`${A} .lado-detalhe`); ok(/2\.200 visualizações 130 curtidas 11 comentários/.test(t) && /Nota ★/.test(t), `48 horas depois, a Análise soma os números das três redes e conta como foi (${t})`); ok(!/falta você publicar|Chegou no seu TikTok/.test(t), 'e já não pede pra publicar no TikTok'); await captar('1-numeros');
  const cerebro = path.join(dados, 'cerebro', 'o-que-funcionou.md'); ok(!fs.existsSync(cerebro), 'o aprendizado espera por ela'); await p.click(`${A} [data-aprendizado="aprovar"]`); await p.waitForSelector(`${A} .aprendizado.ok`); ok(fs.existsSync(cerebro), 'e, aprovado, vai pro Cérebro');
  passar(6 * DIA_MS); await volta(); t = await texto(`${A} .lado-detalhe`); ok(ficha(id).etapa === 'concluido' && ficha(id).analise.leituras.map(l => l.marco).join() === '48h,7d' && /7 dias/.test(t), 'com 7 dias vem o segundo relatório, e o vídeo termina'); ok(z.posts.length === 1 && !pfm.chamadas.length, 'um post só do começo ao fim, e nada pelo Post for Me');
});

await passo('outro-dia', async () => {
  await entrar(); const id = praAprovar('Cobrar sem medo'); await agendar(id, ['TikTok', 'YouTube'], as(PROX[2], 10)); const la = () => z.vivos().find(x => x.externalId === `${id}:1`), marcado = d => la()?.scheduledFor === d.toISOString() && ficha(id).publicacao.pedido.quando === d.toISOString();
  ok(marcado(as(PROX[2], 10)) && la().status === 'scheduled', 'agendado no dia e na hora que ela escolheu'); await noCalendario(PROX[2]); ok(await quantos(`${DIA(PROX[2])} [data-id="${id}"]`) === 1, 'e aparece nesse dia no calendário');
  const centro = async s => { await p.locator(s).first().scrollIntoViewIfNeeded(); const c = await p.locator(s).first().boundingBox(); return [c.x + c.width / 2, c.y + Math.min(c.height / 2, 24)]; }, de = await centro(`${C(id)} .abre`), pra = await centro(DIA(PROX[4]));
  await p.mouse.move(...de); await p.mouse.down(); await p.mouse.move(de[0] + 4, de[1] + 2); await p.mouse.move(...pra, { steps: 8 }); await p.mouse.up(); await ate(p.waitForSelector(`${DIA(PROX[4])} [data-id="${id}"]:not(.indo)`), 'arrastou pra outro dia: o cartão fica lá');
  ok(marcado(as(PROX[4], 10)) && JSON.stringify(mudancas()) === JSON.stringify([{ scheduledFor: as(PROX[4], 10).toISOString() }]), `e a data mudou no Zernio, sem mexer em mais nada (${JSON.stringify(mudancas())})`); await captar('2-outro-dia');
  await p.click('#aviso button:text-is("Desfazer")'); await ate(p.waitForSelector(`${DIA(PROX[2])} [data-id="${id}"]:not(.indo)`), 'Desfazer volta pro dia de antes'); ok(marcado(as(PROX[2], 10)), 'no Zernio também');
  await p.click(`${C(id)} .mudar`); await p.waitForSelector('#mudar-data.aberta'); await p.fill('#mudar-data-quando', noCampo(as(PROX[5], 15))); await p.keyboard.press('Enter'); await ate(p.waitForSelector(`${DIA(PROX[5])} [data-id="${id}"]:not(.indo)`), 'Mudar data também muda'); ok(marcado(as(PROX[5], 15)), 'com a hora nova');
  // Zernio says no: nothing changed anywhere.
  z.falhar('PATCH /posts/:id', { status: 503 }); await p.click(`${C(id)} .mudar`); await p.waitForSelector('#mudar-data.aberta'); await p.fill('#mudar-data-quando', noCampo(as(PROX[6], 15))); await p.keyboard.press('Enter'); await ate(p.waitForSelector('#mudar-data-erro:not(:empty)'), 'o Zernio não aceitou: a janela diz isso'); ok(/Zernio/.test(await texto('#mudar-data-erro')) && marcado(as(PROX[5], 15)), `e a data continua a de antes (${await texto('#mudar-data-erro')})`); await p.keyboard.press('Escape'); await volta(); ok(marcado(as(PROX[5], 15)), 'depois da volta do relógio também');
  await abrirPost(id); await p.waitForTimeout(650); await p.click(`${S} [data-acao="cancelar-agendamento"]`); await p.click('#conferir-sim'); await ate(p.waitForSelector(`${S} .publicar input[data-conta]`), 'cancelado, volta pra aprovação'); ok(!z.vivos().length && !ficha(id).publicacao && dataDe(ficha(id)).em === as(PROX[5], 15).toISOString(), 'não sobra nada no Zernio, e o dia continua marcado'); passar(30 * DIA_MS); await volta(); ok(!z.vivos().length && ficha(id).etapa === 'aprovacao-pacote', 'e, passado o dia, nada sai sozinho');
  // YouTube already has the video some minutes before.
  const perto = praAprovar('Vitrine que vende'); await agendar(perto, ['YouTube'], as(PROX[3], 9)); passar(as(PROX[3], 9) - Date.now() - 15 * 60_000); await lerDeNovo(); await abrirPost(perto); ok(await quantos(`${S} [data-acao="cancelar-agendamento"]`) === 0 && /O YouTube recebe o vídeo uns minutos antes/.test(await texto(`${S} .post`)), 'a 15 minutos da hora, no YouTube, não oferece cancelar e diz por quê'); await noCalendario(diaLocal(new Date(dataDe(ficha(perto)).em))); ok(await quantos(C(perto)) === 1 && await quantos(`${C(perto)} .mudar`) === 0, 'nem mudar a data');
});

await passo('parcial', async () => {
  await entrar(); z.falharEm('acc_yt', { message: 'Video too short' }); const id = praAprovar('Preço na placa'); await aprovar(id, ['YouTube', 'Instagram']); await p.waitForSelector(`${S} .redes-agendadas, ${S} .links-posts`); await volta(); await abrirPost(id);
  const contas = () => Object.fromEntries(Object.entries(ficha(id).publicacao.contas).map(([k, c]) => [k, c.status])), tentar = `${S} [data-acao="tentar-rede"]`; ok(contas().acc_ig === 'publicado' && contas().acc_yt === 'falhou', 'uma rede sai e a outra é recusada'); const t = await texto(`${S} .post`); ok(/YouTube · Teste · não deu certo A rede recusou: Video too short/.test(t) && /Instagram · @teste · no ar/.test(t) && await quantos(tentar) === 1 && await p.getAttribute(tentar, 'data-conta') === 'acc_yt', `a tela diz qual, o motivo, e só nela oferece Tentar de novo (${t})`); await captar('3-uma-rede-falhou');
  z.falharEm('acc_yt', undefined); p.once('dialog', d => { ok(/Vai publicar agora/.test(d.message()), 'antes, avisa que publica na hora'); d.accept(); }); await p.waitForTimeout(650); await p.click(tentar); await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i).publicacao.tentativas === 2, id); await volta();
  const [, segundo] = criados(); ok(criados().length === 2 && segundo.platforms.map(x => x.accountId).join() === 'acc_yt' && segundo.externalId === `${id}:2` && segundo.publishNow === true, `só a que falhou vai de novo (${JSON.stringify(segundo?.platforms)})`); ok(Object.values(contas()).join() === 'publicado,publicado' && z.vivos().flatMap(x => x.platforms).filter(l => l.accountId === 'acc_ig').length === 1, 'as duas no ar, e a primeira uma vez só');
  await ate(p.waitForSelector(`${S} a[href="https://exemplo.com/acc_yt/post_2"]`), 'com o link do segundo envio'); const n = await lerOsNumeros(id); ok(/1\.200 visualizações/.test(n), `e os números são das duas (${n})`);
});

await passo('carrossel', async () => {
  await entrar(); estiloPronto(app, 'Caderno'); const { id } = await chamar('api/carrosseis', { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'seguir' } }); await esperar(i => window.ESC.ultimoEstado.videos.find(v => v.id === i)?.etapa === 'aprovacao-pacote', id, 120_000); await abrirNaSala(p, 'postagem', id);
  await p.waitForSelector(`${S} .publicar input[data-conta]`); await esperar(async i => { const c = await (await fetch(`/api/carrosseis/${i}`)).json(); return !c.pendente && c.slides.every(s => s.digital) && !document.querySelector('#sec-postagem [data-acao="publicar"]').disabled; }, id, 120_000); ok(await p.isDisabled(`${S} .rede:has-text("YouTube") input`), 'o YouTube fica desligado, porque não recebe carrossel');
  await marcar('TikTok'); await marcar('Instagram'); await p.check(`${S} [data-quando="agendar"]`); await p.fill(`${S} [data-campo="quando"]`, noCampo(as(PROX[3], 12))); const slides = ficha(id).carrossel.slides, n = z.feitos('PUT /arquivo/:id').length; await p.waitForTimeout(650); await p.click(forte); if (await p.waitForSelector('#conferir.aberta', { timeout: 2000 }).then(() => true, () => false)) await p.click('#conferir-sim'); await p.waitForSelector(`${S} .redes-agendadas:has-text("esperando sair")`, { timeout: 60_000 }); await quieto();
  const [c] = criados(), tt = c.platforms.find(x => x.platform === 'tiktok'), subiram = z.feitos('PUT /arquivo/:id').slice(n), ordem = c.mediaItems.map(m => Number(m.url.split('_').at(-1))); ok(criados().length === 1 && c.mediaItems.length === slides && c.mediaItems.every(m => m.type === 'image') && ordem.every((x, i) => !i || x > ordem[i - 1]) && subiram.length === slides, `um post com os ${slides} slides, na ordem (${ordem})`);
  const { titulo, legenda } = ficha(id).postagem; ok(tt.platformOptions.draft === true && tt.customContent === titulo.slice(0, 90).trim() && tt.platformOptions.description === c.content && c.content.startsWith(legenda) && c.scheduledFor === as(PROX[3], 12).toISOString() && !('publishNow' in c), `no TikTok, como rascunho, com o título e a legenda cada um no seu campo (${JSON.stringify(tt)})`);
  passar(as(PROX[3], 12) - Date.now() + 60_000); await volta(); ok(ficha(id).etapa === 'aguardando-numeros' && z.posts[0].status === 'published', 'na hora marcada ele sai'); await lerDeNovo(); ok(/nas notificações do app, com a legenda\./.test(await texto(`${S} .entregue`)), 'no TikTok, com a legenda'); z.publicarRascunho('post_1', 'mesmo'); const t = await lerOsNumeros(id); ok(ficha(id).etapa === 'concluido' && /1\.800 visualizações/.test(t), `e a Análise lê os números das duas redes (${t})`); await captar('4-carrossel');
});

await passo('rede-parada', async () => {
  // Everything it has is held: its hour comes and goes, and it only leaves when she connects the network again.
  await entrar(); const id = praAprovar('Bolo de domingo'); await agendar(id, ['Instagram'], as(PROX[1], 11)); const ig = z.contas.find(c => c.id === 'acc_ig'), [perna] = z.posts[0].platforms, linha = `#lista [data-item="${id}"]`; ig.needsReconnection = true; perna.hold = { reason: 'account_inactive' };
  await volta(); await fecharASala(p); await ate(p.waitForSelector(`${linha}:has-text("Ligar a rede de novo")`), 'a rede caiu antes da hora: a coluna já chama'); await p.click(linha); ok(/Ligue de novo o Instagram no Zernio/.test(await texto(`${S} .redes-agendadas`)), 'e o post diz o que fazer'); await noCalendario(PROX[1]); ok(/Ligar a rede de novo/.test(await texto(C(id))), 'no calendário também');
  passar(as(PROX[1], 11) - Date.now() + 2 * HORA); await volta(); await abrirPost(id); ok(ficha(id).etapa === 'agendado' && z.posts.length === 1 && perna.status === 'pending' && /em até 7 dias depois da hora marcada, o post sai sozinho/.test(await texto(`${S} .post`)) && await quantos(`${S} [data-acao="ja-saiu"]`) === 0, 'passou a hora: ele espera, e a Oficina não manda outro nem pergunta se saiu'); await captar('5-rede-parada');
  ig.needsReconnection = false; delete perna.hold; await volta(); ok(ficha(id).etapa === 'aguardando-numeros' && z.posts.length === 1 && perna.status === 'published', 'ligou de novo: sai sozinho, o mesmo post'); await ate(p.waitForSelector(`${S} a[href="https://exemplo.com/acc_ig/post_1"]`), 'com o link'); ok(await quantos(linha) === 0, 'e a chamada some'); ok(/800 visualizações/.test(await lerOsNumeros(id)), 'os números vêm depois');
});

await passo('dois-servicos', async () => {
  // Scheduled in Post for Me, and then she signs in to Zernio: each post goes on by the service it left by.
  config({ postForMe: CHAVE_PFM }); await lerDeNovo(); const antigo = praAprovar('Do Post for Me'), novo = praAprovar('Do Zernio'), noAntigo = () => pfm.vivos().find(x => x.external_id === `${antigo}:1`); await agendar(antigo, ['YouTube'], as(PROX[2], 10)); ok(!!noAntigo() && !z.pedidos.length, 'o primeiro é agendado no Post for Me');
  { const f = ficha(antigo); delete f.publicacao.servico; store.salvar(f); } // as the 0.11.0 left it: it did not say by which service
  await entrar(); await agendar(novo, ['YouTube'], as(PROX[3], 10)); ok(criados().length === 1 && criados()[0].externalId === `${novo}:1` && pfm.vivos().length === 1, 'depois de entrar no Zernio, o novo sai por ele, e o antigo fica onde está');
  await noCalendario(PROX[2]); ok(await quantos(`${DIA(PROX[2])} [data-id="${antigo}"]`) === 1 && await quantos(`${DIA(PROX[3])} [data-id="${novo}"]`) === 1, 'os dois no calendário'); await captar('6-dois-servicos'); const puts = noPfm('PUT', '/v1/social-posts');
  await p.click(`${C(antigo)} .mudar`); await p.waitForSelector('#mudar-data.aberta'); ok(/a data muda no Post for Me também/.test(await texto('#mudar-data-explica')), 'mudar a data do antigo fala do Post for Me'); await p.fill('#mudar-data-quando', noCampo(as(PROX[4], 10))); await p.keyboard.press('Enter'); await ate(p.waitForSelector(`${DIA(PROX[4])} [data-id="${antigo}"]:not(.indo)`), 'e muda'); ok(Date.parse(noAntigo().scheduled_at) === +as(PROX[4], 10) && noPfm('PUT', '/v1/social-posts') === puts + 1 && !mudancas().length, 'lá, e só lá');
  await foco(p, `${C(antigo)} .mudar`).catch(() => {}); await p.click(`${C(novo)} .mudar`); await p.waitForSelector('#mudar-data.aberta'); await p.fill('#mudar-data-quando', noCampo(as(PROX[5], 10))); await p.keyboard.press('Enter'); await ate(p.waitForSelector(`${DIA(PROX[5])} [data-id="${novo}"]:not(.indo)`), 'o novo muda no Zernio'); ok(mudancas().length === 1 && noPfm('PUT', '/v1/social-posts') === puts + 1, 'e só nele');
  passar(as(PROX[5], 10) - Date.now() + 60_000); await volta(); ok([antigo, novo].every(i => ficha(i).etapa === 'aguardando-numeros') && z.posts.length === 1 && pfm.vivos().length === 1, `os dois saem, um de cada (${[antigo, novo].map(i => ficha(i).etapa)})`);
  const [a, b] = [await lerOsNumeros(antigo), await lerOsNumeros(novo)]; ok(/400 visualizações/.test(a) && /400 visualizações/.test(b) && [antigo, novo].every(i => ficha(i).etapa === 'concluido'), 'e a Análise lê os números dos dois'); ok(noPfm('GET', '/v1/social-account-feeds/') === 2 && z.feitos('GET /metrics/posts').length === 2, `cada um no seu serviço, uma vez por relatório (${noPfm('GET', '/v1/social-account-feeds/')} e ${z.feitos('GET /metrics/posts').length})`);
});

// The last one: the server of this test gives its place to the real one, on the same folder.
await passo('fechada', async () => {
  await entrar(); const agora = praAprovar('Cliente que some'), depois = praAprovar('Tabela de preços'); await app.fechar();
  const PORT = await new Promise(r => { const x = net.createServer().listen(0, '127.0.0.1', () => { const { port } = x.address(); x.close(() => r(String(port))); }); }), casa = `http://127.0.0.1:${PORT}/`; let filho, saiu;
  const subir = async () => { filho = spawn(process.execPath, ['serve.mjs'], { stdio: 'ignore', env: { ...process.env, OFC_DATA: dados, PORT, OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.resolve('tests/fixtures/claude-falso.mjs')]), OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina') } }); saiu = new Promise(r => filho.on('exit', r)); for (let i = 0; i < 200; i++) { try { await fetch(`${casa}api/estado`); return; } catch { await espera(50); } } throw new Error('a Oficina não abriu'); };
  const derrubar = async como => { filho.kill(como); await saiu; }, ateQue = async (f, oQue) => { for (let i = 0; i < 300; i++) { if (f()) return; await espera(50); } throw new Error(oQue); };
  // The service gets the request and is still creating the post: at that very moment the Oficina dies.
  const noMeio = async (id, quando) => { let pediu = false; z.defeito = x => (x.metodo === 'POST' && x.caminho.endsWith('/posts') ? (pediu = true, 'demora') : undefined); await aprovar(id, ['YouTube'], quando); await ateQue(() => pediu, 'a criação não saiu'); await derrubar('SIGKILL'); z.defeito = null; };
  try {
    await subir(); await p.goto(casa); await p.waitForFunction(() => !!window.ESC?.ultimoEstado && window.ESC.parada()); await noMeio(agora, null); await ate(p.waitForSelector('#fechado', { state: 'visible' }), 'derrubada no meio do envio, a página diz que a Oficina fechou'); ok(ficha(agora).etapa === 'publicando' && !z.posts.length, 'e o post ficou no meio');
    await subir(); await ateQue(() => ficha(agora).erro, 'ninguém continuou'); z.chegar(); await ate(p.waitForSelector(`${S} :text("Espere uns 3 minutos")`), 'aberta de novo, a página volta sozinha e pede pra esperar'); ok(z.posts.length === 1, 'sem mandar outro'); await captar('7-fechou-no-meio');
    await p.waitForTimeout(650); await p.click(`${S} [data-acao="tentar"]`); await ateQue(() => ficha(agora).etapa === 'agendado', 'Tentar de novo não achou o post'); ok(criados().length === 1 && z.posts.length === 1, 'Tentar de novo acha o que chegou lá, e não cria um segundo'); await derrubar('SIGTERM'); await subir(); await ate(p.waitForSelector(`${S} a[href="https://exemplo.com/acc_yt/post_1"]`), 'e, na próxima vez que abre, ele está no ar, com o link');
    // Scheduled, and this time the request was really lost: it also waits, and then one click sends it, for the same day.
    await noMeio(depois, as(PROX[3], 10)); await subir(); await ateQue(() => ficha(depois).erro, 'ninguém continuou'); const dele = () => z.vivos().filter(x => x.externalId?.startsWith(`${depois}:`)); ok(/Espere uns 3 minutos/.test(ficha(depois).erro.mensagem) && !dele().length, 'marcado pra outro dia, também espera antes de mandar outro'); await derrubar('SIGTERM'); passar(3 * 60_000); await subir(); await abrirPost(depois);
    await p.waitForTimeout(650); await p.click(`${S} [data-acao="tentar"]`); await ateQue(() => ficha(depois).etapa === 'agendado', 'não foi agendado'); ok(dele().length === 1 && dele()[0].status === 'scheduled' && Math.abs(Date.parse(dele()[0].scheduledFor) - as(PROX[3], 10)) < 5 * 60_000 && ficha(depois).publicacao.contas.acc_yt.postId === dele()[0].id, 'passados os 3 minutos, um clique agenda, um só, no dia que ela tinha escolhido');
  } finally { filho?.kill('SIGKILL'); }
});

ok(!fugas.length, `nada tentou abrir o Zernio nem o Post for Me de verdade (${fugas})`);
await z.fechar(); await pfm.fechar(); await terminar();
