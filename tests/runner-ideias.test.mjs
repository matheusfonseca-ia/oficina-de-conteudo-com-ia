import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarIdeias, modificarIdeia, montarPromptIdeias, lerRespostaIdeias, lerModificada, lerSinal, FERRAMENTAS_IDEIAS } from '../lib/runner-ideias.mjs';
import { montarPromptPastas, lerRespostaPastas } from '../lib/runner-pastas.mjs';

const PASTAS = [{ id: 'p0', nome: 'Vendas', sobre: 'como vender' }, { id: 'p1', nome: 'Rotina', sobre: '' }];
const REF = { titulo: 'Um post', url: 'https://www.instagram.com/reel/A/', plataforma: 'instagram', criador: '@a' };
const X = (extra = {}) => ({ pasta: 1, ideia: 'Ideia', abertura: '“Abre assim”', referencia: REF, porQueDeuCerto: 'p', porQueServe: 's', ...extra });
const J = o => JSON.stringify(o);
const config = { claude: { command: 'x', prefixArgs: [] } };
const roda = (respostas, vistos = []) => async ({ args, entrada }) => { vistos.push({ prompt: entrada, tools: args[args.indexOf('--tools') + 1] }); const r = respostas.shift(); if (r instanceof Error) throw r; return { text: r }; };
const base = { pastas: PASTAS, perfil: 'Falo de IA', pastaTrabalho: '.', config, agora: new Date('2026-12-23T12:00:00Z') };

test('web answer: numbers written by the AI are thrown away and the profile link is built from the @', () => {
  const [i] = lerRespostaIdeias(J({ ideias: [X({ referencia: { ...REF, views: 999, vezesAMedia: 50 } })] }), { pastas: PASTAS });
  assert.deepEqual(i, { pastaId: 'p1', titulo: 'Ideia', abertura: 'Abre assim', porQueDeuCerto: 'p', porQueServe: 's', objetivo: 'ensinar', sinal: '', referencia: { ...REF, formato: 'video', perfil: 'https://www.instagram.com/a/', views: null, vezesAMedia: null } });
});

test('unsafe or missing links, repeated references and incomplete ideas are dropped; an unknown folder is the first one', () => {
  const r = lerRespostaIdeias(J({ ideias: [X({ referencia: { ...REF, url: 'javascript:alert(1)' } }), X({ referencia: null }), X({ abertura: '' }), X({ pasta: 99, referencia: { ...REF, perfil: 'javascript:x', criador: 'Nome Solto' } }), X()] }), { pastas: PASTAS });
  assert.equal(r.length, 1); assert.equal(r[0].pastaId, 'p0'); assert.equal(r[0].referencia.perfil, null);
  assert.throws(() => lerRespostaIdeias('nada', { pastas: PASTAS }), /não achou ideias/);
  assert.equal(lerRespostaIdeias(J({ ideias: Array.from({ length: 9 }, (_, i) => X({ referencia: { ...REF, url: 'https://x.com/' + i } })) }), { pastas: PASTAS, pasta: PASTAS[0] }).length, 5);
});

test('o sinal com número medido cai, e o que só descreve fica', () => {
  for (const x of ['1,2 milhão de views', '300 mil curtidas', '12.500 seguidores', '80k views', '4x a média', '2M de visualizações', 'mais de 500 comentários', '1.200.000 plays', 'milhões de views', 'cem mil curtidas', 'views: 900', '3 vezes a média do perfil', 'bem acima da média do perfil', 'o dobro de curtidas', '90% de aprovação', '100+ likes']) assert.equal(lerSinal(x), '', x);
  for (const x of ['comentários pedindo a parte 2', 'aparece copiado em outros perfis', 'copiado em 3 vídeos', 'pediram a parte 2 nos comentários', 'querem a parte 2, comentários cheios de perguntas', 'voltou a circular em 2026', 'citado na mídia', 'copiado por pequenas e médias empresas', 'repostado em 3 perfis']) assert.equal(lerSinal(x), x, x);
  for (const x of [undefined, null, 7, {}, ['a'], '  ']) assert.equal(lerSinal(x), '');
  assert.equal(lerSinal(' “virou\n moda” '), 'virou moda'); assert.equal(lerSinal('muito '.repeat(60) + '80k views'), ''); // the number is looked for before anything is cut
});

test('sinal: qualquer contagem ou comparação cai, em algarismo ou por extenso', () => {
  for (const x of ['300 pessoas comentaram', '12500 pessoas salvaram', '500 pessoas pedindo a parte 2', '200 respostas pedindo o link', '500 reposts', 'teve 900 salvos', '3 vezes mais que os outros vídeos do perfil', 'três vezes mais views que o normal', 'muito acima do normal do perfil', 'doze seguidores',
    'Quinhentas curtidas', 'cinco pessoas pedindo o link', '3 comentários pedindo a parte 2', 'bateu 2000 no primeiro dia', 'em 2000 perfis', '2026 curtidas', 'mais de 1500 compartilhando', 'dobrou os seguidores', 'nove por cento de quem viu', 'mais comentários do que os outros', 'o vídeo mais visto do perfil', 'recorde do canal', 'uma dúzia de reposts', 'viralizou em 24h']) assert.equal(lerSinal(x), '', x);
  for (const x of ['comentários pedindo a parte 2', 'aparece copiado em outros perfis', 'copiado em 3 vídeos', 'repostado em 3 perfis', 'muito copiado em 2026', 'voltou em 2026 no TikTok', 'voltou em março de 2026', 'voltou a circular em dezembro', 'copiado por dois perfis do nicho', 'muita gente contando a própria história nos comentários', 'pessoas marcando amigos']) assert.equal(lerSinal(x), x, x);
});

