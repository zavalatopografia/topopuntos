/* Menú Cálculos · pestaña Replanteo (solo interfaz; las fórmulas están en js/cogo/replanteo.js)
   Datos para trazar puntos desde una estación, replanteo en vivo con lo que manda la estación por Bluetooth
   (evento 'bajada:medida' de index.html) y revisión de lo que ya se estacó. */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, R = C.replanteo, A = C.angulos;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-replanteo';
  var CAMPOS = ['rpModo', 'rpOri', 'rpAz', 'rpHz', 'rpHi', 'rpHr', 'rpLista', 'rpProy', 'rpRepl', 'rpTol', 'rpTolV'];

  // Ejemplo (para el tutorial): desde la mojonera 7 con referencia en el poste 8, trazar las esquinas 1 a 6.
  var EJEMPLO = { rpModo: 'datos', rpOri: 'punto', rpHz: '', rpHi: '1.50', rpHr: '1.60', rpLista: '1-6', est: '7', ref: '8' };

  function gms(v) { return v == null ? '—' : A.formatearAngulo(v); }
  function cm(v) { var t = Math.abs(v).toFixed(3); return t; }

  U.registrar({
    id: 'replanteo',
    titulo: 'Replanteo',
    html:
      U.nota('Para trazar en campo: desde una estación orientada con un punto de referencia, la app da el <b>ángulo a la derecha</b>, la <b>lectura Hz</b> y la <b>distancia</b> a cada punto. ' +
        'Después, con los puntos que estacaste, revisa cuánto se desvió cada uno, hacia dónde moverse (acercar o alejar, izquierda o derecha, vistos desde el aparato) y el corte o relleno.') +
      '<div class="setup" style="max-width:480px;margin-bottom:10px"><label>Qué quieres hacer<select id="rpModo">' +
        '<option value="datos">Datos para replantear (trazar)</option><option value="vivo">Replantear en vivo con la estación</option>' +
        '<option value="revisar">Revisar lo replanteado</option></select></label></div>' +
      '<div class="calc-pts">' +
        U.campoPunto('rpE', '<span id="rpETit">Estación (donde está el aparato)</span>', true) +
        '<fieldset class="rp-datos"><legend>Orientación</legend><div class="setup">' +
          '<label>Orientar con<select id="rpOri"><option value="punto">Un punto de referencia (visado atrás)</option><option value="azimut">Un azimut</option></select></label>' +
          '<label class="rp-az">Azimut o rumbo a la referencia<input id="rpAz" autocomplete="off" placeholder="45 00 00  ·  N 45 E"></label>' +
          '<label>Hz que marca el aparato en la referencia<input id="rpHz" autocomplete="off" placeholder="0 00 00"></label>' +
          '<label>Altura del aparato (m, opcional)<input id="rpHi" inputmode="decimal" placeholder="1.500"></label>' +
          '<label>Altura del prisma (m, opcional)<input id="rpHr" inputmode="decimal" placeholder="1.600"></label>' +
        '</div><div id="rpLeido"></div>' +
        '<p class="datos-leidos" style="margin-top:8px">Si pusiste el Hz en ceros al visar la referencia, deja "0 00 00". Si orientaste el aparato con el azimut, escribe ese azimut: ' +
          'entonces la lectura Hz de cada punto es su azimut. Con las alturas y la elevación de la estación y de los puntos, también salen la distancia inclinada y el ángulo cenital.</p></fieldset>' +
        '<div class="rp-ref">' + U.campoPunto('rpR', 'Punto de referencia', false) + '</div>' +
        '<fieldset class="rp-revisar"><legend>Puntos a comparar</legend><div class="setup wide">' +
          '<label>Puntos de proyecto<input id="rpProy" autocomplete="off" placeholder="1-6"></label>' +
          '<label>Puntos replanteados (en el mismo orden)<input id="rpRepl" autocomplete="off" placeholder="101-106"></label>' +
        '</div><div class="setup" style="margin-top:8px"><label>Tolerancia (m)<input id="rpTol" inputmode="decimal" placeholder="0.020"></label></div>' +
        '<p class="datos-leidos" style="margin-top:8px">Se comparan en orden: el primero de proyecto con el primero replanteado, y así. Si escribes la estación, también sale ' +
          'cuánto acercar o alejar y mover a la izquierda o derecha, vistos desde el aparato hacia el punto.</p></fieldset>' +
      '</div>' +
      '<fieldset class="calc-wide rp-datos"><legend>Puntos a replantear</legend><div class="setup wide">' +
        '<label>Puntos de la libreta, en el orden en que los vas a trazar<input id="rpLista" autocomplete="off" placeholder="1-6  ·  10, 12, 15"></label></div>' +
        '<div class="setup rp-vivo" style="margin-top:8px"><label>Tolerancia (m)<input id="rpTolV" inputmode="decimal" placeholder="0.020"></label>' +
          '<label class="inline" style="align-self:end"><input type="checkbox" id="rpGuardar"> Guardar lo medido en la libreta</label></div>' +
        '<p class="datos-leidos rp-vivo" style="margin-top:8px">Conecta la estación en "En vivo" (app de Android) y mide el prisma: cada medida se compara con el punto que toca. ' +
          'Acercar o alejar e izquierda o derecha son vistos desde el aparato hacia el punto, como en la pantalla de replanteo de las estaciones.</p></fieldset>' +
      '<div id="rpRes" aria-live="polite"></div>',
    iniciar: function () {
      var vivo = { i: 0, medida: null };   // punto que toca y la última comparación {p, r, medido}
      var est = U.enlazarPunto('rpE', calcular), ref = U.enlazarPunto('rpR', calcular);

      function guardar() {
        var d = { e: est.estado(), r: ref.estado(), guardarMedido: $('#rpGuardar').checked, actual: vivo.i };
        CAMPOS.forEach(function (id) { d[id] = $('#' + id).value; });
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }
      function cargar(d) {
        CAMPOS.forEach(function (id) { var el = $('#' + id); el.value = d[id] || ''; if (el.tagName === 'SELECT' && el.selectedIndex < 0) el.selectedIndex = 0; });
        if (d.e) est.poner(d.e);
        if (d.r) ref.poner(d.r);
        $('#rpGuardar').checked = !!d.guardarMedido;
        vivo.i = d.actual > 0 ? d.actual : 0;
      }
      function lista(texto) {
        var todos = U.puntos(), por = {};
        todos.forEach(function (p) { por[String(p.p)] = p; });
        var r = C.cuadro.leerListaVertices(texto, Object.keys(por));
        return { puntos: r.lista.map(function (k) { return por[k]; }), faltantes: r.faltantes };
      }
      function nombreEst() { return est.nombre('estación').replace(/^punto /, ''); }

      function calcular() {
        guardar();
        var modo = $('#rpModo').value, caja = $('#rpRes');
        document.querySelectorAll('#panel-replanteo .rp-datos').forEach(function (el) { el.hidden = modo === 'revisar'; });
        document.querySelectorAll('#panel-replanteo .rp-vivo').forEach(function (el) { el.hidden = modo !== 'vivo'; });
        document.querySelectorAll('#panel-replanteo .rp-revisar').forEach(function (el) { el.hidden = modo !== 'revisar'; });
        $('#panel-replanteo .rp-ref').hidden = modo === 'revisar' || $('#rpOri').value !== 'punto';
        $('#panel-replanteo .rp-az').hidden = $('#rpOri').value !== 'azimut';
        $('#rpETit').textContent = modo !== 'revisar' ? 'Estación (donde está el aparato)' : 'Estación (opcional, para acercar/alejar)';
        try { if (modo === 'datos') calcularDatos(caja); else if (modo === 'vivo') calcularVivo(caja); else calcularRevision(caja); }
        catch (e) { caja.innerHTML = U.nota(esc(e.message), true); }
      }

      function calcularDatos(caja) {
        var E = est.leer();
        var tAz = $('#rpAz').value, tHz = $('#rpHz').value.trim();
        var hz0 = tHz ? A.leerAnguloMedido(tHz) : 0;
        var leido = [];
        if (tHz && !Number.isFinite(hz0)) { caja.innerHTML = U.nota('No entiendo la lectura Hz de la referencia. Escríbela como 0 00 00 o 45 30 15.', true); return; }
        if (tHz) leido.push('Hz en la referencia ' + gms(hz0));
        var d = { estacion: E, hzReferencia: hz0, hi: U.leerNumero($('#rpHi').value), hr: U.leerNumero($('#rpHr').value) };
        if ($('#rpOri').value === 'azimut') {
          var az = C.rumboAzimut.leerDireccion(tAz);
          if (tAz.trim() && !Number.isFinite(az)) { caja.innerHTML = U.nota('No entiendo esa dirección. Escribe un azimut (45 00 00) o un rumbo (N 45 E).', true); return; }
          if (Number.isFinite(az)) leido.push('Azimut a la referencia ' + gms(az));
          d.azimutReferencia = az;
        } else {
          var Rf = ref.leer();
          if (Number.isFinite(Rf.n) && Number.isFinite(Rf.e)) d.referencia = Rf;
        }
        $('#rpLeido').innerHTML = leido.length ? U.leido(esc(leido.join(' · '))) : '';
        var L = lista($('#rpLista').value);
        if (L.faltantes.length) { caja.innerHTML = U.nota('No están en la libreta: ' + esc(L.faltantes.slice(0, 10).join(', ')) + '.', true); return; }
        if (!Number.isFinite(E.n) || !Number.isFinite(E.e) || (!d.referencia && !Number.isFinite(d.azimutReferencia)) || !L.puntos.length) {
          caja.innerHTML = U.nota('Falta la estación, la referencia (punto o azimut) o los puntos a replantear (por ejemplo 1-6).');
          return;
        }
        d.puntos = L.puntos;
        var r = R.datosReplanteo(d);
        var conV = r.filas.some(function (f) { return f.cenital != null; });
        var avisos = [];
        if (r.filas.some(function (f) { return f.enLaEstacion; })) avisos.push('Hay puntos en la misma posición que la estación (no tienen ángulo).');
        if (Number.isFinite(d.hi) && Number.isFinite(d.hr) && !Number.isFinite(E.z)) avisos.push('Para la distancia inclinada falta la elevación de la estación.');
        var tabla = '<div class="planilla"><table translate="no"><thead><tr><th>Punto</th><th>Ángulo a la derecha</th><th>Lectura Hz</th><th>Distancia horizontal</th>' +
          (conV ? '<th>Distancia inclinada</th><th>Ángulo cenital</th>' : '') + '<th>Azimut</th><th>Rumbo</th></tr></thead><tbody>' +
          r.filas.map(function (f) {
            return '<tr><td>' + esc(f.p) + '</td><td class="coord">' + gms(f.angulo) + '</td><td class="coord">' + gms(f.hz) + '</td><td class="coord">' + f3(f.distancia) + '</td>' +
              (conV ? '<td>' + (f.distanciaInclinada == null ? '—' : f3(f.distanciaInclinada)) + '</td><td>' + gms(f.cenital) + '</td>' : '') +
              '<td>' + gms(f.azimut) + '</td><td>' + (f.azimut == null ? '—' : C.rumboAzimut.formatearRumbo(C.rumboAzimut.azimutARumbo(f.azimut))) + '</td></tr>';
          }).join('') + '</tbody></table></div>';
        var refs = L.puntos.map(function (p) { return { nombre: String(p.p), n: p.n, e: p.e, desde: E }; });
        if (d.referencia) refs.unshift({ nombre: ref.nombre('ref.').replace(/^punto /, ''), n: d.referencia.n, e: d.referencia.e, desde: E });
        caja.innerHTML = U.resultado({
          titulo: 'Datos para replantear · ' + r.filas.length + (r.filas.length === 1 ? ' punto' : ' puntos') + ' desde ' + esc(nombreEst()),
          boton: '<span class="actions"><button type="button" id="rpCopiar">Copiar tabla</button></span>',
          nota: avisos.join(' '),
          principales: U.celda('Azimut a la referencia', gms(r.azimutReferencia), 'big') + U.celda('Hz en la referencia', gms(hz0), 'big') +
            U.celda('Puntos', String(r.filas.length), 'big'),
          lateral: U.croquis([{ nombre: nombreEst(), n: E.n, e: E.e }], 'La estación y los puntos. Los ángulos son a la derecha (horarios) desde la referencia.', { abierto: true, refs: refs }),
          extra: tabla
        });
        $('#rpCopiar').addEventListener('click', function () {
          U.copiar('Estacion\t' + nombreEst() + '\nAzimut a la referencia\t' + gms(r.azimutReferencia) + '\nHz en la referencia\t' + gms(hz0) + '\n\n' +
            ['Punto', 'Angulo a la derecha', 'Lectura Hz', 'Distancia horizontal'].concat(conV ? ['Distancia inclinada', 'Angulo cenital'] : []).concat(['Azimut']).join('\t') + '\n' +
            r.filas.map(function (f) {
              return [f.p, gms(f.angulo), gms(f.hz), f3(f.distancia)].concat(conV ? [f.distanciaInclinada == null ? '' : f3(f.distanciaInclinada), gms(f.cenital)] : []).concat([gms(f.azimut)]).join('\t');
            }).join('\n'));
        });
      }

      /** Orientación como en calcularDatos; null si falta (entonces no se dan Hz ni ángulo). */
      function orientacion(E) {
        var tHz = $('#rpHz').value.trim(), hz0 = tHz ? A.leerAnguloMedido(tHz) : 0;
        if (!Number.isFinite(hz0)) return null;
        var d = { estacion: E, hzReferencia: hz0, hi: U.leerNumero($('#rpHi').value), hr: U.leerNumero($('#rpHr').value) };
        if ($('#rpOri').value === 'azimut') {
          var az = C.rumboAzimut.leerDireccion($('#rpAz').value);
          if (!Number.isFinite(az)) return null;
          d.azimutReferencia = az;
        } else {
          var Rf = ref.leer();
          if (!Number.isFinite(Rf.n) || !Number.isFinite(Rf.e)) return null;
          d.referencia = Rf;
        }
        return d;
      }

      function calcularVivo(caja) {
        $('#rpLeido').innerHTML = '';
        var L = lista($('#rpLista').value);
        if (L.faltantes.length) { caja.innerHTML = U.nota('No están en la libreta: ' + esc(L.faltantes.slice(0, 10).join(', ')) + '.', true); return; }
        if (!L.puntos.length) { caja.innerHTML = U.nota('Escribe los puntos a replantear (por ejemplo 1-6) y la estación.'); return; }
        if (vivo.i >= L.puntos.length) vivo.i = L.puntos.length - 1;
        var P = L.puntos[vivo.i], E = est.leer(), conE = Number.isFinite(E.n) && Number.isFinite(E.e) ? E : null;
        var fila = null, o = conE ? orientacion(E) : null;
        if (o) { o.puntos = [P]; fila = R.datosReplanteo(o).filas[0]; }
        var tol = U.leerNumero($('#rpTolV').value); if (!Number.isFinite(tol) || tol <= 0) tol = 0.02;
        var m = vivo.medida && vivo.medida.p === String(P.p) ? vivo.medida : null;
        var principales, secundarias = '', nota = '', notaError = false;
        if (m) {
          var r = m.r;
          principales = (r.alejar != null ? U.celda(r.alejar >= 0 ? 'Alejar' : 'Acercar', cm(r.alejar) + ' m', 'big') + U.celda(r.derecha >= 0 ? 'Derecha' : 'Izquierda', cm(r.derecha) + ' m', 'big') : '') +
            (r.dz != null ? U.celda(r.dz > 0 ? 'Relleno' : r.dz < 0 ? 'Corte' : 'A nivel', cm(r.dz) + ' m', 'big') : '') +
            U.celda('Diferencia', f3(r.distancia) + ' m', 'big');
          secundarias = U.celda('ΔN', r.dN.toFixed(3)) + U.celda('ΔE', r.dE.toFixed(3)) + U.celda('Mover hacia (azimut)', gms(r.azimut)) +
            U.celda(m.gnss ? 'GNSS (' + esc(m.gnss) + ')' : 'Medido', 'N ' + f3(m.medido.n) + ' · E ' + f3(m.medido.e) + (Number.isFinite(m.medido.z) ? ' · Z ' + f3(m.medido.z) : ''));
          if (r.distancia <= tol) nota = 'Dentro de la tolerancia de ' + f3(tol) + ' m: marca el punto y pasa al siguiente.';
          else { nota = 'Fuera de la tolerancia de ' + f3(tol) + ' m: mueve el prisma y vuelve a medir.'; notaError = true; }
          if (!conE) nota += ' Escribe la estación para saber cuánto acercar o alejar.';
        } else {
          principales = fila && !fila.enLaEstacion ? U.celda('Gira a Hz', gms(fila.hz), 'big') + U.celda('Distancia', f3(fila.distancia) + ' m', 'big')
            : U.celda('Punto', esc(P.p), 'big');
          nota = 'Esperando la medida de la estación…' + (!conE ? ' Escribe la estación para el ángulo y la distancia.' : !o ? ' Con la orientación (referencia o azimut) se da la lectura Hz.' : '');
        }
        if (fila && m) secundarias = U.celda('Hz al punto', gms(fila.hz)) + U.celda('Distancia al punto', f3(fila.distancia) + ' m') + secundarias;
        caja.innerHTML = U.resultado({
          titulo: 'Replanteo en vivo · punto ' + esc(P.p) + ' (' + (vivo.i + 1) + ' de ' + L.puntos.length + ')',
          boton: '<span class="actions"><button type="button" id="rpAnt" aria-label="Punto anterior"' + (vivo.i ? '' : ' disabled') + '>‹ Anterior</button>' +
            '<button type="button" id="rpSig" class="primary"' + (vivo.i < L.puntos.length - 1 ? '' : ' disabled') + '>Siguiente ›</button></span>',
          nota: esc(nota), notaError: notaError,
          principales: principales, secundarias: secundarias,
          extra: '<p class="hint" translate="no" style="margin-top:6px">Proyecto: N ' + f3(P.n) + ' · E ' + f3(P.e) + (Number.isFinite(P.z) ? ' · Z ' + f3(P.z) : '') + (P.d ? ' · ' + esc(P.d) : '') + '</p>'
        });
        $('#rpAnt').addEventListener('click', function () { if (vivo.i > 0) { vivo.i--; calcular(); } });
        $('#rpSig').addEventListener('click', function () { vivo.i++; calcular(); });
      }

      // cada medida que llega de la estación (index.html → onBtLine)
      document.addEventListener('bajada:medida', function (ev) {
        if ($('#rpModo').value !== 'vivo') return;
        var L = lista($('#rpLista').value);
        if (L.faltantes.length || !L.puntos.length) return;
        var P = L.puntos[Math.min(vivo.i, L.puntos.length - 1)], med = ev.detail, E = est.leer();
        var r = R.revisarReplanteo({ proyecto: P, replanteado: med, estacion: Number.isFinite(E.n) && Number.isFinite(E.e) ? E : null });
        vivo.medida = { p: String(P.p), r: r, medido: { n: med.n, e: med.e, z: med.z } };
        if ($('#rpGuardar').checked) { if (!med.d) med.d = 'REPLANTEO ' + P.p; }
        else { ev.preventDefault(); try { navigator.vibrate && navigator.vibrate(60); } catch (e) { /* sin vibración */ } }
        calcular();
      });

      // con un receptor GNSS la posición llega cada segundo: se compara sin guardar (js/ui/gnss-vivo.js)
      document.addEventListener('bajada:gnss', function (ev) {
        if ($('#rpModo').value !== 'vivo') return;
        var L = lista($('#rpLista').value);
        if (L.faltantes.length || !L.puntos.length) return;
        var P = L.puntos[Math.min(vivo.i, L.puntos.length - 1)], med = ev.detail, E = est.leer();
        vivo.medida = { p: String(P.p), r: R.revisarReplanteo({ proyecto: P, replanteado: med, estacion: Number.isFinite(E.n) && Number.isFinite(E.e) ? E : null }),
          medido: { n: med.n, e: med.e, z: med.z }, gnss: med.nombreCalidad };
        calcular();
      });

      function calcularRevision(caja) {
        var P = lista($('#rpProy').value), Q = lista($('#rpRepl').value);
        var falt = P.faltantes.concat(Q.faltantes);
        if (falt.length) { caja.innerHTML = U.nota('No están en la libreta: ' + esc(falt.slice(0, 10).join(', ')) + '.', true); return; }
        if (!P.puntos.length || !Q.puntos.length) { caja.innerHTML = U.nota('Escribe los puntos de proyecto y los replanteados (por ejemplo 1-6 y 101-106).'); return; }
        if (P.puntos.length !== Q.puntos.length) { caja.innerHTML = U.nota('Hay ' + P.puntos.length + ' puntos de proyecto y ' + Q.puntos.length + ' replanteados: deben ser los mismos, en el mismo orden.', true); return; }
        var E = est.leer(), conE = Number.isFinite(E.n) && Number.isFinite(E.e) ? E : null;
        var tol = U.leerNumero($('#rpTol').value);
        var filas = P.puntos.map(function (p, i) { var r = R.revisarReplanteo({ proyecto: p, replanteado: Q.puntos[i], estacion: conE }); r.p = p; r.q = Q.puntos[i]; return r; });
        var fuera = Number.isFinite(tol) ? filas.filter(function (r) { return r.distancia > tol; }) : [];
        var mayor = filas.reduce(function (m, r) { return r.distancia > m.distancia ? r : m; }, filas[0]);
        var conZ = filas.some(function (r) { return r.dz != null; }), conMov = filas.some(function (r) { return r.alejar != null; });
        var tabla = '<div class="planilla"><table translate="no"><thead><tr><th>Proyecto</th><th>Replanteado</th><th>ΔN</th><th>ΔE</th><th>Diferencia</th><th>Mover hacia (azimut)</th>' +
          (conMov ? '<th>Acercar / alejar</th><th>Izquierda / derecha</th>' : '') + (conZ ? '<th>Corte / relleno</th>' : '') + '</tr></thead><tbody>' +
          filas.map(function (r) {
            var mal = Number.isFinite(tol) && r.distancia > tol;
            return '<tr><td>' + esc(r.p.p) + '</td><td>' + esc(r.q.p) + '</td><td>' + r.dN.toFixed(3) + '</td><td>' + r.dE.toFixed(3) + '</td>' +
              '<td class="coord"' + (mal ? ' style="color:var(--danger);font-weight:600"' : '') + '>' + f3(r.distancia) + '</td><td>' + gms(r.azimut) + '</td>' +
              (conMov ? '<td>' + (r.alejar == null ? '—' : (r.alejar >= 0 ? 'alejar ' : 'acercar ') + cm(r.alejar)) + '</td><td>' + (r.derecha == null ? '—' : (r.derecha >= 0 ? 'derecha ' : 'izquierda ') + cm(r.derecha)) + '</td>' : '') +
              (conZ ? '<td>' + (r.dz == null ? '—' : r.corteRelleno + (r.dz ? ' ' + cm(r.dz) : '')) + '</td>' : '') + '</tr>';
          }).join('') + '</tbody></table></div>';
        caja.innerHTML = U.resultado({
          titulo: 'Revisión del replanteo · ' + filas.length + (filas.length === 1 ? ' punto' : ' puntos'),
          boton: '<span class="actions"><button type="button" id="rpCopiar">Copiar tabla</button></span>',
          nota: fuera.length ? fuera.length + (fuera.length === 1 ? ' punto pasa' : ' puntos pasan') + ' la tolerancia de ' + f3(tol) + ' m: ' + fuera.map(function (r) { return r.p.p; }).join(', ') + '.' : '',
          notaError: fuera.length > 0,
          principales: U.celda('Mayor diferencia', f3(mayor.distancia) + ' m<small>punto ' + esc(mayor.p.p) + '</small>', 'big') +
            U.celda('Puntos revisados', String(filas.length), 'big') +
            (Number.isFinite(tol) ? U.celda('Dentro de tolerancia', (filas.length - fuera.length) + ' de ' + filas.length, 'big') : ''),
          extra: tabla
        });
        $('#rpCopiar').addEventListener('click', function () {
          U.copiar(['Proyecto', 'Replanteado', 'DN', 'DE', 'Diferencia', 'Azimut'].concat(conMov ? ['Alejar(+)/acercar(-)', 'Derecha(+)/izquierda(-)'] : []).concat(conZ ? ['Relleno(+)/corte(-)'] : []).join('\t') + '\n' +
            filas.map(function (r) {
              return [r.p.p, r.q.p, r.dN.toFixed(3), r.dE.toFixed(3), f3(r.distancia), gms(r.azimut)]
                .concat(conMov ? [r.alejar == null ? '' : r.alejar.toFixed(3), r.derecha == null ? '' : r.derecha.toFixed(3)] : [])
                .concat(conZ ? [r.dz == null ? '' : r.dz.toFixed(3)] : []).join('\t');
            }).join('\n'));
        });
      }

      /* ---------- eventos ---------- */
      $('#rpLista').addEventListener('input', function () { vivo.i = 0; vivo.medida = null; });   // antes de recalcular
      CAMPOS.forEach(function (id) { var el = $('#' + id); el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', calcular); });
      $('#rpGuardar').addEventListener('change', guardar);
      document.addEventListener('bajada:puntos', function () { if (!$('#panel-replanteo').hidden) calcular(); });

      U.ejemplos = U.ejemplos || {};
      U.ejemplos.replanteo = function () {
        cargar(EJEMPLO);
        // estación 7 y referencia 8 de la libreta de ejemplo
        var pts = U.puntos();
        var i7 = pts.findIndex(function (p) { return String(p.p) === EJEMPLO.est; }), i8 = pts.findIndex(function (p) { return String(p.p) === EJEMPLO.ref; });
        if (i7 >= 0) { $('#rpEsel').value = String(i7); $('#rpEsel').dispatchEvent(new Event('change')); }
        if (i8 >= 0) { $('#rpRsel').value = String(i8); $('#rpRsel').dispatchEvent(new Event('change')); }
        calcular();
      };

      var g = null;
      try { g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { g = null; }
      cargar(g || { rpModo: 'datos', rpOri: 'punto' });
      calcular();
    }
  });
})();
