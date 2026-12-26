import test from 'node:test';
import assert from 'node:assert/strict';
import { resolverVisual } from '../motor/oficina-de-conteudo-motor/painel/previa.js';

// The preview of the panel writes these values straight into HTML, so nothing that is not a colour gets there.
const MAU = 'red"><img src=x onerror=alert(1)>';
test('painel: cor que não é #RRGGBB não entra na prévia, venha do estilo, da marca ou das preferências', () => {
  const T = resolverVisual({ tipo: 'formato', formato: 'reels-de-negocio', estilo: 'meu', cores: { fundo: MAU, destaque: MAU, texto: MAU, card: MAU }, cor: MAU }); assert.ok(!JSON.stringify(T).includes('onerror'));
  for (const marca of [{ hex: MAU, fundo: MAU, fonte: 'x"><img onerror=1>' }]) for (const estilo of ['marca', 'claro']) assert.doesNotMatch(JSON.stringify(resolverVisual({ tipo: 'zero', estilo, legendas: 'marca', marca, cor: MAU })), /<img|red/);
  const bom = resolverVisual({ tipo: 'formato', formato: 'reels-de-negocio', estilo: 'meu', cores: { fundo: '#101014', destaque: '#B44DFF', texto: '#ffffff', card: '#1A1226' } }); assert.deepEqual([bom.fundo, bom.acc, bom.txt, bom.card.background], ['#101014', '#B44DFF', '#ffffff', '#1A1226']);
});
