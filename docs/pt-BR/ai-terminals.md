# Terminais de IA

O Claude Code, o Codex, o Gemini CLI, o Antigravity CLI e o Cursor Agent rodam em **abas de terminal dentro do Moki**, na pasta do projeto. Você conversa com eles como sempre; o Moki entrega o projeto a eles e mantém o trabalho de cada um junto.

## Abrindo um

- O **+** no fim das abas abre o menu **Novo**: **Terminal** (o seu shell), **IA** (cada ferramenta de IA instalada), **Arquivo** (um arquivo novo e vazio na entrada) e **Apps ArtCraft** (veja [Apps ArtCraft](artcraft.md)).
- Ou clique em **Chamar…** e escolha **Num terminal novo** — o pedido já vai pronto. Veja [Chamar atividades, agentes e skills](call.md).

Uma IA aberta em **Novo › IA** começa com os padrões do projeto (definidos nas configurações do projeto): o papel do agente padrão, as skills padrão e as suas instruções. A aba diz isso — *Claude Code · failure-analyst*. **Sem o padrão do projeto** abre uma IA sem nada disso.

Um terminal **continua rodando** quando você volta para a tela inicial ou vai para outro projeto; abrir o projeto de novo traz a aba de volta. Fechar a aba encerra o terminal.

## Dando imagens e arquivos para a IA

- 📋 **Cole um print** (Ctrl+V): ele é salvo em `temporary/pasted/` do projeto e o caminho é digitado no prompt, para a IA ler a imagem. Colar texto continua colando texto.
- 🖱️ **Arraste arquivos para o terminal** — do computador ou da árvore do projeto: os caminhos completos são digitados no prompt (entre aspas quando têm espaço). Nada é copiado para a entrada.
- 📎 O **Chamar…** com **Neste terminal** cola um pedido pronto onde está o cursor, sem enviar — acrescente o que quiser e aperte Enter.
- 📄 **Usar no terminal** — botão direito num arquivo do **Contexto** ou de **Notas** (ou o botão da nota aberta): a IA é orientada a ler o arquivo e usá-lo como contexto para o que você pedir em seguida. Vai para o terminal de IA em foco, ou abre um novo; um arquivo com cara de credencial é recusado.
- 🧩 No cartão **Skills e agentes** do painel do projeto, o ▶ pede para a IA usar aquela skill ou agente, do mesmo jeito.

## Acompanhando o que a IA faz

- Um **caminho de arquivo** que a IA escreve vira link: **Ctrl+clique** abre no Moki.
- Cada terminal de IA é o seu próprio **grupo de abas**: os arquivos que ele entrega abrem no grupo dele, com uma bolinha até você olhar, sem tomar a tela.
- A barra de status mostra quanto dos seus **planos de IA** você já usou.

## As ferramentas de IA

| Ferramenta | Abre como |
|---|---|
| Claude Code, Codex, Gemini CLI, Antigravity CLI, Cursor Agent | Uma aba de terminal no Moki |
| Cursor, VS Code | O editor, na pasta do projeto, com o pedido copiado — veja [Moki na IDE](ide.md) |
| Um chat da web (ChatGPT, claude.ai, Gemini) | O pedido pronto para copiar, com os arquivos listados |

A sua **IA padrão** fica em **Configurações › Minhas IAs**, que também instala uma IA de terminal que falte: uma aba de terminal mostra o comando oficial e só roda depois que você digita `y`. Codex e Gemini CLI se instalam com npm: sem o Node.js, a aba oferece instalá-lo primeiro (winget no Windows, Homebrew onde ele está instalado), com o próprio `y`; nos outros casos mostra nodejs.org. O Moki nunca usa sudo; `npm install -g` com o Node do sistema no Linux pode exigir permissões.

## Contas de cada IA

