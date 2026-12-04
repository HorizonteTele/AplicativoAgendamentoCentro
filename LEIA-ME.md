# Impacto Jovem · Agendador (Unidade Centro)

Site: https://horizontetele.github.io/AplicativoAgendamentoCentro/

| Arquivo | O que é |
|---|---|
| `index.html`, `app.css`, `app.js` | O site (telas, visual e funcionamento) |
| `apps-script/Codigo.gs` | O código do Apps Script, para colar no editor do Google |

---

## 🛠️ Como atualizar o Apps Script (10 minutos)

> **Ordem importante:** primeiro o Apps Script, depois o site. O site novo não funciona com o script antigo.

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

- **Gerência (RAIANE e WELKER):** entra sempre com PIN. Em **Gerência → Equipe → 🔑**, cria ou remove o PIN de qualquer operador.
- **Operador:** pode criar ou trocar o próprio PIN em **Painel → Trocar PIN**.
- **PIN errado:** depois de 5 tentativas, o login fica bloqueado por 15 minutos.
- **Duração do login:** 12 horas. Depois disso, é só entrar de novo.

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
| `EXIGIR_PIN_TODOS` | `false` | `true` = todo operador precisa de PIN |
| `ADMINS` | `RAIANE, WELKER` | Quem é gerência |
| `SESSAO_HORAS` | `12` | Por quanto tempo o login vale |

## Observações
- A planilha continua igual: mesmas abas (`DEZEMBRO-2026`, `OPERADORES`, `LANÇAMENTOS_BRUTOS`, `EM BRANCO`) e mesmas colunas.
- As metas e as fotos dos operadores ficam salvas no aparelho de quem configurou.
- Os rascunhos do modo **Completo** ficam no aparelho por 24 horas.
