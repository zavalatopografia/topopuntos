/* Menú Cálculos · pestaña Curvas: horizontal (circular simple) y vertical (parábola). Fórmulas en js/cogo/curvas.js */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, K = C.curvas, A = C.angulos;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-curvas';
  var CAMPOS = ['cvTipo', 'cvModo', 'cvDelta', 'cvDato', 'cvValor', 'cvDef', 'cvBase', 'cvCadPI', 'cvFmt', 'cvCuerda',
    'vvCad', 'vvCota', 'vvP1', 'vvP2', 'vvL', 'vvInt'];

  function base() { return +$('#cvFmt').value || 1000; }
  function cad(m) { return K.formatearCadenamiento(m, base(), 2); }
  function cad3(m) { return K.formatearCadenamiento(m, base(), 3); }

  U.registrar({
    id: 'curvas',
    titulo: 'Curvas',
    html:
      '<div class="setup" style="max-width:420px"><label>Tipo de curva<select id="cvTipo">' +
        '<option value="h">Horizontal (circular simple)</option><option value="v">Vertical (parábola)</option>' +
      '</select></label></div>' +

      /* ---------- horizontal ---------- */
      '<div id="cvHoriz">' +
        U.nota('Elementos de la curva, cadenamientos de PC y PT y la tabla de trazo por deflexiones. Con tres puntos de la libreta también da las coordenadas.') +
        '<div class="setup"><label>Cómo se define<select id="cvModo">' +
          '<option value="puntos">Con tres puntos: atrás, PI y adelante</option><option value="delta">Con la deflexión Δ (sin coordenadas)</option>' +
        '</select></label></div>' +
        '<div class="calc-pts tres" id="cvPuntos">' +
          U.campoPunto('cvA', 'Punto atrás (tangente de entrada)', false) +
          U.campoPunto('cvP', 'PI (cruce de tangentes)', false) +
          U.campoPunto('cvB', 'Punto adelante (tangente de salida)', false) +
        '</div>' +
        '<fieldset class="calc-wide"><legend>Datos de la curva</legend><div class="setup">' +
          '<label id="cvDeltaLbl">Deflexión Δ<input id="cvDelta" autocomplete="off" placeholder="54 21 00"></label>' +
          '<label>Dato<select id="cvDato"><option value="radio">Radio</option><option value="grado">Grado de curvatura</option></select></label>' +
          '<label><span id="cvValorLbl">Radio (m)</span><input id="cvValor" autocomplete="off" inputmode="decimal" placeholder="163.702"></label>' +
          '<label class="soloGrado" hidden>Definición del grado<select id="cvDef"><option value="arco">Por arco</option><option value="cuerda">Por cuerda</option></select></label>' +
          '<label class="soloGrado" hidden>Longitud base (m)<input id="cvBase" inputmode="decimal" placeholder="20"></label>' +
          '<label>Cadenamiento del PI<input id="cvCadPI" autocomplete="off" placeholder="1+234.56"></label>' +
          '<label>Formato<select id="cvFmt"><option value="1000">km + m (1+234.56)</option><option value="100">Estaciones de 100 (12+34.56)</option></select></label>' +
          '<label>Cuerda de trazo<input id="cvCuerda" inputmode="decimal" placeholder="sugerida"></label>' +
        '</div><div id="cvLeido"></div>' +
        '<p class="datos-leidos" style="margin-top:8px">El grado de curvatura depende de cada país: en México se usa por arco de 20 m; en otros lugares, por cuerda o con otra longitud base. ' +
          'Si la cuerda de trazo se deja vacía, se sugiere 20, 10 o 5 m según el grado (regla de la SCT).</p></fieldset>' +
        '<div id="cvRes" aria-live="polite"></div>' +
      '</div>' +

      /* ---------- vertical ---------- */
      '<div id="cvVert" hidden>' +
        U.nota('Curva vertical parabólica simétrica: PCV, PTV, cotas de la rasante, valor K y punto más alto o más bajo.') +
        '<fieldset class="calc-wide"><legend>Datos de la curva</legend><div class="setup">' +
          '<label>Cadenamiento del PIV<input id="vvCad" autocomplete="off" placeholder="0+180.00"></label>' +
          '<label>Cota del PIV<input id="vvCota" inputmode="decimal" placeholder="1337.830"></label>' +
          '<label>Pendiente de entrada (%)<input id="vvP1" inputmode="decimal" placeholder="+7.4"></label>' +
          '<label>Pendiente de salida (%)<input id="vvP2" inputmode="decimal" placeholder="-8.2"></label>' +
          '<label>Longitud de la curva (m)<input id="vvL" inputmode="decimal" placeholder="130"></label>' +
          '<label>Estaciones cada (m)<input id="vvInt" inputmode="decimal" placeholder="20"></label>' +
        '</div><p class="datos-leidos" style="margin-top:8px">Pendiente de subida con signo +, de bajada con signo −, en porcentaje.</p></fieldset>' +
        '<div id="vvRes" aria-live="polite"></div>' +
      '</div>',
    iniciar: function () {
      var PA = U.enlazarPunto('cvA', calcular), PP = U.enlazarPunto('cvP', calcular), PB = U.enlazarPunto('cvB', calcular);
      var ultimaH = null, ultimaV = null;

      function guardar() {
        var d = {}; CAMPOS.forEach(function (id) { d[id] = $('#' + id).value; });
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }

      function calcular() {
        guardar();
        var vert = $('#cvTipo').value === 'v';
        $('#cvHoriz').hidden = vert; $('#cvVert').hidden = !vert;
        if (vert) calcularVertical(); else calcularHorizontal();
      }

      /* ---------- horizontal ---------- */
      function calcularHorizontal() {
        var caja = $('#cvRes'), leido = $('#cvLeido');
        caja.innerHTML = ''; leido.innerHTML = ''; ultimaH = null;
        var porPuntos = $('#cvModo').value === 'puntos';
        $('#cvPuntos').hidden = !porPuntos; $('#cvDeltaLbl').hidden = porPuntos;
        var porGrado = $('#cvDato').value === 'grado';
        $('#cvValorLbl').textContent = porGrado ? 'Grado de curvatura' : 'Radio (m)';
        $('#cvValor').placeholder = porGrado ? '7 00 00  ·  7.0' : '163.702';
        document.querySelectorAll('#cvHoriz .soloGrado').forEach(function (e) { e.hidden = !porGrado; });

        var opGrado = { definicion: $('#cvDef').value, base: U.leerNumero($('#cvBase').value) || 20 };
        var tv = $('#cvValor').value, radio = NaN, errores = [];
        if (tv.trim()) {
          if (porGrado) {
            var g = A.leerAngulo(tv);
            try { radio = K.radioDeGrado(g, opGrado); } catch (e) { errores.push(e.message); }
          } else radio = U.leerNumero(tv);
        }
        var tc = $('#cvCadPI').value, cadPI = tc.trim() ? K.leerCadenamiento(tc, base()) : undefined;
        if (tc.trim() && !Number.isFinite(cadPI)) errores.push('No entiendo el cadenamiento. Ejemplos: 1+234.56, K1+234.56, 1234.56.');
        var cuerda = U.leerNumero($('#cvCuerda').value);
        var datos = { radio: radio, cadPI: cadPI, cuerda: Number.isFinite(cuerda) ? cuerda : undefined, grado: opGrado };
        if (porGrado && Number.isFinite(radio)) leido.innerHTML = U.leido('Radio = ' + f3(radio) + ' m (grado por ' + opGrado.definicion + ' de ' + opGrado.base + ' m)');
        if (errores.length) { leido.innerHTML = U.nota(esc(errores.join(' ')), true); return; }

        var c;
        try {
          if (porPuntos) {
            var a = PA.leer(), p = PP.leer(), b = PB.leer();
            if (![a.n, a.e, p.n, p.e, b.n, b.e].every(Number.isFinite) || !Number.isFinite(radio)) {
              caja.innerHTML = U.nota('Elige o escribe los tres puntos (atrás, PI y adelante) y el radio o el grado.'); return;
            }
            datos.atras = a; datos.pi = p; datos.adelante = b;
            c = K.curvaPorPuntos(datos);
          } else {
            var td = $('#cvDelta').value;
            datos.delta = A.leerAngulo(td);
            if (!td.trim() || !Number.isFinite(datos.delta) || !Number.isFinite(radio)) {
              caja.innerHTML = U.nota('Escribe la deflexión Δ y el radio o el grado.'); return;
            }
            c = K.curvaCircular(datos);
          }
        } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        ultimaH = c;

        var conCoord = !!c.pc;
        var tabla = '<div class="planilla"><table><thead><tr><th>Estación</th><th>Punto</th><th>Cuerda</th><th>Deflexión</th>' +
          (conCoord ? '<th>Norte (Y)</th><th>Este (X)</th>' : '') + '</tr></thead><tbody>' +
          c.tabla.map(function (f) {
            return '<tr><td>' + cad(f.cad) + '</td><td>' + f.nombre + '</td><td>' + (f.cuerda ? f3(f.cuerda) : '') + '</td>' +
              '<td>' + A.formatearGms(f.deflexion) + '</td>' +
              (conCoord ? '<td class="coord">' + f3(f.n) + '</td><td class="coord">' + f3(f.e) + '</td>' : '') + '</tr>';
          }).join('') + '</tbody></table></div>';

        caja.innerHTML = U.resultado({
          titulo: 'Resultado · curva circular' + (c.sentido ? ' a la ' + c.sentido : ''),
          boton: '<span class="actions"><button type="button" id="cvCopiar">Copiar tabla</button>' +
            (conCoord ? '<button type="button" id="cvAgregar">Agregar PC, PT y estaciones a la libreta</button>' : '') + '</span>',
          principales:
            U.celda('Deflexión Δ', A.formatearGms(c.delta), 'big') +
            U.celda('Radio', f3(c.radio) + ' m<small>G = ' + A.formatearGms(c.grado) + ' (' + opGrado.definicion + ' ' + opGrado.base + ' m)</small>', 'big') +
            U.celda('Subtangente ST', f3(c.st) + ' m', 'big') +
            U.celda('Longitud de curva', f3(c.lc) + ' m', 'big'),
          secundarias:
            U.celda('PC', cad(c.cadPC) + (conCoord ? '<small>N ' + f3(c.pc.n) + ' · E ' + f3(c.pc.e) + '</small>' : '')) +
            U.celda('PT', cad(c.cadPT) + (conCoord ? '<small>N ' + f3(c.pt.n) + ' · E ' + f3(c.pt.e) + '</small>' : '')) +
            (conCoord ? U.celda('Centro', 'N ' + f3(c.centro.n) + '<small>E ' + f3(c.centro.e) + '</small>') : '') +
            U.celda('Cuerda larga', f3(c.cl) + ' m') + U.celda('Externa E', f3(c.externa) + ' m') +
            U.celda('Ordenada media M', f3(c.ordenadaMedia) + ' m') + U.celda('Cuerda de trazo', f3(c.cuerda) + ' m') +
            U.celda('Deflexión por metro', A.formatearGms(c.deflexionPorMetro)),
          extra: tabla
        });
        $('#cvCopiar').addEventListener('click', function () {
          U.copiar(['Estacion', 'Punto', 'Cuerda', 'Deflexion'].concat(conCoord ? ['Norte (Y)', 'Este (X)'] : []).join('\t') + '\n' +
            c.tabla.map(function (f) {
              return [cad3(f.cad), f.nombre, f.cuerda ? f.cuerda.toFixed(3) : '', A.formatearGms(f.deflexion)]
                .concat(conCoord ? [f.n.toFixed(3), f.e.toFixed(3)] : []).join('\t');
            }).join('\n') +
            '\n\nDelta\t' + A.formatearGms(c.delta) + '\nRadio\t' + c.radio.toFixed(3) + '\nST\t' + c.st.toFixed(3) +
            '\nLC\t' + c.lc.toFixed(3) + '\nCL\t' + c.cl.toFixed(3) + '\nE\t' + c.externa.toFixed(3) + '\nM\t' + c.ordenadaMedia.toFixed(3));
        });
        if (conCoord) $('#cvAgregar').addEventListener('click', function () {
          var n = 0;
          c.tabla.forEach(function (f) {
            var desc = f.nombre || 'CURVA ' + cad(f.cad);
            if (U.agregarALibreta({ p: U.siguienteNumero(), n: f.n, e: f.e, z: null, d: desc })) n++;
          });
          U.aviso(n + ' puntos de la curva agregados a la libreta');
        });
      }

      /* ---------- vertical ---------- */
      function calcularVertical() {
        var caja = $('#vvRes');
        caja.innerHTML = ''; ultimaV = null;
        var tc = $('#vvCad').value, cadPIV = K.leerCadenamiento(tc, base());
        var d = { cadPIV: cadPIV, cotaPIV: U.leerNumero($('#vvCota').value), p1: U.leerNumero($('#vvP1').value.replace(/^\+/, '')),
          p2: U.leerNumero($('#vvP2').value.replace(/^\+/, '')), longitud: U.leerNumero($('#vvL').value), intervalo: U.leerNumero($('#vvInt').value) || 20 };
        if (![d.cadPIV, d.cotaPIV, d.p1, d.p2, d.longitud].every(Number.isFinite)) {
          caja.innerHTML = U.nota(tc.trim() && !Number.isFinite(cadPIV) ? 'No entiendo el cadenamiento del PIV. Ejemplo: 0+180.00.' : 'Escribe el cadenamiento y la cota del PIV, las dos pendientes y la longitud de la curva.', tc.trim() && !Number.isFinite(cadPIV));
          return;
        }
        var v;
        try { v = K.curvaVertical(d); } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        ultimaV = v;
        var tabla = '<div class="planilla"><table><thead><tr><th>Estación</th><th>Punto</th><th>Cota en tangente</th><th>Corrección</th><th>Cota en la curva</th></tr></thead><tbody>' +
          v.tabla.map(function (f) {
            return '<tr><td>' + cad(f.cad) + '</td><td>' + f.nombre + '</td><td>' + f3(f.cotaTangente) + '</td><td>' + f3(f.correccion) +
              '</td><td class="coord">' + f3(f.cota) + '</td></tr>';
          }).join('') + '</tbody></table></div>';
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · curva vertical en ' + v.tipo,
          boton: '<button type="button" id="vvCopiar">Copiar tabla</button>',
          principales:
            U.celda('PCV', cad(v.cadPCV) + '<small>cota ' + f3(v.cotaPCV) + '</small>', 'big') +
            U.celda('PTV', cad(v.cadPTV) + '<small>cota ' + f3(v.cotaPTV) + '</small>', 'big') +
            U.celda(v.tipo === 'cresta' ? 'Punto más alto' : 'Punto más bajo',
              v.extremo ? cad(v.extremo.cad) + '<small>cota ' + f3(v.extremo.cota) + '</small>' : 'Fuera de la curva<small>queda en un extremo</small>', 'big'),
          secundarias: U.celda('Diferencia de pendientes A', v.diferencia.toFixed(3) + ' %') + U.celda('Valor K', f3(v.k) + ' m/%'),
          extra: tabla
        });
        $('#vvCopiar').addEventListener('click', function () {
          U.copiar(['Estacion', 'Punto', 'Cota en tangente', 'Correccion', 'Cota en la curva'].join('\t') + '\n' +
            v.tabla.map(function (f) { return [cad3(f.cad), f.nombre, f.cotaTangente.toFixed(3), f.correccion.toFixed(3), f.cota.toFixed(3)].join('\t'); }).join('\n'));
        });
      }

      CAMPOS.forEach(function (id) { var e = $('#' + id); e.addEventListener(e.tagName === 'SELECT' ? 'change' : 'input', calcular); });

      // ejemplo para el tutorial: los ejercicios resueltos de las pruebas
      U.ejemplos = U.ejemplos || {};
      U.ejemplos.curvas = function () {
        $('#cvTipo').value = 'h'; $('#cvModo').value = 'delta'; $('#cvDelta').value = '54 21 00';
        $('#cvDato').value = 'grado'; $('#cvValor').value = '7'; $('#cvDef').value = 'arco'; $('#cvBase').value = '20';
        $('#cvCadPI').value = '1+234.56'; $('#cvFmt').value = '1000'; $('#cvCuerda').value = '';
        calcular();
      };

      var g = null;
      try { g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { g = null; }
      if (g) CAMPOS.forEach(function (id) { if (g[id] != null) $('#' + id).value = g[id]; });
      calcular();
    }
  });
})();
