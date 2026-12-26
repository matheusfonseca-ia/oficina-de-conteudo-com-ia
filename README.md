# Oficina de Conteúdo com IA

Uma oficina que roda no seu computador: cinco salas com agentes de IA que levam o seu vídeo do bruto até o post pronto, usando a Máquina de Edição, e o seu carrossel, de um tema ou de um vídeo pronto, até o post. Você vê tudo numa cena 3D no navegador e só é chamado quando precisa decidir alguma coisa.

## As cinco salas

1. **Pesquisa** (funciona): traz ideias pro seu conteúdo, cada uma com a abertura pronta e um vídeo que já deu certo como referência. A mesma ideia pode virar vídeo e carrossel
2. **Roteiro** (funciona): escreve três roteiros da mesma ideia, no seu tom de voz, pra você escolher qual gravar, e aprende com os roteiros que você aprova como estilo. No carrossel, escreve o texto dos slides e, num Tweet feito de um tema ou de uma ideia, procura antes uma história real na internet
3. **Edição** (funciona): edita o vídeo com a Máquina de Edição e aprende os estilos de edição que você gosta. No carrossel, escolhe as imagens, monta e confere cada slide, e desenha o seu estilo se você quiser um
4. **Postagem** (funciona): escreve três legendas pra você escolher e tem um calendário com o dia de cada conteúdo; com as suas redes ligadas, publica ou agenda nelas
5. **Análise** (funciona, com as suas redes ligadas): lê os números de 48 horas e 7 dias, conta o que funcionou e faz um resumo por semana

No meio fica o **chefe**. Ele guarda o seu perfil e, uma vez por mês, pergunta se você quer manter ou mudar a estratégia do seu conteúdo. As salas seguem o que você aprovar.

Você pode começar de três jeitos. **Tenho uma ideia**: a Pesquisa traz de 3 a 5 ideias com referência, você escolhe uma, lê três roteiros dela, grava o que preferir e manda a gravação pela sala **Roteiro**. As outras ideias continuam guardadas. **Novo carrossel**: você escreve um tema ou cola um texto e só volta no fim, pra conferir os slides e aprovar. **Já gravei**: você joga o vídeo e ele vai direto pra Edição. Nos vídeos, você escolhe o formato e o estilo, aprova o vídeo e escolhe uma das três legendas.

