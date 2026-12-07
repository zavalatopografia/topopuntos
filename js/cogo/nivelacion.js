/*
 * COGO · Nivelación diferencial (registro de campo)
 *   nivelacion: elevaciones a partir de lecturas de estadal/mira (atrás +, intermedias, adelante −), con la
 *     comprobación aritmética, el error de cierre contra un banco de llegada (o el mismo de salida) y la
 *     compensación proporcional a la distancia o al número de estaciones (aparatos).
 *   toleranciaNivelacion: T = k·√K (k en mm, K en km), la forma en que las normas fijan el error permitido;
 *     el valor de k lo da la norma o el contrato.
 *   errorEsperadoNivel: el error que se espera según la precisión del nivel (ficha técnica, mm/km).
 *
 * Registro, renglón por renglón, como la libreta:
 *   - el primero es el banco de salida, con lectura atrás;
 *   - un punto de liga lleva lectura adelante (a la estación anterior) y lectura atrás (a la siguiente);
 *   - un punto intermedio (radiado) lleva solo lectura intermedia;
 *   - el último lleva solo lectura adelante.
 * Altura de aparato = elevación + lectura atrás; elevación = altura de aparato − lectura (intermedia o adelante).
 * Las intermedias no se corrigen aparte: salen de la altura de aparato ya compensada de su estación.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.nivelacion = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function hay(v) { return v != null && v !== '' && Number.isFinite(v); }

  /** Tolerancia en metros: k (mm) · √K (km). */
  function toleranciaNivelacion(kmm, km) { return kmm / 1000 * Math.sqrt(km); }

  /**
   * Error que se espera de un nivel en una sola pasada de K km (desviación estándar, en metros).
   * La ficha técnica da la desviación por km de doble nivelada (ISO 17123-2): una sola pasada de 1 km
   * tiene √2 veces eso, y el error crece con la raíz de la distancia: σ = σkm · √(2·K).
   */
  function errorEsperadoNivel(sigmaKmMm, km) { return sigmaKmMm / 1000 * Math.sqrt(2 * km); }

  /**
   * @param {{cotaInicial: number, cotaFinal?: number, reparto: 'distancia'|'estaciones',
   *          registro: {punto, atras?, intermedia?, adelante?, distAtras?, distAdelante?}[]}} d
   *   cotaFinal: elevación conocida del banco de llegada (la misma de salida si la nivelación es cerrada).
   * @returns {{filas: {punto, tipo, alturaAparato, cota, correccion, cotaCompensada, alturaAparatoCompensada}[],
   *            sumaAtras, sumaAdelante, desnivel, comprobacion, error, compensada, estaciones, distancia}}
   */
  function nivelacion(d) {
    if (!d || !hay(d.cotaInicial)) throw new Error('Falta la elevación del banco de salida.');
    var reg = d.registro || [];
    if (reg.length < 2) throw new Error('El registro necesita al menos 2 renglones: el banco de salida y una lectura adelante.');
    var nombres = reg.map(function (f, i) { return f.punto != null && String(f.punto).trim() ? String(f.punto).trim() : 'renglón ' + (i + 1); });
    var porDistancia = d.reparto === 'distancia';

    // tipo de cada renglón y revisión del orden
    var tipos = reg.map(function (f, i) {
      var a = hay(f.atras), m = hay(f.intermedia), ad = hay(f.adelante), nom = nombres[i];
      if (i === 0) {
        if (!a || m || ad) throw new Error('La primera lectura debe ser atrás, sobre el banco de nivel de salida (' + nom + ').');
        return 'inicio';
      }
      if (m && (a || ad)) throw new Error('En ' + nom + ' hay lectura intermedia y adelante (o atrás): un punto lleva una u otra.');
      if (i === reg.length - 1) {
        if (!ad || a) throw new Error('El registro debe terminar con una lectura adelante (y sin lectura atrás) en ' + nom + '.');
        return 'final';
      }
      if (m) return 'intermedia';
      if (ad && !a) throw new Error('En ' + nom + ' falta la lectura atrás: en un punto de liga se lee adelante y luego atrás, ya con el aparato en la nueva estación.');
      if (a && !ad) throw new Error('En ' + nom + ' falta la lectura adelante: en un punto de liga se lee adelante y luego atrás.');
      if (!a) throw new Error('En ' + nom + ' falta la lectura.');
      return 'liga';
    });

    // distancias (solo si se reparte por distancia, o para la tolerancia si están todas)
    var faltaDist = null;
    reg.forEach(function (f, i) {
      [['atras', 'distAtras'], ['adelante', 'distAdelante']].forEach(function (k) {
        if (!hay(f[k[0]])) return;
        var dist = f[k[1]];
        if (hay(dist) && dist < 0) throw new Error('Revisa la distancia ' + (k[0] === 'atras' ? 'atrás' : 'adelante') + ' en ' + nombres[i] + '.');
        if (!hay(dist) && !faltaDist) faltaDist = nombres[i] + ' (' + (k[0] === 'atras' ? 'atrás' : 'adelante') + ')';
      });
    });
    if (porDistancia && faltaDist) throw new Error('Para repartir el error por distancia falta la distancia en ' + faltaDist + '. Escríbela o reparte por número de estaciones.');

    // elevaciones sin compensar
    var filas = [], ai = null, sumaAtras = 0, sumaAdelante = 0, estaciones = 0, acumulada = 0;
    reg.forEach(function (f, i) {
      var t = tipos[i], fila = { punto: nombres[i], tipo: t, alturaAparato: null, cota: null, correccion: null, cotaCompensada: null, alturaAparatoCompensada: null };
      if (t === 'inicio') fila.cota = d.cotaInicial;
      if (t === 'intermedia') fila.cota = ai - f.intermedia;
      if (t === 'liga' || t === 'final') {
        fila.cota = ai - f.adelante; sumaAdelante += f.adelante; estaciones++;
        if (hay(f.distAdelante)) acumulada += f.distAdelante;
        fila.estacion = estaciones; fila.acumulada = acumulada;
      }
      if (t === 'inicio' || t === 'liga') {
        ai = fila.cota + f.atras; fila.alturaAparato = ai; sumaAtras += f.atras;
        if (hay(f.distAtras)) acumulada += f.distAtras;
      }
      filas.push(fila);
    });
    var ultima = filas[filas.length - 1];
    var desnivel = ultima.cota - d.cotaInicial;
    var conCierre = hay(d.cotaFinal);
    var error = conCierre ? ultima.cota - d.cotaFinal : null;

    // compensación: el error se reparte en los puntos de liga y el final; las intermedias, de su altura de aparato
    var aic = null;
    filas.forEach(function (fila, i) {
      var f = reg[i];
      if (fila.tipo === 'inicio') fila.cotaCompensada = d.cotaInicial;
      if (fila.tipo === 'liga' || fila.tipo === 'final') {
        if (conCierre) fila.correccion = porDistancia ? -error * fila.acumulada / acumulada : -error * fila.estacion / estaciones;
        fila.cotaCompensada = fila.cota + (fila.correccion || 0);
      }
      if (fila.tipo === 'intermedia') fila.cotaCompensada = aic - f.intermedia;
      if (fila.tipo === 'inicio' || fila.tipo === 'liga') { aic = fila.cotaCompensada + f.atras; fila.alturaAparatoCompensada = aic; }
      delete fila.estacion; delete fila.acumulada;
    });
    if (conCierre) ultima.cotaCompensada = d.cotaFinal; // exacto

    return {
      filas: filas,
      sumaAtras: sumaAtras, sumaAdelante: sumaAdelante,
      desnivel: desnivel,
      comprobacion: sumaAtras - sumaAdelante - desnivel,
      error: error, compensada: conCierre,
      estaciones: estaciones,
      distancia: faltaDist ? null : acumulada
    };
  }

  return { nivelacion: nivelacion, toleranciaNivelacion: toleranciaNivelacion, errorEsperadoNivel: errorEsperadoNivel };
});
