// Test fixture: stands in for `claude`. Never touches the network.
// The request comes through stdin, like in the real one.
// Edição: reads the /oficina-de-conteudo-motor command and writes edit/estado.json in cwd.
// Postagem, Pesquisa, Roteiro, Análise e Resumo da semana: answer by the room named in the prompt (OFC_TEST_POSTAGEM / _PESQUISA / _ROTEIRO / _ANALISE / _RESUMO / _ESTRATEGIA override).
// O ramo do resumo vem antes do da Análise: o prompt do resumo também diz "sala de ANÁLISE".
import fs from 'node:fs';
import path from 'node:path';
import { comFrases } from './paginas.mjs';
const args = process.argv.slice(2);
const val = f => { const i = args.indexOf(f); return i < 0 ? null : args[i + 1]; };
// sem-ler: gone before reading what it was asked.
if (process.env.OFC_TEST_MODO === 'sem-ler') process.exit(1);
let prompt = ''; for await (const parte of process.stdin.setEncoding('utf8')) prompt += parte;
if (process.env.OFC_TEST_LOG) fs.appendFileSync(process.env.OFC_TEST_LOG, JSON.stringify({ args, entrada: prompt, cwd: process.cwd() }) + '\n');
const emit = e => process.stdout.write(JSON.stringify(e) + '\n');
emit({ type: 'system', subtype: 'init', session_id: val('--session-id') || val('--resume') || 'x' });
const modo = process.env.OFC_TEST_MODO || 'ok';
// sem-conversa: the old conversation is gone (what Claude Code answers to --resume after it was cleaned up).
if (modo === 'sem-conversa' && val('--resume')) { emit({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['No conversation found with session ID: ' + val('--resume')] }); process.exit(1); }
if (modo === 'sem-resultado') process.exit(0);
if (modo === 'limite') { emit({ type: 'result', subtype: 'success', is_error: true, result: 'Claude AI usage limit reached|1790000000' }); process.exit(1); }
// lento: grava o próprio PID em OFC_TEST_PID e fica rodando (pra testar o fechamento da Oficina).
if (modo === 'lento') { if (process.env.OFC_TEST_PID) fs.writeFileSync(process.env.OFC_TEST_PID, String(process.pid)); setTimeout(() => {}, 120000); }
const cmd = modo === 'lento' ? null : prompt.match(/^\/oficina-de-conteudo-motor (\S+)/m)?.[1];
if (modo === 'lento') { /* sem resposta */ } else if (cmd) {
  const edit = path.join(process.cwd(), 'edit'); fs.mkdirSync(edit, { recursive: true });
  const etapa = { PREPARAR: 'aguardando-escolhas', ESCOLHAS_PRONTAS: 'revisao', 'REVISAR:': 'revisao', EXPORTAR: 'exportado', CRIAR_ESTILO: 'estilo-pronto', CRIAR_ESTILO_CARROSSEL: 'estilo-pronto', CORRIGIR_ESTILO_CARROSSEL: 'estilo-pronto' }[cmd];
  const estado = modo === 'erro' ? { etapa: 'erro', erro: 'Falta instalar o FFmpeg', progresso: 0, mensagem: '' }
    : { etapa, progresso: 1, mensagem: 'ok', erro: null };
  // OFC_TEST_ANDAR: a JSON file with { passo, passos, progresso, mensagem }. While it is there the edit goes on, saying what the file says.
  const andar = process.env.OFC_TEST_ANDAR;
  for (let antes = ''; andar && cmd !== 'PREPARAR' && fs.existsSync(andar); await new Promise(r => setTimeout(r, 60))) {
    let agora = ''; try { agora = fs.readFileSync(andar, 'utf8'); JSON.parse(agora); } catch { continue; } // caught in the middle of a write
    if (agora !== antes) fs.writeFileSync(path.join(edit, 'estado.json'), JSON.stringify({ etapa: 'editando', erro: null, ...JSON.parse(antes = agora) }));
  }
  if (modo === 'corrompido') fs.writeFileSync(path.join(edit, 'estado.json'), '{');
  else if (modo !== 'sem-estado') fs.writeFileSync(path.join(edit, 'estado.json'), JSON.stringify(estado));
  // OFC_TEST_CONTEXTO: what the engine would have found out about the recording (orientation, formats, looks).
  if (cmd === 'PREPARAR') fs.writeFileSync(path.join(edit, 'painel-contexto.json'), process.env.OFC_TEST_CONTEXTO || '{}');
  if (cmd === 'ESCOLHAS_PRONTAS') fs.writeFileSync(path.join(edit, 'plano.md'), '# Plano\n\n## Ajustes da revisão\n- **[gosto]** Legenda 10% maior\n- **[deste vídeo]** corta a tosse\n');
  // sem-estilo: says it is done and leaves nothing.
  if (cmd === 'CRIAR_ESTILO' && modo !== 'sem-estilo') {
    const pedido = JSON.parse(fs.readFileSync(path.join(edit, 'pedido-de-estilo.json'), 'utf8'));
    fs.writeFileSync(path.join(edit, 'estilo.md'), `# Nome do motor\n\nResumo: Cortes secos com letra amarela.\n\nCombina com: todos.\n\n## A ideia\n\nRápido e direto, com a palavra forte em amarelo.\n\n## Papéis\n\n| Papel | Valor |\n|---|---|\n| Cor de destaque | #F7C948 |\n| Fundo das telas gráficas | #15161A |\n`);
    fs.writeFileSync(path.join(edit, 'estilo.json'), process.env.OFC_TEST_ESTILO ?? JSON.stringify({ nome: 'Cortes secos', resumo: 'Cortes secos com letra amarela.', formato: pedido.formatos.at(-1)?.id, cores: { fundo: '#15161a', destaque: '#F7C948', texto: '#FFFFFF' }, regras: ['Corte a cada 2 segundos', '- Legenda com 2 palavras por vez'] }));
  }
  if (/_ESTILO_CARROSSEL$/.test(cmd) && modo !== 'sem-estilo') fs.cpSync(path.join(import.meta.dirname, 'estilo-de-carrossel'), path.join(edit, 'estilo'), { recursive: true });
  // sem-mp4 / sem-resumo / sem-transcricao: a exportação diz "exportado" mas não deixa o arquivo.
  // OFC_TEST_MP4: a real video, for the previews (the smoke test makes one with FFmpeg).
  if (cmd === 'EXPORTAR' && modo !== 'sem-mp4') { if (process.env.OFC_TEST_MP4) fs.copyFileSync(process.env.OFC_TEST_MP4, path.join(edit, 'final.mp4')); else fs.writeFileSync(path.join(edit, 'final.mp4'), 'mp4'); }
  if (cmd === 'EXPORTAR') fs.writeFileSync(path.join(edit, 'cores.json'), JSON.stringify({ fundo: '#15161A', destaque: '#D9822B', texto: '#FFFFFF' }));
  if (cmd === 'EXPORTAR' && modo !== 'sem-resumo') fs.writeFileSync(path.join(edit, 'resumo.md'), '# Resumo do vídeo\nTema: teste');
  if (cmd === 'EXPORTAR' && modo !== 'sem-transcricao') fs.writeFileSync(path.join(edit, 'transcricao.md'), 'Eu vendia bolo no balcão e perdia encomenda.\n\nAí passei a anotar cada pedido num caderno. Em um ano foram 300 bolos.\n');
  // sem-resultado-feito: gravou o estado certo e saiu sem a mensagem final.
  if (modo !== 'sem-resultado-feito') emit({ type: 'result', subtype: 'success', result: 'feito' });
} else if (/^Você é o CHEFE da Oficina de Conteúdo\. O dono quer mudar/.test(prompt)) {
  // The strategy of the month; an adjustment comes back with another focus. It comes before the rooms: the person may paste anything in there.
  const foco = /^## O que ele quer diferente/m.test(prompt) ? 'Vender pelo WhatsApp com conversas curtas' : 'Vender mais pelo WhatsApp';
  emit({ type: 'result', subtype: 'success', result: process.env.OFC_TEST_ESTRATEGIA ?? JSON.stringify({ foco, mais: ['Conversas de venda contadas do começo ao fim'], menos: ['Dicas de ferramenta'], assuntos: ['O cliente que some depois do preço', 'Como responder quando dizem que está caro', 'O áudio longo que ninguém ouve'] }) });
} else if (/^CARROSSEL: /.test(prompt)) {
  // Each prompt lists its slides as one JSON per line. OFC_TEST_CARROSSEL: { "ESCREVER": answer, … } overrides.
  const marca = /^CARROSSEL: (\w+)/.exec(prompt)[1], lista = prompt.split('\n').flatMap(l => { try { const x = l.startsWith('{"id":') && JSON.parse(l); return x ? [x] : []; } catch { return []; } });
  const palavra = /comentar a palavra (\S+)/.exec(prompt)?.[1], novos = [{ tipo: 'capa', campos: { titulo: 'Título escrito', apoio: 'Um jeito simples de começar' } }, { tipo: 'lista', campos: { titulo: 'O que separar antes', itens: ['O que tem data', 'O que só você faz', 'O que pode esperar'] } },
    { tipo: 'numero', campos: { numero: '1', titulo: 'lista só, no mesmo lugar', texto: 'Papel ou celular, tanto faz.' } }, { tipo: 'passos', campos: { titulo: 'Como fazer', passos: ['Escreva tudo', 'Risque o que não é seu', 'Marque a hora do resto'] } },
    { tipo: 'frase', campos: { frase: 'Agenda cheia não quer dizer semana boa.', autor: '' } }, { tipo: 'chamada', campos: { titulo: 'Quer o modelo que eu uso?', texto: '', acao: palavra ? `Comente ${palavra}` : 'Siga o perfil' } }];
  const alvo = /^Slides pra mexer: (.*)$/m.exec(prompt)?.[1].split(', '), dele = lista.filter(x => !alvo || alvo.includes(x.id)), mexer = (x, texto) => ({ id: x.id, campos: { ...x.campos, [x.tipo === 'frase' ? 'frase' : x.tipo === 'tweet' ? 'texto' : 'titulo']: texto } });
  // A Tweet: the story of the four facts below, in six slides. The call asks for what the request says, whatever it is.
  const pede = /pede uma coisa só: (.+?)\./.exec(prompt)?.[1] ?? 'seguir o perfil', tweets = ['Uma confeiteira perdeu **metade dos pedidos** num mês.\n\nO que ela fez depois cabe num caderno.', 'Em 2019 ela vendia bolo **no balcão**.\n\nEsperava o cliente entrar. E ele parou de entrar.', 'Aí ela passou a anotar **cada encomenda** num caderno.\n\nRepare no que apareceu ali:', 'Em um ano, foram **300 bolos** por encomenda.\n\nE a lição está no caderno, antes do bolo.', 'Quem anota o pedido sabe **o que vai vender**.\n\nNa sua semana, qual pedido ficou só na cabeça?', `Quer mais histórias assim? **O convite** é este: ${pede}.`].map(texto => ({ campos: { texto } }));
  const apontados = new Set([...prompt.matchAll(/^- (s\d+): “/gm)].map(x => x[1])); // the check of the pages sends every slide, and says which ones are wrong
  const imagens = [...prompt.matchAll(/^- (?:(f\d+) \(|s\d+: (web-[0-9a-f]{12}),)/gm)].slice(0, 3).map(x => x[1] || x[2]);
  const outraVez = /^## Histórias que ele já contou/m.test(prompt), sapateiro = ['Um sapateiro fechou a loja em 2021.', 'Ele devia três aluguéis.', 'Passou a buscar o sapato na casa do cliente.', 'No primeiro mês consertou 40 pares.', 'Em 2023 abriu a loja de novo.', 'Hoje atende 5 bairros.'];
  // The same carousel in the other look: one slide for each one on the screen, which it names in "de".
  const juntos = x => Object.values(x.campos).flat().filter(Boolean).join('\n\n'), curto = (x, n) => juntos(x).replaceAll('**', '').replace(/\s+/g, ' ').slice(0, n), fim = lista.length - 1;
  const emTweet = () => lista.map((x, i) => ({ de: [x.id], ...(i === fim ? tweets.at(-1) : { campos: { texto: juntos(x) } }) })), emEstilo = () => lista.map((x, i) => ({ de: [x.id], ...(i === 0 ? { tipo: 'capa', campos: { titulo: curto(x, 60) } } : i === fim ? novos.at(-1) : { tipo: 'frase', campos: { frase: curto(x, 160) } }) }));
  const apurados = ['Uma confeiteira vendia bolo no balcão em 2019.', 'Ela perdeu metade dos pedidos num mês.', 'Passou a anotar cada encomenda num caderno.', 'Em um ano vendeu 300 bolos por encomenda.'].map((fato, i) => ({ fato, trecho: fato, link: `https://jornal.example.com/confeiteira-${i + 1}`, pagina: 'Jornal de teste' }));
  const r = { CONVERTER: { slides: /em formato de tweet/.test(prompt) ? emTweet() : emEstilo() }, APURAR: outraVez ? { achou: !/^- Um sapateiro/m.test(prompt), historia: 'Um sapateiro passou a buscar o sapato na casa do cliente.', responde: 'é a loja que quase fechou', quem: 'um sapateiro', queria: 'manter a loja', obstaculo: 'ele devia três aluguéis', fez: 'foi buscar o sapato em casa', porque: 'quem não ia até a loja passou a ser cliente', fim: 'deu certo', provas: { queria: [1], obstaculo: [2], fez: [3], fim: [4] }, candidatas: ['O sapateiro.', 'A costureira.', 'O padeiro.'], fatos: sapateiro.map((fato, i) => ({ ...apurados[0], fato, trecho: fato, link: `https://jornal.example.com/sapateiro-${i + 1}` })) } : { achou: true, historia: 'Uma confeiteira trocou o balcão pela encomenda e vendeu mais.', responde: 'é a encomenda que se perde', quem: 'uma confeiteira', queria: 'viver do bolo', obstaculo: 'perdeu metade dos pedidos', fez: 'anotou cada encomenda num caderno', porque: 'o caderno mostrou o que vendia', fim: 'deu certo', provas: { queria: [1], obstaculo: [2], fez: [3], fim: [4] }, gesto: 'anotar o pedido na hora', candidatas: ['A confeiteira.', 'O sapateiro.', 'A costureira.'], fatos: apurados }, ESCREVER: { slides: !/em formato de tweet/.test(prompt) ? novos : /sapateiro/.test(prompt) ? tweets.with(0, { campos: { texto: 'Um sapateiro fechou a loja **em 2021**.\n\nQuem salvou foi a bicicleta.' } }) : tweets, ...(/"plano": \{/.test(prompt) && { virada: 4, tarefa: { slide: 5, frase: 'Na sua semana, qual pedido ficou só na cabeça?' }, plano: { pergunta: 'O que tinha no caderno?', cenas: ['o balcão vazio', 'o caderno'], licao: 'anotar cada pedido', tarefa: 'anotar o próximo', fatosQueFicamDeFora: [] } }) }, BUSCAR: { slides: [] }, REVISAR: { slides: lista.filter(x => x.campos.titulo === 'Título escrito' || x.campos.texto === tweets[0].campos.texto).map(x => mexer(x, x.tipo === 'tweet' ? x.campos.texto.replace('num mês', 'em um mês') : 'Título revisado')) },
    MUDAR: { slides: dele.slice(0, 1).map(x => mexer(x, 'Texto mudado')), arte: [], doEstilo: null }, ENCURTAR: { slides: dele.map(x => mexer(x, 'Curto')) }, CORRIGIR: { slides: dele.map(x => (!apontados.size || apontados.has(x.id) ? mexer(x, 'Corrigido') : x)) },
    ARTE: { slides: [lista[0]?.tipo === 'tweet' ? { id: lista[0].id, imagens: imagens.slice(0, 1), opcoes: imagens.slice(1) } : { id: lista[0]?.id, opcoes: imagens, ajustes: {} }] }, OLHAR: { problemas: [] }, ESCOLHER: { slides: [] }, CONFERIR: { problemas: [], naoAbriu: [] }, LEGENDAS: { legendas: [] } }[marca];
  const resposta = JSON.parse(process.env.OFC_TEST_CARROSSEL || '{}')[marca] ?? r, dita = ['CONFERIR', 'LEGENDAS'].includes(marca) ? comFrases(prompt, resposta) : resposta;
  // OFC_TEST_ESPERAR: { "APURAR": file, … }: while the file is there, the answer does not come.
  for (const trava = JSON.parse(process.env.OFC_TEST_ESPERAR || '{}')[marca]; trava && fs.existsSync(trava);) await new Promise(ok => setTimeout(ok, 60));
  // A fact only counts when its page was opened, and the check has to open the ones the Oficina could not.
  const paginas = marca === 'APURAR' ? [resposta.fatos, resposta.fatosDeApoio].flatMap(l => l || []).map(f => f.link) : marca === 'CONFERIR' ? [...(prompt.split('## Páginas que a Oficina não conseguiu baixar')[1] || '').split('\n## ')[0].matchAll(/^- (https?:\/\/\S+)$/gm)].map(m => m[1]) : [];
  paginas.forEach((url, i) => { emit({ type: 'assistant', message: { content: [{ type: 'tool_use', id: `t${i}`, name: 'WebFetch', input: { url } }] } }); emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `t${i}`, content: 'ok' }] } }); });
  emit({ type: 'result', subtype: 'success', result: JSON.stringify(dita) });
} else if (/^Você cuida das fotos/.test(prompt)) {
  emit({ type: 'result', subtype: 'success', result: JSON.stringify({ fotos: [...prompt.matchAll(/^- (f\d+): /gm)].map(x => ({ id: x[1], descricao: 'Mesa de madeira vista de cima, com luz da janela.' })) }) });
} else if (/RESUMO DA SEMANA/.test(prompt)) {
  const texto = process.env.OFC_TEST_RESUMO ?? JSON.stringify({ melhor: 'Post A', pior: 'Post B', padrao: 'Ganchos com número', sugestao: 'Fale de preços' });
  emit({ type: 'result', subtype: 'success', result: texto });
// The idea bank's prompts name the same rooms: they come before the generic ones.
} else if (/PASTAS DE CONTEÚDO/.test(prompt)) {
  const texto = process.env.OFC_TEST_PASTAS ?? JSON.stringify({ pastas: [{ nome: 'Vendas com IA', sobre: 'Como vender mais' }, { nome: 'Mentalidade', sobre: 'O que eu penso' }, { nome: 'Família e rotina', sobre: 'Minha vida' }] });
  emit({ type: 'result', subtype: 'success', result: texto });
} else if (/REFAÇA A IDEIA/.test(prompt)) {
  emit({ type: 'result', subtype: 'success', result: JSON.stringify({ ideia: 'Ideia refeita', abertura: 'Abertura refeita', referencia: 'mesma', porQueDeuCerto: 'Continua valendo.', porQueServe: 'Agora do seu jeito.' }) });
} else if (/sala de PESQUISA/.test(prompt) && /IDEIAS de vídeo/.test(prompt)) {
  const ideias = [1, 2, 3].map(n => ({ pasta: 0, ideia: `Ideia de teste ${n}`, abertura: `Abertura de teste ${n}`,
    referencia: { titulo: `Referência ${n}`, url: `https://example.com/i${n}`, plataforma: 'instagram', criador: '@teste' }, sinal: ['Aparece copiado em outros perfis', '80k views', ''][n - 1], porQueDeuCerto: `Deu certo ${n}`, porQueServe: `Serve ${n}` }));
  emit({ type: 'result', subtype: 'success', result: process.env.OFC_TEST_IDEIAS ?? JSON.stringify({ ideias }) });
} else if (/ROTEIROS NOVOS/.test(prompt)) {
  emit({ type: 'result', subtype: 'success', result: JSON.stringify({ roteiros: [1, 2, 3].map(n => ({ titulo: `No estilo ${n}`, gancho: `Gancho ${n}`, desenvolvimento: ['Bloco'], cta: 'Comenta', duracaoSegundos: 40 })) }) });
} else if (/sala de PESQUISA/.test(prompt)) {
  const texto = process.env.OFC_TEST_PESQUISA ?? JSON.stringify({ referencias: [
    { titulo: 'Referência de teste 1', url: 'https://example.com/r1', plataforma: 'instagram', criador: '@teste', porQueFuncionou: 'Gancho com número logo no começo.', gancho: '3 erros que...' },
    { titulo: 'Referência de teste 2', url: 'https://example.com/r2', plataforma: 'tiktok', criador: '@outro', porQueFuncionou: 'História pessoal curta.', gancho: '' },
  ] });
  emit({ type: 'result', subtype: 'success', result: texto });
} else if (/Roteiros pra escrever: \d/.test(prompt)) {
  // As many as the request asks for, by the first angles of its list, numbered after the ones that exist: no two open with the same sentence.
  const quantos = Number(/Roteiros pra escrever: (\d)/.exec(prompt)[1]), livres = [...prompt.split('## Ângulos')[1].matchAll(/^- ([a-z]+): /gm)].map(m => m[1]).slice(0, quantos);
  const nome = (que, n) => (n ? `${que} de teste ${n + 1}` : `${que} de teste`), roteiros = livres.map((angulo, i) => ({ angulo, titulo: nome('Roteiro', i + 3 - quantos), gancho: nome('Gancho', i + 3 - quantos), desenvolvimento: ['Bloco um', 'Bloco dois', 'Bloco três'], cta: 'Comenta EU', duracaoSegundos: 45 }));
  emit({ type: 'result', subtype: 'success', result: JSON.stringify({ roteiros }) });
} else if (/sala de ROTEIRO/.test(prompt)) {
  const texto = process.env.OFC_TEST_ROTEIRO ?? JSON.stringify({ titulo: 'Roteiro de teste', gancho: 'Gancho de teste', desenvolvimento: ['Bloco um', 'Bloco dois', 'Bloco três'], cta: 'Comenta EU', duracaoSegundos: 45 });
  emit({ type: 'result', subtype: 'success', result: texto });
} else if (/sala de ANÁLISE/.test(prompt)) {
  const texto = process.env.OFC_TEST_ANALISE ?? JSON.stringify({ resumo: 'Foi bem no gancho.', funcionou: ['Gancho com número'], melhorar: ['Final mais curto'], aprendizado: 'Comece com um número e corte o final.', nota: 4 });
  emit({ type: 'result', subtype: 'success', result: texto });
} else {
  // "de novo a legenda" = one caption being rewritten; otherwise three, with different angles.
  const uma = /de novo a legenda/.test(prompt), hashtags = ['#ia', '#reels'];
  const opcoes = uma ? [{ angulo: 'Refeita', titulo: 'Título refeito', legenda: 'Legenda refeita', hashtags }]
    : [['Direto ao ponto', 'Legenda de teste'], ['Conta a história', 'Legenda que conta a história'], ['Pergunta', 'Legenda que pergunta?']].map(([angulo, legenda], i) => ({ angulo, titulo: `Título ${i + 1}`, legenda, hashtags }));
  const texto = process.env.OFC_TEST_POSTAGEM ?? JSON.stringify({ opcoes, horario: '2099-01-01T18:00:00-03:00', motivoHorario: 'fim de tarde' });
  emit({ type: 'result', subtype: 'success', result: texto });
}
