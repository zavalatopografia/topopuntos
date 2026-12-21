/*
 * COGO · División de predios por superficie
 *   dividirParalela: separa una superficie dada con una línea paralela a un lado del predio.
 *   dividirPivote:   separa una superficie dada con una línea que sale de un vértice (punto obligado).
 * Son los dos métodos clásicos de los libros de topografía y de los programas de catastro.
 *
 * La línea se ajusta por bisección (200 iteraciones: la posición queda exacta a nanómetros).
 * Se calcula con coordenadas relativas al primer vértice para no perder decimales con UTM.
 * Convención: n = Norte (Y), e = Este (X). Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./inversa.js') : raiz.COGO.inversa);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.division = modulo; }
})(typeof self !== 'undefined' ? self : this, function (inversa) {
  'use strict';

  // menor y mayor de una lista (Math.min.apply truena con listas de más de ~120 000 datos)
  function menor(a) { var m = Infinity; for (var i = 0; i < a.length; i++) m = Math.min(m, a[i]); return m; }
  function mayor(a) { var m = -Infinity; for (var i = 0; i < a.length; i++) m = Math.max(m, a[i]); return m; }

  /* puntos internos: {x: Este relativo, y: Norte relativo, nombre, nuevo, lado} */
  function areaFirmada(p) {
    var s = 0;
    for (var i = 0; i < p.length; i++) { var a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.y - b.x * a.y; }
    return s / 2;
  }

  function preparar(vertices) {
    if (!Array.isArray(vertices) || vertices.length < 3) throw new Error('El predio necesita al menos 3 vértices.');
    var o = vertices[0];
    var p = vertices.map(function (v, i) {
      var nombre = v && v.nombre != null && String(v.nombre).trim() ? String(v.nombre).trim() : String(i + 1);
      if (!v || !Number.isFinite(v.n) || !Number.isFinite(v.e)) throw new Error('Faltan las coordenadas del vértice ' + nombre + '.');
      return { x: v.e - o.e, y: v.n - o.n, nombre: nombre };
    });
    var total = Math.abs(areaFirmada(p));
    if (total <= 0) throw new Error('Los vértices no encierran una superficie.');
    return { p: p, origen: o, total: total };
  }

  function validarArea(area, total) {
    if (!Number.isFinite(area) || area <= 0) throw new Error('La superficie a separar debe ser mayor que cero.');
    if (area >= total) throw new Error('La superficie a separar debe ser menor que la superficie total del predio (' + total.toFixed(3) + ').');
  }

  /** Recorta el polígono al semiplano a·x + b·y ≤ c. Los cruces quedan marcados como nuevos, con su lado. */
  function recortar(p, a, b, c) {
    var out = [];
    for (var i = 0; i < p.length; i++) {
      var P = p[i], Q = p[(i + 1) % p.length];
      var fp = a * P.x + b * P.y - c, fq = a * Q.x + b * Q.y - c;
      if (fp <= 0) out.push(P);
      if ((fp < 0 && fq > 0) || (fq < 0 && fp > 0)) {
        var t = fp / (fp - fq);
        out.push({ x: P.x + t * (Q.x - P.x), y: P.y + t * (Q.y - P.y), nuevo: true, lado: [P.nombre, Q.nombre] });
      }
    }
    return out;
  }

  function biseccion(f, lo, hi, objetivo) {
    for (var k = 0; k < 200; k++) {
      var m = (lo + hi) / 2;
      if (f(m) < objetivo) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }

  function salida(pts, o) {
    return {
      vertices: pts.map(function (v) {
        var r = { n: v.y + o.n, e: v.x + o.e };
        if (v.nuevo) { r.nuevo = true; r.lado = v.lado; } else r.nombre = v.nombre;
        return r;
      }),
      area: Math.abs(areaFirmada(pts))
    };
  }

  function linea(a, b) {
    var r = inversa.inversa(a, b);
    return { desde: { n: a.n, e: a.e }, hasta: { n: b.n, e: b.e }, longitud: r.distancia, azimut: r.azimut, rumbo: r.rumbo };
  }

  /**
   * @param {{vertices: {nombre, n, e}[], lado: number, area: number}} d
   *   lado: índice del vértice donde empieza el lado (del vértice lado al vértice lado+1)
   * @returns {{distancia, parte1, parte2, nuevos, corte, cortesExtra}}  parte1 = la que toca el lado y mide "area"
   */
  function dividirParalela(d) {
    var P = preparar(d.vertices), p = P.p, n = p.length;
    validarArea(d.area, P.total);
    if (!(d.lado >= 0 && d.lado < n && Math.floor(d.lado) === d.lado)) throw new Error('Elige un lado del predio.');
    var A = p[d.lado], B = p[(d.lado + 1) % n];
    var L = Math.hypot(B.x - A.x, B.y - A.y);
    if (L <= 0) throw new Error('Ese lado no tiene longitud.');
    var s = areaFirmada(p) > 0 ? 1 : -1;                    // antihorario: el interior queda a la izquierda
    var ux = (B.x - A.x) / L, uy = (B.y - A.y) / L, wx = -uy * s, wy = ux * s;  // normal hacia adentro
    var c0 = wx * A.x + wy * A.y;
    var lejos = mayor(p.map(function (v) { return wx * v.x + wy * v.y - c0; }));
    var area = function (dist) { return Math.abs(areaFirmada(recortar(p, wx, wy, c0 + dist))); };
    var dist = biseccion(area, 0, lejos, d.area);
    var p1 = recortar(p, wx, wy, c0 + dist), p2 = recortar(p, -wx, -wy, -(c0 + dist));
    var nuevos = p1.filter(function (v) { return v.nuevo; });
    var o = P.origen;
    var nuevosSal = nuevos.map(function (v) { return { n: v.y + o.n, e: v.x + o.e, lado: v.lado }; });
    return {
      distancia: dist,
      parte1: salida(p1, o), parte2: salida(p2, o),
      nuevos: nuevosSal,
      corte: nuevosSal.length >= 2 ? linea(nuevosSal[0], nuevosSal[nuevosSal.length - 1]) : null,
      cortesExtra: nuevos.length > 2   // la línea cruza el predio más de una vez (predio con entrantes)
    };
  }

  /**
   * @param {{vertices: {nombre, n, e}[], pivote: number, area: number}} d
   *   pivote: índice del vértice desde donde sale la línea. parte1 = pivote, los vértices siguientes y el punto nuevo.
   * @returns {{parte1, parte2, nuevos: [punto], corte}}
   */
  function dividirPivote(d) {
    var P = preparar(d.vertices), p = P.p, n = p.length;
    if (!(d.pivote >= 0 && d.pivote < n && Math.floor(d.pivote) === d.pivote)) throw new Error('Elige el vértice desde donde sale la línea.');
    validarArea(d.area, P.total);
    var piv = p[d.pivote], cadena = [];
    for (var j = 1; j < n; j++) cadena.push(p[(d.pivote + j) % n]);   // del vértice siguiente al anterior
    var largos = [], total = 0;
    for (j = 0; j < cadena.length - 1; j++) {
      var l = Math.hypot(cadena[j + 1].x - cadena[j].x, cadena[j + 1].y - cadena[j].y);
      largos.push(l); total += l;
    }
    function punto(t) {
      for (var k = 0; k < largos.length; k++) {
        if (t <= largos[k] || k === largos.length - 1) {
          var u = largos[k] > 0 ? Math.min(Math.max(t / largos[k], 0), 1) : 0, a = cadena[k], b = cadena[k + 1];
          return { q: { x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y), nuevo: true, lado: [a.nombre, b.nombre] }, k: k };
        }
        t -= largos[k];
      }
    }
    function sub(t) { var r = punto(t); return [piv].concat(cadena.slice(0, r.k + 1), [r.q]); }
    var area = function (t) { return Math.abs(areaFirmada(sub(t))); };
    // la superficie debe crecer al recorrer el contorno; si no, la línea saldría del predio
    var antes = 0;
    for (var t = 0, k = 0; k < largos.length; k++) {
      t += largos[k];
      var ahora = area(t);
      if (ahora + 1e-9 < antes) throw new Error('Desde ese vértice la línea saldría del predio. Elige otro vértice o divide con una línea paralela.');
      antes = ahora;
    }
    var tSol = biseccion(area, 0, total, d.area);
    var r = punto(tSol), q = r.q;
    var p1 = [piv].concat(cadena.slice(0, r.k + 1), [q]);
    var p2 = [piv, q].concat(cadena.slice(r.k + 1));
    var o = P.origen, nuevo = { n: q.y + o.n, e: q.x + o.e, lado: q.lado };
    return {
      parte1: salida(p1, o), parte2: salida(p2, o),
      nuevos: [nuevo],
      corte: linea({ n: piv.y + o.n, e: piv.x + o.e }, nuevo)
    };
  }

  return { dividirParalela: dividirParalela, dividirPivote: dividirPivote };
});
