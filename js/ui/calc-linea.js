/* Menú Cálculos · pestaña Sobre línea (solo interfaz; la fórmula está en js/cogo/linea.js)
   Cadenamiento y desplazamiento sobre una línea o polilínea de puntos de la libreta, como el
   "estación/desplazamiento" de Civil 3D: + a la derecha, − a la izquierda del sentido de avance. */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, Lm = C.linea, K = C.curvas;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-linea';
  var CAMPOS = ['lnLista', 'lnCad0', 'lnFmt', 'lnModo', 'lnCad', 'lnDesp', 'lnNombre', 'lnPuntos', 'lnDiv', 'lnValor', 'lnVertices', 'lnPrimero'];

  // Ejemplo (para el tutorial): el lado 1–2 del predio de ejemplo, dividido a cada 10 m.
  var EJEMPLO = { lnLista: '1, 2', lnCad0: '0+000', lnFmt: '1000', lnModo: 'dividir', lnDiv: 'cada', lnValor: '10', lnVertices: true };

  function base() { return +$('#lnFmt').value || 1000; }
  function cad(m) { return K.formatearCadenamiento(m, base(), 3); }
  function lado(d) { return Math.abs(d) < 0.0005 ? 'sobre la línea' : d > 0 ? 'a la derecha' : 'a la izquierda'; }
  function desp(d) { var t = Math.abs(d) < 0.0005 ? '0.000' : (d > 0 ? '+' : '−') + Math.abs(d).toFixed(3); return t; }

  U.registrar({
    id: 'linea',
    titulo: 'Sobre línea',
    html:
      U.nota('Puntos sobre una línea de la libreta (o una polilínea de varios puntos), con <b>cadenamiento</b> y <b>desplazamiento</b> como en Civil 3D: ' +
        'el cadenamiento crece del primer punto al último y el desplazamiento es <b>+ a la derecha</b> y <b>− a la izquierda</b> del sentido de avance.') +
      '<div class="calc-pts">' +
        '<fieldset><legend>Línea</legend>' +
          '<div class="setup wide"><label>Puntos de la línea, en orden<input id="lnLista" autocomplete="off" placeholder="1, 2  ·  10-14"></label></div>' +
          '<div id="lnListaLeida"></div>' +
          '<div class="setup" style="margin-top:8px">' +
            '<label>Cadenamiento del primer punto<input id="lnCad0" autocomplete="off" placeholder="0+000"></label>' +
            '<label>Formato<select id="lnFmt"><option value="1000">km + m (1+234.567)</option><option value="100">Estaciones de 100 (12+34.567)</option></select></label>' +
          '</div></fieldset>' +
        '<fieldset><legend>Qué quieres calcular</legend>' +
          '<div class="setup wide"><label>Cálculo<select id="lnModo">' +
            '<option value="punto">Coordenadas de un cadenamiento</option>' +
            '<option value="inversa">Cadenamiento de puntos de la libreta</option>' +
            '<option value="dividir">Dividir la línea</option>' +
          '</select></label></div>' +
          '<div class="setup ln-punto" style="margin-top:8px">' +
            '<label>Cadenamiento<input id="lnCad" autocomplete="off" placeholder="0+125.000"></label>' +
            '<label>Desplazamiento (m, + der. / − izq.)<input id="lnDesp" inputmode="decimal" placeholder="0"></label>' +
            '<label>Número del punto nuevo<input id="lnNombre" autocomplete="off"></label>' +
          '</div>' +
          '<div class="setup wide ln-inversa" style="margin-top:8px"><label>Puntos a revisar<input id="lnPuntos" autocomplete="off" placeholder="3  ·  5-8  ·  4, 7"></label></div>' +
          '<div class="setup ln-dividir" style="margin-top:8px">' +
            '<label>Cómo<select id="lnDiv"><option value="partes">En partes iguales</option><option value="cada">Un punto a cada (m)</option></select></label>' +
            '<label><span id="lnValorTit">Número de partes</span><input id="lnValor" inputmode="decimal" placeholder="4"></label>' +
            '<label>Primer número para los puntos nuevos<input id="lnPrimero" autocomplete="off"></label>' +
            '<label class="inline" style="align-self:end"><input type="checkbox" id="lnVertices"> Incluir extremos y vértices en la lista</label>' +
          '</div>' +
          '<p class="datos-leidos ln-dividir" style="margin-top:8px">"A cada" pone los puntos en los cadenamientos redondos (por ejemplo 0+020, 0+040…), como se traza un eje.</p>' +
        '</fieldset>' +
      '</div>' +
      '<div id="lnRes" aria-live="polite"></div>',
    iniciar: function () {
      var ultimo = null;

      function guardar() {
        var d = {};
        CAMPOS.forEach(function (id) { var el = $('#' + id); d[id] = el.type === 'checkbox' ? el.checked : el.value; });
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }
      function cargar(d) {
        CAMPOS.forEach(function (id) {
          var el = $('#' + id), v = d[id];
          if (el.type === 'checkbox') el.checked = !!v;
          else if (el.tagName === 'SELECT') { el.value = v || ''; if (el.selectedIndex < 0) el.selectedIndex = 0; }
          else el.value = v || '';
        });
      }
      function porNombre() { var m = {}; U.puntos().forEach(function (p) { m[String(p.p)] = p; }); return m; }
      function lista(texto) {
        var pts = porNombre(), r = C.cuadro.leerListaVertices(texto, Object.keys(pts));
        return { puntos: r.lista.map(function (k) { var p = pts[k]; return { nombre: k, n: p.n, e: p.e, z: p.z }; }), faltantes: r.faltantes };
      }

      /* ---------- cálculo ---------- */
      function calcular() {
        guardar();
        ultimo = null;
        var caja = $('#lnRes'), modo = $('#lnModo').value;
        ['punto', 'inversa', 'dividir'].forEach(function (m) {
          document.querySelectorAll('#panel-linea .ln-' + m).forEach(function (el) { el.hidden = m !== modo; });
        });
        $('#lnValorTit').textContent = $('#lnDiv').value === 'partes' ? 'Número de partes' : 'Distancia entre puntos (m)';
        if (!$('#lnNombre').value.trim()) $('#lnNombre').placeholder = U.siguienteNumero();
        if (!$('#lnPrimero').value.trim()) $('#lnPrimero').placeholder = U.siguienteNumero();

        var L = lista($('#lnLista').value);
        $('#lnListaLeida').innerHTML = L.faltantes.length ? U.nota('No están en la libreta: ' + esc(L.faltantes.join(', ')) + '.', true)
          : L.puntos.length ? U.leido('Línea: ' + esc(L.puntos.map(function (p) { return p.nombre; }).join(' → '))) : '';
        if (L.faltantes.length) { caja.innerHTML = ''; return; }
        if (L.puntos.length < 2) { caja.innerHTML = U.nota('Escribe al menos 2 puntos de la libreta para la línea, en el orden en que avanza el cadenamiento (por ejemplo 1, 2).'); return; }
        var t0 = $('#lnCad0').value.trim(), c0 = t0 ? K.leerCadenamiento(t0, base()) : 0;
        if (!Number.isFinite(c0)) { caja.innerHTML = U.nota('No entiendo el cadenamiento del primer punto. Escríbelo como 0+000 o en metros.', true); return; }
        try {
          if (modo === 'punto') calcularPunto(L.puntos, c0);
          else if (modo === 'inversa') calcularInversa(L.puntos, c0);
          else calcularDividir(L.puntos, c0);
        } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); }
      }

      function largo(v) { var s = 0; for (var i = 1; i < v.length; i++) s += Math.hypot(v[i].n - v[i - 1].n, v[i].e - v[i - 1].e); return s; }
      function lateralLinea(v, refs, pie) {
        return U.croquis(v, pie || 'La línea va del primer punto al último. Los cuadritos son los puntos calculados.', { abierto: true, refs: refs });
      }

      function calcularPunto(v, c0) {
        var caja = $('#lnRes');
        var tc = $('#lnCad').value.trim(), c = K.leerCadenamiento(tc, base());
        var tdsp = $('#lnDesp').value.trim(), d = tdsp ? U.leerNumero(tdsp.replace('−', '-')) : 0;
        if (!tc) { caja.innerHTML = U.nota('Escribe el cadenamiento del punto (por ejemplo 0+125 o 125).'); return; }
        if (!Number.isFinite(c)) { caja.innerHTML = U.nota('No entiendo el cadenamiento. Escríbelo como 0+125.000 o en metros.', true); return; }
        if (!Number.isFinite(d)) { caja.innerHTML = U.nota('No entiendo el desplazamiento. Escribe los metros: positivo a la derecha, negativo a la izquierda.', true); return; }
        var p = Lm.puntoEnLinea(v, c, d, c0), eje = Lm.puntoEnLinea(v, c, 0, c0);
        var nom = $('#lnNombre').value.trim() || U.siguienteNumero();
        ultimo = { puntos: [{ p: nom, n: p.n, e: p.e }] };
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · punto en ' + cad(c) + (d ? ', ' + Math.abs(d).toFixed(3) + ' m ' + lado(d) : ' sobre la línea'),
          boton: '<span class="actions"><button type="button" id="lnCopiar">Copiar</button><button type="button" id="lnAgregar">Agregar a la libreta</button></span>',
          nota: p.fuera ? 'Ese cadenamiento queda fuera de la línea (de ' + cad(c0) + ' a ' + cad(c0 + largo(v)) + '): se usó la prolongación del ' + (c < c0 ? 'primer' : 'último') + ' tramo.' : '',
          principales: U.celda('Norte (Y)', f3(p.n), 'big') + U.celda('Este (X)', f3(p.e), 'big'),
          secundarias: U.celda('Azimut del tramo', C.angulos.formatearAngulo(p.azimut)) +
            U.celda('Largo de la línea', f3(largo(v)) + ' m'),
          lateral: lateralLinea(v, [{ nombre: nom, n: p.n, e: p.e, desde: eje }])
        });
        $('#lnCopiar').addEventListener('click', function () { U.copiar(nom + '\t' + f3(p.n) + '\t' + f3(p.e) + '\t' + cad(c) + '\t' + desp(d)); });
        $('#lnAgregar').addEventListener('click', function () {
          if (U.agregarALibreta({ p: nom, n: p.n, e: p.e, d: 'CAD ' + cad(c) + (d ? ' ' + desp(d) : '') })) { $('#lnNombre').value = ''; calcular(); }
        });
      }

      function calcularInversa(v, c0) {
        var caja = $('#lnRes');
        var P = lista($('#lnPuntos').value);
        if (P.faltantes.length) { caja.innerHTML = U.nota('No están en la libreta: ' + esc(P.faltantes.join(', ')) + '.', true); return; }
        if (!P.puntos.length) { caja.innerHTML = U.nota('Escribe los puntos de la libreta que quieres revisar (por ejemplo 3, o 5-8).'); return; }
        var filas = P.puntos.map(function (p) { var r = Lm.cadenamientoDesplazamiento(v, p, c0); r.p = p; return r; });
        var avisos = [];
        if (filas.some(function (r) { return r.fuera; })) avisos.push('Los marcados con * quedan antes del inicio o después del final: se midieron sobre la prolongación de la línea.');
        if (filas.some(function (r) { return r.enVertice; })) avisos.push('Los marcados con ° quedan por fuera de una esquina: el desplazamiento se midió al vértice.');
        var marca = function (r) { return r.fuera ? ' *' : r.enVertice ? ' °' : ''; };
        var tabla = '<div class="planilla"><table translate="no"><thead><tr><th>Punto</th><th>Cadenamiento</th><th>Desplazamiento (m)</th><th>Lado</th>' +
          '<th>Norte (Y) en la línea</th><th>Este (X) en la línea</th></tr></thead><tbody>' +
          filas.map(function (r) {
            return '<tr><td>' + esc(r.p.nombre) + '</td><td>' + cad(r.cadenamiento) + marca(r) + '</td><td>' + desp(r.desplazamiento) + '</td><td>' + lado(r.desplazamiento) + '</td>' +
              '<td class="coord">' + f3(r.pie.n) + '</td><td class="coord">' + f3(r.pie.e) + '</td></tr>';
          }).join('') + '</tbody></table></div>';
        var uno = filas.length === 1 ? filas[0] : null;
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · ' + (uno ? 'punto ' + esc(uno.p.nombre) : filas.length + ' puntos') + ' respecto a la línea',
          boton: '<span class="actions"><button type="button" id="lnCopiar">Copiar tabla</button></span>',
          nota: avisos.join(' '),
          principales: uno
            ? U.celda('Cadenamiento', cad(uno.cadenamiento) + marca(uno), 'big') + U.celda('Desplazamiento', desp(uno.desplazamiento) + ' m<small>' + lado(uno.desplazamiento) + '</small>', 'big')
            : U.celda('Puntos', String(filas.length), 'big') + U.celda('Largo de la línea', f3(largo(v)) + ' m', 'big'),
          lateral: lateralLinea(v, filas.map(function (r) { return { nombre: r.p.nombre, n: r.p.n, e: r.p.e, desde: r.pie }; }),
            'Las líneas punteadas van de cada punto a la línea.'),
          extra: tabla
        });
        $('#lnCopiar').addEventListener('click', function () {
          U.copiar('Punto\tCadenamiento\tDesplazamiento\tNorte linea\tEste linea\n' + filas.map(function (r) {
            return [r.p.nombre, cad(r.cadenamiento), desp(r.desplazamiento).replace('−', '-'), f3(r.pie.n), f3(r.pie.e)].join('\t');
          }).join('\n'));
        });
      }

      function calcularDividir(v, c0) {
        var caja = $('#lnRes'), porPartes = $('#lnDiv').value === 'partes';
        var val = U.leerNumero($('#lnValor').value);
        if (!$('#lnValor').value.trim()) { caja.innerHTML = U.nota(porPartes ? 'Escribe en cuántas partes dividir la línea.' : 'Escribe cada cuántos metros va un punto.'); return; }
        var pts = Lm.dividirLinea(v, porPartes ? { partes: val, conVertices: $('#lnVertices').checked } : { cada: val, conVertices: $('#lnVertices').checked }, c0);
        // números para los puntos nuevos (los extremos y vértices conservan el suyo)
        var primero = $('#lnPrimero').value.trim() || U.siguienteNumero(), num = parseInt(primero, 10), esNum = String(num) === primero;
        var k = 0;
        pts.forEach(function (p) { if (p.tipo === 'intermedio') { p.nuevo = esNum ? String(num + k) : primero + '-' + (k + 1); k++; } });
        ultimo = { puntos: pts.filter(function (p) { return p.nuevo; }).map(function (p) { return { p: p.nuevo, n: p.n, e: p.e, d: 'CAD ' + cad(p.cadenamiento) }; }) };
        var tabla = '<div class="planilla"><table translate="no"><thead><tr><th>Punto</th><th>Cadenamiento</th><th>Norte (Y)</th><th>Este (X)</th></tr></thead><tbody>' +
          pts.map(function (p) {
            return '<tr><td>' + esc(p.nuevo || p.nombre) + (p.nuevo ? '' : ' <small>(' + (p.tipo === 'vertice' ? 'vértice' : p.tipo) + ')</small>') + '</td>' +
              '<td>' + cad(p.cadenamiento) + '</td><td class="coord">' + f3(p.n) + '</td><td class="coord">' + f3(p.e) + '</td></tr>';
          }).join('') + '</tbody></table></div>';
        var nuevos = ultimo.puntos.length;
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · ' + nuevos + (nuevos === 1 ? ' punto nuevo' : ' puntos nuevos') + (porPartes ? ' en ' + val + ' partes iguales' : ' a cada ' + val + ' m'),
          boton: '<span class="actions"><button type="button" id="lnCopiar">Copiar tabla</button><button type="button" id="lnAgregar">Agregar a la libreta</button></span>',
          nota: !nuevos ? 'Con esa distancia no cae ningún punto dentro de la línea.' : '',
          principales: U.celda('Puntos nuevos', String(nuevos), 'big') + U.celda('Largo de la línea', f3(largo(v)) + ' m', 'big') +
            (porPartes ? U.celda('Cada parte', f3(largo(v) / val) + ' m', 'big') : ''),
          lateral: lateralLinea(v, pts.filter(function (p) { return p.nuevo; }).map(function (p) { return { nombre: p.nuevo, n: p.n, e: p.e, desde: p }; })),
          extra: tabla
        });
        $('#lnCopiar').addEventListener('click', function () {
          U.copiar('Punto\tCadenamiento\tNorte\tEste\n' + pts.map(function (p) { return [p.nuevo || p.nombre, cad(p.cadenamiento), f3(p.n), f3(p.e)].join('\t'); }).join('\n'));
        });
        $('#lnAgregar').addEventListener('click', agregarVarios);
      }

      function agregarVarios() {
        if (!ultimo || !ultimo.puntos.length) return;
        var existe = porNombre();
        var choca = ultimo.puntos.filter(function (p) { return existe[p.p]; }).map(function (p) { return p.p; });
        if (choca.length) { U.aviso('Ya existen en la libreta: ' + choca.slice(0, 5).join(', ') + (choca.length > 5 ? '…' : '') + '. Cambia el primer número.'); return; }
        ultimo.puntos.forEach(function (p) { window.Bajada.agregar({ p: p.p, n: p.n, e: p.e, z: null, d: p.d }); });
        U.aviso(ultimo.puntos.length + ' puntos agregados a la libreta');
        $('#lnPrimero').value = ''; calcular();
      }

      /* ---------- eventos ---------- */
      CAMPOS.forEach(function (id) {
        var el = $('#' + id);
        el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', calcular);
      });
      document.addEventListener('bajada:puntos', function () { if (!$('#panel-linea').hidden) calcular(); });

      U.ejemplos = U.ejemplos || {};
      U.ejemplos.linea = function () { cargar(EJEMPLO); calcular(); };

      var g = null;
      try { g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { g = null; }
      cargar(g || { lnModo: 'punto', lnFmt: '1000', lnDiv: 'partes' });
      calcular();
    }
  });
})();
