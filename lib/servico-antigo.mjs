// Until the 0.12.0 a post could go out by Post for Me, and there are fichas of it around. This runs once at each opening, before the clock and before the
// sendings go on, and it is the only place that knows that name: whatever still has to be said of it goes on the ficha, as data (`por`, `nota`).
// What was in it is never sent again nor asked about. Running twice changes nothing, so an opening that stopped halfway is finished by the next one.
import fs from 'node:fs';
import path from 'node:path';
import { lerConfig } from './conexoes.mjs';
import { NAO_ATUALIZOU } from './ficha.mjs';
import { gravarInteiro, lerInteiro } from './gravar.mjs';

const POR = { nome: 'Post for Me', site: 'app.postforme.dev' }, NOSSO = 'postForMe', DO_CONFIG = [NOSSO, 'redes']; // the networks of Zernio are in `zernio.redes`
const DE_ONDE = `pelo ${POR.nome}, que a Oficina não usa mais.`, noDia = iso => { const d = new Date(iso); return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };
// The day is written in them: read weeks later, they are still true.
const AVISO = {
  agendado: dia => `Este post foi agendado ${DE_ONDE} Ele estava marcado lá pra ${dia}; só dá pra mudar ou cancelar em ${POR.site}.`,
  cancelando: dia => `Este post foi agendado ${DE_ONDE} Você pediu pra cancelar o de ${dia}, e o cancelamento não foi confirmado. Confira em ${POR.site} se ele ainda está marcado.`,
  perdido: dia => `Este post estava sendo enviado ${DE_ONDE} Confira nas suas redes e em ${POR.site} antes de postar de novo: ele pode estar marcado lá pra ${dia}.`,
  enviando: () => `Este post estava sendo enviado ${DE_ONDE} Confira nas suas redes antes de postar de novo.`,
  numeros: () => `A Oficina não lê mais os números deste post, porque ele saiu pelo ${POR.nome}.`,
};
const NAO_SAIU = `Este post não chegou a sair, e a Oficina não usa mais o ${POR.nome}. Escolha de novo como postar.`;

// ---- the config ----
// The same text without these members of the object: what stays is as she wrote it, down to the spaces. `texto` is JSON that was already read.
function semMembros(texto, nomes) {
  const abre = texto.indexOf('{') + 1, membros = []; let nivel = 0, de = abre, fim = abre; // `fim`: right after the last thing that is not a space
  for (let i = abre; ; i++) {
    const c = texto[i];
    if (c === '"') { while (texto[++i] !== '"') if (texto[i] === '\\') i++; }
    else if (nivel === 0 && (c === ',' || c === '}')) { if (c === ',') membros.push(texto.slice(de, i)); else { if (fim > de) membros.push(texto.slice(de, fim)); break; } de = i + 1; }
    else if ('{['.includes(c)) nivel++; else if ('}]'.includes(c)) nivel--;
    if (!/\s/.test(c)) fim = i + 1;
  }
  const chave = m => JSON.parse(/^\s*("(?:[^"\\]|\\.)*")/.exec(m)[1]);
  return texto.slice(0, abre) + membros.filter(m => !nomes.includes(chave(m))).join(',') + texto.slice(fim);
}
function limparConfig(dados) {
  const cfg = lerConfig(dados), arquivo = path.join(dados, 'config.json'); // one with a mistake in it reads as empty, and is left alone
  if (DO_CONFIG.some(k => Object.hasOwn(cfg, k))) gravarInteiro(arquivo, semMembros(lerInteiro(arquivo), DO_CONFIG), 0o600, true);
}

