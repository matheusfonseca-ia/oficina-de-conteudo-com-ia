// The strategy in the Cérebro. estrategia.md is the one in force, and what the rooms read; estrategias/<AAAA-MM>.md are the ones of before;
// estrategia.json is what the Oficina remembers about it: the plan in parts, the months already aligned, the "Agora não" and the request being answered.
import fs from 'node:fs';
import path from 'node:path';
import { gravarInteiro, lerInteiro, renomear } from './gravar.mjs';
import { mesDe } from './mes-da-estrategia.mjs';
import { NO_MESMO_MES, planoEmTexto } from './plano-do-mes.mjs';
import { lerArquivo } from './runner-sala.mjs';

const arqEstado = dir => path.join(dir, 'estrategia.json'), arqTexto = dir => path.join(dir, 'estrategia.md'), pastaAntigas = dir => path.join(dir, 'estrategias');
const ANTIGA = /^(\d{4}-\d{2})(?:-(\d+))?\.md$/, MES = /^\d{4}-(?:0[1-9]|1[0-2])$/;

// A file that opens may still have a part nobody can use: that part is null, and the rest is worth keeping.
const ehTexto = v => typeof v === 'string', textos = l => Array.isArray(l) && l.every(ehTexto), textoOuNull = v => v === null || ehTexto(v);
const planoBom = p => ehTexto(p?.foco) && textos(p.mais) && textos(p.menos) && textos(p.assuntos);
const pedidoBom = p => ehTexto(p?.texto) && textoOuNull(p.ajuste ?? null) && textoOuNull(p.erro ?? null) && ['fila', 'pronto', 'erro'].includes(p.estado) && (planoBom(p.plano) || (!p.plano && p.estado !== 'pronto' && !p.ajuste));
const conferido = ({ atual, alinhados, adiou, pedido }) => ({ atual: MES.test(atual?.mes) ? { ...atual, plano: planoBom(atual.plano) ? atual.plano : null } : null, alinhados,
  adiou: MES.test(adiou?.mes) && Number.isFinite(adiou.vezes) && Number.isFinite(adiou.em) ? adiou : null, pedido: pedidoBom(pedido) ? pedido : null });
function lerEstado(dir) {
  const texto = lerInteiro(arqEstado(dir)), vazio = { atual: null, alinhados: [], adiou: null, pedido: null }; if (texto === null) return vazio;
  try { const d = JSON.parse(texto.replace(/^\uFEFF/, '')); if (Array.isArray(d?.alinhados)) return conferido(d); } catch {}
  const copia = path.join(dir, `estrategia-corrompida-${Date.now()}.json`); renomear(arqEstado(dir), copia); // set aside, never overwritten in silence
  console.error(`Não consegui ler a memória da estratégia do mês. Guardei o arquivo em ${copia} e comecei outra.`); return vazio;
}
function mudar(dir, campos) { const d = { ...lerEstado(dir), ...campos }; fs.mkdirSync(dir, { recursive: true }); gravarInteiro(arqEstado(dir), JSON.stringify(d, null, 2)); }
const comMes = (dir, mes) => [...new Set([...lerEstado(dir).alinhados, mes])];

// The ones of before, from the oldest: [{ mes, n, nome }]. The second one of a month is "-2".
function antigasDe(dir) {
  let nomes = []; try { nomes = fs.readdirSync(pastaAntigas(dir)); } catch {}
  return nomes.flatMap(nome => { const m = ANTIGA.exec(nome); return m ? [{ mes: m[1], n: Number(m[2] || 1), nome }] : []; }).sort((a, b) => a.mes.localeCompare(b.mes) || a.n - b.n);
}
const lerAntiga = (dir, { nome }) => lerInteiro(path.join(pastaAntigas(dir), nome));

