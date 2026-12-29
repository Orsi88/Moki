# Catálogo de testes

Todos os cenários de teste automatizado do Moki, um por linha: 888 cenários. O cenário é o título do teste, que diz o comportamento verificado; os títulos vêm de `docs/pt-BR/test-scenarios.json` (o original, em inglês, está no código). Como as suítes rodam e como os testes são escritos: [Testes automatizados](testing.md).

> Gerado pelo `npm run test-catalog` a partir dos arquivos de teste; não edite à mão. Rode de novo depois de criar ou renomear um teste.

## Totais

| Tipo | Cenários |
|---|---|
| Unidade | 474 |
| Integração | 284 |
| Interface | 130 |

| Área | Unidade | Integração | Interface |
|---|---|---|---|
| [Projetos](#projetos) | 11 | 15 |  |
| [Arquivos e confinamento](#arquivos-e-confinamento) | 29 | 21 |  |
| [Abrir com](#abrir-com) | 1 | 1 |  |
| [PDF (PdfCraft)](#pdf-pdfcraft) | 6 | 4 |  |
| [Notas](#notas) | 7 | 8 |  |
| [Renderização](#renderização) | 140 | 6 |  |
| [Busca](#busca) | 2 | 6 |  |
| [Workspaces](#workspaces) | 10 | 1 |  |
| [Abas e visões](#abas-e-visões) | 12 |  |  |
| [Tema](#tema) | 4 |  |  |
| [Diálogos](#diálogos) | 4 |  |  |
| [Tags](#tags) | 6 | 1 |  |
| [Abrir as ferramentas de IA](#abrir-as-ferramentas-de-ia) | 38 | 19 |  |
| [Encontrar as ferramentas de IA](#encontrar-as-ferramentas-de-ia) | 11 | 9 |  |
| [Atividades](#atividades) | 12 | 5 |  |
| [Favoritos](#favoritos) | 2 | 1 |  |
| [Atividades e execuções](#atividades-e-execuções) | 3 | 11 |  |
| [Agentes](#agentes) |  | 15 |  |
| [Operações multiagente](#operações-multiagente) | 4 | 14 |  |
| [Skills e configuração](#skills-e-configuração) |  | 18 |  |
| [Pasta vinculada](#pasta-vinculada) |  | 5 |  |
| [Servidores MCP](#servidores-mcp) | 17 | 9 |  |
| [Ponte do app (IPC)](#ponte-do-app-ipc) |  | 1 |  |
| [Instalador](#instalador) | 3 | 5 |  |
| [Uso na barra de status](#uso-na-barra-de-status) | 17 |  |  |
| [Traduções](#traduções) | 5 |  |  |
| [IDE: API do painel](#ide-api-do-painel) |  | 17 |  |
| [IDE: contexto e servidor MCP](#ide-contexto-e-servidor-mcp) |  | 12 |  |
| [Ícone da IDE](#ícone-da-ide) | 2 |  |  |
| [Framework](#framework) | 30 | 3 |  |
| [Documentação](#documentação) | 4 |  |  |
| [AI accounts](#ai-accounts) | 8 |  |  |
| [Chat](#chat) | 41 | 18 |  |
| [Configurador](#configurador) | 1 | 3 |  |
| [Download dos apps ArtCraft](#download-dos-apps-artcraft) | 3 | 10 |  |
| [Settings](#settings) | 1 | 1 |  |
| [Notificações](#notificações) | 3 | 1 |  |
| [Diagrams](#diagrams) | 3 | 17 |  |
| [Math graphs](#math-graphs) | 25 |  |  |
| [Routines](#routines) | 4 | 27 |  |
| [Word open outside Moki](#word-open-outside-moki) | 5 |  |  |
| [ (UI)](#-ui) |  |  | 5 |
| [Configurações (UI)](#configurações-ui) |  |  | 8 |
| [Tags (UI)](#tags-ui) |  |  | 2 |
| [Workspaces (UI)](#workspaces-ui) |  |  | 4 |
| [Árvore do projeto (UI)](#árvore-do-projeto-ui) |  |  | 8 |
| [Operações num projeto (UI)](#operações-num-projeto-ui) |  |  | 3 |
| [Terminais que continuam fora do projeto (UI)](#terminais-que-continuam-fora-do-projeto-ui) |  |  | 4 |
| [Lista de servidores MCP (UI)](#lista-de-servidores-mcp-ui) |  |  | 2 |
| [Comentários em PDF (UI)](#comentários-em-pdf-ui) |  |  | 9 |
| [Atividades (UI)](#atividades-ui) |  |  | 4 |
| [Configurações sem projeto (UI)](#configurações-sem-projeto-ui) |  |  | 1 |
| [Favoritos (UI)](#favoritos-ui) |  |  | 1 |
| [Minhas IAs e o painel do projeto (UI)](#minhas-ias-e-o-painel-do-projeto-ui) |  |  | 6 |
| [Painel de detalhes da execução (UI)](#painel-de-detalhes-da-execução-ui) |  |  | 2 |
| [Renomear na árvore (UI)](#renomear-na-árvore-ui) |  |  | 4 |
| [Renomear na tela inicial (UI)](#renomear-na-tela-inicial-ui) |  |  | 3 |
| [Seleção no Markdown (UI)](#seleção-no-markdown-ui) |  |  | 3 |
| [Comentários no editor (UI)](#comentários-no-editor-ui) |  |  | 5 |
| [Uma visão para o Markdown (UI)](#uma-visão-para-o-markdown-ui) |  |  | 5 |
| [Tabelas no editor (UI)](#tabelas-no-editor-ui) |  |  | 3 |
| [Pedidos (UI)](#pedidos-ui) |  |  | 3 |
| [Padrões do projeto (UI)](#padrões-do-projeto-ui) |  |  | 6 |
| [Grupos de abas e visões divididas (UI)](#grupos-de-abas-e-visões-divididas-ui) |  |  | 11 |
| [Renderização (UI)](#renderização-ui) |  |  | 9 |
| [Atividades e execuções (UI)](#atividades-e-execuções-ui) |  |  | 2 |
| [Notas (UI)](#notas-ui) |  |  | 3 |
| [Projetos (UI)](#projetos-ui) |  |  | 6 |
| [Abrir ferramentas de IA (UI)](#abrir-ferramentas-de-ia-ui) |  |  | 2 |
| [Documentação (UI)](#documentação-ui) |  |  | 4 |
| [Voz no chat (UI)](#voz-no-chat-ui) |  |  | 1 |
| [Editores de documentos (UI)](#editores-de-documentos-ui) |  |  | 1 |

## Testes de unidade e de integração

Rodam com `npm test`.

### Projetos

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | projetos e criação de projeto | Integração | [desktop-projects.test.ts:26](../../tests/desktop-projects.test.ts#L26) |
| 2 | excluir um projeto exige a palavra "delete" e remove só a pasta dele | Integração | [desktop-projects.test.ts:37](../../tests/desktop-projects.test.ts#L37) |
| 3 | suspending moves the project out of every listing and resuming brings it back as it was | Integração | [desktop-projects.test.ts:54](../../tests/desktop-projects.test.ts#L54) |
| 4 | tree lists the project, hides dot files and shows runs only as their deliveries | Integração | [desktop-projects.test.ts:83](../../tests/desktop-projects.test.ts#L83) |
| 5 | atualizar o nome e a descrição do projeto preserva todas as outras configurações do projeto | Integração | [desktop-projects.test.ts:92](../../tests/desktop-projects.test.ts#L92) |
| 6 | as configurações do projeto guardam o nome, as linhas da descrição, os padrões e as instruções do início; um agente padrão é ligado | Integração | [desktop-projects.test.ts:114](../../tests/desktop-projects.test.ts#L114) |
| 7 | uma IA aberta no projeto começa com os padrões dele: uma atividade sem arquivos roda, qualquer outra coisa espera | Integração | [desktop-projects.test.ts:138](../../tests/desktop-projects.test.ts#L138) |
| 8 | as configurações do projeto e as do workspace se espelham pela tag do próprio projeto | Integração | [desktop-projects.test.ts:165](../../tests/desktop-projects.test.ts#L165) |
| 9 | "Open in Moki": the folder in the arguments, taken once, answered like the folder dialog | Integração | [desktop-projects.test.ts:431](../../tests/desktop-projects.test.ts#L431) |
| 10 | arrastar o divisor dá a altura à seção para a qual ele se move | Unidade | [home-sections.test.ts:5](../../tests/home-sections.test.ts#L5) |
| 11 | uma seção não pode ser arrastada abaixo do mínimo | Unidade | [home-sections.test.ts:12](../../tests/home-sections.test.ts#L12) |
| 12 | os padrões são lidos como uma lista de tipos e ids; qualquer outra coisa, e as repetições, ficam de fora | Unidade | [project-defaults.test.ts:8](../../tests/project-defaults.test.ts#L8) |
| 13 | sem nada definido não se pede nada; operações não fazem parte do início | Unidade | [project-defaults.test.ts:14](../../tests/project-defaults.test.ts#L14) |
| 14 | um agente: a IA assume o papel, diz o que está configurado e o que precisa, e espera | Unidade | [project-defaults.test.ts:19](../../tests/project-defaults.test.ts#L19) |
| 15 | vários agentes, skills, atividades e as instruções chegam todos ao início | Unidade | [project-defaults.test.ts:27](../../tests/project-defaults.test.ts#L27) |
| 16 | só as instruções também iniciam a IA; um padrão que não existe mais fica de fora | Unidade | [project-defaults.test.ts:42](../../tests/project-defaults.test.ts#L42) |
| 17 | as skills e agentes do projeto iniciam a IA sozinhos: onde cada um está e para que serve, nenhum repetido, nenhum que sumiu | Unidade | [project-defaults.test.ts:50](../../tests/project-defaults.test.ts#L50) |
| 18 | o prompt inicial fica curto: descrições longas são cortadas e, acima de 40 itens, só os nomes são listados | Unidade | [project-defaults.test.ts:63](../../tests/project-defaults.test.ts#L63) |
| 19 | uma skill, um agente ou arquivos: um pedido para digitar numa IA, sem contexto compartilhado e sem execução | Unidade | [project-defaults.test.ts:73](../../tests/project-defaults.test.ts#L73) |
| 20 | a atividade "skill" lê a skill onde ela está: a pasta do Moki por padrão, o caminho dado para uma skill do projeto ou global | Unidade | [project-defaults.test.ts:87](../../tests/project-defaults.test.ts#L87) |
| 21 | the preview lists what changes without touching either project | Integração | [project-merge.test.ts:74](../../tests/project-merge.test.ts#L74) |
| 22 | a merge needs the receiving project name typed | Integração | [project-merge.test.ts:86](../../tests/project-merge.test.ts#L86) |
| 23 | a failure undoes everything written to the receiving project | Integração | [project-merge.test.ts:91](../../tests/project-merge.test.ts#L91) |
| 24 | merging copies everything, keeps titles, links and associations, and suspends the source | Integração | [project-merge.test.ts:105](../../tests/project-merge.test.ts#L105) |
| 25 | a merge stops while something runs in either project | Integração | [project-merge.test.ts:161](../../tests/project-merge.test.ts#L161) |
| 26 | relink leaves external, anchor-only and unchanged links alone | Integração | [project-merge.test.ts:166](../../tests/project-merge.test.ts#L166) |

### Arquivos e confinamento

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | tree: a large folder keeps its subfolders and the number of its files, and never hides what comes after it | Integração | [desktop-files.test.ts:28](../../tests/desktop-files.test.ts#L28) |
| 2 | tree: a budget spent deep down marks that folder partial and keeps the shallow levels | Integração | [desktop-files.test.ts:56](../../tests/desktop-files.test.ts#L56) |
| 3 | a video reads as a video (played in the app through moki-file); a picture can be copied, other files cannot | Integração | [desktop-files.test.ts:73](../../tests/desktop-files.test.ts#L73) |
| 4 | o readFile renderiza cada tipo de arquivo | Integração | [desktop-files.test.ts:85](../../tests/desktop-files.test.ts#L85) |
| 5 | o acesso a arquivos nunca sai da pasta do projeto | Integração | [desktop-files.test.ts:139](../../tests/desktop-files.test.ts#L139) |
| 6 | a edição é limitada a arquivos Markdown/texto já existentes | Integração | [desktop-files.test.ts:146](../../tests/desktop-files.test.ts#L146) |
| 7 | um salvamento a partir do texto de que partiu nunca sobrescreve uma mudança feita nesse meio tempo (a IA escrevendo o arquivo) | Integração | [desktop-files.test.ts:154](../../tests/desktop-files.test.ts#L154) |
| 8 | files: exported as a byte-for-byte copy, comments included, to the place the save dialog returns | Integração | [desktop-files.test.ts:219](../../tests/desktop-files.test.ts#L219) |
| 9 | arquivos soltos no workspace são copiados para a entrada e ficam lá | Integração | [desktop-files.test.ts:281](../../tests/desktop-files.test.ts#L281) |
| 10 | um arquivo muda de pasta, e um soltar pode cair numa; os arquivos de execução ficam de fora | Integração | [desktop-files.test.ts:299](../../tests/desktop-files.test.ts#L299) |
| 11 | um arquivo ou pasta é renomeado no lugar, mantém a extensão, as tags e as notas do PDF; os itens do próprio Moki mantêm os nomes | Integração | [desktop-files.test.ts:324](../../tests/desktop-files.test.ts#L324) |
| 12 | abrir pasta / abrir com o programa padrão ficam confinados e filtrados | Integração | [desktop-files.test.ts:390](../../tests/desktop-files.test.ts#L390) |
| 13 | excluir manda um arquivo para a lixeira, esvazia uma pasta fixa e mantém o project.json | Integração | [desktop-files.test.ts:399](../../tests/desktop-files.test.ts#L399) |
| 14 | arquivos e pastas novos: Markdown, texto, planilha e Word vazios, nomes seguros, nunca dentro das atividades | Integração | [desktop-files.test.ts:417](../../tests/desktop-files.test.ts#L417) |
| 15 | onde um item está neste computador: mostrado na pasta dele ou pelo caminho completo, só dentro do projeto | Integração | [desktop-files.test.ts:448](../../tests/desktop-files.test.ts#L448) |
| 16 | a pasted picture is a file beside its document, and older documents give theirs up to files | Integração | [desktop-files.test.ts:728](../../tests/desktop-files.test.ts#L728) |
| 17 | isolamento do fs-guard e regras de tipo de arquivo | Unidade | [desktop-files.test.ts:857](../../tests/desktop-files.test.ts#L857) |
| 18 | ids de projeto: só um nome de pasta simples com um project.json é um projeto | Unidade | [desktop-files.test.ts:880](../../tests/desktop-files.test.ts#L880) |
| 19 | o moki-file serve o arquivo inteiro com tipo, tamanho e Accept-Ranges, e o HEAD responde o mesmo sem corpo | Unidade | [file-protocol.test.ts:58](../../tests/file-protocol.test.ts#L58) |
| 20 | o moki-file responde um único Range com 206 e exatamente esses bytes | Unidade | [file-protocol.test.ts:78](../../tests/file-protocol.test.ts#L78) |
| 21 | o moki-file responde um Range inválido ou não atendível com 416 e Content-Range */tamanho | Unidade | [file-protocol.test.ts:93](../../tests/file-protocol.test.ts#L93) |
| 22 | o moki-file ignora um Range múltiplo ou outra unidade e envia o arquivo inteiro (uma resposta válida) | Unidade | [file-protocol.test.ts:103](../../tests/file-protocol.test.ts#L103) |
| 23 | o parseRange cobre as formas de um único intervalo e um arquivo vazio | Unidade | [file-protocol.test.ts:112](../../tests/file-protocol.test.ts#L112) |
| 24 | o moki-file serve um arquivo vazio inteiro, sem corpo | Unidade | [file-protocol.test.ts:123](../../tests/file-protocol.test.ts#L123) |
| 25 | o moki-file se recusa a liberar o que está fora do projeto: .., caminhos absolutos, links simbólicos para fora, outros projetos | Unidade | [file-protocol.test.ts:132](../../tests/file-protocol.test.ts#L132) |
| 26 | o moki-file se recusa a liberar o que não é PDF nem imagem, o que não é arquivo, o que não existe ou passa do limite de tamanho | Unidade | [file-protocol.test.ts:146](../../tests/file-protocol.test.ts#L146) |
| 27 | todo pedido que não nomeia um arquivo servível recebe o mesmo 404 | Unidade | [file-protocol.test.ts:156](../../tests/file-protocol.test.ts#L156) |
| 28 | o caminho depois do token é ignorado: ele nunca escolhe um arquivo | Unidade | [file-protocol.test.ts:167](../../tests/file-protocol.test.ts#L167) |
| 29 | só GET e HEAD são atendidos | Unidade | [file-protocol.test.ts:176](../../tests/file-protocol.test.ts#L176) |
| 30 | um link simbólico posto no lugar do arquivo depois da liberação impede que ele seja servido | Unidade | [file-protocol.test.ts:186](../../tests/file-protocol.test.ts#L186) |
| 31 | um arquivo que passou do limite, virou pasta ou sumiu deixa de ser servido | Unidade | [file-protocol.test.ts:197](../../tests/file-protocol.test.ts#L197) |
| 32 | uma liberação morre com a sua janela e não afeta a de outra janela | Unidade | [file-protocol.test.ts:207](../../tests/file-protocol.test.ts#L207) |
| 33 | uma janela que muda de projeto perde o que lhe foi liberado para os outros | Unidade | [file-protocol.test.ts:220](../../tests/file-protocol.test.ts#L220) |
| 34 | um projeto que desaparece, ou outro workspace sendo aberto, encerra todas as liberações | Unidade | [file-protocol.test.ts:232](../../tests/file-protocol.test.ts#L232) |
| 35 | o mesmo arquivo e carimbo mantêm um só token; um arquivo alterado recebe um novo; uma janela guarda um número limitado | Unidade | [file-protocol.test.ts:246](../../tests/file-protocol.test.ts#L246) |
| 36 | os tokens têm 192 bits aleatórios em hexadecimal e nunca se repetem | Unidade | [file-protocol.test.ts:261](../../tests/file-protocol.test.ts#L261) |
| 37 | o serviço de comentários HTML limita chamadas a uma página existente do próprio projeto | Integração | [html-comments.test.ts:53](../../tests/html-comments.test.ts#L53) |
| 38 | a prévia HTML serve módulos e arquivos locais, recusa segredos, caminhos externos e escrita, e expira com janela, workspace ou projeto | Unidade | [html-preview.test.ts:8](../../tests/html-preview.test.ts#L8) |
| 39 | uma mudança numa pasta aninhada é informada uma vez por rajada, e uma pasta ignorada não é observada | Unidade | [project-watch.test.ts:16](../../tests/project-watch.test.ts#L16) |
| 40 | além do maxDirs, as pastas extras ficam sem observação, em silêncio e sem erro | Unidade | [project-watch.test.ts:34](../../tests/project-watch.test.ts#L34) |
| 41 | só um renomear varre a pasta de novo; uma mudança simples apenas informa | Unidade | [project-watch.test.ts:52](../../tests/project-watch.test.ts#L52) |
| 42 | uma subpasta criada depois do início é observada | Unidade | [project-watch.test.ts:76](../../tests/project-watch.test.ts#L76) |
| 43 | uma pasta criada depois do início continua respeitando o maxDirs | Unidade | [project-watch.test.ts:93](../../tests/project-watch.test.ts#L93) |
| 44 | mudanças contínuas são informadas dentro do maxWaitMs, em vez de adiadas para sempre | Unidade | [project-watch.test.ts:111](../../tests/project-watch.test.ts#L111) |
| 45 | uma pasta que é link simbólico não é seguida | Unidade | [project-watch.test.ts:131](../../tests/project-watch.test.ts#L131) |
| 46 | a folder skipped by skipDir is neither watched nor scanned | Unidade | [project-watch.test.ts:148](../../tests/project-watch.test.ts#L148) |
| 47 | a folder moves into another folder, with the tags and comments of its files | Integração | [tree-move.test.ts:33](../../tests/tree-move.test.ts#L33) |
| 48 | Moki folders stay, a folder never goes inside itself, and notes/ holds notes only | Integração | [tree-move.test.ts:43](../../tests/tree-move.test.ts#L43) |
| 49 | several items move together; one inside a selected folder goes with the folder | Integração | [tree-move.test.ts:52](../../tests/tree-move.test.ts#L52) |
| 50 | a refusal stops the batch and says which item and why; what moved stays moved | Integração | [tree-move.test.ts:62](../../tests/tree-move.test.ts#L62) |

### Abrir com

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | "abrir com" lista os programas do sistema e só abre com um deles | Integração | [desktop-files.test.ts:467](../../tests/desktop-files.test.ts#L467) |
| 2 | saída do gio mime: o programa padrão e depois os recomendados | Unidade | [desktop-files.test.ts:486](../../tests/desktop-files.test.ts#L486) |

### PDF (PdfCraft)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | as associações de notas de PDF ficam no projeto, acompanham as páginas e rejeitam caminhos inválidos | Integração | [desktop-files.test.ts:176](../../tests/desktop-files.test.ts#L176) |
| 2 | scripts do PdfCraft: abrir, alterar, salvar no lugar ou numa cópia, listar | Integração | [desktop-files.test.ts:495](../../tests/desktop-files.test.ts#L495) |
| 3 | pdfcraft-cli fora do PATH: pastas de instalação no Windows, pastas bin de sempre nos outros sistemas | Unidade | [desktop-files.test.ts:523](../../tests/desktop-files.test.ts#L523) |
| 4 | as alterações de PDF vindas da interface são conferidas | Integração | [desktop-files.test.ts:531](../../tests/desktop-files.test.ts#L531) |
| 5 | os cartões de comentário ao lado de um PDF: cada um no seu lugar, empurrado para baixo quando cobriria o de cima | Unidade | [desktop-files.test.ts:557](../../tests/desktop-files.test.ts#L557) |
| 6 | uma seleção nas páginas desenhadas vira quadriláteros em pontos | Unidade | [desktop-files.test.ts:563](../../tests/desktop-files.test.ts#L563) |
| 7 | os comentários em PDF passam pelo PdfCraft, dentro do projeto, sem nunca alterar o arquivo da entrada | Integração | [desktop-files.test.ts:573](../../tests/desktop-files.test.ts#L573) |
| 8 | sem o PdfCraft, o próprio Moki destaca, comenta, responde, edita e exclui no PDF | Unidade | [pdf-local.test.ts:32](../../tests/pdf-local.test.ts#L32) |
| 9 | an area (a dragged rectangle) is drawn light with a border, so the text under it still reads | Unidade | [pdf-local.test.ts:82](../../tests/pdf-local.test.ts#L82) |
| 10 | a drawing is written as standard annotations with their appearance, where it was drawn, and the eraser takes one | Unidade | [pdf-local.test.ts:102](../../tests/pdf-local.test.ts#L102) |

### Notas

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | notas: a seção sempre aparece e as notas novas recebem nomes únicos | Integração | [desktop-files.test.ts:168](../../tests/desktop-files.test.ts#L168) |
| 2 | notas: uma é excluída pela tela inicial; nada fora de notes/ é excluído | Integração | [desktop-files.test.ts:202](../../tests/desktop-files.test.ts#L202) |
| 3 | notas: uma seleção de PDF vira uma nota com título de arquivo e página, com a sua origem | Integração | [desktop-files.test.ts:211](../../tests/desktop-files.test.ts#L211) |
| 4 | notas: exportadas como md, txt e pdf para o arquivo que o diálogo de salvar devolve; nada mais é exportado | Integração | [desktop-files.test.ts:242](../../tests/desktop-files.test.ts#L242) |
| 5 | janelas de nota: só notes/<arquivo>.md de um projeto listado ou o id de uma nota avulsa, uma janela por nota | Integração | [desktop-files.test.ts:838](../../tests/desktop-files.test.ts#L838) |
| 6 | note-assist: o pedido leva a nota e a tarefa e usa o idioma escolhido como padrão | Unidade | [note-assist.test.ts:6](../../tests/note-assist.test.ts#L6) |
| 7 | note-assist: nenhuma ferramenta escreve ou executa comandos; só a pesquisa busca na web | Unidade | [note-assist.test.ts:15](../../tests/note-assist.test.ts#L15) |
| 8 | note-assist: remove a cerca ao redor da resposta inteira e posiciona a resposta conforme o assistente | Unidade | [note-assist.test.ts:29](../../tests/note-assist.test.ts#L29) |
| 9 | note-assist: as diferenças mantêm palavras comuns e marcam remoções e inclusões | Unidade | [note-assist.test.ts:39](../../tests/note-assist.test.ts#L39) |
| 10 | note-assist: a execução lê a nota pela entrada padrão e responde em Markdown | Unidade | [note-assist.test.ts:51](../../tests/note-assist.test.ts#L51) |
| 11 | note-assist: a falha mostra as últimas linhas de erro; cancelar ou atingir o tempo limite encerra a execução | Unidade | [note-assist.test.ts:57](../../tests/note-assist.test.ts#L57) |
| 12 | the plan counts what stays behind | Integração | [note-move.test.ts:45](../../tests/note-move.test.ts#L45) |
| 13 | a failure leaves both projects as they were | Integração | [note-move.test.ts:53](../../tests/note-move.test.ts#L53) |
| 14 | the note moves under a free name with its title and tags, and the old project lets it go | Integração | [note-move.test.ts:62](../../tests/note-move.test.ts#L62) |
| 15 | um comando com barra substitui só a barra digitada | Unidade | [slash-apply.test.ts:8](../../tests/slash-apply.test.ts#L8) |

### Renderização

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | a comment stays on its lines, or follows its first line when the file moved it | Unidade | [code-comments.test.ts:8](../../tests/code-comments.test.ts#L8) |
| 2 | anchors and changes are checked before they are stored | Unidade | [code-comments.test.ts:17](../../tests/code-comments.test.ts#L17) |
| 3 | a note from selected lines holds the code, fenced in its language, and where it comes from | Unidade | [code-comments.test.ts:27](../../tests/code-comments.test.ts#L27) |
| 4 | destacar uma linha mantém todos os caracteres e marca as palavras | Unidade | [code-highlight.test.ts:5](../../tests/code-highlight.test.ts#L5) |
| 5 | bash colore o comando, um texto entre aspas, um comentário e um símbolo | Unidade | [code-highlight.test.ts:12](../../tests/code-highlight.test.ts#L12) |
| 6 | palavras-chave de SQL valem em maiúsculas ou minúsculas | Unidade | [code-highlight.test.ts:23](../../tests/code-highlight.test.ts#L23) |
| 7 | tags HTML e comentários CSS ganham cor e o texto continua inteiro | Unidade | [code-highlight.test.ts:29](../../tests/code-highlight.test.ts#L29) |
| 8 | uma string e um comentário Python são marcados e o texto continua juntando | Unidade | [code-highlight.test.ts:39](../../tests/code-highlight.test.ts#L39) |
| 9 | the short names written after a fence (js, ts, py, sh, yml) color as their language | Unidade | [code-highlight.test.ts:47](../../tests/code-highlight.test.ts#L47) |
| 10 | um debouncer roda uma vez, depois da última chamada de uma rajada | Unidade | [debounce.test.ts:5](../../tests/debounce.test.ts#L5) |
| 11 | o flush roda a chamada pendente na hora, uma única vez, e não faz nada quando não há pendência | Unidade | [debounce.test.ts:22](../../tests/debounce.test.ts#L22) |
| 12 | o cancel descarta a chamada pendente, e uma chamada posterior volta a funcionar | Unidade | [debounce.test.ts:38](../../tests/debounce.test.ts#L38) |
| 13 | o flushEdits descarrega todo editor registrado até ele se desregistrar | Unidade | [debounce.test.ts:54](../../tests/debounce.test.ts#L54) |
| 14 | markers: the set is written once in the language of the person and every request points the AI to it | Integração | [desktop-files.test.ts:620](../../tests/desktop-files.test.ts#L620) |
| 15 | source code opens read-only with its language; configuration formats stay editable text | Integração | [desktop-files.test.ts:633](../../tests/desktop-files.test.ts#L633) |
| 16 | code comments: on lines of a source file, kept apart from it; a marker is the prefix of the text | Integração | [desktop-files.test.ts:649](../../tests/desktop-files.test.ts#L649) |
| 17 | as tabelas de Markdown desenham células mescladas (<< e ^^) como uma célula só | Unidade | [desktop-files.test.ts:687](../../tests/desktop-files.test.ts#L687) |
| 18 | a renderização de Markdown escapa HTML e injeção de atributos | Unidade | [desktop-files.test.ts:693](../../tests/desktop-files.test.ts#L693) |
| 19 | markdown relative images are drawn from their files, inside the project only | Unidade | [desktop-files.test.ts:701](../../tests/desktop-files.test.ts#L701) |
| 20 | a extração de docx mantém títulos, listas e tabelas | Unidade | [desktop-files.test.ts:771](../../tests/desktop-files.test.ts#L771) |
| 21 | a extração de docx mantém formatação, listas numeradas, links, notas, comentários e imagens | Unidade | [desktop-files.test.ts:782](../../tests/desktop-files.test.ts#L782) |
| 22 | os formatos de número das planilhas mostram os valores como os programas de planilha mostram | Unidade | [desktop-files.test.ts:816](../../tests/desktop-files.test.ts#L816) |
| 23 | um diagrama guardado é um acerto, um desconhecido é uma falha | Unidade | [diagram-cache.test.ts:6](../../tests/diagram-cache.test.ts#L6) |
| 24 | idioma, tema e fonte geram chaves diferentes e nunca compartilham um desenho | Unidade | [diagram-cache.test.ts:14](../../tests/diagram-cache.test.ts#L14) |
| 25 | o limite de entradas descarta o diagrama usado há mais tempo | Unidade | [diagram-cache.test.ts:30](../../tests/diagram-cache.test.ts#L30) |
| 26 | o limite de bytes descarta diagramas antigos, e um que não cabe não é guardado | Unidade | [diagram-cache.test.ts:42](../../tests/diagram-cache.test.ts#L42) |
| 27 | um acerto é servido com o id da nova renderização | Unidade | [diagram-cache.test.ts:60](../../tests/diagram-cache.test.ts#L60) |
| 28 | montar os mesmos diagramas de novo não chama o renderizador | Unidade | [diagram-cache.test.ts:82](../../tests/diagram-cache.test.ts#L82) |
| 29 | outro tema, uma fonte editada e uma renderização que falhou são desenhados de novo | Unidade | [diagram-cache.test.ts:99](../../tests/diagram-cache.test.ts#L99) |
| 30 | um desenho ou diagrama fechado sai do texto e volta a se juntar a ele | Unidade | [diagram-source.test.ts:5](../../tests/diagram-source.test.ts#L5) |
| 31 | uma imagem embutida continua sendo imagem e volta ao mesmo markdown | Unidade | [diagram-source.test.ts:12](../../tests/diagram-source.test.ts#L12) |
| 32 | a altura do visualizador fica na linha de abertura do bloco e é preservada após uma edição | Unidade | [diagram-source.test.ts:19](../../tests/diagram-source.test.ts#L19) |
| 33 | um bloco de diagrama só é tomado a partir do início do texto | Unidade | [diagram-source.test.ts:32](../../tests/diagram-source.test.ts#L32) |
| 34 | um bloco inacabado e qualquer outro bloco de código ficam no texto | Unidade | [diagram-source.test.ts:42](../../tests/diagram-source.test.ts#L42) |
| 35 | a math fence folds out like the other diagrams and keeps its height | Unidade | [diagram-source.test.ts:50](../../tests/diagram-source.test.ts#L50) |
| 36 | substituir um desenho não mexe no outro diagrama | Unidade | [diagrams.test.ts:9](../../tests/diagrams.test.ts#L9) |
| 37 | um desenho é exibido enquanto o diagrama abaixo dele ainda carrega | Unidade | [diagrams.test.ts:22](../../tests/diagrams.test.ts#L22) |
| 38 | um diagrama que falha ao carregar não esconde o desenho | Unidade | [diagrams.test.ts:43](../../tests/diagrams.test.ts#L43) |
| 39 | um diagrama que não pode ser desenhado deixa o desenho | Unidade | [diagrams.test.ts:57](../../tests/diagrams.test.ts#L57) |
| 40 | um desenho que não pode ser exibido não impede o diagrama | Unidade | [diagrams.test.ts:71](../../tests/diagrams.test.ts#L71) |
| 41 | uma nota só com um desenho nunca carrega o Mermaid | Unidade | [diagrams.test.ts:85](../../tests/diagrams.test.ts#L85) |
| 42 | a imagem de um diagrama substitui só o bloco que foi desenhado | Unidade | [diagrams.test.ts:97](../../tests/diagrams.test.ts#L97) |
| 43 | Mermaid diagrams take the app theme colors, and keep the built-in theme when a color is not hex | Unidade | [diagrams.test.ts:104](../../tests/diagrams.test.ts#L104) |
| 44 | a math graph is drawn without waiting for Mermaid, and the PDF gets it as a vector picture | Unidade | [diagrams.test.ts:120](../../tests/diagrams.test.ts#L120) |
| 45 | math graphs take the width they have and a height in proportion, on screen and in the PDF | Unidade | [diagrams.test.ts:139](../../tests/diagrams.test.ts#L139) |
| 46 | doc-check: um documento limpo não tem problemas | Unidade | [doc-check.test.mjs:7](../../tests/doc-check.test.mjs#L7) |
| 47 | doc-check: o que o Moki mostra errado é um erro (callouts, HTML, links para títulos) | Unidade | [doc-check.test.mjs:17](../../tests/doc-check.test.mjs#L17) |
| 48 | doc-check: títulos que pulam um nível ou repetem o título do documento; o texto dentro de blocos de código é ignorado | Unidade | [doc-check.test.mjs:22](../../tests/doc-check.test.mjs#L22) |
| 49 | doc-check: tabelas precisam de separador e do mesmo número de células; tabelas largas geram aviso | Unidade | [doc-check.test.mjs:27](../../tests/doc-check.test.mjs#L27) |
| 50 | doc-check: blocos Mermaid informam o tipo, não têm HTML nem click e continuam pequenos | Unidade | [doc-check.test.mjs:35](../../tests/doc-check.test.mjs#L35) |
| 51 | doc-check: blocos Excalidraw trazem uma cena; um bloco não fechado é um erro | Unidade | [doc-check.test.mjs:43](../../tests/doc-check.test.mjs#L43) |
| 52 | doc-check: math blocks are read like Moki draws them; a bad object is a warning, unreadable JSON an error | Unidade | [doc-check.test.mjs:50](../../tests/doc-check.test.mjs#L50) |
| 53 | doc-check: fontes citadas precisam de uma linha na bibliografia; links e imagens locais precisam existir | Unidade | [doc-check.test.mjs:56](../../tests/doc-check.test.mjs#L56) |
| 54 | doc-check: kpi and steps blocks show something, and each kpi line is label \| value \| note \| tone | Unidade | [doc-check.test.mjs:65](../../tests/doc-check.test.mjs#L65) |
| 55 | a picture of a document is found by its path in the project, and never outside it | Unidade | [doc-images.test.ts:5](../../tests/doc-images.test.ts#L5) |
| 56 | doc-render: as renderizações vão sempre para a pasta temporária do projeto do documento, nunca ao lado dele | Unidade | [doc-render.test.mjs:10](../../tests/doc-render.test.mjs#L10) |
| 57 | doc-render: --clean remove só as renderizações daquele arquivo | Unidade | [doc-render.test.mjs:24](../../tests/doc-render.test.mjs#L24) |
| 58 | excalidraw: uma especificação vira uma cena que o Moki aceita (tipo excalidraw, lista de elementos) | Unidade | [excalidraw-spec.test.mjs:19](../../tests/excalidraw-spec.test.mjs#L19) |
| 59 | excalidraw: os rótulos ficam presos às formas e as setas às duas pontas | Unidade | [excalidraw-spec.test.mjs:28](../../tests/excalidraw-spec.test.mjs#L28) |
| 60 | excalidraw: os níveis seguem as ligações; um ciclo não entra em laço; a mesma especificação gera a mesma cena | Unidade | [excalidraw-spec.test.mjs:46](../../tests/excalidraw-spec.test.mjs#L46) |
| 61 | excalidraw: uma especificação inválida é recusada com os motivos | Unidade | [excalidraw-spec.test.mjs:56](../../tests/excalidraw-spec.test.mjs#L56) |
| 62 | excalidraw: o bloco é um bloco excalidraw com o JSON da cena | Unidade | [excalidraw-spec.test.mjs:67](../../tests/excalidraw-spec.test.mjs#L67) |
| 63 | os títulos do Markdown recebem âncoras estáveis e únicas a partir do texto visível | Unidade | [heading-anchors.test.ts:7](../../tests/heading-anchors.test.ts#L7) |
| 64 | os IDs dos títulos não dependem da renderização dos comentários e recomeçam em cada documento | Unidade | [heading-anchors.test.ts:12](../../tests/heading-anchors.test.ts#L12) |
| 65 | comentários HTML persistem sem alterar o código, acompanham a renomeação de pasta e recusam âncoras inválidas | Unidade | [html-comments.test.ts:11](../../tests/html-comments.test.ts#L11) |
| 66 | cores, respostas e edições de comentários em HTML sobrevivem a reabrir e mover, sem alterar o fonte nem comentários antigos | Unidade | [html-comments.test.ts:29](../../tests/html-comments.test.ts#L29) |
| 67 | um link relativo ao documento leva ao arquivo que ele nomeia | Unidade | [internal-links.test.ts:9](../../tests/internal-links.test.ts#L9) |
| 68 | um caminho do projeto funciona a partir de qualquer documento, com ou sem a raiz (a menção @ da nota) | Unidade | [internal-links.test.ts:15](../../tests/internal-links.test.ts#L15) |
| 69 | um caminho que passa pela pasta deste projeto, como as IAs escrevem, é cortado no projeto | Unidade | [internal-links.test.ts:21](../../tests/internal-links.test.ts#L21) |
| 70 | o que não é um lugar deste projeto não leva a lugar nenhum | Unidade | [internal-links.test.ts:27](../../tests/internal-links.test.ts#L27) |
| 71 | um link para outro projeto nunca é resolvido dentro deste | Unidade | [internal-links.test.ts:37](../../tests/internal-links.test.ts#L37) |
| 72 | um arquivo ausente ainda resolve (para dizer que não foi encontrado), relativo ao documento primeiro | Unidade | [internal-links.test.ts:42](../../tests/internal-links.test.ts#L42) |
| 73 | âncoras: um título, um comentário, uma página de PDF; # sozinho é o mesmo documento | Unidade | [internal-links.test.ts:46](../../tests/internal-links.test.ts#L46) |
| 74 | os slugs de títulos seguem o GitHub: acentos mantidos, pontuação removida, repetições numeradas | Unidade | [internal-links.test.ts:55](../../tests/internal-links.test.ts#L55) |
| 75 | hrefTo escreve um link relativo ao documento, que resolveInternal lê de volta | Unidade | [internal-links.test.ts:62](../../tests/internal-links.test.ts#L62) |
| 76 | findPaths acha palavras com forma de arquivo, não palavras comuns, sem o ponto final | Unidade | [internal-links.test.ts:82](../../tests/internal-links.test.ts#L82) |
| 77 | [CA01] two domains run on the same core, each valid | Unidade | [lab.test.ts:18](../../tests/lab.test.ts#L18) |
| 78 | FGA 10.2: the matrix of the spec, with paths | Unidade | [lab.test.ts:28](../../tests/lab.test.ts#L28) |
| 79 | [CA02] [CA12] a patch changes the result without rebuilding the lab | Unidade | [lab.test.ts:41](../../tests/lab.test.ts#L41) |
| 80 | [CA14] access stays through an alternative path | Unidade | [lab.test.ts:47](../../tests/lab.test.ts#L47) |
| 81 | [CA15] a block works only through the rule that defines it | Unidade | [lab.test.ts:58](../../tests/lab.test.ts#L58) |
| 82 | [CA07] hiding is not removing: the result comes only from the model | Unidade | [lab.test.ts:70](../../tests/lab.test.ts#L70) |
| 83 | [CA11] an invalid model is refused with a diagnosis | Unidade | [lab.test.ts:77](../../tests/lab.test.ts#L77) |
| 84 | [CA20] a failure is an error, never a denial | Unidade | [lab.test.ts:89](../../tests/lab.test.ts#L89) |
| 85 | a matrix by group: what the members of each group get | Unidade | [lab.test.ts:106](../../tests/lab.test.ts#L106) |
| 86 | a membership cycle ends and is not an error | Unidade | [lab.test.ts:119](../../tests/lab.test.ts#L119) |
| 87 | storage: versions, conflict, restore, symbolic links refused | Unidade | [lab.test.ts:129](../../tests/lab.test.ts#L129) |
| 88 | [CA19] a lab is read only from its own project | Unidade | [lab.test.ts:148](../../tests/lab.test.ts#L148) |
| 89 | um módulo sob demanda roda o import uma vez e guarda o módulo | Unidade | [lazy-module.test.ts:5](../../tests/lazy-module.test.ts#L5) |
| 90 | cargas simultâneas compartilham o mesmo import | Unidade | [lazy-module.test.ts:16](../../tests/lazy-module.test.ts#L16) |
| 91 | um import que falhou é esquecido, então a próxima carga tenta de novo | Unidade | [lazy-module.test.ts:26](../../tests/lazy-module.test.ts#L26) |
| 92 | warm inicia o import antes, não o roda de novo na carga e engole uma falha | Unidade | [lazy-module.test.ts:35](../../tests/lazy-module.test.ts#L35) |
| 93 | lazyHeavy importa na hora só quando a chave de carga sob demanda está desligada (eager) | Unidade | [lazy-module.test.ts:51](../../tests/lazy-module.test.ts#L51) |
| 94 | a comment carries its marker as the prefix of its text, matched by icon or name | Unidade | [markers.test.ts:11](../../tests/markers.test.ts#L11) |
| 95 | setting, changing and clearing a marker keeps the rest of the text | Unidade | [markers.test.ts:25](../../tests/markers.test.ts#L25) |
| 96 | the set: defaults until saved, cleaned on save, written once in the person's language | Unidade | [markers.test.ts:32](../../tests/markers.test.ts#L32) |
| 97 | the AI is told where the markers are and how they read, in plain ASCII | Unidade | [markers.test.ts:56](../../tests/markers.test.ts#L56) |
| 98 | um comentário marca o trecho dele e vai para o bloco no final; qualquer visualizador de Markdown esconde os dois | Unidade | [md-comments.test.ts:20](../../tests/md-comments.test.ts#L20) |
| 99 | respostas, edições e exclusões mantêm o texto do próprio arquivo | Unidade | [md-comments.test.ts:36](../../tests/md-comments.test.ts#L36) |
| 100 | as cores dos comentários persistem entre edições e respostas, e os comentários antigos ficam como estavam | Unidade | [md-comments.test.ts:53](../../tests/md-comments.test.ts#L53) |
| 101 | o editor formatado mantém um comentário quando o texto ao redor muda | Unidade | [md-comments.test.ts:64](../../tests/md-comments.test.ts#L64) |
| 102 | ler os comentários de um texto com uma sequência muito longa de linhas em branco leva tempo linear e dá o mesmo corpo de antes | Unidade | [md-comments.test.ts:80](../../tests/md-comments.test.ts#L80) |
| 103 | md-preserve: uma edição reescreve só o seu trecho; as quebras de linha do Windows e o espaçamento original ficam | Unidade | [md-preserve.test.ts:8](../../tests/md-preserve.test.ts#L8) |
| 104 | md-preserve: o arquivo é dividido no texto desenhado, na sua cauda (linhas em branco, bloco de comentários) e na sua quebra de linha | Unidade | [md-preserve.test.ts:16](../../tests/md-preserve.test.ts#L16) |
| 105 | md-preserve: mesmo com a escrita própria do editor, a edição reescreve só os blocos alterados | Unidade | [md-preserve.test.ts:25](../../tests/md-preserve.test.ts#L25) |
| 106 | md-preserve: mantém quebras de linha do Windows e o arquivo inteiro ao acrescentar no fim | Unidade | [md-preserve.test.ts:35](../../tests/md-preserve.test.ts#L35) |
| 107 | md-raw: o editor formatado grava ${name} exatamente como estava | Unidade | [md-raw.test.ts:30](../../tests/md-raw.test.ts#L30) |
| 108 | md-raw: br numa célula e a definição de referência mantêm todas as palavras e o texto original | Unidade | [md-raw.test.ts:35](../../tests/md-raw.test.ts#L35) |
| 109 | md-raw: protege o bloco que perderia palavras e o devolve sem mudanças | Unidade | [md-raw.test.ts:42](../../tests/md-raw.test.ts#L42) |
| 110 | md-raw: editar um parágrafo de um arquivo da IA reescreve só esse parágrafo | Unidade | [md-raw.test.ts:52](../../tests/md-raw.test.ts#L52) |
| 111 | a prévia Word mantém fontes, tamanhos, cores e alinhamento; a edição de texto preserva estilos e partes restantes | Unidade | [office-editor.test.ts:27](../../tests/office-editor.test.ts#L27) |
| 112 | a edição Word preserva texto ao apagar entre trechos, inserir no limite e preencher parágrafos vazios | Unidade | [office-editor.test.ts:40](../../tests/office-editor.test.ts#L40) |
| 113 | comentários Word são partes nativas com âncora e podem ser removidos sem mudar o texto | Unidade | [office-editor.test.ts:48](../../tests/office-editor.test.ts#L48) |
| 114 | comentários de seleção no Word mantêm intervalos nativos exatos entre trechos formatados, comentários sobrepostos e edições posteriores | Unidade | [office-editor.test.ts:60](../../tests/office-editor.test.ts#L60) |
| 115 | comentários de seleção no Word preservam quebras de linha, tabulações, entidades XML e conteúdo que não é texto, e recusam intervalos inválidos | Unidade | [office-editor.test.ts:79](../../tests/office-editor.test.ts#L79) |
| 116 | um parágrafo pode receber marca e um parágrafo novo pode ser acrescentado depois dele | Unidade | [office-editor.test.ts:93](../../tests/office-editor.test.ts#L93) |
| 117 | comentários de Word e planilha guardam cor e respostas junto do texto nativo | Unidade | [office-editor.test.ts:104](../../tests/office-editor.test.ts#L104) |
| 118 | a edição não desfaz campos ou controle de alterações do Word e nunca expande entidades XML | Unidade | [office-editor.test.ts:125](../../tests/office-editor.test.ts#L125) |
| 119 | a prévia de planilha lê fontes e preenchimentos; editar um valor mantém estilos, células e abas restantes | Unidade | [office-editor.test.ts:132](../../tests/office-editor.test.ts#L132) |
| 120 | notas de planilha são comentários nativos e VML, uma por célula e sem arquivo auxiliar | Unidade | [office-editor.test.ts:142](../../tests/office-editor.test.ts#L142) |
| 121 | editar planilhas acrescenta células e fórmulas e pede recálculo sem mudar a parte de estilos | Unidade | [office-editor.test.ts:155](../../tests/office-editor.test.ts#L155) |
| 122 | o serviço Office recusa gravações desatualizadas e caminhos fora do projeto ativo | Integração | [office-editor.test.ts:164](../../tests/office-editor.test.ts#L164) |
| 123 | arquivos Office protegidos ou assinados não podem ser alterados | Unidade | [office-editor.test.ts:183](../../tests/office-editor.test.ts#L183) |
| 124 | abrir um documento antigo converte uma vez e a abertura seguinte usa essa cópia | Unidade | [office-editor.test.ts:198](../../tests/office-editor.test.ts#L198) |
| 125 | a conversão de formatos antigos preserva o original e não sobrescreve destinos existentes | Integração | [office-editor.test.ts:220](../../tests/office-editor.test.ts#L220) |
| 126 | Word e Excel abrem arquivos editados com comentários nativos e convertem cópias reais dos formatos antigos | Integração | [office-native.test.ts:17](../../tests/office-native.test.ts#L17) |
| 127 | parse worker: o worker lê um arquivo Word e uma planilha exatamente como a leitura direta faz | Unidade | [parse-worker.test.ts:39](../../tests/parse-worker.test.ts#L39) |
| 128 | parse worker: um arquivo corrompido é erro do arquivo, lançado como está e não lido duas vezes | Unidade | [parse-worker.test.ts:52](../../tests/parse-worker.test.ts#L52) |
| 129 | parse worker: um worker que não inicia, cai, responde lixo ou nunca responde volta para a leitura direta | Unidade | [parse-worker.test.ts:62](../../tests/parse-worker.test.ts#L62) |
| 130 | parse worker: sem resposta a tempo, o worker é encerrado e a leitura é direta; depois de falhas repetidas o worker não é mais tentado | Unidade | [parse-worker.test.ts:87](../../tests/parse-worker.test.ts#L87) |
| 131 | parse worker: um worker ocioso é encerrado e o próximo arquivo inicia um novo | Unidade | [parse-worker.test.ts:98](../../tests/parse-worker.test.ts#L98) |
| 132 | parse worker: os arquivos esperam a vez e cada um recebe a sua resposta | Unidade | [parse-worker.test.ts:110](../../tests/parse-worker.test.ts#L110) |
| 133 | parse worker: um arquivo grande não bloqueia o event loop (a leitura direta bloqueia) | Unidade | [parse-worker.test.ts:121](../../tests/parse-worker.test.ts#L121) |
| 134 | rezip keeps unchanged entries byte for byte and applies additions, replacements and removals | Unidade | [slide-notes.test.ts:19](../../tests/slide-notes.test.ts#L19) |
| 135 | notes are read slide by slide and an edit changes only that notes slide | Unidade | [slide-notes.test.ts:30](../../tests/slide-notes.test.ts#L30) |
| 136 | a slide without notes gets a notes slide, and a deck without a notes master gets one with a copy of its theme | Unidade | [slide-notes.test.ts:41](../../tests/slide-notes.test.ts#L41) |
| 137 | notes with bold or bullets are flagged, since plain text editing does not keep them | Unidade | [slide-notes.test.ts:59](../../tests/slide-notes.test.ts#L59) |
| 138 | comments use PowerPoint's format, keep area, color and replies in moki/comments.json, and are removed cleanly | Unidade | [slide-notes.test.ts:66](../../tests/slide-notes.test.ts#L66) |
| 139 | a comment made in PowerPoint without an area shows at its point; newer threaded comments are shown read-only | Unidade | [slide-notes.test.ts:92](../../tests/slide-notes.test.ts#L92) |
| 140 | signed presentations and invalid changes are refused | Unidade | [slide-notes.test.ts:114](../../tests/slide-notes.test.ts#L114) |
| 141 | the slide notes service refuses stale writes, other file types and paths outside the project | Unidade | [slide-notes.test.ts:125](../../tests/slide-notes.test.ts#L125) |
| 142 | fills become CSS backgrounds and never reach a remote or script URL | Unidade | [slides.test.ts:5](../../tests/slides.test.ts#L5) |
| 143 | borders, transforms, alignment, crops and stacking order | Unidade | [slides.test.ts:20](../../tests/slides.test.ts#L20) |
| 144 | styles keep text formatting only | Unidade | [slides.test.ts:34](../../tests/slides.test.ts#L34) |
| 145 | a hanging indent without a bullet of its own gets the bullet the master gives | Unidade | [slides.test.ts:43](../../tests/slides.test.ts#L43) |
| 146 | speaker notes become plain lines | Unidade | [slides.test.ts:50](../../tests/slides.test.ts#L50) |

### Busca

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | busca: projetos por nome, arquivos por nome e texto, filtros por tag | Integração | [desktop-projects.test.ts:595](../../tests/desktop-projects.test.ts#L595) |
| 2 | busca expandida: os prefixos distinguem projetos, nomes de arquivo e conteúdos | Integração | [desktop-projects.test.ts:625](../../tests/desktop-projects.test.ts#L625) |
| 3 | o texto extraído só é reaproveitado para a mesma versão do arquivo | Unidade | [search-cache.test.ts:6](../../tests/search-cache.test.ts#L6) |
| 4 | o texto usado há mais tempo sai primeiro quando o limite é passado | Unidade | [search-cache.test.ts:13](../../tests/search-cache.test.ts#L13) |
| 5 | busca expandida: acha por nome e conteúdo, lê um PDF e não segue links simbólicos | Integração | [search.test.ts:12](../../tests/search.test.ts#L12) |
| 6 | busca: o limite de tamanho de arquivo é respeitado (no limite e acima dele) | Integração | [search.test.ts:43](../../tests/search.test.ts#L43) |
| 7 | busca: o event loop não fica preso enquanto muitos arquivos são lidos | Integração | [search.test.ts:65](../../tests/search.test.ts#L65) |
| 8 | busca: o cedente só dá a vez ao event loop depois da sua fatia de trabalho | Integração | [search.test.ts:88](../../tests/search.test.ts#L88) |

### Workspaces

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | workspaces: cada um tem os próprios projetos; os pedidos citam um workspace fora do padrão | Integração | [desktop-projects.test.ts:548](../../tests/desktop-projects.test.ts#L548) |
| 2 | uma aba aberta só é lida de novo quando o tamanho ou a data de modificação do arquivo mudou | Unidade | [tab-refresh.test.ts:6](../../tests/tab-refresh.test.ts#L6) |
| 3 | uma aba sem carimbo conhecido, ou um arquivo ausente da árvore, é lida de novo (o lado seguro) | Unidade | [tab-refresh.test.ts:13](../../tests/tab-refresh.test.ts#L13) |
| 4 | uma aba de imagem ou PDF toma o carimbo do conteúdo, qualquer outra aba do carimbo da árvore que guardou | Unidade | [tab-refresh.test.ts:20](../../tests/tab-refresh.test.ts#L20) |
| 5 | uma aba de PDF não guarda bytes: o carimbo é o tamanho e a data do stat tirado antes de a URL ser liberada | Unidade | [tab-refresh.test.ts:30](../../tests/tab-refresh.test.ts#L30) |
| 6 | o throttle chama na hora e depois reduz uma rajada a uma chamada no fim da janela | Unidade | [tab-refresh.test.ts:39](../../tests/tab-refresh.test.ts#L39) |
| 7 | linked folder per computer: each one uses its own path, an old project keeps working, the other is named | Unidade | [workspace-sync.test.ts:17](../../tests/workspace-sync.test.ts#L17) |
| 8 | open mark: another computer seen recently is reported, a stale or own mark is not, closing removes only its own | Unidade | [workspace-sync.test.ts:61](../../tests/workspace-sync.test.ts#L61) |
| 9 | conflict copies: only next to their original, outside inbox and tool folders | Unidade | [workspace-sync.test.ts:81](../../tests/workspace-sync.test.ts#L81) |
| 10 | Google Drive folder: mirrored in the user folder in any language, streamed on a drive letter, or none | Unidade | [workspace-sync.test.ts:102](../../tests/workspace-sync.test.ts#L102) |
| 11 | linked folders on several computers: an extra one linked elsewhere shows where, and is chosen here keeping the other path | Unidade | [workspace-sync.test.ts:117](../../tests/workspace-sync.test.ts#L117) |

### Abas e visões

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | chat tabs keep independent placements through splitting, persistence and closing; legacy preferences remain readable | Unidade | [tab-groups.test.ts:11](../../tests/tab-groups.test.ts#L11) |
| 2 | cada terminal abre o próprio grupo, com cor própria; um arquivo aberto à mão entra no grupo da visão em foco | Unidade | [tab-groups.test.ts:25](../../tests/tab-groups.test.ts#L25) |
| 3 | uma entrega abre no grupo do terminal dela sem tomar a tela, marcada como nova até ser vista | Unidade | [tab-groups.test.ts:38](../../tests/tab-groups.test.ts#L38) |
| 4 | divisão: o mesmo grupo em duas visões (terminal \| arquivo), ou outro grupo em cada uma | Unidade | [tab-groups.test.ts:50](../../tests/tab-groups.test.ts#L50) |
| 5 | arrastar um terminal para uma visão de outro grupo leva o grupo dele junto; um arquivo entra no grupo da visão | Unidade | [tab-groups.test.ts:74](../../tests/tab-groups.test.ts#L74) |
| 6 | grupos: renomear, colorir, mover um arquivo à mão, novo grupo; fechar abas e descartar um grupo vazio | Unidade | [tab-groups.test.ts:87](../../tests/tab-groups.test.ts#L87) |
| 7 | fechar a aba ativa mostra a vizinha; um arquivo renomeado mantém o lugar | Unidade | [tab-groups.test.ts:106](../../tests/tab-groups.test.ts#L106) |
| 8 | um quadro salvo volta conferido e perde o que não existe mais | Unidade | [tab-groups.test.ts:118](../../tests/tab-groups.test.ts#L118) |
| 9 | o estado da visão preserva a ordem das abas, o arquivo ativo e a rolagem sem cruzar os limites de workspace e projeto | Unidade | [workspace-view-state.test.ts:42](../../tests/workspace-view-state.test.ts#L42) |
| 10 | armazenamento malformado ou mais novo e localStorage indisponível voltam com segurança a abas vazias | Unidade | [workspace-view-state.test.ts:52](../../tests/workspace-view-state.test.ts#L52) |
| 11 | caminhos inválidos e abas duplicadas são descartados, a rolagem é limitada e uma aba ativa ausente tem alternativa | Unidade | [workspace-view-state.test.ts:63](../../tests/workspace-view-state.test.ts#L63) |
| 12 | só os metadados da visão são gravados: nenhum conteúdo, rascunho ou campo antigo é guardado | Unidade | [workspace-view-state.test.ts:82](../../tests/workspace-view-state.test.ts#L82) |

### Tema

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | as configurações de tema mantêm a paleta do Moki e os modos da CLI e dos documentos independentes | Unidade | [theme.test.ts:54](../../tests/theme.test.ts#L54) |
| 2 | a preferência de tema antiga do Moki é migrada e as outras configurações usam padrões seguros | Unidade | [theme.test.ts:62](../../tests/theme.test.ts#L62) |
| 3 | as janelas já abertas acompanham a mudança de tema feita em outra janela, inclusive o reset | Unidade | [theme.test.ts:68](../../tests/theme.test.ts#L68) |
| 4 | appearance like Obsidian: an accent colour of your own, fonts, text size, zoom, theme and snippets, all checked | Unidade | [theme.test.ts:79](../../tests/theme.test.ts#L79) |

### Diálogos

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | as confirmações esperam uma decisão explícita e o cancelamento não executa a ação | Unidade | [dialogs.test.ts:11](../../tests/dialogs.test.ts#L11) |
| 2 | aceitar uma confirmação a resolve uma vez, sem aceitar o próximo pedido da fila | Unidade | [dialogs.test.ts:27](../../tests/dialogs.test.ts#L27) |
| 3 | um aviso entra na fila como uma confirmação, e a mensagem continua como texto simples | Unidade | [dialogs.test.ts:44](../../tests/dialogs.test.ts#L44) |
| 4 | quem acompanha vê as mudanças da fila e deixa de receber depois de cancelar a assinatura | Unidade | [dialogs.test.ts:55](../../tests/dialogs.test.ts#L55) |

### Tags

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | as tags compartilham contexto entre projetos; a abertura lista esse contexto e aplica as exclusões | Integração | [desktop-projects.test.ts:203](../../tests/desktop-projects.test.ts#L203) |
| 2 | uma regra só: sem tag = todos os projetos; a tag do próprio projeto; uma tag compartilhada | Unidade | [tags.test.ts:39](../../tests/tags.test.ts#L39) |
| 3 | agentes: as listas antigas por projeto viram tags, e cada projeto mantém exatamente o que tinha | Unidade | [tags.test.ts:46](../../tests/tags.test.ts#L46) |
| 4 | templates: os estilos antigos viram uma lista; cada projeto usa o padrão dele, senão o que não tem tag | Unidade | [tags.test.ts:67](../../tests/tags.test.ts#L67) |
| 5 | um arquivo-base fica ao lado do seu template, nunca vira o visual, é trocado no lugar e apagado junto | Unidade | [tags.test.ts:97](../../tests/tags.test.ts#L97) |
| 6 | visto de um projeto: como um item chega até ele, e ligar ou desligar ali pela tag do próprio projeto | Unidade | [tags.test.ts:123](../../tests/tags.test.ts#L123) |
| 7 | merged agents: what was saved as requirements-analyst or round-reviewer follows irene | Unidade | [tags.test.ts:144](../../tests/tags.test.ts#L144) |

### Abrir as ferramentas de IA

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | nenhum switch padrão está ligado nesta versão, e nenhum pode desligar a GPU | Unidade | [chromium-switches.test.ts:8](../../tests/chromium-switches.test.ts#L8) |
| 2 | sem QA_ELECTRON_ARGS nada é aplicado, então a GPU fica ligada | Unidade | [chromium-switches.test.ts:14](../../tests/chromium-switches.test.ts#L14) |
| 3 | o main.ts nunca desliga a GPU por conta própria | Unidade | [chromium-switches.test.ts:19](../../tests/chromium-switches.test.ts#L19) |
| 4 | com os padrões entregues (vazios) nada é aplicado sem o usuário pedir, exatamente como só com QA_ELECTRON_ARGS | Unidade | [chromium-switches.test.ts:24](../../tests/chromium-switches.test.ts#L24) |
| 5 | os padrões são aplicados, e o usuário soma switches com outros nomes | Unidade | [chromium-switches.test.ts:38](../../tests/chromium-switches.test.ts#L38) |
| 6 | o valor do usuário sobrescreve o padrão de mesmo nome, uma entrada por nome | Unidade | [chromium-switches.test.ts:44](../../tests/chromium-switches.test.ts#L44) |
| 7 | QA_NO_DEFAULT_SWITCHES=1, ou um QA_ELECTRON_ARGS que existe mas está em branco, desliga os padrões | Unidade | [chromium-switches.test.ts:49](../../tests/chromium-switches.test.ts#L49) |
| 8 | um padrão não permitido é rejeitado e reportado, nunca aplicado | Unidade | [chromium-switches.test.ts:63](../../tests/chromium-switches.test.ts#L63) |
| 9 | --in-process-gpu é permitido; --disable-gpu-compositing e --no-sandbox não são | Unidade | [chromium-switches.test.ts:71](../../tests/chromium-switches.test.ts#L71) |
| 10 | a linha de QA_PERF lista o que foi aplicado e se os padrões estavam ligados | Unidade | [chromium-switches.test.ts:77](../../tests/chromium-switches.test.ts#L77) |
| 11 | a abertura confere cada escolha contra listas fixas | Integração | [desktop-launch.test.ts:24](../../tests/desktop-launch.test.ts#L24) |
| 12 | chamar dentro de um terminal usa o pedido de abertura validado, sem abrir outra ferramenta | Integração | [desktop-launch.test.ts:36](../../tests/desktop-launch.test.ts#L36) |
| 13 | a abertura monta o pedido; arquivos Word são extraídos | Integração | [desktop-launch.test.ts:65](../../tests/desktop-launch.test.ts#L65) |
| 14 | plugins por projeto: o caveman é salvo no project.json e só chega às aberturas daquele projeto | Integração | [desktop-launch.test.ts:78](../../tests/desktop-launch.test.ts#L78) |
| 15 | workspace scratch files: a project's --mcp-config files go with its last terminal, everything goes otherwise | Integração | [desktop-launch.test.ts:91](../../tests/desktop-launch.test.ts#L91) |
| 16 | pedidos com caracteres não ASCII chegam às ferramentas no Windows por um arquivo de pedido em UTF-8 | Integração | [desktop-launch.test.ts:102](../../tests/desktop-launch.test.ts#L102) |
| 17 | os plugins do app só carregam nas sessões do app: no Claude por pasta, no Codex como uma linha de instrução | Integração | [desktop-launch.test.ts:113](../../tests/desktop-launch.test.ts#L113) |
| 18 | plugins do app: o codegraph só carrega com o comando e não duas vezes quando a ferramenta de IA já tem o servidor | Integração | [desktop-launch.test.ts:144](../../tests/desktop-launch.test.ts#L144) |
| 19 | plugins por projeto: o codegraph exige uma pasta vinculada, a indexa uma vez e só chega às aberturas daquele projeto | Integração | [desktop-launch.test.ts:222](../../tests/desktop-launch.test.ts#L222) |
| 20 | plugins por projeto: o codegraph sem o comando é salvo, a abertura diz como instalar e a indexação começa quando ele existir | Integração | [desktop-launch.test.ts:245](../../tests/desktop-launch.test.ts#L245) |
| 21 | plugins por projeto: o codegraphPrepare (o terminal de IA do app) indexa uma vez, devolve o aviso de instalação quando falta o comando e fica em silêncio com o plugin desligado | Integração | [desktop-launch.test.ts:272](../../tests/desktop-launch.test.ts#L272) |
| 22 | o lançador mantém o texto do usuário fora de qualquer linha de comando de shell | Unidade | [desktop-launch.test.ts:293](../../tests/desktop-launch.test.ts#L293) |
| 23 | planos de instalação: comandos fixos do fabricante por sistema para toda IA de terminal; editores são baixados, não instalados | Integração | [desktop-launch.test.ts:301](../../tests/desktop-launch.test.ts#L301) |
| 24 | install plans: Node.js comes from winget or Homebrew only; the tools installed through npm declare it | Integração | [desktop-launch.test.ts:318](../../tests/desktop-launch.test.ts#L318) |
| 25 | uma ferramenta instalável ausente abre o run-tool na aba; o pedido leva a ferramenta e um argumento de prompt *(pulado no Windows)* | Integração | [desktop-launch.test.ts:336](../../tests/desktop-launch.test.ts#L336) |
| 26 | run-tool: uma ferramenta ausente mostra as instruções e pergunta; qualquer resposta diferente de y não instala nada *(pulado no Windows)* | Integração | [desktop-launch.test.ts:362](../../tests/desktop-launch.test.ts#L362) |
| 27 | run-tool: a missing npm tool offers Node.js first, and says so when it cannot install it *(pulado no Windows)* | Integração | [desktop-launch.test.ts:378](../../tests/desktop-launch.test.ts#L378) |
| 28 | as abas de terminal só iniciam a ferramenta escolhida, na raiz do framework, com o pedido como um único argumento | Integração | [desktop-launch.test.ts:395](../../tests/desktop-launch.test.ts#L395) |
| 29 | an activity effort level goes to the AI as its own flag; an AI without one starts with its default | Integração | [desktop-launch.test.ts:608](../../tests/desktop-launch.test.ts#L608) |
| 30 | files mentioned with @ go as context: the project files and the linked folder code, checked like the panel ▶ | Integração | [desktop-launch.test.ts:627](../../tests/desktop-launch.test.ts#L627) |
| 31 | QA_ELECTRON_ARGS: não definido, vazio ou em branco não aplica nada | Unidade | [electron-args.test.ts:5](../../tests/electron-args.test.ts#L5) |
| 32 | QA_ELECTRON_ARGS: as opções permitidas voltam sem os hífens iniciais, ignorando espaços extras | Unidade | [electron-args.test.ts:9](../../tests/electron-args.test.ts#L9) |
| 33 | QA_ELECTRON_ARGS: opções com valor o mantêm, inclusive um valor que tem o próprio = (--js-flags) | Unidade | [electron-args.test.ts:15](../../tests/electron-args.test.ts#L15) |
| 34 | QA_ELECTRON_ARGS: --in-process-gpu é permitido sem valor, e não com valor | Unidade | [electron-args.test.ts:25](../../tests/electron-args.test.ts#L25) |
| 35 | QA_ELECTRON_ARGS: uma opção insegura injetada é descartada e reportada, e a permitida continua | Unidade | [electron-args.test.ts:30](../../tests/electron-args.test.ts#L30) |
| 36 | QA_ELECTRON_ARGS: um item sem -- é rejeitado | Unidade | [electron-args.test.ts:38](../../tests/electron-args.test.ts#L38) |
| 37 | QA_ELECTRON_ARGS: opção sem valor ou com valor fora do esperado, valor vazio e valor inseguro são rejeitados | Unidade | [electron-args.test.ts:42](../../tests/electron-args.test.ts#L42) |
| 38 | QA_ELECTRON_ARGS: um item acima do limite de tamanho e itens além do limite de quantidade são rejeitados | Unidade | [electron-args.test.ts:47](../../tests/electron-args.test.ts#L47) |
| 39 | terminal-drop: os caminhos são digitados como arquivos soltos no terminal, com aspas quando necessário e espaço no fim | Unidade | [terminal-drop.test.ts:5](../../tests/terminal-drop.test.ts#L5) |
| 40 | terminal-drop: o Codex recebe o caminho da imagem como colagem; o Claude continua recebendo digitado | Unidade | [terminal-drop.test.ts:13](../../tests/terminal-drop.test.ts#L13) |
| 41 | terminal-drop: só uma colagem com imagens e sem texto é tratada como imagens | Unidade | [terminal-drop.test.ts:23](../../tests/terminal-drop.test.ts#L23) |
| 42 | os links do terminal atravessam linhas quebradas depois de um glifo largo e ficam na linha pedida | Unidade | [terminal-links.test.ts:7](../../tests/terminal-links.test.ts#L7) |
| 43 | os caminhos de projeto impressos incluem destinos Windows, Unix e Markdown codificados, não URLs | Unidade | [terminal-links.test.ts:25](../../tests/terminal-links.test.ts#L25) |
| 44 | os links copiados escapam rótulos e caminhos, mantendo a identidade do comentário a partir de qualquer documento | Unidade | [terminal-links.test.ts:32](../../tests/terminal-links.test.ts#L32) |
| 45 | a cauda da saída do terminal guarda só os últimos caracteres, entre blocos | Unidade | [terminals.test.ts:6](../../tests/terminals.test.ts#L6) |
| 46 | chamar dentro de um terminal de IA preserva o rascunho e nunca envia Enter nem controles do terminal | Unidade | [terminals.test.ts:28](../../tests/terminals.test.ts#L28) |
| 47 | chamar recusa outros projetos, shells, editores, terminais fechados e texto inválido | Unidade | [terminals.test.ts:45](../../tests/terminals.test.ts#L45) |
| 48 | a cauda da saída do terminal mantém a ordem em muitos blocos pequenos e grandes | Unidade | [terminals.test.ts:65](../../tests/terminals.test.ts#L65) |
| 49 | o agrupador da saída do terminal junta blocos num só envio, em ordem | Unidade | [terminals.test.ts:73](../../tests/terminals.test.ts#L73) |
| 50 | no agrupador da saída do terminal, o flush envia na hora e o cancel descarta o que espera | Unidade | [terminals.test.ts:85](../../tests/terminals.test.ts#L85) |
| 51 | o controle de fluxo do terminal pausa acima do limite alto e retoma abaixo do limite baixo | Unidade | [terminals.test.ts:105](../../tests/terminals.test.ts#L105) |
| 52 | o controle de fluxo do terminal nunca conta abaixo de zero e ignora confirmações não confiáveis | Unidade | [terminals.test.ts:122](../../tests/terminals.test.ts#L122) |
| 53 | o controle de fluxo do terminal retoma no reset, no release e no dispose, e depois fica livre | Unidade | [terminals.test.ts:135](../../tests/terminals.test.ts#L135) |
| 54 | o controle de fluxo do terminal retoma uma janela que não confirma nada, e volta a contar depois que ela confirma | Unidade | [terminals.test.ts:151](../../tests/terminals.test.ts#L151) |
| 55 | o controle de fluxo do terminal mantém pausada uma janela lenta mas que confirma, sem o tempo limite de travamento | Unidade | [terminals.test.ts:165](../../tests/terminals.test.ts#L165) |
| 56 | o controle de fluxo do terminal sobrevive a um processo que não consegue pausar nem retomar | Unidade | [terminals.test.ts:173](../../tests/terminals.test.ts#L173) |
| 57 | cada terminal recebe o próprio id como QA_TERMINAL, além do ambiente com que foi preparado | Unidade | [terminals.test.ts:183](../../tests/terminals.test.ts#L183) |

### Encontrar as ferramentas de IA

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | minhas IAs: caminho e versão das ferramentas instaladas, nada é executado para as que faltam | Integração | [desktop-launch.test.ts:476](../../tests/desktop-launch.test.ts#L476) |
| 2 | minhas IAs: a extensão do Moki da versão do app é baixada, conferida, instalada e o editor abre | Integração | [desktop-launch.test.ts:489](../../tests/desktop-launch.test.ts#L489) |
| 3 | o atalho da IDE instala uma vez e reutiliza a extensão compatível nas próximas aberturas | Integração | [desktop-launch.test.ts:506](../../tests/desktop-launch.test.ts#L506) |
| 4 | IDE shortcut: an install the editor does not keep is reported, and the editor is not opened as if ready | Integração | [desktop-launch.test.ts:517](../../tests/desktop-launch.test.ts#L517) |
| 5 | minhas IAs: só editores instalados que aceitam a extensão, e só um vsix que o GitHub garante | Integração | [desktop-launch.test.ts:524](../../tests/desktop-launch.test.ts#L524) |
| 6 | minhas IAs: num checkout, o vsix gerado em release/ é instalado sem download | Integração | [desktop-launch.test.ts:537](../../tests/desktop-launch.test.ts#L537) |
| 7 | minhas IAs: as ferramentas são achadas pelo PATH, mantidas enquanto ele é o mesmo, e o aiTools procura de novo | Integração | [desktop-launch.test.ts:551](../../tests/desktop-launch.test.ts#L551) |
| 8 | my AIs: the + menu asks for a fresh look, and integrations() without it keeps the cache | Integração | [desktop-launch.test.ts:575](../../tests/desktop-launch.test.ts#L575) |
| 9 | my AIs: Copy diagnostic lists where each command was looked for, and copies it | Integração | [desktop-launch.test.ts:595](../../tests/desktop-launch.test.ts#L595) |
| 10 | PATH: o PATH mais recente e as pastas de ferramentas de sempre se juntam ao atual, sem repetições | Unidade | [tool-path.test.ts:17](../../tests/tool-path.test.ts#L17) |
| 11 | PATH: as pastas globais do npm e dos instaladores estão entre as de sempre | Unidade | [tool-path.test.ts:26](../../tests/tool-path.test.ts#L26) |
| 12 | which: o primeiro executável no PATH, resolvido em JS (síncrono e assíncrono concordam) | Unidade | [tool-path.test.ts:34](../../tests/tool-path.test.ts#L34) |
| 13 | which: o Windows acrescenta o PATHEXT a menos que o nome já tenha um (simulado numa pasta POSIX) | Unidade | [tool-path.test.ts:52](../../tests/tool-path.test.ts#L52) |
| 14 | detectTools: o síncrono e o assíncrono acham as mesmas ferramentas de IA pelo PATH, sem iniciar um processo | Unidade | [tool-path.test.ts:66](../../tests/tool-path.test.ts#L66) |
| 15 | PATH: o shell é lido de forma assíncrona e do mesmo jeito que a leitura bloqueante, marcadores e ruído incluídos | Unidade | [tool-path.test.ts:82](../../tests/tool-path.test.ts#L82) |
| 16 | PATH: every value of a registry key is read, by upper-case name | Unidade | [tool-path.test.ts:122](../../tests/tool-path.test.ts#L122) |
| 17 | PATH: the registry PATH resolves the variables it names, from the process or from the registry | Unidade | [tool-path.test.ts:132](../../tests/tool-path.test.ts#L132) |
| 18 | PATH: npm's moved global folder comes from NPM_CONFIG_PREFIX or ~/.npmrc | Unidade | [tool-path.test.ts:143](../../tests/tool-path.test.ts#L143) |
| 19 | PATH: pnpm, fnm, mise and the moved npm folder are among the usual ones | Unidade | [tool-path.test.ts:154](../../tests/tool-path.test.ts#L154) |
| 20 | PATH: the diagnostic lists the folders in order, the missing ones and each command | Unidade | [tool-path.test.ts:163](../../tests/tool-path.test.ts#L163) |

### Atividades

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | as ações do app e as atividades que vêm com o Moki: uma lista só, com os mesmos ids de antes | Unidade | [activities.test.ts:37](../../tests/activities.test.ts#L37) |
| 2 | o texto do pedido: linhas com {files} só com arquivos, linhas com {no-files} só sem, {project}; um texto vazio pede o alvo dela | Unidade | [activities.test.ts:46](../../tests/activities.test.ts#L46) |
| 3 | um arquivo é conferido: o que ele usa, a regra de arquivos, o id e o nome | Unidade | [activities.test.ts:56](../../tests/activities.test.ts#L56) |
| 4 | as suas atividades: salvas na biblioteca, chegam aos projetos por tags, nunca usam um id do Moki; favoritas | Unidade | [activities.test.ts:70](../../tests/activities.test.ts#L70) |
| 5 | serviço: Configurações lista, cria, duplica e exclui; um alvo que não existe é recusado | Integração | [activities.test.ts:86](../../tests/activities.test.ts#L86) |
| 6 | abrir: o texto da sua atividade, a atividade de um agente age como ele, a atividade de uma operação abre o formulário dela | Integração | [activities.test.ts:108](../../tests/activities.test.ts#L108) |
| 7 | abrir: "talk" é uma conversa com um agente, nunca listada onde se escolhe uma atividade | Integração | [activities.test.ts:126](../../tests/activities.test.ts#L126) |
| 8 | "Just call": the AI with the project context, no activity, nothing tracked or recorded, never in the activity list | Unidade | [activities.test.ts:142](../../tests/activities.test.ts#L142) |
| 9 | "open" stays a request (IDE agent cards, qa --activity open) but is never offered as an activity | Unidade | [activities.test.ts:154](../../tests/activities.test.ts#L154) |
| 10 | abrir: "skill" nomeia uma skill utilizável e fica fora da lista de atividades | Integração | [activities.test.ts:162](../../tests/activities.test.ts#L162) |
| 11 | atividades só de texto exigem um pedido, vão e voltam sem "uses" e mantêm os arquivos e as substituições do projeto | Unidade | [activities.test.ts:172](../../tests/activities.test.ts#L172) |
| 12 | várias skills vão e voltam em "uses", todas chegam ao pedido mesmo com texto próprio, e combinações inválidas são recusadas | Unidade | [activities.test.ts:194](../../tests/activities.test.ts#L194) |
| 13 | o serviço valida cada skill escolhida, mantém todas ao copiar e editar, e monta o mesmo pedido para a CLI | Unidade | [activities.test.ts:206](../../tests/activities.test.ts#L206) |
| 14 | uma segunda skill ainda planejada torna a atividade inteira indisponível no app e no menu do terminal | Unidade | [activities.test.ts:222](../../tests/activities.test.ts#L222) |
| 15 | um agente pode ficar sem skills: a validação, o salvamento do perfil e as atividades ainda mantêm o papel dele | Unidade | [activities.test.ts:233](../../tests/activities.test.ts#L233) |
| 16 | os pedidos de atividade são restaurados com fidelidade e correlacionados só pelo identificador exato | Unidade | [activity-launches.test.ts:5](../../tests/activity-launches.test.ts#L5) |
| 17 | an activity pinned to a project lands in its project.json, in the order pinned, and only a known activity | Integração | [desktop-skills.test.ts:81](../../tests/desktop-skills.test.ts#L81) |

### Favoritos

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | uma lista por tipo, separadas, na ordem em que foram marcadas; desmarcar tira o item | Unidade | [favorites.test.ts:14](../../tests/favorites.test.ts#L14) |
| 2 | só os tipos conhecidos e ids seguros | Integração | [favorites.test.ts:31](../../tests/favorites.test.ts#L31) |
| 3 | mais usados: contados por tipo, os 5 primeiros, empates pelo id, ids inseguros ignorados | Unidade | [favorites.test.ts:41](../../tests/favorites.test.ts#L41) |

### Atividades e execuções

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | detalhes da execução e atividades em aberto | Integração | [desktop-skills.test.ts:35](../../tests/desktop-skills.test.ts#L35) |
| 2 | o rastreamento de atividade é opcional, validado e nunca cria uma execução | Integração | [desktop-skills.test.ts:42](../../tests/desktop-skills.test.ts#L42) |
| 3 | uma execução registra a atividade de origem; os pedidos e a árvore a mostram, e o cenário dela | Integração | [desktop-skills.test.ts:55](../../tests/desktop-skills.test.ts#L55) |
| 4 | Deliveries: the tree lists only the files the runs delivered, straight under runs/, newest run first | Integração | [desktop-skills.test.ts:98](../../tests/desktop-skills.test.ts#L98) |
| 5 | npm run new-run grava --activity e recusa uma atividade que o projeto não vê | Integração | [desktop-skills.test.ts:124](../../tests/desktop-skills.test.ts#L124) |
| 6 | leftovers: scratch files and finished runs' helper files are deleted for good; outputs not delivered are cleaned on request | Integração | [desktop-skills.test.ts:734](../../tests/desktop-skills.test.ts#L734) |
| 7 | limpeza após o contexto: as saídas de uma execução concluída vão para a lixeira só quando o projeto pede e todas as entregas estão em context/ | Integração | [desktop-skills.test.ts:788](../../tests/desktop-skills.test.ts#L788) |
| 8 | hudson: o novo nome mantém a extensão e não contém pasta | Integração | [hudson.test.ts:13](../../tests/hudson.test.ts#L13) |
| 9 | hudson: o pedido lista cada arquivo com sua execução e prévia e pede apenas JSON | Integração | [hudson.test.ts:21](../../tests/hudson.test.ts#L21) |
| 10 | hudson: aceita apenas arquivos listados com ação conhecida e mantém o que estiver incerto | Integração | [hudson.test.ts:30](../../tests/hudson.test.ts#L30) |
| 11 | hudson: o serviço oferece os arquivos deixados pelas execuções, sem estado, entradas ou registros, e aplica só os oferecidos | Integração | [hudson.test.ts:53](../../tests/hudson.test.ts#L53) |
| 12 | uma execução vinda de uma atividade é nomeada por ela e pelas palavras do slug | Unidade | [run-origin.test.ts:8](../../tests/run-origin.test.ts#L8) |
| 13 | um pedido feito direto à IA não tem atividade; o slug de acompanhamento do app não nomeia cenário | Unidade | [run-origin.test.ts:15](../../tests/run-origin.test.ts#L15) |
| 14 | uma atividade que não existe mais ainda nomeia as execuções dela (o id); ids estranhos ficam como estão | Unidade | [run-origin.test.ts:21](../../tests/run-origin.test.ts#L21) |

### Agentes

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | biblioteca de agentes: os agentes prontos são só leitura, as cópias são editáveis e validadas | Integração | [desktop-skills.test.ts:153](../../tests/desktop-skills.test.ts#L153) |
| 2 | agentes nas operações: entradas, saídas, servidores MCP e IA são lidos, validados e salvos | Integração | [desktop-skills.test.ts:181](../../tests/desktop-skills.test.ts#L181) |
| 3 | agentes por projeto: a lista de habilitados no project.json controla a abertura | Integração | [desktop-skills.test.ts:251](../../tests/desktop-skills.test.ts#L251) |
| 4 | agentes criados em Skills e agentes só usam skills instaladas na própria pasta | Integração | [desktop-skills.test.ts:326](../../tests/desktop-skills.test.ts#L326) |
| 5 | evolution: a learning becomes a checked proposal; one that changes an agent's access or drops a skill section is refused | Integração | [evolution.test.ts:29](../../tests/evolution.test.ts#L29) |
| 6 | evolution: an approved version is what requests read; the built-in file never changes; back and restore | Integração | [evolution.test.ts:50](../../tests/evolution.test.ts#L50) |
| 7 | evolution: a skill version is read by every request, and an activity version by the activity list | Integração | [evolution.test.ts:78](../../tests/evolution.test.ts#L78) |
| 8 | evolution: the person's own agent gets the new text in its file; restoring brings its first text back | Integração | [evolution.test.ts:98](../../tests/evolution.test.ts#L98) |
| 9 | evolution: a newer original from Moki shows; a proposal written over another version, or declined, is not applied | Integração | [evolution.test.ts:114](../../tests/evolution.test.ts#L114) |
| 10 | evolution: learnings of one project stay in it and are read only with it | Integração | [evolution.test.ts:132](../../tests/evolution.test.ts#L132) |
| 11 | text diff: lines kept, removed and added, in order | Integração | [evolution.test.ts:144](../../tests/evolution.test.ts#L144) |
| 12 | ${agent}: a atividade começa a descoberta sem arquivo e a CLI escolhe o mesmo papel | Integração | [specialists.test.ts:42](../../tests/specialists.test.ts#L42) |
| 13 | ${agent}: as fontes escolhidas ficam no projeto ativo | Integração | [specialists.test.ts:54](../../tests/specialists.test.ts#L54) |
| 14 | o api-tester continua utilizável independentemente do Sentinela | Integração | [specialists.test.ts:62](../../tests/specialists.test.ts#L62) |
| 15 | a escolha explícita de um especialista respeita a configuração de agentes do projeto | Integração | [specialists.test.ts:68](../../tests/specialists.test.ts#L68) |

### Operações multiagente

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | operations: exported with the library agents they use and imported on another computer, replaced or copied | Integração | [desktop-operations.test.ts:16](../../tests/desktop-operations.test.ts#L16) |
| 2 | operações: uma linha de agentes; as setas passam as saídas, o resto vai para o formulário inicial; salvas na biblioteca | Integração | [desktop-operations.test.ts:51](../../tests/desktop-operations.test.ts#L51) |
| 3 | receita de operação Pente-fino: o revisor de rodadas e o Wiggins se encadeiam sem erro, pedindo só a MF no início | Integração | [desktop-operations.test.ts:110](../../tests/desktop-operations.test.ts#L110) |
| 4 | operações num projeto: vinculadas, iniciadas pelo formulário inicial, executadas passo a passo por arquivos | Integração | [desktop-operations.test.ts:131](../../tests/desktop-operations.test.ts#L131) |
| 5 | as operações desviam pelo resultado de um agente, voltam em loop até um limite e perguntam ao usuário quando nada serve | Integração | [desktop-operations.test.ts:245](../../tests/desktop-operations.test.ts#L245) |
| 6 | operações: um passo cujo terminal fecha falha até ser tentado de novo, um passo reprovado volta com os motivos, cancelar fecha o terminal | Integração | [desktop-operations.test.ts:345](../../tests/desktop-operations.test.ts#L345) |
| 7 | operações: a pergunta de um passo é respondida pelo Moki, no terminal dele ou reabrindo o passo quando o terminal não existe mais | Integração | [desktop-operations.test.ts:454](../../tests/desktop-operations.test.ts#L454) |
| 8 | operações: um passo cuja ferramenta de IA não abre falha uma vez (sem loop de tentativas) e é tentado de novo com outra IA | Integração | [desktop-operations.test.ts:514](../../tests/desktop-operations.test.ts#L514) |
| 9 | operações: na primeira vez, um exemplo no idioma do app; excluído, ele não volta | Integração | [desktop-operations.test.ts:554](../../tests/desktop-operations.test.ts#L554) |
| 10 | operations run without the window: steps start out of sight, their terminal closes when done; roles name the steps; a stopped step is accepted, the operation ended with its final deliverable | Integração | [desktop-operations.test.ts:572](../../tests/desktop-operations.test.ts#L572) |
| 11 | an operation keeps its conversation: what happened, the agent question once, your answer, approvals and the end; an older run shows its log | Integração | [desktop-operations.test.ts:646](../../tests/desktop-operations.test.ts#L646) |
| 12 | Moriarty declares the results an operation branches on: adjustments back to the author, approved onwards | Integração | [desktop-operations.test.ts:701](../../tests/desktop-operations.test.ts#L701) |
| 13 | operations: a files arrow waits for new files in the inbox and starts the step with them once they stop arriving | Integração | [desktop-operations.test.ts:707](../../tests/desktop-operations.test.ts#L707) |
| 14 | operations: a step whose agent executes through an MCP waits for approval even after an auto arrow | Integração | [desktop-operations.test.ts:767](../../tests/desktop-operations.test.ts#L767) |
| 15 | operation summary: progress over the path reached, time, rounds; medals only for a completed run | Unidade | [operations-ui.test.ts:18](../../tests/operations-ui.test.ts#L18) |
| 16 | operation file: carries the operation and its library agents, read back with the same checks, safe names only | Unidade | [operations-ui.test.ts:33](../../tests/operations-ui.test.ts#L33) |
| 17 | run board: the cards keep their place on the board | Unidade | [operations-ui.test.ts:49](../../tests/operations-ui.test.ts#L49) |
| 18 | review comments: Markdown marks and PDF notes become one list the author fixes, each where it was left | Unidade | [review-comments.test.ts:5](../../tests/review-comments.test.ts#L5) |

### Skills e configuração

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | registro de skills: busca paginada, instalação verificada por projeto ou global, o pedido cita as skills do projeto | Integração | [desktop-skills.test.ts:281](../../tests/desktop-skills.test.ts#L281) |
| 2 | criar skill: a ferramenta de IA redige uma proposta no projeto; instalar copia a proposta revisada | Integração | [desktop-skills.test.ts:368](../../tests/desktop-skills.test.ts#L368) |
| 3 | aba global e tela inicial: lista, abre e remove (para a lixeira) só o que está instalado para todos os projetos | Integração | [desktop-skills.test.ts:399](../../tests/desktop-skills.test.ts#L399) |
| 4 | configurar: descrição e skills globais vinculadas por referência; os pedidos citam essas skills | Integração | [desktop-skills.test.ts:446](../../tests/desktop-skills.test.ts#L446) |
| 5 | configurar: as skills ArtCraft do framework podem ser vinculadas; os pedidos citam essas skills a partir da raiz do framework | Integração | [desktop-skills.test.ts:471](../../tests/desktop-skills.test.ts#L471) |
| 6 | configurar: o painel do projeto lista as skills e agentes que o projeto usa, da própria pasta, as globais que ele vincula e os padrões do Moki | Integração | [desktop-skills.test.ts:505](../../tests/desktop-skills.test.ts#L505) |
| 7 | configurar: uma skill ou um agente é digitado no terminal da IA sem Enter, só da lista do projeto, sem contexto compartilhado e sem execução | Integração | [desktop-skills.test.ts:519](../../tests/desktop-skills.test.ts#L519) |
| 8 | configurar: os arquivos do projeto vão para a IA, o contexto primeiro; pastas, nomes ocultos, credenciais e caminhos de fora são recusados | Integração | [desktop-skills.test.ts:542](../../tests/desktop-skills.test.ts#L542) |
| 9 | configurar: uma IA aberta sem escolha é avisada das skills e agentes do projeto; a aba não diz nada quando só eles existem | Integração | [desktop-skills.test.ts:573](../../tests/desktop-skills.test.ts#L573) |
| 10 | projeto em branco: sem arquivos de contexto de QA; o plano da IA é filtrado e aprovado em Configurar | Integração | [desktop-skills.test.ts:594](../../tests/desktop-skills.test.ts#L594) |
| 11 | envio de skills e agentes: a prévia não grava nada, bloqueia por item e instala só o que foi confirmado | Integração | [desktop-skills.test.ts:635](../../tests/desktop-skills.test.ts#L635) |
| 12 | trazer para um projeto: um envio encontra skills, agentes e atividades, põe no workspace para todos os projetos e vincula ao projeto | Integração | [desktop-skills.test.ts:819](../../tests/desktop-skills.test.ts#L819) |
| 13 | trazer para um projeto: mantidos só para o projeto, a skill e o agente ficam na pasta do projeto, sem vínculo, sem tag e sem registro | Integração | [desktop-skills.test.ts:876](../../tests/desktop-skills.test.ts#L876) |
| 14 | configurar: o painel do projeto lista um agente geral trazido por este projeto, e não um trazido por outro | Integração | [desktop-skills.test.ts:907](../../tests/desktop-skills.test.ts#L907) |
| 15 | envio por .zip: formatos aceitos, limites, caminhos inseguros, e uma falha desfaz tudo | Integração | [desktop-skills.test.ts:933](../../tests/desktop-skills.test.ts#L933) |
| 16 | envio de skills e agentes: agentes em subpastas de .claude/agents são oferecidos um a um, nomes repetidos são bloqueados e todos os escolhidos são instalados | Integração | [desktop-skills.test.ts:970](../../tests/desktop-skills.test.ts#L970) |
| 17 | envio de skills e agentes: marcar todos e desmarcar valem por grupo e nunca marcam um item bloqueado | Integração | [desktop-skills.test.ts:1025](../../tests/desktop-skills.test.ts#L1025) |
| 18 | configurar: uma skill ou um agente arrastado do painel só é aceito por um terminal do próprio projeto, e só como { kind, name } | Integração | [desktop-skills.test.ts:1038](../../tests/desktop-skills.test.ts#L1038) |

### Pasta vinculada

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | linked folders: several per project, each in the tree and the IDE, unlinked or made the main one without losing files | Integração | [desktop-projects.test.ts:249](../../tests/desktop-projects.test.ts#L249) |
| 2 | pasta vinculada: vincular registra a pasta e faz backup das configurações de IA dentro dela | Integração | [desktop-projects.test.ts:285](../../tests/desktop-projects.test.ts#L285) |
| 3 | abrir pasta: o nome é seu, a pasta aparece ao vivo na árvore como @folder e abre numa IDE | Integração | [desktop-projects.test.ts:339](../../tests/desktop-projects.test.ts#L339) |
| 4 | pasta vinculada: dá para criar um projeto a partir de uma pasta existente escolhida na janela | Integração | [desktop-projects.test.ts:398](../../tests/desktop-projects.test.ts#L398) |
| 5 | aba do repositório: instalações, agentes e remoções num .claude vinculado exigem confirmação e backup; writeAllowed: false recusa | Integração | [desktop-projects.test.ts:470](../../tests/desktop-projects.test.ts#L470) |

### Servidores MCP

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | MCPs: a última seção lista os servidores configurados onde as ferramentas de IA iniciam | Integração | [desktop-skills.test.ts:23](../../tests/desktop-skills.test.ts#L23) |
| 2 | bundled MCP (${format}): initialize, tool discovery and ping preserve files and stdout is only JSON-RPC | Integração | [mcp-bundle.test.mjs:18](../../tests/mcp-bundle.test.mjs#L18) |
| 3 | um catálogo: os ids são estáveis e únicos, os nomes podem se repetir | Unidade | [mcp.test.ts:55](../../tests/mcp.test.ts#L55) |
| 4 | credenciais nunca são guardadas: só ${VARIAVEL} | Unidade | [mcp.test.ts:67](../../tests/mcp.test.ts#L67) |
| 5 | onde um servidor vale: global, ou só nos projetos escolhidos; desligado, não chega a nenhum projeto | Unidade | [mcp.test.ts:80](../../tests/mcp.test.ts#L80) |
| 6 | um agente recebe só os servidores que o contrato dele cita e que o projeto tem ligados | Unidade | [mcp.test.ts:95](../../tests/mcp.test.ts#L95) |
| 7 | importação: formatos Claude/Cursor, VS Code e mapas simples; credenciais viram variáveis | Unidade | [mcp.test.ts:101](../../tests/mcp.test.ts#L101) |
| 8 | configurações para o Claude Code e o Cursor; a mesclagem mantém as entradas da pessoa | Unidade | [mcp.test.ts:113](../../tests/mcp.test.ts#L113) |
| 9 | OAuth: um servidor HTTP mantém o cliente público dele para o Claude Code; nunca um segredo; nada muda sem ele | Unidade | [mcp.test.ts:130](../../tests/mcp.test.ts#L130) |
| 10 | OAuth: a importação mantém o cliente de uma configuração do Claude Code e deixa de fora o segredo do cliente | Unidade | [mcp.test.ts:150](../../tests/mcp.test.ts#L150) |
| 11 | as variáveis só são lidas quando um servidor inicia; quando falta uma, diz qual, nunca um valor | Unidade | [mcp.test.ts:158](../../tests/mcp.test.ts#L158) |
| 12 | o Claude Code aberto pelo Moki recebe --mcp-config com os servidores do projeto e o do próprio Moki | Integração | [mcp.test.ts:166](../../tests/mcp.test.ts#L166) |
| 13 | o Codex iniciado pelo Moki recebe os -c deste projeto e não grava uma variável como valor | Unidade | [mcp.test.ts:180](../../tests/mcp.test.ts#L180) |
| 14 | o Codex recebe nomes de servidor que aceita: o -c divide a chave nos pontos e mantém as aspas no nome | Unidade | [mcp.test.ts:192](../../tests/mcp.test.ts#L192) |
| 15 | o Gemini iniciado pelo Moki recebe os servidores deste projeto em <root>/.gemini/settings.json; o Antigravity em <root>/.agents/mcp_config.json | Unidade | [mcp.test.ts:200](../../tests/mcp.test.ts#L200) |
| 16 | o Gemini iniciado pelo Moki recebe os agentes deste projeto em <root>/.gemini/agents e preserva um arquivo escrito pela pessoa | Unidade | [mcp.test.ts:221](../../tests/mcp.test.ts#L221) |
| 17 | uma skill de projeto que já está em .claude/skills é copiada para .agents/skills uma vez | Unidade | [mcp.test.ts:239](../../tests/mcp.test.ts#L239) |
| 18 | o Cursor aberto pelo Moki: as entradas moki do <raiz>/.cursor/mcp.json, mantendo as da pessoa | Integração | [mcp.test.ts:250](../../tests/mcp.test.ts#L250) |
| 19 | sincronizar com o Cursor na pasta vinculada: pergunta antes, respeita o writeAllowed, faz backup | Integração | [mcp.test.ts:258](../../tests/mcp.test.ts#L258) |
| 20 | Codex: o Moki grava só a própria região do .codex/config.toml; as tabelas da pessoa ficam; uma variável nunca é gravada como valor | Unidade | [mcp.test.ts:273](../../tests/mcp.test.ts#L273) |
| 21 | serviço: um catálogo com onde cada servidor vale, resultados dos testes guardados sem valores | Integração | [mcp.test.ts:302](../../tests/mcp.test.ts#L302) |
| 22 | a probe cannot write another workspace's status after a workspace switch | Unidade | [mcp.test.ts:321](../../tests/mcp.test.ts#L321) |
| 23 | IDE diagnostics distinguish configuration drift and missing variables without returning values | Unidade | [mcp.test.ts:333](../../tests/mcp.test.ts#L333) |
| 24 | uma execução de operação mantém os servidores com que começou | Integração | [mcp.test.ts:354](../../tests/mcp.test.ts#L354) |
| 25 | o IDE Companion lista os servidores ligados, sem comando nem variáveis | Integração | [mcp.test.ts:365](../../tests/mcp.test.ts#L365) |
| 26 | teste de conexão: um servidor stdio real (o do próprio Moki) e um HTTP | Integração | [mcp.test.ts:371](../../tests/mcp.test.ts#L371) |

### Ponte do app (IPC)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | os pedidos da interface só executam métodos do serviço e devolvem os erros como mensagens | Integração | [desktop-launch.test.ts:430](../../tests/desktop-launch.test.ts#L430) |

### Instalador

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | isNewer compares x.y.z versions and nothing else | Unidade | [app-update.test.ts:11](../../tests/app-update.test.ts#L11) |
| 2 | checkUpdate: newer and installable only on Windows with the installer published | Unidade | [app-update.test.ts:34](../../tests/app-update.test.ts#L34) |
| 3 | downloadInstaller writes the installer only when a SHA-256 vouches for it and matches | Unidade | [app-update.test.ts:45](../../tests/app-update.test.ts#L45) |
| 4 | a sincronização do framework pelo instalador atualiza os arquivos do framework e nunca mexe em workspace/ | Integração | [desktop-install.test.ts:18](../../tests/desktop-install.test.ts#L18) |
| 5 | installer framework sync skips a folder another program holds and finishes it on the next start | Integração | [desktop-install.test.ts:59](../../tests/desktop-install.test.ts#L59) |
| 6 | as cópias instaladas mantêm o framework no QA_ROOT, na pasta antiga ou em <Documentos>/Moki | Integração | [desktop-install.test.ts:98](../../tests/desktop-install.test.ts#L98) |
| 7 | a sincronização do framework instalado recusa checkouts e worktrees Git antes de alterar seus arquivos | Integração | [desktop-install.test.ts:114](../../tests/desktop-install.test.ts#L114) |
| 8 | cópias instaladas sincronizam separadas do Git e preservam o workspace padrão e o registro existentes | Integração | [desktop-install.test.ts:141](../../tests/desktop-install.test.ts#L141) |

### Uso na barra de status

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | as janelas de uso do plano do Claude vêm de limits[], com o modelo de um limite restrito | Unidade | [usage.test.ts:11](../../tests/usage.test.ts#L11) |
| 2 | as janelas de uso do plano do Codex são nomeadas pela duração | Unidade | [usage.test.ts:30](../../tests/usage.test.ts#L30) |
| 3 | um terminal conta a memória de tudo o que ele iniciou, uma vez só | Unidade | [usage.test.ts:37](../../tests/usage.test.ts#L37) |
| 4 | a memória é listada por projeto e, dentro dele, por terminal | Unidade | [usage.test.ts:44](../../tests/usage.test.ts#L44) |
| 5 | a lista de processos é lida uma vez por ttl, não a cada consulta | Unidade | [usage.test.ts:58](../../tests/usage.test.ts#L58) |
| 6 | o PSS vem da linha Pss do smaps_rollup, não de Rss nem de Pss_Anon | Unidade | [usage.test.ts:84](../../tests/usage.test.ts#L84) |
| 7 | o PSS de vários pids é lido em paralelo; um pid que não pode ser lido mantém o RSS | Unidade | [usage.test.ts:90](../../tests/usage.test.ts#L90) |
| 8 | o leitor de PSS é assíncrono: espera um leitor que ainda não respondeu | Unidade | [usage.test.ts:102](../../tests/usage.test.ts#L102) |
| 9 | no Linux a barra mede PSS do Moki e dos terminais, e mantém o RSS ao lado | Unidade | [usage.test.ts:111](../../tests/usage.test.ts#L111) |
| 10 | no macOS os números continuam RSS das mesmas fontes, e nenhum smaps_rollup é lido | Unidade | [usage.test.ts:130](../../tests/usage.test.ts#L130) |
| 11 | no Windows a barra mede bytes privados, o RSS continua sendo o conjunto de trabalho, e nenhum smaps_rollup é lido | Unidade | [usage.test.ts:143](../../tests/usage.test.ts#L143) |
| 12 | a coluna de kilobytes privados é lida quando existe e deixada de fora quando não existe | Unidade | [usage.test.ts:157](../../tests/usage.test.ts#L157) |
| 13 | o Moki aparece por papel, à parte das ferramentas de IA, cada um na medida da barra | Unidade | [usage.test.ts:163](../../tests/usage.test.ts#L163) |
| 14 | um número simples de bytes para o Moki continua aceito | Unidade | [usage.test.ts:184](../../tests/usage.test.ts#L184) |
| 15 | a árvore de um terminal lista seus processos uma vez, só os que existem | Unidade | [usage.test.ts:189](../../tests/usage.test.ts#L189) |
| 16 | no Linux o smaps_rollup real deste processo dá um PSS positivo que não passa do RSS | Unidade | [usage.test.ts:195](../../tests/usage.test.ts#L195) |
| 17 | plan usage: signed out, expired, renewing and an API key | Unidade | [usage.test.ts:203](../../tests/usage.test.ts#L203) |

### Traduções

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | todo texto do app tem uma tradução em ${lang} | Unidade | [i18n.test.ts:36](../../tests/i18n.test.ts#L36) |
| 2 | as traduções em ${lang} mantêm os {placeholders} do texto em inglês | Unidade | [i18n.test.ts:46](../../tests/i18n.test.ts#L46) |
| 3 | ${expected.lang} é selecionado, gravado e restaurado com o idioma de conversa padrão certo | Unidade | [i18n.test.ts:83](../../tests/i18n.test.ts#L83) |
| 4 | trocar entre todos os idiomas da interface substitui o dicionário e preserva um idioma de conversa explícito | Unidade | [i18n.test.ts:100](../../tests/i18n.test.ts#L100) |
| 5 | um idioma guardado ausente ou sem suporte continua voltando ao inglês | Unidade | [i18n.test.ts:111](../../tests/i18n.test.ts#L111) |

### IDE: API do painel

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | só existem as chamadas do painel; o serviço inteiro nunca fica acessível | Integração | [companion-api.test.ts:90](../../tests/companion-api.test.ts#L90) |
| 2 | estado: o projeto conectado, a lista para trocar, os servidores MCP ligados | Integração | [companion-api.test.ts:97](../../tests/companion-api.test.ts#L97) |
| 3 | agentes: só os que o projeto usa | Integração | [companion-api.test.ts:105](../../tests/companion-api.test.ts#L105) |
| 4 | contexto: desligar um arquivo deixa ele fora dos pedidos e do que a IA lê | Integração | [companion-api.test.ts:110](../../tests/companion-api.test.ts#L110) |
| 5 | context by folder: each file says its folder and size, and a folder is switched at once, priorities included | Integração | [companion-api.test.ts:126](../../tests/companion-api.test.ts#L126) |
| 6 | abrir: o Claude Code com o pedido, as exclusões e o --mcp-config, só para o projeto ativo | Integração | [companion-api.test.ts:141](../../tests/companion-api.test.ts#L141) |
| 7 | favoritos e mais usados: as estrelas são compartilhadas, uma abertura conta como uso, retomar não conta | Integração | [companion-api.test.ts:154](../../tests/companion-api.test.ts#L154) |
| 8 | copiar para o chat: o mesmo pedido copiado, nada é aberto | Integração | [companion-api.test.ts:165](../../tests/companion-api.test.ts#L165) |
| 9 | conectar ao Claude Code: pergunta antes, grava só as entradas do Moki, faz backup e esconde do Git | Integração | [companion-api.test.ts:174](../../tests/companion-api.test.ts#L174) |
| 10 | conectar ao Cursor e ao Codex pelo mesmo menu: cada um no próprio arquivo da pasta | Integração | [companion-api.test.ts:193](../../tests/companion-api.test.ts#L193) |
| 11 | connecting cancels a stale confirmation and respects the linked folder write policy | Integração | [companion-api.test.ts:205](../../tests/companion-api.test.ts#L205) |
| 12 | sem projeto, o painel pede um | Integração | [companion-api.test.ts:221](../../tests/companion-api.test.ts#L221) |
| 13 | native launch joins duplicate requests, preserves context and refuses reused ids with another payload | Integração | [companion-api.test.ts:229](../../tests/companion-api.test.ts#L229) |
| 14 | native launch never retries uncertain delivery, including a repeated webview message | Integração | [companion-api.test.ts:241](../../tests/companion-api.test.ts#L241) |
| 15 | native launch aborts when the project changes during preflight; diagnostics remain project-bound | Integração | [companion-api.test.ts:249](../../tests/companion-api.test.ts#L249) |
| 16 | a rejecting chat host preserves uncertain delivery and never runs the same request again | Integração | [companion-api.test.ts:266](../../tests/companion-api.test.ts#L266) |
| 17 | operações pelo painel: iniciadas, cada passo no próprio terminal, avançadas pelo loop | Integração | [companion-api.test.ts:280](../../tests/companion-api.test.ts#L280) |

### IDE: contexto e servidor MCP

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | a pasta aberta encontra o projeto dela: a pasta vinculada primeiro, subpastas também | Integração | [companion.test.ts:47](../../tests/companion.test.ts#L47) |
| 2 | recursos: contexto e notas do próprio projeto, o contexto compartilhado espera a pessoa, nenhum segredo | Integração | [companion.test.ts:56](../../tests/companion.test.ts#L56) |
| 3 | isolamento: ids de outros projetos ou caminhos fora são recusados | Integração | [companion.test.ts:75](../../tests/companion.test.ts#L75) |
| 4 | os fontes de diagramas são recursos de contexto legíveis, mantendo as regras de seleção compartilhada e de arquivos sensíveis | Integração | [companion.test.ts:84](../../tests/companion.test.ts#L84) |
| 5 | recursos manuais ficam escondidos até serem selecionados; os modos são salvos no companion.json | Integração | [companion.test.ts:124](../../tests/companion.test.ts#L124) |
| 6 | what the AI sees, by folder: the person's folders go, deliverables wait, Moki's working files never show | Integração | [companion.test.ts:141](../../tests/companion.test.ts#L141) |
| 7 | pacote de contexto: primeiro o texto selecionado, dentro do limite, depois as referências relacionadas | Integração | [companion.test.ts:177](../../tests/companion.test.ts#L177) |
| 8 | MCP: initialize, tools/list, tools/call, e toda chamada é registrada | Integração | [companion.test.ts:191](../../tests/companion.test.ts#L191) |
| 9 | MCP: labs are created and changed in the project, tied to the chat, and refused with their issues | Integração | [companion.test.ts:227](../../tests/companion.test.ts#L227) |
| 10 | MCP: a sessão fica presa a um projeto, ou explica por que não | Integração | [companion.test.ts:249](../../tests/companion.test.ts#L249) |
| 11 | servidor MCP por stdio | Integração | [companion.test.ts:261](../../tests/companion.test.ts#L261) |
| 12 | um PDF e um arquivo fora das pastas padrão continuam legíveis, e o contexto fica na frente | Integração | [companion.test.ts:277](../../tests/companion.test.ts#L277) |

### Ícone da IDE

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | o gato da barra de status: um glifo em U+E000, nas medidas do codicon | Unidade | [icon-font.test.mjs:24](../../tests/icon-font.test.mjs#L24) |
| 2 | conversão dos caminhos: linhas, curvas e arcos terminam onde o SVG termina | Unidade | [icon-font.test.mjs:39](../../tests/icon-font.test.mjs#L39) |

### Framework

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | o repositório real passa na validação | Integração | [framework.test.mjs:37](../../tests/framework.test.mjs#L37) |
| 2 | a cópia de teste passa na validação, incluindo os espelhos | Integração | [framework.test.mjs:41](../../tests/framework.test.mjs#L41) |
| 3 | o validador recusa problemas de estrutura | Unidade | [framework.test.mjs:46](../../tests/framework.test.mjs#L46) |
| 4 | o validador confere os workflows | Unidade | [framework.test.mjs:72](../../tests/framework.test.mjs#L72) |
| 5 | o validador aceita atividades só de texto e confere cada skill de uma atividade combinada | Unidade | [framework.test.mjs:93](../../tests/framework.test.mjs#L93) |
| 6 | a divergência das cópias geradas é detectada | Unidade | [framework.test.mjs:107](../../tests/framework.test.mjs#L107) |
| 7 | leitor de frontmatter | Unidade | [framework.test.mjs:118](../../tests/framework.test.mjs#L118) |
| 8 | agentes só leitura viram subagentes do Claude Code sem as ferramentas de edição | Unidade | [framework.test.mjs:126](../../tests/framework.test.mjs#L126) |
| 9 | os agentes do framework servem só para desenvolver o Moki: nenhum projeto pode usá-los | Unidade | [framework.test.mjs:134](../../tests/framework.test.mjs#L134) |
| 10 | verificação de artefatos | Unidade | [framework.test.mjs:141](../../tests/framework.test.mjs#L141) |
| 11 | secret check: every credential format is found, by its own pattern | Unidade | [framework.test.mjs:158](../../tests/framework.test.mjs#L158) |
| 12 | templates: body text left-aligned by default, justified in the PDF and in Word when the template says so | Unidade | [framework.test.mjs:181](../../tests/framework.test.mjs#L181) |
| 13 | schema do estado das execuções | Unidade | [framework.test.mjs:195](../../tests/framework.test.mjs#L195) |
| 14 | ida e volta de xlsx e aviso de planilha ausente | Unidade | [framework.test.mjs:216](../../tests/framework.test.mjs#L216) |
| 15 | o preenchimento de xlsx mantém o modelo, limpa as linhas de exemplo e mapeia os cabeçalhos | Unidade | [framework.test.mjs:228](../../tests/framework.test.mjs#L228) |
| 16 | docx: imagens, links, marcadores e modelos de exemplo | Unidade | [framework.test.mjs:242](../../tests/framework.test.mjs#L242) |
| 17 | verificação das saídas | Unidade | [framework.test.mjs:266](../../tests/framework.test.mjs#L266) |
| 18 | assistente qa: atividades, pedidos, caminhos, cópias para a entrada | Integração | [framework.test.mjs:284](../../tests/framework.test.mjs#L284) |
| 19 | Markdown: listas aninhadas, títulos setext, linhas horizontais e links automáticos | Unidade | [framework.test.mjs:312](../../tests/framework.test.mjs#L312) |
| 20 | markdown: list items go on in indented lines and across blank lines, and keep their numbering | Unidade | [framework.test.mjs:330](../../tests/framework.test.mjs#L330) |
| 21 | markdown: kpi and steps blocks become cards, escaped, and stay code when nothing in them is valid | Unidade | [framework.test.mjs:342](../../tests/framework.test.mjs#L342) |
| 22 | markdown: a quote keeps its paragraphs, lists and bold label, and stays escaped | Unidade | [framework.test.mjs:352](../../tests/framework.test.mjs#L352) |
| 23 | os diagramas do markdown ficam escapados até o app desenhá-los | Unidade | [framework.test.mjs:359](../../tests/framework.test.mjs#L359) |
| 24 | Markdown para HTML | Unidade | [framework.test.mjs:368](../../tests/framework.test.mjs#L368) |
| 25 | scripts can be imported without process.argv[1], as the installed app does | Unidade | [framework.test.mjs:378](../../tests/framework.test.mjs#L378) |
| 26 | CLI guards check the entry path and allowed name, including spaces, Unicode and missing argv | Unidade | [is-main.test.mjs:9](../../tests/is-main.test.mjs#L9) |
| 27 | bateria de memória: smaps_rollup dá RSS, PSS e USS (privada limpa + suja) em kB | Unidade | [perf-proc-stats.test.ts:16](../../tests/perf-proc-stats.test.ts#L16) |
| 28 | bateria de memória: um texto sem linha Pss não é uma leitura | Unidade | [perf-proc-stats.test.ts:20](../../tests/perf-proc-stats.test.ts#L20) |
| 29 | bateria de memória: readProc recorre ao RSS do statm (pss e uss desconhecidos) e a zero quando nada é legível | Unidade | [perf-proc-stats.test.ts:25](../../tests/perf-proc-stats.test.ts#L25) |
| 30 | bateria de memória: os tipos de processo do Electron viram os grupos do relatório, o resto é other | Unidade | [perf-proc-stats.test.ts:33](../../tests/perf-proc-stats.test.ts#L33) |
| 31 | bateria de memória: os processos são somados por grupo e no total, um campo que ninguém tinha fica null | Unidade | [perf-proc-stats.test.ts:37](../../tests/perf-proc-stats.test.ts#L37) |
| 32 | bateria de memória: a mediana de várias leituras é tirada por grupo e campo, e vira bt_<grupo>_<campo>_mb | Unidade | [perf-proc-stats.test.ts:49](../../tests/perf-proc-stats.test.ts#L49) |
| 33 | bateria de memória: a quebra do compare lista cada grupo e campo com a variação em MB e % | Unidade | [perf-proc-stats.test.ts:57](../../tests/perf-proc-stats.test.ts#L57) |

### Documentação

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | toda página do docs/wiki.json é gerada, com a Home, a barra lateral e o rodapé | Unidade | [wiki.test.mjs:12](../../tests/wiki.test.mjs#L12) |
| 2 | a página inicial vem do documento de início nos dois idiomas, com créditos de código aberto e navegação bilíngue | Unidade | [wiki.test.mjs:20](../../tests/wiki.test.mjs#L20) |
| 3 | os links viram páginas da wiki ou links do GitHub; uma página diz onde é editada e aponta para a tradução | Unidade | [wiki.test.mjs:33](../../tests/wiki.test.mjs#L33) |
| 4 | outra branch recebe o aviso de versão em desenvolvimento; um link quebrado para a geração | Unidade | [wiki.test.mjs:49](../../tests/wiki.test.mjs#L49) |

### AI accounts

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | ai accounts: the default and every ~/.<tool>-<name> folder of Claude and Codex, named by the account e-mail | Unidade | [ai-accounts.test.ts:31](../../tests/ai-accounts.test.ts#L31) |
| 2 | ai accounts: choosing one sets that AI's variable, the default clears it, each AI on its own, kept after a restart | Unidade | [ai-accounts.test.ts:42](../../tests/ai-accounts.test.ts#L42) |
| 3 | ai accounts: the first version's Claude choice is kept; an outside folder set by the person is left as it is | Unidade | [ai-accounts.test.ts:61](../../tests/ai-accounts.test.ts#L61) |
| 4 | ai accounts: hiding keeps the folder and never the account in use; a new account is an empty folder, the one in use stays | Unidade | [ai-accounts.test.ts:75](../../tests/ai-accounts.test.ts#L75) |
| 5 | ai accounts: the tools' own status read as signed in, signed out, expired or unavailable | Unidade | [ai-accounts.test.ts:96](../../tests/ai-accounts.test.ts#L96) |
| 6 | ai accounts: the status is asked with that account's profile, kept a while, and unavailable without the tool | Unidade | [ai-accounts.test.ts:128](../../tests/ai-accounts.test.ts#L128) |
| 7 | ai accounts: signing in runs the tool's login for that account, keeps the one in use, takes a code and can be cancelled | Unidade | [ai-accounts.test.ts:145](../../tests/ai-accounts.test.ts#L145) |
| 8 | ai accounts: a status that never answers is unavailable after the wait, never "signed out" | Unidade | [ai-accounts.test.ts:169](../../tests/ai-accounts.test.ts#L169) |

### Chat

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | chat actions: a closed question needs at least two distinct options; text is trimmed and bounded | Unidade | [chat-actions.test.ts:6](../../tests/chat-actions.test.ts#L6) |
| 2 | chat actions: an approval says what it covers; its reply names the decision and the title | Unidade | [chat-actions.test.ts:14](../../tests/chat-actions.test.ts#L14) |
| 3 | chat actions: a group asks several questions; its reply has one line per question and is read back | Unidade | [chat-actions.test.ts:23](../../tests/chat-actions.test.ts#L23) |
| 4 | chat charts: bar, line and pie specs are read; a pie keeps one series | Unidade | [chat-charts.test.ts:6](../../tests/chat-charts.test.ts#L6) |
| 5 | chat charts: invalid data says why, and never throws | Unidade | [chat-charts.test.ts:14](../../tests/chat-charts.test.ts#L14) |
| 6 | chat: fixed Claude flags, UTF-8 stdin messages, resume and project arguments | Unidade | [chat.test.ts:62](../../tests/chat.test.ts#L62) |
| 7 | chat: the recorded Claude stream shapes yield text, tool progress and turn outcomes | Unidade | [chat.test.ts:74](../../tests/chat.test.ts#L74) |
| 8 | chat: two turns share one process, messages stay on stdin and overlapping sends are refused | Unidade | [chat.test.ts:96](../../tests/chat.test.ts#L96) |
| 9 | chat: stopping a turn resumes its session on the next send | Unidade | [chat.test.ts:109](../../tests/chat.test.ts#L109) |
| 10 | chat: a lost resumed session retries once with the transcript, even after init | Unidade | [chat.test.ts:121](../../tests/chat.test.ts#L121) |
| 11 | chat: stderr failures finish once, ordinary resumed errors do not wait for process exit | Unidade | [chat.test.ts:133](../../tests/chat.test.ts#L133) |
| 12 | chat: incomplete stdout chunks and the last line without a newline are processed | Unidade | [chat.test.ts:144](../../tests/chat.test.ts#L144) |
| 13 | chat: close is final, stops busy state and suppresses later events | Unidade | [chat.test.ts:152](../../tests/chat.test.ts#L152) |
| 14 | chat: missing sessions never start an unbounded retry loop | Unidade | [chat.test.ts:163](../../tests/chat.test.ts#L163) |
| 15 | chat: fixed Codex flags, global options before exec, resume by session and the message on stdin | Unidade | [chat.test.ts:191](../../tests/chat.test.ts#L191) |
| 16 | chat: the recorded Codex event shapes yield whole messages, tool progress and turn outcomes | Unidade | [chat.test.ts:206](../../tests/chat.test.ts#L206) |
| 17 | chat: Codex runs one process per message, resumes its session and sends the context only to a new session | Unidade | [chat.test.ts:233](../../tests/chat.test.ts#L233) |
| 18 | chat: a lost Codex session starts over once with the context and the same message | Unidade | [chat.test.ts:247](../../tests/chat.test.ts#L247) |
| 19 | chat: stopping a Codex answer ends the turn and the next message resumes the session | Unidade | [chat.test.ts:258](../../tests/chat.test.ts#L258) |
| 20 | chat conversations: text after a tool call starts its own paragraph; an answer of tools only is not "stopped" | Integração | [chat.test.ts:282](../../tests/chat.test.ts#L282) |
| 21 | conversas do chat: uma resposta que termina avisa uma vez, com o erro; parar a resposta você mesmo não avisa | Integração | [chat.test.ts:297](../../tests/chat.test.ts#L297) |
| 22 | chat conversations: leaving a workspace ends only the idle ones; an answer still coming finishes and is saved | Integração | [chat.test.ts:316](../../tests/chat.test.ts#L316) |
| 23 | chat files: references an answer writes, resolved in the project; gone, other projects and outside are told apart | Unidade | [chat.test.ts:335](../../tests/chat.test.ts#L335) |
| 24 | chat attachments: kept apart from the text, given to the AI by full path, and a message may be only attachments | Unidade | [chat.test.ts:356](../../tests/chat.test.ts#L356) |
| 25 | chat images: a generated image belongs to its conversation and survives source cleanup and project relocation | Unidade | [chat.test.ts:373](../../tests/chat.test.ts#L373) |
| 26 | chat images: other sessions, arbitrary files, user-only references and oversized outputs are not imported | Unidade | [chat.test.ts:402](../../tests/chat.test.ts#L402) |
| 27 | chat images: junctions cannot redirect the source thread or the conversation image folder | Unidade | [chat.test.ts:423](../../tests/chat.test.ts#L423) |
| 28 | chat service: Codex image outputs are kept when the answer ends and resolved only in that project conversation | Integração | [chat.test.ts:441](../../tests/chat.test.ts#L441) |
| 29 | chat service: an attachment is saved from its bytes in the project, and only files of the project can be attached | Integração | [chat.test.ts:470](../../tests/chat.test.ts#L470) |
| 30 | chat conversations: a request from Call… keeps its full text for the AI, its name titles the conversation | Integração | [chat.test.ts:489](../../tests/chat.test.ts#L489) |
| 31 | chat conversations: a new conversation whose first message cannot start leaves no history entry | Integração | [chat.test.ts:502](../../tests/chat.test.ts#L502) |
| 32 | chat service: a lost session gets the transcript without the message being answered (sent again on its own) | Integração | [chat.test.ts:511](../../tests/chat.test.ts#L511) |
| 33 | chat: an npm wrapper on Windows runs its script on Node, without cmd.exe | Unidade | [chat.test.ts:527](../../tests/chat.test.ts#L527) |
| 34 | chat: Windows npm wrappers preserve spaces, Unicode and literal shell metacharacters | Unidade | [chat.test.ts:541](../../tests/chat.test.ts#L541) |
| 35 | chat store: conversations are atomic, ordered and isolated by project; corrupt records are omitted | Unidade | [chat.test.ts:562](../../tests/chat.test.ts#L562) |
| 36 | chat store: a junction or symlink cannot redirect a conversation outside its project | Unidade | [chat.test.ts:584](../../tests/chat.test.ts#L584) |
| 37 | chat transcript: recent messages survive the budget, including one oversized message | Unidade | [chat.test.ts:593](../../tests/chat.test.ts#L593) |
| 38 | artifact viewer: only Claude artifact links open, sign-in pages may load, other addresses and bad areas are refused | Unidade | [chat.test.ts:603](../../tests/chat.test.ts#L603) |
| 39 | chat service: context, MCP configuration and transcripts stay in the active workspace and project | Integração | [chat.test.ts:620](../../tests/chat.test.ts#L620) |
| 40 | chat context always identifies the project, even without defaults, and keeps terminal behavior intact | Unidade | [chat.test.ts:668](../../tests/chat.test.ts#L668) |
| 41 | chat models: aliases, active-profile catalog, missing catalogs and bounded custom identifiers | Integração | [chat.test.ts:682](../../tests/chat.test.ts#L682) |
| 42 | chat model: the previous Claude process exits before resuming its session with another model | Integração | [chat.test.ts:705](../../tests/chat.test.ts#L705) |
| 43 | chat service: switching workspaces while finding a tool cannot start a conversation in either project | Integração | [chat.test.ts:779](../../tests/chat.test.ts#L779) |
| 44 | chat images: what Codex generated during an answer joins it, once, without other threads or older pictures | Unidade | [chat.test.ts:800](../../tests/chat.test.ts#L800) |
| 45 | chat service: a picture saved to Deliveries lands in the conversation's run, and a deliverable moves out with its run following | Integração | [chat.test.ts:824](../../tests/chat.test.ts#L824) |
| 46 | chat queue: a message sent during an answer waits, goes when it ends, and a stop or an error pauses the queue | Integração | [chat.test.ts:864](../../tests/chat.test.ts#L864) |
| 47 | chat queue: a paused queue waits for Continue even when a message typed meanwhile ends well; Continue during an answer never sends over it | Integração | [chat.test.ts:911](../../tests/chat.test.ts#L911) |
| 48 | chat queue: at most 50 messages wait; the 51st is refused and the queue stays as it was | Integração | [chat.test.ts:944](../../tests/chat.test.ts#L944) |
| 49 | chat queue: closing the app keeps the queue paused; Continue then hands its first message back to be sent | Integração | [chat.test.ts:955](../../tests/chat.test.ts#L955) |
| 50 | chat conversations: after an account switch the next message starts the AI again in the new account; an answer coming is not cut | Integração | [chat.test.ts:973](../../tests/chat.test.ts#L973) |
| 51 | native chat: one atomic new-session command, with no focus, clipboard or global submit | Unidade | [ide-chat.test.ts:10](../../tests/ide-chat.test.ts#L10) |
| 52 | native chat: unsupported versions and commands never fall back to the active chat | Unidade | [ide-chat.test.ts:22](../../tests/ide-chat.test.ts#L22) |
| 53 | native chat: changing the project while commands resolve blocks delivery | Unidade | [ide-chat.test.ts:33](../../tests/ide-chat.test.ts#L33) |
| 54 | native chat: an ambiguous workspace blocks dispatch even after a capability check | Unidade | [ide-chat.test.ts:45](../../tests/ide-chat.test.ts#L45) |
| 55 | native chat: uncertain delivery is reported once, with no automatic retry or raw error | Unidade | [ide-chat.test.ts:58](../../tests/ide-chat.test.ts#L58) |
| 56 | native chat: each supported AI uses only its registered new-editor command | Unidade | [ide-chat.test.ts:68](../../tests/ide-chat.test.ts#L68) |
| 57 | voz: uma resposta é lida como texto, sem código, diagramas, tabelas nem marcas de Markdown; um gráfico diz o título | Unidade | [voice.test.ts:12](../../tests/voice.test.ts#L12) |
| 58 | modelos de voz: um arquivo que bate com o checksum é mantido; um que não bate, ou é maior, é descartado | Unidade | [voice.test.ts:30](../../tests/voice.test.ts#L30) |
| 59 | modelos de voz: o moki-voice: serve só o motor e os arquivos listados de um modelo pronto | Unidade | [voice.test.ts:52](../../tests/voice.test.ts#L52) |

### Configurador

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | o plano mantém só tipos conhecidos com dados em objeto; passos de rotina e de projeto exigem um projeto | Unidade | [configurator.test.ts:29](../../tests/configurator.test.ts#L29) |
| 2 | aplicar usa as validações do app: os passos válidos são feitos e um inválido falha sozinho, com o motivo | Integração | [configurator.test.ts:49](../../tests/configurator.test.ts#L49) |
| 3 | npm run configure aplica um arquivo de plano pelo terminal do mesmo jeito | Integração | [configurator.test.ts:64](../../tests/configurator.test.ts#L64) |
| 4 | configure bundle: snapshot and apply run in a framework copy without desktop/ | Integração | [configure-bundle.test.ts:11](../../tests/configure-bundle.test.ts#L11) |

### Download dos apps ArtCraft

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | apps Craft: lista fixa com ids únicos e um repositório storytold | Unidade | [desktop-install.test.ts:205](../../tests/desktop-install.test.ts#L205) |
| 2 | apps Craft: família de pacotes do Linux lida do os-release | Unidade | [desktop-install.test.ts:212](../../tests/desktop-install.test.ts#L212) |
| 3 | apps Craft: os arquivos de cada sistema, o recomendado primeiro, e só nomes exatos | Unidade | [desktop-install.test.ts:224](../../tests/desktop-install.test.ts#L224) |
| 4 | download Craft: lista os 16 apps e mostra o que seria baixado | Integração | [desktop-install.test.ts:279](../../tests/desktop-install.test.ts#L279) |
| 5 | download Craft: o digest do GitHub confere e a pasta é mostrada | Integração | [desktop-install.test.ts:290](../../tests/desktop-install.test.ts#L290) |
| 6 | download Craft: o SHA256SUMS.txt é usado quando não há digest | Integração | [desktop-install.test.ts:301](../../tests/desktop-install.test.ts#L301) |
| 7 | download Craft: sem digest e sem checksum listado, recusa antes do diálogo | Integração | [desktop-install.test.ts:307](../../tests/desktop-install.test.ts#L307) |
| 8 | download Craft: um hash que não confere remove o arquivo | Integração | [desktop-install.test.ts:315](../../tests/desktop-install.test.ts#L315) |
| 9 | download Craft: erros do GitHub e falta de rede dizem o que fazer | Integração | [desktop-install.test.ts:321](../../tests/desktop-install.test.ts#L321) |
| 10 | download Craft: sem arquivo para este sistema, e nomes inseguros são ignorados | Integração | [desktop-install.test.ts:331](../../tests/desktop-install.test.ts#L331) |
| 11 | download Craft: no Fedora se oferece rpm primeiro, AppImage depois, nunca deb nem nomes desconhecidos | Integração | [desktop-install.test.ts:337](../../tests/desktop-install.test.ts#L337) |
| 12 | download Craft: uma versão mais nova depois da revisão, e um diálogo cancelado | Integração | [desktop-install.test.ts:356](../../tests/desktop-install.test.ts#L356) |
| 13 | download Craft: a URL é montada pelo Moki, a extensão é acrescentada, uma gravação que falha não deixa nada | Integração | [desktop-install.test.ts:366](../../tests/desktop-install.test.ts#L366) |

### Settings

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | Settings › General: the pictures folder, the export folder and the language of new projects | Integração | [desktop-projects.test.ts:526](../../tests/desktop-projects.test.ts#L526) |
| 2 | preferences: defaults, valid values kept, invalid ones refused, bad file ignored | Unidade | [preferences.test.ts:9](../../tests/preferences.test.ts#L9) |

### Notificações

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | avisos: as execuções de um projeto avisam uma vez por mudança, com o som do tipo; projeto desligado e tipo desligado não avisam | Integração | [desktop-projects.test.ts:658](../../tests/desktop-projects.test.ts#L658) |
| 2 | avisos: a primeira olhada só registra; cada fim, espera ou falha nova vira aviso uma vez | Unidade | [notify.test.ts:14](../../tests/notify.test.ts#L14) |
| 3 | avisos: um tipo desligado, ou um projeto desligado, não avisa; os outros mantêm seus sons | Unidade | [notify.test.ts:32](../../tests/notify.test.ts#L32) |
| 4 | avisos: só ficam ocultos quando a janela em foco mostra aquele mesmo chat ou execução do projeto | Unidade | [notify.test.ts:40](../../tests/notify.test.ts#L40) |

### Diagrams

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | revisões de diagramas e comentários antigos de HTML reabrem do mesmo armazenamento, sem alterar os fontes | Integração | [diagram-comments.test.ts:23](../../tests/diagram-comments.test.ts#L23) |
| 2 | as conversas do diagrama preservam autor, âncora original e datas em edições, respostas, cores e resolução | Integração | [diagram-comments.test.ts:37](../../tests/diagram-comments.test.ts#L37) |
| 3 | mudanças no fonte mantêm todas as âncoras da revisão, e a visualização salva registra o fonte atual à parte | Integração | [diagram-comments.test.ts:52](../../tests/diagram-comments.test.ts#L52) |
| 4 | registros só de visualização reabrem, acompanham renomeações de arquivo e pasta e sobrevivem à remoção do último comentário | Integração | [diagram-comments.test.ts:67](../../tests/diagram-comments.test.ts#L67) |
| 5 | as APIs de HTML e de diagrama recusam as âncoras uma da outra e nunca editam outro tipo de revisão | Integração | [diagram-comments.test.ts:82](../../tests/diagram-comments.test.ts#L82) |
| 6 | os contratos do diagrama recusam hashes, coordenadas, regiões, cores, valores de resolução e limites de visualização malformados | Integração | [diagram-comments.test.ts:97](../../tests/diagram-comments.test.ts#L97) |
| 7 | a visualização e as âncoras gravadas contêm só o contrato revisado, sem fonte nem rascunhos enviados por quem chama | Integração | [diagram-comments.test.ts:112](../../tests/diagram-comments.test.ts#L112) |
| 8 | os limites antigos de comentários e respostas também protegem as revisões de diagramas, e dados gravados malformados não são substituídos | Integração | [diagram-comments.test.ts:123](../../tests/diagram-comments.test.ts#L123) |
| 9 | extensões de diagrama aparecem como fonte somente leitura, e ler um arquivo nunca chama um renderizador | Integração | [diagram-render.test.ts:37](../../tests/diagram-render.test.ts#L37) |
| 10 | as configurações do Kroki ficam no seu projeto, e enviar o fonte para fora exige consentimento explícito com HTTPS | Integração | [diagram-render.test.ts:63](../../tests/diagram-render.test.ts#L63) |
| 11 | o Kroki recebe por POST só fonte sintético nas quatro rotas SVG fixas, com respostas de tamanho limitado | Integração | [diagram-render.test.ts:83](../../tests/diagram-render.test.ts#L83) |
| 12 | redirecionamentos, respostas que não são SVG, corpos grandes, erros HTTP e tempo esgotado falham sem alternativa | Integração | [diagram-render.test.ts:102](../../tests/diagram-render.test.ts#L102) |
| 13 | carregadores de recursos no fonte são recusados antes de renderizar, e o Mermaid local não faz chamada HTTP | Integração | [diagram-render.test.ts:125](../../tests/diagram-render.test.ts#L125) |
| 14 | a exportação SVG aceita primitivas de desenho e referências locais, mas recusa XML ativo, CSS e namespaces | Integração | [diagram-render.test.ts:145](../../tests/diagram-render.test.ts#L145) |
| 15 | exportar e copiar validam PNGs e SVGs, usam destinos nativos e preservam o fonte | Integração | [diagram-render.test.ts:155](../../tests/diagram-render.test.ts#L155) |
| 16 | o serviço de diagramas limita renderizações simultâneas no Kroki e libera as vagas ao terminar | Integração | [diagram-render.test.ts:184](../../tests/diagram-render.test.ts#L184) |
| 17 | um arquivo Excalidraw abre como desenho e só uma cena pode ser salva de volta | Integração | [diagram-render.test.ts:200](../../tests/diagram-render.test.ts#L200) |
| 18 | ajustar e dar zoom manual no diagrama respeitam a faixa de ampliação suportada | Unidade | [diagram-viewport.test.ts:5](../../tests/diagram-viewport.test.ts#L5) |
| 19 | o zoom em volta do cursor preserva as coordenadas normalizadas do diagrama | Unidade | [diagram-viewport.test.ts:18](../../tests/diagram-viewport.test.ts#L18) |
| 20 | os comentários do diagrama usam limites normalizados, sem depender da posição da visualização | Unidade | [diagram-viewport.test.ts:30](../../tests/diagram-viewport.test.ts#L30) |

### Math graphs

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | formulas: $…$ in a line and $$…$$ on their lines are drawn as MathML, on screen and in the PDF | Unidade | [math-formulas.test.ts:14](../../tests/math-formulas.test.ts#L14) |
| 2 | formulas: money, an escaped \$ and code stay text | Unidade | [math-formulas.test.ts:22](../../tests/math-formulas.test.ts#L22) |
| 3 | formulas: no link or HTML gets out of a formula, and an error shows its source | Unidade | [math-formulas.test.ts:29](../../tests/math-formulas.test.ts#L29) |
| 4 | formulas: the formatted editor reads them as formulas and writes the same LaTeX back | Unidade | [math-formulas.test.ts:35](../../tests/math-formulas.test.ts#L35) |
| 5 | formulas: doc-check points to a formula KaTeX cannot read | Unidade | [math-formulas.test.ts:47](../../tests/math-formulas.test.ts#L47) |
| 6 | formulas: the installer carries KaTeX for the PDF export, which runs outside the app bundle | Unidade | [math-formulas.test.ts:52](../../tests/math-formulas.test.ts#L52) |
| 7 | math expressions: precedence, powers to the right, minus below the power, implicit products | Unidade | [math.test.ts:10](../../tests/math.test.ts#L10) |
| 8 | math expressions: text that is not mathematics is refused, never run | Unidade | [math.test.ts:26](../../tests/math.test.ts#L26) |
| 9 | math expressions: LaTeX for the formulas panel | Unidade | [math.test.ts:35](../../tests/math.test.ts#L35) |
| 10 | math scene: the mathematics of each object is computed | Unidade | [math.test.ts:57](../../tests/math.test.ts#L57) |
| 11 | math scene: bad objects are named and skipped, the rest still draws | Unidade | [math.test.ts:71](../../tests/math.test.ts#L71) |
| 12 | math scene: removing a point removes what is built on it; ids and the written block | Unidade | [math.test.ts:82](../../tests/math.test.ts#L82) |
| 13 | math render: an SVG with escaped text, round circles and the object under the pointer | Unidade | [math.test.ts:90](../../tests/math.test.ts#L90) |
| 14 | math editor input: points, named functions, y = ... and plain expressions | Unidade | [math.test.ts:103](../../tests/math.test.ts#L103) |
| 15 | math editor input: constructions by name, Portuguese function names, updates reported | Unidade | [math.test.ts:123](../../tests/math.test.ts#L123) |
| 16 | math fit: circles whole and the telling points of a function, not only points | Unidade | [math.test.ts:143](../../tests/math.test.ts#L143) |
| 17 | math formulas: listed under the graph only when the block asks, escaped and in colour | Unidade | [math.test.ts:151](../../tests/math.test.ts#L151) |
| 18 | math render: a polygon in progress is drawn dashed, its first corner ringed | Unidade | [math.test.ts:168](../../tests/math.test.ts#L168) |
| 19 | math 3D expressions: y and t only where they belong; the 2D graph keeps only x | Unidade | [math3d.test.ts:11](../../tests/math3d.test.ts#L11) |
| 20 | math 3D planes: typed equations, three points, the normal | Unidade | [math3d.test.ts:18](../../tests/math3d.test.ts#L18) |
| 21 | math 3D scene: bad objects are named and skipped; vectors, curves and surfaces described | Unidade | [math3d.test.ts:31](../../tests/math3d.test.ts#L31) |
| 22 | math 3D projection: front, top and a turned view put points where they belong, never mirrored | Unidade | [math3d.test.ts:49](../../tests/math3d.test.ts#L49) |
| 23 | math 3D render: surface cells, plane cut by the box, holes where the function does not exist, escaped text | Unidade | [math3d.test.ts:61](../../tests/math3d.test.ts#L61) |
| 24 | math 3D editor input: points, surfaces, vectors, planes and curves by name | Unidade | [math3d.test.ts:80](../../tests/math3d.test.ts#L80) |
| 25 | math reader: 2D and 3D blocks told apart, the same SVG for the document and the PDF | Unidade | [math3d.test.ts:96](../../tests/math3d.test.ts#L96) |

### Routines

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | a próxima execução diária é às 08:00 naquele fuso, inclusive no horário de verão | Unidade | [routines.test.ts:52](../../tests/routines.test.ts#L52) |
| 2 | um horário perdido roda uma vez; "pular" e "próxima" ainda rodam um horário em dia | Unidade | [routines.test.ts:56](../../tests/routines.test.ts#L56) |
| 3 | dias da semana, fim de mês e intervalos usam os valores configurados | Unidade | [routines.test.ts:65](../../tests/routines.test.ts#L65) |
| 4 | a primeira leitura é a linha de base; conteúdo idêntico conta como inalterado | Unidade | [routines.test.ts:70](../../tests/routines.test.ts#L70) |
| 5 | um item alterado inicia a IA em segundo plano e só fica para revisão depois da análise entregue | Integração | [routines.test.ts:77](../../tests/routines.test.ts#L77) |
| 6 | fechar uma notificação remove somente aquele aviso | Integração | [routines.test.ts:104](../../tests/routines.test.ts#L104) |
| 7 | as preferências de aviso interno e do sistema são independentes | Integração | [routines.test.ts:116](../../tests/routines.test.ts#L116) |
| 8 | trocar de workspace interrompe a verificação sem gravar no outro workspace | Integração | [routines.test.ts:128](../../tests/routines.test.ts#L128) |
| 9 | uma edição feita durante uma leitura agendada é preservada | Integração | [routines.test.ts:144](../../tests/routines.test.ts#L144) |
| 10 | um limite de IA zero é mantido e impede iniciar a IA sem perder a mudança | Integração | [routines.test.ts:153](../../tests/routines.test.ts#L153) |
| 11 | um conflito no segundo arquivo deixa os dois arquivos intactos | Integração | [routines.test.ts:164](../../tests/routines.test.ts#L164) |
| 12 | as mudanças exatas revisadas podem ser aplicadas, inclusive texto vazio; o registro não vira outra proposta | Integração | [routines.test.ts:177](../../tests/routines.test.ts#L177) |
| 13 | ids de proposta inválidos e arquivos executáveis como destino são recusados | Integração | [routines.test.ts:189](../../tests/routines.test.ts#L189) |
| 14 | uma análise que falhou não pode virar proposta aprovável | Integração | [routines.test.ts:200](../../tests/routines.test.ts#L200) |
| 15 | arquivar mantém o histórico e tira a rotina da lista de ativas | Integração | [routines.test.ts:208](../../tests/routines.test.ts#L208) |
| 16 | uma aplicação de arquivos interrompida retoma pelo registro sem repetir gravações | Integração | [routines.test.ts:216](../../tests/routines.test.ts#L216) |
| 17 | um erro da ferramenta MCP é uma leitura que falhou e nunca vira linha de base | Integração | [routines.test.ts:230](../../tests/routines.test.ts#L230) |
| 18 | uma consulta acompanha todos os registros que devolve (novos, alterados e removidos), com o nome do projeto nos parâmetros | Integração | [routines.test.ts:238](../../tests/routines.test.ts#L238) |
| 19 | uma fonte de pasta mostra arquivos novos, editados e apagados e recusa caminhos fora do projeto | Integração | [routines.test.ts:256](../../tests/routines.test.ts#L256) |
| 20 | uma fonte de arquivos acompanha só os arquivos que ela cita | Integração | [routines.test.ts:274](../../tests/routines.test.ts#L274) |
| 21 | JSON MCP e envelopes válidos do Azure DevOps continuam sendo dados, inclusive textos que parecem instruções | Integração | [routines.test.ts:288](../../tests/routines.test.ts#L288) |
| 22 | um envelope MCP desconhecido, divergente ou truncado nunca é extraído como JSON | Integração | [routines.test.ts:298](../../tests/routines.test.ts#L298) |
| 23 | uma query hierárquica do Azure lê itens sem repetições e detecta revisões, entradas e saídas | Integração | [routines.test.ts:311](../../tests/routines.test.ts#L311) |
| 24 | as pontas das relações da query hierárquica são deduplicadas em lotes limitados de itens | Integração | [routines.test.ts:342](../../tests/routines.test.ts#L342) |
| 25 | um lote de itens incompleto ou inválido não pode substituir a última referência bem-sucedida | Integração | [routines.test.ts:357](../../tests/routines.test.ts#L357) |
| 26 | a falha de um lote posterior nunca registra uma referência inicial parcial | Integração | [routines.test.ts:382](../../tests/routines.test.ts#L382) |
| 27 | árvores vazias são válidas; referências inválidas e limites de query atingidos interrompem antes de ler os itens | Integração | [routines.test.ts:398](../../tests/routines.test.ts#L398) |
| 28 | resultados planos e campos avançados explícitos preservam sua interpretação existente | Integração | [routines.test.ts:418](../../tests/routines.test.ts#L418) |
| 29 | mudar de workspace durante a leitura dos detalhes interrompe antes do próximo lote | Integração | [routines.test.ts:432](../../tests/routines.test.ts#L432) |
| 30 | one check, one notification and one update report: each item before and after, field by field | Integração | [routines.test.ts:450](../../tests/routines.test.ts#L450) |
| 31 | routines live in the hidden .routines/ folder; an older routines/ folder is moved there as it is | Integração | [routines.test.ts:499](../../tests/routines.test.ts#L499) |

### Word open outside Moki

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | Word documents and pictures are reached only inside the project | Unidade | [word-live.test.ts:23](../../tests/word-live.test.ts#L23) |
| 2 | operations are checked before Word sees them | Unidade | [word-live.test.ts:36](../../tests/word-live.test.ts#L36) |
| 3 | the open documents listed are the project's; reading and changing name the real file | Unidade | [word-live.test.ts:47](../../tests/word-live.test.ts#L47) |
| 4 | Word's refusals say what to do, and that nothing changed | Unidade | [word-live.test.ts:63](../../tests/word-live.test.ts#L63) |
| 5 | one script for every call, with the data apart from it | Unidade | [word-live.test.ts:74](../../tests/word-live.test.ts#L74) |

## Testes de interface

Rodam com `npm run test:ui`. Cada área é um bloco de `tests/ui/app.spec.ts`; os cenários dela rodam em ordem, na mesma janela.

###  (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | o Moki restaura as abas de documentos, o modo ativo e a rolagem depois de sair, recarregar e apagar um arquivo | Interface | [ui/app.spec.ts:111](../../tests/ui/app.spec.ts#L111) |
| 2 | o Moki restaura a rolagem depois que as páginas do PDF carregam de forma assíncrona | Interface | [ui/app.spec.ts:184](../../tests/ui/app.spec.ts#L184) |
| 3 | as notas rápidas do Moki continuam disponíveis sobre um projeto, a barra lateral recolhida e as configurações, sem trocar a tela atual | Interface | [ui/app.spec.ts:211](../../tests/ui/app.spec.ts#L211) |
| 4 | as confirmações com o tema do Moki esperam uma decisão, prendem o foco e preservam o arquivo quando canceladas | Interface | [ui/app.spec.ts:293](../../tests/ui/app.spec.ts#L293) |
| 5 | os diálogos do Moki seguem todas as paletas nos dois modos e atualizam um caderno já aberto | Interface | [ui/app.spec.ts:357](../../tests/ui/app.spec.ts#L357) |

### Configurações (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | Templates rola e os controles dela têm o mesmo tamanho | Interface | [ui/app.spec.ts:440](../../tests/ui/app.spec.ts#L440) |
| 2 | um logo escolhido aparece no formulário e na prévia | Interface | [ui/app.spec.ts:462](../../tests/ui/app.spec.ts#L462) |
| 3 | um texto de marca d'água aparece na página de prévia | Interface | [ui/app.spec.ts:471](../../tests/ui/app.spec.ts#L471) |
| 4 | templates são uma lista: um novo, marcado com um projeto, vale só para ele | Interface | [ui/app.spec.ts:476](../../tests/ui/app.spec.ts#L476) |
| 5 | Skills é uma lista como as outras abas: abas de filtro, busca, um detalhe; Adicionar skill tem página própria | Interface | [ui/app.spec.ts:499](../../tests/ui/app.spec.ts#L499) |
| 6 | um agente mostra o que precisa e entrega; a sua cópia edita isso, incluindo MCPs e IA | Interface | [ui/app.spec.ts:523](../../tests/ui/app.spec.ts#L523) |
| 7 | o seu agente: descrição e instruções em campos de texto, skills buscadas e acrescentadas, um Salvar só; as tags dizem a quais projetos ele chega | Interface | [ui/app.spec.ts:549](../../tests/ui/app.spec.ts#L549) |
| 8 | uma operação liga agentes com setas: aprovação, qual saída responde qual entrada, salva na lista | Interface | [ui/app.spec.ts:598](../../tests/ui/app.spec.ts#L598) |

### Tags (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | uma tag de projeto traz o outro projeto para o contexto da atividade | Interface | [ui/app.spec.ts:740](../../tests/ui/app.spec.ts#L740) |
| 2 | o ES traduz o seletor de workspace e o resto do app, sobrevive ao recarregar e mantém o EN e o PT-BR funcionando | Interface | [ui/app.spec.ts:766](../../tests/ui/app.spec.ts#L766) |

### Workspaces (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | o app abre na escolha de workspace; um workspace novo abre vazio e dá para voltar ao anterior | Interface | [ui/app.spec.ts:832](../../tests/ui/app.spec.ts#L832) |
| 2 | um projeto oculto só é excluído de vez depois de digitar delete | Interface | [ui/app.spec.ts:892](../../tests/ui/app.spec.ts#L892) |
| 3 | criar um projeto abre direto, sem configuração nem planejamento por IA | Interface | [ui/app.spec.ts:915](../../tests/ui/app.spec.ts#L915) |
| 4 | uma nota avulsa é criada pela barra fixa; as notas salvas abrem no app e nas abas do caderno | Interface | [ui/app.spec.ts:930](../../tests/ui/app.spec.ts#L930) |

### Árvore do projeto (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | o clique direito num item da árvore copia o caminho completo dele | Interface | [ui/app.spec.ts:995](../../tests/ui/app.spec.ts#L995) |
| 2 | o menu ⋯ cria um arquivo que abre pronto para escrever, e uma pasta na raiz do projeto | Interface | [ui/app.spec.ts:1005](../../tests/ui/app.spec.ts#L1005) |
| 3 | the sidebar is in blocks: Moki folders, a line, then the folders made here and loose files, then Notes and the MCPs; the Operations card is in the project panel | Interface | [ui/app.spec.ts:1041](../../tests/ui/app.spec.ts#L1041) |
| 4 | a barra lateral de arquivos redimensiona, recolhe e lembra a largura dela independentemente do painel da direita | Interface | [ui/app.spec.ts:1093](../../tests/ui/app.spec.ts#L1093) |
| 5 | uma pasta vinculada aparece primeiro na árvore, ao vivo, com Abrir na IDE; os arquivos dela abrem no app | Interface | [ui/app.spec.ts:1148](../../tests/ui/app.spec.ts#L1148) |
| 6 | digitar / numa nota lista os comandos de formatação; um checklist continua no Enter | Interface | [ui/app.spec.ts:1176](../../tests/ui/app.spec.ts#L1176) |
| 7 | a estrela transforma uma nota numa favorita dourada, a primeira da pasta de notas | Interface | [ui/app.spec.ts:1221](../../tests/ui/app.spec.ts#L1221) |
| 8 | uma nota do projeto abre dentro do app, e no caderno dele com cada nota do projeto como uma aba | Interface | [ui/app.spec.ts:1253](../../tests/ui/app.spec.ts#L1253) |

### Operações num projeto (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | uma operação é iniciada pelo formulário e avança conforme cada agente entrega os arquivos | Interface | [ui/app.spec.ts:1335](../../tests/ui/app.spec.ts#L1335) |
| 2 | uma operação começa pelo cartão do assistente: os passos mantêm o agente e cada IA é trocada com a mesma escolha | Interface | [ui/app.spec.ts:1438](../../tests/ui/app.spec.ts#L1438) |
| 3 | o resultado escolhe a seta: rejected vai para o fixer e volta para a revisão; sem resultado válido, pergunta ao usuário | Interface | [ui/app.spec.ts:1462](../../tests/ui/app.spec.ts#L1462) |

### Terminais que continuam fora do projeto (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | sair do projeto não fecha o terminal dele; abrir o projeto de novo traz a aba de volta | Interface | [ui/app.spec.ts:1523](../../tests/ui/app.spec.ts#L1523) |
| 2 | o + das abas abre categorias no lugar; Arquivo cria uma planilha vazia na Entrada e a mostra | Interface | [ui/app.spec.ts:1546](../../tests/ui/app.spec.ts#L1546) |
| 3 | o menu + fica dentro da janela quando o + está na borda direita, em todos os níveis | Interface | [ui/app.spec.ts:1568](../../tests/ui/app.spec.ts#L1568) |
| 4 | o menu + oferece os apps ArtCraft: 16 apps, o lançador primeiro e um botão Baixar para cada um | Interface | [ui/app.spec.ts:1595](../../tests/ui/app.spec.ts#L1595) |

### Lista de servidores MCP (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | um servidor fica global ou é dado a projetos escolhidos a partir da linha dele | Interface | [ui/app.spec.ts:1631](../../tests/ui/app.spec.ts#L1631) |
| 2 | um servidor HTTP aceita um cliente OAuth opcional (id e porta de retorno) em Headers, salvo sem nenhum segredo | Interface | [ui/app.spec.ts:1668](../../tests/ui/app.spec.ts#L1668) |

### Comentários em PDF (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | todo controle da barra de ferramentas do PDF tem a mesma altura | Interface | [ui/app.spec.ts:1773](../../tests/ui/app.spec.ts#L1773) |
| 2 | an area dragged on a page is marked without a comment: no card, its icon in the left margin of the page | Interface | [ui/app.spec.ts:1786](../../tests/ui/app.spec.ts#L1786) |
| 3 | uma seleção é comentada direto na página; o comentário fica ao lado, ligado por uma linha | Interface | [ui/app.spec.ts:1822](../../tests/ui/app.spec.ts#L1822) |
| 4 | notas podem ser inseridas entre páginas do PDF, editadas e restauradas | Interface | [ui/app.spec.ts:1882](../../tests/ui/app.spec.ts#L1882) |
| 5 | um arquivo .md abre no editor e é comentado ali; o comentário fica dentro do arquivo, invisível para outros leitores | Interface | [ui/app.spec.ts:1962](../../tests/ui/app.spec.ts#L1962) |
| 6 | a edição visual de Markdown mantém títulos, negrito, listas e quebras de linha do Windows | Interface | [ui/app.spec.ts:2023](../../tests/ui/app.spec.ts#L2023) |
| 7 | a edição visual preserva o espaçamento original e os comentários quando um título encosta numa lista | Interface | [ui/app.spec.ts:2051](../../tests/ui/app.spec.ts#L2051) |
| 8 | a edição visual preserva títulos e lista adjacentes com quebras de linha do Windows | Interface | [ui/app.spec.ts:2074](../../tests/ui/app.spec.ts#L2074) |
| 9 | o visualizador nativo tem ícone e as propriedades do PDF continuam visíveis e são salvas | Interface | [ui/app.spec.ts:2086](../../tests/ui/app.spec.ts#L2086) |

### Atividades (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | uma atividade nova é criada em Configurações, marcada com estrela, e aparece primeiro ao abrir a ferramenta de IA | Interface | [ui/app.spec.ts:2142](../../tests/ui/app.spec.ts#L2142) |
| 2 | atividades só de texto exigem um pedido e o mantêm na edição | Interface | [ui/app.spec.ts:2169](../../tests/ui/app.spec.ts#L2169) |
| 3 | várias skills sobrevivem ao salvar e reabrir, e o pedido preparado inclui todas | Interface | [ui/app.spec.ts:2189](../../tests/ui/app.spec.ts#L2189) |
| 4 | um agente pode ser criado com instruções e sem skills | Interface | [ui/app.spec.ts:2214](../../tests/ui/app.spec.ts#L2214) |

### Configurações sem projeto (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | Skills lista as skills do Moki; sem projeto, só o envio de skills adiciona (para todos os projetos) | Interface | [ui/app.spec.ts:2247](../../tests/ui/app.spec.ts#L2247) |

### Favoritos (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | agentes, operações, templates e skills são marcados com estrela pelo card e aparecem primeiro | Interface | [ui/app.spec.ts:2293](../../tests/ui/app.spec.ts#L2293) |

### Minhas IAs e o painel do projeto (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | a IA padrão é definida em Minhas IAs e uma atividade que escolhe outra a mantém | Interface | [ui/app.spec.ts:2339](../../tests/ui/app.spec.ts#L2339) |
| 2 | um catálogo Chamar lista atividades, agentes, skills e operações por tipo | Interface | [ui/app.spec.ts:2376](../../tests/ui/app.spec.ts#L2376) |
| 3 | a busca do catálogo Chamar conta resultados por tipo e informa quando não encontra nada | Interface | [ui/app.spec.ts:2394](../../tests/ui/app.spec.ts#L2394) |
| 4 | o painel mostra o nome e a descrição do projeto; eles são editados nas configurações do projeto | Interface | [ui/app.spec.ts:2409](../../tests/ui/app.spec.ts#L2409) |
| 5 | um pedido de atividade aparece nas execuções e acompanha a execução registrada | Interface | [ui/app.spec.ts:2429](../../tests/ui/app.spec.ts#L2429) |
| 6 | chamar uma atividade mantém os arquivos obrigatórios, o agente opcional e as escolhas de destino | Interface | [ui/app.spec.ts:2462](../../tests/ui/app.spec.ts#L2462) |

### Painel de detalhes da execução (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | the Activities card shows only what is under way; the Operations card keeps its finished tab; the tree shows Deliveries | Interface | [ui/app.spec.ts:2483](../../tests/ui/app.spec.ts#L2483) |
| 2 | mostra só a atividade ou operação selecionada e distingue nomes de arquivo repetidos | Interface | [ui/app.spec.ts:2519](../../tests/ui/app.spec.ts#L2519) |

### Renomear na árvore (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | Renomear digita o nome sobre a linha, mantém a extensão, e a aba aberta acompanha com o texto | Interface | [ui/app.spec.ts:2610](../../tests/ui/app.spec.ts#L2610) |
| 2 | F2 inicia o renomear e Esc volta; um nome recusado é explicado sob a linha e o campo continua aberto | Interface | [ui/app.spec.ts:2648](../../tests/ui/app.spec.ts#L2648) |
| 3 | uma nota é renomeada pelo título: o arquivo dela, e os links para ele, continuam | Interface | [ui/app.spec.ts:2677](../../tests/ui/app.spec.ts#L2677) |
| 4 | o que mantém o nome mostra Renomear desativado, com o motivo embaixo; F2 ali explica o porquê | Interface | [ui/app.spec.ts:2691](../../tests/ui/app.spec.ts#L2691) |

### Renomear na tela inicial (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | uma nota avulsa é renomeada pelo menu de contexto, no lugar, sem mudar de posição na lista | Interface | [ui/app.spec.ts:2760](../../tests/ui/app.spec.ts#L2760) |
| 2 | uma nota de projeto é renomeada pelo título (F2), e o arquivo dela continua | Interface | [ui/app.spec.ts:2780](../../tests/ui/app.spec.ts#L2780) |
| 3 | um projeto ganha um novo nome; a pasta e o id continuam | Interface | [ui/app.spec.ts:2796](../../tests/ui/app.spec.ts#L2796) |

### Seleção no Markdown (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | selecionar desde o início não move nada: o botão Comentar flutua, desativado, com o motivo | Interface | [ui/app.spec.ts:2840](../../tests/ui/app.spec.ts#L2840) |
| 2 | uma seleção dentro de um parágrafo ainda é copiada com Ctrl+C; a caixa só abre pelo botão | Interface | [ui/app.spec.ts:2855](../../tests/ui/app.spec.ts#L2855) |
| 3 | o botão some quando a seleção some | Interface | [ui/app.spec.ts:2877](../../tests/ui/app.spec.ts#L2877) |

### Comentários no editor (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | o editor mostra os comentários ao lado do texto, ligados às palavras deles | Interface | [ui/app.spec.ts:2934](../../tests/ui/app.spec.ts#L2934) |
| 2 | texto com formatação dentro é comentado pelo editor e salvo na hora | Interface | [ui/app.spec.ts:2941](../../tests/ui/app.spec.ts#L2941) |
| 3 | a selection over two paragraphs can be commented or marked: one comment, its marks in each paragraph | Interface | [ui/app.spec.ts:2958](../../tests/ui/app.spec.ts#L2958) |
| 4 | um comentário é respondido, recolorido e apagado pelo editor; as palavras ficam | Interface | [ui/app.spec.ts:2973](../../tests/ui/app.spec.ts#L2973) |
| 5 | um comentário feito durante a edição salva as edições digitadas antes dele | Interface | [ui/app.spec.ts:2994](../../tests/ui/app.spec.ts#L2994) |

### Uma visão para o Markdown (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | Ctrl+E mostra o código Markdown editável como texto e permite copiá-lo inteiro | Interface | [ui/app.spec.ts:3052](../../tests/ui/app.spec.ts#L3052) |
| 2 | uma mudança feita fora do Moki durante a edição nunca é sobrescrita: manter a minha, ou ver a nova versão | Interface | [ui/app.spec.ts:3073](../../tests/ui/app.spec.ts#L3073) |
| 3 | todo arquivo abre editável no editor formatado, sem aviso, qualquer que seja seu conteúdo | Interface | [ui/app.spec.ts:3099](../../tests/ui/app.spec.ts#L3099) |
| 4 | um arquivo grande abre no código editável e o modo de leitura o mostra formatado | Interface | [ui/app.spec.ts:3109](../../tests/ui/app.spec.ts#L3109) |
| 5 | um clique em um link coloca o cursor ali; Ctrl+clique o abre | Interface | [ui/app.spec.ts:3118](../../tests/ui/app.spec.ts#L3118) |

### Tabelas no editor (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | linhas e colunas são adicionadas e removidas pelo balão da tabela, e salvas | Interface | [ui/app.spec.ts:3168](../../tests/ui/app.spec.ts#L3168) |
| 2 | a linha de cabeçalho não ganha uma linha acima nem pode ser apagada: uma tabela Markdown precisa dela | Interface | [ui/app.spec.ts:3195](../../tests/ui/app.spec.ts#L3195) |
| 3 | Tab na última célula adiciona uma linha; uma linha e depois a tabela são apagadas | Interface | [ui/app.spec.ts:3205](../../tests/ui/app.spec.ts#L3205) |

### Pedidos (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | the Activities card lists what is under way with the activity it came from and its scenario, never what is finished | Interface | [ui/app.spec.ts:3250](../../tests/ui/app.spec.ts#L3250) |
| 2 | an activity pinned in Call… comes first in the Activities card, calls the AI in one click, and is unpinned there | Interface | [ui/app.spec.ts:3261](../../tests/ui/app.spec.ts#L3261) |
| 3 | o Chamar do Moki cola no terminal de IA atual e espera o Enter | Interface | [ui/app.spec.ts:3287](../../tests/ui/app.spec.ts#L3287) |

### Padrões do projeto (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | as configurações abrem pelo menu do projeto e pelo painel, uma seção por tipo | Interface | [ui/app.spec.ts:3384](../../tests/ui/app.spec.ts#L3384) |
| 2 | um agente e uma skill padrão com instruções: uma nova IA assume o papel, usa a skill e espera | Interface | [ui/app.spec.ts:3400](../../tests/ui/app.spec.ts#L3400) |
| 3 | uma IA ainda pode abrir sem os padrões do projeto | Interface | [ui/app.spec.ts:3435](../../tests/ui/app.spec.ts#L3435) |
| 4 | uma atividade que não pede arquivos, como único padrão, começa sozinha; os padrões vêm primeiro no Chamar | Interface | [ui/app.spec.ts:3442](../../tests/ui/app.spec.ts#L3442) |
| 5 | atividades e modelos são vinculados aqui ou nas configurações do workspace, as mesmas tags vistas dos dois lados | Interface | [ui/app.spec.ts:3459](../../tests/ui/app.spec.ts#L3459) |
| 6 | trazer para este projeto: um envio é separado por tipo, vinculado aqui e marcado nas configurações do workspace | Interface | [ui/app.spec.ts:3500](../../tests/ui/app.spec.ts#L3500) |

### Grupos de abas e visões divididas (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | cada IA abre o próprio grupo; um grupo é renomeado e colorido como um grupo de abas do navegador | Interface | [ui/app.spec.ts:3574](../../tests/ui/app.spec.ts#L3574) |
| 2 | uma entrega da execução de um terminal abre no grupo dele sozinha, marcada como nova, sem tomar a tela | Interface | [ui/app.spec.ts:3600](../../tests/ui/app.spec.ts#L3600) |
| 3 | a tela se divide: cada visão tem o próprio grupo e as próprias abas; uma aba é arrastada para a outra visão | Interface | [ui/app.spec.ts:3619](../../tests/ui/app.spec.ts#L3619) |
| 4 | uma nota no topo (sobre as Configurações) é redimensionada pelo canto inferior direito | Interface | [ui/app.spec.ts:3643](../../tests/ui/app.spec.ts#L3643) |
| 5 | com muitas abas, só as abas rolam: os botões de dividir e Novo ficam fixos no fim, do mesmo tamanho | Interface | [ui/app.spec.ts:3660](../../tests/ui/app.spec.ts#L3660) |
| 6 | configuração de rotinas: navegação intuitiva, agendas completas e formulário responsivo | Interface | [ui/app.spec.ts:3705](../../tests/ui/app.spec.ts#L3705) |
| 7 | avisos de rotinas: abrir uma proposta nunca a aplica, e mudanças exatas pedem confirmação | Interface | [ui/app.spec.ts:3792](../../tests/ui/app.spec.ts#L3792) |
| 8 | routine update report: one notification opens the items before and after, and starts the update activity | Interface | [ui/app.spec.ts:3838](../../tests/ui/app.spec.ts#L3838) |
| 9 | markers: set in Settings in the person language, put on a comment as the prefix of its text, kept when it is edited | Interface | [ui/app.spec.ts:3893](../../tests/ui/app.spec.ts#L3893) |
| 10 | markers over several paragraphs: one selection marks them all, and one area surrounds them with the icon in its corner | Interface | [ui/app.spec.ts:3987](../../tests/ui/app.spec.ts#L3987) |
| 11 | templates: enviar um arquivo-base, vê-lo na lista e dizer à IA o que seguir | Interface | [ui/app.spec.ts:4040](../../tests/ui/app.spec.ts#L4040) |

### Renderização (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | Minhas IAs distribui os cartões pela largura disponível | Interface | [ui/diagrams.spec.ts:59](../../tests/ui/diagrams.spec.ts#L59) |
| 2 | o Mermaid local tem zoom, movimento com a mão e conversas por região que persistem, sem alterar o fonte | Interface | [ui/diagrams.spec.ts:77](../../tests/ui/diagrams.spec.ts#L77) |
| 3 | um Kroki local configurado renderiza cada formato, e o SVG devolvido é limpo | Interface | [ui/diagrams.spec.ts:149](../../tests/ui/diagrams.spec.ts#L149) |
| 4 | links do projeto navegam por títulos, comentários Markdown e PDF, páginas e menções sem reescrever as fontes | Interface | [ui/internal-links.spec.ts:13](../../tests/ui/internal-links.spec.ts#L13) |
| 5 | um Markdown escrito pela IA abre no editor formatado, preserva o que não desenha e salva só o parágrafo alterado | Interface | [ui/md-edit.spec.ts:84](../../tests/ui/md-edit.spec.ts#L84) |
| 6 | um Markdown grande abre no código editável com um aviso explicando o motivo | Interface | [ui/md-edit.spec.ts:117](../../tests/ui/md-edit.spec.ts#L117) |
| 7 | um arquivo alterado fora do Moki durante a edição mostra o aviso de conflito e suas duas opções | Interface | [ui/md-edit.spec.ts:135](../../tests/ui/md-edit.spec.ts#L135) |
| 8 | selected text is formatted from the selection bubble, next to Comment | Interface | [ui/md-edit.spec.ts:170](../../tests/ui/md-edit.spec.ts#L170) |
| 9 | a callout reads as a panel and a chart block is drawn in the formatted editor; the file keeps both as written | Interface | [ui/md-edit.spec.ts:187](../../tests/ui/md-edit.spec.ts#L187) |

### Atividades e execuções (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | Deliveries lists only the files a run delivered: this run listed none, so nothing of it shows | Interface | [ui/hudson.spec.ts:55](../../tests/ui/hudson.spec.ts#L55) |
| 2 | Hudson propõe, a pessoa desmarca um item e somente as ações mantidas são aplicadas | Interface | [ui/hudson.spec.ts:62](../../tests/ui/hudson.spec.ts#L62) |

### Notas (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | melhorar a escrita é uma sugestão: mostra as diferenças e só Aceitar altera a nota | Interface | [ui/note-assist.spec.ts:71](../../tests/ui/note-assist.spec.ts#L71) |
| 2 | a pesquisa acrescenta sua seção ao fim da nota quando aceita | Interface | [ui/note-assist.spec.ts:96](../../tests/ui/note-assist.spec.ts#L96) |
| 3 | nota avulsa: renomeia o título no cabeçalho junto do projeto de destino, sem campo de título nem lápis de código | Interface | [ui/note-assist.spec.ts:107](../../tests/ui/note-assist.spec.ts#L107) |

### Projetos (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | fases de execução são botões separados e o mais não é uma delas | Interface | [ui/notes-layout.spec.ts:69](../../tests/ui/notes-layout.spec.ts#L69) |
| 2 | the Notes section of a project is resized on its top edge, within bounds, and keeps its height | Interface | [ui/notes-layout.spec.ts:77](../../tests/ui/notes-layout.spec.ts#L77) |
| 3 | with more tabs than fit, discreet arrows at the row ends scroll it, only on the side with hidden tabs | Interface | [ui/notes-layout.spec.ts:105](../../tests/ui/notes-layout.spec.ts#L105) |
| 4 | a code file opens read-only with IDE colors and line numbers; a line is selected for "Open in the IDE" | Interface | [ui/notes-layout.spec.ts:132](../../tests/ui/notes-layout.spec.ts#L132) |
| 5 | seções da tela inicial mantêm os títulos e rolam de forma independente | Interface | [ui/notes-layout.spec.ts:194](../../tests/ui/notes-layout.spec.ts#L194) |
| 6 | a nota formatada pode ser editada com o título ao lado do projeto de destino | Interface | [ui/notes-layout.spec.ts:219](../../tests/ui/notes-layout.spec.ts#L219) |

### Abrir ferramentas de IA (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | uma captura colada no terminal de IA é salva e seu caminho digitado; colagem de texto continua sendo texto | Interface | [ui/terminal-images.spec.ts:48](../../tests/ui/terminal-images.spec.ts#L48) |
| 2 | arrastar um arquivo da árvore para o terminal de IA digita seu caminho completo, sem copiá-lo | Interface | [ui/terminal-images.spec.ts:77](../../tests/ui/terminal-images.spec.ts#L77) |

### Documentação (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | tela do projeto com uma história aberta no editor | Interface | [ui/wiki-shots.spec.ts:128](../../tests/ui/wiki-shots.spec.ts#L128) |
| 2 | Chamar: uma lista de atividades, agentes, skills e operações | Interface | [ui/wiki-shots.spec.ts:136](../../tests/ui/wiki-shots.spec.ts#L136) |
| 3 | nota com sugestão de um assistente rápido | Interface | [ui/wiki-shots.spec.ts:144](../../tests/ui/wiki-shots.spec.ts#L144) |
| 4 | Hudson organizando os arquivos deixados por uma execução | Interface | [ui/wiki-shots.spec.ts:158](../../tests/ui/wiki-shots.spec.ts#L158) |

### Voz no chat (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | o microfone pergunta antes de baixar o modelo; o alto-falante lê o texto de uma resposta e para | Interface | [ui/voice.spec.ts:12](../../tests/ui/voice.spec.ts#L12) |

### Editores de documentos (UI)

| # | Cenário | Tipo | Onde |
|---|---|---|---|
| 1 | edição e comentários Office nativos, HTML executável isolado e atalho da IDE na barra fixa funcionam no app | Interface | [ui/workspace-features.spec.ts:38](../../tests/ui/workspace-features.spec.ts#L38) |
