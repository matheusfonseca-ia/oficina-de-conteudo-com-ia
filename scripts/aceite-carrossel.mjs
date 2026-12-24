// The acceptance of the carousels, with the REAL Claude: it spends the plan of whoever runs it, so it is not in `npm run fumaca`.
// Three made-up people of different trades; for each one, a style and three carousels (one per goal, one of them from a pasted text),
// asked the way the page asks. Nothing is published: it stops at the approval.
//   node scripts/aceite-carrossel.mjs [--pasta <folder>] [--so nutricionista,plantas] [--so-estilos] [--refazer <1 to 3>] [--refazer-legendas] [--fotos-de-plantas <folder with .jpg>] [--falso]
// The same --pasta again goes on from where it stopped. --falso: with the fake Claude, to try the script itself.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const AQUI = fileURLToPath(import.meta.url), RAIZ = path.join(path.dirname(AQUI), '..');

// ---- the counter: stands in for the `claude` command, passes everything along and writes down what each call cost ----
if (process.argv[2] === '--contar') {
  const [registro, comando, antes, ...args] = process.argv.slice(3), inicio = Date.now();
  // As if the student had opened a terminal: nothing of the session that started this script goes along.
  const env = Object.fromEntries(['HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TMPDIR', 'PATH', 'SystemRoot', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'TEMP'].filter(k => process.env[k]).map(k => [k, process.env[k]]));
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith('OFC_TEST_')) env[k] = v;
  let pedido = ''; for await (const parte of process.stdin.setEncoding('utf8')) pedido += parte;
  const filho = spawn(comando, [...JSON.parse(antes), ...args], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  filho.stdin.on('error', () => {}); filho.stdin.end(pedido);
  let resto = '', fim = null;
  filho.stdout.on('data', d => {
    process.stdout.write(d); resto += d; let i;
    while ((i = resto.indexOf('\n')) >= 0) { try { const e = JSON.parse(resto.slice(0, i)); if (e.type === 'result') fim = e; } catch {} resto = resto.slice(i + 1); }
  });
  filho.on('error', e => { console.error(e.message); process.exit(1); });
  filho.on('close', codigo => {
    try { const e = JSON.parse(resto); if (e.type === 'result') fim = e; } catch {}
    const u = fim?.usage || {};
    fs.appendFileSync(registro, JSON.stringify({ em: new Date(inicio).toISOString(), onde: path.relative(path.dirname(registro), process.cwd()), pedido: pedido.replace(/\s+/g, ' ').slice(0, 60), segundos: Math.round((Date.now() - inicio) / 1000), codigo, erro: fim?.is_error ? String(fim.result || fim.subtype).slice(0, 200) : null,
      turnos: fim?.num_turns ?? null, modelo: Object.keys(fim?.modelUsage || {}), entrada: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), doCache: u.cache_read_input_tokens || 0, saida: u.output_tokens || 0, dolares: fim?.total_cost_usd ?? null }) + '\n');
    // The whole question and answer, to find out later why something was left out.
    const guardadas = path.join(path.dirname(registro), 'conversas'); fs.mkdirSync(guardadas, { recursive: true }); fs.writeFileSync(path.join(guardadas, `${inicio}-${process.pid}.txt`), `${pedido}\n\n======== RESPOSTA\n${fim?.result ?? ''}\n`);
    process.exitCode = codigo ?? 1;
  });
} else await aceite();

