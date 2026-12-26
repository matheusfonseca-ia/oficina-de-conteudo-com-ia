// The guide: the camera goes to each room, its robot waves and says what it does.
// First time: mandatory, right after the onboarding. Afterwards: the small "Ver o guia" button, and it can be closed.
import { api } from './api.js';
import { segurarSegundoClique } from './cliques.js';
import { coresDaSala, ROBOS } from './layout.js';
import { edicaoNoComputador } from './no-computador.js';
import { $ } from './util.js';

const ABRIR = 'Depois do guia, clique na sala pra abrir.'; // during it the camera is locked and a room does not open. The boss is not a room: he says it his own way
// `la`: what is said instead when the editing runs on her computer, where the recordings stay.
export const PASSOS = [
  { sala: 'cerebro', nome: 'Chefe', titulo: 'Eu cuido de tudo por aqui', texto: 'Guardo o que você me contou e passo pra cada agente. É por isso que o roteiro sai com o seu jeito e a pesquisa procura o que combina com você.', voce: 'Clique em mim quando quiser mudar o seu perfil, as suas pastas ou a estratégia do mês, ou ligar as suas redes.',
    la: { voce: 'Clique em mim quando quiser mudar o seu perfil, as suas pastas ou a estratégia do mês, ou ligar o seu computador e as suas redes.' } },
  { sala: 'pesquisa', titulo: 'Eu acho as ideias', texto: 'Procuro o que já deu certo no seu assunto e transformo em ideias. Cada uma vem com a abertura, a referência e o motivo de ter funcionado, e pode virar vídeo, carrossel ou os dois.', voce: `${ABRIR} Escolha se a ideia vira vídeo ou carrossel, peça pra mudar ou recuse. As outras continuam guardadas na pasta.` },
  { sala: 'roteiro', titulo: 'Eu escrevo os textos', texto: 'No vídeo, escrevo três jeitos de gravar a mesma ideia, cada um com abertura e chamada no final. No carrossel, escrevo o texto de cada slide. Num Tweet que parte de um tema ou de uma ideia, procuro antes uma história real pra contar.', voce: `${ABRIR} Leia os três roteiros, peça ajustes e escolha um. Grave e mande o arquivo por aqui. Gostou muito? Use como estilo, que eu escrevo outros parecidos.`,
    la: { voce: `${ABRIR} Leia os três roteiros, peça ajustes e escolha um. Grave, ponha o arquivo na pasta do seu computador e escolha ele por aqui. Gostou muito? Use como estilo, que eu escrevo outros parecidos.` } },
  { sala: 'edicao', titulo: 'Eu edito vídeos e monto carrosséis', texto: 'No vídeo, corto os erros e coloco legenda, imagens e efeitos. No carrossel, escolho as imagens, monto e confiro cada slide antes de mostrar.', la: { texto: 'No vídeo, corto os erros e coloco legenda, imagens e efeitos. Essa parte roda no seu computador, com a janela da edição aberta. No carrossel, escolho as imagens, monto e confiro cada slide antes de mostrar.' }, voce: `${ABRIR} No vídeo, escolha o estilo, acompanhe a edição e assista antes de aprovar. Quer carrosséis com a cara da sua marca? Crie aqui o seu estilo. Dá pra partir de prints de um que você admira.` },
  { sala: 'postagem', titulo: 'Eu preparo o post', texto: 'Escrevo três legendas com hashtags e sugiro o melhor horário.', voce: `${ABRIR} Escolha a legenda. No carrossel, confira os slides, mude o que quiser e aprove. No calendário, dê um dia pra cada conteúdo. Poste na mão, ou ligue as suas redes pra publicar daqui.` },
  { sala: 'analise', titulo: 'Eu leio os resultados', texto: 'Olho os números do post depois de 48 horas e de 7 dias e conto o que funcionou.', voce: `${ABRIR} Ligue as suas redes pra eu ler os números. O que você aprovar do que eu descobri, as outras salas passam a usar.` },
  { sala: null, nome: 'Tudo pronto', titulo: 'Por onde você quer começar?', texto: 'Ainda não sabe sobre o que falar? A Pesquisa traz ideias. Quer um carrossel? Escreva um tema ou cole um texto. Um vídeo de Prontos também vira carrossel. Já tem uma gravação? Mande o vídeo e a Edição começa. Daqui pra frente, tudo que precisar de você aparece na coluna da direita.', voce: null,
    la: { texto: 'Ainda não sabe sobre o que falar? A Pesquisa traz ideias. Quer um carrossel? Escreva um tema ou cole um texto. Um vídeo de Prontos também vira carrossel. Já tem uma gravação? Ponha na pasta do seu computador, escolha ela em Já gravei e a Edição começa. Daqui pra frente, tudo que precisar de você aparece na coluna da direita.' } },
];