Uma conta é uma pasta de perfil da IA na sua pasta de usuário, cada uma com o próprio login: no Claude Code, `~/.claude` (a padrão) ou `~/.claude-<nome>`; no Codex (ChatGPT), `~/.codex` ou `~/.codex-<nome>`. **Configurações › Minhas IAs › Contas** mostra um bloco por IA instalada com as contas pelo e-mail e define a que o Moki usa em cada IA; com mais de uma conta, o **Uso** da barra de status também troca. Tudo o que o Moki abrir depois (abas de terminal, terminal externo, chat do projeto) usa essa conta, e o uso do plano mostra ela; uma IA que já está rodando continua na conta em que começou. Cada conta mostra se está autenticada, perguntando à própria IA (`claude auth status`, `codex login status`): **Autenticada**, **Desconectada**, **Sessão expirada**, **Verificando** ou **Indisponível** (a IA não está instalada ou não respondeu; nunca vira desconectada). O ↻ pergunta de novo. **Autenticar** (ou **Reautenticar**) roda o login da própria IA para aquela conta, que abre o navegador; o Moki confere a cada 3 segundos até ficar autenticada, a conta em uso não muda e **Cancelar** interrompe. Se o navegador não abrir, **Abrir a página de login** abre; um código que a página mostrar vai no campo ao lado. O Moki nunca vê a sua senha nem o login em si. **Adicionar conta** cria um perfil vazio e já inicia o login dele, sem deixá-lo como a conta em uso. Quando a conta em uso está desconectada ou com a sessão expirada, a barra de status avisa e o **Uso** oferece **Autenticar** ali mesmo, em vez de os números sumirem. O olho oculta uma conta do Moki (a pasta continua; **Mostrar ocultas** traz de volta). Gemini, Cursor Agent e Antigravity não aparecem: o Moki ainda não conhece um jeito de separar contas neles. As skills e os agentes que você instalou para todos os projetos ficam em `~/.claude`, então outro perfil do Claude não vê esses; os do Moki e os do projeto continuam funcionando.

## Chat do projeto

Use o ícone **Chat** na barra ou **Ctrl+L** (Cmd+L no macOS). Com o foco num terminal, o Ctrl+L continua sendo do terminal (limpar a tela). Cada conversa tem sua própria aba. O ícone e o atalho focam um chat aberto; **+ › Chats** abre uma nova aba e preserva a conversa anterior e seu rascunho. Você pode mover as abas entre as divisões da tela, como o terminal.

O chat usa o **Claude Code** ou o **Codex** (aparece como ChatGPT) instalado, com as instruções, skills, plugins e MCPs do projeto: o mesmo acesso de um terminal dessa IA. Uma conversa fica com a IA em que começou: o topo mostra qual é, e não há troca dentro dela. Com os dois instalados, o **+ › Chats** escolhe a IA da nova conversa; o Chamar… usa a IA escolhida lá. A resposta do Claude aparece enquanto é escrita; a do Codex aparece a cada mensagem completa. A resposta aparece conforme chega; as ferramentas usadas ficam recolhidas e o botão **Parar** interrompe a resposta. O histórico (o ícone de relógio) abre uma janela com busca e a listagem das conversas, com título, IA e data. Selecionar uma conversa foca a aba já aberta ou abre outra aba. As conversas são salvas na pasta oculta `.chats/` do projeto, fora da árvore e da busca de documentos. Fechar a aba esconde a conversa; uma resposta em andamento continua até terminar, ser interrompida ou o Moki sair. A mensagem seguinte retoma a sessão da IA; se ela não existir mais, o histórico salvo dá contexto à nova sessão.

O seletor de modelo no cabeçalho do chat, ao lado do histórico, vale a partir da próxima mensagem e fica salvo na conversa. **Padrão da IA** usa a configuração da ferramenta instalada. O Claude oferece Opus, Sonnet e Haiku; o Codex mostra os modelos do catálogo local da conta ativa. **Outro modelo…** permite informar um identificador, inclusive quando o catálogo ainda não existe. A disponibilidade depende da conta e da ferramenta. A seleção fica bloqueada durante uma resposta; ao trocar o modelo, a conversa mantém a sessão e o histórico.

