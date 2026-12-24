import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gostosDoPlano, limparRegras, limparCores, estiloDoVideo, aplicarEstilo, atualizarVisuais, escolhasDaReferencia, formatoDe } from '../lib/estilos-de-edicao.mjs';
import { lerLink, baixarReferencia } from '../lib/baixar-referencia.mjs';
import { BancoDeEstilos } from '../lib/banco-de-estilos.mjs';
import { Estilista } from '../lib/estilista.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { ExecutionLimiter } from '../lib/execution.mjs';
import { criarFicha } from '../lib/ficha.mjs';

const tmp = n => fs.mkdtempSync(path.join(os.tmpdir(), `ofc-${n}-`));
const EXP = { resolucao: '1080p', nome: 'Full HD', largura: 1080, altura: 1920, fps: 60 };
const ESCOLHAS = { versao: 1, caminho: 'formato-pronto', video: 'bruto.mp4', audios: [], formato: { id: 'reels-de-negocio', nome: 'Reels de Negócio' }, estiloVisual: { id: 'pixelado', nome: 'Pixelado' },
  respostas: { musica: 'A do estilo', efeitos: 'Os do estilo', corDestaque: 'A do estilo', corMarca: null, aplicarAjustesFixos: true, cortes: null, broll: null },
  resumo: [['Vídeo', 'bruto.mp4'], ['Formato', 'Reels de Negócio'], ['Estilo visual', 'Pixelado'], ['Música', 'Com música (a do estilo)'], ['Exportação', 'x']], observacoes: 'corta a tosse', imagensEnviadas: ['imagens/a.png'], brollEnviados: [], exportacao: EXP, salvoEm: 'x' };
const CONTEXTO = { videos: [{ arquivo: 'IMG.MOV', orientacao: 'vertical' }], formatos: ['reels-de-negocio', 'reels-com-broll'], estilosVisuais: [{ id: 'pixelado', nome: 'Pixelado', resumo: '', origem: 'maquina' }, { id: 'neon', nome: 'Neon', resumo: '', origem: 'pessoa' }], preferencias: null };
function pastaDe(dir, { escolhas = ESCOLHAS, contexto = CONTEXTO, plano = '# Plano\n- **[gosto]** Legenda 10% maior\n- [deste vídeo] corta a tosse', cores = null } = {}) {
  fs.mkdirSync(path.join(dir, 'edit'), { recursive: true });
  const w = (n, v) => v && fs.writeFileSync(path.join(dir, 'edit', n), typeof v === 'string' ? v : JSON.stringify(v));
  w('escolhas.json', escolhas); w('painel-contexto.json', contexto); w('plano.md', plano); w('cores.json', cores);
  return dir;
}
const ler = (dir, n) => JSON.parse(fs.readFileSync(path.join(dir, 'edit', n), 'utf8'));

test('regras, cores e ajustes de gosto', () => {
  assert.deepEqual(gostosDoPlano('## Ajustes\n- **[gosto]** Legenda 10% maior\n2. [gosto]: sem zoom\n- **[deste vídeo]** corta\n- [gosto] sem zoom\nMúsica [Gosto] mais baixa\n'), ['Legenda 10% maior', 'sem zoom', 'Música [Gosto] mais baixa'.replace(' [Gosto]', '')]);
  assert.equal(limparRegras('- a\n\n  • b  c \n* d'), 'a\nb c\nd'); assert.equal(limparRegras(null), '');
  assert.deepEqual(limparCores({ destaque: '#ff0000', fundo: 'red', x: '#000000' }), { destaque: '#FF0000' }); assert.equal(limparCores({ fundo: '#000000' }), null); assert.equal(limparCores(null), null);
});

