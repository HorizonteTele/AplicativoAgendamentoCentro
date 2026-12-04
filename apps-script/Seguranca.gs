/**
 * ============================================================================
 *  Seguranca.gs — Camada de segurança do Agendador Impacto Jovem (Centro)
 * ============================================================================
 *
 *  Este arquivo fica "na frente" do seu código atual do Apps Script. Ele:
 *    • faz o login no SERVIDOR (as senhas não ficam mais no HTML público);
 *    • exige um token de sessão assinado (HMAC) em todas as chamadas;
 *    • impede que um operador leia/lance agendamentos em nome de outro;
 *    • deixa só a gerência criar/editar/excluir operadores e definir PINs;
 *    • bloqueia o login por 15 min após 5 PINs errados;
 *    • limpa os campos contra "injeção de fórmula" na planilha (=, +, @ ...);
 *    • evita lançamentos duplicados quando a internet cai no meio do envio;
 *    • serializa as gravações (LockService) para duas pessoas não gravarem
 *      na mesma linha ao mesmo tempo.
 *
 *  INSTALAÇÃO (uma vez só) — veja também o LEIA-ME.md do repositório:
 *    1. No editor do Apps Script, abra o Code.gs (o código atual) e RENOMEIE:
 *         function doGet(e)   →  function doGetOriginal(e)
 *         function doPost(e)  →  function doPostOriginal(e)
 *    2. Crie um arquivo novo chamado "Seguranca" e cole este conteúdo.
 *    3. Preencha os PINs novos em PINS_INICIAIS (logo abaixo), selecione a
 *       função configurarSeguranca no topo do editor e clique em Executar.
 *    4. APAGUE os PINs de PINS_INICIAIS e salve (eles já ficaram guardados
 *       criptografados nas Propriedades do script).
 *    5. Implantar → Gerenciar implantações → (lápis) → Versão: "Nova versão"
 *       → Implantar. Assim a URL /exec continua a mesma.
 * ============================================================================
 */

var SEG = {
  // true = toda chamada precisa de login. Deixe true depois que o HTML novo
  // estiver no ar (o HTML antigo deixa de funcionar, o que é o objetivo).
  EXIGIR_LOGIN: true,

  // true = TODOS os operadores precisam de PIN. false = só quem tiver PIN
  // cadastrado (e a gerência, que sempre precisa) digita PIN.
  EXIGIR_PIN_TODOS: false,

  // Quem é gerência (vê tudo, gerencia equipe e PINs).
  ADMINS: ['RAIANE', 'WELKER'],

  SESSAO_HORAS: 12,
  MAX_TENTATIVAS: 5,
  BLOQUEIO_MIN: 15,
  UNIDADE: 'Centro',
  MAX_CAMPO: 300,
  PIN_MIN: 4
};

// Preencha, rode configurarSeguranca() e depois APAGUE os valores.
// Não reutilize as senhas antigas: elas estavam públicas no GitHub.
var PINS_INICIAIS = {
  RAIANE: '',
  WELKER: '',
  ALANA: ''
};

/* ------------------------------------------------------------------------ */
/*  Funções para rodar manualmente pelo editor                              */
/* ------------------------------------------------------------------------ */

function configurarSeguranca() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SEG_SECRET')) {
    props.setProperty('SEG_SECRET', Utilities.getUuid() + Utilities.getUuid());
  }
  var feitos = [];
  Object.keys(PINS_INICIAIS).forEach(function (u) {
    var pin = PINS_INICIAIS[u];
    if (pin) { definirPin_(u, pin); feitos.push(normUser_(u)); }
  });
  Logger.log('Segredo de sessão OK. PINs definidos para: ' + (feitos.join(', ') || '(nenhum)'));
  Logger.log('Agora apague os valores de PINS_INICIAIS e salve o arquivo.');
}

