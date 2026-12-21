/*
 * COGO · Dibujo por códigos (líneas por código de campo)
 * Como en Civil 3D (linework code set): la descripción empieza con el código de la línea; los puntos con
 * el mismo código se unen en el orden en que se midieron. Códigos de control, separados por espacio:
 *   B = empezar una línea nueva   E = terminar la línea   C = cerrar la figura con su primer punto
 * Carlson y Trimble usan la misma idea con letras configurables: aquí también se pueden cambiar.
 * BAR1 y BAR2 son códigos distintos (líneas distintas). Mayúsculas y minúsculas valen igual.
 *
 * También arma las polilíneas 3D para el DXF (una capa por código).
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.codigos = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PREDETERMINADOS = { inicio: 'B', fin: 'E', cierre: 'C' };

  function mayus(s) { return String(s == null ? '' : s).trim().toUpperCase(); }

  /**
   * @param {{d: string}[]} puntos  en el orden en que se midieron
   * @param {{inicio?, fin?, cierre?, sinUnir?: string[]}} [opciones]
   * @returns {{lineas: {codigo, indices: number[], cerrada: boolean}[], codigos: {codigo, puntos}[]}}
   */
  function lineasPorCodigo(puntos, opciones) {
    opciones = opciones || {};
    var ini = mayus(opciones.inicio || PREDETERMINADOS.inicio);
    var fin = mayus(opciones.fin || PREDETERMINADOS.fin);
    var cie = mayus(opciones.cierre || PREDETERMINADOS.cierre);
    var sinUnir = Object.create(null);
    (opciones.sinUnir || []).forEach(function (c) { sinUnir[mayus(c)] = true; });

    var activas = Object.create(null), hechas = [], cuenta = Object.create(null), orden = [];
    function cerrar(codigo) {
      var l = activas[codigo];
      if (l && l.indices.length >= 2) hechas.push(l);
      delete activas[codigo];
    }

    (puntos || []).forEach(function (p, i) {
      var partes = mayus(p && p.d).split(/\s+/).filter(Boolean);
      if (!partes.length) return;
      var codigo = partes[0], control = partes.slice(1);
      if (!cuenta[codigo]) { cuenta[codigo] = 0; orden.push(codigo); }
      cuenta[codigo]++;
      if (sinUnir[codigo]) return;
      if (control.indexOf(ini) >= 0) cerrar(codigo);                 // B: lo anterior termina aquí
      if (!activas[codigo]) activas[codigo] = { codigo: codigo, indices: [], cerrada: false };
      activas[codigo].indices.push(i);
      if (control.indexOf(cie) >= 0) { activas[codigo].cerrada = activas[codigo].indices.length >= 3; cerrar(codigo); }
      else if (control.indexOf(fin) >= 0) cerrar(codigo);
    });
    Object.keys(activas).forEach(cerrar);
    hechas.sort(function (a, b) { return a.indices[0] - b.indices[0]; });
    return {
      lineas: hechas,
      codigos: orden.map(function (c) { return { codigo: c, puntos: cuenta[c] }; })
    };
  }

  /** Nombre de capa válido para DXF (letras, números, guion, guion bajo y $). */
  /**
   * Texto para DXF R12: todo en ASCII; acentos, ñ y demás como \U+XXXX y ° como %%d, que es como lo leen AutoCAD,
   * BricsCAD, QGIS y ezdxf sin importar la página de códigos. Lo que no cabe en \U+XXXX (emoji) sale como "?".
   */
  function textoDxf(s) {
    return String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/°/g, '%%d').replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '?')
      .replace(/[^\x20-\x7E]/g, function (c) { return '\\U+' + ('0000' + c.charCodeAt(0).toString(16).toUpperCase()).slice(-4); });
  }
  /** Número para DXF con todos sus decimales (nunca se recorta un dato) y nunca en notación 1e-7. */
  function numeroDxf(v) {
    if (!Number.isFinite(v) || Math.abs(v) >= 1e21) return '0';
    var s = String(v);
    if (!/e/i.test(s)) return s;
    // "1.5e-7" → "0.00000015": se mueve el punto en el texto (toFixed agregaría dígitos que no son del número)
    // (con |v| < 1e21 solo pasa con números muy chicos: exponente negativo)
    var m = /^(-?)(\d)(?:\.(\d+))?e-(\d+)$/i.exec(s);
    return m ? m[1] + '0.' + new Array(+m[4]).join('0') + m[2] + (m[3] || '') : '0';
  }
  function capa(codigo) { return String(codigo || 'LINEAS').replace(/[^A-Za-z0-9_\-$]/g, '_').slice(0, 31) || 'LINEAS'; }

  /**
   * Polilíneas 3D (POLYLINE/VERTEX/SEQEND, compatibles con DXF R12) como lista de códigos de grupo y valores.
   * @param lineas  resultado de lineasPorCodigo().lineas
   * @param puntos  los mismos puntos, con n, e y z (z vacía = 0)
   */
  function dxfPolilineas(lineas, puntos) {
    var g = [];
    lineas.forEach(function (l) {
      var c = capa(l.codigo);
      g.push('0', 'POLYLINE', '8', c, '66', '1', '10', '0', '20', '0', '30', '0', '70', String(8 + (l.cerrada ? 1 : 0)));
      l.indices.forEach(function (i) {
        var p = puntos[i], z = p.z == null || !Number.isFinite(p.z) ? 0 : p.z;
        g.push('0', 'VERTEX', '8', c, '10', numeroDxf(p.e), '20', numeroDxf(p.n), '30', numeroDxf(z), '70', '32');
      });
      g.push('0', 'SEQEND', '8', c);
    });
    return g;
  }

  return { PREDETERMINADOS: PREDETERMINADOS, lineasPorCodigo: lineasPorCodigo, dxfPolilineas: dxfPolilineas, capa: capa, textoDxf: textoDxf, numeroDxf: numeroDxf };
});
