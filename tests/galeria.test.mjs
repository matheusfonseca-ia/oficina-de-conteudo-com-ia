import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Galeria, chaveDoEstilo } from '../lib/galeria-de-estilos.mjs';
import { BancoDeEstilos } from '../lib/banco-de-estilos.mjs';
import { Estilista } from '../lib/estilista.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { ExecutionLimiter } from '../lib/execution.mjs';
import { criarFicha } from '../lib/ficha.mjs';
import { guardarUltimas, lerUltimas } from '../lib/mesmas-escolhas.mjs';

const EXP = { resolucao: '1080p', nome: 'Full HD', largura: 1080, altura: 1920, fps: 60 };
const RESPOSTAS = { musica: 'A do estilo', efeitos: 'Os do estilo', corDestaque: 'A do estilo', corMarca: null, aplicarAjustesFixos: null, cortes: null, broll: null };
const reels = ({ visual = { id: 'pixelado', nome: 'Pixelado' }, respostas = {}, ...extra } = {}) => ({ versao: 1, caminho: 'formato-pronto', video: 'bruto.mp4', audios: [], formato: { id: 'reels-de-negocio', nome: 'Reels de Negócio' }, estiloVisual: visual,
  respostas: { ...RESPOSTAS, ...respostas }, resumo: [['Vídeo', 'bruto.mp4'], ['Formato', 'Reels de Negócio'], ['Estilo visual', visual.nome], ['Música', 'x']], observacoes: 'corta a tosse', imagensEnviadas: [], brollEnviados: [], exportacao: EXP, ...extra });
const doZero = (respostas = {}) => ({ versao: 1, caminho: 'do-zero', video: 'bruto.mp4', audios: [], respostas: { proporcao: 'Vertical 9:16', nivel: 'Básico', legendas: 'Sem legenda', estiloVisual: { id: 'claro', nome: 'Claro tecnológico' }, marca: null, musica: 'Sem música', efeitos: 'Nenhum', ...respostas }, resumo: [['Proporção', 'Vertical 9:16']], exportacao: EXP });
const NEON = { visual: { id: 'noite-laranja', nome: 'Noite Laranja' } };
const contexto = (orientacao = 'vertical', extra = {}) => ({ videos: [{ arquivo: 'bruto.mp4', orientacao }], formatos: ['reels-de-negocio', 'youtube-educativo'], estilosVisuais: [], preferencias: null, ...extra });

function montar() {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-galeria-')), config = { dados, skillsDir: path.join(dados, 'skills'), maquinaDir: path.join(dados, 'maquina') };
  const store = new FichasStore(dados); store.garantirPastas();
  const banco = new BancoDeEstilos(dados), estilista = new Estilista({ banco, store, config, limite: new ExecutionLimiter(1), runners: { miniatura: async (_, d) => fs.writeFileSync(d, 'jpg') } });
  const exportadoEm = id => { try { return Math.round(fs.statSync(path.join(store.pasta(id), 'edit', 'final.mp4')).mtimeMs); } catch { return null; } };
  const galeria = new Galeria({ store, banco, estilista, config, exportadoEm });
  const edit = (id, n) => path.join(store.pasta(id), 'edit', n), ler = (id, n) => JSON.parse(fs.readFileSync(edit(id, n), 'utf8'));
  // `dia`: when it was exported (none = there is no MP4). `gosto`: an adjustment asked for on the review.
  const video = (id, { etapa = 'concluido', escolhas = reels(), dia = 1, gosto = null, ctx = contexto(), cores = null, tema = id.toUpperCase() } = {}) => {
    fs.mkdirSync(path.join(store.pasta(id), 'edit'), { recursive: true });
    const w = (n, v) => v && fs.writeFileSync(edit(id, n), typeof v === 'string' ? v : JSON.stringify(v));
    w('escolhas.json', escolhas); w('painel-contexto.json', ctx); w('cores.json', cores); w('plano.md', gosto && `# Plano de ${id}\n- **[gosto]** ${gosto}`);
    if (dia) { w('final.mp4', 'mp4'); const d = new Date(Date.UTC(2026, 10, dia)); fs.utimesSync(edit(id, 'final.mp4'), d, d); }
    return store.salvar({ ...criarFicha({ id, porta: 'bruto', tema, bruto: 'bruto.mp4' }), etapa });
  };
  const esperando = (id, orientacao, extra) => video(id, { etapa: 'escolhas-edicao', escolhas: null, dia: null, ctx: contexto(orientacao, extra) });
  const ultima = id => guardarUltimas(dados, store.pasta(id));
  const visual = (id, onde = path.join(config.maquinaDir, 'estilos-visuais')) => { fs.mkdirSync(onde, { recursive: true }); fs.writeFileSync(path.join(onde, `${id}.md`), `# ${id}`); };
  return { dados, config, store, banco, estilista, galeria, edit, ler, video, esperando, ultima, visual, ids: (v = null) => galeria.listar(v).map(c => c.id), cartao: (id, v = null) => galeria.listar(v).find(c => c.id === id) };
}

