// The angles a video script can take, and what a ficha or an idea has of them. Pure — no node:* imports, because the page (src/) bundles it too.
// A closed list, so that who uses the Oficina learns the names. `nome` and `pra` are what the screen shows; `como` is what the angle does to
// the video, told to the Claude: what it is made of, in which order and where it ends. No sample sentence in there, because an example becomes a mould. Nor a name for a part that
// somebody could say out loud: "a correção", "o detalhe que faz dar certo" and "o porquê" were once in here, and came back spoken in nearly every script.
export const ANGULOS = Object.freeze({
  historia: { nome: 'História', pra: 'Pra criar conexão', como: 'conta um acontecimento só, na ordem em que foi: a situação, o que complicou, o que o dono fez, como terminou. Não ensina no caminho: a lição é uma frase, no fim, e sai do que aconteceu.' },
  passos: { nome: 'Passo a passo', pra: 'Pra ser salvo', como: 'mostra logo o resultado e ensina a chegar nele, uma ação por bloco, na ordem de execução, com precisão suficiente pra um iniciante repetir sozinho com o vídeo salvo.' },
  contraria: { nome: 'Opinião contrária', pra: 'Pra dar conversa', como: 'sustenta a posição que o perfil, os produtos ou a ideia mostram que o dono defende, contra uma recomendação que as pessoas dão de verdade. Uma razão puxa a outra, a ressalva honesta cabe dentro de uma delas, e o fim é o que ele recomenda.' },
  erro: { nome: 'Erro comum', pra: 'Pra pessoa se reconhecer', como: 'acompanha alguém do público fazendo, com boa intenção, uma única coisa que o prejudica. Quem assiste se vê ali antes de saber que é um engano, sente a consequência e sai com outro jeito de agir.' },
  bastidor: { nome: 'Bastidor', pra: 'Pra ganhar confiança', como: 'mostra uma parte do trabalho do dono que quem está de fora não vê: o que ele faz ali, com que cuidado, e a razão de ser assim. Não dá conselho: quem assiste conclui sozinho que ele sabe o que faz.' },
  comparacao: { nome: 'Comparação', pra: 'Pra ajudar a decidir', como: 'leva duas escolhas possíveis pelas mesmas situações, uma situação por bloco, e termina com pra quem serve cada uma.' },
  pergunta: { nome: 'Pergunta do público', pra: 'Pra tirar uma dúvida', como: 'abre com uma dúvida do público, nas palavras dele, e responde na frase seguinte. O resto sustenta a resposta com razões concretas, e a exceção, se existe, entra no meio delas.' },
});
export const QUANTOS_ANGULOS = 3;

export const ehAngulo = chave => typeof chave === 'string' && Object.hasOwn(ANGULOS, chave);
// A script from before the angles (or one whose angle nobody knows) has none.
export const nomeDoAngulo = chave => (ehAngulo(chave) ? ANGULOS[chave].nome : 'Roteiro de antes');

// The scripts of a ficha or of an idea: [{ angulo, roteiro }]. The ones made up to 0.9.0 only have `roteiro`.
export function roteirosDe(x) {
  const lista = (Array.isArray(x?.roteiros) ? x.roteiros : []).filter(r => r?.roteiro).map(({ angulo, roteiro }) => ({ angulo: ehAngulo(angulo) ? angulo : null, roteiro }));
  return lista.length || !x?.roteiro ? lista : [{ angulo: null, roteiro: x.roteiro }];
}
// What the room is doing with the scripts of a video, or what it waits for; null when the text of the step already says it (ETAPAS, lib/ficha.mjs).
export const roteiroNaFrase = angulo => (ehAngulo(angulo) ? `o roteiro ${ANGULOS[angulo].nome}` : 'o roteiro de antes');
export function textoDosAngulos(f) {
  if (f.tipo === 'carrossel' || f.naFila) return null;
  const { length } = roteirosDe(f);
  if (f.etapa === 'aprovacao-roteiro') return length > 1 ? 'Escolha qual você vai gravar' : null;
  if (f.etapa !== 'roteiro') return null;
  if (f.maisAngulos) return 'Escrevendo outros ângulos';
  if (f.revisao) return length > 1 || ehAngulo(f.refazerAngulo) ? `Refazendo ${roteiroNaFrase(f.refazerAngulo)}` : 'Refazendo o roteiro';
  return 'Escrevendo três jeitos de gravar';
}
