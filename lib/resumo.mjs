import { ETAPAS, salaDaEtapa, textoDaEspera } from './ficha.mjs';

// Uma ficha da porta "Já gravei" nunca passou pela Pesquisa: não entra no contador dela.
const passouPela = (f, sala) => (f.historico || []).some(h => salaDaEtapa(h.etapa) === sala);

// "Relatórios" of the Análise: every reading of every ficha plus the weekly summaries (`resumos`, counted by the server).
const leituras = f => f.analise?.leituras?.length || 0;

// The idea bank also keeps the PESQUISA and the ROTEIRO busy, without a ficha (Pesquisador.resumo()); a reference being studied, the EDIÇÃO.
const TEXTOS_IDEIAS = {
  pesquisa: { trabalho: 'Pesquisando ideias', novas: n => (n === 1 ? '1 ideia nova pra você ver' : `${n} ideias novas pra você ver`) },
  edicao: { trabalho: 'Estudando um estilo de edição' },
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
    const espera = aqui.find(f => ETAPAS[f.etapa].tipo === 'espera');
    if (espera) return { ...base, estado: 'esperando', texto: textoDaEspera(espera), fila }; // na Análise diz qual leitura vem
    // A video waiting for its turn (`naFila`) is not what the room is doing: it may be studying a style.
    const trabalhos = aqui.filter(f => ETAPAS[f.etapa].tipo === 'trabalho'), agora = trabalhos.find(f => !f.naFila);
    if (agora) return { ...base, estado: 'trabalhando', texto: ETAPAS[agora.etapa].texto, fila };
    if (ideias?.trabalhos[s.chave]) return { ...base, estado: 'trabalhando', texto: TEXTOS_IDEIAS[s.chave].trabalho, fila };
    if (trabalhos.length) return { ...base, estado: 'trabalhando', texto: ETAPAS[trabalhos[0].etapa].texto, fila };
    if (ideias?.novas[s.chave]) return { ...base, estado: 'esperando', texto: TEXTOS_IDEIAS[s.chave].novas(ideias.novas[s.chave]), fila };
    return { ...base, estado: 'ocioso', texto: 'Sem vídeos agora', fila: 0 };
  });
}
