/*
 * COGO · Intersecciones
 *   azimutAzimut       (rumbo-rumbo)       dos direcciones desde A y desde B
 *   distanciaDistancia (distancia-distancia) dos distancias desde A y desde B (dos soluciones)
 *   azimutDistancia    (rumbo-distancia)    dirección desde A y distancia desde B (dos soluciones)
 *
 * Todas regresan { puntos: [...], motivo }:
 *   puntos vacío y motivo en español cuando no hay cruce (paralelas, círculos separados, etc.).
 * Los datos inválidos (coordenadas faltantes, distancias negativas) lanzan un Error en español.
 *
 * Convención: n = Norte (Y), e = Este (X). Azimut en grados desde el Norte, sentido horario.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.intersecciones = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RAD = Math.PI / 180;
  var TOL_TANGENTE = 1e-6; // metros: por debajo de esto las dos soluciones son la misma
  var TOL = 1e-9;

  function validarPunto(p, nombre) {
    if (!p || !Number.isFinite(p.n) || !Number.isFinite(p.e)) throw new Error('Faltan el Norte y el Este del punto ' + nombre + '.');
  }
  function validarAzimut(az, nombre) {
    if (!Number.isFinite(az)) throw new Error('Falta el azimut desde ' + nombre + ' o no se entiende.');
  }
  function validarDistancia(d, nombre) {
    if (!Number.isFinite(d) || d < 0) throw new Error('La distancia desde ' + nombre + ' debe ser un número positivo.');
  }
  /** Vector unitario de un azimut, en componentes (e, n). */
  function direccion(az) { return { e: Math.sin(az * RAD), n: Math.cos(az * RAD) }; }
  /** Producto cruz en el plano (e = x, n = y). */
  function cruz(p, q) { return p.e * q.n - p.n * q.e; }

  function azimutAzimut(a, azA, b, azB) {
    validarPunto(a, 'A'); validarPunto(b, 'B');
    validarAzimut(azA, 'A'); validarAzimut(azB, 'B');
    var uA = direccion(azA), uB = direccion(azB);
    var den = cruz(uA, uB); // seno del ángulo entre las dos direcciones
    if (Math.abs(den) < 1e-10) return { puntos: [], motivo: 'Las dos direcciones son paralelas: no se cruzan.' };
    var d = { e: b.e - a.e, n: b.n - a.n };
    var t = cruz(d, uB) / den, s = cruz(d, uA) / den;
    return {
      puntos: [{ n: a.n + t * uA.n, e: a.e + t * uA.e, distanciaA: t, distanciaB: s }],
      motivo: ''
    };
  }

  function distanciaDistancia(a, rA, b, rB) {
    validarPunto(a, 'A'); validarPunto(b, 'B');
    validarDistancia(rA, 'A'); validarDistancia(rB, 'B');
    var dE = b.e - a.e, dN = b.n - a.n, d = Math.hypot(dE, dN);
    if (d < TOL) return { puntos: [], motivo: 'A y B son el mismo punto: no hay una intersección única.' };
    if (d > rA + rB + TOL) {
      return { puntos: [], motivo: 'Las distancias no alcanzan: los círculos quedan separados por ' + (d - rA - rB).toFixed(3) + ' m.' };
    }
    if (d < Math.abs(rA - rB) - TOL) return { puntos: [], motivo: 'Un círculo queda dentro del otro: no se cruzan.' };
    var ue = dE / d, un = dN / d;
    var l = (rA * rA - rB * rB + d * d) / (2 * d);    // de A al pie, sobre la línea A→B
    var h = Math.sqrt(Math.max(rA * rA - l * l, 0));  // del pie a cada solución
    var pie = { n: a.n + l * un, e: a.e + l * ue };
    if (h < TOL_TANGENTE) return { puntos: [{ n: pie.n, e: pie.e, lado: 'sobre la línea' }], motivo: '' };
    return {
      puntos: [
        { n: pie.n + h * ue, e: pie.e - h * un, lado: 'izquierda' }, // girando 90° a la izquierda de A→B
        { n: pie.n - h * ue, e: pie.e + h * un, lado: 'derecha' }
      ],
      motivo: ''
    };
  }

  function azimutDistancia(a, azA, b, rB) {
    validarPunto(a, 'A'); validarPunto(b, 'B');
    validarAzimut(azA, 'A'); validarDistancia(rB, 'B');
    var u = direccion(azA);
    var w = { e: b.e - a.e, n: b.n - a.n };
    var t0 = w.e * u.e + w.n * u.n;   // avance desde A hasta el punto más cercano a B
    var p = Math.abs(cruz(u, w));     // separación de B a la línea
    if (p > rB + TOL) {
      return { puntos: [], motivo: 'La dirección no alcanza a tocar el círculo: le faltan ' + (p - rB).toFixed(3) + ' m.' };
    }
    var h = Math.sqrt(Math.max(rB * rB - p * p, 0));
    var ts = h < TOL_TANGENTE ? [t0] : [t0 - h, t0 + h];
    return {
      puntos: ts.map(function (t) { return { n: a.n + t * u.n, e: a.e + t * u.e, distanciaA: t }; }),
      motivo: ''
    };
  }

  return { azimutAzimut: azimutAzimut, distanciaDistancia: distanciaDistancia, azimutDistancia: azimutDistancia };
});
