// The exact words the Claude receives for a carousel in "Meu estilo", kept in fixtures/pedidos-do-meu-estilo.json since before the Tweet had
// rules of its own: what is written for the Tweet must not change one letter here. Changed one on purpose? Write the new text there too.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { corrigirTextos, encurtarSlides, escreverSlides, mudarSlides } from '../lib/runner-texto-carrossel.mjs';
import { rodarMontagem } from '../lib/runner-montagem.mjs';
import { montarPrompt } from '../lib/runner-postagem.mjs';
import { Carrosseis } from '../lib/carrosseis.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Fotos } from '../lib/fotos.mjs';
import { Marca } from '../lib/marca.mjs';
import { criarCarrossel } from '../lib/ficha.mjs';
import { carrosselEmTexto, limitesDoEstilo, limparSlide } from '../lib/carrossel.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { renderFalso, ESTILO_PRONTO } from './fixtures/carrossel.mjs';
import { fazerPNG } from './fixtures/png.mjs';
import { PERFIL } from './fixtures/perfil.mjs';

const GUARDADOS = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'pedidos-do-meu-estilo.json'), 'utf8'));
const s = (tipo, campos) => ({ tipo, campos });
const SEIS = [s('capa', { titulo: 'Título escrito' }), s('lista', { titulo: 'Dois', itens: ['a', 'b'] }), s('frase', { frase: 'Cresci 347% em 3 meses' }), s('passos', { titulo: 'Quatro', passos: ['x', 'y'] }), s('frase', { frase: 'q'.repeat(170) }), s('chamada', { titulo: 'Fim', acao: 'Comente GUIA' })];
const chamada = { para: 'comentar', palavra: 'GUIA' }, config = { motor: 'claude', claude: { command: 'x', prefixArgs: [] } };

async function pedidosDeAgora(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-pedidos-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new FichasStore(dir); store.garantirPastas(); fs.mkdirSync(store.pasta('c')); const { cerebroDir } = store; salvarPerfil(cerebroDir, PERFIL);
  fs.mkdirSync(path.join(cerebroDir, 'aprendizados'), { recursive: true }); fs.writeFileSync(path.join(cerebroDir, 'aprendizados', 'carrossel.md'), '- 2026-11-01: menos texto\n'); fs.writeFileSync(path.join(cerebroDir, 'o-que-funcionou.md'), 'Bastidor funciona');
  const pedidos = {}; let caso, respostas;
  const run = async ({ entrada }) => { const marca = /^CARROSSEL: (\w+)/.exec(entrada)[1]; pedidos[`${caso}, ${marca}`] = entrada.replace(/slides\/[0-9a-f]{16}\.png/g, 'slides/<digital>.png'); return { text: JSON.stringify(respostas[marca] || { slides: [], problemas: [] }) }; };
  const fazer = async (nome, r, fn) => { caso = nome; respostas = r; await fn(); };
  const slides = SEIS.map((x, i) => limparSlide(x, `s${i + 1}`)), modelos = [{ roteiro: { titulo: 'M', gancho: 'Gancho do modelo', desenvolvimento: ['d'], cta: '' } }];
  const ctx = { de: 'tema', texto: 'Organizar 12 tarefas', referencia: { titulo: 'Reels de agenda', url: 'https://example.com/r', porQueFuncionou: 'Abre com número.', gancho: '3 erros' }, objetivo: 'ensinar', chamada, slides, limites: limitesDoEstilo({ capa: { titulo: 41 } }), pasta: dir, cerebroDir, modelos, config, run };
  for (const objetivo of ['ensinar', 'vender', 'contato']) await fazer(`escrever pra ${objetivo}`, { ESCREVER: { slides: SEIS } }, () => escreverSlides({ ...ctx, objetivo }));
  await fazer('texto colado', { ESCREVER: { slides: SEIS } }, () => escreverSlides({ ...ctx, de: 'texto', texto: 'O texto\ndo dono', referencia: null, modelos: [], chamada: { para: 'salvar', palavra: '' } }));
  const mudou = { slides: [{ id: 's2', campos: { titulo: 'Outro', itens: ['1', '2'] } }] };
  await fazer('mudar tudo', { MUDAR: mudou }, () => mudarSlides(ctx, { pedido: 'encurta o 2' })); await fazer('mudar um', { MUDAR: mudou }, () => mudarSlides(ctx, { pedido: 'encurta', alvo: ['s2'] }));
  await fazer('encurtar', { ENCURTAR: { slides: [{ id: 's5', campos: { frase: 'Curta' } }] } }, () => encurtarSlides(ctx, { slides: ['s5'], limites: ctx.limites })); await fazer('corrigir', { CORRIGIR: mudou }, () => corrigirTextos(ctx, { problemas: [{ slide: 's2', motivo: 'Repete o 4.' }] }));
  const fotos = new Fotos({ dados: dir, config: { ...config, motor: 'codex' } }), png = path.join(dir, 'x.png'); fs.writeFileSync(png, fazerPNG(20, 20, () => [9, 9, 9])); fotos.guardar(png, '1.png'); fotos.descrever('f1', 'Foto número 1');
  const desenhista = { padrao: () => ({ id: 'e1', versao: 1, nome: 'Meu', pasta: ESTILO_PRONTO }) }, cs = new Carrosseis({ store, desenhista, fotos, marca: new Marca(dir), cerebroDir, renderizar: renderFalso() }); t.after(() => cs.pararTudo());
  cs.criar('c', { de: 'tema', texto: ctx.texto, objetivo: 'ensinar', chamada }); cs.guardar('c', c => { c.slides = cs.comIds(c, SEIS.with(4, s('frase', { frase: 'Cinco' }))); c.mudados = null; });
  const ficha = criarCarrossel({ id: 'c', tema: 'Organizar' }), montar = extra => rodarMontagem({ ficha, carrosseis: cs, desenhista, fotos, cerebroDir, config, run, baixar: null, ...extra });
  await fazer('montar', {}, montar); cs.guardar('c', c => Object.assign(c, { feito: [], mudados: ['s2'], paraArte: [{ slide: 's2', nota: 'letra maior' }] })); await fazer('montar o pedido', {}, () => montar({ ficha: { ...ficha, pedidoNosSlides: { texto: 'letra maior no 2', slides: ['s2'] } } }));
  pedidos.legendas = montarPrompt({ carrossel: { texto: carrosselEmTexto(slides), chamada: 'comentar a palavra GUIA' }, perfil: 'x', agora: new Date('2026-11-05T12:00:00Z') });
  return pedidos;
}
test('"Meu estilo" manda os mesmos pedidos de antes do Tweet, letra por letra', async t => {
  const agora = await pedidosDeAgora(t); assert.deepEqual(Object.keys(agora), Object.keys(GUARDADOS)); for (const [nome, texto] of Object.entries(GUARDADOS)) assert.equal(agora[nome], texto, nome);
});
