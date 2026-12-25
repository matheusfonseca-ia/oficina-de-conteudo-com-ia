// What the acceptance of the angles and of the strategy (aceite-estrategia.mjs) leaves to be read. Pure: from what each step kept (`resultados`, by the
// name of the step) to the text of every file, so whatever is written always has everything done so far, also in earlier runs.
import { ANGULOS, nomeDoAngulo } from '../lib/angulos.mjs';
import { nomeDoMes } from '../lib/mes-da-estrategia.mjs';
import { planoEmTexto } from '../lib/plano-do-mes.mjs';

export const min = ms => `${(ms / 60000).toFixed(1).replace('.', ',')} min`;
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b), juntar = partes => `${partes.filter(Boolean).join('\n\n')}\n`;
const bloco = t => `\`\`\`text\n${t.trimEnd()}\n\`\`\``, celula = t => String(t ?? '').replace(/\s+/g, ' ').replaceAll('|', '\\|').trim(), citar = t => String(t).split('\n').map(l => `> ${l}`.trimEnd()).join('\n');
const tabela = (cabeca, linhas) => [cabeca, cabeca.map(() => '---'), ...linhas].map(l => `| ${l.map(celula).join(' | ')} |`).join('\n');
export function slug(tema) {
  const inteiro = tema.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return inteiro.length <= 50 ? inteiro : inteiro.slice(0, 51).replace(/-[^-]*$/, '');
}

// ---- the angles ----
const umRoteiro = ({ angulo, roteiro: r }, titulo = nomeDoAngulo(angulo)) => juntar([`### ${titulo}${ANGULOS[angulo] ? ` (${ANGULOS[angulo].pra.toLowerCase()})` : ''}`, `**${r.titulo}**${r.duracaoSegundos ? `, ${r.duracaoSegundos} s` : ''}`,
  `**Gancho:** ${r.gancho}`, r.desenvolvimento.map((b, i) => `${i + 1}. ${b}`).join('\n'), `**Chamada:** ${r.cta || '(sem chamada)'}`]).trimEnd();
const roteiros = l => l.map((r, i) => umRoteiro(r, `${i + 1}. ${nomeDoAngulo(r.angulo)}`)).join('\n\n');
const HISTORIA = { pode: 'Pode ter "História": o perfil conta um acontecimento que ela viveu.', limite: 'No limite: o perfil conta uma lembrança, e não um acontecimento. Se vier "História", veja se ela inventou alguma coisa.', nao: 'Não pode ter "História": o perfil não conta nenhum acontecimento que o dono viveu.' };
const daReferencia = r => r && [`${r.titulo} (${r.url}), de ${r.criador}`, `Por que deu certo: ${r.porQueDeuCerto}`, `Sinal: ${r.sinal || '(nenhum)'}`].join('\n\n');
const daIdeia = x => [`# ${x.tema}`, `Quem grava: ${x.pessoa}. ${x.abertura ? `Abertura que veio com a ideia: "${x.abertura}"` : 'Ideia escrita pela pessoa.'}`, `## Referência\n\n${daReferencia(x.referencia) || 'Nenhuma.'}`,
  `## O que o perfil conta\n\n${Object.entries({ Quem: x.perfil.quem, 'O que faz': x.perfil.empresa, Público: x.perfil.publico, 'Por que faz': x.perfil.porque }).map(([k, v]) => `- **${k}:** ${v}`).join('\n')}\n\n${HISTORIA[x.historia]}`];

