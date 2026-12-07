/*
 * COGO · Estación libre (intersección inversa)
 *   estacionLibre: coordenadas de la estación, orientación del círculo horizontal y, si se pide, factor de
 *     escala, por mínimos cuadrados con lecturas horizontales (Hz) a 2 o más puntos conocidos, con o sin
 *     distancia. Igual que la "Estación libre" / "Resection" de las estaciones totales: pesa cada medida
 *     con la precisión del aparato y da los residuos de cada punto.
 *     Elevación: promedio de la nivelación trigonométrica a cada punto con elevación, con corrección por
 *     curvatura y refracción (k = 0.13, R = 6 378 km, los valores que usan las estaciones Leica).
 *   pothenot: el problema clásico de los tres puntos con solo ángulos (fórmula de Tienstra).
 *
 * Convención: n = Norte (Y), e = Este (X); ángulos en grados decimales.
 *   Hz: lectura del círculo horizontal (crece en sentido horario). Orientación: azimut del cero del círculo,
 *   así que azimut a un punto = Hz + orientación.
 *   v: ángulo cenital (90° = horizontal). Residuos = calculado − medido.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica(
    typeof module === 'object' && module.exports ? require('./angulos.js') : raiz.COGO.angulos
  );
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.estacionLibre = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos) {
  'use strict';

  var RAD = Math.PI / 180;
  var SEG = 3600 / RAD;            // radianes → segundos de arco
  var RADIO_TIERRA = 6378000, K_REFRACCION = 0.13;
  var CIRCULO_PELIGROSO = 0.001;   // la estación a menos de 0.1 % del radio: no se puede resolver
  var CERCA_CIRCULO = 0.05;        // a menos de 5 %: se calcula pero se avisa

  function norm(x) { x %= 2 * Math.PI; return x < 0 ? x + 2 * Math.PI : x; }
  function envolver(x) { return norm(x + Math.PI) - Math.PI; } // a (−π, π]
  function az(a, b) { return Math.atan2(b.e - a.e, b.n - a.n); }

  /**
   * Problema de los tres puntos (Pothenot) por la fórmula de Tienstra.
   * @param {{n, e}} a @param {{n, e}} b @param {{n, e}} c  puntos conocidos
   * @param {number} hzA @param {number} hzB @param {number} hzC  lecturas horizontales a cada uno (grados)
   * @returns {{n, e}} la estación (NaN si está sobre el círculo de los tres puntos)
   */
  function pothenot(a, b, c, hzA, hzB, hzC) {
    var rA = hzA * RAD, rB = hzB * RAD, rC = hzC * RAD;
    // la fórmula pide el triángulo en sentido horario (en planta, Norte arriba)
    if ((b.e - a.e) * (c.n - a.n) - (b.n - a.n) * (c.e - a.e) > 0) { var t = b; b = c; c = t; t = rB; rB = rC; rC = t; }
    function interior(p, q, r) { var x = norm(az(p, r) - az(p, q)); return x > Math.PI ? 2 * Math.PI - x : x; }
    function cot(x) { return Math.cos(x) / Math.sin(x); }
    var d1 = cot(interior(a, b, c)) - cot(norm(rC - rB));
    var d2 = cot(interior(b, c, a)) - cot(norm(rA - rC));
    var d3 = cot(interior(c, a, b)) - cot(norm(rB - rA));
    // sobre el círculo de los tres puntos los tres denominadores se hacen cero: cualquier punto del arco sirve
    if (Math.max(Math.abs(d1), Math.abs(d2), Math.abs(d3)) < 1e-9) return { n: NaN, e: NaN };
    var k1 = 1 / d1, k2 = 1 / d2, k3 = 1 / d3;
    var s = k1 + k2 + k3;
    return { n: (k1 * a.n + k2 * b.n + k3 * c.n) / s, e: (k1 * a.e + k2 * b.e + k3 * c.e) / s };
  }

  /** Qué tan lejos está p del círculo que pasa por a, b, c (fracción del radio; Infinity si están en línea). */
  function distanciaAlCirculo(a, b, c, p) {
    var d = 2 * (a.e * (b.n - c.n) + b.e * (c.n - a.n) + c.e * (a.n - b.n));
    if (Math.abs(d) < 1e-12) return Infinity;
    var a2 = a.e * a.e + a.n * a.n, b2 = b.e * b.e + b.n * b.n, c2 = c.e * c.e + c.n * c.n;
    var ce = (a2 * (b.n - c.n) + b2 * (c.n - a.n) + c2 * (a.n - b.n)) / d;
    var cn = (a2 * (c.e - b.e) + b2 * (a.e - c.e) + c2 * (b.e - a.e)) / d;
    var r = Math.hypot(a.e - ce, a.n - cn);
    return Math.abs(Math.hypot(p.e - ce, p.n - cn) - r) / r;
  }

  /** Resuelve A·x = b (A cuadrada, chica) por eliminación de Gauss con pivoteo. null si es singular. */
  function resolver(A, b) {
    var n = b.length, M = A.map(function (f, i) { return f.slice().concat([b[i]]); });
    for (var i = 0; i < n; i++) {
      var p = i;
      for (var k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      if (!(Math.abs(M[p][i]) > 1e-300)) return null;
      var t = M[i]; M[i] = M[p]; M[p] = t;
      for (k = i + 1; k < n; k++) {
        var f = M[k][i] / M[i][i];
        for (var j = i; j <= n; j++) M[k][j] -= f * M[i][j];
      }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) {
      var s = M[i][n];
      for (j = i + 1; j < n; j++) s -= M[i][j] * x[j];
      x[i] = s / M[i][i];
    }
    return x;
  }

  /**
   * @param {{observaciones: {nombre, n, e, z?, hz, dh?, di?, v?, hr?}[], hi?: number, escala?: boolean,
   *          sigmaAngulo?: number, sigmaDistancia?: number, ppm?: number, k?: number}} d
   *   hz: lectura horizontal (grados). dh: distancia horizontal; o di (inclinada) con v (cenital).
   *   hi: altura del aparato; hr: altura del prisma (las dos hacen falta para la elevación).
   *   sigmaAngulo en segundos (3 por omisión), sigmaDistancia en metros (0.002) + ppm (2).
   *   escala: true = también calcula el factor de escala (distancia de coordenadas / distancia medida).
   * @returns {{n, e, z, orientacion, escala, s0, sigmaN, sigmaE, sigmaOrientacion, sigmaZ, redundancia,
   *            residuos: {nombre, hz, lateral, dh, z}[], cercaCirculoPeligroso, iteraciones}}
   *   residuos: hz en segundos; lateral, dh y z en metros (null si no hubo esa medida).
   */
  function estacionLibre(d) {
    var obs = (d && d.observaciones) || [];
    if (obs.length < 2) throw new Error('Se necesitan al menos 2 puntos conocidos.');
    var k = Number.isFinite(d.k) ? d.k : K_REFRACCION;
    var sa = (Number.isFinite(d.sigmaAngulo) && d.sigmaAngulo > 0 ? d.sigmaAngulo : 3) / SEG;
    var sd = Number.isFinite(d.sigmaDistancia) && d.sigmaDistancia > 0 ? d.sigmaDistancia : 0.002;
    var ppm = Number.isFinite(d.ppm) && d.ppm >= 0 ? d.ppm : 2;
    var conEscala = !!d.escala;

    // preparar: coordenadas relativas al primer punto (para no perder decimales con UTM)
    var o0 = obs[0];
    var P = obs.map(function (o, i) {
      var nom = o.nombre != null && String(o.nombre).trim() ? String(o.nombre).trim() : String(i + 1);
      if (!Number.isFinite(o.n) || !Number.isFinite(o.e)) throw new Error('Faltan el Norte y el Este del punto ' + nom + '.');
      if (!Number.isFinite(o.hz)) throw new Error('Falta la lectura horizontal (Hz) al punto ' + nom + '.');
      var dh = o.dh, dz = null;
      var conV = Number.isFinite(o.v) && o.v > 0 && o.v < 180;
      if (!Number.isFinite(dh) && Number.isFinite(o.di)) {
        if (!conV) throw new Error('Para usar la distancia inclinada al punto ' + nom + ' falta el ángulo vertical (cenital).');
        dh = o.di * Math.sin(o.v * RAD);
      }
      if (Number.isFinite(dh) && !(dh > 0)) throw new Error('Revisa la distancia al punto ' + nom + '.');
      if (Number.isFinite(dh) && conV) {
        var vertical = Number.isFinite(o.di) && !Number.isFinite(o.dh) ? o.di * Math.cos(o.v * RAD) : dh / Math.tan(o.v * RAD);
        dz = vertical + (1 - k) * dh * dh / (2 * RADIO_TIERRA);
      }
      return { nombre: nom, n: o.n - o0.n, e: o.e - o0.e, z: o.z, hr: o.hr, hz: norm(o.hz * RAD), dh: Number.isFinite(dh) ? dh : null, dz: dz };
    });
    for (var i = 0; i < P.length; i++) {
      for (var j = i + 1; j < P.length; j++) {
        if (Math.hypot(P[i].n - P[j].n, P[i].e - P[j].e) < 0.001) throw new Error('Los puntos ' + P[i].nombre + ' y ' + P[j].nombre + ' están en el mismo lugar. Usa puntos distintos.');
      }
    }
    var conD = P.filter(function (p) { return p.dh != null; });
    if (conD.length < 2 && P.length < 3) throw new Error('Con solo ángulos se necesitan al menos 3 puntos conocidos; con distancias, al menos 2.');
    if (conEscala && conD.length < 2) throw new Error('Para calcular el factor de escala se necesitan distancias a al menos 2 puntos.');

    // aproximación inicial
    var x, cercaCirculo = false;
    if (conD.length >= 2) {
      // con los dos puntos con distancia más separados: la figura medida se gira sobre la conocida
      var mejor = null;
      for (i = 0; i < conD.length; i++) for (j = i + 1; j < conD.length; j++) {
        var sep = Math.hypot(conD[i].n - conD[j].n, conD[i].e - conD[j].e);
        if (!mejor || sep > mejor.sep) mejor = { a: conD[i], b: conD[j], sep: sep };
      }
      var la = { n: mejor.a.dh * Math.cos(mejor.a.hz), e: mejor.a.dh * Math.sin(mejor.a.hz) };
      var lb = { n: mejor.b.dh * Math.cos(mejor.b.hz), e: mejor.b.dh * Math.sin(mejor.b.hz) };
      var rot = az(mejor.a, mejor.b) - az(la, lb);
      x = [mejor.a.n - (la.n * Math.cos(rot) - la.e * Math.sin(rot)), mejor.a.e - (la.n * Math.sin(rot) + la.e * Math.cos(rot)), norm(rot)];
    } else {
      // solo ángulos (o una sola distancia): Pothenot con el trío de mejor figura
      var trio = null, lim = Math.min(P.length, 8);
      for (var a = 0; a < lim; a++) for (var b = a + 1; b < lim; b++) for (var c = b + 1; c < lim; c++) {
        var s = pothenot(P[a], P[b], P[c], P[a].hz / RAD, P[b].hz / RAD, P[c].hz / RAD);
        if (!Number.isFinite(s.n) || !Number.isFinite(s.e)) continue;
        var dist = distanciaAlCirculo(P[a], P[b], P[c], s);
        if (!trio || dist > trio.dist) trio = { s: s, dist: dist };
      }
      if (!trio || trio.dist < CIRCULO_PELIGROSO) {
        throw new Error('No se puede calcular: la estación está sobre el círculo que pasa por los puntos visados (círculo peligroso). Visa otro punto que no esté en ese círculo o mide distancias.');
      }
      cercaCirculo = conD.length === 0 && trio.dist < CERCA_CIRCULO;
      x = [trio.s.n, trio.s.e, norm(az(trio.s, P[0]) - P[0].hz)];
    }
    if (conEscala) x.push(1);

    // Gauss-Newton: incógnitas N, E, orientación (rad) y, si se pide, la escala
    var m = x.length, filas, iter = 0, Nm, listo = false;
    function armar(x) {
      filas = [];
      P.forEach(function (p) {
        var dN = p.n - x[0], dE = p.e - x[1], d2 = dN * dN + dE * dE, dd = Math.sqrt(d2);
        var calc = Math.atan2(dE, dN) - x[2];
        var fila = [dE / d2, -dN / d2, -1];
        if (conEscala) fila.push(0);
        filas.push({ tipo: 'hz', p: p, a: fila, v: envolver(calc - p.hz), peso: 1 / (sa * sa), d: dd });
        if (p.dh != null) {
          var esc = conEscala ? x[3] : 1;
          var fd = [-dN / dd / esc, -dE / dd / esc, 0];
          if (conEscala) fd.push(-dd / (esc * esc));
          var sig = sd + ppm * 1e-6 * p.dh;
          filas.push({ tipo: 'dh', p: p, a: fd, v: dd / esc - p.dh, peso: 1 / (sig * sig) });
        }
      });
      Nm = []; var u = [];
      for (var r = 0; r < m; r++) {
        Nm.push(new Array(m).fill(0)); u.push(0);
      }
      filas.forEach(function (f) {
        for (var r = 0; r < m; r++) {
          u[r] -= f.a[r] * f.peso * f.v;
          for (var q = 0; q < m; q++) Nm[r][q] += f.a[r] * f.peso * f.a[q];
        }
      });
      return u;
    }
    while (iter < 50) {
      iter++;
      var u = armar(x);
      var dx = resolver(Nm, u);
      if (!dx || !dx.every(Number.isFinite)) break;
      for (i = 0; i < m; i++) x[i] += dx[i];
      if (Math.max.apply(null, dx.map(Math.abs)) < 1e-11) { listo = true; armar(x); break; }
    }
    if (!listo) {
      throw new Error('No se pudo calcular la estación: revisa las lecturas y las coordenadas de los puntos visados' +
        (conD.length ? '.' : ' (o mide distancias: con solo ángulos la figura puede ser débil).'));
    }

    // precisión
    var vpv = filas.reduce(function (t, f) { return t + f.peso * f.v * f.v; }, 0);
    var redundancia = filas.length - m;
    var s0 = redundancia > 0 ? Math.sqrt(vpv / redundancia) : null;
    var Q = [];
    for (i = 0; i < m; i++) { var e = new Array(m).fill(0); e[i] = 1; Q.push(resolver(Nm, e)); }
    var sigma = function (i) { return s0 == null ? null : s0 * Math.sqrt(Q[i][i]); };

    // elevación: promedio de la nivelación trigonométrica a cada punto con elevación
    var hi = d.hi, alturas = [];
    P.forEach(function (p) {
      if (Number.isFinite(hi) && Number.isFinite(p.z) && Number.isFinite(p.hr) && p.dz != null) alturas.push({ p: p, z: p.z + p.hr - hi - p.dz });
    });
    var z = null, sigmaZ = null;
    if (alturas.length) {
      var zr = alturas[0].z, suma = 0;
      alturas.forEach(function (h) { suma += h.z - zr; });
      z = zr + suma / alturas.length;
      if (alturas.length > 1) {
        var sc = alturas.reduce(function (t, h) { return t + (h.z - z) * (h.z - z); }, 0);
        sigmaZ = Math.sqrt(sc / (alturas.length - 1) / alturas.length);
      }
    }

    var residuos = P.map(function (p) {
      var fh = filas.filter(function (f) { return f.p === p && f.tipo === 'hz'; })[0];
      var fd = filas.filter(function (f) { return f.p === p && f.tipo === 'dh'; })[0];
      var al = alturas.filter(function (h) { return h.p === p; })[0];
      return { nombre: p.nombre, hz: fh.v * SEG, lateral: fh.v * fh.d, dh: fd ? fd.v : null, z: al ? z - al.z : null };
    });

    return {
      n: o0.n + x[0], e: o0.e + x[1], z: z,
      orientacion: angulos.normalizarAzimut(x[2] / RAD),
      escala: conEscala ? x[3] : 1,
      s0: s0, redundancia: redundancia,
      sigmaN: sigma(0), sigmaE: sigma(1), sigmaOrientacion: s0 == null ? null : sigma(2) * SEG, sigmaZ: sigmaZ,
      residuos: residuos,
      cercaCirculoPeligroso: cercaCirculo,
      iteraciones: iter
    };
  }

  return { estacionLibre: estacionLibre, pothenot: pothenot };
});
