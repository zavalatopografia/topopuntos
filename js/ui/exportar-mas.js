/*
 * Exportar · formatos KML (Google Earth), GPX (GPS de mano), Shapefile (con .prj si se elige el marco) y GeoJSON (QGIS,
 * ArcGIS), LandXML y los de subir puntos a la estación para replantear (Leica GSI-16, Sokkia SDR33 y el CSV de Topcon,
 * Nikon, South…). Solo interfaz; los archivos los arman js/cogo/formatos.js y js/lib/shp.js.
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
    '<option value="gpx">GPS de mano · GPX (para llegar a los puntos)</option>' +
    '<option value="shp">QGIS, ArcGIS · Shapefile (catastro y SIG)</option>' +
    '<option value="geojson">QGIS y mapas web · GeoJSON (latitud y longitud)</option>' +
    '<option value="landxml">LandXML 1.2 (Civil 3D, Carlson, TBC, 12d)</option>' +
    '<option value="gsi">Leica · GSI-16 (subir a la estación para replantear)</option>' +
    '<option value="sdr">Sokkia · SDR33 (subir a la estación para replantear)</option>' +
    '<option value="estacion">Topcon, Nikon, South y otras · CSV para la estación (subir para replantear)</option>');
  // index.html restaura el formato guardado antes de que existan estas opciones: se vuelve a poner
  try { var guardado = localStorage.getItem('bajada-fmt'); if (['kml', 'gpx', 'shp', 'geojson', 'landxml', 'xlsx', 'gsi', 'sdr', 'estacion'].indexOf(guardado) >= 0) sel.value = guardado; } catch (e) { /* nada */ }

  var zona = document.createElement('label');
  zona.className = 'inline';
  zona.innerHTML = 'Zona UTM de los puntos <input id="outZona" type="search" autocomplete="off" placeholder="15N" style="width:6em" translate="no">';
  sel.closest('label').insertAdjacentElement('afterend', zona);
  var campo = $('#outZona');
  try { campo.value = localStorage.getItem(CLAVE_ZONA) || ''; } catch (e) { /* nada */ }
  campo.addEventListener('input', function () { try { localStorage.setItem(CLAVE_ZONA, campo.value); } catch (e) { /* sin espacio */ } });

  // Shapefile: el .prj solo con el marco que elija la persona (no se adivina)
  var CLAVE_PRJ = 'bajada-exportar-prj';
  var prj = document.createElement('label');
  prj.className = 'inline';
  prj.innerHTML = 'Sistema (.prj) <select id="outPrj"><option value="">Sin .prj (lo eliges al abrirlo)</option>' +
    Object.keys(window.SHP.MARCOS_PRJ).map(function (k) { return '<option value="' + k + '">' + window.SHP.MARCOS_PRJ[k].nombre + ' / UTM</option>'; }).join('') + '</select>';
  zona.insertAdjacentElement('beforebegin', prj);
  var selPrj = $('#outPrj');
  try { var gp = localStorage.getItem(CLAVE_PRJ); if (gp && window.SHP.MARCOS_PRJ[gp]) selPrj.value = gp; } catch (e) { /* nada */ }
  selPrj.addEventListener('change', function () { try { localStorage.setItem(CLAVE_PRJ, selPrj.value); } catch (e) { /* sin espacio */ } ajustar(); });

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
      '(lo último calculado en Cálculos). También lo leen Carlson, Trimble Business Center, 12d y otros programas, y esta app lo vuelve a abrir.',
    gpx: 'Para <b>llegar a los puntos</b> (mojoneras, vértices) con un GPS de mano (Garmin y otros) o con apps de mapas del teléfono: cada punto como waypoint con su nombre y descripción. ' +
      'Va en latitud y longitud con la zona UTM que escribas; si están activas las "Líneas por código", también salen como tracks. Un GPS de mano tiene error de unos metros: sirve para llegar, no para replantear.',
    shp: 'Para <b>QGIS, ArcGIS</b> y oficinas de catastro: un .zip con la capa de puntos (número, Norte, Este, elevación y descripción) y, si están activas las "Líneas por código", ' +
      'una capa de líneas y otra de polígonos con su superficie y perímetro. Descomprímelo y abre el .shp. Si eliges el marco de referencia y la zona, va también el .prj y el SIG ya sabe dónde está; si no, lo eliges al abrirlo.',
    geojson: 'Para <b>QGIS</b>, ArcGIS y mapas web (Leaflet, Mapbox, GitHub): puntos con sus datos y, si están activas las "Líneas por código", líneas y polígonos. ' +
      'Va en latitud y longitud (WGS84), como pide el formato, con la zona UTM que escribas.',
    estacion: 'Para cargar los puntos en estaciones <b>Topcon, Nikon, South</b> y otras que leen coordenadas en texto: una línea por punto, ' +
      '<b>Punto,Norte,Este,Elevación,Código</b>, sin encabezado. Cópialo a la memoria USB o tarjeta y, al importarlo en la estación, elige ese orden ' +
      '(en Nikon: PT,N,E,Z,CD; en Topcon Link: Name,N,E,Z,Code). Nombres y códigos de hasta 16 caracteres, sin acentos ni comas.',
    gsi: 'Para cargar los puntos en una estación <b>Leica</b> y replantearlos: cópialo a la memoria USB o tarjeta del equipo (o pásalo con Leica Infinity) ' +
      'y ábrelo como trabajo de coordenadas fijas. Nombres y códigos de hasta 16 caracteres, sin acentos ni espacios. Va al milímetro; con más decimales, a la décima de milímetro.',
    sdr: 'Para estaciones <b>Sokkia</b> y colectoras que usan SDR33 (también Spectra Precision, Nikon y otras): cópialo a la memoria del equipo o pásalo con Sokkia Link o Magnet Office. ' +
      'Nombres y códigos de hasta 16 caracteres, sin acentos ni espacios.'
  };
  function ajustar() {
    var f = sel.value;
    prj.hidden = f !== 'shp';
    zona.hidden = !(f === 'kml' || f === 'gpx' || f === 'geojson' || (f === 'shp' && selPrj.value));
    incluir.hidden = f !== 'landxml';
    if (f === 'landxml') revisarIncluir();
    if (ayuda) ayuda.innerHTML = AYUDA[f] || ayudaOriginal;
  }
  sel.addEventListener('change', ajustar);
  ajustar();

  function aviso(t) { if (window.Bajada && window.Bajada.aviso) window.Bajada.aviso(t); }
  function dos(n) { return (n < 10 ? '0' : '') + n; }

  // subir a la estación: los números en la unidad y con los decimales de Exportar
  function paraEstacion(d, fn, ext) {
    try {
      var r = F[fn](d.pts, { formato: d.formato, unidad: d.unidad, decimales: d.dec || ($('#outDec') || {}).value || '3', nombre: d.base });
      if (r.avisos.length && !d.soloPuntos) aviso(r.avisos.join(' '));
      return { name: d.base + '.' + ext, data: r.texto, mime: 'text/plain' };
    } catch (e) { if (d.soloPuntos) throw e; aviso(e.message); return null; }
  }

  // KML y GPX van en latitud y longitud: hace falta la zona UTM con su hemisferio (no se adivina)
  function zonaDe(d) {
    var z = UTM.leerZona(d.zona != null ? d.zona : campo.value);
    if (z && z.hemisferio) return z;
    if (d.zona != null) throw new Error(z && z.banda ? 'La zona va con N o S (hemisferio), por ejemplo ' + z.zona + 'N.' : 'Falta la zona UTM, por ejemplo 15N o 19S.');
    aviso(z && z.banda ? 'Escribe la zona con N o S (hemisferio), por ejemplo ' + z.zona + 'N, no con la letra de banda ' + z.banda + '.'
      : 'Escribe la zona UTM de los puntos, por ejemplo 15N o 19S.');
    campo.focus();
    return null;
  }

  window.FormatosExtra = {
    gsi: function (d) { return paraEstacion(d, 'gsi', 'gsi'); },
    estacion: function (d) { var r = paraEstacion(d, 'csvEstacion', 'csv'); if (r) r.mime = 'text/csv'; return r; },
    geojson: function (d) {
      var z = zonaDe(d); if (!z) return null;
      try {
        var lineas = window.Lineas && window.Lineas.lineas ? window.Lineas.lineas(d.pts) : [];
        var txt = F.geojson(d.pts, { zona: z.zona, hemisferio: z.hemisferio, nombre: d.base, lineas: lineas, formato: d.formatoMetros || d.formato });
        return { name: d.base + '.geojson', data: txt, mime: 'application/geo+json' };
      } catch (e) { if (d.soloPuntos) throw e; aviso(e.message); return null; }
    },
    gpx: function (d) {
      var z = zonaDe(d); if (!z) return null;
      try {
        var lineas = window.Lineas && window.Lineas.lineas ? window.Lineas.lineas(d.pts) : [];
        var txt = F.gpx(d.pts, { zona: z.zona, hemisferio: z.hemisferio, nombre: d.base, lineas: lineas, formato: d.formatoMetros || d.formato });
        return { name: d.base + '.gpx', data: txt, mime: 'application/gpx+xml' };
      } catch (e) { if (d.soloPuntos) throw e; aviso(e.message); return null; }
    },
    shp: function (d) {
      try {
        var lineas = window.Lineas && window.Lineas.lineas ? window.Lineas.lineas(d.pts) : [];
        // .prj: solo si se eligió el marco (al convertir archivos no va: cada archivo puede ser de otro lado)
        var marco = d.soloPuntos ? '' : selPrj.value, textoPrj = null;
        if (marco) {
          if (d.unidad !== 'm') { aviso('El .prj de UTM va en metros: cambia "Unidades" a Metros o elige "Sin .prj".'); return null; }
          var z = zonaDe(d); if (!z) return null;
          textoPrj = window.SHP.prjUtm(marco, z.zona, z.hemisferio);
        }
        var capas = window.SHP.capas({ base: d.base.replace(/[\\/:*?"<>|]+/g, '_'), puntos: d.pts, lineas: lineas, texto: d.formato, prj: textoPrj });
        return { name: d.base + '_shp.zip', data: new Blob([window.SHP.zip(capas)], { type: 'application/zip' }), mime: 'application/zip' };
      } catch (e) { if (d.soloPuntos) throw e; aviso(e.message); return null; }
    },
    sdr: function (d) { return paraEstacion(d, 'sdr33', 'sdr'); },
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
      var z = zonaDe(d); if (!z) return null;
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