test('um cartão por estilo: mesmas escolhas juntam, com o vídeo mais novo na frente', () => {
  const m = montar(); m.video('a', { dia: 1 }); m.video('b', { dia: 3, cores: { destaque: '#ff0000' }, gosto: 'legenda maior' }); m.video('c', { dia: 2, escolhas: reels(NEON) });
  const lista = m.galeria.listar();
  assert.deepEqual(lista.map(c => [c.id, c.usos]), [['video:b', 2], ['video:c', 1]]);
  assert.deepEqual(lista[0], { id: 'video:b', tipo: 'video', nome: 'o de "B"', ultimo: false, usos: 2, videoId: 'b', imagem: `/api/videos/b/miniatura.jpg?v=${Date.UTC(2026, 10, 3)}`, formato: { id: 'reels-de-negocio', nome: 'Reels de Negócio' }, visual: { id: 'pixelado', nome: 'Pixelado' }, cores: { destaque: '#FF0000' }, regras: 'legenda maior', origem: 'video', motivo: null });
});

test('ajustes de gosto diferentes não separam; música ou cor diferentes separam', () => {
  const m = montar(); m.video('a', { dia: 1, gosto: 'sem zoom' }); m.video('b', { dia: 2, gosto: 'legenda maior' });
  assert.deepEqual(m.ids(), ['video:b']);
  m.video('c', { dia: 3, escolhas: reels({ respostas: { musica: 'Sem música' } }) }); m.video('d', { dia: 4, escolhas: reels({ respostas: { corDestaque: 'A cor da minha marca', corMarca: '#9a4dff' } }) });
  m.video('e', { dia: 5, escolhas: reels({ respostas: { corDestaque: 'A cor da minha marca', corMarca: '#9A4DFF' } }) }); // the same color
  assert.deepEqual(m.ids(), ['video:e', 'video:c', 'video:b']);
});

test('chaveDoEstilo: o que separa no caminho do zero, e o que não separa', () => {
  const k = chaveDoEstilo(doZero());
  for (const r of [{ nivel: 'Com imagens' }, { legendas: 'Só brancas, sem destaque' }, { estiloVisual: { id: 'escuro', nome: 'x' } }, { musica: 'Outro clima: calma' }, { efeitos: 'Completos' }, { marca: { cor: '#112233', fundo: null, fonte: null } }]) assert.notEqual(chaveDoEstilo(doZero(r)), k, JSON.stringify(r));
  assert.equal(chaveDoEstilo(doZero({ proporcao: 'Horizontal 16:9', verificarFontes: 'Não' })), k);
  assert.notEqual(chaveDoEstilo(reels()), k); assert.notEqual(chaveDoEstilo(reels({ respostas: { efeitos: 'Nenhum' } })), chaveDoEstilo(reels()));
  for (const e of [null, undefined, 'x', {}, { caminho: 'formato-pronto' }, { caminho: 'formato-pronto', formato: { id: 7 } }, { caminho: 'do-zero' }, { caminho: 'do-zero', respostas: [] }]) assert.equal(chaveDoEstilo(e), '', JSON.stringify(e));
});

test('só entra vídeo exportado: em aprovação, recusado e cancelado ficam fora', () => {
  const m = montar();
  for (const etapa of ['aprovacao-video', 'editando', 'exportando', 'cancelado']) m.video(etapa, { etapa, escolhas: reels({ respostas: { musica: etapa } }) });
  assert.deepEqual(m.ids(), []);
  m.video('postagem', { etapa: 'postagem' }); assert.deepEqual(m.ids(), ['video:postagem']);
});

test('vídeo exportado cujo MP4 sumiu continua, com a imagem que já existia ou sem nenhuma', () => {
  const m = montar(); m.video('a', { dia: null });
  assert.equal(m.cartao('video:a').imagem, null);
  fs.writeFileSync(m.edit('a', 'miniatura.jpg'), 'jpg'); assert.match(m.cartao('video:a').imagem, /^\/api\/videos\/a\/miniatura\.jpg\?v=\d+$/);
});

