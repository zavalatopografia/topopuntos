/* Menú Cálculos · pestaña Perfil y secciones (solo interfaz; fórmulas en js/cogo/perfiles.js y js/cogo/alineamiento.js).
 * Eje con puntos de la libreta (con curvas horizontales y espirales en sus PI, si llevan), perfil del terreno sobre la superficie (TIN), rasante con curvas verticales,
 * sección tipo con bombeo y taludes, áreas de corte y terraplén, volúmenes y curva masa; DXF con todo dibujado. */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-perfiles';
  var CAMPOS = ['pfEjeDe', 'pfEje', 'pfCurvas', 'pfCad0', 'pfInt', 'pfTerreno', 'pfPiv', 'pfIzq', 'pfDer', 'pfBombeo', 'pfTc', 'pfTt', 'pfCunP', 'pfCunT', 'pfCunB', 'pfCapas', 'pfAi', 'pfAd', 'pfAbund', 'pfExag'];

  var A = C.angulos;
  function cad(m) { return C.curvas.formatearCadenamiento(m, 1000, 2); }
  function miles(v, d) { return Number.isFinite(v) ? v.toLocaleString('es-MX', { minimumFractionDigits: d == null ? 3 : d, maximumFractionDigits: d == null ? 3 : d }) : '—'; }
  function campo(id, etq, ph, extra) { return '<label>' + etq + '<input id="' + id + '" inputmode="decimal" autocomplete="off" placeholder="' + ph + '"' + (extra || '') + '></label>'; }

  U.registrar({
    id: 'perfiles',
    titulo: 'Perfil y secciones',
    html:
      U.nota('Saca el perfil del terreno a lo largo de un eje y las secciones transversales sobre la superficie (TIN). Con la rasante y la sección tipo ' +
        'calcula las áreas de corte y terraplén, los volúmenes y la curva masa, y lo dibuja todo en DXF. Si abriste un LandXML con eje (de Civil 3D, por ejemplo), puedes usar ese eje, su rasante y su superficie.') +
      '<div class="calc-pts">' +
        '<fieldset><legend>Eje y terreno</legend><div class="setup">' +
          '<label class="wide pf-de-archivo">Eje<select id="pfEjeDe"></select></label>' +
          '<label class="wide pf-lib">Puntos del eje, en orden<input id="pfEje" autocomplete="off" placeholder="1, 5, 9  ·  101-110"></label>' +
          campo('pfCad0', 'Cadenamiento inicial', '0+000') +
          campo('pfInt', 'Estaciones cada (m)', '20') +
          '<label class="wide">Terreno<select id="pfTerreno"><option value="todos">Todos los puntos con elevación de la libreta</option>' +
            '<option value="superficie">La superficie de la pestaña Superficie (con sus líneas de quiebre)</option></select></label>' +
          '<label class="wide pf-lib">Curvas horizontales, si lleva: un PI por renglón (punto del eje, radio y, si lleva, longitud de la espiral)' +
            '<textarea id="pfCurvas" rows="2" placeholder="5  80&#10;9  150  40"></textarea></label>' +
        '</div><div id="pfLeido"></div></fieldset>' +
        '<fieldset><legend>Rasante y sección tipo</legend>' +
          '<div class="setup wide"><label>Rasante: un PIV por renglón (cadenamiento, elevación y, si lleva, longitud de la curva vertical)' +
            '<textarea id="pfPiv" rows="3" placeholder="0+000  521.50&#10;0+120  523.10  60&#10;0+260  522.00"></textarea></label></div>' +
          '<div class="actions" style="margin:6px 0 8px"><button type="button" id="pfPivTerreno">Rasante con el terreno de los extremos</button>' +
            '<button type="button" id="pfPivArchivo" hidden>Usar la rasante del archivo</button></div>' +
          '<div class="setup">' +
            campo('pfIzq', 'Corona a la izquierda (m)', '5') + campo('pfDer', 'Corona a la derecha (m)', '5') +
            campo('pfBombeo', 'Bombeo (%)', '-2') +
            campo('pfTc', 'Talud de corte (H:1)', '1') + campo('pfTt', 'Talud de terraplén (H:1)', '1.5') +
            campo('pfCunP', 'Cuneta: profundidad (m)', 'sin cuneta') + campo('pfCunT', 'Cuneta: talud interior (H:1)', '3') + campo('pfCunB', 'Cuneta: fondo (m)', '0') +
            campo('pfAi', 'Sección a la izquierda (m)', '20') + campo('pfAd', 'Sección a la derecha (m)', '20') +
            campo('pfAbund', 'Abundamiento (curva masa)', '1.00') + campo('pfExag', 'Exageración vertical (DXF)', '10') +
          '</div>' +
          '<div class="setup wide" style="margin-top:8px"><label>Capas del pavimento, si lleva: una por renglón, de arriba hacia abajo (nombre y espesor en m)' +
            '<textarea id="pfCapas" rows="2" placeholder="Carpeta  0.05&#10;Base  0.20&#10;Subbase  0.25"></textarea></label></div>' +
          '<p class="datos-leidos" style="margin-top:8px">Bombeo negativo: la corona baja del eje hacia la orilla. Taludes como horizontal por 1 vertical (1.5 = 1.5:1). ' +
            'La cuneta va solo del lado en corte. La rasante es la superficie terminada; con capas, el corte y el terraplén se miden hasta la subrasante. Sin rasante solo se saca el terreno.</p>' +
        '</fieldset>' +
      '</div>' +
      '<div id="pfRes" aria-live="polite"></div>',
    iniciar: function () {
      var actual = null, verSec = 0;

      function guardar() {
        var d = {}; CAMPOS.forEach(function (id) { d[id] = $('#' + id).value; });
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }
      function num(id, omision) { var t = $('#' + id).value.trim(); return t ? U.leerNumero(t) : omision; }

      /* lo del LandXML abierto (js/lectores/landxml.js), ya en metros */
      function archivo() { var lx = window.Bajada && window.Bajada.landxml && window.Bajada.landxml(); return lx || { ejes: [], superficies: [] }; }
      function llenar(sel, primeras, lista, etiqueta) {
        var antes = sel.value || sel.getAttribute('data-guardado') || '';
        sel.innerHTML = primeras + lista.map(function (x, i) { return '<option value="lx:' + i + '">' + etiqueta(x) + '</option>'; }).join('');
        sel.value = antes; if (sel.selectedIndex < 0) sel.selectedIndex = 0;
      }
      function opciones() {
        var lx = archivo();
        llenar($('#pfEjeDe'), '<option value="">Con puntos de la libreta</option>', lx.ejes, function (x) {
          return 'Del archivo: ' + esc(x.nombre) + (x.largo ? ' (' + miles(x.largo, 2) + ' m)' : '');
        });
        llenar($('#pfTerreno'), '<option value="todos">Todos los puntos con elevación de la libreta</option><option value="superficie">La superficie de la pestaña Superficie (con sus líneas de quiebre)</option>',
          lx.superficies, function (x) { return 'Superficie del archivo: ' + esc(x.nombre); });
        document.querySelectorAll('#panel-perfiles .pf-de-archivo').forEach(function (el) { el.hidden = !lx.ejes.length; });
      }
      function ejeDelArchivo() { var m = /^lx:(\d+)$/.exec($('#pfEjeDe').value || ''); return m ? archivo().ejes[+m[1]] || null : null; }
      // número para una casilla sin perder decimales: con 3 decimales si así queda exacto, si no, completo
      function exacto(v, comoCad) {
        var t = comoCad ? C.curvas.formatearCadenamiento(v, 1000, 3) : v.toFixed(3);
        return (comoCad ? C.curvas.leerCadenamiento(t) : parseFloat(t)) === v ? t : String(v);
      }
      function rasanteArchivo(x) {
        var r = x && x.perfiles && x.perfiles[0];
        return r ? r.pvi.map(function (v) { return exacto(v.cad, true) + '  ' + exacto(v.z) + (v.L > 0 ? '  ' + String(v.L) : ''); }).join('\n') : '';
      }

      function terreno(pts) {
        var mt = /^lx:(\d+)$/.exec($('#pfTerreno').value || '');
        if (mt) {
          var sa = archivo().superficies[+mt[1]];
          if (!sa) return { error: 'Esa superficie del archivo ya no está: abre otra vez el LandXML o elige otro terreno.' };
          return { sup: C.superficie.desdeTin(sa.puntos, sa.caras), nombre: sa.nombre };
        }
        if ($('#pfTerreno').value === 'superficie') {
          var s = U.tomar('superficie');
          if (!s) return { error: 'Abre la pestaña Superficie para armar la superficie con sus líneas de quiebre, o elige "Todos los puntos".' };
          return { sup: s };
        }
        return { sup: C.superficie.triangular(pts) };
      }
      function leerPivs(texto) {
        var pivs = [], errores = [];
        String(texto || '').split(/\n/).forEach(function (renglon, i) {
          var t = renglon.trim();
          if (!t) return;
          var p = t.split(/[;\t ]+|,\s*/).filter(Boolean);
          var c = C.curvas.leerCadenamiento(p[0]), z = U.leerNumero(p[1] || ''), L = p[2] != null ? U.leerNumero(p[2]) : 0;
          if (!Number.isFinite(c) || !Number.isFinite(z) || !Number.isFinite(L)) errores.push(i + 1);
          else pivs.push({ cad: c, z: z, longitud: L });
        });
        return { pivs: pivs, errores: errores };
      }

      // "5  80  40": PI, radio y espiral; el PI debe ser un punto intermedio del eje
      function leerCurvas(texto, nombres) {
        var curvas = {}, error = null;
        String(texto || '').split(/\n/).some(function (renglon, i) {
          var t = renglon.trim();
          if (!t) return false;
          var p = t.split(/[;\t ]+|,\s*/).filter(Boolean);
          var k = nombres.indexOf(p[0]), R = U.leerNumero(p[1] || ''), Le = p[2] != null ? U.leerNumero(p[2]) : 0;
          if (k < 0) error = 'El punto ' + p[0] + ' de las curvas (renglón ' + (i + 1) + ') no está en el eje.';
          else if (k === 0 || k === nombres.length - 1) error = 'La curva del renglón ' + (i + 1) + ' va en un PI intermedio, no en el primero ni en el último punto del eje.';
          else if (!(R > 0)) error = 'En el renglón ' + (i + 1) + ' de las curvas falta el radio (mayor que cero).';
          else if (!(Le >= 0)) error = 'En el renglón ' + (i + 1) + ' de las curvas la espiral debe ser un número (o nada).';
          else curvas[p[0]] = { radio: R, espiral: Le };
          return !!error;
        });
        return { curvas: curvas, error: error };
      }

      // planta del eje: tangentes punteadas entre los PI, el eje con sus curvas y los puntos TE, EC, CE, ET, PC, PT
      function svgPlanta(eje, pis) {
        var W = 720, H = 260, pad = 26, linea = [];
        eje.tramos.forEach(function (t, i) { if (!i) linea.push(t.a); linea.push(t.b); });
        var todo = linea.concat(pis);
        var minN = Math.min.apply(null, todo.map(function (p) { return p.n; })), maxN = Math.max.apply(null, todo.map(function (p) { return p.n; }));
        var minE = Math.min.apply(null, todo.map(function (p) { return p.e; })), maxE = Math.max.apply(null, todo.map(function (p) { return p.e; }));
        var k = Math.min((W - 2 * pad) / Math.max(maxE - minE, 1e-6), (H - 2 * pad) / Math.max(maxN - minN, 1e-6));
        var ox = (W - (maxE - minE) * k) / 2, oy = (H - (maxN - minN) * k) / 2;
        var P = function (p) { return (ox + (p.e - minE) * k).toFixed(1) + ' ' + (oy + (maxN - p.n) * k).toFixed(1); };
        var txt = function (p, t) { var xy = P(p).split(' '); return '<text x="' + (+xy[0] + 5) + '" y="' + (+xy[1] - 5) + '" style="font:10px var(--mono);fill:var(--muted)">' + esc(t) + '</text>'; };
        var o = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;margin-top:10px" role="img" aria-label="Planta del eje" translate="no">';
        o += '<path d="M' + pis.map(P).join('L') + '" style="fill:none;stroke:var(--line);stroke-dasharray:4 3"/>';
        o += '<path d="M' + linea.map(P).join('L') + '" style="fill:none;stroke:var(--accent);stroke-width:2"/>';
        pis.forEach(function (p) { var xy = P(p).split(' '); o += '<circle cx="' + xy[0] + '" cy="' + xy[1] + '" r="3" style="fill:none;stroke:var(--muted)"/>' + txt(p, p.nombre); });
        eje.notables.forEach(function (x) { var xy = P(x).split(' '); o += '<circle cx="' + xy[0] + '" cy="' + xy[1] + '" r="2.4" style="fill:var(--accent)"/>' + txt(x, x.nombre); });
        return o + '</svg><p class="hint">Planta: tangentes punteadas entre los PI y el eje con sus curvas en azul.</p>';
      }

      function tablaCurvas(eje, pis) {
        if (!eje || !eje.curvas || !eje.curvas.length) return '';
        var fila = function (c) {
          var esp = c.espiral > 0 && c.cadTE != null, gms = function (x) { return Number.isFinite(x) ? A.formatearGms(x) : '—'; };
          return '<tr><td>' + esc(c.pi) + '</td><td>' + A.formatearGms(c.delta) + ' ' + (c.lado === 'derecha' ? 'der.' : 'izq.') + '</td><td>' + f3(c.radio) + (c.compuesta ? ' <small>(compuesta; el menor)</small>' : '') + '</td>' +
            '<td>' + (c.espiral > 0 ? f3(c.espiral) : '—') + '</td><td>' + (esp ? gms(c.thetaE) : '—') + '</td><td>' + f3(c.tangente) + '</td><td>' + f3(c.lc) + '</td><td>' + f3(c.externa) + '</td>' +
            '<td>' + (esp ? cad(c.cadTE) + ' · ' + cad(c.cadEC) + ' · ' + cad(c.cadCE) + ' · ' + cad(c.cadET) : cad(c.cadPC) + ' · ' + cad(c.cadPT)) + '</td></tr>';
        };
        return '<div class="planilla" style="margin-top:10px"><table><thead><tr><th>PI</th><th>Δ</th><th>Radio</th><th>Espiral Le</th><th>θe</th><th>Subtangente</th><th>Lc</th><th>Externa</th><th>TE · EC · CE · ET / PC · PT</th></tr></thead><tbody>' +
          eje.curvas.map(fila).join('') + '</tbody></table></div>' +
          '<div class="planilla" style="margin-top:6px"><table><thead><tr><th>Punto</th><th>PI</th><th>Estación</th><th>Norte (Y)</th><th>Este (X)</th></tr></thead><tbody>' +
          eje.notables.map(function (x) { return '<tr><td>' + x.nombre + '</td><td>' + esc(x.pi) + '</td><td>' + cad(x.cad) + '</td><td>' + f3(x.n) + '</td><td>' + f3(x.e) + '</td></tr>'; }).join('') +
          '</tbody></table></div>' + svgPlanta(eje, pis);
      }

      // "Base 0.20": nombre (puede llevar espacios) y espesor al final
      function leerCapas(texto) {
        var capas = [], errores = [];
        String(texto || '').split(/\n/).forEach(function (renglon, i) {
          var t = renglon.trim();
          if (!t) return;
          var m = /^(.*?)[\s;,\t]+([0-9]+(?:[.,][0-9]+)?)\s*(?:m)?$/.exec(t), e = m ? U.leerNumero(m[2]) : NaN;
          if (!m || !Number.isFinite(e) || e <= 0) errores.push(i + 1);
          else capas.push({ nombre: m[1].trim() || 'Capa ' + (capas.length + 1), espesor: e });
        });
        return { capas: capas, errores: errores };
      }

      function calcular() {
        guardar();
        actual = null;
        var caja = $('#pfRes'), leido = $('#pfLeido'), pts = U.puntos(), porNombre = {};
        opciones();
        var xa = ejeDelArchivo();
        document.querySelectorAll('#panel-perfiles .pf-lib').forEach(function (el) { el.hidden = !!xa; });
        $('#pfCad0').closest('label').hidden = !!xa;
        $('#pfPivArchivo').hidden = !(xa && xa.perfiles && xa.perfiles.length);
        pts.forEach(function (p) { porNombre[String(p.p)] = p; });
        var lista = xa ? { lista: [], faltantes: [] } : C.cuadro.leerListaVertices($('#pfEje').value, Object.keys(porNombre));
        if (lista.faltantes.length) { leido.innerHTML = U.nota('No están en la libreta: ' + esc(lista.faltantes.slice(0, 10).join(', ')) + '.', true); caja.innerHTML = ''; return; }
        if (!xa && lista.lista.length < 2) { leido.innerHTML = ''; caja.innerHTML = U.nota('Escribe al menos 2 puntos de la libreta para el eje, en el sentido del cadenamiento.'); return; }
        var eje = lista.lista.map(function (n) { return { nombre: n, n: porNombre[n].n, e: porNombre[n].e }; });
        var lc = xa ? { curvas: {} } : leerCurvas($('#pfCurvas').value, lista.lista);
        if (lc.error) { leido.innerHTML = U.nota(esc(lc.error), true); caja.innerHTML = ''; return; }
        eje.forEach(function (v) { var c = lc.curvas[v.nombre]; if (c) { v.radio = c.radio; v.espiral = c.espiral; } });
        var c0txt = $('#pfCad0').value.trim(), c0 = xa ? xa.cadInicial : c0txt ? C.curvas.leerCadenamiento(c0txt) : 0;
        if (!Number.isFinite(c0)) { leido.innerHTML = U.nota('No se entiende el cadenamiento inicial: escríbelo como 0+000 o en metros.', true); caja.innerHTML = ''; return; }
        var intervalo = num('pfInt', 20);
        var tr = terreno(pts);
        if (tr.error) { leido.innerHTML = U.nota(esc(tr.error), true); caja.innerHTML = ''; return; }
        var T, pf;
        var armado;
        try {
          armado = xa ? C.alineamiento.desdeElementos(xa.elementos, c0) : C.alineamiento.alinear(eje, c0);
          T = C.perfiles.terrenoDeTin(tr.sup); pf = C.perfiles.perfil(armado, T, { cadInicial: c0, intervalo: intervalo });
        }
        catch (e) { leido.innerHTML = ''; caja.innerHTML = U.nota(esc(e.message), true); return; }
        var sinTerreno = pf.estaciones.filter(function (s) { return s.z == null; }).length;
        var nCurvas = pf.eje.curvas ? pf.eje.curvas.length : 0;
        if (xa) {   // en la planta: inicio, los PI de las curvas y el final
          var ult = armado.puntoEn(armado.fin, 0);
          eje = [{ nombre: 'Inicio', n: armado.puntoEn(armado.inicio, 0).n, e: armado.puntoEn(armado.inicio, 0).e }].concat(
            armado.curvas.filter(function (c) { return Number.isFinite(c.n); }).map(function (c) { return { nombre: 'PI ' + c.pi, n: c.n, e: c.e }; }),
            [{ nombre: 'Fin', n: ult.n, e: ult.e }]);
        }
        leido.innerHTML = U.leido('Eje: ' + (xa ? '«' + esc(xa.nombre) + '» del archivo' : esc(lista.lista.join(', '))) + (nCurvas ? ' con ' + nCurvas + (nCurvas === 1 ? ' curva' : ' curvas') : '') + ' · ' + miles(pf.fin - pf.inicio) + ' m, de ' + cad(pf.inicio) + ' a ' + cad(pf.fin) +
          ' · terreno ' + (tr.nombre ? '«' + esc(tr.nombre) + '» del archivo, ' : 'de ') + tr.sup.pts.length + ' puntos') +
          (xa && xa.avisos && xa.avisos.length ? U.nota(esc(xa.avisos.join(' ')), true) : '') + (sinTerreno ? U.nota(sinTerreno + (sinTerreno === 1 ? ' estación queda' : ' estaciones quedan') + ' fuera de la superficie.', true) : '');

        // rasante (opcional)
        var lp = leerPivs($('#pfPiv').value), ras = null, avisos = [];
        if (lp.errores.length) avisos.push('No se entienden los renglones ' + lp.errores.join(', ') + ' de la rasante.');
        if (lp.pivs.length) {
          try { ras = C.perfiles.rasante(lp.pivs); } catch (e) { avisos.push(e.message); }
        }
        var tipo = { izq: num('pfIzq', 5), der: num('pfDer', 5), bombeo: num('pfBombeo', -2), taludCorte: num('pfTc', 1), taludTerraplen: num('pfTt', 1.5) };
        var cunP = num('pfCunP', 0);
        if (!Number.isFinite(cunP) || cunP < 0) avisos.push('La profundidad de la cuneta debe ser un número positivo (o nada, sin cuneta).');
        else if (cunP > 0) {
          tipo.cuneta = { profundidad: cunP, talud: num('pfCunT', 3), fondo: num('pfCunB', 0) };
          if (!Number.isFinite(tipo.cuneta.talud) || !Number.isFinite(tipo.cuneta.fondo)) { avisos.push('Revisa el talud y el fondo de la cuneta: no son números.'); delete tipo.cuneta; }
        }
        var lcap = leerCapas($('#pfCapas').value);
        if (lcap.errores.length) avisos.push('No se entienden los renglones ' + lcap.errores.join(', ') + ' de las capas: escribe el nombre y el espesor en metros.');
        tipo.capas = lcap.capas;
        var anchos = { izq: num('pfAi', 20), der: num('pfAd', 20) };
        if (![tipo.izq, tipo.der, tipo.bombeo, tipo.taludCorte, tipo.taludTerraplen, anchos.izq, anchos.der].every(Number.isFinite)) avisos.push('Revisa la sección tipo: hay un dato que no es número.');

        var tipoBien = [tipo.izq, tipo.der, tipo.bombeo, tipo.taludCorte, tipo.taludTerraplen].every(Number.isFinite) && [anchos.izq, anchos.der].every(Number.isFinite);
        if (!tipoBien) { anchos = { izq: Number.isFinite(anchos.izq) ? anchos.izq : 20, der: Number.isFinite(anchos.der) ? anchos.der : 20 }; }
        var secciones = [], faltas = 0;
        pf.estaciones.forEach(function (e) {
          var s = C.perfiles.seccion(pf.eje, T, e.cad, anchos), zr = ras ? ras.z(e.cad) : null, r = null;
          if (zr != null && s.puntos.length > 1 && tipoBien) {
            try { r = C.perfiles.seccionProyecto(s.puntos, zr, tipo); } catch (er) { if (avisos.indexOf(er.message) < 0) avisos.push(er.message); }
            if (r && r.falta) faltas++;
          }
          secciones.push({ cad: e.cad, terreno: s.puntos, centro: e.z, rasante: zr, proyecto: r ? r.proyecto : null, corte: r ? r.corte : 0, terraplen: r ? r.terraplen : 0, r: r,
            corona: r ? r.corona : null, capas: r ? r.capas : [] });
        });
        if (faltas) avisos.push('En ' + faltas + (faltas === 1 ? ' sección' : ' secciones') + ' el talud no toca el terreno dentro del ancho: amplía la sección a la izquierda o a la derecha.');
        var conProyecto = secciones.filter(function (s) { return s.proyecto; });
        var vol = conProyecto.length ? C.perfiles.volumenes(conProyecto, num('pfAbund', 1)) : null;
        actual = { pf: pf, ras: ras, secciones: secciones, vol: vol, T: T };
        U.compartir('eje', { nombre: xa ? xa.nombre : 'Eje ' + lista.lista[0] + '-' + lista.lista[lista.lista.length - 1], inicio: pf.eje.inicio, elementos: C.alineamiento.geometria(pf.eje),
          rasante: lp.pivs.length >= 2 ? { nombre: 'Rasante', pvi: lp.pivs.map(function (v) { return { cad: v.cad, z: v.z, L: v.longitud || 0 }; }) } : null });
        if (verSec >= secciones.length) verSec = 0;

        var tabla = '<div class="planilla"><table><thead><tr><th>Estación</th><th>Terreno</th>' + (vol ? '<th>Rasante</th><th>Espesor</th><th>Área corte</th><th>Área terr.</th><th>Vol. corte</th><th>Vol. terr.</th><th>Masa</th>' : '') + '</tr></thead><tbody>' +
          secciones.map(function (s) {
            var f = vol ? vol.filas.filter(function (x) { return x.cad === s.cad; })[0] : null;
            return '<tr><td>' + cad(s.cad) + '</td><td>' + f3(s.centro) + '</td>' + (vol ? '<td>' + f3(s.rasante) + '</td><td>' + (s.centro != null && s.rasante != null ? f3(s.centro - s.rasante) : '—') + '</td>' +
              (f ? '<td>' + f3(f.corte) + '</td><td>' + f3(f.terraplen) + '</td><td>' + miles(f.volCorte) + '</td><td>' + miles(f.volTerraplen) + '</td><td>' + miles(f.masa) + '</td>' : '<td>—</td><td>—</td><td>—</td><td>—</td><td>—</td>') : '') + '</tr>';
          }).join('') + '</tbody></table></div>';

        caja.innerHTML = U.resultado({
          titulo: 'Resultado · perfil y secciones',
          boton: '<span class="actions"><button type="button" id="pfCopiar">Copiar tabla</button><button type="button" id="pfDxf" class="primary">Descargar DXF</button></span>',
          nota: avisos.length ? esc(avisos.join(' ')) : '', notaError: avisos.length > 0,
          principales: (vol ? U.celda('Corte', miles(vol.corte) + ' m³', 'big') + U.celda('Terraplén', miles(vol.terraplen) + ' m³', 'big') +
              U.celda('Masa al final', miles(vol.masa) + ' m³<small>' + (vol.masa >= 0 ? 'sobra material' : 'falta material') + '</small>', 'big') +
              vol.capas.map(function (c) { return U.celda(esc(c.nombre), miles(c.volumen) + ' m³'); }).join('')
            : U.celda('Largo del eje', miles(pf.fin - pf.inicio) + ' m', 'big')),
          secundarias: U.celda('Estaciones', String(secciones.length)) + U.celda('Del', cad(pf.inicio)) + U.celda('Al', cad(pf.fin)) +
            (ras ? U.celda('Pendientes', ras.pendientes.map(function (g) { return (g >= 0 ? '+' : '') + g.toFixed(2) + ' %'; }).join(' · ')) : ''),
          extra: '<figure style="margin:10px 0 0">' + svgPerfil(pf, ras) + '<figcaption class="hint">Perfil: terreno en gris' + (ras ? ', rasante en azul' : '') + '; escala vertical exagerada para que se vea.</figcaption></figure>' +
            '<div class="actions" style="margin-top:12px;align-items:center"><button type="button" id="pfAnt" aria-label="Sección anterior">‹</button>' +
            '<select id="pfVer" aria-label="Sección">' + secciones.map(function (s, i) { return '<option value="' + i + '"' + (i === verSec ? ' selected' : '') + '>' + cad(s.cad) + '</option>'; }).join('') + '</select>' +
            '<button type="button" id="pfSig" aria-label="Sección siguiente">›</button></div>' +
            '<div id="pfSec"></div>' + tabla + tablaCurvas(pf.eje, eje)
        });
        dibujarSeccion();
        $('#pfVer').addEventListener('change', function () { verSec = +this.value; dibujarSeccion(); });
        $('#pfAnt').addEventListener('click', function () { if (verSec > 0) { verSec--; $('#pfVer').value = verSec; dibujarSeccion(); } });
        $('#pfSig').addEventListener('click', function () { if (verSec < secciones.length - 1) { verSec++; $('#pfVer').value = verSec; dibujarSeccion(); } });
        $('#pfCopiar').addEventListener('click', copiar);
        $('#pfDxf').addEventListener('click', dxf);
      }

      function svgPerfil(pf, ras) {
        var W = 720, H = 220, pad = 34, zs = [];
        pf.puntos.forEach(function (q) { if (q.z != null) zs.push(q.z); });
        var rp = [];
        if (ras) {
          var c0 = Math.max(pf.inicio, ras.inicio), c1 = Math.min(pf.fin, ras.fin), n = 200;
          for (var i = 0; i <= n; i++) { var c = c0 + (c1 - c0) * i / n, z = ras.z(c); if (z != null) { rp.push({ cad: c, z: z }); zs.push(z); } }
        }
        if (!zs.length) return U.nota('El eje no pasa por la superficie.', true);
        var zmin = Math.min.apply(null, zs), zmax = Math.max.apply(null, zs), dz = Math.max(zmax - zmin, 0.5);
        var X = function (c) { return pad + (c - pf.inicio) / Math.max(pf.fin - pf.inicio, 1e-9) * (W - 2 * pad); };
        var Y = function (z) { return H - pad + 8 - (z - zmin) / dz * (H - 2 * pad); };
        var camino = function (lista) {
          var d = '', nuevo = true;
          lista.forEach(function (q) { if (q.z == null) { nuevo = true; return; } d += (nuevo ? 'M' : 'L') + X(q.cad).toFixed(1) + ' ' + Y(q.z).toFixed(1); nuevo = false; });
          return d;
        };
        var o = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block" role="img" aria-label="Perfil del terreno" translate="no">';
        o += '<text x="4" y="' + (Y(zmax) + 4).toFixed(1) + '" style="font:10px var(--mono);fill:var(--muted)">' + zmax.toFixed(2) + '</text>' +
          '<text x="4" y="' + (Y(zmin) + 4).toFixed(1) + '" style="font:10px var(--mono);fill:var(--muted)">' + zmin.toFixed(2) + '</text>';
        pf.estaciones.forEach(function (s) {
          o += '<line x1="' + X(s.cad).toFixed(1) + '" x2="' + X(s.cad).toFixed(1) + '" y1="' + (pad - 10) + '" y2="' + (H - pad + 8) + '" style="stroke:var(--line);stroke-width:.6"/>';
        });
        o += '<text x="' + X(pf.inicio) + '" y="' + (H - 6) + '" style="font:10px var(--mono);fill:var(--muted)">' + cad(pf.inicio) + '</text>' +
          '<text x="' + X(pf.fin) + '" y="' + (H - 6) + '" text-anchor="end" style="font:10px var(--mono);fill:var(--muted)">' + cad(pf.fin) + '</text>';
        o += '<path d="' + camino(pf.puntos) + '" style="fill:none;stroke:var(--muted);stroke-width:1.6"/>';
        if (rp.length) o += '<path d="' + camino(rp) + '" style="fill:none;stroke:var(--accent);stroke-width:1.8"/>';
        if (ras) ras.pivs.forEach(function (p) {
          if (p.cad < pf.inicio - 1e-6 || p.cad > pf.fin + 1e-6) return;
          o += '<circle cx="' + X(p.cad).toFixed(1) + '" cy="' + Y(p.z).toFixed(1) + '" r="2.6" style="fill:none;stroke:var(--accent);stroke-width:1.2"/>';
        });
        return o + '</svg>';
      }

      function dibujarSeccion() {
        var caja = $('#pfSec'), s = actual && actual.secciones[verSec];
        if (!caja || !s) return;
        if (s.terreno.length < 2) { caja.innerHTML = U.nota('La sección ' + cad(s.cad) + ' queda fuera de la superficie.', true); return; }
        var W = 720, H = 220, pad = 26, todo = s.terreno.concat(s.proyecto || [], s.corona || []);
        var dmin = Math.min.apply(null, todo.map(function (q) { return q.d; })), dmax = Math.max.apply(null, todo.map(function (q) { return q.d; }));
        var zmin = Math.min.apply(null, todo.map(function (q) { return q.z; })), zmax = Math.max.apply(null, todo.map(function (q) { return q.z; }));
        // horizontal: todo el ancho; vertical: hasta 5 veces más para que se lean cortes chicos
        var kx = Math.min((W - 2 * pad) / Math.max(dmax - dmin, 1e-6), (H - 2 * pad) / Math.max(zmax - zmin, 1e-6));
        var kz = Math.min(kx * 5, (H - 2 * pad) / Math.max(zmax - zmin, 1e-6)), ex = Math.round(kz / kx * 10) / 10;
        var cx = W / 2 - (dmin + dmax) / 2 * kx, cy = H / 2 + (zmin + zmax) / 2 * kz;
        var P = function (q) { return (cx + q.d * kx).toFixed(1) + ' ' + (cy - q.z * kz).toFixed(1); };
        var o = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;margin-top:8px" role="img" aria-label="Sección ' + cad(s.cad) + '" translate="no">';
        o += '<line x1="' + (cx).toFixed(1) + '" x2="' + cx.toFixed(1) + '" y1="8" y2="' + (H - 8) + '" style="stroke:var(--line);stroke-dasharray:4 3"/>';
        if (s.proyecto) {
          // relleno tenue entre terreno y proyecto
          var poly = s.proyecto.map(P).concat(s.terreno.filter(function (q) { return q.d >= s.proyecto[0].d && q.d <= s.proyecto[s.proyecto.length - 1].d; }).reverse().map(P));
          o += '<path d="M' + poly.join('L') + 'Z" style="fill:var(--accent-soft);stroke:none"/>';
        }
        o += '<path d="M' + s.terreno.map(P).join('L') + '" style="fill:none;stroke:var(--muted);stroke-width:1.6"/>';
        if (s.proyecto) o += '<path d="M' + s.proyecto.map(P).join('L') + '" style="fill:none;stroke:var(--accent);stroke-width:1.8"/>';
        if (s.capas && s.capas.length) {
          var fondoCapas = s.capas[s.capas.length - 1].abajo;
          o += '<path d="M' + s.corona.map(P).join('L') + 'L' + fondoCapas.slice().reverse().map(P).join('L') + 'Z" style="fill:var(--sunk);stroke:var(--accent);stroke-width:1"/>';
          s.capas.slice(0, -1).forEach(function (c) { o += '<path d="M' + c.abajo.map(P).join('L') + '" style="fill:none;stroke:var(--accent);stroke-width:.6"/>'; });
        }
        o += '</svg>';
        var r = s.r;
        caja.innerHTML = o + '<p class="hint" translate="no">' + cad(s.cad) + (ex > 1.05 ? ' (vertical ×' + ex + ')' : '') + ' · terreno ' + f3(s.centro) + (s.rasante != null ? ' · rasante ' + f3(s.rasante) : '') +
          (r ? ' · corte ' + f3(r.corte) + ' m² · terraplén ' + f3(r.terraplen) + ' m²' +
            (r.chaflanIzq ? ' · chaflán izq. ' + f3(-r.chaflanIzq.d) + ' m, ' + f3(r.chaflanIzq.z) : '') +
            (r.chaflanDer ? ' · chaflán der. ' + f3(r.chaflanDer.d) + ' m, ' + f3(r.chaflanDer.z) : '') : '') + '</p>' +
          (r && r.falta ? U.nota(esc(r.falta), true) : '');
      }

      function copiar() {
        if (!actual) return;
        var v = actual.vol;
        var t = ['ESTACION', 'TERRENO'].concat(v ? ['RASANTE', 'ESPESOR', 'AREA CORTE', 'AREA TERRAPLEN', 'VOL CORTE', 'VOL TERRAPLEN', 'MASA'] : []).join('\t') + '\n' +
          actual.secciones.map(function (s) {
            var f = v ? v.filas.filter(function (x) { return x.cad === s.cad; })[0] : null, z = function (x) { return Number.isFinite(x) ? x.toFixed(3) : ''; };
            return [cad(s.cad), z(s.centro)].concat(v ? [z(s.rasante), s.centro != null && s.rasante != null ? z(s.centro - s.rasante) : '',
              f ? z(f.corte) : '', f ? z(f.terraplen) : '', f ? z(f.volCorte) : '', f ? z(f.volTerraplen) : '', f ? z(f.masa) : ''] : []).join('\t');
          }).join('\n') + curvasTexto(actual.pf.eje) + (v ? '\n\nCORTE\t' + v.corte.toFixed(3) + ' m³\nTERRAPLEN\t' + v.terraplen.toFixed(3) + ' m³' +
            v.capas.map(function (c) { return '\n' + c.nombre.toUpperCase() + '\t' + c.volumen.toFixed(3) + ' m³'; }).join('') : '');
        U.copiar(t);
      }
      function curvasTexto(eje) {
        if (!eje.curvas || !eje.curvas.length) return '';
        var z = function (x) { return Number.isFinite(x) ? x.toFixed(3) : ''; };
        return '\n\nPI\tDELTA\tLADO\tRADIO\tESPIRAL\tSUBTANGENTE\tLC\tEXTERNA\n' + eje.curvas.map(function (c) {
          return [c.pi, A.formatearGms(c.delta), c.lado, z(c.radio), z(c.espiral), z(c.tangente), z(c.lc), z(c.externa)].join('\t');
        }).join('\n') + '\n\nPUNTO\tPI\tESTACION\tNORTE\tESTE\n' + eje.notables.map(function (x) {
          return [x.nombre, x.pi, cad(x.cad), z(x.n), z(x.e)].join('\t');
        }).join('\n');
      }
      function dxf() {
        if (!actual) return;
        var txt;
        try {
          txt = C.perfiles.dxfPerfilSecciones({ perfil: actual.pf, rasante: actual.ras, exageracion: num('pfExag', 10),
            secciones: actual.secciones.map(function (s) { return { cad: s.cad, terreno: s.terreno, proyecto: s.proyecto, corona: s.corona, capas: s.capas, corte: s.corte, terraplen: s.terraplen }; }) });
        } catch (e) { U.aviso(e.message); return; }
        window.Bajada.guardarZip('perfil_y_secciones_dxf.zip', 'perfil_y_secciones.dxf', txt);
      }

      $('#pfPivTerreno').addEventListener('click', function () {
        if (!actual) { U.aviso('Primero escribe los puntos del eje.'); return; }
        var es = actual.pf.estaciones.filter(function (s) { return s.z != null; });
        if (es.length < 2) { U.aviso('El eje no tiene terreno en los dos extremos.'); return; }
        var a = es[0], b = es[es.length - 1];
        $('#pfPiv').value = cad(a.cad) + '  ' + a.z.toFixed(3) + '\n' + cad(b.cad) + '  ' + b.z.toFixed(3);
        calcular();
      });
      $('#pfPivArchivo').addEventListener('click', function () { var x = ejeDelArchivo(); if (x) { $('#pfPiv').value = rasanteArchivo(x); calcular(); } });
      $('#pfEjeDe').addEventListener('change', function () {   // al elegir un eje del archivo con rasante y la casilla vacía, se pone su rasante
        var x = ejeDelArchivo();
        if (x && !$('#pfPiv').value.trim()) $('#pfPiv').value = rasanteArchivo(x);
      });
      CAMPOS.forEach(function (id) { $('#' + id).addEventListener(id === 'pfTerreno' || id === 'pfEjeDe' ? 'change' : 'input', calcular); });
      document.addEventListener('bajada:puntos', calcular);
      document.addEventListener('calc:superficie', function () { if ($('#pfTerreno').value === 'superficie') calcular(); });

      var g = null;
      try { g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { g = null; }
      if (g) CAMPOS.forEach(function (id) { if (g[id] != null) { $('#' + id).value = g[id]; $('#' + id).setAttribute('data-guardado', g[id]); } });
      calcular();
    }
  });
})();