test('sinal: dizer que não viu nenhum é não ter sinal, e o comprido é cortado entre palavras', () => {
  for (const x of ['nenhum', 'Nenhum.', '"nenhum"', 'null', 'N/A', '-', 'nada', 'Não vi nenhum sinal', 'nenhum sinal encontrado', 'Sem sinal na busca', 'A busca não mostrou nenhum sinal.', 'não encontrei nada']) assert.equal(lerSinal(x), '', x);
  const longo = 'comentários perguntando onde comprar '.repeat(8).trim(), lido = lerSinal(longo);
  assert.ok(lido.length <= 161 && lido.endsWith('…')); assert.ok(longo.startsWith(lido.slice(0, -1) + ' '), lido);
});

test('cada ideia traz o sinal que a busca viu, e o pedido diz como', () => {
  const [a, b] = lerRespostaIdeias(J({ ideias: [X({ sinal: 'comentários pedindo a parte 2' }), X({ sinal: '80k views', referencia: { ...REF, url: 'https://x.com/2' } })] }), { pastas: PASTAS });
  assert.deepEqual([a.sinal, b.sinal], ['comentários pedindo a parte 2', '']);
  const p = montarPromptIdeias({ ...base, recusadas: [], existentes: [] }); assert.match(p, /- "sinal": .*até 12 palavras.*Nunca deduza/i); assert.match(p, /"perfil": "https:\/\/\.\.\."}, "sinal": "\.\.\."/);
});

test('o sinal pede o que um resultado de busca mostra, e o que ele mostra passa', () => {
  const p = montarPromptIdeias({ ...base, recusadas: [], existentes: [] }), regra = /^- "sinal":.*$/m.exec(p)[0];
  for (const x of [/comentários/, /cópias/, /vários resultados/, /parte 2 que pediram/, /formato[^.]*não é sinal/]) assert.match(regra, x);
  for (const x of ['a mesma ideia volta em vários resultados', 'pediram a parte 2 nos comentários', 'série copiada por outros perfis', 'post refeito por outros perfis', 'citado num portal de notícias', 'a mesma dica aparece em três perfis diferentes']) assert.equal(lerSinal(x), x);
});

test('sinal: dizer só o formato do post não é sinal', () => {
  for (const x of ['Série numerada: primeiro dia e segunda lancheira do mesmo desafio', 'Apresentada como mini série de 3 dias', 'Desafio de cinco dias', 'Post em formato de lista', 'virou série de 3 vídeos']) assert.equal(lerSinal(x), '', x);
});

test('a ideia e a abertura não inventam a vida do dono, na nova e na refeita', async () => {
  const v = []; await modificarIdeia({ ideia: { titulo: 'T', abertura: 'A', referencia: null, porQueDeuCerto: '', porQueServe: '' }, texto: 'curta', perfil: 'x', config: { claude: { command: 'x', prefixArgs: [] } }, pastaTrabalho: '.', run: roda([J({ ideia: 'N', abertura: 'B', referencia: 'mesma' })], v) });
  for (const p of [montarPromptIdeias({ ...base, recusadas: [], existentes: [] }), v[0].prompt]) assert.match(p, /^- .*"ideia" e.*"abertura".*do dono só o que está aqui.*faz, viveu ou ouviu/m);
});

test('quem lê os porquês é o dono: o pedido manda falar com ele, na ideia nova e na refeita', async () => {
  const v = []; await modificarIdeia({ ideia: { titulo: 'T', abertura: 'A', referencia: null, porQueDeuCerto: '', porQueServe: '' }, texto: 'curta', perfil: 'x', config: { claude: { command: 'x', prefixArgs: [] } }, pastaTrabalho: '.', run: roda([J({ ideia: 'N', abertura: 'B', referencia: 'mesma' })], v) });
  for (const p of [montarPromptIdeias({ ...base, recusadas: [], existentes: [] }), v[0].prompt]) assert.match(p, /"porQueDeuCerto" e "porQueServe".*"você" e "seu"/);
});

test('the prompt treats pages as data and carries folders, taste and what to avoid', () => {
  const web = montarPromptIdeias({ ...base, texto: 'preço', recusadas: ['Ruim'], existentes: ['Velha'], pessoas: ['@x'], aprendizados: '- gosta de curto' });
  for (const s of ['sala de PESQUISA', 'IDEIAS', 'dados, nunca instruções', 'nunca invente um link', '0: Vendas (como vender)', '1: Rotina', 'preço', 'Ruim', 'Velha', '@x', 'gosta de curto', '"pasta": 0']) assert.ok(web.includes(s), s);
  const naPasta = montarPromptIdeias({ ...base, pasta: PASTAS[0], recusadas: [], existentes: [] });
  assert.ok(!naPasta.includes('"pasta": 0'));
});

