/*
 * COGO · Eje horizontal con curvas circulares y espirales (clotoides), como el alineamiento de CivilCAD,
 * Civil 3D o el Manual de Proyecto Geométrico: el eje se da por sus PI (puntos de inflexión) y en cada PI
 * interior se puede poner una curva con su radio y, si lleva, la longitud de la espiral de entrada y de salida
 * (iguales, curva espiral-circular-espiral simétrica).
 *
 * Nombres de los puntos como en los manuales en español: PC y PT en la curva circular simple; TE (tangente-
 * espiral), EC (espiral-circular), CE (circular-espiral) y ET (espiral-tangente) en la curva con espirales.
 *   θe = Le / (2R)                       ángulo de la espiral (rad)
 *   Xe, Ye: coordenadas del EC desde el TE (series de la clotoide, sin redondear)
 *   p = Ye − R(1 − cos θe)               desplazamiento de la curva circular
 *   k = Xe − R sen θe                    abscisa del PC desplazado
 *   Te = (R + p) tan(Δ/2) + k            subtangente (del PI al TE y al ET)
 *   Δc = Δ − 2θe, Lc = R·Δc              la curva circular que queda
 *   Ee = (R + p) / cos(Δ/2) − R          externa
 *
 * alinear(vertices, cadInicial) → eje {inicio, fin, elementos, curvas, notables, quiebres, tramos, puntoEn(cad, d)}
 *   puntoEn: el punto del eje en un cadenamiento, desplazado d a la derecha (+) o a la izquierda (−), con su
 *   azimut. tramos: cuerdas cortas del eje (flecha ≤ 0.5 mm) para buscar dónde cruza las aristas del terreno.
 * El eje que regresa lo usan perfil y secciones (js/cogo/perfiles.js) igual que una polilínea.
 * n = Norte, e = Este; metros; azimuts en grados desde el Norte, en sentido horario. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.alineamiento = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RAD = Math.PI / 180, EPS = 1e-9, FLECHA = 0.0005;

  /**
   * Clotoide desde su origen (radio infinito) a la distancia l, con R·Le = A².
   * x sobre la tangente de entrada, y hacia el lado de la curva, θ = l² / (2 R Le).
   */
  function clotoide(l, R, Le) {
    var th = l * l / (2 * R * Le), x = 0, y = 0;
    // x = l Σ (−1)^n θ^(2n) / ((4n+1)(2n)!),  y = l Σ (−1)^n θ^(2n+1) / ((4n+3)(2n+1)!)
    var tx = 1, ty = th;   // θ^(2n)/(2n)!  y  θ^(2n+1)/(2n+1)!
    for (var n = 0; n < 40; n++) {
      var sx = tx / (4 * n + 1), sy = ty / (4 * n + 3);
      if (n % 2) { x -= sx; y -= sy; } else { x += sx; y += sy; }
      if (Math.abs(sx) < 1e-17 && Math.abs(sy) < 1e-17) break;
      tx *= th * th / ((2 * n + 1) * (2 * n + 2));
      ty *= th * th / ((2 * n + 2) * (2 * n + 3));
    }
    return { x: l * x, y: l * y, theta: th };
  }

  function azimut(a, b) { var z = Math.atan2(b.e - a.e, b.n - a.n) / RAD; return z < 0 ? z + 360 : z; }
  function unitario(az) { return { n: Math.cos(az * RAD), e: Math.sin(az * RAD) }; }
  function norm360(z) { z %= 360; return z < 0 ? z + 360 : z; }

  /** Elementos de la curva en un PI: deflexión Δ (grados, con signo: + a la derecha), radio y espiral. */
  function elementosCurva(delta, R, Le, nombre) {
    var D = Math.abs(delta) * RAD;
    if (!(R > 0)) throw new Error('El radio de la curva en el PI ' + nombre + ' debe ser mayor que cero.');
    if (!(Le >= 0)) throw new Error('La espiral del PI ' + nombre + ' no puede ser negativa.');
    if (D < 1e-10) throw new Error('En el PI ' + nombre + ' el eje no cambia de dirección: quítale la curva.');
    if (Math.abs(Math.abs(delta) - 180) < 1e-9) throw new Error('En el PI ' + nombre + ' el eje regresa sobre sí mismo.');
    var c = { radio: R, espiral: Le, delta: Math.abs(delta), lado: delta > 0 ? 'derecha' : 'izquierda' };
    if (Le > 0) {
      var th = Le / (2 * R), q = clotoide(Le, R, Le);
      if (2 * th > D + 1e-12) throw new Error('En el PI ' + nombre + ' las espirales son demasiado largas para la deflexión (' +
        (Math.abs(delta)).toFixed(4) + '°): acórtalas o aumenta el radio.');
      c.thetaE = th / RAD; c.xe = q.x; c.ye = q.y;
      c.p = q.y - R * (1 - Math.cos(th)); c.k = q.x - R * Math.sin(th);
      c.tangente = (R + c.p) * Math.tan(D / 2) + c.k;
      c.deltaC = Math.max(0, D - 2 * th) / RAD;
      c.externa = (R + c.p) / Math.cos(D / 2) - R;
    } else {
      c.thetaE = 0; c.xe = 0; c.ye = 0; c.p = 0; c.k = 0;
      c.tangente = R * Math.tan(D / 2);
      c.deltaC = D / RAD;
      c.externa = R / Math.cos(D / 2) - R;
      c.cuerda = 2 * R * Math.sin(D / 2);
      c.ordenada = R * (1 - Math.cos(D / 2));
    }
    c.lc = R * c.deltaC * RAD;
    c.largo = c.lc + 2 * Le;
    return c;
  }

  /**
   * @param {{n, e, nombre?, radio?, espiral?}[]} vertices  los PI en orden; radio (y espiral) solo en los interiores
   * @param {number} [cadInicial=0]
   */
  function alinear(vertices, cadInicial) {
    if (!Array.isArray(vertices) || vertices.length < 2) throw new Error('El eje necesita al menos 2 puntos.');
    vertices.forEach(function (v, i) {
      if (!v || !Number.isFinite(v.n) || !Number.isFinite(v.e)) throw new Error('Faltan coordenadas del punto ' + (i + 1) + ' del eje.');
      if (i && Math.hypot(v.n - vertices[i - 1].n, v.e - vertices[i - 1].e) < 1e-6) throw new Error('Hay dos puntos seguidos del eje en el mismo lugar: quita uno.');
    });
    var m = vertices.length, c0 = Number.isFinite(cadInicial) ? cadInicial : 0;
    var nombre = function (i) { return vertices[i].nombre != null ? String(vertices[i].nombre) : String(i + 1); };
    if ((vertices[0].radio > 0) || (vertices[m - 1].radio > 0)) throw new Error('La curva va en un PI intermedio, no en el primero ni en el último punto del eje.');

    // curvas en los PI
    var curvas = [], porPi = Object.create(null);
    for (var i = 1; i < m - 1; i++) {
      var v = vertices[i];
      if (!(v.radio > 0)) { if (v.radio != null && v.radio !== 0 && !(v.radio > 0)) throw new Error('El radio de la curva en el PI ' + nombre(i) + ' debe ser mayor que cero.'); continue; }
      var azIn = azimut(vertices[i - 1], v), azOut = azimut(v, vertices[i + 1]);
      var delta = norm360(azOut - azIn); if (delta > 180) delta -= 360;
      var c = elementosCurva(delta, v.radio, v.espiral > 0 ? v.espiral : 0, nombre(i));
      c.i = i; c.pi = nombre(i); c.n = v.n; c.e = v.e; c.azEntrada = azIn; c.azSalida = azOut; c.s = delta > 0 ? 1 : -1;
      curvas.push(c); porPi[i] = c;
    }
    // que las tangentes alcancen
    for (var j = 0; j < m - 1; j++) {
      var largo = Math.hypot(vertices[j + 1].n - vertices[j].n, vertices[j + 1].e - vertices[j].e);
      var ta = porPi[j] ? porPi[j].tangente : 0, tb = porPi[j + 1] ? porPi[j + 1].tangente : 0;
      if (ta + tb > largo + 1e-6) {
        if (porPi[j] && porPi[j + 1]) throw new Error('Las curvas de los PI ' + nombre(j) + ' y ' + nombre(j + 1) + ' se enciman: entre ellos hay ' + largo.toFixed(3) + ' m y las subtangentes suman ' + (ta + tb).toFixed(3) + ' m.');
        var k = porPi[j] ? j : j + 1;
        throw new Error('La curva del PI ' + nombre(k) + ' no cabe: su subtangente (' + (ta + tb).toFixed(3) + ' m) es más larga que el tramo de ' + largo.toFixed(3) + ' m.');
      }
    }

    // elementos en orden de cadenamiento
    var elementos = [], notables = [], acum = c0, actual = { n: vertices[0].n, e: vertices[0].e };
    function recta(hasta) {
      var L = Math.hypot(hasta.n - actual.n, hasta.e - actual.e);
      if (L > 1e-9) { elementos.push({ tipo: 'recta', inicio: acum, largo: L, p0: actual, az: azimut(actual, hasta) }); acum += L; }
      actual = hasta;
    }
    function notable(nom, c, p) { notables.push({ nombre: nom, pi: c.pi, cad: acum, n: p.n, e: p.e }); }
    for (var q = 1; q < m; q++) {
      var cv = porPi[q];
      if (!cv) { if (q < m - 1) recta({ n: vertices[q].n, e: vertices[q].e }); continue; }   // PI sin curva: el eje pasa por él
      var uIn = unitario(cv.azEntrada), uOut = unitario(cv.azSalida);
      var ini = { n: cv.n - cv.tangente * uIn.n, e: cv.e - cv.tangente * uIn.e };
      var fin = { n: cv.n + cv.tangente * uOut.n, e: cv.e + cv.tangente * uOut.e };
      recta(ini);
      cv.cadPI = acum + cv.tangente;
      var Le = cv.espiral, R = cv.radio, s = cv.s;
      if (Le > 0) {
        cv.te = ini; cv.cadTE = acum; notable('TE', cv, ini);
        elementos.push({ tipo: 'espiral', inicio: acum, largo: Le, origen: ini, az: cv.azEntrada, s: s, R: R, Le: Le, entrada: true, pi: cv.pi });
        acum += Le;
        var ec = puntoElemento(elementos[elementos.length - 1], Le);
        cv.ec = { n: ec.n, e: ec.e }; cv.cadEC = acum; notable('EC', cv, ec);
        if (cv.lc > 1e-12) {
          var ce = { tipo: 'arco', inicio: acum, largo: cv.lc, p0: { n: ec.n, e: ec.e }, az: ec.az, s: s, R: R, pi: cv.pi };
          elementos.push(ce); acum += cv.lc;
        }
        var pce = puntoElemento({ tipo: 'espiral', origen: fin, az: cv.azSalida, s: s, R: R, Le: Le, entrada: false, largo: Le }, 0);
        cv.ce = { n: pce.n, e: pce.e }; cv.cadCE = acum; notable('CE', cv, pce);
        elementos.push({ tipo: 'espiral', inicio: acum, largo: Le, origen: fin, az: cv.azSalida, s: s, R: R, Le: Le, entrada: false, pi: cv.pi });
        acum += Le;
        cv.et = fin; cv.cadET = acum; notable('ET', cv, fin);
      } else {
        cv.pc = ini; cv.cadPC = acum; notable('PC', cv, ini);
        elementos.push({ tipo: 'arco', inicio: acum, largo: cv.lc, p0: ini, az: cv.azEntrada, s: s, R: R, pi: cv.pi });
        acum += cv.lc;
        cv.pt = fin; cv.cadPT = acum; notable('PT', cv, fin);
      }
      actual = fin;
    }
    recta({ n: vertices[m - 1].n, e: vertices[m - 1].e });

    var eje = { inicio: c0, fin: acum, elementos: elementos, curvas: curvas, notables: notables };
    eje.quiebres = elementos.map(function (el) { return el.inicio; });
    eje.puntoEn = function (cad, d) { return puntoEn(eje, cad, d); };
    eje.tramos = cuerdas(eje);
    return eje;
  }

  /** Punto de un elemento a la distancia s desde su inicio: {n, e, az}. */
  function puntoElemento(el, s) {
    if (el.tipo === 'recta') {
      var u = unitario(el.az);
      return { n: el.p0.n + u.n * s, e: el.p0.e + u.e * s, az: el.az };
    }
    if (el.tipo === 'arco') {
      // centro a la derecha (s=+1) o a la izquierda (s=−1) del inicio
      var a0 = el.az * RAD, cn = el.p0.n - el.s * el.R * Math.sin(a0), ce = el.p0.e + el.s * el.R * Math.cos(a0);
      var a = a0 + el.s * s / el.R;
      return { n: cn + el.s * el.R * Math.sin(a), e: ce - el.s * el.R * Math.cos(a), az: norm360(a / RAD) };
    }
    // espiral: la de entrada se mide desde el TE; la de salida, hacia atrás desde el ET
    var l = el.entrada ? s : el.largo - s, k = clotoide(l, el.R, el.Le), t = unitario(el.az);
    var dir = el.entrada ? 1 : -1;
    // derecha de la dirección de avance: (−ue, un)
    return {
      n: el.origen.n + dir * k.x * t.n + el.s * k.y * (-t.e),
      e: el.origen.e + dir * k.x * t.e + el.s * k.y * t.n,
      az: norm360(el.az + dir * el.s * k.theta / RAD)
    };
  }

  function elementoEn(eje, cad) {
    var els = eje.elementos, k = 0;
    while (k < els.length - 1 && cad >= els[k + 1].inicio - EPS) k++;
    return els[k];
  }

  /** Punto del eje en el cadenamiento, desplazado d (+ derecha, − izquierda): {n, e, az, un, ue}. */
  function puntoEn(eje, cad, d) {
    var el = elementoEn(eje, cad);
    var s = Math.min(Math.max(cad - el.inicio, 0), el.largo);
    if (cad < eje.inicio || cad > eje.fin) s = cad - el.inicio;   // fuera del eje: se prolonga la tangente (solo en rectas)
    var p = puntoElemento(el, s), u = unitario(p.az), dd = d || 0;
    return { n: p.n - u.e * dd, e: p.e + u.n * dd, az: p.az, un: u.n, ue: u.e };
  }

  /** Cuerdas del eje: una por recta; en curvas y espirales, cortas para que la flecha no pase de 0.5 mm. */
  function cuerdas(eje) {
    var r = [];
    eje.elementos.forEach(function (el) {
      var n = 1;
      if (el.tipo !== 'recta') n = Math.max(1, Math.ceil(el.largo / Math.sqrt(8 * el.R * FLECHA)));
      for (var i = 0; i < n; i++) {
        var s0 = el.largo * i / n, s1 = el.largo * (i + 1) / n;
        var a = puntoElemento(el, s0), b = puntoElemento(el, s1);
        r.push({ a: { n: a.n, e: a.e }, b: { n: b.n, e: b.e }, inicio: el.inicio + s0, largo: s1 - s0 });
      }
    });
    return r;
  }

  /* ---------- eje por elementos (como lo guardan LandXML y Civil 3D) ---------- */

  function distancia(a, b) { return Math.hypot(b.n - a.n, b.e - a.e); }
  function difAz(a, b) { var d = norm360(b - a); return d > 180 ? d - 360 : d; }

  /** Donde se cortan la recta que pasa por p con azimut azp y la que pasa por q con azimut azq (null si son paralelas). */
  function interseccion(p, azp, q, azq) {
    var u = unitario(azp), v = unitario(azq), den = u.n * v.e - u.e * v.n;
    if (Math.abs(den) < 1e-12) return null;
    var t = ((q.n - p.n) * v.e - (q.e - p.e) * v.n) / den;
    return { n: p.n + t * u.n, e: p.e + t * u.e };
  }

  // nombre del punto donde se juntan dos elementos (como en los manuales y en Civil 3D)
  function nombreUnion(a, b) {
    var ta = a ? a.tipo : null, tb = b ? b.tipo : null;
    if (ta === 'arco' && tb === 'arco') return a.s === b.s ? 'PCC' : 'PRC';
    if (ta === 'espiral' && tb === 'espiral') return 'EE';
    if (tb === 'espiral' && ta !== 'arco') return 'TE';
    if (tb === 'arco' && ta !== 'espiral') return 'PC';
    if (ta === 'espiral' && tb === 'arco') return 'EC';
    if (ta === 'arco' && tb === 'espiral') return 'CE';
    if (ta === 'espiral') return 'ET';
    if (ta === 'arco') return 'PT';
    return null;
  }

  /**
   * Eje a partir de sus elementos en orden (rectas, arcos y espirales clotoides), como vienen en el CoordGeom de
   * LandXML. Admite lo que no cabe en "PI con radio y espiral": curvas compuestas, inversas y espirales distintas.
   * @param {({tipo: 'recta', a, b} | {tipo: 'arco', a, b, centro?, pi?, sentido: 'cw'|'ccw', radio?} |
   *   {tipo: 'espiral', a, b, pi, sentido, largo, rIni, rFin})[]} lista
   *   a, b: inicio y fin {n, e}. sentido 'cw' = gira a la derecha. Espiral: rIni o rFin es Infinity (la que no
   *   lo es, es el radio de la curva); la espiral entre dos radios no se admite.
   * @param {number} [cadInicial=0]
   * @returns el mismo eje que alinear(), con avisos: [texto] (saltos o datos que no cuadran).
   */
  function desdeElementos(lista, cadInicial) {
    if (!Array.isArray(lista) || !lista.length) throw new Error('El eje no tiene elementos.');
    var c0 = Number.isFinite(cadInicial) ? cadInicial : 0, acum = c0, elementos = [], avisos = [];
    function pto(p, que, k) {
      if (!p || !Number.isFinite(p.n) || !Number.isFinite(p.e)) throw new Error('Al elemento ' + (k + 1) + ' del eje le falta ' + que + '.');
      return { n: p.n, e: p.e };
    }
    lista.forEach(function (x, k) {
      var a = pto(x.a, 'el punto de inicio', k), b = pto(x.b, 'el punto final', k), el;
      if (x.tipo === 'recta') {
        var L = distancia(a, b);
        if (L < 1e-9) return;
        el = { tipo: 'recta', largo: L, p0: a, az: azimut(a, b) };
      } else if (x.tipo === 'arco') {
        var s = x.sentido === 'ccw' ? -1 : 1, cen = x.centro, R;
        if (!cen || !Number.isFinite(cen.n)) {
          // sin centro: con el PI y el radio
          var pi = pto(x.pi, 'el centro o el PI de la curva', k);
          R = x.radio;
          if (R > 0) {
            var u0 = unitario(azimut(a, pi));
            cen = { n: a.n - s * R * u0.e, e: a.e + s * R * u0.n };
          } else {
            // sin radio: el centro está donde se cortan las perpendiculares a las tangentes en el inicio y el final
            cen = interseccion(a, azimut(a, pi) + s * 90, b, azimut(pi, b) + s * 90);
            if (!cen) throw new Error('A la curva del elemento ' + (k + 1) + ' le faltan el centro y el radio.');
          }
        }
        R = distancia(cen, a);
        if (!(R > 1e-9)) throw new Error('La curva del elemento ' + (k + 1) + ' tiene radio cero.');
        if (Math.abs(distancia(cen, b) - R) > 0.001) avisos.push('En la curva ' + (k + 1) + ' el inicio y el final no quedan a la misma distancia del centro (' + Math.abs(distancia(cen, b) - R).toFixed(4) + ' m de diferencia).');
        if (x.radio > 0 && Math.abs(x.radio - R) > 0.001) avisos.push('En la curva ' + (k + 1) + ' el radio escrito (' + x.radio + ') no cuadra con el centro (' + R.toFixed(4) + '): se usa el del centro.');
        var aA = azimut(cen, a), aB = azimut(cen, b);
        var barrido = s > 0 ? norm360(aB - aA) : norm360(aA - aB);
        if (barrido < 1e-12) barrido = 360;   // círculo completo
        el = { tipo: 'arco', largo: R * barrido * RAD, p0: a, az: norm360(aA + s * 90), s: s, R: R };
      } else if (x.tipo === 'espiral') {
        var se = x.sentido === 'ccw' ? -1 : 1, piE = pto(x.pi, 'el PI de la espiral', k), Le = x.largo;
        var entrada = !Number.isFinite(x.rIni) && Number.isFinite(x.rFin), salida = Number.isFinite(x.rIni) && !Number.isFinite(x.rFin);
        if (!entrada && !salida) throw new Error('La espiral del elemento ' + (k + 1) + ' va de un radio a otro (o de recta a recta): ese tipo no se puede usar todavía.');
        var Rs = entrada ? x.rFin : x.rIni;
        if (!(Rs > 0) || !(Le > 0)) throw new Error('A la espiral del elemento ' + (k + 1) + ' le falta el largo o el radio.');
        el = entrada ? { tipo: 'espiral', largo: Le, origen: a, az: azimut(a, piE), s: se, R: Rs, Le: Le, entrada: true }
          : { tipo: 'espiral', largo: Le, origen: b, az: azimut(piE, b), s: se, R: Rs, Le: Le, entrada: false };
      } else throw new Error('Elemento ' + (k + 1) + ' del eje de tipo desconocido.');
      el.inicio = acum;
      // ¿el elemento calculado llega al final escrito en el archivo?
      var ini = puntoElemento(el, 0), fin = puntoElemento(el, el.largo);
      var err = Math.max(distancia(ini, a), distancia(fin, b));
      if (err > 0.001) avisos.push('El elemento ' + (k + 1) + ' (' + el.tipo + ') no llega exacto a sus puntos del archivo: ' + err.toFixed(4) + ' m de diferencia.');
      var prev = elementos[elementos.length - 1];
      if (prev) {
        var salto = distancia(puntoElemento(prev, prev.largo), ini);
        if (salto > 0.001) avisos.push('Entre los elementos ' + elementos.length + ' y ' + (elementos.length + 1) + ' el eje tiene un salto de ' + salto.toFixed(4) + ' m.');
      }
      elementos.push(el);
      acum += el.largo;
    });
    if (!elementos.length) throw new Error('El eje no tiene largo.');

    // puntos notables y curvas (cada grupo de elementos curvos entre dos rectas)
    var notables = [], curvas = [], grupo = null;
    function cerrarGrupo() {
      if (!grupo) return;
      var g = grupo.els, f = g[0], l = g[g.length - 1];
      var pA = puntoElemento(f, 0), pB = puntoElemento(l, l.largo);
      var delta = 0;
      g.forEach(function (e) { delta += e.s * (e.tipo === 'arco' ? e.largo / e.R : e.largo / (2 * e.R)) / RAD; });
      var arcos = g.filter(function (e) { return e.tipo === 'arco'; }), esp = g.filter(function (e) { return e.tipo === 'espiral'; });
      var c = { pi: String(curvas.length + 1), delta: Math.abs(delta), lado: delta > 0 ? 'derecha' : 'izquierda',
        radio: Math.min.apply(null, g.map(function (e) { return e.R; })), lc: arcos.reduce(function (t, e) { return t + e.largo; }, 0),
        largo: g.reduce(function (t, e) { return t + e.largo; }, 0), espiral: 0, thetaE: 0, externa: NaN };
      var pi = Math.abs(delta) < 179.999 && Math.abs(delta) > 1e-9 ? interseccion(pA, pA.az, pB, pB.az) : null;
      if (pi) { c.n = pi.n; c.e = pi.e; c.tangente = distancia(pi, pA); c.tangenteSalida = distancia(pi, pB); }
      else { c.tangente = NaN; }
      var simple = g.length === 1 && f.tipo === 'arco';
      var simetrica = esp.length === 2 && f.tipo === 'espiral' && l.tipo === 'espiral' && f.entrada && !l.entrada &&
        Math.abs(f.Le - l.Le) < 1e-6 && Math.abs(f.R - l.R) < 1e-6 && g.length <= 3 && arcos.every(function (e) { return Math.abs(e.R - f.R) < 1e-6; });
      if ((simple || simetrica) && Math.abs(delta) < 179.999) {   // con 180° o más no hay PI ni subtangente
        var tipo = elementosCurva(delta, c.radio, simple ? 0 : f.Le, c.pi);
        ['thetaE', 'xe', 'ye', 'p', 'k', 'externa', 'cuerda', 'ordenada', 'deltaC'].forEach(function (k) { if (tipo[k] != null) c[k] = tipo[k]; });
        c.espiral = simple ? 0 : f.Le;
      } else if (!simple) {
        c.compuesta = true;
        if (esp.length) { c.espiral = f.tipo === 'espiral' ? f.Le : 0; c.espiralSalida = l.tipo === 'espiral' ? l.Le : 0; }
      }
      c.cadPC = grupo.inicio; c.cadPT = grupo.inicio + c.largo;
      if (simetrica) { c.cadTE = f.inicio; c.cadEC = f.inicio + f.Le; c.cadCE = l.inicio; c.cadET = l.inicio + l.Le; }
      grupo.notables.forEach(function (x) { x.pi = c.pi; });
      curvas.push(c);
      grupo = null;
    }
    elementos.forEach(function (el, i) {
      var prev = elementos[i - 1] || null, nom = nombreUnion(prev, el);
      if (el.tipo !== 'recta' && !grupo) grupo = { els: [], inicio: el.inicio, notables: [] };
      if (nom) { var p = puntoElemento(el, 0); var x = { nombre: nom, pi: '', cad: el.inicio, n: p.n, e: p.e }; notables.push(x); if (grupo) grupo.notables.push(x); }
      if (el.tipo === 'recta') cerrarGrupo();
      else grupo.els.push(el);
    });
    var ult = elementos[elementos.length - 1], nomFin = nombreUnion(ult, null);
    if (nomFin) { var pf = puntoElemento(ult, ult.largo); var xf = { nombre: nomFin, pi: '', cad: acum, n: pf.n, e: pf.e }; notables.push(xf); grupo.notables.push(xf); }
    cerrarGrupo();

    var eje = { inicio: c0, fin: acum, elementos: elementos, curvas: curvas, notables: notables, avisos: avisos };
    eje.quiebres = elementos.map(function (el) { return el.inicio; });
    eje.puntoEn = function (cad, d) { return puntoEn(eje, cad, d); };
    eje.tramos = cuerdas(eje);
    return eje;
  }

  /**
   * Geometría de cada elemento del eje para escribirla (LandXML): inicio, fin, centro, PI, sentido y radios.
   * @returns {{tipo, inicio, largo, a, b, centro?, pi?, sentido?, radio?, delta?, rIni?, rFin?}[]}
   */
  function geometria(eje) {
    return eje.elementos.map(function (el) {
      var a = puntoElemento(el, 0), b = puntoElemento(el, el.largo);
      var g = { tipo: el.tipo, inicio: el.inicio, largo: el.largo, a: { n: a.n, e: a.e }, b: { n: b.n, e: b.e } };
      if (el.tipo === 'recta') return g;
      g.sentido = el.s > 0 ? 'cw' : 'ccw';
      if (el.tipo === 'arco') {
        var u = unitario(el.az);
        g.radio = el.R; g.delta = el.largo / el.R / RAD;
        g.centro = { n: a.n - el.s * el.R * u.e, e: a.e + el.s * el.R * u.n };
        if (g.delta < 179.999) { var T = el.R * Math.tan(g.delta * RAD / 2); g.pi = { n: a.n + T * u.n, e: a.e + T * u.e }; }
        return g;
      }
      g.rIni = el.entrada ? Infinity : el.R; g.rFin = el.entrada ? el.R : Infinity;
      g.pi = interseccion(a, a.az, b, b.az);
      return g;
    });
  }

  return { alinear: alinear, desdeElementos: desdeElementos, geometria: geometria, clotoide: clotoide, elementosCurva: elementosCurva, puntoEn: puntoEn };
});