test('escolhas.json corrompido, ausente ou com outra forma: aquele vídeo é ignorado e os outros aparecem', () => {
  const m = montar(); m.video('bom', { dia: 1 });
  const ruins = { corrompido: '{', vazio: null, texto: '"oi"', lista: '[]', nulo: 'null', 'sem-formato': { caminho: 'formato-pronto' }, 'resumo-texto': reels({ resumo: 'x' }), 'audios-texto': reels({ audios: 'x' }), 'zero-vazio': { caminho: 'do-zero' }, 'repetir-perdido': { caminho: 'repetir-ultimo' } };
  Object.entries(ruins).forEach(([id, escolhas], i) => m.video(id, { dia: i + 2, escolhas }));
  m.video('sem-pasta-edit'); fs.rmSync(path.join(m.store.pasta('sem-pasta-edit'), 'edit'), { recursive: true });
  fs.mkdirSync(m.store.pasta('sem-ficha')); fs.writeFileSync(path.join(m.store.pasta('sem-ficha'), 'ficha.json'), 'null');
  assert.deepEqual(m.ids(), ['video:bom']);
  m.video('cor-lista', { dia: 19, escolhas: reels({ respostas: { corMarca: ['#112233'] } }) }); assert.deepEqual(m.ids(), ['video:cor-lista', 'video:bom']);
  // Its other files in a bad shape only cost what they would say.
  m.video('meio-bom', { dia: 20, ctx: { videos: 'x', estilosVisuais: {}, formatos: 'x', preferencias: 7 }, cores: '{' }); fs.mkdirSync(m.edit('meio-bom', 'plano.md'));
  const c = m.cartao('video:meio-bom'); assert.deepEqual([c.usos, c.cores, c.regras], [2, null, '']);
});

test('ultimas-escolhas.json e estilo guardado estragados não derrubam a galeria', () => {
  const m = montar(); m.video('a'); m.esperando('b'); const arq = path.join(m.dados, 'ultimas-escolhas.json');
  for (const t of ['{', 'null', '{"escolhas":{"caminho":"formato-pronto"}}', '{"escolhas":{"caminho":"do-zero","audios":"x"}}', '{"escolhas":{"caminho":7}}']) { fs.writeFileSync(arq, t); assert.deepEqual(m.ids('b'), ['video:a'], t); }
  m.banco.guardar({ id: 'velho', nome: 'Velho', origem: 'video', videoId: 'sumiu' });
  const lista = m.galeria.listar('b'); assert.deepEqual(lista.map(c => c.id), ['video:a', 'guardado:velho']); assert.match(lista[1].motivo, /Não consegui ler/); assert.equal(lista[1].videoId, null);
  assert.throws(() => m.galeria.usar('guardado:velho', m.store.carregar('b')), /Não consegui ler/);
});

test('a última escolha vem primeiro, mesmo com o vídeo dela ainda em edição', () => {
  const m = montar(); m.video('a', { etapa: 'editando', dia: null, gosto: 'legenda maior' }); m.ultima('a'); m.video('antigo', { escolhas: reels(NEON) }); const b = m.esperando('b'); m.esperando('c');
  const [c, outro] = m.galeria.listar('b');
  assert.deepEqual([c.id, c.tipo, c.ultimo, c.videoId, c.nome, c.imagem, c.usos, c.motivo], ['ultima', 'ultima', true, null, 'Reels de Negócio + Pixelado', null, 0, null]);
  assert.deepEqual([outro.id, outro.ultimo], ['video:antigo', false]);
  assert.deepEqual(m.galeria.usar('ultima', b), { id: null, nome: 'Reels de Negócio + Pixelado' });
  const e = m.ler('b', 'escolhas.json'); assert.equal(e.formato.id, 'reels-de-negocio'); assert.equal(e.observacoes, null); assert.equal(e.estiloSalvo, undefined); assert.equal(fs.existsSync(m.edit('b', 'plano-do-estilo.md')), false);
});

test('última escolha igual à de um vídeo exportado: um cartão só, o do vídeo, com o selo', () => {
  const m = montar(); m.video('a', { dia: 1 }); m.video('novo', { dia: 9, escolhas: reels(NEON) }); m.ultima('a');
  assert.deepEqual(m.galeria.listar().map(c => [c.id, c.ultimo]), [['video:a', true], ['video:novo', false]]);
  // Its own music is the only difference the next videos would not get.
  m.video('m', { dia: 10, escolhas: reels({ visual: { id: 'original', nome: 'Original' }, audios: [{ arquivo: 't.mp3', uso: 'musica' }], respostas: { musica: 'Usar a música que está na pasta' } }) }); m.ultima('m');
  assert.deepEqual(m.galeria.listar().map(c => [c.id, c.ultimo]), [['video:m', true], ['video:novo', false], ['video:a', false]]);
});

const EXP4K = { resolucao: '2160p', nome: '4K', largura: 2160, altura: 3840, fps: 30 }, BROLL = { formato: { id: 'reels-com-broll', nome: 'Reels com B-roll' } };
const DE_AGORA = { exportacao: EXP4K, respostas: { aplicarAjustesFixos: true, broll: 'Sem B-roll' }, ...BROLL }, comBroll = o => ({ ...reels(o), resumo: [...reels(o).resumo, ['B-roll', o.respostas.broll], ...(o.respostas.aplicarAjustesFixos ? [['Ajustes fixos', 'Aplicar']] : []), ['Exportação', 'x']] });
const formatos = { formatos: ['reels-de-negocio', 'reels-com-broll'] };

