/*
 * Memoria de cálculo en PDF (carta, vertical): los datos y el resultado de una pestaña de Cálculos en una hoja para
 * entregar o archivar. Solo acomoda: lo que va en la hoja lo junta CalcUI (js/ui/calculos.js) de lo que ya se ve en la
 * pestaña, y el PDF lo arma js/lib/pdf.js. Sin DOM: se prueba en Node (pruebas/reporte-pdf.test.js).
 *
 *   ReportePDF.generar({
 *     calculo: 'Poligonal', titulo: 'Resultado · poligonal cerrada', fecha: '2026-12-21', libreta: 'Predio 5',
 *     bloques: [
 *       { tipo: 'seccion', texto: 'Datos' },
 *       { tipo: 'pares', titulo: 'Tipo', pares: [['Tipo de poligonal', 'Cerrada']], fuerte: false },
 *       { tipo: 'tabla', titulo: 'Registro', columnas: ['Est.', 'Ángulo'], filas: [['1', '90 00 00']] },
 *       { tipo: 'nota', texto: '…', error: false },
 *       { tipo: 'dibujo', ancho: 260, alto: 220, elementos: [
 *           { t: 'linea', pts: [[x, y], …], cerrado, relleno, punteado }, { t: 'circulo', x, y, r, relleno },
 *           { t: 'texto', x, y, texto, alinear: 'izq' | 'centro' | 'der' }] }
 *     ]
 *   }) → Uint8Array
 */
