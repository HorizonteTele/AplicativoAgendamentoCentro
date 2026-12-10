/* =========================================================================
   Impacto Jovem · Agendador Centro — app.js
   - Sem senhas no código: login validado no Apps Script (Seguranca.gs)
   - Todo texto vindo da planilha é inserido com textContent (sem XSS)
   ========================================================================= */
(() => {
'use strict';

/* ------------------------------------------------------------------ */
/* Configuração                                                        */
/* ------------------------------------------------------------------ */
const CONFIG = {
  SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbzWNLTiRrsQ2ViW1amUtY5krKjVJ6L9gMCnD1Cjrm2M_EzfMZKEbzJxEu8g7GCYoq-S/exec',
  UNIDADE: 'Centro',
  TIMEOUT_MS: 30000,
  RASCUNHO_HORAS: 24
};

const UNIDADES = {
  Centro: {
    endereco: 'Rua Curitiba, 656, 11º andar - Centro, Belo Horizonte',
    ref: '(Abaixo da Galeria do Ouvidor, em frente à Casa&Video)'
  },
  Eldorado: {
    endereco: 'Av. João César de Oliveira, 953, 2º andar - Eldorado',
    ref: '(Em frente à Caixa Econômica Federal, ao lado da Oral Centter, próximo ao Big Shopping)'
  }
};

// Usado só se a planilha não devolver a equipe (sem dados pessoais).
const OPERADORES_PADRAO = [
  ['ALANA', 'Amanda Rodrigues', '#3b82f6'], ['BARBÁRA', 'Barbára', '#f472b6'], ['GABRIELA', 'Sophia Martins', '#10b981'],
  ['IGOR', 'Igor Araujo da Silva', '#0891b2'], ['NAIARA', 'Naiara Oliveira', '#8b5cf6'], ['NOEMY', 'Noemy Ferreira', '#ec4899'],
  ['RAIANE', 'Raiane Santos', '#f97316'], ['SHEILA', 'Cristina Almeida', '#ef4444'], ['THAIS', 'Thais Carvalho', '#06b6d4'],
  ['TREINAMENTO', 'Coordenação', '#64748b'], ['WELKER', 'Welker Supervisor', '#a855f7']
].map(([id, nome, cor]) => ({ id, nome, cor, cargo: 'Operador' }));

const STATUS = [
  { v: '', label: 'Pendente', tone: 'warn' },
  { v: 'CONFIRMADA', label: 'Confirmada', tone: 'ok' },
  { v: 'JÁ VEIO', label: 'Já veio', tone: 'ok' },
  { v: 'MATRICULA', label: 'Matrícula', tone: 'ok' },
  { v: 'PUXADA', label: 'Puxada', tone: 'orng' },
  { v: 'REAGENDAR', label: 'Reagendar', tone: 'info' },
  { v: 'NÃO ATENDEU', label: 'Não atendeu', tone: 'bad' },
  { v: 'CANCELADA', label: 'Cancelada', tone: 'bad' },
  { v: 'SI SEM INTERESSE', label: 'Sem interesse', tone: 'bad' },
  { v: 'DESCLASSIFICADA', label: 'Desclassificada', tone: 'gray' }
];
const CONFIRMADOS = ['CONFIRMADA', 'JÁ VEIO', 'MATRICULA'];
const CANCELADOS = ['CANCELADA', 'SI SEM INTERESSE'];
const FILTROS = [
  { id: '', label: 'Todos', test: () => true },
  { id: 'ok', label: 'Confirmados', test: s => CONFIRMADOS.includes(s) },
  { id: 'pend', label: 'Pendentes', test: s => !s },
  { id: 'pux', label: 'Puxadas', test: s => s === 'PUXADA' },
  { id: 'reag', label: 'Reagendar', test: s => s === 'REAGENDAR' },
  { id: 'na', label: 'Não atendeu', test: s => s === 'NÃO ATENDEU' },
  { id: 'canc', label: 'Cancelados', test: s => CANCELADOS.includes(s) }
];
const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

/* Sistema de movimento (motion.js). Se não carregar, tudo funciona sem animação. */
const M = window.IJMotion || new Proxy({}, { get: (_, k) => (k === 'T' || k === 'E' ? undefined : k === 'openDialog' ? (d => d.showModal()) : k === 'closeDialog' ? ((d, v) => d.close(v)) : k === 'leave' ? (() => Promise.resolve()) : k === 'countUp' ? ((e, v, sfx = '') => { e.textContent = v + sfx; }) : () => null) });

const KEYS = { session: 'ij.session', theme: 'ij.theme', drafts: 'ij.rascunhos', metas: 'ij.metas', fotos: 'ij.fotos', unidade: 'ij.unidade' };
// Chaves da versão antiga que guardavam "autenticado=true" no navegador.
['agCentroAuth', 'agCentroSuper', 'agCentroUser', 'agCentroOperadores', 'agCentro'].forEach(k => { try { localStorage.removeItem(k); } catch (_) {} });

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */
const S = {
  session: null,          // { token, user, role, exp }
  authInfo: null,
  ops: [],                // equipe
  mode: 'rapido',
  when: 'proximo',
  drafts: [],
  agenda: { date: new Date(), items: [], filter: '', search: '' },
  today: [],
  admin: { period: 'hoje', start: null, end: null, data: [], all: [], prev: null, pend: [], amanha: 0, from: '', drill: null, metric: 'visitas', hm: 'hora', tab: 'equipe' },
  pres: { day: '0', filter: 'falta', q: '', extra: null },
  ficha: null,
  metas: { diaria: 0, semanal: 0, mensal: 0, taxa: 0 },
  editing: null,
  editingOp: null,
  pinTarget: null,
  conv: { stage: 'conf', status: null, op: '', q: '' }
};

/* ------------------------------------------------------------------ */
/* Utilitários                                                         */
/* ------------------------------------------------------------------ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const byId = id => document.getElementById(id);

/** Cria elementos com segurança (texto sempre via textContent). */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k === 'style') Object.assign(n.style, v);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k in n && typeof v !== 'string') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    n.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return n;
}
function icon(name, cls = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ic ' + cls);
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + name);
  svg.appendChild(use);
  return svg;
}
const str = v => (v == null ? '' : String(v)).trim();
const safeColor = c => (/^#[0-9a-f]{6}$/i.test(str(c)) ? str(c) : '#64748b');
const pad = n => String(n).padStart(2, '0');
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2));
function randInt(min, max) { const a = new Uint32Array(1); crypto.getRandomValues(a); return min + (a[0] % (max - min + 1)); }

/* Datas */
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toBR = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12); x.setDate(x.getDate() + n); return x; }
function nextBusinessDay(from = new Date()) { const d = addDays(from, 1); if (d.getDay() === 0) d.setDate(d.getDate() + 1); return d; }
function parseISO(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(s)); if (!m) return null; const d = new Date(+m[1], +m[2] - 1, +m[3], 12); return d.getMonth() === +m[2] - 1 ? d : null; }
function parseBR(s) { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str(s)); if (!m) return null; const d = new Date(+m[3], +m[2] - 1, +m[1], 12); return d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? d : null; }
const isoToBR = s => { const d = parseISO(s); return d ? toBR(d) : ''; };
const brToISO = s => { const d = parseBR(s); return d ? toISO(d) : ''; };
/** Data vinda da planilha pode ser DD/MM/AAAA, AAAA-MM-DD ou ISO completo. */
function anyToBR(s) {
  s = str(s);
  if (parseBR(s)) return s;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}
const isTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(str(t));
function normTime(t) { const m = /^(\d{1,2})[:hH]?(\d{2})?$/.exec(str(t).replace(/\s/g, '')); if (!m) return str(t); const h = +m[1], mi = m[2] ? +m[2] : 0; return h < 24 && mi < 60 ? `${pad(h)}:${pad(mi)}` : str(t); }
const weekday = d => DIAS[d.getDay()];
function ageFrom(d) { if (!d) return ''; const h = new Date(); let a = h.getFullYear() - d.getFullYear(); if (h.getMonth() < d.getMonth() || (h.getMonth() === d.getMonth() && h.getDate() < d.getDate())) a--; return a > 0 && a < 100 ? a : ''; }

/* Telefones: formato 55 + DDD + número */
function normPhone(v) {
  let d = str(v).replace(/\D/g, '');
  if (!d) return '';
  while (d.startsWith('5555')) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
}
const isPhone = d => /^55\d{10,11}$/.test(d);
function fmtPhone(v) {
  const d = str(v).replace(/\D/g, '');
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : str(v);
}
const waLink = (tel, msg) => `https://wa.me/${encodeURIComponent(normPhone(tel))}?text=${encodeURIComponent(msg)}`;

function titleCase(s) {
  return str(s).replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(Da|De|Do|Das|Dos|E)\b/g, w => w.toLowerCase());
}
const cleanName = s => str(s).replace(/[<>{}[\]\\=]/g, '').replace(/\s+/g, ' ').slice(0, 80);

/* Storage */
const store = {
  get(k, def = null) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (_) { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { toast('Memória do navegador cheia.', 'warning'); } },
  del(k) { try { localStorage.removeItem(k); } catch (_) {} }
};

/* Toast */
function toast(msg, type = 'info') {
  const host = byId('toasts');
  const ic = type === 'success' ? icon('check', 'toast-ic') : null;
  const t = el('div', { class: `toast ${type}`, role: type === 'error' ? 'alert' : null }, ic, el('span', { text: str(msg).slice(0, 300) }));
  while (host.children.length >= 3) host.firstElementChild.remove();
  host.appendChild(t);
  M.enter(t, { y: -18, scale: 0.96, duration: M.T ? M.T.spring : 400, easing: M.E ? M.E.spring : undefined });
  if (ic) M.pop(ic, 1.35);
  let gone = false;
  const close = () => { if (gone) return; gone = true; M.leave(t, { y: -12 }).then(() => t.remove()); };
  t.addEventListener('click', close); // toque para dispensar
  setTimeout(close, type === 'error' ? 5000 : 3200);
}

/* Pico e fim: botão vira "sucesso" com check que estoura + confete */
function flashSuccess(btn, text) {
  if (!btn) return;
  clearSuccess(btn);
  btn._orig = btn.innerHTML;
  btn._origClass = btn.className;
  btn.classList.add('btn-success');
  const ic = icon('check');
  btn.replaceChildren(ic, document.createTextNode(' ' + text));
  M.pop(ic, 1.45);
  M.celebrate(btn);
  btn._succ = setTimeout(() => clearSuccess(btn), 1600);
}
function clearSuccess(btn) {
  if (!btn || !btn._succ) return;
  clearTimeout(btn._succ);
  btn._succ = null;
  btn.innerHTML = btn._orig; // conteúdo estático original do botão
  btn.className = btn._origClass;
}
/** Contador de lançamentos do dia (reforça a conquista). */
function bumpDaily() {
  const k = 'ij.hoje', today = toISO(new Date()), u = S.session ? S.session.user : '';
  const c = store.get(k, {});
  const n = c.d === today && c.u === u ? (c.n || 0) + 1 : 1;
  store.set(k, { d: today, u, n });
  return n;
}

/* Botão ocupado */
function busy(btn, on, label) {
  if (!btn) return;
  if (on) {
    clearSuccess(btn);
    btn.dataset.html = btn.innerHTML;
    btn.disabled = true;
    btn.replaceChildren(icon('refresh', 'spin'), document.createTextNode(' ' + (label || 'Aguarde…')));
  } else {
    btn.disabled = false;
    if (btn.dataset.html != null) btn.innerHTML = btn.dataset.html; // conteúdo original, estático
  }
}

function markInvalid(input, bad) { input.classList.toggle('invalid', !!bad); if (bad) { input.focus(); M.shake(input); } return !bad; }

/* Confirmação */
function confirmar(title, text, okLabel = 'Confirmar') {
  return new Promise(resolve => {
    const d = byId('dlg-confirm');
    byId('confirm-title').textContent = title;
    byId('confirm-text').textContent = text;
    byId('confirm-ok').textContent = okLabel;
    d.returnValue = '';
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    M.openDialog(d);
  });
}

/* ------------------------------------------------------------------ */
/* API (Apps Script)                                                   */
/* ------------------------------------------------------------------ */
class ApiError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

async function request(url, opts, timeout = CONFIG.TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    let text;
    if (window.IJ_DEMO) text = await window.IJ_DEMO.request(url, opts); // modo demonstração (?demo=1)
    else {
      const res = await fetch(url, { ...opts, signal: ctrl.signal, redirect: 'follow', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
      text = await res.text();
    }
    let json;
    try { json = JSON.parse(text); } catch (_) { throw new ApiError('Resposta inválida do servidor. Confira a implantação do Apps Script.', 'BAD_RESPONSE'); }
    if (json && json.code === 'AUTH') { sessionExpired(json.message); throw new ApiError(json.message || 'Sessão expirada.', 'AUTH'); }
    return json;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e.name === 'AbortError') throw new ApiError('Tempo esgotado. Verifique a internet — confira na agenda se salvou antes de repetir.', 'TIMEOUT');
    throw new ApiError('Sem conexão com o servidor.', 'NETWORK');
  } finally {
    clearTimeout(timer);
  }
}

const api = {
  get(action, params = {}, timeout) {
    const q = new URLSearchParams({ action });
    Object.entries(params).forEach(([k, v]) => { if (v != null && v !== '') q.set(k, v); });
    if (S.session) q.set('token', S.session.token);
    return request(`${CONFIG.SCRIPT_URL}?${q}`, { method: 'GET' }, timeout);
  },
  post(payload, timeout) {
    const body = { ...payload };
    if (S.session) body.token = S.session.token;
    return request(CONFIG.SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }, timeout);
  }
};
async function must(p) {
  const j = await p;
  if (!j || j.status !== 'success') throw new ApiError((j && j.message) || 'O servidor recusou a operação.');
  return j;
}

/** Mesmo conteúdo reenviado em até 10 min usa o mesmo requestId → o servidor não duplica. */
const sentKeys = new Map();
function requestIdFor(obj) {
  const key = JSON.stringify(obj);
  const prev = sentKeys.get(key);
  if (prev && Date.now() - prev.ts < 600000) return prev.id;
  const id = uuid();
  sentKeys.set(key, { id, ts: Date.now() });
  return id;
}

async function saveAppointment(fields) {
  const base = { action: 'saveAppointment', ...fields, assistente: S.session.user };
  const requestId = requestIdFor(base);
  return must(api.post({ ...base, requestId, horario_lancamento: new Date().toLocaleString('pt-BR') }));
}