test('estiloDoVideo guarda as escolhas sem o que era só daquele vídeo', () => {
  const e = estiloDoVideo(pastaDe(tmp('ev'), { cores: { fundo: '#15161A', destaque: '#D9822B', texto: '#FFFFFF' } }));
  assert.equal(e.resumo, 'Reels de Negócio + Pixelado'); assert.equal(e.regras, 'Legenda 10% maior'); assert.equal(e.orientacao, 'vertical'); assert.equal(e.cores.destaque, '#D9822B'); assert.deepEqual(e.avisos, []);
  assert.equal(e.escolhas.observacoes, null); assert.deepEqual(e.escolhas.imagensEnviadas, []); assert.ok(!e.escolhas.resumo.some(([k]) => k === 'Vídeo')); assert.match(e.plano, /# Plano/);
});

test('estiloDoVideo: música e clipes da pasta viram os do estilo, com aviso', () => {
  const e = estiloDoVideo(pastaDe(tmp('ev'), { escolhas: { ...ESCOLHAS, formato: { id: 'reels-com-broll', nome: 'Reels com B-roll' }, audios: [{ arquivo: 't.mp3', uso: 'musica' }], respostas: { ...ESCOLHAS.respostas, broll: 'Usar os clipes da pasta broll/' }, resumo: [...ESCOLHAS.resumo, ['Arquivo t.mp3', 'música'], ['B-roll', 'pasta']] } }));
  assert.equal(e.escolhas.respostas.musica, 'A do estilo'); assert.equal(e.escolhas.respostas.broll, 'Buscar clipes na internet'); assert.equal(e.avisos.length, 2);
  assert.ok(!e.escolhas.resumo.some(([k]) => k.startsWith('Arquivo'))); assert.deepEqual(e.escolhas.resumo.at(-1), ['B-roll', 'Buscar clipes na internet']);
});

test('estiloDoVideo: "repetir o último" guarda o que as preferências diziam naquele dia', () => {
  const escolhas = { ...ESCOLHAS, caminho: 'repetir-ultimo', formato: undefined, estiloVisual: undefined, respostas: { musica: null }, resumo: [['Exportação', 'Full HD']] };
  const comFormato = estiloDoVideo(pastaDe(tmp('ev'), { escolhas, contexto: { ...CONTEXTO, preferencias: { formato: 'reels-de-negocio', estiloVisual: 'pixelado', corMarca: '#9A4DFF', resumo: [['Estilo visual', 'Pixelado']] } } }));
  assert.equal(comFormato.escolhas.caminho, 'formato-pronto'); assert.equal(comFormato.resumo, 'Reels de Negócio + Pixelado'); assert.equal(comFormato.escolhas.respostas.corMarca, '#9A4DFF');
  const doZero = estiloDoVideo(pastaDe(tmp('ev'), { escolhas, contexto: { ...CONTEXTO, preferencias: { formato: null, zero: { proporcao: 'vertical', nivel: 'completo', legendas: 'padrao', estilo: 'claro', musica: 'eletronica', efeitos: 'completos', verificar: 'sim' } } } }));
  assert.equal(doZero.escolhas.caminho, 'do-zero'); assert.equal(doZero.escolhas.respostas.nivel, 'Completo com motion'); assert.match(doZero.escolhas.respostas.musica, /Eletrônica/);
  assert.throws(() => estiloDoVideo(pastaDe(tmp('ev'), { escolhas })), /não guardou as escolhas/); assert.throws(() => estiloDoVideo(tmp('ev')), /não guardou as escolhas/);
});

test('aplicarEstilo escreve as escolhas com as regras como pedido e o plano do outro vídeo do lado', () => {
  const estilo = { id: 'estilo-a', nome: 'Meu estilo', ...estiloDoVideo(pastaDe(tmp('ev'))) }, alvo = pastaDe(tmp('alvo'), { escolhas: null, plano: null });
  const r = aplicarEstilo(alvo, 'bruto.mp4', estilo, { plano: '# Plano velho' }); assert.equal(r.ok, true);
  const e = ler(alvo, 'escolhas.json');
  assert.equal(e.video, 'IMG.MOV'); assert.equal(e.formato.id, 'reels-de-negocio'); assert.match(e.observacoes, /"Meu estilo"[\s\S]*- Legenda 10% maior[\s\S]*plano-do-estilo\.md/); assert.deepEqual(e.estiloSalvo, { id: 'estilo-a', nome: 'Meu estilo', regras: 'Legenda 10% maior' });
  assert.equal(fs.readFileSync(path.join(alvo, 'edit', 'plano-do-estilo.md'), 'utf8'), '# Plano velho');
  // Sem plano: o do estilo anterior não pode ficar.
  aplicarEstilo(alvo, 'bruto.mp4', { ...estilo, regras: '' }); assert.equal(fs.existsSync(path.join(alvo, 'edit', 'plano-do-estilo.md')), false); assert.ok(!ler(alvo, 'escolhas.json').observacoes.includes('plano-do-estilo'));
  // Salvar de novo a partir do vídeo que usou o estilo mantém as regras dele.
  assert.equal(estiloDoVideo(pastaDe(tmp('ev'), { escolhas: e, plano: '- [gosto] sem zoom' })).regras, 'Legenda 10% maior\nsem zoom');
});

test('aplicarEstilo recusa outra orientação e formato que não está instalado, sem escrever nada', () => {
  const estilo = { id: 'e', nome: 'X', ...estiloDoVideo(pastaDe(tmp('ev'))) };
  const deitado = pastaDe(tmp('alvo'), { escolhas: null, contexto: { ...CONTEXTO, videos: [{ arquivo: 'a.mp4', orientacao: 'horizontal' }] } });
  assert.match(aplicarEstilo(deitado, 'b', estilo).motivo, /Esse vídeo é horizontal e o formato do estilo "X" é vertical/); assert.equal(fs.existsSync(path.join(deitado, 'edit', 'escolhas.json')), false);
  assert.match(aplicarEstilo(pastaDe(tmp('alvo'), { contexto: { ...CONTEXTO, formatos: ['x'] } }), 'b', estilo).motivo, /não está instalado/);
});

test('atualizarVisuais: entra o que foi salvo depois e sai o que foi excluído', () => {
  const dir = pastaDe(tmp('ctx')), v = { id: 'estilo-a', nome: 'A', resumo: 'r', cores: { destaque: '#FF0000' } };
  assert.equal(atualizarVisuais(dir, [v], () => false), true);
  assert.deepEqual(ler(dir, 'painel-contexto.json').estilosVisuais.map(e => [e.id, e.origem]), [['pixelado', 'maquina'], ['estilo-a', 'pessoa']]);
  assert.equal(atualizarVisuais(dir, [v], () => false), false, 'igual: não regrava');
});

test('atualizarVisuais: o painel aberto pela Oficina não oferece "Repetir", mesmo com o contexto sem visuais', () => {
  const dir = pastaDe(tmp('ctx')), antes = ler(dir, 'painel-contexto.json'); assert.equal(antes.semRepetir, undefined);
  assert.equal(atualizarVisuais(dir, [], () => true), true); assert.deepEqual(ler(dir, 'painel-contexto.json'), { ...antes, semRepetir: true }, 'o resto do contexto fica igual');
  assert.equal(atualizarVisuais(dir, [], () => true), false, 'já está dito: não regrava');
  const vazio = pastaDe(tmp('ctx'), { contexto: {} }); assert.equal(atualizarVisuais(vazio, [], () => true), true); assert.deepEqual(ler(vazio, 'painel-contexto.json'), { semRepetir: true });
  for (const contexto of [null, [], 'x']) { const d = pastaDe(tmp('ctx'), { contexto }); assert.equal(atualizarVisuais(d, [], () => true), false); }
});

test('escolhasDaReferencia: a exportação segue a orientação do formato', () => {
  const e = escolhasDaReferencia({ formato: formatoDe('youtube-educativo'), visual: { id: 'a', nome: 'A' } }, EXP); assert.deepEqual([e.exportacao.largura, e.exportacao.altura], [1920, 1080]);
  assert.deepEqual([escolhasDaReferencia({ formato: formatoDe('reels-com-broll'), visual: { id: 'a', nome: 'A' } }).exportacao.altura, escolhasDaReferencia({ formato: formatoDe('reels-com-broll'), visual: {} }).respostas.broll], [1920, 'Buscar clipes na internet']);
});

test('lerLink: aceita o link de um vídeo e explica o que está errado', () => {
  for (const l of ['https://www.instagram.com/reel/ABC/?igsh=1', 'https://www.instagram.com/fulano/reel/ABC/', 'www.tiktok.com/@fulano/video/123', 'https://vm.tiktok.com/ZM1/', 'https://youtu.be/abc', 'https://www.youtube.com/shorts/abc', 'https://www.youtube.com/watch?v=abc']) assert.ok(lerLink(l).startsWith('https://'), l);
  for (const l of ['https://instagram.com/fulano', 'https://www.instagram.com/fulano/reels/', 'https://www.tiktok.com/@fulano', 'https://www.youtube.com/@canal/shorts', 'https://youtube.com/channel/UC1']) assert.throws(() => lerLink(l), /link de um perfil/, l);
  for (const l of ['', '  ']) assert.throws(() => lerLink(l), /Cole o link/);
  for (const l of ['javascript:alert(1)', 'file:///etc/passwd', 'oi', '--exec=rm', 'ftp://a.com/b', 'https://a.com/b c']) assert.throws(() => lerLink(l), /não parece certo/, l);
  assert.throws(() => lerLink('https://www.instagram.com/'), /página inicial/);
});

const YT = path.resolve('tests/fixtures/ytdlp-falso.mjs');
test('baixarReferencia: cada recusa vira uma frase que diz o que fazer', async t => {
  t.after(() => { delete process.env.OFC_TEST_YTDLP; });
  const config = { ytdlp: { command: process.execPath, prefixArgs: [YT] } }, baixar = c => baixarReferencia({ link: 'https://youtu.be/abc', pasta: tmp('yt'), config: c || config });
  assert.match(await baixar(), /referencia\.mp4$/);
  for (const [modo, frase] of [['login', /sem login/], ['longo', /mais de 15 minutos/], ['erro', /Não consegui baixar/], ['sem-internet', /Não consegui baixar/]]) { process.env.OFC_TEST_YTDLP = modo; await assert.rejects(baixar(), frase); }
  process.env.OFC_TEST_YTDLP = 'dns'; assert.match(await baixar(), /referencia\.mp4$/); // second try, with the system finding the address
  await assert.rejects(baixar({ ytdlp: { command: 'yt-dlp-que-nao-existe', prefixArgs: [] } }), /falta instalar o yt-dlp/);
});

// ---- the worker ----
const MD = '# Nome do motor\n\nResumo: r\n\n## Papéis\n\n| Papel | Valor |\n' + '| Fundo | #000000 |\n'.repeat(12);
function montar({ json = { nome: 'Cortes secos', resumo: 'Rápido', formato: 'reels-com-broll', cores: { destaque: '#F7C948' }, regras: ['a', 'b'] }, md = MD, edicao, vertical = true, formatos = ['reels-de-negocio', 'reels-com-broll', 'cortes-de-video-longo'] } = {}) {
  const dados = tmp('estilista'), skillsDir = path.join(dados, 'skills'), maquinaDir = path.join(dados, 'maquina'), vistos = [];
  for (const f of formatos) { fs.mkdirSync(path.join(skillsDir, f), { recursive: true }); for (const n of ['SKILL.md', 'formato.md']) fs.writeFileSync(path.join(skillsDir, f, n), 'x'); }
  const store = new FichasStore(dados); store.garantirPastas();
  const banco = new BancoDeEstilos(dados), config = { dados, skillsDir, maquinaDir };
  const runners = { baixar: async ({ pasta }) => fs.writeFileSync(path.join(pasta, 'referencia.mp4'), 'v'), conferir: async () => ({ vertical, duracao: 20 }), miniatura: async (_, d) => fs.writeFileSync(d, 'jpg'),
    edicao: edicao || (async a => { vistos.push({ ...a, pedido: JSON.parse(fs.readFileSync(path.join(a.pastaVideo, 'edit', 'pedido-de-estilo.json'), 'utf8')) }); if (md) fs.writeFileSync(path.join(a.pastaVideo, 'edit', 'estilo.md'), md); if (json) fs.writeFileSync(path.join(a.pastaVideo, 'edit', 'estilo.json'), JSON.stringify(json)); }) };
  const novo = () => new Estilista({ banco: new BancoDeEstilos(dados), store, config, limite: new ExecutionLimiter(1), runners });
  return { dados, store, banco, config, vistos, maquinaDir, runners, novo, e: new Estilista({ banco, store, config, limite: new ExecutionLimiter(1), runners }) };
}
const video = (m, id, etapa, opcoes) => { const pasta = m.store.pasta(id); fs.mkdirSync(pasta, { recursive: true }); pastaDe(pasta, opcoes); return m.store.salvar({ ...criarFicha({ id, porta: 'bruto', tema: id, bruto: 'bruto.mp4' }), etapa }); };

test('referência por link: vira um estilo com o visual na pasta da Máquina, e o vídeo da pessoa não fica guardado', async () => {
  const m = montar(); m.e.aprenderDoLink({ link: 'https://youtu.be/abc', nome: '' }); m.e.aprenderDoLink({ link: 'https://youtu.be/abc' }); // clique duplo
  await m.e.esperarOcioso();
  const { estilos, pedidos } = m.banco.ler(); assert.equal(pedidos.length, 0); assert.equal(estilos.length, 1);
  const s = estilos[0]; assert.deepEqual([s.nome, s.origem, s.link, s.formato.id, s.regras, s.cores], ['Cortes secos', 'referencia', 'https://youtu.be/abc', 'reels-com-broll', 'a\nb', { destaque: '#F7C948' }]);
  assert.equal(m.vistos[0].comando, 'CRIAR_ESTILO'); assert.deepEqual(m.vistos[0].pedido.formatos.map(f => f.id).sort(), ['reels-com-broll', 'reels-de-negocio']); assert.equal(m.vistos[0].pedido.orientacao, 'vertical');
  const arq = path.join(m.maquinaDir, 'estilos-visuais', `${s.id}.md`); assert.match(fs.readFileSync(arq, 'utf8'), /^# Cortes secos\n/);
  assert.deepEqual(fs.readdirSync(path.join(m.dados, 'estilos', 'estudando')), []); assert.equal(m.e.estado().estilos[0].imagem > 0, true); assert.ok(Array.isArray(m.e.estado().estilos[0].escolhas));
  // Usar, renomear e excluir.
  const f = video(m, 'v1', 'escolhas-edicao', { escolhas: null, plano: null }); m.e.usar(s.id, f);
  assert.deepEqual(ler(m.store.pasta('v1'), 'escolhas.json').estiloVisual, { id: s.id, nome: 'Cortes secos' });
  assert.equal(m.e.modificar(s.id, { nome: 'Outro nome', regras: 'c' }).regras, 'c'); assert.match(fs.readFileSync(arq, 'utf8'), /^# Outro nome\n/); assert.equal(m.banco.estilo(s.id).escolhas.estiloVisual.nome, 'Outro nome');
  m.store.salvar({ ...f, etapa: 'editando', estiloUsado: { id: s.id, nome: 'x' } }); assert.throws(() => m.e.excluir(s.id), /está sendo editado com esse estilo/);
  m.store.salvar({ ...f, etapa: 'concluido', estiloUsado: { id: s.id, nome: 'x' } }); m.e.excluir(s.id); assert.equal(fs.existsSync(arq), false); assert.equal(m.banco.estilos().length, 0);
});

test('excluir o estilo de um link não estraga o estilo guardado de um vídeo que usa o visual dele', async () => {
  const m = montar(); m.e.aprenderDoLink({ link: 'https://youtu.be/abc' }); await m.e.esperarOcioso();
  const ref = m.banco.estilos()[0], arq = path.join(m.maquinaDir, 'estilos-visuais', `${ref.id}.md`), do_ = async id => { video(m, id, 'escolhas-edicao', { escolhas: null, plano: null }); m.e.usar(ref.id, m.store.carregar(id)); m.store.salvar({ ...m.store.carregar(id), etapa: 'concluido' }); return m.e.salvarDoVideo(id, id); };
  const a = await do_('v1'), b = await do_('v2');
  const v1 = m.store.carregar('v1'); m.store.salvar({ ...v1, etapa: 'editando', estiloUsado: null }); assert.throws(() => m.e.excluir(ref.id), /está sendo editado com esse estilo/); m.store.salvar(v1); // chosen on the panel
  m.e.excluir(ref.id); assert.equal(fs.existsSync(arq), true);
  video(m, 'v3', 'escolhas-edicao', { escolhas: null, plano: null }); m.e.usar(a.id, m.store.carregar('v3')); assert.equal(ler(m.store.pasta('v3'), 'escolhas.json').estiloVisual.id, ref.id);
  m.e.excluir(a.id); assert.equal(fs.existsSync(arq), true); // the other one still uses it
  m.e.excluir(b.id); assert.equal(fs.existsSync(arq), false); assert.equal(m.banco.estilos().length, 0);
  // Everything deleted: the look counts as deleted (the gallery says so: tests/galeria.test.mjs), and saving the style of a video made with it brings it back.
  assert.equal(m.e.visualExcluido(ref.id), true);
  const c = await m.e.salvarDoVideo('v1', 'de volta'); assert.equal(fs.existsSync(arq), true); assert.equal(m.e.visualExcluido(ref.id), false); m.e.usar(c.id, m.store.carregar('v3'));
  m.e.excluir(c.id); assert.equal(fs.existsSync(arq), false);
  m.e.aprenderDoLink({ link: 'https://youtu.be/outro' }); await m.e.esperarOcioso(); assert.notEqual(m.banco.estilos()[0].id, ref.id); // a new look never takes the place of a deleted one
});

test('referência: resposta ruim ou download recusado viram erro no pedido, e "Tentar de novo" não baixa outra vez', async () => {
  const m = montar({ json: null }); let downloads = 0; const baixar = m.runners.baixar; m.e.runners.baixar = async a => { downloads++; return baixar(a); };
  const p = m.e.aprenderDoLink({ link: 'https://youtu.be/abc' }); await m.e.esperarOcioso();
  assert.match(m.banco.pedido(p.id).erro, /sem escrever o estilo/); assert.equal(m.e.resumo().comErro, 1);
  m.e.tentar(p.id); await m.e.esperarOcioso(); assert.equal(downloads, 1);
  await m.e.dispensar(p.id); assert.equal(m.banco.ler().pedidos.length, 0); assert.throws(() => m.e.tentar(p.id), /não está mais aqui/);
  assert.throws(() => m.e.aprenderDoLink({ link: 'https://instagram.com/x' }), e => e.status === 400 && /perfil/.test(e.message));
  const semFormato = montar({ formatos: [] }); const q = semFormato.e.aprenderDoLink({ link: 'https://youtu.be/abc' }); await semFormato.e.esperarOcioso(); assert.match(semFormato.banco.pedido(q.id).erro, /Nenhum formato/);
});

test('referência: formato que não existe cai no primeiro da mesma orientação', async () => {
  const m = montar({ json: { nome: 'N', formato: '../../x', regras: 'texto solto', cores: { destaque: 'javascript:' } }, vertical: false, formatos: ['reels-de-negocio', 'youtube-educativo'] });
  m.e.aprenderDoLink({ link: 'https://youtu.be/abc' }); await m.e.esperarOcioso();
  const s = m.banco.estilos()[0]; assert.equal(s.formato.id, 'youtube-educativo'); assert.equal(s.orientacao, 'horizontal'); assert.equal(s.regras, ''); assert.equal(s.cores, null);
});

test('fechar a Oficina no meio não perde o pedido; dispensar no meio para o trabalho e apaga a pasta', async () => {
  let comecou; const inicio = new Promise(r => { comecou = r; });
  const m = montar({ edicao: ({ signal }) => new Promise((_, falha) => { comecou(); signal.addEventListener('abort', () => falha(signal.reason), { once: true }); }) });
  const p = m.e.aprenderDoLink({ link: 'https://youtu.be/abc' }); await inicio; assert.equal(m.e.estado().pedidos[0].passo, 'Estudando a edição');
  await m.e.pararTudo(); assert.equal(m.banco.pedido(p.id).estado, 'fila');
  const outra = m.novo(); outra.runners.edicao = m.runners.edicao; outra.retomar(); await new Promise(r => setTimeout(r, 30));
  await outra.dispensar(p.id); assert.equal(outra.banco.ler().pedidos.length, 0); assert.equal(fs.existsSync(outra.banco.pastaDoPedido(p.id)), false);
});

test('salvar o estilo de um vídeo: uma vez cria, de novo atualiza, sem perder o nome e as regras do dono', async () => {
  const m = montar(); video(m, 'v1', 'concluido'); fs.writeFileSync(path.join(m.store.pasta('v1'), 'edit', 'final.mp4'), 'x');
  const a = await m.e.salvarDoVideo('v1', ''); assert.equal(a.nome, 'Reels de Negócio + Pixelado'); assert.equal(m.e.estado().estilos[0].imagem > 0, true);
  m.e.modificar(a.id, { nome: 'Meu jeito', regras: '- legenda grande\n- sem zoom' });
  const b = await m.e.salvarDoVideo('v1', ''); assert.equal(b.id, a.id); assert.equal(b.nome, 'Meu jeito'); assert.equal(b.regras, 'legenda grande\nsem zoom'); assert.equal(m.banco.estilos().length, 1);
  video(m, 'v2', 'concluido'); assert.equal((await m.e.salvarDoVideo('v2', 'meu jeito')).nome, 'meu jeito 2');
  assert.throws(() => m.e.modificar(a.id, { nome: 'Meu jeito 2' }), /Já tem um estilo/); assert.throws(() => m.e.modificar(a.id, { nome: ' ' }), /Dê um nome/);
  const alvo = video(m, 'v3', 'escolhas-edicao', { escolhas: null, plano: null }); m.e.usar(a.id, alvo); assert.ok(fs.existsSync(path.join(m.store.pasta('v3'), 'edit', 'plano-do-estilo.md')));
  await assert.rejects(m.e.salvarDoVideo('nao-existe'), /não encontrado/);
});

test('banco de estilos estragado é guardado de lado e um novo começa', () => {
  const dados = tmp('banco'); fs.mkdirSync(path.join(dados, 'estilos')); fs.writeFileSync(path.join(dados, 'estilos', 'banco.json'), '{');
  assert.deepEqual(new BancoDeEstilos(dados).estilos(), []); assert.ok(fs.readdirSync(path.join(dados, 'estilos')).some(n => n.startsWith('banco-corrompido-')));
});

test('banco de estilos de antes da galeria, ou com os escondidos em outra forma, abre com tudo o que tinha', () => {
  for (const escondidos of [undefined, 'x', null, {}]) {
    const dados = tmp('banco'); fs.mkdirSync(path.join(dados, 'estilos')); fs.writeFileSync(path.join(dados, 'estilos', 'banco.json'), JSON.stringify({ versao: 1, rev: 3, estilos: [{ id: 'a', nome: 'A' }], pedidos: [], escondidos }));
    const b = new BancoDeEstilos(dados); assert.deepEqual([b.rev, b.estilos().length, b.escondidos()], [3, 1, []]);
    b.esconder('k'); b.esconder('k'); b.esconder(''); assert.deepEqual([b.rev, new BancoDeEstilos(dados).escondidos()], [4, ['k']]);
    b.mostrar('k'); b.mostrar('k'); b.tirar('a', 'z'); assert.deepEqual([b.rev, new BancoDeEstilos(dados).escondidos()], [6, ['z']]);
  }
});

test('excluir um estilo que herdou o visual espera o vídeo que está sendo editado com esse visual', async () => {
  const m = montar(); m.e.aprenderDoLink({ link: 'https://youtu.be/abc' }); await m.e.esperarOcioso(); const ref = m.banco.estilos()[0], arq = path.join(m.maquinaDir, 'estilos-visuais', `${ref.id}.md`);
  const x = video(m, 'x', 'escolhas-edicao', { escolhas: null, plano: null }); m.e.usar(ref.id, x); m.store.salvar({ ...x, etapa: 'concluido' }); m.e.excluir(ref.id); const s = await m.e.salvarDoVideo('x', 'S'); assert.equal(s.visualHerdado, true);
  const z = video(m, 'z', 'editando', { escolhas: { ...ESCOLHAS, estiloVisual: { id: ref.id, nome: 'R' } } }); m.store.salvar({ ...z, estiloUsado: { id: 'video:x', nome: 'o de "x"' } });
  assert.throws(() => m.e.excluir(s.id), /"z" está sendo editado com esse estilo/); assert.equal(fs.existsSync(arq), true);
  m.store.salvar({ ...z, etapa: 'concluido' }); m.e.excluir(s.id); assert.equal(fs.existsSync(arq), false);
  // A look of the Máquina is nobody's: a video edited with it holds no style.
  video(m, 'p', 'concluido'); const p = await m.e.salvarDoVideo('p', 'P'); video(m, 'q', 'editando'); m.e.excluir(p.id); assert.equal(m.banco.estilo(p.id), null);
});

test('o banco lembra quais regras o dono escreveu, e não só a última que ele mexeu', () => {
  const b = new BancoDeEstilos(tmp('regras')), regras = 'Corte a cada 2 s. Mede no áudio.\nLegenda com 2 palavras'; b.guardar({ id: 'a', nome: 'A', regras });
  assert.equal(b.modificar('a', { nome: 'B' }).regrasDele, undefined, 'só o nome'); assert.deepEqual(b.modificar('a', { regras }).regrasDele, []);
  assert.deepEqual(b.modificar('a', { regras: `${regras}\n- Sem música. Nunca.` }).regrasDele, ['Sem música. Nunca.']);
  assert.deepEqual(b.modificar('a', { regras: 'Corte a cada 3 s. Mede no áudio.\nSem música. Nunca.' }).regrasDele, ['Corte a cada 3 s. Mede no áudio.', 'Sem música. Nunca.']);
});
