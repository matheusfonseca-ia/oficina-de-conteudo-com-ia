// The room of Roteiro: the videos whose script waits for the student, the ones waiting for the recording and, from the idea bank
// (src/ideias.js), the new scripts and the models.
import { api } from './api.js';
import { esperandoVoce, salaDoVideo } from '../lib/esperando.mjs';
import { textoDaEspera } from '../lib/ficha.mjs';
import { aoAbrirItem } from './janela.js';
import { ajuste, blocoDeErro, grupo, pastaDoVideo, pastas, pularPostagem, trabalho, trilha, voltar } from './cartoes.js';
import { criarSalaComIdeias, htmlDosRoteiros, ligarRoteiro, mostrarNosRoteiros } from './ideias.js';
import { comAviso, esc } from './util.js';

const roteiroCurto = r => `${r.titulo}\n\nGancho: ${r.gancho}\n\n${r.desenvolvimento.map((b, i) => `${i + 1}. ${b}`).join('\n')}${r.cta ? `\n\nChamada: ${r.cta}` : ''}`;

const paraAprovar = v => `<div class="legenda">${esc(roteiroCurto(v.roteiro))}</div>${v.referencia ? `<div class="etapa">Inspirado em: ${esc(v.referencia.titulo)}</div>` : ''}
  ${ajuste(v, 'O que mudar no roteiro? Ex.: gancho mais forte, mais curto')}
  <div class="acoes"><button data-acao="ler">Ler em tela cheia</button><button data-acao="revisar">Pedir ajuste</button></div>
  <div class="acoes"><button class="forte" data-acao="aprovar">Aprovar roteiro</button><button data-acao="aprovar-estilo" title="O Roteiro passa a escrever seguindo o jeito deste">Aprovar e usar como estilo</button></div>`;
const paraGravar = v => `<div class="etapa">Grave o vídeo e mande o arquivo aqui.</div>${v.roteiro ? `<div class="legenda">${esc(roteiroCurto(v.roteiro))}</div>` : ''}
  <div class="acoes">${v.roteiro ? '<button data-acao="ler">Ler pra gravar</button>' : ''}<label class="botao forte">Enviar gravação<input type="file" accept="video/*" data-acao="enviar-bruto" hidden></label></div>`;
function doVideo(v) {
  const corpo = v.erro ? blocoDeErro(v) : v.trabalhando ? trabalho(v) : v.etapa === 'aprovacao-roteiro' && v.roteiro ? paraAprovar(v) : v.etapa === 'aguardando-gravacao' ? paraGravar(v) : trabalho(v);
  return `<div data-id="${esc(v.id)}">${voltar(v.tema || v.id, textoDaEspera(v))}${trilha(v)}<div class="ficha">${corpo}</div>${pularPostagem(v)}</div>`;
}

function html(s, e) {
  const v = e.videos.find(x => x.id === s.aberta); if (v) return doVideo(v);
  s.aberta = null;
  const daqui = e.videos.filter(x => salaDoVideo(x) === 'roteiro'), gravar = daqui.filter(x => x.etapa === 'aguardando-gravacao' && !x.erro && !x.trabalhando);
  const espera = daqui.filter(x => !gravar.includes(x) && (x.erro || esperandoVoce(x, e))), andando = daqui.filter(x => !gravar.includes(x) && !espera.includes(x));
  return grupo('Esperando você', pastas(espera.map(x => pastaDoVideo(x, true)))) + grupo('Esperando a gravação', pastas(gravar.map(x => pastaDoVideo(x, true))))
    + grupo('Trabalhando', pastas(andando.map(x => pastaDoVideo(x)))) + htmlDosRoteiros();
}

export function iniciarRoteiro() {
  const s = criarSalaComIdeias('roteiro', { html });
  ligarRoteiro(s);
  aoAbrirItem('roteiro', pedido => { s.aberta = pedido.item; return pedido.item ? null : mostrarNosRoteiros(pedido); });
  s.el.addEventListener('change', async e => {
    const input = e.target.closest('input[data-acao="enviar-bruto"]'); if (!input) return;
    const f = input.files[0], { id } = input.closest('[data-id]').dataset; input.value = '';
    if (f) try { await comAviso(f.name, () => api.uploadBruto(id, f)); } catch (err) { alert(err.message); }
  });
  return s;
}
