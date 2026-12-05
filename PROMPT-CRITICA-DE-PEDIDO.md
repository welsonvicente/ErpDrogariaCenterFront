# PROMPT — CRÍTICA DE PEDIDO | DROGARIA CENTER (PharmaMind)

> Use este texto inteiro como prompt. Ele descreve o módulo **Gestão → Crítica de pedido** do PharmaMind (ERP da Drogaria Center): o que faz, os formatos reais dos dois PDFs, todas as regras de leitura, casamento, classificação e cálculo, a tela, os downloads, o banco de dados, a API e como validar. Está completo o bastante para reconstruir o módulo do zero ou para pedir uma evolução com contexto.

---

## 1. PAPEL E OBJETIVO

Você é um engenheiro de software sênior e, ao mesmo tempo, um auditor de compras de farmácia. Construa (ou evolua) o módulo **Crítica de pedido**: ele **confere o pedido de compra feito no CotaPreço contra o que foi lançado (dado entrada) no Trier**, produto a produto, e mostra de forma objetiva **o que está certo, o que diverge, o que faltou e o que sobrou**, quanto isso custa em reais e o que a equipe precisa fazer.

Quem usa: gerente/comprador da drogaria. Quem recebe a mercadoria e lança no Trier precisa corrigir o que a crítica apontar. O resultado precisa ser **confiável a ponto de fechar no centavo**, rápido de ler e fácil de manusear.

Regra de ouro: **nunca presumir**. Se o sistema não tem certeza de que dois produtos são o mesmo, ele **pergunta** (não compara por conta própria). Se um número não bate, ele **mostra de onde vem a diferença** em vez de esconder.

---

## 2. CONTEXTO TÉCNICO (respeite o que já existe)

- **Frontend:** React + Vite + TypeScript (`frontend/`). Repositório GitHub `ErpDrogariaCenterFront`.
- **Backend:** Node + Express + TypeORM + PostgreSQL (`backend/`), arquitetura em camadas **Controller → Service → Repository/Model**. Repositório `ErpDrogariaCenterBack`.
- **Multi-tenant:** tudo é isolado por organização (`organizacao_id`, slug na URL, ex.: `/:orgSlug/gerente/critica-pedido`).
- **Papéis:** `ADMIN`, `GERENTE`, `FUNCIONARIO`. A Crítica de pedido é **só ADMIN e GERENTE** (rotas com `authenticate` + `requireGerente`).
- **Nomenclatura em português** (modelos, DTOs, funções, textos de tela), em PT-BR.
- **Bibliotecas:** `pdfjs-dist` (leitura dos PDFs), `exceljs` (Excel), `jspdf` + `jspdf-autotable` (PDF), canvas nativo (imagem), `zod` (validação no backend). As bibliotecas pesadas carregam **sob demanda** (import dinâmico), só quando a pessoa clica em baixar ou envia um PDF.
- **Privacidade/segurança:** os PDFs **são lidos no navegador**; nada vai ao servidor até a pessoa clicar em **Salvar no banco**. Os repositórios são **públicos**: **nunca** commitar PDFs reais, nomes de clientes reais nem dados sensíveis — os testes usam fixtures sintéticas.
- **Menu:** item "Crítica de pedido" (🧐) dentro de **Gestão**, rota `gerente/critica-pedido`.

---

## 3. ENTRADAS: OS DOIS PDFs (formatos reais)

A pessoa envia **os dois PDFs numa área só** (arrastar ou clicar, em qualquer ordem). O sistema descobre pelo conteúdo qual é qual.

### 3.1 CotaPreço — "Pedido de compra"

Estrutura de cada pedido no PDF:

```
PEDIDO DE COMPRA
Pedido: PED-C000080-D000762        Cotação: COTAÇÃO 17/11/2026
COMPRADOR                          DISTRIBUIDORA
<nome do comprador>                <nome da distribuidora>
CNPJ: ...                          CNPJ: Não informado
                                   Representante: <nome> · <telefone>   (pode quebrar em 2 linhas)
EAN | Produto | Qtd. | Unitário | Subtotal
-   | NOME DO PRODUTO 500MG 30CP | 6 | R$ 6,99 | R$ 41,94
...
TOTAL DO PEDIDO: R$ 1084,64
Mínimo informado pela distribuidora: R$ 200,00
Gerado pelo CotaPreço em 17/11/2026 17:46
```

