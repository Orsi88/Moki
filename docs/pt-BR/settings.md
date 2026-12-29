# Configurações

## Configurações (a ⚙️ da barra de ícones)

As Configurações usam um menu lateral com os grupos **Seu workspace**, **Conexões** e **Preferências**. Escolha uma seção com o mouse ou com as setas para cima/baixo; Home/End vai à primeira/última seção. Em janelas estreitas, o menu vira uma barra de ícones. Cada seção tem sua própria busca e suas ações específicas. A ☆ num cartão marca como favorito: os favoritos vêm primeiro na lista.

| Aba | O que você faz ali |
|---|---|
| **Agentes** | Papéis com instruções e skills opcionais. Duplique um nativo ou crie o seu; as tags dizem quais projetos ele alcança. Veja [Agentes e operações](../agents.md). |
| **Atividades** | Os pedidos prontos do **Chamar…**: os do Moki e os seus — o que pedir, a qual skill, agente, fluxo ou operação, com quais arquivos. Veja [Atividades](activities.md). |
| **Minhas IAs** | As ferramentas de IA que o Moki abre, cada uma com a versão. **Tornar padrão** define em qual os pedidos começam. **Copiar diagnóstico** copia onde cada IA foi procurada, para anexar a uma issue. **Instalar** uma IA de terminal que falta (ele mostra o comando oficial e só roda depois que você digita `y`). No VS Code e no Cursor, instale a extensão do Moki — veja [Moki na IDE](ide.md). |
| **Operações** | Agentes ligados por setas numa operação com vários agentes. Veja [Agentes e operações](../agents.md). |
| **Skills** | O que está instalado, o que vem com o Moki, e **Adicionar skill**: buscar no registro público [SkillMD](https://skillmd.com), descrever uma para a sua IA rascunhar, ou **enviar** skills e agentes de uma pasta `.claude` (inclusive agentes em subpastas) ou de um `.zip`. Com um projeto aberto, você escolhe **todos os projetos** ou **só este projeto**. Você escolhe e confirma antes de qualquer instalação. A aba **Plugins** liga os plugins opcionais por projeto. |
| **Servidores MCP** | As ferramentas que a IA recebe — navegadores, bancos de dados, trackers — para todos os projetos ou para os escolhidos. Veja [Servidores MCP](mcp-servers.md). |
| **Templates** | Fonte, alinhamento do texto (à esquerda ou justificado), cores, cabeçalho, rodapé, logo e marca d'água dos PDFs, Word e Excel que as atividades geram; as tags dizem quais projetos usam cada um. **Enviar arquivo-base** (.docx, .xlsx, .md ou .pdf; .doc e .xls são convertidos): a IA segue a estrutura e a formatação dele nos documentos novos, como um modelo anexado no chat, com uma nota opcional do que manter. |
| **Marcadores** | Os ícones que você coloca nos comentários (⭐ Importante, 🔍 Revisar…), cada um com nome, cor (a cor das áreas que ele marca) e significado. As IAs leem os significados em `workspace/markers.json`. Veja [Arquivos e editor](files-and-editor.md#comentários). |
| **Temas** | O visual do Moki, como a Aparência do Obsidian: paleta e modo, uma cor de destaque sua, temas de terminal e documentos, temas e trechos CSS próprios, fontes, tamanho do texto e zoom. Veja [Temas](#temas). |
| **Geral** | Preferências do workspace, para todos os projetos: a pasta das imagens coladas, onde as exportações são oferecidas, como um arquivo Markdown abre, a língua das entregas dos projetos novos, as notificações, a voz no chat e a versão do Moki. Veja [Geral](#geral). |
| **Rotinas e notificações** | Verificações agendadas por projeto, análises concluídas para revisar, histórico e preferências do workspace. |

Para configurar em linguagem natural num terminal, peça o agente `configurador`. Ele lê a configuração existente, mostra o plano no chat e aplica os passos aprovados com `npm run configure`, pelas mesmas validações destas telas. Funciona também no chat do app instalado: o instalador leva o comando com tudo o que ele precisa (Node.js 20 ou mais novo no computador, como nos outros comandos).

### Geral

Fica em `<workspace>/preferences.json`: viaja com o workspace e vale para todos os projetos dele.

| Opção | O que faz |
|---|---|
| **Pasta das imagens coladas** | A pasta, ao lado do documento, onde uma imagem colada ou solta é salva (`images` por padrão). Um nome, não um caminho. |
| **Um arquivo Markdown abre** | No editor formatado (**Para editar**) ou para leitura (**Para ler**). Um arquivo muito grande continua abrindo no código-fonte. |
| **Pasta de exportação** | **Escolher…** uma pasta faz a janela de salvar das exportações e cópias abrir nela; **Limpar** volta para onde o sistema salvou por último. |
| **Língua das entregas** | O `deliverableLanguage` dos projetos criados daqui em diante; cada projeto ainda pode mudar o seu. |
| **Notificações** | Uma linha por tipo: **Uma IA respondeu no chat** (ou parou com erro), **Uma atividade terminou** (ou espera sua aprovação ou resposta, ou travou) e **Uma etapa de operação** (entregou, espera sua aprovação ou falhou). Cada uma fica **Desligado**, **Ligado, sem som** ou ligada com um som (Sininho, Sino, Bolha, Bipe duplo); o ▶ toca o som. |
| **Voz no chat** | **Reconhecimento de voz**: **Rápido** (Whisper base) ou **Preciso** (Whisper small), baixado uma vez no primeiro uso do microfone, depois que você concorda: num computador com placa de vídeo compatível (WebGPU), a versão que roda nela, cerca de três vezes mais rápida (cerca de 150 MB ou 490 MB); nos outros, a do processador (cerca de 80 MB ou 250 MB). O texto aparece enquanto você fala, a cada pausa. **Voz da leitura** e **Velocidade da leitura** do alto-falante de cada resposta (o ▶ deixa ouvir a voz). O áudio nunca sai do seu computador. |
| **Versão** | O Moki que você está usando; **Verificar agora** pergunta ao GitHub qual é a última versão. |

**Notificações.** O aviso é uma notificação do sistema com o nome do projeto e o que aconteceu; o clique traz o Moki para a frente e abre aquele chat, atividade ou operação. Ele não aparece quando o Moki está em primeiro plano mostrando aquele mesmo chat ou execução. O Windows não deixa a notificação escolher o som, então ela sai muda e o próprio Moki toca o som do tipo (tons gerados pelo Moki, sem arquivos de áudio). Atividades e operações são acompanhadas nos projetos com um terminal aberto, conferidos a cada poucos segundos, também com o Moki em segundo plano (**Manter o Moki em segundo plano**). Cada projeto pode desligar os avisos nas configurações dele (**Notificações**).

**Atualizar o Moki.** O Moki pergunta ao GitHub pela última versão alguns segundos depois de abrir e a cada seis horas. Quando há uma mais nova, o botão de atualizar da barra de ícones (o círculo com uma seta) mostra um ponto. Clique e confirme: o Moki salva o que está aberto, baixa o instalador, confere o SHA-256 dele com o da versão publicada, fecha, instala e abre de novo. Os terminais abertos são fechados. Nada é baixado sem um checksum publicado. No macOS e no Linux, e numa cópia rodada do código-fonte, o botão abre a página da versão. Sem versão nova, um clique verifica na hora. O **Atualizar** da lista de arquivos foi para o menu ⋯ da pasta do projeto (**Atualizar a lista de arquivos**).

### Temas

Cada linha é uma configuração, com o controle à direita:

| Configuração | O que faz |
|---|---|
| **Aparência** | A paleta do Moki, claro/escuro/sistema, e os temas dos terminais e dos documentos. |
| **Cor de destaque** | Uma das cores da paleta ou qualquer cor que você escolher; ↺ volta à da paleta. |
| **Tema** | Um `.css` de `<workspace>/.moki/themes`, aplicado por cima do Moki. O ícone de pasta abre a pasta, o de atualizar lê de novo. |
| **Trechos CSS** | Cada `.css` de `<workspace>/.moki/snippets`, com um interruptor; vários podem ficar ligados. |
| **Fontes** | Fonte da interface, do texto e do código (as fontes instaladas aparecem como sugestão) e o tamanho do texto dos documentos. |
| **Zoom** | A janela inteira, de 80% a 150%; também **Ctrl + Shift + roda**. |

**Restaurar padrão** desliga tudo. Temas e trechos são do workspace (como um cofre do Obsidian); as outras escolhas ficam neste computador.

### Rotinas e notificações

Para configurar desde a primeira conexão até uma leitura bem-sucedida, siga [Rotinas e notificações](routines.md) e [Conectar um servidor MCP](mcp-servers.md#conectar-um-servidor-passo-a-passo).

**Rotinas** mostra projeto, agenda, próxima verificação e estado. Abra uma rotina para editar objetivo, fontes, agenda e modo de resposta. Uma fonte é uma **consulta numa conexão** (refeita a cada execução; acompanha tudo o que ela devolver), **arquivos do projeto** ou uma **pasta do projeto**: cada execução mostra o que entrou, mudou ou saiu. Agendas semanais mostram os dias; mensais mostram o dia do mês; intervalos são definidos em minutos. **Executar agora** inicia uma verificação. As ações adicionais pausam, retomam, duplicam ou arquivam a rotina. Arquivar preserva o histórico.

**Aprovações** mostra as análises concluídas e o conteúdo exato proposto para os arquivos. Um resultado sem alterações pede apenas sua ciência. Alterar arquivos exige aprovação explícita, valida todos os originais antes de gravar e usa um registro para recuperar aplicações interrompidas. Uma análise ainda em preparação não pode ser aprovada.

**Histórico** mostra andamento, avisos e erros. A rotina fica aguardando enquanto a IA não entrega a análise e o handoff da operação. **Preferências** controla agenda, segundo plano, inicialização, análises simultâneas (0 pausa a análise por IA) e retenção do histórico. As notificações no Moki e no sistema são escolhidas separadamente em cada rotina. Um aviso abre a rotina ou proposta sem aprová-la.

## Configurações do projeto

Os controles deslizantes ao lado do nome do projeto no painel (ou o ⋯ da pasta do projeto) abrem as configurações próprias do projeto — uma seção por tipo:

| Seção | O que define |
|---|---|
| **Projeto** | O nome e a descrição. |
| **Ao abrir uma IA aqui** | Instruções opcionais, enviadas a toda IA aberta sem escolher nada. |
| **Agentes** | Os agentes que o projeto habilita; a ★ marca um como padrão. |
| **Skills, Atividades, Operações** | Os padrões de cada tipo — vários, se você quiser. |
| **Suas atividades, Templates** | Marcar um dá a ele a tag do projeto (a mesma tag que as Configurações mostram); o template em uso dá o estilo das entregas. |
| **Servidores MCP** | Os que o projeto recebe (só leitura aqui; mude nas Configurações). |
| **Notificações** | **Avisar sobre este projeto**: ligado por padrão (`notify` no `project.json`); desligado, o projeto não dá nenhum aviso. Quais tipos avisam, e os sons, ficam em [Geral](#geral). |
| **Plugins** | Extras carregados só nas sessões do Claude Code e do Codex abertas a partir deste projeto: **caveman** (respostas enxutas, menos tokens), **codegraph** (um índice do código da pasta vinculada para a IA; precisa do comando codegraph e de uma pasta vinculada, que o Moki indexa uma vez; telemetria desligada) e **superpowers** (skills de fluxo de desenvolvimento: brainstorming, planos, desenvolvimento guiado por testes, depuração, revisão de código). ponytail (o código mais simples que funciona) e rtk (saída de shell mais curta) estão sempre ativos. Desligados até você ligá-los; a mudança vale para a próxima sessão. |

Uma IA aberta no projeto começa com esses padrões: com **uma atividade que não precisa de arquivos** como único padrão, ela começa na hora; senão, assume o papel do agente padrão, usa as skills padrão, diz numa linha o que está configurado e espera. Uma atividade escolhida no **Chamar…** vai sem eles.

### Trazer para este projeto

No topo das configurações do projeto: solte um `.md`, a pasta de uma skill, uma pasta `.claude` inteira (inclusive agentes em subpastas) ou um `.zip`. O Moki separa o que encontra — skills, agentes, atividades —, bloqueia o que não é seguro ou já existe, e só instala o que você confirmar. **Marcar todos** e **Desmarcar todos** funcionam por tipo e por pasta.

Escolha para onde vai:

- **Todos os projetos** (o padrão) — as skills vão para a sua pasta de usuário e ficam vinculadas aqui; os agentes e as atividades entram entre os seus, então todo projeto os tem;
- **Só este projeto** — tudo vai para as pastas do próprio projeto.

O que o projeto tem passa a aparecer no cartão **Skills e agentes** do painel.

## Veja também

- [Chamar atividades, agentes e skills](call.md)
- [Terminais de IA](ai-terminals.md)
