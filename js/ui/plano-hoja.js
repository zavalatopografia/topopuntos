/*
 * Plano de entrega: acomodo de la hoja (no toca la pantalla; se puede probar en Node).
 * Una hoja acostada con marco, el dibujo a escala normalizada con cuadrícula de coordenadas, norte y escala
 * gráfica; a la derecha el cuadro de construcción, superficie, notas y el membrete (título, predio, propietario,
 * ubicación, sistema, superficie, escala, fecha, elaboró, revisó y lámina). Si el cuadro no cabe, sigue en otras
 * láminas.
 * Todo se arma como una lista de elementos en milímetros de papel (y hacia abajo) y de ahí salen:
 *   pdf(armado)  → Uint8Array (js/lib/pdf.js)
 *   dxf(armado)  → texto DXF en espacio modelo, a escala: el dibujo queda en sus coordenadas reales
 *                  (como lo arman CivilCAD o TopoCal) y la hoja alrededor, del tamaño que tendría impresa
 *   svg(armado, i) → vista previa de la lámina i
 * Los cálculos de escala y cuadrícula están en js/cogo/plano.js; el cuadro, en js/cogo/cuadro.js.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var m = enNode
    ? fabrica(require('../cogo/plano.js'), require('../cogo/cuadro.js'), require('../cogo/rumbo-azimut.js'), require('../lib/pdf.js'))
    : fabrica(raiz.COGO.plano, raiz.COGO.cuadro, raiz.COGO.rumboAzimut, raiz.PDF);
  if (enNode) module.exports = m; else raiz.PlanoHoja = m;
})(typeof self !== 'undefined' ? self : this, function (P, CU, RA, PDF) {
  'use strict';

  // menor y mayor de una lista (Math.min.apply truena con listas de más de ~120 000 datos)
  function menor(a) { var m = Infinity; for (var i = 0; i < a.length; i++) m = Math.min(m, a[i]); return m; }
  function mayor(a) { var m = -Infinity; for (var i = 0; i < a.length; i++) m = Math.max(m, a[i]); return m; }

  var PT = 72 / 25.4;                 // puntos por milímetro
  var ALTO_LETRA = 0.72;              // altura de mayúscula / tamaño de letra (Helvetica)
  // colores (identidad discreta: azul marino, gris azulado; el naranja solo en el ▲ del pie)
  var TINTA = [0.055, 0.153, 0.278], GRIS = [0.29, 0.373, 0.478], LINEA = [0.765, 0.804, 0.851], CUAD = [0.84, 0.865, 0.89];
  var AZUL = [0.102, 0.239, 0.42], RELLENO = [0.93, 0.95, 0.99], CODIGO = [0.42, 0.45, 0.5], NARANJA = [0.949, 0.416, 0.106];
  var CAB = [0.925, 0.937, 0.953];
  // color de cada capa en el DXF (índice de AutoCAD)
  var ACI = { MARCO: 7, CUADRICULA: 8, PREDIO: 5, PUNTOS: 7, NUMEROS: 7, DESCRIPCION: 8, ELEVACION: 8, COTAS: 7, NORTE: 7, ESCALA: 7, CUADRO: 7, MEMBRETE: 7, NOTAS: 7 };
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function miles(v, d) {
    var s = Math.abs(v).toFixed(d), p = s.split('.'), ent = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-' : '') + ent + (p[1] ? '.' + p[1] : '');
  }
  function fechaLarga(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return p ? +p[3] + ' de ' + MESES[+p[2] - 1] + ' de ' + p[1] : (iso || '');
  }
  /** Ancho de un texto en mm (tam = altura de mayúscula en mm). */
  function anchoMm(txt, fuente, tam) { return PDF.ancho(txt, fuente || 'Helvetica', tam / ALTO_LETRA * PT) / PT; }
  /** Parte un texto en renglones que caben en `ancho` mm. */
  function renglones(txt, fuente, tam, ancho) {
    var r = [];
    String(txt || '').split(/\n/).forEach(function (parrafo) {
      var linea = '';
      parrafo.split(/\s+/).forEach(function (pal) {
        var prueba = linea ? linea + ' ' + pal : pal;
        if (linea && anchoMm(prueba, fuente, tam) > ancho) { r.push(linea); linea = pal; } else linea = prueba;
      });
      if (linea) r.push(linea);
    });
    return r;
  }
  function recortar(txt, fuente, tam, ancho) {
    var s = String(txt || '');
    while (s.length > 1 && anchoMm(s, fuente, tam) > ancho) s = s.slice(0, -2) + '…';
    return s;
  }
  function decimalesDe(paso) { return paso >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(paso) - 1e-9)); }

  /**
   * Arma el plano.
   * @param {object} d
   *   hoja: clave de COGO.plano.HOJAS ('carta', 'doble-carta', 'a3'…); escala: denominador o 0/null = automática
   *   puntos: [{p, n, e, z, d}]; lineas: [{capa, cerrada, v: [{n, e}]}]; predio: [{nombre, n, e}] (vértices en orden, opcional)
   *   mostrar: {numeros, descripciones, elevaciones, distancias, rumbos, cuadricula}  (por omisión: números, distancias y cuadrícula)
   *   membrete: {titulo, predio, propietario, ubicacion, sistema, elaboro, reviso, fecha (AAAA-MM-DD), notas}
   * @returns {{ancho, alto, escala, t, hojas: {el}[], avisos: string[], cuadro}}
   */
  function armar(d) {
    d = d || {};
    var hoja = P.HOJAS[d.hoja] || P.HOJAS.carta, W = hoja.ancho, H = hoja.alto;
    var ver = Object.assign({ numeros: true, descripciones: false, elevaciones: false, distancias: true, rumbos: false, cuadricula: true }, d.mostrar || {});
    var mb = d.membrete || {}, avisos = [];
    var M = 10, colW = Math.min(160, Math.max(95, W * 0.34)), colX = W - M - colW;
    var area = { x: M + 3, y: M + 3, ancho: colX - M - 6, alto: H - 2 * M - 6 }, pad = 12;

    var pts = (d.puntos || []).filter(function (p) { return p && isFinite(p.n) && isFinite(p.e); });
    var lineas = (d.lineas || []).filter(function (l) { return l && l.v && l.v.length > 1; });
    var predio = (d.predio || []).filter(function (p) { return p && isFinite(p.n) && isFinite(p.e); });
    var cuadro = predio.length >= 3 ? CU.cuadroConstruccion(predio) : null;
    var todos = pts.concat(predio);
    lineas.forEach(function (l) { l.v.forEach(function (q) { todos.push(q); }); }); // concat en cada línea copiaba todo otra vez
    var ext = P.extension(todos);
    if (!ext) throw new Error('No hay puntos para dibujar el plano.');
    var auto = P.escalaParaCaber(ext.maxE - ext.minE, ext.maxN - ext.minN, area.ancho - 2 * pad, area.alto - 2 * pad);
    var escala = d.escala > 0 ? d.escala : auto;
    if (escala < auto) avisos.push('A 1:' + miles(escala, 0) + ' el dibujo no cabe en la hoja (cabe a 1:' + miles(auto, 0) + '): lo que queda fuera del marco no se dibuja.');
    var t = P.encuadre(ext, area, escala);
    var papel = function (q) { return P.aPapel(t, q.e, q.n); };
    var dentro = function (q) { return q.x >= area.x - 1e-6 && q.x <= area.x + area.ancho + 1e-6 && q.y >= area.y - 1e-6 && q.y <= area.y + area.alto + 1e-6; };

    var hojas = [], el;
    function nueva() { el = []; hojas.push({ el: el }); return el; }
    function L(x1, y1, x2, y2, o) { el.push(Object.assign({ t: 'linea', x1: x1, y1: y1, x2: x2, y2: y2 }, o)); }
    function R(x, y, w, h, o) { el.push(Object.assign({ t: 'poli', pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], cerrada: true }, o)); }
    function T(x, y, txt, o) { if (txt != null && txt !== '') el.push(Object.assign({ t: 'texto', x: x, y: y, txt: String(txt), tam: 2, fuente: 'Helvetica', alinear: 'izq', color: TINTA }, o)); }

    function marcoHoja() {
      R(M, M, W - 2 * M, H - 2 * M, { capa: 'MARCO', grosor: 0.5, color: TINTA });
      L(colX, M, colX, H - M, { capa: 'MARCO', grosor: 0.35, color: TINTA });
      // pie, fuera del marco: el ▲ chico y el nombre de la app
      var px = W - M - anchoMm('Elaborado con TopoPuntos · Zavala Topografía', 'Helvetica', 1.4), py = H - M + 4.2;
      el.push({ t: 'poli', pts: [[px - 3.2, py], [px - 1.8, py - 2.2], [px - 0.4, py]], cerrada: true, relleno: NARANJA, sinTrazo: true, capa: 'MARCO', color: NARANJA });
      T(W - M, py, 'Elaborado con TopoPuntos · Zavala Topografía', { tam: 1.4, alinear: 'der', color: GRIS, capa: 'MARCO' });
    }

    /* ---------- lámina 1: el dibujo ---------- */
    nueva();
    marcoHoja();
    R(area.x, area.y, area.ancho, area.alto, { capa: 'MARCO', grosor: 0.2, color: LINEA });

    if (ver.cuadricula) {
      var I = P.intervaloCuadricula(escala), dec = decimalesDe(I);
      var izq = P.aTerreno(t, area.x, area.y), der = P.aTerreno(t, area.x + area.ancho, area.y + area.alto);
      P.valoresCuadricula(izq.e, der.e, I).forEach(function (e) {
        var x = P.aPapel(t, e, t.cN).x;
        L(x, area.y, x, area.y + area.alto, { capa: 'CUADRICULA', grosor: 0.1, color: CUAD });
        T(x, area.y + area.alto - 1.2, 'E ' + miles(e, dec), { tam: 1.5, alinear: 'centro', color: GRIS, capa: 'CUADRICULA' });
      });
      P.valoresCuadricula(der.n, izq.n, I).forEach(function (n) {
        var y = P.aPapel(t, t.cE, n).y;
        L(area.x, y, area.x + area.ancho, y, { capa: 'CUADRICULA', grosor: 0.1, color: CUAD });
        T(area.x + 1.2, y - 0.8, 'N ' + miles(n, dec), { tam: 1.5, color: GRIS, capa: 'CUADRICULA' });
      });
    }

    // líneas (por código y del dibujo)
    lineas.forEach(function (l) {
      var v = l.v.map(papel);
      if (!v.every(dentro)) { if (!v.some(dentro)) return; avisos.indexOf('Hay líneas que salen del marco.') < 0 && avisos.push('Hay líneas que salen del marco.'); }
      el.push({ t: 'poli', pts: v.map(function (q) { return [q.x, q.y]; }), en: l.v.map(function (q) { return [q.e, q.n]; }), cerrada: !!l.cerrada,
        capa: 'LINEAS_' + String(l.capa || '0').replace(/[^A-Za-z0-9_\-$]/g, '_').slice(0, 24), grosor: 0.25, color: CODIGO });
    });

    // predio
    if (predio.length >= 3) {
      var vp = predio.map(papel), cx = 0, cy = 0;
      vp.forEach(function (q) { cx += q.x; cy += q.y; }); cx /= vp.length; cy /= vp.length;
      el.push({ t: 'poli', pts: vp.map(function (q) { return [q.x, q.y]; }), en: predio.map(function (q) { return [q.e, q.n]; }), cerrada: true,
        relleno: RELLENO, capa: 'PREDIO', grosor: 0.5, color: AZUL });
      if (ver.distancias || ver.rumbos) {
        cuadro.filas.forEach(function (f, i) {
          var a = vp[i], b = vp[(i + 1) % vp.length], o = P.normalAfuera(a, b, { x: cx, y: cy });
          var txts = [];
          if (ver.rumbos) txts.push(RA.formatearRumbo(f.rumbo));
          if (ver.distancias) txts.push(f.distancia.toFixed(3));
          var ancho = mayor(txts.map(function (s) { return anchoMm(s, 'Courier', 1.6); }));
          var alto = txts.length * 2.4, sep = 1.4 + ancho / 2 * Math.abs(o.nx) + alto / 2 * Math.abs(o.ny);
          var x = o.x + o.nx * sep, y = o.y + o.ny * sep - alto / 2 + 1.8;
          txts.forEach(function (s, k) { T(x, y + k * 2.4, s, { tam: 1.6, fuente: 'Courier', alinear: 'centro', color: GRIS, capa: 'COTAS' }); });
        });
      }
    }

    // puntos (y vértices del predio que no están en la libreta)
    var nombres = Object.create(null);
    pts.forEach(function (p) { nombres[String(p.p)] = 1; });
    var dibujar = pts.map(function (p) { return { nombre: String(p.p), n: p.n, e: p.e, z: p.z, d: p.d }; })
      .concat(predio.filter(function (v) { return !nombres[String(v.nombre)]; }).map(function (v) { return { nombre: String(v.nombre), n: v.n, e: v.e }; }));
    var fuera = 0;
    dibujar.forEach(function (p) {
      var q = papel(p);
      if (!dentro(q)) { fuera++; return; }
      el.push({ t: 'circulo', x: q.x, y: q.y, r: 0.45, en: [p.e, p.n], capa: 'PUNTOS', grosor: 0.2, color: TINTA, relleno: [1, 1, 1] });
      var y = q.y - 0.9;
      if (ver.numeros) T(q.x + 0.9, y, p.nombre, { tam: 1.7, fuente: 'Helvetica-Bold', capa: 'NUMEROS' });
      if (ver.descripciones && p.d) { y += 2.3; T(q.x + 0.9, q.y + 1.6, p.d, { tam: 1.3, color: GRIS, capa: 'DESCRIPCION' }); }
      if (ver.elevaciones && isFinite(p.z) && p.z !== null) T(q.x + 0.9, q.y + (ver.descripciones && p.d ? 3.6 : 1.6), p.z.toFixed(3), { tam: 1.3, color: GRIS, capa: 'ELEVACION' });
    });
    if (fuera) avisos.push(fuera + ' puntos quedaron fuera del marco y no se dibujaron.');

    // norte
    var nx = area.x + area.ancho - 9, ny = area.y + 5;
    el.push({ t: 'poli', pts: [[nx, ny], [nx + 3, ny + 9], [nx, ny + 7], [nx - 3, ny + 9]], cerrada: true, relleno: TINTA, capa: 'NORTE', grosor: 0.2, color: TINTA });
    T(nx, ny + 13, 'N', { tam: 2.6, fuente: 'Helvetica-Bold', alinear: 'centro', capa: 'NORTE' });

    // escala gráfica y numérica
    var largo = P.pasoBonito(35 * escala / 1000), lp = largo * t.k, ex = area.x + 6, ey = area.y + area.alto - 12;
    R(ex, ey - 0.6, lp / 2, 1.2, { relleno: TINTA, capa: 'ESCALA', grosor: 0.15, color: TINTA });
    R(ex + lp / 2, ey - 0.6, lp / 2, 1.2, { capa: 'ESCALA', grosor: 0.15, color: TINTA });
    T(ex, ey - 1.6, '0', { tam: 1.4, alinear: 'centro', color: GRIS, capa: 'ESCALA' });
    T(ex + lp / 2, ey - 1.6, miles(largo / 2, decimalesDe(largo / 2)), { tam: 1.4, alinear: 'centro', color: GRIS, capa: 'ESCALA' });
    T(ex + lp, ey - 1.6, miles(largo, decimalesDe(largo)) + ' m', { tam: 1.4, alinear: 'centro', color: GRIS, capa: 'ESCALA' });
    T(ex, ey + 3.4, 'ESCALA 1:' + miles(escala, 0), { tam: 1.8, fuente: 'Helvetica-Bold', capa: 'ESCALA' });

    /* ---------- columna: cuadro, superficie, notas y membrete ---------- */
    var cw = colW - 6, cx0 = colX + 3, hm = 56, yMem = H - M - hm;
    var notas = renglones(mb.notas, 'Helvetica', 1.6, cw);
    var altoNotas = notas.length ? 4 + notas.length * 2.6 : 0;
    var altoSup = cuadro ? 10 : 0;

    var filas = [];
    if (cuadro) {
      filas.push({ est: '', pv: '', rumbo: '', dist: '', v: cuadro.inicial.v, y: miles(cuadro.inicial.y, 3), x: miles(cuadro.inicial.x, 3) });
      cuadro.filas.forEach(function (f) {
        filas.push({ est: f.est, pv: f.pv, rumbo: RA.formatearRumbo(f.rumbo), dist: f.distancia.toFixed(3), v: f.v, y: miles(f.y, 3), x: miles(f.x, 3) });
      });
    }
    var FR = [0.085, 0.085, 0.25, 0.145, 0.075, 0.18, 0.18], CLAVES = ['est', 'pv', 'rumbo', 'dist', 'v', 'y', 'x'];
    var tamT = 2;
    CLAVES.forEach(function (k, i) {
      var largoMax = filas.reduce(function (m, f) { return Math.max(m, String(f[k]).length); }, 2);
      tamT = Math.min(tamT, FR[i] * cw * ALTO_LETRA / (0.6 * (largoMax + 1)));
    });
    tamT = Math.max(1.1, tamT);
    var fila = tamT * 2.1, cab = fila * 2.2;

    function tabla(x, y, lista) {
      var w = cw, xs = [x];
      FR.forEach(function (f, i) { xs.push(xs[i] + f * w); });
      R(x, y, w, cab, { relleno: CAB, sinTrazo: true, capa: 'CUADRO', color: CAB });
      var tc = { tam: tamT * 0.95, fuente: 'Helvetica-Bold', alinear: 'centro', capa: 'CUADRO' };
      T((xs[0] + xs[2]) / 2, y + cab * 0.4, 'LADO', tc);
      T((xs[0] + xs[1]) / 2, y + cab * 0.88, 'EST', tc); T((xs[1] + xs[2]) / 2, y + cab * 0.88, 'PV', tc);
      T((xs[2] + xs[3]) / 2, y + cab * 0.64, 'RUMBO', tc); T((xs[3] + xs[4]) / 2, y + cab * 0.64, 'DISTANCIA', Object.assign({}, tc, { tam: Math.min(tc.tam, FR[3] * w * ALTO_LETRA / (0.66 * 10)) }));
      T((xs[4] + xs[5]) / 2, y + cab * 0.64, 'V', tc);
      T((xs[5] + xs[7]) / 2, y + cab * 0.4, 'COORDENADAS', tc);
      T((xs[5] + xs[6]) / 2, y + cab * 0.88, 'Y', tc); T((xs[6] + xs[7]) / 2, y + cab * 0.88, 'X', tc);
      L(xs[0], y + cab / 2, xs[2], y + cab / 2, { capa: 'CUADRO', grosor: 0.15, color: LINEA });
      L(xs[5], y + cab / 2, xs[7], y + cab / 2, { capa: 'CUADRO', grosor: 0.15, color: LINEA });
      var yy = y + cab;
      lista.forEach(function (f) {
        CLAVES.forEach(function (k, i) {
          var numero = k === 'dist' || k === 'y' || k === 'x';
          T(numero ? xs[i + 1] - 0.8 : (xs[i] + xs[i + 1]) / 2, yy + fila * 0.72, f[k], { tam: tamT, fuente: 'Courier', alinear: numero ? 'der' : 'centro', capa: 'CUADRO' });
        });
        L(x, yy + fila, x + w, yy + fila, { capa: 'CUADRO', grosor: 0.1, color: LINEA });
        yy += fila;
      });
      R(x, y, w, yy - y, { capa: 'CUADRO', grosor: 0.25, color: TINTA });
      for (var i = 1; i < 7; i++) L(xs[i], y + (i === 1 || i === 6 ? cab / 2 : 0), xs[i], yy, { capa: 'CUADRO', grosor: 0.15, color: LINEA });
      return yy;
    }

    function superficie(x, y) {
      var s = 'SUPERFICIE = ' + miles(cuadro.superficie, 3) + ' m²';
      T(x, y + 3, s, { tam: 2.1, fuente: 'Helvetica-Bold', capa: 'CUADRO' });
      T(x + anchoMm(s, 'Helvetica-Bold', 2.1) + 2, y + 3, '(' + CU.formatoHectareas(cuadro.superficie) + ' ha)', { tam: 1.8, capa: 'CUADRO' });
      T(x, y + 7, 'PERÍMETRO = ' + miles(cuadro.perimetro, 3) + ' m', { tam: 1.8, capa: 'CUADRO' });
      return y + altoSup;
    }
    function notasEn(x, y) {
      if (!notas.length) return y;
      T(x, y + 2.6, 'NOTAS', { tam: 1.6, fuente: 'Helvetica-Bold', color: GRIS, capa: 'NOTAS' });
      notas.forEach(function (r, i) { T(x, y + 5.4 + i * 2.6, r, { tam: 1.6, capa: 'NOTAS' }); });
      return y + altoNotas;
    }

    var yCol = M + 4;
    var restantes = filas.slice();
    if (cuadro) {
      T(cx0, yCol + 2.6, 'CUADRO DE CONSTRUCCIÓN', { tam: 2.4, fuente: 'Helvetica-Bold', capa: 'CUADRO' });
      yCol += 5;
      var limite = yMem - 3 - altoSup - altoNotas;
      var caben = Math.max(1, Math.floor((limite - yCol - cab) / fila));
      if (caben < restantes.length && caben >= 3) caben = caben - 1;   // deja lugar al letrero de "sigue"
      var primeras = restantes.splice(0, caben);
      yCol = tabla(cx0, yCol, primeras);
      if (restantes.length) T(cx0 + cw, yCol + 2.4, 'Sigue en la lámina 2', { tam: 1.4, alinear: 'der', color: GRIS, capa: 'CUADRO' });
      else yCol = superficie(cx0, yCol + 1);
    }
    if (!restantes.length) notasEn(cx0, yCol + 1);

    /* ---------- láminas siguientes: el resto del cuadro, en columnas ---------- */
    while (restantes.length) {
      nueva(); marcoHoja();
      var x = M + 3, yTop = M + 4;
      T(x, yTop + 2.6, 'CUADRO DE CONSTRUCCIÓN (continuación)', { tam: 2.4, fuente: 'Helvetica-Bold', capa: 'CUADRO' });
      yTop += 5;
      while (restantes.length && x + cw <= W - M - 3 + 1e-6) {
        var fondo = x + cw > colX ? yMem - 3 : H - M - 4;
        var cuantas = Math.max(1, Math.floor((fondo - (altoSup + altoNotas) - yTop - cab) / fila));
        var bloque = restantes.splice(0, cuantas);
        var yFin = tabla(x, yTop, bloque);
        if (!restantes.length) { var y2 = superficie(x, yFin + 1); notasEn(x, y2 + 1); }
        x += cw + 6;
      }
    }

    // membrete en cada lámina
    hojas.forEach(function (h, i) {
      el = h.el;
      var x = colX, y = yMem, w = colW;
      L(x, y, x + w, y, { capa: 'MEMBRETE', grosor: 0.35, color: TINTA });
      var p = 2, tw = w - 2 * p;
      T(x + p, y + 5.2, recortar(mb.titulo || 'PLANO', 'Helvetica-Bold', 3, tw), { tam: 3, fuente: 'Helvetica-Bold', capa: 'MEMBRETE' });
      T(x + p, y + 10, recortar(mb.predio, 'Helvetica', 2, tw), { tam: 2, capa: 'MEMBRETE' });
      y += 13; L(x, y, x + w, y, { capa: 'MEMBRETE', grosor: 0.2, color: TINTA });
      function campo(cx, cy, ancho, etq, valor) {
        T(cx + p, cy + 2.8, etq, { tam: 1.25, color: GRIS, capa: 'MEMBRETE' });
        T(cx + p, cy + 6.4, recortar(valor || '', 'Helvetica', 1.8, ancho - 2 * p), { tam: 1.8, capa: 'MEMBRETE' });
      }
      campo(x, y, w, 'PROPIETARIO', mb.propietario); campo(x, y + 7.5, w, 'UBICACIÓN', mb.ubicacion);
      y += 15; L(x, y, x + w, y, { capa: 'MEMBRETE', grosor: 0.2, color: TINTA });
      campo(x, y, w, 'SISTEMA DE COORDENADAS', mb.sistema);
      y += 8; L(x, y, x + w, y, { capa: 'MEMBRETE', grosor: 0.2, color: TINTA });
      var c3 = w / 3;
      campo(x, y, c3, 'SUPERFICIE', cuadro ? miles(cuadro.superficie, 3) + ' m²' : '');
      campo(x + c3, y, c3, 'ESCALA', '1:' + miles(escala, 0));
      campo(x + 2 * c3, y, c3, 'FECHA', fechaLarga(mb.fecha));
      L(x + c3, y, x + c3, y + 20, { capa: 'MEMBRETE', grosor: 0.2, color: TINTA });
      L(x + 2 * c3, y, x + 2 * c3, y + 20, { capa: 'MEMBRETE', grosor: 0.2, color: TINTA });
      y += 10; L(x, y, x + w, y, { capa: 'MEMBRETE', grosor: 0.2, color: TINTA });
      campo(x, y, c3, 'ELABORÓ', mb.elaboro); campo(x + c3, y, c3, 'REVISÓ', mb.reviso);
      campo(x + 2 * c3, y, c3, 'LÁMINA', (i + 1) + ' de ' + hojas.length);
    });

    return { ancho: W, alto: H, escala: escala, escalaAuto: auto, t: t, hojas: hojas, avisos: avisos, cuadro: cuadro };
  }

  /* ---------- salida en PDF ---------- */
  function pdf(a, titulo) {
    var doc = PDF.crear({ titulo: titulo || 'Plano', ancho: Math.round(a.ancho * PT * 100) / 100, alto: Math.round(a.alto * PT * 100) / 100 });
    a.hojas.forEach(function (h) {
      doc.pagina();
      h.el.forEach(function (e) {
        var g = (e.grosor || 0.2) * PT;
        if (e.t === 'linea') doc.linea(e.x1 * PT, e.y1 * PT, e.x2 * PT, e.y2 * PT, { trazo: e.color, grosor: g });
        else if (e.t === 'poli') {
          var p = e.pts.map(function (q) { return [q[0] * PT, q[1] * PT]; });
          if (e.cerrada) doc.poligono(p, { relleno: e.relleno, trazo: e.sinTrazo ? false : e.color, grosor: g });
          else for (var i = 1; i < p.length; i++) doc.linea(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], { trazo: e.color, grosor: g });
        } else if (e.t === 'circulo') doc.circulo(e.x * PT, e.y * PT, e.r * PT, { relleno: e.relleno, trazo: e.color, grosor: g });
        else if (e.t === 'texto') doc.texto(e.x * PT, e.y * PT, e.txt, { tam: e.tam / ALTO_LETRA * PT, fuente: e.fuente, color: e.color, alinear: e.alinear === 'izq' ? undefined : e.alinear });
      });
    });
    return doc.bytes();
  }

  /* ---------- salida en DXF (espacio modelo, a escala) ---------- */
  /** Texto para DXF: ° como %%d y lo que no es ASCII como \U+XXXX (AutoCAD lo lee igual en cualquier idioma). */
  function textoDxf(s) {
    return String(s).replace(/[\r\n]/g, ' ').replace(/°/g, '%%d').replace(/[^\x20-\x7E]/g, function (c) {
      return '\\U+' + ('0000' + c.charCodeAt(0).toString(16).toUpperCase()).slice(-4);
    });
  }
  function num(v) { return (Math.round(v * 1e6) / 1e6).toFixed(6).replace(/\.?0+$/, '') || '0'; }
  function dxf(a) {
    var t = a.t, g = ['0', 'SECTION', '2', 'ENTITIES'];
    a.hojas.forEach(function (h, k) {
      var dx = k * (a.ancho + 20);   // las láminas siguientes, a la derecha
      var E = function (x) { return t.cE + (x + dx - t.cx) / t.k; }, N = function (y) { return t.cN - (y - t.cy) / t.k; };
      h.el.forEach(function (e) {
        var capa = 'PLANO_' + (e.capa || 'MARCO'), col = ACI[e.capa] != null ? ACI[e.capa] : 7;
        if (e.t === 'linea') g.push('0', 'LINE', '8', capa, '62', String(col), '10', num(E(e.x1)), '20', num(N(e.y1)), '30', '0', '11', num(E(e.x2)), '21', num(N(e.y2)), '31', '0');
        else if (e.t === 'poli') {
          if (e.sinTrazo && e.capa !== 'MARCO') return;   // fondos de color: solo en el PDF
          // POLYLINE/VERTEX/SEQEND, como todo el archivo (DXF R12): LWPOLYLINE no existe en R12 y hay programas que no lo abren
          g.push('0', 'POLYLINE', '8', capa, '62', String(col), '66', '1', '10', '0', '20', '0', '30', '0', '70', e.cerrada ? '1' : '0');
          e.pts.forEach(function (q, i) {
            var exacto = k === 0 && e.en && e.en[i];
            g.push('0', 'VERTEX', '8', capa, '10', num(exacto ? e.en[i][0] : E(q[0])), '20', num(exacto ? e.en[i][1] : N(q[1])), '30', '0');
          });
          g.push('0', 'SEQEND', '8', capa);
        } else if (e.t === 'circulo') {
          var ce = k === 0 && e.en ? e.en[0] : E(e.x), cn = k === 0 && e.en ? e.en[1] : N(e.y);
          g.push('0', 'CIRCLE', '8', capa, '62', String(col), '10', num(ce), '20', num(cn), '30', '0', '40', num(e.r / t.k));
        } else if (e.t === 'texto') {
          var j = e.alinear === 'centro' ? '1' : e.alinear === 'der' ? '2' : '0';
          g.push('0', 'TEXT', '8', capa, '62', String(col), '10', num(E(e.x)), '20', num(N(e.y)), '30', '0', '40', num(e.tam / t.k), '1', textoDxf(e.txt));
          if (j !== '0') g.push('72', j, '11', num(E(e.x)), '21', num(N(e.y)), '31', '0');
        }
      });
    });
    g.push('0', 'ENDSEC', '0', 'EOF');
    return g.join('\r\n') + '\r\n';
  }

  /* ---------- vista previa en SVG ---------- */
  function rgb(c) { return c ? 'rgb(' + c.map(function (v) { return Math.round(v * 255); }).join(',') + ')' : 'none'; }
  function escXml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function svg(a, i) {
    var h = a.hojas[i || 0], o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + a.ancho + ' ' + a.alto + '" class="plano-vista" role="img" aria-label="Vista previa del plano">',
      '<rect width="' + a.ancho + '" height="' + a.alto + '" fill="#fff"/>'];
    h.el.forEach(function (e) {
      var tr = ' stroke="' + rgb(e.color) + '" stroke-width="' + (e.grosor || 0.2) + '"';
      if (e.t === 'linea') o.push('<line x1="' + e.x1 + '" y1="' + e.y1 + '" x2="' + e.x2 + '" y2="' + e.y2 + '"' + tr + '/>');
      else if (e.t === 'poli') {
        var p = e.pts.map(function (q) { return q[0].toFixed(2) + ',' + q[1].toFixed(2); }).join(' ');
        o.push('<' + (e.cerrada ? 'polygon' : 'polyline') + ' points="' + p + '" fill="' + (e.relleno ? rgb(e.relleno) : 'none') + '"' + (e.sinTrazo ? ' stroke="none"' : tr) + '/>');
      } else if (e.t === 'circulo') o.push('<circle cx="' + e.x + '" cy="' + e.y + '" r="' + e.r + '" fill="' + rgb(e.relleno || [1, 1, 1]) + '"' + tr + '/>');
      else if (e.t === 'texto') {
        o.push('<text x="' + e.x.toFixed(2) + '" y="' + e.y.toFixed(2) + '" font-size="' + (e.tam / ALTO_LETRA).toFixed(2) + '" font-family="' +
          (e.fuente === 'Courier' ? 'Courier New,monospace' : 'Helvetica,Arial,sans-serif') + '"' + (e.fuente === 'Helvetica-Bold' ? ' font-weight="700"' : '') +
          ' fill="' + rgb(e.color) + '" text-anchor="' + (e.alinear === 'centro' ? 'middle' : e.alinear === 'der' ? 'end' : 'start') + '">' + escXml(e.txt) + '</text>');
      }
    });
    o.push('</svg>');
    return o.join('');
  }

  return { armar: armar, pdf: pdf, dxf: dxf, svg: svg, textoDxf: textoDxf, renglones: renglones };
});
