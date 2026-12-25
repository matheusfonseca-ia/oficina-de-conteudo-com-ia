// The room of Roteiro: the videos whose script waits for the student, the ones waiting for the recording and, from the idea bank
// (src/ideias.js), the new scripts and the models.
import { api } from './api.js';
import { esperandoVoce, salaDoVideo } from '../lib/esperando.mjs';
import { roteirosDe } from '../lib/angulos.mjs';
import { cabecaDoAngulo, inspirado, outrosAngulosHtml, rascunhoDoAngulo, tresColunas, verOutros } from './angulos.js';
import { aoAbrirItem } from './janela.js';
import { ajuste, blocoDeErro, comecarPor, duas, folha, grupo, leitura, nadaAberto, pastaDoVideo, pastas, pularPostagem, situacaoDe, trabalho, trilha, voltar } from './cartoes.js';
import { criarSalaComIdeias, detalheDosRoteiros, idsDosRoteiros, ligarRoteiro, listaDosRoteiros, estaAberto, mostrarNosRoteiros, soNaLista } from './ideias.js';
import { botaoDeArquivo, campoDeArquivo } from './arquivo.js';
import { telaQueMuda } from './cliques.js';
import { comAviso, comeco, esc } from './util.js';

const oRoteiro = (v, { angulo, roteiro }) => cabecaDoAngulo(angulo) + folha(roteiro) + inspirado(v);
const escolhendo = v => v.etapa === 'aprovacao-roteiro' && !v.erro && !v.trabalhando && roteirosDe(v).length > 1;
const paraAprovar = v => leitura(oRoteiro(v, roteirosDe(v)[0]), `<button class="forte largo" data-acao="aprovar">Aprovar roteiro</button><button class="largo" data-acao="aprovar-estilo">Aprovar e usar como estilo</button><div class="etapa">Como estilo, os próximos roteiros saem parecidos com este.</div>
  <hr><div class="titulo-bloco">Quer mudar algo?</div>${ajuste(v, 'Ex.: gancho mais forte, mais curto')}<button class="largo" data-acao="revisar">Pedir ajuste</button><hr>${verOutros(v)}<hr><button class="largo" data-acao="ler">Ler em tela cheia</button>${pularPostagem(v)}`);
const enviar = botaoDeArquivo('gravacao', 'Enviar gravação', { classe: 'forte largo' });
const paraGravar = v => (v.roteiro ? leitura(oRoteiro(v, v) + outrosAngulosHtml(v, estaAberto(`angulos-${v.id}`)), `<div class="titulo-bloco">Agora é com você</div><div class="etapa">Grave o vídeo lendo o roteiro e mande o arquivo aqui.</div>${enviar}<hr><button class="largo" data-acao="ler">Ler pra gravar</button>${pularPostagem(v)}`)
  : `<div class="ficha"><div class="etapa">Grave o vídeo e mande o arquivo aqui.</div><div class="acoes">${enviar}</div></div>${pularPostagem(v)}`);
// While one is written again, or others are, nothing of what there is gets lost: said right there.
function oQueFica(v) {
  const varios = roteirosDe(v).length > 1; if (!v.maisAngulos && !v.revisao) return '';
  if (v.maisAngulos || v.erro) return varios ? 'Os roteiros que você já tinha continuam guardados.' : 'O roteiro que você já tinha continua guardado.';
  return varios ? 'Os outros continuam como estão.' : '';
}
function doVideo(v, s) {
  if (escolhendo(v)) return `<div data-id="${esc(v.id)}">${tresColunas(v, { naTela: s.naTela.get(v.id), mudando: s.modificando })}</div>`;
  for (const { angulo } of roteirosDe(v)) s.modificando.delete(rascunhoDoAngulo(v.id, angulo)); // asked, or one was chosen: those fields are done
  const corpo = v.erro || v.trabalhando ? null : v.etapa === 'aprovacao-roteiro' && roteirosDe(v).length ? paraAprovar(v) : v.etapa === 'aguardando-gravacao' ? paraGravar(v) : null, fica = v.etapa === 'roteiro' ? oQueFica(v) : '';
  return `<div data-id="${esc(v.id)}">${voltar(v.tema || v.id, situacaoDe(v))}${trilha(v)}${corpo ?? `<div class="ficha">${v.erro ? blocoDeErro(v) : trabalho(v)}${fica && `<div class="etapa o-que-fica">${fica}</div>`}</div>${pularPostagem(v)}`}</div>`;
}