Os arquivos que uma resposta cita ou grava aparecem embaixo dela: uma imagem do projeto com prévia, qualquer outro arquivo como cartão, cada um com **Abrir no projeto**; um arquivo movido ou removido, ou de outro projeto, avisa isso. Cole imagens, arraste arquivos (do computador ou da árvore do projeto) use o clipe ou digite **@** para buscar um arquivo do projeto, para anexar: eles aparecem em miniatura no campo (× remove), vão com a mensagem como arquivos e nunca como caminhos no texto, e uma mensagem pode ser só anexos. Gráficos que a IA escreve como bloco ```chart (barras, linha ou pizza, com título, rótulos e valores) aparecem desenhados na resposta e nos arquivos Markdown que o app abre (no editor formatado o bloco é um cartão: o lápis edita os dados), com **Ver dados** mostrando os mesmos números numa tabela; um bloco com dados inválidos continua legível e diz o motivo. No PDF o gráfico continua como dados. O chat orienta a IA a organizar a resposta para leitura (a resposta primeiro, seções numeradas com uma linha entre elas numa resposta longa, parágrafos curtos, tabelas para campos e comparações, um painel `> **Nota:**` para o que não pode passar despercebido, mostrado do mesmo jeito nos arquivos Markdown e no PDF deles, um diagrama quando a estrutura importa) e a resposta se lê como um documento: texto maior, espaço em volta dos títulos, tabelas com uma linha entre as linhas que rolam quando são largas. Os diagramas Mermaid usam as cores do tema do app, aqui e nos documentos que o app mostra. Números-chave escritos num bloco ```kpi (um por linha: rótulo | valor | nota | tom) aparecem como cartões de indicador, e um bloco ```steps (um passo por linha) como um fluxo numerado num cartão, no chat, nos arquivos Markdown que o app abre e no PDF deles. Uma imagem que a IA cria aparece dentro da resposta e fica com a conversa, não no projeto: sobre ela, um ícone abre em tamanho maior e outro salva em **Entregas** (um aviso confirma), de onde você pode movê-la para qualquer pasta. As imagens que o Codex gera também aparecem, mesmo quando a resposta não cita o arquivo. Várias decisões em aberto podem vir num só bloco, cada pergunta com suas opções e um único botão que envia todas as respostas juntas, numa só mensagem. Uma pergunta fechada mostra as opções como botões, e uma etapa que precisa da sua aprovação mostra exatamente o que ela cobre, com **Aprovar** e **Recusar**: o clique envia a escolha como a sua próxima mensagem (você ainda pode responder com suas palavras), os botões travam na hora e a escolha fica marcada, também ao reabrir a conversa. Enquanto a IA trabalha, o chat diz o que ela está fazendo (consultando o contexto do projeto, lendo um arquivo, gerando uma imagem) e avisa qual conexão não respondeu. A conversa acompanha a resposta enquanto você está no fim; se você subiu para ler, ela fica parada e uma seta para baixo traz você de volta. Quando a resposta gera um artefato do Claude (apresentação, planilha ou página no claude.ai), ele abre sozinho quando a resposta termina, e qualquer link de artefato abre num visualizador dentro da aba do chat, com **Voltar à conversa** e **Abrir no navegador**. Entre uma vez na sua conta do claude.ai no visualizador para ver artefatos privados; se o login for bloqueado ali, use **Abrir no navegador**. O visualizador é uma área isolada, sem acesso ao Moki nem aos arquivos do projeto, e os outros links continuam abrindo no navegador.

Imagens geradas e vinculadas pelo Codex também aparecem com prévia na conversa. O Moki guarda uma cópia das imagens dessa conversa junto ao histórico, então elas continuam aparecendo ao reabrir o chat mesmo depois que o Codex remove os arquivos originais. Clique na prévia ou no link para abrir a imagem ampliada. Imagens de outras conversas ou projetos continuam privadas.

O **Chamar… › No chat**, disponível com o Claude Code ou o Codex instalado, envia o pedido validado na hora, numa nova aba de chat (como um terminal novo); o rascunho que você estava escrevendo continua na aba original. O pedido aparece recolhido como *Pedido do Moki: <o que foi chamado>*; abra para ler o texto inteiro que a IA recebeu. Esse nome vira o título da conversa.

## Veja também

- [Chamar atividades, agentes e skills](call.md)
- [Problemas comuns](troubleshooting.md)
