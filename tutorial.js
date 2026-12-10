/* =========================================================================
   Impacto Jovem · tutorial.js — tour rápido e OPCIONAL para novatos
   - Aparece como convite no início (pode dispensar) e no botão "?" do topo
   - Destaca cada parte da tela com um holofote que desliza (continuidade)
   - Teclado: → / Enter avança, ← volta, Esc sai
   ========================================================================= */
(() => {
  'use strict';
  const A = () => window.IJApp;
  const M = () => (window.IJApp && window.IJApp.M) || window.IJMotion || {};
  const KEY = (u, kind) => 'ij.tour.' + (kind === 'gestao' ? 'gestao.' : '') + (u || 'anon');
  const $ = s => document.querySelector(s);
  const wait = ms => new Promise(r => setTimeout(r, M().reduced && M().reduced() ? 0 : ms));
  const visible = el => !!el && !el.hidden && el.getClientRects().length > 0 && !el.closest('[hidden]');

  async function waitFor(sel, ms = 4000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if ($(sel)) return; await new Promise(r => setTimeout(r, 120)); }
  }
  function stepsGestao() {
    return [
      { title: '✨ A nova Gerência', text: 'Painel e Gerência agora são uma tela só, feita para a gestão acompanhar a equipe. Vamos ver cada parte.' , prep: async () => { A().go('admin'); await waitFor('#ad-kpi-visitas'); } },
      { target: '#ad-period', title: 'Escolha o período', text: 'Hoje, ontem, 7 ou 30 dias, ou um período seu. Tudo na tela acompanha essa escolha.' },
      { target: '#ad-pend', title: 'Lista de presença', text: 'Confira com a lista física e marque “✓ Veio” ou “Não veio”. Fica amarela quando há dias anteriores sem marcar.' },
      { target: '#ad-kpis', title: 'Funil', text: 'Agendados → Confirmados → Visitas → Matrículas. Mostra onde os jovens se perdem e compara com o período anterior (▲ ▼).' },
      { target: '#ad-kpi-visitas', title: 'Visitas = quem já veio', text: 'A visita conta para quem agendou. Toque em qualquer cartão do funil para ver a lista e o ranking daquela etapa.' },
      { target: '#ad-legend', title: 'Situação dos agendamentos', text: 'Toque num status (ex.: Pendente ou Reagendar) para ver exatamente quem está nele.' },
      { target: '#ad-metric', title: 'Ranking', text: 'Escolha o que comparar: visitas, confirmados, agendados, matrículas ou comparecimento (de quem agendou, quantos vieram).' },
      { target: () => ($('#ad-podium .pod') ? $('#ad-podium') : $('#ad-tab-ranking')), title: 'Ficha do operador', text: 'Toque num nome para ver os números da pessoa, as visitas que ela trouxe e o que ainda falta marcar.' },
      { target: '#ad-chart-card', title: 'Por dia', text: 'Com 7 ou 30 dias aparece o gráfico: cinza são os agendados e verde as visitas. Toque num dia para ver só ele.' },
      { target: '#ad-hours-card', title: 'Melhores horários', text: 'Em quais horários e dias da semana mais gente comparece. Ajuda a equipe a marcar melhor.' },
      { target: '#ad-tabs', title: 'Equipe e registros', text: 'Cadastre operadores, defina PINs e veja todos os registros do período.' },
      { target: '#ad-metas', title: 'Metas, planilha e PIN', text: '🎯 define as metas · ⬇ baixa a planilha (CSV) · 🔑 troca o seu PIN.' },
      { title: 'Pronto! 🎉', text: 'Dica: comece o dia pela Lista de presença, assim o ranking de visitas fica sempre certo.', final: true }
    ];
  }

  function steps(kind) {
    if (kind === 'gestao') return stepsGestao();
    const admin = A().isAdmin();
    const firstCard = () => $('#a-list .appt') || $('#a-days');
    const list = [
      { title: '👋 Bem-vindo ao Agendador!', text: 'Em 1 minuto você aprende o básico. Pode pular quando quiser e rever depois no botão ? lá em cima.' },
      {
        target: '#mode-tabs', prep: async () => { A().go('agendar'); A().setMode('rapido'); await wait(380); },
        title: 'Jeitos de agendar', text: '“Rápido” é o mais usado. “Completo” gera a convocação do WhatsApp, “Colar texto” lê uma conversa e “Mensagem” só manda o lembrete.'
      },
      { target: '#panel-rapido .grid-2', title: 'Preencha os dados', text: 'Jovem, responsável e horário são obrigatórios. O telefone é opcional.' },
      { target: '#r-quando', title: 'Para quando?', text: 'O próximo dia útil já vem marcado. “Hoje” lança como puxada. “Outra data” abre o calendário.' },
      { target: '#r-submit', title: 'Lançar', text: 'Toque aqui e pronto: o agendamento vai direto para a planilha. 🎉' },
      { target: '.nav-item[data-page="agenda"]', title: 'Agenda', text: 'Aqui ficam seus agendamentos de ontem, hoje e amanhã, com busca e filtros.' },
      {
        target: firstCard, prep: async () => { A().go('agenda'); await wait(900); },
        title: 'Atualize o status', text: 'Mude o status pelo seletor. O ✓ verde confirma com um toque, o ✏️ edita e o 💬 abre o WhatsApp.'
      },
      admin ? null : { target: '.nav-item[data-page="painel"]', title: 'Painel', text: 'Seus números do dia, a meta e o lugar para trocar seu PIN.' }
    ].filter(Boolean);
    if (admin) {
      list.push({ target: '#nav-admin', title: 'Gerência', text: 'O painel da equipe: funil, ranking de visitas, ficha de cada operador e lista de presença. Ela tem um tour só dela.' });
    }
    list.push(
      { target: '#btn-theme', title: 'Tema claro ou escuro', text: 'Toque para trocar. O ? ao lado abre este tutorial de novo.' },
      { title: 'Tudo pronto! 🎉', text: 'Você já sabe o essencial. Bons agendamentos!', final: true }
    );
    return list;
  }

  let ui = null, idx = 0, list = [], running = false, origin = null, kindNow = 'basico';

  function build() {
    const wrap = document.createElement('div');
    wrap.className = 'tour';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'tour-title');
    const spot = document.createElement('div');
    spot.className = 'tour-spot none';
    const pop = document.createElement('div');
    pop.className = 'tour-pop';
    pop.innerHTML = // estático (sem dados do usuário)
      '<div class="tour-meta"><span class="tour-count"></span><button type="button" class="btn btn-ghost btn-sm tour-skip">Pular</button></div>' +
      '<div class="tour-bar"><div></div></div>' +
      '<h3 id="tour-title"></h3><p class="tour-text"></p>' +
      '<div class="tour-actions">' +
      '<button type="button" class="icon-btn tour-back" aria-label="Voltar"><svg class="ic"><use href="#i-back"/></svg></button>' +
      '<button type="button" class="btn btn-accent grow tour-next">Próximo</button></div>';
    wrap.append(spot, pop);
    document.body.appendChild(wrap);
    pop.querySelector('.tour-skip').addEventListener('click', () => finish(false));
    pop.querySelector('.tour-back').addEventListener('click', () => show(idx - 1));
    pop.querySelector('.tour-next').addEventListener('click', () => (list[idx].final ? finish(true) : show(idx + 1)));
    return { wrap, spot, pop };
  }

  function place() {
    if (!ui) return;
    const st = list[idx];
    const t = st && st.target ? (typeof st.target === 'function' ? st.target() : $(st.target)) : null;
    const { spot, pop } = ui;
    if (!visible(t)) {
      spot.classList.add('none');
      Object.assign(spot.style, { left: '50%', top: '50%', width: '0px', height: '0px' });
      Object.assign(pop.style, { top: Math.max(16, window.innerHeight / 2 - pop.offsetHeight / 2) + 'px', bottom: 'auto' });
      return;
    }
    const r = t.getBoundingClientRect();
    const pad = 6;
    spot.classList.remove('none');
    Object.assign(spot.style, { left: (r.left - pad) + 'px', top: (r.top - pad) + 'px', width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px' });
    // Cartão do lado com mais espaço (perto do alvo, sem cobri-lo)
    if (r.top + r.height / 2 > window.innerHeight / 2) {
      Object.assign(pop.style, { top: 'auto', bottom: Math.max(12, window.innerHeight - r.top + 14) + 'px' });
    } else {
      Object.assign(pop.style, { top: Math.min(window.innerHeight - pop.offsetHeight - 12, r.bottom + 14) + 'px', bottom: 'auto' });
    }
  }

  async function show(i) {
    if (!ui || i < 0 || i >= list.length) return;
    const dir = i >= idx ? 1 : -1;
    idx = i;
    const st = list[i];
    const my = ++show.seq;
    const { pop } = ui;
    pop.querySelector('.tour-count').textContent = `${i + 1} de ${list.length}`;
    pop.querySelector('#tour-title').textContent = st.title;
    pop.querySelector('.tour-text').textContent = st.text;
    pop.querySelector('.tour-bar > div').style.width = ((i + 1) / list.length * 100) + '%';
    pop.querySelector('.tour-back').disabled = i === 0;
    pop.querySelector('.tour-skip').hidden = !!st.final;
    pop.querySelector('.tour-next').textContent = st.final ? 'Começar' : (i === 0 ? 'Vamos lá' : 'Próximo');
    if (st.prep) await st.prep();
    if (my !== show.seq || !ui) return; // usuário avançou no meio (interrompível)
    const t = st.target ? (typeof st.target === 'function' ? st.target() : $(st.target)) : null;
    if (visible(t) && !t.closest('.nav')) t.scrollIntoView({ block: 'center', behavior: 'auto' });
    requestAnimationFrame(() => {
      place();
      M().enter && M().enter(pop, { x: dir * 18, y: 0, duration: M().T ? M().T.base : 240 });
      if (st.final && M().celebrate) M().celebrate(pop.querySelector('.tour-next'), { strong: true });
    });
    pop.querySelector('.tour-next').focus({ preventScroll: true });
  }
  show.seq = 0;

  const onKey = e => {
    if (!ui) return;
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); list[idx].final ? finish(true) : show(idx + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(idx - 1); }
  };
  let raf = 0;
  const onMove = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };

  function start(from, kind) {
    if (running || !A() || !A().inApp()) return;
    kindNow = kind || (A().isAdmin() && A().page && A().page() === 'admin' ? 'gestao' : 'basico');
    running = true;
    origin = from || null;
    hideOffer();
    hideOfferGestao();
    list = steps(kindNow);
    idx = 0;
    ui = build();
    if (M().play) M().play(ui.wrap, 'enter', [{ opacity: 0 }, { opacity: 1 }], { duration: M().T ? M().T.base : 240, easing: M().E ? M().E.out : 'ease-out' });
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    show(0);
  }

  async function finish(done) {
    if (!ui) return;
    show.seq++;
    const cur = ui;
    ui = null;
    running = false;
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onMove);
    window.removeEventListener('scroll', onMove, true);
    A().store.set(KEY(A().user(), kindNow), done ? 'done' : 'skip');
    if (M().leave) await M().leave(cur.wrap, { y: 0, scale: 1 });
    cur.wrap.remove();
    A().go(kindNow === 'gestao' ? 'admin' : 'agendar');
    if (kindNow === 'gestao') window.scrollTo(0, 0);
    if (origin && origin.focus) origin.focus({ preventScroll: true });
  }

  /* Convite no início (só para quem ainda não viu nem dispensou) */
  let pending = false;
  function offer() {
    const card = $('#tour-home');
    if (!card || !A()) return;
    if (pending) { pending = false; card.hidden = true; setTimeout(() => start(), 450); return; }
    const seen = A().store.get(KEY(A().user()));
    card.hidden = !!seen;
    if (!seen && M().enter) M().enter(card, { y: -10, delay: 250 });
  }
  function hideOffer(remember) {
    const card = $('#tour-home');
    if (!card || card.hidden) return;
    if (remember) A().store.set(KEY(A().user()), 'skip');
    const done = () => { card.hidden = true; };
    if (M().leave) M().leave(card, { y: -10 }).then(done); else done();
  }

  /* Convite do tour da gestão (primeira vez na Gerência) */
  function offerGestao() {
    const card = $('#tour-gestao');
    if (!card || !A() || !A().isAdmin() || running) return;
    const seen = A().store.get(KEY(A().user(), 'gestao'));
    if (seen) { card.hidden = true; return; }
    if (!card.hidden) return;
    card.hidden = false;
    if (M().enter) M().enter(card, { y: -10, delay: 200 });
  }
  function hideOfferGestao(remember) {
    const card = $('#tour-gestao');
    if (!card || card.hidden) return;
    if (remember) A().store.set(KEY(A().user(), 'gestao'), 'skip');
    const done = () => { card.hidden = true; };
    if (M().leave) M().leave(card, { y: -10 }).then(done); else done();
  }

  document.addEventListener('DOMContentLoaded', wire);
  if (document.readyState !== 'loading') wire();
  function wire() {
    const go = $('#tour-home-go'), x = $('#tour-home-x');
    if (go && !go._w) { go._w = true; go.addEventListener('click', e => start(e.currentTarget)); }
    if (x && !x._w) { x._w = true; x.addEventListener('click', () => hideOffer(true)); }
    const gg = $('#tour-gestao-go'), gx = $('#tour-gestao-x');
    if (gg && !gg._w) { gg._w = true; gg.addEventListener('click', e => start(e.currentTarget, 'gestao')); }
    if (gx && !gx._w) { gx._w = true; gx.addEventListener('click', () => hideOfferGestao(true)); }
    // Tela de entrada: marca para abrir o tutorial logo depois do login
    const lt = $('#login-tour');
    if (lt && !lt._w) {
      lt._w = true;
      lt.addEventListener('click', () => {
        pending = !pending;
        lt.setAttribute('aria-pressed', String(pending));
        lt.lastChild.textContent = pending ? ' Combinado! O tutorial abre quando você entrar' : ' Primeira vez aqui? Ver tutorial';
        if (M().pop) M().pop(lt.querySelector('.ic'), 1.3);
      });
    }
    // app.js já pode ter entrado (sessão salva) antes deste arquivo carregar
    if (A() && A().inApp()) offer();
  }

  window.IJTour = { start, offer, offerGestao, finish };
})();
