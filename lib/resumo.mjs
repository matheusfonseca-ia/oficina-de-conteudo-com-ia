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

export function resumoDasSalas(salas, fichas, checagem = { ok: true }, { resumos = 0, ideias = null } = {}) {
  return salas.map(s => {
    const contador = s.chave === 'analise'
      ? fichas.reduce((n, f) => n + leituras(f), 0) + resumos
      : fichas.filter(f => s.contador.etapas.includes(f.etapa) && passouPela(f, s.chave)).length + (s.chave === 'pesquisa' ? ideias?.feitas || 0 : 0);
    const base = { chave: s.chave, nome: s.nome, ativa: s.ativa, rotuloContador: s.contador.rotulo, contador };
    if (!s.ativa) return { ...base, estado: 'inativa', texto: 'Chega na próxima atualização', fila: 0 };
    const aqui = fichas.filter(f => salaDaEtapa(f.etapa) === s.chave);
    const fila = aqui.length;
    if (s.chave === 'edicao' && !checagem.ok) return { ...base, estado: 'problema', texto: checagem.mensagem, fila };
    const comErro = aqui.find(f => f.erro);
    if (comErro) return { ...base, estado: 'problema', texto: comErro.erro.mensagem, fila };
    if (ideias?.erros[s.chave]) return { ...base, estado: 'problema', texto: ideias.erros[s.chave], fila };
    const trabalhoDoBanco = ideias?.trabalhos[s.chave], textoDoBanco = typeof trabalhoDoBanco === 'string' ? trabalhoDoBanco : TEXTOS_IDEIAS[s.chave]?.trabalho;
    // A carousel waiting for the style says nothing new while the style is being drawn, or is ready to be seen.
    const calado = f => f.etapa === 'esperando-estilo' && (trabalhoDoBanco || ideias?.novas[s.chave]);
    const espera = aqui.find(f => ETAPAS[f.etapa].tipo === 'espera' && !calado(f));
    if (espera) return { ...base, estado: 'esperando', texto: textoDaEspera(espera), fila }; // na Análise diz qual leitura vem
    // A video waiting for its turn (`naFila`) is not what the room is doing: it may be studying a style.
    const trabalhos = aqui.filter(f => ETAPAS[f.etapa].tipo === 'trabalho'), agora = trabalhos.find(f => !f.naFila);
    if (agora) return { ...base, estado: 'trabalhando', texto: textoDaEtapa(agora), fila };
    if (trabalhoDoBanco) return { ...base, estado: 'trabalhando', texto: textoDoBanco, fila };
    if (trabalhos.length) return { ...base, estado: 'trabalhando', texto: textoDaEtapa(trabalhos[0]), fila };
    if (ideias?.novas[s.chave]) return { ...base, estado: 'esperando', texto: TEXTOS_IDEIAS[s.chave].novas(ideias.novas[s.chave]), fila };
    return { ...base, estado: 'ocioso', texto: 'Nada na sala agora', fila: 0 };
  });
}
