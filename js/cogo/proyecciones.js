/*
 * COGO · Otras proyecciones, además de UTM
 * - Transversa de Mercator con cualquier origen y factor de escala (EPSG 9807, Gauss-Krüger): series de Krüger de
 *   6.º orden, las mismas de UTM (js/cogo/utm.js → tm, tmInversa).
 * - Cónica Conforme de Lambert con dos paralelos (EPSG 9802) y con uno (EPSG 9801), con las fórmulas de la Nota
 *   de Orientación 7-2 de IOGP/EPSG (2019). La inversa de la latitud se itera hasta 1e-14 rad.
 * Los parámetros van como los da EPSG (y epsg.io): grados decimales, metros (o la unidad del semieje a).
 * Una proyección no cambia de marco de referencia: la latitud y la longitud quedan en el marco de la proyección.
 *
 * Sin interfaz, sin internet.
 *
 *   crear({metodo: 'tm'|'lcc1'|'lcc2', elipsoide, lat0, lon0, k0?, lat1?, lat2?, fe, fn})
 *     → { directa(lat, lon) → {este, norte, factorEscala, convergencia}, inversa(este, norte) → {lat, lon, factorEscala, convergencia} }
 *   En 'lcc2', lat0 y lon0 son la latitud y longitud del origen falso; lat1 y lat2, los paralelos estándar.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./utm.js') : raiz.COGO.utm);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.proyecciones = modulo; }
})(typeof self !== 'undefined' ? self : this, function (utm) {
  'use strict';

  var RAD = Math.PI / 180;
  var METODOS = {
    tm: 'Transversa de Mercator',
    lcc1: 'Cónica Conforme de Lambert (1 paralelo)',
    lcc2: 'Cónica Conforme de Lambert (2 paralelos)'
  };

  function numero(v, que) { if (!Number.isFinite(v)) throw new Error('Falta ' + que + '.'); return v; }
  function latitud(v, que) {
    numero(v, que);
    if (v < -90 || v > 90) throw new Error('La ' + que + ' debe estar entre 90° S y 90° N.');
    return v;
  }
  function vuelta(d) { return d > 180 ? d - 360 : d < -180 ? d + 360 : d; }

  /* ---------- Cónica Conforme de Lambert ---------- */
  function lambert(p) {
    var el = utm.elipsoide(p.elipsoide), a = el.a, e = Math.sqrt(el.f * (2 - el.f));
    var m = function (f) { var s = Math.sin(f); return Math.cos(f) / Math.sqrt(1 - e * e * s * s); };
    var t = function (f) { var s = Math.sin(f); return Math.tan(Math.PI / 4 - f / 2) / Math.pow((1 - e * s) / (1 + e * s), e / 2); };
    var f0 = latitud(p.lat0, 'latitud del origen') * RAD, l0 = numero(p.lon0, 'la longitud del origen');
    numero(p.fe, 'el falso Este'); numero(p.fn, 'el falso Norte');
    var n, F, k0, r0;
    if (p.metodo === 'lcc2') {
      var f1 = latitud(p.lat1, 'latitud del 1.er paralelo estándar') * RAD, f2 = latitud(p.lat2, 'latitud del 2.º paralelo estándar') * RAD;
      if (Math.abs(p.lat1 + p.lat2) < 1e-9) throw new Error('Los dos paralelos no pueden estar a la misma distancia del ecuador en lados opuestos.');
      n = Math.abs(f1 - f2) < 1e-12 ? Math.sin(f1) : (Math.log(m(f1)) - Math.log(m(f2))) / (Math.log(t(f1)) - Math.log(t(f2)));
      F = m(f1) / (n * Math.pow(t(f1), n));
      k0 = 1;
    } else {
      if (Math.abs(p.lat0) < 1e-9) throw new Error('En Lambert de 1 paralelo, el origen no puede estar en el ecuador.');
      k0 = numero(p.k0, 'el factor de escala');
      if (!(k0 > 0)) throw new Error('El factor de escala debe ser mayor que cero.');
      n = Math.sin(f0);
      F = m(f0) / (n * Math.pow(t(f0), n));
    }
    var radio = function (f) { return a * F * Math.pow(t(f), n) * k0; };
    r0 = radio(f0);
    var signo = n < 0 ? -1 : 1;

    return {
      directa: function (lat, lon) {
        latitud(lat, 'latitud'); numero(lon, 'la longitud');
        if ((signo > 0 && lat <= -90 + 1e-9) || (signo < 0 && lat >= 90 - 1e-9)) throw new Error('Ese polo no se puede proyectar en esta cónica.');
        var f = lat * RAD, r = radio(f), th = n * vuelta(lon - l0) * RAD;
        var mm = m(f);
        return {
          este: p.fe + r * Math.sin(th),
          norte: p.fn + r0 - r * Math.cos(th),
          factorEscala: mm > 1e-15 ? r * n / (a * mm) : NaN,
          convergencia: th / RAD
        };
      },
      inversa: function (este, norte) {
        numero(este, 'el Este'); numero(norte, 'el Norte');
        var dx = este - p.fe, dy = r0 - (norte - p.fn);
        var r = signo * Math.sqrt(dx * dx + dy * dy);
        var th = Math.atan2(signo * dx, signo * dy);
        var tp = Math.pow(r / (a * F * k0), 1 / n);
        var f = Math.PI / 2 - 2 * Math.atan(tp), antes, vueltas = 0;
        do {
          antes = f;
          var s = Math.sin(f);
          f = Math.PI / 2 - 2 * Math.atan(tp * Math.pow((1 - e * s) / (1 + e * s), e / 2));
        } while (Math.abs(f - antes) > 1e-14 && ++vueltas < 30);
        var lon = vuelta(th / n / RAD + l0), mm = m(f);
        return { lat: f / RAD, lon: lon, factorEscala: mm > 1e-15 ? Math.abs(r) * Math.abs(n) / (a * mm) : NaN, convergencia: th / RAD };
      }
    };
  }

  /**
   * @param {{metodo, elipsoide?, lat0, lon0, k0?, lat1?, lat2?, fe, fn}} p
   */
  function crear(p) {
    if (!p || !METODOS[p.metodo]) throw new Error('Elige la proyección: Transversa de Mercator o Lambert.');
    if (p.metodo === 'tm') {
      var q = { lat0: p.lat0, lon0: p.lon0, k0: p.k0, fe: p.fe, fn: p.fn, elipsoide: p.elipsoide };
      utm.tm(0, Number.isFinite(p.lon0) ? p.lon0 : 0, q);   // revisa los parámetros antes de usarla
      return {
        directa: function (lat, lon) { var r = utm.tm(lat, lon, q); return { este: r.este, norte: r.norte, factorEscala: r.factorEscala, convergencia: r.convergencia }; },
        inversa: function (este, norte) { return utm.tmInversa(este, norte, q); }
      };
    }
    return lambert(p);
  }

  return { METODOS: METODOS, crear: crear };
});
