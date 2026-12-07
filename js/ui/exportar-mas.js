/*
 * Exportar · formatos KML (Google Earth) y LandXML (solo interfaz; los archivos los arma js/cogo/formatos.js).
 * En LandXML se pueden incluir, además de los puntos, la superficie, el eje con su rasante y el predio calculados en Cálculos
 * (los dejan con CalcUI.compartir las pestañas Superficie, Perfil y secciones, y Cuadro de construcción).
 * Agrega las opciones al selector "Formato" del panel Exportar, la casilla de zona UTM que necesita el KML
 * y la ayuda de cómo abrir cada archivo. index.html los usa por window.FormatosExtra desde "Guardar archivo"
 * y "Enviar a la nube o compartir".
 */
(function () {
  'use strict';
  var F = window.COGO.formatos, UTM = window.COGO.utm;
  var $ = function (s) { return document.querySelector(s); };
  var CLAVE_ZONA = 'bajada-exportar-zona';
  var sel = $('#outFmt'), ayuda = $('.panel.export > p');
  if (!sel) return;
  var ayudaOriginal = ayuda ? ayuda.innerHTML : '';

  sel.insertAdjacentHTML('beforeend',
    '<option value="kml">Google Earth · KML (latitud y longitud)</option>' +
    '<option value="landxml">LandXML 1.2 (Civil 3D, Carlson, TBC, 12d)</option>');
  // index.html restaura el formato guardado antes de que existan estas opciones: se vuelve a poner
  try { var guardado = localStorage.getItem('bajada-fmt'); if (guardado === 'kml' || guardado === 'landxml') sel.value = guardado; } catch (e) { /* nada */ }

  var zona = document.createElement('label');
  zona.className = 'inline';
  zona.innerHTML = 'Zona UTM de los puntos <input id="outZona" type="search" autocomplete="off" placeholder="15N" style="width:6em" translate="no">';
  sel.closest('label').insertAdjacentElement('afterend', zona);
  var campo = $('#outZona');
  try { campo.value = localStorage.getItem(CLAVE_ZONA) || ''; } catch (e) { /* nada */ }
  campo.addEventListener('input', function () { try { localStorage.setItem(CLAVE_ZONA, campo.value); } catch (e) { /* sin espacio */ } });

  // LandXML: además de los puntos, lo último calculado en Cálculos (superficie, eje con su rasante y predio)
  var CLAVE_LX = 'bajada-exportar-landxml';
  var INCLUIR = [['superficie', 'Superficie', 'Superficie'], ['eje', 'Eje y rasante', 'Perfil y secciones'], ['predio', 'Predio', 'Cuadro de construcción']];
  var incluir = document.createElement('div');
  incluir.className = 'lx-incluir';
  incluir.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;margin-top:6px';
  incluir.innerHTML = '<span class="hint" style="margin:0">Incluir además:</span>' + INCLUIR.map(function (x) {
    return '<label class="inline"><input type="checkbox" data-lx="' + x[0] + '" checked> <span>' + x[1] + '</span></label>';
  }).join('');
  zona.insertAdjacentElement('afterend', incluir);
  try { var marcas = JSON.parse(localStorage.getItem(CLAVE_LX) || '{}'); INCLUIR.forEach(function (x) { if (marcas[x[0]] === false) incluir.querySelector('[data-lx="' + x[0] + '"]').checked = false; }); } catch (e) { /* nada */ }
  incluir.addEventListener('change', function () {
    var m = {}; INCLUIR.forEach(function (x) { m[x[0]] = incluir.querySelector('[data-lx="' + x[0] + '"]').checked; });
    try { localStorage.setItem(CLAVE_LX, JSON.stringify(m)); } catch (e) { /* sin espacio */ }
  });
  function tomar(clave) { return window.CalcUI && window.CalcUI.tomar ? window.CalcUI.tomar(clave) : null; }
  function nombreDe(clave, v) { return clave === 'superficie' ? (v.nombre || 'superficie de ' + v.pts.length + ' puntos') : v.nombre; }
  // cada casilla dice qué se va a incluir o dónde calcularlo
  function revisarIncluir() {
    INCLUIR.forEach(function (x) {
      var v = tomar(x[0]), caja = incluir.querySelector('[data-lx="' + x[0] + '"]');
      caja.disabled = !v;
      caja.nextElementSibling.textContent = v ? x[1] + ' («' + nombreDe(x[0], v) + '»)' : x[1] + ' (calcúlalo en Cálculos → ' + x[2] + ')';
      caja.parentNode.style.opacity = v ? '' : '.6';
    });
  }
  INCLUIR.forEach(function (x) { document.addEventListener('calc:' + x[0], revisarIncluir); });
  revisarIncluir();
  function quiere(clave) { var c = incluir.querySelector('[data-lx="' + clave + '"]'); return c && c.checked && !c.disabled ? tomar(clave) : null; }

  var AYUDA = {
    kml: 'Ábrelo con <b>Google Earth</b> (en la PC o en el teléfono) o súbelo a <b>Google My Maps</b>. Los puntos se pasan de UTM a latitud y longitud con la zona que escribas ' +
      '(por ejemplo 15N; si no la sabes, búscala por país en Cálculos → UTM). Si están activas las "Líneas por código" del croquis, también salen las líneas.',
    landxml: 'En Civil 3D: <b>Insertar → LandXML</b> y elige el archivo; los puntos entran como puntos COGO con número y descripción, y también la superficie, el eje con su rasante y el predio que marques aquí ' +
      '(lo último calculado en Cálculos). También lo leen Carlson, Trimble Business Center, 12d y otros programas, y esta app lo vuelve a abrir.'
  };
  function ajustar() {
    var f = sel.value;
    zona.hidden = f !== 'kml';
    incluir.hidden = f !== 'landxml';
    if (f === 'landxml') revisarIncluir();
    if (ayuda) ayuda.innerHTML = AYUDA[f] || ayudaOriginal;
  }
  sel.addEventListener('change', ajustar);
  ajustar();

  function aviso(t) { if (window.Bajada && window.Bajada.aviso) window.Bajada.aviso(t); }
  function dos(n) { return (n < 10 ? '0' : '') + n; }

  window.FormatosExtra = {
    kml: function (d) {
      var z = UTM.leerZona(campo.value);
      if (!z || !z.hemisferio) {
        aviso(z && z.banda ? 'Escribe la zona con N o S (hemisferio), por ejemplo ' + z.zona + 'N, no con la letra de banda ' + z.banda + '.'
          : 'Escribe la zona UTM de los puntos, por ejemplo 15N o 19S.');
        campo.focus();
        return null;
      }
      try {
        var lineas = window.Lineas && window.Lineas.lineas ? window.Lineas.lineas(d.pts) : [];
        // KML va siempre en latitud, longitud y metros
        var txt = F.kml(d.pts, { zona: z.zona, hemisferio: z.hemisferio, nombre: d.base, lineas: lineas, formato: d.formatoMetros || d.formato });
        return { name: d.base + '.kml', data: txt, mime: 'application/vnd.google-earth.kml+xml' };
      } catch (e) { aviso(e.message); return null; }
    },
    landxml: function (d) {
      var t = new Date();
      try {
        var sup = quiere('superficie'), eje = quiere('eje'), predio = quiere('predio');
        var txt = F.landxml(d.pts, { nombre: d.base, formato: d.formato, unidad: d.unidad,
          metrosPorUnidad: { m: 1, ft: 0.3048, usft: 1200 / 3937 }[d.unidad] || 1,
          superficies: sup ? [{ nombre: sup.nombre || 'Superficie', pts: sup.pts, tri: sup.tri }] : [],
          ejes: eje ? [eje] : [], predios: predio ? [predio] : [],
          fecha: t.getFullYear() + '-' + dos(t.getMonth() + 1) + '-' + dos(t.getDate()), hora: dos(t.getHours()) + ':' + dos(t.getMinutes()) + ':' + dos(t.getSeconds()) });
        return { name: d.base + '.xml', data: txt, mime: 'application/xml' };
      } catch (e) { aviso(e.message); return null; }
    }
  };
})();