// ---- the three people ----
function pessoas() {
  const semReferencias = { formatos: [], pessoas: [], edicao: [], estatico: [], carrossel: [] };
  return {
    nutricionista: {
      perfil: { nome: 'Marina Teste', email: 'marina@example.com', instagram: 'marina.nutri.teste', quem: 'Sou nutricionista e atendo online, de casa.', empresa: 'Consulta de nutrição pra quem trabalha fora e come na correria. A pessoa sai com um plano que cabe na rotina dela, sem cortar arroz e feijão.',
        publico: 'Mulheres de 28 a 45 anos que trabalham em horário comercial, têm filho pequeno e já tentaram várias dietas.', porque: 'Porque cresci vendo a minha mãe fazer dieta toda segunda e desistir toda quarta.', fortes: ['explico com calma', 'cozinho bem o básico', 'escuto antes de falar'], fracos: ['não gosto de polêmica', 'não danço', 'tenho pouco tempo pra gravar'],
        personalidade: 'didatico', referencias: semReferencias, negocio: { tem: true, esteira: 'Consulta avulsa e acompanhamento de três meses', ticket: 'R$ 890', produtos: 'Acompanhamento de três meses: uma consulta por mês, plano ajustado a cada conversa e dúvidas pelo WhatsApp em dia útil.' } },
      marca: { cores: ['#2f5d3a', '#f2b632'], fonte: null },
      carrosseis: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Como deixar o almoço da semana pronto no domingo sem passar o dia na cozinha', chamada: { para: 'salvar' } },
        { objetivo: 'vender', de: 'tema', texto: 'O que acontece nos três meses de acompanhamento comigo', chamada: { para: 'direct' } },
        { objetivo: 'contato', de: 'texto', chamada: { para: 'comentar', palavra: 'LISTA' }, texto: `Toda semana alguém me manda foto da geladeira e pergunta por onde começa. Eu respondo sempre a mesma coisa: pelo mercado.

Quem chega em casa às sete da noite com fome come o que está na frente. Se o que está na frente é biscoito, vai ser biscoito. Não é falta de força de vontade, é o que tinha.

Então eu monto a lista por lugar da cozinha, não por tipo de alimento. Fruteira: três frutas que você come sem precisar cortar, tipo banana, maçã e tangerina. Geladeira: ovo, iogurte natural, uma folha já lavada e um legume já cozido. Armário: arroz, feijão, aveia e uma lata de atum. Congelador: feijão em porção e um pão.

Com isso dá pra fazer café, almoço, lanche e janta de um dia comum sem pedir comida.

O erro que eu mais vejo é comprar verdura pra semana inteira no sábado. Folha dura uns quatro dias. Compra pra metade da semana e deixa cenoura, abobrinha e chuchu pra outra metade, que aguentam mais.

Eu deixei essa lista pronta pra levar no celular. Quem quiser, eu mando.` },
      ],
    },
    contabilidade: {
      perfil: { nome: 'Rafael Teste', email: 'rafael@example.com', instagram: 'rafael.contador.teste', quem: 'Sou contador e só atendo médicos.', empresa: 'Escritório de contabilidade pra médicos que dão plantão e atendem em clínica. Abro a empresa, cuido dos impostos e aviso antes de vencer.',
        publico: 'Médicos com até dez anos de formados, que recebem de vários lugares ao mesmo tempo e não têm tempo de olhar papel.', porque: 'Porque a minha irmã é médica e descobriu tarde que declarou errado por anos.', fortes: ['falo sem juridiquês', 'respondo rápido', 'sou organizado'], fracos: ['não sou engraçado', 'não gosto de aparecer de corpo inteiro', 'falo rápido demais'],
        personalidade: 'direto', referencias: semReferencias, negocio: { tem: true, esteira: 'Diagnóstico gratuito e mensalidade', ticket: 'R$ 450 por mês', produtos: 'Mensalidade de contabilidade pra médico com empresa: notas, impostos, folha e a declaração de imposto de renda da pessoa.' } },
      marca: { cores: [], fonte: null },
      carrosseis: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Plantão recebido como pessoa física e plantão recebido pela empresa: o que muda na prática', chamada: { para: 'seguir' } },
        { objetivo: 'vender', de: 'texto', chamada: { para: 'bio' }, texto: `Como funciona a mensalidade do escritório.

A gente atende só médico. Isso quer dizer que eu já sei o que é plantão, coparticipação, repasse de clínica e produtividade, e você não precisa explicar.

O que entra: abertura ou troca de contador, emissão das notas, cálculo e guia dos impostos do mês, folha se você tiver funcionário e a sua declaração de imposto de renda como pessoa. O que não entra: planejamento de investimento e discussão de contrato com hospital. Pra isso eu indico gente.

Como começa: você me manda os três últimos informes e a lista de onde recebe. Eu devolvo por escrito se vale ter empresa ou não. Se não valer, eu falo que não vale e você não paga nada.

Como fica o mês: até o dia 5 você me encaminha o que recebeu, pode ser print. Até o dia 10 as notas estão emitidas. A guia chega por WhatsApp com cinco dias de folga do vencimento.

Custa R$ 450 por mês, sem taxa de abertura e sem fidelidade.` },
        { objetivo: 'contato', de: 'tema', texto: 'Cinco papéis que todo médico devia guardar desde o primeiro plantão', chamada: { para: 'comentar', palavra: 'PLANTAO' } },
      ],
    },
    plantas: {
      perfil: { nome: 'Bia Teste', email: 'bia@example.com', instagram: 'mato.da.bia.teste', quem: 'Tenho uma lojinha de plantas de bairro e converso com elas.', empresa: 'Loja de plantas pra apartamento, com entrega no bairro e troca se a planta morrer no primeiro mês.',
        publico: 'Gente que mora em apartamento pequeno, já matou um cacto e acha que tem a mão ruim.', porque: 'Porque a planta mudou a minha casa num ano ruim e eu quis isso pros outros.', fortes: ['conto história', 'conheço cada planta da loja', 'rio de mim mesma'], fracos: ['falo demais', 'esqueço de postar', 'não entendo de câmera'],
        personalidade: 'divertido', referencias: semReferencias, negocio: { tem: true, esteira: 'Planta avulsa, kit e assinatura', ticket: 'R$ 120', produtos: 'Kit Primeira Planta: uma jiboia, um vaso com furo, terra e um cartão com os cuidados. Assinatura: uma planta nova por mês.' } },
      marca: { cores: ['#d9482b'], fonte: null },
      carrosseis: [
        { objetivo: 'ensinar', de: 'texto', chamada: { para: 'salvar' }, texto: `Você não matou a planta por falta de água. Quase sempre foi por excesso.

Aqui na loja eu peço pra pessoa me contar como cuidava. "Eu regava todo dia um pouquinho." Pronto, já sei. A raiz ficou no molhado, apodreceu, e a folha amarelou. Aí a pessoa viu a folha amarela, achou que era sede e deu mais água.

O teste é o dedo. Enfia até a segunda dobra. Saiu com terra grudada: espera. Saiu limpo e seco: rega.

E quando regar, rega de verdade, até escorrer pelo furo. Depois joga fora a água do pratinho. Vaso sem furo é banheira.

Folha amarela e mole é água demais. Folha seca e crocante na ponta é água de menos ou ar seco. Folha esticada, comprida e pálida é planta procurando luz.

Se já deu ruim: tira do vaso, corta a raiz preta e mole, põe em terra seca nova e deixa quieta uma semana. Metade das vezes volta. A outra metade vira história.` },
        { objetivo: 'vender', de: 'tema', texto: 'Pra quem é o Kit Primeira Planta e o que vem dentro', chamada: { para: 'bio' } },
        { objetivo: 'contato', de: 'tema', texto: 'Qual planta combina com o canto mais escuro da sua casa', chamada: { para: 'comentar', palavra: 'CANTO' } },
      ],
    },
  };
}

