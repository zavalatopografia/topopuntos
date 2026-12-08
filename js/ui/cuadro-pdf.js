/*
 * Hoja del cuadro de construcción en PDF (carta, vertical).
 * Solo acomoda el contenido en la hoja: los cálculos vienen de js/cogo/cuadro.js y el archivo
 * PDF lo arma js/lib/pdf.js. Expone window.CuadroPDF.generar(cuadro, vertices, datos) → Uint8Array.
 */
(function () {
  'use strict';
  var C = window.COGO, PDF = window.PDF;
  var W = 612, H = 792, M = 40, ANCHO = W - 2 * M;
  // colores de Zavala Topografía: azul marino (#0E2747, #1A3D6B), gris azulado y el triángulo naranja (#F26A1B)
  var TINTA = [0.055, 0.153, 0.278], GRIS = [0.29, 0.373, 0.478], LINEA = [0.765, 0.804, 0.851];
  var PETROLEO = [0.102, 0.239, 0.42], RELLENO = [0.91, 0.941, 0.996], CABEZA = [0.925, 0.937, 0.953];
  var NARANJA = [0.949, 0.416, 0.106];
  var COLS = [38, 38, 128, 70, 34, 112, 112]; // EST, PV, RUMBO, DISTANCIA, V, Y, X  (suma 532)
  var FILA = 13, CAB = 26, FONDO_TABLA = 735;
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function miles(v, d) { return v.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function fechaLarga(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return p ? +p[3] + ' de ' + MESES[+p[2] - 1] + ' de ' + p[1] : (iso || '');
  }
  function paso(x) { var p = Math.pow(10, Math.floor(Math.log10(x))), m = x / p; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p; }
  function xCol(i) { var x = M; for (var k = 0; k < i; k++) x += COLS[k]; return x; }

  /* ---------- partes de la hoja ---------- */

  function encabezado(doc, datos) {
    doc.texto(M, 52, datos.titulo || 'CUADRO DE CONSTRUCCIÓN', { fuente: 'Helvetica-Bold', tam: 16, color: TINTA });
    if (datos.fecha) doc.texto(W - M, 52, fechaLarga(datos.fecha), { tam: 9, alinear: 'der', color: GRIS });
    var y = 52;
    if (datos.predio) { y += 18; doc.texto(M, y, datos.predio, { fuente: 'Helvetica-Bold', tam: 11, color: TINTA }); }
    [['Propietario', datos.propietario], ['Ubicación', datos.ubicacion], ['Sistema de coordenadas', datos.sistema]].forEach(function (d) {
      if (!d[1]) return;
      y += 13;
      doc.texto(M, y, d[0] + ':', { fuente: 'Helvetica-Bold', tam: 8.5, color: GRIS });
      doc.texto(M + 4 + PDF.ancho(d[0] + ':', 'Helvetica-Bold', 8.5), y, d[1], { tam: 8.5, color: TINTA });
    });
    y += 10;
    doc.linea(M, y, W - M, y, { trazo: LINEA, grosor: 0.6 });
    return y;
  }

  function croquis(doc, y0, alto, vertices, cuadro) {
    doc.rect(M, y0, ANCHO, alto, { trazo: LINEA, grosor: 0.6 });
    var pad = 34, minN = Infinity, maxN = -Infinity, minE = Infinity, maxE = -Infinity;
    vertices.forEach(function (p) { minN = Math.min(minN, p.n); maxN = Math.max(maxN, p.n); minE = Math.min(minE, p.e); maxE = Math.max(maxE, p.e); });
    var w = Math.max(maxE - minE, 1e-6), h = Math.max(maxN - minN, 1e-6);
    var s = Math.min((ANCHO - 2 * pad) / w, (alto - 2 * pad - 14) / h);
    var ox = M + (ANCHO - w * s) / 2, oy = y0 + (alto - 14 - h * s) / 2;
    var X = function (e) { return ox + (e - minE) * s; }, Y = function (n) { return oy + (maxN - n) * s; };
    var cx = 0, cy = 0;
    vertices.forEach(function (p) { cx += X(p.e); cy += Y(p.n); });
    cx /= vertices.length; cy /= vertices.length;

    doc.poligono(vertices.map(function (p) { return [X(p.e), Y(p.n)]; }), { relleno: RELLENO, trazo: PETROLEO, grosor: 1.2 });
    // distancias a la mitad de cada lado, hacia afuera
    if (vertices.length <= 30) {
      cuadro.filas.forEach(function (f, i) {
        var a = vertices[i], b = vertices[(i + 1) % vertices.length];
        var mx = (X(a.e) + X(b.e)) / 2, my = (Y(a.n) + Y(b.n)) / 2;
        // normal al lado, hacia afuera del polígono; se aparta lo suficiente para que el texto no pise la línea
        var sx = X(b.e) - X(a.e), sy = Y(b.n) - Y(a.n), L = Math.hypot(sx, sy) || 1;
        var nx = -sy / L, ny = sx / L;
        if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
        var txt = f.distancia.toFixed(3), medio = PDF.ancho(txt, 'Courier', 6.5) / 2;
        var sep = 4 + medio * Math.abs(nx) + 3 * Math.abs(ny);
        doc.texto(mx + nx * sep, my + ny * sep + 2.3, txt, { fuente: 'Courier', tam: 6.5, alinear: 'centro', color: GRIS });
      });
    }
    vertices.forEach(function (p) {
      var px = X(p.e), py = Y(p.n), dx = px - cx, dy = py - cy, L = Math.hypot(dx, dy) || 1;
      doc.circulo(px, py, 2.4, { relleno: [1, 1, 1], trazo: TINTA, grosor: 0.8 });
      doc.texto(px + dx / L * 10, py + dy / L * 10 + 3, p.nombre, { fuente: 'Helvetica-Bold', tam: 8, alinear: 'centro', color: TINTA });
    });
    // Norte
    var nx = W - M - 20, ny = y0 + 14;
    doc.poligono([[nx, ny], [nx + 6, ny + 18], [nx, ny + 14], [nx - 6, ny + 18]], { relleno: TINTA, trazo: false });
    doc.texto(nx, ny + 30, 'N', { fuente: 'Helvetica-Bold', tam: 9, alinear: 'centro', color: TINTA });
    // escala gráfica
    var largo = paso(w / 4), px = largo * s, ex = M + 14, ey = y0 + alto - 14;
    doc.linea(ex, ey, ex + px, ey, { trazo: TINTA, grosor: 1 });
    [0, px / 2, px].forEach(function (t) { doc.linea(ex + t, ey - 3, ex + t, ey + 3, { trazo: TINTA, grosor: 0.8 }); });
    doc.texto(ex, ey - 6, '0', { tam: 7, alinear: 'centro', color: GRIS });
    doc.texto(ex + px, ey - 6, (largo >= 1 ? largo : largo.toFixed(2)) + ' m', { tam: 7, alinear: 'centro', color: GRIS });
    doc.texto(ex + px + 12, ey + 2.5, 'Escala gráfica', { tam: 7, color: GRIS });
  }

  function cabeceraTabla(doc, y) {
    doc.rect(M, y, ANCHO, CAB, { relleno: CABEZA, trazo: false });
    var t = { fuente: 'Helvetica-Bold', tam: 7.5, alinear: 'centro', color: TINTA };
    doc.texto(xCol(0) + (COLS[0] + COLS[1]) / 2, y + 9.5, 'LADO', t);
    doc.texto(xCol(0) + COLS[0] / 2, y + 22.5, 'EST', t);
    doc.texto(xCol(1) + COLS[1] / 2, y + 22.5, 'PV', t);
    doc.texto(xCol(2) + COLS[2] / 2, y + 16, 'RUMBO', t);
    doc.texto(xCol(3) + COLS[3] / 2, y + 16, 'DISTANCIA', t);
    doc.texto(xCol(4) + COLS[4] / 2, y + 16, 'V', t);
    doc.texto(xCol(5) + (COLS[5] + COLS[6]) / 2, y + 9.5, 'COORDENADAS', t);
    doc.texto(xCol(5) + COLS[5] / 2, y + 22.5, 'Y', t);
    doc.texto(xCol(6) + COLS[6] / 2, y + 22.5, 'X', t);
    var l = { trazo: LINEA, grosor: 0.6 };
    doc.linea(xCol(0), y + 13, xCol(2), y + 13, l);
    doc.linea(xCol(5), y + 13, xCol(7), y + 13, l);
    return y + CAB;
  }

  function filaTabla(doc, y, f) {
    var t = { fuente: 'Courier', tam: 8, color: TINTA };
    function centro(i, txt) { doc.texto(xCol(i) + COLS[i] / 2, y + 9.3, txt, Object.assign({ alinear: 'centro' }, t)); }
    function der(i, txt) { doc.texto(xCol(i + 1) - 5, y + 9.3, txt, Object.assign({ alinear: 'der' }, t)); }
    centro(0, f.est); centro(1, f.pv); centro(2, f.rumbo); der(3, f.dist); centro(4, f.v); der(5, f.y); der(6, f.x);
    doc.linea(M, y + FILA, W - M, y + FILA, { trazo: LINEA, grosor: 0.35 });
  }

  function marcoTabla(doc, yIni, yFin) {
    var l = { trazo: LINEA, grosor: 0.6 };
    doc.rect(M, yIni, ANCHO, yFin - yIni, { trazo: LINEA, grosor: 0.8 });
    for (var i = 1; i < COLS.length; i++) {
      var dentro = i === 1 || i === 6; // EST|PV y Y|X comparten la primera línea de la cabecera
      doc.linea(xCol(i), yIni + (dentro ? 13 : 0), xCol(i), yFin, l);
    }
  }

  function pie(doc, n, total) {
    doc.poligono([[M + 3.2, H - 30.5], [M + 6.6, H - 24.6], [M - 0.2, H - 24.6]], { relleno: NARANJA, trazo: false }); // ▲ vértice
    doc.texto(M + 10, H - 24, 'Elaborado con TopoPuntos · Zavala Topografía', { tam: 7, color: GRIS });
    doc.texto(W - M, H - 24, 'Hoja ' + n + ' de ' + total, { tam: 7, alinear: 'der', color: GRIS });
  }

  /* ---------- hoja completa ---------- */

  function generar(cuadro, vertices, datos) {
    datos = datos || {};
    var filas = [{ est: '', pv: '', rumbo: '', dist: '', v: cuadro.inicial.v, y: miles(cuadro.inicial.y, 3), x: miles(cuadro.inicial.x, 3) }]
      .concat(cuadro.filas.map(function (f) {
        return { est: f.est, pv: f.pv, rumbo: C.rumboAzimut.formatearRumbo(f.rumbo), dist: f.distancia.toFixed(3), v: f.v, y: miles(f.y, 3), x: miles(f.x, 3) };
      }));

    // 1. acomodo: cuántas filas caben en cada hoja
    var prueba = PDF.crear(); prueba.pagina();
    var yEnc = encabezado(prueba, datos);
    var altoCroquis = filas.length <= 18 ? 300 : 240;
    var yTabla1 = yEnc + 10 + altoCroquis + 16;
    var hojas = [], i = 0, yIni = yTabla1;
    while (i < filas.length) {
      var caben = Math.max(1, Math.floor((FONDO_TABLA - yIni - CAB) / FILA));
      hojas.push({ yIni: yIni, filas: filas.slice(i, i + caben) });
      i += caben; yIni = 60;
    }
    var ultima = hojas[hojas.length - 1];
    var finTabla = ultima.yIni + CAB + ultima.filas.length * FILA;
    var hojaExtra = finTabla + 100 > H - 30; // superficie, perímetro y firma necesitan ~100 pt
    var total = hojas.length + (hojaExtra ? 1 : 0);

    // 2. dibujo
    var doc = PDF.crear({ titulo: (datos.titulo || 'Cuadro de construcción') + (datos.predio ? ' - ' + datos.predio : '') });
    var yFin = 0;
    hojas.forEach(function (hoja, k) {
      doc.pagina();
      if (k === 0) { encabezado(doc, datos); croquis(doc, yEnc + 10, altoCroquis, vertices, cuadro); }
      var y = cabeceraTabla(doc, hoja.yIni);
      hoja.filas.forEach(function (f) { filaTabla(doc, y, f); y += FILA; });
      marcoTabla(doc, hoja.yIni, y);
      pie(doc, k + 1, total);
      yFin = y;
    });
    if (hojaExtra) { doc.pagina(); pie(doc, total, total); yFin = 40; }

    // 3. superficie y firma
    var y2 = yFin + 20;
    var sup = 'SUPERFICIE = ' + miles(cuadro.superficie, 3) + ' m²';
    doc.texto(M, y2, sup, { fuente: 'Helvetica-Bold', tam: 10.5, color: TINTA });
    doc.texto(M + PDF.ancho(sup, 'Helvetica-Bold', 10.5) + 10, y2, '(' + C.cuadro.formatoHectareas(cuadro.superficie) + ' ha)', { tam: 9.5, color: TINTA });
    doc.texto(M, y2 + 15, 'PERÍMETRO = ' + miles(cuadro.perimetro, 3) + ' m', { tam: 9, color: TINTA });
    if (datos.elaboro) {
      var fx = W - M - 180, fy = y2 + 46;
      doc.linea(fx, fy, W - M, fy, { trazo: TINTA, grosor: 0.6 });
      doc.texto(fx + 90, fy + 11, datos.elaboro, { tam: 8.5, alinear: 'centro', color: TINTA });
      doc.texto(fx + 90, fy + 22, 'Elaboró', { tam: 7, alinear: 'centro', color: GRIS });
    }
    return doc.bytes();
  }

  window.CuadroPDF = { generar: generar };
})();
