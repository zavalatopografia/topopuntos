/*
 * COGO · Inversa
 * Dados dos puntos con coordenadas, calcula distancia horizontal, azimut, rumbo y,
 * si ambos tienen elevación, desnivel, distancia inclinada y pendiente.
 *
 * Convención de coordenadas de toda la app: n = Norte (Y), e = Este (X), z = elevación. Metros.
 * Azimut = atan2(ΔE, ΔN), medido desde el Norte en sentido horario.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = enNode
    ? fabrica(require('./angulos.js'), require('./rumbo-azimut.js'))
    : fabrica(raiz.COGO.angulos, raiz.COGO.rumboAzimut);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.inversa = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos, rumboAzimut) {
  'use strict';

  /** Distancia por debajo de la cual se consideran el mismo punto (0.000001 m). */
  var TOLERANCIA_MISMO_PUNTO = 1e-6;

  function validar(p, nombre) {
    if (!p || !Number.isFinite(p.n) || !Number.isFinite(p.e)) {
      throw new Error('Faltan el Norte y el Este del ' + nombre + '.');
    }
  }

  /**
   * @param {{n:number, e:number, z?:number|null}} a  punto de partida
   * @param {{n:number, e:number, z?:number|null}} b  punto de llegada
   * @returns {{dN, dE, distancia, azimut, contraAzimut, rumbo, mismoPunto, dZ?, distanciaInclinada?, pendiente?}}
   *   Azimut y rumbo de A hacia B. Si A y B coinciden, azimut es NaN y rumbo es null.
   *   pendiente en porcentaje (positiva si B está más alto).
   */
  function inversa(a, b) {
    validar(a, 'punto de partida');
    validar(b, 'punto de llegada');
    var dN = b.n - a.n;
    var dE = b.e - a.e;
    var distancia = Math.hypot(dN, dE);
    var mismoPunto = distancia < TOLERANCIA_MISMO_PUNTO;
    var azimut = mismoPunto ? NaN : angulos.normalizarAzimut(Math.atan2(dE, dN) * 180 / Math.PI);
    var r = {
      dN: dN,
      dE: dE,
      distancia: distancia,
      azimut: azimut,
      contraAzimut: mismoPunto ? NaN : angulos.normalizarAzimut(azimut + 180),
      rumbo: mismoPunto ? null : rumboAzimut.azimutARumbo(azimut),
      mismoPunto: mismoPunto
    };
    if (Number.isFinite(a.z) && Number.isFinite(b.z)) {
      r.dZ = b.z - a.z;
      r.distanciaInclinada = Math.hypot(distancia, r.dZ);
      r.pendiente = mismoPunto ? NaN : r.dZ / distancia * 100;
    }
    return r;
  }

  return { inversa: inversa, TOLERANCIA_MISMO_PUNTO: TOLERANCIA_MISMO_PUNTO };
});
