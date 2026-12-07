/* Menú Cálculos · pestaña Nivelación (solo interfaz; la fórmula está en js/cogo/nivelacion.js)
   Registro de nivelación diferencial como en la libreta: lectura atrás (+), intermedia, adelante (−). */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-nivelacion';

  // Ejemplo (para el tutorial): del punto 7 al punto 8 del predio de ejemplo, con las esquinas 1 y 2 como intermedias,
  // con un nivel digital de 0.7 mm/km (lecturas a 0.1 mm): cierra con +0.5 mm.
  var EJEMPLO = {
    tipo: 'ligada', reparto: 'distancia', k: '4', sig: '0.7', salidaSel: '7', salida: '522.104', llegadaSel: '8', llegada: '522.310',
    filas: [['7', '1.4023', '', '', '25', ''], ['1', '', '0.0921', '', '', ''], ['PL-1', '1.3848', '', '1.6112', '22', '27'],
      ['2', '', '0.2903', '', '', ''], ['8', '', '', '0.9694', '', '24']]
  };
  var VACIAS = [['BN-1', '', '', '', '', ''], ['', '', '', '', '', ''], ['', '', '', '', '', '']];
  var COLS = ['Punto', 'Atrás (+)', 'Intermedia', 'Adelante (−)', 'Dist. atrás (m)', 'Dist. adelante (m)'];

  function mm(v) { var t = (v * 1000).toFixed(1); return (/^-?0\.0$/.test(t) ? '0.0' : (v > 0 ? '+' : '') + t) + ' mm'; }
  function f4(v) { return Number.isFinite(v) ? v.toFixed(4) : ''; }

  U.registrar({
    id: 'nivelacion',
    titulo: 'Nivelación',
    html:
      U.nota('Registro de nivelación diferencial, como en la libreta: en cada renglón, el punto y su lectura <b>atrás (+)</b>, <b>intermedia</b> o <b>adelante (−)</b>. ' +
        'Calcula alturas de aparato y elevaciones, hace la comprobación aritmética y, si llegas a un banco conocido, el error de cierre y la compensación.') +
      '<div class="calc-pts">' +
        '<fieldset><legend>Bancos de nivel</legend><div class="setup">' +
          '<label>Tipo de nivelación<select id="nvTipo"><option value="ligada">Ligada (llega a otro banco conocido)</option>' +
            '<option value="cerrada">Cerrada (regresa al banco de salida)</option><option value="abierta">Abierta (sin comprobación)</option></select></label>' +
          '<label>Banco de salida (de la libreta)<select id="nvSalidaSel"></select></label>' +
          '<label>Elevación del banco de salida<input id="nvSalida" inputmode="decimal" placeholder="0.000"></label>' +
          '<label class="nv-llegada">Banco de llegada (de la libreta)<select id="nvLlegadaSel"></select></label>' +
          '<label class="nv-llegada">Elevación del banco de llegada<input id="nvLlegada" inputmode="decimal" placeholder="0.000"></label>' +
        '</div></fieldset>' +
        '<fieldset class="nv-cierre"><legend>Compensación</legend><div class="setup">' +
          '<label>Repartir el error<select id="nvReparto"><option value="distancia">Proporcional a la distancia</option><option value="estaciones">Igual en cada estación (aparato)</option></select></label>' +
          '<label>Tolerancia: k en mm·√km (opcional)<input id="nvK" inputmode="decimal" placeholder="Ej. 12"></label>' +
          '<label>Precisión del nivel en mm/km (opcional)<input id="nvSig" inputmode="decimal" placeholder="Ej. 0.7"></label>' +
        '</div><p class="datos-leidos" style="margin-top:8px">La tolerancia es <b>T = k·√K</b>, con K = kilómetros nivelados (ida y vuelta, si es cerrada). ' +
          'El valor de k lo fija tu norma o contrato según la clase de nivelación. ' +
          'La precisión del nivel es la de su ficha técnica (desviación por km de doble nivelada, ISO 17123-2); con ella la app te dice si el cierre ' +
          'pasa lo que tu equipo debe dar (3 veces σ·√(2K)). Las dos son opcionales y necesitan las distancias.</p></fieldset>' +
      '</div>' +
      '<fieldset class="calc-wide"><legend>Registro de campo</legend>' +
        '<div class="registro"><table translate="no"><thead><tr>' + COLS.map(function (c) { return '<th>' + c + '</th>'; }).join('') +
          '<th>Altura de aparato</th><th>Elevación</th><th></th></tr></thead><tbody id="nvFilas"></tbody></table></div>' +
        '<div class="actions" style="margin-top:10px"><button type="button" id="nvMas">Agregar renglón</button><button type="button" id="nvLimpiar">Limpiar registro</button></div>' +
        '<p class="hint" style="margin-top:8px">El primer renglón es el banco de salida, con lectura atrás. En un punto de liga van las dos: adelante (desde la estación anterior) y atrás (desde la nueva). ' +
          'Los puntos intermedios llevan solo lectura intermedia. El último renglón lleva solo lectura adelante. Las distancias son opcionales (sirven para repartir el error y para la tolerancia).</p>' +
      '</fieldset>' +
      '<div id="nvRes" aria-live="polite"></div>',
    iniciar: function () {
      var ultimo = null;

      /* ---------- bancos tomados de la libreta (solo puntos con elevación) ---------- */
      function opcionesBanco(sel) {
        return '<option value="">Escribir la elevación</option>' + U.puntos().filter(function (p) { return Number.isFinite(p.z); }).map(function (p) {
          var v = esc(p.p); return '<option value="' + v + '"' + (String(p.p) === sel ? ' selected' : '') + '>' + v + (p.d ? ' · ' + esc(p.d) : '') + '</option>';
        }).join('');
      }
      function llenarBancos() {
        $('#nvSalidaSel').innerHTML = opcionesBanco($('#nvSalidaSel').value);
        $('#nvLlegadaSel').innerHTML = opcionesBanco($('#nvLlegadaSel').value);
      }
      function punto(nombre) { return U.puntos().filter(function (p) { return String(p.p) === nombre; })[0]; }
      function textoZ(p) { return p.txt && p.txt.z && parseFloat(p.txt.z) === p.z ? p.txt.z : String(p.z); }
      function elegirBanco(selId, inputId, fila) {
        var p = punto($('#' + selId).value);
        if (!p) return;
        $('#' + inputId).value = textoZ(p);
        var trs = document.querySelectorAll('#nvFilas tr');
        var tr = trs[fila < 0 ? trs.length - 1 : fila];
        if (tr) tr.querySelector('[data-c="0"]').value = String(p.p);
      }

      /* ---------- registro ---------- */
      function filasHtml(filas) {
        return filas.map(function (f, i) {
          return '<tr>' + COLS.map(function (c, k) {
            return '<td><input data-c="' + k + '" value="' + esc(f[k] || '') + '"' + (k ? ' inputmode="decimal"' : ' autocomplete="off"') + ' aria-label="' + c + '"></td>';
          }).join('') + '<td class="coord nv-ai"></td><td class="coord nv-z"></td>' +
            '<td><button class="del" type="button" data-quitar="' + i + '" aria-label="Quitar renglón">×</button></td></tr>';
        }).join('');
      }
      function leerFilas() {
        return Array.prototype.map.call(document.querySelectorAll('#nvFilas tr'), function (tr) {
          return COLS.map(function (c, k) { return tr.querySelector('[data-c="' + k + '"]').value; });
        });
      }
      function ponerFilas(filas) { $('#nvFilas').innerHTML = filasHtml(filas); }

      var CAMPOS = { tipo: 'nvTipo', reparto: 'nvReparto', k: 'nvK', sig: 'nvSig', salidaSel: 'nvSalidaSel', salida: 'nvSalida', llegadaSel: 'nvLlegadaSel', llegada: 'nvLlegada' };
      function guardar() {
        var d = { filas: leerFilas() };
        Object.keys(CAMPOS).forEach(function (k) { d[k] = $('#' + CAMPOS[k]).value; });
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }
      function cargar(d) {
        llenarBancos();
        Object.keys(CAMPOS).forEach(function (k) {
          var el = $('#' + CAMPOS[k]);
          if (el.tagName === 'SELECT') { el.value = d[k] || ''; if (el.selectedIndex < 0) el.selectedIndex = 0; }
          else el.value = d[k] || '';
        });
        ponerFilas(d.filas && d.filas.length ? d.filas : VACIAS);
      }

      /* ---------- cálculo ---------- */
      function calcular() {
        guardar();
        ultimo = null;
        var caja = $('#nvRes'), tipo = $('#nvTipo').value;
        document.querySelectorAll('#panel-nivelacion .nv-llegada').forEach(function (el) { el.hidden = tipo !== 'ligada'; });
        document.querySelector('#panel-nivelacion .nv-cierre').hidden = tipo === 'abierta';
        var trs = document.querySelectorAll('#nvFilas tr');
        trs.forEach(function (tr) { tr.querySelector('.nv-ai').textContent = ''; tr.querySelector('.nv-z').textContent = ''; });

        var usadas = [], registro = [], malas = [], dec = 3;
        leerFilas().forEach(function (f, i) {
          if (!f.join('').trim()) return;
          var num = function (k) {
            if (!f[k].trim()) return null;
            if (k >= 1 && k <= 3) { var m = /[.,](\d+)\s*$/.exec(f[k].trim()); if (m) dec = Math.min(5, Math.max(dec, m[1].length)); }
            var v = U.leerNumero(f[k]);
            if (!Number.isFinite(v)) malas.push(COLS[k].toLowerCase() + ' en ' + (f[0].trim() || 'el renglón ' + (i + 1)));
            return v;
          };
          registro.push({ punto: f[0], atras: num(1), intermedia: num(2), adelante: num(3), distAtras: num(4), distAdelante: num(5) });
          usadas.push(i);
        });
        if (malas.length) { caja.innerHTML = U.nota('No entiendo el número de: ' + esc(malas.join(', ')) + '.', true); return; }
        var salida = U.leerNumero($('#nvSalida').value), llegada = U.leerNumero($('#nvLlegada').value);
        if (!Number.isFinite(salida) || registro.length < 2 || (tipo === 'ligada' && !Number.isFinite(llegada))) {
          caja.innerHTML = U.nota('Falta la elevación del banco de salida' + (tipo === 'ligada' ? ', la del banco de llegada' : '') + ' o al menos 2 renglones con lecturas.');
          return;
        }
        var datos = { cotaInicial: salida, registro: registro, reparto: $('#nvReparto').value };
        if (tipo === 'ligada') datos.cotaFinal = llegada;
        if (tipo === 'cerrada') datos.cotaFinal = salida;
        var r;
        try { r = C.nivelacion.nivelacion(datos); } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        ultimo = r;
        var fz = function (v) { return Number.isFinite(v) ? v.toFixed(dec) : ''; };

        // en la tabla, como en la libreta: altura de aparato y elevación (compensada si hay cierre)
        r.filas.forEach(function (f, k) {
          var tr = trs[usadas[k]];
          tr.querySelector('.nv-ai').textContent = f.alturaAparato == null ? '' : fz(f.alturaAparatoCompensada);
          tr.querySelector('.nv-z').textContent = fz(f.cotaCompensada);
        });

        var avisos = [], tolTxt = '';
        var kmm = U.leerNumero($('#nvK').value);
        if (r.error != null && Number.isFinite(kmm) && kmm > 0) {
          if (r.distancia == null) tolTxt = '<small>para la tolerancia faltan las distancias</small>';
          else {
            var tol = C.nivelacion.toleranciaNivelacion(kmm, r.distancia / 1000);
            var pasa = Math.abs(r.error) > tol;
            tolTxt = '<small>tolerancia ±' + (tol * 1000).toFixed(1) + ' mm' + (pasa ? ' · NO cumple' : ' · cumple') + '</small>';
            if (pasa) avisos.push({ t: 'El error de cierre (' + mm(r.error) + ') pasa la tolerancia de ±' + (tol * 1000).toFixed(1) + ' mm. Revisa las lecturas o repite la nivelación antes de compensar.', error: true });
          }
        }
        var sig = U.leerNumero($('#nvSig').value), espTxt = '';
        if (r.error != null && Number.isFinite(sig) && sig > 0) {
          if (r.distancia == null) espTxt = '<small>para comparar con tu nivel faltan las distancias</small>';
          else {
            var esp = 3 * C.nivelacion.errorEsperadoNivel(sig, r.distancia / 1000);
            var sale = Math.abs(r.error) > esp;
            espTxt = '<small>esperado con tu nivel ±' + (esp * 1000).toFixed(1) + ' mm' + (sale ? ' · lo pasa' : ' · bien') + '</small>';
            if (sale) avisos.push({ t: 'El error de cierre (' + mm(r.error) + ') es mayor que lo que da tu nivel en ' + f3(r.distancia) + ' m (±' + (esp * 1000).toFixed(1) +
              ' mm, 3 veces su precisión). Revisa lecturas, puntos de liga y el estadal antes de compensar.', error: true });
          }
        }
        if (Math.abs(r.comprobacion) > 1e-9) avisos.push({ t: 'La comprobación aritmética no cuadra: hay un error de cálculo.', error: true });
        if (tipo === 'abierta') avisos.push({ t: 'Una nivelación abierta no llega a un banco conocido: no hay forma de saber si hubo un error de lectura. Si puedes, ciérrala.' });

        var planilla = '<div class="planilla"><table translate="no"><thead><tr><th>Punto</th><th>Atrás (+)</th><th>Altura de aparato</th><th>Intermedia</th><th>Adelante (−)</th>' +
          '<th>Elevación calculada</th><th>Corrección</th><th>Elevación' + (r.compensada ? ' compensada' : '') + '</th></tr></thead><tbody>' +
          r.filas.map(function (f, k) {
            var o = registro[k];
            return '<tr><td>' + esc(f.punto) + '</td><td>' + (o.atras == null ? '' : fz(o.atras)) + '</td>' +
              '<td>' + (f.alturaAparato == null ? '' : fz(f.alturaAparatoCompensada)) + '</td>' +
              '<td>' + (o.intermedia == null ? '' : fz(o.intermedia)) + '</td><td>' + (o.adelante == null ? '' : fz(o.adelante)) + '</td>' +
              '<td>' + fz(f.cota) + '</td><td>' + (f.correccion == null ? '' : f4(f.correccion)) + '</td><td class="coord">' + fz(f.cotaCompensada) + '</td></tr>';
          }).join('') +
          '<tr class="suma"><td>Sumas</td><td>' + fz(r.sumaAtras) + '</td><td></td><td></td><td>' + fz(r.sumaAdelante) + '</td><td colspan="3"></td></tr>' +
          '</tbody></table></div>';

        var comprob = 'Σ atrás − Σ adelante = ' + fz(r.sumaAtras - r.sumaAdelante) + ' = desnivel' + (Math.abs(r.comprobacion) <= 1e-9 ? ' ✓' : ' ✗');
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · nivelación ' + tipo + ' con ' + r.estaciones + (r.estaciones === 1 ? ' estación' : ' estaciones'),
          boton: '<span class="actions"><button type="button" id="nvCopiar">Copiar planilla</button><button type="button" id="nvLibreta">Poner las elevaciones en la libreta</button></span>',
          nota: avisos.map(function (a) { return a.t; }).join(' '),
          notaError: avisos.some(function (a) { return a.error; }),
          principales:
            (r.error != null ? U.celda('Error de cierre', mm(r.error) + tolTxt + espTxt, 'big') : '') +
            U.celda('Desnivel total', (r.desnivel > 0 ? '+' : '') + fz(r.desnivel) + ' m<small>' + comprob + '</small>', 'big') +
            U.celda('Elevación de ' + esc(r.filas[r.filas.length - 1].punto), fz(r.filas[r.filas.length - 1].cotaCompensada), 'big'),
          secundarias:
            U.celda('Suma de lecturas atrás', fz(r.sumaAtras)) +
            U.celda('Suma de lecturas adelante', fz(r.sumaAdelante)) +
            U.celda('Distancia nivelada', r.distancia == null ? '—<small>faltan distancias</small>' : f3(r.distancia) + ' m') +
            (r.error != null ? U.celda('Repartido', $('#nvReparto').value === 'distancia' ? 'por distancia' : 'por estación') : ''),
          extra: planilla
        });

        $('#nvCopiar').addEventListener('click', function () {
          U.copiar(['Punto', 'Atras', 'Altura de aparato', 'Intermedia', 'Adelante', 'Elevacion calculada', 'Correccion', 'Elevacion'].join('\t') + '\n' +
            r.filas.map(function (f, k) {
              var o = registro[k];
              return [f.punto, o.atras == null ? '' : fz(o.atras), f.alturaAparato == null ? '' : fz(f.alturaAparatoCompensada),
                o.intermedia == null ? '' : fz(o.intermedia), o.adelante == null ? '' : fz(o.adelante), fz(f.cota),
                f.correccion == null ? '' : f4(f.correccion), fz(f.cotaCompensada)].join('\t');
            }).join('\n') + '\n\nSuma atras\t' + fz(r.sumaAtras) + '\nSuma adelante\t' + fz(r.sumaAdelante) +
            '\nDesnivel\t' + fz(r.desnivel) + (r.error != null ? '\nError de cierre\t' + (r.error * 1000).toFixed(1) + ' mm' : ''));
        });
        $('#nvLibreta').addEventListener('click', ponerEnLibreta);
      }

      // Los puntos del registro que ya están en la libreta (mismo número) toman la elevación nivelada.
      // Los bancos no se tocan. Se puede deshacer desde el aviso.
      function ponerEnLibreta() {
        if (!ultimo) return;
        var z = {}, ultimaFila = ultimo.filas.length - 1;
        ultimo.filas.forEach(function (f, k) {
          if (k === 0 || (k === ultimaFila && ultimo.compensada)) return; // bancos conocidos
          // a la nanésima de metro: quita el residuo de las sumas (523.4140000000001) sin perder nada medible
          z[f.punto] = Math.round(f.cotaCompensada * 1e9) / 1e9;
        });
        var cuantos = U.puntos().filter(function (p) { return z.hasOwnProperty(String(p.p)); }).length;
        if (!cuantos) { U.aviso('Ningún punto del registro está en la libreta con el mismo número.'); return; }
        window.Bajada.transformarPuntos(function (p) {
          return z.hasOwnProperty(String(p.p)) ? { n: p.n, e: p.e, z: z[String(p.p)] } : { n: p.n, e: p.e };
        }, 'Elevación nivelada puesta en ' + cuantos + (cuantos === 1 ? ' punto' : ' puntos') + ' de la libreta');
      }

      /* ---------- eventos ---------- */
      $('#nvFilas').addEventListener('input', calcular);
      $('#nvFilas').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-quitar]'); if (!b) return;
        var f = leerFilas(); f.splice(+b.dataset.quitar, 1); ponerFilas(f); calcular();
      });
      $('#nvFilas').addEventListener('keydown', function (ev) {
        // Enter pasa a la siguiente casilla; en la última agrega un renglón, como en una libreta
        if (ev.key !== 'Enter') return;
        var inputs = Array.prototype.slice.call(document.querySelectorAll('#nvFilas input'));
        var i = inputs.indexOf(ev.target);
        if (i === inputs.length - 1) $('#nvMas').click(); else if (i >= 0) inputs[i + 1].focus();
        ev.preventDefault();
      });
      $('#nvMas').addEventListener('click', function () {
        var f = leerFilas(); f.push(['', '', '', '', '', '']); ponerFilas(f);
        var ins = document.querySelectorAll('#nvFilas tr:last-child input'); if (ins[0]) ins[0].focus();
        calcular();
      });
      $('#nvLimpiar').addEventListener('click', function () { ponerFilas(VACIAS); calcular(); });
      ['nvSalida', 'nvLlegada', 'nvK', 'nvSig'].forEach(function (id) { $('#' + id).addEventListener('input', function () {
        if (id === 'nvSalida' || id === 'nvLlegada') $('#' + id + 'Sel').value = ''; calcular();
      }); });
      ['nvTipo', 'nvReparto'].forEach(function (id) { $('#' + id).addEventListener('change', calcular); });
      $('#nvSalidaSel').addEventListener('change', function () { elegirBanco('nvSalidaSel', 'nvSalida', 0); calcular(); });
      $('#nvLlegadaSel').addEventListener('change', function () { elegirBanco('nvLlegadaSel', 'nvLlegada', -1); calcular(); });
      document.addEventListener('bajada:puntos', function () { llenarBancos(); });

      U.ejemplos = U.ejemplos || {};
      U.ejemplos.nivelacion = function () { cargar(EJEMPLO); calcular(); };

      var guardado = null;
      try { guardado = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { guardado = null; }
      cargar(guardado || {});
      calcular();
    }
  });
})();
