# Modo lote: editar vários vídeos de uma vez

Quando a pasta tem dois vídeos ou mais, a pessoa pode escolher no painel **"Editar vários de uma vez"**. Ela escolhe formato, estilo e opções uma vez, pode trocar o formato ou o estilo de um vídeo específico, e a Máquina edita todos. Este arquivo diz o que a sessão principal (o **gerente do lote**) faz do começo ao fim.

O que não muda: cada vídeo é editado exatamente como numa edição avulsa (fases 2 a 4 do SKILL.md, `instrucoes-base.md`, formato e estilo). O lote só organiza quem edita o quê e quando.

## Onde ficam as coisas

```
<pasta do lote>/
  lote.md                       ← tabela de andamento (gerada; não edite à mão)
  edit-lote/painel-contexto.json
  edit-lote/escolhas.json       ← o que o painel devolveu
  edit-lote/lote.json           ← estado do lote (fonte de verdade)
  <subpasta de cada vídeo>/
    <bruto> e a voz dele
    edit/escolhas.json          ← escolhas já resolvidas deste vídeo
  broll/  imagens/  música      ← compartilhados por todos os vídeos
```

A ferramenta do lote fica em `<pasta desta skill>/lote/lote.mjs`. Chame sempre com `--pasta "<caminho absoluto da pasta do lote>"`:

| Comando | Quando | Saída |
|---|---|---|
| `node lote.mjs preparar --pasta P` | logo depois do painel | `LOTE_PREPARADO <lote.md>` |
| `node lote.mjs estado --pasta P --video <arquivo original> --estado <estado> [--motivo "..."] [--subpasta "Nome"]` | a cada mudança de um vídeo | `ESTADO_SALVO <arquivo> <estado>` |
| `node lote.mjs retomar --pasta P` | ao continuar um lote interrompido | `LOTE_RETOMADO <json>` |
| `node lote.mjs resumo --pasta P` | quando quiser saber quantos faltam | `RESUMO <json>` |

Qualquer erro sai como `ERRO <CODIGO> <mensagem>`. Leia a mensagem, resolva e repita. Não mova arquivos nem edite `lote.json` à mão.

Estados de um vídeo: `na-fila`, `editando`, `pronto-pra-revisar`, `em-revisao`, `aprovado`, `exportando`, `exportado`, `falhou`. O vídeo é sempre identificado pelo **nome do arquivo original** (ex: `IMG_7071.MOV`), mesmo depois de a subpasta ser renomeada.

## 1. Começo

Na fase 0 do SKILL.md:

- Se existir `edit-lote/lote.json` na pasta atual: rode `resumo` primeiro (não `retomar`).
  - **Nada pendente** (todos `exportado`; `falhou` só conta como pendente se a pessoa quiser tentar de novo): diga que o lote anterior está terminado e **arquive**: renomeie `edit-lote/` pra `edit-lote-<AAAA-MM-DD>/` e `lote.md` pra `lote-<AAAA-MM-DD>.md` (a data vem de `criadoEm` no `lote.json`; se o nome já existir, acrescente ` 2`). Depois siga com a fase 0 normal pros vídeos novos.
  - **Algo pendente:** mostre quantos já foram exportados e quantos faltam e pergunte no chat **"Continuar o lote?"** (Sim, continuar (Recomendado) / Não, começar outra coisa). Só no **sim** rode `retomar`. No **não**, arquive do mesmo jeito antes de qualquer outra coisa.
  - Nunca tente `preparar` de novo numa pasta que já tem lote: se aparecer `ERRO LOTE_JA_EXISTE` (código de saída 4), siga esta seção.

  Depois do `retomar` (ele volta um passo o que estava no meio: `editando` vira `na-fila`, `em-revisao` vira `pronto-pra-revisar`, `exportando` vira `aprovado`), siga pelo estado de cada vídeo:

  - `na-fila`: vai pra **4. Edição** (é editado como sempre).
  - `pronto-pra-revisar`: se a revisão é `revisar`, entra na **5. Revisão** (começa pelo primeiro `pronto-pra-revisar`; os `na-fila` são editados antes ou durante, conforme a seção 4). Se a revisão é `direto`, vai direto pra fila de render, em **6. Exportação**.
  - `aprovado`: vai pra fila de render, em **6. Exportação**.
  - `exportado`: não faz nada.
  - `falhou`: fica como está; ofereça tentar de novo no fim, em **7. Fim do lote**. Vídeos novos soltos na pasta não entram neste lote.
