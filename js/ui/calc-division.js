/* Menú Cálculos · pestaña División de predios (solo interfaz; fórmulas en js/cogo/division.js) */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, Dv = C.division;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-division';
  var CAMPOS = ['dvOrigen', 'dvLista', 'dvMetodo', 'dvLado', 'dvPivote', 'dvArea', 'dvUnidad'];

  function miles(v) { return v.toLocaleString('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); }

  /** Croquis: el predio, la parte separada (sombreada) y la línea de corte. */
  function croquis(vertices, parte1, corte) {
    var W = 260, H = 220, pad = 26, todos = vertices.concat(parte1.vertices);
    var minN = Infinity, maxN = -Infinity, minE = Infinity, maxE = -Infinity;
    todos.forEach(function (p) { minN = Math.min(minN, p.n); maxN = Math.max(maxN, p.n); minE = Math.min(minE, p.e); maxE = Math.max(maxE, p.e); });
    var s = Math.min((W - 2 * pad) / Math.max(maxE - minE, 1e-6), (H - 2 * pad) / Math.max(maxN - minN, 1e-6));
    var ox = (W - (maxE - minE) * s) / 2, oy = (H - (maxN - minN) * s) / 2;
    var X = function (e) { return (ox + (e - minE) * s).toFixed(1); }, Y = function (n) { return (oy + (maxN - n) * s).toFixed(1); };
    var pts = function (v) { return v.map(function (p) { return X(p.e) + ',' + Y(p.n); }).join(' '); };
    var out = '<polygon class="dv-todo" points="' + pts(vertices) + '"/>' +
      '<polygon class="pol-fig" points="' + pts(parte1.vertices) + '"/>';
    if (corte) out += '<line class="dv-corte" x1="' + X(corte.desde.e) + '" y1="' + Y(corte.desde.n) + '" x2="' + X(corte.hasta.e) + '" y2="' + Y(corte.hasta.n) + '"/>';
    vertices.forEach(function (p) {
      out += '<circle class="pol-vx" cx="' + X(p.e) + '" cy="' + Y(p.n) + '" r="3"/><text class="pol-lbl" x="' + (+X(p.e) + 5) + '" y="' + (+Y(p.n) - 5) + '">' + esc(p.nombre) + '</text>';
    });
    parte1.vertices.forEach(function (p) {
      if (p.nuevo) out += '<circle class="dv-nuevo" cx="' + X(p.e) + '" cy="' + Y(p.n) + '" r="3.5"/><text class="pol-lbl" x="' + (+X(p.e) + 5) + '" y="' + (+Y(p.n) + 12) + '">' + esc(p.etiqueta || '') + '</text>';
    });
    out += '<g transform="translate(' + (W - 16) + ',14)"><path class="pol-norte" d="M0 0 L6 16 L0 12 L-6 16 Z"/><text class="pol-lbl" x="0" y="28" text-anchor="middle">N</text></g>';
    return '<figure class="pol-croquis"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Croquis de la división">' + out + '</svg>' +
      '<figcaption>Sombreada: la superficie separada. En ámbar: la línea de corte.</figcaption></figure>';
  }

  U.registrar({
    id: 'division',
    titulo: 'División',
    html:
      U.nota('Separa una superficie del predio con una línea paralela a un lado, o con una línea que sale de un vértice (punto obligado). Da los puntos nuevos y las dos partes.') +
      '<div class="calc-pts">' +
        '<fieldset><legend>Predio</legend>' +
          '<div class="setup wide"><label>Vértices del predio<select id="dvOrigen">' +
            '<option value="libreta">Puntos de la libreta</option><option value="poligonal">La última poligonal calculada</option>' +
          '</select></label></div>' +
          '<div id="dvDeLibreta"><div class="setup wide"><label>Vértices en orden de recorrido<input id="dvLista" autocomplete="off" placeholder="1-6  ·  1, 2, 3, 7, 5"></label></div>' +
          '<div class="actions" style="margin-top:8px"><button type="button" id="dvTodos">Usar todos los puntos de la libreta</button></div></div>' +
          '<div id="dvLeido"></div>' +
        '</fieldset>' +
        '<fieldset><legend>Cómo dividir</legend><div class="setup">' +
          '<label>Método<select id="dvMetodo"><option value="paralela">Línea paralela a un lado</option><option value="pivote">Línea desde un vértice (punto obligado)</option></select></label>' +
          '<label class="dvSoloParalela">Lado de referencia<select id="dvLado"></select></label>' +
          '<label class="dvSoloPivote" hidden>Vértice de donde sale la línea<select id="dvPivote"></select></label>' +
          '<label>Superficie a separar<input id="dvArea" inputmode="decimal" placeholder="3000"></label>' +
          '<label>Unidad<select id="dvUnidad"><option value="m2">m²</option><option value="ha">hectáreas</option></select></label>' +
        '</div><p class="datos-leidos" style="margin-top:8px" id="dvAyuda"></p></fieldset>' +
      '</div>' +
      '<div id="dvRes" aria-live="polite"></div>',
    iniciar: function () {
      var actual = null;

      function guardar() {
        var d = {}; CAMPOS.forEach(function (id) { d[id] = $('#' + id).value; });
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }

      function verticesElegidos() {
        if ($('#dvOrigen').value === 'poligonal') {
          var pol = U.tomar('poligonal');
          if (!pol) return { error: 'Calcula primero una poligonal en la pestaña Poligonal.' };
          return { vertices: pol.vertices.map(function (v) { return { nombre: v.nombre, n: v.n, e: v.e }; }) };
        }
        var pts = U.puntos(), porNombre = {};
        pts.forEach(function (p) { porNombre[String(p.p)] = p; });
        var r = C.cuadro.leerListaVertices($('#dvLista').value, Object.keys(porNombre));
        if (r.faltantes.length) return { error: 'No están en la libreta: ' + r.faltantes.join(', ') + '.' };
        return { vertices: r.lista.map(function (nombre) { var p = porNombre[nombre]; return { nombre: nombre, n: p.n, e: p.e }; }) };
      }

      function llenarSelects(v) {
        var antesLado = $('#dvLado').value, antesPiv = $('#dvPivote').value;
        $('#dvLado').innerHTML = v.map(function (p, i) { return '<option value="' + i + '">' + esc(p.nombre) + ' – ' + esc(v[(i + 1) % v.length].nombre) + '</option>'; }).join('');
        $('#dvPivote').innerHTML = v.map(function (p, i) { return '<option value="' + i + '">' + esc(p.nombre) + '</option>'; }).join('');
        if (+antesLado < v.length) $('#dvLado').value = antesLado || '0';
        if (+antesPiv < v.length) $('#dvPivote').value = antesPiv || '0';
      }

      function calcular() {
        guardar();
        actual = null;
        var caja = $('#dvRes');
        caja.innerHTML = '';
        $('#dvDeLibreta').hidden = $('#dvOrigen').value !== 'libreta';
        var paralela = $('#dvMetodo').value === 'paralela';
        document.querySelectorAll('.dvSoloParalela').forEach(function (e) { e.hidden = !paralela; });
        document.querySelectorAll('.dvSoloPivote').forEach(function (e) { e.hidden = paralela; });
        $('#dvAyuda').textContent = paralela
          ? 'La línea de corte se mueve paralela al lado elegido hasta separar la superficie pedida, del lado de ese lado.'
          : 'La línea sale del vértice elegido y llega al contorno; la parte separada va del vértice en el sentido de la lista de vértices.';

        var sel = verticesElegidos();
        $('#dvLeido').innerHTML = sel.error ? U.nota(esc(sel.error), true) : '';
        if (sel.error) return;
        if (!sel.vertices || sel.vertices.length < 3) { caja.innerHTML = U.nota('Escribe al menos 3 vértices del predio en orden, por ejemplo 1-6.'); return; }
        llenarSelects(sel.vertices);
        var total = 0;
        try { total = C.cuadro.cuadroConstruccion(sel.vertices).superficie; } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        $('#dvLeido').innerHTML = U.leido('Vértices: ' + sel.vertices.map(function (v) { return esc(v.nombre); }).join(', ') + ' · superficie total ' + miles(total) + ' m²');

        var area = U.leerNumero($('#dvArea').value);
        if (!Number.isFinite(area)) { caja.innerHTML = U.nota('Escribe la superficie a separar.'); return; }
        if ($('#dvUnidad').value === 'ha') area *= 10000;
        var r;
        try {
          r = paralela
            ? Dv.dividirParalela({ vertices: sel.vertices, lado: +$('#dvLado').value, area: area })
            : Dv.dividirPivote({ vertices: sel.vertices, pivote: +$('#dvPivote').value, area: area });
        } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        // si el punto nuevo ya está en la libreta (mismas coordenadas), se usa su número; si no, N1, N2…
        var libreta = U.puntos(), k = 0;
        r.nuevos.forEach(function (p) {
          var ya = libreta.filter(function (q) { return Math.abs(q.n - p.n) < 1e-6 && Math.abs(q.e - p.e) < 1e-6; })[0];
          p.enLibreta = !!ya;
          p.etiqueta = ya ? String(ya.p) : 'N' + (++k);
        });
        // etiquetas también en las partes (mismo punto, mismas coordenadas)
        [r.parte1, r.parte2].forEach(function (parte) {
          parte.vertices.forEach(function (v) {
            if (!v.nuevo) return;
            var igual = r.nuevos.filter(function (q) { return Math.abs(q.n - v.n) < 1e-6 && Math.abs(q.e - v.e) < 1e-6; })[0];
            v.etiqueta = igual ? igual.etiqueta : '?';
          });
        });
        actual = { r: r, vertices: sel.vertices };
        pintar();
      }

      function nombreDe(v) { return v.nuevo ? v.etiqueta : v.nombre; }

      function pintar() {
        var r = actual.r, caja = $('#dvRes');
        var lista = function (parte) { return parte.vertices.map(nombreDe).join(', '); };
        var tablaNuevos = '<div class="planilla"><table><thead><tr><th>Punto nuevo</th><th>Sobre el lado</th><th>Norte (Y)</th><th>Este (X)</th></tr></thead><tbody>' +
          r.nuevos.map(function (p) {
            return '<tr><td>' + esc(p.etiqueta) + '</td><td>' + esc(p.lado.join(' – ')) + '</td><td class="coord">' + f3(p.n) + '</td><td class="coord">' + f3(p.e) + '</td></tr>';
          }).join('') + '</tbody></table></div>';
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · división ' + ($('#dvMetodo').value === 'paralela' ? 'con línea paralela' : 'desde un vértice'),
          boton: '<span class="actions"><button type="button" id="dvCopiar">Copiar</button><button type="button" id="dvAgregar">Agregar puntos nuevos a la libreta</button></span>',
          nota: r.cortesExtra ? 'La línea cruza el contorno más de dos veces (el predio tiene entrantes). Revisa en el croquis que la división sea la que buscas.' : '',
          notaError: !!r.cortesExtra,
          principales:
            U.celda('Superficie separada', miles(r.parte1.area) + ' m²<small>' + C.cuadro.formatoHectareas(r.parte1.area) + ' ha</small>', 'big') +
            U.celda('Superficie restante', miles(r.parte2.area) + ' m²<small>' + C.cuadro.formatoHectareas(r.parte2.area) + ' ha</small>', 'big') +
            (r.corte ? U.celda('Línea de corte', f3(r.corte.longitud) + ' m<small>' + C.rumboAzimut.formatearRumbo(r.corte.rumbo) + '</small>', 'big') : ''),
          secundarias:
            (r.distancia != null ? U.celda('Distancia al lado de referencia', f3(r.distancia) + ' m') : '') +
            U.celda('Parte separada', esc(lista(r.parte1))) + U.celda('Parte restante', esc(lista(r.parte2))),
          lateral: croquis(actual.vertices, r.parte1, r.corte),
          extra: tablaNuevos
        });
        $('#dvCopiar').addEventListener('click', function () {
          U.copiar('Punto\tLado\tNorte (Y)\tEste (X)\n' + r.nuevos.map(function (p) { return [p.etiqueta, p.lado.join('-'), p.n.toFixed(3), p.e.toFixed(3)].join('\t'); }).join('\n') +
            '\n\nParte separada\t' + lista(r.parte1) + '\t' + r.parte1.area.toFixed(3) + ' m²\nParte restante\t' + lista(r.parte2) + '\t' + r.parte2.area.toFixed(3) + ' m²' +
            (r.corte ? '\nLínea de corte\t' + r.corte.longitud.toFixed(3) + ' m\t' + C.rumboAzimut.formatearRumbo(r.corte.rumbo) : ''));
        });
        var faltan = r.nuevos.filter(function (p) { return !p.enLibreta; });
        $('#dvAgregar').hidden = !faltan.length;
        $('#dvAgregar').addEventListener('click', function () {
          var pendientes = faltan.map(function (p) { return { n: p.n, e: p.e }; }), agregados = 0;
          // al agregar, la libreta avisa y esta pestaña se recalcula sola: los puntos ya salen con su número
          pendientes.forEach(function (p) {
            if (U.agregarALibreta({ p: U.siguienteNumero(), n: p.n, e: p.e, z: null, d: 'DIVISION' })) agregados++;
          });
          if (actual) U.aviso(agregados + ' puntos agregados. Para el cuadro de cada parte usa: ' +
            actual.r.parte1.vertices.map(nombreDe).join(', ') + '  y  ' + actual.r.parte2.vertices.map(nombreDe).join(', '));
        });
      }

      CAMPOS.forEach(function (id) { var e = $('#' + id); e.addEventListener(e.tagName === 'SELECT' ? 'change' : 'input', calcular); });
      $('#dvTodos').addEventListener('click', function () { $('#dvLista').value = U.puntos().map(function (p) { return p.p; }).join(', '); calcular(); });
      document.addEventListener('bajada:puntos', function () { if ($('#dvOrigen').value === 'libreta' && !$('#panel-division').hidden) calcular(); });
      document.addEventListener('calc:poligonal', function () { if ($('#dvOrigen').value === 'poligonal') calcular(); });

      U.ejemplos = U.ejemplos || {};
      U.ejemplos.division = function () {
        $('#dvOrigen').value = 'libreta'; $('#dvLista').value = '1-6'; $('#dvMetodo').value = 'paralela';
        calcular(); $('#dvLado').value = '0'; $('#dvArea').value = '3000'; $('#dvUnidad').value = 'm2'; calcular();
      };

      var g = null;
      try { g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { g = null; }
      if (g) CAMPOS.forEach(function (id) { if (g[id] != null && id !== 'dvLado' && id !== 'dvPivote') $('#' + id).value = g[id]; });
      calcular();
      if (g) { if (g.dvLado) $('#dvLado').value = g.dvLado; if (g.dvPivote) $('#dvPivote').value = g.dvPivote; calcular(); }
    }
  });
})();