/** Derruba TODAS as sessões abertas (todo mundo precisa entrar de novo). */
function encerrarTodasAsSessoes() {
  PropertiesService.getScriptProperties()
    .setProperty('SEG_SECRET', Utilities.getUuid() + Utilities.getUuid());
  Logger.log('Todas as sessões foram encerradas.');
}

/** Lista quem tem PIN cadastrado (não mostra os PINs). */
function listarUsuariosComPin() {
  var props = PropertiesService.getScriptProperties().getProperties();
  var lista = Object.keys(props).filter(function (k) { return k.indexOf('PIN_') === 0; })
    .map(function (k) { return k.substring(4); });
  Logger.log(lista.join(', ') || '(nenhum)');
}

/* ------------------------------------------------------------------------ */
/*  Pontos de entrada da Web App                                            */
/* ------------------------------------------------------------------------ */

function doGet(e) { return seguro_('GET', e || {}); }
function doPost(e) { return seguro_('POST', e || {}); }

function seguro_(metodo, e) {
  try {
    var params = copia_(e.parameter || {});
    var corpo = {};
    if (metodo === 'POST') {
      try {
        corpo = JSON.parse((e.postData && e.postData.contents) || '{}');
      } catch (errJson) {
        return resp_({ status: 'error', message: 'Requisição inválida (JSON).' });
      }
      if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
        return resp_({ status: 'error', message: 'Requisição inválida.' });
      }
    }

    var acao = String((metodo === 'GET' ? params.action : corpo.action) || '').trim();

    // ---- Ações públicas (antes do login) ----
    if (acao === 'authInfo') return resp_(authInfo_());
    if (acao === 'login') {
      if (metodo !== 'POST') return resp_({ status: 'error', message: 'Use POST para login.' });
      return resp_(login_(corpo));
    }

    // ---- Sessão ----
    var token = metodo === 'GET' ? params.token : corpo.token;
    delete params.token;
    delete corpo.token;
    var sessao = verificarToken_(token);
    if (!sessao && SEG.EXIGIR_LOGIN) {
      return resp_({ status: 'error', code: 'AUTH', message: 'Sessão expirada. Entre novamente.' });
    }
    var admin = sessao ? sessao.r === 'admin' : false;

    // ---- Ações da própria camada de segurança ----
    if (acao === 'me') {
      return resp_({ status: 'success', usuario: sessao ? sessao.u : '', papel: sessao ? sessao.r : '' });
    }
    if (acao === 'trocarMeuPin') {
      if (!sessao) return resp_({ status: 'error', code: 'AUTH', message: 'Entre primeiro.' });
      return resp_(trocarMeuPin_(sessao.u, corpo));
    }
    if (acao === 'definirPin' || acao === 'removerPin') {
      if (!admin) return resp_({ status: 'error', message: 'Apenas a gerência pode fazer isso.' });
      var alvo = normUser_(corpo.usuario);
      if (!alvo) return resp_({ status: 'error', message: 'Usuário inválido.' });
      if (acao === 'removerPin') {
        if (SEG.ADMINS.indexOf(alvo) >= 0) return resp_({ status: 'error', message: 'A gerência não pode ficar sem PIN.' });
        PropertiesService.getScriptProperties().deleteProperty('PIN_' + alvo);
        revogarSessoes_(alvo);
        return resp_({ status: 'success', message: 'PIN removido.' });
      }
      var pin = String(corpo.pin || '');
      if (pin.length < SEG.PIN_MIN) return resp_({ status: 'error', message: 'O PIN precisa ter pelo menos ' + SEG.PIN_MIN + ' caracteres.' });
      definirPin_(alvo, pin);
      return resp_({ status: 'success', message: 'PIN definido para ' + alvo + '.' });
    }

    // ---- Autorização das ações do código original ----
    var SO_ADMIN = ['saveOperador', 'deleteOperador'];
    if (sessao && !admin && SO_ADMIN.indexOf(acao) >= 0) {
      return resp_({ status: 'error', message: 'Apenas a gerência pode alterar a equipe.' });
    }
    if (sessao && !admin) {
      // Operador só enxerga e lança os próprios agendamentos.
      if (metodo === 'GET' && (acao === 'getAppointments' || acao === 'getAppointmentsRange')) {
        params.assistant = sessao.u;
      }
      if (metodo === 'POST' && (acao === 'saveAppointment' || acao === '')) {
        corpo.assistente = sessao.u;
      }
    }

    if (metodo === 'GET') {
      params = sanitizar_(params);
      var saidaGet = doGetOriginal(montarE_(e, params, null));
      if (acao === 'getOperadores' && !admin) saidaGet = filtrarOperadores_(saidaGet);
      return saidaGet;
    }

    // ---- POST: idempotência + trava de concorrência ----
    var reqId = String(corpo.requestId || '').replace(/[^A-Za-z0-9-]/g, '').substring(0, 64);
    delete corpo.requestId;
    corpo = sanitizar_(corpo);

    var cache = CacheService.getScriptCache();
    if (reqId) {
      var anterior = cache.get('REQ_' + reqId);
      if (anterior) return ContentService.createTextOutput(anterior).setMimeType(ContentService.MimeType.JSON);
    }

    var lock = LockService.getScriptLock();
    if (!lock.tryLock(25000)) {
      return resp_({ status: 'error', message: 'Servidor ocupado. Tente de novo em alguns segundos.' });
    }
    try {
      var saidaPost = doPostOriginal(montarE_(e, params, corpo));
      if (reqId) {
        var txt = conteudo_(saidaPost);
        if (txt && txt.length < 90000 && /"status"\s*:\s*"success"/.test(txt)) cache.put('REQ_' + reqId, txt, 21600);
      }
      return saidaPost;
    } finally {
      try { lock.releaseLock(); } catch (errLock) { /* já liberado pelo código original */ }
    }
  } catch (err) {
    console.error(err);
    return resp_({ status: 'error', message: 'Erro no servidor: ' + (err && err.message ? err.message : err) });
  }
}