/** Busca agendamentos de um intervalo (uma chamada). Operador comum só recebe os próprios. */
async function fetchRange(startISO, endISO) {
  const assistant = isAdmin() ? '' : S.session.user;
  try {
    const j = await api.get('getAppointmentsRange', { start: startISO, end: endISO, assistant });
    if (j.status === 'success' && Array.isArray(j.data)) {
      return j.data.map(d => ({ ...d, operador: str(d.assistente || d.operador || assistant).toUpperCase() }));
    }
    if (j.status === 'success') return [];
    throw new ApiError(j.message || 'Erro ao buscar agendamentos.');
  } catch (e) {
    if (e.code === 'AUTH' || e.code === 'NETWORK' || e.code === 'TIMEOUT') throw e;
    return fetchRangeLegacy(startISO, endISO); // servidor sem getAppointmentsRange
  }
}
async function fetchRangeLegacy(startISO, endISO) {
  const targets = isAdmin() ? S.ops.map(o => o.id) : [S.session.user];
  const dates = [];
  for (let d = parseISO(startISO); d && toISO(d) <= endISO; d = addDays(d, 1)) dates.push(toISO(d));
  const tasks = [];
  targets.forEach(id => dates.forEach(ds => tasks.push({ id, ds })));
  const out = [];
  for (let i = 0; i < tasks.length; i += 6) {
    const res = await Promise.all(tasks.slice(i, i + 6).map(async ({ id, ds }) => {
      try {
        const j = await api.get('getAppointments', { assistant: id, date: ds }, 15000);
        return j.status === 'success' && Array.isArray(j.data) ? j.data.map(d => ({ ...d, operador: id })) : [];
      } catch (e) { if (e.code === 'AUTH') throw e; return []; }
    }));
    res.forEach(a => out.push(...a));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Tema                                                                */
/* ------------------------------------------------------------------ */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $$('#btn-theme use, #login-theme use').forEach(u => u.setAttribute('href', t === 'dark' ? '#i-sun' : '#i-moon'));
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = t === 'dark' ? '#0d0f30' : '#f4f5fa';
}
function toggleTheme(ev) {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  const btn = ev && ev.currentTarget;
  store.set(KEYS.theme, t);
  if (btn) M.anticipate(btn.querySelector('.ic'), 'theme');
  M.themeSwitch(() => applyTheme(t), btn); // círculo saindo do botão tocado
}
applyTheme(store.get(KEYS.theme) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

/* ------------------------------------------------------------------ */
/* Sessão / login                                                      */
/* ------------------------------------------------------------------ */
const isAdmin = () => !!(S.session && S.session.role === 'admin');
const opById = id => S.ops.find(o => o.id === id);
const opName = id => (opById(id) || {}).nome || id;

function assinatura(userId, unidade) {
  if (userId === 'GABRIELA') return unidade === 'Centro' ? 'Sara Gabriela Silva' : 'Sophia Martins';
  return opName(userId);
}

function sessionExpired(msg) {
  if (!S.session) return;
  S.session = null;
  store.del(KEYS.session);
  toast(msg || 'Sessão expirada. Entre novamente.', 'warning');
  showLogin();
}

async function showLogin() {
  byId('app').hidden = true;
  byId('screen-login').hidden = false;
  M.enter($('.login-card'), { y: 24, scale: 0.97, duration: M.T ? M.T.screen : 380 });
  const sel = byId('login-user');
  const err = byId('login-error');
  const btn = byId('login-btn');
  err.hidden = true;
  btn.disabled = true;
  sel.replaceChildren(el('option', { value: '', text: 'Carregando equipe…' }));
  try {
    const info = await api.get('authInfo', {}, 15000);
    if (!info || info.auth !== true) {
      throw new ApiError('O servidor ainda não tem a camada de segurança. Instale o arquivo Seguranca.gs no Apps Script (veja o LEIA-ME).');
    }
    S.authInfo = info;
    const users = (info.usuarios || []).slice().sort((a, b) => a.id.localeCompare(b.id, 'pt-BR'));
    sel.replaceChildren(el('option', { value: '', text: '— Selecione —' }),
      ...users.map(u => el('option', { value: u.id, text: u.admin ? `${u.id} · gerência` : u.id })));
    const last = store.get('ij.lastUser');
    if (last && users.some(u => u.id === last)) sel.value = last;
    onLoginUserChange();
    btn.disabled = false;
    btn.textContent = 'Entrar';
  } catch (e) {
    S.authInfo = null;
    sel.replaceChildren(el('option', { value: '', text: 'Indisponível' }));
    err.textContent = e.message;
    err.hidden = false;
    btn.textContent = 'Tentar de novo';
    btn.disabled = false;
  }
}

function onLoginUserChange() {
  const id = byId('login-user').value;
  const u = (S.authInfo && S.authInfo.usuarios || []).find(x => x.id === id);
  const needsPin = !!u && (u.temPin || u.admin || S.authInfo.exigirPinTodos);
  byId('login-pin-wrap').hidden = !needsPin;
  const hint = byId('login-hint');
  hint.hidden = !(u && !needsPin);
  hint.textContent = 'Você ainda não tem PIN. Depois de entrar, crie um em Painel → Trocar PIN.';
  byId('login-error').hidden = true;
  if (needsPin) setTimeout(() => byId('login-pin').focus(), 50);
}

async function doLogin(ev) {
  ev.preventDefault();
  if (!S.authInfo) return showLogin();
  const usuario = byId('login-user').value;
  const pin = byId('login-pin').value;
  const err = byId('login-error');
  err.hidden = true;
  if (!usuario) { err.textContent = 'Selecione seu nome.'; err.hidden = false; return; }
  const btn = byId('login-btn');
  busy(btn, true, 'Entrando…');
  try {
    const j = await must(api.post({ action: 'login', usuario, pin }, 20000));
    S.session = { token: j.token, user: j.usuario, role: j.papel, exp: j.expira };
    store.set(KEYS.session, S.session);
    store.set('ij.lastUser', j.usuario);
    byId('login-pin').value = '';
    await M.leave($('.login-card'), { y: -10, scale: 0.96 }); // continuidade: o cartão sai e o app entra
    enterApp();
  } catch (e) {
    err.textContent = e.message;
    err.hidden = false;
    M.shake($('.login-card'));
    byId('login-pin').select();
  } finally {
    busy(btn, false);
  }
}

async function logout() {
  if (S.drafts.length && !(await confirmar('Sair?', 'Os rascunhos do modo Completo continuam salvos neste aparelho por 24h.', 'Sair'))) return;
  S.session = null;
  store.del(KEYS.session);
  showLogin();
}

/* ------------------------------------------------------------------ */
/* Entrada no app                                                      */
/* ------------------------------------------------------------------ */
function enterApp() {
  byId('screen-login').hidden = true;
  byId('app').hidden = false;
  byId('me-name').textContent = S.session.user;
  byId('me-role').hidden = !isAdmin();
  byId('nav-admin').hidden = !isAdmin();
  // Gestão: Painel e Gerência viram uma tela só (Gerência)
  $('.nav-item[data-page="painel"]').hidden = isAdmin();
  S.ops = OPERADORES_PADRAO.slice();
  if (S.authInfo && S.authInfo.usuarios && S.authInfo.usuarios.length) {
    S.ops = S.authInfo.usuarios.map(u => ({ id: u.id, nome: u.nome, cor: safeColor(u.cor), cargo: u.cargo, temPin: u.temPin }));
  }
  fillAssinatura();
  loadOperadores();
  updateProxLabel();
  M.initIndicators();
  M.wireDialogs();
  S.page = null;
  go('agendar');
  M.enter($('.topbar'), { y: -10 });
  M.enter($('.nav'), { y: 16, delay: 60 });
  if (window.IJTour) window.IJTour.offer();
}

async function loadOperadores(showToast) {
  try {
    const j = await must(api.get('getOperadores', { unidade: CONFIG.UNIDADE }));
    const pins = {};
    ((S.authInfo && S.authInfo.usuarios) || []).forEach(u => { pins[u.id] = u.temPin; });
    const list = (j.data || []).map(o => {
      const id = str(o.apelido || o.id).toUpperCase();
      return id && {
        id, nome: str(o.nome) || id, cor: safeColor(o.cor), cargo: str(o.cargo) || 'Operador',
        telefone: str(o.telefone), nascimento: str(o.nascimento), email: str(o.email), endereco: str(o.endereco), temPin: !!pins[id]
      };
    }).filter(Boolean);
    if (list.length) S.ops = list;
    fillAssinatura();
    if (!byId('page-admin').hidden) renderEquipe();
    if (showToast) toast(`Equipe sincronizada (${list.length}).`, 'success');
  } catch (e) {
    if (showToast) toast(e.message, 'error');
  }
}

function fillAssinatura() {
  const sel = byId('m-assinatura');
  sel.replaceChildren(...S.ops.map(o => el('option', { value: o.id, text: o.id })));
  sel.value = S.session ? S.session.user : '';
  sel.disabled = !isAdmin();
}

/* ------------------------------------------------------------------ */
/* Navegação                                                           */
/* ------------------------------------------------------------------ */
const PAGES = ['agendar', 'agenda', 'painel', 'admin'];
function go(page) {
  if (page === 'admin' && !isAdmin()) page = 'agendar';
  if (page === 'painel' && isAdmin()) page = 'admin';
  const prev = S.page;
  S.page = page;
  $$('.page').forEach(p => { p.hidden = p.id !== 'page-' + page; });
  // Continuidade: a tela nova entra do lado em que fica no menu
  if (prev !== page) M.slideIn(byId('page-' + page), prev == null ? 0 : (PAGES.indexOf(page) > PAGES.indexOf(prev) ? 1 : -1));
  $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  window.scrollTo({ top: 0 });
  if (page === 'agenda') loadAgenda();
  if (page === 'painel') loadPainel();
  if (page === 'admin') { loadAdmin(); if (window.IJTour && window.IJTour.offerGestao) window.IJTour.offerGestao(); }
}

function setMode(mode) {
  S.mode = mode;
  $$('#mode-tabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  ['rapido', 'completo', 'texto', 'mensagem'].forEach(m => { byId('panel-' + m).hidden = m !== mode; });
  M.enter(byId('panel-' + mode), { y: 8 });
  if (mode === 'completo') renderDrafts();
}

/* ------------------------------------------------------------------ */
/* Modo Rápido                                                         */
/* ------------------------------------------------------------------ */
function updateProxLabel() {
  const d = nextBusinessDay();
  byId('r-prox-label').textContent = `(${pad(d.getDate())}/${pad(d.getMonth() + 1)})`;
  byId('r-data').min = toISO(new Date());
}

function setWhen(w) {
  S.when = w;
  $$('#r-quando .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.when === w));
  byId('r-data').hidden = w !== 'data';
  if (w === 'data') M.enter(byId('r-data'), { y: -6 });
  if (w === 'data' && !byId('r-data').value) byId('r-data').value = toISO(nextBusinessDay());
}

async function submitRapido(ev) {
  ev.preventDefault();
  const jovem = cleanName(byId('r-jovem').value);
  const resp = cleanName(byId('r-resp').value);
  const tel = normPhone(byId('r-tel').value);
  const hora = normTime(byId('r-hora').value);

  if (!markInvalid(byId('r-jovem'), jovem.length < 2)) return toast('Informe o nome do jovem.', 'warning');
  if (!markInvalid(byId('r-resp'), resp.length < 2)) return toast('Informe o responsável.', 'warning');
  if (!markInvalid(byId('r-tel'), tel && !isPhone(tel))) return toast('Telefone inválido. Use DDD + número.', 'warning');
  if (!markInvalid(byId('r-hora'), !isTime(hora))) return toast('Informe o horário.', 'warning');

  let date;
  if (S.when === 'hoje') date = new Date();
  else if (S.when === 'data') {
    date = parseISO(byId('r-data').value);
    if (!markInvalid(byId('r-data'), !date || toISO(date) < toISO(new Date()))) return toast('Escolha uma data de hoje em diante.', 'warning');
  } else date = nextBusinessDay();
  if (date.getDay() === 0 && !(await confirmar('Domingo?', `${toBR(date)} é domingo. Lançar mesmo assim?`, 'Lançar'))) return;

  const btn = byId('r-submit');
  let ok = false;
  busy(btn, true, 'Lançando…');
  try {
    await saveAppointment({
      jovem: titleCase(jovem), responsavel: titleCase(resp), numero_responsavel: tel, numero_jovem: '',
      horario: hora, local: byId('unidade').value, data: toBR(date), isPuxada: toISO(date) === toISO(new Date())
    });
    ok = true;
    toast(`Agendado: ${titleCase(jovem)} · ${toBR(date)} às ${hora} — ${bumpDaily()}º de hoje 🎉`, 'success');
    clearRapido();
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    busy(btn, false);
    if (ok) flashSuccess(btn, 'Agendado!');
  }
}
function clearRapido() {
  ['r-jovem', 'r-resp', 'r-tel', 'r-hora'].forEach(id => { byId(id).value = ''; byId(id).classList.remove('invalid'); });
  byId('r-jovem').focus();
}

/* ------------------------------------------------------------------ */
/* Modo Completo (rascunhos + mensagens)                               */
/* ------------------------------------------------------------------ */
function loadDrafts() {
  const d = store.get(KEYS.drafts);
  S.drafts = d && Date.now() - d.ts < CONFIG.RASCUNHO_HORAS * 3600000 && Array.isArray(d.items) ? d.items : [];
}
function saveDrafts() { store.set(KEYS.drafts, { ts: Date.now(), items: S.drafts }); }

function addDraft(puxada) {
  const d = puxada ? new Date() : nextBusinessDay();
  S.drafts.push({ id: uuid(), tipo: puxada ? 'PUXADA' : 'AMANHÃ', jovem: '', nasc: '', responsavel: '', tel_resp: '', tel_jovem: '', data: toISO(d), horario: '', irmaos: '', codigo: '', lancado: false });
  saveDrafts();
  renderDrafts();
  const lastCard = $('#c-list .card:last-child');
  M.enter(lastCard, { y: 14, scale: 0.98, duration: M.T ? M.T.spring : 400, easing: M.E ? M.E.springSoft : undefined });
  const last = lastCard && lastCard.querySelector('input');
  if (last) last.focus();
}

function draftField(r, key, label, attrs = {}) {
  const input = el('input', { value: r[key] || '', maxlength: attrs.maxlength || 80, ...attrs });
  input.addEventListener('input', () => { r[key] = input.value; r.lancado = false; saveDrafts(); });
  return el('label', { class: 'field' }, el('span', { text: label }), input);
}

function renderDrafts() {
  const list = byId('c-list');
  list.replaceChildren();
  byId('c-actions').hidden = !S.drafts.length;
  if (!S.drafts.length) {
    list.append(el('div', { class: 'empty', text: 'Nenhum rascunho. Toque em “Próx. dia útil” ou “Puxada”.' }));
    return;
  }
  S.drafts.forEach((r, i) => {
    const rm = el('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Remover', onclick: async () => {
      if ((r.jovem || r.responsavel) && !(await confirmar('Remover rascunho?', r.jovem || 'Este rascunho será apagado.', 'Remover'))) return;
      S.drafts = S.drafts.filter(x => x.id !== r.id);
      saveDrafts();
      M.leave(rm.closest('.card'), { y: 0, x: -24 }).then(renderDrafts);
    } }, icon('trash'));
    list.append(el('div', { class: 'card' },
      el('div', { class: 'rec-head' },
        el('div', { class: 'row' }, el('span', { class: 'badge ' + (r.tipo === 'PUXADA' ? 't-orng' : 't-info'), text: r.tipo === 'PUXADA' ? 'Puxada' : 'Próx. dia útil' }), el('span', { class: 'muted small', text: '#' + (i + 1) }), r.lancado ? el('span', { class: 'badge t-ok', text: 'Lançado' }) : null),
        rm),
      el('div', { class: 'grid-2' },
        draftField(r, 'jovem', 'Jovem *', { autocapitalize: 'words' }),
        draftField(r, 'nasc', 'Nascimento', { type: 'date' }),
        draftField(r, 'responsavel', 'Responsável *', { autocapitalize: 'words' }),
        draftField(r, 'tel_resp', 'Tel. responsável *', { type: 'tel', inputmode: 'tel', maxlength: 20 }),
        draftField(r, 'tel_jovem', 'Tel. jovem', { type: 'tel', inputmode: 'tel', maxlength: 20 }),
        draftField(r, 'data', 'Data *', { type: 'date' }),
        draftField(r, 'horario', 'Horário *', { type: 'time', step: 300 }),
        draftField(r, 'irmaos', 'Irmãos (opcional)', { maxlength: 120 })
      )));
  });
}

function draftProblems(r) {
  const p = [];
  if (cleanName(r.jovem).length < 2) p.push('jovem');
  if (cleanName(r.responsavel).length < 2) p.push('responsável');
  if (!isPhone(normPhone(r.tel_resp))) p.push('telefone do responsável');
  if (r.tel_jovem && !isPhone(normPhone(r.tel_jovem))) p.push('telefone do jovem');
  if (!parseISO(r.data)) p.push('data');
  if (!isTime(normTime(r.horario))) p.push('horário');
  return p;
}

function buildConvocacao(r, tipo, unidade) {
  const d = parseISO(r.data);
  const idade = ageFrom(parseISO(r.nasc));
  const u = UNIDADES[unidade] || UNIDADES.Centro;
  const org = tipo === 'Projeto' ? 'Coordenação | Projeto Impacto Jovem' : 'Instituto Impacto Jovem';
  return [
    '*CONVOCAÇÃO – TESTE VOCACIONAL E CADASTRO GRATUITO*', '',
    `*Jovem:* ${titleCase(r.jovem)}${idade ? ` (${idade} anos)` : ''}`,
    `*Responsável:* ${titleCase(r.responsavel)}`,
    r.irmaos && str(r.irmaos) ? `*Irmãos:* ${str(r.irmaos)}` : null,
    `*Quando:* ${weekday(d)}, ${toBR(d)} às *${normTime(r.horario)}* (chegar 10 min antes)`,
    `*Onde:* ${u.endereco} ${u.ref}`,
    '*Levar:* RG, CPF ou certidão do jovem + comprovante de residência',
    `*Código:* ${r.codigo}`, '',
    'A presença do responsável é indispensável.', '',
    `*${assinatura(S.session.user, unidade)}* | ${org}`
  ].filter(x => x !== null).join('\n');
}

function generateMessages(tipo) {
  const box = byId('c-msgs');
  box.replaceChildren();
  const unidade = byId('unidade').value;
  const validos = [], invalidos = [];
  S.drafts.forEach((r, i) => { const p = draftProblems(r); (p.length ? invalidos : validos).push({ r, i, p }); });
  if (invalidos.length) toast(`Rascunho #${invalidos[0].i + 1}: falta ${invalidos[0].p.join(', ')}.`, 'warning');
  if (!validos.length) return;

  validos.forEach(({ r }) => {
    if (!r.codigo) { r.codigo = (cleanName(r.jovem).split(' ')[0] || 'JOV').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3).padEnd(3, 'X') + randInt(100, 999); saveDrafts(); }
    const msg = buildConvocacao(r, tipo, unidade);
    const ta = el('textarea', { readOnly: true, rows: 9 });
    ta.value = msg;
    const btnSave = el('button', { type: 'button', class: 'btn ' + (r.lancado ? 'btn-ok' : 'btn-primary') + ' grow' }, icon(r.lancado ? 'check' : 'cloud'), r.lancado ? 'Lançado' : 'Lançar');
    btnSave.disabled = !!r.lancado;
    btnSave.addEventListener('click', async () => {
      busy(btnSave, true, 'Lançando…');
      try {
        const nasc = parseISO(r.nasc);
        const date = parseISO(r.data);
        await saveAppointment({
          jovem: titleCase(cleanName(r.jovem)), responsavel: titleCase(cleanName(r.responsavel)),
          numero_responsavel: normPhone(r.tel_resp), numero_jovem: normPhone(r.tel_jovem),
          data_nascimento: nasc ? toBR(nasc) : '', idade: ageFrom(nasc) || '',
          horario: normTime(r.horario), local: unidade, data: toBR(date),
          codigo: r.codigo, irmaos: str(r.irmaos), isPuxada: toISO(date) === toISO(new Date())
        });
        r.lancado = true; saveDrafts();
        delete btnSave.dataset.html;
        btnSave.disabled = true;
        btnSave.className = 'btn btn-ok grow';
        const okIc = icon('check');
        btnSave.replaceChildren(okIc, document.createTextNode('Lançado'));
        M.pop(okIc, 1.45);
        M.celebrate(btnSave);
        toast(`${titleCase(r.jovem)} lançado na planilha — ${bumpDaily()}º de hoje 🎉`, 'success');
        renderDrafts();
      } catch (e) {
        busy(btnSave, false);
        toast(e.message, 'error');
      }
    });
    box.append(el('div', { class: 'card msg-box stack' },
      el('div', { class: 'row between' }, el('strong', { text: titleCase(r.jovem) }), el('span', { class: 'muted small', text: fmtPhone(normPhone(r.tel_resp)) })),
      ta,
      el('div', { class: 'row wrap' },
        el('button', { type: 'button', class: 'btn btn-ghost grow', onclick: () => copy(msg) }, icon('copy'), 'Copiar'),
        el('a', { class: 'btn btn-whats grow', href: waLink(r.tel_resp, msg), target: '_blank', rel: 'noopener noreferrer', onclick: e => M.anticipate(e.currentTarget.querySelector('.ic'), 'send') }, icon('msg'), 'WhatsApp'),
        btnSave)));
  });
  toast(`${validos.length} mensagem(ns) gerada(s).`, 'success');
  M.stagger(box);
  box.scrollIntoView({ behavior: M.reduced && M.reduced() ? 'auto' : 'smooth', block: 'start' });
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copiado!', 'success'); }
  catch (_) { toast('Não foi possível copiar. Selecione o texto manualmente.', 'warning'); }
}

/* ------------------------------------------------------------------ */
/* Modo "Colar texto" (leitor local, nada sai do aparelho)             */
/* ------------------------------------------------------------------ */
const norm = s => str(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function nextWeekday(target) { const d = new Date(); let diff = (target - d.getDay() + 7) % 7; if (diff === 0) diff = 7; return addDays(d, diff); }

function extractTime(text) {
  const t = norm(text);
  let m = t.match(/\b([01]?\d|2[0-3])\s*[:h]\s*([0-5]\d)\b/);
  if (m) return `${pad(+m[1])}:${m[2]}`;
  m = t.match(/\b(\d{1,2})\s*(?:horas?|hrs?|h)\b/);
  if (m && +m[1] < 24) { let h = +m[1]; if (h >= 1 && h <= 7 && /tarde|noite/.test(t)) h += 12; return `${pad(h)}:00`; }
  m = t.match(/\b([1-9]|1[0-2])\s*(?:da\s+)?tarde\b/);
  if (m) { let h = +m[1]; if (h < 12) h += 12; return `${pad(h)}:00`; }
  return '';
}
function extractDate(text) {
  const raw = str(text), t = norm(raw);
  const m = raw.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/);
  if (m) {
    let y = m[3] ? +m[3] : new Date().getFullYear();
    if (y < 100) y += 2000;
    const d = new Date(y, +m[2] - 1, +m[1], 12);
    if (d.getMonth() === +m[2] - 1) return { date: d, sure: true };
  }
  if (/\bhoje\b|puxada/.test(t)) return { date: new Date(), sure: true };
  if (/\bamanha\b|proximo dia util|dia seguinte/.test(t)) return { date: nextBusinessDay(), sure: true };
  const dias = [['domingo', 0], ['segunda', 1], ['terca', 2], ['quarta', 3], ['quinta', 4], ['sexta', 5], ['sabado', 6]];
  for (const [n, i] of dias) if (t.includes(n)) return { date: nextWeekday(i), sure: true };
  return { date: nextBusinessDay(), sure: false };
}
function extractPhone(text) {
  const c = str(text).match(/(?:\+?55)?\s*\(?\d{2}\)?\s*9?\s?\d{4}[-\s]?\d{4}/g);
  return c ? normPhone(c[0]) : '';
}
function afterPatterns(raw, patterns) {
  for (const p of patterns) { const m = raw.match(p); if (m && m[1] && m[1].trim().length > 1) return titleCase(m[1]); }
  return '';
}
const STOP = '(?=,|\\.|\\n|\\d|\\s+(?:amanh|hoje|às|as|para|pra|com|no|na|meu|minha|dia|telefone|numero|número|e\\s+sou)\\b|$)';
function parseTexto(raw) {
  const low = norm(raw);
  const responsavel = afterPatterns(raw, [
    new RegExp('(?:respons[aá]vel|resp\\.?|sou\\s+(?:a|o)\\s+(?:m[aã]e|pai|av[oó]|tia|tio|respons[aá]vel)|m[aã]e|pai)\\s*(?:dele|dela|do jovem|da jovem)?\\s*(?:é|e|:|-)?\\s*([A-Za-zÀ-ÿ ]{2,45}?)' + STOP, 'i'),
    new RegExp('(?:meu nome é|me chamo|aqui é)\\s*([A-Za-zÀ-ÿ ]{2,45}?)' + STOP, 'i')
  ]);
  let jovem = afterPatterns(raw, [
    new RegExp('(?:jovem|aluno|aluna|filho|filha|menino|menina|garoto|garota|neto|neta|sobrinho|sobrinha)\\s*(?:é|e|:|-)?\\s*([A-Za-zÀ-ÿ ]{2,45}?)' + STOP, 'i'),
    new RegExp('(?:marcar|agendar|agenda|colocar|lançar|lancar)\\s+(?:o|a)?\\s*([A-Za-zÀ-ÿ ]{2,45}?)' + STOP, 'i'),
    new RegExp('nome\\s*(?:do jovem|da jovem)?\\s*(?:é|e|:|-)?\\s*([A-Za-zÀ-ÿ ]{2,45}?)' + STOP, 'i')
  ]);
  if (!jovem) {
    const line = raw.split(/\n+/).map(s => s.trim()).find(l => /^[A-Za-zÀ-ÿ ]{3,45}$/.test(l) && !/centro|eldorado|respons|telefone|hor[aá]rio/i.test(l));
    if (line) jovem = titleCase(line);
  }
  const { date, sure } = extractDate(raw);
  const horario = extractTime(raw);
  const telefone = extractPhone(raw);
  const local = /eldorado/.test(low) ? 'Eldorado' : /centro/.test(low) ? 'Centro' : byId('unidade').value;
  const score = [jovem, responsavel, horario, sure, telefone].filter(Boolean).length;
  return { jovem, responsavel, telefone, horario, date, sure, local, score };
}

function analisarTexto() {
  const raw = byId('t-texto').value.trim();
  if (!raw) return toast('Cole uma mensagem primeiro.', 'warning');
  const p = parseTexto(raw);
  byId('t-jovem').value = p.jovem;
  byId('t-resp').value = p.responsavel;
  byId('t-tel').value = p.telefone ? fmtPhone(p.telefone) : '';
  byId('t-hora').value = p.horario;
  byId('t-data').value = toISO(p.date);
  byId('t-local').value = p.local;
  const b = byId('t-score');
  b.className = 'badge ' + (p.score >= 4 ? 't-ok' : p.score >= 3 ? 't-warn' : 't-bad');
  b.textContent = p.score >= 4 ? 'Boa leitura' : p.score >= 3 ? 'Revise' : 'Incompleto';
  byId('t-preview').hidden = false;
  M.enter(byId('t-preview'), { y: 14 });
  M.pop(b, 1.2);
  if (!p.sure) toast('Não achei a data no texto: usei o próximo dia útil. Confira.', 'warning');
  byId('t-preview').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function submitTexto(ev) {
  ev.preventDefault();
  const jovem = cleanName(byId('t-jovem').value), resp = cleanName(byId('t-resp').value);
  const tel = normPhone(byId('t-tel').value), hora = normTime(byId('t-hora').value), date = parseISO(byId('t-data').value);
  if (!markInvalid(byId('t-jovem'), jovem.length < 2)) return toast('Confira o nome do jovem.', 'warning');
  if (!markInvalid(byId('t-resp'), resp.length < 2)) return toast('Confira o responsável.', 'warning');
  if (!markInvalid(byId('t-tel'), tel && !isPhone(tel))) return toast('Telefone inválido.', 'warning');
  if (!markInvalid(byId('t-hora'), !isTime(hora))) return toast('Confira o horário.', 'warning');
  if (!markInvalid(byId('t-data'), !date || toISO(date) < toISO(new Date()))) return toast('Confira a data (hoje em diante).', 'warning');
  const btn = byId('t-submit');
  busy(btn, true, 'Lançando…');
  try {
    await saveAppointment({
      jovem: titleCase(jovem), responsavel: titleCase(resp), numero_responsavel: tel, numero_jovem: '',
      horario: hora, local: byId('t-local').value, data: toBR(date), isPuxada: toISO(date) === toISO(new Date())
    });
    busy(btn, false);
    M.celebrate(btn);
    toast(`Agendado para ${toBR(date)} às ${hora} — ${bumpDaily()}º de hoje 🎉`, 'success');
    limparTexto();
  } catch (e) { toast(e.message, 'error'); }
  finally { busy(btn, false); }
}
function limparTexto() {
  ['t-texto', 't-jovem', 't-resp', 't-tel', 't-hora', 't-data'].forEach(id => { byId(id).value = ''; byId(id).classList.remove('invalid'); });
  byId('t-preview').hidden = true;
}

/* ------------------------------------------------------------------ */
/* Mensagem rápida                                                     */
/* ------------------------------------------------------------------ */
function submitMensagem(ev) {
  ev.preventDefault();
  const jovem = cleanName(byId('m-jovem').value), tel = normPhone(byId('m-tel').value);
  const date = parseISO(byId('m-data').value), hora = normTime(byId('m-hora').value), local = byId('m-local').value;
  if (!markInvalid(byId('m-jovem'), jovem.length < 2)) return toast('Informe o jovem.', 'warning');
  if (!markInvalid(byId('m-tel'), !isPhone(tel))) return toast('Telefone inválido.', 'warning');
  if (!markInvalid(byId('m-data'), !date)) return toast('Informe a data.', 'warning');
  if (!markInvalid(byId('m-hora'), !isTime(hora))) return toast('Informe o horário.', 'warning');
  const u = UNIDADES[local] || UNIDADES.Centro;
  const nome = assinatura(byId('m-assinatura').value || S.session.user, local);
  const msg = `*${weekday(date)}, ${toBR(date)}, às ${hora}*, ${titleCase(jovem)} e responsável devem comparecer à *${u.endereco}*, para o *Teste Vocacional e Cadastramento Gratuito* ao Mercado de Trabalho. Apresentem *RG, comprovante de residência* e procurem por *${nome}*. A presença de ambos é indispensável: o não comparecimento implica no bloqueio de futuras oportunidades no projeto.\n\n${u.ref}`;
  M.anticipate($('#panel-mensagem button[type="submit"] .ic'), 'send');
  window.open(waLink(tel, msg), '_blank', 'noopener,noreferrer');
  toast('Abrindo WhatsApp…', 'success');
}

/* ------------------------------------------------------------------ */
/* Agenda                                                              */
/* ------------------------------------------------------------------ */
/** A planilha grava "Local: Centro"; o app usa só "Centro". */
const localOf = item => str(item && item.local).replace(/^local:\s*/i, '');
const statusInfo = v => STATUS.find(s => s.v === str(v)) || { v: str(v), label: str(v) || 'Pendente', tone: 'gray' };
const loadingBox = txt => el('div', { class: 'loading' }, icon('refresh', 'spin'), el('div', { class: 'small mt-8', text: txt || 'Carregando…' }));

let agendaSeq = 0;
async function loadAgenda() {
  const seq = ++agendaSeq;
  const d = S.agenda.date;
  byId('a-date').value = toISO(d);
  const diff = Math.round((parseISO(toISO(d)) - parseISO(toISO(new Date()))) / 86400000);
  $$('#a-days .seg-btn').forEach(b => b.classList.toggle('active', +b.dataset.days === diff));
  byId('a-title').textContent = `${weekday(d)}, ${toBR(d)}`;
  byId('a-list').replaceChildren(loadingBox('Buscando agendamentos…'));
  try {
    const items = await fetchRange(toISO(d), toISO(d));
    if (seq !== agendaSeq) return; // o usuário trocou de data no meio
    S.agenda.items = items;
    if (toISO(d) === toISO(new Date())) S.today = items;
    renderAgenda(true);
  } catch (e) {
    if (seq !== agendaSeq) return;
    byId('a-list').replaceChildren(el('div', { class: 'empty' }, el('div', { text: e.message }),
      el('button', { type: 'button', class: 'btn btn-ghost mt-12', onclick: loadAgenda }, icon('refresh'), 'Tentar de novo')));
  }
}

function renderAgenda(animate) {
  const items = S.agenda.items;
  const chips = byId('a-chips');
  chips.replaceChildren(...FILTROS.map(f => el('button', {
    type: 'button', class: 'chip' + (S.agenda.filter === f.id ? ' active' : ''),
    onclick: () => { S.agenda.filter = f.id; renderAgenda(); }
  }, f.label, el('b', { text: String(items.filter(a => f.test(str(a.situacao))).length) }))));

  const f = FILTROS.find(x => x.id === S.agenda.filter) || FILTROS[0];
  const q = norm(S.agenda.search);
  const list = items
    .filter(a => f.test(str(a.situacao)))
    .filter(a => !q || norm([a.jovem, a.responsavel, a.telefone_resp, a.telefone_jovem, a.operador].join(' ')).includes(q))
    .sort((a, b) => str(a.horario).localeCompare(str(b.horario)));

  const box = byId('a-list');
  box.replaceChildren();
  if (!list.length) { box.append(el('div', { class: 'empty', text: items.length ? 'Nada com esse filtro.' : 'Nenhum agendamento nesta data.' })); if (animate) M.enter(box.firstChild); return; }
  list.forEach(item => box.append(appointmentCard(item)));
  if (animate) M.stagger(box); // cascata só quando os dados chegam (não a cada letra digitada)
}

function appointmentCard(item) {
  const st = statusInfo(item.situacao);
  const card = el('div', { class: `card appt s-${st.tone}` });
  const sel = el('select', { 'aria-label': 'Status' }, STATUS.map(s => el('option', { value: s.v, text: s.label })));
  if (!STATUS.some(s => s.v === str(item.situacao))) sel.append(el('option', { value: str(item.situacao), text: str(item.situacao) }));
  sel.value = str(item.situacao);
  sel.addEventListener('change', () => changeStatus(item, sel, card));

  const tel = normPhone(item.telefone_resp);
  // Ação mais frequente da agenda: confirmar com 1 toque
  const podeConfirmar = ['', 'PUXADA', 'REAGENDAR', 'NÃO ATENDEU'].includes(str(item.situacao));
  const btnOk = podeConfirmar ? el('button', {
    type: 'button', class: 'icon-btn sm btn-confirm', 'aria-label': 'Confirmar', title: 'Confirmar',
    onclick: () => { sel.value = 'CONFIRMADA'; changeStatus(item, sel, card, btnOk); }
  }, icon('check')) : null;
  // Presença: o próprio operador marca que a visita veio (dia de hoje ou anterior)
  const btnVeio = precisaPresenca(item) ? el('button', {
    type: 'button', class: 'btn btn-ok btn-sm btn-veio', 'aria-label': 'Marcar que já veio', title: 'Já veio',
    onclick: () => { sel.value = 'JÁ VEIO'; changeStatus(item, sel, card, btnVeio); }
  }, icon('door'), 'Já veio') : null;
  card.append(
    el('div', { class: 'appt-time', text: str(item.horario) || '--:--' }),
    el('div', { class: 'appt-body' },
      el('div', { class: 'appt-name' }, isAdmin() && item.operador ? el('span', { class: 'op-tag', text: item.operador }) : null, str(item.jovem) || 'Sem nome'),
      el('div', { class: 'appt-meta' },
        el('span', { text: 'Resp: ' + (str(item.responsavel) || '—') }),
        tel ? el('a', { href: 'tel:+' + tel, text: fmtPhone(tel) }) : null,
        localOf(item) ? el('span', { text: localOf(item) }) : null),
      el('div', { class: 'appt-actions' },
        sel,
        btnVeio,
        btnOk,
        el('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Editar', onclick: () => openEdit(item) }, icon('edit')),
        isPhone(tel) ? el('a', { class: 'icon-btn sm', href: waLink(tel, ''), target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'WhatsApp' }, icon('msg')) : null)));
  return card;
}

async function changeStatus(item, sel, card, fromBtn) {
  const old = str(item.situacao), novo = sel.value;
  if (!item.rowId || !item.sheetName) { sel.value = old; return toast('Registro sem identificação de linha.', 'error'); }
  sel.disabled = true;
  if (fromBtn) fromBtn.disabled = true;
  try {
    await must(api.post({ action: 'updateStatus', rowId: str(item.rowId), sheetName: str(item.sheetName), codigo: str(item.codigo), newStatus: novo }));
    item._prev = old;
    item.situacao = novo;
    syncItem(item);
    refreshAdminSoon();
    const fresh = appointmentCard(item);
    if (card.isConnected) card.replaceWith(fresh);
    M.pop(fresh, 1.03);
    if (CONFIRMADOS.includes(novo)) {
      M.celebrate(fromBtn && fromBtn.isConnected ? fromBtn : fresh.querySelector('select'));
      toast(`${str(item.jovem) || 'Agendamento'}: ${statusInfo(novo).label.toLowerCase()} 🎉`, 'success');
    } else toast('Status atualizado.', 'success');
    renderAgendaChipsOnly();
  } catch (e) {
    sel.value = old;
    sel.disabled = false;
    if (fromBtn) fromBtn.disabled = false;
    M.shake(card);
    toast(e.message, 'error');
  }
}
function renderAgendaChipsOnly() {
  const items = S.agenda.items;
  $$('#a-chips .chip').forEach((c, i) => { const b = c.querySelector('b'); if (b) b.textContent = String(items.filter(a => FILTROS[i].test(str(a.situacao))).length); });
}

function openEdit(item) {
  S.editing = item;
  byId('e-jovem').value = str(item.jovem);
  byId('e-resp').value = str(item.responsavel);
  byId('e-data').value = anyToBR(item.data) || toBR(S.agenda.date);
  byId('e-hora').value = normTime(item.horario);
  byId('e-tel-resp').value = str(item.telefone_resp);
  byId('e-tel-jovem').value = str(item.telefone_jovem);
  byId('e-local').value = UNIDADES[localOf(item)] ? localOf(item) : 'Centro';
  $$('#edit-form .invalid').forEach(i => i.classList.remove('invalid'));
  M.openDialog(byId('dlg-edit'));
}

async function saveEdit(ev) {
  ev.preventDefault();
  const item = S.editing;
  if (!item) return;
  const jovem = cleanName(byId('e-jovem').value), data = str(byId('e-data').value), hora = normTime(byId('e-hora').value);
  const telR = normPhone(byId('e-tel-resp').value), telJ = normPhone(byId('e-tel-jovem').value);
  if (!markInvalid(byId('e-jovem'), jovem.length < 2)) return toast('Informe o jovem.', 'warning');
  if (!markInvalid(byId('e-data'), !parseBR(data))) return toast('Data inválida (DD/MM/AAAA).', 'warning');
  if (!markInvalid(byId('e-hora'), !isTime(hora))) return toast('Horário inválido.', 'warning');
  if (!markInvalid(byId('e-tel-resp'), telR && !isPhone(telR))) return toast('Telefone do responsável inválido.', 'warning');
  if (!markInvalid(byId('e-tel-jovem'), telJ && !isPhone(telJ))) return toast('Telefone do jovem inválido.', 'warning');
  const payload = {
    action: 'updateAppointment', rowId: str(item.rowId), sheetName: str(item.sheetName), codigo: str(item.codigo),
    jovem, responsavel: cleanName(byId('e-resp').value), data, horario: hora,
    telefone_resp: telR, telefone_jovem: telJ, local: byId('e-local').value
  };
  const btn = byId('e-save');
  busy(btn, true, 'Salvando…');
  try {
    const j = await must(api.post(payload));
    if (j.data && j.data.sheetName) { item.sheetName = j.data.sheetName; item.rowId = j.data.rowId; }
    Object.assign(item, { jovem: payload.jovem, responsavel: payload.responsavel, data, horario: hora, telefone_resp: telR, telefone_jovem: telJ, local: payload.local });
    M.closeDialog(byId('dlg-edit'));
    toast(j.message || 'Agendamento atualizado.', 'success');
    if (brToISO(data) !== toISO(S.agenda.date)) S.agenda.items = S.agenda.items.filter(x => x !== item);
    renderAgenda();
  } catch (e) { toast(e.message, 'error'); }
  finally { busy(btn, false); }
}

/* ------------------------------------------------------------------ */
/* Painel                                                              */
/* ------------------------------------------------------------------ */
function countBy(data) {
  const s = a => str(a.situacao);
  return {
    total: data.length,
    ok: data.filter(a => CONFIRMADOS.includes(s(a))).length,
    canc: data.filter(a => CANCELADOS.includes(s(a)) || s(a) === 'NÃO ATENDEU').length,
    pend: data.filter(a => !s(a)).length,
    pux: data.filter(a => s(a) === 'PUXADA').length,
    reag: data.filter(a => s(a) === 'REAGENDAR').length
  };
}
function kpi(v, l, c = '') {
  const num = el('div', { class: 'kpi-v', text: '0' });
  const m = /^(\d+)(.*)$/.exec(String(v));
  if (m) M.countUp(num, +m[1], m[2]); else num.textContent = String(v);
  return el('div', { class: 'kpi ' + c }, num, el('div', { class: 'kpi-l', text: l }));
}

async function loadPainel() {
  byId('p-kpis').replaceChildren(loadingBox());
  byId('p-amanha').textContent = '…';
  const hoje = toISO(new Date()), prox = toISO(nextBusinessDay());
  try {
    const [today, amanha] = await Promise.all([fetchRange(hoje, hoje), fetchRange(prox, prox)]);
    S.today = today;
    const c = countBy(today);
    byId('p-kpis').replaceChildren(
      kpi(c.total, 'Total'), kpi(c.ok, 'Confirm.', 'c-ok'), kpi(c.pend, 'Pendentes', 'c-warn'),
      kpi(c.pux, 'Puxadas', 'c-orng'), kpi(c.reag, 'Reagendar', 'c-info'), kpi(c.canc, 'Canc./N.A.', 'c-bad'));
    M.stagger(byId('p-kpis'));
    const parts = [['ok', c.ok, 'Confirmados'], ['warn', c.pend, 'Pendentes'], ['orng', c.pux, 'Puxadas'], ['info', c.reag, 'Reagendar'], ['bad', c.canc, 'Cancelados / não atendeu']];
    const other = c.total - parts.reduce((s, p) => s + p[1], 0);
    if (other > 0) parts.push(['gray', other, 'Outros']);
    byId('p-bar').replaceChildren(...parts.filter(p => p[1]).map(p => el('div', { class: 'bg-' + p[0], style: { width: (p[1] / Math.max(1, c.total) * 100) + '%' }, title: p[2] })));
    M.play(byId('p-bar'), 'grow', [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 600, easing: M.E ? M.E.out : 'ease-out' });
    byId('p-legend').replaceChildren(...parts.filter(p => p[1]).map(p => el('span', {}, el('i', { class: 'bg-' + p[0] }), `${p[2]}: ${p[1]}`)));
    byId('p-total-label').textContent = isAdmin() ? 'toda a equipe' : 'seus agendamentos';
    byId('p-amanha').textContent = String(amanha.length);
    const meta = S.metas.diaria * (isAdmin() ? Math.max(1, new Set(today.map(a => a.operador)).size) : 1);
    byId('p-meta').textContent = meta ? `${c.total} / ${meta}` : 'não definida';
    byId('p-meta-bar').style.width = meta ? Math.min(100, c.total / meta * 100) + '%' : '0%';
  } catch (e) {
    byId('p-kpis').replaceChildren(el('div', { class: 'empty', text: e.message }));
    byId('p-amanha').textContent = '?';
  }
}

/* ------------------------------------------------------------------ */
/* PIN                                                                 */
/* ------------------------------------------------------------------ */
function openPin(targetId) {
  S.pinTarget = targetId || null; // null = meu PIN
  const own = !targetId;
  byId('pin-title').textContent = own ? 'Trocar meu PIN' : `PIN de ${targetId}`;
  byId('pin-atual-wrap').hidden = !own;
  const op = targetId ? opById(targetId) : null;
  byId('pin-remove').hidden = own || !(op && op.temPin);
  ['pin-atual', 'pin-novo', 'pin-novo2'].forEach(id => { byId(id).value = ''; byId(id).classList.remove('invalid'); });
  M.openDialog(byId('dlg-pin'));
}
async function savePin(ev) {
  ev.preventDefault();
  const novo = byId('pin-novo').value, novo2 = byId('pin-novo2').value;
  if (!markInvalid(byId('pin-novo'), novo.length < 4)) return toast('O PIN precisa de pelo menos 4 caracteres.', 'warning');
  if (!markInvalid(byId('pin-novo2'), novo !== novo2)) return toast('Os PINs não conferem.', 'warning');
  const btn = byId('pin-save');
  busy(btn, true, 'Salvando…');
  try {
    if (!S.pinTarget) {
      const j = await must(api.post({ action: 'trocarMeuPin', pinAtual: byId('pin-atual').value, pinNovo: novo }));
      if (j.token) { S.session.token = j.token; S.session.exp = j.expira; store.set(KEYS.session, S.session); }
    } else {
      await must(api.post({ action: 'definirPin', usuario: S.pinTarget, pin: novo }));
      const op = opById(S.pinTarget); if (op) op.temPin = true;
      renderEquipe();
    }
    M.closeDialog(byId('dlg-pin'));
    toast('PIN salvo.', 'success');
  } catch (e) { toast(e.message, 'error'); }
  finally { busy(btn, false); }
}
async function removePin() {
  if (!S.pinTarget || !(await confirmar('Remover PIN?', `${S.pinTarget} poderá entrar sem PIN (se a configuração permitir).`, 'Remover'))) return;
  try {
    await must(api.post({ action: 'removerPin', usuario: S.pinTarget }));
    const op = opById(S.pinTarget); if (op) op.temPin = false;
    M.closeDialog(byId('dlg-pin'));
    renderEquipe();
    toast('PIN removido.', 'success');
  } catch (e) { toast(e.message, 'error'); }
}

/* ------------------------------------------------------------------ */
/* Gerência                                                            */
/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Gerência (painel da gestão)                                         */
/* ------------------------------------------------------------------ */
const VISITAS = ['JÁ VEIO', 'MATRICULA'];          // visita = o jovem veio (matrícula também veio)
const PEND_PRESENCA = ['', 'CONFIRMADA', 'PUXADA']; // dia passou e ninguém marcou se veio
const sit = a => str(a.situacao);
const isoOf = a => brToISO(anyToBR(a.data)) || '';
const isConf = a => CONFIRMADOS.includes(sit(a));
const isVisita = a => VISITAS.includes(sit(a));
const isMat = a => sit(a) === 'MATRICULA';
const hojeISO = () => toISO(new Date());
const precisaPresenca = a => PEND_PRESENCA.includes(sit(a)) && !!isoOf(a) && isoOf(a) <= hojeISO();
const daysBetween = (s, e) => Math.round((parseISO(toISO(e)) - parseISO(toISO(s))) / 86400000) + 1;
const keyOf = a => `${str(a.sheetName)}|${str(a.rowId)}|${str(a.codigo)}`;
const firstName = n => str(n).split(' ')[0];
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);

function periodRange() {
  const t = new Date();
  const p = S.admin.period;
  if (p === 'ontem') { const y = addDays(t, -1); return [y, y, 'diaria']; }
  if (p === 'semana') return [addDays(t, -6), t, 'semanal'];
  if (p === 'mes') return [addDays(t, -29), t, 'mensal'];
  if (p === 'custom') return [S.admin.start, S.admin.end, 'custom'];
  return [t, t, 'diaria'];
}
/** Intervalo efetivo (com o "dia tocado" no gráfico, se houver). */
function viewRange() {
  if (S.admin.drill) { const d = parseISO(S.admin.drill); return [d, d]; }
  const [s, e] = periodRange();
  return [s, e];
}
function periodLabel() {
  const [s, e] = viewRange();
  if (!s || !e) return '';
  return toISO(s) === toISO(e) ? `${weekday(s)}, ${toBR(s)}` : `${toBR(s)} a ${toBR(e)}`;
}

let adminSeq = 0;
async function loadAdmin() {
  if (!isAdmin()) return;
  const seq = ++adminSeq;
  const [s, e] = periodRange();
  if (!s || !e) return;
  const n = daysBetween(s, e);
  const comparar = n <= 180;
  const from = comparar ? addDays(s, -n) : s;
  // Uma busca para o período (+ anterior, para comparar) e outra para presença atrasada/amanhã, se precisar
  const extraS = addDays(new Date(), -14), extraE = nextBusinessDay();
  const ranges = [[toISO(from), toISO(e)]];
  if (!(toISO(from) <= toISO(extraS) && toISO(e) >= toISO(extraE))) ranges.push([toISO(extraS), toISO(extraE)]);
  byId('ad-kpis').replaceChildren(loadingBox('Carregando período…'));
  byId('ad-tab-ranking').replaceChildren();
  byId('ad-podium').replaceChildren();
  try {
    const parts = await Promise.all(ranges.map(([a, b]) => fetchRange(a, b)));
    if (seq !== adminSeq) return;
    const seen = new Set(), all = [];
    parts.flat().forEach(a => { const k = keyOf(a); if (!seen.has(k)) { seen.add(k); all.push(a); } });
    S.admin.all = all;
    S.admin.from = toISO(from);
    S.admin.drill = null;
    sliceAdmin();
    renderAdmin(true);
  } catch (err) {
    if (seq !== adminSeq) return;
    byId('ad-kpis').replaceChildren(el('div', { class: 'empty', text: err.message }));
  }
}

function sliceAdmin() {
  const [s, e] = viewRange();
  const si = toISO(s), ei = toISO(e);
  const inR = (a, x, y) => { const d = isoOf(a); return d >= x && d <= y; };
  S.admin.data = S.admin.all.filter(a => inR(a, si, ei));
  const len = daysBetween(s, e);
  const pS = toISO(addDays(s, -len)), pE = toISO(addDays(s, -1));
  // "Hoje" ainda não terminou: comparar com ontem (completo) seria injusto
  const soHoje = si === ei && si === hojeISO();
  S.admin.prev = !soHoje && S.admin.from && S.admin.from <= pS ? S.admin.all.filter(a => inR(a, pS, pE)) : null;
  const hoje = hojeISO(), lim = toISO(addDays(new Date(), -14));
  S.admin.pend = S.admin.all.filter(a => { const d = isoOf(a); return d && d < hoje && d >= lim && PEND_PRESENCA.includes(sit(a)); });
  S.admin.amanha = S.admin.all.filter(a => isoOf(a) === toISO(nextBusinessDay())).length;
}

function funil(data) {
  return { total: data.length, conf: data.filter(isConf).length, vis: data.filter(isVisita).length, mat: data.filter(isMat).length };
}

function deltaEl(cur, prev) {
  if (prev == null) return null;
  if (!prev && !cur) return el('span', { class: 'delta', text: '=' });
  if (!prev) return el('span', { class: 'delta up', text: '▲ novo' });
  const d = Math.round((cur - prev) / prev * 100);
  return el('span', { class: 'delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : ''), title: `Antes: ${prev}`, text: d > 0 ? `▲ ${d}%` : d < 0 ? `▼ ${Math.abs(d)}%` : '=' });
}

function stageBtn(id, stage, v, label, rate, delta, cls) {
  const num = el('div', { class: 'kpi-v', text: '0' });
  M.countUp(num, v);
  const b = el('button', { type: 'button', class: 'kpi kpi-btn ' + cls, id, 'aria-label': `${label}: ${v}. Ver lista` },
    num, el('div', { class: 'kpi-l', text: label }),
    el('div', { class: 'kpi-foot' }, rate ? el('span', { class: 'kpi-rate', text: rate }) : null, delta),
    el('div', { class: 'kpi-hint' }, 'Ver lista', icon('chevron')));
  b.addEventListener('click', () => openList(stage, b));
  return b;
}

let adminRenderT;
/** Re-renderiza tudo após mudar um status (sem animações de entrada). */
function refreshAdminSoon() {
  if (!S.admin.all || !S.admin.all.length) return;
  clearTimeout(adminRenderT);
  adminRenderT = setTimeout(() => { sliceAdmin(); renderAdmin(false); }, 120);
}

function renderAdmin(animate) {
  const data = S.admin.data;
  const f = funil(data);
  const p = S.admin.prev ? funil(S.admin.prev) : null;

  // Faixa de "dia tocado"
  const drill = byId('ad-drill');
  drill.hidden = !S.admin.drill;
  if (S.admin.drill) {
    drill.replaceChildren(el('span', {}, '📅 Mostrando só ', el('b', { text: periodLabel() })),
      el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => { S.admin.drill = null; sliceAdmin(); renderAdmin(true); } }, icon('back'), 'Voltar ao período'));
    if (animate) M.enter(drill, { y: -8 });
  }

  // Presença: atalho sempre visível; vira alerta quando há atraso
  const pend = byId('ad-pend');
  const np = S.admin.pend.length;
  pend.hidden = false;
  pend.className = 'card pend-card' + (np ? ' warn' : '');
  pend.replaceChildren(
    el('span', { class: 'pend-ic', 'aria-hidden': 'true' }, icon('clipboard')),
    el('span', { class: 'pend-txt' },
      el('b', { text: np ? `${np} sem presença marcada` : 'Lista de presença' }),
      el('span', { text: np ? 'Dias anteriores com status Pendente, Confirmada ou Puxada' : 'Confira a lista física e marque quem veio' })),
    icon('chevron'));

  // Funil
  byId('ad-period-label').textContent = 'Funil · ' + periodLabel();
  byId('ad-compare-label').textContent = p ? 'vs. período anterior' : '';
  const kp = byId('ad-kpis');
  const visBtn = stageBtn('ad-kpi-visitas', 'vis', f.vis, 'Visitas (já veio)', `${pct(f.vis, f.conf)}% dos confirm.`, p && deltaEl(f.vis, p.vis), 'c-ok hl');
  kp.replaceChildren(
    stageBtn('ad-kpi-total', 'total', f.total, 'Agendados', '', p && deltaEl(f.total, p.total), 'c-plain'),
    stageBtn('ad-kpi-conv', 'conf', f.conf, 'Confirmados', `${pct(f.conf, f.total)}% dos agend.`, p && deltaEl(f.conf, p.conf), 'c-info'),
    visBtn,
    stageBtn('ad-kpi-mat', 'mat', f.mat, 'Matrículas', `${pct(f.mat, f.vis)}% das visitas`, p && deltaEl(f.mat, p.mat), 'c-mat'));
  if (animate) M.stagger(kp);
  if (animate && !S.convHinted && f.vis) { S.convHinted = true; setTimeout(() => M.attention(visBtn), 600); }

  // Situação (status) — legenda clicável
  const groups = [
    ['ok', 'Confirmada', a => sit(a) === 'CONFIRMADA', 'st:CONFIRMADA'],
    ['vis', 'Já veio', a => sit(a) === 'JÁ VEIO', 'st:JÁ VEIO'],
    ['mat', 'Matrícula', isMat, 'mat'],
    ['warn', 'Pendente', a => !sit(a), 'st:'],
    ['orng', 'Puxada', a => sit(a) === 'PUXADA', 'st:PUXADA'],
    ['info', 'Reagendar', a => sit(a) === 'REAGENDAR', 'st:REAGENDAR'],
    ['bad', 'Canc./não atendeu', a => CANCELADOS.includes(sit(a)) || sit(a) === 'NÃO ATENDEU', 'canc'],
    ['gray', 'Outros', a => sit(a) === 'DESCLASSIFICADA' || (!!sit(a) && !STATUS.some(s => s.v === sit(a))), 'outros']
  ].map(g => [...g, data.filter(g[2]).length]).filter(g => g[4]);
  byId('ad-bar').replaceChildren(...groups.map(g => el('div', { class: 'bg-' + g[0], style: { width: (g[4] / Math.max(1, f.total) * 100) + '%' }, title: `${g[1]}: ${g[4]}` })));
  if (animate) M.play(byId('ad-bar'), 'grow', [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 600, easing: M.E ? M.E.out : 'ease-out' });
  byId('ad-legend').replaceChildren(...(groups.length ? groups.map(g => el('button', { type: 'button', onclick: e => openList(g[3], e.currentTarget) }, el('i', { class: 'bg-' + g[0] }), `${g[1]}: `, el('b', { text: String(g[4]) }))) : [el('span', { text: 'Nenhum agendamento no período.' })]));

  // Próximo dia útil e meta da equipe
  byId('ad-amanha').textContent = String(S.admin.amanha);
  const ativos = new Set(data.map(a => a.operador)).size;
  const metaOp = S.admin.drill ? S.metas.diaria : metaDoPeriodo();
  const meta = metaOp * Math.max(1, ativos);
  byId('ad-meta-l').textContent = metaOp ? `Meta da equipe (${ativos} operador${ativos === 1 ? '' : 'es'})` : 'Meta';
  byId('ad-meta').textContent = meta ? `${f.total} / ${meta}` : 'não definida';
  byId('ad-meta-bar').style.width = meta ? Math.min(100, f.total / meta * 100) + '%' : '0%';

  renderRanking(animate);
  renderChart(animate);
  renderHours(animate);
  renderEquipe();
  renderRegistros();
  if (byId('dlg-conv').open) renderConv(false);
  if (byId('dlg-ficha').open) renderFicha(false);
  if (byId('dlg-presenca').open) renderPresenca(false);
}

function metaDoPeriodo() {
  const [s, e, tipo] = periodRange();
  if (tipo === 'diaria') return S.metas.diaria;
  if (tipo === 'semanal') return S.metas.semanal || S.metas.diaria * 6;
  if (tipo === 'mensal') return S.metas.mensal || S.metas.diaria * 26;
  return S.metas.diaria * daysBetween(s, e);
}

/* ---------- Ranking por métrica ---------- */
const METRICAS = {
  visitas: { un: 'visitas', un1: 'visita', hint: 'Visita = o jovem veio (Já veio ou Matrícula). Conta para quem agendou.' },
  conf: { un: 'confirm.', un1: 'confirm.', hint: 'Confirmada, Já veio e Matrícula.' },
  total: { un: 'agend.', un1: 'agend.', hint: 'Todos os agendamentos do período, com a meta individual.' },
  mat: { un: 'matr.', un1: 'matr.', hint: 'Jovens que se matricularam.' },
  taxa: { un: '%', un1: '%', hint: 'Comparecimento: de quem foi agendado para até hoje, quantos vieram. Mínimo de 3 agendamentos.' }
};

function statsPorOperador(data) {
  const rm = {};
  const hoje = hojeISO();
  data.forEach(a => {
    const id = a.operador || '?';
    const r = rm[id] = rm[id] || { id, total: 0, conf: 0, vis: 0, mat: 0, base: 0 };
    r.total++;
    if (isConf(a)) r.conf++;
    if (isVisita(a)) r.vis++;
    if (isMat(a)) r.mat++;
    if (isoOf(a) <= hoje) r.base++;
  });
  Object.values(rm).forEach(r => { r.taxa = pct(r.vis, r.base); r.ok = r.base >= 3; });
  return rm;
}
function valorMetrica(r, m) { return m === 'visitas' ? r.vis : m === 'taxa' ? (r.ok ? r.taxa : -1) : r[m]; }
function rankingDe(data, m) {
  return Object.values(statsPorOperador(data))
    .sort((a, b) => valorMetrica(b, m) - valorMetrica(a, m) || b.vis - a.vis || b.total - a.total || a.id.localeCompare(b.id));
}

function renderRanking(animate) {
  const m = S.admin.metric || 'visitas';
  const meta = metaDoPeriodo();
  const rows = rankingDe(S.admin.data, m);
  const box = byId('ad-tab-ranking'), pod = byId('ad-podium');
  byId('ad-metric-hint').textContent = METRICAS[m].hint;
  box.replaceChildren();
  pod.replaceChildren();
  if (!rows.length) { box.append(el('div', { class: 'empty', text: 'Nenhum agendamento no período.' })); return; }
  const fmt = r => (m === 'taxa' ? (r.ok ? r.taxa + '%' : '—') : String(valorMetrica(r, m)));
  const top = rows.filter(r => valorMetrica(r, m) > 0).slice(0, 3);

  // Pódio (2º · 1º · 3º)
  if (top.length) {
    const order = top.length === 1 ? [0] : top.length === 2 ? [1, 0] : [1, 0, 2];
    order.forEach(i => {
      const r = top[i], op = opById(r.id) || { id: r.id, nome: r.id, cor: '#64748b' };
      pod.append(el('button', { type: 'button', class: `pod p${i + 1}`, 'aria-label': `${i + 1}º lugar: ${op.nome}, ${fmt(r)} ${METRICAS[m].un}. Ver ficha`, onclick: e => openFicha(r.id, e.currentTarget) },
        el('span', { class: 'pod-medal', text: ['🥇', '🥈', '🥉'][i] }),
        avatarFor(op, 'pod-av'),
        el('span', { class: 'pod-name', text: firstName(op.nome) }),
        el('span', { class: 'pod-v', text: fmt(r) }),
        el('span', { class: 'pod-u', text: m === 'taxa' ? 'compar.' : (valorMetrica(r, m) === 1 ? METRICAS[m].un1 : METRICAS[m].un) }),
        el('span', { class: 'pod-base', style: { background: safeColor(op.cor) } })));
    });
    if (animate) {
      Array.from(pod.children).forEach((c, k) => M.enter(c, { y: 30, delay: [120, 0, 220][k] || 0, duration: M.T ? M.T.spring : 420, easing: M.E ? M.E.springSoft : undefined }));
    }
  }

  // Lista (do 4º em diante, ou todos que não entraram no pódio)
  const max = Math.max(1, ...rows.map(r => Math.max(0, valorMetrica(r, m))));
  rows.forEach((r, i) => {
    if (i < top.length) return;
    const op = opById(r.id) || { nome: r.id, cor: '#64748b' };
    const v = valorMetrica(r, m);
    box.append(el('button', { type: 'button', class: 'card rank rank-btn', onclick: e => openFicha(r.id, e.currentTarget) },
      el('div', { class: 'rank-pos', text: `${i + 1}º` }),
      el('div', { class: 'rank-body' },
        el('div', { class: 'rank-name', text: op.nome }),
        el('div', { class: 'rank-sub' }, `${r.total} agend. · ${r.conf} conf. · ${r.vis} visitas · ${r.mat} matr.`,
          m === 'total' && meta ? el('span', { class: 'badge ' + (r.total >= meta ? 't-ok' : 't-warn'), style: { marginLeft: '6px' }, text: r.total >= meta ? 'meta ✓' : `faltam ${meta - r.total}` }) : null),
        el('div', { class: 'progress' }, el('div', { style: { width: (Math.max(0, v) / max * 100) + '%', background: safeColor(op.cor) } }))),
      el('div', { class: 'rank-rate', style: { color: safeColor(op.cor) }, text: fmt(r) })));
  });
  if (animate) M.stagger(box);
}

/* ---------- Gráfico por dia ---------- */
function serieDias(data, s, e) {
  const n = daysBetween(s, e);
  const semanal = n > 31;
  const buckets = [];
  for (let d = parseISO(toISO(s)); toISO(d) <= toISO(e); d = addDays(d, semanal ? 7 : 1)) {
    const fim = semanal ? addDays(d, 6) : d;
    buckets.push({ s: toISO(d), e: toISO(fim) > toISO(e) ? toISO(e) : toISO(fim), total: 0, vis: 0, d: new Date(d) });
  }
  data.forEach(a => {
    const iso = isoOf(a);
    const b = buckets.find(x => iso >= x.s && iso <= x.e);
    if (b) { b.total++; if (isVisita(a)) b.vis++; }
  });
  return { buckets, semanal };
}
function chartInto(box, data, s, e, onPick, animate) {
  const { buckets, semanal } = serieDias(data, s, e);
  const max = Math.max(1, ...buckets.map(b => b.total));
  const hoje = hojeISO();
  box.replaceChildren(...buckets.map(b => {
    const lbl = semanal ? `${String(b.d.getDate()).padStart(2, '0')}/${String(b.d.getMonth() + 1).padStart(2, '0')}` : String(b.d.getDate());
    const sub = semanal ? 'sem.' : DIAS[b.d.getDay()].slice(0, 3);
    const col = el(onPick ? 'button' : 'div', {
      class: 'bar-col' + (b.s <= hoje && hoje <= b.e ? ' today' : ''), role: 'listitem',
      title: `${semanal ? 'Semana de ' + toBR(b.d) : DIAS[b.d.getDay()] + ', ' + toBR(b.d)}: ${b.total} agendados · ${b.vis} visitas`,
      'aria-label': `${toBR(b.d)}: ${b.total} agendados, ${b.vis} visitas`
    },
      el('span', { class: 'bar-n', text: b.vis ? String(b.vis) : '' }),
      el('span', { class: 'bar' },
        el('span', { class: 'bar-total', style: { height: (b.total / max * 100) + '%' } },
          el('span', { class: 'bar-vis', style: { height: (b.total ? b.vis / b.total * 100 : 0) + '%' } }))),
      el('span', { class: 'bar-l', text: lbl }), el('span', { class: 'bar-s', text: sub }));
    if (onPick) {
      col.type = 'button';
      col.addEventListener('click', () => onPick(b));
    }
    return col;
  }));
  if (animate) Array.from(box.querySelectorAll('.bar-total')).forEach((b, i) => M.play(b, 'grow', [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 520, delay: Math.min(i, 20) * 18, easing: M.E ? M.E.springSoft : 'ease-out', fill: 'backwards' }));
}
function renderChart(animate) {
  const card = byId('ad-chart-card');
  const [s, e] = viewRange();
  const multi = toISO(s) !== toISO(e);
  card.hidden = !multi;
  if (!multi) return;
  chartInto(byId('ad-chart'), S.admin.data, s, e, b => {
    if (b.s !== b.e) { S.admin.period = 'custom'; S.admin.start = parseISO(b.s); S.admin.end = parseISO(b.e); syncPeriodUI(); return loadAdmin(); }
    S.admin.drill = b.s;
    sliceAdmin();
    renderAdmin(true);
    window.scrollTo({ top: 0, behavior: M.reduced && M.reduced() ? 'auto' : 'smooth' });
  }, animate);
}
function syncPeriodUI() {
  $$('#ad-period .seg-btn').forEach(x => x.classList.toggle('active', x.dataset.period === S.admin.period));
  byId('ad-custom').hidden = S.admin.period !== 'custom';
  if (S.admin.start) byId('ad-start').value = toISO(S.admin.start);
  if (S.admin.end) byId('ad-end').value = toISO(S.admin.end);
}

/* ---------- Melhores horários / dias ---------- */
function renderHours(animate) {
  const box = byId('ad-hours');
  const mode = S.admin.hm || 'hora';
  const hoje = hojeISO();
  const base = S.admin.data.filter(a => { const d = isoOf(a); return d && d < hoje; });
  const g = {};
  base.forEach(a => {
    let k;
    if (mode === 'hora') { const h = parseInt(str(a.horario), 10); if (isNaN(h)) return; k = h; }
    else { const d = parseISO(isoOf(a)); if (!d) return; k = d.getDay(); }
    g[k] = g[k] || { k, n: 0, vis: 0 };
    g[k].n++;
    if (isVisita(a)) g[k].vis++;
  });
  const rows = Object.values(g).sort((a, b) => (mode === 'dia' ? ((a.k + 6) % 7) - ((b.k + 6) % 7) : a.k - b.k));
  if (!rows.length) {
    box.replaceChildren(el('div', { class: 'empty sm', text: 'Escolha 7 ou 30 dias para ver os melhores horários.' }));
    return;
  }
  const valid = rows.filter(r => r.n >= 3);
  const best = valid.length ? valid.reduce((a, b) => (pct(b.vis, b.n) > pct(a.vis, a.n) ? b : a)) : null;
  box.replaceChildren(...rows.map(r => {
    const t = pct(r.vis, r.n);
    return el('div', { class: 'hour' + (best === r ? ' best' : '') + (r.n < 3 ? ' few' : '') },
      el('span', { class: 'hour-l', text: mode === 'hora' ? `${String(r.k).padStart(2, '0')}h` : DIAS[r.k].slice(0, 3) }),
      el('span', { class: 'hour-bar' }, el('span', { style: { width: t + '%' } })),
      el('span', { class: 'hour-v' }, el('b', { text: t + '%' }), ` · ${r.vis} de ${r.n}`, best === r ? ' 🏆' : ''));
  }));
  if (animate) M.stagger(box, { y: 6 });
}

/* ---------- Mudar status (presença) ---------- */
function syncItem(item) {
  const k = keyOf(item);
  [S.admin.all, S.agenda.items, S.today, S.pres.extra].forEach(list => (list || []).forEach(x => { if (x !== item && keyOf(x) === k) x.situacao = item.situacao; }));
}
async function setStatus(item, novo) {
  if (!item.rowId || !item.sheetName) throw new Error('Registro sem identificação de linha.');
  await must(api.post({ action: 'updateStatus', rowId: str(item.rowId), sheetName: str(item.sheetName), codigo: str(item.codigo), newStatus: novo }));
  item._prev = sit(item);
  item.situacao = novo;
  syncItem(item);
}

/** Linha com ações de presença: ✓ Veio · Não veio (Reagendar/Cancelada/Sem interesse) · 🎓 Matrícula · desfazer. */
function presRow(item, opts = {}) {
  const st = statusInfo(item.situacao);
  const op = opById(item.operador) || { nome: item.operador };
  const tel = normPhone(item.telefone_resp);
  const row = el('div', { class: 'card conv-item pres-item' + (isVisita(item) ? ' came' : '') });
  const actions = el('div', { class: 'pres-actions' });
  const run = async (novo, btn, festa) => {
    actions.querySelectorAll('button').forEach(b => { b.disabled = true; });
    if (btn) busy(btn, true, '');
    try {
      await setStatus(item, novo);
      if (festa) { M.celebrate(btn); toast(`${str(item.jovem) || 'Jovem'}: ${statusInfo(novo).label.toLowerCase()} 🎉`, 'success'); }
      else toast(`${str(item.jovem) || 'Jovem'}: ${statusInfo(novo).label.toLowerCase()}.`, 'success');
      if (opts.onDone) opts.onDone(row, item); else row.replaceWith(presRow(item, opts));
      refreshAdminSoon();
    } catch (e) {
      if (btn) busy(btn, false);
      actions.querySelectorAll('button').forEach(b => { b.disabled = false; });
      M.shake(row);
      toast(e.message, 'error');
    }
  };
  const fillMain = () => {
    actions.replaceChildren();
    if (sit(item) === 'JÁ VEIO') {
      const bm = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => run('MATRICULA', bm, true) }, icon('cap'), 'Matrícula');
      actions.append(bm);
    }
    if (isVisita(item)) {
      const back = item._prev && !VISITAS.includes(item._prev) ? item._prev : (sit(item) === 'MATRICULA' ? 'JÁ VEIO' : 'CONFIRMADA');
      const bu = el('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Desfazer (voltar para ${statusInfo(back).label})`, title: 'Desfazer', onclick: () => run(back, bu) }, icon('undo'));
      actions.append(bu);
    } else if (isoOf(item) && isoOf(item) <= hojeISO()) {
      const bv = el('button', { type: 'button', class: 'btn btn-ok btn-sm pres-yes', onclick: () => run('JÁ VEIO', bv, true) }, icon('check'), 'Veio');
      const bn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm pres-no', onclick: fillNo }, 'Não veio');
      actions.append(bv, bn);
    }
  };
  const fillNo = () => {
    actions.replaceChildren(...[['REAGENDAR', 'Reagendar'], ['CANCELADA', 'Cancelada'], ['SI SEM INTERESSE', 'Sem interesse']].map(([v, l]) => {
      const b = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => run(v, b) }, l);
      return b;
    }), el('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Voltar', onclick: fillMain }, icon('x')));
    M.stagger(actions, { y: 4 });
  };
  fillMain();
  row.append(
    el('div', { class: 'reg-name', text: str(item.jovem) || 'Sem nome' }),
    el('span', { class: 'badge t-' + st.tone, text: st.label }),
    el('div', { class: 'reg-sub' },
      (opts.showDate ? `${anyToBR(item.data)} · ` : '') + `${str(item.horario) || '--:--'} · ${op.nome || item.operador}` + (str(item.responsavel) ? ` · Resp: ${str(item.responsavel)} ` : ' '),
      tel ? el('a', { href: 'tel:+' + tel, text: fmtPhone(tel) }) : null),
    actions);
  return row;
}