async function aceite() {
  const { criarServidor } = await import('../serve.mjs'), { loadConfig, MOTOR } = await import('../config.mjs');
  const { salvarPerfil } = await import('../lib/cerebro.mjs'), { BancoDeIdeias } = await import('../lib/banco-de-ideias.mjs');
  const opcao = nome => { const i = process.argv.indexOf(nome); return i < 0 ? null : process.argv[i + 1]; };
  const falso = process.argv.includes('--falso'), base = path.resolve(opcao('--pasta') || fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-aceite-'))), todas = pessoas(), so = opcao('--so')?.split(',') || Object.keys(todas);
  fs.mkdirSync(base, { recursive: true }); console.log(`Resultados em ${base}`);
  const quando = () => new Date().toLocaleTimeString('pt-BR'), min = ms => (ms / 60000).toFixed(1).replace('.', ',') + ' min', dizer = (quem, t) => console.log(`${quando()} ${quem}: ${t}`);
  // What was already there when the script goes on from an earlier run.
  const lerJSON = (arq, senao) => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return senao; } };

  async function umaPessoa(nome) {
    const { perfil, marca, carrosseis } = todas[nome], dados = path.join(base, nome), registro = path.join(dados, 'chamadas.jsonl'), arqAndamento = path.join(dados, 'aceite.json');
    fs.mkdirSync(dados, { recursive: true });
    const claude = falso ? { comando: process.execPath, antes: [path.join(RAIZ, 'tests/fixtures/claude-falso.mjs')] } : { comando: 'claude', antes: [] };
    if (falso) { const i = path.join(dados, 'skills', MOTOR, 'referencias'); fs.mkdirSync(i, { recursive: true }); fs.writeFileSync(path.join(i, 'estilo-de-carrossel.md'), '# estilo'); }
    const config = loadConfig({ OFC_DATA: dados, OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([AQUI, '--contar', registro, claude.comando, JSON.stringify(claude.antes)]), ...(falso ? { OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina') } : {}) });
    salvarPerfil(path.join(dados, 'cerebro'), perfil); new BancoDeIdeias(dados).salvarPastas([{ nome: 'Geral', sobre: '' }]);
    const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false });
    await new Promise(r => app.server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${app.server.address().port}`, pedir = async (metodo, caminho, corpo, cabecalho = { 'content-type': 'application/json' }) => {
      const r = await fetch(url + caminho, { method: metodo, headers: { 'x-oficina': '1', ...cabecalho }, body: corpo === undefined ? undefined : Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo) }), j = await r.json();
      if (!r.ok) throw new Error(`${caminho}: ${j.erro}`); return j;
    };
    const andamento = lerJSON(arqAndamento, { estilo: null, carrosseis: [] }), anotar = () => fs.writeFileSync(arqAndamento, JSON.stringify(andamento, null, 2));
    const vivo = setInterval(() => {}, 1000);
    try {
      app.iniciar();
      if (!andamento.estilo) {
        await pedir('POST', '/api/marca', marca);
        const pastaDeFotos = nome === 'plantas' && opcao('--fotos-de-plantas');
        if (pastaDeFotos) for (const f of fs.readdirSync(pastaDeFotos).filter(x => x.endsWith('.jpg')).sort()) await pedir('POST', '/api/fotos', fs.readFileSync(path.join(pastaDeFotos, f)), { 'content-type': 'application/octet-stream', 'x-nome-arquivo': encodeURIComponent(f) });
        andamento.estilo = { id: (await pedir('POST', '/api/estilos-de-carrossel', { nome: '' })).id, inicio: Date.now(), ms: null }; anotar();
      }
      // The first carousel is asked right after the style, as whoever is in a hurry does; the others wait their turn.
      // One carousel again, with the same style: --refazer 2
      const denovo = Number(opcao('--refazer')) - 1; if (andamento.carrosseis[denovo]) { const { id } = await pedir('POST', '/api/carrosseis', carrosseis[denovo]); andamento.carrosseis[denovo] = { id, objetivo: carrosseis[denovo].objetivo, de: carrosseis[denovo].de, inicio: Date.now(), ms: null, passos: [] }; anotar(); }
      const pedidos = process.argv.includes('--so-estilos') ? [] : carrosseis;
      for (let i = andamento.carrosseis.length; i < pedidos.length; i++) { const { id } = await pedir('POST', '/api/carrosseis', carrosseis[i]); andamento.carrosseis.push({ id, objetivo: carrosseis[i].objetivo, de: carrosseis[i].de, inicio: Date.now(), ms: null, passos: [] }); anotar(); }
      if (process.argv.includes('--refazer-legendas')) for (const c of andamento.carrosseis) await pedir('POST', `/api/carrosseis/${encodeURIComponent(c.id)}/legendas`, {});
      const erros = new Map();
      for (;;) {
        await new Promise(r => setTimeout(r, falso ? 200 : 2000));
        const e = app.desenhista.banco.estilo(andamento.estilo.id), r = e?.rascunho, fichas = andamento.carrosseis.map(c => app.orquestrador.store.carregar(c.id));
        if (r?.estado === 'pra-ver') { app.desenhista.aprovar(e.id); andamento.estilo.ms = Date.now() - andamento.estilo.inicio; andamento.estilo.nome = app.desenhista.banco.estilo(e.id).nome; andamento.estilo.vezes = r.feitas; anotar(); dizer(nome, `estilo "${andamento.estilo.nome}" pronto em ${min(andamento.estilo.ms)}, desenhado ${r.feitas} vez(es)`); }
        // One automatic "Tentar de novo" for each thing that stops, as a person would do; the second time it stays as an error.
        const parou = (chave, mensagem, tentar) => { const n = erros.get(chave) || 0; if (n > 1) return true; erros.set(chave, n + 1); dizer(nome, `${chave} parou: ${mensagem}`); if (n) { (andamento.erros ||= []).push({ chave, mensagem }); erros.set(chave, 2); anotar(); return true; } (andamento.tentativas ||= []).push({ chave, mensagem }); anotar(); tentar(); return false; };
        let desistir = r?.estado === 'erro' && parou('estilo', r.erro, () => app.desenhista.tentar(e.id)), prontos = 0;
        fichas.forEach((f, i) => {
          const c = andamento.carrosseis[i], ultimo = c.passos.at(-1);
          if (ultimo?.etapa !== f.etapa) { c.passos.push({ etapa: f.etapa, em: Date.now() }); anotar(); dizer(nome, `carrossel ${i + 1} (${c.objetivo}): ${f.etapa}`); }
          if (f.etapa === 'aprovacao-pacote') { if (!c.ms) { c.ms = Date.now() - c.inicio; anotar(); } prontos++; }
          else if (f.erro && parou(c.id, f.erro.mensagem, () => app.orquestrador.evento(c.id, { tipo: 'tentar-de-novo' }))) prontos++;
        });
        if ((prontos === fichas.length && app.desenhista.banco.estilo(andamento.estilo.id)?.versao) || desistir) break;
      }
      // What the person would see at the approval: the pictures in order, the texts, the captions and the marks.
      for (const [i, c] of andamento.carrosseis.entries()) {
        const f = app.orquestrador.store.carregar(c.id); if (f.etapa !== 'aprovacao-pacote') continue;
        const v = await pedir('GET', `/api/carrosseis/${encodeURIComponent(c.id)}`), destino = path.join(base, 'prontos', nome, `${i + 1}-${c.objetivo}`);
        fs.rmSync(destino, { recursive: true, force: true }); fs.mkdirSync(destino, { recursive: true });
        app.carrosseis.arquivos(c.id).forEach((a, n) => fs.copyFileSync(a, path.join(destino, `slide-${String(n + 1).padStart(2, '0')}.png`)));
        fs.writeFileSync(path.join(destino, 'carrossel.json'), JSON.stringify({ tema: f.tema, objetivo: c.objetivo, chamada: v.chamada, recado: v.recado, slides: v.slides.map(s => ({ tipo: s.tipo, campos: s.campos, foto: s.foto, desenho: s.desenho, avisos: s.avisos })), postagem: f.postagem }, null, 2));
        Object.assign(c, { slides: v.slides.length, avisos: v.slides.reduce((n, s) => n + s.avisos.length, 0), medicao: app.carrosseis.ler(c.id).medicao });
      }
      const v = app.desenhista.aprovado(andamento.estilo.id); if (v) { const d = path.join(base, 'prontos', nome, 'estilo'); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(v.pasta, d, { recursive: true }); }
      anotar();
    } finally { clearInterval(vivo); await app.fechar(); }
    return nome;
  }

  const fins = await Promise.allSettled(so.map(umaPessoa));
  let ruim = false; const linhas = ['| Perfil | O quê | Pronto em | Chamadas | Entrada | Do cache | Saída | A preço de tabela |', '|---|---|---|---|---|---|---|---|'];
  for (const [i, nome] of so.entries()) {
    if (fins[i].status === 'rejected') { ruim = true; console.error(`${nome}:`, fins[i].reason); }
    const a = lerJSON(path.join(base, nome, 'aceite.json'), { carrosseis: [] }); let chamadas = [];
    try { chamadas = fs.readFileSync(path.join(base, nome, 'chamadas.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch {}
    const linha = (oque, ms, l) => { const s = k => l.reduce((n, c) => n + (c[k] || 0), 0); linhas.push(`| ${nome} | ${oque} | ${ms ? min(ms) : 'não ficou pronto'} | ${l.length} | ${s('entrada')} | ${s('doCache')} | ${s('saida')} | US$ ${s('dolares').toFixed(2)} |`); };
    if (a.estilo) linha(`estilo ${a.estilo.nome || ''}`, a.estilo.ms, chamadas.filter(c => c.onde.startsWith('estilos-carrossel')));
    for (const c of a.carrosseis) { linha(`${c.objetivo} (${c.de}), ${c.slides || 0} slides, ${c.avisos ?? '-'} aviso(s)`, c.ms, chamadas.filter(x => x.onde.split(path.sep).includes(c.id))); if (!c.ms) ruim = true; }
    const outras = chamadas.filter(c => !c.onde.startsWith('estilos-carrossel') && !a.carrosseis.some(x => c.onde.split(path.sep).includes(x.id))); if (outras.length) linha('fotos e o resto', 1, outras);
    for (const e of [...(a.tentativas || []), ...(a.erros || [])]) linhas.push(`| ${nome} | parou: ${e.mensagem} | | | | | | |`);
  }
  fs.writeFileSync(path.join(base, 'resumo.md'), linhas.join('\n') + '\n'); console.log('\n' + linhas.join('\n'));
  process.exit(ruim ? 1 : 0);
}