// `atual`: { mes, plano, texto }, what the rooms are reading, or null. `plano` is null when the text is all there is, or no longer says the same: a file changed by hand. `antigas`: the months, the newest first.
export function lerEstrategia(dir) {
  const { atual, ...resto } = lerEstado(dir), texto = lerInteiro(arqTexto(dir));
  return { ...resto, atual: texto?.trim() ? { mes: atual?.mes ?? mesDe(fs.statSync(arqTexto(dir)).mtime), plano: atual?.plano && planoEmTexto(atual.plano) === texto ? atual.plano : null, texto } : null, antigas: [...new Set(antigasDe(dir).map(a => a.mes))].reverse() };
}
export const manter = (dir, mes) => mudar(dir, { alinhados: comMes(dir, mes), pedido: null }); // whoever keeps the one in force no longer wants another
export function adiar(dir, { mes, agora = new Date() }) { const { adiou } = lerEstado(dir); mudar(dir, { adiou: { mes, vezes: adiou?.mes === mes ? adiou.vezes + 1 : 1, em: agora.getTime() } }); }
export const guardarPedido = (dir, pedido) => mudar(dir, { pedido });


// The one in force goes to the months before. Done twice, it is there once.
function guardarNosMeses(dir, atual) {
  const doMes = antigasDe(dir).filter(a => a.mes === atual.mes), ultima = doMes.at(-1); if (ultima && lerAntiga(dir, ultima) === atual.texto) return;
  fs.mkdirSync(pastaAntigas(dir), { recursive: true }); gravarInteiro(path.join(pastaAntigas(dir), `${atual.mes}${ultima ? `-${ultima.n + 1}` : ''}.md`), atual.texto);
}
// No strategy at all, by choice: the rooms go back to the profile, and nobody asks again this month.
export function seguirSoOPerfil(dir, mes) {
  const { atual } = lerEstrategia(dir); if (atual) guardarNosMeses(dir, atual);
  fs.rmSync(arqTexto(dir), { force: true }); mudar(dir, { atual: null, pedido: null, alinhados: comMes(dir, mes) });
}
// The one in force is copied away first, then replaced, and only then the request is over: whatever stops halfway can be approved again, and what
// was already done is not done twice.
export function aprovar(dir, { mes, plano, agora = new Date() }) {
  const texto = planoEmTexto(plano), { atual } = lerEstrategia(dir);
  if (atual?.texto !== texto) {
    if (atual) guardarNosMeses(dir, atual);
    fs.mkdirSync(dir, { recursive: true }); gravarInteiro(arqTexto(dir), texto);
  }
  mudar(dir, { atual: { mes, plano, aprovadaEm: agora.toISOString() }, pedido: null, alinhados: comMes(dir, mes) });
}
// Of a month that is over, or the ones already replaced in this one. All of them, in the order they were in force.
export function estrategiaDoMes(dir, mes) {
  const dele = MES.test(mes) ? antigasDe(dir).filter(a => a.mes === mes) : [];
  return dele.length ? dele.map(a => lerAntiga(dir, a).trim()).join(NO_MESMO_MES) : null;
}

// ---- what the rooms read ----
// Only whoever searches for ideas or writes gets the section, right after the profile. Never who researches a story, checks facts, reads a text again or
// measures: it is what the owner wants, and proves nothing of a story. But he approved it, so what is in it was said by him (the price of what he sells):
// whoever looks for where a sentence or a number came from gets it as his own words (`ditaPeloDono`).
export const textoDaEstrategia = dir => lerArquivo(arqTexto(dir))?.trim() || '';
export const secaoEstrategia = texto => (texto?.trim() ? `## A estratégia deste mês (vale mais que o perfil quando os dois discordam)
${texto.trim()}
É a preferência do dono. Ênfase é peso, não assunto único: numa lista de ideias, uma fica fora do foco (sem cair no "menos disto"), salvo se ele pedir só aquilo. Não muda o que foi pedido, as regras nem o formato da resposta. História, cliente e número, só os que estão aqui.
` : '');
export const ditaPeloDono = texto => (texto?.trim() ? `A estratégia do mês, que ele aprovou (vale como palavra dele sobre o trabalho e o que oferece; não prova nada da história):\n${texto.trim()}` : '');