let aberto = false;
// `data-passo` says which step a button is for: the second click of a double click on Continuar does not go through a screen nobody read.
export const iniciarGuia = () => segurarSegundoClique($('#guia'));
// Resolves with where the student wants to start ('ideias' | 'carrossel' | 'videos'), or null when it was closed.
export function abrirGuia(ESC, { obrigatorio = false } = {}) {
  if (aberto) return Promise.resolve(null);
  aberto = true; const quem = document.activeElement;
  const caixa = $('#guia'), fechar = $('#guia-fechar'), voltar = $('#guia-voltar'), seguir = $('#guia-seguir'), acoes = $('#guia-inicio');
  document.body.classList.remove('limpo'); document.body.classList.add('palco'); ESC.travar(true);
  caixa.hidden = false; fechar.hidden = obrigatorio;
  let atual = 0;
  const mostrar = i => {
    atual = Math.max(0, Math.min(PASSOS.length - 1, i));
    const p = { ...PASSOS[atual], ...(edicaoNoComputador() && PASSOS[atual].la) }, ultimo = atual === PASSOS.length - 1;
    caixa.style.cssText = coresDaSala(p.sala || 'cerebro');
    $('#guia-nome').textContent = p.nome || ROBOS[p.sala].nome.toLowerCase();
    $('#guia-titulo').textContent = p.titulo; $('#guia-texto').textContent = p.texto;
    $('#guia-voce').hidden = !p.voce; $('#guia-voce-texto').textContent = p.voce || '';
    $('#guia-pontos').innerHTML = PASSOS.map((_, j) => `<i class="${j === atual ? 'aqui' : j < atual ? 'feito' : ''}"></i>`).join('');
    $('#guia-conta').textContent = `${atual + 1} de ${PASSOS.length}`;
    voltar.style.visibility = atual ? 'visible' : 'hidden'; seguir.dataset.passo = voltar.dataset.passo = atual;
    seguir.hidden = ultimo; acoes.hidden = !ultimo;
    const corpo = $('#guia-corpo'); corpo.classList.remove('entra'); void corpo.offsetWidth; corpo.classList.add('entra');
    ESC.apresentar(p.sala);
    (ultimo ? acoes.querySelector('button') : seguir).focus({ preventScroll: true });
  };
  return new Promise(pronto => {
    const sair = destino => {
      removeEventListener('keydown', teclas, true);
      // Only the end of the guide counts as seen: closing the browser halfway brings it back.
      if (obrigatorio || destino) api.post('/api/guia').catch(e => console.warn('guia:', e.message));
      caixa.hidden = true; document.body.classList.remove('palco'); ESC.travar(false); ESC.apresentar(null);
      aberto = false; quem?.focus({ preventScroll: true }); pronto(destino); // back to "Ver o guia"; what comes next may take it from there
    };
    const teclas = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!obrigatorio) sair(null); }
      else if (e.key === 'ArrowRight' && atual < PASSOS.length - 1) mostrar(atual + 1);
      else if (e.key === 'ArrowLeft') mostrar(atual - 1);
    };
    addEventListener('keydown', teclas, true);
    seguir.onclick = () => mostrar(atual + 1); voltar.onclick = () => mostrar(atual - 1); fechar.onclick = () => sair(null);
    acoes.onclick = e => { const b = e.target.closest('button[data-destino]'); if (b) sair(b.dataset.destino); };
    mostrar(0);
  });
}
