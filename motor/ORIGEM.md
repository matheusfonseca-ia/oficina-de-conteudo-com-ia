# De onde vem o motor

`oficina-de-conteudo-motor/` é uma cópia do motor da Máquina de Edição (`.claude/skills/maquina-de-edicao` do repositório Básico, `matheusfonseca-ia/maquina-de-edicao-com-ia-basico`) com o **modo escritório**, que só existe aqui. O Básico publicado não tem o modo escritório: quem compra só a Máquina não recebe nada da Oficina.

- Copiado em 12/11/2026 da branch `modo-escritorio` do Básico, commit `d089bf5` (= `main` `d7572b7` + modo escritório).
- Sincronizado em 02/12/2026 com a `main` `ff496f3` do Básico (modo lote: `lote/`, `painel/lote-regras.mjs`, `referencias/lote.md`). No modo escritório o lote não aparece: cada ficha tem um vídeo só. Conflitos resolvidos à mão em `SKILL.md` (nome e descrição da Oficina), `painel/app.js` (textos do escritório junto com os do lote) e `painel/servidor.mjs` (mantidos o `contexto.escritorio` e a checagem de `Origin`, que só existem aqui).
- Mudanças só desta cópia: nome da skill (`oficina-de-conteudo-motor`, com descrição de uso interno; não use `disable-model-invocation`, porque com ele o `claude -p "/oficina-de-conteudo-motor ..."` não roda a skill) e o comando em `referencias/modo-escritorio.md`.
- Desde a 0.6.0 da Oficina: comando `CRIAR_ESTILO` (estuda um vídeo de referência e escreve `edit/estilo.md` e `edit/estilo.json`) e o campo `estiloSalvo` das escolhas, os dois só em `referencias/modo-escritorio.md`. Lá também: o REVISAR explica como continuar um vídeo já exportado, numa conversa nova.
- Desde a 0.6.1: `painel/catalogo.mjs` também acha os formatos instalados como atalho (symlink) na pasta das skills.
- Desde a 0.6.2, no EXPORTAR do `referencias/modo-escritorio.md`: a fase 5 salva as preferências sem perguntar (não há quem responda) e mantém todos os ajustes fixos já salvos, mesmo os que não foram usados no vídeo.
- Desde a 0.8.0: comandos `CRIAR_ESTILO_CARROSSEL` e `CORRIGIR_ESTILO_CARROSSEL` no `referencias/modo-escritorio.md`, com a instrução em `referencias/estilo-de-carrossel.md`. A Oficina confere se esse arquivo está no motor instalado antes de desenhar um estilo.
- Desde a 0.9.0: campos `passo` e `passos` no `edit/estado.json`, só no ESCOLHAS_PRONTAS, pra tela mostrar em qual passo da edição está. Só em `referencias/modo-escritorio.md`.
- Desde a 0.9.0: `semRepetir: true` no `edit/painel-contexto.json`, que a Oficina escreve antes de abrir o painel (`atualizarVisuais`, em `lib/estilos-de-edicao.mjs`). Com ele, a pergunta "Como quer editar este vídeo?" não mostra "Repetir o último vídeo" nem o aviso de que o formato do último não está instalado, e recomenda "Com um formato pronto": na Oficina, repetir é escolher um cartão da galeria. Sem o campo, tudo igual ao Básico. Só `etapaModo`, em `painel/app.js`. O resto das preferências (selo "Seu último", ajustes fixos, qualidade de exportação) continua valendo.
- Desde a 0.9.0: o EXPORTAR também grava `edit/transcricao.md`, a fala do vídeo final em parágrafos, de onde sai o carrossel de um vídeo pronto. Só em `referencias/modo-escritorio.md`.
- Desde a 0.9.0: o `referencias/estilo-de-carrossel.md` tem a seção "Com `referencia` preenchida" (estilo a partir de prints). A Oficina confere se o arquivo instalado fala de `referencia` antes de começar um estilo assim.
- Desde a 0.9.0: o campo **Observações** do painel (`painel/app.js`) não tem limite de letras e cresce até metade da janela (`painel/estilo.css`), como todo campo da Oficina; e o servidor do painel lê inteiro o texto que chega partido no meio de uma letra com acento (`lerCorpo`, em `painel/servidor.mjs`). O campo do modo lote continua com o limite do Básico: na Oficina ele não aparece.
- O instalador da Oficina copia esta pasta pra `~/.claude/skills/oficina-de-conteudo-motor/`. Ela fica ao lado das skills de formato do Básico e do Completo, e é assim que o painel acha os formatos instalados.
- Os formatos, o earshot e o ambiente dos efeitos continuam vindo do Básico (e do Completo) instalados pelo aluno.

## Atualizar a partir do Básico

Não há sincronização automática. Quando o motor do Básico melhorar, traga a mudança pra cá à mão (diff entre o commit acima e a `main` nova do Básico) e mantenha as mudanças do modo escritório: `SKILL.md` (seção "Modo escritório"), `painel/app.js`, `painel/servidor.mjs` e `referencias/modo-escritorio.md`. Depois atualize o commit de origem neste arquivo.
