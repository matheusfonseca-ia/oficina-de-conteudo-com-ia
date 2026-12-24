// The frequent questions: a small button next to "Ver o guia" opens them. The answers are ours (never typed by anyone), so they
// can carry HTML. When something of the Oficina changes, the answer changes here too.
import { $, esc } from './util.js';

export const DUVIDAS = [
  ['Começando', [
    ['Por onde eu começo?', 'Se você já tem o vídeo gravado, clique em <b>Já gravei</b> e escolha o arquivo. Se ainda não gravou, clique em <b>Tenho uma ideia</b>: a Pesquisa traz ideias com referência e o Roteiro escreve o texto pra você gravar. Pra não gravar nada, clique em <b>Novo carrossel</b> e escreva um tema.'],
    ['Apareceu que a IA está sem login. E agora?', 'Entrar no aplicativo do Claude não basta: a Oficina usa o Claude do Terminal. Abra o Terminal, digite <code>claude auth login</code>, entre na sua conta pelo navegador e volte aqui pra clicar em <b>Tentar de novo</b>.'],
    ['Preciso pagar alguma coisa a mais?', 'A Oficina usa o plano do Claude que você já tem. O Post for Me (US$ 10 por mês, pra publicar daqui e ler os números) e o Apify (pra ver quantas views cada referência teve) são opcionais.'],
  ]],
  ['Edição', [
    ['Quanto tempo demora pra editar um vídeo?', 'Depende do tamanho do vídeo e do formato. Um vídeo de 15 segundos levou cerca de 20 minutos no nosso teste. Você pode fazer outra coisa enquanto isso, mas deixe o computador ligado e a Oficina aberta.'],
    ['Como eu vejo o vídeo antes de aprovar?', 'Quando a edição termina, a Oficina monta uma prévia. Clique em <b>Assistir a prévia</b> no cartão do vídeo. Ela é mais leve que o vídeo final, que só é gerado quando você aprova.'],
    ['Não gostei de alguma coisa. Como eu peço pra mudar?', 'Escreva embaixo de <b>Quer mudar algo?</b>, ao lado da prévia, e clique em <b>Pedir ajuste</b>. Quanto mais direto, melhor: “legenda maior”, “tira a música”, “corta a primeira frase”.'],
    ['Já exportei. Ainda dá pra mudar?', 'Dá. Abra o vídeo em <b>Prontos</b>, na aba <b>Conteúdos</b>, e clique em <b>Editar de novo</b>. A versão que existe continua guardada.'],
    ['Como eu uso o mesmo estilo nos próximos vídeos?', 'Abra o vídeo em <b>Prontos</b> e clique em <b>Guardar este estilo de edição</b>. Pra copiar o estilo de um vídeo de outra pessoa, cole o link dele na aba <b>Edição</b>, em <b>Estilo novo</b>.'],
    ['O link do vídeo de referência não funcionou.', 'Algumas redes não deixam baixar sem login (acontece no Instagram). Baixe o vídeo você mesmo e use <b>Mandar o arquivo</b>, na aba <b>Edição</b>.'],
    ['Posso cancelar uma edição no meio?', 'Pode. Clique em <b>Cancelar a edição</b>. O vídeo fica em <b>Cancelados</b>, no fim da lista, e volta quando você clicar em <b>Voltar pra edição</b>.'],
  ]],
  ['Carrosséis', [
    ['Quanto um carrossel gasta do meu plano do Claude?', 'Cada carrossel faz pelo menos cinco pedidos ao Claude: escrever, revisar, escolher a arte, conferir os slides e fazer as legendas. Corrigir um texto, trocar a imagem ou mudar a ordem na tela não gasta nada. Pedir uma mudança por escrito gasta.'],
    ['Por que o primeiro carrossel demora mais?', 'Porque antes dele a Edição desenha o seu estilo: oito tipos de slide, testados com pouco e com muito texto. No nosso teste, o estilo levou de 5 a 8 minutos e cada carrossel, de 2 a 4. No seu computador pode mudar. O estilo é feito uma vez: os próximos carrosséis já usam o que você aprovou.'],
    ['Posso usar a minha fonte, o meu logo e as minhas fotos?', 'Pode. Na aba <b>Edição</b>, abra <b>Estilos de carrossel</b> e mande os arquivos. O que você mudar na marca entra no próximo estilo ou na próxima mudança que você pedir. As fotos já valem pro próximo carrossel.'],
    ['Por que uma rede está desligada na hora de publicar?', 'Porque ela não aceita aquele carrossel. O YouTube e o Pinterest não recebem carrossel por aqui. O X e o Bluesky recebem até 4 slides. O motivo aparece embaixo do nome da rede.'],
    ['Posso mudar o carrossel depois de aprovar?', 'Se você vai postar na mão, pode: clique em <b>Voltar e mudar</b> até marcar <b>Já postei</b>. Se você agendou, cancele o agendamento e ele volta pra aprovação. Depois que saiu numa rede, não dá mais pra mudar daqui.'],
  ]],
  ['Prontos e postagem', [
    ['Onde ficam os meus vídeos e carrosséis?', 'Em <b>Prontos</b>, na aba <b>Conteúdos</b>, com a legenda junto. No computador, tudo fica na pasta <code>.oficina-de-conteudo</code>, dentro da pasta do seu usuário.'],
    ['A Oficina posta sozinha?', 'Só se você conectar o Post for Me e aprovar cada post. Sem ele, copie a legenda, baixe o vídeo ou os slides e poste na mão.'],
    ['Por que a Análise está parada?', 'Ela lê os números pelo Post for Me. Conecte clicando no chefe, no meio da Oficina, na aba <b>Conexões</b>. Ela lê os números 48 horas e 7 dias depois do post, com a Oficina aberta.'],
  ]],
  ['Problemas e atualização', [
    ['Um vídeo ou carrossel parou com erro. O que eu faço?', 'Leia o aviso no cartão, resolva o que ele pede e clique em <b>Tentar de novo</b>. O que já foi feito não se perde. Se o limite do seu plano acabou, espere liberar e tente de novo.'],
    ['Posso fechar a Oficina no meio do trabalho?', 'Melhor esperar terminar. Se fechar, nada se perde: quando você abrir de novo, a sala retoma o trabalho.'],
    ['Como eu atualizo a Oficina?', 'Se você baixou com git, abra o Terminal na pasta da Oficina, rode <code>git pull</code> e depois o instalador. Se baixou o ZIP, troque a pasta pela nova e rode o instalador. O que você já fez não é apagado.'],
    ['Os meus dados vão pra algum lugar?', 'Os vídeos e as chaves ficam no seu computador. O que as salas precisam ler (a fala, os textos, imagens do vídeo, dos slides e as fotos que você mandar) vai pra IA que você usa. O seu nome e o seu e-mail não vão.'],
  ]],
];

const abrir = () => { $('#duvidas').classList.add('aberta'); $('#duvidas-fechar').focus({ preventScroll: true }); };
function fechar() {
  if (!$('#duvidas').classList.contains('aberta')) return false;
  $('#duvidas').classList.remove('aberta'); $('#ver-duvidas').focus({ preventScroll: true });
  return true;
}
export function iniciarDuvidas() {
  // `name`: opening one closes the one that was open.
  $('#duvidas-lista').innerHTML = DUVIDAS.map(([grupo, itens]) => `<div class="grupo">${esc(grupo)}</div>${itens.map(([p, r]) => `<details name="duvida"><summary>${esc(p)}</summary><p>${r}</p></details>`).join('')}`).join('');
  $('#ver-duvidas').addEventListener('click', abrir);
  $('#duvidas-fechar').addEventListener('click', fechar);
  $('#duvidas').addEventListener('click', e => { if (e.target === e.currentTarget) fechar(); });
  // Before the scene's own Esc (which would also move the camera).
  addEventListener('keydown', e => { if (e.key === 'Escape' && fechar()) e.stopImmediatePropagation(); }, true);
}
