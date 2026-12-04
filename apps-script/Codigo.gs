// =====================================================================
//  IMPACTO JOVEM · AGENDADOR — APPS SCRIPT COMPLETO (v2, com segurança)
// =====================================================================
//  COMO INSTALAR (veja o passo a passo com detalhes no LEIA-ME.md):
//   1. Apague TODO o código atual do editor e cole este arquivo inteiro.
//   2. Na linha PLANILHA_ID, cole o ID da planilha (entre as aspas).
//   3. Em PINS_INICIAIS, escreva os PINs novos.
//   4. No topo do editor escolha "configurarSeguranca" e clique Executar.
//   5. Apague os PINs de PINS_INICIAIS e salve (Ctrl+S).
//   6. Implantar > Gerenciar implantações > ✏️ > Versão: Nova versão > Implantar.
// =====================================================================

// ==================== CONFIGURAÇÃO ====================
// ID da planilha (o trecho entre /d/ e /edit no link dela).
var PLANILHA_ID = 'COLE_AQUI_O_ID_DA_PLANILHA';
var ABA_BRUTA = 'LANÇAMENTOS_BRUTOS';
var TZ = 'America/Sao_Paulo';

var SEG = {
  // ⚠️ MODO TRANSIÇÃO: com false, o SITE ANTIGO continua funcionando junto com o novo
  // (ninguém fica sem lançar durante a troca). Quando todo mundo estiver no site
  // novo, troque para true e publique uma Nova versão — só aí a segurança fica completa.
  EXIGIR_LOGIN: false,
  EXIGIR_PIN_TODOS: false,     // false = só gerência e quem cadastrou PIN digitam PIN
  ADMINS: ['RAIANE', 'WELKER'],// gerência: vê tudo, gerencia equipe e PINs
  SESSAO_HORAS: 12,
  MAX_TENTATIVAS: 5,
  BLOQUEIO_MIN: 15,
  UNIDADE: 'Centro',
  MAX_CAMPO: 300,
  PIN_MIN: 4
};

// Escreva os PINs, rode configurarSeguranca() e depois APAGUE os valores.
// NÃO reutilize as senhas antigas: elas estavam públicas no GitHub.
var PINS_INICIAIS = {
  RAIANE: '',
  WELKER: '',
  ALANA: ''
};

var STATUS_VALIDOS = ['', 'CONFIRMADA', 'JÁ VEIO', 'CANCELADA', 'REAGENDAR', 'NÃO ATENDEU', 'PUXADA',
  'SI SEM INTERESSE', 'MATRICULA', 'DESCLASSIFICADA'];

// =====================================================================
//  FUNÇÕES PARA RODAR MANUALMENTE PELO EDITOR
// =====================================================================

/** Rode uma vez: cria o segredo das sessões e grava os PINs de PINS_INICIAIS. */
function configurarSeguranca() {
  planilha_(); // confere se o ID está certo (dá erro claro se não estiver)
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SEG_SECRET')) props.setProperty('SEG_SECRET', Utilities.getUuid() + Utilities.getUuid());
  var feitos = [];
  Object.keys(PINS_INICIAIS).forEach(function (u) {
    var pin = String(PINS_INICIAIS[u] || '');
    if (!pin) return;
    if (pin.length < SEG.PIN_MIN) throw new Error('O PIN de ' + u + ' precisa de pelo menos ' + SEG.PIN_MIN + ' caracteres.');
    definirPin_(u, pin);
    feitos.push(normUser_(u));
  });
  var semPin = SEG.ADMINS.filter(function (a) { return !props.getProperty('PIN_' + a); });
  Logger.log('✅ Planilha OK. PINs definidos agora para: ' + (feitos.join(', ') || '(nenhum)'));
  if (semPin.length) Logger.log('⚠️ Gerência ainda SEM PIN (não vai conseguir entrar): ' + semPin.join(', '));
  Logger.log('👉 Agora apague os PINs de PINS_INICIAIS e salve o arquivo.');
  if (!SEG.EXIGIR_LOGIN) Logger.log('ℹ️ Modo transição ATIVO (EXIGIR_LOGIN: false): o site antigo continua funcionando. Lembre de trocar para true depois.');
}

/** Derruba TODAS as sessões abertas (todo mundo precisa entrar de novo). */
function encerrarTodasAsSessoes() {
  PropertiesService.getScriptProperties().setProperty('SEG_SECRET', Utilities.getUuid() + Utilities.getUuid());
  Logger.log('Todas as sessões foram encerradas.');
}

/** Mostra quem tem PIN (os PINs em si não aparecem). */
function listarUsuariosComPin() {
  var props = PropertiesService.getScriptProperties().getProperties();
  var lista = Object.keys(props).filter(function (k) { return k.indexOf('PIN_') === 0; })
    .map(function (k) { return k.substring(4); });
  Logger.log(lista.join(', ') || '(nenhum)');
}

