/*
 * COGO · Transformación de coordenadas y factores de escala
 *   helmert2D: transformación conforme de 4 parámetros (traslación, giro y escala) por mínimos cuadrados
 *              con puntos de control, como la calibración horizontal de los programas de campo.
 *              Opción rígida (sin escala). Residuos y error medio cuadrático; pares desactivables.
 *   factorElevacion, factorCombinado, radioGauss: paso de distancias de terreno a cuadrícula y al revés.
 *   escalarDesdeBase: coordenadas "de terreno" alrededor de un punto base.
 *
 * Convención: n = Norte (Y), e = Este (X). Giro en grados, positivo en sentido horario (como un azimut).
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.transformacion = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RAD = Math.PI / 180;

  /**
   * @param {{origen: {n, e}, destino: {n, e}, usar?: boolean}[]} pares  puntos de control
   * @param {{escala?: boolean}} [opciones]  escala: false = transformación rígida (escala 1)
   * @returns {{a, b, tx, ty, escala, giro, residuos: {dn, de, d, usado}[], emc, usados, aplicar(p)}}
   *   E' = a·E − b·N + tx ;  N' = b·E + a·N + ty
   */
  function helmert2D(pares, opciones) {
    opciones = opciones || {};
    var conEscala = opciones.escala !== false;
    var usar = (pares || []).filter(function (p) { return p && p.usar !== false; });
    if (usar.length < 2) throw new Error('Se necesitan al menos 2 puntos de control (mejor 3 o más para detectar errores).');
    usar.forEach(function (p, i) {
      if (![p.origen && p.origen.n, p.origen && p.origen.e, p.destino && p.destino.n, p.destino && p.destino.e].every(Number.isFinite)) {
        throw new Error('Faltan coordenadas en el punto de control ' + (i + 1) + '.');
      }
    });
    // centroides (relativos al primer punto para no perder decimales con UTM)
    var o0 = usar[0].origen, d0 = usar[0].destino, k = usar.length;
    var cxs = 0, cys = 0, cxd = 0, cyd = 0;
    usar.forEach(function (p) { cxs += p.origen.e - o0.e; cys += p.origen.n - o0.n; cxd += p.destino.e - d0.e; cyd += p.destino.n - d0.n; });
    cxs /= k; cys /= k; cxd /= k; cyd /= k;
    var sxx = 0, sab = 0, sba = 0;
    usar.forEach(function (p) {
      var xs = p.origen.e - o0.e - cxs, ys = p.origen.n - o0.n - cys, xd = p.destino.e - d0.e - cxd, yd = p.destino.n - d0.n - cyd;
      sxx += xs * xs + ys * ys; sab += xs * xd + ys * yd; sba += xs * yd - ys * xd;
    });
    if (sxx < 1e-12) throw new Error('Los puntos de control de origen deben ser distintos entre sí.');
    var a = sab / sxx, b = sba / sxx, s = Math.hypot(a, b);
    if (!conEscala) { a /= s; b /= s; }
    // traslación: el centroide de origen cae en el centroide de destino
    var Cxs = o0.e + cxs, Cys = o0.n + cys, Cxd = d0.e + cxd, Cyd = d0.n + cyd;
    var tx = Cxd - (a * Cxs - b * Cys), ty = Cyd - (b * Cxs + a * Cys);
    function aplicar(p) {
      // relativo al centroide para no perder decimales
      var x = p.e - Cxs, y = p.n - Cys;
      return { e: Cxd + a * x - b * y, n: Cyd + b * x + a * y };
    }
    var suma = 0;
    var residuos = (pares || []).map(function (p) {
      var t = aplicar(p.origen), de = p.destino.e - t.e, dn = p.destino.n - t.n, usado = p.usar !== false;
      if (usado) suma += de * de + dn * dn;
      return { de: de, dn: dn, d: Math.hypot(de, dn), usado: usado };
    });
    return {
      a: a, b: b, tx: tx, ty: ty,
      escala: conEscala ? s : 1,
      giro: -Math.atan2(b, a) / RAD,           // horario positivo
      residuos: residuos,
      emc: Math.sqrt(suma / k),
      usados: k,
      aplicar: aplicar
    };
  }

  /* ---------- factores de escala ---------- */

  var GRS80 = { a: 6378137, f: 1 / 298.257222101 };

  /** Radio medio de Gauss √(M·N) del elipsoide a una latitud (grados). */
  function radioGauss(lat, elipsoide) {
    var el = elipsoide || GRS80, e2 = el.f * (2 - el.f), s = Math.sin(lat * RAD);
    var w = 1 - e2 * s * s;
    return Math.sqrt(el.a * (1 - e2) / Math.pow(w, 1.5) * (el.a / Math.sqrt(w)));
  }

  /**
   * Factor de elevación R/(R + h). h: altura sobre el elipsoide (o elevación + ondulación del geoide).
   * Radio: el que se indique; si se da la latitud, el radio medio de Gauss; si no, 6,371,000 m.
   */
  function factorElevacion(h, opciones) {
    opciones = opciones || {};
    if (!Number.isFinite(h)) throw new Error('Falta la altura.');
    var R = Number.isFinite(opciones.radio) ? opciones.radio : Number.isFinite(opciones.lat) ? radioGauss(opciones.lat, opciones.elipsoide) : 6371000;
    return R / (R + h);
  }

  /** Factor combinado = factor de escala de la cuadrícula (UTM k) × factor de elevación. Terreno × factor = cuadrícula. */
  function factorCombinado(factorCuadricula, factorElev) {
    if (!Number.isFinite(factorCuadricula) || !Number.isFinite(factorElev)) throw new Error('Faltan los factores.');
    return factorCuadricula * factorElev;
  }

  /** Escala un punto respecto a un punto base: base + (p − base)·factor. */
  function escalarDesdeBase(p, base, factor) {
    return { n: base.n + (p.n - base.n) * factor, e: base.e + (p.e - base.e) * factor };
  }

  return {
    helmert2D: helmert2D, radioGauss: radioGauss, factorElevacion: factorElevacion,
    factorCombinado: factorCombinado, escalarDesdeBase: escalarDesdeBase
  };
});