- Se houver dois vídeos ou mais (legíveis), siga o painel normal, com duas coisas a mais no `painel-contexto.json`:
  - escreva o contexto em `edit-lote/painel-contexto.json` e mande a saída pra `edit-lote/escolhas.json` (no lugar de `edit/`);
  - `"podeParalelo": true` só se você consegue disparar subagentes que trabalham ao mesmo tempo nesta sessão (no Claude Code, a ferramenta de agentes/Task). Se não tiver certeza, `false`.
- Se o painel devolver escolhas **sem** `"modo": "lote"`, a pessoa escolheu um vídeo só: mova `edit-lote/escolhas.json` pra `edit/escolhas.json`, apague a pasta `edit-lote/` e siga o fluxo de um vídeo como sempre.
- Pelo chat (`PREFERE_CHAT`): pergunte primeiro "Editar um vídeo só ou vários de uma vez?". No lote, pergunte as mesmas coisas do painel: quais vídeos, de qual vídeo é cada voz, a escolha comum, se algum vídeo tem formato ou estilo diferente, a revisão e o ritmo. Monte `edit-lote/escolhas.json` no mesmo formato que o painel grava (ver `referencias/painel.md`) e siga.

## 2. Preparar

1. Rode `preparar`. Ele move cada bruto (e a voz ligada a ele) pra uma subpasta própria, escreve o `edit/escolhas.json` de cada vídeo e gera o `lote.md`. Se der `NAO_MOVEU`, peça pra pessoa fechar o vídeo no outro programa e rode de novo: nada foi mudado.
2. Mostre no chat a tabela do `lote.md` e as observações gerais, e diga em uma linha como vai rodar (ex: "Vou editar um vídeo por vez e te chamo quando o primeiro estiver pronto pra assistir").

## 3. Antes de editar

- Confira as ferramentas uma vez (fase 0b), pro lote todo.
- Confira o espaço livre no disco onde está a pasta. Estimativa: uns 3 GB por vídeo em Full HD e 8 GB por vídeo em 4K (projeto, quadros temporários e MP4). Se faltar, avise quanto falta e pergunte se quer seguir mesmo assim. Não trave sozinho.

## 4. Edição

Cada vídeo é editado com **contexto limpo**, um projeto por subpasta.

Só você (o gerente) roda o `lote.mjs`. Os subagentes nunca chamam ele: eles só respondem `PRONTO`, `FALHOU` ou `EXPORTADO`, e você atualiza o estado, um comando por vez.

**Com subagentes** (`podeParalelo` era `true`, ou você consegue disparar subagentes): um subagente por vídeo. Ritmo `fila`: um por vez. Ritmo `paralelo`: até 3 ao mesmo tempo. Dispare **em segundo plano** (no Claude Code, `run_in_background: true` na ferramenta de agentes), pra você continuar conversando com a pessoa; atualize o estado quando cada um responder. Antes de disparar, marque o vídeo `editando`. Pedido do subagente (troque os `<...>`):

> Você vai editar um vídeo com a Máquina de Edição. Leia a skill `maquina-de-edicao` (o SKILL.md e os arquivos de apoio que ele manda ler na fase 2).
>
> Pasta do vídeo: `<caminho absoluto da subpasta>`. As escolhas da pessoa estão em `edit/escolhas.json` e já foram confirmadas: não abra o painel e não faça perguntas. Os arquivos compartilhados do lote (música, `imagens/`, `broll/`) estão na pasta de cima (`..`), como indicam os caminhos dentro do `escolhas.json`, e também os que a pessoa pôs lá à mão (não listados no json). Se a subpasta do vídeo tiver `broll/` ou `imagens/` próprios, esses vêm primeiro. Se já existir `edit/plano.md`, continue dele em vez de começar de novo.
>
> Faça a fase 2 inteira (edição autônoma), até a composição passar no `npx hyperframes check` e na verificação prévia 9A. Não abra o Studio e não renderize nada: a exportação é feita depois, um vídeo por vez.
>
> Ao terminar, responda só com: `PRONTO <nome sugerido da pasta>` ou `FALHOU <motivo em uma frase>`.

O pedido é o mesmo nas duas revisões. A diferença vem depois: em `revisar` o vídeo espera a pessoa no Studio; em `direto` ele vai direto pra fila de render (seção 6).

Se faltar uma ferramenta no meio (um subagente responder `FALHOU` por falta de FFmpeg, Python, HyperFrames ou earshot), pare de disparar edições, guie a instalação como na fase 0b, volte os vídeos afetados pra `na-fila` e continue.

**Sem subagentes:** edite você mesmo **todos os vídeos da fila primeiro**, um depois do outro. Só depois comece a revisão (em `revisar`: Studio, ajustes, aprovação, exporta, e então o próximo; em `direto`: exporte um por um). Ao trocar de vídeo, releia o `lote.md` e o `edit/plano.md` daquele vídeo. O resto é igual.

