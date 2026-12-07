/* Menú Cálculos · pestaña UTM ↔ Geográficas (solo interfaz; fórmula en js/cogo/utm.js, zonas por país en js/datos/zonas-utm.js) */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, Z = window.DATOS.zonasUtm;
  var $ = U.$, esc = U.esc, A = C.angulos, T = C.utm;
  var CLAVE_ZONA = 'bajada-utm-zona';

  function opcionesZona(primera) {
    var html = '<option value="">' + primera + '</option>';
    for (var z = 1; z <= 60; z++) html += '<option value="' + z + '">Zona ' + z + ' · ' + Z.rango(z) + '</option>';
    return html;
  }
  function m4(v) { return v.toFixed(4); } // 0.1 mm en pantalla; al copiar van 6 decimales
  function lat(v, d) { return A.formatearGms(Math.abs(v), d == null ? 5 : d) + (v < 0 ? ' S' : ' N'); }
  function lon(v, d) { return A.formatearGms(Math.abs(v), d == null ? 5 : d) + (v < 0 ? ' W' : ' E'); }
  function lonCorta(g) { return Math.abs(g) + '°' + (g < 0 ? ' W' : g > 0 ? ' E' : ''); }
  function conv(v) { return (v < 0 ? '-' : '+') + A.formatearGms(Math.abs(v), 2); }
  function lista(zona) { return zona ? '<p class="datos-leidos">Países en la zona ' + zona + ': ' + esc(Z.paisesDeZona(zona)) + '</p>' : ''; }

  U.registrar({
    id: 'utm',
    titulo: 'UTM ↔ Geográficas',
    html:
      '<div class="calc-pts">' +
        '<div class="setup"><label>Elipsoide<select id="utmElip">' +
          '<option value="GRS80">' + T.ELIPSOIDES.GRS80.nombre + '</option><option value="WGS84">' + T.ELIPSOIDES.WGS84.nombre + '</option>' +
        '</select></label></div>' +
        '<div class="setup"><label>¿Qué zona UTM es mi país?<input id="utmPais" list="utmPaises" autocomplete="off" placeholder="Escribe tu país"></label>' +
          '<datalist id="utmPaises">' + Z.listaPaises().map(function (p) { return '<option value="' + esc(p) + '">'; }).join('') + '</datalist></div>' +
      '</div>' +
      '<div id="utmPaisRes"></div>' +
      U.nota('GRS80 es el elipsoide de los marcos oficiales de casi toda América y Europa; WGS84, el del GPS. Entre ellos hay menos de 1 mm. Cambiar de elipsoide no cambia de datum (NAD27 o datums locales antiguos necesitan otra transformación).') +
      '<div class="calc-pts">' +
        '<div><fieldset><legend>Geográficas → UTM</legend><div class="setup">' +
          '<label>Latitud<input id="geoLat" autocomplete="off" placeholder="19 02 38 N  ·  -33.45"></label>' +
          '<label>Longitud<input id="geoLon" autocomplete="off" placeholder="98 11 54 W  ·  2.3522"></label>' +
          '<label>Zona<select id="geoZona">' + opcionesZona('Automática (según la longitud)') + '</select></label>' +
        '</div><div id="geoLeido"></div></fieldset>' +
        '<div id="geoRes" aria-live="polite"></div></div>' +
        '<div><fieldset><legend>UTM → Geográficas</legend>' +
          '<div class="setup wide"><label>Punto de la libreta<select id="utmPsel"></select></label></div>' +
          '<div class="setup">' +
            '<label>Este (X)<input id="utmPe" inputmode="decimal" placeholder="0.000"></label>' +
            '<label>Norte (Y)<input id="utmPn" inputmode="decimal" placeholder="0.000"></label>' +
            '<label>Zona<input id="utmZona" autocomplete="off" autocapitalize="characters" placeholder="15N  ·  19S"></label>' +
          '</div><div id="utmZonaPaises"></div></fieldset>' +
        '<div id="utmRes" aria-live="polite"></div></div>' +
      '</div>',
    iniciar: function () {
      var P = U.enlazarPunto('utmP', utmAGeo);
      function elip() { return $('#utmElip').value; }

      /* ---------- ¿qué zona es mi país? ---------- */
      function buscarPais() {
        var caja = $('#utmPaisRes'), t = $('#utmPais').value.trim();
        if (!t) { caja.innerHTML = ''; return; }
        var zonas = Z.zonasDePais(t);
        if (!zonas.length) {
          var parecidos = Z.buscarPaises(t).slice(0, 6);
          caja.innerHTML = U.nota(parecidos.length ? '¿Quisiste decir ' + parecidos.map(esc).join(', ') + '?' : 'No encuentro ese país en la lista. Escribe la longitud en "Geográficas → UTM" y la zona se calcula sola.');
          return;
        }
        var plano = function (s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
        var nombre = Z.listaPaises().filter(function (p) { return plano(p) === plano(t); })[0] || t;
        caja.innerHTML = '<div class="zonas-pais"><span>' + esc(nombre) + ' usa ' + (zonas.length > 1 ? 'las zonas' : 'la zona') + ':</span>' +
          zonas.map(function (z) {
            return '<button type="button" class="chip-zona" data-zona="' + z.zona + '" title="Usar en UTM → Geográficas">' +
              'Zona ' + z.zona + (z.parte ? ' <small>' + esc(z.parte) + '</small>' : '') + '</button>';
          }).join('') + '</div>';
      }
      $('#utmPais').addEventListener('input', buscarPais);
      $('#utmPaisRes').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-zona]');
        if (!b) return;
        // conserva la letra de hemisferio que ya estuviera escrita (15N → 16N)
        var antes = T.leerZona($('#utmZona').value);
        $('#utmZona').value = b.dataset.zona + (antes && antes.hemisferio ? antes.hemisferio : '');
        $('#utmZona').dispatchEvent(new Event('input'));
        U.aviso('Zona ' + b.dataset.zona + ' puesta en "UTM → Geográficas"');
      });

      /* ---------- geográficas → UTM ---------- */
      function geoAUtm() {
        var caja = $('#geoRes'), leido = $('#geoLeido');
        caja.innerHTML = ''; leido.innerHTML = '';
        var tLat = $('#geoLat').value, tLon = $('#geoLon').value;
        if (!tLat.trim() || !tLon.trim()) { leido.innerHTML = U.nota('Escribe la latitud y la longitud: en grados, minutos y segundos con su letra (N/S, E/W), o en grados decimales con signo como en el GPS.'); return; }
        var la = T.leerLatitud(tLat), lo = T.leerLongitud(tLon);
        var errores = [];
        if (la.faltaLetra) errores.push('A la latitud le falta la letra: N (norte) o S (sur). Ejemplo: 33 27 00 S.');
        else if (!Number.isFinite(la.valor)) errores.push('No entiendo la latitud. Ejemplos: 19 02 38 N, -33.45.');
        if (lo.faltaLetra) errores.push('A la longitud le falta la letra: E (este) o W (oeste). Ejemplo: 98 11 54 W.');
        else if (!Number.isFinite(lo.valor)) errores.push('No entiendo la longitud. Ejemplos: 98 11 54 W, 2.3522.');
        if (errores.length) { leido.innerHTML = U.nota(errores.join(' '), true); return; }
        leido.innerHTML = U.leido('Leído como ' + lat(la.valor) + ', ' + lon(lo.valor));
        var z = $('#geoZona').value, r;
        try { r = T.geograficasAUtm(la.valor, lo.valor, { zona: z ? +z : undefined, elipsoide: elip() }); }
        catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        caja.innerHTML = U.resultado({
          boton: '<span class="actions"><button type="button" id="geoCopiar">Copiar</button><button type="button" id="geoAgregar">Agregar a la libreta</button></span>',
          nota: r.fueraDeZona ? 'El punto queda fuera de la zona ' + r.zona + ' (a más de 3° de su meridiano central): la deformación crece.' : '',
          notaError: r.fueraDeZona,
          principales: U.celda('Este (X)', m4(r.este), 'big') + U.celda('Norte (Y)', m4(r.norte), 'big') +
            U.celda('Zona', r.zona + r.hemisferio + '<small>' + Z.rango(r.zona) + '</small>', 'big'),
          secundarias: U.celda('Factor de escala', r.factorEscala.toFixed(9)) + U.celda('Convergencia de cuadrícula', conv(r.convergencia)) +
            U.celda('Meridiano central', lonCorta(T.meridianoCentral(r.zona))),
          extra: lista(r.zona)
        });
        $('#geoCopiar').addEventListener('click', function () {
          U.copiar('Este (X)\t' + r.este.toFixed(6) + '\nNorte (Y)\t' + r.norte.toFixed(6) + '\nZona\t' + r.zona + r.hemisferio +
            '\nLatitud\t' + la.valor.toFixed(10) + '\nLongitud\t' + lo.valor.toFixed(10) + '\nElipsoide\t' + T.ELIPSOIDES[elip()].nombre);
        });
        $('#geoAgregar').addEventListener('click', function () {
          U.agregarALibreta({ p: U.siguienteNumero(), n: r.norte, e: r.este, z: null, d: '' });
        });
      }

      /* ---------- UTM → geográficas ---------- */
      function utmAGeo() {
        var caja = $('#utmRes'), tz = $('#utmZona').value.trim(), info = $('#utmZonaPaises');
        caja.innerHTML = ''; info.innerHTML = '';
        try { localStorage.setItem(CLAVE_ZONA, tz); } catch (e) { /* sin espacio */ }
        var zz = tz ? T.leerZona(tz) : null;
        if (tz && !zz) info.innerHTML = U.nota('No entiendo la zona. Escribe el número y la letra del hemisferio, por ejemplo 15N (norte) o 19S (sur).', true);
        else if (zz && zz.banda) info.innerHTML = U.nota(zz.zona + zz.banda + ' parece una letra de banda (como la muestran algunos GPS o Google Earth). ' +
          'Aquí la letra es el hemisferio: escribe ' + zz.zona + 'N si el punto está al norte del ecuador o ' + zz.zona + 'S si está al sur.', true);
        else if (zz && !zz.hemisferio) info.innerHTML = U.nota('Falta la letra del hemisferio: ' + zz.zona + 'N (norte) o ' + zz.zona + 'S (sur).', true);
        else if (zz) info.innerHTML = U.leido('Zona ' + zz.zona + ', hemisferio ' + (zz.hemisferio === 'N' ? 'norte' : 'sur') + ' · ' + Z.rango(zz.zona)) + lista(zz.zona);
        var p = P.leer();
        if (![p.n, p.e].every(Number.isFinite)) { caja.innerHTML = U.nota('Escribe el Este y el Norte, o elige un punto de la libreta.'); return; }
        if (!tz) { caja.innerHTML = U.nota('Escribe la zona UTM, por ejemplo 15N. Si no la sabes, búscala con tu país arriba.'); return; }
        if (!zz || !zz.hemisferio) return;
        var z = zz.zona + zz.hemisferio, r;
        try { r = T.utmAGeograficas(p.e, p.n, zz.zona, zz.hemisferio, { elipsoide: elip() }); }
        catch (e) { caja.innerHTML = U.nota(esc(e.message), true); return; }
        caja.innerHTML = U.resultado({
          boton: '<button type="button" id="utmCopiar">Copiar</button>',
          principales: U.celda('Latitud', lat(r.lat), 'big') + U.celda('Longitud', lon(r.lon), 'big'),
          secundarias: U.celda('Latitud decimal', r.lat.toFixed(10) + '°') + U.celda('Longitud decimal', r.lon.toFixed(10) + '°') +
            U.celda('Factor de escala', r.factorEscala.toFixed(9)) + U.celda('Convergencia de cuadrícula', conv(r.convergencia))
        });
        $('#utmCopiar').addEventListener('click', function () {
          U.copiar('Latitud\t' + lat(r.lat, 6) + '\t' + r.lat.toFixed(10) + '\nLongitud\t' + lon(r.lon, 6) + '\t' + r.lon.toFixed(10) +
            '\nZona\t' + z + '\nElipsoide\t' + T.ELIPSOIDES[elip()].nombre);
        });
      }

      ['geoLat', 'geoLon'].forEach(function (id) { $('#' + id).addEventListener('input', geoAUtm); });
      $('#geoZona').addEventListener('change', geoAUtm);
      $('#utmZona').addEventListener('input', utmAGeo);
      $('#utmElip').addEventListener('change', function () { geoAUtm(); utmAGeo(); });
      try { var zg = localStorage.getItem(CLAVE_ZONA); if (zg) $('#utmZona').value = zg; } catch (e) { /* nada */ }
      geoAUtm(); utmAGeo();
    }
  });
})();
