/*
 * COGO · Superficie (TIN), curvas de nivel y volúmenes
 *   triangular: red de triángulos (TIN) de Delaunay con los puntos que tienen elevación, como la superficie de
 *     Civil 3D, con líneas de quiebre (bordos, cunetas, taludes) que los triángulos no cruzan. Opción de largo
 *     máximo de lado para quitar triángulos largos de las orillas.
 *   desdeTin: la superficie con sus triángulos ya hechos (LandXML, Civil 3D), sin volver a triangular.
 *   elevacionEn: elevación de la superficie en un punto (interpolada en su triángulo).
 *   curvasDeNivel: curvas a cada intervalo, unidas en polilíneas, con las maestras marcadas.
 *   volumenContraElevacion: corte y relleno contra una elevación (exacto en cada triángulo).
 *   volumenEntreSuperficies: corte y relleno entre la superficie base (terreno) y otra (proyecto), por
 *     cuadrícula: en el centro de cada celda se resta la elevación de las dos superficies.
 *   dxfSuperficie: curvas (polilíneas 2D con elevación), etiquetas de las maestras y el TIN (3DFACE), en DXF R12.
 *
 * Todo se calcula con coordenadas relativas al primer punto para no perder decimales con UTM.
 * n = Norte (Y), e = Este (X), z = elevación. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.superficie = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_CELDAS = 4000000;

  /* ---------- TIN de Delaunay (algoritmo de Bowyer-Watson con barrido en x, como el de P. Bourke) ---------- */

  /**
   * @param {{n, e, z, p?}[]} puntos  se usan solo los que tienen n, e y z
   * @param {{maxLado?: number, quiebres?: number[][]}} [op]
   *   quiebres: líneas de quiebre, cada una como lista de índices de "puntos" en orden (para cerrarla, repetir el primero)
   * @returns {{pts: {x, y, z, n, e, nombre, origen}[], tri: number[][], o: {n, e}, duplicados: string[],
   *            sinElevacion: number, quitados: number}}
   *   pts: x = Este y y = Norte relativos al primer punto; tri: índices a pts en sentido antihorario.
   */
  function triangular(puntos, op) {
    op = op || {};
    var usados = [], sinElevacion = 0;
    (puntos || []).forEach(function (p, i) {
      if (!p || !Number.isFinite(p.n) || !Number.isFinite(p.e)) return;
      if (!Number.isFinite(p.z)) { sinElevacion++; return; }
      usados.push({ p: p, i: i });
    });
    if (usados.length < 3) throw new Error('Para la superficie se necesitan al menos 3 puntos con elevación.');
    var o = { n: usados[0].p.n, e: usados[0].p.e };
    var pts = usados.map(function (u) {
      return { x: u.p.e - o.e, y: u.p.n - o.n, z: u.p.z, n: u.p.n, e: u.p.e, nombre: u.p.p != null ? String(u.p.p) : String(u.i + 1), origen: u.i };
    });
    // duplicados en planta (a menos de 1 mm): se queda el primero
    var orden = pts.map(function (_, i) { return i; }).sort(function (a, b) { return pts[a].x - pts[b].x || pts[a].y - pts[b].y; });
    var quitar = Object.create(null), duplicados = [];
    for (var a = 0; a < orden.length; a++) {
      var ia = orden[a];
      if (quitar[ia]) continue;
      for (var b = a + 1; b < orden.length && pts[orden[b]].x - pts[ia].x < 0.001; b++) {
        var ib = orden[b];
        if (quitar[ib] || Math.abs(pts[ib].y - pts[ia].y) >= 0.001) continue;
        var q = Math.max(ia, ib);            // se quita el que viene después en la libreta
        quitar[q] = true; duplicados.push(pts[q].nombre);
        if (q === ia) break;
      }
    }
    if (duplicados.length) pts = pts.filter(function (_, i) { return !quitar[i]; });
    if (pts.length < 3) throw new Error('Para la superficie se necesitan al menos 3 puntos con elevación en lugares distintos.');

    var tri = delaunay(pts);
    if (!tri.length) throw new Error('Los puntos están todos en línea: no forman una superficie.');
    // líneas de quiebre: listas de índices de "puntos" (los que no entraron a la superficie se omiten)
    var quiebres = { segmentos: 0, cruces: [], aristas: [], omitidos: 0 };
    if (op.quiebres && op.quiebres.length) {
      var mapa = Object.create(null), segs = [];
      pts.forEach(function (p, i) { mapa[p.origen] = i; });
      op.quiebres.forEach(function (l) {
        for (var k = 0; k + 1 < l.length; k++) {
          var ia = mapa[l[k]], ib = mapa[l[k + 1]];
          if (ia == null || ib == null) { quiebres.omitidos++; continue; }
          if (ia !== ib) segs.push([ia, ib]);
        }
      });
      var ext = 0;
      pts.forEach(function (p) { ext = Math.max(ext, Math.abs(p.x), Math.abs(p.y)); });
      var r = restringir(pts, tri, segs, Math.max(2 * ext, 1e-9));
      quiebres.segmentos = r.segmentos; quiebres.cruces = r.cruces; quiebres.aristas = r.aristas;
    }
    var quitados = 0;
    if (Number.isFinite(op.maxLado) && op.maxLado > 0) {
      var m2 = op.maxLado * op.maxLado;
      tri = tri.filter(function (t) {
        var ok = d2(pts[t[0]], pts[t[1]]) <= m2 && d2(pts[t[1]], pts[t[2]]) <= m2 && d2(pts[t[2]], pts[t[0]]) <= m2;
        if (!ok) quitados++;
        return ok;
      });
      if (!tri.length) throw new Error('Con ese largo máximo de lado no queda ningún triángulo. Usa un valor más grande.');
    }
    return { pts: pts, tri: tri, o: o, duplicados: duplicados, sinElevacion: sinElevacion, quitados: quitados, quiebres: quiebres };
  }
  /**
   * Superficie con sus triángulos ya hechos (la de un LandXML o de Civil 3D): no se vuelve a triangular.
   * @param {{id, n, e, z}[]} puntos  id: número o texto con el que los nombran las caras
   * @param {Array[]} caras  cada una con los 3 id de sus vértices
   * @returns lo mismo que triangular(), más omitidas: caras que no se pudieron usar (punto que no existe o sin área)
   */
  function desdeTin(puntos, caras) {
    var porId = Object.create(null);
    (puntos || []).forEach(function (p) {
      if (p && Number.isFinite(p.n) && Number.isFinite(p.e) && Number.isFinite(p.z)) porId[String(p.id)] = p;
    });
    var pts = [], indice = Object.create(null), tri = [], omitidas = 0, o = null;
    function idx(id) {
      var k = String(id);
      if (indice[k] != null) return indice[k];
      var p = porId[k];
      if (!p) return -1;
      if (!o) o = { n: p.n, e: p.e };
      indice[k] = pts.length;
      pts.push({ x: p.e - o.e, y: p.n - o.n, z: p.z, n: p.n, e: p.e, nombre: String(p.nombre != null ? p.nombre : p.id), origen: pts.length });
      return indice[k];
    }
    (caras || []).forEach(function (c) {
      if (!c || c.length !== 3) { omitidas++; return; }
      var a = idx(c[0]), b = idx(c[1]), d = idx(c[2]);
      if (a < 0 || b < 0 || d < 0 || a === b || b === d || a === d) { omitidas++; return; }
      var cr = cruz(pts, a, b, d);
      if (Math.abs(cr) < 1e-12) { omitidas++; return; }
      tri.push(cr > 0 ? [a, b, d] : [a, d, b]);   // siempre en sentido antihorario
    });
    if (!tri.length) throw new Error('La superficie no tiene triángulos que se puedan usar.');
    return { pts: pts, tri: tri, o: o, duplicados: [], sinElevacion: 0, quitados: 0, omitidas: omitidas,
      quiebres: { segmentos: 0, cruces: [], aristas: [], omitidos: 0 } };
  }

  function d2(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; }

  function delaunay(pts) {
    var n = pts.length;
    var idx = pts.map(function (_, i) { return i; }).sort(function (a, b) { return pts[a].x - pts[b].x; });
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach(function (p) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
    var dmax = Math.max(maxX - minX, maxY - minY, 1e-9), mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
    // triángulo envolvente (sus vértices van al final de la lista: n, n+1, n+2)
    var V = pts.map(function (p) { return { x: p.x, y: p.y }; });
    V.push({ x: mx - 100 * dmax, y: my - 50 * dmax }, { x: mx, y: my + 100 * dmax }, { x: mx + 100 * dmax, y: my - 50 * dmax });
    var tolerancia = 1e-12 * dmax * dmax; // un punto sobre el círculo no cuenta como dentro

    function circulo(a, b, c) {
      var A = V[a], B = V[b], C = V[c];
      var bx = B.x - A.x, by = B.y - A.y, cx = C.x - A.x, cy = C.y - A.y;
      var d = 2 * (bx * cy - by * cx);
      if (Math.abs(d) < 1e-300) return null;
      var b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
      var ux = (cy * b2 - by * c2) / d, uy = (bx * c2 - cx * b2) / d;
      // antihorario
      if (d < 0) { var t = b; b = c; c = t; }
      return { a: a, b: b, c: c, x: A.x + ux, y: A.y + uy, r2: ux * ux + uy * uy };
    }
    var abiertos = [circulo(n, n + 1, n + 2)], cerrados = [];
    for (var k = 0; k < n; k++) {
      var i = idx[k], P = V[i], aristas = [];
      for (var j = abiertos.length - 1; j >= 0; j--) {
        var t = abiertos[j], dx = P.x - t.x;
        if (dx > 0 && dx * dx > t.r2 + tolerancia) { cerrados.push(t); abiertos.splice(j, 1); continue; }
        var dy = P.y - t.y;
        if (dx * dx + dy * dy < t.r2 - tolerancia) {
          aristas.push(t.a, t.b, t.b, t.c, t.c, t.a);
          abiertos.splice(j, 1);
        }
      }
      // las aristas que se repiten son interiores al hueco: se quitan
      var cuenta = Object.create(null);
      for (var q = 0; q < aristas.length; q += 2) {
        var clave = aristas[q] < aristas[q + 1] ? aristas[q] + ',' + aristas[q + 1] : aristas[q + 1] + ',' + aristas[q];
        cuenta[clave] = (cuenta[clave] || 0) + 1;
      }
      for (q = 0; q < aristas.length; q += 2) {
        var c2 = aristas[q] < aristas[q + 1] ? aristas[q] + ',' + aristas[q + 1] : aristas[q + 1] + ',' + aristas[q];
        if (cuenta[c2] !== 1) continue;
        var nuevo = circulo(aristas[q], aristas[q + 1], i);
        if (nuevo) abiertos.push(nuevo);
      }
    }
    var todos = cerrados.concat(abiertos), salida = [];
    todos.forEach(function (t) {
      if (t.a >= n || t.b >= n || t.c >= n) return;
      // sin triángulos de área cero (puntos en línea)
      var A = V[t.a], B = V[t.b], C = V[t.c];
      var area2 = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
      if (area2 > 1e-12 * dmax * dmax) salida.push([t.a, t.b, t.c]);
    });
    // Con un triángulo envolvente finito pueden faltar triángulos en la orilla (los "ganan" los que usan sus
    // vértices). Se rellenan los huecos hasta la envolvente convexa y luego se voltean aristas (Lawson)
    // hasta que todo cumple Delaunay: así no depende del tamaño del triángulo envolvente.
    rellenarOrilla(V, salida, dmax);
    voltear(V, salida, dmax);
    return salida;
  }

  function cruz(V, a, b, c) { return (V[b].x - V[a].x) * (V[c].y - V[a].y) - (V[b].y - V[a].y) * (V[c].x - V[a].x); }

  function rellenarOrilla(V, tri, dmax) {
    var eps = 1e-12 * dmax * dmax;
    var dirigidas = Object.create(null);
    tri.forEach(function (t) { for (var q = 0; q < 3; q++) dirigidas[t[q] + ',' + t[(q + 1) % 3]] = true; });
    // orilla: aristas sin gemela en sentido contrario (recorren el borde en sentido antihorario)
    var sig = Object.create(null), ant = Object.create(null);
    tri.forEach(function (t) {
      for (var q = 0; q < 3; q++) {
        var a = t[q], b = t[(q + 1) % 3];
        if (!dirigidas[b + ',' + a]) { sig[a] = b; ant[b] = a; }
      }
    });
    var borde = Object.keys(sig).map(Number), cambio = true, vueltas = 0;
    while (cambio && vueltas++ < 100000) {
      cambio = false;
      for (var k = 0; k < borde.length; k++) {
        var b = borde[k];
        if (sig[b] == null || ant[b] == null) continue;
        var a = ant[b], c = sig[b];
        if (a === c || cruz(V, a, b, c) >= -eps) continue;   // no es una entrada hacia adentro
        // la oreja (a, c, b) no debe tener otro punto de la orilla dentro
        var libre = true;
        for (var m = 0; m < borde.length && libre; m++) {
          var p = borde[m];
          if (p === a || p === b || p === c || sig[p] == null) continue;
          if (cruz(V, a, c, p) > eps && cruz(V, c, b, p) > eps && cruz(V, b, a, p) > eps) libre = false;
        }
        if (!libre) continue;
        tri.push([a, c, b]);
        sig[a] = c; ant[c] = a; delete sig[b]; delete ant[b];
        cambio = true;
      }
    }
  }

  function voltear(V, tri, dmax) {
    var m = malla(V, tri);
    m.lawson(Object.keys(m.porArista), {}, 1e-10 * dmax * dmax * dmax * dmax);
  }

  /** Triángulos con sus aristas, para voltear aristas (Lawson) e insertar líneas de quiebre. */
  function malla(V, tri) {
    var porArista = Object.create(null);
    function clave(a, b) { return a < b ? a + ',' + b : b + ',' + a; }
    function poner(i) { var t = tri[i]; for (var q = 0; q < 3; q++) { var k = clave(t[q], t[(q + 1) % 3]); (porArista[k] = porArista[k] || []).push(i); } }
    function quitar(i) { var t = tri[i]; for (var q = 0; q < 3; q++) { var l = porArista[clave(t[q], t[(q + 1) % 3])]; l.splice(l.indexOf(i), 1); } }
    tri.forEach(function (_, i) { poner(i); });
    // los dos triángulos de la arista k: (a, b, c) y (b, a, d), con c a la izquierda de a→b y d a la derecha
    function datos(k) {
      var l = porArista[k];
      if (!l || l.length !== 2) return null;
      var i = l[0], j = l[1], ab = k.split(',').map(Number), ti = tri[i], tj = tri[j], qi = 0;
      while (!((ti[qi] === ab[0] && ti[(qi + 1) % 3] === ab[1]) || (ti[qi] === ab[1] && ti[(qi + 1) % 3] === ab[0]))) qi++;
      var a = ti[qi], b = ti[(qi + 1) % 3], c = ti[(qi + 2) % 3];
      var d = tj[0] !== a && tj[0] !== b ? tj[0] : tj[1] !== a && tj[1] !== b ? tj[1] : tj[2];
      return { i: i, j: j, a: a, b: b, c: c, d: d };
    }
    // el cuadrilátero a, d, b, c es convexo: se puede cambiar la diagonal a–b por c–d
    function convexo(x) { return cruz(V, x.a, x.d, x.c) > 0 && cruz(V, x.d, x.b, x.c) > 0; }
    function cambiar(x) {
      quitar(x.i); quitar(x.j);
      tri[x.i] = [x.a, x.d, x.c]; tri[x.j] = [x.d, x.b, x.c];
      poner(x.i); poner(x.j);
    }
    function lawson(pila, fijas, eps) {
      var vueltas = 0;
      while (pila.length && vueltas++ < 50 * tri.length + 1000) {
        var k = pila.pop();
        if (fijas[k]) continue;
        var x = datos(k);
        if (!x || !(enCirculo(V, x.a, x.b, x.c, x.d) > eps) || !convexo(x)) continue;
        cambiar(x);
        pila.push(clave(x.a, x.d), clave(x.d, x.b), clave(x.b, x.c), clave(x.c, x.a));
      }
    }
    return { porArista: porArista, clave: clave, datos: datos, convexo: convexo, cambiar: cambiar, lawson: lawson };
  }

  /**
   * Líneas de quiebre (Delaunay restringido, método de Sloan): cada tramo a–b se vuelve arista volteando las
   * aristas que lo cruzan; luego se restablece Delaunay sin tocar los tramos de quiebre.
   * Un punto que cae sobre el tramo lo parte en dos. Un tramo que cruza otro ya puesto, sin punto en común,
   * se omite y se reporta.
   */
  function restringir(V, tri, segmentos, dmax) {
    var m = malla(V, tri), fijas = Object.create(null), epsC = 1e-10 * dmax * dmax * dmax * dmax, eps = 1e-12 * dmax * dmax;
    var res = { segmentos: 0, cruces: [], aristas: [] };
    function cruzaPropio(a, b, u, v) {
      var o1 = cruz(V, a, b, u), o2 = cruz(V, a, b, v), o3 = cruz(V, u, v, a), o4 = cruz(V, u, v, b);
      return ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) && ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps));
    }
    function poner(a, b) { var k = m.clave(a, b); if (!fijas[k]) { fijas[k] = true; res.segmentos++; res.aristas.push([a, b]); } }
    var pend = segmentos.slice().reverse();
    while (pend.length) {
      var s = pend.pop(), a = s[0], b = s[1];
      if (a === b) continue;
      // ¿hay un punto encima del tramo? se parte ahí (el más cercano a "a")
      var L2 = d2(V[a], V[b]), medio = -1, tm = 2;
      for (var p = 0; p < V.length; p++) {
        if (p === a || p === b || Math.abs(cruz(V, a, b, p)) > 1e-9 * L2) continue;
        var t = ((V[p].x - V[a].x) * (V[b].x - V[a].x) + (V[p].y - V[a].y) * (V[b].y - V[a].y)) / L2;
        if (t > 1e-9 && t < 1 - 1e-9 && t < tm) { tm = t; medio = p; }
      }
      if (medio >= 0) { pend.push([medio, b], [a, medio]); continue; }
      var k = m.clave(a, b);
      if (m.porArista[k] && m.porArista[k].length) { poner(a, b); continue; }
      // aristas que cruza el tramo
      var cruzan = [], choca = false;
      Object.keys(m.porArista).forEach(function (key) {
        if (choca || !m.porArista[key].length) return;
        var uv = key.split(',').map(Number);
        if (uv[0] === a || uv[0] === b || uv[1] === a || uv[1] === b || !cruzaPropio(a, b, uv[0], uv[1])) return;
        if (fijas[key]) choca = true; else cruzan.push(key);
      });
      if (choca) { res.cruces.push(V[a].nombre + '–' + V[b].nombre); continue; }
      var nuevas = [], vueltas = 0;
      while (cruzan.length && vueltas++ < 200000) {
        var key = cruzan.shift(), x = m.datos(key);
        if (!x) continue;
        if (!m.convexo(x)) { cruzan.push(key); continue; }
        m.cambiar(x);
        var nk = m.clave(x.c, x.d);
        if (cruzaPropio(a, b, x.c, x.d)) cruzan.push(nk); else nuevas.push(nk);
      }
      if (cruzan.length) { res.cruces.push(V[a].nombre + '–' + V[b].nombre); continue; }
      poner(a, b);
      m.lawson(nuevas.filter(function (q) { return q !== k; }), fijas, epsC);
    }
    return res;
  }
  // > 0 si d queda dentro del círculo de (a, b, c), con (a, b, c) en sentido antihorario
  function enCirculo(V, a, b, c, d) {
    var ax = V[a].x - V[d].x, ay = V[a].y - V[d].y, bx = V[b].x - V[d].x, by = V[b].y - V[d].y, cx = V[c].x - V[d].x, cy = V[c].y - V[d].y;
    return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
  }

  /* ---------- áreas y elevación en un punto ---------- */

  /** Área en planta y área inclinada (3D) de la superficie, en m². */
  function areas(sup) {
    var a2 = 0, a3 = 0;
    sup.tri.forEach(function (t) {
      var A = sup.pts[t[0]], B = sup.pts[t[1]], C = sup.pts[t[2]];
      var ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z;
      var cz = ux * vy - uy * vx, cx = uy * vz - uz * vy, cy = uz * vx - ux * vz;
      a2 += Math.abs(cz) / 2;
      a3 += Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
    });
    return { planta: a2, inclinada: a3 };
  }

  /** Índice de triángulos por cuadrícula para buscar rápido en qué triángulo cae un punto. */
  function indice(sup) {
    if (sup._indice) return sup._indice;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    sup.pts.forEach(function (p) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
    var lado = Math.max(Math.sqrt(sup.tri.length), 1);
    var cw = Math.max((maxX - minX) / lado, 1e-9), ch = Math.max((maxY - minY) / lado, 1e-9);
    var celdas = Object.create(null);
    sup.tri.forEach(function (t, k) {
      var A = sup.pts[t[0]], B = sup.pts[t[1]], C = sup.pts[t[2]];
      var x0 = Math.floor((Math.min(A.x, B.x, C.x) - minX) / cw), x1 = Math.floor((Math.max(A.x, B.x, C.x) - minX) / cw);
      var y0 = Math.floor((Math.min(A.y, B.y, C.y) - minY) / ch), y1 = Math.floor((Math.max(A.y, B.y, C.y) - minY) / ch);
      for (var i = x0; i <= x1; i++) for (var j = y0; j <= y1; j++) (celdas[i + ',' + j] = celdas[i + ',' + j] || []).push(k);
    });
    sup._indice = { minX: minX, minY: minY, cw: cw, ch: ch, celdas: celdas };
    return sup._indice;
  }
  // elevación en coordenadas relativas a sup.o (null si cae fuera)
  function zRel(sup, x, y) {
    var ix = indice(sup), lista = ix.celdas[Math.floor((x - ix.minX) / ix.cw) + ',' + Math.floor((y - ix.minY) / ix.ch)];
    if (!lista) return null;
    for (var k = 0; k < lista.length; k++) {
      var t = sup.tri[lista[k]], A = sup.pts[t[0]], B = sup.pts[t[1]], C = sup.pts[t[2]];
      var d = (B.y - C.y) * (A.x - C.x) + (C.x - B.x) * (A.y - C.y);
      var l1 = ((B.y - C.y) * (x - C.x) + (C.x - B.x) * (y - C.y)) / d;
      var l2 = ((C.y - A.y) * (x - C.x) + (A.x - C.x) * (y - C.y)) / d;
      var l3 = 1 - l1 - l2, tol = -1e-12;
      if (l1 >= tol && l2 >= tol && l3 >= tol) return l1 * A.z + l2 * B.z + l3 * C.z;
    }
    return null;
  }
  /** Elevación de la superficie en (n, e); null si el punto queda fuera de la superficie. */
  function elevacionEn(sup, n, e) { return zRel(sup, e - sup.o.e, n - sup.o.n); }

  /* ---------- curvas de nivel ---------- */

  /**
   * @param sup  resultado de triangular()
   * @param {{intervalo: number, maestraCada?: number}} op  maestraCada: cada cuántas curvas va una maestra (5)
   * @returns {{elevacion, maestra, cerrada, puntos: {n, e}[]}[]}
   */
  function curvasDeNivel(sup, op) {
    op = op || {};
    var h = op.intervalo, cada = Number.isFinite(op.maestraCada) && op.maestraCada >= 1 ? Math.round(op.maestraCada) : 5;
    if (!(Number.isFinite(h) && h > 0)) throw new Error('Escribe el intervalo entre curvas (por ejemplo 1 m).');
    var zmin = Infinity, zmax = -Infinity;
    sup.pts.forEach(function (p) { zmin = Math.min(zmin, p.z); zmax = Math.max(zmax, p.z); });
    var k0 = Math.ceil(zmin / h - 1e-9), k1 = Math.floor(zmax / h + 1e-9);
    if (k1 - k0 > 5000) throw new Error('Saldrían más de 5000 curvas: usa un intervalo más grande.');
    var curvas = [];
    for (var k = k0; k <= k1; k++) {
      var L = Math.round(k * h * 1e9) / 1e9;
      unir(segmentos(sup, L)).forEach(function (c) {
        curvas.push({ elevacion: L, maestra: k % cada === 0, cerrada: c.cerrada,
          puntos: c.puntos.map(function (q) { return { n: sup.o.n + q.y, e: sup.o.e + q.x }; }) });
      });
    }
    return curvas;
  }
  // segmentos de la curva L en cada triángulo; un vértice justo en L cuenta como "arriba"
  function segmentos(sup, L) {
    var segs = [];
    sup.tri.forEach(function (t) {
      var cruces = [];
      for (var q = 0; q < 3; q++) {
        var ia = t[q], ib = t[(q + 1) % 3], A = sup.pts[ia], B = sup.pts[ib];
        var arribaA = A.z >= L, arribaB = B.z >= L;
        if (arribaA === arribaB) continue;
        var s = (L - A.z) / (B.z - A.z);
        cruces.push({ clave: ia < ib ? ia + ',' + ib : ib + ',' + ia, x: A.x + s * (B.x - A.x), y: A.y + s * (B.y - A.y) });
      }
      if (cruces.length === 2) segs.push(cruces);
    });
    return segs;
  }
  // une los segmentos que comparten arista en polilíneas (abiertas o cerradas)
  function unir(segs) {
    var porArista = Object.create(null);
    segs.forEach(function (s, i) { s.forEach(function (c) { (porArista[c.clave] = porArista[c.clave] || []).push(i); }); });
    var usado = new Array(segs.length), salida = [];
    function siguiente(clave, actual) {
      var l = porArista[clave] || [];
      for (var i = 0; i < l.length; i++) if (l[i] !== actual && !usado[l[i]]) return l[i];
      return -1;
    }
    for (var i = 0; i < segs.length; i++) {
      if (usado[i]) continue;
      usado[i] = true;
      var linea = [segs[i][0], segs[i][1]];
      // hacia adelante
      var cola = segs[i][1], act = i, sig;
      while ((sig = siguiente(cola.clave, act)) >= 0) {
        usado[sig] = true;
        var s = segs[sig], otro = s[0].clave === cola.clave ? s[1] : s[0];
        linea.push(otro); cola = otro; act = sig;
      }
      var cerrada = linea.length > 3 && linea[linea.length - 1].clave === linea[0].clave;
      if (cerrada) linea.pop();
      else {
        // hacia atrás
        var cabeza = segs[i][0]; act = i;
        while ((sig = siguiente(cabeza.clave, act)) >= 0) {
          usado[sig] = true;
          var s2 = segs[sig], otro2 = s2[0].clave === cabeza.clave ? s2[1] : s2[0];
          linea.unshift(otro2); cabeza = otro2; act = sig;
        }
      }
      salida.push({ cerrada: cerrada, puntos: linea });
    }
    return salida;
  }

  /* ---------- volúmenes ---------- */

  // volumen por arriba (positivo) y por abajo de 0 de un prisma triangular con alturas h1, h2, h3 y área en planta A
  function prisma(A, h) {
    var arriba = h.filter(function (v) { return v > 0; }).length;
    var total = A * (h[0] + h[1] + h[2]) / 3;
    if (arriba === 3) return { corte: total, relleno: 0 };
    if (arriba === 0) return { corte: 0, relleno: -total };
    // el vértice solo (uno arriba o uno abajo) forma una pirámide: A·h³ / (3·(h−h2)(h−h3))
    var solo, otros;
    if (arriba === 1) { solo = h.filter(function (v) { return v > 0; })[0]; otros = h.filter(function (v) { return !(v > 0); }); }
    else { solo = h.filter(function (v) { return !(v > 0); })[0]; otros = h.filter(function (v) { return v > 0; }); }
    var punta = A * solo * solo * solo / (3 * (solo - otros[0]) * (solo - otros[1]));
    if (arriba === 1) return { corte: punta, relleno: punta - total };
    return { corte: total - punta, relleno: -punta };
  }

  /**
   * Corte (terreno por arriba de la elevación) y relleno (por abajo), exacto en cada triángulo.
   * @returns {{corte, relleno, neto, area}}  neto = corte − relleno
   */
  function volumenContraElevacion(sup, elevacion) {
    if (!Number.isFinite(elevacion)) throw new Error('Escribe la elevación de referencia.');
    var corte = 0, relleno = 0, area = 0;
    sup.tri.forEach(function (t) {
      var A = sup.pts[t[0]], B = sup.pts[t[1]], C = sup.pts[t[2]];
      var a = Math.abs((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)) / 2;
      var v = prisma(a, [A.z - elevacion, B.z - elevacion, C.z - elevacion]);
      corte += v.corte; relleno += v.relleno; area += a;
    });
    return { corte: corte, relleno: relleno, neto: corte - relleno, area: area };
  }

  /**
   * Entre la superficie base (terreno natural) y la de comparación (proyecto), por cuadrícula de "paso" metros.
   * Como en Civil 3D: corte donde el proyecto queda abajo del terreno, relleno donde queda arriba.
   * Solo cuenta donde las dos superficies existen.
   * @returns {{corte, relleno, neto, area, celdas}}  neto = relleno − corte
   */
  function volumenEntreSuperficies(base, comparacion, paso) {
    if (!(Number.isFinite(paso) && paso > 0)) throw new Error('Escribe el tamaño de la cuadrícula (por ejemplo 0.5 m).');
    var ix = indice(base), maxX = -Infinity, maxY = -Infinity;
    base.pts.forEach(function (p) { maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); });
    // la cuadrícula se alinea a múltiplos del paso en coordenadas absolutas
    var x0 = Math.floor((base.o.e + ix.minX) / paso) * paso - base.o.e, y0 = Math.floor((base.o.n + ix.minY) / paso) * paso - base.o.n;
    var nx = Math.ceil((maxX - x0) / paso), ny = Math.ceil((maxY - y0) / paso);
    if (nx * ny > MAX_CELDAS) throw new Error('Con esa cuadrícula salen demasiadas celdas (' + Math.round(nx * ny / 1e6) + ' millones): usa un paso más grande.');
    var dx = base.o.e - comparacion.o.e, dy = base.o.n - comparacion.o.n;
    var corte = 0, relleno = 0, celdas = 0, a = paso * paso;
    for (var i = 0; i < nx; i++) {
      var x = x0 + (i + 0.5) * paso;
      for (var j = 0; j < ny; j++) {
        var y = y0 + (j + 0.5) * paso;
        var z1 = zRel(base, x, y);
        if (z1 == null) continue;
        var z2 = zRel(comparacion, x + dx, y + dy);
        if (z2 == null) continue;
        celdas++;
        if (z2 > z1) relleno += (z2 - z1) * a; else corte += (z1 - z2) * a;
      }
    }
    return { corte: corte, relleno: relleno, neto: relleno - corte, area: celdas * a, celdas: celdas };
  }

  /* ---------- DXF ---------- */

  /**
   * Entidades DXF R12 (lista de códigos de grupo y valores, como codigos.dxfPolilineas).
   * Curvas: polilíneas 2D con su elevación, en CURVAS-MAESTRAS y CURVAS-SECUNDARIAS; etiquetas de las
   * maestras en CURVAS-ETIQUETAS; TIN como 3DFACE en la capa TIN (si conTin).
   */
  function dxfSuperficie(sup, curvas, op) {
    op = op || {};
    var g = [], alto = op.alturaTexto || 1;
    (curvas || []).forEach(function (c) {
      var capa = c.maestra ? 'CURVAS-MAESTRAS' : 'CURVAS-SECUNDARIAS', z = c.elevacion.toFixed(4);
      g.push('0', 'POLYLINE', '8', capa, '66', '1', '10', '0', '20', '0', '30', z, '70', c.cerrada ? '1' : '0');
      c.puntos.forEach(function (p) { g.push('0', 'VERTEX', '8', capa, '10', p.e.toFixed(4), '20', p.n.toFixed(4), '30', z); });
      g.push('0', 'SEQEND', '8', capa);
      if (c.maestra && c.puntos.length >= 2) {
        // etiqueta a la mitad de la curva, girada como el tramo
        var m = Math.floor((c.puntos.length - 1) / 2), A = c.puntos[m], B = c.puntos[m + 1];
        var ang = Math.atan2(B.n - A.n, B.e - A.e) * 180 / Math.PI;
        if (ang > 90) ang -= 180; if (ang < -90) ang += 180; // que se lea de izquierda a derecha
        g.push('0', 'TEXT', '8', 'CURVAS-ETIQUETAS', '10', ((A.e + B.e) / 2).toFixed(4), '20', ((A.n + B.n) / 2).toFixed(4), '30', z,
          '40', String(alto), '1', formatoElevacion(c.elevacion), '50', ang.toFixed(4), '72', '1', '11', ((A.e + B.e) / 2).toFixed(4), '21', ((A.n + B.n) / 2).toFixed(4), '31', z);
      }
    });
    if (op.conTin) {
      sup.tri.forEach(function (t) {
        var A = sup.pts[t[0]], B = sup.pts[t[1]], C = sup.pts[t[2]];
        g.push('0', '3DFACE', '8', 'TIN',
          '10', A.e.toFixed(4), '20', A.n.toFixed(4), '30', A.z.toFixed(4),
          '11', B.e.toFixed(4), '21', B.n.toFixed(4), '31', B.z.toFixed(4),
          '12', C.e.toFixed(4), '22', C.n.toFixed(4), '32', C.z.toFixed(4),
          '13', C.e.toFixed(4), '23', C.n.toFixed(4), '33', C.z.toFixed(4));
      });
    }
    return g;
  }
  function formatoElevacion(z) { var t = z.toFixed(3).replace(/0+$/, '').replace(/\.$/, ''); return t === '-0' ? '0' : t; }

  return {
    triangular: triangular, desdeTin: desdeTin, areas: areas, elevacionEn: elevacionEn, curvasDeNivel: curvasDeNivel,
    volumenContraElevacion: volumenContraElevacion, volumenEntreSuperficies: volumenEntreSuperficies,
    dxfSuperficie: dxfSuperficie, formatoElevacion: formatoElevacion
  };
});
