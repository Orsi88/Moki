# Receitas de operação

Desenhos prontos para **Configurações › Operações**. Para montar uma, siga as tabelas dela: adicione os passos, desenhe as setas com o tipo (Direta ou Aprovação), o mapeamento e o resultado indicados e depois vincule a operação a um projeto. Como as operações funcionam: [agents.md › Multi-agent operations](../agents.md#multi-agent-operations).

Os agentes abaixo já declaram o que precisam (entradas), o que entregam (saídas) e os resultados com que terminam, para as setas poderem seguir caminhos diferentes. Dentro de uma operação, eles usam a pasta do run da operação e mantêm os próprios pontos de aprovação ([protocolo de persistência](../../core/persistence-protocol.md#inside-a-multi-agent-operation)).

## Pente-fino — revisão de MF com o time

O revisor de rodadas revisa a MF, o Wiggins publica nela cada rodada de dúvidas, o analista lê as respostas (matriz devolvida ou comentários) até tudo estar definido, e o Wiggins publica o relatório final.

```mermaid
flowchart LR
  S1["s1 · irene · revisa"] -->|"matrix-ready ou pending · Aprovação"| S2["s2 · wiggins · publica a rodada"]
  S2 -->|"published · Aprovação: o time respondeu"| S1
  S1 -->|"report-ready · Aprovação"| S3["s3 · wiggins · publica o relatório"]
```

| Passo | Agente | O que acontece |
|---|---|---|
| s1 (início) | `irene` | Na primeira vez: lê a MF (número ou URL), faz a revisão estática, a entrevista (uma pergunta por vez, no terminal dele), a validação cruzada, o G1 e a matriz; prepara `publication-round-1.md`; termina com `matrix-ready`. Nas vezes seguintes: lê as respostas (matriz devolvida e comentários da MF) e passa pelo GC. Depois, ou prepara a próxima rodada (`publication-round-<n>.md`, termina com `pending`), ou pergunta o G3, gera o PDF e prepara `publication-report.md` (termina com `report-ready`). |
| s2 | `wiggins` | Mostra o comentário, o anexo e o item exatos; publica depois do seu OK; escreve `publication-report.md`; termina com `published`, `partly-published` ou `not-published`. |
| s3 | `wiggins` | O mesmo, para o relatório final. |

| Seta | Tipo | Mapeamento ("entrada" ← saída) | Resultado |
|---|---|---|---|
| s1 → s2 | Aprovação | "Publication to make" ← `publication-*.md` | `matrix-ready` |
| s1 → s2 | Aprovação | "Publication to make" ← `publication-*.md` | `pending` |
| s2 → s1 | **Aprovação**: aprove quando o time tiver respondido (enquanto isso, o run espera você) | — | `published` |
| s1 → s3 | Aprovação | "Publication to make" ← `publication-*.md` | `report-ready` |

- Formulário de início: "MF number or URL".
- Toda vez que o s1 roda, ele entrega a matriz atual e um arquivo de publicação (`publication-round-<n>.md` ou `publication-report.md`), então o mapeamento é o mesmo em todas as setas.
- Para uma revisão numa conversa só, sem operação, use a atividade "Revisar MF do tracker" (a `irene` fora de uma operação).
- Vezes que um passo pode rodar: 4 (a primeira revisão e até três rodadas de respostas).
- `partly-published` e `not-published` não têm seta: o run para e pergunta como seguir (rodar o passo de novo ou continuar).
- Conexão com o tracker: [trackers.md](trackers.md). Sem ela, o Wiggins entrega o comentário e os arquivos para você postar, e você continua o run quando o time responder.

## Investigação com crítica — corrigir dentro da operação

O Sherlock investiga, o Moriarty ataca o dossiê, e os achados que você escolher voltam ao Sherlock até o veredito ser *Sólido*.

```mermaid
flowchart LR
  S1["s1 · sherlock · investigação"] -->|"Aprovação"| S2["s2 · moriarty · crítica"]
  S2 -->|"adjustments"| S1
```

| Passo | Agente | O que acontece |
|---|---|---|
| s1 (início) | `sherlock` | Combina o plano, investiga e entrega o dossiê. Numa volta, lê a crítica e corrige os achados listados nela. |
| s2 | `moriarty` | Crítica com veredito; pergunta quais achados voltam ao autor; termina `approved` (veredito *Sólido*) ou `adjustments` (qualquer outro veredito, com os achados escolhidos no handoff). |

| Seta | Portão | Mapa ("entrada" ← saída) | Resultado |
|---|---|---|---|
| s1 → s2 | Aprovação | "The deliverable to examine" ← `dossier-*.md` | — |
| s2 → s1 | — | — | `adjustments` |

- Formulário inicial: "Topic" e "Purpose of the research". O que só ajuda os agentes a entender (clientes, prazos) vai em **Contexto para os agentes**: nunca chega ao dossiê.
- `approved` não tem seta: a execução pergunta como seguir, e você encerra escolhendo o dossiê como entrega final. Para formatar, ligue `approved` ao `watson`.
- Vezes que um passo pode rodar: 3 (o primeiro dossiê e até duas correções).
- O mesmo laço vale para qualquer autor: ponha `test-designer`, `irene` ou `watson` no s1.
- Na conversa da operação, o ícone de memória ao lado de uma resposta ou de um pedido de ajuste ensina isso ao agente daquele passo para a próxima vez; o Mycroft transforma em uma versão nova para você aprovar.
