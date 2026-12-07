/* Menú Cálculos · pestaña Rumbo ↔ Azimut (solo interfaz; la fórmula está en js/cogo/rumbo-azimut.js) */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO;
  var $ = U.$, A = C.angulos, R = C.rumboAzimut;

  U.registrar({
    id: 'rumbo',
    titulo: 'Rumbo ↔ Azimut',
    html:
      '<div class="calc-pts">' +
        '<div><fieldset><legend>Azimut → Rumbo</legend>' +
          '<div class="setup wide"><label>Azimut<input id="azIn" autocomplete="off" placeholder="123°45\'30&quot;  ·  123 45 30  ·  123.7583"></label></div>' +
          '<div id="azLeido"></div></fieldset>' +
          '<div id="azRes" aria-live="polite"></div></div>' +
        '<div><fieldset><legend>Rumbo → Azimut</legend>' +
          '<div class="setup wide"><label>Rumbo<input id="rbIn" autocomplete="off" autocapitalize="characters" placeholder="N 36°52\'11.63&quot; E  ·  S 45 30 15 W"></label></div>' +
          '<div id="rbLeido"></div></fieldset>' +
          '<div id="rbRes" aria-live="polite"></div></div>' +
      '</div>',
    iniciar: function () {
      // Las ayudas y "leído como" van dentro del cuadro de datos; el resultado, aparte debajo.
      function azARumbo() {
        var t = $('#azIn').value, caja = $('#azRes'), leido = $('#azLeido');
        caja.innerHTML = '';
        if (!t.trim()) { leido.innerHTML = U.nota('Escribe un azimut en grados, minutos y segundos (123°45\'30") o en grados decimales (123.7583).'); return; }
        var az = A.leerAnguloMedido(t);
        if (!Number.isFinite(az)) { leido.innerHTML = U.nota('No entiendo ese ángulo. Ejemplos: 123°45\'30", 123 45 30 o 123.7583. Minutos y segundos van de 0 a 59.', true); return; }
        var n = A.normalizarAzimut(az);
        leido.innerHTML = U.leido('Leído como ' + A.formatearAngulo(n) + ' (' + n.toFixed(6) + '°)' +
          (az < 0 || az >= 360 ? ' · equivalente entre 0° y 360°' : ''));
        caja.innerHTML = U.resultado({ principales: U.celda('Rumbo', R.formatearRumbo(R.azimutARumbo(az)), 'big') });
      }
      function rumboAAz() {
        var t = $('#rbIn').value, caja = $('#rbRes'), leido = $('#rbLeido');
        caja.innerHTML = '';
        if (!t.trim()) { leido.innerHTML = U.nota('Escribe el rumbo con N o S al inicio y E o W (u O) al final. Ejemplo: N 36°52\'11.63" E.'); return; }
        var rb = R.leerRumbo(t);
        if (!rb) { leido.innerHTML = U.nota('No entiendo ese rumbo. Debe empezar con N o S, terminar con E, W u O, y el ángulo ir de 0° a 90°. Ejemplo: S 45 30 15 W.', true); return; }
        var az = R.rumboAAzimut(rb);
        leido.innerHTML = U.leido('Leído como ' + R.formatearRumbo(rb));
        caja.innerHTML = U.resultado({ principales: U.celda('Azimut', A.formatearAngulo(az) + '<small>' + az.toFixed(6) + '°</small>', 'big') });
      }
      $('#azIn').addEventListener('input', azARumbo);
      $('#rbIn').addEventListener('input', rumboAAz);
      azARumbo(); rumboAAz();
    }
  });
})();
