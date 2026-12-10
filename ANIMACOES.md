# Animações e UX — Agendador Impacto Jovem

Este documento tem três partes: **(1) auditoria** de como as telas estavam, **(2) o que foi feito em cada tela (antes → depois)** e **(3) o checklist final** dos 19 princípios.
Quando um princípio não serve para uma tela, ele não foi forçado: o motivo está explicado.

Arquivos: `motion.js` (sistema de movimento), `tutorial.js` (tutorial), `app.css` (tokens e estilos), `app.js` (aplicação nas telas).

---

## Regras gerais adotadas

| Regra | Como foi feito |
|---|---|
| Tokens únicos de tempo/curva | `:root` no `app.css`: `--dur-instant 90ms`, `--dur-fast 160ms`, `--dur-base 240ms`, `--dur-spring 420ms`, `--dur-screen 380ms`, `--stagger 35ms` e as curvas `--ease-out`, `--ease-in`, `--ease-in-out`, `--ease-spring`, `--ease-spring-soft`. O `motion.js` lê esses mesmos valores, então existe uma única fonte de verdade. |
| 60 fps | Só são animados `transform` e `opacity`. Os números usam `requestAnimationFrame`. Não há animação de `width/height/top` em listas. As únicas exceções são o holofote do tutorial e o indicador das abas, que movem um único elemento. |
| Interrompível | Cada elemento tem "canais" (`play(el, canal)`): uma animação nova cancela a anterior. Exemplos: reabrir uma janela no meio do fechamento, avançar o tutorial no meio da troca, tocar várias vezes num botão. |
| Reduzir movimento | Com `prefers-reduced-motion: reduce`, o CSS zera transições e animações, e o `motion.js` não anima nada: aplica só o resultado final. Confete, ondulação, contagem dos números e a troca de tema em círculo ficam desligados. A vibração curta (háptica) continua, porque não é movimento na tela. |
| Usabilidade acima da estética | Nada bloqueia o uso: os toasts somem com um toque e as saídas são curtas (160 ms). A cascata das listas só roda quando os dados chegam, não a cada letra digitada na busca. O tutorial é opcional. |
| Sem dependências | Usa só a Web Animations API e CSS nativos. Se o `motion.js` não carregar, o app funciona igual, só que sem animação. |

---

## 1. Auditoria (como estava)

O app tinha pouquíssimo movimento:
- campos com transição de 0,15 s;
- botões com `scale(.98)` ao tocar;
- janelas subindo em 0,22 s (sempre do mesmo jeito);
- toasts aparecendo em 0,2 s;
- barra de progresso em 0,4 s.

Além disso, uma regra global de reduzir movimento desligava tudo.

| # | Princípio | Situação antes |
|---|---|---|
| 1 | Amassar e esticar | ❌ Não existia. |
| 2 | Antecipação | ❌ Botões agiam sem preparar o movimento. |
| 3 | Encenação (foco) | ⚠️ As janelas abriam por cima sem afastar o fundo, e não havia destaque do que importa. |
| 4 | Direto × pose a pose | ⚠️ Tudo era "pose a pose" fixo; nada era físico (simulado). |
| 5 | Continuidade e sobreposição | ❌ As trocas de tela eram secas (some/aparece) e as listas apareciam de uma vez. |
| 6 | Aceleração e desaceleração | ⚠️ Usava `ease-out` genérico, igual para entrar e sair. |
| 7 | Arcos (trajetória em curva) | ❌ Todo movimento era em linha reta. |
| 8 | Ação secundária | ❌ Nenhuma. |
| 9 | Tempo (timing) | ⚠️ Durações soltas e diferentes em cada lugar (0,08 / 0,15 / 0,2 / 0,22 / 0,25 / 0,4 s). |
| 10 | Exagero | ❌ Sucesso e erro tinham o mesmo peso visual de qualquer outra coisa. |
| 11 | Volume e profundidade | ❌ Tudo era plano; janela e fundo estavam no mesmo nível. |
| 12 | Apelo | ⚠️ O visual era limpo, mas sem nenhum momento de "recompensa". |
| 13 | Lei de Fitts (alvos fáceis) | ⚠️ Os botões da agenda tinham 36 px. O botão "Lançar" ficava longe do polegar no fim do formulário. Confirmar exigia abrir o seletor. |
| 14 | Lei de Hick (menos escolhas) | ⚠️ O status só mudava pelo seletor de 8+ opções, até para a ação mais comum (confirmar). |
| 15 | Limiar de Doherty (resposta < 400 ms) | ⚠️ O "Lançando…" já existia, mas o toque não dava retorno imediato. |
| 16 | Destaque do diferente (Von Restorff) | ❌ O cartão "Confirmados" era igual aos outros e não era clicável. |
| 17 | Pico e fim | ❌ Lançar um agendamento terminava só num toast comum. |
| 18 | Gradiente de meta (progresso) | ⚠️ Havia barra de meta no Painel, mas nenhum retorno de progresso no dia a dia nem em fluxos longos. |
| 19 | Lei de Jakob (padrões conhecidos) | ✅ Já usava padrões de celular (barra inferior, bottom sheet), mas sem os movimentos que as pessoas esperam deles. |