/* ------------------------------------------------------------------------ */
/*  Login, PIN e token                                                      */
/* ------------------------------------------------------------------------ */

function authInfo_() {
  var props = PropertiesService.getScriptProperties();
  var lista = operadoresDaPlanilha_();
  var vistos = {};
  var usuarios = [];
  lista.forEach(function (op) {
    var id = normUser_(op.apelido || op.id);
    if (!id || vistos[id]) return;
    vistos[id] = true;
    usuarios.push({
      id: id,
      nome: String(op.nome || id).substring(0, 80),
      cor: corSegura_(op.cor),
      cargo: String(op.cargo || 'Operador').substring(0, 30),
      temPin: !!props.getProperty('PIN_' + id),
      admin: SEG.ADMINS.indexOf(id) >= 0
    });
  });
  // Gerência sempre aparece, mesmo se não estiver na aba de operadores.
  SEG.ADMINS.forEach(function (id) {
    if (vistos[id]) return;
    usuarios.push({ id: id, nome: id, cor: '#64748b', cargo: 'Gerência', temPin: !!props.getProperty('PIN_' + id), admin: true });
  });
  return { status: 'success', auth: true, versao: 2, exigirPinTodos: SEG.EXIGIR_PIN_TODOS, usuarios: usuarios };
}

