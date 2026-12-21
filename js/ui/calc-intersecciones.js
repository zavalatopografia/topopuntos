/* Menú Cálculos · pestaña Intersecciones (solo interfaz; las fórmulas están en js/cogo/intersecciones.js) */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO;
  var $ = U.$, f3 = U.f3;

  var TIPOS = {
    aa: { a: 'dir', b: 'dir', ayuda: 'Dos direcciones (azimut o rumbo): una desde A y otra desde B.' },
    dd: { a: 'dist', b: 'dist', ayuda: 'Dos distancias horizontales: una desde A y otra desde B. Puede haber dos soluciones.' },
    ad: { a: 'dir', b: 'dist', ayuda: 'Una dirección desde A y una distancia desde B. Puede haber dos soluciones.' }
  };

  U.registrar({
    id: 'intersecciones',
    titulo: 'Intersecciones',
    html:
      '<div class="setup wide"><label>Tipo de intersección<select id="ixTipo">' +
        '<option value="aa">Rumbo – rumbo (dos direcciones)</option>' +
        '<option value="dd">Distancia – distancia</option>' +
        '<option value="ad">Rumbo – distancia</option>' +
      '</select></label></div>' +
      '<p class="hint" id="ixAyuda"></p>' +
      '<div class="calc-pts">' +
        '<div>' + U.campoPunto('ixA', 'Punto A', false) +
          '<div class="setup wide"><label><span id="ixAlab"></span><input id="ixAval" autocomplete="off"></label></div></div>' +
        '<div>' + U.campoPunto('ixB', 'Punto B', false) +
          '<div class="setup wide"><label><span id="ixBlab"></span><input id="ixBval" autocomplete="off"></label></div></div>' +
      '</div>' +
      '<div id="ixRes" aria-live="polite"></div>' +
      '<fieldset class="calc-wide" id="ixAdd" data-fuera-del-reporte hidden><legend>Agregar a la libreta</legend>' +
        '<div class="setup"><label>Número de punto<input id="ixNum" inputmode="numeric"></label>' +
        '<label>Descripción<input id="ixDesc" placeholder="Ej. ESQ, MOJONERA"></label></div>' +
        '<p class="hint" style="margin-top:8px">Usa el botón "Agregar" de la solución que corresponda.</p>' +
      '</fieldset>',
    iniciar: function () {
      var A = U.enlazarPunto('ixA', calcular), B = U.enlazarPunto('ixB', calcular);
      var soluciones = [];

      function leerValor(id, clase, nombre) {
        var t = $('#' + id).value;
        if (!t.trim()) return { v: NaN };
        if (clase === 'dir') {
          var az = C.rumboAzimut.leerDireccion(t);
          return Number.isFinite(az) ? { v: az, eco: 'Az ' + C.angulos.formatearAngulo(az) } : { v: NaN, msg: 'No entiendo la dirección desde ' + nombre + '.' };
        }
        var d = U.leerNumero(t);
        return Number.isFinite(d) && d >= 0 ? { v: d } : { v: NaN, msg: 'La distancia desde ' + nombre + ' debe ser un número positivo.' };
      }

      function calcular() {
        var tipo = $('#ixTipo').value, cfg = TIPOS[tipo], caja = $('#ixRes');
        $('#ixAyuda').textContent = cfg.ayuda;
        $('#ixAlab').textContent = cfg.a === 'dir' ? 'Azimut o rumbo desde A' : 'Distancia desde A (m)';
        $('#ixBlab').textContent = cfg.b === 'dir' ? 'Azimut o rumbo desde B' : 'Distancia desde B (m)';
        $('#ixAval').placeholder = cfg.a === 'dir' ? '173 45 38.41  ·  S 6 14 21.59 E' : '0.000';
        $('#ixBval').placeholder = cfg.b === 'dir' ? '229 43 44.3  ·  S 49 43 44.3 W' : '0.000';
        $('#ixAval').inputMode = cfg.a === 'dir' ? 'text' : 'decimal';
        $('#ixBval').inputMode = cfg.b === 'dir' ? 'text' : 'decimal';
        $('#ixAdd').hidden = true;
        soluciones = [];

        var a = A.leer(), b = B.leer();
        var va = leerValor('ixAval', cfg.a, 'A'), vb = leerValor('ixBval', cfg.b, 'B');
        var errores = [va.msg, vb.msg].filter(Boolean);
        if (errores.length) { caja.innerHTML = U.nota(errores.join(' '), true); return; }
        if (![a.n, a.e, b.n, b.e, va.v, vb.v].every(Number.isFinite)) {
          caja.innerHTML = U.nota('Faltan las coordenadas de A y B o los datos de la intersección.');
          return;
        }
        var r;
        try {
          if (tipo === 'aa') r = C.intersecciones.azimutAzimut(a, va.v, b, vb.v);
          else if (tipo === 'dd') r = C.intersecciones.distanciaDistancia(a, va.v, b, vb.v);
          else r = C.intersecciones.azimutDistancia(a, va.v, b, vb.v);
        } catch (e) { caja.innerHTML = U.nota(U.esc(e.message), true); return; }
        if (!r.puntos.length) { caja.innerHTML = U.nota(U.esc(r.motivo), true); return; }

        soluciones = r.puntos;
        var eco = [va.eco ? 'Desde A: ' + va.eco : '', vb.eco ? 'Desde B: ' + vb.eco : ''].filter(Boolean).join(' · ');
        var html = eco ? U.leido(eco) : '';
        if (r.puntos.length > 1) html += U.nota('<b>Hay dos soluciones posibles.</b> Elige la que corresponda con tu croquis.');
        r.puntos.forEach(function (p, i) {
          var titulo = r.puntos.length > 1 ? 'Resultado · solución ' + (i + 1) : 'Resultado · punto de intersección';
          var det = '';
          if (p.lado && p.lado !== 'sobre la línea') det = 'A la ' + p.lado + ' de la línea A → B';
          if (p.distanciaA != null) {
            det = (p.distanciaA < 0 ? 'Queda detrás de A (en sentido contrario a la dirección), a ' : 'A ') + f3(Math.abs(p.distanciaA)) + ' m de A';
            if (p.distanciaB != null) det += p.distanciaB < 0 ? ' · queda detrás de B' : ' · a ' + f3(p.distanciaB) + ' m de B';
          }
          html += U.resultado({
            titulo: titulo,
            boton: '<button type="button" data-agregar="' + i + '">Agregar a la libreta</button>',
            nota: det,
            notaError: p.distanciaA < 0 || p.distanciaB < 0,
            principales: U.celda('Norte (Y)', f3(p.n), 'big') + U.celda('Este (X)', f3(p.e), 'big')
          });
        });
        caja.innerHTML = html;
        $('#ixAdd').hidden = false;
        if (!$('#ixNum').value) $('#ixNum').value = U.siguienteNumero();
      }

      $('#ixTipo').addEventListener('change', function () { $('#ixAval').value = ''; $('#ixBval').value = ''; calcular(); });
      ['ixAval', 'ixBval'].forEach(function (id) { $('#' + id).addEventListener('input', calcular); });
      $('#ixRes').addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-agregar]');
        if (!btn) return;
        var p = soluciones[+btn.dataset.agregar];
        if (p && U.agregarALibreta({ p: $('#ixNum').value, n: p.n, e: p.e, z: null, d: $('#ixDesc').value.trim() })) {
          $('#ixNum').value = U.siguienteNumero(); $('#ixDesc').value = '';
        }
      });
      calcular();
    }
  });
})();