---

## 2. Tela por tela (antes → depois)

### Entrar (login)
- **Antes:** o cartão aparecia parado. Um PIN errado só mostrava texto vermelho.
- **Depois:**
  - o cartão entra subindo (desaceleração);
  - PIN errado chacoalha o cartão (exagero, feedback claro);
  - ao entrar, o cartão sai e o app entra em sequência: topo, depois menu (continuidade);
  - novo botão **"Primeira vez aqui? Ver tutorial"** (opcional).

### Barra/menu inferior
- **Antes:** o item ativo trocava de cor.
- **Depois:**
  - a pílula do item ativo chega **amassando e esticando** (o ícone não deforma);
  - o ícone afunda ao toque e volta com mola;
  - a tela nova entra **do lado em que está no menu** (Agenda fica à direita de Agendar, então entra da direita), o que dá noção de lugar.

### Agendar · seletor Rápido/Completo/Texto/Mensagem e "Para quando?"
- **Antes:** o fundo do botão ativo trocava na hora.
- **Depois:** um **indicador desliza com elasticidade** até a opção tocada. O painel novo entra suave, e "Outra data" faz o calendário surgir.

### Agendar · Rápido
- **Antes:** o botão "Lançar" ficava no fim do formulário, e depois de lançar aparecia só um toast.
- **Depois:**
  - o "Lançar" fica **grudado perto do polegar** (Fitts);
  - ao tocar, o botão afunda na hora (< 100 ms);
  - ao salvar, o botão **vira verde com ✓ que estoura**, sai **confete em parábola** a partir do botão e vibra de leve;
  - o toast mostra **"Nº de hoje 🎉"** (pico e fim + progresso do dia);
  - campo obrigatório vazio chacoalha.

### Agendar · Completo
- **Antes:** os jovens e as mensagens apareciam de uma vez.
- **Depois:**
  - cada jovem novo entra com mola;
  - remover desliza o cartão para fora antes de sumir;
  - as mensagens geradas entram **em cascata**;
  - "Lançar" comemora como no Rápido;
  - o ícone do WhatsApp recua e "dispara" (antecipação).

### Agendar · Colar texto / Mensagem
- **Antes:** a prévia aparecia seca.
- **Depois:** a prévia entra subindo, a etiqueta de confiança "pula", lançar comemora e o envio do WhatsApp tem antecipação.

### Agenda
- **Antes:**
  - a lista aparecia de uma vez;
  - mudar o status só trocava a cor;
  - confirmar exigia abrir o seletor.
- **Depois:**
  - os cartões entram **em cascata** só quando os dados chegam;
  - novo botão **✓ verde "Confirmar com 1 toque"** (Fitts + Hick), que aparece apenas quando faz sentido;
  - confirmar faz o cartão pulsar e solta confete;
  - um erro chacoalha o cartão e desfaz a mudança;
  - o botão de atualizar **recua e gira** (antecipação);
  - os botões passaram de 36 para 40 px.