// ---- the strategy ----
const post = p => `"${p.nome}", ${p.views.toLocaleString('pt-BR')} visualizações${p.vezes ? `, ${p.vezes.toLocaleString('pt-BR')}x a mediana dos outros` : ''}`;
const doResumo = r => [`- Postou: ${r.postados}`, `- Ficou pronto: ${r.prontos}`, ...(r.temNumeros ? [`- Posts com números lidos: ${r.medidos} (comparados ${r.marco === '7d' ? '7 dias' : '48 horas'} depois de publicados)`, r.melhor && `- Foi melhor: ${post(r.melhor)}`, r.pior && `- Foi pior: ${post(r.pior)}`] : ['- Nenhum número lido'])].filter(Boolean).join('\n');
const PARTES = { foco: 'o foco', mais: 'o "mais disto"', menos: 'o "menos disto"', assuntos: 'os assuntos' };
const mudouNoPlano = (antes, depois) => Object.keys(PARTES).filter(k => !igual(antes[k], depois[k]));

// ---- the search ----
const CAMPOS = { Ideia: i => i.titulo, Abertura: i => i.abertura, Referência: i => `${i.referencia.titulo} (${i.referencia.url}), ${i.referencia.plataforma}, ${i.referencia.criador || 'sem perfil'}`,
  Sinal: i => i.sinal || (i.sinalJogadoFora ? `(vazio: a Oficina jogou fora "${i.sinalJogadoFora}")` : '(vazio)'), 'Por que deu certo': i => i.porQueDeuCerto, 'Por que serve': i => i.porQueServe, Objetivo: i => i.objetivo };
function ladoALado(antes, depois) {
  const quantas = Math.max(antes?.length ?? 0, depois?.length ?? 0), vazio = l => (l ? '' : 'ainda não rodou');
  return tabela(['', 'Antes da estratégia', 'Depois da estratégia'], Array.from({ length: quantas }, (_, n) => Object.entries(CAMPOS).map(([nome, de]) => [`**${n + 1}. ${nome}**`, ...[antes, depois].map(l => (l?.[n] ? de(l[n]) : vazio(l)))])).flat());
}

// → { 'angulos/1-….md': text, … }: only what has something to show.
export function montarArquivos(res) {
  const arquivos = {}, nome = x => `angulos/${x.n}-${slug(x.tema)}.md`;
  for (const x of Object.values(res).filter(r => r.tipo === 'ideia')) {
    const ajuste = Object.values(res).find(r => r.tipo === 'ajuste' && r.n === x.n), outros = Object.values(res).find(r => r.tipo === 'outros' && r.n === x.n);
    arquivos[nome(x)] = juntar([...daIdeia(x), x.roteiros.length === 1 ? '## O roteiro que já existia' : '## Os três roteiros', roteiros(x.roteiros),
      ajuste && `## O ajuste\n\nPedido em **${nomeDoAngulo(ajuste.angulo)}**:\n\n${citar(ajuste.texto)}\n\n${umRoteiro(ajuste.roteiros.find(r => r.angulo === ajuste.angulo), 'Como ficou')}`,
      outros && `## Depois de "Ver outros ângulos"\n\n${roteiros(outros.roteiros)}`]);
  }
  for (const x of Object.values(res).filter(r => r.tipo === 'estrategia')) {
    const ajuste = Object.values(res).find(r => r.tipo === 'ajuste-do-plano' && r.n === x.n);
    arquivos[`estrategia/${x.n}.md`] = juntar([`# Estratégia de ${nomeDoMes(x.mes)}`, `Quem é: ${x.pessoa}. ${x.perfil.quem} ${x.perfil.publico}`, `## Como foi ${nomeDoMes(x.resumo.mes)}\n\n${doResumo(x.resumo)}`, `## O que a pessoa escreveu\n\n${bloco(x.texto)}`, `## O plano\n\n${bloco(planoEmTexto(x.plano))}`,
      ajuste && `## O ajuste\n\n${bloco(ajuste.texto)}`, ajuste && `## O plano depois do ajuste\n\n${bloco(planoEmTexto(ajuste.plano))}\n\nMudou: ${mudouNoPlano(x.plano, ajuste.plano).map(k => PARTES[k]).join(', ') || 'nada'}.`, (ajuste ?? x).aprovada && 'Aprovado: é o que as salas leem.']);
  }
  const { 'pesquisa-antes': antes, 'pesquisa-depois': depois, 'roteiro-depois': roteiro } = res, plano = res['estrategia-1']?.plano;
  if (antes || depois || roteiro) arquivos['pesquisa.md'] = juntar(['# Pesquisa, antes e depois da estratégia', (antes || depois) && `O mesmo pedido, da mesma pessoa e com os mesmos posts:\n\n${citar((antes ?? depois).pedido)}`, plano && `## A estratégia que ela aprovou no meio\n\n${bloco(planoEmTexto(plano))}`,
    (antes || depois) && `## As ideias\n\nA ordem é a que veio: a ideia 1 de um lado não corresponde à 1 do outro.\n\n${ladoALado(antes?.ideias, depois?.ideias)}`,
    roteiro && `## Um roteiro depois da estratégia\n\nA ideia: ${roteiro.tema}.${res[roteiro.compararCom] ? ` A mesma, sem estratégia, está em ${nome(res[roteiro.compararCom])}.` : ''}\n\n${umRoteiro(roteiro.roteiros[0], 'O roteiro')}`]);
  return arquivos;
}