test('cartão com o selo "Último": leva a exportação, o B-roll e os ajustes fixos da última escolha, e o resto do vídeo', async () => {
  const m = montar(), antiga = comBroll({ ...BROLL, respostas: { broll: 'Buscar clipes na internet' } }); m.video('velho', { gosto: 'legenda maior', escolhas: antiga });
  m.video('a', { etapa: 'editando', dia: null, escolhas: comBroll(DE_AGORA) }); m.ultima('a'); const b = m.esperando('b', 'vertical', formatos);
  assert.deepEqual(m.galeria.listar('b').map(c => [c.id, c.ultimo]), [['video:velho', true]]);
  const conferir = id => { const e = m.ler(id, 'escolhas.json'); assert.deepEqual([e.exportacao, e.respostas.aplicarAjustesFixos, e.respostas.broll], [EXP4K, true, 'Sem B-roll']); assert.match(e.observacoes, /legenda maior/); assert.ok(fs.existsSync(m.edit(id, 'plano-do-estilo.md')));
    const r = Object.fromEntries(e.resumo); assert.deepEqual([r['Ajustes fixos'], r['B-roll'], r['Exportação']], ['Aplicar', 'Sem B-roll', '4K 2160p (2160 × 3840), 30 fps']); assert.equal(e.resumo.length, Object.keys(r).length); };
  m.galeria.usar('video:velho', b); conferir('b');
  // The saved style with the badge does the same; without it, a style takes what it has.
  const s = await m.estilista.salvarDoVideo('velho', 'Meu jeito'); m.galeria.usar(`guardado:${s.id}`, m.esperando('c', 'vertical', formatos)); conferir('c'); assert.equal(m.banco.estilo(s.id).escolhas.exportacao.fps, 60);
  m.video('d', { etapa: 'editando', dia: null, escolhas: reels(NEON) }); m.ultima('d'); m.galeria.usar(`guardado:${s.id}`, m.esperando('e', 'vertical', formatos)); assert.deepEqual([m.ler('e', 'escolhas.json').exportacao, m.ler('e', 'escolhas.json').respostas.broll], [EXP, 'Buscar clipes na internet']);
});

test('estilo guardado com o resumo em outra forma, com o selo "Último", não derruba a galeria', () => {
  const m = montar(); m.video('a', { etapa: 'editando', dia: null }); m.ultima('a');
  for (const resumo of ['x', [null, 7], {}]) { m.banco.guardar({ id: 's', nome: 'S', origem: 'video', videoId: null, orientacao: 'vertical', escolhas: reels({ resumo }) }); assert.deepEqual(m.galeria.listar(m.esperando('b').id).map(c => [c.id, c.ultimo]), [['guardado:s', true]]); }
});

test('do zero com o selo "Último": a conferência das fontes também é a da última escolha', () => {
  const m = montar(); m.video('velho', { escolhas: doZero({ verificarFontes: 'Não' }) }); m.video('a', { etapa: 'editando', dia: null, escolhas: doZero({ verificarFontes: 'Sim' }) }); m.ultima('a');
  m.galeria.usar('video:velho', m.esperando('b')); assert.equal(m.ler('b', 'escolhas.json').respostas.verificarFontes, 'Sim');
});

test('do zero com o selo "Último": "padrão completo" e a linha do caminho também são os da última escolha', () => {
  const COMPLETO = { padraoCompleto: true, resumo: [['Caminho', 'Do zero, padrão completo'], ['Proporção', 'Vertical 9:16'], ['Nível', 'Básico']] }, A_MAO = { padraoCompleto: false, resumo: [['Proporção', 'Vertical 9:16'], ['Nível', 'Básico']] };
  for (const [velho, agora] of [[A_MAO, COMPLETO], [COMPLETO, A_MAO]]) {
    const m = montar(); m.video('velho', { escolhas: { ...doZero(), ...velho } }); m.video('a', { etapa: 'editando', dia: null, escolhas: { ...doZero(), ...agora } }); m.ultima('a');
    m.galeria.usar('video:velho', m.esperando('b')); const e = m.ler('b', 'escolhas.json');
    assert.equal(e.padraoCompleto, agora.padraoCompleto); assert.deepEqual(e.resumo, [['Vídeo', 'bruto.mp4'], ...agora.resumo]);
  }
});

test('respostas em outra forma no cartão com o selo "Último" não derrubam a galeria', () => {
  for (const respostas of ['x', 7, ['a'], null]) {
    const m = montar(), torta = { ...reels(), respostas }; m.video('bom', { dia: 1, escolhas: reels(NEON) }); m.video('torto', { dia: 2, escolhas: torta }); m.video('a', { etapa: 'editando', dia: null, escolhas: torta }); m.ultima('a');
    const lista = m.galeria.listar(m.esperando('b').id); assert.ok(lista.some(c => c.id === 'video:bom' && !c.motivo), JSON.stringify(respostas)); assert.equal(lista.filter(c => c.ultimo).length, 1);
    // Only the last choice, or only the card.
    m.video('torto', { dia: 2 }); assert.ok(m.ids('b').includes('video:bom')); m.video('torto', { dia: 2, escolhas: torta }); m.video('a', { etapa: 'editando', dia: null }); m.ultima('a'); assert.ok(m.ids('b').includes('video:bom'));
  }
});