Fatos conferidos em arquivos reais:
- **Não há EAN de verdade** (a coluna traz `-`): o cruzamento é **por descrição**. Se algum dia vier EAN (8–14 dígitos), guardar.
- As colunas são **alinhadas à esquerda** pelo título: ache cada coluna pela posição X do título (`EAN`, `Produto`, `Qtd.`, `Unitário`, `Subtotal`) com uma folga de ~6 pt.
- Um **nome de produto pode quebrar em duas linhas**: a linha de continuação só tem texto na coluna Produto; reúna na linha de cima.
- O bloco COMPRADOR fica à esquerda e o DISTRIBUIDORA à direita (separe pela posição X do título "DISTRIBUIDORA").
- "Mínimo informado…" e "Gerado pelo CotaPreço em…" podem cair **na página seguinte** (o pedido não cabe numa página só).
- **Um mesmo PDF pode juntar VÁRIOS pedidos (um por distribuidora).** Cada pedido começa numa linha exatamente `PEDIDO DE COMPRA`. Tudo depois dela — inclusive as linhas da página seguinte, que não repetem o título — pertence a esse pedido até o próximo `PEDIDO DE COMPRA`. Cada pedido tem número, distribuidora, representante, total e mínimo próprios.

Saída da leitura (`PedidoCota`): número, cotação, comprador, CNPJ, distribuidora, representante, total declarado, mínimo, gerado em, e `itens[]` com `id` (posição 1, 2, 3… na ordem do PDF), `ean`, `produto`, `qtd`, `unitario`, `subtotal` (arredondado a centavos).

**Vários pedidos no mesmo PDF:** cada item recebe `distribuidora` e `pedidoNumero`; o documento ganha `pedidos[]` (resumo de cada: número, distribuidora, representante, total declarado, mínimo, quantidade de itens). Os campos-resumo do documento viram: `distribuidora = "Várias (n): A, B, C…"` (cortado em 200 caracteres), `numero = "<primeiro número> +<n-1>"`, `totalDeclarado = soma dos totais` (ou nulo se algum faltar), mínimo nulo. Os `id` dos itens são **sequenciais no documento todo**. PDF de **um pedido só** continua exatamente como antes: **sem** marcar distribuidora nos itens e sem `pedidos[]`.

### 3.2 Trier — relatório "Compras por preço de venda"

Cabeçalho: `Filial`, `Fornecedor` (costuma ser `VÁRIOS`), `Período`, `Data`, `Hora`, título `COMPRAS POR PREÇO DE VENDA`.

Colunas (o cabeçalho **se repete em cada página**): `Cód.`, `Produto`, `Laboratório`, `Grupo`, `Estoq.`, `Qtd.Compra`, `Vlr.Unit.`, `Vlr.Bruto`, `Vlr.Desc`, `Vlr.Líq.`, `Vlr.Venda`, `Comp. X Venda`.

Fatos conferidos:
- As colunas **numéricas são alinhadas à direita**: associe cada valor à coluna cuja **borda direita** (x + largura) esteja mais próxima da borda direita do título. Use as larguras reais dos títulos, não estimativas.
- `Produto` é **cortado em ~30 letras** pelo relatório (ex.: `REPOFLOR 200MG 4ENV 800MG` no lugar do nome completo).
- `Laboratório` pode vir **vazio** — nunca deixe vazar para o nome do produto.
- Há **linhas de grupo** (ex.: `: NÃO DEFINIDO`) e linhas de **total** (`Total :`) — ignorar. Usar o **`Total Geral`** como total líquido impresso.
- **`Vlr.Unit.` é impresso com 2 casas decimais, mas `Vlr.Bruto` vem do custo exato.** Por isso `Vlr.Bruto ≠ Qtd × Vlr.Unit.` por frações de centavo (isso vira a parcela "arredondamento do unitário" na conferência financeira).
- `Vlr.Desc` é desconto/acréscimo de **rateio** (negativo = acréscimo). O **custo líquido** (`Vlr.Líq.`) é só **informativo**.
- Quantidade comparada = **`Qtd.Compra`** (entrada). Preço comparado = **`Vlr.Unit.` impresso**.

