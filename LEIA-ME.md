# Impacto Jovem · Agendador (Unidade Centro)

Site: https://horizontetele.github.io/AplicativoAgendamentoCentro/

| Arquivo | O que é |
|---|---|
| `index.html`, `app.css`, `app.js` | O site (telas, visual e funcionamento) |
| `demo.js`, `demo.html` | Modo demonstração, com dados de exemplo e sem tocar na planilha |
| `motion.js` | Animações (tempos e curvas padronizados; respeita “Reduzir movimento”) |
| `tutorial.js` | Tutorial opcional para quem é novo (botão **?** no topo) |
| `ANIMACOES.md` | Auditoria, antes/depois e checklist das animações |
| `apps-script/Codigo.gs` | O código do Apps Script, para colar no editor do Google |

---

## 🧪 Testar antes, sem mexer na planilha

Abra o site com `?demo=1` no fim do endereço (ou abra `demo.html`). Aparece uma faixa roxa de **MODO DEMONSTRAÇÃO**:
- os dados são de exemplo;
- nada vai para a planilha;
- o PIN da gerência é `1234`;
- o botão **Recomeçar** apaga os testes.

## 🔄 Troca sem ninguém parar de lançar

O `Codigo.gs` vem em **modo transição** (`EXIGIR_LOGIN: false`): ele aceita o site antigo **e** o novo ao mesmo tempo.

| Etapa | O que acontece |
|---|---|
| 1. Você instala o Codigo.gs | O site antigo continua funcionando normalmente |
| 2. O site novo é publicado | Quem atualizar a página já pega o novo; quem estiver com o antigo aberto continua lançando |
| 3. Depois de 1 ou 2 dias, troque `EXIGIR_LOGIN: false` para `true` e publique uma **Nova versão** | O site antigo para de funcionar e a segurança fica completa |

> Enquanto estiver em `false`, quem tiver o link do script ainda consegue gravar sem login, como hoje. Não esqueça a etapa 3.

## 🛠️ Como atualizar o Apps Script (10 minutos)

### Passo 1: guarde uma cópia do código atual (segurança)
No Apps Script, aperte **Ctrl+A** e **Ctrl+C** e cole num bloco de notas. Se algo der errado, é só colar de volta.

### Passo 2: troque o código
1. Abra `apps-script/Codigo.gs` aqui no GitHub e clique no botão **Copy raw file** (ícone de copiar).
2. No Apps Script, apague todo o código (**Ctrl+A** e **Delete**), cole o novo (**Ctrl+V**) e salve (**Ctrl+S**).

### Passo 3: preencha 2 coisas no topo do código
- **`PLANILHA_ID`**: troque `COLE_AQUI_O_ID_DA_PLANILHA` pelo ID da planilha, que é o trecho entre `/d/` e `/edit` no link dela.
- **`PINS_INICIAIS`**: escreva um PIN novo para RAIANE e WELKER (e ALANA, se quiser), com no mínimo 4 caracteres. Exemplo: `RAIANE: 'sol2026',`

  ⚠️ **Não use as senhas antigas.** Elas ficaram públicas no GitHub.

### Passo 4: ative a segurança
1. No topo do editor tem um menu com nomes de funções. Escolha **`configurarSeguranca`**.
2. Clique em **▶ Executar**.
3. Na primeira vez, o Google pede autorização: **Revisar permissões → sua conta → Avançado → Acessar (não seguro) → Permitir**.
   É normal: o script é seu.
4. Embaixo deve aparecer: `✅ Planilha OK. PINs definidos agora para: RAIANE, WELKER...`

### Passo 5: apague os PINs do código
Volte em `PINS_INICIAIS`, apague os PINs (deixe `''`) e salve. Eles já ficaram guardados com segurança no Google.

### Passo 6: publique a nova versão
**Implantar → Gerenciar implantações → ✏️ (lápis) → Versão: "Nova versão" → Implantar.**

O link `/exec` continua o mesmo.

### Passo 7: publique o site
Depois de tudo isso, avise quem cuida do GitHub para mesclar a atualização do site no `main`.

### Passo 8 (1 ou 2 dias depois): ligue a segurança completa
No Apps Script, troque `EXIGIR_LOGIN: false` por `EXIGIR_LOGIN: true`, salve e faça **Implantar → Gerenciar implantações → ✏️ → Nova versão → Implantar**.

---

## 👥 O que muda para a equipe

