/*
 * Datos · Proyecciones nacionales y locales (además de UTM), con sus parámetros como los da EPSG en epsg.io
 * (revisados el 2026-12-17). Por país, en orden alfabético; ningún país va primero.
 * metodo: 'tm' (Transversa de Mercator), 'lcc1' y 'lcc2' (Lambert de 1 y 2 paralelos); ver js/cogo/proyecciones.js.
 * El marco va en el nombre: la proyección no cambia de marco (POSGAR, MAGNA-SIRGAS, ITRF… son los de cada una).
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.DATOS = raiz.DATOS || {}; raiz.DATOS.proyecciones = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var AIRY = { a: 6377563.396, f: 1 / 299.3249646, nombre: 'Airy 1830' };
  var argentina = [-72, -69, -66, -63, -60, -57, -54].map(function (lon0, i) {
    return { epsg: 5343 + i, pais: 'Argentina', nombre: 'POSGAR 2007 / Faja ' + (i + 1), metodo: 'tm', elipsoide: 'WGS84',
      lat0: -90, lon0: lon0, k0: 1, fe: (i + 1) * 1000000 + 500000, fn: 0 };
  });

  var LISTA = argentina.concat([
    { epsg: 3812, pais: 'Bélgica', nombre: 'Lambert 2008 (ETRS89)', metodo: 'lcc2', elipsoide: 'GRS80',
      lat0: 50.797815, lon0: 4.35921583333333, lat1: 49.8333333333333, lat2: 51.1666666666667, fe: 649328, fn: 665262 },
    { epsg: 9377, pais: 'Colombia', nombre: 'Origen Nacional (MAGNA-SIRGAS 2018)', metodo: 'tm', elipsoide: 'GRS80',
      lat0: 4, lon0: -73, k0: 0.9992, fe: 5000000, fn: 2000000 },
    { epsg: 3116, pais: 'Colombia', nombre: 'MAGNA-SIRGAS / Bogotá (origen central)', metodo: 'tm', elipsoide: 'GRS80',
      lat0: 4.59620041666667, lon0: -74.0775079166667, k0: 1, fe: 1000000, fn: 1000000 },
    { epsg: 5367, pais: 'Costa Rica', nombre: 'CRTM05 (CR05)', metodo: 'tm', elipsoide: 'WGS84',
      lat0: 0, lon0: -84, k0: 0.9999, fe: 500000, fn: 0 },
    { epsg: 32161, pais: 'Estados Unidos', nombre: 'NAD83 / Puerto Rico e Islas Vírgenes', metodo: 'lcc2', elipsoide: 'GRS80',
      lat0: 17.8333333333333, lon0: -66.4333333333333, lat1: 18.4333333333333, lat2: 18.0333333333333, fe: 200000, fn: 200000 },
    { epsg: 2154, pais: 'Francia', nombre: 'Lambert-93 (RGF93)', metodo: 'lcc2', elipsoide: 'GRS80',
      lat0: 46.5, lon0: 3, lat1: 49, lat2: 44, fe: 700000, fn: 6600000 },
    { epsg: 6372, pais: 'México', nombre: 'Cónica Conforme de Lambert de INEGI (ITRF2008)', metodo: 'lcc2', elipsoide: 'GRS80',
      lat0: 12, lon0: -102, lat1: 17.5, lat2: 29.5, fe: 2500000, fn: 0 },
    { epsg: 6362, pais: 'México', nombre: 'Cónica Conforme de Lambert de INEGI (ITRF92)', metodo: 'lcc2', elipsoide: 'GRS80',
      lat0: 12, lon0: -102, lat1: 17.5, lat2: 29.5, fe: 2500000, fn: 0 },
    { epsg: 3763, pais: 'Portugal', nombre: 'PT-TM06 (ETRS89)', metodo: 'tm', elipsoide: 'GRS80',
      lat0: 39.6682583333333, lon0: -8.13310833333333, k0: 1, fe: 0, fn: 0 },
    { epsg: 27700, pais: 'Reino Unido', nombre: 'British National Grid (OSGB36)', metodo: 'tm', elipsoide: AIRY,
      lat0: 49, lon0: -2, k0: 0.9996012717, fe: 400000, fn: -100000 }
  ]);
  LISTA.forEach(function (p) { p.id = 'epsg' + p.epsg; });

  return { LISTA: LISTA, porId: function (id) { return LISTA.filter(function (p) { return p.id === id; })[0] || null; } };
});