// =====================================================================
//  PONTOS DE ENTRADA DA WEB APP
// =====================================================================

function doGet(e) { return seguro_('GET', e || {}); }
function doPost(e) { return seguro_('POST', e || {}); }

function seguro_(metodo, e) {
  try {
    var params = copia_(e.parameter || {});
    var corpo = {};
    if (metodo === 'POST') {
      try { corpo = JSON.parse((e.postData && e.postData.contents) || '{}'); }
      catch (errJson) { return resp_({ status: 'error', message: 'Requisição inválida (JSON).' }); }
      if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return resp_({ status: 'error', message: 'Requisição inválida.' });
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
    if (!sessao && SEG.EXIGIR_LOGIN) return resp_({ status: 'error', code: 'AUTH', message: 'Sessão expirada. Entre novamente.' });
    var admin = sessao ? sessao.r === 'admin' : false;

    // ---- Ações da camada de segurança ----
    if (acao === 'me') return resp_({ status: 'success', usuario: sessao ? sessao.u : '', papel: sessao ? sessao.r : '' });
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

    // ---- Permissões ----
    if (sessao && !admin) {
      if (acao === 'saveOperador' || acao === 'deleteOperador') return resp_({ status: 'error', message: 'Apenas a gerência pode alterar a equipe.' });
      if (metodo === 'GET' && (acao === 'getAppointments' || acao === 'getAppointmentsRange')) params.assistant = sessao.u;
      if (metodo === 'POST' && (acao === 'saveAppointment' || acao === '')) corpo.assistente = sessao.u;
    }

    if (metodo === 'GET') {
      params = sanitizar_(params);
      var saidaGet = rotearGet_(params);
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
    if (!lock.tryLock(25000)) return resp_({ status: 'error', message: 'Servidor ocupado. Tente de novo em alguns segundos.' });
    try {
      // Operador só altera agendamentos que são dele.
      if (sessao && !admin && (acao === 'updateStatus' || acao === 'updateAppointment')) {
        var dono = donoDaLinha_(corpo);
        if (dono === null) return resp_({ status: 'error', message: 'Agendamento não encontrado. Atualize a lista.' });
        if (dono !== sessao.u) return resp_({ status: 'error', message: 'Você só pode alterar os seus próprios agendamentos.' });
      }
      var saidaPost = rotearPost_(corpo);
      if (reqId) {
        var txt = conteudo_(saidaPost);
        if (txt && txt.length < 90000 && /"status"\s*:\s*"success"/.test(txt)) cache.put('REQ_' + reqId, txt, 21600);
      }
      return saidaPost;
    } finally {
      try { lock.releaseLock(); } catch (errLock) { /* já liberado */ }
    }
  } catch (err) {
    console.error(err);
    return resp_({ status: 'error', message: 'Erro no servidor: ' + (err && err.message ? err.message : err) });
  }
}

// ==================== ROTEAMENTO (seu código original) ====================
function rotearPost_(data) {
  if (data.action === 'updateStatus') return updateStatus(data);
  if (data.action === 'saveOperador') return saveOperador(data);
  if (data.action === 'deleteOperador') return deleteOperador(data);
  if (data.action === 'updateAppointment') return updateAppointment(data);
  if (data.action && data.action !== 'saveAppointment') return createResponse('error', 'Ação inválida: ' + data.action);
  return saveAppointment(data);
}

function rotearGet_(params) {
  var action = params.action;
  if (action === 'getAppointmentsRange') return getAppointmentsRange(params);
  if (action === 'getAppointments') return getAppointments(params);
  if (action === 'getOperadores') return getOperadores(params);
  return createResponse('error', 'Ação GET inválida: ' + action);
}

// =====================================================================
//  AGENDAMENTOS
// =====================================================================

function saveAppointment(data) {
  try {
    if (!data.jovem || !data.responsavel || !data.data || !data.horario || !data.assistente) throw new Error('Campos obrigatórios faltando');
    if (!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(String(data.data))) throw new Error('Data inválida (use DD/MM/AAAA): ' + data.data);

    var puxada = data.isPuxada === true || data.isPuxada === 'true';
    var sheetName = getSheetNameFromDate(data.data);
    var spreadsheet = planilha_();
    var sheet = getOrCreateSheet(spreadsheet, sheetName);

    var colunaJovem = data.jovem;
    if (data.idade) colunaJovem += ' (' + data.idade + ' anos)';
    if (data.irmaos) colunaJovem += '; Irmãos: ' + data.irmaos;

    var situacao = puxada ? 'PUXADA' : '';
    var horarioTexto = data.horario;
    var codigoFinal = data.codigo || gerarIdAgendamento();

    // 1) Aba mensal
    sheet.appendRow([
      data.data, data.assistente, colunaJovem, data.responsavel, data.numero_jovem || '', data.numero_responsavel || '',
      'Local: ' + (data.local || 'Centro'), horarioTexto, situacao, codigoFinal, data.horario_lancamento || ''
    ]);
    var lastRow = sheet.getLastRow();
    var horarioCell = sheet.getRange(lastRow, 8);
    horarioCell.setNumberFormat('@STRING@');
    horarioCell.setValue(horarioTexto);

    var corOperador = getOperadorCor(data.assistente);
    if (corOperador) aplicarCorNaLinha(sheet, lastRow, corOperador);

    // 2) Cópia na aba bruta
    salvarLancamentoBruto(spreadsheet, {
      id: codigoFinal, dataRegistro: new Date(), dataAgendamento: data.data, assistente: data.assistente,
      jovem: colunaJovem, responsavel: data.responsavel, telJovem: data.numero_jovem || '',
      telResponsavel: data.numero_responsavel || '', local: 'Local: ' + (data.local || 'Centro'), horario: horarioTexto,
      situacao: situacao, codigo: codigoFinal, tipo: puxada ? 'PUXADA' : 'AGENDAMENTO', abaMensal: sheetName, origem: 'APP'
    });

    return createResponse('success', 'Agendamento salvo!', { sheetName: sheetName, rowId: lastRow, jovem: data.jovem, horario: horarioTexto, codigo: codigoFinal });
  } catch (error) {
    Logger.log('❌ Erro ao salvar: ' + error.toString());
    return createResponse('error', error.toString());
  }
}

function updateStatus(data) {
  try {
    var novo = String(data.newStatus || '');
    if (STATUS_VALIDOS.indexOf(novo) < 0) throw new Error('Status inválido: ' + novo);
    var spreadsheet = planilha_();
    var sheet = abaMensal_(spreadsheet, data.sheetName);
    var rowId = localizarLinha_(sheet, data.rowId, data.codigo);
    if (rowId < 0) throw new Error('Agendamento não encontrado (a planilha pode ter mudado). Atualize a lista.');

    var cell = sheet.getRange(rowId, 9);
    var oldValue = cell.getValue();
    cell.setValue(novo);

    var codigo = sheet.getRange(rowId, 10).getValue();
    if (codigo) atualizarStatusNaAbaBruta(spreadsheet, codigo, novo);

    SpreadsheetApp.flush();
    return createResponse('success', 'Status atualizado!', { rowId: rowId, oldStatus: oldValue, newStatus: novo });
  } catch (error) {
    Logger.log('❌ Erro ao atualizar status: ' + error.toString());
    return createResponse('error', error.toString());
  }
}

function updateAppointment(data) {
  try {
    if (data.data && !/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(String(data.data))) throw new Error('Data inválida (use DD/MM/AAAA).');
    var spreadsheet = planilha_();
    var sheet = abaMensal_(spreadsheet, data.sheetName);
    var rowId = localizarLinha_(sheet, data.rowId, data.codigo);
    if (rowId < 0) throw new Error('Agendamento não encontrado (a planilha pode ter mudado). Atualize a lista.');

    var codigo = sheet.getRange(rowId, 10).getValue();

    if (data.jovem) sheet.getRange(rowId, 3).setValue(data.jovem);
    if (data.responsavel) sheet.getRange(rowId, 4).setValue(data.responsavel);
    if (data.telefone_jovem !== undefined) sheet.getRange(rowId, 5).setValue(data.telefone_jovem);
    if (data.telefone_resp !== undefined) sheet.getRange(rowId, 6).setValue(data.telefone_resp);
    if (data.local) sheet.getRange(rowId, 7).setValue('Local: ' + data.local);
    if (data.horario) sheet.getRange(rowId, 8).setNumberFormat('@STRING@').setValue(data.horario);
    if (data.data) sheet.getRange(rowId, 1).setValue(data.data);

    // Se a data mudou de mês, a linha vai para a aba do mês novo
    // (senão ela "some" do app, que procura só na aba do mês).
    var abaFinal = sheet.getName(), linhaFinal = rowId;
    if (data.data && getSheetNameFromDate(data.data) !== sheet.getName()) {
      var destino = getOrCreateSheet(spreadsheet, getSheetNameFromDate(data.data));
      var valores = sheet.getRange(rowId, 1, 1, 11).getValues()[0];
      valores[0] = data.data;
      valores[7] = fmtHorario(valores[7]);
      destino.appendRow(valores);
      linhaFinal = destino.getLastRow();
      destino.getRange(linhaFinal, 8).setNumberFormat('@STRING@').setValue(valores[7]);
      var cor = getOperadorCor(valores[1]);
      if (cor) aplicarCorNaLinha(destino, linhaFinal, cor);
      // Limpa a linha antiga sem apagar (não desloca as outras linhas).
      var antiga = sheet.getRange(rowId, 1, 1, Math.max(11, sheet.getLastColumn()));
      antiga.clearContent();
      antiga.setBackground(null).setFontColor(null).setFontWeight('normal');
      abaFinal = destino.getName();
    }

    if (codigo) {
      atualizarEdicaoNaAbaBruta(spreadsheet, codigo, {
        dataAgendamento: data.data, jovem: data.jovem, responsavel: data.responsavel,
        telJovem: data.telefone_jovem, telResponsavel: data.telefone_resp,
        local: data.local ? 'Local: ' + data.local : undefined, horario: data.horario,
        abaMensal: abaFinal
      });
    }

    SpreadsheetApp.flush();
    return createResponse('success', abaFinal === sheet.getName() ? 'Agendamento atualizado!' : 'Agendamento movido para ' + abaFinal + '.', { sheetName: abaFinal, rowId: linhaFinal });
  } catch (error) {
    Logger.log('❌ Erro ao editar: ' + error.toString());
    return createResponse('error', error.toString());
  }
}

/** Mantém o nome antigo: busca de um dia para um operador. */
function getAppointments(params) {
  if (!params.assistant) return createResponse('error', 'Assistente não informado');
  var d = params.date || '';
  return getAppointmentsRange({ start: d, end: d, assistant: params.assistant });
}

/** start/end no formato yyyy-MM-dd. assistant opcional (vazio = todos). */
function getAppointmentsRange(params) {
  try {
    var start = params.start || '';
    var end = params.end || start;
    var iso = /^\d{4}-\d{2}-\d{2}$/;
    if (start && (!iso.test(start) || !iso.test(end))) throw new Error('Datas inválidas (use AAAA-MM-DD).');
    if (start && end < start) throw new Error('A data final vem antes da inicial.');
    if (start && (new Date(end + 'T12:00:00') - new Date(start + 'T12:00:00')) / 86400000 > 370) throw new Error('Período máximo: 1 ano.');
    if (!start) throw new Error('Informe o período (start/end).');
    var who = (params.assistant || '').toString().trim().toUpperCase();
    var ss = planilha_();
    var out = [];

    var wanted = {};
    var a = new Date(start + 'T12:00:00'), b = new Date(end + 'T12:00:00');
    for (var d = new Date(a.getFullYear(), a.getMonth(), 1); d <= b; d.setMonth(d.getMonth() + 1)) {
      wanted[getSheetNameFromDate(Utilities.formatDate(d, TZ, 'dd/MM/yyyy'))] = true;
    }

    ss.getSheets().forEach(function (sh) {
      var n = sh.getName();
      if (!wanted[n]) return;
      var vals = sh.getDataRange().getValues();
      for (var i = 1; i < vals.length; i++) {
        var r = vals[i];
        var op = r[1] ? r[1].toString().trim() : '';
        if (!op || (who && op.toUpperCase() !== who)) continue;
        var day = r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd') : isoFromBR(r[0]);
        if (day < start || day > end) continue;
        out.push({
          rowId: i + 1, sheetName: n, data: day ? day.split('-').reverse().join('/') : '', assistente: op,
          jovem: String(r[2] || ''), responsavel: String(r[3] || ''), telefone_jovem: String(r[4] || ''),
          telefone_resp: String(r[5] || ''), local: String(r[6] || ''), horario: fmtHorario(r[7]),
          situacao: String(r[8] || ''), codigo: String(r[9] || '')
        });
      }
    });
    return createResponse('success', 'OK', out);
  } catch (error) {
    Logger.log('❌ Erro ao buscar por período: ' + error.toString());
    return createResponse('error', error.toString());
  }
}

function isoFromBR(v) {
  var m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '';
}

function fmtHorario(v) {
  if (!v) return '';
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'HH:mm');
  var s = v.toString().trim();
  if (s.indexOf('T') !== -1 || s.indexOf('Z') !== -1) {
    var d = new Date(s);
    if (!isNaN(d)) return Utilities.formatDate(d, TZ, 'HH:mm');
  }
  return /^\d{1,2}:\d{2}$/.test(s) ? s : (s.split(' ')[0] || s);
}

/** Só aceita abas de mês (ex.: DEZEMBRO-2026). Impede mexer em OPERADORES etc. */
function abaMensal_(spreadsheet, nome) {
  nome = String(nome || '');
  if (!/^[A-ZÇ]+-\d{4}$/.test(nome)) throw new Error('Aba inválida: ' + nome);
  var sheet = spreadsheet.getSheetByName(nome);
  if (!sheet) throw new Error('Aba "' + nome + '" não encontrada.');
  return sheet;
}

/**
 * Confere se a linha ainda é a do agendamento (pelo código). Se alguém
 * apagou/inseriu linhas na planilha, procura o código na aba.
 */
function localizarLinha_(sheet, rowId, codigo) {
  var row = parseInt(rowId, 10);
  var last = sheet.getLastRow();
  codigo = String(codigo || '').trim();
  if (row >= 2 && row <= last) {
    if (!codigo) return row;
    if (String(sheet.getRange(row, 10).getValue()).trim() === codigo) return row;
  }
  if (codigo && last >= 2) {
    var cods = sheet.getRange(2, 10, last - 1, 1).getValues();
    for (var i = 0; i < cods.length; i++) if (String(cods[i][0]).trim() === codigo) return i + 2;
  }
  return -1;
}

/** Operador (coluna B) da linha que será alterada, ou null se não achar. */
function donoDaLinha_(corpo) {
  try {
    var sheet = abaMensal_(planilha_(), corpo.sheetName);
    var row = localizarLinha_(sheet, corpo.rowId, corpo.codigo);
    if (row < 0) return null;
    return normUser_(sheet.getRange(row, 2).getValue());
  } catch (e) {
    return null;
  }
}

// =====================================================================
//  ABA BRUTA / BACKUP
// =====================================================================

function getOrCreateAbaBruta(spreadsheet) {
  var sheet = spreadsheet.getSheetByName(ABA_BRUTA);
  if (!sheet) sheet = spreadsheet.insertSheet(ABA_BRUTA);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['ID', 'DATA_REGISTRO', 'DATA_AGENDAMENTO', 'ASSISTENTE', 'JOVEM', 'RESPONSÁVEL', 'TEL_JOVEM', 'TEL_RESPONSÁVEL', 'LOCAL', 'HORÁRIO', 'SITUAÇÃO', 'CÓDIGO', 'TIPO', 'ABA_MENSAL', 'ORIGEM']);
    sheet.getRange(1, 1, 1, 15).setFontWeight('bold').setBackground('#f1f5f9');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function salvarLancamentoBruto(spreadsheet, item) {
  try {
    getOrCreateAbaBruta(spreadsheet).appendRow([
      item.id || gerarIdAgendamento(), item.dataRegistro || new Date(), item.dataAgendamento || '', item.assistente || '',
      item.jovem || '', item.responsavel || '', item.telJovem || '', item.telResponsavel || '', item.local || '',
      item.horario || '', item.situacao || '', item.codigo || '', item.tipo || '', item.abaMensal || '', item.origem || 'APP'
    ]);
  } catch (error) {
    Logger.log('⚠️ Erro ao salvar na aba bruta: ' + error.toString());
  }
}

function achaLinhaNaAbaBruta(sheet, codigo) {
  var data = sheet.getDataRange().getValues();
  var alvo = codigo.toString().trim();
  for (var i = 1; i < data.length; i++) {
    var idBruto = data[i][0] ? data[i][0].toString().trim() : '';
    var codigoBruto = data[i][11] ? data[i][11].toString().trim() : '';
    if (idBruto === alvo || codigoBruto === alvo) return i + 1;
  }
  return -1;
}

function atualizarStatusNaAbaBruta(spreadsheet, codigo, novoStatus) {
  try {
    var sheet = spreadsheet.getSheetByName(ABA_BRUTA);
    if (!sheet) return;
    var row = achaLinhaNaAbaBruta(sheet, codigo);
    if (row > 0) sheet.getRange(row, 11).setValue(novoStatus);
  } catch (error) {
    Logger.log('⚠️ Erro ao atualizar status na aba bruta: ' + error.toString());
  }
}

function atualizarEdicaoNaAbaBruta(spreadsheet, codigo, dados) {
  try {
    var sheet = spreadsheet.getSheetByName(ABA_BRUTA);
    if (!sheet) return;
    var row = achaLinhaNaAbaBruta(sheet, codigo);
    if (row < 0) return;
    if (dados.dataAgendamento !== undefined) sheet.getRange(row, 3).setValue(dados.dataAgendamento);
    if (dados.jovem !== undefined) sheet.getRange(row, 5).setValue(dados.jovem);
    if (dados.responsavel !== undefined) sheet.getRange(row, 6).setValue(dados.responsavel);
    if (dados.telJovem !== undefined) sheet.getRange(row, 7).setValue(dados.telJovem);
    if (dados.telResponsavel !== undefined) sheet.getRange(row, 8).setValue(dados.telResponsavel);
    if (dados.local !== undefined) sheet.getRange(row, 9).setValue(dados.local);
    if (dados.horario !== undefined) sheet.getRange(row, 10).setValue(dados.horario);
    if (dados.abaMensal !== undefined) sheet.getRange(row, 14).setValue(dados.abaMensal);
  } catch (error) {
    Logger.log('⚠️ Erro ao atualizar edição na aba bruta: ' + error.toString());
  }
}

function gerarIdAgendamento() {
  return 'AGD-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 10000);
}

// =====================================================================
//  CORES DO OPERADOR
// =====================================================================

function getOperadorCor(assistente) {
  try {
    var sheet = planilha_().getSheetByName('OPERADORES');
    if (!sheet) return null;
    var allData = sheet.getDataRange().getValues();
    for (var i = 1; i < allData.length; i++) {
      if (allData[i][0] && allData[i][0].toString().trim().toUpperCase() === String(assistente).trim().toUpperCase()) {
        var status = allData[i][10] ? allData[i][10].toString().trim() : 'ATIVO';
        if (status !== 'INATIVO') return allData[i][7] ? allData[i][7].toString().trim() : null;
      }
    }
    return null;
  } catch (e) {
    Logger.log('⚠️ Erro ao buscar cor: ' + e.toString());
    return null;
  }
}

function hexToRgb(hex) {
  if (!hex || hex.charAt(0) !== '#') return null;
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return { r: parseInt(hex.substring(0, 2), 16), g: parseInt(hex.substring(2, 4), 16), b: parseInt(hex.substring(4, 6), 16) };
}

function getLightColor(hex) {
  var rgb = hexToRgb(hex);
  if (!rgb) return '#ffffff';
  var c = function (v) { return Math.round(v + (255 - v) * 0.80).toString(16).padStart(2, '0'); };
  return '#' + c(rgb.r) + c(rgb.g) + c(rgb.b);
}

function aplicarCorNaLinha(sheet, row, cor) {
  try {
    if (!cor || !hexToRgb(cor)) return;
    var lastCol = sheet.getLastColumn();
    if (lastCol < 1) lastCol = 11;
    sheet.getRange(row, 1, 1, lastCol).setBackground(getLightColor(cor));
    sheet.getRange(row, 2).setFontColor(cor).setFontWeight('bold');
  } catch (e) {
    Logger.log('⚠️ Erro ao aplicar cor: ' + e.toString());
  }
}

// =====================================================================
//  OPERADORES
// =====================================================================

function saveOperador(data) {
  try {
    var apelido = String(data.apelido || '').trim().toUpperCase();
    if (!apelido) throw new Error('Apelido obrigatório');
    var spreadsheet = planilha_();
    var sheet = spreadsheet.getSheetByName('OPERADORES');
    if (!sheet) {
      sheet = spreadsheet.insertSheet('OPERADORES');
      sheet.appendRow(['APELIDO', 'NOME', 'TELEFONE', 'NASCIMENTO', 'EMAIL', 'ENDERECO', 'CARGO', 'COR', 'UNIDADE', 'DATA_CADASTRO', 'STATUS']);
      sheet.getRange(1, 1, 1, 11).setFontWeight('bold').setBackground('#f1f5f9');
    }

    var allData = sheet.getDataRange().getValues();
    var rowToUpdate = -1, corAntiga = '';
    for (var i = 1; i < allData.length; i++) {
      if (allData[i][0] && allData[i][0].toString().trim().toUpperCase() === apelido) {
        rowToUpdate = i + 1;
        corAntiga = String(allData[i][7] || '').trim();
        break;
      }
    }

    var cor = hexToRgb(data.cor) ? data.cor : '#6366f1';
    var rowData = [
      apelido, data.nome || '', data.telefone || '', data.nascimento || '', data.email || '', data.endereco || '',
      data.cargo || 'Operador', cor, data.unidade || 'Centro', data.horario_cadastro || new Date().toLocaleString('pt-BR'), 'ATIVO'
    ];
    if (rowToUpdate > 0) sheet.getRange(rowToUpdate, 1, 1, 11).setValues([rowData]);
    else sheet.appendRow(rowData);

    // Recolore as linhas antigas só se a cor mudou (antes recolorida sempre = lento).
    if (rowToUpdate > 0 && corAntiga.toLowerCase() !== cor.toLowerCase()) {
      try {
        spreadsheet.getSheets().forEach(function (monthSheet) {
          if (!/^[A-ZÇ]+-\d{4}$/.test(monthSheet.getName())) return;
          var monthData = monthSheet.getDataRange().getValues();
          for (var r = 1; r < monthData.length; r++) {
            if (monthData[r][1] && monthData[r][1].toString().trim().toUpperCase() === apelido) aplicarCorNaLinha(monthSheet, r + 1, cor);
          }
        });
      } catch (colorErr) {
        Logger.log('⚠️ Erro ao atualizar cores existentes: ' + colorErr.toString());
      }
    }

    SpreadsheetApp.flush();
    return createResponse('success', 'Operador salvo!', { apelido: apelido });
  } catch (error) {
    Logger.log('❌ Erro ao salvar operador: ' + error.toString());
    return createResponse('error', error.toString());
  }
}

function deleteOperador(data) {
  try {
    var alvo = String(data.apelido || '').trim().toUpperCase();
    if (SEG.ADMINS.indexOf(alvo) >= 0) return createResponse('error', 'Não é possível excluir alguém da gerência pelo app.');
    var sheet = planilha_().getSheetByName('OPERADORES');
    if (!sheet) return createResponse('error', 'Aba OPERADORES não encontrada');
    var allData = sheet.getDataRange().getValues();
    for (var i = 1; i < allData.length; i++) {
      if (allData[i][0] && allData[i][0].toString().trim().toUpperCase() === alvo) {
        sheet.getRange(i + 1, 11).setValue('INATIVO');
        PropertiesService.getScriptProperties().deleteProperty('PIN_' + alvo);
        revogarSessoes_(alvo);
        SpreadsheetApp.flush();
        return createResponse('success', 'Operador excluído!');
      }
    }
    return createResponse('error', 'Operador não encontrado na planilha');
  } catch (error) {
    Logger.log('❌ Erro ao excluir: ' + error.toString());
    return createResponse('error', error.toString());
  }
}

function lerOperadores_(unidade) {
  var sheet = planilha_().getSheetByName('OPERADORES');
  if (!sheet) return [];
  var allData = sheet.getDataRange().getValues();
  var operadores = [];
  for (var i = 1; i < allData.length; i++) {
    var row = allData[i];
    var status = row[10] ? row[10].toString().trim() : 'ATIVO';
    var rowUnidade = row[8] ? row[8].toString().trim() : '';
    if (!row[0] || status === 'INATIVO' || (rowUnidade !== unidade && rowUnidade !== '')) continue;
    operadores.push({
      apelido: row[0].toString().trim(),
      nome: row[1] ? row[1].toString().trim() : '',
      telefone: row[2] ? row[2].toString().trim() : '',
      nascimento: row[3] instanceof Date ? Utilities.formatDate(row[3], TZ, 'dd/MM/yyyy') : (row[3] ? row[3].toString().trim() : ''),
      email: row[4] ? row[4].toString().trim() : '',
      endereco: row[5] ? row[5].toString().trim() : '',
      cargo: row[6] ? row[6].toString().trim() : 'Operador',
      cor: row[7] ? row[7].toString().trim() : '#6366f1',
      unidade: rowUnidade
    });
  }
  return operadores;
}

function getOperadores(params) {
  try {
    return createResponse('success', 'OK', lerOperadores_(params.unidade || SEG.UNIDADE));
  } catch (error) {
    Logger.log('❌ Erro ao buscar operadores: ' + error.toString());
    return createResponse('error', error.toString());
  }
}

// =====================================================================
//  FUNÇÕES AUXILIARES DA PLANILHA
// =====================================================================

var _planilhaCache = null;
function planilha_() {
  if (_planilhaCache) return _planilhaCache;
  var id = String(PLANILHA_ID || '').trim();
  if (id && id !== 'COLE_AQUI_O_ID_DA_PLANILHA') {
    _planilhaCache = SpreadsheetApp.openById(id);
  } else {
    try { _planilhaCache = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { _planilhaCache = null; }
    if (!_planilhaCache) throw new Error('Cole o ID da planilha na linha PLANILHA_ID do Apps Script.');
  }
  return _planilhaCache;
}

function getSheetNameFromDate(dateString) {
  var parts = String(dateString).split('/');
  var month = parseInt(parts[1], 10);
  var year = parts[2];
  var monthNames = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
  if (!(month >= 1 && month <= 12) || !/^\d{4}$/.test(year || '')) throw new Error('Data inválida: ' + dateString);
  return monthNames[month - 1] + '-' + year;
}

function getOrCreateSheet(spreadsheet, sheetName) {
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) {
    var templateSheet = spreadsheet.getSheetByName('EM BRANCO');
    if (!templateSheet) throw new Error('Aba template "EM BRANCO" não encontrada!');
    sheet = templateSheet.copyTo(spreadsheet);
    sheet.setName(sheetName);
    sheet.showSheet();
    if (sheet.getLastColumn() >= 8) sheet.getRange(2, 8, sheet.getMaxRows() - 1, 1).setNumberFormat('@STRING@');
  }
  return sheet;
}

function createResponse(status, message, data) {
  var response = { status: status, message: message };
  if (data !== undefined) response.data = data;
  return ContentService.createTextOutput(JSON.stringify(response)).setMimeType(ContentService.MimeType.JSON);
}

// =====================================================================
//  LOGIN, PIN E TOKEN
// =====================================================================

function authInfo_() {
  var props = PropertiesService.getScriptProperties();
  var lista = [];
  try { lista = lerOperadores_(SEG.UNIDADE); } catch (e) { lista = []; }
  var vistos = {}, usuarios = [];
  lista.forEach(function (op) {
    var id = normUser_(op.apelido);
    if (!id || vistos[id]) return;
    vistos[id] = true;
    usuarios.push({
      id: id, nome: String(op.nome || id).substring(0, 80), cor: corSegura_(op.cor),
      cargo: String(op.cargo || 'Operador').substring(0, 30),
      temPin: !!props.getProperty('PIN_' + id), admin: SEG.ADMINS.indexOf(id) >= 0
    });
  });
  SEG.ADMINS.forEach(function (id) {
    if (vistos[id]) return;
    usuarios.push({ id: id, nome: id, cor: '#64748b', cargo: 'Gerência', temPin: !!props.getProperty('PIN_' + id), admin: true });
  });
  return { status: 'success', auth: true, versao: 2, exigirLogin: SEG.EXIGIR_LOGIN, exigirPinTodos: SEG.EXIGIR_PIN_TODOS, usuarios: usuarios };
}

function login_(corpo) {
  var u = normUser_(corpo.usuario);
  var pin = String(corpo.pin || '');
  if (!u) return { status: 'error', message: 'Selecione seu nome.' };

  var cache = CacheService.getScriptCache();
  var chaveFalha = 'FAIL_' + u;
  var falhas = parseInt(cache.get(chaveFalha) || '0', 10);
  if (falhas >= SEG.MAX_TENTATIVAS) return { status: 'error', message: 'Muitas tentativas erradas. Aguarde ' + SEG.BLOQUEIO_MIN + ' minutos.' };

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
    var existe = lerOperadores_(SEG.UNIDADE).some(function (op) { return normUser_(op.apelido) === u; });
    if (!existe) return { status: 'error', message: 'Usuário não encontrado na equipe.' };
  }

  cache.remove(chaveFalha);
  var papel = isAdmin ? 'admin' : 'operador';
  var exp = Date.now() + SEG.SESSAO_HORAS * 3600 * 1000;
  return { status: 'success', token: gerarToken_(u, papel, exp), usuario: u, papel: papel, expira: exp };
}