| Antes | Depois |
|---|---|
| Escolhia o nome e pronto | Escolhe o nome; quem tem PIN digita o PIN |
| As senhas ficavam visíveis no código do site | Os PINs ficam guardados no Google, criptografados |
| Qualquer um podia ver e mexer em tudo | O operador vê e altera só os próprios agendamentos |
| Às vezes "salvava" sem salvar | Se der erro, aparece o aviso |
| Lançamentos duplicados quando a internet falhava | Não duplica mais |
| Mudar a data para outro mês fazia o agendamento "sumir" | Ele vai para a aba do mês certo |
| Confirmar exigia abrir a lista de status | Botão ✓ verde confirma com 1 toque na Agenda |
| "Confirmados" na Gerência era só um número | Tocar nele mostra o ranking e a lista de quem converteu |
| Ninguém sabia quem trouxe visitas | Botão **Já veio** na Agenda e ranking de visitas na Gerência |
| Quem chegava novo precisava de alguém explicando | Tutorial opcional no botão **?** (e na tela de entrada) |

- **Gerência (RAIANE e WELKER):** entra sempre com PIN. Em **Gerência → Equipe → 🔑**, cria ou remove o PIN de qualquer operador.
- **Operador:** pode criar ou trocar o próprio PIN em **Painel → Trocar PIN**.
- **PIN errado:** depois de 5 tentativas, o login fica bloqueado por 15 minutos.
- **Duração do login:** 12 horas. Depois disso, é só entrar de novo.

## 📊 Gerência (gerente e supervisor)

Para RAIANE e WELKER, **Painel e Gerência viraram uma tela só**. Os operadores continuam com o Painel normal.

| Parte | Para que serve |
|---|---|
| **Lista de presença** | Conferir com a lista física e marcar **✓ Veio** ou **Não veio** (Reagendar, Cancelada ou Sem interesse). Fica amarela quando há dias anteriores sem marcar (últimos 14 dias). |
| **Funil** | Agendados → Confirmados → **Visitas** → Matrículas, com ▲▼ em relação ao período anterior. Tocar num cartão abre a lista e o ranking daquela etapa. |
| **Situação** | Barra com os status. Tocar num status mostra quem está nele. |
| **Ranking** | Comparar por Visitas, Confirmados, Agendados, Matrículas ou Comparecimento. Tocar num nome abre a **ficha do operador**. |
| **Por dia** | Gráfico de agendados × visitas (com 7 ou 30 dias). Tocar num dia mostra só aquele dia. |
| **Melhores horários** | Em quais horários e dias da semana mais gente comparece. |

**Regras:**
- **Visita** = status *Já veio* ou *Matrícula*, e conta para quem agendou.
- O próprio operador marca **Já veio** na Agenda. A gestão pode corrigir qualquer um.
- A gestão tem um **tour próprio**: botão **?** dentro da Gerência.
- **Não precisa mudar nada no Apps Script.**

---

## 🆘 Problemas comuns

| Mensagem | O que fazer |
|---|---|
| "O servidor ainda não tem a camada de segurança" | Faltou o Passo 6 (Nova versão) |
| "Cole o ID da planilha…" | Faltou o `PLANILHA_ID` (Passo 3) |
| "A gerência precisa de PIN" | Rode `configurarSeguranca` com o PIN preenchido (Passos 3 e 4) |
| "Muitas tentativas erradas" | Aguarde 15 minutos |
| Celular perdido | No editor, rode **`encerrarTodasAsSessoes`**: todo mundo precisa entrar de novo |

## Configurações (topo do Codigo.gs)

| Opção | Padrão | Efeito |
|---|---|---|
| `EXIGIR_LOGIN` | `false` | `false` = modo transição (o site antigo funciona). `true` = só o site novo, com login |
| `EXIGIR_PIN_TODOS` | `false` | `true` = todo operador precisa de PIN |
| `ADMINS` | `RAIANE, WELKER` | Quem é gerência |
| `SESSAO_HORAS` | `12` | Por quanto tempo o login vale |

## Observações
- A planilha continua igual: mesmas abas (`DEZEMBRO-2026`, `OPERADORES`, `LANÇAMENTOS_BRUTOS`, `EM BRANCO`) e mesmas colunas.
- As metas e as fotos dos operadores ficam salvas no aparelho de quem configurou.
- Os rascunhos do modo **Completo** ficam no aparelho por 24 horas.