function login_(corpo) {
  var u = normUser_(corpo.usuario);
  var pin = String(corpo.pin || '');
  if (!u) return { status: 'error', message: 'Selecione seu nome.' };

  var cache = CacheService.getScriptCache();
  var chaveFalha = 'FAIL_' + u;
  var falhas = parseInt(cache.get(chaveFalha) || '0', 10);
  if (falhas >= SEG.MAX_TENTATIVAS) {
    return { status: 'error', message: 'Muitas tentativas erradas. Aguarde ' + SEG.BLOQUEIO_MIN + ' minutos.' };
  }

  var isAdmin = SEG.ADMINS.indexOf(u) >= 0;
  var salvo = PropertiesService.getScriptProperties().getProperty('PIN_' + u);

  if (salvo) {
    if (!pinConfere_(pin, salvo)) {
      cache.put(chaveFalha, String(falhas + 1), SEG.BLOQUEIO_MIN * 60);
      Utilities.sleep(600);
      var restam = SEG.MAX_TENTATIVAS - falhas - 1;
      return { status: 'error', message: 'PIN incorreto.' + (restam > 0 ? ' Restam ' + restam + ' tentativa(s).' : '') };
    }
  } else {
    if (isAdmin) return { status: 'error', message: 'A gerência precisa de PIN. Rode configurarSeguranca() no Apps Script.' };
    if (SEG.EXIGIR_PIN_TODOS) return { status: 'error', message: 'Seu PIN ainda não foi cadastrado. Peça à gerência.' };
    var lista = operadoresDaPlanilha_();
    if (lista.length) {
      var existe = lista.some(function (op) { return normUser_(op.apelido || op.id) === u; });
      if (!existe) return { status: 'error', message: 'Usuário não encontrado na equipe.' };
    }
  }

  cache.remove(chaveFalha);
  var papel = isAdmin ? 'admin' : 'operador';
  var exp = Date.now() + SEG.SESSAO_HORAS * 3600 * 1000;
  return { status: 'success', token: gerarToken_(u, papel, exp), usuario: u, papel: papel, expira: exp };
}

function trocarMeuPin_(u, corpo) {
  var props = PropertiesService.getScriptProperties();
  var salvo = props.getProperty('PIN_' + u);
  if (salvo && !pinConfere_(String(corpo.pinAtual || ''), salvo)) {
    return { status: 'error', message: 'PIN atual incorreto.' };
  }
  var novo = String(corpo.pinNovo || '');
  if (novo.length < SEG.PIN_MIN) return { status: 'error', message: 'O PIN precisa ter pelo menos ' + SEG.PIN_MIN + ' caracteres.' };
  definirPin_(u, novo);
  var exp = Date.now() + SEG.SESSAO_HORAS * 3600 * 1000;
  var papel = SEG.ADMINS.indexOf(u) >= 0 ? 'admin' : 'operador';
  return { status: 'success', message: 'PIN alterado.', token: gerarToken_(u, papel, exp), expira: exp };
}

function definirPin_(usuario, pin) {
  var u = normUser_(usuario);
  var sal = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty('PIN_' + u, sal + ':' + hashPin_(sal, String(pin)));
  revogarSessoes_(u);
}

function revogarSessoes_(u) {
  var props = PropertiesService.getScriptProperties();
  var v = parseInt(props.getProperty('VER_' + u) || '0', 10) + 1;
  props.setProperty('VER_' + u, String(v));
}

function hashPin_(sal, pin) {
  var valor = sal + ':' + pin;
  var bytes = null;
  for (var i = 0; i < 300; i++) {
    bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, (bytes ? hex_(bytes) : '') + valor, Utilities.Charset.UTF_8);
  }
  return hex_(bytes);
}

function pinConfere_(pin, salvo) {
  var partes = String(salvo).split(':');
  if (partes.length !== 2) return false;
  return iguaisTempoConstante_(hashPin_(partes[0], pin), partes[1]);
}

function gerarToken_(u, papel, exp) {
  var props = PropertiesService.getScriptProperties();
  var ver = props.getProperty('VER_' + u) || '0';
  var corpo = Utilities.base64EncodeWebSafe(JSON.stringify({ u: u, r: papel, exp: exp, v: ver }), Utilities.Charset.UTF_8);
  return corpo + '.' + assinar_(corpo);
}

function verificarToken_(token) {
  if (!token || typeof token !== 'string' || token.length > 2000) return null;
  var partes = token.split('.');
  if (partes.length !== 2) return null;
  if (!iguaisTempoConstante_(assinar_(partes[0]), partes[1])) return null;
  var dados;
  try {
    dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'));
  } catch (e) { return null; }
  if (!dados || !dados.u || !dados.exp || Date.now() > dados.exp) return null;
  var verAtual = PropertiesService.getScriptProperties().getProperty('VER_' + dados.u) || '0';
  if (String(dados.v) !== String(verAtual)) return null;
  // O papel é sempre recalculado: tirar alguém da lista ADMINS vale na hora.
  dados.r = SEG.ADMINS.indexOf(dados.u) >= 0 ? 'admin' : 'operador';
  return dados;
}