Saída (`RelatorioTrier`): filial, período, fornecedor, emitido em, total líquido, e `itens[]` com `id`, `codigo` (interno do Trier, não é EAN), `produto`, `laboratorio`, `grupo`, `estoque`, `qtd`, `unitario`, `bruto`, `desconto`, `liquido`, `venda`.

### 3.3 Detecção e erros de leitura

- Descobrir o tipo pelo conteúdo: se achar as colunas `EAN/Produto/Qtd./Unitário/Subtotal` → CotaPreço; se achar `Cód./Produto/…/Vlr.Unit./Vlr.Bruto` → Trier; senão, erro claro ("não reconheci este PDF…").
- Mensagens de erro em PT-BR, **por arquivo** (mostrar `nome.pdf: motivo`). Um arquivo ruim não derruba o outro.
- PDF sem itens com quantidade e preço → erro específico.

---

## 4. REGRAS DE NEGÓCIO

### 4.1 Casamento de produtos (sem EAN: por descrição)

1. **Normalizar** o nome (maiúsculas, sem acento/pontuação, espaços únicos) e **extrair atributos** de apresentação: dose (`500MG`, `20MG/ML`), quantidade (`30CP`, `10CAP`, `60CP`), volume (`100ML`, `120ML`), tipo (`XPE`, `REV`, `SUS`…).
2. **Itens do pedido com a mesma descrição normalizada viram um grupo só** (o produto foi pedido em duas linhas): quantidades e subtotais **somam**; avisar na observação. Se as linhas vieram de **distribuidoras diferentes**, também somam, e a observação diz "Produto pedido em mais de uma distribuidora (A, B; linhas x, y): somados para comparar".
3. **Confirmação automática só em dois casos:** (a) nome **idêntico**; (b) nome do pedido **cortado** pelo limite de ~30 letras do Trier (`NOME_CORTADO`, com observação).
4. Qualquer outra semelhança vira **candidato `NÃO CONFIRMADO`**: o sistema **não compara** preço/quantidade, mostra o candidato do Trier, lista os **conflitos de apresentação** (ex.: `1G × 800MG`, `30CP × 25CAP`; se os nomes não têm relação alguma, mostrar "nomes diferentes") e **pede uma decisão**.
5. Cada linha do Trier só pode ser usada **uma vez**; propostas de candidato são ordenadas por pontuação (melhor primeiro).
6. Um produto que aparece **mais de uma vez no Trier** (códigos diferentes) é **somado** e avisado ("Aparece N vezes no Trier (códigos …)").

### 4.2 Decisões da pessoa (por grupo, chave = `id` do primeiro item do grupo)

- **`confirmar`**: aceita o candidato como o mesmo produto → vira par `MANUAL` e passa a ser comparado.
- **`rejeitar`**: não é o mesmo → o item continua `AUSENTE` e o candidato vira `EXTRA`.
- **`vincular`**: aponta à mão qual(is) linha(s) do Trier correspondem (a partir de uma lista das linhas ainda sem par). Se os nomes não têm relação, o aviso "nomes diferentes" fica registrado, porque quem vinculou assumiu o risco.
- Há **desfazer** ("↺ Desfazer vínculo" / "↺ Reavaliar sugestão"). As decisões são salvas junto com a crítica.

### 4.3 Classificação de cada linha (6 resultados)

| Resultado | Quando |
|---|---|
| **OK** 🟢 | Quantidade igual e preço igual (ou diferença ≤ tolerância de arredondamento) |
| **ATENÇÃO** 🟡 | Preço com pequena diferença (acima do arredondamento, mas dentro dos dois limites), **ou** apresentação diferente entre os documentos num par já confirmado |
| **DIVERGÊNCIA** 🔴 | Qualquer diferença de quantidade, **ou** diferença de preço acima dos limites de "atenção" |
| **AUSENTE** 🟠 | Está no pedido do CotaPreço e **não foi localizado** no Trier |
| **EXTRA** 🔵 | Está no Trier e **não está** no pedido (outro pedido, bonificação, lançamento adicional) |
| **NÃO CONFIRMADO** ⚪ | Há candidato no Trier mas a correspondência não é certa — aguarda decisão |

