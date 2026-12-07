# Projetos e workspaces

## Workspaces

Um **workspace** é uma pasta com seus próprios projetos, tags e configurações — um por empresa, cliente ou área, por exemplo. A primeira tela lista todos; o último aberto vem marcado.

- **Criar um workspace** — em `workspaces/<nome>/` dentro da pasta do Moki, ou numa pasta que você escolher.
- **Abrir uma pasta como workspace** — o Moki cria uma pasta `projects/` dentro dela.
- **Trocar** no rodapé da lista de projetos, ou voltar para a lista em *Gerenciar workspaces…*. O trabalho em andamento continua: uma IA que ainda está respondendo no chat, os terminais de IA e os passos de operação seguem no workspace deles, e os menus de workspace o marcam como **● rodando**. As conversas e os terminais estão lá quando você volta. Só fechar o Moki os interrompe.

Os projetos de um workspace nunca enxergam outro.

### Usar o workspace em vários computadores

Um workspace é uma pasta comum, então um app de sincronização a leva entre computadores, como um cofre do Obsidian. Use um computador de cada vez.

1. Instale o app de sincronização (Google Drive para computador, OneDrive...) em cada computador. No Google Drive, escolha **Espelhar arquivos**, não **Transmitir arquivos**: no modo transmitir os arquivos só são baixados quando abertos, e o Moki e as IAs podem não vê-los.
2. Para um workspace novo, escolha **No Google Drive** ao criá-lo: o Moki encontra a pasta do Drive e o cria em `Meu Drive/Moki/<nome>`. Para um que já existe, com o Moki fechado, mova a pasta do workspace para dentro da pasta sincronizada e espere o envio terminar.
3. No outro computador, espere o download terminar e abra a pasta como workspace no Moki.

O que vai junto: projetos, contexto, inbox, notas, execuções, conversas e a sua biblioteca. O que fica em cada computador: o login das IAs, as configurações do app e as conexões MCP.

- **Pastas vinculadas.** Cada computador guarda o seu próprio caminho da pasta vinculada a um projeto. Num computador onde ela ainda não foi vinculada, o projeto diz onde ela foi vinculada e oferece **Escolher a pasta neste computador**; o caminho do outro computador continua.
- **Aberto em outro computador.** O Moki marca o workspace como aberto (`.moki-open.json`, atualizado a cada minuto). Abrir enquanto outro computador está com ele aberto pergunta antes, e uma faixa fica visível enquanto os dois estiverem abertos. É um aviso, nunca um bloqueio.
- **Cópias em conflito.** Quando os dois computadores mudaram um arquivo, o app de sincronização guarda os dois (`state (1).json`). O Moki lista essas cópias ao abrir o workspace; escolha a versão que fica e a outra vai para a lixeira.
- **Tamanho.** Arquivos grandes (vídeos, bases de dados, `.venv`) deixam a primeira sincronização lenta e ocupam o espaço da conta: deixe-os fora do workspace quando puder.

## Projetos

Um projeto é um conjunto de trabalho. O id é curto e em minúsculas (`portal-de-cobranca`) e a pasta é `workspace/projects/<id>/`.

**Crie um** pelo **+** da lista de projetos:

| Você clica em | O que acontece |
|---|---|
| **Enter** (*Criar projeto*) | Ele abre na hora, com as pastas de sempre e nada para configurar. Os arquivos de contexto aparecem conforme as atividades precisam. |
| **Criar e personalizar…** | Nome, tags opcionais e como o contexto começa: **Vazio**, ou **Planejado com a IA** — a IA pergunta o que precisa e escreve um plano; os arquivos de contexto só aparecem depois que você aprova. |

**Abra uma pasta** que você já tem (o código do sistema, a documentação dele): uma pasta já vinculada abre o projeto dela; uma pasta nova pede um nome, cria o projeto e o vincula. A pasta vinculada aparece primeiro na árvore, ao vivo — os arquivos são os originais, `.md` e `.txt` são editados ali mesmo, e `.git`, `node_modules`, pastas de build e arquivos ocultos ficam de fora. Configurações de IA encontradas na pasta são copiadas para `.moki-backup/` dentro dela; nada mais muda.

**Mais pastas num projeto.** Num projeto que já existe, o botão 🔗 (no topo da árvore de arquivos ou na barra da esquerda) vincula outra pasta — código para usar como base, documentos. A primeira pasta vinculada é a **principal**: a IA começa nela, e o `.claude` dela guarda os agentes e as skills do projeto. As outras aparecem na árvore do mesmo jeito, com **Abrir na IDE**, e a IA é avisada de onde elas estão. Clique com o botão direito numa pasta vinculada para **Tornar a pasta principal** ou **Desvincular a pasta** (a pasta e os arquivos continuam).

Na tela inicial, **fixe** um projeto para mantê-lo no topo, ou **oculte** um (os arquivos continuam; ele vai para *Ocultos*). **Apagar um projeto de vez** pede que você digite uma palavra, e não usa a lixeira.

**Suspenda** um projeto que você não está usando (clique com o botão direito nele) para economizar recursos da máquina: a pasta dele vai para `workspace/suspended/`, então as rotinas, a busca, as IAs e a extensão do IDE deixam de lê-lo, e nada nele muda. Um projeto com terminal ou rotina ainda em execução não é suspenso. Ele aparece em *Suspensos*; um clique o retoma como estava.