function assinar_(texto) {
  var props = PropertiesService.getScriptProperties();
  var segredo = props.getProperty('SEG_SECRET');
  if (!segredo) {
    segredo = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('SEG_SECRET', segredo);
  }
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, segredo)).replace(/=+$/, '');
}

/* ------------------------------------------------------------------------ */
/*  Utilitários                                                             */
/* ------------------------------------------------------------------------ */

function operadoresDaPlanilha_() {
  try {
    var saida = doGetOriginal({ parameter: { action: 'getOperadores', unidade: SEG.UNIDADE }, parameters: { action: ['getOperadores'], unidade: [SEG.UNIDADE] } });
    var j = JSON.parse(conteudo_(saida) || '{}');
    return (j && j.status === 'success' && Array.isArray(j.data)) ? j.data : [];
  } catch (e) {
    return [];
  }
}

/** Para operadores comuns, a lista da equipe não inclui telefone, e-mail, endereço etc. */
function filtrarOperadores_(saida) {
  try {
    var j = JSON.parse(conteudo_(saida) || '{}');
    if (j && Array.isArray(j.data)) {
      j.data = j.data.map(function (op) {
        return { apelido: op.apelido || op.id, id: op.id || op.apelido, nome: op.nome, cor: op.cor, cargo: op.cargo };
      });
    }
    return resp_(j);
  } catch (e) {
    return saida;
  }
}

function sanitizar_(obj) {
  var limpo = {};
  Object.keys(obj).forEach(function (k) {
    if (!/^[A-Za-z0-9_]{1,40}$/.test(k)) return;
    var v = obj[k];
    // Listas simples (ex.: irmãos) viram texto separado por vírgula.
    if (Array.isArray(v)) {
      v = v.filter(function (x) { return typeof x === 'string' || typeof x === 'number'; }).join(', ');
    }
    if (typeof v === 'string') {
      limpo[k] = textoSeguro_(v);
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      limpo[k] = v;
    }
    // Objetos aninhados são descartados (o código original não usa).
  });
  return limpo;
}

function textoSeguro_(v) {
  v = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().substring(0, SEG.MAX_CAMPO);
  // Telefones no formato +55... são mantidos só com dígitos.
  if (/^\+[\d\s().-]+$/.test(v)) return v.replace(/\D/g, '');
  // Bloqueia fórmulas (=HYPERLINK, =IMPORTXML...) gravadas na planilha.
  while (/^[=+@\t\r]/.test(v) || /^-[^\d]/.test(v)) v = v.substring(1).trim();
  return v;
}

function montarE_(e, params, corpo) {
  var parameters = {};
  Object.keys(params).forEach(function (k) { parameters[k] = [params[k]]; });
  var novo = { parameter: params, parameters: parameters, queryString: e.queryString, contextPath: e.contextPath || '' };
  if (corpo) {
    var txt = JSON.stringify(corpo);
    novo.postData = { contents: txt, length: txt.length, type: 'text/plain', name: 'postData' };
    novo.contentLength = txt.length;
  }
  return novo;
}

function conteudo_(saida) {
  try { return saida && typeof saida.getContent === 'function' ? saida.getContent() : ''; } catch (e) { return ''; }
}

function resp_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function copia_(o) {
  var r = {};
  Object.keys(o).forEach(function (k) { r[k] = o[k]; });
  return r;
}

function normUser_(u) {
  return String(u || '').trim().toUpperCase().substring(0, 40);
}

function corSegura_(c) {
  return /^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? String(c) : '#64748b';
}

function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function iguaisTempoConstante_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
