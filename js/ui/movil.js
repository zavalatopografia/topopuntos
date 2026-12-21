/*
 * La app en el teléfono (pantallas de 600 px o menos): una barra abajo con las partes de la app, como las apps de
 * campo y las de Android (Material 3: barra de navegación con ícono y nombre). Se ve una parte a la vez:
 *   En vivo (solo si la app de Android lo muestra) · Puntos (abrir archivo, trabajos y libreta) · Croquis (a pantalla
 *   completa, con dos dedos para acercar) · Cálculos · Exportar.
 * El botón "atrás" de Android (y el del navegador) regresa: del cálculo abierto a la lista de Cálculos y de cualquier
 * parte a Puntos; desde Puntos sale de la app. Cada parte queda en la dirección (#croquis, #calculos…) para que al
 * recargar siga en la misma.
 * En la PC (más de 600 px) no cambia nada: todo se ve junto, como siempre.
 * Solo interfaz; no toca la libreta. Usa de index.html: window.Bajada.puntos() y Bajada.redibujar().
 */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var mq = window.matchMedia('(max-width:600px)');
  var raiz = document.documentElement;

  var ICONOS = {
    vivo: '<path d="M12 13v8M9 21h6"/><circle cx="12" cy="11" r="2"/><path d="M7.8 6.8a6 6 0 0 0 0 8.4M16.2 6.8a6 6 0 0 1 0 8.4M5 4a10 10 0 0 0 0 14M19 4a10 10 0 0 1 0 14"/>',
    puntos: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    croquis: '<path d="M5 8 13 4l7 7-4.5 9L5 17Z"/><circle cx="5" cy="8" r="1.3"/><circle cx="13" cy="4" r="1.3"/><circle cx="20" cy="11" r="1.3"/><circle cx="15.5" cy="20" r="1.3"/><circle cx="5" cy="17" r="1.3"/>',
    calculos: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8v3H8z"/><path d="M8.5 14h.01M12 14h.01M15.5 14h.01M8.5 17.5h.01M12 17.5h.01M15.5 17.5h.01" stroke-width="2.4"/>',
    exportar: '<path d="M12 15V3M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'
  };
  var PARTES = [
    { id: 'vivo', nombre: 'En vivo' },
    { id: 'puntos', nombre: 'Puntos' },
    { id: 'croquis', nombre: 'Croquis' },
    { id: 'calculos', nombre: 'Cálculos' },
    { id: 'exportar', nombre: 'Exportar' }
  ];
  var INICIO = 'puntos';

  var CSS =
    '.mov-nav,.mov-punto{display:none}' +
    '@media (max-width:600px){' +
      'body{padding-bottom:calc(var(--mov-nav,68px) + 20px)}' +
      'html.teclado body{padding-bottom:40px}' +
      // barra de abajo: ícono con su pastilla y el nombre debajo (las letras no cambian de color)
      '.mov-nav{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);position:fixed;left:0;right:0;bottom:0;z-index:30;' +
        'background:var(--surface);border-top:1px solid var(--line);' +
        'padding:6px max(6px,env(safe-area-inset-right,0px)) calc(6px + env(safe-area-inset-bottom,0px)) max(6px,env(safe-area-inset-left,0px))}' +
      'html.teclado .mov-nav{display:none}' +
      '.mov-nav button{all:unset;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;' +
        'min-height:56px;min-width:0;cursor:pointer;color:var(--ink);font:500 .74rem var(--body);text-align:center;-webkit-tap-highlight-color:transparent}' +
      '.mov-nav .mov-ico{display:grid;place-items:center;width:56px;max-width:100%;height:30px;border-radius:15px;color:var(--muted);transition:background .15s}' +
      '.mov-nav svg{width:22px;height:22px}' +
      '.mov-nav button[aria-current=page] .mov-ico{background:var(--hot-soft);color:var(--hot)}' +
      '.mov-nav button[aria-current=page] b{font-weight:600}' +
      '.mov-nav b{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}' +
      '.mov-nav button:focus-visible .mov-ico{outline:2px solid var(--mark);outline-offset:1px}' +
      '.toast{bottom:calc(var(--mov-nav,68px) + 12px)}' +
      'html.teclado .toast{bottom:calc(12px + env(safe-area-inset-bottom,0px))}' +
      // una parte a la vez
      'html[data-vista] .wrap{gap:12px}' +
      'html[data-vista=puntos] :is(#live,.panel.sketch,#calc,.panel.export){display:none!important}' +
      'html[data-vista=croquis] .wrap>:not(.main),html[data-vista=croquis] .panel.list{display:none!important}' +
      'html[data-vista=calculos] .wrap>:not(#calc){display:none!important}' +
      'html[data-vista=exportar] .wrap>:not(.panel.export){display:none!important}' +
      'html[data-vista=vivo] .wrap>:not(#live):not(.main),html[data-vista=vivo] .panel.list{display:none!important}' +
      'html[data-vista=puntos] .tablebox{max-height:none;overflow:visible}' +
      // croquis a pantalla completa: lo que queda entre arriba y la barra
      'html[data-vista=croquis] .panel.sketch{display:flex;flex-direction:column;' +
        'height:calc(100dvh - var(--mov-nav,68px) - 40px - env(safe-area-inset-top,0px));min-height:320px}' +
      'html[data-vista=croquis] svg#plot{flex:1 1 auto;min-height:0;height:100%;touch-action:none;border-radius:0}' +
      'html[data-vista=croquis] .panel.sketch>:last-child{border-radius:0 0 10px 10px}' +
      'html[data-vista=croquis] .lineas-ajustes[open]{max-height:45%;overflow:auto}' +
      // "Ajustar vista" flota sobre el dibujo (como en los mapas): si apareciera en el encabezado, el croquis brincaría
      'html[data-vista=croquis] .panel.sketch{position:relative}' +
      'html[data-vista=croquis] #ajustarVista{position:absolute;left:10px;top:var(--mov-cab,60px);z-index:2;min-height:38px;padding:6px 12px;' +
        'background:var(--surface);box-shadow:0 2px 8px rgba(0,0,0,.35)}' +
      // el punto que se tocó en el croquis
      'html[data-vista=croquis] .mov-punto:not([hidden]),html[data-vista=vivo] .mov-punto:not([hidden]){display:grid}' +
      '.mov-punto{grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:2px 10px;padding:6px 8px 8px 12px;' +
        'border-top:1px solid var(--line);background:var(--sunk);font:500 .85rem var(--mono);font-variant-numeric:tabular-nums}' +
      '.mov-punto b{font:700 1.15rem var(--display)}' +
      '.mov-punto .mov-desc{font-family:var(--body);color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.mov-punto .mov-coord{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:0 14px}' +
      '.mov-punto .mov-coord i{font-style:normal;color:var(--muted);margin-right:4px}' +
      '.mov-punto button{min-height:36px;padding:4px 10px;font-size:.82rem}' +
      // Puntos: el encabezado más chico y los botones de arriba ordenados (Trabajos a lo ancho, con su nombre)
      'html[data-vista] header.top .sub{display:none}' +
      'html[data-vista] h1{font-size:1.9rem}' +
      '.panel.import .actions>#pasteBtn{order:1}.panel.import .actions>#tutorialBtn{order:2}' +
      '.panel.import .actions>#trabajosBtn{order:3;grid-column:1/-1;justify-content:space-between;min-width:0}' +
      '.panel.import .actions>#terminarEjemploBtn{order:4}' +
      '#trabajosBtn small{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '}';

  var estilo = document.createElement('style');
  estilo.textContent = CSS;
  document.head.appendChild(estilo);

  /* ---------- barra de abajo ---------- */
  var nav = document.createElement('nav');
  nav.className = 'mov-nav';
  nav.setAttribute('aria-label', 'Partes de la app');
  nav.innerHTML = PARTES.map(function (p) {
    return '<button type="button" data-vista="' + p.id + '"' + (p.id === 'vivo' ? ' hidden' : '') + '>' +
      '<span class="mov-ico"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + ICONOS[p.id] + '</svg></span><b>' + p.nombre + '</b></button>';
  }).join('');
  document.body.appendChild(nav);

  function hayVivo() { var l = $('#live'); return !!(l && !l.hidden); }
  function pintarBarra() {
    var b = nav.querySelector('[data-vista=vivo]');
    b.hidden = !hayVivo();
    b.style.display = b.hidden ? 'none' : '';
    raiz.style.setProperty('--mov-nav', (nav.offsetHeight || 68) + 'px');
  }

  /* ---------- cambiar de parte ---------- */
  var actual = null, scrolls = {};
  function valida(v) {
    if (v === 'vivo' && !hayVivo()) return INICIO;
    return PARTES.some(function (p) { return p.id === v; }) ? v : INICIO;
  }
  function poner(v) {
    v = valida(v);
    if (actual) scrolls[actual] = window.scrollY;
    var cambia = v !== actual;
    actual = v;
    raiz.setAttribute('data-vista', v);
    nav.querySelectorAll('button').forEach(function (b) {
      if (b.getAttribute('data-vista') === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    var svg = $('#plot');
    if (svg) svg.classList.toggle('lleno', v === 'croquis');
    medirCabeza();
    if (window.Bajada && window.Bajada.redibujar) window.Bajada.redibujar();   // el croquis cambia de tamaño
    if (cambia) window.scrollTo(0, scrolls[v] || 0);
    pintarPunto();
  }
  function estadoActual() { return history.state || {}; }
  /** Va a una parte. Desde Puntos queda en la historia (atrás regresa a Puntos); entre las demás se reemplaza. */
  function ir(v) {
    v = valida(v);
    if (!mq.matches) return;
    if (v === actual) { window.scrollTo(0, 0); return; }
    var st = { vista: v };
    try {
      if (v !== INICIO && actual === INICIO) history.pushState(st, '', '#' + v);
      else history.replaceState(st, '', '#' + v);
    } catch (e) { /* algunos visores no dejan cambiar la dirección: se cambia de parte igual */ }
    poner(v);
  }
  nav.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-vista]');
    if (!b) return;
    var v = valida(b.getAttribute('data-vista'));
    if (v === actual || !window.Movimiento) { ir(v); return; }
    // la parte nueva entra del lado donde está su botón (js/ui/movimiento.js)
    var orden = PARTES.map(function (p) { return p.id; });
    window.Movimiento.transicion(function () { ir(v); }, orden.indexOf(v) > orden.indexOf(actual) ? 'adelante' : 'atras');
  });

  /** La parte de la app donde está un elemento (para el tutorial y para ir a algo que está en otra parte). */
  function parteDe(el) {
    if (!el || !el.closest) return null;
    if (el.closest('#live')) return 'vivo';
    if (el.closest('.panel.sketch') || el.matches('.main')) return 'croquis';
    if (el.closest('#calc')) return 'calculos';
    if (el.closest('.panel.export')) return 'exportar';
    if (el.closest('.wrap')) return 'puntos';
    return null;
  }
  function mostrar(el) {
    if (!mq.matches) return;
    var v = parteDe(el);
    if (v && v !== actual) ir(v);
  }

  /* ---------- atrás (Android y navegador) ---------- */
  window.addEventListener('popstate', function () {
    if (!mq.matches) return;
    var st = estadoActual();
    var v = valida(st.vista || (location.hash || '').slice(1));
    // de un cálculo abierto a la lista
    var calc = $('#calc');
    if (v === 'calculos' && !st.abierto && calc && calc.classList.contains('abierto')) {
      var volver = calc.querySelector('.calc-volver');
      if (volver) volver.click();
    }
    poner(v);
  });
  // al abrir un cálculo en el teléfono, queda en la historia para que "atrás" regrese a la lista
  var calcObs = new MutationObserver(function () {
    if (!mq.matches || actual !== 'calculos') return;
    var abierto = $('#calc').classList.contains('abierto'), st = estadoActual();
    try {
      if (abierto && !st.abierto) history.pushState({ vista: 'calculos', abierto: true }, '', '#calculos');
      else if (!abierto && st.abierto) history.back();
    } catch (e) { /* sin historia: el botón de la flecha sigue sirviendo */ }
  });
  if ($('#calc')) calcObs.observe($('#calc'), { attributes: true, attributeFilter: ['class'] });

  // dónde empieza el dibujo (debajo del encabezado del croquis), para el botón flotante
  function medirCabeza() {
    var cab = $('.panel.sketch .sec-head');
    if (cab && cab.offsetHeight) raiz.style.setProperty('--mov-cab', (cab.offsetHeight + 10) + 'px');
  }
  // si el croquis cambia de tamaño (se abre "Líneas por código", gira el teléfono…), se vuelve a dibujar a su medida
  if (window.ResizeObserver && $('#plot')) {
    var pendiente = false;
    var obsCroquis = new ResizeObserver(function () {
      medirCabeza();
      if (actual !== 'croquis' || pendiente) return;
      pendiente = true;
      setTimeout(function () { pendiente = false; if (window.Bajada && window.Bajada.redibujar) window.Bajada.redibujar(); }, 60);
    });
    obsCroquis.observe($('#plot'));
    if ($('.panel.sketch .sec-head')) obsCroquis.observe($('.panel.sketch .sec-head'));
  }

  /* ---------- el punto que se tocó en el croquis ---------- */
  var caja = document.createElement('div');
  caja.className = 'mov-punto';
  caja.hidden = true;
  caja.setAttribute('translate', 'no');
  var sketch = $('.panel.sketch');
  if (sketch) {
    var plot = $('#plot');
    plot.insertAdjacentElement('afterend', caja);
  }
  function txt(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  function f3(v) { return v == null || isNaN(v) ? '—' : Number(v).toFixed(3); }
  function pintarPunto() {
    var tr = document.querySelector('#tbody tr.sel[data-i]');
    var pts = window.Bajada && window.Bajada.puntos ? window.Bajada.puntos() : [];
    var p = tr ? pts[+tr.getAttribute('data-i')] : null;
    if (!p) { caja.hidden = true; return; }
    caja.hidden = false;
    caja.innerHTML = '<b>' + txt(p.p) + '</b><span class="mov-desc">' + txt(p.d || '') + '</span>' +
      '<button type="button" data-mov="libreta">Ver en la libreta</button>' +
      '<span class="mov-coord"><span><i>N</i>' + f3(p.n) + '</span><span><i>E</i>' + f3(p.e) + '</span><span><i>Z</i>' + f3(p.z) + '</span></span>';
  }
  caja.addEventListener('click', function (e) {
    if (!e.target.closest('[data-mov=libreta]')) return;
    var tr = document.querySelector('#tbody tr.sel[data-i]');
    ir('puntos');
    if (tr) tr.scrollIntoView({ block: 'center' });
  });
  // después de que index.html marca el punto
  if ($('#plot')) $('#plot').addEventListener('click', function () { setTimeout(pintarPunto, 0); });
  document.addEventListener('bajada:puntos', function () { setTimeout(pintarPunto, 0); });

  /* ---------- con el teclado abierto se esconde la barra (si no, tapa lo que se escribe) ---------- */
  function escribe(el) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA' || el.isContentEditable) return true;
    if (el.tagName !== 'INPUT') return false;
    return !/^(checkbox|radio|file|button|submit|reset|range|color)$/i.test(el.type || '');
  }
  document.addEventListener('focusin', function (e) { raiz.classList.toggle('teclado', mq.matches && escribe(e.target)); });
  document.addEventListener('focusout', function () {
    setTimeout(function () { raiz.classList.toggle('teclado', mq.matches && escribe(document.activeElement)); }, 50);
  });

  /* ---------- PC ↔ teléfono ---------- */
  function acomodar() {
    if (mq.matches) {
      pintarBarra();
      if (!actual) {
        var v = valida((location.hash || '').slice(1));
        try { history.replaceState({ vista: v }, '', '#' + v); } catch (e) { /* sin historia */ }
        poner(v);
      }
    } else if (actual) {
      raiz.removeAttribute('data-vista');
      raiz.classList.remove('teclado');
      var svg = $('#plot'); if (svg) svg.classList.remove('lleno');
      actual = null;
      if (window.Bajada && window.Bajada.redibujar) window.Bajada.redibujar();
    }
  }
  if (mq.addEventListener) mq.addEventListener('change', acomodar); else if (mq.addListener) mq.addListener(acomodar);
  // En vivo aparece cuando la app de Android lo enciende
  var vivo = $('#live');
  if (vivo) new MutationObserver(function () { pintarBarra(); if (actual === 'vivo' && !hayVivo()) ir(INICIO); })
    .observe(vivo, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', function () { if (mq.matches) pintarBarra(); });
  acomodar();

  window.Movil = { ir: ir, mostrar: mostrar, parteDe: parteDe, activo: function () { return mq.matches; } };
})();
