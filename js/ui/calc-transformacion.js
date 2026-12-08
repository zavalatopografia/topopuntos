/* Menú Cálculos · pestaña Transformación (solo interfaz; fórmulas en js/cogo/transformacion.js y js/cogo/utm.js) */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, T = C.transformacion, A = C.angulos;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-transformacion';
  var LIMITE = 0.10; // m: arriba de esto se avisa (como Trimble Business Center)

  function f4(v) { return Number.isFinite(v) ? v.toFixed(4) : '—'; }
  function ppm(f) { return ((f - 1) * 1e6).toFixed(2) + ' ppm'; }

  U.registrar({
    id: 'transformacion',
    titulo: 'Transformación',
    html:
      '<div class="setup" style="max-width:480px"><label>Qué quieres hacer<select id="trModo">' +
        '<option value="helmert">Pasar de un sistema a otro con puntos de control</option>' +
        '<option value="factor">Factor de escala combinado (terreno ↔ cuadrícula)</option>' +
      '</select></label></div>' +

      /* ---------- Helmert ---------- */
      '<div id="trHelmert">' +
        U.nota('Elige puntos de tu libreta (por ejemplo, en coordenadas arbitrarias como 1000, 1000) y escribe sus coordenadas en el otro sistema (por ejemplo, UTM). ' +
          'La app calcula escala, giro y traslación por mínimos cuadrados (Helmert 2D) y puede pasar toda la libreta. Usa 3 o más puntos para poder detectar errores.') +
        '<fieldset class="calc-wide"><legend>Puntos de control</legend>' +
          '<div class="registro"><table><thead><tr><th>Punto de la libreta</th><th>Norte en el otro sistema</th><th>Este en el otro sistema</th><th>Usar</th><th>Residuo</th><th></th></tr></thead>' +
          '<tbody id="trFilas"></tbody></table></div>' +
          '<div class="actions" style="margin-top:10px"><button type="button" id="trMas">Agregar punto de control</button></div>' +
          '<div class="setup" style="margin-top:10px"><label>Tipo de ajuste<select id="trEscala">' +
            '<option value="si">Con escala (4 parámetros)</option><option value="no">Sin escala (solo giro y traslación)</option>' +
          '</select></label></div>' +
        '</fieldset>' +
        '<div id="trRes" aria-live="polite"></div>' +
      '</div>' +

      /* ---------- factor combinado ---------- */
      '<div id="trFactor" hidden>' +
        U.nota('El factor combinado es el factor de escala de la cuadrícula (UTM) por el factor de elevación R/(R+h). Distancia de terreno × factor = distancia en cuadrícula.') +
        '<div class="calc-pts">' +
          '<fieldset><legend>Punto (en UTM)</legend>' +
            '<div class="setup wide"><label>Punto de la libreta<select id="fcPsel"></select></label></div>' +
            '<div class="setup">' +
              '<label>Norte (Y)<input id="fcPn" inputmode="decimal" placeholder="0.000"></label>' +
              '<label>Este (X)<input id="fcPe" inputmode="decimal" placeholder="0.000"></label>' +
              '<label>Zona<input id="fcZona" autocomplete="off" placeholder="15N"></label>' +
              '<label>Elevación (m)<input id="fcH" inputmode="decimal" placeholder="2150"></label>' +
              '<label>Ondulación del geoide N (m, opcional)<input id="fcN" inputmode="decimal" placeholder="0"></label>' +
            '</div><p class="datos-leidos" style="margin-top:8px">La altura que va en la fórmula es sobre el elipsoide: elevación + ondulación del geoide. ' +
              'Si no la sabes, déjala en 0: el error suele ser de pocas partes por millón.</p></fieldset>' +
          '<fieldset><legend>Convertir una distancia</legend><div class="setup">' +
            '<label>Distancia (m)<input id="fcDist" inputmode="decimal" placeholder="100.000"></label>' +
            '<label>Es una distancia de<select id="fcTipo"><option value="terreno">Terreno (medida)</option><option value="cuadricula">Cuadrícula (UTM)</option></select></label>' +
          '</div><div id="fcDistRes"></div></fieldset>' +
        '</div>' +
        '<div id="fcRes" aria-live="polite"></div>' +
      '</div>',
    iniciar: function () {
      var guardado = {};
      try { guardado = JSON.parse(localStorage.getItem(CLAVE) || '{}'); } catch (e) { guardado = {}; }
      var ultimo = null, ultimoFactor = null;
      function guardar() {
        var d = { modo: $('#trModo').value, escala: $('#trEscala').value, filas: leerFilas(),
          zona: $('#fcZona').value, h: $('#fcH').value, N: $('#fcN').value };
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }

      /* ---------- filas de puntos de control ---------- */
      function opciones(sel) {
        return '<option value="">Elige…</option>' + U.puntos().map(function (p) {
          var v = esc(p.p); return '<option value="' + v + '"' + (String(p.p) === sel ? ' selected' : '') + '>' + v + (p.d ? ' · ' + esc(p.d) : '') + '</option>';
        }).join('');
      }
      function filaHtml(f, i) {
        return '<tr data-i="' + i + '"><td><select data-c="p">' + opciones(f.p) + '</select></td>' +
          '<td><input data-c="n" inputmode="decimal" value="' + esc(f.n || '') + '" placeholder="0.000"></td>' +
          '<td><input data-c="e" inputmode="decimal" value="' + esc(f.e || '') + '" placeholder="0.000"></td>' +
          '<td><input type="checkbox" data-c="usar"' + (f.usar === false ? '' : ' checked') + ' aria-label="Usar este punto"></td>' +
          '<td class="tr-res"></td><td><button class="del" type="button" data-quitar="' + i + '" aria-label="Quitar">×</button></td></tr>';
      }
      function leerFilas() {
        return Array.prototype.map.call(document.querySelectorAll('#trFilas tr'), function (tr) {
          return { p: tr.querySelector('[data-c="p"]').value, n: tr.querySelector('[data-c="n"]').value,
            e: tr.querySelector('[data-c="e"]').value, usar: tr.querySelector('[data-c="usar"]').checked };
        });
      }
      function ponerFilas(filas) { $('#trFilas').innerHTML = filas.map(filaHtml).join(''); }

      /* ---------- Helmert ---------- */
      function calcularHelmert() {
        var caja = $('#trRes');
        caja.innerHTML = ''; ultimo = null;
        document.querySelectorAll('#trFilas .tr-res').forEach(function (td) { td.textContent = ''; td.className = 'tr-res'; });
        var porNombre = {};
        U.puntos().forEach(function (p) { porNombre[String(p.p)] = p; });
        var filas = leerFilas(), pares = [], trs = document.querySelectorAll('#trFilas tr'), indices = [];
        filas.forEach(function (f, i) {
          var o = porNombre[f.p], n = U.leerNumero(f.n), e = U.leerNumero(f.e);
          if (o && Number.isFinite(n) && Number.isFinite(e)) { pares.push({ origen: { n: o.n, e: o.e }, destino: { n: n, e: e }, usar: f.usar }); indices.push(i); }
        });
        if (pares.filter(function (p) { return p.usar !== false; }).length < 2) {
          caja.innerHTML = U.nota('Agrega al menos 2 puntos de control: elige el punto de la libreta y escribe sus coordenadas en el otro sistema.'); return;
        }
        var r;
        try { r = T.helmert2D(pares, { escala: $('#trEscala').value === 'si' }); } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        ultimo = r;
        var altos = [];
        r.residuos.forEach(function (x, k) {
          var td = trs[indices[k]].querySelector('.tr-res');
          td.textContent = f4(x.d) + ' m' + (x.usado ? '' : ' (no usado)');
          if (x.d > LIMITE) { td.className = 'tr-res alto'; if (x.usado) altos.push(filas[indices[k]].p); } // el desmarcado se ve en rojo, pero ya no se avisa
        });
        var giro = r.giro;
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · Helmert 2D con ' + r.usados + ' puntos' + ($('#trEscala').value === 'si' ? '' : ' (sin escala)'),
          boton: '<span class="actions"><button type="button" id="trCopiar">Copiar</button><button type="button" id="trAplicar">Transformar toda la libreta</button></span>',
          nota: altos.length ? 'Residuo mayor a ' + LIMITE.toFixed(2) + ' m en: ' + esc(altos.join(', ')) + '. Revisa ese punto (o desmárcalo en "Usar") antes de transformar.' :
            (r.usados === 2 ? 'Con 2 puntos el ajuste es exacto y no se pueden detectar errores. Con 3 o más puntos, los residuos te dicen si alguno está mal.' : ''),
          notaError: altos.length > 0,
          principales:
            U.celda('Escala', r.escala.toFixed(9) + '<small>' + ppm(r.escala) + '</small>', 'big') +
            U.celda('Giro', A.formatearAngulo(Math.abs(giro)) + '<small>' + (giro >= 0 ? 'horario' : 'antihorario') + '</small>', 'big') +
            U.celda('Error medio cuadrático', f4(r.emc) + ' m', 'big'),
          secundarias:
            U.celda('Traslación en Este', f4(r.tx) + ' m') + U.celda('Traslación en Norte', f4(r.ty) + ' m') +
            U.celda('Fórmula', 'E\' = a·E − b·N + tx<small>a = ' + r.a.toFixed(12) + ' · b = ' + r.b.toFixed(12) + '</small>')
        });
        $('#trCopiar').addEventListener('click', function () {
          U.copiar('Escala\t' + r.escala.toFixed(12) + '\nGiro\t' + A.formatearAngulo(Math.abs(giro), 4) + ' ' + (giro >= 0 ? 'horario' : 'antihorario') +
            '\nTraslacion Este\t' + r.tx.toFixed(6) + '\nTraslacion Norte\t' + r.ty.toFixed(6) + '\nEMC\t' + r.emc.toFixed(6) +
            '\na\t' + r.a.toFixed(15) + '\nb\t' + r.b.toFixed(15));
        });
        $('#trAplicar').addEventListener('click', function () {
          window.Bajada.transformarPuntos(function (p) { return ultimo.aplicar(p); }, 'Libreta transformada (' + U.puntos().length + ' puntos)');
        });
      }

      /* ---------- factor combinado ---------- */
      var P = U.enlazarPunto('fcP', calcularFactor);
      function calcularFactor() {
        var caja = $('#fcRes'), dist = $('#fcDistRes');
        caja.innerHTML = ''; dist.innerHTML = ''; ultimoFactor = null;
        var p = P.leer(), zz = C.utm.leerZona($('#fcZona').value), H = U.leerNumero($('#fcH').value);
        var Nn = U.leerNumero($('#fcN').value);
        if (![p.n, p.e].every(Number.isFinite) || !zz || !zz.hemisferio || !Number.isFinite(H)) {
          caja.innerHTML = U.nota('Escribe o elige el punto en UTM, su zona (por ejemplo 15N) y su elevación.'); return;
        }
        var g, fe, csf;
        try {
          g = C.utm.utmAGeograficas(p.e, p.n, zz.zona, zz.hemisferio);
          fe = T.factorElevacion(H + (Number.isFinite(Nn) ? Nn : 0), { lat: g.lat });
          csf = T.factorCombinado(g.factorEscala, fe);
        } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        ultimoFactor = { csf: csf, base: { n: p.n, e: p.e } };
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · factores en el punto',
          boton: '<span class="actions"><button type="button" id="fcTerreno">Pasar la libreta a coordenadas de terreno</button></span>',
          principales:
            U.celda('Factor combinado', csf.toFixed(9) + '<small>' + ppm(csf) + '</small>', 'big') +
            U.celda('Factor de cuadrícula (UTM)', g.factorEscala.toFixed(9), 'big') +
            U.celda('Factor de elevación', fe.toFixed(9), 'big'),
          secundarias: U.celda('En 1 km', 'terreno 1000.000 m → cuadrícula ' + (1000 * csf).toFixed(3) + ' m') +
            U.celda('Radio usado', f3(C.transformacion.radioGauss(g.lat)) + ' m<small>radio medio a ' + g.lat.toFixed(4) + '° de latitud</small>')
        });
        $('#fcTerreno').addEventListener('click', function () {
          var f = 1 / ultimoFactor.csf, base = ultimoFactor.base;
          window.Bajada.transformarPuntos(function (q) { return T.escalarDesdeBase(q, base, f); },
            'Libreta en coordenadas de terreno (factor ' + f.toFixed(9) + ' desde el punto base)');
        });
        var d = U.leerNumero($('#fcDist').value);
        if (Number.isFinite(d)) {
          var terreno = $('#fcTipo').value === 'terreno';
          dist.innerHTML = U.resultado({ principales: terreno
            ? U.celda('En cuadrícula', f4(d * csf) + ' m', 'big')
            : U.celda('En terreno', f4(d / csf) + ' m', 'big') });
        }
      }

      function calcular() {
        guardar();
        var helm = $('#trModo').value === 'helmert';
        $('#trHelmert').hidden = !helm; $('#trFactor').hidden = helm;
        if (helm) calcularHelmert(); else calcularFactor();
      }

      /* ---------- eventos ---------- */
      $('#trModo').addEventListener('change', calcular);
      $('#trEscala').addEventListener('change', calcular);
      $('#trFilas').addEventListener('input', calcular);
      $('#trFilas').addEventListener('change', calcular);
      $('#trFilas').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-quitar]'); if (!b) return;
        var f = leerFilas(); f.splice(+b.dataset.quitar, 1); ponerFilas(f); calcular();
      });
      $('#trMas').addEventListener('click', function () { var f = leerFilas(); f.push({ p: '', n: '', e: '', usar: true }); ponerFilas(f); calcular(); });
      ['fcZona', 'fcH', 'fcN', 'fcDist'].forEach(function (id) { $('#' + id).addEventListener('input', calcular); });
      $('#fcTipo').addEventListener('change', calcular);
      document.addEventListener('bajada:puntos', function () {
        if ($('#panel-transformacion').hidden) return;
        var f = leerFilas(); ponerFilas(f); calcular(); // las listas de puntos se actualizan con la libreta
      });

      $('#trModo').value = guardado.modo || 'helmert';
      $('#trEscala').value = guardado.escala || 'si';
      $('#fcZona').value = guardado.zona || ''; $('#fcH').value = guardado.h || ''; $('#fcN').value = guardado.N || '';
      ponerFilas(guardado.filas && guardado.filas.length ? guardado.filas : [{ p: '', n: '', e: '', usar: true }, { p: '', n: '', e: '', usar: true }, { p: '', n: '', e: '', usar: true }]);
      calcular();
    }
  });
})();