/* ------------------------------------------------------------------ */
/* Listas do funil (Agendados / Confirmados / Visitas / Matrículas…)    */
/* ------------------------------------------------------------------ */
const STAGES = {
  total: { t: 'Agendamentos', test: () => true, rank: 'Quem mais agendou' },
  conf: { t: 'Confirmados', test: isConf, rank: 'Ranking de confirmações' },
  vis: { t: 'Visitas (já vieram)', test: isVisita, rank: 'Quem trouxe mais visitas' },
  mat: { t: 'Matrículas', test: isMat, rank: 'Ranking de matrículas' },
  canc: { t: 'Cancelados / não atendeu', test: a => CANCELADOS.includes(sit(a)) || sit(a) === 'NÃO ATENDEU', rank: 'Por operador' },
  outros: { t: 'Outros status', test: a => sit(a) === 'DESCLASSIFICADA' || (!!sit(a) && !STATUS.some(s => s.v === sit(a))), rank: 'Por operador' }
};
function stageOf(id) {
  if (STAGES[id]) return STAGES[id];
  const v = id.slice(3);
  return { t: statusInfo(v).label, test: a => sit(a) === v, rank: 'Por operador' };
}

function openList(stage, from, opts = {}) {
  if (!isAdmin()) return;
  S.conv = { stage, status: null, op: opts.op || '', q: '' };
  byId('conv-search').value = '';
  byId('conv-period').textContent = periodLabel();
  renderConv(true);
  M.openDialog(byId('dlg-conv'), from);
}
const openConv = from => openList('conf', from); // compatibilidade