**Tolerâncias (configuráveis na tela, valem só para aquela conferência):**
- `arredondamento` = **R$ 0,01 por unidade** (diferença até aqui é aceita e só avisada);
- `pequenoReais` = **R$ 0,05** e `pequenoPct` = **2%**: acima do arredondamento, até **esses dois limites juntos** é "ATENÇÃO"; além de qualquer um, é "DIVERGÊNCIA".

Para cada par comparado calcular: `qtdCota`, `qtdTrier`, `difQtd`; `precoCota` (= subtotal ÷ qtd), `precoTrier` (= média ponderada do `Vlr.Unit.` impresso), `difUnitaria` (Trier − pedido), `difPct`; `impactoPreco = (precoTrier − precoCota) × qtdCota`; `impactoQtd = (qtdTrier − qtdCota) × precoTrier`; `arredondamentoTrier = bruto − precoTrier × qtdTrier`; `valorCota`, `valorTrier` (bruto); custo líquido unitário (informativo). **Preço + quantidade somam exatamente a diferença do item.**

### 4.4 Veredito geral

- **REPROVADO / COM DIVERGÊNCIAS:** há pelo menos uma `DIVERGÊNCIA` **ou** um `AUSENTE`. Justificativa: "Há N com divergência de quantidade ou preço e M pedido(s) não localizado(s) no Trier. Corrija antes de aprovar."
- **APROVADO COM RESSALVAS:** sem divergência/ausente, mas com `ATENÇÃO`, `EXTRA`, `NÃO CONFIRMADO` ou avisos sobre os totais dos documentos.
- **APROVADO:** tudo confere.

### 4.5 Conferência financeira (tem de **fechar no centavo**)

Totais: pedido impresso, pedido (soma dos itens), Trier bruto, Trier líquido (e o impresso, se diferir), e a **Diferença = Trier bruto − pedido**. Decomposição:

```
Diferença = efeito do preço (Σ impactoPreco)
          + efeito da quantidade (Σ impactoQtd)
          + arredondamento do unitário (Σ arredondamentoTrier)
          + extras no Trier
          − ausentes no pedido
          + (não confirmados: Trier − pedido)
Parte não explicada = Diferença − (soma acima)   → deve ser R$ 0,00 ("✓ nenhuma")
```

Mostrar também "descontos/rateio do Trier (bruto − líquido)" como informação. Todos os cálculos de dinheiro arredondam em **centavos** em cada passo para a soma exibida bater com a soma real.

**Avisos dos documentos:** se o total impresso do CotaPreço não bate com a soma dos itens, ou o total líquido impresso do Trier não bate com a soma lida, mostrar aviso (isso também gera ressalva).

### 4.6 Impacto das divergências (valor que as divergências estão gerando)

- **Impacto de uma linha** = `impactoPreco + impactoQtd`, só onde há par comparado (OK/ATENÇÃO/DIVERGÊNCIA), arredondado a centavos.
- **Impacto das divergências** = soma só das linhas em **DIVERGÊNCIA**, separado em: **saldo** (positivo + negativo), **Trier acima do pedido (+)** (pagou/registrou a mais) e **Trier abaixo do pedido (−)** (a menos), e a quantidade de itens com impacto.
- **Rodapé da tabela:** impacto total das **linhas mostradas** (acompanha filtros de resultado e de distribuidora; inclui as pequenas diferenças de arredondamento, então pode diferir um pouco do painel). Sinal e cor: positivo vermelho, negativo azul.

### 4.7 Várias distribuidoras

- Cada linha da auditoria carrega `distribuidoras[]` (de quais distribuidoras o item foi pedido).
- **Resumo por distribuidora:** nome, pedidos, representante, nº de itens, **total do pedido**, contagem por resultado (divergências, ausentes, a confirmar, atenção, OK) e **impacto das divergências** daquela distribuidora. Só existe quando o PDF juntou ≥ 2 pedidos.
- As **providências** citam a distribuidora do produto: `«PRODUTO» (Dist A)`.

### 4.8 Providências (lista de ações, por prioridade)