(function (raiz, fabrica) {
  var modulo = fabrica(raiz.PDF || (typeof require === 'function' ? require('../lib/pdf.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else raiz.ReportePDF = modulo;
})(typeof self !== 'undefined' ? self : this, function (PDF) {
  'use strict';

  var W = 612, H = 792, M = 40, ANCHO = W - 2 * M, ARRIBA = 50, FONDO = H - 48;
  // los mismos colores que el cuadro de construcción (js/ui/cuadro-pdf.js)
  var TINTA = [0.055, 0.153, 0.278], GRIS = [0.29, 0.373, 0.478], LINEA = [0.765, 0.804, 0.851];
  var PETROLEO = [0.102, 0.239, 0.42], RELLENO = [0.91, 0.941, 0.996], CABEZA = [0.925, 0.937, 0.953];
  var NARANJA = [0.949, 0.416, 0.106], ROJO = [0.7, 0.13, 0.1];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var MAX_ELEMENTOS = 6000; // un dibujo más grande (perfil de kilómetros) no cabe legible en media hoja

  // Lo que no existe en las letras del PDF (WinAnsi) se escribe con letras.
  var CAMBIOS = { 'Δ': 'Delta ', '∆': 'Delta ', 'Σ': 'Suma ', '√': 'raíz ', '→': '->', '←': '<-', '↔': '<->', '≈': '~',
    '≤': '<=', '≥': '>=', '≠': '<>', '∞': 'inf.', 'α': 'alfa', 'β': 'beta', 'θ': 'teta', 'φ': 'fi', 'λ': 'lambda', 'σ': 's',
    '▲': '', '\u00a0': ' ', '\u2009': ' ', '\u202f': ' ' };
  var MAX_TEXTO = 3000; // un dato más largo es un error de captura (texto pegado): se corta y no traba la hoja
  function limpio(t) {
    var s = String(t == null ? '' : t);
    if (s.length > MAX_TEXTO) s = s.slice(0, MAX_TEXTO) + '…';
    return s.replace(/[Δ∆Σ√→←↔≈≤≥≠∞αβθφλσ▲\u00a0\u2009\u202f]/g, function (c) { return CAMBIOS[c]; })
      .replace(/\s+/g, ' ').trim();
  }
  function fechaLarga(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return p ? +p[3] + ' de ' + MESES[+p[2] - 1] + ' de ' + p[1] : (iso || '');
  }

  // El ancho de cada letra se mide una sola vez; cortar un texto largo es entonces una sola pasada (no volver a medir
  // el texto entero en cada intento, que con miles de letras tardaba minutos).
  function anchos(t, fuente, tam) {
    var a = new Array(t.length);
    for (var i = 0; i < t.length; i++) a[i] = PDF.ancho(t.charAt(i), fuente, tam);
    return a;
  }
  function suma(a, desde, hasta) { var w = 0; for (var i = desde; i < hasta; i++) w += a[i]; return w; }
  /** Cuántas letras, desde `desde`, caben en `ancho` (al menos una, para avanzar siempre). */
  function caben(a, desde, ancho) {
    var w = 0, k = desde;
    while (k < a.length && w + a[k] <= ancho) { w += a[k]; k++; }
    return Math.max(1, k - desde);
  }

  /** Parte un texto en renglones que caben en `ancho`; una palabra más larga que el renglón se corta. */
  function partir(texto, fuente, tam, ancho) {
    var renglones = [], actual = '', wAct = 0, esp = PDF.ancho(' ', fuente, tam);
    limpio(texto).split(' ').forEach(function (p) {
      var a = anchos(p, fuente, tam), w = suma(a, 0, a.length);
      if (w > ancho) {
        if (actual) renglones.push(actual);
        var i = 0;
        while (i < p.length) {
          var n = caben(a, i, ancho);
          actual = p.slice(i, i + n); wAct = suma(a, i, i + n); i += n;
          if (i < p.length) renglones.push(actual);
        }
      } else if (actual && wAct + esp + w <= ancho) { actual += ' ' + p; wAct += esp + w; }
      else { if (actual) renglones.push(actual); actual = p; wAct = w; }
    });
    if (actual) renglones.push(actual);
    return renglones.length ? renglones : [''];
  }
  /** Recorta con "…" lo que no cabe (celdas de tablas muy anchas). */
  function recortar(texto, fuente, tam, ancho) {
    var t = limpio(texto), a = anchos(t, fuente, tam);
    if (suma(a, 0, a.length) <= ancho) return t;
    return t.slice(0, caben(a, 0, ancho - PDF.ancho('…', fuente, tam))) + '…';
  }
  // números (con signo, miles, unidades cortas o grados) a la derecha, como en una planilla
  function esNumero(t) {
    var s = limpio(t);
    return /^[-+−]?\d[\d,.]*(\s?(m|mm|m²|%|ha|s|"|ppm))?$/.test(s) || /^[-+]?\d+°/.test(s) || /^\d+ \d+ \d+(\.\d+)?$/.test(s);
  }

  function armar(rep) {
    var doc = PDF.crear({ titulo: limpio('Memoria de cálculo - ' + (rep.calculo || '')) });
    var hoja = 0, y = 0;

    function pie(n, total) {
      doc.poligono([[M + 3.2, H - 30.5], [M + 6.6, H - 24.6], [M - 0.2, H - 24.6]], { relleno: NARANJA, trazo: false }); // ▲ vértice
      doc.texto(M + 10, H - 24, 'Elaborado con TopoPuntos · Zavala Topografía', { tam: 7, color: GRIS });
      doc.texto(W - M, H - 24, 'Hoja ' + n + ' de ' + total, { tam: 7, alinear: 'der', color: GRIS });
    }
    function nuevaHoja() {
      doc.pagina(); hoja++;
      if (hoja === 1) {
        doc.texto(M, 46, 'MEMORIA DE CÁLCULO', { fuente: 'Helvetica-Bold', tam: 7.5, color: GRIS });
        if (rep.fecha) doc.texto(W - M, 46, fechaLarga(rep.fecha), { tam: 8.5, alinear: 'der', color: GRIS });
        doc.texto(M, 66, limpio(rep.calculo || 'Cálculo'), { fuente: 'Helvetica-Bold', tam: 16, color: TINTA });
        y = 66;
        if (rep.titulo) partir(rep.titulo, 'Helvetica', 10, ANCHO).forEach(function (r) { y += 14; doc.texto(M, y, r, { tam: 10, color: TINTA }); });
        if (rep.libreta) { y += 13; doc.texto(M, y, 'Libreta: ' + limpio(rep.libreta), { tam: 8.5, color: GRIS }); }
        y += 9;
        doc.linea(M, y, W - M, y, { trazo: LINEA, grosor: 0.6 });
        y += 6;
      } else {
        doc.texto(M, 40, limpio(rep.calculo || 'Cálculo') + ' (continúa)', { tam: 8, color: GRIS });
        y = ARRIBA - 4;
      }
    }
    function cabe(alto) { if (y + alto > FONDO) nuevaHoja(); }

    function seccion(b) {
      cabe(40);
      y += 18;
      doc.texto(M, y, limpio(b.texto).toUpperCase(), { fuente: 'Helvetica-Bold', tam: 9.5, color: PETROLEO });
      y += 4;
    }
    function subtitulo(t) {
      if (!t) return;
      cabe(30);
      y += 13;
      doc.texto(M, y, limpio(t), { fuente: 'Helvetica-Bold', tam: 8, color: GRIS });
    }
    function pares(b) {
      var lista = (b.pares || []).filter(function (p) { return limpio(p[1]); });
      if (!lista.length) return;
      subtitulo(b.titulo);
      var cols = 3, anchoCol = (ANCHO - (cols - 1) * 12) / cols, tam = b.fuerte ? 10 : 9, fuente = b.fuerte ? 'Helvetica-Bold' : 'Helvetica';
      for (var i = 0; i < lista.length; i += cols) {
        var fila = lista.slice(i, i + cols).map(function (p) {
          return { et: partir(p[0], 'Helvetica', 6.8, anchoCol), val: partir(p[1], fuente, tam, anchoCol) };
        });
        var alto = 6 + Math.max.apply(null, fila.map(function (c) { return c.et.length * 8 + c.val.length * (tam + 2.5); }));
        cabe(alto);
        fila.forEach(function (c, k) {
          var x = M + k * (anchoCol + 12), yy = y + 4;
          c.et.forEach(function (r) { yy += 8; doc.texto(x, yy, r.toUpperCase(), { tam: 6.8, color: GRIS }); });
          c.val.forEach(function (r) { yy += tam + 2.5; doc.texto(x, yy, r, { fuente: fuente, tam: tam, color: TINTA }); });
        });
        y += alto;
      }
    }
    function nota(b) {
      var r = partir(b.texto, 'Helvetica', 8, ANCHO);
      cabe(r.length * 10.5 + 6);
      y += 4;
      r.forEach(function (t) { y += 10.5; doc.texto(M, y, t, { tam: 8, color: b.error ? ROJO : GRIS }); });
    }
    function tabla(b) {
      var cols = (b.columnas || []).map(limpio), filas = (b.filas || []).map(function (f) { return f.map(limpio); });
      if (!cols.length || !filas.length) return;
      subtitulo(b.titulo);
      // anchos según lo que traen; si no caben, letra más chica (hasta 5 pt) y al final se recorta con "…"
      var tam = 7.5, pad = 10;
      function natural(t) {
        return cols.map(function (c, i) {
          var w = PDF.ancho(c, 'Helvetica-Bold', t);
          filas.forEach(function (f) { w = Math.max(w, PDF.ancho(f[i] || '', 'Helvetica', t)); });
          return w + pad;
        });
      }
      var anchos = natural(tam), suma = anchos.reduce(function (a, b) { return a + b; }, 0);
      if (suma > ANCHO) { tam = Math.max(5, tam * ANCHO / suma); anchos = natural(tam); suma = anchos.reduce(function (a, b) { return a + b; }, 0); }
      // una tabla angosta queda de su ancho (no se estira); una ancha se aprieta a la hoja
      var k = Math.min(1, ANCHO / suma), anchoTabla = Math.min(suma, ANCHO);
      anchos = anchos.map(function (w) { return w * k; });
      var alto = tam * 1.9, xs = [M];
      anchos.forEach(function (w, i) { xs.push(xs[i] + w); });
      var der = cols.map(function (_, i) {
        var nums = filas.filter(function (f) { return f[i]; }), si = nums.filter(function (f) { return esNumero(f[i]); }).length;
        return nums.length && si / nums.length >= 0.6;
      });
      function cabecera() {
        doc.rect(M, y, anchoTabla, alto, { relleno: CABEZA, trazo: false });
        cols.forEach(function (c, i) {
          var t = recortar(c, 'Helvetica-Bold', tam, anchos[i] - 4);
          if (der[i]) doc.texto(xs[i + 1] - pad / 2, y + alto * 0.68, t, { fuente: 'Helvetica-Bold', tam: tam, alinear: 'der', color: TINTA });
          else doc.texto(xs[i] + pad / 2, y + alto * 0.68, t, { fuente: 'Helvetica-Bold', tam: tam, color: TINTA });
        });
        y += alto;
      }
      cabe(alto * 3); y += 5; cabecera();
      filas.forEach(function (f) {
        if (y + alto > FONDO) { nuevaHoja(); y += 6; cabecera(); }
        f.forEach(function (c, i) {
          if (i >= cols.length || !c) return;
          var t = recortar(c, 'Helvetica', tam, anchos[i] - 4);
          if (der[i]) doc.texto(xs[i + 1] - pad / 2, y + alto * 0.68, t, { tam: tam, alinear: 'der', color: TINTA });
          else doc.texto(xs[i] + pad / 2, y + alto * 0.68, t, { tam: tam, color: TINTA });
        });
        y += alto;
        doc.linea(M, y, M + anchoTabla, y, { trazo: LINEA, grosor: 0.35 });
      });
    }
    function dibujo(b) {
      var el = (b.elementos || []).slice(0, MAX_ELEMENTOS);
      if (!el.length || !(b.ancho > 0) || !(b.alto > 0)) return;
      var altoCaja = 200, pad = 12;
      cabe(altoCaja + 14);
      y += 10;
      doc.rect(M, y, ANCHO, altoCaja, { trazo: LINEA, grosor: 0.6 });
      var s = Math.min((ANCHO - 2 * pad) / b.ancho, (altoCaja - 2 * pad) / b.alto);
      var ox = M + (ANCHO - b.ancho * s) / 2, oy = y + (altoCaja - b.alto * s) / 2;
      var X = function (v) { return ox + v * s; }, Y = function (v) { return oy + v * s; };
      var ok = function (v) { return Number.isFinite(v); };
      el.forEach(function (e) {
        if (e.t === 'linea' && e.pts && e.pts.length > 1 && e.pts.every(function (p) { return ok(p[0]) && ok(p[1]); })) {
          var o = { trazo: PETROLEO, grosor: 1, punteado: e.punteado ? [3, 2] : null };
          if (e.cerrado) doc.poligono(e.pts.map(function (p) { return [X(p[0]), Y(p[1])]; }), e.relleno ? Object.assign(o, { relleno: RELLENO }) : o);
          else for (var i = 1; i < e.pts.length; i++) doc.linea(X(e.pts[i - 1][0]), Y(e.pts[i - 1][1]), X(e.pts[i][0]), Y(e.pts[i][1]), o);
        } else if (e.t === 'circulo' && ok(e.x) && ok(e.y) && ok(e.r)) {
          doc.circulo(X(e.x), Y(e.y), Math.max(1.5, Math.min(e.r * s, 4)), { relleno: e.relleno ? [1, 1, 1] : null, trazo: TINTA, grosor: 0.7 });
        } else if (e.t === 'texto' && ok(e.x) && ok(e.y) && limpio(e.texto)) {
          doc.texto(X(e.x), Y(e.y), limpio(e.texto), { fuente: 'Helvetica-Bold', tam: 7, color: TINTA, alinear: e.alinear === 'centro' || e.alinear === 'der' ? e.alinear : null });
        }
      });
      y += altoCaja;
    }

    nuevaHoja();
    (rep.bloques || []).forEach(function (b) {
      if (b.tipo === 'seccion') seccion(b);
      else if (b.tipo === 'pares') pares(b);
      else if (b.tipo === 'tabla') tabla(b);
      else if (b.tipo === 'nota') nota(b);
      else if (b.tipo === 'dibujo') dibujo(b);
    });
    // ya se sabe cuántas hojas son: el pie de cada una ("Hoja n de N")
    for (var n = 1; n <= hoja; n++) { doc.irAHoja(n); pie(n, hoja); }
    return doc;
  }

  /** La memoria de cálculo terminada (Uint8Array). */
  function generar(rep) { return armar(rep || {}).bytes(); }

  return { generar: generar, partir: partir, limpio: limpio };
});