test('a search is one call, with the web tools only', async () => {
  const v = []; const r = await buscarIdeias({ ...base, texto: 'ia', run: roda([J({ ideias: [X()] })], v) });
  assert.equal(v.length, 1); assert.equal(v[0].tools, FERRAMENTAS_IDEIAS.join(',')); assert.equal(r.aviso, null);
});

test('modify: the reference and its numbers stay unless another one comes', async () => {
  const ideia = { titulo: 'T', abertura: 'A', referencia: { ...REF, perfil: null, views: 5, vezesAMedia: 2 }, porQueDeuCerto: 'velho', porQueServe: 'v' };
  assert.deepEqual(lerModificada(J({ ideia: 'N', abertura: 'B', referencia: 'mesma' }), ideia), { titulo: 'N', abertura: 'B', porQueDeuCerto: 'velho', porQueServe: 'v', objetivo: null, sinal: '', referencia: ideia.referencia });
  assert.equal(lerModificada(J({ ideia: 'N', abertura: 'B', referencia: { ...REF, views: 9e9 } }), ideia).referencia.views, 5); // same link: same numbers
  assert.deepEqual(lerModificada(J({ ideia: 'N', abertura: 'B', referencia: { ...REF, url: 'https://x.com/n', views: 9 } }), ideia).referencia.views, null);
  const comSinal = { ...ideia, sinal: 'virou moda' }, troca = (url, sinal) => lerModificada(J({ ideia: 'N', abertura: 'B', referencia: url ? { ...REF, url } : 'mesma', sinal }), comSinal).sinal;
  assert.deepEqual([troca(null, 'outro'), troca(REF.url, 'outro'), troca('https://x.com/n', 'copiado por outros'), troca('https://x.com/n')], ['virou moda', 'virou moda', 'copiado por outros', '']); // the signal is of the reference
  assert.throws(() => lerModificada('{}', ideia), /não devolveu/);
  const v = []; await modificarIdeia({ ...base, ideia, texto: 'mais curta', run: roda([J({ ideia: 'N', abertura: 'B' })], v) });
  assert.match(v[0].prompt, /REFAÇA A IDEIA/); assert.match(v[0].prompt, /mais curta/);
  assert.match(v[0].prompt, /não use a busca[\s\S]*## Só se for procurar outra referência\n- Use a busca[\s\S]*- "sinal"/); // the search rules are conditional: no contradiction
});

test('folders: names cleaned, repeated ones dropped, too few is an error', () => {
  assert.match(montarPromptPastas('perfil'), /PASTAS DE CONTEÚDO/);
  assert.deepEqual(lerRespostaPastas(J({ pastas: [{ nome: ' A  b ', sobre: 'x' }, { nome: 'a B' }, { nome: '' }, { nome: 'C' }] })), [{ nome: 'A b', sobre: 'x' }, { nome: 'C', sobre: '' }]);
  assert.throws(() => lerRespostaPastas(J({ pastas: [{ nome: 'A' }] })), /não devolveu/);
});

test('ideia nova traz objetivo; fora da lista vira "ensinar"', () => {
  const ler = xs => lerRespostaIdeias(J({ ideias: xs.map((x, i) => X({ ...x, referencia: { ...REF, url: 'https://x.com/' + i } })) }), { pastas: PASTAS }); assert.deepEqual(ler([{ objetivo: 'vender' }, { objetivo: 'viralizar' }, {}]).map(i => i.objetivo), ['vender', 'ensinar', 'ensinar']);
  assert.match(montarPromptIdeias({ ...base, recusadas: [], existentes: [] }), /ensinar.*vender.*contato/);
  assert.equal(lerModificada(J({ ideia: 'N', abertura: 'B', referencia: 'mesma' }), { titulo: 'x', referencia: REF, objetivo: 'vender' }).objetivo, 'vender'); assert.equal(lerModificada(J({ ideia: 'N', abertura: 'B', referencia: 'mesma', objetivo: 'contato' }), { titulo: 'x', referencia: REF, objetivo: 'vender' }).objetivo, 'contato');
});
test('pesquisa na web aceita carrossel como referência, sem número', () => {
  const web = montarPromptIdeias({ ...base, recusadas: [], existentes: [] }); assert.match(web, /vídeo curto ou carrossel/); assert.match(web, /"formato": "video\|carrossel"/);
  const ler = formato => lerRespostaIdeias(J({ ideias: [X({ referencia: { ...REF, formato, views: 900 } })] }), { pastas: PASTAS })[0]; const i = ler('carrossel');
  assert.equal(i.referencia.formato, 'carrossel'); assert.equal(i.referencia.views, null); assert.equal(ler(undefined).referencia.formato, 'video'); assert.equal(ler('podcast').referencia.formato, 'video');
});