function convBase() { return S.admin.data.filter(stageOf(S.conv.stage || 'conf').test); }
function convFiltered(ignoreOp) {
  const q = norm(S.conv.q);
  return convBase()
    .filter(a => S.conv.status == null || sit(a) === S.conv.status)
    .filter(a => ignoreOp || !S.conv.op || a.operador === S.conv.op)
    .filter(a => !q || norm([a.jovem, a.responsavel, a.operador, a.telefone_resp].join(' ')).includes(q));
}

function renderConv(animate) {
  const stg = stageOf(S.conv.stage || 'conf');
  const base = convBase();
  const total = S.admin.data.length;
  byId('conv-title').textContent = stg.t;
  byId('conv-rank-t').textContent = stg.rank;

  // Filtros pelos status que existem nesta lista
  const sts = [...new Set(base.map(sit))];
  const chips = byId('conv-chips');
  chips.hidden = sts.length < 2;
  const chip = (v, label, n) => {
    const on = S.conv.status === v;
    return el('button', {
      type: 'button', class: 'chip' + (on ? ' active' : ''), 'aria-pressed': String(on),
      onclick: () => { S.conv.status = v; renderConv(false); M.pop(byId('conv-total'), 1.12); }
    }, label, el('b', { text: String(n) }));
  };
  chips.replaceChildren(chip(null, 'Todos', base.length), ...sts.map(v => chip(v, statusInfo(v).label, base.filter(a => sit(a) === v).length)));

  const scope = convFiltered(true);
  M.countUp(byId('conv-total'), scope.length);
  byId('conv-rate').replaceChildren(
    el('b', { text: `${pct(base.length, total)}%` }), document.createTextNode(` dos agendamentos do período (${base.length} de ${total})`));

  // Ranking por operador dentro desta lista
  const totais = {};
  S.admin.data.forEach(a => { totais[a.operador] = (totais[a.operador] || 0) + 1; });
  const porOp = {};
  scope.forEach(a => { porOp[a.operador] = (porOp[a.operador] || 0) + 1; });
  const ranking = Object.entries(porOp).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const max = ranking.length ? ranking[0][1] : 1;
  const rk = byId('conv-rank');
  rk.replaceChildren();
  if (!ranking.length) rk.append(el('div', { class: 'empty', text: 'Ninguém neste período ainda.' }));
  ranking.forEach(([id, n], i) => {
    const op = opById(id) || { nome: id, cor: '#64748b' };
    const t = totais[id] || n;
    const sel = S.conv.op === id;
    rk.append(el('button', {
      type: 'button', class: 'conv-op' + (i === 0 ? ' top' : '') + (sel ? ' sel' : ''), 'aria-pressed': String(sel),
      title: sel ? 'Mostrar todos' : `Ver só ${op.nome}`,
      onclick: () => { S.conv.op = sel ? '' : id; renderConv(false); M.stagger(byId('conv-list'), { y: 8 }); }
    },
      el('div', { class: 'rank-pos', text: ['🥇', '🥈', '🥉'][i] || `${i + 1}º` }),
      el('div', { class: 'rank-body' },
        el('div', { class: 'rank-name', text: op.nome }),
        el('div', { class: 'rank-sub', text: `${n} de ${t} agendados · ${pct(n, t)}%` }),
        el('div', { class: 'progress' }, el('div', { style: { width: Math.round(n / max * 100) + '%' } }))),
      el('div', { class: 'conv-op-n' }, String(n), el('small', { text: S.conv.stage === 'vis' ? (n === 1 ? 'visita' : 'visitas') : 'total' }))));
  });

  // Relação
  const rows = convFiltered(false).sort((a, b) => isoOf(b).localeCompare(isoOf(a)) || str(a.horario).localeCompare(str(b.horario)));
  const show = rows.slice(0, 300);
  const opSel = S.conv.op ? (opById(S.conv.op) || { nome: S.conv.op }).nome : '';
  byId('conv-count').textContent = (opSel ? `${opSel} · ` : '') + (rows.length > show.length ? `${show.length} de ${rows.length}` : `${rows.length} jovem(ns)`);
  byId('conv-clear-op').hidden = !S.conv.op;
  const list = byId('conv-list');
  list.replaceChildren(...show.map(a => presRow(a, { showDate: true, onDone: () => renderConv(false) })));
  if (!rows.length) list.append(el('div', { class: 'empty', text: 'Nada com esse filtro.' }));
  if (animate) { M.stagger(rk, { y: 8 }); M.stagger(list, { y: 8 }); }
}

