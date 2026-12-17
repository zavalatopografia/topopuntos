/*
 * Menú Cálculos · pestaña "Otras proyecciones" (solo interfaz): Transversa de Mercator y Lambert con los parámetros que
 * diga el plano, o una proyección nacional de la lista (js/datos/proyecciones.js). Fórmulas en js/cogo/proyecciones.js.
 * Convierte un punto (latitud y longitud ↔ Este y Norte) y toda la libreta entre UTM y esta proyección.
 */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, D = window.DATOS.proyecciones;
  var $ = U.$, esc = U.esc, A = C.angulos, T = C.utm, P = C.proyecciones;
  var CLAVE = 'bajada-proyeccion';

  function lat(v, d) { return A.formatearGms(Math.abs(v), d == null ? 5 : d) + (v < 0 ? ' S' : ' N'); }
  function lon(v, d) { return A.formatearGms(Math.abs(v), d == null ? 5 : d) + (v < 0 ? ' W' : ' E'); }
  function conv(v) { return (v < 0 ? '-' : '+') + A.formatearGms(Math.abs(v), 2); }
  function m4(v) { return v.toFixed(4); }
  function campo(id, etiqueta, ph) { return '<label data-p="' + id + '">' + etiqueta + '<input id="py-' + id + '" autocomplete="off" placeholder="' + ph + '"></label>'; }
  function nombreElip(e) { return typeof e === 'string' ? T.ELIPSOIDES[e].nombre : e.nombre + ' (a = ' + e.a + ' m)'; }

  U.registrar({
    id: 'proyeccion',
    titulo: 'Otras proyecciones (TM y Lambert)',
    html:
      '<fieldset><legend>Proyección</legend>' +
        '<div class="setup wide"><label>¿Cuál usa tu plano?<select id="pyLista">' +
          '<optgroup label="Con los parámetros del plano">' +
            '<option value="tm">Transversa de Mercator (Gauss-Krüger)</option>' +
            '<option value="lcc2">Cónica Conforme de Lambert, 2 paralelos</option>' +
            '<option value="lcc1">Cónica Conforme de Lambert, 1 paralelo</option></optgroup>' +
          '<optgroup label="Proyecciones nacionales">' +
            D.LISTA.map(function (p) { return '<option value="' + p.id + '">' + esc(p.pais) + ' · ' + esc(p.nombre) + ' (EPSG ' + p.epsg + ')</option>'; }).join('') +
          '</optgroup></select></label></div>' +
        '<div class="setup" id="pyParams">' +
          '<label data-p="elip">Elipsoide<select id="py-elip"><option value="GRS80">' + T.ELIPSOIDES.GRS80.nombre + '</option><option value="WGS84">' + T.ELIPSOIDES.WGS84.nombre + '</option></select></label>' +
          campo('lat0', 'Latitud del origen', '12 00 00 N  ·  12') + campo('lon0', 'Longitud del origen', '102 00 00 W  ·  -102') +
          campo('lat1', '1.er paralelo estándar', '17 30 00 N') + campo('lat2', '2.º paralelo estándar', '29 30 00 N') +
          campo('k0', 'Factor de escala en el origen', '0.9996') +
          campo('fe', 'Falso Este', '500000') + campo('fn', 'Falso Norte', '0') +
        '</div><div id="pyLeido"></div></fieldset>' +
      U.nota('Una proyección no cambia de marco de referencia: la latitud y la longitud quedan en el marco de la proyección (ITRF, SIRGAS, POSGAR…).') +
      '<div class="calc-pts">' +
        '<div><fieldset><legend>Geográficas → proyección</legend><div class="setup">' +
          '<label>Latitud<input id="pyLat" autocomplete="off" placeholder="19 02 38 N  ·  -33.45"></label>' +
          '<label>Longitud<input id="pyLon" autocomplete="off" placeholder="98 11 54 W  ·  2.3522"></label>' +
        '</div><div id="pyGeoLeido"></div></fieldset>' +
        '<div id="pyGeoRes" aria-live="polite"></div></div>' +
        '<div>' + U.campoPunto('pyP', 'Proyección → geográficas') + '<div id="pyProyRes" aria-live="polite"></div></div>' +
      '</div>' +
      '<fieldset><legend>Toda la libreta</legend><div class="setup">' +
        '<label>Zona UTM de la libreta<input id="pyZona" autocomplete="off" autocapitalize="characters" placeholder="14N  ·  19S"></label>' +
        '<span class="actions"><button type="button" id="pyAProy">De UTM a esta proyección</button><button type="button" id="pyAUtm">De esta proyección a UTM</button></span>' +
      '</div><div id="pyLibreta"></div></fieldset>',
    iniciar: function () {
      var Pp = U.enlazarPunto('pyP', proyAGeo);
      var lista = $('#pyLista');

      /* ---------- parámetros ---------- */
      function leerGrados(id, que, esLat) {
        var t = $('#py-' + id).value.trim();
        if (!t) throw new Error('Escribe la ' + que + '.');
        var r = esLat ? T.leerLatitud(t) : T.leerLongitud(t);
        if (r.faltaLetra) throw new Error('A la ' + que + ' le falta la letra: ' + (esLat ? 'N o S' : 'E o W') + ', o escríbela en grados decimales con signo.');
        if (!Number.isFinite(r.valor)) throw new Error('No entiendo la ' + que + '.');
        return r.valor;
      }
      function leerMetros(id, que) {
        var v = U.leerNumero($('#py-' + id).value);
        if (!Number.isFinite(v)) throw new Error('Escribe el ' + que + '.');
        return v;
      }
      /** La proyección elegida: {param, pr} o lanza el error para la persona. */
      function proyeccion() {
        var nac = D.porId(lista.value);
        if (nac) return { param: nac, pr: P.crear(nac), nombre: nac.pais + ' · ' + nac.nombre + ' (EPSG ' + nac.epsg + ')' };
        var m = lista.value, p = { metodo: m, elipsoide: $('#py-elip').value };
        p.lat0 = leerGrados('lat0', 'latitud del origen', true);
        p.lon0 = leerGrados('lon0', 'longitud del origen', false);
        if (m === 'lcc2') { p.lat1 = leerGrados('lat1', 'latitud del 1.er paralelo', true); p.lat2 = leerGrados('lat2', 'latitud del 2.º paralelo', true); }
        else { p.k0 = U.leerNumero($('#py-k0').value); if (!Number.isFinite(p.k0)) throw new Error('Escribe el factor de escala en el origen (por ejemplo 0.9996 o 1).'); }
        p.fe = leerMetros('fe', 'falso Este'); p.fn = leerMetros('fn', 'falso Norte');
        return { param: p, pr: P.crear(p), nombre: P.METODOS[m] };
      }
      function mostrarCampos() {
        var nac = D.porId(lista.value), m = nac ? nac.metodo : lista.value;
        $('#pyParams').hidden = !!nac;
        ['lat1', 'lat2'].forEach(function (k) { $('[data-p="' + k + '"]').hidden = m !== 'lcc2'; });
        $('[data-p="k0"]').hidden = m === 'lcc2';
        $('[data-p="lat0"]').firstChild.textContent = m === 'lcc2' ? 'Latitud del origen falso' : 'Latitud del origen';
        $('[data-p="lon0"]').firstChild.textContent = m === 'lcc2' ? 'Longitud del origen falso' : 'Longitud del origen (meridiano central)';
        var caja = $('#pyLeido');
        if (nac) {
          var t = P.METODOS[nac.metodo] + ' · elipsoide ' + nombreElip(nac.elipsoide) + ' · origen ' + lat(nac.lat0, 0) + ', ' + lon(nac.lon0, 2) +
            (nac.metodo === 'lcc2' ? ' · paralelos ' + lat(nac.lat1, 0) + ' y ' + lat(nac.lat2, 0) : ' · factor ' + nac.k0) +
            ' · falso Este ' + nac.fe + ' m · falso Norte ' + nac.fn + ' m';
          caja.innerHTML = U.leido(esc(t));
        } else caja.innerHTML = '';
      }
      function guardar() {
        var d = { lista: lista.value };
        ['elip', 'lat0', 'lon0', 'lat1', 'lat2', 'k0', 'fe', 'fn'].forEach(function (k) { d[k] = $('#py-' + k).value; });
        d.zona = $('#pyZona').value;
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }
      function todo() { mostrarCampos(); guardar(); geoAProy(); proyAGeo(); $('#pyLibreta').innerHTML = ''; }

      /* ---------- geográficas → proyección ---------- */
      function geoAProy() {
        var caja = $('#pyGeoRes'), leido = $('#pyGeoLeido');
        caja.innerHTML = ''; leido.innerHTML = '';
        var tLat = $('#pyLat').value, tLon = $('#pyLon').value;
        if (!tLat.trim() || !tLon.trim()) { leido.innerHTML = U.nota('Escribe la latitud y la longitud: en grados, minutos y segundos con su letra (N/S, E/W), o en grados decimales con signo.'); return; }
        var la = T.leerLatitud(tLat), lo = T.leerLongitud(tLon);
        if (la.faltaLetra || lo.faltaLetra) { leido.innerHTML = U.nota('Falta la letra: N o S en la latitud, E o W en la longitud.', true); return; }
        if (!Number.isFinite(la.valor) || !Number.isFinite(lo.valor)) { leido.innerHTML = U.nota('No entiendo la latitud o la longitud. Ejemplos: 19 02 38 N, -33.45.', true); return; }
        leido.innerHTML = U.leido('Leído como ' + lat(la.valor) + ', ' + lon(lo.valor));
        var x, r;
        try { x = proyeccion(); r = x.pr.directa(la.valor, lo.valor); } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        caja.innerHTML = U.resultado({
          boton: '<span class="actions"><button type="button" id="pyGeoCopiar">Copiar</button><button type="button" id="pyGeoAgregar">Agregar a la libreta</button></span>',
          principales: U.celda('Este (X)', m4(r.este), 'big') + U.celda('Norte (Y)', m4(r.norte), 'big'),
          secundarias: U.celda('Factor de escala', Number.isFinite(r.factorEscala) ? r.factorEscala.toFixed(9) : '—') + U.celda('Convergencia de cuadrícula', conv(r.convergencia))
        });
        $('#pyGeoCopiar').addEventListener('click', function () {
          U.copiar('Este (X)\t' + r.este.toFixed(6) + '\nNorte (Y)\t' + r.norte.toFixed(6) + '\nProyección\t' + x.nombre +
            '\nLatitud\t' + la.valor.toFixed(10) + '\nLongitud\t' + lo.valor.toFixed(10));
        });
        $('#pyGeoAgregar').addEventListener('click', function () { U.agregarALibreta({ p: U.siguienteNumero(), n: r.norte, e: r.este, z: null, d: '' }); });
      }

      /* ---------- proyección → geográficas ---------- */
      function proyAGeo() {
        var caja = $('#pyProyRes'); caja.innerHTML = '';
        var p = Pp.leer();
        if (![p.n, p.e].every(Number.isFinite)) { caja.innerHTML = U.nota('Escribe el Norte y el Este, o elige un punto de la libreta.'); return; }
        var x, r;
        try { x = proyeccion(); r = x.pr.inversa(p.e, p.n); } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        caja.innerHTML = U.resultado({
          boton: '<button type="button" id="pyProyCopiar">Copiar</button>',
          principales: U.celda('Latitud', lat(r.lat), 'big') + U.celda('Longitud', lon(r.lon), 'big'),
          secundarias: U.celda('Latitud decimal', r.lat.toFixed(10) + '°') + U.celda('Longitud decimal', r.lon.toFixed(10) + '°') +
            U.celda('Factor de escala', Number.isFinite(r.factorEscala) ? r.factorEscala.toFixed(9) : '—') + U.celda('Convergencia de cuadrícula', conv(r.convergencia))
        });
        $('#pyProyCopiar').addEventListener('click', function () {
          U.copiar('Latitud\t' + lat(r.lat, 6) + '\t' + r.lat.toFixed(10) + '\nLongitud\t' + lon(r.lon, 6) + '\t' + r.lon.toFixed(10) + '\nProyección\t' + x.nombre);
        });
      }

      /* ---------- toda la libreta entre UTM y esta proyección (mismo elipsoide y marco) ---------- */
      function pasar(aProyeccion) {
        var caja = $('#pyLibreta'); caja.innerHTML = '';
        var n = U.puntos().length;
        if (!n) { caja.innerHTML = U.nota('La libreta no tiene puntos.'); return; }
        var zz = T.leerZona($('#pyZona').value.trim());
        if (!zz || !zz.hemisferio) { caja.innerHTML = U.nota('Escribe la zona UTM con su hemisferio, por ejemplo 14N o 19S.', true); return; }
        var x;
        try { x = proyeccion(); } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        var op = { elipsoide: x.param.elipsoide };
        var cambiar = function (p) {
          var g = aProyeccion ? T.utmAGeograficas(p.e, p.n, zz.zona, zz.hemisferio, op) : x.pr.inversa(p.e, p.n);
          var q = aProyeccion ? x.pr.directa(g.lat, g.lon) : T.geograficasAUtm(g.lat, g.lon, { zona: zz.zona, elipsoide: x.param.elipsoide });
          if (!Number.isFinite(q.este) || !Number.isFinite(q.norte)) throw new Error('El punto ' + (p.p != null ? p.p + ' ' : '') + 'no se puede pasar: revisa la zona y la proyección.');
          return { n: q.norte, e: q.este };
        };
        // primero se revisa que todo se pueda pasar (puntos y líneas del dibujo): así nada queda a medias
        try {
          U.puntos().forEach(cambiar);
          (window.Bajada.dibujo ? window.Bajada.dibujo() : []).forEach(function (l) { l.v.forEach(cambiar); });
        } catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        window.Bajada.transformarPuntos(cambiar, aProyeccion ? 'Libreta pasada de UTM ' + zz.zona + zz.hemisferio + ' a ' + x.nombre : 'Libreta pasada de ' + x.nombre + ' a UTM ' + zz.zona + zz.hemisferio);
      }

      lista.addEventListener('change', todo);
      ['elip', 'lat0', 'lon0', 'lat1', 'lat2', 'k0', 'fe', 'fn'].forEach(function (k) {
        $('#py-' + k).addEventListener(k === 'elip' ? 'change' : 'input', function () { guardar(); geoAProy(); proyAGeo(); });
      });
      ['pyLat', 'pyLon'].forEach(function (id) { $('#' + id).addEventListener('input', geoAProy); });
      $('#pyZona').addEventListener('input', function () { guardar(); $('#pyLibreta').innerHTML = ''; });
      $('#pyAProy').addEventListener('click', function () { pasar(true); });
      $('#pyAUtm').addEventListener('click', function () { pasar(false); });
      try {
        var d = JSON.parse(localStorage.getItem(CLAVE) || 'null');
        if (d) {
          if (d.lista && (D.porId(d.lista) || P.METODOS[d.lista])) lista.value = d.lista;
          ['elip', 'lat0', 'lon0', 'lat1', 'lat2', 'k0', 'fe', 'fn'].forEach(function (k) { if (d[k] != null) $('#py-' + k).value = d[k]; });
          if (d.zona) $('#pyZona').value = d.zona;
        }
      } catch (e) { /* nada */ }
      mostrarCampos(); geoAProy(); proyAGeo();
    }
  });
})();
