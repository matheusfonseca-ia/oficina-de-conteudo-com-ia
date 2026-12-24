// What the check took out of a carousel does not come back. The answers are the ones of the real Claude (fixtures/o-que-voltava.json): in the fourth
// round, "ela largou o emprego" was refused by the pages, taken out by the correction, and put back by the second reading, because the line of the story said it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Carrosseis } from '../lib/carrosseis.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { criarCarrossel } from '../lib/ficha.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Marca } from '../lib/marca.mjs';
import { contextoDoTexto, corrigirTextos, encurtarSlides, mudarSlides, rodarTextoDoCarrossel } from '../lib/runner-texto-carrossel.mjs';
import { limitesDoEstilo } from '../lib/carrossel.mjs';
import { conferirNasPaginas } from '../lib/conferir-nas-paginas.mjs';
import { historiaNaTela } from '../lib/apuracao.mjs';
import { PERFIL } from './fixtures/perfil.mjs';

const REAL = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'o-que-voltava.json'), 'utf8')), VOLTOU = /largou o emprego/;
function montar(t, { corrigir = REAL.CORRIGIR, revisar = [{ slides: [] }, REAL.REVISAR] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-volta-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); const store = new FichasStore(dir); store.garantirPastas(); fs.mkdirSync(store.pasta('c')); salvarPerfil(store.cerebroDir, PERFIL);
  const ficha = criarCarrossel({ id: 'c', tema: REAL.tema }), desenhista = { padrao: () => null }, cs = new Carrosseis({ store, desenhista, fotos: null, marca: new Marca(dir), cerebroDir: store.cerebroDir }), pedidos = [];
  cs.criar('c', { de: 'tema', texto: REAL.tema, objetivo: 'vender', chamada: { para: 'bio', palavra: '' }, visual: 'tweet' }); const links = REAL.apuracao.fatos.map(f => f.link);
  const por = { APURAR: [REAL.apuracao], ESCREVER: [{ slides: REAL.slides.map(texto => ({ campos: { texto } })) }], REVISAR: revisar, CONFERIR: [REAL.CONFERIR], CORRIGIR: [corrigir] };
  const run = async ({ entrada }) => { const marca = /^CARROSSEL: (\w+)/.exec(entrada)[1], n = pedidos.filter(p => p.marca === marca).length, l = por[marca] || [{ slides: [] }]; pedidos.push({ marca, entrada }); return { text: JSON.stringify(l[Math.min(n, l.length - 1)]), toolResults: links.map((url, i) => ({ id: `t${i}`, tool: 'WebFetch', input: { url }, completed: true, isError: false })) }; };
  const config = { claude: { command: 'x', prefixArgs: [] } }, resto = { cerebroDir: store.cerebroDir, modelos: [], config, run }, rodar = () => rodarTextoDoCarrossel({ ficha, carrosseis: cs, desenhista, ...resto });
  return { cs, pedidos, rodar, por, ctx: () => contextoDoTexto({ id: 'c', c: cs.ler('c'), ficha, carrosseis: cs, limites: limitesDoEstilo(), ...resto }), marcas: () => pedidos.map(p => p.marca), textos: () => cs.ler('c').slides.map(s => s.campos.texto).join('\n') };
}

test('o que a conferência reprovou e a correção tirou não volta, com uma chamada a menos', async t => {
  const m = montar(t); await m.rodar(); assert.doesNotMatch(m.textos(), VOLTOU); assert.match(m.textos(), /Em 2012 ela fez uma vaquinha/); assert.deepEqual(m.marcas(), ['APURAR', 'ESCREVER', 'REVISAR', 'CONFERIR', 'CORRIGIR']); assert.equal(m.cs.ler('c').medicao.chamadas, 5);
});
test('o reprovado vai pra toda etapa de texto depois, com o que a página diz, e sai do resumo da história e da linha da tela', async t => {
  const m = montar(t); await m.rodar(); const guardado = m.cs.fatos('c').naoDizer; assert.equal(guardado.length, 2); assert.equal(guardado[1].frase, 'Em 2012 ela largou o emprego'); assert.match(guardado[1].pagina, /nenhuma diz que ela largou/);
  const n = m.pedidos.length, ctx = m.ctx(); m.por.CORRIGIR = m.por.ENCURTAR = m.por.MUDAR = [{ slides: [{ id: 's6', campos: { texto: 'A planta e as instruções.' } }] }]; m.por.REVISAR = [{ slides: [] }];
  await encurtarSlides(ctx, { slides: ['s6'], limites: ctx.limites }); await corrigirTextos(ctx, { problemas: [{ slide: 's6', motivo: 'x' }] }); await mudarSlides(ctx, { pedido: 'x' }); await conferirNasPaginas(ctx, ['s6']);
  const depois = m.pedidos.slice(n); assert.deepEqual(depois.map(p => p.marca), ['ENCURTAR', 'REVISAR', 'CORRIGIR', 'REVISAR', 'MUDAR', 'REVISAR', 'CONFERIR']);
  for (const { marca, entrada } of depois) { assert.match(entrada, /“Em 2012 ela largou o emprego”[^\n]*nenhuma diz que ela largou/, marca); assert.doesNotMatch(entrada, /Aí ela largou o emprego/, marca); }
  assert.match(m.cs.fatos('c').historia, VOLTOU, 'guardada como veio'); const tela = historiaNaTela(m.cs.fatos('c')); assert.doesNotMatch(tela, /emprego|26 anos/); assert.match(tela, /Eliza Blank/);
});
test('a etapa que traz de volta o reprovado ouve isso e escreve de novo, uma vez', async t => {
  const m = montar(t); await m.rodar(); const ctx = m.ctx(), n = m.pedidos.length; m.por.CORRIGIR = [{ slides: [{ id: 's5', campos: { texto: 'Mudou.' } }] }]; m.por.REVISAR = [REAL.REVISAR, REAL.REVISAR, { slides: [{ id: 's5', campos: { texto: 'Aí veio a vaquinha.' } }] }];
  const r = await corrigirTextos(ctx, { problemas: [{ slide: 's5', motivo: 'x' }] }), dela = m.pedidos.slice(n).filter(p => p.marca === 'REVISAR'); assert.equal(dela.length, 2); assert.match(dela[1].entrada, /voltou a dizer “Em 2012 ela largou o emprego”/); assert.equal(r.slides[4].campos.texto, 'Aí veio a vaquinha.');
});
test('a correção das páginas que não cabe, ou traz defeito novo, volta uma vez; se insistir, fica a verdade e o caminho de sempre encurta', async t => {
  const longo = `Em 2012 ela fez uma vaquinha. ${'E esperou. '.repeat(50)}`.trim(), com = texto => ({ slides: [{ id: 's5', campos: { texto } }] });
  const m = montar(t, { corrigir: com(longo) }); await m.rodar(); assert.deepEqual(m.marcas().slice(-2), ['CORRIGIR', 'CORRIGIR']); assert.match(m.pedidos.at(-1).entrada, /passou do tamanho que cabe/); assert.equal(m.cs.ler('c').slides[4].campos.texto, longo);
  const n = montar(t, { corrigir: com('Em 2012 ela fez — uma vaquinha.') }); await n.rodar(); assert.match(n.pedidos.at(-1).entrada, /tem travessão/);
});
