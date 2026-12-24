// The frequent questions: a small button next to "Ver o guia" opens them. The answers are ours (never typed by anyone), so they
// can carry HTML. When something of the Oficina changes, the answer changes here too.
import { registrarCamada, aoAbrir, aoFechar } from './camadas.js';
import { $, esc } from './util.js';

export const DUVIDAS = [
  ['Começando', [
    ['Por onde eu começo?', 'Se você já tem o vídeo gravado, clique em <b>Já gravei</b> e escolha o arquivo. Se ainda não gravou, clique em <b>Tenho uma ideia</b>: a Pesquisa traz ideias com referência e o Roteiro escreve o texto pra você gravar. Pra não gravar nada, clique em <b>Novo carrossel</b> e escreva um tema.'],
    ['Como eu abro uma sala?', 'Clique nela no escritório: vale o chão, os móveis, o robô ou o botão <b>Abrir</b> da placa. Quando a sala espera por você, esse botão diz o que falta. As teclas de 1 a 5 também abrem. Dentro da janela, os nomes no topo levam pras outras salas. Pra voltar pro escritório, clique no × ou aperte Esc. Na coluna da direita, clicar num vídeo ou carrossel abre a sala certa, já nele.'],
    ['Como troco pro modo claro?', 'Clique em <b>Modo claro</b>, embaixo do escritório, ao lado de <b>Dúvidas</b>. Se uma janela estiver aberta, feche ela primeiro. Pra voltar, o mesmo botão vira <b>Modo escuro</b>. A Oficina lembra da sua escolha quando você abrir de novo.'],
    ['Apareceu que a IA está sem login. E agora?', 'Entrar no aplicativo do Claude não basta: a Oficina usa o Claude do Terminal. Abra o Terminal, digite <code>claude auth login</code>, entre na sua conta pelo navegador e volte aqui pra clicar em <b>Tentar de novo</b>.'],
    ['Preciso pagar alguma coisa a mais?', 'A Oficina usa o plano do Claude que você já tem. O Post for Me (US$ 10 por mês, pra publicar daqui e ler os números) e o Apify (pra ver quantas views cada referência teve) são opcionais.'],
  ]],
  ['Edição', [
    ['Quanto tempo demora pra editar um vídeo?', 'Depende do tamanho do vídeo e do formato. Um vídeo de 15 segundos levou cerca de 20 minutos no nosso teste. Você pode fazer outra coisa enquanto isso, mas deixe o computador ligado e a Oficina aberta.'],
    ['O tempo que falta é exato?', 'Não, é um palpite. A Oficina mede quanto demoram as suas edições e faz a conta pelo tamanho da gravação e pelo que a barra já andou, então ela aprende com os seus próprios vídeos. Na primeira edição ela ainda não tem como estimar. O número pode subir um pouco quando uma parte demora. Se passar do previsto, aparece <b>Está demorando mais que o costume</b>, e a edição continua normalmente.'],
    ['Como eu vejo o vídeo antes de aprovar?', 'Quando a edição termina, a Oficina monta uma prévia. Abra o vídeo na sala <b>Edição</b>: ela toca ali mesmo, e <b>Ver maior</b> abre em tamanho grande. Ela é mais leve que o vídeo final, que só é gerado quando você aprova.'],
    ['Não gostei de alguma coisa. Como eu peço pra mudar?', 'Ao lado da prévia, clique em <b>Modificar</b>, escreva o que mudar e clique em <b>Pedir a mudança</b>. Quanto mais direto, melhor: “legenda maior”, “tira a música”, “corta a primeira frase”.'],
    ['Já exportei. Ainda dá pra mudar?', 'Dá. Abra o vídeo em <b>Prontos</b>, na coluna da direita, e clique em <b>Editar de novo</b>. A versão que existe continua guardada.'],
    ['Como uso o estilo de um vídeo que já fiz?', 'Todo vídeo que você exporta vira um estilo sozinho. Quando a próxima gravação pedir o formato e o estilo, abra ela na sala <b>Edição</b>, clique num dos cartões, assista e clique em <b>Usar este estilo</b>. Se quiser decidir tudo de novo, clique em <b>Escolher do zero</b>. Pra copiar o estilo de um vídeo de outra pessoa, cole o link dele na sala <b>Edição</b>, em <b>Estilos de vídeo</b>.'],
    ['O link do vídeo de referência não funcionou.', 'Algumas redes não deixam baixar sem login (acontece no Instagram). Baixe o vídeo você mesmo e use <b>Mandar o arquivo</b>, na sala <b>Edição</b>.'],
    ['Posso cancelar uma edição no meio?', 'Pode. Abra o vídeo na sala <b>Edição</b> e clique em <b>Cancelar a edição</b>. Ele fica em <b>Cancelados</b>, na coluna da direita, e volta quando você clicar em <b>Voltar pra edição</b>.'],
  ]],
  ['Carrosséis', [
    ['Quanto um carrossel gasta do meu plano do Claude?', 'Cada carrossel faz pelo menos cinco pedidos ao Claude: escrever, revisar, escolher a arte, conferir os slides e fazer as legendas. Corrigir um texto, trocar a imagem ou mudar a ordem na tela não gasta nada. Pedir uma mudança por escrito gasta.'],
    ['Por que o primeiro carrossel demora mais?', 'Porque antes dele a Edição desenha o seu estilo: oito tipos de slide, testados com pouco e com muito texto. No nosso teste, o estilo levou de 5 a 8 minutos e cada carrossel, de 2 a 4. No seu computador pode mudar. O estilo é feito uma vez: os próximos carrosséis já usam o que você aprovou.'],
    ['Posso usar a minha fonte, o meu logo e as minhas fotos?', 'Pode. Na sala <b>Edição</b>, abra <b>Estilos de carrossel</b> e mande os arquivos. O que você mudar na marca entra no próximo estilo ou na próxima mudança que você pedir. As fotos já valem pro próximo carrossel.'],
    ['Por que uma rede está desligada na hora de publicar?', 'Porque ela não aceita aquele carrossel. O YouTube e o Pinterest não recebem carrossel por aqui. O X e o Bluesky recebem até 4 slides. O motivo aparece embaixo do nome da rede.'],
    ['Posso mudar o carrossel depois de aprovar?', 'Se você vai postar na mão, pode: clique em <b>Voltar e mudar</b> até marcar <b>Já postei</b>. Se você agendou, cancele o agendamento e ele volta pra aprovação. Depois que saiu numa rede, não dá mais pra mudar daqui.'],
  ]],
  ['Prontos e postagem', [
    ['Onde ficam os meus vídeos e carrosséis?', 'Em <b>Prontos</b>, na coluna da direita, com a legenda junto. No computador, tudo fica na pasta <code>.oficina-de-conteudo</code>, dentro da pasta do seu usuário.'],
    ['A Oficina posta sozinha?', 'Só se você conectar o Post for Me e aprovar cada post. Sem ele, copie a legenda, baixe o vídeo ou os slides e poste na mão.'],
    ['Por que a Análise está parada?', 'Ela lê os números pelo Post for Me. Conecte clicando no chefe, no meio da Oficina, na aba <b>Conexões</b>. Ela lê os números 48 horas e 7 dias depois do post, com a Oficina aberta.'],
  ]],
  ['Problemas e atualização', [
    ['Um vídeo ou carrossel parou com erro. O que eu faço?', 'Clique nele em <b>Esperando você</b>, leia o aviso, resolva o que ele pede e clique em <b>Tentar de novo</b>. O que já foi feito não se perde. Se o limite do seu plano acabou, espere liberar e tente de novo.'],
    ['Posso fechar a Oficina no meio do trabalho?', 'Melhor esperar terminar. Se fechar, nada se perde: quando você abrir de novo, a sala retoma o trabalho.'],
    ['Como eu atualizo a Oficina?', 'Se você baixou com git, abra o Terminal na pasta da Oficina, rode <code>git pull</code> e depois o instalador. Se baixou o ZIP, troque a pasta pela nova e rode o instalador. O que você já fez não é apagado.'],
    ['Os meus dados vão pra algum lugar?', 'Os vídeos e as chaves ficam no seu computador. O que as salas precisam ler (a fala, os textos, imagens do vídeo, dos slides e as fotos que você mandar) vai pra IA que você usa. O seu nome e o seu e-mail não vão.'],
  ]],
];

const abrir = () => { $('#duvidas').classList.add('aberta'); aoAbrir('duvidas'); };
const fechar = () => { $('#duvidas').classList.remove('aberta'); aoFechar('duvidas'); };
export function iniciarDuvidas() {
  // `name`: opening one closes the one that was open.
  $('#duvidas-lista').innerHTML = DUVIDAS.map(([grupo, itens]) => `<div class="grupo">${esc(grupo)}</div>${itens.map(([p, r]) => `<details name="duvida"><summary>${esc(p)}</summary><p>${r}</p></details>`).join('')}`).join('');
  $('#ver-duvidas').addEventListener('click', abrir);
  $('#duvidas-fechar').addEventListener('click', fechar);
  $('#duvidas').addEventListener('click', e => { if (e.target === e.currentTarget) fechar(); });
  registrarCamada({ id: 'duvidas', ordem: 60, neutro: '#duvidas-fechar', el: () => $('#duvidas'), aberta: () => $('#duvidas').classList.contains('aberta'), fechar });
}