// The three arrive while the video is open: they take the place of the list, and a click that was on its way to it is not a choice.
const chegaram = telaQueMuda(); let naTela = null; // the video on the screen that has nothing to choose yet
function html(s, e, foi) {
  const daqui = e.videos.filter(x => salaDoVideo(x) === 'roteiro'), gravar = daqui.filter(x => x.etapa === 'aguardando-gravacao' && !x.erro && !x.trabalhando);
  const espera = daqui.filter(x => !gravar.includes(x) && (x.erro || esperandoVoce(x, e))), andando = daqui.filter(x => !gravar.includes(x) && !espera.includes(x));
  const ids = [...daqui.map(x => x.id), ...idsDosRoteiros()]; if (!foi) s.escolher(ids);
  const v = daqui.find(x => x.id === s.aberta), lista = (l, sim = false) => pastas(l.map(x => ({ ...pastaDoVideo(x, sim), aqui: x.id === s.aberta })));
  const nada = () => (espera.length ? nadaAberto(espera.length === 1 ? 'Um roteiro espera você' : `${espera.length} roteiros esperam você`, 'Leia, peça o que quiser mudar e escolha o que você vai gravar.', comecarPor(espera))
    : gravar.length ? nadaAberto(gravar.length === 1 ? 'Um roteiro pronto pra gravar' : `${gravar.length} roteiros prontos pra gravar`, 'Abra o roteiro, grave o vídeo e mande o arquivo.', comecarPor(gravar))
    : ids.length ? nadaAberto('Escolha um roteiro', 'Clique num roteiro da lista pra ler ele inteiro aqui.')
    : nadaAberto('Nenhum roteiro ainda', 'Escolha uma ideia na Pesquisa e clique em <b>Fazer vídeo</b>. O roteiro aparece aqui pra você ler e aprovar.', '<button class="forte" data-abrir="pesquisa" data-chave="lista">Ver as ideias</button>'));
  // With nothing to open nor to list, the narrow window shows where to start. Choosing between scripts takes the whole window; Voltar brings the list back.
  if (v && escolhendo(v) && naTela === v.id) chegaram.mudou(); naTela = v && !escolhendo(v) ? v.id : null;
  const semLista = !foi && !!v && escolhendo(v) && !s.naLista;
  return duas({ aberto: (!ids.length && !soNaLista()) || (!s.naLista && !!s.aberta), detalhe: foi || (v ? doVideo(v, s) : detalheDosRoteiros(s.aberta) || nada()),
    lista: semLista ? '' : grupo('Esperando você', lista(espera, true)) + grupo('Esperando a gravação', lista(gravar, true)) + grupo('Trabalhando', lista(andando)) + listaDosRoteiros() });
}

export function iniciarRoteiro() {
  const s = criarSalaComIdeias('roteiro', { html, colunas: true });
  s.el.addEventListener('click', e => { if (e.target.closest('.angulo button') && chegaram.cedo()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  ligarRoteiro(s);
  aoAbrirItem('roteiro', mostrarNosRoteiros);
  const achar = id => window.ESC.ultimoEstado.videos.find(x => x.id === id);
  campoDeArquivo('gravacao', { aceita: 'video/*', alvo: b => { const { id } = b.closest('[data-id]').dataset; return { id, nome: achar(id)?.tema || id }; },
    sumiu({ id, nome }) { const v = achar(id); return v?.etapa === 'aguardando-gravacao' && !v.trabalhando ? null : `“${comeco(nome)}” não está mais esperando gravação.`; },
    async enviar([f], { id }) { try { await comAviso(f.name, () => api.uploadBruto(id, f)); } catch (err) { alert(err.message); } } });
  return s;
}
