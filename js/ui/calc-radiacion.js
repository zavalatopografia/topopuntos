/* Menú Cálculos · pestaña Radiación (solo interfaz; la fórmula está en js/cogo/radiacion.js) */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO;
  var $ = U.$, f3 = U.f3;

  U.registrar({
    id: 'radiacion',
    titulo: 'Radiación',
    html:
      U.nota('Coordenadas de un punto nuevo a partir de una estación, una dirección y una distancia.') +
      '<div class="calc-pts">' +
        U.campoPunto('radE', 'Estación', true) +
        '<fieldset><legend>Dirección</legend>' +
          '<div class="setup wide"><label>¿Cómo conoces la dirección?<select id="radModo">' +
            '<option value="directo">Tengo el azimut o el rumbo</option>' +
            '<option value="ref">Ángulo medido desde un punto de referencia</option>' +
          '</select></label></div>' +
          '<div class="setup wide" id="radDirecto"><label>Azimut o rumbo al punto<input id="radAz" autocomplete="off" placeholder="123 45 30  ·  S 56 14 30 E"></label></div>' +
          '<div id="radRef" hidden>' +
            '<div class="setup wide"><label>Punto de referencia (atrás)<select id="radRsel"></select></label></div>' +
            '<div class="setup"><label>Norte (Y)<input id="radRn" inputmode="decimal" placeholder="0.000"></label>' +
            '<label>Este (X)<input id="radRe" inputmode="decimal" placeholder="0.000"></label></div>' +
            '<div class="setup wide"><label>Ángulo horizontal medido (horario, desde la referencia)<input id="radAng" autocomplete="off" placeholder="90 00 00"></label></div>' +
          '</div>' +
          '<div id="radDirEco"></div>' +
        '</fieldset>' +
      '</div>' +
      '<fieldset class="calc-wide"><legend>Distancia</legend>' +
        '<div class="setup">' +
          '<label>Tipo<select id="radTipo"><option value="h">Horizontal</option><option value="i">Inclinada</option></select></label>' +
          '<label>Distancia (m)<input id="radDist" inputmode="decimal" placeholder="0.000"></label>' +
          '<label class="soloInc" hidden>Ángulo cenital<input id="radCen" autocomplete="off" placeholder="90 00 00"></label>' +
          '<label class="soloInc" hidden>Altura de aparato (m)<input id="radAI" inputmode="decimal" placeholder="1.500"></label>' +
          '<label class="soloInc" hidden>Altura de prisma (m)<input id="radAP" inputmode="decimal" placeholder="1.500"></label>' +
        '</div>' +
      '</fieldset>' +
      '<div id="radRes" aria-live="polite"></div>' +
      '<fieldset class="calc-wide" id="radAdd" data-fuera-del-reporte hidden><legend>Agregar a la libreta</legend>' +
        '<div class="setup"><label>Número de punto<input id="radNum" inputmode="numeric"></label>' +
        '<label>Descripción<input id="radDesc" placeholder="Ej. ESQ, POSTE, TN"></label></div>' +
        '<div class="actions" style="margin-top:10px"><button type="button" class="primary" id="radAgregar">Agregar a la libreta</button></div>' +
      '</fieldset>',
    iniciar: function () {
      var E = U.enlazarPunto('radE', calcular);
      var Rf = U.enlazarPunto('radR', calcular);
      var ultimo = null, texto = '';

      function leerDireccion() {
        if ($('#radModo').value === 'directo') {
          var t = $('#radAz').value;
          if (!t.trim()) return { az: NaN, msg: '' };
          var az = C.rumboAzimut.leerDireccion(t);
          return Number.isFinite(az) ? { az: az } : { az: NaN, msg: 'No entiendo esa dirección. Escribe un azimut (123 45 30) o un rumbo (S 56 14 30 E).', error: true };
        }
        var est = E.leer(), ref = Rf.leer(), tAng = $('#radAng').value;
        if (![est.n, est.e, ref.n, ref.e].every(Number.isFinite) || !tAng.trim()) return { az: NaN, msg: '' };
        var ang = C.angulos.leerAnguloMedido(tAng);
        if (!Number.isFinite(ang)) return { az: NaN, msg: 'No entiendo el ángulo horizontal. Ejemplo: 90 00 00.', error: true };
        var inv = C.inversa.inversa(est, ref);
        if (inv.mismoPunto) return { az: NaN, msg: 'La referencia no puede ser la misma estación.', error: true };
        return { az: C.radiacion.azimutPorReferencia(inv.azimut, ang), azRef: inv.azimut };
      }

      function calcular() {
        var caja = $('#radRes');
        var inc = $('#radTipo').value === 'i';
        document.querySelectorAll('#panel-radiacion .soloInc').forEach(function (el) { el.hidden = !inc; });
        $('#radDirecto').hidden = $('#radModo').value !== 'directo';
        $('#radRef').hidden = $('#radModo').value === 'directo';
        $('#radAdd').hidden = true;
        ultimo = null;

        var d = leerDireccion();
        $('#radDirEco').innerHTML = Number.isFinite(d.az)
          ? U.leido((d.azRef != null ? 'Azimut a la referencia ' + C.angulos.formatearAngulo(d.azRef) + ' · ' : '') +
              'Azimut al punto ' + C.angulos.formatearAngulo(d.az) + ' · Rumbo ' + C.rumboAzimut.formatearRumbo(C.rumboAzimut.azimutARumbo(d.az)))
          : (d.msg ? U.nota(d.msg, d.error) : '');

        var est = E.leer(), dist = U.leerNumero($('#radDist').value);
        if (![est.n, est.e].every(Number.isFinite) || !Number.isFinite(d.az) || !Number.isFinite(dist)) {
          caja.innerHTML = U.nota('Falta la estación, la dirección o la distancia.');
          return;
        }
        var hz = dist, dz;
        try {
          if (inc) {
            var cen = C.angulos.leerAnguloMedido($('#radCen').value);
            if (!Number.isFinite(cen)) { caja.innerHTML = U.nota('Escribe el ángulo cenital (90 00 00 es horizontal).'); return; }
            var red = C.radiacion.reducirDistancia(dist, cen, U.leerNumero($('#radAI').value), U.leerNumero($('#radAP').value));
            hz = red.horizontal; dz = red.desnivel;
          }
          ultimo = C.radiacion.radiacion(est, d.az, hz, dz);
        } catch (e) { caja.innerHTML = U.nota(U.esc(e.message), true); return; }

        caja.innerHTML = U.resultado({
          titulo: 'Resultado · punto radiado',
          boton: '<button type="button" id="radCopy">Copiar</button>',
          nota: inc && est.z == null ? 'Para calcular la elevación, escribe la elevación de la estación.' : '',
          principales:
            U.celda('Norte (Y)', f3(ultimo.n), 'big') +
            U.celda('Este (X)', f3(ultimo.e), 'big') +
            (ultimo.z != null ? U.celda('Elevación', f3(ultimo.z), 'big') : ''),
          secundarias: inc ? U.celda('Distancia horizontal', f3(hz) + ' m') + U.celda('Desnivel', f3(dz) + ' m') : ''
        });
        $('#radCopy').addEventListener('click', function () { U.copiar(texto); });
        texto = 'Radiación desde el ' + E.nombre('estación') + '\nAzimut: ' + C.angulos.formatearAngulo(d.az) +
          '\nDistancia horizontal: ' + f3(hz) + ' m\nNorte: ' + f3(ultimo.n) + '\nEste: ' + f3(ultimo.e) +
          (ultimo.z != null ? '\nElevación: ' + f3(ultimo.z) : '');
        $('#radAdd').hidden = false;
        if (!$('#radNum').value) $('#radNum').value = U.siguienteNumero();
      }

      ['radModo', 'radTipo'].forEach(function (id) { $('#' + id).addEventListener('change', calcular); });
      ['radAz', 'radAng', 'radDist', 'radCen', 'radAI', 'radAP'].forEach(function (id) { $('#' + id).addEventListener('input', calcular); });
      $('#radAgregar').addEventListener('click', function () {
        if (!ultimo) return;
        var p = { p: $('#radNum').value, n: ultimo.n, e: ultimo.e, z: ultimo.z, d: $('#radDesc').value.trim() };
        if (U.agregarALibreta(p)) { $('#radNum').value = U.siguienteNumero(); $('#radDesc').value = ''; }
      });
      calcular();
    }
  });
})();