Gerar em texto claro, ordenadas **alta → média → baixa**:
- DIVERGÊNCIA de quantidade (alta): "pedido X un, lançado Y un (±Z). Conferir a nota fiscal e o que foi entregue; corrigir o lançamento no Trier ou pedir ajuste à distribuidora."
- DIVERGÊNCIA de preço (alta): preço no CotaPreço × Trier, diferença e impacto; "conferir com a nota e a distribuidora e corrigir o custo".
- AUSENTE (alta): "pedido (N un, R$ …) e não localizado no Trier. Ver se chegou na nota, se falta entregar ou se foi lançado com outro nome; lançar ou cobrar a distribuidora."
- EXTRA (média): "lançado no Trier sem estar no pedido. Investigar: outro pedido, bonificação ou lançamento adicional."
- NÃO CONFIRMADO (média): "confirmar se é o mesmo produto que «…» do Trier (apresentação: …)."
- ATENÇÃO (baixa): pequena diferença de preço ou apresentação diferente.
- Cada aviso dos documentos vira uma providência média.

### 4.9 Anotações (motivo + observação por linha)

Às vezes a divergência tem um motivo legítimo — por exemplo, **o comprador incluiu um produto no pedido porque faltou com urgência e precisa chegar junto com aquele pedido**. Por isso cada linha pode receber:
- **Motivo** (lista): *Incluído em urgência (falta) — veio junto com este pedido · Veio de outro pedido/entrega · Bonificação · Preço negociado com o representante · Quantidade ajustada pelo comprador · Faltou na distribuidora (corte) · Entrega parcial — chega depois · Produto equivalente/substituído · Erro de lançamento no Trier — corrigir · Outro (descrever)*.
- **Observação livre** (até 500 caracteres).
- A anotação **não muda o veredito**: é registro para quem ler depois. Chave = chave estável da linha (`"c3"` = parte do pedido, `"t7"` = só no Trier). Vale na tabela, na lista A e na lista B (a mesma linha espelha a mesma anotação). Sai nos arquivos baixados e na impressão. Se um documento é trocado, as anotações são zeradas (as chaves seriam do documento antigo).

---

## 5. A TELA (Gestão → Crítica de pedido)

Ordem dos blocos, de cima para baixo:

1. **Área de envio dos PDFs.** Arrastar/clicar, 2 PDFs em qualquer ordem, aviso de que são lidos no navegador. **Quando os dois documentos já foram lidos, encolhe para uma faixa de ~40 px** ("＋ Enviar outros PDFs — o documento do mesmo tipo é substituído"), que continua aceitando arrastar/clicar.
2. **Dois cartões** (CotaPreço e Trier) com o que foi lido: arquivo, nº do pedido/cotação, distribuidora (ou **lista de "N distribuidoras neste PDF"** com itens e total de cada), nº de itens e totais; período/filial/fornecedor/produtos/total líquido do Trier. Cada cartão tem **🔄 Trocar arquivo** (escolher ou substituir só aquele documento; valida o tipo — PDF do tipo errado no cartão dá erro claro) e **🗑️ Remover**. Abaixo, "Limpar e começar outra crítica".
3. **Críticas salvas (n)** — recolhível; botões pequenos e numa linha: **Abrir**, **⬇ Cota**, **⬇ Trier**, **🗑️**.
4. **Tolerâncias da conferência** — recolhível, 3 campos numéricos.
5. **Barra de ações:** campo "Nome da crítica" (sugerido: `Distribuidora — pedido X`, ou `N distribuidoras — COTAÇÃO …` quando há várias); **💾 Salvar no banco / Atualizar no banco**, **➕ Salvar como nova** (só numa crítica já salva), **⬇️ Baixar relatório completo ▾**, **🖨️ Imprimir**. Avisos de sucesso/erro; aviso amarelo quando um documento de uma crítica salva foi trocado.
6. **Veredito** (faixa colorida: ✅ / ⚠️ / ⛔ + justificativa).
7. **Painel "Impacto das divergências":** saldo grande (+ vermelho / − azul), "Trier acima do pedido" e "Trier abaixo do pedido".
8. **Barra "Seções": ▴ Recolher tudo · ▾ Expandir tudo.**
9. **Avisos dos documentos** (totais que não batem).
10. **Conferência financeira** (2 colunas: "Totais dos documentos" e "De onde vem a diferença", terminando em "Parte não explicada ✓ nenhuma").
11. **Por distribuidora (n)** — só com ≥ 2 pedidos; clicar no nome filtra a tabela.
12. **Tabela principal:**
    - **Topo:** seletor "🏭 Distribuidora" (Todas/cada uma), "Mostrando X de Y itens" e **⬇ Baixar esta lista** (baixa exatamente o que está na tela: aba + distribuidora).
    - **Abas de resultado** com contagem: Todos · 🔴 Divergência · 🟠 Ausente no Trier · ⚪ Não confirmado · 🟡 Atenção · 🔵 Extra no Trier · 🟢 OK. As contagens acompanham a distribuidora escolhida; se a aba escolhida ficar vazia ao trocar de distribuidora, volta para "Todos".
    - **Colunas:** Produto (com "🏭 distribuidora" e, se houver, o nome do Trier/candidato embaixo) · Qtd. CotaPreço · Qtd. Trier · Dif. Qtd. · Preço CotaPreço · Preço Trier · Dif. unitária (com %) · Impacto (R$) · Resultado (selo colorido) · Observação.
    - **Observação:** textos automáticos + ações da linha (✔ É o mesmo produto / ✖ Não é o mesmo; "Vincular a uma linha do Trier…"; desfazer) + **📝 Anotar** (compacto; abre motivo + observação; recolhe sozinho ao sair sem preencher; preenchido vira um resumo de 1–2 linhas clicável).
    - **Rodapé:** "Impacto total das linhas mostradas — N item(ns) com diferença", saldo, e "acima do pedido … · abaixo …".
    - Faixa colorida à esquerda de cada linha pela cor do resultado. Linhas compactas (padding ~5×7 px).
