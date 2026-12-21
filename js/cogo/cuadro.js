/*
 * COGO · Cuadro de construcción
 * A partir de los vértices de un polígono en orden, arma las filas del cuadro:
 *   EST · PV · RUMBO · DISTANCIA · V · COORDENADAS Y, X
 * más superficie, perímetro y sentido del recorrido.
 *
 * También: superficie en formato ha-a-ca y lectura de una lista de vértices ("1-6", "1, 2, 7").
 * Convención: n = Norte (Y), e = Este (X). Metros. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = enNode ? fabrica(require('./inversa.js')) : fabrica(raiz.COGO.inversa);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.cuadro = modulo; }
})(typeof self !== 'undefined' ? self : this, function (inversa) {
  'use strict';

  /**
   * @param {{nombre, n, e}[]} vertices  en el orden del recorrido (el último cierra con el primero)
   * @returns {{inicial: {v, y, x}, filas: {est, pv, rumbo, azimut, distancia, v, y, x}[],
   *            superficie, perimetro, sentido: 'horario'|'antihorario'}}
   */
  function cuadroConstruccion(vertices) {
    if (!Array.isArray(vertices) || vertices.length < 3) throw new Error('El cuadro necesita al menos 3 vértices.');
    var v = vertices.map(function (p, i) {
      var nombre = p && p.nombre != null && String(p.nombre).trim() ? String(p.nombre).trim() : String(i + 1);
      if (!p || !Number.isFinite(p.n) || !Number.isFinite(p.e)) throw new Error('Faltan las coordenadas del vértice ' + nombre + '.');
      return { nombre: nombre, n: p.n, e: p.e };
    });
    var n = v.length, filas = [], perimetro = 0, doble = 0;
    for (var i = 0; i < n; i++) {
      var a = v[i], b = v[(i + 1) % n];
      var r = inversa.inversa(a, b);
      if (r.mismoPunto) throw new Error('Los vértices ' + a.nombre + ' y ' + b.nombre + ' están en el mismo lugar.');
      filas.push({ est: a.nombre, pv: b.nombre, rumbo: r.rumbo, azimut: r.azimut, distancia: r.distancia, v: b.nombre, y: b.n, x: b.e });
      perimetro += r.distancia;
      // superficie con coordenadas relativas al primer vértice: no se pierden decimales con UTM
      var ae = a.e - v[0].e, an = a.n - v[0].n, be = b.e - v[0].e, bn = b.n - v[0].n;
      doble += ae * bn - be * an;
    }
    return {
      inicial: { v: v[0].nombre, y: v[0].n, x: v[0].e },
      filas: filas,
      superficie: Math.abs(doble) / 2,
      perimetro: perimetro,
      sentido: doble < 0 ? 'horario' : 'antihorario'
    };
  }

  /** Superficie en m² → "ha-aa-cc.ccc" (hectáreas, áreas, centiáreas), redondeada al milésimo de m². */
  function formatoHectareas(m2) {
    var milesimas = Math.round(m2 * 1000);          // en milésimas de m², entero: acarreo exacto
    var ha = Math.floor(milesimas / 10000000);
    var resto = milesimas - ha * 10000000;
    var a = Math.floor(resto / 100000);
    var ca = (resto - a * 100000) / 1000;
    var txtCa = ca.toFixed(3);
    return ha + '-' + (a < 10 ? '0' : '') + a + '-' + (ca < 10 ? '0' : '') + txtCa;
  }

  /**
   * Lee una lista de vértices escrita por el usuario: "1-6", "1, 2, 7, 5", "6-4 A".
   * Un rango "a-b" solo se expande si a y b son números y no existe un punto llamado así.
   * @returns {{lista: string[], faltantes: string[]}}
   */
  function leerListaVertices(texto, nombres) {
    var existe = Object.create(null);
    (nombres || []).forEach(function (x) { existe[String(x)] = true; });
    var lista = [], faltantes = [];
    String(texto == null ? '' : texto).split(/[\s,;]+/).filter(Boolean).forEach(function (tok) {
      var m = /^(\d+)-(\d+)$/.exec(tok);
      if (m && !existe[tok]) {
        var de = parseInt(m[1], 10), a = parseInt(m[2], 10), paso = de <= a ? 1 : -1;
        for (var k = de; paso > 0 ? k <= a : k >= a; k += paso) {
          if (existe[String(k)]) lista.push(String(k)); else faltantes.push(String(k));
        }
        return;
      }
      if (existe[tok]) lista.push(tok); else faltantes.push(tok);
    });
    return { lista: lista, faltantes: faltantes };
  }

  return { cuadroConstruccion: cuadroConstruccion, formatoHectareas: formatoHectareas, leerListaVertices: leerListaVertices };
});
