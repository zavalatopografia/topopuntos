/* Menú Cálculos · pestaña GMS ↔ Decimal (solo interfaz; la fórmula está en js/cogo/angulos.js) */
(function () {
  'use strict';
  var U = window.CalcUI, A = window.COGO.angulos;
  var $ = U.$;

  U.registrar({
    id: 'gms',
    titulo: 'GMS ↔ Decimal',
    html:
      '<div class="calc-pts">' +
        '<div><fieldset><legend>Grados decimales → GMS</legend>' +
          '<div class="setup wide"><label>Grados decimales<input id="gdIn" inputmode="decimal" autocomplete="off" placeholder="123.758333"></label></div>' +
          '<div id="gdAyuda"></div></fieldset>' +
          '<div id="gdRes" aria-live="polite"></div></div>' +
        '<div><fieldset><legend>GMS → Grados decimales</legend>' +
          '<div class="setup">' +
            '<label>Grados<input id="gG" inputmode="numeric" placeholder="123"></label>' +
            '<label>Minutos<input id="gM" inputmode="numeric" placeholder="45"></label>' +
            '<label>Segundos<input id="gS" inputmode="decimal" placeholder="30.00"></label>' +
          '</div>' +
          '<div id="gmsAyuda"></div></fieldset>' +
          '<div id="gmsRes" aria-live="polite"></div></div>' +
      '</div>',
    iniciar: function () {
      // Ayudas y "leído como" dentro del cuadro de datos; el resultado, aparte debajo.
      function decAGms() {
        var t = $('#gdIn').value, caja = $('#gdRes'), ayuda = $('#gdAyuda');
        caja.innerHTML = ''; ayuda.innerHTML = '';
        if (!t.trim()) { ayuda.innerHTML = U.nota('Escribe el ángulo en grados decimales. Ejemplo: 123.758333'); return; }
        var v = U.leerNumero(t);
        if (!Number.isFinite(v)) { ayuda.innerHTML = U.nota('Escribe solo un número, con punto o coma decimal.', true); return; }
        caja.innerHTML = U.resultado({
          principales: U.celda('Grados, minutos y segundos', A.formatearGms(v), 'big') +
            U.celda('Con 4 decimales en segundos', A.formatearGms(v, 4), 'big')
        });
      }
      function gmsADec() {
        var caja = $('#gmsRes'), ayuda = $('#gmsAyuda');
        caja.innerHTML = ''; ayuda.innerHTML = '';
        var tg = $('#gG').value, tm = $('#gM').value, ts = $('#gS').value;
        if (!tg.trim() && !tm.trim() && !ts.trim()) { ayuda.innerHTML = U.nota('Escribe grados, minutos y segundos.'); return; }
        var g = tg.trim() ? U.leerNumero(tg) : 0, m = tm.trim() ? U.leerNumero(tm) : 0, s = ts.trim() ? U.leerNumero(ts) : 0;
        if (![g, m, s].every(Number.isFinite) || m < 0 || s < 0 || m >= 60 || s >= 60 || Math.floor(m) !== m || (Math.floor(g) !== g && (m || s))) {
          ayuda.innerHTML = U.nota('Revisa los datos: los minutos deben ser enteros de 0 a 59 y los segundos de 0 a menos de 60.', true);
          return;
        }
        var signo = /^\s*-/.test(tg) ? -1 : 1;
        var dec = A.gmsADecimal(g, m, s, signo);
        ayuda.innerHTML = U.leido('Leído como ' + A.formatearGms(dec));
        caja.innerHTML = U.resultado({ principales: U.celda('Grados decimales', dec.toFixed(8) + '°', 'big') });
      }
      $('#gdIn').addEventListener('input', decAGms);
      ['gG', 'gM', 'gS'].forEach(function (id) { $('#' + id).addEventListener('input', gmsADec); });
      decAGms(); gmsADec();
    }
  });
})();
