/* Menú Cálculos · pestaña Estación libre (solo interfaz; la fórmula está en js/cogo/estacion-libre.js)
   Como la "Estación libre" / "Intersección inversa" de las estaciones totales: el aparato se pone donde
   convenga, se visan 2 o más puntos conocidos de la libreta y se calcula dónde quedó y cómo está orientado. */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, A = C.angulos;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-estacion-libre';

  // Ejemplo (para el tutorial): estación en medio del predio de ejemplo visando las esquinas 1, 3, 5 y 6,
  // con una estación de 1" y 1 mm + 1.5 ppm (errores de campo de menos de 1" y medio milímetro).
  var EJEMPLO = {
    nombre: '', hi: '1.50', hr: '1.60', dist: 'inclinada', escala: 'no', sa: '1', sd: '1', ppm: '1.5',
    filas: [{ p: '1', hz: '336 58 14.3', d: '53.3101', v: '87 49 59.6', usar: true }, { p: '3', hz: '99 22 16.8', d: '49.9511', v: '89 37 17.2', usar: true },
      { p: '5', hz: '224 43 58.1', d: '51.3078', v: '90 03 02.2', usar: true }, { p: '6', hz: '284 32 47.3', d: '59.2059', v: '88 48 01.8', usar: true }]
  };
  var FILA_VACIA = { p: '', hz: '', d: '', v: '', usar: true };

  // con signo, pero sin "−0.0" cuando el residuo redondeado es cero
  function conSigno(x) { var t = x.toFixed(1); return /^-?0\.0$/.test(t) ? '0.0' : (x > 0 ? '+' : '') + t; }
  function seg(v) { return conSigno(v) + '"'; }
  function mm(v) { return v == null ? '—' : conSigno(v * 1000) + ' mm'; }

  U.registrar({
    id: 'estacion',
    titulo: 'Estación libre',
    html:
      U.nota('Pon el aparato donde te convenga, visa 2 o más puntos conocidos de la libreta y la app calcula dónde quedó la estación y cómo está orientado el círculo horizontal ' +
        '(lo que las estaciones llaman <b>estación libre</b> o <b>intersección inversa</b>). Con solo ángulos se necesitan 3 puntos; con distancias, 2. ' +
        'Se ajusta por mínimos cuadrados y te da el residuo de cada punto.') +
      '<div class="calc-pts">' +
        '<fieldset><legend>Estación</legend><div class="setup">' +
          '<label>Número del punto de la estación<input id="elNombre" autocomplete="off" placeholder="Ej. 100"></label>' +
          '<label>Altura del aparato (m)<input id="elHi" inputmode="decimal" placeholder="Para la elevación"></label>' +
          '<label>Altura del prisma (m)<input id="elHr" inputmode="decimal" placeholder="Para la elevación"></label>' +
          '<label>Distancias medidas<select id="elDist"><option value="horizontal">Horizontales</option><option value="inclinada">Inclinadas (con ángulo cenital)</option></select></label>' +
        '</div><p class="datos-leidos" style="margin-top:8px">La elevación se calcula con el ángulo cenital de cada visual, las alturas de aparato y prisma ' +
          'y la corrección por curvatura y refracción (k = 0.13), y se promedia entre los puntos que tengan elevación.</p></fieldset>' +
        '<fieldset><legend>Precisión del aparato y ajuste</legend><div class="setup">' +
          '<label>Ángulo (segundos)<input id="elSa" inputmode="decimal" placeholder="3"></label>' +
          '<label>Distancia (mm)<input id="elSd" inputmode="decimal" placeholder="2"></label>' +
          '<label>Distancia (ppm)<input id="elPpm" inputmode="decimal" placeholder="2"></label>' +
          '<label>Factor de escala<select id="elEscala"><option value="no">Fijo en 1</option><option value="si">Calcularlo (necesita distancias)</option></select></label>' +
        '</div><p class="datos-leidos" style="margin-top:8px">Son las precisiones de la ficha técnica de tu estación (por ejemplo 3" y 2 mm + 2 ppm). ' +
          'Sirven para pesar ángulos contra distancias y para avisarte si un punto se sale de lo esperado.</p></fieldset>' +
      '</div>' +
      '<fieldset class="calc-wide"><legend>Visuales a puntos conocidos</legend>' +
        '<div class="registro"><table><thead><tr><th>Punto de la libreta</th><th>Lectura horizontal (Hz)</th><th id="elThD">Distancia horizontal (m)</th>' +
          '<th>Ángulo cenital</th><th>Usar</th><th>Residuos</th><th></th></tr></thead>' +
        '<tbody id="elFilas"></tbody></table></div>' +
        '<div class="actions" style="margin-top:10px"><button type="button" id="elMas">Agregar visual</button></div>' +
        '<p class="hint" style="margin-top:8px">La distancia y el ángulo cenital son opcionales: sin distancia, el punto cuenta solo con su ángulo; sin ángulo cenital, no entra en la elevación. ' +
          'Residuo = calculado − medido. Si un punto tiene residuos grandes, quítale la marca de "Usar" para ver cómo queda sin él.</p>' +
      '</fieldset>' +
      '<div id="elRes" aria-live="polite"></div>',
    iniciar: function () {
      var ultimo = null;

      function opciones(sel) {
        return '<option value="">Elige…</option>' + U.puntos().map(function (p) {
          var v = esc(p.p); return '<option value="' + v + '"' + (String(p.p) === sel ? ' selected' : '') + '>' + v + (p.d ? ' · ' + esc(p.d) : '') + '</option>';
        }).join('');
      }
      function filaHtml(f, i) {
        return '<tr><td><select data-c="p" aria-label="Punto visado">' + opciones(f.p) + '</select></td>' +
          '<td><input data-c="hz" value="' + esc(f.hz || '') + '" autocomplete="off" placeholder="0 00 00" aria-label="Lectura horizontal"></td>' +
          '<td><input data-c="d" value="' + esc(f.d || '') + '" inputmode="decimal" placeholder="opcional" aria-label="Distancia"></td>' +
          '<td><input data-c="v" value="' + esc(f.v || '') + '" autocomplete="off" placeholder="opcional" aria-label="Ángulo cenital"></td>' +
          '<td><input type="checkbox" data-c="usar"' + (f.usar === false ? '' : ' checked') + ' aria-label="Usar esta visual"></td>' +
          '<td class="tr-res" translate="no"></td>' +
          '<td><button class="del" type="button" data-quitar="' + i + '" aria-label="Quitar visual">×</button></td></tr>';
      }
      function leerFilas() {
        return Array.prototype.map.call(document.querySelectorAll('#elFilas tr'), function (tr) {
          var c = function (k) { return tr.querySelector('[data-c="' + k + '"]'); };
          return { p: c('p').value, hz: c('hz').value, d: c('d').value, v: c('v').value, usar: c('usar').checked };
        });
      }
      function ponerFilas(filas) { $('#elFilas').innerHTML = filas.map(filaHtml).join(''); }

      var CAMPOS = { nombre: 'elNombre', hi: 'elHi', hr: 'elHr', dist: 'elDist', escala: 'elEscala', sa: 'elSa', sd: 'elSd', ppm: 'elPpm' };
      function guardar() {
        var d = { filas: leerFilas() };
        Object.keys(CAMPOS).forEach(function (k) { d[k] = $('#' + CAMPOS[k]).value; });
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }
      function cargar(d) {
        Object.keys(CAMPOS).forEach(function (k) {
          var el = $('#' + CAMPOS[k]);
          el.value = d[k] != null ? d[k] : el.tagName === 'SELECT' ? el.options[0].value : '';
        });
        ponerFilas(d.filas && d.filas.length ? d.filas : [FILA_VACIA, FILA_VACIA, FILA_VACIA]);
      }
      function numeroOpcional(id, omision) { var v = U.leerNumero($('#' + id).value); return Number.isFinite(v) ? v : omision; }

      /* ---------- cálculo ---------- */
      function calcular() {
        guardar();
        var caja = $('#elRes');
        ultimo = null;
        var inclinada = $('#elDist').value === 'inclinada';
        $('#elThD').textContent = inclinada ? 'Distancia inclinada (m)' : 'Distancia horizontal (m)';
        var trs = document.querySelectorAll('#elFilas tr');
        trs.forEach(function (tr) { var td = tr.querySelector('.tr-res'); td.textContent = ''; td.className = 'tr-res'; });

        var porNombre = {}; U.puntos().forEach(function (p) { porNombre[String(p.p)] = p; });
        var hr = U.leerNumero($('#elHr').value), hi = U.leerNumero($('#elHi').value);
        var obs = [], filasUsadas = [], problemas = [];
        leerFilas().forEach(function (f, i) {
          if (!f.p || !f.usar) return;
          var p = porNombre[f.p];
          if (!p) { problemas.push('El punto ' + f.p + ' ya no está en la libreta.'); return; }
          var hz = A.leerAnguloMedido(f.hz);
          if (!f.hz.trim()) return;
          if (!Number.isFinite(hz)) { problemas.push('No entiendo la lectura horizontal al punto ' + f.p + '.'); return; }
          var o = { nombre: String(p.p), n: p.n, e: p.e, z: Number.isFinite(p.z) ? p.z : null, hz: hz, hr: hr };
          var dist = U.leerNumero(f.d), v = A.leerAnguloMedido(f.v);
          if (f.v.trim() && !Number.isFinite(v)) { problemas.push('No entiendo el ángulo cenital al punto ' + f.p + '.'); return; }
          if (Number.isFinite(v)) o.v = v;
          if (Number.isFinite(dist)) { if (inclinada) o.di = dist; else o.dh = dist; }
          obs.push(o); filasUsadas.push(i);
        });
        if (problemas.length) { caja.innerHTML = U.nota(esc(problemas.join(' ')), true); return; }
        if (obs.length < 2) {
          caja.innerHTML = U.nota('Elige al menos 2 puntos de la libreta y escribe la lectura horizontal (Hz) a cada uno. Con solo ángulos hacen falta 3.');
          return;
        }
        var sa = numeroOpcional('elSa', 3), sd = numeroOpcional('elSd', 2) / 1000, ppm = numeroOpcional('elPpm', 2);
        var r;
        try {
          r = C.estacionLibre.estacionLibre({ observaciones: obs, hi: hi, escala: $('#elEscala').value === 'si', sigmaAngulo: sa, sigmaDistancia: sd, ppm: ppm });
        } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        var nombre = $('#elNombre').value.trim();
        ultimo = { r: r, nombre: nombre };

        // residuos en la tabla; se marca lo que pasa de 3 veces la precisión del aparato
        var altos = [];
        r.residuos.forEach(function (x, k) {
          var td = trs[filasUsadas[k]].querySelector('.tr-res');
          var partes = ['Hz ' + seg(x.hz)];
          if (x.dh != null) partes.push('D ' + mm(x.dh));
          if (x.z != null) partes.push('Z ' + mm(x.z));
          td.textContent = partes.join(' · ');
          var sigD = sd + ppm * 1e-6 * (obs[k].dh || obs[k].di || 0);
          if (r.redundancia > 0 && (Math.abs(x.hz) > 3 * sa || (x.dh != null && Math.abs(x.dh) > 3 * sigD))) { td.className = 'tr-res alto'; altos.push(x.nombre); }
        });

        var avisos = [];
        if (altos.length) avisos.push({ t: 'Residuos mayores a 3 veces la precisión del aparato en: ' + altos.join(', ') + '. Revisa la lectura o el punto (o quítale la marca de "Usar").', error: true });
        if (r.cercaCirculoPeligroso) avisos.push({ t: 'La estación está cerca del círculo que pasa por los puntos visados (círculo peligroso): con solo ángulos el resultado es poco firme. Visa otro punto fuera de ese círculo o mide distancias.', error: true });
        if (r.redundancia === 0) avisos.push({ t: 'Sin medidas de sobra: el resultado sale exacto pero no se puede revisar. Visa un punto más o mide distancias.' });
        var faltaZ = r.z == null;
        var zTxt = faltaZ ? '—<small>' + (!Number.isFinite(hi) || !Number.isFinite(hr) ? 'falta la altura del aparato o del prisma' : 'falta ángulo cenital y distancia a puntos con elevación') + '</small>'
          : f3(r.z) + (r.sigmaZ != null ? '<small>± ' + (r.sigmaZ * 1000).toFixed(1) + ' mm</small>' : '');
        var sig = function (v) { return v == null ? '' : '<small>± ' + (v * 1000).toFixed(1) + ' mm</small>'; };

        var refs = r.residuos.map(function (x, k) { return { nombre: x.nombre, n: obs[k].n, e: obs[k].e, desde: r }; });
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · estación libre con ' + obs.length + ' puntos',
          boton: '<span class="actions"><button type="button" id="elCopiar">Copiar</button><button type="button" id="elAgregar">Agregar la estación a la libreta</button></span>',
          nota: avisos.map(function (a) { return a.t; }).join(' '),
          notaError: avisos.some(function (a) { return a.error; }),
          principales:
            U.celda('Norte (Y)', f3(r.n) + sig(r.sigmaN), 'big') +
            U.celda('Este (X)', f3(r.e) + sig(r.sigmaE), 'big') +
            U.celda('Elevación', zTxt, 'big'),
          secundarias:
            U.celda('Orientación del círculo', A.formatearAngulo(r.orientacion) + '<small>azimut del cero del Hz' + (r.sigmaOrientacion != null ? ' · ± ' + r.sigmaOrientacion.toFixed(1) + '"' : '') + '</small>') +
            ($('#elEscala').value === 'si' ? U.celda('Factor de escala', r.escala.toFixed(9) + '<small>' + ((r.escala - 1) * 1e6).toFixed(1) + ' ppm</small>') : '') +
            U.celda('Medidas de sobra', String(r.redundancia) + (r.s0 != null ? '<small>error medio de peso unitario ' + r.s0.toFixed(2) + '</small>' : '')),
          lateral: U.croquis([{ nombre: nombre || 'Estación', n: r.n, e: r.e }], 'La estación y los puntos visados.', { abierto: true, refs: refs })
        });

        $('#elCopiar').addEventListener('click', function () {
          var t = 'Estacion libre\t' + (nombre || '') + '\nNorte (Y)\t' + f3(r.n) + '\nEste (X)\t' + f3(r.e) + '\nElevacion\t' + (faltaZ ? '' : f3(r.z)) +
            '\nOrientacion (azimut del cero)\t' + A.formatearAngulo(r.orientacion) + '\nFactor de escala\t' + r.escala.toFixed(9) +
            '\n\nPunto\tRes Hz (seg)\tRes D (mm)\tRes Z (mm)\n' +
            r.residuos.map(function (x) {
              return [x.nombre, x.hz.toFixed(1), x.dh == null ? '' : (x.dh * 1000).toFixed(1), x.z == null ? '' : (x.z * 1000).toFixed(1)].join('\t');
            }).join('\n');
          U.copiar(t);
        });
        $('#elAgregar').addEventListener('click', function () {
          var num = $('#elNombre').value.trim() || U.siguienteNumero();
          if (U.agregarALibreta({ p: num, n: r.n, e: r.e, z: r.z, d: 'ESTACION' })) { $('#elNombre').value = num; guardar(); }
        });
      }

      /* ---------- eventos ---------- */
      $('#elFilas').addEventListener('input', calcular);
      $('#elFilas').addEventListener('change', calcular);
      $('#elFilas').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-quitar]'); if (!b) return;
        var f = leerFilas(); f.splice(+b.dataset.quitar, 1); ponerFilas(f); calcular();
      });
      $('#elMas').addEventListener('click', function () { var f = leerFilas(); f.push(FILA_VACIA); ponerFilas(f); calcular(); });
      ['elNombre', 'elHi', 'elHr', 'elSa', 'elSd', 'elPpm'].forEach(function (id) { $('#' + id).addEventListener('input', calcular); });
      ['elDist', 'elEscala'].forEach(function (id) { $('#' + id).addEventListener('change', calcular); });
      document.addEventListener('bajada:puntos', function () { ponerFilas(leerFilas()); calcular(); }); // las listas siguen a la libreta

      U.ejemplos = U.ejemplos || {};
      U.ejemplos.estacion = function () { cargar(EJEMPLO); calcular(); };

      var guardado = null;
      try { guardado = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { guardado = null; }
      cargar(guardado || {});
      calcular();
    }
  });
})();