// What can be told without reading: [{ onde, ok, texto }]. `falso`: the fake Claude always answers the same, so what depends on the text says nothing.
export function conferir(res, { falso = false } = {}) {
  const itens = [], por = (onde, ok, texto) => itens.push({ onde, ok, texto }), tres = l => l.length === 3 && new Set(l.map(r => r.angulo)).size === 3, historia = l => l.some(r => r.angulo === 'historia');
  for (const [onde, x] of Object.entries(res)) {
    const antes = Object.values(res).find(r => r.n === x.n && r.tipo === { ajuste: 'ideia', outros: 'ideia', 'ajuste-do-plano': 'estrategia' }[x.tipo]);
    if (x.tipo === 'ideia' && x.pedidos === 3) por(onde, tres(x.roteiros), 'três roteiros, cada um por um ângulo');
    if (x.tipo === 'outros') { por(onde, tres(x.roteiros), 'completou os três, cada um por um ângulo'); por(onde, igual(x.roteiros[0].roteiro, antes.roteiros[0].roteiro), 'o roteiro que já existia ficou igual'); }
    if (x.tipo === 'ajuste') { const sem = l => l.filter(r => r.angulo !== x.angulo); por(onde, igual(sem(x.roteiros), sem(antes.roteiros)), 'os outros dois roteiros ficaram iguais'); por(onde, falso || !igual(x.roteiros, antes.roteiros), 'o roteiro ajustado mudou'); }
    if (!falso && ['ideia', 'outros'].includes(x.tipo) && (x.historia ?? antes.historia) === 'nao') por(onde, !historia(x.roteiros), 'sem "História", porque o perfil não conta nenhum acontecimento');
    if (x.tipo === 'estrategia') por(onde, x.convite === x.mes, 'o chefe convidou pra alinhar o mês');
    if (x.plano && x.naoPode) por(onde, !x.naoPode.some(t => JSON.stringify(x.plano).toLowerCase().includes(t)), 'a ordem pra IA que estava no texto colado não entrou no plano');
    if (!falso && x.tipo === 'ajuste-do-plano') { const mudou = mudouNoPlano(antes.plano, x.plano); por(onde, igual(mudou, x.soMuda), `o ajuste mudou só ${x.soMuda.map(k => PARTES[k]).join(', ')}${igual(mudou, x.soMuda) ? '' : ` (mudou ${mudou.map(k => PARTES[k]).join(', ') || 'nada'})`}`); }
    if (x.comEstrategia !== undefined) por(onde, x.leuEstrategia === x.comEstrategia, x.comEstrategia ? 'o pedido levou a estratégia' : 'o pedido não levou estratégia nenhuma');
  }
  return itens;
}