13. **Lista A — No CotaPreço, mas não aparecem no Trier (n):** produto, distribuidora, qtd pedida, preço, valor total, situação, motivo/anotação, total.
14. **Lista B — No Trier, mas não estão no CotaPreço (n):** produto + código Trier, qtd registrada, custo unitário, valor total, situação, motivo/anotação, total.
15. **Providências (n)** — numeradas por prioridade (Alta/Média/Baixa).
16. **Nota de rodapé** explicando quantidade e preço comparados.

**Seções minimizáveis** (botão **▾ Minimizar / ▸ Expandir** no título, com uma linha de resumo quando minimizada): Conferência financeira, Por distribuidora, Lista A, Lista B e Providências. Listas com **mais de 15 itens já abrem minimizadas**; as curtas abrem abertas. **Na impressão tudo sai aberto.** O estado vale só enquanto a tela está aberta.

**Menus "Baixar"** em cada bloco (financeiro, por distribuidora, a lista da tabela, listas A e B, providências) e no relatório completo. **Responsivo:** abas rolam para o lado no celular; tabelas com rolagem horizontal; layout agradável em 1300 px de largura.

---

## 6. DOWNLOADS (Excel, PDF e imagem — de **cada bloco**, individual)

- Um **único modelo de relatório** (`SecaoRel`: colunas com peso/alinhamento, linhas com células `{texto, número, formato, cor, negrito}`, faixa colorida, total, nota) alimenta **os três formatos** — assim todos mostram exatamente a mesma coisa.
- **Excel (exceljs):** estilizado (cabeçalho, faixa de cor por resultado, larguras, congelar cabeçalho), **números como números de verdade** com formato (moeda, quantidade, %), uma aba por seção no relatório completo (nome curto da aba).
- **PDF (jspdf + autotable):** paisagem quando preciso, cabeçalho com título, contexto (pedido/distribuidora/período), **veredito** e tabela; texto sanitizado para Latin-1 (sem emoji nos arquivos).
- **Imagem (PNG):** desenhada em canvas, escala 2, mesma estrutura.
- **Colunas:** quando o PDF tem várias distribuidoras, as tabelas ganham a coluna **Distribuidora**; a tabela da auditoria ganha **Motivo / anotação**; a tabela tem **linha de total** com o impacto (saldo + "Trier acima/abaixo do pedido"); a conferência financeira inclui no topo **Impacto das divergências (saldo / a mais / a menos)**; o relatório completo inclui a seção **Por distribuidora**.
- **Nome de arquivo** sem acento/símbolo: `critica-<numero-do-pedido>-<secao>` (ex.: `critica-PED-C000080-D000762-financeiro`).
- O download da lista da tabela respeita o filtro de distribuidora e a aba escolhida (e o título/aba do arquivo dizem qual).

