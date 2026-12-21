/*
 * Interfaz del menú Cálculos · base común.
 * Pestañas, selector de punto de la libreta y utilerías de pantalla que usan las pestañas
 * (js/ui/calc-*.js). Aquí no va ninguna fórmula: esas están en js/cogo/.
 *
 * Usa de index.html: window.Bajada.puntos(), .copiar(texto, aviso), .agregar(punto o lista), .aviso(texto, deshacer),
 * .deshacer(), el evento 'bajada:puntos' que se dispara cada vez que cambia la libreta y 'bajada:seleccion' (se toca
 * un punto en el croquis o en la tabla; "Del croquis" lo cancela para llevar el punto al cálculo).
 */
(function () {
  'use strict';

  // menor y mayor de una lista (Math.min.apply truena con listas de más de ~120 000 datos)
  function menor(a) { var m = Infinity; for (var i = 0; i < a.length; i++) m = Math.min(m, a[i]); return m; }
  function mayor(a) { var m = -Infinity; for (var i = 0; i < a.length; i++) m = Math.max(m, a[i]); return m; }
  var $ = function (s) { return document.querySelector(s); };
  var B = function () { return window.Bajada || {}; };

  function leerNumero(v) {
    var t = String(v == null ? '' : v).trim().replace(',', '.');
    // más de un billón (1e12) no es una medida: es un error de captura (y saldría en notación 1e+25)
    var v = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
    return Math.abs(v) < 1e12 ? v : NaN;
  }
  function f3(v) { return Number.isFinite(v) ? v.toFixed(3) : '—'; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function puntos() { return (B().puntos && B().puntos()) || []; }
  function copiar(txt) { if (B().copiar) B().copiar(txt, 'Resultado copiado'); }
  function aviso(txt) { if (B().aviso) B().aviso(txt); }
  function celda(etiqueta, valor, clase) {
    return '<div class="stat' + (clase ? ' ' + clase : '') + '"><span class="eyebrow">' + etiqueta + '</span><b translate="no">' + valor + '</b></div>';
  }
  function nota(texto, error) { return '<p class="hint' + (error ? ' warn-text' : '') + '">' + texto + '</p>'; }

  /**
   * Recuadro de RESULTADO: aparte de los datos (nunca dentro de un fieldset), tono petróleo tenue,
   * con los valores juntos en una fila. Todas las pestañas deben usarlo.
   * @param {{titulo?, principales, secundarias?, nota?, notaError?, boton?, extra?}} o
   *   principales/secundarias: HTML de celdas (celda()); boton: HTML de botones para el encabezado;
   *   extra: HTML adicional al final, a todo el ancho (por ejemplo, una tabla);
   *   lateral: HTML que va a un lado de las filas de resultados (por ejemplo, un croquis).
   */
  function resultado(o) {
    var titulo = o.titulo || 'Resultado';
    return '<section class="resultado" aria-label="' + esc(titulo) + '">' +
      '<div class="res-head"><span class="res-titulo">' + titulo + '</span><span class="res-botones">' + (o.boton || '') +
        '<button type="button" data-reporte title="Memoria de cálculo: datos y resultado en una hoja">PDF</button></span></div>' +
      (o.nota ? '<p class="res-nota' + (o.notaError ? ' warn-text' : '') + '">' + o.nota + '</p>' : '') +
      (o.lateral ? '<div class="res-con-lateral"><div class="res-filas">' : '') +
      '<div class="res-fila">' + o.principales + '</div>' +
      (o.secundarias ? '<div class="res-fila sec">' + o.secundarias + '</div>' : '') +
      (o.lateral ? '</div>' + o.lateral + '</div>' : '') +
      (o.extra || '') +
      '</section>';
  }

  /* ---------- memoria de cálculo en PDF: lo que se ve en la pestaña, en una hoja (js/ui/reporte-pdf.js) ---------- */
  // sin botón: las conversiones (un solo número) y las que ya arman su propio PDF
  var SIN_REPORTE = ['rumbo', 'gms', 'utm', 'proyeccion', 'cuadro', 'plano'];
  function visible(el) { return !el.closest('[hidden]') && el.getClientRects().length > 0; }
  function limpiar(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }
  function textoSinControles(el) {
    var c = el.cloneNode(true);
    c.querySelectorAll('input,select,textarea,button').forEach(function (x) { x.remove(); });
    return limpiar(c.textContent);
  }
  function valorDe(ctl) {
    if (ctl.tagName === 'SELECT') return ctl.value === '' ? '' : limpiar((ctl.selectedOptions[0] || {}).textContent);
    if (ctl.type === 'checkbox' || ctl.type === 'radio') return ctl.checked ? 'Sí' : '';
    return limpiar(ctl.value);
  }
  // renglones de una tabla como rejilla: una celda que abarca varias columnas o renglones (colspan, rowspan) se reparte
  function rejilla(trs, repetir) {
    var out = [];
    trs.forEach(function (tr, r) {
      out[r] = out[r] || [];
      var c = 0;
      [].forEach.call(tr.children, function (td) {
        while (out[r][c] !== undefined) c++;
        var ctl = td.querySelector('input,select,textarea'), txt = ctl ? valorDe(ctl) : textoSinControles(td);
        var cs = Math.min(td.colSpan || 1, 50), rs = Math.min(td.rowSpan || 1, trs.length - r);
        for (var i = 0; i < rs; i++) for (var j = 0; j < cs; j++) {
          out[r + i] = out[r + i] || [];
          out[r + i][c + j] = j === 0 || repetir ? txt : '';
        }
        c += cs;
      });
    });
    return out.map(function (f) { for (var i = 0; i < f.length; i++) if (f[i] === undefined) f[i] = ''; return f; });
  }
  function tablaDe(t, titulo) {
    // encabezado de dos pisos ("Coordenadas" sobre "Y" y "X"): cada columna junta lo de arriba y lo de abajo
    var cab = rejilla([].slice.call(t.querySelectorAll('thead tr')), true);
    var columnas = [];
    cab.forEach(function (f) { f.forEach(function (txt, i) { if (txt && columnas[i] !== txt) columnas[i] = columnas[i] ? columnas[i] + ' ' + txt : txt; else columnas[i] = columnas[i] || ''; }); });
    var filas = rejilla([].filter.call(t.querySelectorAll('tbody tr, :scope > tr'), visible))
      .filter(function (f) { return f.some(function (x) { return x; }); });
    if (!columnas.length && filas.length) columnas = filas.shift();
    var n = mayor([columnas.length].concat(filas.map(function (f) { return f.length; })));
    while (columnas.length < n) columnas.push('');
    // fuera las columnas vacías (la del botón de quitar)
    var usar = columnas.map(function (c, i) { return !!c || filas.some(function (f) { return f[i]; }); });
    var tomar = function (f) { return f.filter(function (_, i) { return usar[i]; }); };
    return { tipo: 'tabla', titulo: titulo || '', columnas: tomar(columnas), filas: filas.map(tomar) };
  }
  /** Lo dibujado en un SVG (croquis, perfil) como líneas, círculos y textos en las unidades de su viewBox. */
  function dibujoDe(svg) {
    var vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (vb.length !== 4 || !(vb[2] > 0) || !(vb[3] > 0)) return null;
    var el = [];
    function n(nodo, a) { var v = parseFloat(nodo.getAttribute(a)); return Number.isFinite(v) ? v : 0; }
    function puntos(txt, dx, dy) {
      var v = String(txt || '').trim().split(/[\s,]+/).map(Number), out = [];
      for (var i = 0; i + 1 < v.length; i += 2) out.push([v[i] + dx, v[i + 1] + dy]);
      return out;
    }
    // trayectorias con M, L, H, V, Z (de curvas solo se toma el punto final: basta para un croquis)
    function trayectoria(d, dx, dy, o) {
      var t = String(d || '').match(/[MmLlHhVvZzCcSsQqTtAa]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
      var ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
      var x = 0, y = 0, x0 = 0, y0 = 0, cmd = '', act = null, i = 0;
      function cerrar(c) { if (act && act.length > 1) el.push({ t: 'linea', pts: act.map(function (p) { return [p[0] + dx, p[1] + dy]; }), cerrado: c, relleno: c && o.relleno, punteado: o.punteado }); act = null; }
      while (i < t.length) {
        if (/[a-z]/i.test(t[i])) { cmd = t[i++]; if (/z/i.test(cmd)) { x = x0; y = y0; cerrar(true); continue; } }
        var C = cmd.toUpperCase(), rel = cmd !== C, k = ARGS[C];
        if (!k || i + k > t.length) break;
        var a = t.slice(i, i + k).map(Number), px = x, py = y; i += k;
        if (C === 'H') x = (rel ? x : 0) + a[0];
        else if (C === 'V') y = (rel ? y : 0) + a[0];
        else { x = (rel ? x : 0) + a[k - 2]; y = (rel ? y : 0) + a[k - 1]; }
        if (C === 'M') { cerrar(false); x0 = x; y0 = y; act = [[x, y]]; cmd = rel ? 'l' : 'L'; } else { (act = act || [[px, py]]).push([x, y]); }
      }
      cerrar(false);
    }
    function recorrer(nodo, dx, dy) {
      [].forEach.call(nodo.children, function (h) {
        if (el.length > 6000) return;
        var tag = h.tagName.toLowerCase(), cs = getComputedStyle(h);
        if (cs.display === 'none' || cs.visibility === 'hidden' || tag === 'defs' || tag === 'title') return;
        var tr = /translate\(\s*([-+\d.eE]+)(?:[\s,]+([-+\d.eE]+))?/.exec(h.getAttribute('transform') || '');
        var x = dx + (tr ? +tr[1] : 0), y = dy + (tr && tr[2] ? +tr[2] : 0);
        var o = { relleno: !!cs.fill && cs.fill !== 'none' && !/,\s*0\)$/.test(cs.fill), punteado: !!cs.strokeDasharray && cs.strokeDasharray !== 'none' };
        if (tag === 'g' || tag === 'svg') recorrer(h, x, y);
        else if (tag === 'polygon' || tag === 'polyline') el.push({ t: 'linea', pts: puntos(h.getAttribute('points'), x, y), cerrado: tag === 'polygon', relleno: o.relleno, punteado: o.punteado });
        else if (tag === 'line') el.push({ t: 'linea', pts: [[n(h, 'x1') + x, n(h, 'y1') + y], [n(h, 'x2') + x, n(h, 'y2') + y]], punteado: o.punteado });
        else if (tag === 'circle') el.push({ t: 'circulo', x: n(h, 'cx') + x, y: n(h, 'cy') + y, r: n(h, 'r'), relleno: o.relleno });
        else if (tag === 'rect') {
          var rx = n(h, 'x') + x, ry = n(h, 'y') + y, w = n(h, 'width'), hh = n(h, 'height');
          if (w <= 8 && hh <= 8) el.push({ t: 'circulo', x: rx + w / 2, y: ry + hh / 2, r: Math.max(w, hh) / 2, relleno: o.relleno });
          else el.push({ t: 'linea', pts: [[rx, ry], [rx + w, ry], [rx + w, ry + hh], [rx, ry + hh]], cerrado: true, relleno: false, punteado: o.punteado });
        } else if (tag === 'path') trayectoria(h.getAttribute('d'), x, y, o);
        else if (tag === 'text') {
          var anc = h.getAttribute('text-anchor') || cs.textAnchor;
          el.push({ t: 'texto', x: n(h, 'x') + x, y: n(h, 'y') + y, texto: h.textContent, alinear: anc === 'middle' ? 'centro' : anc === 'end' ? 'der' : 'izq' });
        }
      });
    }
    recorrer(svg, -vb[0], -vb[1]);
    return el.length ? { tipo: 'dibujo', ancho: vb[2], alto: vb[3], elementos: el } : null;
  }
  /** Junta los datos que se ven en la pestaña y el resultado `sec` para ReportePDF.generar. */
  function juntarReporte(panel, sec) {
    // fuera: el resultado, lo que no se ve y lo que no es dato del cálculo (el número del punto que se va a agregar)
    var fuera = function (el) { return !!el.closest('.resultado, [data-fuera-del-reporte]') || !visible(el); };
    var bloques = [{ tipo: 'seccion', texto: 'Datos' }];
    var par = function (label) {
      var c = label.querySelector('input,select,textarea');
      return c ? [textoSinControles(label), valorDe(c)] : null;
    };
    var sueltos = { tipo: 'pares', titulo: '', pares: [] };
    bloques.push(sueltos);
    panel.querySelectorAll('label').forEach(function (l) {
      if (fuera(l) || l.closest('fieldset') || l.closest('table')) return;
      var p = par(l); if (p) sueltos.pares.push(p);
    });
    panel.querySelectorAll('fieldset').forEach(function (fs) {
      if (fuera(fs) || (fs.parentElement && fs.parentElement.closest('fieldset'))) return;
      var leg = fs.querySelector('legend'), titulo = leg ? limpiar(leg.textContent) : '';
      var b = { tipo: 'pares', titulo: titulo, pares: [] };
      fs.querySelectorAll('label').forEach(function (l) {
        if (!visible(l) || l.closest('table')) return;
        var p = par(l); if (p) b.pares.push(p);
      });
      if (b.pares.some(function (p) { return p[1]; })) bloques.push(b);
      fs.querySelectorAll('table').forEach(function (t) {
        if (visible(t)) bloques.push(tablaDe(t, b.pares.length ? '' : titulo));
      });
    });
    panel.querySelectorAll('table').forEach(function (t) {
      if (!fuera(t) && !t.closest('fieldset')) bloques.push(tablaDe(t, ''));
    });

    bloques.push({ tipo: 'seccion', texto: 'Resultado' });
    var nota = sec.querySelector('.res-nota');
    if (nota && visible(nota)) bloques.push({ tipo: 'nota', texto: nota.textContent, error: nota.classList.contains('warn-text') });
    sec.querySelectorAll('.res-fila').forEach(function (f) {
      bloques.push({ tipo: 'pares', fuerte: !f.classList.contains('sec'), pares: [].map.call(f.querySelectorAll('.stat'), function (s) {
        var et = s.querySelector('.eyebrow'), b = s.querySelector('b');
        if (!b) return [et ? et.textContent : '', ''];
        var v = b.cloneNode(true);
        v.querySelectorAll('small').forEach(function (x) { x.textContent = ' · ' + x.textContent; });
        return [et ? limpiar(et.textContent) : '', limpiar(v.textContent)];
      }) });
    });
    // primero las tablas (lo que se revisa), luego los dibujos
    sec.querySelectorAll('table').forEach(function (t) { if (visible(t)) bloques.push(tablaDe(t, '')); });
    sec.querySelectorAll('svg').forEach(function (s) {
      if (!visible(s) || s.closest('button')) return;
      var d = dibujoDe(s); if (d) bloques.push(d);
    });
    sec.querySelectorAll('p').forEach(function (p) {
      if (p === nota || !visible(p) || p.closest('figure') || !limpiar(p.textContent)) return;
      bloques.push({ tipo: 'nota', texto: p.textContent, error: p.classList.contains('warn-text') });
    });

    var hoy = new Date(), dos = function (v) { return (v < 10 ? '0' : '') + v; };
    var tab = document.getElementById('tab-' + panel.id.replace(/^panel-/, ''));
    var lib = B().libreta ? B().libreta() : {};
    return {
      calculo: tab ? tab.getAttribute('data-titulo') : 'Cálculo',
      titulo: limpiar((sec.querySelector('.res-titulo') || {}).textContent),
      fecha: hoy.getFullYear() + '-' + dos(hoy.getMonth() + 1) + '-' + dos(hoy.getDate()),
      libreta: lib && !lib.ejemplo ? lib.nombre : '',
      bloques: bloques
    };
  }
  function nombreArchivo(t) {
    return String(t || 'calculo').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'calculo';
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-reporte]');
    if (!b) return;
    var sec = b.closest('.resultado'), panel = b.closest('.calcbody');
    if (!sec || !panel || !window.ReportePDF || !B().guardar) return;
    try {
      var rep = juntarReporte(panel, sec);
      B().guardar('Memoria_' + nombreArchivo(rep.calculo) + (rep.libreta ? '_' + nombreArchivo(rep.libreta) : '') + '.pdf',
        window.ReportePDF.generar(rep), 'application/pdf');
    } catch (e) { aviso('No se pudo armar el PDF: ' + (e && e.message || e)); }
  });
  /**
   * Croquis chico de un polígono (SVG) con nombres de vértices y flecha al Norte.
   * @param {{nombre, n, e}[]} v  @param {string} [pie] texto debajo del croquis
   * @param {{abierto?: boolean, refs?: {nombre, n, e, desde: {n, e}}[]}} [op]
   *   abierto: línea sin cerrar (poligonal ligada o abierta); refs: puntos de referencia, con línea punteada
   */
  function croquis(v, pie, op) {
    op = op || {};
    var refs = (op.refs || []).filter(function (r) { return Number.isFinite(r.n) && Number.isFinite(r.e); });
    var W = 260, H = 220, pad = 28;
    var minN = Infinity, maxN = -Infinity, minE = Infinity, maxE = -Infinity;
    v.concat(refs).forEach(function (p) { minN = Math.min(minN, p.n); maxN = Math.max(maxN, p.n); minE = Math.min(minE, p.e); maxE = Math.max(maxE, p.e); });
    var s = Math.min((W - 2 * pad) / Math.max(maxE - minE, 1e-6), (H - 2 * pad) / Math.max(maxN - minN, 1e-6));
    var ox = (W - (maxE - minE) * s) / 2, oy = (H - (maxN - minN) * s) / 2;
    var X = function (e) { return (ox + (e - minE) * s).toFixed(1); }, Y = function (n) { return (oy + (maxN - n) * s).toFixed(1); };
    var pts = v.map(function (p) { return X(p.e) + ',' + Y(p.n); }).join(' ');
    var out = op.abierto ? '<polyline class="pol-fig" style="fill:none" points="' + pts + '"/>' : '<polygon class="pol-fig" points="' + pts + '"/>';
    refs.forEach(function (r) {
      out += '<line class="pol-fig" style="stroke-dasharray:4 3;stroke-width:1.2" x1="' + X(r.desde.e) + '" y1="' + Y(r.desde.n) + '" x2="' + X(r.e) + '" y2="' + Y(r.n) + '"/>' +
        '<rect class="pol-vx" x="' + (+X(r.e) - 3) + '" y="' + (+Y(r.n) - 3) + '" width="6" height="6"/>' +
        '<text class="pol-lbl" x="' + (+X(r.e) + 6) + '" y="' + (+Y(r.n) - 6) + '">' + esc(r.nombre) + '</text>';
    });
    v.forEach(function (p) {
      out += '<circle class="pol-vx" cx="' + X(p.e) + '" cy="' + Y(p.n) + '" r="3.5"/>' +
        '<text class="pol-lbl" x="' + (+X(p.e) + 6) + '" y="' + (+Y(p.n) - 6) + '">' + esc(p.nombre) + '</text>';
    });
    out += '<g transform="translate(' + (W - 16) + ',14)"><path class="pol-norte" d="M0 0 L6 16 L0 12 L-6 16 Z"/><text class="pol-lbl" x="0" y="28" text-anchor="middle">N</text></g>';
    return '<figure class="pol-croquis"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Croquis del polígono">' + out + '</svg>' +
      (pie ? '<figcaption>' + pie + '</figcaption>' : '') + '</figure>';
  }

  /* Resultados que una pestaña deja para otra (por ejemplo, la poligonal para el cuadro). */
  var compartido = {};
  function compartir(clave, valor) {
    compartido[clave] = valor;
    document.dispatchEvent(new CustomEvent('calc:' + clave));
  }
  function tomar(clave) { return compartido[clave] || null; }

  /** Repite en gris lo que se entendió de lo que escribió el usuario (no es resultado). */
  function leido(texto) { return '<p class="datos-leidos">' + texto + '</p>'; }
  function siguienteNumero() {
    var max = 0;
    puntos().forEach(function (p) { var k = parseInt(p.p, 10); if (String(k) === String(p.p).trim() && k > max) max = k; });
    return String(max + 1);
  }

  /** Agrega un punto calculado a la libreta. Regresa true si se agregó. */
  function agregarALibreta(p) {
    if (!String(p.p || '').trim()) { aviso('Escribe el número del punto nuevo.'); return false; }
    return !!agregarVarios([p]);
  }
  /**
   * Agrega varios puntos calculados de una vez: un solo aviso y un solo "Deshacer". Los que no traen número (p) toman
   * los que siguen al mayor de la libreta. Si algún número ya existe, no se agrega ninguno. Regresa los números o null.
   * textoAviso: el aviso, o una función que lo arma con los números ya en la libreta.
   */
  function agregarVarios(lista, textoAviso) {
    if (!B().agregar || !lista || !lista.length) return null;
    var hay = Object.create(null); puntos().forEach(function (q) { hay[String(q.p)] = true; });
    var sig = parseInt(siguienteNumero(), 10), choca = [];
    var nuevos = lista.map(function (p) {
      var id = String(p.p == null ? '' : p.p).trim();
      if (!id) { while (hay[String(sig)]) sig++; id = String(sig++); }
      if (hay[id]) choca.push(id);
      hay[id] = true;
      return { p: id, n: p.n, e: p.e, z: Number.isFinite(p.z) ? p.z : null, d: p.d || '' };
    });
    if (choca.length) {
      aviso(choca.length === 1 ? 'Ya existe el punto ' + choca[0] + ' en la libreta. Usa otro número.'
        : 'Ya existen en la libreta: ' + choca.slice(0, 5).join(', ') + (choca.length > 5 ? '…' : '') + '. Usa otros números.');
      return null;
    }
    B().agregar(nuevos);
    var ids = nuevos.map(function (p) { return p.p; });
    var txt = typeof textoAviso === 'function' ? textoAviso(ids) : textoAviso || (ids.length === 1 ? 'Punto ' + ids[0] + ' agregado a la libreta'
      : ids.length + ' puntos agregados a la libreta (' + ids[0] + ' a ' + ids[ids.length - 1] + ')');
    if (B().aviso) B().aviso(txt, B().deshacer ? function () { B().deshacer(); } : null);
    return ids;
  }

  /* ---------- "Del croquis": elegir el punto tocándolo en el croquis ---------- */
  var eligiendo = null; // { tomar(p), cancelar() } del campo que está esperando un punto
  document.addEventListener('bajada:seleccion', function (ev) {
    if (!eligiendo || !ev.detail || !ev.detail.p) return;
    ev.preventDefault(); // el croquis no lo marca: el punto va al cálculo
    var e = eligiendo; eligiendo = null; e.tomar(ev.detail.p);
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && eligiendo) { var e = eligiendo; eligiendo = null; e.cancelar(); } });
  // si abren otra pestaña de Cálculos, el punto ya no va al campo que quedó atrás
  document.addEventListener('calc:abierto', function (ev) {
    if (eligiendo && eligiendo.panel && eligiendo.panel.id !== 'panel-' + ev.detail) { var e = eligiendo; eligiendo = null; e.cancelar(true); }
  });
  function irA(el, alto) {
    if (!el) return;
    if (window.Movil && window.Movil.activo()) window.Movil.mostrar(el);
    el.scrollIntoView({ block: alto ? 'start' : 'center', behavior: 'smooth' });
  }

  /* ---------- selector de punto: lista de la libreta + Norte/Este/(Elevación) ---------- */

  function campoPunto(id, titulo, conZ) {
    return '<fieldset><legend>' + titulo + '</legend>' +
      '<div class="setup wide calc-elegir"><label>Punto de la libreta<select id="' + id + 'sel"></select></label>' +
        '<button type="button" id="' + id + 'toc" title="Elegir el punto tocándolo en el croquis">Del croquis</button></div>' +
      '<div class="setup">' +
      '<label>Norte (Y)<input id="' + id + 'n" inputmode="decimal" placeholder="0.000"></label>' +
      '<label>Este (X)<input id="' + id + 'e" inputmode="decimal" placeholder="0.000"></label>' +
      (conZ ? '<label>Elevación (opcional)<input id="' + id + 'z" inputmode="decimal" placeholder="—"></label>' : '') +
      '</div></fieldset>';
  }

  var MUCHOS_PUNTOS = 2000;

  /**
   * Opciones de un <select> de puntos por nombre (renglones de Estación libre y Transformación, bancos de Nivelación).
   * Con libretas grandes solo va el elegido; la lista completa se arma al tocar el <select> (tres renglones con
   * 150 000 puntos tardaban 12 s en abrir la pestaña). o: {primera: 'Elige…', conZ: solo los que tienen elevación}
   */
  function opcionNombre(p, elegido) {
    var v = esc(p.p);
    return '<option value="' + v + '"' + (String(p.p) === elegido ? ' selected' : '') + '>' + v + (p.d ? ' · ' + esc(p.d) : '') + '</option>';
  }
  function opcionesPorNombre(elegido, o, completa) {
    o = o || {};
    elegido = elegido == null ? '' : String(elegido);
    var pts = puntos(), primera = esc(o.primera || 'Elige…');
    if (o.conZ) pts = pts.filter(function (p) { return Number.isFinite(p.z); });
    if (pts.length > MUCHOS_PUNTOS && !completa) {
      var uno = elegido ? pts.filter(function (p) { return String(p.p) === elegido; })[0] : null;
      return '<option value="" data-pendiente' + (o.conZ ? ' data-con-z' : '') + '>' + primera + '</option>' + (uno ? opcionNombre(uno, elegido) : '');
    }
    return '<option value="">' + primera + '</option>' + pts.map(function (p) { return opcionNombre(p, elegido); }).join('');
  }
  function completarLista(ev) {
    var s = ev.target, op = s && s.tagName === 'SELECT' && s.options[0];
    if (!op || !op.hasAttribute('data-pendiente')) return;
    var v = s.value;
    s.innerHTML = opcionesPorNombre(v, { primera: op.textContent, conZ: op.hasAttribute('data-con-z') }, true);
    s.value = v;
  }
  ['pointerdown', 'focusin', 'keydown'].forEach(function (t) { document.addEventListener(t, completarLista, true); });
  /**
   * Para lo que se arma con toda la libreta (listas, planos): fn() corre al cambiar la libreta solo si la pestaña se ve;
   * si no, cuando se abra. Con libretas grandes, abrir un archivo no espera a pestañas que nadie está viendo.
   */
  function alCambiarLibreta(id, fn) {
    var pendiente = false;
    document.addEventListener('bajada:puntos', function () {
      var p = document.getElementById('panel-' + id);
      if (p && !p.hidden) { pendiente = false; fn(); } else pendiente = true;
    });
    document.addEventListener('calc:abierto', function (e) { if (pendiente && e.detail === id) { pendiente = false; fn(); } });
  }
  /** Conecta un campoPunto. alCambiar() se llama cada vez que cambia el punto. */
  function enlazarPunto(id, alCambiar) {
    var sel = $('#' + id + 'sel');
    var campos = ['n', 'e', 'z'].map(function (c) { return $('#' + id + c); }).filter(Boolean);
    var elegido = null; // se sigue al punto (no a su posición) aunque se borren otros

    // con libretas enormes la lista completa se arma hasta que se abre (así abrir o cambiar la libreta no tarda)
    var pendiente = false;
    function opcion(p, i) { return '<option value="' + i + '">' + esc(p.p) + (p.d ? ' · ' + esc(p.d) : '') + '</option>'; }
    function llenar(completa) {
      var pts = puntos();
      var idx = elegido ? pts.indexOf(elegido) : -1;
      if (idx < 0) elegido = null;
      var html = '<option value="">Escribir coordenadas</option>';
      if (pts.length > MUCHOS_PUNTOS && completa !== true) { if (idx >= 0) html += opcion(pts[idx], idx); pendiente = true; }
      else { pts.forEach(function (p, i) { html += opcion(p, i); }); pendiente = false; }
      sel.innerHTML = html;
      sel.value = idx >= 0 ? String(idx) : '';
      if (toc) toc.hidden = !pts.length;
    }
    var toc = $('#' + id + 'toc');
    function dejarDeElegir() { if (toc) toc.classList.remove('activo'); document.body.classList.remove('eligiendo-punto'); }
    if (toc) toc.addEventListener('click', function () {
      if (eligiendo && toc.classList.contains('activo')) { eligiendo = null; dejarDeElegir(); return; }
      if (eligiendo) eligiendo.cancelar(true); // otro campo estaba esperando
      var donde = (sel.closest('fieldset') && sel.closest('fieldset').querySelector('legend') || {}).textContent || 'el cálculo';
      toc.classList.add('activo'); document.body.classList.add('eligiendo-punto');
      eligiendo = {
        panel: sel.closest('.calcbody'),
        tomar: function (p) {
          dejarDeElegir();
          elegido = p; llenar(); mostrar(p); alCambiar();
          irA(sel); sel.focus({ preventScroll: true });
          aviso('Punto ' + p.p + ' → ' + donde.trim());
        },
        cancelar: function (quieto) { dejarDeElegir(); if (!quieto) irA(sel); }
      };
      aviso('Toca el punto en el croquis o en la libreta (Esc cancela)');
      irA(document.getElementById('plot'));
    });
    ['pointerdown', 'focus', 'keydown'].forEach(function (t) { sel.addEventListener(t, function () { if (pendiente) llenar(true); }); });
    // Se muestran TODOS los decimales del punto (no se redondea): los equipos Leica y otros
    // pueden mandar más de 3, y el cálculo debe usar exactamente lo que trae la libreta.
    function exacto(v) {
      if (v == null || !Number.isFinite(v)) return '';
      var s = String(v);
      return /e/i.test(s) ? v.toFixed(15).replace(/0+$/, '').replace(/\.$/, '') : s; // nunca "1e-7"
    }
    // Si el punto trae el texto original del archivo (p.txt), se muestra ese, dígito por dígito.
    function texto(p, k) { return p.txt && p.txt[k] && parseFloat(p.txt[k]) === p[k] ? p.txt[k] : exacto(p[k]); }
    function mostrar(p) {
      $('#' + id + 'n').value = p ? texto(p, 'n') : '';
      $('#' + id + 'e').value = p ? texto(p, 'e') : '';
      if ($('#' + id + 'z')) $('#' + id + 'z').value = p ? texto(p, 'z') : '';
    }
    sel.addEventListener('change', function () {
      elegido = sel.value === '' ? null : puntos()[+sel.value] || null;
      if (elegido) mostrar(elegido);
      alCambiar();
    });
    campos.forEach(function (c) {
      c.addEventListener('input', function () { elegido = null; sel.value = ''; alCambiar(); });
    });
    document.addEventListener('bajada:puntos', llenar);
    llenar();

    return {
      leer: function () {
        var z = $('#' + id + 'z') ? leerNumero($('#' + id + 'z').value) : NaN;
        return { n: leerNumero($('#' + id + 'n').value), e: leerNumero($('#' + id + 'e').value), z: Number.isFinite(z) ? z : null };
      },
      nombre: function (respaldo) { return elegido ? 'punto ' + elegido.p : respaldo; },
      estado: function () { return { elegido: elegido, valores: campos.map(function (c) { return c.value; }) }; },
      poner: function (s) {
        elegido = s.elegido && puntos().indexOf(s.elegido) >= 0 ? s.elegido : null;
        llenar();
        campos.forEach(function (c, i) { c.value = s.valores[i] || ''; });
      }
    };
  }

  /* ---------- menú de Cálculos ----------
     Como las apps actuales (Material 3 de Android, Ajustes de iPhone, Emlid Flow): lista agrupada en secciones,
     cada cálculo con ícono, nombre y una línea de qué hace, y un buscador. En pantalla ancha (PC) la lista queda
     a la izquierda y el cálculo a la derecha ("lista y detalle"); en el teléfono primero la lista y luego el
     cálculo, con flecha para regresar. */
  // Por tarea, en el orden del trabajo, como los colectores y programas de gabinete (Carlson SurvPC: Survey,
  // COGO, Road; CivilCAD: planimetría y altimetría): lo de campo, los cálculos con puntos, el trazo, los predios
  // y sus planos, caminos y terreno, y las conversiones.
  var GRUPOS = [
    { titulo: 'Levantamiento', ids: ['campo', 'estacion', 'poligonal', 'nivelacion'] },
    { titulo: 'Cálculos con puntos', ids: ['inversa', 'radiacion', 'intersecciones', 'linea'] },
    { titulo: 'Replanteo', ids: ['replanteo'] },
    { titulo: 'Predios y planos', ids: ['cuadro', 'division', 'plano'] },
    { titulo: 'Caminos y terreno', ids: ['curvas', 'perfiles', 'superficie'] },
    { titulo: 'Conversiones', ids: ['rumbo', 'gms', 'utm', 'proyeccion', 'transformacion'] }
  ];
  var LLAVE_RECIENTES = 'bajada-calc-recientes', MAX_RECIENTES = 4;
  // desc: lo que hace, en una línea. claves: palabras con que lo busca la gente (además del nombre).
  var INFO = {
    inversa: { desc: 'Distancia, rumbo y azimut entre dos puntos', claves: 'distancia rumbo azimut desnivel pendiente' },
    radiacion: { desc: 'Un punto nuevo desde una estación', claves: 'radiar punto nuevo azimut distancia lateral' },
    intersecciones: { desc: 'Un punto con dos rumbos o dos distancias', claves: 'interseccion cruce rumbo distancia' },
    linea: { desc: 'Cadenamiento, desplazamiento y dividir líneas', claves: 'cadenamiento estacion desplazamiento offset perpendicular dividir eje' },
    campo: { desc: 'Puntos desde los ángulos y distancias del archivo', claves: 'libreta campo observaciones angulos distancias crudos raw gsi sdr rw5 nikon topcon reduccion procesar estacion orientacion' },
    estacion: { desc: 'Dónde quedó el aparato, con puntos conocidos', claves: 'estacion libre interseccion inversa reseccion resection pothenot orientacion' },
    poligonal: { desc: 'Cierre y compensación: cerrada, ligada o abierta', claves: 'poligonal brujula transito minimos cuadrados cierre angular lineal' },
    nivelacion: { desc: 'Registro de nivel, cierre y compensación', claves: 'nivelacion nivel cota elevacion banco estadal' },
    replanteo: { desc: 'Datos para trazar y revisión de lo estacado', claves: 'replanteo trazo estacar stakeout corte relleno' },
    curvas: { desc: 'Curvas horizontales y verticales', claves: 'curva circular vertical camino grado deflexion' },
    perfiles: { desc: 'Perfil del terreno, secciones, corte, terraplén y curva masa', claves: 'perfil seccion transversal rasante subrasante corte terraplen relleno volumen curva masa camino eje talud chaflan' },
    cuadro: { desc: 'Cuadro de construcción y hoja en PDF', claves: 'cuadro construccion superficie area pdf rumbos' },
    plano: { desc: 'Hoja a escala con cuadro y membrete, en PDF y DXF', claves: 'plano entrega lamina hoja escala membrete pdf dxf imprimir cuadricula' },
    division: { desc: 'Separar una superficie de un predio', claves: 'division predio lote fraccion area superficie' },
    superficie: { desc: 'Curvas de nivel y volúmenes de corte y relleno', claves: 'superficie tin curvas nivel volumen corte relleno terreno' },
    rumbo: { desc: 'De rumbo a azimut y al revés', claves: 'rumbo azimut' },
    gms: { desc: 'Grados, minutos y segundos ↔ decimales', claves: 'grados minutos segundos decimal gon' },
    utm: { desc: 'UTM ↔ latitud y longitud, zona por país', claves: 'utm geograficas latitud longitud zona gps' },
    proyeccion: { desc: 'Transversa de Mercator, Lambert y mallas nacionales', claves: 'proyeccion lambert transversa mercator gauss kruger lcc tm epsg inegi posgar magna lambert-93 conica' },
    transformacion: { desc: 'Cambiar de sistema y factor de escala', claves: 'transformacion helmert escala factor combinado arbitrarias' }
  };
  var ICONOS = {
    inversa: '<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M6.6 16.6 17.4 7.4M13 6.5h4.5V11"/>',
    radiacion: '<circle cx="6" cy="17" r="2"/><path d="M7.6 15.6 16.8 6.4M8 17h9.5M7 15.1 11.5 5"/><circle cx="18" cy="5" r="1.5"/><circle cx="19" cy="17" r="1.5"/><circle cx="12" cy="4" r="1.5"/>',
    intersecciones: '<path d="M3 20 21 6M3 6l18 14"/><circle cx="12" cy="13" r="2.2"/>',
    linea: '<path d="M3 18 21 6"/><path d="M6.6 15.6l-1-1.5M11.1 12.6l-1-1.5M15.6 9.6l-1-1.5"/><circle cx="16" cy="16" r="1.8"/><path d="M14.7 14.6 12.6 11.6" stroke-dasharray="1.6 1.6"/>',
    campo: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v18M12 8h4M12 12h4M12 16h3"/>',
    estacion: '<circle cx="12" cy="11" r="2"/><path d="M12 13 8.5 21M12 13l3.5 8M12 13v8"/><circle cx="4" cy="4" r="1.5"/><circle cx="20" cy="4" r="1.5"/><path d="M10.5 9.6 5.2 5.1M13.5 9.6l5.3-4.5" stroke-dasharray="1.6 1.6"/>',
    poligonal: '<path d="M5 8 13 4l7 7-4.5 9L5 17Z"/><circle cx="5" cy="8" r="1.4"/><circle cx="13" cy="4" r="1.4"/><circle cx="20" cy="11" r="1.4"/><circle cx="15.5" cy="20" r="1.4"/><circle cx="5" cy="17" r="1.4"/>',
    nivelacion: '<rect x="3.5" y="6" width="8" height="3.2" rx="1"/><path d="M7.5 9.2v3M7.5 12.2 5 20M7.5 12.2 10 20M18 3v18M18 6h2.2M18 10h2.2M18 14h2.2M18 18h2.2"/>',
    replanteo: '<circle cx="12" cy="10" r="6"/><circle cx="12" cy="10" r="1.8"/><path d="M12 2v3M12 15v7M4 10h3M17 10h3"/>',
    curvas: '<path d="M3 19Q12.5 19 20 5"/><path d="M3 19h9.5L20 5" stroke-dasharray="1.6 1.6"/><circle cx="12.5" cy="19" r="1.2"/>',
    perfiles: '<path d="M3 15c2.5-4 4.5-5 7-3s4.5 1 6-2 3.5-3 5-2"/><path d="M3 13.5 21 9.5" stroke-dasharray="1.6 1.6"/><path d="M3 20h18"/>',
    cuadro: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14.5h18M10 4v16"/>',
    plano: '<rect x="2.5" y="4" width="19" height="16" rx="1.5"/><path d="M15 4v16M15 15h6.5"/><path d="M5 15l3-7 4 2-1 5Z"/>',
    division: '<path d="M4 6h16v13H4Z"/><path d="M13.5 6 9.5 19" stroke-dasharray="1.6 1.6"/>',
    superficie: '<path d="M3 16c3-3 6 1 9-2s6-1 9-4M3 20.5c3-3 6 1 9-2s6-1 9-4M3 11.5c3-3 6 1 9-2s6-1 9-4"/>',
    rumbo: '<circle cx="12" cy="12" r="9"/><path d="M12 5.5l2.4 6.5H9.6Z"/><path d="M12 18.5 9.6 12h4.8Z" opacity=".45"/>',
    gms: '<path d="M4 20h16M4 20 15 6"/><path d="M10.5 20a6.5 6.5 0 0 0-2.3-5"/><circle cx="18" cy="12.5" r="1.7"/>',
    utm: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3 3.2 15 0 18M12 3c-3.2 3-3.2 15 0 18"/>',
    proyeccion: '<path d="M12 3L3 20h18z"/><path d="M7.5 12h9M5.5 16h13M12 3v17"/>',
    transformacion: '<rect x="3" y="12" width="8" height="8" rx="1.5"/><rect x="13" y="4" width="8" height="8" rx="1.5"/><path d="M7 9.5V7a1 1 0 0 1 1-1h2.5M17 14.5V17a1 1 0 0 1-1 1h-2.5"/><path d="M9.3 4.4 10.8 6 9.3 7.6M14.7 16.4 13.2 18l1.5 1.6"/>'
  };
  function icono(id) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      (ICONOS[id] || '<circle cx="12" cy="12" r="8"/>') + '</svg>';
  }
  var CSS =
    // usados hace poco: compactos (solo ícono y nombre)
    '.calc-grupo[data-g="recientes"] .calc-txt small{display:none}' +
    '.calc-grupo[data-g="recientes"] .calc-item{min-height:46px;padding:6px 12px}' +
    '.calc-grupo[data-g="recientes"] .calc-ico{width:32px;height:32px;border-radius:9px}' +
    '.plano-vista{display:block;width:100%;height:auto;max-height:70vh;border:1px solid var(--line);border-radius:6px;background:#fff;margin-top:8px}' +
    '.calc-layout{display:grid;grid-template-columns:1fr;gap:0}' +
    '.calc-nav{padding:12px 14px 16px;display:flex;flex-direction:column;gap:14px;min-width:0}' +
    '.calc-buscar{position:relative}' +
    '.calc-buscar svg{position:absolute;left:12px;top:50%;width:18px;height:18px;transform:translateY(-50%);color:var(--muted);pointer-events:none}' +
    '.calc-buscar input{width:100%;padding-left:38px;border-radius:12px;min-height:44px}' +
    '.calc-grupo h3{margin:0 0 6px 4px;font:600 .72rem var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}' +
    '.calc-lista{display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line);border-radius:14px;overflow:hidden}' +
    '.calc-item{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:10px 12px;min-height:60px;cursor:pointer;border-top:1px solid var(--line);color:var(--ink)}' +
    '.calc-item:first-child{border-top:0}' +
    '.calc-item:hover{background:var(--sunk)}' +
    '.calc-item:focus-visible{outline:2px solid var(--hot);outline-offset:-2px}' +
    '.calc-ico{flex:none;width:40px;height:40px;border-radius:11px;background:var(--accent-soft);color:var(--accent-text);display:grid;place-items:center;transition:background .15s,color .15s}' +
    '.calc-item:hover .calc-ico{background:var(--hot-soft);color:var(--hot)}' +
    '.calc-ico svg{width:22px;height:22px}' +
    '.calc-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}' +
    '.calc-txt b{font-weight:600;font-size:.97rem}' +
    '.calc-txt small{color:var(--muted);font-size:.82rem;line-height:1.3}' +
    '.calc-flecha{flex:none;width:18px;height:18px;color:var(--muted)}' +
    '.calc-item[aria-current=true]{background:var(--hot-soft)}' +
    '.calc-item[aria-current=true] .calc-ico{background:var(--hot);color:var(--hot-ink)}' +
    '.calc-nada{color:var(--muted);font-size:.9rem;margin:4px}' +
    '.calc-main{min-width:0;display:flex;flex-direction:column}' +
    '.calc-barra{display:flex;align-items:center;gap:12px;padding:14px 14px 2px}' +
    '.calc-barra .calc-ico{width:36px;height:36px}' +
    '.calc-barra h3{margin:0;font-size:1.15rem;min-width:0;overflow-wrap:anywhere}' +
    '.calc-barra small{display:block;color:var(--muted);font-size:.85rem}' +
    '.calc-volver{min-height:40px;padding:6px 10px;border-radius:12px}' +
    '.calc-volver svg{width:20px;height:20px}' +
    // teléfono / ventana angosta: o la lista o el cálculo
    '#calc:not(.abierto) .calc-main{display:none}' +
    '#calc.abierto .calc-nav{display:none}' +
    // pantalla ancha: lista a la izquierda (compacta) y cálculo a la derecha
    '@media (min-width:1000px){' +
      '.calc-layout{grid-template-columns:250px minmax(0,1fr)}' +
      '.calc-nav{border-right:1px solid var(--line);position:sticky;top:0;align-self:start;max-height:100vh;overflow:auto;scrollbar-width:thin}' +
      '#calc.abierto .calc-nav{display:flex}' +
      '#calc:not(.abierto) .calc-main{display:flex}' +
      '.calc-nav .calc-txt small,.calc-nav .calc-flecha{display:none}' +
      '.calc-nav .calc-item{min-height:46px;padding:7px 10px}' +
      '.calc-nav .calc-ico{width:32px;height:32px;border-radius:9px}.calc-nav .calc-ico svg{width:19px;height:19px}' +
      '.calc-volver{display:none}' +
    '}' +
    '.calc-inicio{padding:28px 18px;color:var(--muted)}' +
    // botón para ocultar o mostrar la lista (solo en PC; en el teléfono la lista ya va aparte)
    '.calc-plegar{display:none;min-height:38px;width:40px;padding:0;justify-content:center;border-radius:10px}' +
    '.calc-plegar svg{width:20px;height:20px}' +
    '#calc>.sec-head{justify-content:flex-start}' +
    '#calc>.sec-head>label.inline{margin-left:auto}' +
    '@media (min-width:1000px){' +
      '.calc-plegar{display:inline-flex}' +
      '.calc-layout{transition:grid-template-columns .22s ease}' +
      '#calc.lista-oculta .calc-layout{grid-template-columns:0px minmax(0,1fr)}' +
      '#calc.lista-oculta .calc-nav{opacity:0;visibility:hidden;padding:0;border:0;overflow:hidden}' +
      '.calc-nav{transition:opacity .15s ease}' +
    '}' +
    // PC: Cálculos ocupa justo una ventana; el encabezado (ángulos) y el buscador no se van, y la lista y el
    // cálculo se recorren cada uno por su lado. Sin scroll-snap: jalaba la página de regreso a Cálculos al querer pasar a Exportar.
    '@media (min-width:1000px){' +
      '#calc{scroll-margin-top:8px;height:calc(100vh - 16px);min-height:560px;display:flex;flex-direction:column}' +
      '#calc>.sec-head{flex:none}' +
      '.calc-layout{flex:1;min-height:0;grid-template-rows:minmax(0,1fr)}' +
      '.calc-nav{position:static;max-height:none;height:100%;overflow:auto;gap:10px;padding:12px}' +
      '.calc-buscar{position:sticky;top:-12px;z-index:2;background:var(--surface);padding:12px 0 4px;margin-top:-12px}' +
      '.calc-main{overflow:auto;height:100%}' +
      // lista como menú lateral: sin cajas ni rayas, el elegido resaltado
      '.calc-nav .calc-lista{background:none;border:0;border-radius:0;gap:2px}' +
      '.calc-nav .calc-item{border-top:0;border-radius:10px}' +
      '.calc-grupo h3{margin-bottom:4px}' +
      '.calc-pts{grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))}' +
    '}' +
    // pantalla ancha: la lista en dos columnas para que se vean todos los cálculos sin recorrerla
    '@media (min-width:1250px){' +
      '.calc-layout{grid-template-columns:min(30%,440px) minmax(0,1fr)}' +
      '.calc-nav .calc-lista{display:grid;grid-template-columns:1fr 1fr}' +
      '.calc-nav .calc-item{min-height:44px;padding:6px 8px;gap:10px}' +
    '}' +
    // pantallas bajitas (laptop): todo más compacto para que la lista quepa completa
    '@media (min-width:1000px) and (max-height:820px){' +
      '.calc-nav{gap:6px;padding-top:8px}' +
      '.calc-buscar input{min-height:38px}' +
      '.calc-grupo h3{margin:0 0 2px 4px;font-size:.66rem}' +
      '.calc-nav .calc-item{min-height:36px;padding:4px 8px}' +
      '.calc-nav .calc-ico{width:28px;height:28px;border-radius:8px}.calc-nav .calc-ico svg{width:17px;height:17px}' +
      '.calc-nav .calc-txt b{font-size:.92rem}' +
    '}';

  var registradas = 0, menuListo = false, LLAVE_ABIERTO = 'bajada-calc-abierto', LLAVE_LISTA = 'bajada-calc-lista';
  var ICONO_PANEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/></svg>';
  function ponerLista(oculta) {
    $('#calc').classList.toggle('lista-oculta', oculta);
    var b = $('#calcPlegar');
    b.setAttribute('aria-expanded', oculta ? 'false' : 'true');
    b.title = oculta ? 'Mostrar la lista de cálculos' : 'Ocultar la lista de cálculos';
    b.setAttribute('aria-label', b.title);
    try { localStorage.setItem(LLAVE_LISTA, oculta ? 'oculta' : 'visible'); } catch (e) { /* nada */ }
  }
  function armarMenu() {
    if (menuListo) return;
    menuListo = true;
    var estilo = document.createElement('style'); estilo.textContent = CSS; document.head.appendChild(estilo);
    var seccion = $('#calc'), nav = $('#calcTabs'), paneles = $('#calcPanels');
    var plegar = document.createElement('button');
    plegar.type = 'button'; plegar.id = 'calcPlegar'; plegar.className = 'calc-plegar';
    plegar.setAttribute('aria-controls', 'calcTabs'); plegar.innerHTML = ICONO_PANEL;
    var cabeza = seccion.querySelector('.sec-head');
    cabeza.insertBefore(plegar, cabeza.firstChild);
    plegar.addEventListener('click', function () { ponerLista(!seccion.classList.contains('lista-oculta')); });
    nav.className = 'calc-nav'; nav.removeAttribute('role'); nav.setAttribute('aria-label', 'Cálculos');
    var layout = document.createElement('div'); layout.className = 'calc-layout';
    var main = document.createElement('div'); main.className = 'calc-main';
    main.innerHTML = '<div class="calc-barra" id="calcBarra" hidden><button type="button" class="calc-volver" id="calcVolver" aria-label="Regresar a la lista de cálculos">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg> Cálculos</button>' +
      '<span class="calc-ico" id="calcBarraIco"></span><h3 id="calcBarraTit"></h3></div>' +
      '<p class="calc-inicio" id="calcInicio">Elige un cálculo de la lista.</p>';
    seccion.insertBefore(layout, paneles);
    layout.appendChild(nav); layout.appendChild(main); main.appendChild(paneles);
    nav.innerHTML = '<label class="calc-buscar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>' +
      '<input type="search" id="calcBuscar" placeholder="Buscar cálculo" aria-label="Buscar cálculo" autocomplete="off"></label>' +
      '<section class="calc-grupo" data-g="recientes" hidden><h3>Usados hace poco</h3><div class="calc-lista"></div></section>' +
      GRUPOS.map(function (g, i) { return '<section class="calc-grupo" data-g="' + i + '"><h3>' + esc(g.titulo) + '</h3><div class="calc-lista"></div></section>'; }).join('') +
      '<section class="calc-grupo" data-g="otros" hidden><h3>Otros</h3><div class="calc-lista"></div></section>' +
      '<p class="calc-nada" id="calcNada" hidden>No hay cálculos con esa palabra.</p>';
    $('#calcVolver').addEventListener('click', function () { cerrar(); });
    var guardada = null; try { guardada = localStorage.getItem(LLAVE_LISTA); } catch (e) { guardada = null; }
    ponerLista(guardada === 'oculta');
    $('#calcBuscar').addEventListener('input', filtrar);
    window.addEventListener('load', function () {
      var ultimo = null; try { ultimo = sessionStorage.getItem(LLAVE_ABIERTO); } catch (e) { ultimo = null; }
      pintarRecientes();
      if (ultimo && document.getElementById('tab-' + ultimo)) abrir(ultimo, true);
      else if (window.matchMedia('(min-width:1000px)').matches) { var primero = document.querySelector('#calcTabs .calc-item'); if (primero) abrir(primero.id.slice(4), true); }
    });
  }
  function sinAcentos(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function filtrar() {
    var q = sinAcentos($('#calcBuscar').value.trim()), hay = 0;
    document.querySelectorAll('#calcTabs .calc-grupo').forEach(function (g) {
      if (g.getAttribute('data-g') === 'recientes') { g.hidden = !!q || !g.querySelector('.calc-item'); return; }
      var visibles = 0;
      g.querySelectorAll('.calc-item').forEach(function (b) {
        var ok = !q || sinAcentos(b.getAttribute('data-buscar')).indexOf(q) >= 0;
        b.hidden = !ok; if (ok) visibles++;
      });
      g.hidden = !visibles; hay += visibles;
    });
    $('#calcNada').hidden = hay > 0;
  }
  function abrir(id, sinMover) {
    var boton = document.getElementById('tab-' + id); if (!boton) return;
    document.querySelectorAll('#calcTabs .calc-item[id]').forEach(function (o) {
      var activo = o === boton;
      o.setAttribute('aria-current', activo ? 'true' : 'false');
      $('#panel-' + o.id.slice(4)).hidden = !activo;
    });
    $('#calcBarraIco').innerHTML = icono(id);
    $('#calcBarraTit').textContent = boton.getAttribute('data-titulo');
    $('#calcInicio').hidden = true; $('#calcBarra').hidden = false;
    $('#calc').classList.add('abierto');
    try { sessionStorage.setItem(LLAVE_ABIERTO, id); } catch (e) { /* nada */ }
    document.dispatchEvent(new CustomEvent('calc:abierto', { detail: id }));
    if (!sinMover && !window.matchMedia('(min-width:1000px)').matches) $('#calc').scrollIntoView({ block: 'start' });
  }
  /* ---------- usados hace poco (como los comandos recientes de TopoCal o los favoritos de Carlson) ---------- */
  function recientes() {
    var l = []; try { l = JSON.parse(localStorage.getItem(LLAVE_RECIENTES) || '[]'); } catch (e) { l = []; }
    return Array.isArray(l) ? l.filter(function (id) { return document.getElementById('tab-' + id); }) : [];
  }
  function usar(id) {
    var l = recientes().filter(function (x) { return x !== id; });
    l.unshift(id);
    try { localStorage.setItem(LLAVE_RECIENTES, JSON.stringify(l.slice(0, MAX_RECIENTES))); } catch (e) { /* nada */ }
    abrir(id);
    pintarRecientes();
  }
  function pintarRecientes() {
    var g = document.querySelector('#calcTabs .calc-grupo[data-g="recientes"]');
    if (!g) return;
    var lista = g.querySelector('.calc-lista'), ids = recientes();
    lista.innerHTML = '';
    ids.forEach(function (id) {
      var b = document.getElementById('tab-' + id).cloneNode(true);
      b.removeAttribute('id'); b.removeAttribute('aria-controls'); b.removeAttribute('aria-current');
      b.addEventListener('click', function () { usar(id); });
      lista.appendChild(b);
    });
    g.hidden = !ids.length || !!$('#calcBuscar').value.trim();
  }

  function cerrar() {
    $('#calc').classList.remove('abierto');
    try { sessionStorage.removeItem(LLAVE_ABIERTO); } catch (e) { /* nada */ }
    $('#calc').scrollIntoView({ block: 'start' });
  }

  /**
   * Agrega un cálculo al menú (su lugar, ícono y descripción están arriba, en GRUPOS, INFO e ICONOS).
   * @param {{id, titulo, html, iniciar: function(panel)}} t
   */
  function registrar(t) {
    armarMenu();
    registradas++;
    var info = INFO[t.id] || {};
    var boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'calc-item';
    boton.id = 'tab-' + t.id;
    boton.setAttribute('aria-controls', 'panel-' + t.id);
    boton.setAttribute('data-titulo', t.titulo);
    boton.setAttribute('data-buscar', t.titulo + ' ' + (info.desc || '') + ' ' + (info.claves || ''));
    boton.title = info.desc || t.titulo;
    boton.innerHTML = '<span class="calc-ico">' + icono(t.id) + '</span><span class="calc-txt"><b>' + esc(t.titulo) + '</b>' +
      (info.desc ? '<small>' + esc(info.desc) + '</small>' : '') + '</span>' +
      '<svg class="calc-flecha" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
    var panel = document.createElement('div');
    panel.className = 'calcbody' + (SIN_REPORTE.indexOf(t.id) >= 0 ? ' sin-reporte' : '');
    panel.id = 'panel-' + t.id;
    panel.setAttribute('aria-labelledby', 'calcBarraTit');
    panel.hidden = true;
    panel.innerHTML = t.html;
    boton.addEventListener('click', function () { usar(t.id); });
    var g = -1; GRUPOS.forEach(function (x, i) { if (x.ids.indexOf(t.id) >= 0) g = i; });
    var grupo = document.querySelector('#calcTabs .calc-grupo[data-g="' + (g >= 0 ? g : 'otros') + '"]');
    grupo.hidden = false;
    var lista = grupo.querySelector('.calc-lista');
    // en el orden de GRUPOS, aunque los archivos se carguen en otro orden
    var orden = g >= 0 ? GRUPOS[g].ids : [], antesDe = null;
    if (g >= 0) lista.querySelectorAll('.calc-item').forEach(function (o) { if (!antesDe && orden.indexOf(o.id.slice(4)) > orden.indexOf(t.id)) antesDe = o; });
    lista.insertBefore(boton, antesDe);
    $('#calcPanels').appendChild(panel);
    t.iniciar(panel);
  }

  /* ---------- unidad de los ángulos (grados o gon) ----------
     Se configura antes de que las pestañas calculen. Cambiarla recarga la página para que todas se rehagan.
     Las coordenadas geográficas (UTM), los rumbos y las curvas (grado de curvatura) siguen en grados. */
  (function () {
    var CLAVE = 'bajada-angulos', A = window.COGO && window.COGO.angulos;
    if (!A || !A.configurar) return;
    var u = 'gms'; try { u = localStorage.getItem(CLAVE) || 'gms'; } catch (e) { /* nada */ }
    A.configurar(u);
    var cabeza = $('#calc .sec-head');
    if (!cabeza) return;
    var lab = document.createElement('label');
    lab.className = 'inline'; lab.style.marginLeft = 'auto';
    lab.innerHTML = 'Ángulos <select id="calcAngulos"><option value="gms">Grados (° &#39; &quot;)</option><option value="gon">Gon (400 por vuelta)</option></select>';
    cabeza.appendChild(lab);
    var sel = $('#calcAngulos');
    sel.value = A.unidadAngulos();
    sel.addEventListener('change', function () {
      try {
        localStorage.setItem(CLAVE, sel.value);
        sessionStorage.setItem('bajada-aviso', sel.value === 'gon'
          ? 'Ángulos en gon: un número solo (123.4567) se lee como gon; "123 45 30" sigue siendo grados. Rumbos, latitudes y curvas siguen en grados.'
          : 'Ángulos en grados, minutos y segundos.');
      } catch (e) { /* nada */ }
      if (window.Sesion) window.Sesion.sinPreguntar();
      location.reload();
    });
  })();

  window.CalcUI = {
    $: $, leerNumero: leerNumero, f3: f3, esc: esc, celda: celda, nota: nota, resultado: resultado, leido: leido,
    croquis: croquis, compartir: compartir, tomar: tomar,
    puntos: puntos, copiar: copiar, aviso: aviso, siguienteNumero: siguienteNumero, agregarALibreta: agregarALibreta, agregarVarios: agregarVarios, opcionesPorNombre: opcionesPorNombre, juntarReporte: juntarReporte,
    campoPunto: campoPunto, enlazarPunto: enlazarPunto, alCambiarLibreta: alCambiarLibreta, registrar: registrar
  };
})();
