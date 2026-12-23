// The guide: the camera goes to each room, its robot waves and says what it does.
// First time: mandatory, right after the onboarding. Afterwards: the small "Ver o guia" button, and it can be closed.
import { api } from './api.js';
import { CORES, ROBOS } from './layout.js';
import { $ } from './util.js';

const PASSOS = [
  { sala: 'cerebro', nome: 'Chefe', titulo: 'Eu cuido de tudo por aqui', texto: 'Guardo o que você me contou e passo pra cada agente. É por isso que o roteiro sai com o seu jeito e a pesquisa procura o que combina com você.', voce: 'Clique em mim quando quiser mudar o seu perfil, as suas pastas ou ligar outros serviços.' },
  { sala: 'pesquisa', titulo: 'Eu acho as ideias', texto: 'Procuro vídeos que já deram certo no seu assunto e transformo em ideias pra você gravar. Cada uma vem com a abertura, a referência e o motivo de ter funcionado.', voce: 'Aprove, peça pra mudar ou recuse. As outras ideias continuam guardadas na pasta.' },
  { sala: 'roteiro', titulo: 'Eu escrevo o que você vai falar', texto: 'Escrevo o roteiro do jeito que você fala, com uma abertura que prende e uma chamada no final.', voce: 'Leia, peça ajustes e aprove. Gostou muito? Use como estilo, que eu escrevo outros parecidos.' },
  { sala: 'edicao', titulo: 'Eu edito a sua gravação', texto: 'Recebo o vídeo do jeito que saiu da câmera, corto os erros e coloco legenda, imagens e efeitos. Gostou da edição de alguém? Cole o link que eu aprendo o estilo.', voce: 'Mande a gravação, escolha o formato ou um estilo guardado e assista antes de aprovar.' },
  { sala: 'postagem', titulo: 'Eu preparo o post', texto: 'Escrevo três legendas pra você escolher, com hashtags, e sugiro o melhor horário.', voce: 'Aprove a que mais combina, peça pra mudar ou recuse. Depois poste na mão, ou ligue o Post for Me pra publicar daqui.' },
  { sala: 'analise', titulo: 'Eu leio os resultados', texto: 'Olho os números do post depois de 48 horas e de 7 dias e conto o que funcionou.', voce: 'Ligue o Post for Me pra eu ler os números. O que você aprovar do que eu descobri, as outras salas passam a usar.' },
  { sala: null, nome: 'Tudo pronto', titulo: 'Por onde você quer começar?', texto: 'Ainda não sabe o que gravar? A Pesquisa traz ideias. Já tem uma gravação? Mande o vídeo e a Edição começa. Depois de prontos, os vídeos ficam guardados com a legenda.', voce: null },
];

let aberto = false;
// Resolves with where the student wants to start ('ideias' | 'videos'), or null when it was closed.
export function abrirGuia(ESC, { obrigatorio = false } = {}) {
  if (aberto) return Promise.resolve(null);
  aberto = true;
  const caixa = $('#guia'), fechar = $('#guia-fechar'), voltar = $('#guia-voltar'), seguir = $('#guia-seguir'), acoes = $('#guia-inicio');
  document.body.classList.remove('limpo'); document.body.classList.add('palco'); ESC.travar(true);
  caixa.hidden = false; fechar.hidden = obrigatorio;
  let atual = 0;
  const mostrar = i => {
    atual = Math.max(0, Math.min(PASSOS.length - 1, i));
    const p = PASSOS[atual], ultimo = atual === PASSOS.length - 1;
    caixa.style.setProperty('--sala', CORES[p.sala]?.chip || '#D1DECD');
    $('#guia-nome').textContent = p.nome || ROBOS[p.sala].nome.toLowerCase();
    $('#guia-titulo').textContent = p.titulo; $('#guia-texto').textContent = p.texto;
    $('#guia-voce').hidden = !p.voce; $('#guia-voce-texto').textContent = p.voce || '';
    $('#guia-pontos').innerHTML = PASSOS.map((_, j) => `<i class="${j === atual ? 'aqui' : j < atual ? 'feito' : ''}"></i>`).join('');
    $('#guia-conta').textContent = `${atual + 1} de ${PASSOS.length}`;
    voltar.style.visibility = atual ? 'visible' : 'hidden';
    seguir.hidden = ultimo; acoes.hidden = !ultimo;
    const corpo = $('#guia-corpo'); corpo.classList.remove('entra'); void corpo.offsetWidth; corpo.classList.add('entra');
    ESC.apresentar(p.sala);
    (ultimo ? acoes.querySelector('button') : seguir).focus({ preventScroll: true });
  };
  return new Promise(pronto => {
    const sair = destino => {
      removeEventListener('keydown', teclas, true);
      // Only the end of the guide counts as seen: closing the browser halfway brings it back.
      if (obrigatorio) api.post('/api/guia').catch(e => console.warn('guia:', e.message));
      caixa.hidden = true; document.body.classList.remove('palco'); ESC.travar(false); ESC.apresentar(null);
      aberto = false; pronto(destino);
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