/* ------------------------------------------------------------------ */
/* Ficha do operador                                                   */
/* ------------------------------------------------------------------ */
function openFicha(id, from) {
  if (!isAdmin()) return;
  S.ficha = id;
  renderFicha(true);
  M.openDialog(byId('dlg-ficha'), from);
}
function renderFicha(animate) {
  const id = S.ficha;
  const op = opById(id) || { id, nome: id, cor: '#64748b', cargo: 'Operador' };
  const mine = S.admin.data.filter(a => a.operador === id);
  const f = funil(mine);
  byId('ficha-head').replaceChildren(avatarFor(op), el('div', {}, el('h2', { id: 'ficha-nome', text: op.nome }), el('div', { class: 'muted small', text: `${op.id || id} · ${op.cargo || 'Operador'}` })));
  byId('ficha-period').textContent = periodLabel();
  const k = (v, l, c) => kpi(v, l, c);
  byId('ficha-kpis').replaceChildren(k(f.total, 'Agendados'), k(f.conf, 'Confirm.', 'c-info'), k(f.vis, 'Visitas', 'c-ok'), k(f.mat, 'Matrículas', 'c-mat'));
  if (animate) M.stagger(byId('ficha-kpis'));

  // Posição no ranking de visitas + comparecimento vs. equipe
  const rk = rankingDe(S.admin.data, 'visitas');
  const pos = rk.findIndex(r => r.id === id);
  const st = statsPorOperador(S.admin.data)[id];
  const eq = Object.values(statsPorOperador(S.admin.data)).reduce((s, r) => ({ vis: s.vis + r.vis, base: s.base + r.base }), { vis: 0, base: 0 });
  byId('ficha-pos').replaceChildren(
    pos >= 0 ? el('span', { class: 'pos-chip' }, ['🥇', '🥈', '🥉'][pos] || '🏅', ` ${pos + 1}º em visitas de ${rk.length}`) : el('span', { class: 'pos-chip', text: 'Sem agendamentos no período' }),
    st && st.base ? el('span', { class: 'pos-chip' }, 'Comparecimento ', el('b', { text: `${st.taxa}%` }), ` · equipe ${pct(eq.vis, eq.base)}%`) : null);

  const [s, e] = viewRange();
  const multi = toISO(s) !== toISO(e);
  byId('ficha-chart').hidden = !multi;
  byId('ficha-chart').previousElementSibling.hidden = !multi;
  if (multi) chartInto(byId('ficha-chart'), mine, s, e, null, animate);

  const pend = S.admin.pend.filter(a => a.operador === id).concat(mine.filter(a => isoOf(a) === hojeISO() && PEND_PRESENCA.includes(sit(a))));
  byId('ficha-pend-t').textContent = pend.length ? `Falta marcar presença (${pend.length})` : '';
  byId('ficha-pend').replaceChildren(...pend.sort((a, b) => isoOf(a).localeCompare(isoOf(b))).map(a => presRow(a, { showDate: true, onDone: () => renderFicha(false) })));
  const vis = mine.filter(isVisita).sort((a, b) => isoOf(b).localeCompare(isoOf(a)));
  byId('ficha-vis-t').textContent = `Visitas no período (${vis.length})`;
  byId('ficha-vis').replaceChildren(...(vis.length ? vis.slice(0, 200).map(a => presRow(a, { showDate: true, onDone: () => renderFicha(false) })) : [el('div', { class: 'empty sm', text: 'Nenhuma visita neste período.' })]));
  if (animate) { M.stagger(byId('ficha-pend'), { y: 8 }); M.stagger(byId('ficha-vis'), { y: 8 }); }
}

