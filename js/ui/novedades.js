/*
 * Novedades: qué cambió en cada versión de TopoPuntos (los datos están en js/datos/novedades.js).
 *
 * - El pie de la página dice la versión ("TopoPuntos 1.0.0 · hecha por Zavala Topografía · Novedades");
 *   "Novedades" abre la lista de todas las versiones, la más nueva primero.
 * - Después de una actualización, la lista sale sola UNA vez, con lo que cambió desde la versión que tenía.
 *   La última versión vista queda en 'bajada-version-vista' (preferencia global de la app: no va en los trabajos).
 *   Quien abre la app por primera vez no la ve (para esa persona todo es nuevo); quien ya la usaba antes de que
 *   existiera esta clave (tenía otras claves 'bajada…' al abrir, Sesion.primeraVez) sí la ve.
 * - Si llega desde la dirección vieja (…/bajada-de-puntos/ manda aquí con ?mudanza=1), la ventana dice primero que la
 *   app cambió de dirección y cómo instalarla otra vez.
 * Expone window.Novedades = { abrir(desde, mudanza) }.
 */
(function () {
  'use strict';
  var N = window.DATOS && window.DATOS.novedades;
  if (!N) return;
  var CLAVE = 'bajada-version-vista';
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fecha(f) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f || '');
    return m ? (+m[3]) + ' de ' + MESES[+m[2] - 1] + ' de ' + m[1] : '';
  }

  var css = document.createElement('style');
  css.textContent =
    '.nov-fondo{position:fixed;inset:0;background:var(--velo);display:flex;align-items:center;justify-content:center;z-index:1000;padding:16px}' +
    '.nov-fondo .panel{max-width:620px;width:100%;margin:0;max-height:calc(100dvh - 32px);overflow:auto;padding:18px 20px}' +
    '.nov-fondo h2{margin-top:0}' +
    '.nov-fondo .nov-intro{margin:0 0 14px}' +
    '.nov-version{border-top:1px solid var(--line);padding-top:10px;margin-top:12px}' +
    '.nov-version:first-of-type{border-top:0;margin-top:0;padding-top:0}' +
    '.nov-version h3{margin:0 0 2px;font-size:1rem}' +
    '.nov-version .nov-num{font-family:var(--mono);color:var(--accent-text)}' +
    '.nov-version .hint{margin:0 0 6px}' +
    '.nov-version ul{margin:0;padding-left:20px}' +
    '.nov-version li{margin:4px 0;overflow-wrap:anywhere}' +
    '.credito .nov-ver{white-space:nowrap}';
  document.head.appendChild(css);

  /** Abre la lista. Con `desde` (una versión), solo lo que cambió después de ella. */
  function abrir(desde, mudanza) {
    if (document.querySelector('.nov-fondo')) return;
    var lista = desde ? N.desde(desde) : N.lista;
    if (!lista.length) lista = N.lista;
    var fondo = document.createElement('div');
    fondo.className = 'nov-fondo';
    // cuántos trabajos guardados se trajeron de la dirección vieja (js/ui/mudanza.js)
    var traidos = null;
    try { traidos = JSON.parse(sessionStorage.getItem('topopuntos-mudanza-resultado') || 'null'); sessionStorage.removeItem('topopuntos-mudanza-resultado'); } catch (e) { traidos = null; }
    var trabajos = !traidos ? 'Tus trabajos siguen aquí. '
      : traidos.trabajos === 1 ? 'Se trajo tu trabajo guardado. '
      : traidos.trabajos > 1 ? 'Se trajeron tus ' + traidos.trabajos + ' trabajos guardados. '
      : traidos.modo === 'todo' ? 'Se trajo lo que tenías en la app. ' : 'Tus trabajos siguen aquí. ';
    var intro = mudanza
      ? '<p class="nov-intro"><b>TopoPuntos cambió de dirección: ahora está en esta página.</b> ' + trabajos +
        'Si la tenías instalada en el teléfono o la computadora, instálala otra vez desde esta página ' +
        '(«Instalar» o «Agregar a pantalla de inicio») y quita la vieja.</p>'
      : desde
      ? '<p class="hint nov-intro">TopoPuntos se actualizó a la versión <span translate="no">' + esc(N.VERSION) + '</span>. Esto es lo que cambió:</p>'
      : '<p class="hint nov-intro">Lo que cambió en cada versión, la más nueva primero.</p>';
    fondo.innerHTML = '<div class="panel" role="dialog" aria-modal="true" aria-labelledby="novTit">' +
      '<h2 id="novTit">Novedades de TopoPuntos</h2>' + intro +
      lista.map(function (v) {
        return '<section class="nov-version"><h3><span class="nov-num" translate="no">' + esc(v.version) + '</span> · ' + esc(v.titulo) + '</h3>' +
          '<p class="hint">' + esc(fecha(v.fecha)) + '</p>' +
          '<ul>' + v.cambios.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></section>';
      }).join('') +
      '<div class="actions" style="justify-content:flex-end;margin-top:14px"><button type="button" class="primary" data-cerrar>Entendido</button></div></div>';
    function cerrar() { document.removeEventListener('keydown', tecla); fondo.remove(); }
    function tecla(e) { if (e.key === 'Escape') cerrar(); }
    fondo.addEventListener('click', function (e) { if (e.target === fondo || e.target.closest('[data-cerrar]')) cerrar(); });
    document.addEventListener('keydown', tecla);
    document.body.appendChild(fondo);
    // el foco en "Entendido" sin bajar la lista: en el teléfono se empieza a leer desde arriba
    var b = fondo.querySelector('[data-cerrar]'); if (b) b.focus({ preventScroll: true });
  }

  /* ---------- pie de la página: versión y enlace ---------- */
  var pie = document.querySelector('footer.credito');
  if (pie && !pie.querySelector('[data-novedades]')) {
    var nombre = pie.firstChild;   // el texto "TopoPuntos · hecha por "
    if (nombre && nombre.nodeType === 3 && /^TopoPuntos/.test(nombre.nodeValue)) {
      nombre.nodeValue = nombre.nodeValue.replace(/^TopoPuntos/, 'TopoPuntos ' + N.VERSION);
    }
    pie.appendChild(document.createTextNode(' · '));
    var a = document.createElement('a');
    a.href = '#'; a.setAttribute('data-novedades', ''); a.setAttribute('role', 'button');
    a.textContent = 'Novedades';
    a.title = 'Qué cambió en cada versión';
    a.addEventListener('click', function (e) { e.preventDefault(); abrir(); });
    pie.appendChild(a);
  }

  /* ---------- una vez, después de actualizar ---------- */
  // Si ya la usaba se sabe en sesion.js, que corre antes que todo (las pestañas escriben sus claves al cargar).
  var yaLaUsaba = !!(window.Sesion && window.Sesion.primeraVez === false);
  var vista = null, hayAlmacen = true;
  try { vista = localStorage.getItem(CLAVE); localStorage.setItem(CLAVE, N.VERSION); } catch (e) { hayAlmacen = false; }
  // sin almacenamiento no se muestra sola (saldría cada vez que se abre)
  var mostrar = hayAlmacen && (vista ? N.comparar(N.VERSION, vista) > 0 : yaLaUsaba);
  // Llegó desde la dirección vieja (…/bajada-de-puntos/ manda aquí con ?mudanza=1): se le dice que la app cambió de
  // dirección, cada vez que llegue así (si sigue abriendo la app instalada vieja, es para que la instale otra vez).
  var mudanza = /[?&]mudanza=1(&|$)/.test(location.search || '');
  if (mudanza && history.replaceState) {
    try { history.replaceState(history.state, '', location.pathname + location.hash); } catch (e) { /* nada */ }
  }
  // desde la que tenía; si venía de antes de 1.0.0 (sin clave), todo lo de 1.0.0
  // (si ya había visto esta versión y solo llega por la mudanza, va la lista completa)
  if (mostrar || mudanza) setTimeout(function () { abrir(mostrar ? vista || '0.0.0' : null, mudanza); }, 400);

  window.Novedades = { abrir: abrir };
})();
