/*
 * COGO · Puntos sobre línea (o polilínea)
 *   puntoEnLinea: coordenadas de un punto dado su cadenamiento y su desplazamiento.
 *   cadenamientoDesplazamiento: el cadenamiento y el desplazamiento de un punto (y el pie de la perpendicular).
 *   dividirLinea: puntos en partes iguales o a cada cierta distancia (en cadenamientos redondos).
 *
 * Como Civil 3D (estación/desplazamiento): el cadenamiento crece del primer punto al último y el
 * desplazamiento es positivo a la DERECHA del sentido de avance y negativo a la izquierda.
 * La línea puede tener varios tramos (polilínea). Cadenamientos en metros; cadInicial = cadenamiento del
 * primer punto (0 por omisión). Para escribirlos como "1+234.56" ver curvas.formatearCadenamiento.
 * Se calcula con coordenadas relativas al primer punto para no perder decimales con UTM.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.linea = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_PUNTOS = 10000;

  /** Tramos de la línea: inicio relativo, dirección unitaria, largo y cadenamiento acumulado. */
  function preparar(vertices) {
    if (!Array.isArray(vertices) || vertices.length < 2) throw new Error('La línea necesita al menos 2 puntos.');
    vertices.forEach(function (v, i) {
      if (!v || !Number.isFinite(v.n) || !Number.isFinite(v.e)) throw new Error('Faltan el Norte y el Este del punto ' + nombre(v, i) + ' de la línea.');
    });
    var o = vertices[0], tramos = [], acum = 0;
    for (var i = 0; i < vertices.length - 1; i++) {
      var a = vertices[i], b = vertices[i + 1];
      var an = a.n - o.n, ae = a.e - o.e, dn = b.n - a.n, de = b.e - a.e, L = Math.hypot(dn, de);
      if (L < 1e-6) throw new Error('Los puntos ' + nombre(a, i) + ' y ' + nombre(b, i + 1) + ' están en el mismo lugar: quita uno de la línea.');
      tramos.push({ an: an, ae: ae, un: dn / L, ue: de / L, largo: L, inicio: acum });
      acum += L;
    }
    return { o: o, tramos: tramos, largo: acum };
  }
  function nombre(v, i) { return v && v.nombre != null && String(v.nombre) !== '' ? String(v.nombre) : String(i + 1); }
  function azimut(t) { var a = Math.atan2(t.ue, t.un) * 180 / Math.PI; return a < 0 ? a + 360 : a; }
  // punto a "s" metros del inicio del tramo t, desplazado "d" a la derecha (derecha = (−ue, un))
  function enTramo(L, t, s, d) {
    return { n: L.o.n + t.an + t.un * s - t.ue * d, e: L.o.e + t.ae + t.ue * s + t.un * d };
  }

  /**
   * @param {{n, e}[]} vertices  la línea, en el sentido del cadenamiento
   * @param {number} cadenamiento  en metros  @param {number} [desplazamiento]  + derecha, − izquierda
   * @param {number} [cadInicial]  cadenamiento del primer punto
   * @returns {{n, e, azimut, tramo, fuera}}  fuera: true si cae antes del inicio o después del final
   *   (se usa la prolongación del primer o del último tramo). En un vértice se usa el tramo que sigue.
   */
  function puntoEnLinea(vertices, cadenamiento, desplazamiento, cadInicial) {
    var L = preparar(vertices);
    if (!Number.isFinite(cadenamiento)) throw new Error('Falta el cadenamiento del punto.');
    var d = Number.isFinite(desplazamiento) ? desplazamiento : 0;
    var s = cadenamiento - (Number.isFinite(cadInicial) ? cadInicial : 0);
    var k = 0;
    while (k < L.tramos.length - 1 && s >= L.tramos[k + 1].inicio) k++;
    var t = L.tramos[k], p = enTramo(L, t, s - t.inicio, d);
    p.azimut = azimut(t); p.tramo = k;
    p.fuera = s < -1e-9 || s > L.largo + 1e-9;
    return p;
  }

  /**
   * @param {{n, e}[]} vertices  @param {{n, e}} p  @param {number} [cadInicial]
   * @returns {{cadenamiento, desplazamiento, pie: {n, e}, tramo, fuera, enVertice}}
   *   Se toma la perpendicular más corta a algún tramo. Si el punto queda por fuera de una esquina (ninguna
   *   perpendicular cae en los tramos), se mide al vértice (enVertice). Antes del inicio o después del final
   *   se usa la prolongación del tramo (fuera).
   */
  function cadenamientoDesplazamiento(vertices, p, cadInicial) {
    var L = preparar(vertices);
    if (!p || !Number.isFinite(p.n) || !Number.isFinite(p.e)) throw new Error('Faltan el Norte y el Este del punto.');
    var c0 = Number.isFinite(cadInicial) ? cadInicial : 0;
    var pn = p.n - L.o.n, pe = p.e - L.o.e, mejor = null, ult = L.tramos.length - 1;
    function proponer(c) { if (!mejor || Math.abs(c.desplazamiento) < Math.abs(mejor.desplazamiento) - 1e-12) mejor = c; }
    L.tramos.forEach(function (t, k) {
      var dn = pn - t.an, de = pe - t.ae;
      var s = dn * t.un + de * t.ue, d = -dn * t.ue + de * t.un;
      var dentro = s >= -1e-9 && s <= t.largo + 1e-9;
      var antes = k === 0 && s < 0, despues = k === ult && s > t.largo;
      if (dentro || antes || despues) proponer({ s: t.inicio + s, desplazamiento: d, tramo: k, sLocal: s, fuera: antes || despues });
    });
    // por fuera de una esquina: al vértice; el lado es el de los tramos (los dos coinciden ahí)
    for (var k = 1; k < L.tramos.length; k++) {
      var t = L.tramos[k], dn = pn - t.an, de = pe - t.ae, dist = Math.hypot(dn, de);
      var prev = L.tramos[k - 1], lado = -(pn - prev.an) * prev.ue + (pe - prev.ae) * prev.un;
      proponer({ s: t.inicio, desplazamiento: lado < 0 ? -dist : dist, tramo: k, sLocal: 0, fuera: false, enVertice: true });
    }
    var tr = L.tramos[mejor.tramo];
    var pie = enTramo(L, tr, mejor.sLocal, 0);
    return { cadenamiento: c0 + mejor.s, desplazamiento: mejor.desplazamiento, pie: { n: pie.n, e: pie.e },
      tramo: mejor.tramo, fuera: mejor.fuera, enVertice: !!mejor.enVertice };
  }

  /**
   * @param {{n, e, nombre?}[]} vertices
   * @param {{partes?: number, cada?: number, conVertices?: boolean}} op
   *   partes: divide el largo total en partes iguales. cada: un punto en cada cadenamiento múltiplo de esa
   *   distancia (1+020, 1+040…), como se trazan los ejes. conVertices: incluye extremos y vértices.
   * @param {number} [cadInicial]
   * @returns {{cadenamiento, n, e, tipo: 'inicio'|'intermedio'|'vertice'|'fin', nombre?}[]} en orden de cadenamiento
   */
  function dividirLinea(vertices, op, cadInicial) {
    var L = preparar(vertices);
    op = op || {};
    var c0 = Number.isFinite(cadInicial) ? cadInicial : 0, cads = [];
    if (op.partes != null) {
      if (!Number.isFinite(op.partes) || op.partes !== Math.floor(op.partes)) throw new Error('El número de partes debe ser un número entero.');
      if (op.partes < 2) throw new Error('Para dividir se necesitan al menos 2 partes.');
      if (op.partes > MAX_PUNTOS) throw new Error('Son demasiados puntos (más de ' + MAX_PUNTOS + ').');
      for (var i = 1; i < op.partes; i++) cads.push(c0 + L.largo * i / op.partes);
    } else {
      if (!Number.isFinite(op.cada) || !(op.cada > 0)) throw new Error('Escribe una distancia mayor que cero.');
      if (L.largo / op.cada > MAX_PUNTOS) throw new Error('Son demasiados puntos (más de ' + MAX_PUNTOS + '): usa una distancia más grande.');
      // múltiplos de "cada" estrictamente dentro de la línea (con tolerancia para no repetir los extremos)
      var k = Math.floor(c0 / op.cada + 1e-9) + 1;
      // redondeado a la nanésima: 3 × 0.1 da 0.30000000000000004 en la computadora
      for (; k * op.cada < c0 + L.largo - 1e-9; k++) cads.push(Math.round(k * op.cada * 1e9) / 1e9);
    }
    // ¿cae en un vértice?
    var esVertice = Object.create(null);
    L.tramos.forEach(function (t, j) { if (j > 0) esVertice[j] = c0 + t.inicio; });
    var salida = cads.map(function (c) {
      var p = puntoEnLinea(vertices, c, 0, c0), tipo = 'intermedio', nom;
      Object.keys(esVertice).forEach(function (j) { if (Math.abs(esVertice[j] - c) < 1e-6) { tipo = 'vertice'; nom = nombre(vertices[+j], +j); p = { n: vertices[+j].n, e: vertices[+j].e }; } });
      var r = { cadenamiento: c, n: p.n, e: p.e, tipo: tipo };
      if (nom != null) r.nombre = nom;
      return r;
    });
    if (op.conVertices) {
      var extra = [{ cadenamiento: c0, n: vertices[0].n, e: vertices[0].e, tipo: 'inicio', nombre: nombre(vertices[0], 0) }];
      Object.keys(esVertice).forEach(function (j) {
        if (!salida.some(function (x) { return Math.abs(x.cadenamiento - esVertice[j]) < 1e-6; })) {
          extra.push({ cadenamiento: esVertice[j], n: vertices[+j].n, e: vertices[+j].e, tipo: 'vertice', nombre: nombre(vertices[+j], +j) });
        }
      });
      var u = vertices.length - 1;
      extra.push({ cadenamiento: c0 + L.largo, n: vertices[u].n, e: vertices[u].e, tipo: 'fin', nombre: nombre(vertices[u], u) });
      salida = salida.concat(extra).sort(function (a, b) { return a.cadenamiento - b.cadenamiento; });
    }
    return salida;
  }

  return { puntoEnLinea: puntoEnLinea, cadenamientoDesplazamiento: cadenamientoDesplazamiento, dividirLinea: dividirLinea };
});