function trocarMeuPin_(u, corpo) {
  var salvo = PropertiesService.getScriptProperties().getProperty('PIN_' + u);
  if (salvo && !pinConfere_(String(corpo.pinAtual || ''), salvo)) return { status: 'error', message: 'PIN atual incorreto.' };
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
  props.setProperty('VER_' + u, String(parseInt(props.getProperty('VER_' + u) || '0', 10) + 1));
}

function hashPin_(sal, pin) {
  var valor = sal + ':' + pin, bytes = null;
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
  var ver = PropertiesService.getScriptProperties().getProperty('VER_' + u) || '0';
  var corpo = Utilities.base64EncodeWebSafe(JSON.stringify({ u: u, r: papel, exp: exp, v: ver }), Utilities.Charset.UTF_8);
  return corpo + '.' + assinar_(corpo);
}

function verificarToken_(token) {
  if (!token || typeof token !== 'string' || token.length > 2000) return null;
  var partes = token.split('.');
  if (partes.length !== 2) return null;
  if (!iguaisTempoConstante_(assinar_(partes[0]), partes[1])) return null;
  var dados;
  try { dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8')); }
  catch (e) { return null; }
  if (!dados || !dados.u || !dados.exp || Date.now() > dados.exp) return null;
  var verAtual = PropertiesService.getScriptProperties().getProperty('VER_' + dados.u) || '0';
  if (String(dados.v) !== String(verAtual)) return null;
  dados.r = SEG.ADMINS.indexOf(dados.u) >= 0 ? 'admin' : 'operador'; // papel sempre recalculado
  return dados;
}

function assinar_(texto) {
  var props = PropertiesService.getScriptProperties();
  var segredo = props.getProperty('SEG_SECRET');
  if (!segredo) { segredo = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('SEG_SECRET', segredo); }
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, segredo)).replace(/=+$/, '');
}