test('última escolha com música ou clipes da pasta do vídeo dela não se junta ao cartão de outro vídeo', async () => {
  const daPasta = [reels({ audios: [{ arquivo: 't.mp3', uso: 'musica' }], respostas: { musica: 'Usar a música que está na pasta' } }), reels({ respostas: { broll: 'Usar os clipes da pasta broll/' } })];
  for (const [i, escolhas] of daPasta.entries()) {
    const m = montar(); m.video('velho', { dia: 1 }); m.video('a', { etapa: 'editando', dia: null, escolhas }); m.ultima('a'); const b = m.esperando('b'), lista = m.galeria.listar('b');
    assert.deepEqual(lista.map(c => [c.id, c.ultimo]), [['video:velho', false], ['ultima', true]]); assert.equal(lista[0].motivo, null); assert.match(lista[1].motivo, i ? /clipes da pasta/ : /música da pasta/);
    assert.throws(() => m.galeria.usar('ultima', b), /da pasta dele/);
    const s = await m.estilista.salvarDoVideo('velho', 'Meu jeito'); assert.deepEqual(m.galeria.listar('b').map(c => [c.id, c.ultimo]), [[`guardado:${s.id}`, false], ['ultima', true]]);
    m.estilista.excluir(s.id); m.banco.mostrar(m.banco.escondidos()[0]); m.galeria.esconder('video:velho'); assert.deepEqual(m.ids('b'), ['ultima'], 'sem o selo, dá pra esconder');
    // Its own video, once exported: one card, and nothing that points at that folder goes to the next one.
    m.store.salvar({ ...m.store.carregar('a'), etapa: 'concluido' }); m.banco.mostrar(m.banco.escondidos()[0]); fs.rmSync(m.store.pasta('velho'), { recursive: true });
    assert.deepEqual(m.galeria.listar('b').map(c => [c.id, c.ultimo, c.motivo]), [['video:a', true, null]]); m.galeria.usar('video:a', b); const r = m.ler('b', 'escolhas.json').respostas; assert.ok(!/pasta/.test(`${r.musica} ${r.broll}`));
  }
});

test('"repetir o último" escolhido no painel vira o que ele repetiu', () => {
  const m = montar(), repetir = { versao: 1, caminho: 'repetir-ultimo', video: 'bruto.mp4', audios: [], respostas: { musica: null }, resumo: [['Caminho', 'Repetir o último vídeo']], exportacao: EXP };
  m.video('a', { etapa: 'editando', dia: null, escolhas: repetir, ctx: contexto('vertical', { preferencias: { formato: 'reels-de-negocio', estiloVisual: 'pixelado', resumo: [['Estilo visual', 'Pixelado']] } }) }); m.ultima('a');
  const b = m.esperando('b'), [c] = m.galeria.listar('b'); assert.deepEqual([c.id, c.nome], ['ultima', 'Reels de Negócio + Pixelado']);
  m.galeria.usar('ultima', b); assert.equal(m.ler('b', 'escolhas.json').caminho, 'formato-pronto');
  m.video('pronto'); assert.deepEqual(m.galeria.listar().map(x => [x.id, x.ultimo]), [['video:pronto', true]]);
  // Written by an older version, without what it repeated: works as the button of before.
  fs.writeFileSync(path.join(m.dados, 'ultimas-escolhas.json'), JSON.stringify({ escolhas: repetir, orientacao: 'vertical' }));
  assert.deepEqual([m.ids()[0], m.cartao('ultima').nome], ['ultima', 'Repetir o último vídeo']); m.galeria.usar('ultima', m.esperando('d')); assert.equal(m.ler('d', 'escolhas.json').caminho, 'repetir-ultimo');
});

test('vídeo com estilo guardado aparece uma vez, com o nome guardado', async () => {
  const m = montar(); m.video('a', { dia: 1 }); m.video('b', { dia: 2 }); const s = await m.estilista.salvarDoVideo('a', 'Meu jeito');
  const [c, ...resto] = m.galeria.listar(); assert.equal(resto.length, 0);
  assert.deepEqual([c.id, c.tipo, c.nome, c.usos, c.videoId, c.origem], [`guardado:${s.id}`, 'guardado', 'Meu jeito', 2, 'a', 'video']); assert.match(c.imagem, new RegExp(`^/api/estilos/${s.id}/miniatura\\.jpg\\?v=`));
  // Used on another video, which is still being edited: the badge follows the saved style, even after its name and rules change.
  const f = m.esperando('c'); assert.deepEqual(m.galeria.usar(c.id, f), { id: s.id, nome: 'Meu jeito' }); m.estilista.modificar(s.id, { nome: 'Outro', regras: 'x' });
  assert.deepEqual(m.galeria.listar().map(x => [x.id, x.ultimo, x.nome]), [[`guardado:${s.id}`, true, 'Outro']]); assert.equal(m.banco.estilo(s.id).usos, 1);
});

