// The three made-up people of the acceptance (aceite-carrossel.mjs) and what each one asks for. Nobody here exists: what the pasted texts and the
// video tell are cases in the person's own words, and the themes are open enough for the Oficina to find a real story on the web.
//   estilo: the three of the 0.8.0, in "Meu estilo" · tweets: two by theme and one by pasted text · soTexto: two more by theme, of the person's everyday,
//   only asked with --so-texto · temasNovos: four more, all by theme, that nobody
//   tuned the requests with: --so-texto --temas-novos asks only for them; temasNovos3 and temasNovos2, the ones of the rounds before, with --temas-novos 3 and 2 · entrega, in half of the calls: what the person receives · video, referencia: only one person has each
export function pessoas() {
  const semReferencias = { formatos: [], pessoas: [], edicao: [], estatico: [], carrossel: [] };
  return {
    nutricionista: {
      perfil: { nome: 'Marina Teste', email: 'marina@example.com', instagram: 'marina.nutri.teste', quem: 'Sou nutricionista e atendo online, de casa.', empresa: 'Consulta de nutrição pra quem trabalha fora e come na correria. A pessoa sai com um plano que cabe na rotina dela, sem cortar arroz e feijão.',
        publico: 'Mulheres de 28 a 45 anos que trabalham em horário comercial, têm filho pequeno e já tentaram várias dietas.', porque: 'Porque cresci vendo a minha mãe fazer dieta toda segunda e desistir toda quarta.', fortes: ['explico com calma', 'cozinho bem o básico', 'escuto antes de falar'], fracos: ['não gosto de polêmica', 'não danço', 'tenho pouco tempo pra gravar'],
        personalidade: 'didatico', referencias: semReferencias, negocio: { tem: true, esteira: 'Consulta avulsa e acompanhamento de três meses', ticket: 'R$ 890', produtos: 'Acompanhamento de três meses: uma consulta por mês, plano ajustado a cada conversa e dúvidas pelo WhatsApp em dia útil.' } },
      marca: { cores: ['#2f5d3a', '#f2b632'], fonte: null },
      estilo: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Como deixar o almoço da semana pronto no domingo sem passar o dia na cozinha', chamada: { para: 'salvar' } },
        { objetivo: 'vender', de: 'tema', texto: 'O que acontece nos três meses de acompanhamento comigo', chamada: { para: 'direct' } },
        { objetivo: 'contato', de: 'texto', chamada: { para: 'comentar', palavra: 'LISTA' }, texto: `Toda semana alguém me manda foto da geladeira e pergunta por onde começa. Eu respondo sempre a mesma coisa: pelo mercado.

Quem chega em casa às sete da noite com fome come o que está na frente. Se o que está na frente é biscoito, vai ser biscoito. Não é falta de força de vontade, é o que tinha.

Então eu monto a lista por lugar da cozinha, não por tipo de alimento. Fruteira: três frutas que você come sem precisar cortar, tipo banana, maçã e tangerina. Geladeira: ovo, iogurte natural, uma folha já lavada e um legume já cozido. Armário: arroz, feijão, aveia e uma lata de atum. Congelador: feijão em porção e um pão.

Com isso dá pra fazer café, almoço, lanche e janta de um dia comum sem pedir comida.

O erro que eu mais vejo é comprar verdura pra semana inteira no sábado. Folha dura uns quatro dias. Compra pra metade da semana e deixa cenoura, abobrinha e chuchu pra outra metade, que aguentam mais.

Eu deixei essa lista pronta pra levar no celular. Quem quiser, eu mando.` },
      ],
      tweets: [
        { objetivo: 'ensinar', de: 'tema', texto: 'A cidade que tirou o ultraprocessado da merenda das escolas e colocou comida feita na hora', chamada: { para: 'salvar' } },
        { objetivo: 'contato', de: 'tema', texto: 'Como o arroz com feijão virou o prato de todo dia do brasileiro', chamada: { para: 'comentar', palavra: 'PRATO', entrega: 'uma lista de sete jantares de arroz com feijão, um pra cada dia, com o que muda no prato' } },
        { objetivo: 'vender', de: 'texto', chamada: { para: 'direct' }, texto: `Uma paciente minha trabalha em loja de shopping e sai às dez da noite. Vou chamar ela de C., porque ela não gosta de aparecer.

Ela chegou na primeira consulta com uma pasta. Dentro tinha quatro dietas impressas, de quatro lugares diferentes. Todas mandavam jantar às sete. Às sete ela está atendendo cliente.

Eu não passei dieta nenhuma naquele dia. Pedi pra ela me contar uma terça-feira, da hora que acorda até a hora que deita. Ela almoçava bem, passava a tarde com um café e chegava em casa às onze com tanta fome que comia em pé, com a porta da geladeira aberta.

A mudança foi uma marmita pequena às seis, no intervalo de quinze minutos que ela já tinha. Arroz, feijão, ovo, o que sobrou do almoço. Em casa, uma fruta e cama.

Na segunda consulta ela falou uma coisa que eu anotei: "É a primeira vez que eu não desisti na quarta."

No terceiro mês a gente já mexia no fim de semana, que era o que faltava. Ela parou de carregar a pasta.

É assim que eu trabalho no acompanhamento: são três meses, uma consulta por mês, e o plano muda conforme a sua semana muda. Se você sai às dez da noite, o plano sai às dez da noite também.` },
      ],
      soTexto: [
        { objetivo: 'vender', de: 'tema', texto: 'Por que a dieta que começa na segunda acaba na quarta', chamada: { para: 'direct', entrega: 'uma conversa de dez minutos, de graça, pra ver em que dia da semana o plano costuma cair' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'O que fazer quando a criança só quer comer a mesma coisa todo dia', chamada: { para: 'seguir' } },
      ],
      temasNovos2: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Comer bem quando você chega em casa às nove da noite', chamada: { para: 'salvar' } },
        { objetivo: 'vender', de: 'tema', texto: 'Por que marmita de domingo estraga a semana de tanta gente', chamada: { para: 'direct', entrega: 'uma conversa de quinze minutos, sem custo, pra montar a sua semana sem passar o domingo na cozinha' } },
        { objetivo: 'contato', de: 'tema', texto: 'Como parar de beliscar a tarde inteira', chamada: { para: 'comentar', palavra: 'LANCHE', entrega: 'cinco lanches que seguram a fome até o jantar, com o que comprar pra cada um' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'O que muda quando a família inteira janta junto', chamada: { para: 'seguir' } },
      ],
      temasNovos: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Almoço de criança que volta cheio na lancheira', chamada: { para: 'salvar' } },
        { objetivo: 'vender', de: 'tema', texto: 'Emagrecer sem parar de sair com os amigos', chamada: { para: 'direct', entrega: 'uma conversa de dez minutos, de graça, pra ver o que cabe no seu próximo fim de semana' } },
        { objetivo: 'contato', de: 'tema', texto: 'Comer no plantão da noite', chamada: { para: 'comentar', palavra: 'PLANTAO', entrega: 'cinco lanches de levar pra noite, com a lista do mercado' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'O que fazer quando ninguém em casa quer mudar', chamada: { para: 'seguir' } },
      ],
      temasNovos3: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Levar marmita pro trabalho sem virar piada', chamada: { para: 'seguir' } },
        { objetivo: 'vender', de: 'tema', texto: 'Voltar a comer direito depois das festas', chamada: { para: 'direct', entrega: 'uma conversa de dez minutos, de graça, pra escolher a primeira coisa que muda na sua semana' } },
        { objetivo: 'contato', de: 'tema', texto: 'Café da manhã de quem não tem fome cedo', chamada: { para: 'comentar', palavra: 'MANHA', entrega: 'cinco ideias de café pra levar e comer mais tarde, com a lista do mercado' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'Cozinhar pra um só sem jogar comida fora', chamada: { para: 'salvar' } },
      ],
    },
    contabilidade: {
      perfil: { nome: 'Rafael Teste', email: 'rafael@example.com', instagram: 'rafael.contador.teste', quem: 'Sou contador e só atendo médicos.', empresa: 'Escritório de contabilidade pra médicos que dão plantão e atendem em clínica. Abro a empresa, cuido dos impostos e aviso antes de vencer.',
        publico: 'Médicos com até dez anos de formados, que recebem de vários lugares ao mesmo tempo e não têm tempo de olhar papel.', porque: 'Porque a minha irmã é médica e descobriu tarde que declarou errado por anos.', fortes: ['falo sem juridiquês', 'respondo rápido', 'sou organizado'], fracos: ['não sou engraçado', 'não gosto de aparecer de corpo inteiro', 'falo rápido demais'],
        personalidade: 'direto', referencias: semReferencias, negocio: { tem: true, esteira: 'Diagnóstico gratuito e mensalidade', ticket: 'R$ 450 por mês', produtos: 'Mensalidade de contabilidade pra médico com empresa: notas, impostos, folha e a declaração de imposto de renda da pessoa.' } },
      marca: { cores: [], fonte: null },
      estilo: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Plantão recebido como pessoa física e plantão recebido pela empresa: o que muda na prática', chamada: { para: 'seguir' } },
        { objetivo: 'vender', de: 'texto', chamada: { para: 'bio' }, texto: `Como funciona a mensalidade do escritório.

A gente atende só médico. Isso quer dizer que eu já sei o que é plantão, coparticipação, repasse de clínica e produtividade, e você não precisa explicar.

O que entra: abertura ou troca de contador, emissão das notas, cálculo e guia dos impostos do mês, folha se você tiver funcionário e a sua declaração de imposto de renda como pessoa. O que não entra: planejamento de investimento e discussão de contrato com hospital. Pra isso eu indico gente.

Como começa: você me manda os três últimos informes e a lista de onde recebe. Eu devolvo por escrito se vale ter empresa ou não. Se não valer, eu falo que não vale e você não paga nada.

Como fica o mês: até o dia 5 você me encaminha o que recebeu, pode ser print. Até o dia 10 as notas estão emitidas. A guia chega por WhatsApp com cinco dias de folga do vencimento.

Custa R$ 450 por mês, sem taxa de abertura e sem fidelidade.` },
        { objetivo: 'contato', de: 'tema', texto: 'Cinco papéis que todo médico devia guardar desde o primeiro plantão', chamada: { para: 'comentar', palavra: 'PLANTAO' } },
      ],
      tweets: [
        { objetivo: 'vender', de: 'tema', texto: 'Como a declaração pré-preenchida do imposto de renda começou no Brasil e o que ela mudou pra quem recebe de vários lugares', chamada: { para: 'bio', entrega: 'um diagnóstico gratuito: eu digo por escrito o que falta conferir na sua declaração' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'O hospital que colocou uma lista de papel na UTI e o que aconteceu depois', chamada: { para: 'seguir' } },
        { objetivo: 'contato', de: 'texto', chamada: { para: 'comentar', palavra: 'INFORME', entrega: 'a folha de quatro colunas, pronta pra preencher no celular' }, texto: `Um médico me procurou em abril com uma sacola de farmácia. Dentro tinha papel de sete lugares onde ele tinha dado plantão no ano anterior.

Ele achava que eram cinco. Dois ele nem lembrava, porque tinha coberto a escala de um colega em janeiro e nunca mais voltou lá.

A gente sentou e fez uma conta simples: abriu o extrato do banco, mês por mês, e marcou todo depósito que não era salário fixo. Apareceram os sete. De dois hospitais ele não tinha o informe de rendimentos, então pediu por e-mail. Um respondeu no mesmo dia. O outro demorou onze dias.

Se ele tivesse mandado a declaração com cinco, a Receita ia ver os outros dois, porque o hospital também declara o que pagou.

Depois disso eu montei uma folha com quatro colunas: onde foi o plantão, a data, quanto combinaram e quando caiu. Ele preenche no celular, saindo do plantão, e leva menos de um minuto.

No ano seguinte ele me mandou a folha em março. Eram nove lugares. Não faltou nenhum papel.

Eu uso essa folha com todo mundo que atendo. Quem quiser, eu mando.` },
      ],
      soTexto: [
        { objetivo: 'contato', de: 'tema', texto: 'Por que médico que não esconde nada também cai na malha fina', chamada: { para: 'comentar', palavra: 'MALHA', entrega: 'a lista do que comparar com cada informe antes de mandar a declaração' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'O que custa deixar a papelada pra resolver depois', chamada: { para: 'salvar' } },
      ],
      temasNovos2: [
        { objetivo: 'vender', de: 'tema', texto: 'Quanto custa misturar a conta da pessoa física com a da empresa', chamada: { para: 'bio', entrega: 'um diagnóstico gratuito: eu olho três meses de extrato e digo por escrito o que está misturado' } },
        { objetivo: 'contato', de: 'tema', texto: 'Quando vale a pena o médico abrir uma empresa', chamada: { para: 'comentar', palavra: 'CONTA', entrega: 'a conta pronta pra preencher com o que você recebe, como pessoa e como empresa' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'O recibo que ninguém guardou', chamada: { para: 'salvar' } },
        { objetivo: 'vender', de: 'tema', texto: 'O primeiro ano de quem acabou de sair da residência', chamada: { para: 'direct' } },
      ],
      temasNovos: [
        { objetivo: 'vender', de: 'tema', texto: 'Nota fiscal que o hospital demora pra pagar', chamada: { para: 'direct', entrega: 'uma olhada nas notas que você ainda não recebeu, sem custo' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'Quando o médico vira chefe pela primeira vez', chamada: { para: 'seguir' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'Guardar dinheiro ganhando por plantão', chamada: { para: 'salvar' } },
        { objetivo: 'contato', de: 'tema', texto: 'Trocar de contador no meio do ano', chamada: { para: 'comentar', palavra: 'TROCA', entrega: 'a lista do que pedir pro contador antigo antes de sair' } },
      ],
      temasNovos3: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Por que guardar senha de imposto no caderno dá errado', chamada: { para: 'salvar' } },
        { objetivo: 'vender', de: 'tema', texto: 'O contador que sumiu', chamada: { para: 'direct', entrega: 'uma olhada nas suas últimas três guias, sem custo, pra ver se está tudo entregue' } },
        { objetivo: 'contato', de: 'tema', texto: 'Dividir consultório com um colega sem briga de dinheiro', chamada: { para: 'comentar', palavra: 'DIVISAO', entrega: 'a folha com as perguntas que os dois respondem antes de dividir a sala' } },
        { objetivo: 'vender', de: 'tema', texto: 'Quanto do que entra no consultório é seu de verdade', chamada: { para: 'bio' } },
      ],
      // One carousel in the style made from the prints.
      referencia: { objetivo: 'ensinar', de: 'tema', texto: 'O que conferir no informe de rendimentos antes de mandar pro contador', chamada: { para: 'salvar' } },
    },
    plantas: {
      perfil: { nome: 'Bia Teste', email: 'bia@example.com', instagram: 'mato.da.bia.teste', quem: 'Tenho uma lojinha de plantas de bairro e converso com elas.', empresa: 'Loja de plantas pra apartamento, com entrega no bairro e troca se a planta morrer no primeiro mês.',
        publico: 'Gente que mora em apartamento pequeno, já matou um cacto e acha que tem a mão ruim.', porque: 'Porque a planta mudou a minha casa num ano ruim e eu quis isso pros outros.', fortes: ['conto história', 'conheço cada planta da loja', 'rio de mim mesma'], fracos: ['falo demais', 'esqueço de postar', 'não entendo de câmera'],
        personalidade: 'divertido', referencias: semReferencias, negocio: { tem: true, esteira: 'Planta avulsa, kit e assinatura', ticket: 'R$ 120', produtos: 'Kit Primeira Planta: uma jiboia, um vaso com furo, terra e um cartão com os cuidados. Assinatura: uma planta nova por mês.' } },
      marca: { cores: ['#d9482b'], fonte: null },
      estilo: [
        { objetivo: 'ensinar', de: 'texto', chamada: { para: 'salvar' }, texto: `Você não matou a planta por falta de água. Quase sempre foi por excesso.

Aqui na loja eu peço pra pessoa me contar como cuidava. "Eu regava todo dia um pouquinho." Pronto, já sei. A raiz ficou no molhado, apodreceu, e a folha amarelou. Aí a pessoa viu a folha amarela, achou que era sede e deu mais água.

O teste é o dedo. Enfia até a segunda dobra. Saiu com terra grudada: espera. Saiu limpo e seco: rega.

E quando regar, rega de verdade, até escorrer pelo furo. Depois joga fora a água do pratinho. Vaso sem furo é banheira.

Folha amarela e mole é água demais. Folha seca e crocante na ponta é água de menos ou ar seco. Folha esticada, comprida e pálida é planta procurando luz.

Se já deu ruim: tira do vaso, corta a raiz preta e mole, põe em terra seca nova e deixa quieta uma semana. Metade das vezes volta. A outra metade vira história.` },
        { objetivo: 'vender', de: 'tema', texto: 'Pra quem é o Kit Primeira Planta e o que vem dentro', chamada: { para: 'bio' } },
        { objetivo: 'contato', de: 'tema', texto: 'Qual planta combina com o canto mais escuro da sua casa', chamada: { para: 'comentar', palavra: 'CANTO' } },
      ],
      tweets: [
        { objetivo: 'contato', de: 'tema', texto: 'A planta que passou décadas viva dentro de uma garrafa fechada', chamada: { para: 'comentar', palavra: 'GARRAFA', entrega: 'a lista das plantas que aguentam ficar numa garrafa e o passo a passo pra montar a sua' } },
        { objetivo: 'vender', de: 'tema', texto: 'A loja de plantas que começou pequena vendendo pra quem achava que matava tudo', chamada: { para: 'bio' } },
        { objetivo: 'ensinar', de: 'texto', chamada: { para: 'salvar' }, texto: `Dona Célia entrou na loja com um vaso no colo, igual quem leva cachorro no veterinário. Era uma espada-de-são-jorge, tombada pro lado.

"Matei a única que ninguém mata", ela falou. Eu ri, mas de solidariedade: eu já matei três.

Perguntei quando ela regava. "Todo domingo, junto com as outras." Pronto. Espada guarda água na folha. Ela passa duas, três semanas sem pedir nada. Tomando banho todo domingo, apodreceu por baixo.

Tirei do vaso ali no balcão mesmo. A raiz estava marrom e mole, com cheiro de pano molhado. Mas tinha duas folhas boas. Cortei em pedaços de um palmo, deixei secar dois dias em cima do jornal e espetei em areia, sem molhar.

Avisei que ia demorar. Demorou quase dois meses pra aparecer a primeira raiz, e ela me mandava foto toda semana perguntando se já tinha morrido.

Hoje ela tem quatro vasos daquela mesma planta. Um está aqui na loja, do lado do caixa, com o nome dela na etiqueta.

O que eu aprendi com a Dona Célia: dia de regar não existe. Cada planta tem a semana dela. Antes de molhar, põe o dedo na terra e pergunta.` },
      ],
      soTexto: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Por que tanta planta morre de excesso de cuidado', chamada: { para: 'salvar' } },
        { objetivo: 'contato', de: 'tema', texto: 'A planta que você herdou de alguém e tem medo de perder', chamada: { para: 'direct', entrega: 'uma olhada na foto da sua planta, e eu digo o que fazer primeiro' } },
      ],
      temasNovos2: [
        { objetivo: 'ensinar', de: 'tema', texto: 'Planta na mesa do trabalho sem janela por perto', chamada: { para: 'seguir' } },
        { objetivo: 'vender', de: 'tema', texto: 'Presente que dura mais que flor cortada', chamada: { para: 'bio', entrega: 'a planta já no vaso, com laço e o cartão dos cuidados, entregue no bairro' } },
        { objetivo: 'contato', de: 'tema', texto: 'Como uma varanda pequena virou horta', chamada: { para: 'comentar', palavra: 'VARANDA', entrega: 'a lista do que cresce em varanda pequena, com o sol que cada uma pede' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'O que fazer com a planta antes de viajar', chamada: { para: 'salvar' } },
      ],
      temasNovos: [
        { objetivo: 'contato', de: 'tema', texto: 'Cozinha pequena com tempero fresco', chamada: { para: 'comentar', palavra: 'TEMPERO', entrega: 'a lista dos temperos que a loja tem em vaso pequeno' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'Planta que sobreviveu a uma mudança de casa', chamada: { para: 'salvar' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'Como parar de comprar planta por impulso', chamada: { para: 'seguir' } },
        { objetivo: 'vender', de: 'tema', texto: 'Uma planta pra quem está de luto', chamada: { para: 'bio', entrega: 'a planta já no vaso, com um cartão escrito à mão, entregue no bairro' } },
      ],
      temasNovos3: [
        { objetivo: 'contato', de: 'tema', texto: 'Planta que o gato não deixa em paz', chamada: { para: 'comentar', palavra: 'GATO', entrega: 'a lista das plantas da loja que não fazem mal pra gato' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'Por que a orquídea nunca mais floriu', chamada: { para: 'salvar' } },
        { objetivo: 'vender', de: 'tema', texto: 'A primeira planta de quem mora sozinho', chamada: { para: 'bio', entrega: 'o Kit Primeira Planta em casa, com a jiboia já escolhida e o cartão dos cuidados' } },
        { objetivo: 'ensinar', de: 'tema', texto: 'Jardim no quintal de quem não tem tempo', chamada: { para: 'seguir' } },
      ],
      // A finished video, already exported: what she says in it (edit/transcricao.md) and the summary (edit/resumo.md).
      video: {
        tema: 'Por que a sua samambaia seca no apartamento',
        fala: `Gente, essa samambaia aqui é a minha maior vergonha e o meu maior orgulho. Deixa eu contar.

Quando eu abri a loja, eu comprei doze samambaias de uma vez, porque eu achava lindo aquele monte pendurado na vitrine. Em um mês morreram nove. Nove! Eu, dona de loja de planta, varrendo folha seca do chão toda manhã antes de abrir, pra ninguém ver.

E eu regava, tá? Eu regava direitinho. Só que a vitrine pega o sol da tarde e o ar-condicionado fica bem em cima. A samambaia é planta de beira de rio, de mata. Ela quer luz, mas não quer sol batendo nela, e ela odeia vento seco. Eu coloquei a coitada no pior lugar da loja.

Aí eu peguei as três que sobraram e levei pro banheiro. Banheiro com janela, claro, porque sem luz nenhuma também não vai. O vapor do chuveiro fez em duas semanas o que eu não consegui fazer com o borrifador em um mês. Começou a sair aquele brotinho enrolado, que parece um caracol.

Então, se a sua está secando na ponta, antes de jogar mais água, olha onde ela está. Tem ar-condicionado perto? Tem sol direto? Muda de lugar primeiro. Espera duas semanas. Corta a folha seca bem na base, que ela não volta, e deixa a força ir pra folha nova.

Essa daqui é uma das três. Tem quatro anos. Eu não vendo, nem adianta pedir. Mas eu te mostro onde pôr a sua.`,
        resumo: '# Resumo do vídeo\n\nTema: por que a samambaia seca no apartamento.\n\nA Bia conta que perdeu nove das doze samambaias que comprou pra abrir a loja, descobre que o problema era o lugar (sol da tarde e ar-condicionado) e mostra como salvou as três que sobraram no banheiro com janela.\n',
        // One in each look; only the first says which part of the video it wants.
        carrosseis: [
          { objetivo: 'contato', de: 'video', assunto: 'As nove samambaias que morreram na vitrine da loja e o que as três que sobraram ensinaram', chamada: { para: 'comentar', palavra: 'SAMAMBAIA' }, visual: 'tweet' },
          { objetivo: 'ensinar', de: 'video', assunto: '', chamada: { para: 'salvar' }, visual: 'estilo' },
        ],
      },
    },
  };
}
