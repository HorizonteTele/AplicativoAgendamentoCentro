# Impacto Jovem · Agendador (Unidade Centro)

Site: https://horizontetele.github.io/AplicativoAgendamentoCentro/

| Arquivo | O que é |
|---|---|
| `index.html` | Estrutura das telas |
| `app.css` | Visual (celular primeiro, tema claro e escuro) |
| `app.js` | Funcionamento (login, lançamentos, agenda, painel, gerência) |
| `apps-script/Seguranca.gs` | Camada de segurança para colar no Apps Script da planilha |

---

## ⚠️ Antes de publicar: instale o Seguranca.gs (uns 10 minutos)

O site novo **só funciona** depois que o Apps Script tiver a camada de segurança.
Sem ela, a tela de login avisa: *"O servidor ainda não tem a camada de segurança"*.

1. Abra a planilha → **Extensões → Apps Script**.
2. No arquivo atual (normalmente `Código.gs`), **renomeie** as duas funções:
   - `function doGet(e)` → `function doGetOriginal(e)`
   - `function doPost(e)` → `function doPostOriginal(e)`

   Não mude mais nada nesse arquivo.
3. Clique em **＋ → Script**, dê o nome `Seguranca` e cole todo o conteúdo de `apps-script/Seguranca.gs`.
4. Em `PINS_INICIAIS`, escreva os PINs **novos** (mínimo 4 caracteres) da RAIANE, do WELKER e, se quiser, da ALANA.
   **Não use as senhas antigas.** Elas ficaram públicas no GitHub.
5. No topo do editor, escolha a função **`configurarSeguranca`** e clique em **Executar**.
   Autorize se o Google pedir. O registro deve mostrar *"PINs definidos para: RAIANE, WELKER, ALANA"*.
6. **Apague os PINs** de `PINS_INICIAIS` (deixe `''`) e salve. Eles já ficaram guardados com criptografia nas Propriedades do script.
7. **Implantar → Gerenciar implantações → ✏️ (editar) → Versão: "Nova versão" → Implantar.**
   Assim a URL `/exec` continua a mesma e o site não precisa ser alterado.

> Se aparecer "Erro no servidor: doGetOriginal is not defined", o passo 2 não foi feito.

### Configurações (no topo do Seguranca.gs)

| Opção | Padrão | Efeito |
|---|---|---|
| `EXIGIR_PIN_TODOS` | `false` | `true` = todo operador precisa de PIN. `false` = só a gerência e quem já cadastrou PIN. |
| `ADMINS` | `RAIANE, WELKER` | Quem vê a aba **Gerência**, vê a equipe toda e gerencia operadores e PINs. |
| `SESSAO_HORAS` | `12` | Por quanto tempo o login vale. |

Funções para rodar pelo editor quando precisar:
- `encerrarTodasAsSessoes`: desconecta todo mundo, por exemplo se um celular for perdido.
- `listarUsuariosComPin`: mostra quem tem PIN (os PINs em si não aparecem).

---

## Como funciona o acesso

- **Gerência** (RAIANE, WELKER) entra sempre com PIN. Na aba **Gerência → Equipe → 🔑**, define ou remove o PIN de qualquer operador.
- **Operador** entra escolhendo o nome. Se tiver PIN, digita o PIN.
  - Cada um pode criar ou trocar o próprio PIN em **Painel → Trocar PIN**.
  - O operador só vê e lança os **próprios** agendamentos. O servidor garante isso, não só a tela.
- Depois de 5 PINs errados, o login fica bloqueado por 15 minutos.

## O que mudou em relação à versão antiga

**Segurança**
- As senhas saíram do código. Antes, qualquer pessoa podia vê-las no GitHub e virar "supervisor" mudando o navegador.
- O login agora é conferido no servidor, com sessão assinada que expira.
- Sem login, a planilha não aceita leitura nem gravação.
- Textos vindos da planilha não conseguem mais rodar código na página (proteção contra XSS).
- Campos que começam com `=`, `+` ou `@` não viram fórmula na planilha.
- Política de segurança (CSP): a página só carrega arquivos próprios, sem bibliotecas de terceiros.

**Falhas corrigidas**
- Lançamentos que "pareciam salvos" mas não iam para a planilha: o modo `no-cors` escondia os erros.
- Lançamento duplicado quando a internet oscilava: agora cada envio tem um código único.
- Duas pessoas gravando ao mesmo tempo: as gravações agora passam por uma trava.
- Erro ao abrir agendamentos sem aba identificada; botões com ID repetido; modo "Colar texto" que não abria.
- Painel da gerência lento: agora faz 1 consulta por período, e não 1 por operador por dia.

**Layout**
- Feito para celular: menu fixo embaixo, botões grandes e janelas que sobem de baixo.
- Tema claro e escuro (botão 🌙/☀️ no topo).
- Marca **Impacto Jovem** em todo o site e nas mensagens de WhatsApp.
- Arquivo 40% menor e sem bibliotecas externas, então abre mais rápido no 4G.

## Observações

- As **metas** e as **fotos** dos operadores ficam salvas no aparelho de quem configurou (não vão para a planilha).
- Os rascunhos do modo **Completo** ficam no aparelho por 24 horas.