/* ------------------------------------------------------------------ */
/* Lista de presença (conferir com a lista física)                     */
/* ------------------------------------------------------------------ */
async function openPresenca(from, day = null) {
  if (!isAdmin()) return;
  S.pres.day = day || (S.admin.pend.length ? 'pend' : '0');
  S.pres.filter = 'falta';
  S.pres.q = '';
  byId('pres-search').value = '';
  M.openDialog(byId('dlg-presenca'), from);
  await loadPresenca(true);
}
function presISO() {
  const d = S.pres.day;
  if (d === 'pend') return '';
  if (/^-?\d+$/.test(d)) return toISO(addDays(new Date(), +d));
  return d;
}
async function loadPresenca(animate) {
  const iso = presISO();
  $$('#pres-day .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.pd === S.pres.day));
  byId('pres-date').value = iso || '';
  S.pres.extra = null;
  if (iso && !(S.admin.all.some(a => isoOf(a) === iso) || (S.admin.from <= iso && iso <= toISO(nextBusinessDay())))) {
    byId('pres-list').replaceChildren(loadingBox());
    try { S.pres.extra = await fetchRange(iso, iso); } catch (e) { byId('pres-list').replaceChildren(el('div', { class: 'empty', text: e.message })); return; }
  }
  renderPresenca(animate);
}
function presBase() {
  const iso = presISO();
  if (!iso) return S.admin.pend.slice();
  return (S.pres.extra || S.admin.all).filter(a => isoOf(a) === iso);
}
function renderPresenca(animate) {
  const iso = presISO();
  const base = presBase();
  const marcados = base.filter(a => !PEND_PRESENCA.includes(sit(a))).length;
  const vieram = base.filter(isVisita).length;
  const falta = base.length - marcados;
  byId('pres-prog-txt').textContent = base.length ? (falta ? `${marcados} de ${base.length} marcados` : 'Tudo marcado ✓') : '';
  byId('pres-prog-sub').textContent = base.length ? `${vieram} vieram` : '';
  byId('pres-prog-bar').style.width = pct(marcados, base.length) + '%';
  const chipsDef = [['falta', 'Falta marcar', falta], ['vieram', 'Vieram', vieram], ['todos', 'Todos', base.length]];
  byId('pres-chips').replaceChildren(...chipsDef.map(([k, l, n]) => el('button', {
    type: 'button', class: 'chip' + (S.pres.filter === k ? ' active' : ''), 'aria-pressed': String(S.pres.filter === k),
    onclick: () => { S.pres.filter = k; renderPresenca(true); }
  }, l, el('b', { text: String(n) }))));
  const q = norm(S.pres.q);
  const rows = base
    .filter(a => S.pres.filter === 'todos' || (S.pres.filter === 'vieram' ? isVisita(a) : PEND_PRESENCA.includes(sit(a))))
    .filter(a => !q || norm([a.jovem, a.responsavel, a.operador].join(' ')).includes(q))
    .sort((a, b) => isoOf(a).localeCompare(isoOf(b)) || str(a.horario).localeCompare(str(b.horario)));
  const list = byId('pres-list');
  list.replaceChildren();
  if (!rows.length) {
    list.append(el('div', { class: 'empty', text: !base.length ? (iso ? 'Nenhum agendamento nesse dia.' : 'Nenhuma presença atrasada. 🎉') : S.pres.filter === 'falta' ? 'Tudo marcado! 🎉' : 'Nada com esse filtro.' }));
    if (animate) M.enter(list.firstChild);
    return;
  }
  // Agrupa por dia (atrasados) ou por horário (um dia) — igual à lista física
  let grp = null;
  rows.forEach(a => {
    const g = iso ? (str(a.horario) || '--:--') : `${weekday(parseISO(isoOf(a)) || new Date())}, ${anyToBR(a.data)}`;
    if (g !== grp) { grp = g; list.append(el('div', { class: 'list-title pres-g', text: g })); }
    list.append(presRow(a, {
      showDate: false,
      onDone: row => {
        if (S.pres.filter === 'falta') M.leave(row, { x: 30, y: 0 }).then(() => renderPresenca(false));
        else renderPresenca(false);
      }
    }));
  });
  if (animate) M.stagger(list, { y: 8 });
}


function avatarFor(op, cls = '') {
  const fotos = store.get(KEYS.fotos, {});
  const a = el('div', { class: 'avatar ' + cls, style: { background: safeColor(op.cor) } });
  const src = fotos[op.id];
  if (typeof src === 'string' && /^data:image\/(png|jpe?g|webp);base64,/.test(src)) a.append(el('img', { src, alt: '' }));
  else a.textContent = (op.id || '?').charAt(0);
  return a;
}

function renderEquipe() {
  const box = byId('ad-ops');
  if (!box) return;
  box.replaceChildren();
  const stats = {};
  S.admin.data.forEach(a => { stats[a.operador] = stats[a.operador] || { t: 0, ok: 0 }; stats[a.operador].t++; if (CONFIRMADOS.includes(str(a.situacao))) stats[a.operador].ok++; });
  S.ops.slice().sort((a, b) => a.id.localeCompare(b.id, 'pt-BR')).forEach(op => {
    const st = stats[op.id] || { t: 0, ok: 0 };
    box.append(el('div', { class: 'card op-row' },
      avatarFor(op),
      el('div', { class: 'rank-body' },
        el('div', { class: 'rank-name', text: op.nome }),
        el('div', { class: 'rank-sub' }, `${op.id} · ${op.cargo || 'Operador'} · ${st.t} no período`,
          el('span', { class: 'badge ' + (op.temPin ? 't-ok' : 't-gray'), style: { marginLeft: '6px' }, text: op.temPin ? 'PIN' : 'sem PIN' }))),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Definir PIN', onclick: () => openPin(op.id) }, icon('key')),
        el('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Editar', onclick: () => openOp(op.id) }, icon('edit')),
        el('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Excluir', onclick: () => deleteOp(op.id) }, icon('trash')))));
  });
}