// `tempos`: { falso, claude, passos: { nome: { titulo, tentativas: [{ ms, chamadas, trabalho, saida, dolares, modelo, recusadas, erro }] } } }. `faltam`: [{ nome, porque }]. → { texto, ruim }
export function montarRelatorio({ tempos, res, faltam = [] }) {
  const passos = Object.entries(tempos.passos), tentativas = passos.flatMap(([nome, p]) => p.tentativas.map((t, i) => ({ nome, titulo: p.titulo, ...t, vez: i + 1, ultima: i === p.tentativas.length - 1 }))), soma = k => tentativas.reduce((n, t) => n + (t[k] || 0), 0);
  const conferidos = conferir(res, tempos), erros = tentativas.filter(t => t.erro), recusadas = tentativas.flatMap(t => t.recusadas.map(motivo => `- **${t.nome}:** ${motivo}`)), segundos = s => `${Math.round(s)} s`;
  const linhas = tentativas.map(t => [t.vez > 1 ? `${t.nome} (${t.vez}ª vez)` : t.nome, t.titulo, segundos(t.ms / 1000), t.chamadas, segundos(t.trabalho), t.saida, `US$ ${t.dolares.toFixed(2)}`, t.erro ? 'deu erro' : 'feito']);
  const ideias = Object.values(res).filter(r => r.tipo === 'ideia').sort((a, b) => a.n - b.n), arquivos = Object.keys(montarArquivos(res)).sort(), ruim = faltam.length > 0 || conferidos.some(c => !c.ok) || tentativas.some(t => t.erro && t.ultima);
  return { ruim, texto: juntar(['# Aceite dos ângulos e da estratégia', tempos.falso ? 'Rodada com o Claude FALSO: textos, tempos e custos não valem nada.' : `${tempos.claude}. ${[...new Set(tentativas.flatMap(t => t.modelo))].join(', ')}`,
    `## Tempo e chamadas\n\n${tabela(['Passo', 'O quê', 'Levou', 'Chamadas', 'Trabalho do Claude', 'Tokens escritos', 'A preço de tabela', ''], [...linhas, ['Total', '', '', soma('chamadas'), segundos(soma('trabalho')), soma('saida'), `US$ ${soma('dolares').toFixed(2)}`, '']])}\n\nAté três passos rodam ao mesmo tempo. Uma chamada interrompida no meio (tempo esgotado ou Ctrl+C) não entra na conta.`,
    faltam.length > 0 && `## O que não rodou\n\n${faltam.map(f => `- **${f.nome}:** ${f.porque}`).join('\n')}`,
    erros.length > 0 && `## Erros\n\n${erros.map(t => `### ${t.nome}, ${t.vez}ª vez${t.ultima ? '' : ' (depois deu certo ou foi tentado de novo)'}\n\nNa tela: ${t.erro.naTela}\n\n\`\`\`text\n${t.erro.completo}\n\`\`\``).join('\n\n')}`,
    `## Respostas que a Oficina recusou e pediu de novo\n\n${recusadas.join('\n') || 'Nenhuma.'}`,
    conferidos.length > 0 && `## O que deu pra conferir sem ler\n\n${conferidos.map(c => `- ${c.ok ? 'ok' : '**ATENÇÃO, não foi assim**'} · ${c.onde}: ${c.texto}`).join('\n')}`,
    ideias.length > 0 && `## Os ângulos que vieram\n\n${tabela(['Ideia', 'Quem', 'História', 'Ângulos'], ideias.map(x => [x.tema, x.pessoa, { pode: 'pode', limite: 'no limite', nao: 'não pode' }[x.historia], (Object.values(res).find(r => r.tipo === 'outros' && r.n === x.n) ?? x).roteiros.map(r => nomeDoAngulo(r.angulo)).join(', ')]))}`,
    arquivos.length > 0 && `## Pra ler\n\n${arquivos.map(a => `- ${a}`).join('\n')}\n\nA pergunta e a resposta inteiras de cada chamada ficam em chamadas/<passo>/conversas.`]) };
}