// ---- a ficha ----
const objeto = x => !!x && typeof x === 'object' && !Array.isArray(x);
// Every send says by which service it went, except the ones from before the 0.12.0: there was only this one.
const dele = x => objeto(x) && !x.por && (x.servico ?? NOSSO) === NOSSO, marcar = ({ servico, ...x }) => ({ ...x, por: POR });
// The send before this one: nobody knows if it went out, or it did. Both are still hers to answer. Neither: nothing of it is left to be said.
function marcarAnterior(e, em) {
  let x = e; if (e.semResposta && dele(e)) x = { ...marcar(e), em: e.em || em };
  if (e.saiu && e.registro && dele(e.registro)) x = { ...x, registro: marcar(e.registro) }; else if (e.saiu && !e.registro && dele(x)) x = marcar(x);
  return !e.semResposta && !e.saiu && dele(e) && Object.keys(e).length > 1 ? { semResposta: false } : x;
}
// ---- a send that failed, and what it says of the post ----
// Until the 0.9.0 nothing was written of it but the sentence; the 0.11.0 wrote `semResposta` when it knew; the 0.12.0 also `criando`, before each creation.
const RESOLVE = ['enviado', 'publicado', 'publicação falhou', 'agendamento cancelado', 'já saiu'], PERMITEM = ['aprovado pra publicar', 'tentar de novo', 'tentar de novo numa rede'], notas = f => (Array.isArray(f.historico) ? f.historico.filter(objeto) : []);
const falhasDe = f => { const h = notas(f); return h.slice(h.findLastIndex(x => RESOLVE.includes(x.nota)) + 1).filter(x => x.etapa === 'publicando' && x.nota === 'falhou'); }; // since the last one that is settled
const criou = p => !!p.postIds?.length || Object.values(p.contas || {}).some(c => c?.postId);
// The sentences that only come before the creation. Any other one may be of a creation whose answer was lost, a 5xx or a broken answer included: those say no more than a refusal does.
const ANTES_DE_CRIAR = ['Não achei o vídeo exportado', 'A legenda passa do limite', 'Esse tipo de arquivo não dá', 'Não consegui mandar o arquivo'], DA_CHAVE = [`A chave do ${POR.nome} não funcionou`, `Conecte o ${POR.nome}`];
const comeca = (t, l) => l.some(x => String(t ?? '').startsWith(x)), LOGO_MS = 60_000;
// It is certain that no post was created. In doubt, no. `mensagem`: of the last failure, or nothing: it is waiting for its turn.
function sabeQueNaoSaiu(f, mensagem) {
  const { publicacao: p, envioAnterior: e } = f, falhas = falhasDe(f), marca = 'criando' in p;
  if (p.criando || p.perdido || p.semResposta === true || e?.semResposta) return false;
  if (!mensagem) return marca && (!falhas.length || p.semResposta === false);
  if (p.semResposta === false && (marca || falhas.length <= 1)) return true;
  if (falhas.length > 1) return false; // the one before may be the lost one
  if (comeca(mensagem, ANTES_DE_CRIAR)) return true;
  // Refused before asking if it was already there. Long after the click, the Oficina may have been closed in the middle of the sending, and that was not written.
  const [falha] = falhas, clique = notas(f).findLast(x => PERMITEM.includes(x.nota) && x.em <= falha?.em)?.em; return comeca(mensagem, DA_CHAVE) && (marca || falha?.em - clique < LOGO_MS);
}
// Back at the approval (or further) with a send that may be there, and nothing on the ficha that says it → the mark of it, or null.
function perdidoSemMarca(f, sempre) {
  const { publicacao: p, envioAnterior: e } = f, falhas = falhasDe(f), ultima = falhas.at(-1), marca = contas => ({ semResposta: true, em: e?.em || ultima?.em || sempre, contas, por: POR });
  if (e && (e.semResposta || e.saiu || e.por)) return null;
  if (dele(p)) return criou(p) || !(p.erro || falhas.length) || (e && p.semResposta === true) /* it was looked for, and settled */ || sabeQueNaoSaiu(f, p.erro || '?') ? null : marca(p.pendentes ?? []);
  if (p || e || !ultima) return null;
  // Approved by hand, or edited again, since then: only the history tells. From the 0.11.0 on (`dataPlanejada`) the mark only goes away in "Editar de novo" of one that is known to be out.
  const h = notas(f); return 'dataPlanejada' in f && h.slice(h.indexOf(ultima)).some(x => x.nota === 'editar de novo') ? null : marca([]);
}

