/*
 * COGO · Poligonal cerrada
 * Con ángulos interiores y distancias horizontales medidos en campo, el azimut del primer lado
 * y las coordenadas del primer vértice:
 *   1. Cierre angular: Σ interiores contra (n − 2)·180°. El error se reparte por igual.
 *   2. Azimuts: Az(i→i+1) = Az(i−1→i) + 180° ± ángulo interior corregido
 *        − si se recorrió en sentido horario (el interior queda a la derecha)
 *        + si se recorrió en sentido antihorario
 *   3. Proyecciones ΔN = d·cos Az, ΔE = d·sen Az. Su suma es el error de cierre.
 *   4. Compensación lineal:
 *        brújula (Bowditch): corrección proporcional a la distancia de cada lado
 *        tránsito:           corrección proporcional a |ΔN| y |ΔE| de cada lado
 *   5. Coordenadas compensadas, superficie (fórmula de las coordenadas) y lados corregidos.
 *
 * Convención: n = Norte (Y), e = Este (X); ángulos en grados decimales; metros.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./angulos.js') : raiz.COGO.angulos);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.poligonal = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos) {
  'use strict';

  var RAD = Math.PI / 180;

  /**
   * Tolerancia angular en segundos: T = a·√n (a = aproximación del aparato en segundos, n = vértices).
   * Es la regla común de los libros de topografía para poligonales; cada norma o contrato puede fijar otra.
   */
  function toleranciaAngular(aproximacionSeg, vertices) {
    return aproximacionSeg * Math.sqrt(vertices);
  }

  function validar(d) {
    if (!d || !Array.isArray(d.estaciones) || d.estaciones.length < 3) {
      throw new Error('La poligonal necesita al menos 3 vértices.');
    }
    if (!d.inicio || !Number.isFinite(d.inicio.n) || !Number.isFinite(d.inicio.e)) {
      throw new Error('Faltan el Norte y el Este del punto de partida.');
    }
    if (!Number.isFinite(d.azimutInicial)) throw new Error('Falta el azimut del primer lado o no se entiende.');
    if (d.metodo !== 'brujula' && d.metodo !== 'transito') throw new Error('El método de compensación debe ser brújula o tránsito.');
    if (d.sentido !== 'horario' && d.sentido !== 'antihorario') throw new Error('Indica el sentido del recorrido: horario o antihorario.');
    d.estaciones.forEach(function (s, i) {
      var nombre = s.nombre != null && String(s.nombre).trim() ? String(s.nombre).trim() : String(i + 1);
      if (!Number.isFinite(s.angulo) || s.angulo <= 0 || s.angulo >= 360) throw new Error('Revisa el ángulo de la estación ' + nombre + '.');
      if (!Number.isFinite(s.distancia) || s.distancia <= 0) throw new Error('Revisa la distancia de la estación ' + nombre + ' a la siguiente.');
    });
  }

  /**
   * @param {{estaciones: {nombre, angulo, distancia}[], inicio: {n, e}, azimutInicial: number,
   *          sentido: 'horario'|'antihorario', metodo: 'brujula'|'transito'}} datos
   *   estaciones[i].angulo: ángulo interior en esa estación; .distancia: de esa estación a la siguiente
   *   (la última, de regreso a la primera).
   */
  function cerrarPoligonal(datos) {
    validar(datos);
    var est = datos.estaciones, n = est.length;
    var nombres = est.map(function (s, i) { return s.nombre != null && String(s.nombre).trim() ? String(s.nombre).trim() : String(i + 1); });
    var signo = datos.sentido === 'antihorario' ? 1 : -1;

    // 1. cierre angular
    var sumaAngulos = est.reduce(function (s, x) { return s + x.angulo; }, 0);
    var sumaTeorica = (n - 2) * 180;
    var sumaExterior = (n + 2) * 180;
    var errorAngular = sumaAngulos - sumaTeorica;
    // Si la suma se acerca más a la de exteriores, probablemente se midieron ángulos exteriores.
    // Nota: el sentido del recorrido NO se puede detectar con el cierre: el sentido contrario da la
    // figura en espejo, que cierra igual de bien. Por eso la interfaz muestra el croquis.
    var pareceExterior = Math.abs(sumaAngulos - sumaExterior) < Math.abs(errorAngular);
    var correccionAngular = -errorAngular / n;
    var angulosCorregidos = est.map(function (x) { return x.angulo + correccionAngular; });

    // 2. azimuts y 3. proyecciones
    var lados = [], az = angulos.normalizarAzimut(datos.azimutInicial);
    for (var i = 0; i < n; i++) {
      if (i > 0) az = angulos.normalizarAzimut(az + 180 + signo * angulosCorregidos[i]);
      var d = est[i].distancia;
      lados.push({ de: nombres[i], a: nombres[(i + 1) % n], distancia: d, azimut: az,
        dN: d * Math.cos(az * RAD), dE: d * Math.sin(az * RAD) });
    }
    var errorN = 0, errorE = 0, perimetro = 0, sumAbsN = 0, sumAbsE = 0;
    lados.forEach(function (l) {
      errorN += l.dN; errorE += l.dE; perimetro += l.distancia;
      sumAbsN += Math.abs(l.dN); sumAbsE += Math.abs(l.dE);
    });
    var errorLineal = Math.hypot(errorN, errorE);

    // 4. compensación lineal
    lados.forEach(function (l) {
      if (datos.metodo === 'brujula') {
        l.corrN = -errorN * l.distancia / perimetro;
        l.corrE = -errorE * l.distancia / perimetro;
      } else {
        l.corrN = sumAbsN > 0 ? -errorN * Math.abs(l.dN) / sumAbsN : 0;
        l.corrE = sumAbsE > 0 ? -errorE * Math.abs(l.dE) / sumAbsE : 0;
      }
      l.dNc = l.dN + l.corrN;
      l.dEc = l.dE + l.corrE;
      l.distanciaCorregida = Math.hypot(l.dNc, l.dEc);
      l.azimutCorregido = angulos.normalizarAzimut(Math.atan2(l.dEc, l.dNc) / RAD);
    });

    // 5. coordenadas y superficie
    var vertices = [{ nombre: nombres[0], n: datos.inicio.n, e: datos.inicio.e }];
    for (var k = 0; k < n - 1; k++) {
      var p = vertices[k];
      vertices.push({ nombre: nombres[k + 1], n: p.n + lados[k].dNc, e: p.e + lados[k].dEc });
    }
    // superficie con coordenadas relativas al primer vértice (evita perder precisión con UTM)
    var doble = 0;
    for (var j = 0; j < n; j++) {
      var a = vertices[j], b = vertices[(j + 1) % n];
      var ae = a.e - vertices[0].e, an = a.n - vertices[0].n, be = b.e - vertices[0].e, bn = b.n - vertices[0].n;
      doble += ae * bn - be * an;
    }

    return {
      sumaAngulos: sumaAngulos,
      sumaTeorica: sumaTeorica,
      sumaExterior: sumaExterior,
      pareceExterior: pareceExterior,
      errorAngular: errorAngular,
      correccionAngular: correccionAngular,
      angulosCorregidos: angulosCorregidos,
      lados: lados,
      errorN: errorN,
      errorE: errorE,
      errorLineal: errorLineal,
      perimetro: perimetro,
      // por debajo de una millonésima de milímetro es solo residuo de redondeo: sin error
      precision: errorLineal > 1e-9 ? perimetro / errorLineal : Infinity,
      vertices: vertices,
      superficie: Math.abs(doble) / 2
    };
  }

  /**
   * Poligonal ligada (sale de un punto conocido y llega a otro conocido) o abierta (sin llegada).
   * Ángulos medidos en cada estación desde la visual atrás a la visual adelante:
   *   'derecha' (horario, como la mayoría de las estaciones): Az(siguiente) = Az(anterior) + 180° + ángulo
   *   'izquierda' (antihorario):                               Az(siguiente) = Az(anterior) + 180° − ángulo
   * @param {{inicio: {n, e}, azimutInicial: number, estaciones: {nombre, angulo?, distancia?}[],
   *          final?: {n, e}, azimutFinal?: number, angulos?: 'derecha'|'izquierda', metodo: 'brujula'|'transito'}} d
   *   azimutInicial: de la referencia atrás al punto de salida. estaciones[0] es el punto de salida y la
   *   última es el punto de llegada; la distancia de cada estación va a la siguiente.
   *   azimutFinal: del punto de llegada a su referencia (si se da, hay cierre angular y se mide el ángulo
   *   en la última estación). final: coordenadas conocidas del punto de llegada (si se da, hay cierre lineal).
   */
  function poligonalLigada(d) {
    var est = d && d.estaciones;
    if (!Array.isArray(est) || est.length < 2) throw new Error('La poligonal necesita al menos 2 estaciones (salida y llegada).');
    if (!d.inicio || !Number.isFinite(d.inicio.n) || !Number.isFinite(d.inicio.e)) throw new Error('Faltan el Norte y el Este del punto de salida.');
    if (!Number.isFinite(d.azimutInicial)) throw new Error('Falta el azimut de salida (de la referencia atrás al punto de salida).');
    if (d.metodo !== 'brujula' && d.metodo !== 'transito') throw new Error('El método de compensación debe ser brújula o tránsito.');
    var n = est.length, s = d.angulos === 'izquierda' ? -1 : 1;
    var conAngular = Number.isFinite(d.azimutFinal);
    var conLineal = !!(d.final && Number.isFinite(d.final.n) && Number.isFinite(d.final.e));
    var nombres = est.map(function (x, i) { return x.nombre != null && String(x.nombre).trim() ? String(x.nombre).trim() : String(i + 1); });
    var medidos = conAngular ? n : n - 1;              // sin azimut final, el ángulo de la llegada no se usa
    for (var i = 0; i < n; i++) {
      if (i < medidos && !(Number.isFinite(est[i].angulo) && est[i].angulo >= 0 && est[i].angulo < 360)) throw new Error('Revisa el ángulo de la estación ' + nombres[i] + '.');
      if (i < n - 1 && !(Number.isFinite(est[i].distancia) && est[i].distancia > 0)) throw new Error('Revisa la distancia de la estación ' + nombres[i] + ' a la siguiente.');
    }

    function corrida(correccion) {
      var az = d.azimutInicial, azs = [];
      for (var k = 0; k < medidos; k++) {
        az = angulos.normalizarAzimut(az + 180 + s * (est[k].angulo + correccion));
        azs.push(az);
      }
      return azs;
    }
    // cierre angular: azimut de llegada calculado − conocido, repartido por igual entre los ángulos
    var errorAngular = null, correccion = 0;
    if (conAngular) {
      var azCalc = corrida(0)[n - 1];
      errorAngular = ((azCalc - d.azimutFinal) % 360 + 540) % 360 - 180;
      correccion = -s * errorAngular / n;
    }
    var azs = corrida(correccion);
    var lados = [], suma = { n: 0, e: 0, abs: { n: 0, e: 0 }, largo: 0 };
    for (i = 0; i < n - 1; i++) {
      var dist = est[i].distancia, az = azs[i];
      var l = { de: nombres[i], a: nombres[i + 1], distancia: dist, azimut: az, dN: dist * Math.cos(az * RAD), dE: dist * Math.sin(az * RAD) };
      suma.n += l.dN; suma.e += l.dE; suma.abs.n += Math.abs(l.dN); suma.abs.e += Math.abs(l.dE); suma.largo += dist;
      lados.push(l);
    }
    var errorN = null, errorE = null, errorLineal = null;
    if (conLineal) {
      errorN = suma.n - (d.final.n - d.inicio.n);
      errorE = suma.e - (d.final.e - d.inicio.e);
      errorLineal = Math.hypot(errorN, errorE);
    }
    lados.forEach(function (l) {
      if (!conLineal) { l.corrN = 0; l.corrE = 0; }
      else if (d.metodo === 'brujula') { l.corrN = -errorN * l.distancia / suma.largo; l.corrE = -errorE * l.distancia / suma.largo; }
      else {
        l.corrN = suma.abs.n > 0 ? -errorN * Math.abs(l.dN) / suma.abs.n : 0;
        l.corrE = suma.abs.e > 0 ? -errorE * Math.abs(l.dE) / suma.abs.e : 0;
      }
      l.dNc = l.dN + l.corrN; l.dEc = l.dE + l.corrE;
      l.distanciaCorregida = Math.hypot(l.dNc, l.dEc);
      l.azimutCorregido = angulos.normalizarAzimut(Math.atan2(l.dEc, l.dNc) / RAD);
    });
    var vertices = [{ nombre: nombres[0], n: d.inicio.n, e: d.inicio.e }];
    lados.forEach(function (l, k) { var p = vertices[k]; vertices.push({ nombre: nombres[k + 1], n: p.n + l.dNc, e: p.e + l.dEc }); });
    if (conLineal) { var ult = vertices[vertices.length - 1]; ult.n = d.final.n; ult.e = d.final.e; } // exacto

    return {
      tipo: conAngular || conLineal ? 'ligada' : 'abierta',
      errorAngular: errorAngular,
      correccionAngular: conAngular ? correccion : null,
      angulosCorregidos: est.slice(0, medidos).map(function (x) { return x.angulo + correccion; }),
      lados: lados,
      errorN: errorN, errorE: errorE, errorLineal: errorLineal,
      perimetro: suma.largo,
      precision: errorLineal == null ? null : errorLineal > 1e-9 ? suma.largo / errorLineal : Infinity,
      vertices: vertices
    };
  }

  return { cerrarPoligonal: cerrarPoligonal, poligonalLigada: poligonalLigada, toleranciaAngular: toleranciaAngular };
});
