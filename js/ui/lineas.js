/*
 * Líneas por código en el croquis y en el DXF (solo interfaz; la lógica está en js/cogo/codigos.js).
 * Agrega al croquis la casilla "Líneas por código" y un panel con los códigos de control (B, E, C como
 * en Civil 3D, se pueden cambiar) y la lista de códigos encontrados para elegir cuáles se unen.
 * Lo que se ve en el croquis es lo que sale en el DXF.
 * Expone window.Lineas = { svg(pts, X, Y), dxf(pts), lineas(pts) } que usan index.html y exportar-mas.js.
 */
(function () {
  'use strict';
  var K = window.COGO.codigos;
  var CLAVE = 'bajada-lineas';
  var $ = function (s) { return document.querySelector(s); };
  var conf = { activo: false, inicio: 'B', fin: 'E', cierre: 'C', sinUnir: [] };
  try { Object.assign(conf, JSON.parse(localStorage.getItem(CLAVE) || '{}')); } catch (e) { /* nada */ }
  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(conf)); } catch (e) { /* sin espacio */ } }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function puntos() { return (window.Bajada && window.Bajada.puntos()) || []; }
  // los vértices que vienen de un dibujo (DXF) ya traen sus propias líneas: no se unen por código
  function calcular(pts) { return K.lineasPorCodigo(pts.map(function (p) { return p.dib ? { p: p.p, n: p.n, e: p.e, z: p.z, d: '' } : p; }), conf); }

  /* ---------- lo que usa index.html ---------- */
  window.Lineas = {
    svg: function (pts, X, Y) {
      if (!conf.activo || !pts.length) return '';
      return calcular(pts).lineas.map(function (l) {
        var xy = l.indices.map(function (i) { return X(pts[i].e).toFixed(1) + ',' + Y(pts[i].n).toFixed(1); }).join(' ');
        return l.cerrada ? '<polygon class="linea-cod" points="' + xy + '"/>' : '<polyline class="linea-cod" points="' + xy + '"/>';
      }).join('');
    },
    dxf: function (pts) { return conf.activo && pts.length ? K.dxfPolilineas(calcular(pts).lineas, pts) : []; },
    // las mismas líneas para otros formatos (KML): {codigo, indices, cerrada}[]
    lineas: function (pts) { return conf.activo && pts.length ? calcular(pts).lineas : []; },
    // las líneas por código aunque no se estén viendo en el croquis (para líneas de quiebre)
    todas: function (pts) { return pts.length ? calcular(pts).lineas : []; }
  };

  /* ---------- casilla y panel de ajustes en el croquis ---------- */
  var cabeza = $('.panel.sketch .sec-head'), svg = $('#plot');
  var casilla = document.createElement('label');
  casilla.className = 'inline';
  casilla.innerHTML = '<input type="checkbox" id="lineasChk"> Líneas por código';
  cabeza.appendChild(casilla);
  var panel = document.createElement('details');
  panel.className = 'lineas-ajustes';
  panel.innerHTML =
    '<summary>Códigos de línea</summary>' +
    '<p class="hint">Los puntos con el mismo código (la primera palabra de la descripción) se unen en el orden en que se midieron. ' +
      'Como en Civil 3D, después del código y un espacio: <b>B</b> empieza una línea nueva, <b>E</b> la termina y <b>C</b> la cierra. ' +
      'Ejemplo: BAR1, BAR1, BAR1 E. Si tu equipo usa otras letras, cámbialas aquí.</p>' +
    '<div class="setup">' +
      '<label>Empezar<input id="lnIni" autocomplete="off"></label>' +
      '<label>Terminar<input id="lnFin" autocomplete="off"></label>' +
      '<label>Cerrar<input id="lnCie" autocomplete="off"></label>' +
    '</div>' +
    '<div id="lnCodigos"></div>';
  svg.insertAdjacentElement('afterend', panel);

  function pintarCodigos() {
    var caja = $('#lnCodigos');
    var r = calcular(puntos()), lineasPor = Object.create(null);
    r.lineas.forEach(function (l) { lineasPor[l.codigo] = (lineasPor[l.codigo] || 0) + 1; });
    if (!r.codigos.length) { caja.innerHTML = '<p class="hint">Todavía no hay puntos con descripción.</p>'; return; }
    caja.innerHTML = '<p class="hint" style="margin-top:10px">Desmarca los códigos que no deben unirse (por ejemplo, terreno natural):</p>' +
      '<div class="lineas-lista">' + r.codigos.map(function (c) {
        var unir = conf.sinUnir.indexOf(c.codigo) < 0;
        return '<label><input type="checkbox" data-codigo="' + esc(c.codigo) + '"' + (unir ? ' checked' : '') + '> ' + esc(c.codigo) +
          ' <small>' + c.puntos + (c.puntos === 1 ? ' punto' : ' puntos') + (unir && lineasPor[c.codigo] ? ' · ' + lineasPor[c.codigo] + (lineasPor[c.codigo] === 1 ? ' línea' : ' líneas') : '') + '</small></label>';
      }).join('') + '</div>';
  }

  function aplicar() {
    $('#lineasChk').checked = conf.activo;
    panel.hidden = !conf.activo;
    $('#lnIni').value = conf.inicio; $('#lnFin').value = conf.fin; $('#lnCie').value = conf.cierre;
    pintarCodigos();
    if (window.Bajada && window.Bajada.redibujar) window.Bajada.redibujar();
  }

  $('#lineasChk').addEventListener('change', function (e) { conf.activo = e.target.checked; guardar(); aplicar(); });
  [['lnIni', 'inicio'], ['lnFin', 'fin'], ['lnCie', 'cierre']].forEach(function (par) {
    $('#' + par[0]).addEventListener('input', function (e) {
      conf[par[1]] = e.target.value.trim().toUpperCase() || K.PREDETERMINADOS[par[1]];
      guardar(); pintarCodigos(); window.Bajada.redibujar();
    });
  });
  $('#lnCodigos').addEventListener('change', function (e) {
    var c = e.target.dataset && e.target.dataset.codigo;
    if (!c) return;
    conf.sinUnir = conf.sinUnir.filter(function (x) { return x !== c; });
    if (!e.target.checked) conf.sinUnir.push(c);
    guardar(); pintarCodigos(); window.Bajada.redibujar();
  });
  document.addEventListener('bajada:puntos', function () { if (conf.activo) pintarCodigos(); });

  aplicar();
})();
