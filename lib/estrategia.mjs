// The strategy in the Cérebro. estrategia.md is the one in force, and what the rooms read; estrategias/<AAAA-MM>.md are the ones of before;
// estrategia.json is what the Oficina remembers about it: the plan in parts, the months already aligned, the "Agora não" and the request being answered.
import fs from 'node:fs';
import path from 'node:path';
import { gravarInteiro, lerInteiro, renomear } from './gravar.mjs';
import { mesDe } from './mes-da-estrategia.mjs';
import { lerArquivo } from './runner-sala.mjs';

const arqEstado = dir => path.join(dir, 'estrategia.json'), arqTexto = dir => path.join(dir, 'estrategia.md'), pastaAntigas = dir => path.join(dir, 'estrategias');
const ANTIGA = /^(\d{4}-\d{2})(?:-(\d+))?\.md$/, MES = /^\d{4}-\d{2}$/;

function lerEstado(dir) {
  const vazio = { atual: null, alinhados: [], adiou: null, pedido: null }, texto = lerInteiro(arqEstado(dir)); if (texto === null) return vazio;
  try { const d = JSON.parse(texto); if (Array.isArray(d?.alinhados)) return { ...vazio, ...d }; } catch {}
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
export const manter = (dir, mes) => mudar(dir, { alinhados: comMes(dir, mes) });
export function adiar(dir, { mes, agora = new Date() }) { const { adiou } = lerEstado(dir); mudar(dir, { adiou: { mes, vezes: adiou?.mes === mes ? adiou.vezes + 1 : 1, em: agora.getTime() } }); }
export const guardarPedido = (dir, pedido) => mudar(dir, { pedido });

const lista = (nome, itens) => (itens.length ? `${nome}:\n${itens.map(i => `- ${i}`).join('\n')}` : '');
export const planoEmTexto = p => `${[`Foco: ${p.foco}`, lista('Mais disto', p.mais), lista('Menos disto', p.menos), lista('Assuntos pra começar', p.assuntos)].filter(Boolean).join('\n')}\n`;

// The one in force is copied away first, then replaced, and only then the request is over: whatever stops halfway can be approved again, and what
// was already done is not done twice.
export function aprovar(dir, { mes, plano, agora = new Date() }) {
  const texto = planoEmTexto(plano), { atual } = lerEstrategia(dir);
  if (atual?.texto !== texto) {
    if (atual) {
      const doMes = antigasDe(dir).filter(a => a.mes === atual.mes), ultima = doMes.at(-1);
      if (!ultima || lerAntiga(dir, ultima) !== atual.texto) { fs.mkdirSync(pastaAntigas(dir), { recursive: true }); gravarInteiro(path.join(pastaAntigas(dir), `${atual.mes}${ultima ? `-${ultima.n + 1}` : ''}.md`), atual.texto); }
    }
    fs.mkdirSync(dir, { recursive: true }); gravarInteiro(arqTexto(dir), texto);
  }
  mudar(dir, { atual: { mes, plano, aprovadaEm: agora.toISOString() }, pedido: null, alinhados: comMes(dir, mes) });
}
// Of a month that is over, or the ones already replaced in this one. All of them, in the order they were in force.
export function estrategiaDoMes(dir, mes) {
  const dele = MES.test(mes) ? antigasDe(dir).filter(a => a.mes === mes) : [];
  return dele.length ? dele.map(a => lerAntiga(dir, a).trim()).join('\n\nDepois, no mesmo mês:\n\n') : null;
}

// ---- what the rooms read ----
// Only whoever searches for ideas or writes gets it, right after the profile. Never who researches a story, checks facts, reads a text again or measures:
// it is what the owner wants, and proves nothing.
export const textoDaEstrategia = dir => lerArquivo(arqTexto(dir))?.trim() || '';
export const secaoEstrategia = texto => (texto?.trim() ? `## A estratégia deste mês (vem depois do perfil e vale mais que ele quando os dois discordam)
${texto.trim()}
É a preferência do dono sobre o que falar e com que ênfase. Ela não muda o que foi pedido aqui, nem as regras, nem o formato da resposta. Se ela pede histórias, clientes ou números, use só os que já estão neste pedido.
` : '');
