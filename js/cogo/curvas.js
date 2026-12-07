/*
 * COGO · Curvas
 *   Curva horizontal circular simple: elementos (ST, LC, CL, E, M), cadenamientos de PC y PT,
 *   tabla de trazo por deflexiones y, si se dan tres puntos, coordenadas de PC, PT, centro y estaciones.
 *   Curva vertical parabólica simétrica: PCV, PTV, cotas en la rasante, valor K y punto más alto o bajo.
 *
 * Universal: el dato base es el RADIO. El grado de curvatura cambia según el país y la obra (México:
 * arco de 20 m; EE. UU.: arco o cuerda de 100 ft; otros: cuerda de 30 m…), por eso se indica la
 * definición ('arco' o 'cuerda') y la longitud base. Por omisión: arco de 20 m.
 * Ángulos en grados decimales; distancias en las unidades del usuario (metros normalmente).
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = enNode
    ? fabrica(require('./angulos.js'), require('./inversa.js'))
    : fabrica(raiz.COGO.angulos, raiz.COGO.inversa);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.curvas = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos, inversa) {
  'use strict';

  var RAD = Math.PI / 180;

  /* ---------- grado de curvatura ---------- */

  function opcionesGrado(o) {
    o = o || {};
    var def = o.definicion === 'cuerda' ? 'cuerda' : 'arco';
    var base = Number.isFinite(o.base) && o.base > 0 ? o.base : 20;
    return { definicion: def, base: base };
  }
  /** Radio a partir del grado de curvatura. Arco: R = base·180/(π·G). Cuerda: R = (base/2)/sen(G/2). */
  function radioDeGrado(grado, opciones) {
    var o = opcionesGrado(opciones);
    if (!Number.isFinite(grado) || grado <= 0 || grado >= 180) throw new Error('El grado de curvatura debe ser mayor que 0° y menor que 180°.');
    if (o.definicion === 'arco') return o.base * 180 / (Math.PI * grado);
    return (o.base / 2) / Math.sin(grado / 2 * RAD);
  }
  /** Grado de curvatura a partir del radio, con la misma definición. */
  function gradoDeRadio(radio, opciones) {
    var o = opcionesGrado(opciones);
    if (!Number.isFinite(radio) || radio <= 0) throw new Error('El radio debe ser un número positivo.');
    if (o.definicion === 'arco') return o.base * 180 / (Math.PI * radio);
    if (o.base / 2 > radio) throw new Error('Con ese radio no cabe una cuerda de ' + o.base + '.');
    return 2 * Math.asin(o.base / (2 * radio)) / RAD;
  }
  /** Cuerda de trazo sugerida según el grado (regla de la SCT de México): 20 m, 10 m o 5 m. */
  function cuerdaSugerida(grado) { return grado < 6 ? 20 : grado <= 16 ? 10 : 5; }

  /* ---------- cadenamientos ---------- */

  /**
   * "1+234.56", "K1+234.56", "PK 1+234,56", "km 0+115" o "1234.56" → metros (NaN si no se entiende).
   * base: 1000 (km+m, por omisión) o 100 (estaciones de 100: "12+34.56").
   */
  function leerCadenamiento(texto, base) {
    base = base || 1000;
    var t = String(texto == null ? '' : texto).trim().replace(/^(pk|km|k)\s*/i, '').replace(/,/g, '.');
    var m = /^(-?)(\d+)\+(\d+(?:\.\d+)?)$/.exec(t);
    if (m) {
      var resto = parseFloat(m[3]);
      if (resto >= base) return NaN;
      return (m[1] ? -1 : 1) * (parseInt(m[2], 10) * base + resto);
    }
    return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
  }
  /** Metros → "1+234.56" (o "12+34.56" con base 100), redondeando con acarreo. */
  function formatearCadenamiento(metros, base, decimales) {
    base = base || 1000;
    var d = decimales == null ? 2 : decimales, f = Math.pow(10, d);
    if (!Number.isFinite(metros)) return '';
    var signo = metros < 0 ? '-' : '';
    var v = Math.round(Math.abs(metros) * f);          // en enteros: acarreo exacto
    var porTramo = base * f, tramo = Math.floor(v / porTramo), resto = (v - tramo * porTramo) / f;
    var ancho = String(base - 1).length + (d ? d + 1 : 0);
    var txt = resto.toFixed(d);
    while (txt.length < ancho) txt = '0' + txt;
    return signo + tramo + '+' + txt;
  }

  /* ---------- curva circular simple ---------- */

  /**
   * @param {{delta, radio, cadPI?, cuerda?, grado?: {definicion, base}}} d
   *   delta: deflexión entre tangentes (grados, positiva); cadPI: cadenamiento del PI (por omisión, PC en 0)
   * @returns elementos y tabla de trazo [{cad, nombre, deflexion (grados desde la tangente en el PC), cuerda}]
   */
  function curvaCircular(d) {
    var delta = d.delta, R = d.radio;
    if (!Number.isFinite(delta) || delta <= 0 || delta >= 180) throw new Error('La deflexión Δ debe ser mayor que 0° y menor que 180°.');
    if (!Number.isFinite(R) || R <= 0) throw new Error('El radio debe ser un número positivo.');
    var mitad = delta / 2 * RAD;
    var st = R * Math.tan(mitad), lc = R * delta * RAD;
    var cadPI = Number.isFinite(d.cadPI) ? d.cadPI : st;
    var cadPC = cadPI - st, cadPT = cadPC + lc;
    var cuerda = Number.isFinite(d.cuerda) && d.cuerda > 0 ? d.cuerda : cuerdaSugerida(gradoDeRadio(R));

    var cads = [cadPC];
    for (var k = Math.floor(cadPC / cuerda) + 1; k * cuerda < cadPT - 1e-9; k++) {
      if (k * cuerda > cadPC + 1e-9) cads.push(k * cuerda);
    }
    cads.push(cadPT);
    var tabla = cads.map(function (c, i) {
      var s = c - cadPC, prev = i ? cads[i - 1] : c;
      return {
        cad: c,
        nombre: i === 0 ? 'PC' : i === cads.length - 1 ? 'PT' : '',
        arco: s,
        deflexion: s / (2 * R) / RAD,                    // ángulo desde la tangente de entrada, en el PC
        cuerda: i ? 2 * R * Math.sin((c - prev) / (2 * R)) : 0  // cuerda desde la estación anterior
      };
    });

    return {
      delta: delta, radio: R, grado: gradoDeRadio(R, d.grado),
      st: st, lc: lc, cl: 2 * R * Math.sin(mitad),
      externa: R * (1 / Math.cos(mitad) - 1), ordenadaMedia: R * (1 - Math.cos(mitad)),
      cadPI: cadPI, cadPC: cadPC, cadPT: cadPT, cuerda: cuerda,
      deflexionPorMetro: 90 / (Math.PI * R),
      tabla: tabla
    };
  }

  /**
   * Curva definida por tres puntos: uno atrás sobre la tangente de entrada, el PI y uno adelante sobre la
   * tangente de salida. Agrega sentido, PC, PT, centro y coordenadas de cada estación de la tabla.
   */
  function curvaPorPuntos(d) {
    var e1 = inversa.inversa(d.atras, d.pi), e2 = inversa.inversa(d.pi, d.adelante);
    if (e1.mismoPunto || e2.mismoPunto) throw new Error('Los tres puntos deben ser distintos.');
    var giro = angulos.normalizarAzimut(e2.azimut - e1.azimut);   // 0–360, a la derecha si < 180
    var derecha = giro < 180, delta = derecha ? giro : 360 - giro;
    if (delta < 1e-7 || Math.abs(delta - 180) < 1e-7) throw new Error('Los tres puntos están en línea recta: no hay curva.');
    var c = curvaCircular({ delta: delta, radio: d.radio, cadPI: d.cadPI, cuerda: d.cuerda, grado: d.grado });
    var s = derecha ? 1 : -1, azE = e1.azimut, azS = e2.azimut;
    function desde(p, az, dist) { return { n: p.n + dist * Math.cos(az * RAD), e: p.e + dist * Math.sin(az * RAD) }; }
    c.sentido = derecha ? 'derecha' : 'izquierda';
    c.azEntrada = azE; c.azSalida = azS;
    c.pc = desde(d.pi, azE + 180, c.st);
    c.pt = desde(d.pi, azS, c.st);
    c.centro = desde(c.pc, azE + s * 90, c.radio);
    c.pi = { n: d.pi.n, e: d.pi.e };
    c.tabla.forEach(function (f) {
      // cuerda larga desde el PC hasta la estación, girada la deflexión hacia el lado de la curva
      var p = desde(c.pc, azE + s * f.deflexion, 2 * c.radio * Math.sin(f.deflexion * RAD));
      f.n = p.n; f.e = p.e;
    });
    var ult = c.tabla[c.tabla.length - 1]; ult.n = c.pt.n; ult.e = c.pt.e; // el PT exacto
    return c;
  }

  /* ---------- curva vertical ---------- */

  /**
   * @param {{cadPIV, cotaPIV, p1, p2, longitud, intervalo?}} d  pendientes en % (subida +, bajada −)
   * @returns {{cadPCV, cotaPCV, cadPTV, cotaPTV, diferencia, k, tipo, extremo, tabla}}
   */
  function curvaVertical(d) {
    var L = d.longitud;
    if (![d.cadPIV, d.cotaPIV, d.p1, d.p2].every(Number.isFinite)) throw new Error('Faltan el cadenamiento, la cota o las pendientes.');
    if (!Number.isFinite(L) || L <= 0) throw new Error('La longitud de la curva debe ser un número positivo.');
    if (d.p1 === d.p2) throw new Error('Las dos pendientes son iguales: no hace falta curva.');
    var g1 = d.p1 / 100, g2 = d.p2 / 100, r = (g2 - g1) / (2 * L);
    var cadPCV = d.cadPIV - L / 2, cotaPCV = d.cotaPIV - g1 * L / 2;
    var cadPTV = d.cadPIV + L / 2, cotaPTV = d.cotaPIV + g2 * L / 2;
    function cota(x) { return cotaPCV + g1 * x + r * x * x; }

    var xExt = g1 / (g1 - g2) * L;
    var extremo = xExt > 1e-9 && xExt < L - 1e-9 ? { cad: cadPCV + xExt, cota: cota(xExt) } : null;

    var paso = Number.isFinite(d.intervalo) && d.intervalo > 0 ? d.intervalo : 20;
    var cads = [cadPCV];
    for (var k = Math.floor(cadPCV / paso) + 1; k * paso < cadPTV - 1e-9; k++) cads.push(k * paso);
    cads.push(d.cadPIV, cadPTV);
    cads = cads.sort(function (a, b) { return a - b; })
      .filter(function (c, i, arr) { return i === 0 || Math.abs(c - arr[i - 1]) > 1e-9; });
    var tabla = cads.map(function (c) {
      var x = c - cadPCV;
      return {
        cad: c,
        nombre: Math.abs(c - cadPCV) < 1e-9 ? 'PCV' : Math.abs(c - d.cadPIV) < 1e-9 ? 'PIV' : Math.abs(c - cadPTV) < 1e-9 ? 'PTV' : '',
        cotaTangente: cotaPCV + g1 * x,
        correccion: r * x * x,
        cota: cota(x)
      };
    });
    var diferencia = Math.abs(d.p2 - d.p1);
    return {
      cadPCV: cadPCV, cotaPCV: cotaPCV, cadPTV: cadPTV, cotaPTV: cotaPTV,
      diferencia: diferencia, k: L / diferencia, tipo: g1 > g2 ? 'cresta' : 'columpio',
      extremo: extremo, tabla: tabla
    };
  }

  return {
    radioDeGrado: radioDeGrado, gradoDeRadio: gradoDeRadio, cuerdaSugerida: cuerdaSugerida,
    leerCadenamiento: leerCadenamiento, formatearCadenamiento: formatearCadenamiento,
    curvaCircular: curvaCircular, curvaPorPuntos: curvaPorPuntos, curvaVertical: curvaVertical
  };
});