### Painel
- **Antes:** os números apareciam prontos.
- **Depois:** os KPIs entram em cascata, os **números contam até o valor** e a barra de status cresce da esquerda.

### Gerência
- **Antes:** o cartão "Confirmados" era igual aos outros e não fazia nada.
- **Depois:**
  - os KPIs entram em cascata e os números contam;
  - o cartão **"Confirmados" ganhou borda verde e "Ver lista ›"**;
  - na primeira vez ele **pulsa** para chamar atenção (destaque do diferente);
  - ao tocar, abre a janela **Convertidos**, crescendo a partir do cartão;
  - o indicador das abas desliza;
  - o ranking entra em cascata.

### Convertidos (novo, só para gerente/supervisor)
- Mostra o **número grande** e a **taxa de conversão** do período escolhido.
- Filtros: Todos / Confirmada / Já veio / Matrícula.
- **Ranking de conversões** por operador: 🥇🥈🥉, barra e "X de Y agendados · %".
  - Tocar num operador filtra a lista, e tocar de novo mostra todos.
- **Relação de quem converteu**: data, horário, operador, responsável e telefone clicável.
- Busca e **exportar CSV** só desta lista.
- Usa os dados que a Gerência já carrega. **Não precisa mudar o Apps Script.**
- Conta como convertido: **Confirmada, Já veio e Matrícula** (as mesmas regras da taxa). Dá para filtrar só "Já veio".

### Gerência (painel da gestão) — tela nova
O que foi aplicado nesta tela:
- **Pódio:** os 3 primeiros sobem com mola, e o 1º chega antes (encenação + continuidade).
- **Gráfico:** as barras crescem de baixo para cima, uma depois da outra.
- **Funil:** os números contam até o valor, e o cartão **Visitas** se destaca e pulsa na primeira vez (destaque do diferente).
- **Lista de presença:**
  - "✓ Veio" solta confete (pico e fim);
  - a pessoa marcada **desliza para fora** da lista "Falta marcar";
  - a barra "X de Y marcados" avança (gradiente de meta);
  - um erro chacoalha a linha.
- **Ficha, listas e presença** usam as mesmas janelas que crescem do ponto tocado.
- **Ranking por métrica** usa o mesmo indicador elástico das outras abas.

### Janelas (editar, PIN, operador, metas, confirmar, convertidos)
- **Antes:** subiam sempre do mesmo jeito, e o fundo continuava igual.
- **Depois:**
  - **crescem a partir do ponto tocado em trajetória curva**, com leve passada elástica;
  - o fundo **recua e escurece com desfoque** (profundidade e foco);
  - fecham **acelerando** (saída mais rápida que a entrada), inclusive com Esc ou toque fora;
  - reabrir no meio do fechamento funciona (interrompível).

### Avisos (toasts)
- **Antes:** apareciam e sumiam sozinhos e se acumulavam.
- **Depois:**
  - entram com mola, e o de sucesso tem ✓ que estoura;
  - **somem com um toque**;
  - ficam no máximo 3 na tela.

### Tema claro/escuro
- **Antes:** troca instantânea.
- **Depois:**
  - o ícone recua e gira;
  - o tema novo se espalha **em círculo a partir do botão** (nos navegadores com View Transitions);
  - nos outros navegadores, as cores trocam com um fade curto.

### Tutorial (novo, opcional)
- Aparece como convite **"Novo por aqui?"** na tela inicial (com ✕ para dispensar). Fica sempre no botão **?** do topo e também na tela de entrada.
- Tem 10 passos para operador e 11 para gerência:
  - um **holofote desliza** de uma parte para a outra (continuidade);
  - uma barra de progresso mostra o avanço (gradiente de meta);
  - o fim tem confete (pico e fim).
- "Pular" sempre visível. Teclado: → avançar, ← voltar, Esc sair.
- Lembra que a pessoa já viu (por usuário, neste aparelho).

---

## 3. Checklist final

