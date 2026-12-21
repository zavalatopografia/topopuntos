/*
 * Lectores de archivos de estación (formatos de texto con coordenadas), además de CSV/TXT, Leica GSI y Sokkia SDR
 * que lee index.html:
 *   Carlson RW5 (SurvCE / SurvPC): registros SP (punto guardado) y OC (estación) con PN/OP, N, E, EL y --nota.
 *     Con GNSS (SurvCE, FieldMaster de STEC/South…) cada punto trae GPS (latitud y longitud) y después GS con las
 *     coordenadas de cuadrícula que calculó la colectora; en el .rw5 el GS va como comentario (--GS,PN…) y en el .raw
 *     de FieldMaster sin los guiones. Se toma el GS (lo mismo que ve la persona en la colectora).
 *     La unidad viene en el registro MO: UN0 = pies, UN1 = metros, UN2 = pies de EE. UU.
 *   Nikon RAW: registros UP, MP, CC y RE = tipo, punto, (id), Norte, Este, Elevación, código.
 *   Trimble JobXML (.jxl): las coordenadas finales de <Reductions> (o de los <PointRecord> si no hay),
 *     que JobXML guarda siempre en metros.
 *   AutoCAD DXF (y aviso para DWG): ver js/lectores/dxf.js.
 *   LandXML (puntos, superficies, ejes, rasantes y predios): ver js/lectores/landxml.js.
 *   Libretas de campo con ángulos y distancias (GSI, SDR, RW5, Nikon RAW, Topcon GTS-7): ver js/lectores/campo.js;
 *     se prueban antes que los lectores de coordenadas.
 * Regresan los números tal cual vienen (en la unidad del archivo) y la unidad si el archivo la dice.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./dxf.js') : raiz.LECTORES_DXF, enNode ? require('./campo.js') : raiz.LECTORES_CAMPO,
    enNode ? require('./landxml.js') : raiz.LECTORES_LANDXML, enNode ? require('./geograficas.js') : raiz.LECTORES_GEO);
  if (enNode) module.exports = modulo;
  else raiz.LECTORES = modulo;
})(typeof self !== 'undefined' ? self : this, function (dxf, campo, landxml, geo) {
  'use strict';

  function numero(s) {
    var t = String(s == null ? '' : s).trim();
    return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
  }
  function punto(nombre, tn, te, tz, d) {
    var n = numero(tn), e = numero(te), z = numero(tz);
    if (!Number.isFinite(n) || !Number.isFinite(e)) return null;
    return { p: nombre, n: n, e: e, z: Number.isFinite(z) ? z : null, d: d || '',
      txt: { n: String(tn).trim(), e: String(te).trim(), z: Number.isFinite(z) ? String(tz).trim() : '' } };
  }

  /* ---------- Carlson RW5 ---------- */
  function esRw5(lineas) { return lineas.some(function (l) { return /^(SP|OC),(PN|OP)|^(--)?GS,PN/i.test(l.trim()); }); }
  function rw5(lineas) {
    var porNombre = Object.create(null), orden = [], unidad = null, otros = 0;
    lineas.forEach(function (linea) {
      var t0 = linea.trim();
      if (/^--GS,PN/i.test(t0)) t0 = t0.slice(2);   // coordenadas de cuadrícula de un punto GNSS (comentario en el RW5)
      var f = t0.split(','), tipo = f[0].toUpperCase();
      if (tipo === 'MO') {
        f.forEach(function (c) { var m = /^UN\s*(\d)/i.exec(c.trim()); if (m) unidad = { '0': 'ft', '1': 'm', '2': 'usft' }[m[1]] || unidad; });
        return;
      }
      if (tipo !== 'SP' && tipo !== 'OC' && tipo !== 'GS') { if (tipo && tipo.indexOf('--') !== 0) otros++; return; }
      var nombre = '', n = '', e = '', z = '', nota = '';
      f.slice(1).forEach(function (c) {
        var t = c.trim();
        if (t.indexOf('--') === 0) { nota = t.slice(2).trim(); return; }
        var m = /^(PN|OP|EL|N|E)\s*(.*)$/i.exec(t);
        if (!m) return;
        var k = m[1].toUpperCase();
        if (k === 'PN' || k === 'OP') nombre = m[2].trim();
        else if (k === 'N') n = m[2]; else if (k === 'E') e = m[2]; else z = m[2];
      });
      var p = punto(nombre, n, e, z, nota);
      if (!p) return;
      // el mismo punto guardado otra vez (o la estación que ya estaba guardada): queda el último
      if (!porNombre[nombre]) orden.push(nombre);
      else if (tipo === 'OC') return;
      porNombre[nombre] = p;
    });
    return { fmt: 'Carlson RW5', unidad: unidad, pts: orden.map(function (k) { return porNombre[k]; }),
      nota: otros ? otros + ' registros sin coordenadas (observaciones y ajustes) se omitieron' : '' };
  }

  /* ---------- Nikon RAW ---------- */
  function esNikon(lineas) {
    return lineas.some(function (l) { return /^CO,/i.test(l.trim()); }) &&
      lineas.some(function (l) { return /^(UP|MP|CC|RE|ST|SS),/i.test(l.trim()); });
  }
  function nikon(lineas) {
    var pts = [], unidad = null, otros = 0;
    lineas.forEach(function (linea) {
      var t = linea.trim(), f = t.split(','), tipo = f[0].toUpperCase();
      if (tipo === 'CO') {
        // comentarios del equipo, p. ej. "CO,Dist Units: Metres" o "US Feet"
        if (/unit/i.test(t)) {
          if (/us\s*(survey\s*)?f(oo|ee)t/i.test(t)) unidad = 'usft';
          else if (/f(oo|ee)t/i.test(t)) unidad = 'ft';
          else if (/met(re|er)s?/i.test(t)) unidad = 'm';
        }
        return;
      }
      if (['UP', 'MP', 'CC', 'RE'].indexOf(tipo) < 0) { if (tipo) otros++; return; }
      var p = punto(f[1].trim(), f[3], f[4], f[5], f.slice(6).join(',').trim());
      if (p) pts.push(p);
    });
    return { fmt: 'Nikon RAW', unidad: unidad, pts: pts,
      nota: otros ? otros + ' registros sin coordenadas (estaciones y observaciones) se omitieron' + (pts.length ? '' : '. Exporta el trabajo con coordenadas') : '' };
  }

  /* ---------- Trimble JobXML ---------- */
  function esJobXml(texto) { return /<JOBFile[\s>]/i.test(texto); }
  function etiqueta(bloque, nombre) {
    var m = new RegExp('<' + nombre + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + nombre + '>', 'i').exec(bloque);
    return m ? m[1] : null;
  }
  function texto(s) {
    return String(s == null ? '' : s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
  }
  function bloques(xml, nombre) {
    var re = new RegExp('<' + nombre + '(?:\\s[^>]*)?>[\\s\\S]*?</' + nombre + '>', 'gi'), r = [], m;
    while ((m = re.exec(xml))) r.push(m[0]);
    return r;
  }
  function jobxml(xml) {
    var pts = [], fuente = 'Reductions', reducciones = etiqueta(xml, 'Reductions');
    function deBloque(b, cuadricula) {
      var g = etiqueta(b, cuadricula);
      if (!g) return null;
      return punto(texto(etiqueta(b, 'Name')), texto(etiqueta(g, 'North')), texto(etiqueta(g, 'East')), texto(etiqueta(g, 'Elevation')), texto(etiqueta(b, 'Code')));
    }
    if (reducciones) {
      bloques(reducciones, 'Point').forEach(function (b) { var p = deBloque(b, 'Grid'); if (p) pts.push(p); });
    }
    if (!pts.length) {
      // sin Reductions: los registros de punto que no estén borrados (el último con el mismo nombre)
      fuente = 'PointRecord';
      var porNombre = Object.create(null), orden = [];
      bloques(xml, 'PointRecord').forEach(function (b) {
        if (/^true$/i.test(texto(etiqueta(b, 'Deleted')))) return;
        var p = deBloque(b, 'Grid') || deBloque(b, 'ComputedGrid');
        if (!p) return;
        if (!porNombre[p.p]) orden.push(p.p);
        porNombre[p.p] = p;
      });
      pts = orden.map(function (k) { return porNombre[k]; });
    }
    return { fmt: 'Trimble JobXML', unidad: 'm', pts: pts, nota: pts.length && fuente === 'PointRecord' ? 'Sin coordenadas finales (Reductions): se tomaron los registros de puntos' : '' };
  }

  // index.html muestra .note; estos lectores la llamaban .nota
  function conNota(r) { if (r && r.nota && !r.note) r.note = r.nota; return r; }

  /**
   * @param {string} txt  el archivo completo
   * @returns {{fmt, pts: {p, n, e, z, d, txt}[], unidad: 'm'|'ft'|'usft'|null, nota}|null}  null si no es de estos formatos
   */
  function leer(txt) {
    var t = String(txt == null ? '' : txt).replace(/^﻿/, '');
    // dibujos de AutoCAD: DXF (se leen) y DWG (se avisa qué hacer) — js/lectores/dxf.js
    var deDibujo = dxf && dxf.leer(t);
    if (deDibujo) return deDibujo;
    // LandXML (Civil 3D, Carlson, TBC…): puntos, superficies, ejes, rasantes y predios — js/lectores/landxml.js
    var deLandXml = landxml && landxml.leer(t);
    if (deLandXml) return deLandXml;
    // latitud y longitud: KML (Google Earth), GPX y GeoJSON — js/lectores/geograficas.js
    var deGeo = geo && geo.leer(t);
    if (deGeo) return deGeo;
    if (esJobXml(t)) return conNota(jobxml(t));
    var deCampo = campo && campo.leer(t);
    if (deCampo) return deCampo;
    var lineas = t.replace(/\r/g, '').split('\n').filter(function (l) { return l.trim(); });
    if (esRw5(lineas)) return conNota(rw5(lineas));
    if (esNikon(lineas)) return conNota(nikon(lineas));
    return null;
  }

  return { leer: leer };
});
