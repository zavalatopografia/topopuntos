/*
 * COGO · Perfiles y secciones transversales (como el módulo de caminos de CivilCAD o Carlson Road)
 *   perfil: el terreno a lo largo de un eje (polilínea, o con curvas de js/cogo/alineamiento.js), en cada estación del intervalo, en los vértices
 *     y donde el eje cruza una arista del TIN (así el perfil quiebra donde quiebra el terreno).
 *   rasante: elevación del proyecto con PIV (cadenamiento, elevación) y curvas verticales parabólicas
 *     simétricas de la longitud indicada en cada PIV.
 *   seccion: el terreno perpendicular al eje en un cadenamiento (izquierda negativa, derecha positiva).
 *   seccionProyecto: la sección tipo (semianchos, bombeo, cunetas, capas del pavimento, taludes de corte y de
 *     terraplén) puesta en la rasante, sus chaflanes (donde el talud toca el terreno) y las áreas de corte y de terraplén (exactas
 *     entre las dos líneas quebradas).
 *   volumenes: por el promedio de áreas extremas (semisuma de áreas × distancia), con la ordenada de la curva
 *     masa (corte × abundamiento − terraplén).
 *   dxfPerfilSecciones: el perfil (con exageración vertical y su guitarra de datos) y las secciones en
 *     cuadrícula, en DXF R12, como los dibuja CivilCAD.
 *
 * El terreno es un objeto {z(n, e) → elevación o null, cortes(a, b) → [t…]} (cortes: dónde el segmento a→b
 * cruza las aristas del terreno, de 0 a 1). terrenoDeTin(sup) lo arma con la superficie de js/cogo/superficie.js.
 * n = Norte, e = Este, z = elevación; metros. Pendientes en %. Taludes como horizontal por 1 vertical (1.5 = 1.5:1).
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = enNode ? fabrica(require('./superficie.js'), require('./curvas.js')) : fabrica(raiz.COGO.superficie, raiz.COGO.curvas);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.perfiles = modulo; }
})(typeof self !== 'undefined' ? self : this, function (S, CV) {
  'use strict';

  // menor y mayor de una lista (Math.min.apply truena con listas de más de ~120 000 datos)
  function menor(a) { var m = Infinity; for (var i = 0; i < a.length; i++) m = Math.min(m, a[i]); return m; }
  function mayor(a) { var m = -Infinity; for (var i = 0; i < a.length; i++) m = Math.max(m, a[i]); return m; }

  var EPS = 1e-9, MAX_ESTACIONES = 20000;

  function numero(v, que) { if (!Number.isFinite(v)) throw new Error('Falta ' + que + '.'); return v; }

  /* ---------- terreno ---------- */

  /** Terreno a partir de la superficie (TIN) de js/cogo/superficie.js. */
  function terrenoDeTin(sup) {
    if (!sup || !sup.tri || !sup.tri.length) throw new Error('No hay superficie: hacen falta al menos 3 puntos con elevación.');
    var aristas = [], vistas = Object.create(null);
    sup.tri.forEach(function (t) {
      [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]].forEach(function (a) {
        var k = a[0] < a[1] ? a[0] + ',' + a[1] : a[1] + ',' + a[0];
        if (!vistas[k]) { vistas[k] = 1; aristas.push(a); }
      });
    });
    return {
      z: function (n, e) { return S.elevacionEn(sup, n, e); },
      cortes: function (a, b) {
        var ax = a.e - sup.o.e, ay = a.n - sup.o.n, bx = b.e - sup.o.e, by = b.n - sup.o.n;
        var dx = bx - ax, dy = by - ay, r = [];
        var minX = Math.min(ax, bx), maxX = Math.max(ax, bx), minY = Math.min(ay, by), maxY = Math.max(ay, by);
        aristas.forEach(function (ar) {
          var P = sup.pts[ar[0]], Q = sup.pts[ar[1]];
          if (Math.max(P.x, Q.x) < minX || Math.min(P.x, Q.x) > maxX || Math.max(P.y, Q.y) < minY || Math.min(P.y, Q.y) > maxY) return;
          var ex = Q.x - P.x, ey = Q.y - P.y, den = dx * ey - dy * ex;
          if (Math.abs(den) < 1e-14) return;
          var t = ((P.x - ax) * ey - (P.y - ay) * ex) / den, u = ((P.x - ax) * dy - (P.y - ay) * dx) / den;
          if (t > EPS && t < 1 - EPS && u >= -EPS && u <= 1 + EPS) r.push(t);
        });
        return r;
      }
    };
  }

  /** Puntos del terreno sobre el segmento a→b: [{t, z}] en orden, con los extremos y los cruces de aristas. */
  function sobreSegmento(terreno, a, b) {
    var ts = [0, 1].concat(terreno.cortes ? terreno.cortes(a, b) : []).sort(function (x, y) { return x - y; });
    var r = [];
    ts.forEach(function (t) {
      if (r.length && t - r[r.length - 1].t < 1e-9) return;
      var z = terreno.z(a.n + (b.n - a.n) * t, a.e + (b.e - a.e) * t);
      r.push({ t: t, z: z == null ? null : z });
    });
    return r;
  }

  /* ---------- eje ---------- */

  /**
   * El eje como polilínea de puntos. Si ya viene armado (por ejemplo con curvas, de js/cogo/alineamiento.js:
   * {inicio, fin, tramos, quiebres, puntoEn}), se usa tal cual.
   */
  function prepararEje(vertices, cadInicial) {
    if (vertices && vertices.tramos && Number.isFinite(vertices.inicio)) return vertices;
    if (!Array.isArray(vertices) || vertices.length < 2) throw new Error('El eje necesita al menos 2 puntos.');
    var c0 = Number.isFinite(cadInicial) ? cadInicial : 0, tramos = [], acum = c0;
    for (var i = 0; i < vertices.length - 1; i++) {
      var a = vertices[i], b = vertices[i + 1];
      if (!a || !b || ![a.n, a.e, b.n, b.e].every(Number.isFinite)) throw new Error('Faltan coordenadas de un punto del eje.');
      var L = Math.hypot(b.n - a.n, b.e - a.e);
      if (L < 1e-6) throw new Error('Hay dos puntos seguidos del eje en el mismo lugar: quita uno.');
      tramos.push({ a: a, b: b, largo: L, inicio: acum, un: (b.n - a.n) / L, ue: (b.e - a.e) / L });
      acum += L;
    }
    return { tramos: tramos, inicio: c0, fin: acum };
  }
  function tramoEn(eje, cad) {
    var k = 0;
    while (k < eje.tramos.length - 1 && cad >= eje.tramos[k + 1].inicio - EPS) k++;
    return eje.tramos[k];
  }
  /** Punto del eje en un cadenamiento, desplazado d a la derecha (+) o a la izquierda (−). */
  function puntoEje(eje, cad, d) {
    if (eje.puntoEn) return eje.puntoEn(cad, d);
    var t = tramoEn(eje, cad), s = cad - t.inicio, dd = d || 0;
    return { n: t.a.n + t.un * s - t.ue * dd, e: t.a.e + t.ue * s + t.un * dd, un: t.un, ue: t.ue };
  }
  /** Cadenamientos: múltiplos del intervalo, los vértices y los extremos, en orden y sin repetir. */
  function estaciones(eje, intervalo, extra) {
    var c = [eje.inicio, eje.fin];
    (eje.quiebres || eje.tramos.map(function (t) { return t.inicio; })).forEach(function (x) { c.push(x); });
    if (intervalo > 0) {
      if ((eje.fin - eje.inicio) / intervalo > MAX_ESTACIONES) throw new Error('Son demasiadas estaciones: usa un intervalo más grande.');
      for (var k = Math.ceil(eje.inicio / intervalo - EPS); k * intervalo <= eje.fin + EPS; k++) c.push(Number((k * intervalo).toPrecision(15)));
    }
    (extra || []).forEach(function (x) { if (x >= eje.inicio - EPS && x <= eje.fin + EPS) c.push(x); });
    c.sort(function (a, b) { return a - b; });
    return c.filter(function (x, i) { return i === 0 || x - c[i - 1] > 1e-6; });
  }

  /**
   * Perfil del terreno a lo largo del eje.
   * @param {{n, e}[]} vertices  @param terreno {z, cortes}  @param {{cadInicial?, intervalo?}} [op]
   * @returns {{inicio, fin, estaciones: {cad, n, e, z}[], puntos: {cad, z}[]}}
   *   estaciones: las del intervalo, vértices y extremos. puntos: el perfil completo (con los quiebres), z null fuera.
   */
  function perfil(vertices, terreno, op) {
    op = op || {};
    var eje = prepararEje(vertices, op.cadInicial), puntos = [];
    // en cada tramo (en una curva, cuerdas cortas): los extremos y donde cruza una arista; la elevación, en el eje
    eje.tramos.forEach(function (t) {
      var ts = [0, 1].concat(terreno.cortes ? terreno.cortes(t.a, t.b) : []).sort(function (x, y) { return x - y; });
      ts.forEach(function (u) {
        var cad = t.inicio + u * t.largo;
        if (puntos.length && cad - puntos[puntos.length - 1].cad < 1e-6) return;
        var p = puntoEje(eje, cad, 0), z = terreno.z(p.n, p.e);
        puntos.push({ cad: cad, z: z == null ? null : z });
      });
    });
    var est = estaciones(eje, op.intervalo).map(function (c) {
      var p = puntoEje(eje, c, 0), z = terreno.z(p.n, p.e);
      return { cad: c, n: p.n, e: p.e, z: z == null ? null : z };
    });
    return { inicio: eje.inicio, fin: eje.fin, estaciones: est, puntos: puntos, eje: eje };
  }

  /* ---------- rasante ---------- */

  /**
   * Prepara la rasante.
   * @param {{cad, z, longitud?}[]} pivs  en orden de cadenamiento; longitud: curva vertical en ese PIV (no en el primero ni en el último)
   * @returns {{pivs, pendientes: number[] (en %), curvas: {cadPCV, cadPTV, ...}[], z(cad) → elevación}}
   */
  function rasante(pivs) {
    if (!Array.isArray(pivs) || pivs.length < 2) throw new Error('La rasante necesita al menos 2 PIV (cadenamiento y elevación).');
    pivs.forEach(function (p, i) {
      numero(p.cad, 'el cadenamiento del PIV ' + (i + 1)); numero(p.z, 'la elevación del PIV ' + (i + 1));
      if (i && p.cad <= pivs[i - 1].cad) throw new Error('Los PIV deben ir en orden de cadenamiento (el ' + (i + 1) + ' no va después del ' + i + ').');
    });
    var g = [];
    for (var i = 0; i < pivs.length - 1; i++) g.push((pivs[i + 1].z - pivs[i].z) / (pivs[i + 1].cad - pivs[i].cad));
    var curvas = [];
    pivs.forEach(function (p, i) {
      var L = p.longitud;
      if (!(L > 0)) return;
      if (i === 0 || i === pivs.length - 1) throw new Error('La curva vertical va en un PIV intermedio, no en el primero ni en el último.');
      var c = { piv: i, longitud: L, cadPIV: p.cad, cadPCV: p.cad - L / 2, cadPTV: p.cad + L / 2, g1: g[i - 1], g2: g[i] };
      c.cotaPCV = p.z - c.g1 * L / 2; c.cotaPTV = p.z + c.g2 * L / 2;
      c.k = Math.abs(c.g2 - c.g1) > 0 ? L / (Math.abs(c.g2 - c.g1) * 100) : Infinity;
      c.tipo = c.g1 > c.g2 ? 'cresta' : 'columpio';
      curvas.push(c);
    });
    curvas.forEach(function (c, k) {
      if (c.cadPCV < pivs[c.piv - 1].cad - EPS || c.cadPTV > pivs[c.piv + 1].cad + EPS) throw new Error('La curva vertical del PIV ' + (c.piv + 1) + ' es más larga que sus tangentes.');
      if (k && c.cadPCV < curvas[k - 1].cadPTV - EPS) throw new Error('Las curvas verticales de los PIV ' + (curvas[k - 1].piv + 1) + ' y ' + (c.piv + 1) + ' se enciman.');
    });
    function z(cad) {
      if (!Number.isFinite(cad) || cad < pivs[0].cad - 1e-6 || cad > pivs[pivs.length - 1].cad + 1e-6) return null;
      for (var k = 0; k < curvas.length; k++) {
        var c = curvas[k];
        if (cad >= c.cadPCV && cad <= c.cadPTV) { var x = cad - c.cadPCV; return c.cotaPCV + c.g1 * x + (c.g2 - c.g1) / (2 * c.longitud) * x * x; }
      }
      var i = 0;
      while (i < pivs.length - 2 && cad > pivs[i + 1].cad) i++;
      return pivs[i].z + g[i] * (cad - pivs[i].cad);
    }
    return { pivs: pivs, pendientes: g.map(function (x) { return x * 100; }), curvas: curvas, z: z,
      inicio: pivs[0].cad, fin: pivs[pivs.length - 1].cad };
  }

  /* ---------- secciones ---------- */

  /**
   * Terreno en la perpendicular al eje en un cadenamiento.
   * @param {{izq, der}} anchos  en metros, a cada lado del eje
   * @returns {{cad, n, e, centro: z|null, puntos: {d, z}[]}}  d: − izquierda, + derecha; sin los tramos fuera del terreno
   */
  function seccion(vertices, terreno, cad, anchos, cadInicial) {
    var eje = vertices.tramos ? vertices : prepararEje(vertices, cadInicial);
    var izq = numero(anchos && anchos.izq, 'el ancho a la izquierda'), der = numero(anchos && anchos.der, 'el ancho a la derecha');
    var c = puntoEje(eje, cad, 0), a = puntoEje(eje, cad, -izq), b = puntoEje(eje, cad, der);
    var largo = izq + der, puntos = [];
    sobreSegmento(terreno, a, b).forEach(function (q) { if (q.z != null) puntos.push({ d: -izq + q.t * largo, z: q.z }); });
    if (!puntos.some(function (p) { return Math.abs(p.d) < 1e-6; })) {
      var zc = terreno.z(c.n, c.e);
      if (zc != null) { puntos.push({ d: 0, z: zc }); puntos.sort(function (x, y) { return x.d - y.d; }); }
    }
    var cen = puntos.filter(function (p) { return Math.abs(p.d) < 1e-6; })[0];
    return { cad: cad, n: c.n, e: c.e, centro: cen ? cen.z : null, puntos: puntos };
  }

  // z de una línea quebrada [{d, z}] en d (null fuera)
  function zEn(linea, d) {
    if (!linea.length || d < linea[0].d - 1e-9 || d > linea[linea.length - 1].d + 1e-9) return null;
    for (var i = 1; i < linea.length; i++) {
      var a = linea[i - 1], b = linea[i];
      if (d <= b.d + 1e-12) return b.d - a.d < 1e-12 ? b.z : a.z + (b.z - a.z) * (d - a.d) / (b.d - a.d);
    }
    return linea[linea.length - 1].z;
  }

  /**
   * Donde el talud que sale del hombro (d0, z0) hacia "lado" (−1 izquierda, +1 derecha) toca el terreno.
   * pend: cambio de z por metro horizontal hacia afuera (+ sube, − baja). null si no lo toca dentro de la sección.
   */
  function chaflan(terr, d0, z0, lado, pend) {
    var pts = terr.filter(function (p) { return lado > 0 ? p.d >= d0 - 1e-12 : p.d <= d0 + 1e-12; });
    if (lado < 0) pts = pts.slice().reverse();
    var zt0 = zEn(terr, d0);
    if (zt0 == null) return null;
    var prev = { d: d0, z: zt0 }, f0 = zt0 - z0;
    if (Math.abs(f0) < 1e-12) return { d: d0, z: z0 };
    for (var i = 0; i < pts.length; i++) {
      var q = pts[i];
      if (Math.abs(q.d - prev.d) < 1e-12) continue;
      var f1 = q.z - (z0 + pend * Math.abs(q.d - d0));
      if (f0 * f1 <= 0) {
        var t = f0 / (f0 - f1), d = prev.d + (q.d - prev.d) * t;
        return { d: d, z: z0 + pend * Math.abs(d - d0) };
      }
      prev = q; f0 = f1;
    }
    return null;
  }

  /**
   * La sección tipo en la rasante, sus chaflanes y las áreas.
   * @param {{d, z}[]} terr  terreno de la sección (de seccion().puntos)
   * @param {number} zEje  elevación de la rasante (superficie terminada) en el eje
   * @param {{izq, der, bombeo?, bombeoIzq?, bombeoDer?, taludCorte, taludTerraplen, cuneta?, capas?}} t
   *   izq, der: semianchos de la corona (m). bombeo: % hacia afuera (−2 = baja 2 % del eje a la orilla); se
   *   puede dar distinto por lado (sobreelevación). taludCorte, taludTerraplen: horizontal por 1 vertical.
   *   cuneta {profundidad, talud (interior, H:1), fondo? (ancho, m)}: solo en el lado que va en corte; sale de la
   *     orilla, baja con su talud hasta la profundidad, sigue el fondo y de ahí sube el talud de corte.
   *   capas [{nombre, espesor}]: pavimento bajo la corona, de arriba hacia abajo, del ancho de la corona. Las
   *     terracerías (corte, terraplén, taludes y cunetas) se calculan desde la subrasante = rasante − espesores.
   * @returns {{proyecto: {d, z}[], corona: {d, z}[], subrasante: number, capas: {nombre, espesor, area, arriba, abajo}[],
   *   chaflanIzq, chaflanDer, corte, terraplen, tipo: 'corte'|'terraplen'|'mixta', falta: string|null}}
   *   proyecto: la línea de terracerías (subrasante, cunetas y taludes). Sin capas es la misma corona.
   */
  function seccionProyecto(terr, zEje, t) {
    numero(zEje, 'la elevación de la rasante');
    var izq = numero(t.izq, 'el semiancho izquierdo'), der = numero(t.der, 'el semiancho derecho');
    var bi = (Number.isFinite(t.bombeoIzq) ? t.bombeoIzq : (t.bombeo || 0)) / 100;
    var bd = (Number.isFinite(t.bombeoDer) ? t.bombeoDer : (t.bombeo || 0)) / 100;
    var tc = numero(t.taludCorte, 'el talud de corte'), tt = numero(t.taludTerraplen, 'el talud de terraplén');
    if (tc < 0 || tt < 0) throw new Error('Los taludes no pueden ser negativos.');
    var cun = null;
    if (t.cuneta && t.cuneta.profundidad > 0) {
      cun = { p: t.cuneta.profundidad, ti: Number.isFinite(t.cuneta.talud) ? t.cuneta.talud : 3, b: Number.isFinite(t.cuneta.fondo) ? t.cuneta.fondo : 0 };
      if (cun.ti < 0 || cun.b < 0) throw new Error('El talud y el fondo de la cuneta no pueden ser negativos.');
    }
    // pavimento: capas paralelas a la corona, de arriba hacia abajo
    var capas = [], espesor = 0;
    (t.capas || []).forEach(function (c, i) {
      var e = numero(c && c.espesor, 'el espesor de la capa ' + (i + 1));
      if (e < 0) throw new Error('El espesor de la capa ' + (i + 1) + ' no puede ser negativo.');
      if (e === 0) return;
      var linea = function (baja) { return [{ d: -izq, z: zEje + bi * izq - baja }, { d: 0, z: zEje - baja }, { d: der, z: zEje + bd * der - baja }]; };
      capas.push({ nombre: c.nombre || 'Capa ' + (i + 1), espesor: e, area: (izq + der) * e, arriba: linea(espesor), abajo: linea(espesor + e) });
      espesor += e;
    });
    var zSub = zEje - espesor;
    var corona = [{ d: -izq, z: zEje + bi * izq }, { d: 0, z: zEje }, { d: der, z: zEje + bd * der }];
    var hi = { d: -izq, z: zSub + bi * izq }, hd = { d: der, z: zSub + bd * der };
    var falta = [];
    function talud(desde, s, enCorte) {
      var tl = enCorte ? tc : tt;
      if (tl === 0) { var zt = zEn(terr, desde.d); return zt == null ? null : { d: desde.d, z: zt }; }   // talud vertical
      return chaflan(terr, desde.d, desde.z, s, (enCorte ? 1 : -1) / tl);
    }
    // del hombro hacia afuera: {puntos (sin el hombro), chaflán, corte}
    function lado(h, s) {
      var zt = zEn(terr, h.d);
      if (zt == null) { falta.push(s < 0 ? 'izquierda' : 'derecha'); return null; }
      var enCorte = zt > h.z;
      if (enCorte && cun) {
        var a = { d: h.d + s * cun.ti * cun.p, z: h.z - cun.p }, b = { d: a.d + s * cun.b, z: a.z };
        var cb = zEn(terr, b.d) != null ? talud(b, s, true) : null;
        if (cb) { cb.corte = true; return { puntos: cun.b > 0 ? [a, b, cb] : [a, cb], chaflan: cb }; }
      }
      var c = talud(h, s, enCorte);
      if (!c) { falta.push(s < 0 ? 'izquierda' : 'derecha'); return null; }
      c.corte = enCorte;
      return { puntos: [c], chaflan: c };
    }
    var li = lado(hi, -1), ld = lado(hd, 1);
    var proyecto = [];
    if (li) li.puntos.slice().reverse().forEach(function (p) { proyecto.push({ d: p.d, z: p.z }); });
    proyecto.push(hi);
    if (izq > 0 || der > 0) proyecto.push({ d: 0, z: zSub });
    proyecto.push(hd);
    if (ld) ld.puntos.forEach(function (p) { proyecto.push({ d: p.d, z: p.z }); });
    proyecto = proyecto.filter(function (p, i) { return i === 0 || Math.abs(p.d - proyecto[i - 1].d) > 1e-12 || Math.abs(p.z - proyecto[i - 1].z) > 1e-12; });
    var a = areas(terr, proyecto);
    return { proyecto: proyecto, corona: corona, subrasante: zSub, capas: capas,
      chaflanIzq: li ? li.chaflan : null, chaflanDer: ld ? ld.chaflan : null, corte: a.corte, terraplen: a.terraplen,
      tipo: a.corte > 1e-9 && a.terraplen > 1e-9 ? 'mixta' : a.terraplen > 1e-9 ? 'terraplen' : 'corte',
      falta: falta.length ? 'El talud no toca el terreno a la ' + falta.join(' ni a la ') + ': amplía el ancho de la sección.' : null };
  }

  /** Áreas entre el terreno y el proyecto (exactas entre líneas quebradas), solo donde existen los dos. */
  function areas(terr, proy) {
    if (terr.length < 2 || proy.length < 2) return { corte: 0, terraplen: 0 };
    var d0 = Math.max(terr[0].d, proy[0].d), d1 = Math.min(terr[terr.length - 1].d, proy[proy.length - 1].d);
    if (d1 <= d0) return { corte: 0, terraplen: 0 };
    var ds = [d0, d1];
    terr.concat(proy).forEach(function (p) { if (p.d > d0 && p.d < d1) ds.push(p.d); });
    ds.sort(function (a, b) { return a - b; });
    var corte = 0, terraplen = 0;
    for (var i = 1; i < ds.length; i++) {
      var a = ds[i - 1], b = ds[i], w = b - a;
      if (w < 1e-12) continue;
      // en este tramo las dos líneas son rectas
      var fa = zLado(terr, a, b, a) - zLado(proy, a, b, a), fb = zLado(terr, a, b, b) - zLado(proy, a, b, b);
      if (fa >= 0 && fb >= 0) corte += (fa + fb) / 2 * w;
      else if (fa <= 0 && fb <= 0) terraplen -= (fa + fb) / 2 * w;
      else {
        var x = fa / (fa - fb) * w;
        if (fa > 0) { corte += fa * x / 2; terraplen -= fb * (w - x) / 2; }
        else { terraplen -= fa * x / 2; corte += fb * (w - x) / 2; }
      }
    }
    return { corte: corte, terraplen: terraplen };
  }
  // z de la línea en d, usando el segmento que cubre [a, b] (para no tomar el otro lado de un quiebre vertical)
  function zLado(linea, a, b, d) {
    var m = (a + b) / 2;
    for (var i = 1; i < linea.length; i++) {
      var p = linea[i - 1], q = linea[i];
      if (m >= p.d - 1e-12 && m <= q.d + 1e-12 && q.d - p.d > 1e-12) return p.z + (q.z - p.z) * (d - p.d) / (q.d - p.d);
    }
    return zEn(linea, d);
  }

  /* ---------- volúmenes ---------- */

  /**
   * Volúmenes por promedio de áreas extremas y curva masa.
   * @param {{cad, corte, terraplen, capas?: {nombre, area}[]}[]} secciones  en orden de cadenamiento
   * @param {number} [abundamiento=1]  coeficiente para el material de corte en la curva masa
   * @returns {{filas: {cad, corte, terraplen, volCorte, volTerraplen, acumCorte, acumTerraplen, masa}[], corte, terraplen,
   *   masa, capas: {nombre, volumen}[]}}  capas: volumen de cada capa del pavimento (mismo promedio de áreas)
   */
  function volumenes(secciones, abundamiento) {
    var k = Number.isFinite(abundamiento) && abundamiento > 0 ? abundamiento : 1;
    var ac = 0, at = 0, masa = 0, filas = [], capas = [];
    var areaCapa = function (s, nombre) { var c = (s.capas || []).filter(function (x) { return x.nombre === nombre; })[0]; return c ? c.area : 0; };
    secciones.forEach(function (s) { (s.capas || []).forEach(function (c) { if (!capas.some(function (x) { return x.nombre === c.nombre; })) capas.push({ nombre: c.nombre, volumen: 0 }); }); });
    secciones.forEach(function (s, i) {
      var vc = 0, vt = 0;
      if (i) {
        var p = secciones[i - 1], d = s.cad - p.cad;
        if (d < 0) throw new Error('Las secciones deben ir en orden de cadenamiento.');
        vc = (p.corte + s.corte) / 2 * d; vt = (p.terraplen + s.terraplen) / 2 * d;
        capas.forEach(function (c) { c.volumen += (areaCapa(p, c.nombre) + areaCapa(s, c.nombre)) / 2 * d; });
      }
      ac += vc; at += vt; masa += vc * k - vt;
      filas.push({ cad: s.cad, corte: s.corte, terraplen: s.terraplen, volCorte: vc, volTerraplen: vt, acumCorte: ac, acumTerraplen: at, masa: masa });
    });
    return { filas: filas, corte: ac, terraplen: at, masa: masa, capas: capas };
  }

  /* ---------- dibujo en DXF ---------- */

  function pasoElevacion(rango) {
    var c = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
    for (var i = 0; i < c.length; i++) if (rango / c[i] <= 12) return c[i];
    return 1000;
  }
  function f(v) { return (Math.round(v * 1e6) / 1e6).toFixed(6).replace(/\.?0+$/, '') || '0'; }
  function f3(v) { return Number.isFinite(v) ? v.toFixed(3) : ''; }
  function txtDxf(t) {
    return String(t).replace(/[\r\n]/g, ' ').replace(/°/g, '%%d').replace(/[^\x20-\x7E]/g, function (c) {
      return '\\U+' + ('0000' + c.charCodeAt(0).toString(16).toUpperCase()).slice(-4);
    });
  }

  /**
   * @param {{perfil: {inicio, fin, puntos, estaciones}, rasante?: {z(cad)}|null,
   *          secciones?: {cad, terreno: {d,z}[], proyecto?: {d,z}[], corte?, terraplen?}[],
   *          exageracion?: number, columnas?: number, base?: number}} d
   *   exageracion: escala vertical / horizontal del perfil (10 por omisión). base: 1000 (km+m) o 100 para los cadenamientos.
   * @returns {string} DXF: perfil arriba (x = cadenamiento − inicio, y = (z − base)·exageración), guitarra debajo
   *   y las secciones a escala 1:1 en cuadrícula más abajo. Capas PERFIL_*, GUITARRA, SECCION_*.
   */
  function dxfPerfilSecciones(d) {
    var pf = d.perfil, ex = d.exageracion > 0 ? d.exageracion : 10, cols = d.columnas > 0 ? Math.round(d.columnas) : 5;
    var cad = function (c) { return CV.formatearCadenamiento(c, d.base || 1000, 2); };
    var L = pf.fin - pf.inicio, th = Math.min(5, Math.max(0.5, L / 300));
    var g = ['0', 'SECTION', '2', 'ENTITIES'];
    function linea(capa, x1, y1, x2, y2) { g.push('0', 'LINE', '8', capa, '10', f(x1), '20', f(y1), '30', '0', '11', f(x2), '21', f(y2), '31', '0'); }
    function poli(capa, pts) {
      if (pts.length < 2) return;
      g.push('0', 'POLYLINE', '8', capa, '66', '1', '70', '0');
      pts.forEach(function (q) { g.push('0', 'VERTEX', '8', capa, '10', f(q[0]), '20', f(q[1]), '30', '0'); });
      g.push('0', 'SEQEND', '8', capa);
    }
    function texto(capa, x, y, h, t, alin, rot) {
      g.push('0', 'TEXT', '8', capa, '10', f(x), '20', f(y), '30', '0', '40', f(h), '1', txtDxf(t));
      if (rot) g.push('50', f(rot));
      if (alin) g.push('72', String(alin), '11', f(x), '21', f(y), '31', '0');
    }
    // perfil: las partes con terreno, por tramos
    var zs = [];
    pf.puntos.forEach(function (q) { if (q.z != null) zs.push(q.z); });
    var rz = d.rasante ? pf.estaciones.map(function (e) { return d.rasante.z(e.cad); }) : [];
    rz.forEach(function (z) { if (z != null) zs.push(z); });
    if (!zs.length) throw new Error('El eje no pasa por la superficie: no hay terreno para el perfil.');
    var zMin = menor(zs), zMax = mayor(zs), paso = pasoElevacion(zMax - zMin || 1);
    var zBase = Math.floor(zMin / paso) * paso - paso, zTope = Math.ceil(zMax / paso) * paso + paso;
    var X = function (c) { return c - pf.inicio; }, Y = function (z) { return (z - zBase) * ex; };
    var tramo = [];
    pf.puntos.forEach(function (q) {
      if (q.z == null) { poli('PERFIL_TERRENO', tramo); tramo = []; return; }
      tramo.push([X(q.cad), Y(q.z)]);
    });
    poli('PERFIL_TERRENO', tramo);
    if (d.rasante) {
      var rp = [], c0 = Math.max(pf.inicio, d.rasante.inicio), c1 = Math.min(pf.fin, d.rasante.fin);
      var cs = pf.estaciones.map(function (e) { return e.cad; }).filter(function (c) { return c >= c0 && c <= c1; });
      for (var c = Math.ceil(c0); c <= c1; c += 1) cs.push(c);   // la curva vertical, a cada metro
      cs.push(c0, c1);
      cs.sort(function (a, b) { return a - b; }).forEach(function (c, i) { if (i && c - cs[i - 1] < 1e-6) return; var z = d.rasante.z(c); if (z != null) rp.push([X(c), Y(z)]); });
      poli('PERFIL_RASANTE', rp);
    }
    // marco y elevaciones
    var alto = Y(zTope);
    poli('PERFIL_MARCO', [[0, 0], [L, 0], [L, alto], [0, alto], [0, 0]]);
    for (var z = zBase; z <= zTope + 1e-9; z += paso) {
      var y = Y(z);
      linea('PERFIL_CUADRICULA', 0, y, L, y);
      texto('PERFIL_TEXTO', -th, y - th / 2, th, f3(Number(z.toPrecision(12))), 2);
    }
    texto('PERFIL_TEXTO', 0, alto + th, th * 1.4, 'PERFIL  ·  ESCALA VERTICAL ' + ex + ' VECES LA HORIZONTAL');
    // guitarra
    var filas = ['CADENAMIENTO', 'ELEV. TERRENO'].concat(d.rasante ? ['ELEV. RASANTE', 'ESPESOR (+ CORTE)'] : []);
    var hFila = th * 9, yG = -hFila * filas.length - th * 2;
    filas.forEach(function (nombre, i) {
      var y0 = yG + hFila * (filas.length - i);
      linea('GUITARRA', 0, y0, L, y0);
      texto('GUITARRA', -th, y0 - hFila / 2, th, nombre, 2);
    });
    linea('GUITARRA', 0, yG, L, yG);
    pf.estaciones.forEach(function (e) {
      var x = X(e.cad), zr = d.rasante ? d.rasante.z(e.cad) : null;
      linea('PERFIL_CUADRICULA', x, 0, x, e.z != null ? Y(e.z) : 0);
      var vals = [cad(e.cad), f3(e.z)];
      if (d.rasante) vals.push(f3(zr), e.z != null && zr != null ? f3(e.z - zr) : '');
      vals.forEach(function (v, i) {
        if (v === '') return;
        var y0 = yG + hFila * (filas.length - i);
        texto('GUITARRA', x + th * 0.4, y0 - hFila / 2, th * 0.8, v, 4, 90);   // vertical, centrado en el renglón
      });
    });
    // secciones en cuadrícula
    var sec = (d.secciones || []).filter(function (s) { return s.terreno && s.terreno.length > 1; });
    if (sec.length) {
      var anchoMax = 0, altoMax = 0;
      sec.forEach(function (s) {
        var todas = s.terreno.concat(s.proyecto || [], s.corona || []);
        var dmin = menor(todas.map(function (q) { return q.d; })), dmax = mayor(todas.map(function (q) { return q.d; }));
        var zmn = menor(todas.map(function (q) { return q.z; })), zmx = mayor(todas.map(function (q) { return q.z; }));
        s._c = { dmin: dmin, dmax: dmax, zmin: zmn, zmax: zmx };
        anchoMax = Math.max(anchoMax, 2 * Math.max(-dmin, dmax)); altoMax = Math.max(altoMax, zmx - zmn);
      });
      var ts = Math.min(2, Math.max(0.2, anchoMax / 40));
      var cw = anchoMax + ts * 8, ch = altoMax + ts * 10, y0s = yG - ts * 6 - ch;
      sec.forEach(function (s, i) {
        var cx = (i % cols) * cw + cw / 2, cy = y0s - Math.floor(i / cols) * ch;
        var zr = s._c.zmin - ts * 2;
        var P2 = function (q) { return [cx + q.d, cy + (q.z - zr)]; };
        poli('SECCION_TERRENO', s.terreno.map(P2));
        if (s.proyecto && s.proyecto.length > 1) poli('SECCION_PROYECTO', s.proyecto.map(P2));
        // pavimento: la corona (rasante) y el fondo de cada capa
        if (s.capas && s.capas.length) {
          poli('SECCION_PAVIMENTO', s.corona.map(P2));
          s.capas.forEach(function (c) { poli('SECCION_PAVIMENTO', c.abajo.map(P2)); });
          [0, 2].forEach(function (k) { var a = P2(s.corona[k]), b = P2(s.capas[s.capas.length - 1].abajo[k]); linea('SECCION_PAVIMENTO', a[0], a[1], b[0], b[1]); });
        }
        linea('SECCION_EJE', cx, cy, cx, cy + (s._c.zmax - zr) + ts * 2);
        texto('SECCION_TEXTO', cx, cy - ts * 1.5, ts * 1.2, cad(s.cad), 1);
        if (s.proyecto) texto('SECCION_TEXTO', cx, cy - ts * 3.4, ts, 'C = ' + f3(s.corte || 0) + ' m²   T = ' + f3(s.terraplen || 0) + ' m²', 1);
      });
    }
    g.push('0', 'ENDSEC', '0', 'EOF');
    return g.join('\r\n') + '\r\n';
  }

  return { dxfPerfilSecciones: dxfPerfilSecciones, terrenoDeTin: terrenoDeTin, prepararEje: prepararEje, puntoEje: puntoEje, estaciones: estaciones, perfil: perfil,
    rasante: rasante, seccion: seccion, seccionProyecto: seccionProyecto, areas: areas, volumenes: volumenes, zEn: zEn };
});