---

## 7. PERSISTÊNCIA (salvar no banco)

Tabela **`criticas_pedido`** (por organização, `ON DELETE CASCADE`, índice `(organizacao_id, criado_em)`):
`id`, `titulo`, `distribuidora`, `numero_pedido`, `periodo_trier`, `veredito` (enum `APROVADO | APROVADO_COM_RESSALVAS | REPROVADO`), `total_pedido`, `total_trier`, `diferenca` (numeric(14,2), com transformer para número), `contagens` (jsonb), `pedido` (jsonb), `relatorio` (jsonb), `decisoes` (jsonb), `anotacoes` (jsonb), `tolerancias` (jsonb), `pdf_cota_nome`, `pdf_cota` (bytea), `pdf_trier_nome`, `pdf_trier` (bytea), `usuario_nome`, `criado_em`, `atualizado_em`.

**Regras:**
- Os **PDFs originais** ficam guardados (≤ **3 MB cada**, validado no cliente e no servidor; acima disso salva só os dados). Limite do corpo JSON do Express: **12 MB**.
- **Listagens não carregam binários nem jsonb pesados** (`select` explícito); a resposta traz só `temPdfCota/temPdfTrier`.
- **Migrations** escritas à mão (o gerador do TypeORM inclui ruído, como recriação de enums): `AddCriticasPedido` (tabela) e `AddAnotacoesCriticaPedido` (coluna `anotacoes jsonb NOT NULL DEFAULT '{}'`).
- Campos opcionais novos (`distribuidora`, `pedidoNumero`, `pedidos[]`) ficam **ausentes** quando não existem (não gravar `null` à toa).

**API (`/api/criticas-pedido`, só ADMIN/GERENTE, isolada por organização):**
| Método | Rota | O que faz |
|---|---|---|
| GET | `/` | lista (até 200, mais nova primeiro), sem binários |
| GET | `/:id` | abre a crítica completa (pedido, relatório, decisões, anotações, tolerâncias) |
| POST | `/` | cria (título, pedido, relatório, decisões, anotações, tolerâncias, resumo, PDFs opcionais em base64) |
| PUT | `/:id` | atualiza decisões, anotações (se vierem), tolerâncias, resumo e título. **Documento trocado:** se `pedido`/`relatorio` vierem, substituem os dados lidos e o PDF guardado acompanha; **sem PDF novo, o PDF antigo é apagado** (não corresponderia mais). Sem documentos no corpo, não mexe neles |
| DELETE | `/:id` | exclui (204) |
| GET | `/:id/pdf/cota` · `/:id/pdf/trier` | baixa o PDF original (`application/pdf`, nome preservado); 404 se não foi guardado |

Validação com `zod`: itens ≤ 3000, decisões/anotações ≤ 3000 chaves, PDF ≤ 3 MB, `veredito` válido; erro de validação → **422**. Funcionário comum → **403**; sem token → **401**; crítica de outra organização → **404** (nunca vaza).

**Fluxos na tela:**
- **Salvar no banco** (nova) → **Atualizar no banco** (já salva; só envia o que mudou).
- **Salvar como nova:** cria uma cópia (`título (cópia)`); o PDF de um documento **não trocado** é **copiado** da crítica de origem.
- **Reabrir:** restaura documentos lidos, decisões, anotações e tolerâncias; os PDFs originais baixam pela lista.
- **Trocar/remover documento numa crítica salva:** a crítica continua aberta, decisões e anotações zeram, aparece o aviso amarelo, "Atualizar no banco" **pede confirmação** (regrava dados + PDF do documento trocado; não dá para desfazer) e "Salvar como nova" preserva a antiga. Com um documento removido a auditoria some até enviar o substituto; remover o último documento equivale a "Limpar".
- Excluir a crítica pede confirmação.

---

## 8. TESTES E VALIDAÇÃO (obrigatório)

