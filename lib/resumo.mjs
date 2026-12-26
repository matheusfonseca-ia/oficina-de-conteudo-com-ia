import { ESPERANDO_O_COMPUTADOR, ETAPAS, salaDaEtapa, textoDaEspera, textoDaEtapa } from './ficha.mjs';

// Uma ficha da porta "Já gravei" nunca passou pela Pesquisa: não entra no contador dela.
const passouPela = (f, sala) => (f.historico || []).some(h => salaDaEtapa(h.etapa) === sala);

// "Relatórios" of the Análise: every reading of every ficha plus the weekly summaries (`resumos`, counted by the server).
const leituras = f => f.analise?.leituras?.length || 0;

// The idea bank also keeps the PESQUISA and the ROTEIRO busy, without a ficha (Pesquisador.resumo()); a style being studied or drawn, the EDIÇÃO
// (there `trabalhos.edicao` may bring its own words).
const TRABALHO_DO_BANCO = { pesquisa: 'Pesquisando ideias', edicao: 'Estudando um estilo de edição', roteiro: 'Escrevendo roteiros' };

// `fazendo` is what the room does apart from the student. What waits for them, how many are in the room and the text it shows are put
// together by who shows it, with the only list of what waits (`salasComoEstao`, lib/esperando.mjs).
const PARADOS = ['agendado', 'aguardando-numeros']; // they wait for the networks and for the clock
export function resumoDasSalas(salas, fichas, checagem = { ok: true }, { resumos = 0, ideias = null } = {}) {
  return salas.map(s => {
    const contador = s.chave === 'analise'
      ? fichas.reduce((n, f) => n + leituras(f), 0) + resumos
      : fichas.filter(f => s.contador.etapas.includes(f.etapa) && passouPela(f, s.chave)).length + (s.chave === 'pesquisa' ? ideias?.feitas || 0 : 0);
    const base = { chave: s.chave, nome: s.nome, ativa: s.ativa, rotuloContador: s.contador.rotulo, contador };
    if (!s.ativa) return { ...base, estado: 'inativa', texto: 'Chega na próxima atualização', fila: 0 };
    if (s.chave === 'edicao' && !checagem.ok) { const qual = checagem.itens?.find(i => !i.ok)?.nome; return { ...base, fazendo: { estado: 'problema', texto: qual ? `Falta: ${qual}` : checagem.mensagem } }; } // how to install it is in the window
    const aqui = fichas.filter(f => salaDaEtapa(f.etapa) === s.chave && !f.erro), doBanco = ideias?.trabalhos[s.chave], guardadas = s.chave === 'pesquisa' && ideias?.guardadas;
    // A video waiting for its turn (`naFila`) is not what the room is doing: it may be studying a style.
    const trabalhos = aqui.filter(f => ETAPAS[f.etapa].tipo === 'trabalho' && !f.esperandoComputador), agora = trabalhos.find(f => !f.naFila), parado = aqui.find(f => PARADOS.includes(f.etapa));
    const trabalho = agora ? textoDaEtapa(agora) : doBanco ? (typeof doBanco === 'string' ? doBanco : TRABALHO_DO_BANCO[s.chave]) : trabalhos.length ? textoDaEtapa(trabalhos[0]) : null;
    return { ...base, fazendo: trabalho ? { estado: 'trabalhando', texto: trabalho } : { estado: 'ocioso', texto: aqui.some(f => f.esperandoComputador) ? ESPERANDO_O_COMPUTADOR : parado ? textoDaEspera(parado) : guardadas ? `${guardadas} ${guardadas === 1 ? 'ideia guardada' : 'ideias guardadas'}` : 'Nada na sala agora' } }; // the Análise says which reading comes next
  });
}
