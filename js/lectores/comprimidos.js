/*
 * Lector · archivos que por dentro son un .zip: Excel (.xlsx), Google Earth (.kmz) y los .zip que salen de Exportar
 * (DXF, CSV…). Los convierte al texto que la app ya sabe leer:
 *   - .xlsx → la primera hoja con coordenadas, como CSV (Office Open XML, ECMA-376: hojas en xl/worksheets, textos
 *     repetidos en xl/sharedStrings.xml). Los números salen con los 15 dígitos que muestra Excel (no 1520.1229999999999).
 *   - .kmz → el .kml de adentro (doc.kml, como lo guarda Google Earth).
 *   - .zip → el primer archivo de puntos o dibujo que traiga (.csv, .txt, .dxf, .gsi, .sdr, .xml…).
 * Usa js/lib/unzip.js. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('../lib/unzip.js') : raiz.UNZIP);
  if (enNode) module.exports = modulo;
  else raiz.LECTORES_ZIP = modulo;
})(typeof self !== 'undefined' ? self : this, function (UNZIP) {
  'use strict';

  function entidades(s) {
    return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (m, c) {
      if (c[0] === '#') return String.fromCodePoint(c[1] === 'x' || c[1] === 'X' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10));
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[c];
    });
  }
  function atributo(attrs, nombre) {
    var m = new RegExp('(?:^|\\s)' + nombre + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')').exec(attrs);
    return m ? entidades(m[2] != null ? m[2] : m[3]) : null;
  }
  /** Todo el texto de los <t> de un pedazo (un texto con formato trae varios <r><t>…</t></r>). */
  function textos(xml) {
    var r = '', re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g, m;
    while ((m = re.exec(xml))) r += entidades(m[1]);
    return r;
  }
  function columna(ref) {
    var m = /^([A-Z]+)/.exec(ref || ''), c = 0;
    if (!m) return -1;
    for (var i = 0; i < m[1].length; i++) c = c * 26 + (m[1].charCodeAt(i) - 64);
    return c - 1;
  }
  /** Un número de la hoja como lo muestra Excel (15 dígitos significativos), sin exponente. */
  function numeroExcel(v) {
    var x = Number(v);
    if (!Number.isFinite(x)) return v;
    var t = x.toPrecision(15);
    if (/e/i.test(t)) return String(v).trim();
    if (t.indexOf('.') >= 0) t = t.replace(/0+$/, '').replace(/\.$/, '');
    return t === '-0' ? '0' : t;
  }
  function campoCsv(s) { return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

  /** Las filas de una hoja (arreglo de arreglos de texto). */
  function filasDeHoja(xml, compartidos) {
    var filas = [], reFila = /<(?:\w+:)?row\b[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g, mf;
    var reCelda = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
    while ((mf = reFila.exec(xml))) {
      var fila = [], mc, sig = 0;
      reCelda.lastIndex = 0;
      while ((mc = reCelda.exec(mf[1]))) {
        var attrs = mc[1], dentro = mc[2] || '', tipo = atributo(attrs, 't') || 'n', ref = atributo(attrs, 'r');
        var col = ref ? columna(ref) : sig;
        if (col < 0) col = sig;
        sig = col + 1;
        var mv = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(dentro), v = mv ? entidades(mv[1]) : '';
        var valor;
        if (tipo === 's') valor = compartidos[parseInt(v, 10)] || '';
        else if (tipo === 'inlineStr') valor = textos(dentro);
        else if (tipo === 'str') valor = v;
        else if (tipo === 'b') valor = v === '1' ? 'VERDADERO' : 'FALSO';
        else if (tipo === 'e') valor = '';
        else valor = v === '' ? '' : numeroExcel(v);
        while (fila.length < col) fila.push('');
        fila[col] = String(valor).replace(/[\r\n]+/g, ' ').trim();
      }
      filas.push(fila);
    }
    return filas;
  }
  function tieneCoordenadas(filas) {
    var n = 0;
    for (var i = 0; i < filas.length && n < 1; i++) {
      var nums = filas[i].filter(function (c) { return /^[+-]?\d+(\.\d+)?$/.test(c); }).length;
      if (nums >= 2) n++;
    }
    return n > 0;
  }

  async function deExcel(zip) {
    var compartidos = [];
    var ss = await zip.texto('xl/sharedStrings.xml');
    if (ss) { var re = /<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g, m; while ((m = re.exec(ss))) compartidos.push(textos(m[1])); }
    // hojas en el orden del libro (workbook.xml + sus relaciones), y si algo falta, las que haya
    var hojas = [], wb = await zip.texto('xl/workbook.xml') || '', rels = await zip.texto('xl/_rels/workbook.xml.rels') || '';
    var destinos = Object.create(null), mr, reR = /<Relationship\b([^>]*)\/?>/g;
    while ((mr = reR.exec(rels))) destinos[atributo(mr[1], 'Id')] = atributo(mr[1], 'Target');
    var ms, reS = /<(?:\w+:)?sheet\b([^>]*)\/?>/g;
    while ((ms = reS.exec(wb))) {
      var id = atributo(ms[1], 'r:id') || atributo(ms[1], 'id'), t = destinos[id];
      if (t) hojas.push({ nombre: atributo(ms[1], 'name') || '', ruta: t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '') });
    }
    if (!hojas.length) zip.nombres.filter(function (n) { return /^xl\/worksheets\/[^/]+\.xml$/i.test(n); }).sort().forEach(function (n) { hojas.push({ nombre: '', ruta: n }); });
    var primera = null;
    for (var i = 0; i < hojas.length; i++) {
      var xml = await zip.texto(hojas[i].ruta);
      if (!xml) continue;
      var filas = filasDeHoja(xml, compartidos);
      if (!primera) primera = { filas: filas, hoja: hojas[i].nombre };
      if (tieneCoordenadas(filas)) { primera = { filas: filas, hoja: hojas[i].nombre }; break; }
    }
    if (!primera) throw new Error('El libro de Excel no tiene hojas.');
    var texto = primera.filas.filter(function (f) { return f.some(function (c) { return c !== ''; }); })
      .map(function (f) { return f.map(campoCsv).join(','); }).join('\n');
    return { texto: texto + '\n', nota: hojas.length > 1 && primera.hoja ? 'Hoja "' + primera.hoja + '" del libro de Excel' : '' };
  }

  var DE_PUNTOS = /\.(csv|txt|dxf|gsi|sdr|xml|landxml|rw5|raw|jxl|gts|dat|kml|gpx|geojson|json)$/i;

  /**
   * Convierte un archivo .xlsx, .kmz o .zip en texto para los lectores de la app.
   * @param {Uint8Array} bytes  @param {string} nombre del archivo (solo para los mensajes)
   * @returns {Promise<{texto: string, nombre: string, nota: string}>}
   */
  async function aTexto(bytes, nombre) {
    var zip = UNZIP.abrir(bytes);
    if (zip.nombres.some(function (n) { return n === 'xl/workbook.xml'; })) {
      var x = await deExcel(zip);
      return { texto: x.texto, nombre: nombre, nota: x.nota };
    }
    var kml = zip.nombres.filter(function (n) { return /\.kml$/i.test(n); });
    if (kml.length) {
      var doc = kml.filter(function (n) { return /(^|\/)doc\.kml$/i.test(n); })[0] || kml[0];
      return { texto: await zip.texto(doc), nombre: nombre, nota: '' };
    }
    if (zip.nombres.some(function (n) { return /^word\//.test(n); })) throw new Error('Ese es un documento de Word: la app lee las coordenadas de Excel, CSV o del archivo de la estación.');
    if (zip.nombres.some(function (n) { return /\.shp$/i.test(n); })) throw new Error('La app todavía no abre Shapefile: en QGIS, guarda la capa como CSV o KML.');
    var otro = zip.nombres.filter(function (n) { return DE_PUNTOS.test(n) && !/(^|\/)__MACOSX\//.test(n); })[0];
    if (!otro) throw new Error('El .zip no trae archivos de puntos que la app lea (CSV, TXT, DXF, GSI, SDR, LandXML, KML…).');
    var b = await zip.leer(otro);
    return { texto: null, bytes: b, nombre: otro.split('/').pop(), nota: '' };
  }

  return { aTexto: aTexto, numeroExcel: numeroExcel, filasDeHoja: filasDeHoja };
});
