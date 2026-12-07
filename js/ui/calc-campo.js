/* Menú Cálculos · pestaña Libreta de campo (solo interfaz).
   Las fórmulas están en js/cogo/observaciones.js y los lectores en js/lectores/campo.js.
   Muestra cómo se calcularon los puntos de un archivo con ángulos y distancias (estaciones, orientación,
   comprobaciones y diferencia con lo que calculó el equipo), deja cambiar cómo se leen las medidas y escribir
   las coordenadas de las estaciones que no las traen, y cambia la libreta por lo recalculado. */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, L = function () { return window.LECTORES_CAMPO; };
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var B = function () { return window.Bajada || {}; };
  function cuantos(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  var TIPO = { atras: 'Punto atrás', control: 'Punto de control', repetido: 'Medido otra vez' };

  U.registrar({
    id: 'campo',
    titulo: 'Libreta de campo',
    html:
      U.nota('Puntos calculados con los ángulos y distancias del archivo de la estación (Leica GSI, Sokkia SDR, Carlson RW5, Nikon RAW, Topcon GTS-7): ' +
        'aquí revisas cada estación, su orientación y sus comprobaciones, y cambias cómo se leen las medidas.') +
      '<div id="lcSin"></div>' +
      '<div id="lcCon" hidden>' +
        '<fieldset class="calc-wide"><legend>Cómo leer las medidas</legend>' +
          '<div id="lcArchivo"></div>' +
          '<div class="setup">' +
            '<label>Ángulos del archivo<select id="lcUa">' +
              '<option value="gms">GGG.MMSS (grados, min, seg)</option>' +
              '<option value="grados">Grados decimales</option>' +
              '<option value="gon">Gon</option>' +
              '<option value="mil">Milésimas (6400)</option>' +
            '</select></label>' +
            '<label>Ángulo vertical<select id="lcVert">' +
              '<option value="cenital">Cenital (90° = horizontal)</option>' +
              '<option value="altura">De altura (0° = horizontal)</option>' +
            '</select></label>' +
            '<label>Curvatura y refracción<select id="lcK">' +
              '<option value="">No</option>' +
              '<option value="0.13">Sí, k = 0.13</option>' +
              '<option value="0.14">Sí, k = 0.14</option>' +
              '<option value="0.20">Sí, k = 0.20</option>' +
            '</select></label>' +
            '<label>Factor de escala<input id="lcEsc" inputmode="decimal" placeholder="1.000000000"></label>' +
            '<label>Puntos que calculó el equipo<select id="lcPref">' +
              '<option value="archivo">Dejar los del equipo</option>' +
              '<option value="calculadas">Usar los de aquí</option>' +
            '</select></label>' +
            '<label>Tolerancia<input id="lcTol" inputmode="decimal" value="0.020"></label>' +
          '</div>' +
        '</fieldset>' +
        '<fieldset class="calc-wide"><legend>Estaciones</legend>' +
          '<div class="registro"><table><thead><tr><th>Estación</th><th>Norte (Y)</th><th>Este (X)</th><th>Elevación</th>' +
            '<th>Aparato</th><th>Orientación</th><th>Puntos</th></tr></thead><tbody id="lcEst"></tbody></table></div>' +
          '<p class="hint">Si una estación no trae coordenadas, escríbelas aquí; se calculan sus puntos al momento.</p>' +
        '</fieldset>' +
      '</div>' +
      '<div id="lcRes" aria-live="polite"></div>',
    iniciar: function () {
      var campo = null, firma = '', usuario = {}, ultimo = null;

      function leerOpciones() {
        var escala = U.leerNumero($('#lcEsc').value);
        var k = $('#lcK').value;
        return { unidadAngulos: $('#lcUa').value, vertical: $('#lcVert').value, k: k === '' ? null : parseFloat(k),
          escala: Number.isFinite(escala) && escala > 0 ? escala : 1, preferir: $('#lcPref').value, estaciones: usuario };
      }
      // "Ángulo vertical" cambia las medidas que no dicen el suyo (las de RW5 con VA ya lo dicen)
      function registrosCon(vertical) {
        if (vertical === campo.vertical) return campo;
        var otro = Object.assign({}, campo);
        otro.registros = campo.registros.map(function (r) {
          if (r.t !== 'obs' || r.vaPropio) return r;
          var q = Object.assign({}, r); q.altura = vertical === 'altura'; return q;
        });
        return otro;
      }

      function cargar() {
        var c = B().campo ? B().campo() : null;
        var f = c ? JSON.stringify([c.fmt, c.registros.length, c.opciones]) : '';
        if (f === firma && c) return calcular();
        firma = f; campo = c; usuario = {};
        $('#lcCon').hidden = !campo;
        if (!campo) {
          $('#lcSin').innerHTML = U.nota('La libreta abierta no viene de un archivo con ángulos y distancias. Abre el archivo de la estación ' +
            '(el de medidas, no el de coordenadas) y aquí aparecen sus estaciones.');
          $('#lcRes').innerHTML = '';
          return;
        }
        $('#lcSin').innerHTML = '';
        var o = L().opcionesDe(campo, campo.opciones);
        usuario = Object.assign({}, o.estaciones || {});
        $('#lcUa').value = o.unidadAngulos || 'gms';
        $('#lcVert').value = o.vertical || campo.vertical || 'cenital';
        $('#lcK').value = o.k == null ? '' : o.k.toFixed(2);
        if ($('#lcK').value === '' && o.k != null) $('#lcK').value = '0.13';   // un k que no está en la lista
        $('#lcEsc').value = o.escala && o.escala !== 1 ? String(o.escala) : '';
        $('#lcPref').value = o.preferir === 'calculadas' ? 'calculadas' : 'archivo';
        var cuenta = { est: 0, obs: 0, pto: 0 };
        campo.registros.forEach(function (r) { if (r.t in cuenta) cuenta[r.t]++; });
        $('#lcArchivo').innerHTML = U.leido('Archivo ' + esc(campo.fmt) + ': ' + cuantos(cuenta.est, 'estación', 'estaciones') + ', ' + cuantos(cuenta.obs, 'medida', 'medidas') + ' y ' + cuantos(cuenta.pto, 'punto', 'puntos') + ' con coordenadas' +
          (campo.unidad ? ' · distancias en ' + ({ m: 'metros', ft: 'pies', usft: 'pies de EE. UU.' }[campo.unidad] || campo.unidad) : '') +
          (campo.uaDudosa ? ' · <b>el archivo no dice si los ángulos son decimales o GGG.MMSS: revísalo</b>' : ''));
        calcular();
      }

      function unidadLargo() { return !campo.unidad || campo.unidad === 'm' ? 'm' : 'pies'; }
      function dif(v) { return v == null || !Number.isFinite(v) ? '—' : (v >= 0 ? '+' : '') + v.toFixed(3); }

      function pintarEstaciones(r) {
        var tb = $('#lcEst'); tb.innerHTML = '';
        r.estaciones.forEach(function (e, i) {
          var tr = document.createElement('tr');
          var propia = usuario[e.p];
          var celda = function (k, v) {
            if (e.falta || (propia && e.origen === 'usuario')) {
              return '<td><input data-est="' + esc(e.p) + '" data-k="' + k + '" aria-label="' + ({ n: 'Norte', e: 'Este', z: 'Elevación' })[k] + ' de la estación ' + esc(e.p) + '" inputmode="decimal" placeholder="' + (k === 'z' ? 'opcional' : '0.000') + '" value="' +
                (propia && Number.isFinite(propia[k]) ? propia[k] : '') + '"></td>';
            }
            return '<td translate="no">' + f3(v) + '</td>';
          };
          var ori = e.falta ? '—' : e.origenAz === 'circulo' ? 'Círculo orientado (Hz = azimut)'
            : 'A ' + esc(e.ref || '(azimut)') + ': ' + C.angulos.formatearAngulo(e.azRef) + (e.origenAz === 'coordenadas' ? ' <small>de coordenadas</small>' : ' <small>del archivo</small>');
          tr.innerHTML = '<td>' + esc(e.p || '(sin nombre ' + (i + 1) + ')') + '</td>' + celda('n', e.n) + celda('e', e.e) + celda('z', e.z) +
            '<td translate="no">' + (Number.isFinite(e.ai) ? f3(e.ai) : '—') + '</td><td translate="no">' + ori + '</td><td>' + e.radiados + '</td>';
          tb.appendChild(tr);
        });
        tb.querySelectorAll('input').forEach(function (inp) {
          inp.addEventListener('input', function () {
            var p = inp.getAttribute('data-est'), k = inp.getAttribute('data-k');
            usuario[p] = usuario[p] || {};
            usuario[p][k] = U.leerNumero(inp.value);
            if (!Number.isFinite(usuario[p].n) || !Number.isFinite(usuario[p].e)) { calcular(true); return; }
            calcular(true);
          });
        });
      }

      function calcular(sinPintarEstaciones) {
        if (!campo) return;
        var op = leerOpciones(), r;
        try { r = L().procesar(registrosCon(op.vertical), op); }
        catch (e) { $('#lcRes').innerHTML = U.nota(esc(e.message), true); return; }
        // para estaciones sin coordenadas, guardar solo las completas
        var est = {};
        Object.keys(usuario).forEach(function (p) { if (Number.isFinite(usuario[p].n) && Number.isFinite(usuario[p].e)) est[p] = usuario[p]; });
        op.estaciones = est;
        if (!sinPintarEstaciones) pintarEstaciones(r);
        ultimo = { r: r, op: op };

        var tol = U.leerNumero($('#lcTol').value); if (!Number.isFinite(tol) || tol <= 0) tol = 0.02;
        var u = unidadLargo();
        var calc = r.pts.filter(function (p) { return p.calc; }).length;
        var maxC = r.comprobaciones.reduce(function (m, c) { return Math.max(m, c.dPos, Math.abs(c.dZ || 0)); }, 0);
        var fuera = r.comprobaciones.filter(function (c) { return c.dPos > tol || Math.abs(c.dZ || 0) > tol; });
        var om = r.omitidas, sinCalc = om.sinEstacion + om.sinDistancia + om.sinNumero + om.sinAngulo;
        var detalle = [];
        if (om.sinEstacion) detalle.push(om.sinEstacion + ' de estaciones sin coordenadas');
        if (om.sinDistancia) detalle.push(om.sinDistancia + ' sin distancia');
        if (om.sinNumero) detalle.push(om.sinNumero + ' sin número de punto');
        if (om.sinAngulo) detalle.push(om.sinAngulo + ' sin ángulo');

        var tabla = '';
        if (r.comprobaciones.length) {
          tabla += '<p class="res-nota">Comprobaciones (medido − conocido, en ' + u + '):</p><div class="planilla"><table><thead><tr><th>Estación</th><th>Punto</th><th>Qué es</th>' +
            '<th>Distancia</th><th>Norte</th><th>Este</th><th>Posición</th><th>Elevación</th></tr></thead><tbody>' +
            r.comprobaciones.map(function (c) {
              var alto = c.dPos > tol || Math.abs(c.dZ || 0) > tol;
              return '<tr><td>' + esc(c.est) + '</td><td>' + esc(c.p) + '</td><td>' + TIPO[c.tipo] + '</td><td>' + dif(c.dDist) + '</td><td>' + dif(c.dN) + '</td><td>' + dif(c.dE) +
                '</td><td class="' + (alto ? 'tr-res alto' : '') + '">' + c.dPos.toFixed(3) + '</td><td class="' + (alto && Math.abs(c.dZ || 0) > tol ? 'tr-res alto' : '') + '">' + dif(c.dZ) + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        }
        if (r.equipo.puntos.length) {
          var peores = r.equipo.puntos.slice().sort(function (a, b) { return Math.max(b.dPos, Math.abs(b.dZ || 0)) - Math.max(a.dPos, Math.abs(a.dZ || 0)); }).slice(0, 10);
          tabla += '<p class="res-nota">Calculado aquí − calculado por el equipo (los ' + peores.length + ' con más diferencia, en ' + u + '):</p><div class="planilla"><table><thead><tr><th>Punto</th><th>Norte</th><th>Este</th><th>Posición</th><th>Elevación</th></tr></thead><tbody>' +
            peores.map(function (d) { return '<tr><td>' + esc(d.p) + '</td><td>' + dif(d.dN) + '</td><td>' + dif(d.dE) + '</td><td>' + d.dPos.toFixed(3) + '</td><td>' + dif(d.dZ) + '</td></tr>'; }).join('') +
            '</tbody></table></div>';
        }

        var notas = r.avisos.slice();
        if (fuera.length) notas.unshift('Comprobaciones fuera de tolerancia (' + tol.toFixed(3) + ' ' + u + ') en: ' + fuera.map(function (c) { return c.p + ' desde ' + c.est; }).join(', ') + '. Revisa la altura de prisma, la orientación o el punto.');
        if (r.equipo.maxima != null && r.equipo.maxima > 0.002) notas.push('Lo calculado aquí no coincide con lo que calculó el equipo (hasta ' + r.equipo.maxima.toFixed(3) + ' ' + u + '): revisa la curvatura y refracción, el factor de escala o las alturas.');

        $('#lcRes').innerHTML = U.resultado({
          titulo: 'Resultado · libreta de campo',
          boton: '<span class="actions"><button type="button" id="lcCopiar">Copiar reporte</button><button type="button" class="primary" id="lcAplicar">Cambiar la libreta por esto</button></span>',
          nota: notas.map(esc).join(' '),
          notaError: fuera.length > 0 || r.estaciones.some(function (e) { return e.falta; }),
          principales:
            U.celda('Puntos calculados', String(calc) + '<small>de ' + r.pts.length + ' en la libreta</small>', 'big') +
            U.celda('Estaciones', r.estaciones.filter(function (e) { return !e.falta; }).length + ' de ' + r.estaciones.length, 'big') +
            U.celda('Comprobación', r.comprobaciones.length ? maxC.toFixed(3) + '<small>la mayor diferencia, ' + u + '</small>' : '—<small>sin puntos de comprobación</small>', 'big'),
          secundarias:
            (r.equipo.maxima != null ? U.celda('Contra el equipo', r.equipo.maxima.toFixed(3) + '<small>diferencia máxima, ' + u + ' · ' + r.equipo.puntos.length + ' puntos</small>') : '') +
            (sinCalc ? U.celda('Medidas sin calcular', String(sinCalc) + '<small>' + detalle.join(', ') + '</small>') : ''),
          extra: tabla
        });
        $('#lcCopiar').addEventListener('click', function () { U.copiar(reporte(r, op)); });
        $('#lcAplicar').addEventListener('click', function () {
          var nuevo = Object.assign({}, campo, { opciones: op });
          if (op.vertical !== campo.vertical) { nuevo = Object.assign({}, registrosCon(op.vertical), { opciones: op }); nuevo.vertical = op.vertical; }
          firma = JSON.stringify([nuevo.fmt, nuevo.registros.length, nuevo.opciones]);
          campo = nuevo;
          B().aplicarCampo(nuevo, r.pts.map(function (p) { return Object.assign({}, p); }), 'Libreta recalculada: ' + r.pts.length + ' puntos', L().resumen(nuevo, r));
        });
      }

      function reporte(r, op) {
        var u = unidadLargo(), A = C.angulos, l = [];
        l.push('Libreta de campo · ' + campo.fmt);
        l.push('Angulos: ' + L().NOMBRE_UA[op.unidadAngulos] + ' · vertical ' + (op.vertical === 'altura' ? 'de altura' : 'cenital') +
          ' · curvatura y refraccion: ' + (op.k == null ? 'no' : 'k = ' + op.k) + ' · factor de escala ' + op.escala);
        l.push('');
        l.push(['Estacion', 'Norte', 'Este', 'Elevacion', 'Aparato', 'Punto atras', 'Azimut atras', 'Puntos'].join('\t'));
        r.estaciones.forEach(function (e) {
          l.push([e.p, f3(e.n), f3(e.e), f3(e.z), f3(e.ai), e.ref || '', e.azRef == null ? '' : A.formatearAngulo(e.azRef), e.radiados].join('\t'));
        });
        if (r.comprobaciones.length) {
          l.push(''); l.push('Comprobaciones (medido - conocido, ' + u + ')');
          l.push(['Estacion', 'Punto', 'Tipo', 'Distancia', 'Norte', 'Este', 'Posicion', 'Elevacion'].join('\t'));
          r.comprobaciones.forEach(function (c) { l.push([c.est, c.p, TIPO[c.tipo], dif(c.dDist), dif(c.dN), dif(c.dE), c.dPos.toFixed(3), dif(c.dZ)].join('\t')); });
        }
        if (r.equipo.maxima != null) { l.push(''); l.push('Diferencia maxima contra lo que calculo el equipo: ' + r.equipo.maxima.toFixed(3) + ' ' + u); }
        if (r.avisos.length) { l.push(''); r.avisos.forEach(function (a) { l.push(a); }); }
        return l.join('\n');
      }

      ['#lcUa', '#lcVert', '#lcK', '#lcPref'].forEach(function (s) { $(s).addEventListener('change', function () { calcular(); }); });
      ['#lcEsc', '#lcTol'].forEach(function (s) { $(s).addEventListener('input', function () { calcular(true); }); });
      document.addEventListener('bajada:puntos', cargar);
      cargar();
    }
  });
})();
