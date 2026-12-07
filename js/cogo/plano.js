/*
 * COGO · Plano (cálculos para acomodar un dibujo en una hoja a escala)
 *   - Tamaños de hoja (horizontal) en milímetros: carta, doble carta, 90 × 60 cm e ISO A4…A0.
 *   - Escalas normalizadas (1:100, 1:200, 1:250, 1:500, 1:1000…) y la escala que hace caber el dibujo en un marco.
 *   - Intervalo de cuadrícula (1, 2 o 5 × 10ⁿ m) para que las líneas queden a una distancia cómoda en el papel,
 *     y sus valores (múltiplos exactos del intervalo, como en los planos con cuadrícula UTM).
 *   - Transformación terreno ↔ papel (mm, con Y hacia abajo como en la hoja).
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.plano = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ancho × alto en mm, con la hoja acostada
  var HOJAS = {
    carta: { ancho: 279.4, alto: 215.9, nombre: 'Carta (21.6 × 27.9 cm)' },
    'doble-carta': { ancho: 431.8, alto: 279.4, nombre: 'Doble carta (27.9 × 43.2 cm)' },
    '90x60': { ancho: 900, alto: 600, nombre: '90 × 60 cm' },
    a4: { ancho: 297, alto: 210, nombre: 'A4 (21 × 29.7 cm)' },
    a3: { ancho: 420, alto: 297, nombre: 'A3 (29.7 × 42 cm)' },
    a2: { ancho: 594, alto: 420, nombre: 'A2 (42 × 59.4 cm)' },
    a1: { ancho: 841, alto: 594, nombre: 'A1 (59.4 × 84.1 cm)' },
    a0: { ancho: 1189, alto: 841, nombre: 'A0 (84.1 × 118.9 cm)' }
  };
  var ESCALAS = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500,
    3000, 4000, 5000, 7500, 10000, 12500, 15000, 20000, 25000, 40000, 50000, 75000, 100000, 200000, 250000, 500000];

  function positivo(v, que) { if (!(typeof v === 'number' && isFinite(v) && v >= 0)) throw new Error('Falta ' + que + ' o no es un número positivo.'); }

  /**
   * La escala normalizada más grande (el denominador más chico) con la que el terreno cabe en el marco.
   * @param {number} anchoM  @param {number} altoM   tamaño del terreno en metros (Este y Norte)
   * @param {number} anchoMm @param {number} altoMm  tamaño del marco en milímetros
   * @returns {number} denominador (500 = 1:500)
   */
  function escalaParaCaber(anchoM, altoM, anchoMm, altoMm) {
    positivo(anchoM, 'el ancho del terreno'); positivo(altoM, 'el alto del terreno');
    if (!(anchoMm > 0) || !(altoMm > 0)) throw new Error('El marco del dibujo debe medir más de 0 mm.');
    for (var i = 0; i < ESCALAS.length; i++) {
      var s = ESCALAS[i];
      if (anchoM * 1000 / s <= anchoMm && altoM * 1000 / s <= altoMm) return s;
    }
    // más grande que la última de la lista: se redondea hacia arriba a 1, 2 o 5 × 10ⁿ
    var minimo = Math.max(anchoM * 1000 / anchoMm, altoM * 1000 / altoMm);
    return pasoBonito(minimo);
  }

  /** El menor de 1, 2, 5 × 10ⁿ que es mayor o igual a x. */
  function pasoBonito(x) {
    if (!(x > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(x)));
    var candidatos = [1, 2, 5, 10];
    for (var i = 0; i < candidatos.length; i++) { if (candidatos[i] * p >= x * (1 - 1e-12)) return candidatos[i] * p; }
    return 10 * p;
  }

  /**
   * Intervalo de cuadrícula en metros: el menor de 1, 2 o 5 × 10ⁿ que en el papel queda a minMm o más.
   * @param {number} escala  denominador  @param {number} [minMm=30]
   */
  function intervaloCuadricula(escala, minMm) {
    if (!(escala > 0)) throw new Error('La escala debe ser mayor que 0.');
    return pasoBonito((minMm || 30) * escala / 1000);
  }

  /** Valores de la cuadrícula dentro de [min, max]: múltiplos exactos del intervalo. */
  function valoresCuadricula(min, max, intervalo) {
    if (!(intervalo > 0) || !isFinite(min) || !isFinite(max)) return [];
    var r = [], k0 = Math.ceil(min / intervalo - 1e-9), k1 = Math.floor(max / intervalo + 1e-9);
    if (k1 - k0 > 2000) return [];
    for (var k = k0; k <= k1; k++) r.push(Number((k * intervalo).toPrecision(15)));
    return r;
  }

  /** Extensión de una lista de puntos {n, e}: {minN, maxN, minE, maxE} o null si no hay. */
  function extension(puntos) {
    var x = { minN: Infinity, maxN: -Infinity, minE: Infinity, maxE: -Infinity };
    (puntos || []).forEach(function (p) {
      if (!p || !isFinite(p.n) || !isFinite(p.e)) return;
      x.minN = Math.min(x.minN, p.n); x.maxN = Math.max(x.maxN, p.n); x.minE = Math.min(x.minE, p.e); x.maxE = Math.max(x.maxE, p.e);
    });
    return isFinite(x.minN) ? x : null;
  }

  /**
   * Transformación terreno → papel: el centro del terreno va al centro del marco.
   * @param ext {minN,maxN,minE,maxE}  @param marco {x, y, ancho, alto} en mm (y hacia abajo)  @param escala denominador
   * @returns {{k, cE, cN, cx, cy}}  x = cx + (e − cE)·k ; y = cy − (n − cN)·k ; k = mm por metro
   */
  function encuadre(ext, marco, escala) {
    return { k: 1000 / escala, cE: (ext.minE + ext.maxE) / 2, cN: (ext.minN + ext.maxN) / 2, cx: marco.x + marco.ancho / 2, cy: marco.y + marco.alto / 2 };
  }
  function aPapel(t, e, n) { return { x: t.cx + (e - t.cE) * t.k, y: t.cy - (n - t.cN) * t.k }; }
  function aTerreno(t, x, y) { return { e: t.cE + (x - t.cx) / t.k, n: t.cN - (y - t.cy) / t.k }; }

  /**
   * Dónde poner el texto de un lado: a la mitad, hacia afuera del polígono (en papel, y hacia abajo).
   * @returns {{x, y, nx, ny}}  punto medio y normal unitaria hacia afuera
   */
  function normalAfuera(a, b, centro) {
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, sx = b.x - a.x, sy = b.y - a.y, L = Math.hypot(sx, sy) || 1;
    var nx = -sy / L, ny = sx / L;
    if (nx * (mx - centro.x) + ny * (my - centro.y) < 0) { nx = -nx; ny = -ny; }
    return { x: mx, y: my, nx: nx, ny: ny };
  }

  return { HOJAS: HOJAS, ESCALAS: ESCALAS, escalaParaCaber: escalaParaCaber, pasoBonito: pasoBonito, intervaloCuadricula: intervaloCuadricula,
    valoresCuadricula: valoresCuadricula, extension: extension, encuadre: encuadre, aPapel: aPapel, aTerreno: aTerreno, normalAfuera: normalAfuera };
});
