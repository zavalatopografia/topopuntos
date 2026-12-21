/* Menú Cálculos · pestaña Cuadro de construcción (solo interfaz; cálculos en js/cogo/cuadro.js, hoja en js/ui/cuadro-pdf.js) */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-cuadro';
  var CAMPOS = ['cuTitulo', 'cuPredio', 'cuPropietario', 'cuUbicacion', 'cuSistema', 'cuElaboro', 'cuFecha', 'cuOrigen', 'cuLista'];

  function hoy() {
    var d = new Date(), p = function (x) { return String(x).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function miles(v) { return v.toLocaleString('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); }

  U.registrar({
    id: 'cuadro',
    titulo: 'Cuadro de construcción',
    html:
      U.nota('Arma el cuadro de construcción (EST, PV, rumbo, distancia, vértice y coordenadas) con superficie, y lo descarga en PDF.') +
      '<div class="calc-pts">' +
        '<fieldset><legend>Vértices</legend>' +
          '<div class="setup wide"><label>Tomar los vértices de<select id="cuOrigen">' +
            '<option value="libreta">Puntos de la libreta</option>' +
            '<option value="poligonal">La última poligonal calculada</option>' +
          '</select></label></div>' +
          '<div id="cuDeLibreta"><div class="setup wide"><label>Vértices en orden de recorrido<input id="cuLista" autocomplete="off" placeholder="1-6  ·  1, 2, 3, 7, 5"></label></div>' +
          '<div class="actions" style="margin-top:8px"><button type="button" id="cuTodos">Usar todos los puntos de la libreta</button></div></div>' +
          '<div id="cuListaLeida"></div>' +
        '</fieldset>' +
        '<fieldset><legend>Datos de la hoja</legend><div class="setup">' +
          '<label>Título<input id="cuTitulo" placeholder="CUADRO DE CONSTRUCCIÓN"></label>' +
          '<label>Predio<input id="cuPredio" placeholder="Ej. Lote 12, Manzana 4"></label>' +
          '<label>Propietario<input id="cuPropietario"></label>' +
          '<label>Ubicación<input id="cuUbicacion" placeholder="Localidad, municipio, estado"></label>' +
          '<label>Sistema de coordenadas<input id="cuSistema" placeholder="Ej. UTM ITRF2008 Zona 14 Norte"></label>' +
          '<label>Elaboró<input id="cuElaboro" placeholder="Nombre para la firma"></label>' +
          '<label>Fecha<input id="cuFecha" type="date"></label>' +
        '</div></fieldset>' +
      '</div>' +
      '<div id="cuRes" aria-live="polite"></div>',
    iniciar: function () {
      var actual = null; // {cuadro, vertices}

      function guardar() {
        var d = {}; CAMPOS.forEach(function (id) { d[id] = $('#' + id).value; });
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }
      function datosHoja() {
        return { titulo: $('#cuTitulo').value.trim() || 'CUADRO DE CONSTRUCCIÓN', predio: $('#cuPredio').value.trim(),
          propietario: $('#cuPropietario').value.trim(), ubicacion: $('#cuUbicacion').value.trim(),
          sistema: $('#cuSistema').value.trim(), elaboro: $('#cuElaboro').value.trim(), fecha: $('#cuFecha').value };
      }

      /* predios del LandXML abierto (js/lectores/landxml.js), ya en metros */
      function predios() { var lx = window.Bajada && window.Bajada.landxml && window.Bajada.landxml(); return lx ? lx.predios : []; }
      function opciones() {
        var sel = $('#cuOrigen'), antes = sel.value || sel.getAttribute('data-guardado') || 'libreta';
        Array.prototype.slice.call(sel.options).forEach(function (o) { if (/^lx:/.test(o.value)) o.remove(); });
        predios().forEach(function (p, i) { var o = document.createElement('option'); o.value = 'lx:' + i; o.textContent = 'Predio del archivo: ' + p.nombre; sel.appendChild(o); });
        sel.value = antes; if (sel.selectedIndex < 0) sel.value = 'libreta';
      }
      function verticesElegidos() {
        var mp = /^lx:(\d+)$/.exec($('#cuOrigen').value || '');
        if (mp) {
          var pr = predios()[+mp[1]];
          if (!pr) return { error: 'Ese predio ya no está: abre otra vez el LandXML o elige otros vértices.' };
          return { vertices: pr.vertices.map(function (v) { return { nombre: v.nombre, n: v.n, e: v.e }; }), predio: pr,
            leido: 'Predio «' + pr.nombre + '» del archivo: ' + pr.vertices.map(function (v) { return v.nombre; }).join(', ') };
        }
        if ($('#cuOrigen').value === 'poligonal') {
          var pol = U.tomar('poligonal');
          if (!pol) return { error: 'Calcula primero una poligonal en la pestaña Poligonal.' };
          return { vertices: pol.vertices, leido: 'Vértices de la poligonal compensada por ' + ({ brujula: 'brújula', transito: 'tránsito', mc: 'mínimos cuadrados' }[pol.metodo] || pol.metodo) + ': ' + pol.vertices.map(function (v) { return v.nombre; }).join(', ') };
        }
        var pts = U.puntos(), porNombre = Object.create(null);
        pts.forEach(function (p) { porNombre[String(p.p)] = p; });
        var r = C.cuadro.leerListaVertices($('#cuLista').value, Object.keys(porNombre));
        var leido = r.lista.length ? 'Vértices: ' + r.lista.join(', ') : '';
        if (r.faltantes.length) return { error: 'No están en la libreta: ' + r.faltantes.join(', ') + '.', leido: leido };
        return { vertices: r.lista.map(function (nombre) { var p = porNombre[nombre]; return { nombre: nombre, n: p.n, e: p.e }; }), leido: leido };
      }

      function calcular() {
        guardar();
        actual = null;
        var caja = $('#cuRes');
        opciones();
        $('#cuDeLibreta').hidden = $('#cuOrigen').value !== 'libreta';
        var sel = verticesElegidos();
        $('#cuListaLeida').innerHTML = sel.error ? U.nota(esc(sel.error), true) + (sel.leido ? U.leido(esc(sel.leido)) : '') : (sel.leido ? U.leido(esc(sel.leido)) : '');
        if (sel.error || !sel.vertices || sel.vertices.length < 3) {
          caja.innerHTML = sel.error ? '' : U.nota('Escribe al menos 3 vértices en el orden en que se recorre el predio, por ejemplo 1-6.');
          return;
        }
        var c;
        try { c = C.cuadro.cuadroConstruccion(sel.vertices); } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        actual = { cuadro: c, vertices: sel.vertices };
        // avisos del predio del archivo: lados curvos (el cuadro los toma como cuerdas) y superficie escrita en el archivo
        var pr = sel.predio, avisosPr = [];
        if (pr && pr.arcos) avisosPr.push('El predio tiene ' + pr.arcos + (pr.arcos === 1 ? ' lado curvo' : ' lados curvos') + ': el cuadro lo toma de vértice a vértice (cuerda), así que la superficie no incluye lo que abarca la curva.');
        if (pr && Number.isFinite(pr.area) && Math.abs(pr.area - c.superficie) > 0.005) avisosPr.push('El archivo dice que su superficie es ' + miles(pr.area) + ' m²; con sus vértices da ' + miles(c.superficie) + ' m².');
        if (avisosPr.length) $('#cuListaLeida').innerHTML += U.nota(esc(avisosPr.join(' ')), true);
        U.compartir('predio', { nombre: pr ? pr.nombre : ($('#cuPredio').value.trim() || 'Predio'), desc: pr ? pr.desc : '', area: pr && pr.arcos && Number.isFinite(pr.area) ? pr.area : c.superficie,
          vertices: sel.vertices, elementos: pr && pr.arcos ? pr.elementos : null });

        var tabla = '<div class="planilla"><table class="cuadro-tabla"><thead>' +
          '<tr><th colspan="2">Lado</th><th rowspan="2">Rumbo</th><th rowspan="2">Distancia</th><th rowspan="2">V</th><th colspan="2">Coordenadas</th></tr>' +
          '<tr><th>Est</th><th>PV</th><th>Y</th><th>X</th></tr></thead><tbody>' +
          '<tr><td></td><td></td><td></td><td></td><td>' + esc(c.inicial.v) + '</td><td class="coord">' + miles(c.inicial.y) + '</td><td class="coord">' + miles(c.inicial.x) + '</td></tr>' +
          c.filas.map(function (f) {
            return '<tr><td>' + esc(f.est) + '</td><td>' + esc(f.pv) + '</td><td>' + C.rumboAzimut.formatearRumbo(f.rumbo) + '</td>' +
              '<td>' + f3(f.distancia) + '</td><td>' + esc(f.v) + '</td><td class="coord">' + miles(f.y) + '</td><td class="coord">' + miles(f.x) + '</td></tr>';
          }).join('') + '</tbody></table></div>';

        caja.innerHTML = U.resultado({
          titulo: 'Resultado · cuadro de construcción · ' + c.filas.length + ' lados',
          boton: '<span class="actions"><button type="button" id="cuCopiar">Copiar cuadro</button>' +
            '<button type="button" id="cuPdf" class="primary">Descargar PDF</button></span>',
          principales:
            U.celda('Superficie', miles(c.superficie) + ' m²<small>' + C.cuadro.formatoHectareas(c.superficie) + ' ha</small>', 'big') +
            U.celda('Perímetro', miles(c.perimetro) + ' m', 'big'),
          secundarias:
            U.celda('Vértices', String(c.filas.length)) +
            U.celda('Sentido del recorrido', c.sentido === 'horario' ? 'Horario' : 'Antihorario'),
          lateral: U.croquis(sel.vertices),
          extra: tabla
        });
        $('#cuCopiar').addEventListener('click', copiar);
        $('#cuPdf').addEventListener('click', descargar);
      }

      function copiar() {
        if (!actual) return;
        var c = actual.cuadro;
        var t = ['EST', 'PV', 'RUMBO', 'DISTANCIA', 'V', 'Y', 'X'].join('\t') + '\n' +
          ['', '', '', '', c.inicial.v, f3(c.inicial.y), f3(c.inicial.x)].join('\t') + '\n' +
          c.filas.map(function (f) { return [f.est, f.pv, C.rumboAzimut.formatearRumbo(f.rumbo), f3(f.distancia), f.v, f3(f.y), f3(f.x)].join('\t'); }).join('\n') +
          '\n\nSUPERFICIE\t' + f3(c.superficie) + ' m²\t' + C.cuadro.formatoHectareas(c.superficie) + ' ha\nPERÍMETRO\t' + f3(c.perimetro) + ' m';
        U.copiar(t);
      }

      function descargar() {
        if (!actual) return;
        var datos = datosHoja(), bytes;
        try { bytes = window.CuadroPDF.generar(actual.cuadro, actual.vertices, datos); }
        catch (e) { U.aviso('No se pudo hacer el PDF: ' + e.message); return; }
        var base = (datos.predio || 'construccion').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '') || 'construccion';
        window.Bajada.guardar('Cuadro_' + base + '.pdf', bytes, 'application/pdf');
      }

      // eventos
      CAMPOS.forEach(function (id) { $('#' + id).addEventListener(id === 'cuOrigen' ? 'change' : 'input', calcular); });
      $('#cuTodos').addEventListener('click', function () {
        $('#cuLista').value = U.puntos().map(function (p) { return p.p; }).join(', ');
        calcular();
      });
      document.addEventListener('bajada:puntos', function () { if ($('#cuOrigen').value !== 'poligonal') calcular(); });
      document.addEventListener('calc:poligonal', function () { if ($('#cuOrigen').value === 'poligonal') calcular(); });

      var g = null;
      try { g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { g = null; }
      if (g) CAMPOS.forEach(function (id) { if (g[id] != null) { $('#' + id).value = g[id]; $('#' + id).setAttribute('data-guardado', g[id]); } });
      if (!$('#cuFecha').value) $('#cuFecha').value = hoy();
      calcular();
    }
  });
})();
