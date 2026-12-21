/*
 * Libro de Excel (.xlsx) mínimo, sin internet y sin librerías: una hoja con encabezados y filas.
 * Los números van como números (no como texto), así que Excel los muestra bien en cualquier país, use punto o coma
 * para los decimales (un CSV, en cambio, depende de la configuración regional de Windows). Se guardan con todos sus
 * dígitos y se muestran con los decimales que se pidan (formato "0.000"). Los textos van tal cual (acentos, ñ, &, <).
 *
 * Uso:
 *   var bytes = XLSX.libro({ hoja: 'Puntos', encabezados: ['Punto', 'Norte'], filas: [['1', 2147512.348]], decimales: 3 });
 *   // bytes: Uint8Array con el .xlsx (un ZIP sin comprimir, que Excel, LibreOffice y Google Sheets aceptan)
 * Una celda null, undefined, '' o NaN queda vacía. Las celdas de tipo number son números; todo lo demás, texto.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else raiz.XLSX = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- ZIP sin comprimir (método 0, "stored") ---------- */
  var TABLA = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    return new Uint8Array(Buffer.from(s, 'utf8'));
  }
  function zip(archivos) {   // [{nombre, datos: Uint8Array}]
    var partes = [], central = [], pos = 0;
    function u16(v) { return [v & 0xFF, (v >>> 8) & 0xFF]; }
    function u32(v) { return [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF]; }
    archivos.forEach(function (a) {
      var nom = utf8(a.nombre), crc = crc32(a.datos), tam = a.datos.length;
      // fecha fija (1-ene-2000): el mismo contenido da el mismo archivo
      var comun = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x2821), u32(crc), u32(tam), u32(tam), u16(nom.length));
      var local = new Uint8Array([].concat(u32(0x04034b50), comun, u16(0)));
      partes.push(local, nom, a.datos);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), comun, u16(0), u16(0), u16(0), u16(0), u32(0), u32(pos))), nom);
      pos += local.length + nom.length + tam;
    });
    var tamCentral = central.reduce(function (s, p) { return s + p.length; }, 0);
    partes = partes.concat(central, [new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(archivos.length), u16(archivos.length),
      u32(tamCentral), u32(pos), u16(0)))]);
    var total = partes.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(total), i = 0;
    partes.forEach(function (p) { out.set(p, i); i += p.length; });
    return out;
  }

  /* ---------- hoja ---------- */
  var MAX_CELDA = 32767;
  function xml(s) {
    // quita caracteres de control que XML no permite y escapa los especiales
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function columna(i) { var s = ''; i++; while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }
  // número en XML: con todos sus dígitos y nunca en notación científica
  function numero(v) {
    var s = String(v);
    if (!/e/i.test(s)) return s;
    return v.toFixed(20).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  }

  /**
   * @param {{hoja?: string, encabezados: string[], filas: Array<Array<string|number|null>>, decimales?: number}} o
   *   decimales: cuántos se muestran en las celdas con número (0 a 15; por omisión 3). El valor guardado no se redondea.
   * @returns {Uint8Array}
   */
  function libro(o) {
    var enc = o.encabezados || [], filas = o.filas || [];
    var dec = Math.max(0, Math.min(15, o.decimales == null ? 3 : Math.round(o.decimales)));
    var hoja = String(o.hoja || 'Hoja1').replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || 'Hoja1';
    var nCol = enc.length;
    filas.forEach(function (f) { if (f.length > nCol) nCol = f.length; });
    var anchos = [];
    for (var c = 0; c < nCol; c++) anchos.push(Math.max(8, String(enc[c] || '').length + 2));

    function celda(v, ref, estilo) {
      if (v == null || v === '' || (typeof v === 'number' && !isFinite(v))) return '';
      if (typeof v === 'number') return '<c r="' + ref + '" s="' + estilo + '"><v>' + numero(v) + '</v></c>';
      // Excel no acepta más de 32 767 letras en una celda (dice que el archivo está dañado); sin partir una letra doble
      var t = String(v); if (t.length > MAX_CELDA) t = t.slice(0, MAX_CELDA).replace(/[\uD800-\uDBFF]$/, '');
      return '<c r="' + ref + '" t="inlineStr"' + (estilo ? ' s="' + estilo + '"' : '') + '><is><t xml:space="preserve">' + xml(t) + '</t></is></c>';
    }
    var renglones = [];
    renglones.push('<row r="1">' + enc.map(function (t, i) { return celda(String(t), columna(i) + '1', 1); }).join('') + '</row>');
    filas.forEach(function (f, j) {
      var r = j + 2;
      renglones.push('<row r="' + r + '">' + f.map(function (v, i) {
        var largo = typeof v === 'number' ? numero(Math.round(v)).length + dec + 2 : String(v == null ? '' : v).length + 1;
        if (largo > anchos[i]) anchos[i] = Math.min(60, largo);
        return celda(v, columna(i) + r, 2);
      }).join('') + '</row>');
    });
    var ultima = columna(Math.max(0, nCol - 1)) + Math.max(1, filas.length + 1);

    var cabecera = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
    var hojaXml = cabecera +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<dimension ref="A1:' + ultima + '"/>' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/>' +
      '<cols>' + anchos.map(function (a, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + a + '" customWidth="1"/>'; }).join('') + '</cols>' +
      '<sheetData>' + renglones.join('') + '</sheetData></worksheet>';
    var formato = dec ? '0.' + new Array(dec + 1).join('0') : '0';
    var estilos = cabecera +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="' + formato + '"/></numFmts>' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    var libroXml = cabecera +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="' + xml(hoja) + '" sheetId="1" r:id="rId1"/></sheets></workbook>';
    var tipos = cabecera +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
    var rels = cabecera +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    var relsLibro = cabecera +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    return zip([
      { nombre: '[Content_Types].xml', datos: utf8(tipos) },
      { nombre: '_rels/.rels', datos: utf8(rels) },
      { nombre: 'xl/workbook.xml', datos: utf8(libroXml) },
      { nombre: 'xl/_rels/workbook.xml.rels', datos: utf8(relsLibro) },
      { nombre: 'xl/styles.xml', datos: utf8(estilos) },
      { nombre: 'xl/worksheets/sheet1.xml', datos: utf8(hojaXml) }
    ]);
  }

  return { libro: libro, crc32: crc32, zip: zip };
});