Quando um vídeo termina:
- `PRONTO <nome>`: o nome na resposta é só um atalho. A fonte de verdade é a linha "Nome da pasta" do `edit/plano.md` desse vídeo (ela sobrevive a uma interrupção; a resposta não). Marque `pronto-pra-revisar` (revisão `revisar`) ou `aprovado` e ponha na fila de render (revisão `direto`).
- `FALHOU`: marque `falhou` com o motivo e siga com os outros.

Mande progresso curto a cada vídeo pronto ("2 de 5 prontos").

## 5. Revisão `revisar`

- Assim que o primeiro vídeo ficar pronto, marque `em-revisao`, abra o Studio dele (fase 3 do SKILL.md) e mande o link, dizendo qual vídeo é (ex: "Vídeo 1 de 5, IMG_7071"). Com subagentes, os outros continuam sendo editados em segundo plano enquanto isso; sem subagentes, a revisão só começa depois que todos foram editados (seção 4).
- **Um Studio por vez.** Antes de abrir o próximo, encerre o anterior.
- Ajustes: você mesmo faz, seguindo a fase 3. Antes do primeiro ajuste de cada vídeo, leia o `edit/plano.md` dele. Registre cada ajuste como [gosto] ou [deste vídeo] no plano daquele vídeo.
- Aprovação ("pode exportar"): marque `aprovado`, encerre o Studio e mande a exportação pra fila de render (abaixo). Abra o Studio do próximo vídeo pronto. Se nenhum estiver pronto, diga quantos faltam e espere.
- "Pode exportar todos" (ou equivalente claro) aprova o vídeo atual e todos os outros, inclusive os que ainda não ficaram prontos: daí em diante o lote segue como `direto`. Elogio sem pedido de exportação não é aprovação.

## 6. Exportação

- **Render um por vez**, sempre. Mantenha uma fila: o próximo só começa quando o anterior terminar.
- Com subagentes, cada exportação aprovada vai pra um subagente em segundo plano (marque `exportando`), pra a pessoa poder revisar o próximo vídeo enquanto isso. Pedido:

> Exporte o vídeo aprovado da pasta `<caminho absoluto da subpasta>` seguindo a fase 4 da skill `maquina-de-edicao`, passos 1 a 4 (mixagem e master, render na qualidade da seção "Exportação" do `edit/plano.md`, verificação final 9B com correção e relatório). Não abra o Studio, não salve preferências e não renomeie a pasta. Responda só com `EXPORTADO <duração do MP4>` ou `FALHOU <motivo>`.

- Sem subagentes, você mesmo exporta, entre uma revisão e outra.
- Quando um vídeo terminar de exportar: antes de renomear, confirme que o Studio está fechado e que o seu terminal está na pasta do lote (não dentro da subpasta). Renomeie a subpasta pro nome da linha "Nome da pasta" do `edit/plano.md` desse vídeo (não use a resposta do subagente de memória: depois de uma interrupção ela se perde; regras do passo 7 da fase 4: sem sobrescrever, `... 2` se já existir; se o Windows não deixar, avise e siga) e rode `estado --estado exportado --subpasta "<nome novo>"` (sem `--subpasta` se não renomeou).
- Disco cheio no render: marque `falhou` com "sem espaço em disco", **pare a fila de render**, diga à pessoa quanto espaço liberar e retome quando ela pedir: depois que ela liberar, volte o vídeo que falhou pra `aprovado` (`estado --estado aprovado`), não pra `na-fila` (que editaria de novo).

## 7. Fim do lote

Quando nenhum vídeo estiver `na-fila`, `editando`, `pronto-pra-revisar`, `em-revisao`, `aprovado` ou `exportando`:

1. Salve as preferências **uma vez** (fase 5 do SKILL.md), a partir da escolha comum (não das exceções). Os ajustes fixos novos são os [gosto] de todas as revisões do lote; se dois se contradisserem, vale o mais recente. A pergunta antes de sobrescrever segue a regra da fase 5, com o texto "Quer que as escolhas deste lote virem suas novas preferências salvas?".
2. Mensagem final: a tabela do `lote.md` com o caminho de cada `final.mp4`, a qualidade de exportação, e os que falharam com o motivo. Se houver falhas, ofereça tentar de novo só esses (`estado --estado na-fila` e volte pra **4. Edição**).
3. Diga que, se quiser mudar algum vídeo, é só pedir: aquele vídeo volta pra fase 3 como numa edição avulsa, e a nova exportação também precisa de aprovação.

## Se a conversa for resumida

Releia este arquivo e o `lote.md` antes de continuar. O `lote.md` diz o que já foi feito; o `edit/plano.md` de cada vídeo diz como ele está sendo editado.
