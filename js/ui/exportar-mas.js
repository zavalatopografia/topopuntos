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

  // el libro de Excel va junto a la opción de Excel con CSV
  var optExcel = sel.querySelector('option[value="excel"]');
  if (optExcel) {
    optExcel.textContent = 'Excel · CSV con encabezados';
    optExcel.insertAdjacentHTML('beforebegin', '<option value="xlsx">Excel · libro .xlsx (se abre bien en cualquier país)</option>');
  }
  sel.insertAdjacentHTML('beforeend',
    '<option value="kml">Google Earth · KML (latitud y longitud)</option>' +
    '<option value="landxml">LandXML 1.2 (Civil 3D, Carlson, TBC, 12d)</option>');
  // index.html restaura el formato guardado antes de que existan estas opciones: se vuelve a poner
  try { var guardado = localStorage.getItem('bajada-fmt'); if (guardado === 'kml' || guardado === 'landxml' || guardado === 'xlsx') sel.value = guardado; } catch (e) { /* nada */ }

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
    dxf: 'Ábrelo con <b>AutoCAD</b>, Civil 3D, CivilCAD, BricsCAD o QGIS: cada punto con su número, descripción y elevación en capas aparte, y las líneas por código y del dibujo. ' +
      'Va dentro de un .zip para que pase por WhatsApp y correo; descomprímelo antes de abrirlo.',
    xlsx: 'Un libro de <b>Excel</b> con los números guardados como números: se abre bien aunque tu Windows use coma para los decimales ' +
      '(España, Argentina, Colombia, Chile…), donde un CSV sale todo en una columna. También lo abren LibreOffice, Google Sheets y Numbers.',
    excel: 'Archivo de texto (CSV) con encabezados. Si al abrirlo en Excel sale todo en una sola columna, tu Windows usa coma para los decimales: usa mejor "Excel · libro .xlsx".',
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
    xlsx: function (d) {
      // mismos números que el CSV (decimales y unidad de Exportar); en el libro van como números
      var dec = d.dec || ($('#outDec') || {}).value || '3', num = function (p, k) { var s = d.formato(p[k], p, k); return s === '' ? null : Number(s); };
      var masDec = 0;
      if (dec === 'todos') d.pts.forEach(function (p) { ['n', 'e', 'z'].forEach(function (k) { var m = /\.(\d+)/.exec(d.formato(p[k], p, k)); if (m && m[1].length > masDec) masDec = m[1].length; }); });
      var un = { m: '', ft: ' (pies)', usft: ' (pies EE.UU.)', cm: ' (cm)', mm: ' (mm)' }[d.unidad] || '';
      var bytes = window.XLSX.libro({ hoja: 'Puntos', decimales: dec === 'todos' ? Math.max(3, masDec) : +dec,
        encabezados: ['Punto', 'Norte' + un, 'Este' + un, 'Elevación' + un, 'Descripción'],
        filas: d.pts.map(function (p) { return [String(p.p), num(p, 'n'), num(p, 'e'), num(p, 'z'), p.d || '']; }) });
      return { name: d.base + '.xlsx', data: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    },
    kml: function (d) {
      var z = UTM.leerZona(d.zona != null ? d.zona : campo.value);
      if (!z || !z.hemisferio) {
        if (d.zona != null) throw new Error(z && z.banda ? 'La zona va con N o S (hemisferio), por ejemplo ' + z.zona + 'N.' : 'Falta la zona UTM, por ejemplo 15N o 19S.');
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
      } catch (e) { if (d.soloPuntos) throw e; aviso(e.message); return null; }
    },
    landxml: function (d) {
      var t = new Date();
      try {
        // al convertir (d.soloPuntos) va solo lo del archivo, no lo calculado en Cálculos
        var sup = d.soloPuntos ? null : quiere('superficie'), eje = d.soloPuntos ? null : quiere('eje'), predio = d.soloPuntos ? null : quiere('predio');
        var txt = F.landxml(d.pts, { nombre: d.base, formato: d.formato, unidad: d.unidad,
          metrosPorUnidad: { m: 1, ft: 0.3048, usft: 1200 / 3937 }[d.unidad] || 1,
          superficies: sup ? [{ nombre: sup.nombre || 'Superficie', pts: sup.pts, tri: sup.tri }] : [],
          ejes: eje ? [eje] : [], predios: predio ? [predio] : [],
          fecha: t.getFullYear() + '-' + dos(t.getMonth() + 1) + '-' + dos(t.getDate()), hora: dos(t.getHours()) + ':' + dos(t.getMinutes()) + ':' + dos(t.getSeconds()) });
        return { name: d.base + '.xml', data: txt, mime: 'application/xml' };
      } catch (e) { if (d.soloPuntos) throw e; aviso(e.message); return null; }
    }
  };
})();
