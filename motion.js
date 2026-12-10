/* =========================================================================
   Impacto Jovem · motion.js — sistema de movimento reutilizável
   - Tokens de tempo/curva lidos do CSS (:root) → uma única fonte de verdade
   - Só anima transform/opacity (60 fps)
   - Toda animação é interrompível (cancelada pela próxima no mesmo canal)
   - "Reduzir movimento" do sistema desliga tudo (fica só o resultado final)
   ========================================================================= */
(() => {
  'use strict';

  const root = document.documentElement;
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const reduced = () => !!mq.matches;
  const canAnimate = el => !reduced() && !!el && typeof el.animate === 'function';

  /* ---------- Tokens (fallbacks iguais aos do app.css) ---------- */
  function tok(name, fb) {
    try { const v = getComputedStyle(root).getPropertyValue(name).trim(); return v || fb; } catch (_) { return fb; }
  }
  const ms = (name, fb) => parseFloat(tok(name, fb + 'ms')) || fb;
  const T = {
    instant: ms('--dur-instant', 90),  // resposta ao toque
    fast: ms('--dur-fast', 160),       // saídas, fades
    base: ms('--dur-base', 240),       // micro-interações
    spring: ms('--dur-spring', 420),   // efeitos elásticos
    screen: ms('--dur-screen', 380),   // troca de tela / janelas
    stagger: ms('--stagger', 35)       // intervalo da cascata
  };
  const E = {
    out: tok('--ease-out', 'cubic-bezier(.2,.8,.2,1)'),
    in: tok('--ease-in', 'cubic-bezier(.4,0,1,1)'),
    inOut: tok('--ease-in-out', 'cubic-bezier(.65,0,.35,1)'),
    spring: tok('--ease-spring', 'cubic-bezier(.34,1.56,.64,1)'),
    springSoft: tok('--ease-spring-soft', 'cubic-bezier(.3,1.3,.5,1)')
  };

  /* ---------- Núcleo: um "canal" por elemento → interrompível ---------- */
  function play(el, channel, frames, opts) {
    if (!canAnimate(el)) return null;
    el._ij = el._ij || {};
    if (el._ij[channel]) { try { el._ij[channel].cancel(); } catch (_) {} }
    const a = el.animate(frames, opts);
    el._ij[channel] = a;
    a.addEventListener('finish', () => { if (el._ij[channel] === a) el._ij[channel] = null; });
    return a;
  }
  const finished = a => (a ? a.finished.catch(() => {}) : Promise.resolve());

  /* ---------- Origem do toque (último dedo/clique) ---------- */
  let lastPointer = null;
  window.addEventListener('pointerdown', e => {
    lastPointer = { x: e.clientX, y: e.clientY, t: performance.now() };
  }, { capture: true, passive: true });
  const recentPointer = () => (lastPointer && performance.now() - lastPointer.t < 1500 ? lastPointer : null);
  function pointOf(from) {
    if (from && typeof from.getBoundingClientRect === 'function') {
      const r = from.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    if (from && typeof from.x === 'number') return from;
    return recentPointer();
  }

  /* ---------- Trajetória em curva (bezier quadrática) ----------
     Do ponto de origem (dx,dy) até o lugar final (0,0). Ponto de controle
     (0,dy): o X anda rápido no começo e o Y no final → arco natural. */
  function curveFrames(dx, dy, s0) {
    const N = 10, f = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t;
      const x = u * u * dx;
      const y = dy * (1 - t * t);
      const s = s0 + (1 - s0) * t;
      f.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s.toFixed(3)})`, opacity: Math.min(1, t * 3), offset: t });
    }
    return f;
  }

  /* ---------- Janelas (dialog) ---------- */
  function setDepth() {
    const open = Array.from(document.querySelectorAll('dialog')).some(d => d.open && !d._closing);
    const main = document.querySelector('.main');
    if (main && open) main.style.setProperty('--oy', (window.scrollY + window.innerHeight / 2 - (main.getBoundingClientRect().top + window.scrollY)) + 'px');
    document.body.classList.toggle('modal-open', open);
  }

  /** Abre crescendo do ponto tocado, em curva, com leve passada elástica. */
  function openDialog(d, from) {
    if (!d) return;
    if (d._ij && d._ij.dlg) { try { d._ij.dlg.cancel(); } catch (_) {} }
    d._closing = false;
    if (!d.open) d.showModal();
    setDepth();
    if (!canAnimate(d)) return;
    const r = d.getBoundingClientRect();
    const p = pointOf(from) || { x: r.left + r.width / 2, y: window.innerHeight };
    const dx = p.x - (r.left + r.width / 2), dy = p.y - (r.top + r.height / 2);
    const s0 = window.innerWidth < 640 ? 0.55 : 0.3;
    play(d, 'dlg', curveFrames(dx, dy, s0), { duration: T.screen, easing: E.springSoft });
    try { d.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T.base, easing: E.out, pseudoElement: '::backdrop' }); } catch (_) {}
  }

  /** Fecha acelerando (ease-in). Se reabrir no meio, a saída é cancelada. */
  function closeDialog(d, value) {
    if (!d || !d.open || d._closing) return;
    const done = () => { d._closing = false; d.close(value); setDepth(); };
    if (!canAnimate(d)) return done();
    d._closing = true;
    setDepth();
    const a = play(d, 'dlg', [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(16px) scale(.97)' }
    ], { duration: T.fast, easing: E.in, fill: 'forwards' });
    try { d.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T.fast, easing: E.in, pseudoElement: '::backdrop', fill: 'forwards' }); } catch (_) {}
    a.addEventListener('finish', () => { a.cancel(); done(); });
    a.addEventListener('cancel', () => { d._closing = false; });
  }

  /* ---------- Entradas / saídas genéricas ---------- */
  function enter(el, opts = {}) {
    const y = opts.y == null ? 10 : opts.y, x = opts.x || 0;
    return play(el, 'enter', [
      { opacity: 0, transform: `translate(${x}px, ${y}px) scale(${opts.scale || 1})` },
      { opacity: 1, transform: 'none' }
    ], { duration: opts.duration || T.base, delay: opts.delay || 0, easing: opts.easing || E.out, fill: 'backwards' });
  }
  function leave(el, opts = {}) {
    const a = play(el, 'enter', [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: `translate(${opts.x || 0}px, ${opts.y == null ? -8 : opts.y}px) scale(${opts.scale || 0.98})` }
    ], { duration: opts.duration || T.fast, easing: E.in, fill: 'forwards' });
    return finished(a);
  }

  /** Troca de tela: entra do lado da navegação (mantém a noção de lugar). */
  function slideIn(el, dir) {
    return play(el, 'page', [
      { opacity: 0, transform: `translateX(${dir * 28}px)` },
      { opacity: 1, transform: 'none' }
    ], { duration: T.screen, easing: E.out });
  }

  /** Cascata: filhos entram um após o outro (máx. 12 com atraso). */
  function stagger(container, opts = {}) {
    if (!container || reduced()) return;
    const kids = Array.from(container.children);
    kids.forEach((c, i) => enter(c, { delay: Math.min(i, 12) * T.stagger, y: opts.y == null ? 12 : opts.y, duration: T.base }));
  }

  /** Exagero: cresce além do tamanho final e volta. */
  function pop(el, s = 1.18) {
    return play(el, 'pop', [
      { transform: 'scale(1)' },
      { transform: `scale(${s})`, offset: 0.35 },
      { transform: 'scale(.97)', offset: 0.7 },
      { transform: 'scale(1)' }
    ], { duration: T.spring, easing: E.out });
  }

  /** Feedback de erro: chacoalha na horizontal. */
  function shake(el) {
    return play(el, 'shake', [
      { transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' },
      { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'translateX(0)' }
    ], { duration: 360, easing: E.out });
  }

  /** Antecipação: pequeno recuo antes do movimento principal. */
  function anticipate(el, kind) {
    if (!el) return null;
    if (kind === 'spin') {
      return play(el, 'ant', [
        { transform: 'rotate(0deg)' },
        { transform: 'rotate(-40deg)', offset: 0.25, easing: E.out },
        { transform: 'rotate(360deg)' }
      ], { duration: 620, easing: E.inOut });
    }
    if (kind === 'theme') {
      return play(el, 'ant', [
        { transform: 'rotate(0) scale(1)' },
        { transform: 'rotate(-25deg) scale(.85)', offset: 0.3 },
        { transform: 'rotate(200deg) scale(1.1)', offset: 0.8 },
        { transform: 'rotate(180deg) scale(1)' }
      ], { duration: T.spring + 80, easing: E.out });
    }
    // 'send' — recua e dispara para frente
    return play(el, 'ant', [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-4px)', offset: 0.3 },
      { transform: 'translateX(8px)', offset: 0.7, opacity: 0.4 },
      { transform: 'translateX(0)', opacity: 1 }
    ], { duration: T.spring, easing: E.inOut });
  }

  /** Destaque do diferente: brilho único para chamar atenção. */
  function attention(el) {
    return play(el, 'att', [
      { boxShadow: '0 0 0 0 rgba(11,138,95,.55)' },
      { boxShadow: '0 0 0 10px rgba(11,138,95,0)' }
    ], { duration: 900, easing: E.out, iterations: 2 });
  }

  /** Números contam até o valor (ação secundária ao carregar KPIs). */
  function countUp(el, to, suffix = '') {
    if (!el) return;
    if (el._cu) cancelAnimationFrame(el._cu);
    const end = Number(to) || 0;
    if (reduced() || end <= 0 || typeof requestAnimationFrame !== 'function') { el.textContent = end + suffix; return; }
    const dur = 650, t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(end * e) + suffix;
      if (k < 1) el._cu = requestAnimationFrame(step); else el._cu = null;
    };
    el._cu = requestAnimationFrame(step);
  }

  /* ---------- Ondulação a partir do ponto tocado (ação secundária) ---------- */
  const RIPPLE_SEL = '.btn, .icon-btn, .kpi-btn, .nav-item, .chip, .conv-op';
  document.addEventListener('pointerdown', e => {
    if (reduced() || e.button > 0) return;
    const host = e.target.closest && e.target.closest(RIPPLE_SEL);
    if (!host || host.disabled || typeof host.animate !== 'function') return;
    const r = host.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.width = dot.style.height = size + 'px';
    dot.style.left = (e.clientX - r.left - size / 2) + 'px';
    dot.style.top = (e.clientY - r.top - size / 2) + 'px';
    host.appendChild(dot);
    const a = dot.animate([{ transform: 'scale(0)', opacity: 0.28 }, { transform: 'scale(1)', opacity: 0 }], { duration: 560, easing: E.out });
    a.onfinish = a.oncancel = () => dot.remove();
  }, { passive: true });
  // iOS só aplica :active com um listener de toque
  document.addEventListener('touchstart', () => {}, { passive: true });

  /* ---------- Celebração no fim (pico e fim) ---------- */
  function celebrate(from, opts = {}) {
    try { if (navigator.vibrate) navigator.vibrate(opts.strong ? [12, 40, 18] : 12); } catch (_) {}
    if (reduced() || typeof document.body.animate !== 'function') return;
    const p = pointOf(from) || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const layer = document.createElement('div');
    layer.className = 'confetti';
    document.body.appendChild(layer);
    const colors = ['#ffc02e', '#0b8a5f', '#3b46c4', '#ff8fa1', '#5fdcae'];
    const n = opts.strong ? 28 : 16;
    let left = n;
    for (let i = 0; i < n; i++) {
      const bit = document.createElement('i');
      bit.style.background = colors[i % colors.length];
      bit.style.left = p.x + 'px';
      bit.style.top = p.y + 'px';
      if (i % 3 === 0) bit.style.borderRadius = '50%';
      layer.appendChild(bit);
      // Parábola: velocidade inicial para cima + gravidade → trajetória em curva
      const ang = (-90 + (Math.random() * 130 - 65)) * Math.PI / 180;
      const v = 260 + Math.random() * 260;
      const vx = Math.cos(ang) * v, vy = Math.sin(ang) * v, g = 900, spin = (Math.random() * 2 - 1) * 540;
      const dur = 0.85, frames = [];
      for (let k = 0; k <= 8; k++) {
        const t = (k / 8) * dur;
        frames.push({
          transform: `translate(${(vx * t).toFixed(1)}px, ${(vy * t + 0.5 * g * t * t).toFixed(1)}px) rotate(${(spin * t).toFixed(0)}deg)`,
          opacity: k < 6 ? 1 : 1 - (k - 5) / 3, offset: k / 8
        });
      }
      const a = bit.animate(frames, { duration: dur * 1000, easing: 'linear' });
      a.onfinish = a.oncancel = () => { if (--left === 0) layer.remove(); };
    }
  }

  /* ---------- Indicador elástico em seletores (.seg) e abas (.tabs) ---------- */
  function placeIndicator(box) {
    const ind = box._ind;
    const act = box.querySelector('.seg-btn.active, .tab.active');
    if (!ind) return;
    if (!act || !box.offsetWidth || !act.offsetWidth) { ind.style.opacity = '0'; return; }
    const isTab = box.classList.contains('tabs');
    const top = isTab ? act.offsetTop + act.offsetHeight - 3 : act.offsetTop;
    if (!box._indReady) ind.style.transition = 'none';
    ind.style.opacity = '1';
    ind.style.width = act.offsetWidth + 'px';
    if (!isTab) ind.style.height = act.offsetHeight + 'px';
    ind.style.transform = `translate(${act.offsetLeft}px, ${top}px)`;
    if (!box._indReady) { void ind.offsetWidth; ind.style.transition = ''; box._indReady = true; }
  }
  function initIndicators(scope = document) {
    scope.querySelectorAll('.seg, .tabs').forEach(box => {
      if (box._ind) return;
      const ind = document.createElement('span');
      ind.className = 'seg-ind';
      ind.setAttribute('aria-hidden', 'true');
      box.prepend(ind);
      box._ind = ind;
      box.classList.add('has-ind');
      let raf = 0;
      const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => placeIndicator(box)); };
      if (typeof MutationObserver === 'function') {
        new MutationObserver(schedule).observe(box, { attributes: true, attributeFilter: ['class'], subtree: true });
      }
      if (typeof ResizeObserver === 'function') new ResizeObserver(() => { box._indReady = false; schedule(); }).observe(box);
      schedule();
    });
  }

  /* ---------- Troca de tema: círculo saindo do botão tocado ---------- */
  function themeSwitch(apply, from) {
    const p = pointOf(from);
    if (reduced() || typeof document.startViewTransition !== 'function' || !p) {
      root.classList.add('theme-fade');
      apply();
      setTimeout(() => root.classList.remove('theme-fade'), T.base + 60);
      return;
    }
    const R = Math.hypot(Math.max(p.x, window.innerWidth - p.x), Math.max(p.y, window.innerHeight - p.y));
    const vt = document.startViewTransition(apply);
    vt.ready.then(() => {
      root.animate({ clipPath: [`circle(0px at ${p.x}px ${p.y}px)`, `circle(${R}px at ${p.x}px ${p.y}px)`] },
        { duration: 480, easing: E.inOut, pseudoElement: '::view-transition-new(root)' });
    }).catch(() => {});
  }

  /* ---------- Janelas: Esc e fechamento sempre animados ---------- */
  function wireDialogs() {
    document.querySelectorAll('dialog').forEach(d => {
      if (d._wired) return;
      d._wired = true;
      d.addEventListener('cancel', e => { e.preventDefault(); closeDialog(d, ''); });
      d.addEventListener('close', setDepth);
    });
  }

  window.IJMotion = {
    T, E, reduced, play, enter, leave, slideIn, stagger, pop, shake, anticipate, attention, countUp,
    celebrate, openDialog, closeDialog, initIndicators, themeSwitch, wireDialogs, curveFrames
  };
})();