Se você ligar as suas redes (veja em [Conexões](#conexões)), a Postagem publica ou agenda nelas e a Análise volta nos posts depois de 48 horas e de 7 dias pra ler os números e contar o que funcionou. Sem isso, você copia a legenda, baixa o vídeo ou os slides e posta na mão; a Análise fica parada, porque não tem de onde ler os números.

## O que você precisa antes

- **Máquina de Edição com IA Básico** instalada. Os formatos, os efeitos sonoros e os efeitos de vídeo vêm dela; com o Completo instalado, os formatos dele também aparecem. A Oficina traz o próprio motor de edição, então não é preciso mexer na Máquina.
- **Node.js 22.13 ou mais novo**
- **Um agente de IA** instalado e com login feito **no Terminal** (o login do aplicativo não vale pra Oficina; pra conferir, abra o Terminal, digite `claude` e veja se ele responde): o **Claude Code** (recomendado, é onde a Oficina foi testada), o **Codex** ou o **OpenCode**. Veja "Usar outro agente" mais abaixo
- **yt-dlp** (opcional): só pra Edição aprender um estilo pelo link de um vídeo. No Mac, `brew install yt-dlp`; no Windows, `winget install yt-dlp`. Sem ele, você manda o arquivo do vídeo
- **Uma conta no Zernio** ou no **Post for Me** (opcional): só pra publicar daqui e pra Análise ler os números. As duas primeiras redes são grátis no Zernio. Veja em [Conexões](#conexões)

## Onde esta versão foi testada

A 0.13.0 foi testada no Mac, com o Chrome. **Windows, Linux, Safari e Firefox: não testados nesta versão.** Se algo sair estranho no Safari ou no Firefox, abra o mesmo endereço no Chrome.

**Zernio, com uma conta de verdade** (26/12/2026, conta grátis, sem cartão, com um Instagram e um TikTok). Testado: entrar, agendar, mudar o dia, cancelar, fechar a Oficina no meio de um envio, ler números (de posts feitos fora da Oficina) e mandar um vídeo e um carrossel pro TikTok como rascunho. **Ainda não testado de verdade:** publicar no Instagram, no YouTube e nas outras redes, a Análise ler um post que saiu pela Oficina, e uma rede que se desliga. Isso só passou com um Zernio de mentira, feito a partir da documentação dele. No seu primeiro post em cada rede, confira em [zernio.com](https://zernio.com) e na própria rede se saiu tudo certo.

No Post for Me, mudar o dia de um post já agendado também foi testado só com um serviço de mentira: na primeira vez, confira a data em [app.postforme.dev](https://app.postforme.dev).

## Instalar

Baixe esta pasta, abra o terminal dentro dela e rode:

- Windows: `powershell -ExecutionPolicy Bypass -File .\instalar.ps1`
- Mac ou Linux: `bash instalar.sh`

O instalador confere tudo, prepara a Oficina e instala no seu Claude Code o comando `/oficina-de-conteudo` e o motor de edição da Oficina. Quando aparecer "Pronto!", feche e abra o Claude Code.

## Primeiro uso

1. No Claude Code, digite `/oficina-de-conteudo`. A Oficina abre no navegador (endereço `http://localhost:4540`).
2. Na primeira vez, o **chefe** faz algumas perguntas sobre você e o seu negócio e sugere as suas pastas de conteúdo. Dá pra parar no meio e continuar depois.
3. Logo em seguida começa o **guia**, que mostra cada sala de perto e o que ela faz. Pra ver de novo, clique em **Ver o guia**, no canto de baixo da tela. Ao lado dele, **Dúvidas** abre as perguntas mais comuns e **Modo claro** troca as cores.
4. Escolha como começar: **Tenho uma ideia** (a Pesquisa traz ideias e o Roteiro escreve três jeitos de gravar a que você escolher), **Novo carrossel** (veja "Carrosséis", mais abaixo) ou **Já gravei** / solte o vídeo bruto na tela (ele vai direto pra Edição).
5. Quando a Oficina pedir, abra o vídeo na sala **Edição** e escolha o estilo: o de um vídeo que você já fez, ou **Escolher do zero**, pra decidir o formato, o visual, a música e os efeitos.
6. Quando a edição terminar, assista ali mesmo, na sala **Edição** (**Ver maior** abre em tamanho grande). Se gostou, clique em **Aprovar e exportar**, e a Oficina gera o vídeo final na qualidade que você escolheu. Se não, clique em **Modificar** e escreva o que mudar. Desistiu no meio? Clique em **Cancelar a edição**: a sala para na hora e o vídeo fica em **Cancelados**, no fim da coluna da direita. Pra continuar, clique em **Voltar pra edição**. Se ele ainda está na sala **Roteiro**, o botão é **Não quero mais este vídeo**: ele também vai pra **Cancelados** e volta com **Voltar pro roteiro**.
7. Escolha uma das três legendas e aprove. Com as suas redes ligadas, marque onde postar e clique em **Publicar** (agora) ou em **Agendar**. Antes de publicar agora, a Oficina mostra o que vai sair e onde, e pergunta. Sem elas, copie o texto, baixe o vídeo e poste na mão.
8. O vídeo fica guardado em **Prontos**, na coluna da direita, com a legenda, pra você assistir, copiar ou editar de novo quando quiser.

Se preferir, também dá pra abrir sem o Claude Code: `npm start` dentro da pasta.

## As salas e a coluna

**Pra abrir uma sala, clique nela no escritório**: no chão, nos móveis, no robô ou no botão da placa. O botão diz **Abrir** ou, quando a sala espera por você, o que falta (**Escolher roteiro**, **Escolher estilo**...). As teclas de 1 a 5 fazem o mesmo.

Cada sala abre numa janela grande: a lista fica na esquerda e o que você escolheu, na direita. No topo ficam as outras salas, com o número do que espera você em cada uma. Pra fechar, clique no × ou aperte Esc. O que você estava escrevendo continua lá quando você voltar.

- **Pesquisa:** as suas pastas e as ideias
- **Roteiro:** os roteiros pra ler e escolher, os que esperam a gravação e os seus roteiros-modelo
- **Edição:** o que está sendo editado agora, o estilo de cada vídeo, a prévia pra aprovar, os seus estilos e os cancelados
- **Postagem:** as legendas, os slides dos carrosséis, a publicação e o calendário
- **Análise:** os relatórios e os resumos da semana

**A coluna da direita** é um resumo. Em cima ficam os três botões de começar. Depois vêm **Esperando você** (o que falta você decidir), **Trabalhando** (o que as salas estão fazendo), **Prontos** e **Cancelados**. Clicar numa linha abre a sala certa, já naquele item.

**Modo claro e escuro:** a Oficina abre no escuro. O botão **Modo claro**, embaixo, troca na hora, e a sua escolha fica guardada.

## Acompanhar uma edição

No topo da sala **Edição** aparece o vídeo que está sendo editado, em que passo ele está (Transcrição, Cortes, Gráficos, Legendas, Som e Conferência) e quanto falta. Embaixo, três números: quantos vídeos você editou no mês, quantos estão na fila e quanto tempo cada um costuma levar.

O tempo é um palpite. A Oficina mede quanto demoram as suas edições e aprende com elas, por isso a primeira não mostra quanto falta. Ela conta com o tamanho da gravação e com o que a barra já andou. Se passar do previsto, aparece "Está demorando mais que o costume", e a edição continua normalmente. Com o Codex ou o OpenCode, os passos podem não aparecer.

## Carrosséis

Clique em **Novo carrossel**, escolha o visual, escreva um tema (ou cole um texto seu) e diga o objetivo e o que a pessoa faz no fim. Um carrossel também pode partir de:

- **uma ideia guardada:** abra a ideia e clique em **Fazer carrossel**
- **um vídeo que você já editou:** abra o vídeo em **Prontos** e clique em **Fazer carrossel**. O texto parte do que você fala nele. Se quiser, escreva qual parte usar

São dois visuais:

- **Tweet:** cara de post do X, com a sua foto, o seu nome e uma história. Não precisa criar nada antes. Com um tema ou uma ideia, a Oficina procura na internet uma história real de gente e confere o texto nas páginas. Se não achar uma que combine, avisa e escreve sem ela. Com texto colado ou vídeo, a história é a sua.
- **Meu estilo:** slides com a sua marca. Precisa de um estilo aprovado, e o carrossel espera por ele.

O texto costuma ter de 6 a 10 slides (menos, se o vídeo for curto). A Edição escolhe as imagens, monta e confere cada slide, e a Postagem escreve três legendas. Você só é chamado no fim, numa tela só, onde dá pra:

- corrigir qualquer texto ali mesmo (a imagem se refaz sozinha)
- trocar a imagem de um slide por outra das opções, por uma foto sua ou pelo link de uma página, ou clicar em **Buscar outra**
- mudar a ordem, tirar ou acrescentar slides
- pedir uma mudança por escrito, no slide da tela ou no carrossel inteiro
- clicar em **Contar outra história** (no Tweet feito de um tema ou de uma ideia), **Trocar o visual** ou **Trocar o objetivo ou a chamada**
- desfazer a última dessas mudanças grandes
- ver, em **De onde veio**, o link de cada fato e a página de cada imagem

**Confira antes de postar.** O texto é um rascunho bom, que você ajusta, e é comum trocar um ou outro slide. A Oficina confere os fatos nas páginas, mas pode errar. As histórias são de gente de verdade e as imagens da internet são de quem fez: quem decide se usa é você.

**Quanto demora.** Nos nossos testes, um Tweet feito de um tema levou de 5 a 12 minutos; de um texto colado ou de um vídeo, de 2 a 5; criar um estilo, de 7 a 10; contar outra história, uns 10. No seu computador pode mudar. Tudo usa o limite do seu plano, e o Tweet com história é o que mais gasta.

**O seu estilo.** Na sala **Edição**, abra **Estilos de carrossel** e clique em **Criar meu estilo**. Dá pra partir **da sua marca** (mande as cores, a fonte, o logo e as fotos que tiver; o que faltar, ela propõe a partir do seu perfil) ou **de um carrossel que você admira** (mande de 3 a 10 prints dele; a Edição segue o jeito, e o logo, as fotos e o texto da outra pessoa ficam de fora). Você vê oito tipos de slide e aprova, pede mudança ou recusa. Dá pra ter mais de um estilo.

**As suas fotos.** O Claude olha cada foto e escreve o que aparece nela, pra saber onde usar, e você pode corrigir. Vale JPG, PNG e WEBP. Foto do iPhone em HEIC precisa ser convertida antes.

Pra postar: o Instagram, o Facebook, o Threads, o LinkedIn e o TikTok recebem até 10 slides; o X e o Bluesky, até 4. O YouTube e o Pinterest não recebem carrossel por aqui. No Instagram, o carrossel publicado pela Oficina sai sem música.

## Calendário

Na sala **Postagem**, clique em **Calendário**, no topo da janela. Ele mostra a semana ou o mês, com tudo que você está fazendo e em que pé está: o que espera você (escolher o roteiro, mandar a gravação, aprovar), o que está em produção, o que você posta, o agendado, o que está no ar e o que deu errado.

- **Dar um dia:** arraste o cartão com o mouse, ou clique em **Marcar data** (**Mudar data**, se ele já tem um)
- **Encher um dia vazio:** clique nele ou em **Programar conteúdo**, e escolha algo sem data, uma ideia da Pesquisa ou comece um novo. Uma ideia escolhida ali já vai pro Roteiro
- **Errou o dia?** Clique em **Desfazer**, no aviso que aparece
- **Mudar um post agendado:** arraste o cartão, ou abra o post e clique em **Mudar a data**
- **No YouTube, pelo Zernio:** só dá pra cancelar ou mudar a data até 20 minutos antes da hora, porque o YouTube recebe o vídeo um pouco antes
- **Desistir de um agendamento:** abra o post e clique em **Cancelar agendamento**. Ele não sai mais sozinho, e o dia marcado fica só como plano, que você pode tirar. Se a Oficina não conseguir confirmar e você mudar de ideia, **Deixar como está** esquece o cancelamento

**O dia é só um plano: nada sai sem você aprovar.** O que já está agendado sai sozinho. Com as suas redes ligadas, a aprovação já abre em **Agendar**, no dia marcado, e depois de agendado o post sai mesmo com a Oficina fechada. Se você mudar o dia no calendário, ele muda também no serviço que vai publicar. Na mão, a Oficina avisa quando chega a hora, se estiver aberta.

O que passou do dia fica marcado com **Passou do dia**, e você escolhe outro: nada é remarcado sozinho. Um post agendado que passou mais de uma hora do horário sem o serviço dizer se saiu fica **Sem confirmação**: veja nas suas redes e clique em **Já saiu** ou em **Voltar pra aprovação** (**Não saiu**, quando só uma rede não confirmou). Se o envio de um post parou no meio (a Oficina fechou, por exemplo) e já faz mais de 10 minutos, ou a hora marcada passou, ele não sai atrasado: a Oficina pede pra você aprovar de novo ou escolher outra hora.

Quando a internet cai no meio de um envio, a Oficina procura sozinha, no serviço por onde ele foi, o que aconteceu com ele. Antes de mandar outro, ela espera uns 3 minutos, pra não sair dois. O mesmo vale se a Oficina fechar no meio do envio, até num post marcado pra outro dia: quando você abrir de novo, espere esse tempo e clique em **Tentar de novo**. Se ele saiu, o post mostra **No ar (envio anterior)**: clique em **Já saiu**. **Publicar mesmo assim** faz outro, e pergunta antes, porque o post pode aparecer duas vezes. Se as suas redes não carregarem na aprovação, a Oficina tenta de novo sozinha, ou na hora em **Tentar de novo**.

## Prontos

Todo vídeo exportado e todo carrossel aprovado ficam em **Prontos**, no fim da coluna da direita. Clique ali pra abrir o histórico. Nele você:

- assiste o vídeo ou passa os slides, e baixa o arquivo
- copia a legenda, mesmo depois de postar
- vê os links do post e os números, se ele saiu pela Oficina
- clica em **Voltar pra aprovação**, se marcou **Já postei** num post que não saiu
- guarda o estilo de edição de um vídeo
- clica em **Editar de novo** ou em **Fazer carrossel**, nos vídeos

**Editar de novo** faz outra versão sem apagar a que existe. Dá pra pedir **uma mudança só** (a Edição continua do mesmo vídeo e mexe no que você pediu) ou fazer **de outro jeito** (volta pra sua gravação e você escolhe outro formato, outro visual ou o estilo de outro vídeo). A legenda que você já tinha vai junto, então ninguém escreve tudo de novo.

## Estilos de edição

Quando uma gravação pede o formato e o estilo, a sala **Edição** mostra uma galeria: cada cartão é um estilo, com a imagem do vídeo de onde ele veio. Clique num cartão pra assistir e, se gostar, clique em **Usar este estilo**. O primeiro, com o selo **Último**, é a última escolha que você fez. Com mais de uma gravação esperando, dá pra **Usar em todos** de uma vez. Quem não servir continua esperando, com o motivo. Pra escolher cada detalhe, clique em **Escolher do zero**.

Um estilo pode vir de dois lugares:

- **De um vídeo seu:** todo vídeo exportado entra sozinho na galeria, com o formato, o visual, a música, as cores e os ajustes que você pediu. Vídeos com as mesmas escolhas viram um cartão só. Se quiser dar um nome a um estilo, clique em **Guardar este estilo de edição**, em Prontos. Se não quiser ver um deles, abra o cartão em **Estilos de vídeo** e clique em **Não mostrar este** (o que tem o selo **Último** fica sempre).
- **De um vídeo que você gosta:** em **Estilos de vídeo**, cole o link do Reels, TikTok, Short ou vídeo do YouTube e clique em **Aprender este estilo** (ou mande o arquivo). A Edição assiste, mede os cortes, a legenda e as cores e monta o estilo. O link tem que ser de um vídeo, não de um perfil, com até 15 minutos.

Em **Estilos de vídeo**, na sala **Edição**, fica a mesma galeria. Lá você abre um estilo guardado e clica em **Mudar nome e regras** ou em **Excluir**.

Alguns vídeos a rede não deixa baixar sem login (acontece no Instagram). Nesse caso, baixe você mesmo e mande o arquivo. O estilo copia o jeito de editar, não o conteúdo: as falas, as imagens e a marca da outra pessoa não vêm junto.

## Ideias e roteiros

Na sala **Pesquisa**, escreva em **Pesquisa nova** sobre o que você quer falar e clique em **Pesquisar**. Dentro de uma pasta, em **Buscar ideias**, dá pra deixar o assunto em branco, que a Pesquisa decide pelo seu perfil. Cada ideia cai numa das suas pastas e traz:

- a **ideia** e a **abertura**, a primeira frase pra você falar
- a **referência**: um vídeo que já deu certo, com o link do post e do perfil
- **por que deu certo** e **por que serve pra você**

As ideias de uma pasta aparecem lado a lado. Em cada uma você pode **fazer vídeo**, **fazer carrossel** (ou os dois), **modificar** (escreva o que quer mudar) ou **recusar** (vai pras Recusadas, e dá pra recuperar). Escolher uma ideia não apaga as outras.

Pra comparar antes de escolher, clique em **Ver roteiro** na ideia, ou em **Escrever o roteiro de todas**, dentro da pasta. Cada roteiro usa o seu plano do Claude, por isso ele só é escrito quando você pede.

**Três jeitos de gravar.** Quando você clica em **Fazer vídeo**, a sala **Roteiro** escreve três roteiros inteiros da mesma ideia, cada um por um ângulo: História, Passo a passo, Opinião contrária, Erro comum, Bastidor, Comparação ou Pergunta do público. Ela usa os três que mais combinam (História, só se o seu perfil ou a ideia conta algo que você viveu). Aí você:

- clica em **Gravar este** no que preferir
- clica em **Pedir ajuste** pra mudar um deles, sem mexer nos outros
- encontra os que não escolheu em **Outros ângulos**, no mesmo vídeo. Dá pra trocar enquanto você não mandou a gravação, ou clicar em **Gravar também**, que faz outro vídeo com aquele roteiro sem gastar de novo

Se a ideia já tinha um roteiro escrito, aparece só ele, com o botão **Ver outros ângulos**.

A ideia fica **Em produção** até o vídeo ser exportado. Se você escreveu um ajuste e clicou em **Gravar este** sem pedir, a Oficina pergunta antes. E o que você estava escrevendo continua lá se a página recarregar.

**Confira antes de gravar.** O roteiro é um rascunho no seu tom, e a IA pode errar, principalmente em imposto, lei, saúde e dinheiro. A Oficina não confere os fatos dele na internet. Leia em voz alta, corrija o que estiver errado e troque o que você não diria.

**Quanto demora.** Nos nossos testes, uma busca de ideias levou cerca de um minuto, e os três roteiros, cerca de meio minuto. Os três saem de um pedido só pra IA, que gasta mais que escrever um.

Quando um roteiro ficar com a sua cara, clique em **Usar como estilo** (com um roteiro só, o botão é **Aprovar e usar como estilo**). Isso também escolhe ele pra gravar. Ele fica na sala **Roteiro**, em **Seus roteiros-modelo**, e os próximos passam a sair parecidos. Ali, **Gerar mais nesse estilo** pede mais três de uma vez.

## Usar outro agente (Codex ou OpenCode)

A Oficina usa o Claude Code por padrão. Pra trocar, crie (ou edite) o arquivo `config.json` dentro de `~/.oficina-de-conteudo` com o agente escolhido e abra a Oficina de novo:

```json
{ "motor": "codex" }
```

Os valores aceitos são `claude`, `codex` e `opencode`. Pra escolher o modelo desse agente, some `"modelo"` com o nome que o próprio agente usa (ex: `{ "motor": "opencode", "modelo": "provedor/nome-do-modelo" }`); sem ele, vale o modelo padrão do agente.

- **Codex**: abre a Oficina com `$oficina-de-conteudo` no chat, ou com `npm start` nesta pasta.
- **OpenCode** (versão 2 ou mais nova): abre com `@oficina-de-conteudo` no chat, ou com `npm start`. Precisa de um provedor seu conectado (`opencode auth login`): os modelos grátis do OpenCode não funcionam com a Oficina.
- **Freebuff**: a Máquina de Edição funciona nele pelo chat, mas a Oficina não, porque o Freebuff não tem um jeito de ser chamado por outro programa.

Nem todo agente enxerga imagens. Quando ele não enxerga, você escreve o que aparece em cada foto sua, não dá pra criar um estilo a partir de prints, e os slides são conferidos só pela medição da Oficina, sem o olhar da IA.

A qualidade da edição depende do modelo. A Oficina foi criada e testada no Claude Code; com outros agentes, comece por um vídeo curto pra ver como fica.

## Num servidor, com a edição no seu computador

**Se a sua Oficina roda no seu computador, pule esta parte: nada muda pra você.** Ela é pra quem tem a Oficina instalada num servidor, no ar o dia todo, e quer que a edição do vídeo, que é a parte pesada, aconteça no próprio computador. Instalar num servidor é serviço de quem entende disso, e o passo a passo não vem nesta pasta.

**O que fica onde:**

| No seu computador | No servidor |
|---|---|
| A gravação: o arquivo nunca sai dele | O perfil, as ideias, os roteiros, os carrosséis, as legendas e o calendário |
| O projeto da edição | A prévia e o vídeo final |
| O Claude que edita, com o seu login | Os textos da edição, como o plano e a transcrição |
| | O Claude das outras salas, com o login feito lá, e a conexão com as redes |

O Claude do seu computador lê a fala e olha algumas imagens da gravação pra editar, como em qualquer edição.

**Antes de ligar, saiba o risco:** a IA que edita no seu computador abre arquivos e roda programas nele, e faz isso com o que chega da Oficina. **Quem invadir o servidor consegue mandar nessa IA.** Ligue este modo só com um servidor que é seu e bem cuidado (senha forte, atualizações em dia). Ele ainda não está pronto pra oferecer a clientes.

**Ligar o modo (no servidor):** no `config.json` da pasta de dados, ponha `"edicao": "no-computador"` e abra a Oficina de novo. Neste modo, as salas do servidor usam só o Claude Code. Num servidor com pouca memória, `"agentesJuntos": 2` faz no máximo dois Claudes trabalharem ao mesmo tempo, e os outros esperam a vez.

**Ligar o seu computador (uma vez só):**

1. Instale a Oficina nele, como em [Instalar](#instalar), **na mesma versão do servidor**. Você não precisa abrir ela ali, só ter instalado.
2. Na página da Oficina, clique no chefe, abra **Conexões** e, em **Seu computador**, gere um código. Ele vale por 10 minutos.
3. No Terminal do computador, dentro da pasta da Oficina, rode `node --disable-warning=ExperimentalWarning ajudante.mjs`. Ele pergunta o endereço da sua Oficina e o código.
4. Deixe essa janela aberta, com o computador na tomada e a tampa levantada: a edição acontece ali.

**No dia a dia:**

- Ponha a gravação na pasta `Oficina de Conteudo/Gravacoes`, dentro da pasta do seu usuário. Ela aparece na página, em **Já gravei**: clique em **Usar esta**. A sua gravação não é mudada nem apagada.
- Fechou a janela? Na mesma pasta, clique duas vezes em **Abrir a edicao**. Não precisa de código de novo.
- Com o computador desligado, tudo que não é edição continua funcionando, até pelo celular. O que você pedir de edição fica guardado como **Esperando o seu computador**, pelo tempo que for.
- Se a internet cair, a edição continua, e o resultado sobe quando ela voltar. Se o computador desligar no meio, o vídeo segue quando você abrir de novo.
- Só um computador fica ligado por vez. Pra trocar ou desligar, volte em **Conexões**: vale na hora.
- Atualizou um lado, atualize o outro: com versões diferentes eles não trabalham, e a página diz qual atualizar.

Neste modo a Edição ainda não aprende um estilo a partir de um link ou de um arquivo de vídeo.

**O que ainda não foi testado neste modo:** uma edição inteira com o Claude de verdade, um servidor de verdade na internet, gravações de vários gigabytes, e o Windows. No Mac, a prévia de um vídeo real de 51 segundos ficou pronta em cerca de 1 minuto, com a Oficina e o programa no mesmo computador. O caminho inteiro, da gravação ao post, passou só com o Claude e o Zernio de mentira. **Comece por um vídeo curto.**

## Onde ficam os seus dados

Tudo fica na pasta `~/.oficina-de-conteudo` (na pasta do seu usuário), fora desta pasta. Por isso atualizar a Oficina nunca apaga os seus vídeos nem os seus carrosséis.

## Conte pra Oficina quem você é

Na primeira vez que você abre a Oficina, o chefe pergunta quem você é, o que a sua empresa faz, pra quem você fala, por que faz isso, os seus 3 pontos fortes e 3 fracos, a sua personalidade, até 3 referências de cada tipo e os seus produtos. No fim ele sugere as pastas de conteúdo, e você muda o que quiser. Pesquisa, Roteiro e Postagem usam isso. As referências de edição que forem link de um vídeo aparecem na sala **Edição**, em **Estilos de vídeo**, prontas pra virar estilo. As de design ficam guardadas no seu perfil, mas nenhuma sala usa ainda.

O seu e-mail fica só no computador onde a Oficina está. O seu @ e o que você respondeu no perfil vão pra IA, porque as salas usam isso pra escrever. O seu nome e a sua foto de perfil só saem dele se você fizer um Tweet, porque aparecem na imagem dos slides, que a IA olha pra conferir.

Nenhum campo de texto tem limite de letras. Nos slides, uma conta como “65 de 400” mostra quanto cabe no desenho, e não trava nada. Se passar, o slide ganha um aviso; se você não encurtar, parte do texto pode ficar fora da imagem.

Pra mudar depois, clique no **chefe**, no meio da Oficina, nas abas **Perfil** e **Pastas**. Se você já usava a Oficina antes, essas perguntas aparecem uma vez, com o que você já tinha respondido.

Cada vez que você pede um ajuste na Pesquisa, no Roteiro ou na legenda, a Oficina anota e leva em conta nos próximos vídeos (fica em `~/.oficina-de-conteudo/cerebro/aprendizados/`).

## A estratégia do mês

O perfil diz quem você é. A estratégia diz do que você quer falar mais agora. Depois das primeiras semanas de uso, o chefe pergunta uma vez por mês, em **Esperando você**, se você quer:

- **manter:** tudo continua como está, sem gastar nada
- **mudar:** você escreve o que quer (“dar mais ênfase em vendas pelo WhatsApp”) e o chefe monta um plano curto, com o foco, três assuntos pra começar, o que fazer mais e o que fazer menos. Nos nossos testes, levou menos de 10 segundos

Leia o plano e clique em **Aprovar o plano**, **Pedir ajuste** ou **Desistir**. Depois de aprovado, a Pesquisa, o Roteiro e a Postagem seguem ele em cada trabalho novo, e ele vale mais que o perfil quando os dois discordam. O que já estava em andamento não muda. Em cada assunto, **Pesquisar isto** manda a Pesquisa procurar ideias.

Junto da pergunta, o chefe conta como foi o mês que passou: quantas vezes você postou e, se a Análise leu os números, qual post foi melhor. Sem números lidos, ele não compara nada.

Pra mudar em qualquer dia, clique no chefe e abra a aba **Estratégia**. As dos meses anteriores ficam lá também. Não quer mais nenhuma? Clique em **Voltar a seguir só o meu perfil**: a de agora vai pros meses anteriores e as salas voltam a usar só o perfil.

## Conexões

Pra Oficina publicar, agendar e ler os números, ligue as suas redes por um destes dois serviços. Clique no chefe e abra a aba **Conexões** (ou clique em **Ligar as suas redes**, na placa da Postagem). A cobrança, quando existe, é do serviço, e não da Oficina.

| | Zernio (recomendado) | Post for Me |
|---|---|---|
| Como liga | Um botão: **Entrar com o Zernio** | Você cola uma chave |
| 1 ou 2 redes | Grátis | US$ 10 por mês |
| 3 redes | US$ 6 por mês, com cartão | US$ 10 por mês |
| 4 redes ou mais | US$ 12 por mês com quatro, e mais US$ 6 por rede | US$ 10 por mês: sai mais barato |
| X (Twitter) | Cobra cada post à parte, e pode pedir cartão mesmo dentro das duas grátis | Incluído, com um limite de posts |

São os preços que os dois mostravam em dezembro de 2026. Confira no site deles antes de assinar.

**Ligar pelo Zernio:**

1. Crie a sua conta em [zernio.com](https://zernio.com) e ligue lá as suas redes, em **Connections**. A do Instagram precisa ser do tipo **Criador** ou **Empresa**: com conta pessoal, ele não publica. O tipo se muda no app do Instagram, nas Configurações
2. Na Oficina, clique em **Entrar com o Zernio**. A página dele abre em outra aba: entre na sua conta e autorize a Oficina, com tudo marcado
3. Volte pra Oficina. Ela percebe sozinha que você entrou e mostra a conta e as redes. Se não perceber, clique em **A página fechou ou não abriu?** e cole o endereço da página que apareceu no fim

Se a sua Oficina fica num servidor, a última página do login não abre no seu navegador. É assim mesmo: copie o endereço inteiro dela e cole no campo que a Oficina mostra.

O login dura enquanto a Oficina fala com o Zernio, e aberta ela faz isso sozinha todo dia. Se ela passar 30 dias sem abrir ou sem internet, ou se a permissão dela for tirada por lá, o login acaba. Aí ela pede pra você entrar de novo, com a mesma conta. O que já estava agendado sai na hora marcada do mesmo jeito. Se uma rede se desligar do Zernio (por exemplo, porque você trocou a senha), a Oficina mostra **Ligar a rede de novo**: ligue ela em zernio.com em até 7 dias depois da hora marcada, e o post sai sozinho.

**Ligar pelo Post for Me:** crie a conta e a chave em [app.postforme.dev](https://app.postforme.dev), conecte lá as suas redes e cole a chave na Oficina. Na hora de conectar cada rede, deixe marcada a permissão de **ler o feed**: sem ela a Análise não consegue ver os números.

**Já usa o Post for Me?** Não precisa trocar. Se você entrar no Zernio, os posts novos passam a sair por ele, e os que já foram pelo Post for Me continuam lá: deixe os dois ligados até o último sair e a Análise ler os números. Pra voltar a publicar pelo Post for Me, clique em **Sair do Zernio**. Se ainda houver posts agendados, a Oficina diz quais são antes de você sair do Zernio ou desconectar o Post for Me: eles saem na hora marcada, mas daqui não dá mais pra mexer neles.

O que muda em cada rede:

- **TikTok:** o vídeo chega como **rascunho** no app do TikTok; você escolhe a música e publica de lá. Pelo Zernio, ele chega nas notificações do app e **sem a legenda**: abra o post na Oficina, clique em **Copiar legenda** e cole no TikTok. O carrossel chega **com a legenda**. Depois de publicar no app, clique em **Já publiquei**: até lá, por 7 dias, a Oficina mostra que falta você publicar
- **Instagram:** o Reels sai **sem música**, e sem música ele quase não entra na aba de Reels
- **YouTube:** o Short sai **público**, não privado, porque um Short privado não deixa a Análise ler os números

O seu login e a sua chave ficam só no computador onde a Oficina está, em `~/.oficina-de-conteudo/config.json`. Sem nenhum dos dois serviços, você posta na mão e a Análise fica parada.

A Pesquisa não precisa de conexão nenhuma: ela procura na internet com o próprio agente de IA. Por isso ela não mostra quantas views cada referência teve. Quando a busca mostra um sinal de que o post deu certo (por exemplo, comentários pedindo a parte 2), ele aparece na ideia, em **Sinal**.

## A Análise

Cada post que sai pela Oficina ganha dois relatórios na sala **Análise**: com 48 horas e com 7 dias. No fim de cada um tem **o que levar pros próximos vídeos**. Aprove, mude o texto ou recuse: as outras salas só passam a usar o que você aprovar. Os resumos da semana ficam guardados na mesma sala.

**Ela precisa da Oficina aberta.** Os números são lidos 48 horas e 7 dias depois do post, e quem faz essa conferência é a própria Oficina (a janela do Claude Code que a abriu). Se ela estiver fechada na hora, a leitura acontece quando você abrir de novo. Se você ficar muitos dias sem abrir, a Oficina faz só a leitura de 7 dias. Quando um post nem aparece no feed da rede, a Análise anota "post não encontrado" e conclui. Se os números de uma rede ainda não chegaram, ela diz qual falta. Um rascunho do TikTok só pode ter números depois que você publica no app e, pelo Zernio, pode acontecer de eles não chegarem. Uma vez por semana ela também escreve um resumo da semana anterior, que aparece em **Esperando você** até você abrir.

## Atualizar

**Feche a Oficina antes de atualizar**: ela fecha junto com a janela do Claude Code, ou do Terminal, em que você abriu. Com ela aberta, o programa antigo continua rodando por trás da página nova. Se isso acontecer, uma faixa no topo da página pede pra você fechar e abrir de novo.

Se você baixou com git, dentro da pasta rode `git pull` e depois o instalador de novo. Se baixou o ZIP, baixe o ZIP novo, troque a pasta antiga pela nova e rode o instalador de novo. Nos dois casos os seus dados em `~/.oficina-de-conteudo` continuam intactos.

**Se quiser voltar da 0.12.0 pra 0.11.0**, cancele antes o que está agendado pelo Zernio: abra cada post e clique em **Cancelar agendamento**. A 0.11.0 não conhece o Zernio. O que ficou agendado por lá sai mesmo assim, e ela não consegue cancelar, mudar a data nem ler os números.
