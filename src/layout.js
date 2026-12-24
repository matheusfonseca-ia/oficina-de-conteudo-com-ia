// Five rooms around the Brain, clockwise on screen from the top. Every room is at the same distance from the centre and
// the gap between neighbours, measured on screen (the camera flattens the floor), is the same for all of them: that is why the
// angles are not a flat 72 degrees. tests/layout.test.mjs measures both.
export const ORDEM = ['pesquisa', 'roteiro', 'edicao', 'postagem', 'analise'];
export const DISTANCIA = 40;
const TOPO = 225; // the top of the screen is the direction (-x, -z)
const ANGULOS = [0, 67.5, 144.5, -144.5, -67.5];
const LADO = 23;
const ilha = i => {
  const a = (TOPO + ANGULOS[i]) * Math.PI / 180;
  return { pos: [+(DISTANCIA * Math.cos(a)).toFixed(2), +(DISTANCIA * Math.sin(a)).toFixed(2)], w: LADO, d: LADO };
};
export const LAYOUT = {
  cerebro:  { pos: [0, 0],     w: 24, d: 24, raio: 12 }, // round island under the dome (the Oficina's is a 16×16 square)
  pesquisa: ilha(0),
  roteiro:  ilha(1),
  edicao:   ilha(2),
  postagem: ilha(3),
  analise:  ilha(4),
};
export const NOMES = { pesquisa: 'Pesquisa', roteiro: 'Roteiro', edicao: 'Edição', postagem: 'Postagem', analise: 'Análise' };
export const LARGURA_COLUNA = 320; // the column on the right; the same as --coluna in src/shell.html
// chip: the room on a dark background. ink: the same on a light one, dark enough to be read as text (tests/tema.test.mjs).
// led = the Oficina's neon for the same chip (DEPTS[k].led there).
export const CORES = {
  pesquisa: { chip: '#8FD3F4', ink: '#236581', piso: '#E6F4FB', led: '#1ACDFF' },
  roteiro:  { chip: '#5ADEB7', ink: '#166A52', piso: '#E9F6EF', led: '#1AFF9F' },
  edicao:   { chip: '#E69393', ink: '#A33C3C', piso: '#FAE9E7', led: '#FF3366' },
  postagem: { chip: '#BFA2E3', ink: '#7449A9', piso: '#F2ECFA', led: '#B84DFF' },
  analise:  { chip: '#98A5EF', ink: '#4552C8', piso: '#EAEDFA', led: '#476CFF' },
  cerebro:  { chip: '#D1DECD', ink: '#40674A', piso: '#E9EFE4', led: 'rainbow' },
};
// The two, for an element with the class `da-sala`: src/shell.html picks the one of the mode into --sala.
export const coresDaSala = k => `--chip: ${CORES[k].chip}; --tom: ${CORES[k].ink}`;
export const ROBOS = {
  pesquisa: { head: 'dome', shell: '#8C96A3', nome: 'PESQUISADOR' }, roteiro: { head: 'screen', shell: '#ECE8DE', nome: 'ROTEIRISTA' },
  edicao: { head: 'box', shell: '#3E434B', nome: 'EDITOR' },
  postagem: { head: 'screen', shell: '#C9CED5', nome: 'SOCIAL MEDIA' }, analise: { head: 'box', shell: '#46536E', nome: 'ANALISTA' },
};
// Where each room's card sits: outside the pentagon, so it never covers the Brain or another room.
export const LADO_PLACA = { pesquisa: 'top', roteiro: 'top-right', edicao: 'right', postagem: 'left', analise: 'top-left' };