| # | Princípio | ✓ | Onde / justificativa |
|---|---|---|---|
| 1 | Amassar e esticar | ✅ | A pílula do menu chega amassando e esticando. **Fica só nela, de propósito:** deformar texto, cartões ou formulários prejudica a leitura. |
| 2 | Antecipação | ✅ | Botões afundam antes de agir. O "Lançar" recua mais. Atualizar recua e gira; o WhatsApp recua e dispara; o tema recua e gira. |
| 3 | Encenação | ✅ | Com janela aberta, o fundo recua, escurece e desfoca. O holofote do tutorial isola o assunto. O KPI Confirmados se destaca. |
| 4 | Direto × pose a pose | ✅ | Pose a pose (keyframes com tokens) para a interface. Simulação física "direta" (velocidade + gravidade) para o confete. |
| 5 | Continuidade e sobreposição | ✅ | Telas entram do lado do menu e listas em cascata (35 ms entre itens). O login sai e o app entra. A mola passa do ponto e assenta. |
| 6 | Aceleração e desaceleração | ✅ | Entradas usam `--ease-out` (freiam no fim). Saídas usam `--ease-in` (aceleram) e são mais curtas. Nada é linear, exceto a física do confete. |
| 7 | Arcos | ✅ | Janelas viajam do toque em curva (Bézier quadrática). O confete faz parábola. **Não foi usado em listas e abas:** lá o movimento reto é mais claro e mais rápido de ler. |
| 8 | Ação secundária | ✅ | Ondulação a partir do dedo, números contando, barra crescendo, ✓ estourando dentro do botão e vibração leve. Tudo é discreto e não atrasa a ação principal. |
| 9 | Tempo | ✅ | Tokens únicos: 90 ms no toque, 160 ms na saída, 240 ms em micro-interações, 380 ms em telas e janelas, 420 ms em molas. Nada passa de 0,65 s, exceto o pulso único de destaque. |
| 10 | Exagero | ✅ | O sucesso estoura (scale 1,45 no ✓) com confete. O erro chacoalha. **O resto é contido**, para o exagero continuar significando algo. |
| 11 | Volume e profundidade | ✅ | Janelas e fundo ficam em camadas (o fundo diminui para .965), com sombras, desfoque e o holofote do tutorial. |
| 12 | Apelo | ✅ | Os momentos de recompensa (confete, "Nº de hoje 🎉", 🥇) são consistentes com a marca, sem poluir. |
| 13 | Lei de Fitts | ✅ | O "Lançar" fica grudado perto do polegar. Botões pequenos passaram de 36 para 40 px. Há ✓ de 1 toque na agenda. Os cartões do ranking de convertidos são grandes (≥ 56 px). `touch-action: manipulation` remove o atraso de 300 ms. |
| 14 | Lei de Hick | ✅ | A ação mais comum (confirmar) virou 1 botão, e o seletor completo continua para as demais. O chip "Matrícula" só aparece se houver matrícula. O tutorial mostra 1 coisa por vez. |
| 15 | Limiar de Doherty | ✅ | O toque responde em 60 ms (afunda e ondula). Toda espera tem "…" e spinner. As animações nunca seguram o usuário: tudo é clicável durante a animação. |
| 16 | Destaque do diferente | ✅ | O KPI "Confirmados" tem borda verde, "Ver lista ›" e pulsa uma vez. O 1º do ranking tem fundo amarelo. O ✓ verde de confirmar se destaca dos botões cinzas. |
| 17 | Pico e fim | ✅ | Todo lançamento termina com botão verde, ✓, confete e vibração. Confirmar na agenda e o fim do tutorial também. |
| 18 | Gradiente de meta | ✅ | "Nº de hoje 🎉" a cada lançamento, barra de progresso no tutorial e barra de meta no Painel e no ranking. |
| 19 | Lei de Jakob | ✅ | Usa movimentos que as pessoas já conhecem de outros apps: bottom sheet, barra inferior com pílula, toast que some com toque, tutorial com holofote e "Pular". |

**Reduzir movimento:** todos os itens acima viram mudanças instantâneas quando o celular ou computador está com "Reduzir movimento" ativado. Os fluxos e as informações continuam iguais.