function renderRegistros() {
  const q = norm(byId('ad-search').value);
  const rows = S.admin.data
    .filter(a => !q || norm([a.jovem, a.responsavel, a.operador, a.situacao, a.data].join(' ')).includes(q))
    .sort((a, b) => (brToISO(anyToBR(b.data)) || '').localeCompare(brToISO(anyToBR(a.data)) || '') || str(a.horario).localeCompare(str(b.horario)));
  const show = rows.slice(0, 200);
  byId('ad-count').textContent = rows.length > show.length ? `${show.length} de ${rows.length} registros` : `${rows.length} registro(s)`;
  byId('ad-rows').replaceChildren(...show.map(a => {
    const st = statusInfo(a.situacao);
    return el('div', { class: 'card reg' },
      el('div', { class: 'reg-name', text: str(a.jovem) || 'Sem nome' }),
      el('div', { class: 'reg-sub', text: `${anyToBR(a.data)} · ${str(a.horario)} · ${a.operador}` }),
      el('span', { class: 'badge t-' + st.tone, text: st.label }));
  }));
}

/* Exportação CSV (protegida contra injeção de fórmula no Excel) */
function exportCSV(rows = S.admin.data, nome = 'agendamentos_centro') {
  if (!rows.length) return toast('Sem dados para exportar.', 'warning');
  const cols = [['data', 'Data'], ['horario', 'Horário'], ['operador', 'Operador'], ['jovem', 'Jovem'], ['responsavel', 'Responsável'], ['telefone_resp', 'Tel. responsável'], ['telefone_jovem', 'Tel. jovem'], ['local', 'Unidade'], ['situacao', 'Status']];
  const cell = v => { let s = str(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const lines = [cols.map(c => cell(c[1])).join(';')].concat(rows.map(a => cols.map(([k]) => cell(k === 'data' ? anyToBR(a[k]) : k === 'local' ? localOf(a) : a[k])).join(';')));
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: `${nome}_${toISO(new Date())}.csv` });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('CSV exportado.', 'success');
}