**Mescle** um projeto em outro (botão direito › *Mesclar em outro projeto…*) quando dois projetos são na verdade um só. Tudo é copiado para o projeto escolhido, e nada de lá é sobrescrito: uma nota ou arquivo cujo nome já existe recebe um número (`ideias-2.md`) e mantém o título, e as notas de PDF, comentários, notas de código, tags e links entre notas acompanham os novos nomes. Um arquivo de contexto confirmado que os dois projetos têm fica ao lado do outro (`glossary-<projeto>.md`), com uma entrada em `proposed-updates.md` para consolidá-lo; o registro de atividades e as atualizações propostas são somados aos do outro projeto. A prévia mostra tudo isso antes de você digitar o nome do projeto que recebe, para confirmar. Depois, o projeto mesclado é suspenso, com a própria cópia de tudo, então dá para retomá-lo se algo não estiver certo. Se algo falhar no meio, o projeto que recebe fica como estava.

### Dentro da pasta de um projeto

```text
workspace/projects/portal-de-cobranca/
├── project.json          # nome, idioma, pasta vinculada, tags, padrões
├── context/              # só conhecimento confirmado
├── proposed-updates.md   # o que a IA notou, esperando por você
├── activity-log.md
├── inbox/                # arquivos que você entrega à IA
├── notes/
├── temporary/            # rascunhos, apagados depois de usados
└── runs/<run-id>/        # uma pasta por trabalho que entregou algo
```

## Skills e agentes no painel do projeto

O cartão **Skills e agentes** lista os itens do projeto, as skills globais vinculadas e os agentes habilitados ou padrão. Clique num item para usá-lo com a IA, ou arraste para um terminal de IA aberto para colar o pedido sem enviar. Uma IA aberta no projeto também recebe a lista dos itens disponíveis. Arquivos de contexto e notas salvas têm **Usar no terminal** no menu; uma nota salva também tem esse ícone no cabeçalho.

## Contexto: o que se sabe

`context/` guarda só o que está **confirmado** sobre o sistema — regras de negócio, glossário, fluxos, permissões, ambientes. É o único texto que a IA trata como sabido.

- Quando você confirma uma definição na conversa, a IA pergunta numa linha: *Salvar isto no contexto do projeto?* — responda sim e ela grava ali.
- O que a IA notou mas você não confirmou vai para as **atualizações propostas** (em *Acompanhamento*) e espera a sua decisão.
- O [Hudson](runs.md#o-hudson-organiza-o-que-as-execuções-deixam) também consegue levar documentos das execuções para o contexto.

## Tags: compartilhar entre projetos

As tags ligam projetos do mesmo workspace. Dê uma tag a um projeto ou a um arquivo (embaixo do nome do projeto, ou na barra acima de um arquivo aberto); digite um nome novo para criar uma.

Um projeto com uma tag pode usar, nas atividades dele:

- o **contexto confirmado** de todos os outros projetos com aquela tag — nunca a entrada, as execuções ou as evidências deles;
- todo **arquivo** marcado com ela, em qualquer projeto.

Quando você começa uma atividade, o passo *Qual contexto a IA deve considerar?* lista esses arquivos, todos marcados; desmarque o que este pedido não deve usar. A IA só lê, não escreve nada nos outros projetos e diz de qual projeto veio cada informação.

## Idioma

A conversa segue o idioma em que você escreve. As entregas saem em **inglês**, a não ser que o projeto tenha `"deliverableLanguage": "pt-BR"` no `project.json` ou você peça outro idioma. Mensagens citadas ficam no idioma original.

## Voltar depois

Feche o app quando quiser. Uma execução que para numa aprovação ou numa pergunta registra onde está; peça à IA para continuar — na mesma ferramenta ou em outra — e ela lê isso, diz onde você parou e segue. As ferramentas de IA não compartilham memória: **os arquivos são a memória**.

## Compartilhar um projeto com o time

Coloque **a pasta daquele projeto** num repositório Git privado só dela. Ela já ignora `runs/`, `inbox/` e `temporary/`. Dados de projeto nunca vão para o repositório público do Moki.

## Onde as coisas ficam

| O quê | Onde |
|---|---|
| O app e os seus projetos, depois do instalador | `Documentos/Moki` |
| Outros workspaces | `workspaces/<nome>/` na pasta do Moki, ou a pasta que você escolheu |
| Um projeto | `workspace/projects/<id>/` |
| Um trabalho | `.../runs/<run-id>/` — as entregas em `outputs/` |
| Skills e agentes de um projeto | `workspace/projects/<id>/skills` e `agents`, ou `<pasta vinculada>/.claude/` |
| Skills e agentes de todos os projetos | `~/.claude/skills`, `~/.agents/skills`, `~/.claude/agents` |
| As suas cópias de agentes nativos | `workspace/library/agents/` |
| Tags | `workspace/tags.json`, `project.json` → `tags`, e `tags.json` dentro de um projeto |

## Veja também

- [Privacidade e isolamento](../privacy-and-isolation.md) — o que a IA pode e não pode ler.
- [Execuções e entregas](runs.md) — o que acontece em `runs/`.
