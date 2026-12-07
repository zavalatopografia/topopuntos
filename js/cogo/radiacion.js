/*
 * COGO · Radiación
 * Desde una estación con coordenadas conocidas, un azimut y una distancia horizontal,
 * calcula las coordenadas del punto radiado.
 *
 * También: reducir una distancia inclinada con el ángulo cenital (y alturas de aparato y prisma)
 * y obtener el azimut a partir de una referencia más el ángulo horizontal medido (horario).
 *
 * Convención: n = Norte (Y), e = Este (X), z = elevación. Ángulos en grados decimales.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./angulos.js') : raiz.COGO.angulos);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.radiacion = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos) {
  'use strict';

  var RAD = Math.PI / 180;

  /**
   * @param {{n, e, z?}} estacion
   * @param {number} azimut     grados, desde el Norte en sentido horario
   * @param {number} distancia  horizontal, en metros
   * @param {number} [desnivel] de la estación al punto (ya con alturas de aparato y prisma)
   * @returns {{n, e, z}}  z es null si falta la elevación de la estación o el desnivel
   */
  function radiacion(estacion, azimut, distancia, desnivel) {
    if (!estacion || !Number.isFinite(estacion.n) || !Number.isFinite(estacion.e)) {
      throw new Error('Faltan el Norte y el Este de la estación.');
    }
    if (!Number.isFinite(azimut)) throw new Error('Falta el azimut o no se entiende.');
    if (!Number.isFinite(distancia) || distancia < 0) throw new Error('La distancia debe ser un número positivo.');
    var a = azimut * RAD;
    return {
      n: estacion.n + distancia * Math.cos(a),
      e: estacion.e + distancia * Math.sin(a),
      z: Number.isFinite(estacion.z) && Number.isFinite(desnivel) ? estacion.z + desnivel : null
    };
  }

  /**
   * Distancia inclinada + ángulo cenital → distancia horizontal y desnivel.
   * Cenital: 0° apunta arriba, 90° horizontal, 180° abajo.
   * desnivel = inclinada·cos(cenital) + alturaAparato − alturaPrisma
   */
  function reducirDistancia(inclinada, cenital, alturaAparato, alturaPrisma) {
    if (!Number.isFinite(inclinada) || inclinada < 0) throw new Error('La distancia inclinada debe ser un número positivo.');
    if (!Number.isFinite(cenital) || cenital < 0 || cenital > 180) throw new Error('El ángulo cenital debe estar entre 0° y 180°.');
    var ai = Number.isFinite(alturaAparato) ? alturaAparato : 0;
    var ap = Number.isFinite(alturaPrisma) ? alturaPrisma : 0;
    return {
      horizontal: inclinada * Math.sin(cenital * RAD),
      desnivel: inclinada * Math.cos(cenital * RAD) + ai - ap
    };
  }

  /** Azimut de la referencia + ángulo horizontal medido en sentido horario → azimut al punto. */
  function azimutPorReferencia(azimutReferencia, anguloHorizontal) {
    return angulos.normalizarAzimut(azimutReferencia + anguloHorizontal);
  }

  return { radiacion: radiacion, reducirDistancia: reducirDistancia, azimutPorReferencia: azimutPorReferencia };
});