/* Operadores */
let pendingPhoto; // undefined = sem mudança, '' = remover, string = nova foto
function openOp(id) {
  const op = id ? opById(id) : null;
  S.editingOp = id || null;
  pendingPhoto = undefined;
  byId('op-title').textContent = op ? 'Editar operador' : 'Novo operador';
  byId('op-id').value = op ? op.id : '';
  byId('op-id').disabled = !!op;
  byId('op-nome').value = op ? op.nome : '';
  byId('op-tel').value = op ? str(op.telefone) : '';
  byId('op-nasc').value = op ? str(op.nascimento) : '';
  byId('op-email').value = op ? str(op.email) : '';
  byId('op-end').value = op ? str(op.endereco) : '';
  byId('op-cargo').value = op && ['Operador', 'Gerente', 'Supervisor', 'Coordenação'].includes(op.cargo) ? op.cargo : 'Operador';
  byId('op-cor').value = op ? safeColor(op.cor) : '#2563eb';
  refreshOpPhoto();
  $$('#op-form .invalid').forEach(i => i.classList.remove('invalid'));
  M.openDialog(byId('dlg-op'));
}
function refreshOpPhoto() {
  const id = byId('op-id').value.trim().toUpperCase() || '?';
  const fotos = store.get(KEYS.fotos, {});
  const src = pendingPhoto !== undefined ? pendingPhoto : fotos[S.editingOp || ''];
  const box = byId('op-photo');
  box.style.background = safeColor(byId('op-cor').value);
  box.replaceChildren();
  if (src && /^data:image\/(png|jpe?g|webp);base64,/.test(src)) box.append(el('img', { src, alt: '' }));
  else box.textContent = id.charAt(0);
  byId('op-photo-clear').hidden = !src;
}
function onPhoto(ev) {
  const f = ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return toast('Use PNG, JPG ou WEBP.', 'warning');
  if (f.size > 3 * 1024 * 1024) return toast('Imagem muito grande (máx. 3 MB).', 'warning');
  const img = new Image();
  const url = URL.createObjectURL(f);
  img.onload = () => {
    const size = 160, cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const s = Math.min(img.width, img.height);
    cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    pendingPhoto = cv.toDataURL('image/jpeg', 0.8);
    URL.revokeObjectURL(url);
    refreshOpPhoto();
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Imagem inválida.', 'warning'); };
  img.src = url;
}

async function saveOp(ev) {
  ev.preventDefault();
  const id = byId('op-id').value.trim().toUpperCase().replace(/\s+/g, ' ');
  const nome = cleanName(byId('op-nome').value);
  const tel = normPhone(byId('op-tel').value);
  const email = str(byId('op-email').value);
  const nasc = str(byId('op-nasc').value);
  if (!markInvalid(byId('op-id'), !/^[A-ZÀ-Ú0-9][A-ZÀ-Ú0-9 _-]{1,29}$/.test(id))) return toast('Apelido inválido (2–30 letras/números).', 'warning');
  if (!markInvalid(byId('op-nome'), nome.length < 2)) return toast('Informe o nome completo.', 'warning');
  if (!S.editingOp && opById(id)) { markInvalid(byId('op-id'), true); return toast('Já existe esse apelido.', 'warning'); }
  if (!markInvalid(byId('op-tel'), tel && !isPhone(tel))) return toast('Telefone inválido.', 'warning');
  if (!markInvalid(byId('op-email'), email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return toast('E-mail inválido.', 'warning');
  if (!markInvalid(byId('op-nasc'), nasc && !parseBR(nasc))) return toast('Nascimento inválido (DD/MM/AAAA).', 'warning');

  const data = { id, nome, cor: safeColor(byId('op-cor').value), telefone: tel, nascimento: nasc, email, endereco: cleanName(byId('op-end').value).slice(0, 160), cargo: byId('op-cargo').value };
  const btn = byId('op-save');
  busy(btn, true, 'Salvando…');
  try {
    await must(api.post({ action: 'saveOperador', apelido: id, nome, telefone: tel, nascimento: nasc, email, endereco: data.endereco, cargo: data.cargo, cor: data.cor, horario_cadastro: new Date().toLocaleString('pt-BR'), unidade: CONFIG.UNIDADE }));
    const existing = opById(id);
    if (existing) Object.assign(existing, data); else S.ops.push({ ...data, temPin: false });
    if (pendingPhoto !== undefined) {
      const fotos = store.get(KEYS.fotos, {});
      if (pendingPhoto) fotos[id] = pendingPhoto; else delete fotos[id];
      store.set(KEYS.fotos, fotos);
    }
    M.closeDialog(byId('dlg-op'));
    fillAssinatura();
    renderEquipe();
    toast('Operador salvo na planilha.', 'success');
  } catch (e) { toast(e.message, 'error'); }
  finally { busy(btn, false); }
}

async function deleteOp(id) {
  const op = opById(id);
  if (!op) return;
  if (id === S.session.user) return toast('Você não pode excluir a si mesmo.', 'warning');
  if (!(await confirmar('Excluir operador?', `${op.nome} (${op.id}) será removido da planilha de equipe. Os agendamentos já lançados continuam.`, 'Excluir'))) return;
  try {
    await must(api.post({ action: 'deleteOperador', apelido: id, unidade: CONFIG.UNIDADE }));
    S.ops = S.ops.filter(o => o.id !== id);
    const fotos = store.get(KEYS.fotos, {}); delete fotos[id]; store.set(KEYS.fotos, fotos);
    renderEquipe(); fillAssinatura();
    toast('Operador excluído.', 'success');
  } catch (e) { toast(e.message, 'error'); }
}

/* Metas */
function openMetas() {
  byId('meta-diaria').value = S.metas.diaria || '';
  byId('meta-semanal').value = S.metas.semanal || '';
  byId('meta-mensal').value = S.metas.mensal || '';
  byId('meta-taxa').value = S.metas.taxa || '';
  M.openDialog(byId('dlg-metas'));
}
function saveMetas(ev) {
  ev.preventDefault();
  const n = (id, max) => Math.max(0, Math.min(max, parseInt(byId(id).value, 10) || 0));
  S.metas = { diaria: n('meta-diaria', 999), semanal: n('meta-semanal', 9999), mensal: n('meta-mensal', 99999), taxa: n('meta-taxa', 100) };
  store.set(KEYS.metas, S.metas);
  M.closeDialog(byId('dlg-metas'));
  if (S.admin.data.length) renderAdmin();
  toast('Metas salvas neste aparelho.', 'success');
}

/* ------------------------------------------------------------------ */
/* Eventos                                                             */
/* ------------------------------------------------------------------ */
function maskDate(input) {
  let v = input.value.replace(/\D/g, '').slice(0, 8);
  if (v.length > 4) v = `${v.slice(0, 2)}/${v.slice(2, 4)}/${v.slice(4)}`;
  else if (v.length > 2) v = `${v.slice(0, 2)}/${v.slice(2)}`;
  input.value = v;
}

function bind() {
  byId('login-form').addEventListener('submit', doLogin);
  byId('login-user').addEventListener('change', onLoginUserChange);
  byId('login-theme').addEventListener('click', toggleTheme);
  byId('btn-theme').addEventListener('click', toggleTheme);
  byId('btn-logout').addEventListener('click', logout);
  $$('.nav-item').forEach(b => b.addEventListener('click', () => go(b.dataset.page)));

  const un = byId('unidade');
  un.value = UNIDADES[store.get(KEYS.unidade)] ? store.get(KEYS.unidade) : 'Centro';
  un.addEventListener('change', () => { store.set(KEYS.unidade, un.value); byId('m-local').value = un.value; byId('t-local').value = un.value; });
  byId('m-local').value = un.value;
  byId('t-local').value = un.value;

  $$('#mode-tabs .seg-btn').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $$('#r-quando .seg-btn').forEach(b => b.addEventListener('click', () => setWhen(b.dataset.when)));
  byId('panel-rapido').addEventListener('submit', submitRapido);
  byId('r-clear').addEventListener('click', clearRapido);

  byId('c-add-amanha').addEventListener('click', () => addDraft(false));
  byId('c-add-hoje').addEventListener('click', () => addDraft(true));
  $$('[data-gen]').forEach(b => b.addEventListener('click', () => generateMessages(b.dataset.gen)));

  byId('t-analisar').addEventListener('click', analisarTexto);
  byId('t-limpar').addEventListener('click', limparTexto);
  byId('t-preview').addEventListener('submit', submitTexto);
  byId('panel-mensagem').addEventListener('submit', submitMensagem);

  $$('#a-days .seg-btn').forEach(b => b.addEventListener('click', () => { S.agenda.date = addDays(new Date(), +b.dataset.days); loadAgenda(); }));
  byId('btn-help').addEventListener('click', e => { if (window.IJTour) window.IJTour.start(e.currentTarget); });
  byId('a-date').addEventListener('change', e => { const d = parseISO(e.target.value); if (d) { S.agenda.date = d; loadAgenda(); } });
  byId('a-refresh').addEventListener('click', loadAgenda);
  let t;
  byId('a-search').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { S.agenda.search = e.target.value; renderAgenda(); }, 150); });
  byId('edit-form').addEventListener('submit', saveEdit);

  byId('p-refresh').addEventListener('click', loadPainel);
  byId('p-pin').addEventListener('click', () => openPin(null));
  byId('pin-form').addEventListener('submit', savePin);
  byId('pin-remove').addEventListener('click', removePin);

  $$('#ad-period .seg-btn').forEach(b => b.addEventListener('click', () => {
    $$('#ad-period .seg-btn').forEach(x => x.classList.toggle('active', x === b));
    S.admin.period = b.dataset.period;
    byId('ad-custom').hidden = b.dataset.period !== 'custom';
    if (b.dataset.period !== 'custom') loadAdmin();
    else { byId('ad-start').value ||= toISO(addDays(new Date(), -6)); byId('ad-end').value ||= toISO(new Date()); }
  }));
  byId('ad-go').addEventListener('click', () => {
    const s = parseISO(byId('ad-start').value), e = parseISO(byId('ad-end').value);
    if (!s || !e) return toast('Escolha as duas datas.', 'warning');
    if (s > e) return toast('A data inicial deve vir antes da final.', 'warning');
    if ((e - s) / 86400000 > 92) return toast('Máximo de 93 dias por consulta.', 'warning');
    S.admin.start = s; S.admin.end = e;
    loadAdmin();
  });
  $$('#ad-tabs .tab').forEach(b => b.addEventListener('click', () => {
    $$('#ad-tabs .tab').forEach(x => x.classList.toggle('active', x === b));
    ['equipe', 'registros'].forEach(k => { byId('ad-tab-' + k).hidden = k !== b.dataset.tab; });
    M.enter(byId('ad-tab-' + b.dataset.tab), { y: 8 });
  }));
  // Painel da gestão
  byId('ad-refresh').addEventListener('click', loadAdmin);
  byId('ad-pin').addEventListener('click', () => openPin(null));
  byId('ad-pend').addEventListener('click', e => openPresenca(e.currentTarget));
  $$('#ad-metric .seg-btn').forEach(b => b.addEventListener('click', () => {
    $$('#ad-metric .seg-btn').forEach(x => x.classList.toggle('active', x === b));
    S.admin.metric = b.dataset.metric;
    renderRanking(true);
  }));
  $$('#ad-hours-mode .seg-btn').forEach(b => b.addEventListener('click', () => {
    $$('#ad-hours-mode .seg-btn').forEach(x => x.classList.toggle('active', x === b));
    S.admin.hm = b.dataset.hm;
    renderHours(true);
  }));
  $$('#pres-day .seg-btn').forEach(b => b.addEventListener('click', () => { S.pres.day = b.dataset.pd; S.pres.filter = 'falta'; loadPresenca(true); }));
  byId('pres-date').addEventListener('change', e => { if (parseISO(e.target.value)) { S.pres.day = e.target.value; S.pres.filter = 'falta'; loadPresenca(true); } });
  let tp;
  byId('pres-search').addEventListener('input', e => { clearTimeout(tp); tp = setTimeout(() => { S.pres.q = e.target.value; renderPresenca(false); }, 150); });
  byId('ficha-all').addEventListener('click', e => {
    const id = S.ficha, from = e.currentTarget;
    M.closeDialog(byId('dlg-ficha'));
    setTimeout(() => openList('total', from, { op: id }), 120);
  });
  byId('ad-search').addEventListener('input', () => renderRegistros());
  byId('ad-export').addEventListener('click', () => exportCSV());
  byId('conv-export').addEventListener('click', () => exportCSV(convFiltered(false), norm(stageOf(S.conv.stage).t).replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '') + '_centro'));
  byId('conv-clear-op').addEventListener('click', () => { S.conv.op = ''; renderConv(false); });
  let tc;
  byId('conv-search').addEventListener('input', e => { clearTimeout(tc); tc = setTimeout(() => { S.conv.q = e.target.value; renderConv(false); }, 150); });
  // Antecipação nos botões de atualizar: recua e gira
  ['a-refresh', 'p-refresh', 'ad-sync-op', 'ad-refresh'].forEach(id => byId(id).addEventListener('click', e => M.anticipate(e.currentTarget.querySelector('.ic'), 'spin')));
  byId('ad-metas').addEventListener('click', openMetas);
  byId('metas-form').addEventListener('submit', saveMetas);
  byId('ad-add-op').addEventListener('click', () => openOp(null));
  byId('ad-sync-op').addEventListener('click', () => loadOperadores(true));
  byId('op-form').addEventListener('submit', saveOp);
  byId('op-photo-input').addEventListener('change', onPhoto);
  byId('op-photo-clear').addEventListener('click', () => { pendingPhoto = ''; refreshOpPhoto(); });
  byId('op-cor').addEventListener('input', refreshOpPhoto);
  byId('op-id').addEventListener('input', refreshOpPhoto);

  // Fechar diálogos
  $$('dialog [data-close]').forEach(b => b.addEventListener('click', () => M.closeDialog(b.closest('dialog'))));
  $$('#dlg-confirm [data-value]').forEach(b => b.addEventListener('click', () => M.closeDialog(byId('dlg-confirm'), b.dataset.value)));
  $$('dialog').forEach(d => d.addEventListener('click', e => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) M.closeDialog(d, '');
  }));

  // Máscara de data nos campos de texto DD/MM/AAAA
  document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.mask === 'date') maskDate(e.target); });
  // Telefones: formata ao sair do campo
  document.addEventListener('focusout', e => {
    const i = e.target;
    if (i.tagName === 'INPUT' && i.type === 'tel' && i.value) { const n = normPhone(i.value); if (isPhone(n)) i.value = fmtPhone(n); }
  });

  // Sessão expira enquanto o app está aberto
  setInterval(() => { if (S.session && Date.now() > S.session.exp) sessionExpired('Sua sessão expirou. Entre novamente.'); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.session) { updateProxLabel(); if (Date.now() > S.session.exp) sessionExpired(); } });

  window.addEventListener('error', e => console.error('Erro:', e.message, e.filename, e.lineno));
  window.addEventListener('unhandledrejection', e => console.error('Promessa rejeitada:', e.reason));
}

/* ------------------------------------------------------------------ */
/* Início                                                              */
/* ------------------------------------------------------------------ */
/* API mínima para o tutorial (tutorial.js) */
window.IJApp = {
  go, setMode, setWhen, isAdmin, M, store, openPresenca, openFicha,
  page: () => S.page,
  user: () => (S.session ? S.session.user : ''),
  inApp: () => !!S.session && !byId('app').hidden
};

function init() {
  bind();
  loadDrafts();
  S.metas = Object.assign(S.metas, store.get(KEYS.metas, {}));
  const sess = store.get(KEYS.session);
  if (sess && sess.token && sess.exp > Date.now() && sess.user) {
    S.session = sess;
    // Busca a lista de equipe pública em segundo plano (nomes/cores)
    api.get('authInfo', {}, 15000).then(info => { if (info && info.auth) { S.authInfo = info; loadOperadores(); } }).catch(() => {});
    enterApp();
  } else {
    store.del(KEYS.session);
    showLogin();
  }
}
init();
})();
