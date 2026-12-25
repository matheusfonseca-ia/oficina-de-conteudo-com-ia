// The scripts of a video by angle (lib/angulos.mjs): side by side for the student to choose one, and the ones that were not chosen. The buttons
// belong to src/acoes.js; `data-angulo` says which script each one is about ('' is the one from before the angles).
import { ANGULOS, QUANTOS_ANGULOS, ehAngulo, nomeDoAngulo, roteirosDe } from '../lib/angulos.mjs';
import { outrosAngulos } from '../lib/ficha.mjs';
import { comeco } from '../lib/comeco.mjs';
import { folha, inteiro, NO_TITULO, pularPostagem, selo, trilha, voltar } from './cartoes.js';
import { esc } from './util.js';

const chaveDe = angulo => angulo ?? 'antes';
export const rascunhoDoAngulo = (id, angulo) => `revisao-${id}-${chaveDe(angulo)}`;
const praQue = angulo => (ehAngulo(angulo) ? ANGULOS[angulo].pra : 'O que você já tinha');
const nomeEPraQue = angulo => `<b>${esc(nomeDoAngulo(angulo))}</b><span>${esc(praQue(angulo))}</span>`;
const botao = (acao, angulo, texto, classe = '') => `<button${classe && ` class="${classe}"`} data-acao="${acao}" data-angulo="${esc(angulo ?? '')}" aria-label="${texto}: ${esc(nomeDoAngulo(angulo))}">${texto}</button>`;
export const inspirado = v => (v.referencia ? `<div class="etapa">Inspirado em: ${esc(v.referencia.titulo)}</div>` : '');
// Over the script to record, or the only one: nothing is said of one from before the angles.
export const cabecaDoAngulo = angulo => (ehAngulo(angulo) ? `<div class="nome-do-angulo">${nomeEPraQue(angulo)}</div>` : '');

// Another video already made with this script ("Gravar também").
export const irmaoDe = (v, angulo) => { const n = roteirosDe(v).findIndex(r => r.angulo === angulo); return n < 0 ? null : window.ESC.ultimoEstado.videos.find(x => x.irmaoDe === v.id && x.irmaoNumero === n) || null; };

// "Ver outros ângulos", while there are fewer than three.
export function verOutros(v) {
  const faltam = QUANTOS_ANGULOS - roteirosDe(v).length;
  return faltam > 0 ? `<div class="ver-outros"><button data-acao="mais-angulos">Ver outros ângulos</button><div class="etapa">O Roteiro escreve mais ${faltam > 1 ? 'dois jeitos' : 'um jeito'} de gravar a mesma ideia.</div></div>` : '';
}

// ---- to choose ----
// One column each, with the whole window for them (the list steps aside: src/roteiro.js). Narrow, or with the list back, one script at a time and
// their names on top: the page has both, and src/shell.html says which one shows. "Gravar este" stays in view while the text goes by.
export function tresColunas(v, { naTela = null, mudando = new Set() } = {}) {
  const lista = roteirosDe(v), daVez = lista.find(r => chaveDe(r.angulo) === naTela) || lista[0];
  const coluna = ({ angulo, roteiro }) => {
    const chave = rascunhoDoAngulo(v.id, angulo), aberto = mudando.has(chave), nome = esc(nomeDoAngulo(angulo));
    const campo = `<div class="mudanca" data-de="${esc(chave)}"><textarea data-campo="revisao" data-rascunho="${esc(chave)}" rows="2" placeholder="O que mudar neste? Ex.: gancho mais forte, mais curto" aria-label="O que mudar no roteiro ${nome}"></textarea><div class="acoes"><button data-desistir="${esc(chave)}">Cancelar</button>${botao('revisar', angulo, 'Pedir ajuste')}</div></div>`;
    return `<section class="angulo${angulo === daVez.angulo ? ' na-tela' : ''}" data-parte="${esc(chaveDe(angulo))}" aria-label="${nome}"><header>${nomeEPraQue(angulo)}${v.roteiro && angulo === v.angulo ? selo('Escolhido antes') : ''}</header>${folha(roteiro)}
      <div class="gravar"><div class="gravar-este">${roteiro.duracaoSegundos ? `<span title="Duração aproximada">${roteiro.duracaoSegundos} s</span>` : ''}${botao('aprovar', angulo, 'Gravar este', 'forte')}</div>${aberto ? campo : ''}</div>
      ${aberto ? '' : `<div class="quietos"><button class="link" data-modificar="${esc(chave)}" aria-label="Pedir ajuste: ${nome}">Pedir ajuste</button>${botao('aprovar-estilo', angulo, 'Usar como estilo', 'link')}${botao('ler', angulo, 'Ler em tela cheia', 'link')}</div>`}</section>`;
  };
  return `<div class="topo-dos-angulos"><div>${voltar(`${lista.length} jeitos de gravar`, comeco(v.tema || v.id, NO_TITULO))}${inteiro(v.tema)}</div>${trilha(v)}</div>
    <div class="nomes-dos-angulos" role="group" aria-label="Jeitos de gravar">${lista.map(({ angulo }) => `<button data-cartao="${esc(chaveDe(angulo))}"${angulo === daVez.angulo ? ' class="aqui" aria-current="true"' : ''}>${nomeEPraQue(angulo)}</button>`).join('')}</div>
    <div class="angulos">${lista.map(coluna).join('')}</div>
    <div class="depois-dos-angulos"><div class="etapa"><b>Usar como estilo</b> também escolhe o roteiro, e os próximos saem parecidos com ele.</div>${inspirado(v)}${verOutros(v)}${pularPostagem(v)}</div>`;
}

// ---- chosen already ----
// The others stay with the video: to read, to change to while there is no recording, or to become another video.
export function outrosAngulosHtml(v, aberto = false) {
  const outros = outrosAngulos(v), linha = ({ angulo }) => {
    const irmao = irmaoDe(v, angulo);
    return `<div class="outro-angulo"><div class="nome-do-angulo">${nomeEPraQue(angulo)}</div><div class="acoes">${botao('ler', angulo, 'Ler')}${botao('trocar-angulo', angulo, 'Trocar por este')}${irmao ? `<button data-acao="ver-video" data-video="${esc(irmao.id)}" aria-label="Ver o vídeo: ${esc(nomeDoAngulo(angulo))}">Ver o vídeo</button>` : botao('gravar-tambem', angulo, 'Gravar também')}</div></div>`;
  };
  return (outros.length ? `<details class="outros-angulos" data-guardado="angulos-${esc(v.id)}"${aberto ? ' open' : ''}><summary>Outros ângulos (${outros.length})</summary>${outros.map(linha).join('')}<div class="etapa"><b>Gravar também</b> cria outro vídeo com aquele roteiro. Este continua aqui.</div></details>` : '') + verOutros(v);
}
