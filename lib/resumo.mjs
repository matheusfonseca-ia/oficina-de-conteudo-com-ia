import { ETAPAS, salaDaEtapa, textoDaEspera, textoDaEtapa } from './ficha.mjs';

// Uma ficha da porta "Já gravei" nunca passou pela Pesquisa: não entra no contador dela.
const passouPela = (f, sala) => (f.historico || []).some(h => salaDaEtapa(h.etapa) === sala);

// "Relatórios" of the Análise: every reading of every ficha plus the weekly summaries (`resumos`, counted by the server).
const leituras = f => f.analise?.leituras?.length || 0;

// The idea bank also keeps the PESQUISA and the ROTEIRO busy, without a ficha (Pesquisador.resumo()); a style being studied or drawn, the EDIÇÃO
// (there `trabalhos.edicao` may bring its own words, and `novas.edicao` says a carousel style waits to be seen).
const TEXTOS_IDEIAS = {
  pesquisa: { trabalho: 'Pesquisando ideias', novas: n => (n === 1 ? '1 ideia nova pra você ver' : `${n} ideias novas pra você ver`) },
  edicao: { trabalho: 'Estudando um estilo de edição', novas: () => 'Veja o seu estilo de carrossel' },
  roteiro: { trabalho: 'Escrevendo roteiros', novas: n => (n === 1 ? '1 roteiro novo pra você ver' : `${n} roteiros novos pra você ver`) },
};

// `estado` and `texto` go by the step of what is in the room. `fazendo` is what the room does apart from the student: who shows the room
// takes that one, with what waits for the student from lib/esperando.mjs (`salasComoEstao`), the only list of it.
const PARADOS = ['agendado', 'aguardando-numeros']; // they wait for the networks and for the clock
export function resumoDasSalas(salas, fichas, checagem = { ok: true }, { resumos = 0, ideias = null } = {}) {
  return salas.map(s => {
    const contador = s.chave === 'analise'
      ? fichas.reduce((n, f) => n + leituras(f), 0) + resumos
      : fichas.filter(f => s.contador.etapas.includes(f.etapa) && passouPela(f, s.chave)).length + (s.chave === 'pesquisa' ? ideias?.feitas || 0 : 0);
    const base = { chave: s.chave, nome: s.nome, ativa: s.ativa, rotuloContador: s.contador.rotulo, contador };
    if (!s.ativa) return { ...base, estado: 'inativa', texto: 'Chega na próxima atualização', fila: 0 };
    const aqui = fichas.filter(f => salaDaEtapa(f.etapa) === s.chave);
    const fila = aqui.length;
    if (s.chave === 'edicao' && !checagem.ok) { const qual = checagem.itens?.find(i => !i.ok)?.nome; return { ...base, estado: 'problema', texto: checagem.mensagem, fila, fazendo: { estado: 'problema', texto: qual ? `Falta: ${qual}` : checagem.mensagem } }; } // how to install it is in the window
    const trabalhoDoBanco = ideias?.trabalhos[s.chave], textoDoBanco = typeof trabalhoDoBanco === 'string' ? trabalhoDoBanco : TEXTOS_IDEIAS[s.chave]?.trabalho;
    // A video waiting for its turn (`naFila`) is not what the room is doing: it may be studying a style.
    const trabalhos = aqui.filter(f => ETAPAS[f.etapa].tipo === 'trabalho' && !f.erro), agora = trabalhos.find(f => !f.naFila), parado = aqui.find(f => PARADOS.includes(f.etapa) && !f.erro);
    const trabalho = agora ? textoDaEtapa(agora) : trabalhoDoBanco ? textoDoBanco : trabalhos.length ? textoDaEtapa(trabalhos[0]) : null;
    base.fazendo = trabalho ? { estado: 'trabalhando', texto: trabalho } : { estado: 'ocioso', texto: parado ? textoDaEspera(parado) : 'Nada na sala agora' }; // na Análise diz qual leitura vem
    const comErro = aqui.find(f => f.erro);
    if (comErro) return { ...base, estado: 'problema', texto: comErro.erro.mensagem, fila };
    if (ideias?.erros[s.chave]) return { ...base, estado: 'problema', texto: ideias.erros[s.chave], fila };
    // A carousel waiting for the style says nothing new while the style is being drawn, or is ready to be seen.
    const calado = f => f.etapa === 'esperando-estilo' && (trabalhoDoBanco || ideias?.novas[s.chave]);
    const espera = aqui.find(f => ETAPAS[f.etapa].tipo === 'espera' && !calado(f));
    if (espera) return { ...base, estado: 'esperando', texto: textoDaEspera(espera), fila };
    if (trabalho) return { ...base, estado: 'trabalhando', texto: trabalho, fila };
    if (ideias?.novas[s.chave]) return { ...base, estado: 'esperando', texto: TEXTOS_IDEIAS[s.chave].novas(ideias.novas[s.chave]), fila };
    return { ...base, estado: 'ocioso', texto: 'Nada na sala agora', fila: 0 };
  });
}