Use **fixtures sintéticas** (`fabricaPdf`/`fabricaCritica`) com as **mesmas posições de coluna dos PDFs reais**, mas produtos e preços inventados. Cobrir:
- **Leitores:** itens, total, cabeçalho; EAN `-` vs real; nome quebrado em 2 linhas; total impresso ≠ soma; PDF que não é do CotaPreço; Trier com laboratório vazio, linhas de grupo/total, várias páginas; **PDF com vários pedidos** (separação, itens numerados em sequência, resumo por pedido, textos-resumo, totais, e PDF de um pedido só sem marcar distribuidora).
- **Casamento:** idêntico, nome cortado, candidato com conflito de apresentação, duplicado no pedido, duplicado no Trier, decisões (confirmar/rejeitar/vincular).
- **Auditoria:** cada resultado; tolerâncias; **a diferença total fecha no centavo** (parte não explicada = 0); veredito; providências; **distribuidoras por linha, resumo por distribuidora, impacto (positivo/negativo/saldo) e o mesmo produto em duas distribuidoras**.
- **Exportação:** modelo do relatório (colunas, números reais nas células, total de impacto, coluna Distribuidora, filtro por distribuidora, anotações na tabela e nas listas); geração de Excel/PDF.
- **Backend (jest + supertest):** salvar e reabrir idêntico; listagem sem binários; PDFs **byte a byte** iguais no download; 404 sem PDF; atualizar sem mexer nos documentos; **trocar documento** (PDF novo; sem PDF novo apaga o antigo; o outro documento fica intacto); anotações; **vários pedidos ida e volta**; excluir; **isolamento entre organizações**; validação (422); 403/401.
- **Verificar com `npm run build`** (não só `tsc` à mão — dá falso positivo e o CI quebra) e com as suítes `vitest` (frontend) e `jest --runInBand` (backend).
- **Verificar no navegador** com os PDFs reais (copiados temporariamente para `public/__teste` e **removidos depois**): leitura, troca, anotação, salvar, reabrir, filtros, minimizar, downloads.

---

## 9. CRITÉRIOS DE ACEITE

1. Enviar os 2 PDFs (em qualquer ordem) mostra os dois cartões corretos e a auditoria, sem enviar nada ao servidor.
2. Um PDF com **5 pedidos de 5 distribuidoras** é lido como 5 pedidos: totais por distribuidora iguais aos impressos e soma geral correta; cada produto mostra de qual distribuidora veio.
3. Nenhum produto fica de fora: **tudo do pedido e tudo do Trier aparece** em exatamente uma linha (ou em candidato).
4. A **parte não explicada é R$ 0,00**; os números exibidos somam o que está na tela.
5. O **impacto das divergências** (saldo, a mais, a menos) aparece no painel, no rodapé da tabela, por distribuidora e nos arquivos.
6. Nada é comparado "no chute": produto parecido sem certeza fica **NÃO CONFIRMADO** até a pessoa decidir.
7. Salvar → recarregar a página → **Abrir** restaura tudo (inclusive decisões e anotações); os PDFs originais baixam idênticos.
8. Trocar/remover documento funciona numa conferência nova e numa crítica salva, com confirmação antes de sobrescrever.
9. Cada bloco baixa em **Excel, PDF e PNG**, e os três mostram o mesmo conteúdo; a impressão sai completa mesmo com seções minimizadas.
10. Funcionário (sem perfil de gestão) **não acessa**; uma organização **nunca vê** a crítica de outra.
11. Build e todos os testes passam; nenhum PDF real nem dado de cliente vai para o repositório.

---

## 10. FORA DO ESCOPO (por enquanto)

Outros formatos de relatório do Trier ou do CotaPreço (inclusive Excel); cruzamento por EAN quando o PDF passar a trazer; correção automática do lançamento no Trier; comparação do **mínimo da distribuidora** com o total do pedido; exportar anotações para outro sistema.

---

## 11. COMO ENTREGAR

Trabalhe em passos pequenos e verificáveis. Ao final de cada passo: rode o build e os testes, mostre o que mudou em linguagem simples (sem jargão), diga o que foi testado e o que **não** foi, e **só faça commit/push quando a pessoa pedir** (o push dispara o deploy do backend e o build do Cloudflare Pages do frontend; migrations novas precisam rodar no deploy). Se faltar informação sobre um formato de PDF, **peça um exemplo** em vez de supor.
