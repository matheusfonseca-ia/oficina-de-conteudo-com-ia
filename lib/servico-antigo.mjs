// Until the 0.12.0 a post could go out by Post for Me, and there are fichas of it around. This runs once at each opening, before the clock and before the
// sendings go on, and it is the only place that knows that name: whatever still has to be said of it goes on the ficha, as data (`por`, `nota`).
// What was in it is never sent again nor asked about. Running twice changes nothing, so an opening that stopped halfway is finished by the next one.
import fs from 'node:fs';
import path from 'node:path';
import { lerConfig } from './conexoes.mjs';
import { gravarInteiro, lerInteiro } from './gravar.mjs';

const POR = { nome: 'Post for Me', site: 'app.postforme.dev' }, NOSSO = 'postForMe', DO_CONFIG = [NOSSO, 'redes']; // the networks of Zernio are in `zernio.redes`
const AGENDADO = `Este post foi agendado pelo ${POR.nome}, que a Oficina não usa mais. Ele continua marcado lá, e só dá pra mudar ou cancelar em ${POR.site}.`;
const ENVIANDO = `Este post estava sendo enviado pelo ${POR.nome}, que a Oficina não usa mais. Confira nas suas redes antes de postar de novo.`;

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
function concluir(f, agora) {
  const { servico, cancelando, desistiu, conferirData, publicarAgora, criando, perdido, semResposta, noutraConta, ...p } = f.publicacao, { semNumerosDesde, tentarEm, ...analise } = f.analise || {};
  const saiu = ['aguardando-numeros', 'analise'].includes(f.etapa), marcado = f.etapa === 'agendado' && Date.parse(p.pedido?.quando ?? '') > agora; // `agendado` is also what was sent a moment ago
  return { ...f, etapa: 'concluido', nota: saiu ? `A Oficina não lê mais os números deste post, porque ele saiu pelo ${POR.nome}.` : marcado ? AGENDADO : ENVIANDO, erro: null, dataPlanejada: null,
    publicacao: { ...p, pendentes: [], por: POR }, analise: f.analise && { ...analise, proxima: null }, historico: [...(f.historico || []), { em: agora, etapa: 'concluido', nota: 'serviço antigo' }] };
}
// → the ficha as it is from now on; the same one, when there is nothing to change.
function aposentar(f, agora) {
  if (!objeto(f)) return f; const { envioAnterior: e, tardios } = f, sempre = f.atualizadaEm || 1; let nova = f;
  if (Array.isArray(tardios) && tardios.some(dele)) nova = { ...nova, tardios: tardios.map(x => (dele(x) ? { ...marcar(x), em: x.em || sempre } : x)) };
  if (objeto(e)) { const x = marcarAnterior(e, sempre); if (x !== e) nova = { ...nova, envioAnterior: x }; }
  if (!dele(f.publicacao) || f.etapa === 'concluido') return nova;
  return ['publicando', 'agendado', 'aguardando-numeros', 'analise'].includes(f.etapa) ? concluir(nova, agora) : { ...nova, publicacao: marcar(f.publicacao) };
}

export function aposentarServicoAntigo({ dados, store, agora = Date.now() }) {
  const tentar = (oQue, fn) => { try { fn(); } catch (e) { console.error(`serviço antigo (${oQue}):`, e instanceof SyntaxError ? 'não deu pra ler' : e.message); } }; // the next opening tries again
  tentar('config', () => limparConfig(dados));
  let ids = []; tentar('fichas', () => { ids = fs.readdirSync(store.videosDir).filter(id => store.idValido(id)); });
  for (const id of ids) tentar(id, () => { const f = JSON.parse(lerInteiro(path.join(store.pasta(id), 'ficha.json'))), nova = aposentar(f, agora); if (nova !== f) store.salvar(nova, { jaNoDisco: true }); });
}