// =====================================================================
//  UTILITÁRIOS
// =====================================================================

/** Para operadores comuns, a lista da equipe não traz telefone, e-mail, endereço. */
function filtrarOperadores_(saida) {
  try {
    var j = JSON.parse(conteudo_(saida) || '{}');
    if (j && Array.isArray(j.data)) {
      j.data = j.data.map(function (op) { return { apelido: op.apelido, nome: op.nome, cor: op.cor, cargo: op.cargo }; });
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
    if (Array.isArray(v)) v = v.filter(function (x) { return typeof x === 'string' || typeof x === 'number'; }).join(', ');
    if (typeof v === 'string') limpo[k] = textoSeguro_(v);
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) limpo[k] = v;
  });
  return limpo;
}

function textoSeguro_(v) {
  v = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().substring(0, SEG.MAX_CAMPO);
  if (/^\+[\d\s().-]+$/.test(v)) return v.replace(/\D/g, '');            // +55 (31)... → só dígitos
  while (/^[=+@\t\r]/.test(v) || /^-[^\d]/.test(v)) v = v.substring(1).trim(); // bloqueia fórmulas
  return v;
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

function normUser_(u) { return String(u || '').trim().toUpperCase().substring(0, 40); }
function corSegura_(c) { return /^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? String(c) : '#64748b'; }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join(''); }

function iguaisTempoConstante_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