test('estilo guardado de um vídeo que não existe mais: fica, sem vídeo pra tocar', async () => {
  const m = montar(); m.video('a'); const s = await m.estilista.salvarDoVideo('a', 'Meu jeito'); fs.rmSync(m.store.pasta('a'), { recursive: true });
  const c = m.cartao(`guardado:${s.id}`); assert.equal(c.videoId, null); assert.ok(c.imagem); assert.equal(c.motivo, null);
});

test('usar um cartão de vídeo leva escolhas, ajustes e plano; usar "ultima" leva só as escolhas', () => {
  const m = montar(); m.video('a', { gosto: 'legenda maior', tema: 'Três erros' }); const b = m.esperando('b');
  assert.deepEqual(m.galeria.usar('video:a', b), { id: 'video:a', nome: 'o de "Três erros"' });
  const e = m.ler('b', 'escolhas.json'); assert.equal(e.estiloVisual.id, 'pixelado'); assert.match(e.observacoes, /^Use o estilo de edição do meu vídeo "Três erros"\.\n[\s\S]*- legenda maior[\s\S]*plano-do-estilo\.md/); assert.ok(!e.observacoes.includes('tosse')); assert.equal(e.estiloSalvo.regras, 'legenda maior');
  assert.match(fs.readFileSync(m.edit('b', 'plano-do-estilo.md'), 'utf8'), /^# Plano de a/);
  // The choices of B go on alone to a third one.
  m.store.salvar({ ...b, etapa: 'editando' }); fs.rmSync(m.store.pasta('a'), { recursive: true }); assert.deepEqual(m.ids('b'), ['ultima']);
  m.galeria.usar('ultima', m.esperando('c')); assert.equal(m.ler('c', 'escolhas.json').observacoes, null); assert.equal(fs.existsSync(m.edit('c', 'plano-do-estilo.md')), false);
});

test('esconder tira o automático; guardar o estilo daquele vídeo traz de volta', async () => {
  const m = montar(); m.video('a', { dia: 1 }); m.video('b', { dia: 2 }); m.video('c', { dia: 3, escolhas: reels(NEON) }); const antes = m.banco.rev;
  m.galeria.esconder('video:b'); assert.deepEqual(m.ids(), ['video:c']); assert.ok(m.banco.rev > antes); assert.ok(fs.existsSync(m.edit('b', 'final.mp4')));
  m.video('novo', { dia: 9 }); assert.deepEqual(m.ids(), ['video:c'], 'outro vídeo com o mesmo estilo também não aparece');
  const s = await m.estilista.salvarDoVideo('a', 'De volta'); assert.deepEqual(m.ids().sort(), [`guardado:${s.id}`, 'video:c'].sort()); assert.deepEqual(m.banco.ler().escondidos, []);
  assert.throws(() => m.galeria.esconder(`guardado:${s.id}`), /exclua/i);
});

test('esconder: o último fica sempre, e a escolha feita de novo no painel volta a ser a última', () => {
  const m = montar(); m.video('a', { dia: 1 }); m.video('b', { dia: 2, escolhas: reels(NEON) }); m.galeria.esconder('video:a'); m.ultima('a');
  assert.deepEqual(m.galeria.listar().map(c => [c.id, c.ultimo]), [['ultima', true], ['video:b', false]]);
  assert.throws(() => m.galeria.esconder('ultima'), /último/); m.ultima('b'); assert.throws(() => m.galeria.esconder('video:b'), /último/); assert.deepEqual(m.ids(), ['video:b']);
});

test('excluir o estilo guardado não faz o automático reaparecer', async () => {
  const m = montar(); m.video('a', { dia: 1 }); m.video('b', { dia: 2 }); const s = await m.estilista.salvarDoVideo('a', 'Meu jeito');
  m.estilista.excluir(s.id); assert.deepEqual(m.ids(), []);
  // The last choice made is still the last one, as with the button of before: only the choices, without the video.
  m.ultima('b'); assert.deepEqual(m.galeria.listar().map(c => [c.id, c.videoId]), [['ultima', null]]);
});

test('outra orientação, formato não instalado e visual excluído vão pro fim, com motivo sem "Escolha no painel"', () => {
  const m = montar();
  m.video('deitado', { dia: 9, escolhas: reels({ formato: { id: 'youtube-educativo', nome: 'YouTube Educativo' }, exportacao: { ...EXP, largura: 1920, altura: 1080 } }) });
  m.video('sem-formato', { dia: 8, escolhas: reels({ formato: { id: 'marcacoes', nome: 'Marcações' } }) });
  m.visual('estilo-x', path.join(m.dados, 'estilos', 'visuais-excluidos')); m.video('sem-visual', { dia: 7, escolhas: reels({ visual: { id: 'estilo-x', nome: 'X' } }) });
  m.video('serve', { dia: 1 }); m.video('zero', { dia: 2, escolhas: doZero() }); const b = m.esperando('b'), lista = m.galeria.listar('b');
  assert.deepEqual(lista.map(c => c.id), ['video:zero', 'video:serve', 'video:deitado', 'video:sem-formato', 'video:sem-visual']);
  assert.deepEqual(lista.map(c => c.motivo), [null, null, 'Esse vídeo é vertical e o formato deste estilo é horizontal.', 'O formato deste estilo não está instalado.', 'O visual deste estilo foi excluído.']);
  for (const c of lista.slice(2)) assert.throws(() => m.galeria.usar(c.id, b), e => e.message === c.motivo); assert.equal(fs.existsSync(m.edit('b', 'escolhas.json')), false); assert.equal(lerUltimas(m.dados), null);
  assert.deepEqual(m.galeria.listar().filter(c => c.motivo).map(c => c.id), ['video:sem-visual'], 'sem um vídeo pedindo, só o visual conta');
  // The last choice too: it goes to the end with the reason.
  m.video('ed', { etapa: 'editando', dia: null, escolhas: reels({ audios: [{ arquivo: 't.mp3', uso: 'musica' }], respostas: { musica: 'Usar a música que está na pasta', efeitos: 'Nenhum' } }) }); m.ultima('ed');
  const u = m.galeria.listar('b'); assert.equal(u[0].id, 'video:zero'); const c = u.find(x => x.id === 'ultima'); assert.equal(c.motivo, 'O último vídeo usou uma música da pasta dele.'); assert.equal(u[2].id, 'ultima');
});

test('estilo guardado de link sem o arquivo do visual vai pro fim, com o que fazer', () => {
  const m = montar(); m.video('a', { dia: 1 }); m.banco.guardar({ id: 'estilo-r', nome: 'R', origem: 'referencia', videoId: null, estiloVisual: { id: 'estilo-r', nome: 'R' }, regras: '', cores: null, orientacao: 'vertical', escolhas: reels({ visual: { id: 'estilo-r', nome: 'R' } }) });
  assert.deepEqual(m.ids(), ['video:a', 'guardado:estilo-r']); assert.match(m.cartao('guardado:estilo-r').motivo, /sumiu do computador/);
  m.visual('estilo-r'); assert.deepEqual([m.ids()[0], m.cartao('guardado:estilo-r').motivo, m.cartao('guardado:estilo-r').origem], ['guardado:estilo-r', null, 'referencia']);
});

test('última escolha com o visual excluído: diz o motivo, e guardar o estilo de um vídeo feito com ele devolve o visual', async () => {
  const m = montar(), doLink = { visual: { id: 'estilo-r', nome: 'R' } }; m.video('v1', { escolhas: reels(doLink) }); m.video('ed', { etapa: 'editando', dia: null, escolhas: reels({ ...doLink, respostas: { musica: 'Sem música' } }) }); m.ultima('ed'); const b = m.esperando('b');
  m.visual('estilo-r', path.join(m.dados, 'estilos', 'visuais-excluidos')); assert.match(m.cartao('ultima', 'b').motivo, /foi excluído/); assert.throws(() => m.galeria.usar('ultima', b), /foi excluído/); assert.equal(fs.existsSync(m.edit('b', 'escolhas.json')), false);
  await m.estilista.salvarDoVideo('v1', 'de volta'); assert.equal(m.cartao('ultima', 'b').motivo, null); m.galeria.usar('ultima', b); assert.equal(m.ler('b', 'escolhas.json').estiloVisual.id, 'estilo-r');
});

test('usar um cartão vira a última escolha', () => {
  const m = montar(); m.video('a', { dia: 1 }); m.video('b', { dia: 2, escolhas: reels(NEON) }); m.ultima('b'); m.galeria.usar('video:a', m.esperando('c'));
  assert.equal(lerUltimas(m.dados).resumo, 'Reels de Negócio + Pixelado'); assert.deepEqual(m.galeria.listar().map(c => [c.id, c.ultimo]), [['video:a', true], ['video:b', false]]);
});

test('se o vídeo não segue, o uso não conta e a última escolha continua a de antes', async () => {
  const m = montar(); m.video('a', { dia: 1 }); m.video('b', { dia: 2, escolhas: reels(NEON) }); const s = await m.estilista.salvarDoVideo('a', 'Meu jeito'); m.ultima('b'); const antes = lerUltimas(m.dados), c = m.esperando('c'), quebra = () => { throw new Error('disco cheio'); };
  for (const id of [`guardado:${s.id}`, 'video:b', 'ultima']) { if (id === 'ultima') { fs.rmSync(m.store.pasta('b'), { recursive: true }); } assert.throws(() => m.galeria.usar(id, c, quebra), /disco cheio/); assert.deepEqual(lerUltimas(m.dados), antes, id); }
  assert.equal(m.banco.estilo(s.id).usos, 0);
  const visto = []; m.galeria.usar(`guardado:${s.id}`, c, e => visto.push(e, m.banco.estilo(s.id).usos)); assert.deepEqual(visto, [{ id: s.id, nome: 'Meu jeito' }, 0]); assert.equal(m.banco.estilo(s.id).usos, 1); assert.equal(lerUltimas(m.dados).resumo, 'Reels de Negócio + Pixelado');
});

test('preparar: o cartão quer dizer a mesma coisa pra todos os vídeos do pedido', () => {
  const m = montar(); m.video('a', { etapa: 'editando', dia: null, escolhas: doZero() }); m.ultima('a'); const usar = m.galeria.preparar('ultima');
  m.video('outro', { dia: 5, escolhas: reels(NEON) }); usar(m.esperando('b', 'horizontal')); m.ultima('outro'); // whatever happens to the last choice in between
  assert.equal(usar(m.esperando('c')).nome, 'Do zero + Claro tecnológico'); assert.equal(m.ler('c', 'escolhas.json').caminho, 'do-zero'); assert.equal(m.ler('c', 'escolhas.json').respostas.proporcao, 'Vertical 9:16');
});

test('cartão que não existe mais é recusado com 404', () => {
  const m = montar(); const b = m.esperando('b'); m.video('ed', { etapa: 'editando' });
  for (const id of ['video:nada', 'video:ed', 'video:../x', 'guardado:nada', 'ultima', 'x', '', null, 7]) { assert.throws(() => m.galeria.usar(id, b), e => e.status === 404, String(id)); assert.throws(() => m.galeria.esconder(id), e => e.status === 404, String(id)); }
});

test('rev: não lê pastas, fica igual parado e muda com o banco, a última escolha e os vídeos exportados', () => {
  const m = montar(); m.video('a'); const ver = () => { m.galeria.ver(m.store.listar().map(f => ({ ...f, exportadoEm: f.id === 'sem' ? null : 1 }))); return m.galeria.rev; };
  let antes = ver(); assert.equal(ver(), antes); const mudou = fn => { fn(); const agora = ver(); assert.notEqual(agora, antes, String(fn)); antes = agora; };
  mudou(() => m.ultima('a')); mudou(() => m.ultima('a')); mudou(() => m.video('b')); mudou(() => m.banco.esconder('k')); mudou(() => m.store.salvar({ ...m.store.carregar('b'), tema: 'Outro nome' })); mudou(() => fs.rmSync(m.store.pasta('b'), { recursive: true }));
  m.esperando('c'); assert.equal(ver(), antes, 'vídeo que ainda não foi exportado não muda a lista');
  const { readdirSync, readFileSync } = fs; let leu = 0; fs.readdirSync = (...a) => { leu++; return readdirSync(...a); }; fs.readFileSync = (...a) => { leu++; return readFileSync(...a); };
  try { m.galeria.ver([]); void m.galeria.rev; } finally { Object.assign(fs, { readdirSync, readFileSync }); } assert.equal(leu, 0);
});

test('rev: MP4 apagado, exportado de novo, e visual tirado e devolvido', async () => {
  const m = montar(); m.visual('estilo-r'); m.video('a', { escolhas: reels({ visual: { id: 'estilo-r', nome: 'R' } }) }); m.video('b', { dia: 2, escolhas: reels({ visual: { id: 'estilo-r', nome: 'R' }, respostas: { musica: 'Sem música' } }) });
  m.banco.guardar({ id: 'estilo-r', nome: 'R', origem: 'referencia', videoId: null, estiloVisual: { id: 'estilo-r', nome: 'R' }, regras: '', orientacao: 'vertical', escolhas: reels({ visual: { id: 'estilo-r', nome: 'R' } }) });
  const ver = () => { m.galeria.ver(m.store.listar().map(f => ({ ...f, exportadoEm: m.galeria.exportadoEm(f.id) }))); return m.galeria.rev; }, foto = () => JSON.stringify(m.galeria.listar());
  let rev = ver(), lista = foto(); const mudou = (oQue) => { const r = ver(), l = foto(); assert.notEqual(l, lista, `${oQue}: a lista mudou`); assert.notEqual(r, rev, oQue); assert.equal(ver(), r); rev = r; lista = l; };
  const mp4 = m.edit('b', 'final.mp4'), arq = path.join(m.config.maquinaDir, 'estilos-visuais', 'estilo-r.md');
  fs.rmSync(mp4); mudou('MP4 apagado'); fs.writeFileSync(mp4, 'novo'); mudou('MP4 de volta'); fs.utimesSync(mp4, new Date(), new Date(Date.UTC(2026, 10, 20))); mudou('exportado de novo');
  fs.renameSync(arq, `${arq}.fora`); mudou('arquivo do visual tirado à mão'); fs.renameSync(`${arq}.fora`, arq); mudou('arquivo devolvido');
  m.estilista.excluir('estilo-r'); assert.match(m.cartao('video:b').motivo, /foi excluído/); mudou('estilo excluído'); await m.estilista.salvarDoVideo('a', 'De volta'); assert.equal(m.cartao('video:b').motivo, null); mudou('visual devolvido');
});