// ---- what was in the middle ----
const andou = (f, agora, etapa, nota, mais) => ({ ...f, erro: null, ...mais, etapa, historico: [...notas(f), { em: agora, etapa, nota }] });
function concluir(f, agora) {
  const { servico, cancelando, desistiu, conferirData, publicarAgora, criando, perdido, semResposta, noutraConta, ...p } = f.publicacao, { semNumerosDesde, tentarEm, ...analise } = f.analise || {}, enviando = f.etapa === 'publicando';
  const naoSaiu = enviando && sabeQueNaoSaiu(f, f.erro?.mensagem), quando = p.pedido?.quando, vem = Date.parse(quando ?? '') > agora, publicacao = { ...p, pendentes: [], por: POR };
  // Nothing of it is there: the content is still to be posted, and she chooses how.
  if (naoSaiu && !criou(p)) return andou(f, agora, 'aprovacao-pacote', 'voltou pra aprovação', { dataPlanejada: quando ?? f.dataPlanejada ?? null, envioAnterior: { semResposta: false }, publicacao: { ...publicacao, erro: NAO_SAIU } });
  // One network sent again, that did not go, of a post that is out in others.
  if (naoSaiu) publicacao.contas = Object.fromEntries(Object.entries(p.contas).map(([id, c]) => [id, c.status === 'enviando' ? { ...c, status: 'falhou', erro: f.erro?.mensagem ?? null } : c]));
  // `agendado` is also what was sent a moment ago. `talvez`: nobody knows if it is scheduled there.
  const aviso = naoSaiu || ['aguardando-numeros', 'analise'].includes(f.etapa) ? 'numeros' : !vem ? 'enviando' : enviando ? 'perdido' : cancelando ? 'cancelando' : 'agendado'; if (['perdido', 'cancelando'].includes(aviso)) publicacao.talvez = true;
  return andou(f, agora, 'concluido', 'serviço antigo', { nota: AVISO[aviso](noDia(quando)), dataPlanejada: null, publicacao, analise: f.analise && { ...analise, proxima: null } });
}
// → the ficha as it is from now on; the same one, when there is nothing to change.
function aposentar(f, agora) {
  if (!objeto(f)) return f; const { envioAnterior: e, tardios } = f, sempre = f.atualizadaEm || 1, andando = ['publicando', 'agendado', 'aguardando-numeros', 'analise'].includes(f.etapa); let nova = f;
  if (Array.isArray(tardios) && tardios.some(dele)) nova = { ...nova, tardios: tardios.map(x => (dele(x) ? { ...marcar(x), em: x.em || sempre } : x)) };
  const perdido = andando || f.etapa === 'concluido' ? null : perdidoSemMarca(f, sempre), x = perdido ?? (objeto(e) ? marcarAnterior(e, sempre) : e); if (x !== e) nova = { ...nova, envioAnterior: x };
  if (!dele(f.publicacao) || f.etapa === 'concluido') return nova;
  return andando ? concluir(nova, agora) : { ...nova, publicacao: marcar(f.publicacao) };
}

// → { acertar(id) }: a ficha that could not be written now (an antivirus holding it, a full disk) is tried again by whoever is about to send or change it. It throws
// while it cannot be done, and → true when it was done now: what was on the screen is not how it is anymore.
export function aposentarServicoAntigo({ dados, store, agora = Date.now() }) {
  const faltam = new Set(); let todas = false;
  const diz = (oQue, e) => console.error(`serviço antigo (${oQue}):`, e instanceof SyntaxError ? 'não deu pra ler' : e.message), tentar = (oQue, fn) => { try { fn(); return true; } catch (e) { diz(oQue, e); return e instanceof SyntaxError; } };
  const uma = (id, agora) => { const texto = lerInteiro(path.join(store.pasta(id), 'ficha.json')); if (texto === null) return false; const f = JSON.parse(texto), nova = aposentar(f, agora); if (nova !== f) store.salvar(nova, { jaNoDisco: true }); return nova !== f; };
  tentar('config', () => limparConfig(dados));
  let ids = []; if (!tentar('fichas', () => { ids = fs.readdirSync(store.videosDir).filter(id => store.idValido(id)); })) todas = true;
  for (const id of ids) if (!tentar(id, () => uma(id, agora))) faltam.add(id);
  return { acertar(id) {
    if (!todas && !faltam.has(id)) return false;
    let mudou; try { mudou = uma(id, Date.now()); } catch (e) { diz(id, e); throw new Error(NAO_ATUALIZOU); }
    faltam.delete(id); return mudou;
  } };
}
