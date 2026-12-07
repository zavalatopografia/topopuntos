/* Menú Cálculos · pestaña Plano de entrega (solo interfaz; acomodo de la hoja en js/ui/plano-hoja.js,
 * escala y cuadrícula en js/cogo/plano.js). Hoja a escala con cuadrícula, cuadro de construcción y membrete,
 * en PDF para imprimir y en DXF a escala real (como lo entregan CivilCAD o TopoCal). */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO;
  var $ = U.$, esc = U.esc;
  var CLAVE = 'bajada-plano';
  var CAMPOS = ['plOrigen', 'plLista', 'plHoja', 'plEscala', 'plTitulo', 'plPredio', 'plPropietario', 'plUbicacion', 'plSistema',
    'plElaboro', 'plReviso', 'plFecha', 'plNotas'];
  var MARCAS = [['numeros', 'Número de punto', true], ['descripciones', 'Descripción', false], ['elevaciones', 'Elevación', false],
    ['distancias', 'Distancias de los lados', true], ['rumbos', 'Rumbos de los lados', false], ['cuadricula', 'Cuadrícula de coordenadas', true],
    ['lineas', 'Líneas del croquis', true]];

  function hoy() {
    var d = new Date(), p = function (x) { return String(x).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function miles(v) { return v.toLocaleString('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); }
  function nombreArchivo(t) {
    return (t || 'plano').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '') || 'plano';
  }

  var hojas = Object.keys(C.plano.HOJAS).map(function (k) { return '<option value="' + k + '">' + esc(C.plano.HOJAS[k].nombre) + '</option>'; }).join('');
  var escalas = '<option value="">Automática (la que cabe)</option>' + C.plano.ESCALAS.filter(function (s) { return s >= 50 && s <= 50000; })
    .map(function (s) { return '<option value="' + s + '">1:' + s.toLocaleString('es-MX') + '</option>'; }).join('');

  U.registrar({
    id: 'plano',
    titulo: 'Plano de entrega',
    html:
      U.nota('Arma la hoja para entregar: el dibujo a escala con cuadrícula de coordenadas, norte y escala gráfica, el cuadro de construcción y el membrete. ' +
        'Sale en PDF para imprimir y en DXF a escala real para seguir en AutoCAD o Civil 3D.') +
      '<div class="calc-pts">' +
        '<fieldset><legend>Dibujo</legend>' +
          '<div class="setup">' +
            '<label>Hoja<select id="plHoja">' + hojas + '</select></label>' +
            '<label>Escala<select id="plEscala">' + escalas + '</select></label>' +
          '</div>' +
          '<div class="setup wide" style="margin-top:8px"><label>Predio (cuadro de construcción)<select id="plOrigen">' +
            '<option value="libreta">Vértices de la libreta</option>' +
            '<option value="poligonal">La última poligonal calculada</option>' +
            '<option value="">Sin predio: solo los puntos</option>' +
          '</select></label></div>' +
          '<div id="plDeLibreta" class="setup wide"><label>Vértices en orden de recorrido<input id="plLista" autocomplete="off" placeholder="1-6  ·  1, 2, 3, 7, 5"></label></div>' +
          '<div id="plListaLeida"></div>' +
          '<p class="datos-leidos" style="margin-top:8px">Mostrar en el dibujo:</p>' +
          '<div id="plMarcas" style="display:flex;flex-wrap:wrap;gap:4px 14px">' +
            MARCAS.map(function (m) { return '<label class="inline"><input type="checkbox" data-m="' + m[0] + '"' + (m[2] ? ' checked' : '') + '> ' + m[1] + '</label>'; }).join('') +
          '</div>' +
        '</fieldset>' +
        '<fieldset><legend>Membrete</legend><div class="setup">' +
          '<label>Título<input id="plTitulo" placeholder="LEVANTAMIENTO TOPOGRÁFICO"></label>' +
          '<label>Predio<input id="plPredio" placeholder="Ej. Lote 12, Manzana 4"></label>' +
          '<label>Propietario<input id="plPropietario"></label>' +
          '<label>Ubicación<input id="plUbicacion" placeholder="Localidad, municipio, estado"></label>' +
          '<label>Sistema de coordenadas<input id="plSistema" placeholder="Ej. UTM zona 14N, ITRF2008"></label>' +
          '<label>Elaboró<input id="plElaboro"></label>' +
          '<label>Revisó<input id="plReviso"></label>' +
          '<label>Fecha<input id="plFecha" type="date"></label>' +
        '</div>' +
        '<div class="setup wide" style="margin-top:8px"><label>Notas<textarea id="plNotas" rows="2" placeholder="Ej. Distancias de cuadrícula. Elevaciones referidas al banco de nivel BN-1."></textarea></label></div>' +
        '</fieldset>' +
      '</div>' +
      '<div id="plRes" aria-live="polite"></div>',
    iniciar: function () {
      var actual = null, lamina = 0;

      function guardar() {
        var d = { marcas: marcas() };
        CAMPOS.forEach(function (id) { d[id] = $('#' + id).value; });
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }
      function marcas() {
        var m = {};
        $('#plMarcas').querySelectorAll('input').forEach(function (c) { m[c.dataset.m] = c.checked; });
        return m;
      }
      function membrete() {
        var v = function (id) { return $('#' + id).value.trim(); };
        return { titulo: v('plTitulo') || 'LEVANTAMIENTO TOPOGRÁFICO', predio: v('plPredio'), propietario: v('plPropietario'), ubicacion: v('plUbicacion'),
          sistema: v('plSistema'), elaboro: v('plElaboro'), reviso: v('plReviso'), fecha: $('#plFecha').value, notas: v('plNotas') };
      }

      function predio(pts) {
        var origen = $('#plOrigen').value;
        if (!origen) return { vertices: [] };
        if (origen === 'poligonal') {
          var pol = U.tomar('poligonal');
          if (!pol) return { error: 'Calcula primero una poligonal en la pestaña Poligonal.' };
          return { vertices: pol.vertices, leido: 'Vértices de la poligonal compensada: ' + pol.vertices.map(function (v) { return v.nombre; }).join(', ') };
        }
        var porNombre = {};
        pts.forEach(function (p) { porNombre[String(p.p)] = p; });
        var r = C.cuadro.leerListaVertices($('#plLista').value, Object.keys(porNombre));
        var leido = r.lista.length ? 'Vértices: ' + r.lista.join(', ') : '';
        if (r.faltantes.length) return { error: 'No están en la libreta: ' + r.faltantes.join(', ') + '.', leido: leido };
        if (r.lista.length && r.lista.length < 3) return { error: 'El predio necesita al menos 3 vértices.', leido: leido };
        return { vertices: r.lista.map(function (n) { var p = porNombre[n]; return { nombre: n, n: p.n, e: p.e }; }), leido: leido };
      }

      function lineas(pts, m) {
        if (!m.lineas) return [];
        var r = [];
        if (window.Lineas) window.Lineas.lineas(pts).forEach(function (l) {
          r.push({ capa: l.codigo, cerrada: l.cerrada, v: l.indices.map(function (i) { return { n: pts[i].n, e: pts[i].e }; }) });
        });
        var B = window.Bajada;
        ((B && B.dibujo && B.dibujo()) || []).forEach(function (l) { r.push({ capa: l.capa, cerrada: false, v: l.v }); });
        return r;
      }

      function calcular() {
        guardar();
        actual = null;
        var caja = $('#plRes'), pts = U.puntos();
        $('#plDeLibreta').hidden = $('#plOrigen').value !== 'libreta';
        var sel = predio(pts);
        $('#plListaLeida').innerHTML = (sel.error ? U.nota(esc(sel.error), true) : '') + (sel.leido ? U.leido(esc(sel.leido)) : '');
        if (!pts.length && !(sel.vertices && sel.vertices.length)) { caja.innerHTML = U.nota('Abre un archivo con puntos para armar el plano.'); return; }
        if (sel.error) { caja.innerHTML = ''; return; }
        var m = marcas(), a;
        try {
          a = window.PlanoHoja.armar({ hoja: $('#plHoja').value, escala: +$('#plEscala').value || 0, puntos: pts, predio: sel.vertices,
            lineas: lineas(pts, m), mostrar: m, membrete: membrete() });
        } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        actual = a;
        if (lamina >= a.hojas.length) lamina = 0;
        var c = a.cuadro;
        var botonesLamina = a.hojas.length > 1 ? '<div class="actions" style="margin-top:8px" role="group" aria-label="Lámina">' + a.hojas.map(function (_, i) {
          return '<button type="button" data-lam="' + i + '"' + (i === lamina ? ' aria-pressed="true" class="primary"' : ' aria-pressed="false"') + '>Lámina ' + (i + 1) + '</button>';
        }).join('') + '</div>' : '';
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · plano de entrega',
          boton: '<span class="actions"><button type="button" id="plDxf">Descargar DXF</button>' +
            '<button type="button" id="plPdf" class="primary">Descargar PDF</button></span>',
          nota: a.avisos.length ? esc(a.avisos.join(' ')) : '', notaError: a.avisos.length > 0,
          principales:
            U.celda('Escala', '1:' + a.escala.toLocaleString('es-MX') + (a.escala !== a.escalaAuto ? '<small>cabe a 1:' + a.escalaAuto.toLocaleString('es-MX') + '</small>' : ''), 'big') +
            U.celda('Láminas', String(a.hojas.length), 'big') +
            (c ? U.celda('Superficie', miles(c.superficie) + ' m²<small>' + C.cuadro.formatoHectareas(c.superficie) + ' ha</small>', 'big') : ''),
          secundarias:
            U.celda('Hoja', esc(C.plano.HOJAS[$('#plHoja').value].nombre)) +
            U.celda('Cuadrícula', $('#plMarcas [data-m="cuadricula"]').checked ? 'cada ' + C.plano.intervaloCuadricula(a.escala).toLocaleString('es-MX') + ' m' : 'sin cuadrícula') +
            (c ? U.celda('Perímetro', miles(c.perimetro) + ' m') : ''),
          extra: botonesLamina + window.PlanoHoja.svg(a, lamina)
        });
        $('#plPdf').addEventListener('click', pdf);
        $('#plDxf').addEventListener('click', dxf);
        caja.querySelectorAll('[data-lam]').forEach(function (b) { b.addEventListener('click', function () { lamina = +b.dataset.lam; calcular(); }); });
      }

      function base() { var mb = membrete(); return 'Plano_' + nombreArchivo(mb.predio || mb.titulo); }
      function pdf() {
        if (!actual) return;
        var bytes;
        try { bytes = window.PlanoHoja.pdf(actual, membrete().titulo); } catch (e) { U.aviso('No se pudo hacer el PDF: ' + e.message); return; }
        window.Bajada.guardar(base() + '.pdf', bytes, 'application/pdf');
      }
      function dxf() {
        if (!actual) return;
        window.Bajada.guardarZip(base() + '_dxf.zip', base() + '.dxf', window.PlanoHoja.dxf(actual));
      }

      // eventos
      CAMPOS.forEach(function (id) { $('#' + id).addEventListener(/^(plOrigen|plHoja|plEscala|plFecha)$/.test(id) ? 'change' : 'input', calcular); });
      $('#plMarcas').addEventListener('change', calcular);
      document.addEventListener('bajada:puntos', calcular);
      document.addEventListener('calc:poligonal', function () { if ($('#plOrigen').value === 'poligonal') calcular(); });

      // lo guardado; la primera vez, los datos que ya se escribieron en el cuadro de construcción
      var g = null, cu = null;
      try { g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { g = null; }
      if (g) {
        CAMPOS.forEach(function (id) { if (g[id] != null) $('#' + id).value = g[id]; });
        if (g.marcas) $('#plMarcas').querySelectorAll('input').forEach(function (c) { if (g.marcas[c.dataset.m] != null) c.checked = !!g.marcas[c.dataset.m]; });
      } else {
        try { cu = JSON.parse(localStorage.getItem('bajada-cuadro') || 'null'); } catch (e) { cu = null; }
        if (cu) {
          [['cuPredio', 'plPredio'], ['cuPropietario', 'plPropietario'], ['cuUbicacion', 'plUbicacion'], ['cuSistema', 'plSistema'],
            ['cuElaboro', 'plElaboro'], ['cuLista', 'plLista']].forEach(function (par) { if (cu[par[0]]) $('#' + par[1]).value = cu[par[0]]; });
        }
      }
      if (!$('#plFecha').value) $('#plFecha').value = hoy();
      calcular();
    }
  });
})();
