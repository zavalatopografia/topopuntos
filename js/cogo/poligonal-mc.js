/*
 * COGO · Ajuste de poligonal por mínimos cuadrados
 * Como los programas de ajuste (STAR*NET, TBC, Columbus): las incógnitas son las coordenadas de los vértices
 * nuevos; cada ángulo y cada distancia medidos es una observación con su peso (precisión del aparato). Se
 * resuelve por Gauss-Newton y da coordenadas ajustadas, sus desviaciones estándar y los residuos de cada medida.
 *   Cerrada: se fija el primer vértice y el azimut del primer lado; entran todos los ángulos y distancias.
 *   Ligada: se fijan los puntos de salida y llegada; los ángulos en ellos amarran a los azimuts de las referencias.
 * Las aproximaciones iniciales salen de la compensación por brújula (js/cogo/poligonal.js).
 * Ángulos en grados decimales; n = Norte, e = Este; metros. Residuos = calculado − medido. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./angulos.js') : raiz.COGO.angulos, enNode ? require('./poligonal.js') : raiz.COGO.poligonal);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.poligonalMC = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos, poligonal) {
  'use strict';

  var RAD = Math.PI / 180, SEG = 3600 / RAD;
  function envolver(x) { x = (x + Math.PI) % (2 * Math.PI); if (x < 0) x += 2 * Math.PI; return x - Math.PI; }

  function resolver(A, b) {
    var n = b.length, M = A.map(function (f, i) { return f.slice().concat([b[i]]); });
    for (var i = 0; i < n; i++) {
      var p = i;
      for (var k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      if (!(Math.abs(M[p][i]) > 1e-300)) return null;
      var t = M[i]; M[i] = M[p]; M[p] = t;
      for (k = i + 1; k < n; k++) { var f = M[k][i] / M[i][i]; for (var j = i; j <= n; j++) M[k][j] -= f * M[i][j]; }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return x;
  }

  /**
   * @param {{tipo: 'cerrada'|'ligada', estaciones: {nombre, angulo, distancia}[], inicio: {n, e}, azimutInicial: number,
   *          sentido?: 'horario'|'antihorario', final?: {n, e}, azimutFinal?: number, angulos?: 'derecha'|'izquierda',
   *          sigmaAngulo?: number, sigmaDistancia?: number, ppm?: number}} d
   *   Los datos son los mismos que para cerrarPoligonal (cerrada) o poligonalLigada (ligada).
   *   sigmaAngulo en segundos (5), sigmaDistancia en metros (0.003) + ppm (2).
   * @returns {{vertices: {nombre, n, e, sigmaN, sigmaE, fijo}[], lados: {de, a, distancia, azimut}[],
   *            residuosAngulos: {estacion, v}[], residuosDistancias: {de, a, v}[], s0, redundancia, iteraciones}}
   *   v de ángulos en segundos, de distancias en metros. sigma y s0 son null si no hay medidas de sobra.
   */
  function ajustePoligonal(d) {
    var sa = (Number.isFinite(d.sigmaAngulo) && d.sigmaAngulo > 0 ? d.sigmaAngulo : 5) / SEG;
    var sd = Number.isFinite(d.sigmaDistancia) && d.sigmaDistancia > 0 ? d.sigmaDistancia : 0.003;
    var ppm = Number.isFinite(d.ppm) && d.ppm >= 0 ? d.ppm : 2;
    var est = d.estaciones || [], cerrada = d.tipo === 'cerrada';
    var aprox, s;
    if (cerrada) {
      aprox = poligonal.cerrarPoligonal({ estaciones: est, inicio: d.inicio, azimutInicial: d.azimutInicial, sentido: d.sentido, metodo: 'brujula' });
      s = d.sentido === 'antihorario' ? 1 : -1;
    } else {
      if (!(d.final && Number.isFinite(d.final.n) && Number.isFinite(d.final.e))) throw new Error('Una poligonal abierta no tiene medidas de sobra: no hay nada que ajustar.');
      aprox = poligonal.poligonalLigada({ estaciones: est, inicio: d.inicio, azimutInicial: d.azimutInicial, final: d.final, azimutFinal: d.azimutFinal, angulos: d.angulos, metodo: 'brujula' });
      s = d.angulos === 'izquierda' ? -1 : 1;
    }
    var V = aprox.vertices, n = V.length;
    if (!cerrada && n < 3) throw new Error('No hay vértices nuevos que ajustar entre la salida y la llegada.');
    var o = { n: V[0].n, e: V[0].e };
    // posición relativa de cada vértice; libre[i] = índice de su Norte en las incógnitas (o −1 si es fijo)
    var P = V.map(function (v) { return { n: v.n - o.n, e: v.e - o.e }; });
    var libre = V.map(function (_, i) { return cerrada ? (i === 0 ? -1 : 0) : (i === 0 || i === n - 1 ? -1 : 0); });
    var m = 0; libre.forEach(function (_, i) { if (libre[i] === 0) { libre[i] = m; m += 2; } });

    // observaciones
    var obs = [];
    function ang(k, b, f, valor) { obs.push({ tipo: 'ang', k: k, b: b, f: f, valor: valor * RAD, sigma: sa, estacion: V[k].nombre }); }
    // factor: para pasar el residuo del azimut al del ángulo medido en esa estación
    function azi(i, j, valor, sigma, estacion, factor) { obs.push({ tipo: 'az', i: i, j: j, valor: angulos.normalizarAzimut(valor) * RAD, sigma: sigma, estacion: estacion, factor: factor }); }
    function dist(i, j, valor) { obs.push({ tipo: 'dist', i: i, j: j, valor: valor, sigma: sd + ppm * 1e-6 * valor }); }
    if (cerrada) {
      for (var k = 0; k < n; k++) ang(k, (k - 1 + n) % n, (k + 1) % n, est[k].angulo);
      for (k = 0; k < n; k++) dist(k, (k + 1) % n, est[k].distancia);
      azi(0, 1, d.azimutInicial, sa / 1000, null, 0);   // el azimut del primer lado se deja fijo
    } else {
      azi(0, 1, d.azimutInicial + 180 + s * est[0].angulo, sa, V[0].nombre, s);      // ángulo en la salida
      for (k = 1; k < n - 1; k++) ang(k, k - 1, k + 1, est[k].angulo);
      if (Number.isFinite(d.azimutFinal)) azi(n - 1, n - 2, d.azimutFinal - s * est[n - 1].angulo, sa, V[n - 1].nombre, -s); // ángulo en la llegada
      for (k = 0; k < n - 1; k++) dist(k, k + 1, est[k].distancia);
    }

    function azimut(a, b) { return Math.atan2(P[b].e - P[a].e, P[b].n - P[a].n); }
    // derivadas del azimut a→b respecto a N y E de a y de b
    function dAz(a, b) {
      var dN = P[b].n - P[a].n, dE = P[b].e - P[a].e, q = dN * dN + dE * dE;
      return { an: dE / q, ae: -dN / q, bn: -dE / q, be: dN / q };
    }
    function sumar(fila, i, cn, ce) { if (libre[i] >= 0) { fila[libre[i]] += cn; fila[libre[i] + 1] += ce; } }
    var Nm, iter = 0, listo = false, filas;
    function armar() {
      filas = obs.map(function (ob) {
        var fila = new Array(m).fill(0), calc;
        if (ob.tipo === 'dist') {
          var dN = P[ob.j].n - P[ob.i].n, dE = P[ob.j].e - P[ob.i].e, L = Math.hypot(dN, dE);
          sumar(fila, ob.i, -dN / L, -dE / L); sumar(fila, ob.j, dN / L, dE / L);
          calc = L - ob.valor;
        } else if (ob.tipo === 'az') {
          var g = dAz(ob.i, ob.j);
          sumar(fila, ob.i, g.an, g.ae); sumar(fila, ob.j, g.bn, g.be);
          calc = envolver(azimut(ob.i, ob.j) - ob.valor);
        } else {
          var gf = dAz(ob.k, ob.f), gb = dAz(ob.k, ob.b);
          sumar(fila, ob.k, s * (gf.an - gb.an), s * (gf.ae - gb.ae));
          sumar(fila, ob.f, s * gf.bn, s * gf.be);
          sumar(fila, ob.b, -s * gb.bn, -s * gb.be);
          calc = envolver(s * (azimut(ob.k, ob.f) - azimut(ob.k, ob.b)) - ob.valor);
        }
        return { a: fila, v: calc, p: 1 / (ob.sigma * ob.sigma), ob: ob };
      });
      Nm = []; var u = [];
      for (var r = 0; r < m; r++) { Nm.push(new Array(m).fill(0)); u.push(0); }
      filas.forEach(function (f) {
        for (var r = 0; r < m; r++) {
          if (!f.a[r]) continue;
          u[r] -= f.a[r] * f.p * f.v;
          for (var c = 0; c < m; c++) Nm[r][c] += f.a[r] * f.p * f.a[c];
        }
      });
      return u;
    }
    while (iter < 50) {
      iter++;
      var u = armar(), dx = resolver(Nm, u);
      if (!dx || !dx.every(Number.isFinite)) break;
      V.forEach(function (_, i) { if (libre[i] >= 0) { P[i].n += dx[libre[i]]; P[i].e += dx[libre[i] + 1]; } });
      if (Math.max.apply(null, dx.map(Math.abs)) < 1e-11) { listo = true; armar(); break; }
    }
    if (!listo) throw new Error('El ajuste no converge: revisa los ángulos y las distancias (algún dato está muy mal).');

    var vpv = filas.reduce(function (t, f) { return t + f.p * f.v * f.v; }, 0);
    var redundancia = filas.length - m;
    var s0 = redundancia > 0 ? Math.sqrt(vpv / redundancia) : null;
    var Q = [];
    for (var i = 0; i < m; i++) { var e = new Array(m).fill(0); e[i] = 1; Q.push(resolver(Nm, e)); }
    var vertices = V.map(function (v, i) {
      var fijo = libre[i] < 0;
      return { nombre: v.nombre, n: o.n + P[i].n, e: o.e + P[i].e, fijo: fijo,
        sigmaN: fijo || s0 == null ? null : s0 * Math.sqrt(Q[libre[i]][libre[i]]),
        sigmaE: fijo || s0 == null ? null : s0 * Math.sqrt(Q[libre[i] + 1][libre[i] + 1]) };
    });
    if (!cerrada) { vertices[n - 1].n = d.final.n; vertices[n - 1].e = d.final.e; }
    vertices[0].n = d.inicio.n; vertices[0].e = d.inicio.e;
    var lados = [], nl = cerrada ? n : n - 1;
    for (k = 0; k < nl; k++) {
      var a = k, b = (k + 1) % n;
      lados.push({ de: V[a].nombre, a: V[b].nombre, distancia: Math.hypot(P[b].n - P[a].n, P[b].e - P[a].e),
        azimut: angulos.normalizarAzimut(azimut(a, b) / RAD) });
    }
    var residuosAngulos = filas.filter(function (f) { return f.ob.tipo === 'ang' || (f.ob.tipo === 'az' && f.ob.estacion); })
      .map(function (f) { return { estacion: f.ob.estacion, v: f.v * SEG * (f.ob.tipo === 'az' ? f.ob.factor : 1) }; });
    var residuosDistancias = filas.filter(function (f) { return f.ob.tipo === 'dist'; })
      .map(function (f) { return { de: V[f.ob.i].nombre, a: V[f.ob.j].nombre, v: f.v }; });
    var superficie = null;
    if (cerrada) {
      var doble = 0;
      for (k = 0; k < n; k++) { var A = P[k], B = P[(k + 1) % n]; doble += A.e * B.n - B.e * A.n; }
      superficie = Math.abs(doble) / 2;
    }
    return { vertices: vertices, lados: lados, residuosAngulos: residuosAngulos, residuosDistancias: residuosDistancias,
      s0: s0, redundancia: redundancia, iteraciones: iter, superficie: superficie };
  }

  return { ajustePoligonal: ajustePoligonal };
});
