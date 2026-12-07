/*
 * COGO · Replanteo (trazo)
 *   datosReplanteo: desde una estación orientada con un punto de referencia (o un azimut), el azimut, el
 *     ángulo a la derecha desde la referencia, la lectura Hz que debe marcar el aparato y la distancia a cada
 *     punto; con alturas de aparato y prisma, también la distancia inclinada y el ángulo cenital.
 *   revisarReplanteo: compara un punto replanteado (estacado) con el de proyecto: cuánto y hacia dónde
 *     moverse, "acercar/alejar" e "izquierda/derecha" vistos desde el aparato (como en las estaciones y en
 *     Trimble Access) y el corte o relleno vertical.
 *
 * Ángulos en grados decimales; Hz crece en sentido horario. n = Norte, e = Este. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica(typeof module === 'object' && module.exports ? require('./angulos.js') : raiz.COGO.angulos);
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.replanteo = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos) {
  'use strict';

  var RAD = Math.PI / 180, RADIO_TIERRA = 6378000, K_REFRACCION = 0.13;
  function az(a, b) { return angulos.normalizarAzimut(Math.atan2(b.e - a.e, b.n - a.n) / RAD); }
  function bien(p) { return p && Number.isFinite(p.n) && Number.isFinite(p.e); }

  /**
   * @param {{estacion: {n, e, z?}, referencia?: {n, e}, azimutReferencia?: number, puntos: {p, n, e, z?}[],
   *          hzReferencia?: number, hi?: number, hr?: number}} d
   *   hzReferencia: lo que marca el aparato al visar la referencia (0 por omisión; con el azimut = orientado).
   * @returns {{azimutReferencia, filas: {p, azimut, angulo, hz, distancia, desnivel, distanciaInclinada, cenital, enLaEstacion}[]}}
   *   angulo: a la derecha (horario) desde la referencia. desnivel: lo que mide el aparato en vertical
   *   (con curvatura y refracción), null si falta la elevación del punto, de la estación o alguna altura.
   */
  function datosReplanteo(d) {
    var E = d && d.estacion;
    if (!bien(E)) throw new Error('Faltan el Norte y el Este de la estación.');
    var azRef;
    if (d.referencia) {
      if (!bien(d.referencia)) throw new Error('Faltan el Norte y el Este del punto de referencia.');
      if (Math.hypot(d.referencia.n - E.n, d.referencia.e - E.e) < 1e-6) throw new Error('La referencia está en la misma posición que la estación.');
      azRef = az(E, d.referencia);
    } else if (Number.isFinite(d.azimutReferencia)) azRef = angulos.normalizarAzimut(d.azimutReferencia);
    else throw new Error('Falta la referencia: un punto conocido que se vise desde la estación, o su azimut.');
    var hz0 = Number.isFinite(d.hzReferencia) ? d.hzReferencia : 0;
    var conAltura = Number.isFinite(E.z) && Number.isFinite(d.hi) && Number.isFinite(d.hr);
    var filas = (d.puntos || []).map(function (p) {
      if (!bien(p)) throw new Error('Faltan el Norte y el Este del punto ' + p.p + '.');
      var dist = Math.hypot(p.n - E.n, p.e - E.e);
      var fila = { p: p.p, distancia: dist, enLaEstacion: dist < 1e-6, azimut: null, angulo: null, hz: null, desnivel: null, distanciaInclinada: null, cenital: null };
      if (fila.enLaEstacion) return fila;
      fila.azimut = az(E, p);
      fila.angulo = angulos.normalizarAzimut(fila.azimut - azRef);
      fila.hz = angulos.normalizarAzimut(hz0 + fila.angulo);
      if (conAltura && Number.isFinite(p.z)) {
        fila.desnivel = p.z + d.hr - E.z - d.hi - (1 - K_REFRACCION) * dist * dist / (2 * RADIO_TIERRA);
        fila.distanciaInclinada = Math.hypot(dist, fila.desnivel);
        fila.cenital = Math.atan2(dist, fila.desnivel) / RAD;
      }
      return fila;
    });
    return { azimutReferencia: azRef, filas: filas };
  }

  /**
   * @param {{proyecto: {n, e, z?}, replanteado: {n, e, z?}, estacion?: {n, e}}} d
   * @returns {{dN, dE, distancia, azimut, alejar, derecha, dz, corteRelleno}}
   *   dN, dE: lo que hay que moverse desde lo replanteado para llegar al proyecto. alejar (+) / acercar (−)
   *   y derecha (+) / izquierda (−) vistos desde el aparato hacia el punto (null sin estación).
   *   dz = elevación de proyecto − elevación del terreno replanteado: + relleno, − corte.
   */
  function revisarReplanteo(d) {
    var P = d && d.proyecto, R = d && d.replanteado;
    if (!bien(P)) throw new Error('Faltan el Norte y el Este del punto de proyecto.');
    if (!bien(R)) throw new Error('Faltan el Norte y el Este del punto replanteado.');
    var dN = P.n - R.n, dE = P.e - R.e, dist = Math.hypot(dN, dE);
    var r = { dN: dN, dE: dE, distancia: dist, azimut: dist > 0 ? az(R, P) : null, alejar: null, derecha: null, dz: null, corteRelleno: null };
    var E = d.estacion;
    if (bien(E)) {
      var L = Math.hypot(P.n - E.n, P.e - E.e);
      if (L > 1e-6) {
        var un = (P.n - E.n) / L, ue = (P.e - E.e) / L;
        r.alejar = dN * un + dE * ue;
        r.derecha = -dN * ue + dE * un;
      }
    }
    if (Number.isFinite(P.z) && Number.isFinite(R.z)) {
      r.dz = P.z - R.z;
      r.corteRelleno = r.dz > 0 ? 'relleno' : r.dz < 0 ? 'corte' : 'a nivel';
    }
    return r;
  }

  return { datosReplanteo: datosReplanteo, revisarReplanteo: revisarReplanteo };
});
