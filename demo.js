/* =========================================================================
   MODO DEMONSTRAÇÃO — só ativa com ?demo=1 no endereço.
   Simula o Apps Script dentro do navegador: NADA vai para a planilha.
   PINs de teste: RAIANE = 1234 · WELKER = 1234 · demais operadores sem PIN.
   ========================================================================= */
(() => {
  'use strict';
  if (!/[?&]demo=1\b/.test(location.search)) return;

  const KEY = 'ij.demo.db';
  const pad = n => String(n).padStart(2, '0');
  const br = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
  const brToIso = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

  function seed() {
    const ops = [
      ['RAIANE', 'Raiane Santos', '#f97316', 'Gerente'], ['WELKER', 'Welker Supervisor', '#a855f7', 'Supervisor'],
      ['ALANA', 'Amanda Rodrigues', '#3b82f6', 'Operador'], ['IGOR', 'Igor Araujo da Silva', '#0891b2', 'Operador'],
      ['NAIARA', 'Naiara Oliveira', '#8b5cf6', 'Operador'], ['GABRIELA', 'Sophia Martins', '#10b981', 'Operador'],
      ['THAIS', 'Thais Carvalho', '#06b6d4', 'Operador']
    ].map(([apelido, nome, cor, cargo]) => ({ apelido, nome, cor, cargo, telefone: '', nascimento: '', email: '', endereco: '', unidade: 'Centro' }));
    const nomes = ['Larissa Souza', 'Pedro Henrique', 'Ana Clara Lima', 'Lucas Ferreira', 'Júlia Martins', 'Gabriel Alves', 'Beatriz Rocha', 'Matheus Costa', 'Sofia Ribeiro', 'Davi Gomes', 'Laura Pereira', 'Enzo Barbosa'];
    const resp = ['Renata', 'Carlos', 'Fernanda', 'Marcos', 'Patrícia', 'José', 'Cláudia', 'Roberto', 'Sandra', 'Paulo', 'Mônica', 'André'];
    const st = ['CONFIRMADA', '', 'JÁ VEIO', 'NÃO ATENDEU', '', 'PUXADA', 'REAGENDAR', 'CANCELADA', 'MATRICULA', '', 'CONFIRMADA', ''];
    const quem = ['ALANA', 'IGOR', 'NAIARA', 'GABRIELA', 'THAIS', 'IGOR'];
    const ag = [];
    let row = 2;
    for (let d = -6; d <= 1; d++) {
      const n = d === 0 ? 12 : d === 1 ? 7 : 5 + ((d + 9) % 4);
      for (let i = 0; i < n; i++) {
        const k = (i + d + 12) % 12;
        ag.push({
          rowId: row++, sheetName: 'DEMO', data: br(day(d)), assistente: quem[(i + d + 6) % quem.length],
          jovem: nomes[k], responsavel: resp[k], telefone_jovem: '', telefone_resp: '55319' + String(80000000 + k * 1111111).slice(0, 8),
          local: 'Local: Centro', horario: `${pad(9 + (i % 8))}:${i % 2 ? '30' : '00'}`, situacao: d === 1 ? '' : st[(i + d + 12) % 12], codigo: 'DEMO' + row
        });
      }
    }
    return { ops, ag, row, pins: { RAIANE: '1234', WELKER: '1234' } };
  }

  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch (_) { db = null; }
  if (!db || !db.ag) db = seed();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const ADMINS = ['RAIANE', 'WELKER'];
  const ok = (extra) => Object.assign({ status: 'success' }, extra);
  const err = (message) => ({ status: 'error', message });
  const tokenUser = t => (/^demo\.([A-ZÀ-Ú0-9 _-]+)$/.exec(t || '') || [])[1];

  function handle(url, opts) {
    const u = new URL(url);
    const p = Object.fromEntries(u.searchParams);
    const b = opts && opts.method === 'POST' ? JSON.parse(opts.body || '{}') : {};
    const a = p.action || b.action;
    const user = tokenUser(p.token || b.token);
    const admin = ADMINS.includes(user);

    if (a === 'authInfo') {
      return ok({ auth: true, versao: 2, exigirPinTodos: false, usuarios: db.ops.map(o => ({ id: o.apelido, nome: o.nome, cor: o.cor, cargo: o.cargo, temPin: !!db.pins[o.apelido], admin: ADMINS.includes(o.apelido) })) });
    }
    if (a === 'login') {
      const id = String(b.usuario || '').toUpperCase();
      if (!db.ops.some(o => o.apelido === id)) return err('Usuário não encontrado.');
      if ((db.pins[id] || ADMINS.includes(id)) && b.pin !== db.pins[id]) return err('PIN incorreto. (Na demonstração o PIN da gerência é 1234)');
      return ok({ token: 'demo.' + id, usuario: id, papel: ADMINS.includes(id) ? 'admin' : 'operador', expira: Date.now() + 12 * 3600e3 });
    }
    if (!user) return { status: 'error', code: 'AUTH', message: 'Sessão expirada.' };

    switch (a) {
      case 'getOperadores': return ok({ data: db.ops });
      case 'getAppointments': p.start = p.end = p.date; // fallthrough
      case 'getAppointmentsRange': {
        const who = admin ? String(p.assistant || '').toUpperCase() : user;
        return ok({ data: db.ag.filter(x => { const d = brToIso(x.data); return d >= p.start && d <= p.end && (!who || x.assistente === who); }) });
      }
      case 'saveAppointment': {
        const ass = admin ? (b.assistente || user) : user;
        const item = { rowId: db.row++, sheetName: 'DEMO', data: b.data, assistente: ass, jovem: b.jovem + (b.idade ? ` (${b.idade} anos)` : '') + (b.irmaos ? `; Irmãos: ${b.irmaos}` : ''), responsavel: b.responsavel, telefone_jovem: b.numero_jovem || '', telefone_resp: b.numero_responsavel || '', local: 'Local: ' + b.local, horario: b.horario, situacao: b.isPuxada ? 'PUXADA' : '', codigo: b.codigo || 'DEMO' + db.row };
        db.ag.push(item); save();
        return ok({ message: 'Agendamento salvo! (demonstração)', data: { sheetName: 'DEMO', rowId: item.rowId } });
      }
      case 'updateStatus':
      case 'updateAppointment': {
        const item = db.ag.find(x => String(x.rowId) === String(b.rowId));
        if (!item) return err('Agendamento não encontrado.');
        if (!admin && item.assistente !== user) return err('Você só pode alterar os seus próprios agendamentos.');
        if (a === 'updateStatus') item.situacao = b.newStatus;
        else Object.assign(item, { jovem: b.jovem, responsavel: b.responsavel, data: b.data, horario: b.horario, telefone_resp: b.telefone_resp, telefone_jovem: b.telefone_jovem, local: 'Local: ' + b.local });
        save();
        return ok({ message: a === 'updateStatus' ? 'Status atualizado!' : 'Agendamento atualizado!' });
      }
      case 'saveOperador': {
        if (!admin) return err('Apenas a gerência pode alterar a equipe.');
        const o = db.ops.find(x => x.apelido === b.apelido);
        const novo = { apelido: b.apelido, nome: b.nome, cor: b.cor, cargo: b.cargo, telefone: b.telefone, nascimento: b.nascimento, email: b.email, endereco: b.endereco, unidade: 'Centro' };
        if (o) Object.assign(o, novo); else db.ops.push(novo);
        save(); return ok({ message: 'Operador salvo!' });
      }
      case 'deleteOperador':
        if (!admin) return err('Apenas a gerência pode alterar a equipe.');
        if (ADMINS.includes(b.apelido)) return err('Não é possível excluir alguém da gerência pelo app.');
        db.ops = db.ops.filter(x => x.apelido !== b.apelido); save(); return ok({});
      case 'trocarMeuPin':
        if (db.pins[user] && b.pinAtual !== db.pins[user]) return err('PIN atual incorreto.');
        db.pins[user] = b.pinNovo; save(); return ok({ token: 'demo.' + user, expira: Date.now() + 12 * 3600e3 });
      case 'definirPin':
        if (!admin) return err('Apenas a gerência pode fazer isso.');
        db.pins[b.usuario] = b.pin; save(); return ok({});
      case 'removerPin':
        if (!admin) return err('Apenas a gerência pode fazer isso.');
        if (ADMINS.includes(b.usuario)) return err('A gerência não pode ficar sem PIN.');
        delete db.pins[b.usuario]; save(); return ok({});
      default: return err('Ação não suportada na demonstração: ' + a);
    }
  }

  window.IJ_DEMO = {
    async request(url, opts) {
      await new Promise(r => setTimeout(r, 250 + Math.random() * 350)); // simula a internet
      return JSON.stringify(handle(url, opts));
    },
    reset() { localStorage.removeItem(KEY); localStorage.removeItem('ij.session'); location.reload(); }
  };

  const addBar = () => {
    const bar = document.createElement('div');
    bar.className = 'demo-bar';
    bar.append('🧪 MODO DEMONSTRAÇÃO: nada vai para a planilha. PIN da gerência: 1234 ');
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = 'Recomeçar';
    reset.addEventListener('click', () => window.IJ_DEMO.reset());
    bar.append(reset);
    document.body.prepend(bar);
    document.title = '[DEMO] ' + document.title;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addBar);
  else addBar();
})();
