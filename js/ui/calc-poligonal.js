/* Menú Cálculos · pestaña Poligonal (solo interfaz; las fórmulas están en js/cogo/poligonal.js)
   Tres tipos: cerrada (regresa al primer vértice), ligada (sale de un punto conocido y llega a otro)
   y abierta (sale de un punto conocido y no llega a ninguno: no tiene comprobación). */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO;
  var $ = U.$, f3 = U.f3, esc = U.esc, A = C.angulos;
  var CLAVE = 'bajada-poligonal';

  // Ejemplo: el deslinde de la libreta de ejemplo, "medido" con una estación de 1" (errores de campo de ±1" y ±2 mm).
  var EJEMPLO = {
    tipo: 'cerrada', inicioN: '2147512.348', inicioE: '483215.124', az: '105 43 40', sentido: 'horario', metodo: 'brujula', aprox: '1', prec: '20000',
    filas: [['1', '133 28 54', '49.606'], ['2', '114 11 10', '58.015'], ['3', '118 35 44', '53.561'],
      ['4', '116 51 55', '52.024'], ['5', '126 10 06', '55.518'], ['6', '110 42 13', '49.958']]
  };
  var FILAS_VACIAS = [['1', '', ''], ['2', '', ''], ['3', '', ''], ['4', '', '']];
  // Puntos extra de la poligonal ligada: referencia atrás, llegada y referencia adelante.
  var EXTRA = [['polRA', 'raN', 'raE'], ['polF', 'fN', 'fE'], ['polRF', 'rfN', 'rfE']];

  function f4(v) { return Number.isFinite(v) ? v.toFixed(4) : '—'; }
  function signo(v, dec) { return (v > 0 ? '+' : '') + v.toFixed(dec); }
  function miles(v) { return Math.round(v).toLocaleString('es-MX'); }

  U.registrar({
    id: 'poligonal',
    titulo: 'Poligonal',
    html:
      U.nota('Calcula el cierre angular y lineal, compensa por brújula o por tránsito y da las coordenadas de cada vértice. ' +
        'Sirve para poligonales <b>cerradas</b> (regresan al primer vértice), <b>ligadas</b> (salen de un punto conocido y llegan a otro) y <b>abiertas</b>.') +
      '<div class="calc-pts">' +
        '<fieldset><legend>Tipo, orientación y método</legend><div class="setup">' +
          '<label>Tipo de poligonal<select id="polTipo"><option value="cerrada">Cerrada</option>' +
            '<option value="ligada">Ligada (entre dos puntos conocidos)</option><option value="abierta">Abierta</option></select></label>' +
          '<label class="solo-cerrada">Azimut o rumbo del primer lado<input id="polAz" autocomplete="off" placeholder="105 43 40  ·  S 74 16 20 E"></label>' +
          '<label class="solo-cerrada">Sentido del recorrido<select id="polSentido"><option value="horario">Horario (como las manecillas del reloj)</option><option value="antihorario">Antihorario (contra las manecillas)</option></select></label>' +
          '<label class="solo-ligada">Ángulos medidos<select id="polAngulos"><option value="derecha">A la derecha (horario)</option><option value="izquierda">A la izquierda (antihorario)</option></select></label>' +
          '<label class="con-cierre">Compensación<select id="polMetodo"><option value="brujula">Brújula (Bowditch)</option><option value="transito">Tránsito</option><option value="mc">Mínimos cuadrados</option></select></label>' +
          '<label class="con-mc">Precisión del ángulo (segundos)<input id="polSa" inputmode="decimal" placeholder="5"></label>' +
          '<label class="con-mc">Precisión de la distancia (mm)<input id="polSd" inputmode="decimal" placeholder="2"></label>' +
          '<label class="con-mc">Precisión de la distancia (ppm)<input id="polPpm" inputmode="decimal" placeholder="2"></label>' +
          '<label class="con-cierre">Aproximación del aparato (segundos)<input id="polAprox" inputmode="decimal" placeholder="Ej. 5"></label>' +
          '<label class="con-cierre">Precisión mínima pedida (1 : X)<input id="polPrec" inputmode="numeric" placeholder="Ej. 10000"></label>' +
        '</div><div id="polAzLeido"></div>' +
        '<p class="datos-leidos con-cierre" style="margin-top:8px">Con la aproximación, la tolerancia angular se calcula como <b>T = a·√n</b> ' +
          '(a = aproximación del aparato, n = número de ángulos medidos), la regla común de los libros de topografía para poligonales. ' +
          'La precisión mínima (por ejemplo 1 : 5000 o 1 : 10 000) la fija tu norma o contrato; si la escribes, la app te dice si el cierre la cumple. ' +
          'Las dos son opcionales.</p>' +
        '<p class="datos-leidos con-mc" style="margin-top:8px">Por <b>mínimos cuadrados</b> cada ángulo y distancia se pesa con la precisión de tu aparato (la de su ficha técnica) ' +
          'y el error se reparte donde es más probable que esté, como en los programas de ajuste. Da el residuo de cada medida y la desviación estándar de cada vértice.</p></fieldset>' +
        U.campoPunto('polI', '<span id="polITit">Primer vértice (coordenadas conocidas)</span>', false) +
        U.campoPunto('polRA', 'Referencia atrás (visada desde la salida)', false) +
        U.campoPunto('polF', 'Punto de llegada (coordenadas conocidas)', false) +
        U.campoPunto('polRF', 'Referencia adelante (opcional)', false) +
      '</div>' +
      '<fieldset class="calc-wide"><legend>Registro de campo</legend>' +
        '<div class="registro"><table><thead><tr><th>Est.</th><th id="polThAng">Ángulo interior</th><th>Distancia al siguiente (m)</th><th>Hacia</th><th></th></tr></thead>' +
        '<tbody id="polFilas"></tbody></table></div>' +
        '<div class="actions" style="margin-top:10px">' +
          '<button type="button" id="polMas">Agregar estación</button>' +
          '<button type="button" id="polLimpiar">Limpiar registro</button>' +
        '</div>' +
        '<p class="hint" id="polAyuda" style="margin-top:8px"></p>' +
      '</fieldset>' +
      '<div id="polRes" aria-live="polite"></div>',
    iniciar: function () {
      var inicio = U.enlazarPunto('polI', function () { ponerNombre(inicio, 0); calcular(); });
      var refAtras = U.enlazarPunto('polRA', calcular);
      var llegada = U.enlazarPunto('polF', function () { ponerNombre(llegada, -1); calcular(); });
      var refAdelante = U.enlazarPunto('polRF', calcular);
      var ultimo = null;

      function tipo() { return $('#polTipo').value; }
      function elegido(campo) { var s = campo.estado().elegido; return s ? String(s.p) : ''; }
      // Al elegir de la libreta el punto de salida o de llegada, la primera o última estación toma su nombre.
      function ponerNombre(campo, fila) {
        var nom = elegido(campo);
        if (!nom || tipo() === 'cerrada') return;
        var trs = document.querySelectorAll('#polFilas tr');
        var tr = trs[fila < 0 ? trs.length - 1 : fila];
        if (tr) tr.querySelector('[data-c="0"]').value = nom;
      }

      /* ---------- mostrar solo lo que pide cada tipo ---------- */
      function ajustarTipo() {
        var t = tipo();
        function ver(sel, si) { document.querySelectorAll(sel).forEach(function (el) { el.hidden = !si; }); }
        ver('#panel-poligonal .solo-cerrada', t === 'cerrada');
        ver('#panel-poligonal .solo-ligada', t !== 'cerrada');
        ver('#panel-poligonal .con-cierre', t !== 'abierta');
        ver('#panel-poligonal .con-mc', t !== 'abierta' && $('#polMetodo').value === 'mc');
        // en la ligada y la abierta, el tipo ocupa todo el ancho y cada punto queda junto a su referencia
        $('#polTipo').closest('fieldset').style.gridColumn = t === 'cerrada' ? '' : '1 / -1';
        $('#polRAsel').closest('fieldset').hidden = t === 'cerrada';
        $('#polFsel').closest('fieldset').hidden = t !== 'ligada';
        $('#polRFsel').closest('fieldset').hidden = t !== 'ligada';
        $('#polITit').textContent = t === 'cerrada' ? 'Primer vértice (coordenadas conocidas)' : 'Punto de salida (coordenadas conocidas)';
        $('#polThAng').textContent = t === 'cerrada' ? 'Ángulo interior' : 'Ángulo horizontal';
        $('#polAyuda').innerHTML = t === 'cerrada'
          ? 'El ángulo de cada estación es el interior del polígono; la distancia va de esa estación a la siguiente (la última, de regreso a la primera). El primer lado va de la primera a la segunda estación.'
          : 'La primera estación es el punto de salida y la última, el de llegada. En cada estación, el ángulo se mide de la visual atrás a la visual adelante; ' +
            'la distancia va a la siguiente estación (la última no lleva distancia).' +
            (t === 'ligada' ? ' El ángulo de la última estación (hacia la referencia adelante) solo se usa si escribiste esa referencia.' : ' En la abierta, la última estación no lleva ángulo.');
      }

      /* ---------- registro de campo ---------- */
      function filasHtml(filas) {
        return filas.map(function (f, i) {
          return '<tr><td><input data-c="0" value="' + esc(f[0]) + '" aria-label="Nombre de la estación ' + (i + 1) + '"></td>' +
            '<td><input data-c="1" value="' + esc(f[1]) + '" autocomplete="off" placeholder="90 00 00" aria-label="Ángulo"></td>' +
            '<td><input data-c="2" value="' + esc(f[2]) + '" inputmode="decimal" placeholder="0.000" aria-label="Distancia"></td>' +
            '<td class="hacia"></td>' +
            '<td><button class="del" type="button" data-quitar="' + i + '" aria-label="Quitar estación">×</button></td></tr>';
        }).join('');
      }
      function leerFilas() {
        return Array.prototype.map.call(document.querySelectorAll('#polFilas tr'), function (tr) {
          return [0, 1, 2].map(function (c) { return tr.querySelector('[data-c="' + c + '"]').value; });
        });
      }
      function ponerFilas(filas) { $('#polFilas').innerHTML = filasHtml(filas); actualizarHacia(); }
      function actualizarHacia() {
        var trs = document.querySelectorAll('#polFilas tr'), t = tipo();
        trs.forEach(function (tr, i) {
          var ultima = i === trs.length - 1, sig;
          if (ultima && t === 'abierta') sig = '';
          else if (ultima && t === 'ligada') sig = elegido(refAdelante) ? '→ ' + elegido(refAdelante) : '→ ref. adelante';
          else sig = '→ ' + (trs[(i + 1) % trs.length].querySelector('[data-c="0"]').value.trim() || String(((i + 1) % trs.length) + 1));
          tr.querySelector('.hacia').textContent = sig;
          // en la ligada y la abierta la última estación no lleva distancia
          tr.querySelector('[data-c="2"]').placeholder = ultima && t !== 'cerrada' ? '—' : '0.000';
          tr.querySelector('[data-c="1"]').placeholder = ultima && t === 'abierta' ? '—' : '90 00 00';
        });
      }
      function guardar() {
        try {
          var d = { tipo: tipo(), az: $('#polAz').value, sentido: $('#polSentido').value, angulos: $('#polAngulos').value, metodo: $('#polMetodo').value,
            aprox: $('#polAprox').value, prec: $('#polPrec').value, sa: $('#polSa').value, sd: $('#polSd').value, ppm: $('#polPpm').value, inicioN: $('#polIn').value, inicioE: $('#polIe').value, filas: leerFilas() };
          EXTRA.forEach(function (x) { d[x[1]] = $('#' + x[0] + 'n').value; d[x[2]] = $('#' + x[0] + 'e').value; });
          localStorage.setItem(CLAVE, JSON.stringify(d));
        } catch (e) { /* sin espacio: no pasa nada */ }
      }
      function cargar(d) {
        $('#polTipo').value = d.tipo || 'cerrada';
        $('#polAz').value = d.az || ''; $('#polSentido').value = d.sentido || 'horario'; $('#polMetodo').value = d.metodo || 'brujula';
        $('#polAngulos').value = d.angulos || 'derecha';
        $('#polSa').value = d.sa || ''; $('#polSd').value = d.sd || ''; $('#polPpm').value = d.ppm || '';
        $('#polAprox').value = d.aprox || ''; $('#polPrec').value = d.prec || ''; $('#polIn').value = d.inicioN || ''; $('#polIe').value = d.inicioE || '';
        $('#polIsel').value = '';
        EXTRA.forEach(function (x) { $('#' + x[0] + 'n').value = d[x[1]] || ''; $('#' + x[0] + 'e').value = d[x[2]] || ''; $('#' + x[0] + 'sel').value = ''; });
        ajustarTipo();
        ponerFilas(d.filas && d.filas.length ? d.filas : FILAS_VACIAS);
      }

      /* ---------- avisos comunes: tolerancia angular y precisión mínima ---------- */
      function revisarTolerancias(errSeg, nAngulos, precision, avisos, ignorar) {
        var out = { tolTxt: '', precTxt: '' };
        var aprox = U.leerNumero($('#polAprox').value);
        if (errSeg != null && Number.isFinite(aprox) && aprox > 0) {
          var tol = C.poligonal.toleranciaAngular(aprox, nAngulos);
          out.tolTxt = '<small>tolerancia a·√n = ±' + tol.toFixed(2) + '"</small>';
          if (!ignorar && Math.abs(errSeg) > tol) avisos.push({ t: 'El error angular (' + signo(errSeg, 2) + '") pasa la tolerancia de ±' + tol.toFixed(2) + '". Revisa los ángulos medidos antes de compensar.', error: true });
        }
        var precMin = U.leerNumero(String($('#polPrec').value).replace(/^\s*1\s*:\s*/, '').replace(/[\s,]/g, ''));
        if (precision != null && Number.isFinite(precMin) && precMin > 0) {
          var cumple = precision >= precMin;
          out.precTxt = '<small>mínima pedida 1 : ' + miles(precMin) + (cumple ? ' · cumple' : ' · NO cumple') + '</small>';
          if (!cumple && !ignorar) avisos.push({ t: 'La precisión 1 : ' + miles(precision) + ' no cumple la mínima pedida de 1 : ' + miles(precMin) +
            '. Revisa las distancias y ángulos medidos antes de compensar.', error: true });
        }
        return out;
      }
      function textoPrecision(p) { return p === Infinity ? 'Sin error' : '1 : ' + miles(p); }

      /* ---------- cálculo ---------- */
      function calcular() {
        actualizarHacia();
        guardar();
        ultimo = null;
        if (tipo() === 'cerrada') calcularCerrada(); else calcularLigada();
      }

      function calcularCerrada() {
        var caja = $('#polRes');
        var tAz = $('#polAz').value, az = C.rumboAzimut.leerDireccion(tAz);
        $('#polAzLeido').innerHTML = !tAz.trim() ? '' : Number.isFinite(az)
          ? U.leido('Leído como azimut ' + A.formatearAngulo(az) + ' · rumbo ' + C.rumboAzimut.formatearRumbo(C.rumboAzimut.azimutARumbo(az)))
          : U.nota('No entiendo esa dirección. Escribe un azimut (105 43 40) o un rumbo (S 74 16 20 E).', true);

        var filas = leerFilas().filter(function (f) { return f.join('').trim(); });
        var estaciones = filas.map(function (f, i) {
          return { nombre: f[0].trim() || String(i + 1), angulo: A.leerAnguloMedido(f[1]), distancia: U.leerNumero(f[2]) };
        });
        var p0 = inicio.leer();
        if (filas.length < 3 || ![p0.n, p0.e, az].every(Number.isFinite)) {
          caja.innerHTML = U.nota('Falta el primer vértice, el azimut del primer lado o al menos 3 estaciones con ángulo y distancia.');
          return;
        }
        var mc = $('#polMetodo').value === 'mc';
        var datos = { estaciones: estaciones, inicio: p0, azimutInicial: az, sentido: $('#polSentido').value, metodo: mc ? 'brujula' : $('#polMetodo').value };
        var r;
        try { r = C.poligonal.cerrarPoligonal(datos); } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        ultimo = { r: r, conocidos: {} };
        U.compartir('poligonal', { vertices: r.vertices, metodo: datos.metodo });

        var avisos = [];
        var errSeg = r.errorAngular * 3600;
        var tt = revisarTolerancias(errSeg, estaciones.length, r.precision, avisos, r.pareceExterior);
        if (r.pareceExterior) {
          avisos.push({ t: 'La suma de los ángulos (' + A.formatearAngulo(r.sumaAngulos) + ') se parece a la de ángulos exteriores (' +
            r.sumaExterior + '°), no a la de interiores (' + r.sumaTeorica + '°). ¿Mediste los ángulos por fuera del polígono?', error: true });
        }
        if (mc && !r.pareceExterior) {
          mostrarMC('cerrada', datos, r, tt, avisos, {}, null, errSeg);
          return;
        }

        // planilla
        var n = r.lados.length;
        var planilla = '<div class="planilla"><table><thead><tr>' +
          '<th>Est.</th><th>PV</th><th>Ángulo corregido</th><th>Azimut</th><th>Distancia</th>' +
          '<th>ΔN</th><th>ΔE</th><th>Corr. N</th><th>Corr. E</th><th>ΔN comp.</th><th>ΔE comp.</th>' +
          '<th>Norte (Y) del PV</th><th>Este (X) del PV</th></tr></thead><tbody>' +
          r.lados.map(function (l, i) {
            var pv = r.vertices[(i + 1) % n];
            return '<tr><td>' + esc(l.de) + '</td><td>' + esc(l.a) + '</td>' +
              '<td>' + A.formatearAngulo(r.angulosCorregidos[i]) + '</td>' +
              '<td>' + A.formatearAngulo(l.azimut) + '</td>' +
              '<td>' + f3(l.distancia) + '</td><td>' + f4(l.dN) + '</td><td>' + f4(l.dE) + '</td>' +
              '<td>' + f4(l.corrN) + '</td><td>' + f4(l.corrE) + '</td><td>' + f4(l.dNc) + '</td><td>' + f4(l.dEc) + '</td>' +
              '<td class="coord">' + f3(pv.n) + '</td><td class="coord">' + f3(pv.e) + '</td></tr>';
          }).join('') +
          '<tr class="suma"><td colspan="4">Sumas</td><td>' + f3(r.perimetro) + '</td><td>' + f4(r.errorN) + '</td><td>' + f4(r.errorE) + '</td>' +
          '<td>' + f4(-r.errorN) + '</td><td>' + f4(-r.errorE) + '</td><td>0.0000</td><td>0.0000</td><td colspan="2"></td></tr>' +
          '</tbody></table></div>';

        caja.innerHTML = U.resultado({
          titulo: 'Resultado · poligonal cerrada de ' + n + ' lados · ' + (datos.metodo === 'brujula' ? 'brújula' : 'tránsito'),
          boton: botones(),
          nota: avisos.map(function (a) { return a.t; }).join(' '),
          notaError: avisos.some(function (a) { return a.error; }),
          principales:
            U.celda('Precisión', textoPrecision(r.precision) + tt.precTxt, 'big') +
            U.celda('Error lineal', f4(r.errorLineal) + ' m', 'big') +
            U.celda('Superficie', r.superficie.toLocaleString('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' m²' +
              '<small>' + (r.superficie / 10000).toFixed(4) + ' ha</small>', 'big'),
          secundarias:
            U.celda('Error angular', signo(errSeg, 2) + '"' + tt.tolTxt) +
            U.celda('Corrección por ángulo', signo(r.correccionAngular * 3600, 2) + '"') +
            U.celda('Suma de ángulos', A.formatearAngulo(r.sumaAngulos) + '<small>debe ser ' + r.sumaTeorica + '°</small>') +
            U.celda('Error en Norte', f4(r.errorN) + ' m') +
            U.celda('Error en Este', f4(r.errorE) + ' m') +
            U.celda('Perímetro', f3(r.perimetro) + ' m'),
          lateral: U.croquis(r.vertices, 'Revisa que la figura se parezca al terreno. Si sale como en espejo, el sentido del recorrido está al revés.'),
          extra: planilla
        });

        enlazarBotones(function () {
          return ['Est', 'PV', 'Angulo corregido', 'Azimut', 'Rumbo', 'Distancia', 'DN', 'DE', 'Corr N', 'Corr E', 'DN comp', 'DE comp', 'Norte (Y)', 'Este (X)'].join('\t') + '\n' +
            r.lados.map(function (l, i) {
              var pv = r.vertices[(i + 1) % n];
              return [l.de, l.a, A.formatearAngulo(r.angulosCorregidos[i]), A.formatearAngulo(l.azimut), rumbo(l.azimut), f3(l.distancia), f4(l.dN), f4(l.dE),
                f4(l.corrN), f4(l.corrE), f4(l.dNc), f4(l.dEc), f3(pv.n), f3(pv.e)].join('\t');
            }).join('\n') +
            '\n\nPrecisión\t' + (r.precision === Infinity ? 'sin error' : '1 : ' + miles(r.precision)) +
            '\nError lineal\t' + f4(r.errorLineal) + ' m\nError angular\t' + signo(errSeg, 2) + '"\nSuperficie\t' + f3(r.superficie) + ' m²';
        });
      }

      function calcularLigada() {
        var caja = $('#polRes'), t = tipo();
        $('#polAzLeido').innerHTML = '';
        var p0 = inicio.leer(), ra = refAtras.leer(), pf = llegada.leer(), rf = refAdelante.leer();
        var ok = function (p) { return Number.isFinite(p.n) && Number.isFinite(p.e); };
        var filas = leerFilas().filter(function (f) { return f.join('').trim(); });
        if (!ok(p0) || !ok(ra) || filas.length < 2 || (t === 'ligada' && !ok(pf))) {
          caja.innerHTML = U.nota(t === 'ligada'
            ? 'Falta el punto de salida, su referencia atrás, el punto de llegada o al menos 2 estaciones (salida y llegada) con ángulo y distancia.'
            : 'Falta el punto de salida, su referencia atrás o al menos 2 estaciones con ángulo y distancia.');
          return;
        }
        var azSalida = C.inversa.inversa(ra, p0);
        if (azSalida.mismoPunto) { caja.innerHTML = U.nota('La referencia atrás no puede ser el mismo punto de salida.', true); return; }
        var datos = {
          inicio: p0, azimutInicial: azSalida.azimut, angulos: $('#polAngulos').value, metodo: $('#polMetodo').value === 'mc' ? 'brujula' : $('#polMetodo').value,
          estaciones: filas.map(function (f, i) {
            return { nombre: f[0].trim() || String(i + 1), angulo: A.leerAnguloMedido(f[1]), distancia: U.leerNumero(f[2]) };
          })
        };
        var refFinal = null;
        if (t === 'ligada') {
          datos.final = pf;
          if (ok(rf)) {
            var azLlegada = C.inversa.inversa(pf, rf);
            if (azLlegada.mismoPunto) { caja.innerHTML = U.nota('La referencia adelante no puede ser el mismo punto de llegada.', true); return; }
            datos.azimutFinal = azLlegada.azimut;
            refFinal = rf;
          }
        }
        var r;
        try { r = C.poligonal.poligonalLigada(datos); } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        var nV = r.vertices.length;
        // los puntos conocidos no se vuelven a agregar a la libreta
        var conocidos = {}; conocidos[r.vertices[0].nombre] = true;
        if (t === 'ligada') conocidos[r.vertices[nV - 1].nombre] = true;
        ultimo = { r: r, conocidos: conocidos };

        var avisos = [];
        var errSeg = r.errorAngular == null ? null : r.errorAngular * 3600;
        var tt = revisarTolerancias(errSeg, r.angulosCorregidos.length, r.precision, avisos, false);
        if (t === 'ligada' && errSeg == null) avisos.push({ t: 'Sin referencia adelante no se revisa el cierre angular, solo el lineal.' });
        if (t === 'abierta') avisos.push({ t: 'Una poligonal abierta no llega a un punto conocido: no hay forma de saber si hubo un error en campo ni de compensarla. Si puedes, lígala a un punto conocido.' });

        if (t === 'ligada' && $('#polMetodo').value === 'mc') {
          var refsMC = [{ nombre: elegido(refAtras) || 'atrás', n: ra.n, e: ra.e, desde: p0 }];
          if (refFinal) refsMC.push({ nombre: elegido(refAdelante) || 'adelante', n: refFinal.n, e: refFinal.e, desde: r.vertices[nV - 1] });
          mostrarMC('ligada', datos, r, tt, avisos, conocidos, refsMC, errSeg);
          return;
        }
        var nombreRA = elegido(refAtras) || 'ref. atrás', nombreRF = elegido(refAdelante) || 'ref. adelante';
        var s = datos.angulos === 'izquierda' ? -1 : 1;
        // azimut de la última estación hacia la referencia adelante, ya con la corrección
        var azAlRef = errSeg == null ? null : A.normalizarAzimut(r.lados[r.lados.length - 1].azimut + 180 + s * r.angulosCorregidos[nV - 1]);
        var sum = { dN: 0, dE: 0, cN: 0, cE: 0, nc: 0, ec: 0 };
        r.lados.forEach(function (l) { sum.dN += l.dN; sum.dE += l.dE; sum.cN += l.corrN; sum.cE += l.corrE; sum.nc += l.dNc; sum.ec += l.dEc; });

        var filasPl = r.lados.map(function (l, i) {
          var pv = r.vertices[i + 1];
          return '<tr><td>' + esc(l.de) + '</td><td>' + esc(l.a) + '</td>' +
            '<td>' + A.formatearAngulo(r.angulosCorregidos[i]) + '</td>' +
            '<td>' + A.formatearAngulo(l.azimut) + '</td>' +
            '<td>' + f3(l.distancia) + '</td><td>' + f4(l.dN) + '</td><td>' + f4(l.dE) + '</td>' +
            '<td>' + f4(l.corrN) + '</td><td>' + f4(l.corrE) + '</td><td>' + f4(l.dNc) + '</td><td>' + f4(l.dEc) + '</td>' +
            '<td class="coord">' + f3(pv.n) + '</td><td class="coord">' + f3(pv.e) + '</td></tr>';
        });
        if (azAlRef != null) {
          filasPl.push('<tr><td>' + esc(r.vertices[nV - 1].nombre) + '</td><td>' + esc(nombreRF) + '</td><td>' + A.formatearAngulo(r.angulosCorregidos[nV - 1]) + '</td>' +
            '<td>' + A.formatearAngulo(azAlRef) + '</td><td colspan="9"></td></tr>');
        }
        var planilla = '<div class="planilla"><table><thead><tr>' +
          '<th>Est.</th><th>PV</th><th>Ángulo ' + (errSeg == null ? 'medido' : 'corregido') + '</th><th>Azimut</th><th>Distancia</th>' +
          '<th>ΔN</th><th>ΔE</th><th>Corr. N</th><th>Corr. E</th><th>ΔN comp.</th><th>ΔE comp.</th>' +
          '<th>Norte (Y) del PV</th><th>Este (X) del PV</th></tr></thead><tbody>' +
          '<tr><td>' + esc(nombreRA) + '</td><td>' + esc(r.vertices[0].nombre) + '</td><td></td><td>' + A.formatearAngulo(datos.azimutInicial) + '</td>' +
            '<td colspan="7"></td><td class="coord">' + f3(p0.n) + '</td><td class="coord">' + f3(p0.e) + '</td></tr>' +
          filasPl.join('') +
          '<tr class="suma"><td colspan="4">Sumas</td><td>' + f3(r.perimetro) + '</td><td>' + f4(sum.dN) + '</td><td>' + f4(sum.dE) + '</td>' +
          '<td>' + f4(sum.cN) + '</td><td>' + f4(sum.cE) + '</td><td>' + f4(sum.nc) + '</td><td>' + f4(sum.ec) + '</td><td colspan="2"></td></tr>' +
          '</tbody></table></div>';

        var ultimoV = r.vertices[nV - 1];
        var principales, secundarias;
        if (t === 'ligada') {
          principales =
            U.celda('Precisión', textoPrecision(r.precision) + tt.precTxt, 'big') +
            U.celda('Error lineal', f4(r.errorLineal) + ' m', 'big') +
            U.celda('Error angular', errSeg == null ? 'Sin revisar' : signo(errSeg, 2) + '"' + tt.tolTxt, 'big');
          secundarias =
            (errSeg == null ? '' : U.celda('Corrección por ángulo', signo(r.correccionAngular * 3600, 2) + '"')) +
            U.celda('Error en Norte', f4(r.errorN) + ' m') +
            U.celda('Error en Este', f4(r.errorE) + ' m') +
            U.celda('Longitud recorrida', f3(r.perimetro) + ' m') +
            U.celda('Azimut de salida', A.formatearAngulo(datos.azimutInicial)) +
            (errSeg == null ? '' : U.celda('Azimut de llegada', A.formatearAngulo(datos.azimutFinal)));
        } else {
          principales =
            U.celda('Norte (Y) de ' + esc(ultimoV.nombre), f3(ultimoV.n), 'big') +
            U.celda('Este (X) de ' + esc(ultimoV.nombre), f3(ultimoV.e), 'big');
          secundarias =
            U.celda('Longitud recorrida', f3(r.perimetro) + ' m') +
            U.celda('Azimut de salida', A.formatearAngulo(datos.azimutInicial));
        }
        // en el croquis, nombres cortos para que no se salgan del dibujo
        var refs = [{ nombre: elegido(refAtras) || 'atrás', n: ra.n, e: ra.e, desde: p0 }];
        if (refFinal) refs.push({ nombre: elegido(refAdelante) || 'adelante', n: refFinal.n, e: refFinal.e, desde: ultimoV });

        caja.innerHTML = U.resultado({
          titulo: 'Resultado · poligonal ' + t + ' de ' + r.lados.length + ' lados' + (t === 'ligada' ? ' · ' + (datos.metodo === 'brujula' ? 'brújula' : 'tránsito') : ''),
          boton: botones(),
          nota: avisos.map(function (a) { return a.t; }).join(' '),
          notaError: avisos.some(function (a) { return a.error; }),
          principales: principales,
          secundarias: secundarias,
          lateral: U.croquis(r.vertices, 'Revisa que el recorrido se parezca al de campo. Los cuadritos son las referencias.', { abierto: true, refs: refs }),
          extra: planilla
        });

        enlazarBotones(function () {
          return ['Est', 'PV', 'Angulo', 'Azimut', 'Rumbo', 'Distancia', 'DN', 'DE', 'Corr N', 'Corr E', 'DN comp', 'DE comp', 'Norte (Y)', 'Este (X)'].join('\t') + '\n' +
            r.lados.map(function (l, i) {
              var pv = r.vertices[i + 1];
              return [l.de, l.a, A.formatearAngulo(r.angulosCorregidos[i]), A.formatearAngulo(l.azimut), rumbo(l.azimut), f3(l.distancia), f4(l.dN), f4(l.dE),
                f4(l.corrN), f4(l.corrE), f4(l.dNc), f4(l.dEc), f3(pv.n), f3(pv.e)].join('\t');
            }).join('\n') +
            (t === 'ligada'
              ? '\n\nPrecisión\t' + (r.precision === Infinity ? 'sin error' : '1 : ' + miles(r.precision)) + '\nError lineal\t' + f4(r.errorLineal) + ' m' +
                '\nError angular\t' + (errSeg == null ? 'sin revisar' : signo(errSeg, 2) + '"')
              : '\n\nPoligonal abierta: sin comprobación') +
            '\nLongitud recorrida\t' + f3(r.perimetro) + ' m';
        });
      }

      /* ---------- ajuste por mínimos cuadrados ---------- */
      function mostrarMC(tipoP, datos, rc, tt, avisos, conocidos, refs, errSeg) {
        var caja = $('#polRes');
        var aprox = U.leerNumero($('#polAprox').value);
        var sa = U.leerNumero($('#polSa').value); if (!(sa > 0)) sa = aprox > 0 ? aprox : 5;
        var sdmm = U.leerNumero($('#polSd').value); if (!(sdmm > 0)) sdmm = 2;
        var ppm = U.leerNumero($('#polPpm').value); if (!(ppm >= 0)) ppm = 2;
        var m;
        try {
          m = C.poligonalMC.ajustePoligonal(Object.assign({}, datos, { tipo: tipoP, sigmaAngulo: sa, sigmaDistancia: sdmm / 1000, ppm: ppm }));
        } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        ultimo = { r: { vertices: m.vertices }, conocidos: conocidos };
        if (tipoP === 'cerrada') U.compartir('poligonal', { vertices: m.vertices, metodo: 'mc' });
        // residuos que pasan 3 veces la precisión del aparato
        var malosA = m.residuosAngulos.filter(function (x) { return Math.abs(x.v) > 3 * sa; }).map(function (x) { return x.estacion; });
        var malosD = m.residuosDistancias.filter(function (x, i) { return Math.abs(x.v) > 3 * (sdmm / 1000 + ppm * 1e-6 * datos.estaciones[i].distancia); })
          .map(function (x) { return x.de + '–' + x.a; });
        if (malosA.length || malosD.length) avisos.push({ t: 'Residuos mayores a 3 veces la precisión del aparato en ' + esc(malosA.concat(malosD).join(', ')) + ': revisa esas medidas.', error: true });
        if (m.s0 != null && m.s0 > 2.5) avisos.push({ t: 'Las medidas salieron unas ' + m.s0.toFixed(1) + ' veces peor de lo que da el aparato según la precisión escrita (error medio de peso unitario). Revisa las medidas o la precisión.', error: true });
        var n = m.vertices.length, nl = m.lados.length;
        var porEst = {}; m.residuosAngulos.forEach(function (x) { porEst[x.estacion] = x.v; });
        var filas = [];
        for (var k = 0; k < n; k++) {
          var v = m.vertices[k], l = k < nl ? m.lados[k] : null, rd = k < nl ? m.residuosDistancias[k] : null, est = datos.estaciones[k];
          var pv = l ? m.vertices[(k + 1) % n] : null;
          filas.push({ est: v.nombre, ang: porEst.hasOwnProperty(v.nombre) ? est.angulo : null, va: porEst.hasOwnProperty(v.nombre) ? porEst[v.nombre] : null,
            pv: pv, dist: l ? est.distancia : null, vd: rd ? rd.v : null, az: l ? l.azimut : null, dAj: l ? l.distancia : null });
        }
        var mm = function (x) { return x == null ? '' : (x * 1000).toFixed(1); };
        var planilla = '<div class="planilla"><table translate="no"><thead><tr><th>Est.</th><th>Ángulo medido</th><th>Residuo (")</th><th>PV</th><th>Distancia medida</th><th>Residuo (mm)</th>' +
          '<th>Azimut ajustado</th><th>Distancia ajustada</th><th>Norte (Y) del PV</th><th>Este (X) del PV</th><th>σ N (mm)</th><th>σ E (mm)</th></tr></thead><tbody>' +
          filas.map(function (f) {
            return '<tr><td>' + esc(f.est) + '</td><td>' + (f.ang == null ? '' : A.formatearAngulo(f.ang)) + '</td><td>' + (f.va == null ? '' : signo(f.va, 2)) + '</td>' +
              '<td>' + (f.pv ? esc(f.pv.nombre) : '') + '</td><td>' + (f.dist == null ? '' : f3(f.dist)) + '</td><td>' + (f.vd == null ? '' : signo(f.vd * 1000, 1)) + '</td>' +
              '<td>' + (f.az == null ? '' : A.formatearAngulo(f.az)) + '</td><td>' + (f.dAj == null ? '' : f3(f.dAj)) + '</td>' +
              '<td class="coord">' + (f.pv ? f3(f.pv.n) : '') + '</td><td class="coord">' + (f.pv ? f3(f.pv.e) : '') + '</td>' +
              '<td>' + (f.pv && !f.pv.fijo ? mm(f.pv.sigmaN) : '') + '</td><td>' + (f.pv && !f.pv.fijo ? mm(f.pv.sigmaE) : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>';
        var s0txt = m.s0 == null ? '—' : m.s0.toFixed(2);
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · poligonal ' + tipoP + ' de ' + nl + ' lados · mínimos cuadrados',
          boton: botones(),
          nota: avisos.map(function (a) { return a.t; }).join(' '),
          notaError: avisos.some(function (a) { return a.error; }),
          principales:
            U.celda('Precisión', textoPrecision(rc.precision) + tt.precTxt, 'big') +
            U.celda('Error medio de peso unitario', s0txt + '<small>cerca de 1 = el aparato midió como dice su ficha</small>', 'big') +
            (tipoP === 'cerrada'
              ? U.celda('Superficie', m.superficie.toLocaleString('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' m²<small>' + (m.superficie / 10000).toFixed(4) + ' ha</small>', 'big')
              : U.celda('Error lineal', f4(rc.errorLineal) + ' m', 'big')),
          secundarias:
            U.celda('Error angular', errSeg == null ? 'Sin revisar' : signo(errSeg, 2) + '"' + tt.tolTxt) +
            (tipoP === 'cerrada' ? U.celda('Error lineal', f4(rc.errorLineal) + ' m') : '') +
            U.celda('Medidas de sobra', String(m.redundancia)) +
            U.celda('Precisión usada', sa + '" · ' + sdmm + ' mm + ' + ppm + ' ppm'),
          lateral: tipoP === 'cerrada'
            ? U.croquis(m.vertices, 'Revisa que la figura se parezca al terreno. Si sale como en espejo, el sentido del recorrido está al revés.')
            : U.croquis(m.vertices, 'Revisa que el recorrido se parezca al de campo. Los cuadritos son las referencias.', { abierto: true, refs: refs }),
          extra: planilla
        });
        enlazarBotones(function () {
          return ['Est', 'Angulo medido', 'Residuo (seg)', 'PV', 'Distancia medida', 'Residuo (mm)', 'Azimut ajustado', 'Distancia ajustada', 'Norte (Y)', 'Este (X)', 'sN (mm)', 'sE (mm)'].join('\t') + '\n' +
            filas.map(function (f) {
              return [f.est, f.ang == null ? '' : A.formatearAngulo(f.ang), f.va == null ? '' : f.va.toFixed(2), f.pv ? f.pv.nombre : '', f.dist == null ? '' : f3(f.dist),
                f.vd == null ? '' : (f.vd * 1000).toFixed(1), f.az == null ? '' : A.formatearAngulo(f.az), f.dAj == null ? '' : f3(f.dAj),
                f.pv ? f3(f.pv.n) : '', f.pv ? f3(f.pv.e) : '', f.pv && !f.pv.fijo ? mm(f.pv.sigmaN) : '', f.pv && !f.pv.fijo ? mm(f.pv.sigmaE) : ''].join('\t');
            }).join('\n') + '\n\nAjuste por minimos cuadrados\nError medio de peso unitario\t' + s0txt + '\nMedidas de sobra\t' + m.redundancia +
            '\nPrecision usada\t' + sa + ' seg, ' + sdmm + ' mm + ' + ppm + ' ppm';
        });
      }

      function rumbo(az) { return C.rumboAzimut.formatearRumbo(C.rumboAzimut.azimutARumbo(az)); }
      function botones() {
        return '<span class="actions"><button type="button" id="polCopiar">Copiar planilla</button>' +
          '<button type="button" id="polAgregar">Agregar vértices a la libreta</button></span>';
      }
      function enlazarBotones(textoPlanilla) {
        $('#polCopiar').addEventListener('click', function () { U.copiar(textoPlanilla()); });
        $('#polAgregar').addEventListener('click', agregarVertices);
      }

      function agregarVertices() {
        if (!ultimo) return;
        var existentes = {}; U.puntos().forEach(function (p) { existentes[String(p.p)] = true; });
        var nuevos = ultimo.r.vertices.filter(function (v) { return !existentes[v.nombre] && !ultimo.conocidos[v.nombre]; });
        var repetidos = ultimo.r.vertices.filter(function (v) { return existentes[v.nombre] && !ultimo.conocidos[v.nombre]; }).length;
        if (!nuevos.length) { U.aviso('Todos los vértices ya existen en la libreta con ese número.'); return; }
        nuevos.forEach(function (v) { window.Bajada.agregar({ p: v.nombre, n: v.n, e: v.e, z: null, d: 'POLIGONAL' }); });
        U.aviso(nuevos.length + ' vértices agregados a la libreta' + (repetidos ? ' (' + repetidos + ' ya existían y no se tocaron)' : ''));
      }

      /* ---------- eventos ---------- */
      $('#polFilas').addEventListener('input', calcular);
      $('#polFilas').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-quitar]');
        if (!b) return;
        var filas = leerFilas(); filas.splice(+b.dataset.quitar, 1); ponerFilas(filas); calcular();
      });
      $('#polFilas').addEventListener('keydown', function (ev) {
        // Enter en la última casilla agrega otra estación, como en una libreta
        if (ev.key !== 'Enter') return;
        var inputs = Array.prototype.slice.call(document.querySelectorAll('#polFilas input'));
        var i = inputs.indexOf(ev.target);
        if (i === inputs.length - 1) { $('#polMas').click(); }
        else if (i >= 0) inputs[i + 1].focus();
        ev.preventDefault();
      });
      $('#polMas').addEventListener('click', function () {
        var filas = leerFilas();
        var ult = parseInt((filas[filas.length - 1] || ['0'])[0], 10);
        filas.push([Number.isFinite(ult) ? String(ult + 1) : '', '', '']);
        ponerFilas(filas);
        var ins = document.querySelectorAll('#polFilas tr:last-child input');
        if (ins[1]) ins[1].focus();
        calcular();
      });
      // El ejemplo ya no tiene botón: solo lo usa el tutorial (js/ui/tutorial.js).
      U.ejemplos = U.ejemplos || {};
      U.ejemplos.poligonal = function () { cargar(EJEMPLO); calcular(); };
      $('#polLimpiar').addEventListener('click', function () { ponerFilas(FILAS_VACIAS); calcular(); });
      ['polAz', 'polAprox', 'polPrec'].forEach(function (id) { $('#' + id).addEventListener('input', calcular); });
      ['polSentido', 'polAngulos'].forEach(function (id) { $('#' + id).addEventListener('change', calcular); });
      $('#polMetodo').addEventListener('change', function () { ajustarTipo(); calcular(); });
      ['polSa', 'polSd', 'polPpm'].forEach(function (id) { $('#' + id).addEventListener('input', calcular); });
      $('#polTipo').addEventListener('change', function () {
        ajustarTipo();
        ponerNombre(inicio, 0);
        if (tipo() === 'ligada') ponerNombre(llegada, -1);
        calcular();
      });

      var guardado = null;
      try { guardado = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { guardado = null; }
      cargar(guardado || {});
      calcular();
    }
  });
})();
