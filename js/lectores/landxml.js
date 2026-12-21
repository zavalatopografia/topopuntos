/*
 * Lector de LandXML 1.0 / 1.1 / 1.2 (el formato de intercambio de Civil 3D, Carlson, TBC, 12d, Leica Infinity…).
 *   - CgPoints → puntos de la libreta (nombre, Norte, Este, elevación; descripción = desc o code). Un punto que solo
 *     trae pntRef toma las coordenadas del punto al que apunta.
 *   - Surfaces → superficies con sus triángulos (Definition TIN: Pnts y Faces; las caras invisibles i="1" no entran).
 *   - Alignments → ejes con sus elementos (CoordGeom: Line, Curve, Spiral, IrregularLine, Chain) y sus rasantes
 *     (Profile → ProfAlign: PVI y ParaCurve).
 *   - Parcels → predios (sus vértices en orden, para el cuadro de construcción).
 *   - PlanFeatures (líneas de rasgos) → líneas del croquis.
 * Lo que no se puede usar todavía (igualdades de cadenamiento, espirales que no son clotoide, curvas verticales
 * circulares o asimétricas, superficies en malla) se avisa en lugar de inventarlo.
 *
 * Unidades (Units → Metric / Imperial, linearUnit): meter, centimeter, millimeter, foot y USSurveyFoot quedan con los
 * números del archivo y la unidad dicha (la app los pasa a metros con "Unidades", como los demás archivos);
 * kilometer, inch y mile se pasan aquí a metros o pies. Sin Units, la unidad queda sin decir y se avisa.
 * LandXML escribe los puntos como "Norte Este Elevación". Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(function () {
    return enNode ? require('../cogo/alineamiento.js') : (raiz.COGO && raiz.COGO.alineamiento);
  });
  if (enNode) module.exports = modulo;
  else raiz.LECTORES_LANDXML = modulo;
})(typeof self !== 'undefined' ? self : this, function (alineamiento) {
  'use strict';

  /* ---------- XML (sin DOMParser, para que funcione igual en Node y en Android) ---------- */

  function entidades(s) {
    if (s.indexOf('&') < 0) return s;
    return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, function (_, k) {
      var c = k.toLowerCase();
      if (c === 'amp') return '&'; if (c === 'lt') return '<'; if (c === 'gt') return '>';
      if (c === 'quot') return '"'; if (c === 'apos') return "'";
      return String.fromCodePoint(c[1] === 'x' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10));
    });
  }
  /** Árbol del XML: {n: nombre sin prefijo, a: atributos, h: hijos, t: texto}. */
  var PROFUNDIDAD = 200;
  function arbol(xml) {
    var re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=>\/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    var raizX = { n: '#', a: {}, h: [], t: '' }, pila = [raizX], m;
    while ((m = re.exec(xml))) {
      var actual = pila[pila.length - 1];
      if (m[1] != null) { actual.t += m[1]; continue; }
      if (m[6] != null) { if (/\S/.test(m[6])) actual.t += entidades(m[6]); continue; }
      if (!m[3]) continue;   // comentario, declaración, DOCTYPE
      var nombre = m[3].replace(/^.*:/, '');
      if (m[2]) {   // cierre: hasta el nodo con ese nombre (tolera etiquetas mal cerradas)
        for (var k = pila.length - 1; k > 0; k--) if (pila[k].n === nombre) { pila.length = k; break; }
        continue;
      }
      var nodo = { n: nombre, a: {}, h: [], t: '' }, ra = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, x;
      while ((x = ra.exec(m[4]))) nodo.a[x[1].replace(/^.*:/, '')] = entidades(x[2] != null ? x[2] : x[3]);
      actual.h.push(nodo);
      if (!m[5]) pila.push(nodo);
      // un LandXML de verdad no pasa de unos 10 niveles; miles (archivo dañado o hecho para trabar la app) no se leen
      if (pila.length > PROFUNDIDAD) throw new Error('El archivo no parece LandXML: trae etiquetas metidas una dentro de otra más de ' + PROFUNDIDAD + ' veces.');
    }
    return raizX;
  }
  function hijos(nodo, nombre) { return nodo ? nodo.h.filter(function (h) { return h.n === nombre; }) : []; }
  function hijo(nodo, nombre) { return nodo ? nodo.h.find(function (h) { return h.n === nombre; }) || null : null; }
  function todos(nodo, nombre, r) {
    r = r || [];
    if (nodo) nodo.h.forEach(function (h) { if (h.n === nombre) r.push(h); todos(h, nombre, r); });
    return r;
  }
  function num(s) {
    var t = String(s == null ? '' : s).trim();
    if (/^[+-]?inf(inity)?$/i.test(t)) return t[0] === '-' ? -Infinity : Infinity;
    return /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(t) ? parseFloat(t) : NaN;
  }
  function palabras(t) { return String(t || '').trim().split(/[\s,]+/).filter(Boolean); }

  /* ---------- unidades ---------- */
  // unidad que entiende la app y factor para llegar a ella (1 = los números quedan como vienen)
  var LINEALES = {
    meter: ['m', 1], metre: ['m', 1], kilometer: ['m', 1000], centimeter: ['cm', 1], millimeter: ['mm', 1],
    foot: ['ft', 1], ussurveyfoot: ['usft', 1], inch: ['ft', 1 / 12], mile: ['ft', 5280]
  };

  /**
   * @param {string} txt  el archivo completo
   * @returns {null | {fmt, unidad, pts, lineas, landxml, note, avisoUnidad?}}  null si no es LandXML
   */
  function leer(txt) {
    var t = String(txt == null ? '' : txt);
    if (!/<([\w.-]+:)?LandXML[\s>]/.test(t.slice(0, 20000))) return null;
    var doc = arbol(t), raizL = todos(doc, 'LandXML')[0];
    if (!raizL) return null;
    var avisos = [];

    var unidades = hijo(raizL, 'Units'), sistema = unidades && (hijo(unidades, 'Metric') || hijo(unidades, 'Imperial'));
    var lin = sistema ? String(sistema.a.linearUnit || '').toLowerCase() : '', u = LINEALES[lin] || null;
    var unidad = u ? u[0] : null, f = u ? u[1] : 1, convertido = f !== 1;
    var avisoUnidad = '';
    if (!sistema) avisoUnidad = 'El LandXML no dice su unidad (falta Units): se tomó en metros. Si viene en pies, cámbialo en "Unidades".';
    else if (!u) avisoUnidad = 'El LandXML dice que su unidad es "' + (sistema.a.linearUnit || '') + '" y no la conozco: se tomó en metros. Revisa "Unidades".';
    function L(x) { return x * f; }

    var cs = hijo(raizL, 'CoordinateSystem'), nombreSistema = '';
    if (cs) nombreSistema = [cs.a.name, cs.a.epsgCode ? 'EPSG ' + cs.a.epsgCode : '', cs.a.horizontalDatum].filter(Boolean).join(' · ');

    /* puntos */
    var porNombre = Object.create(null);
    var cg = todos(raizL, 'CgPoints').length ? todos(raizL, 'CgPoint') : [];
    cg.forEach(function (c) {
      var w = palabras(c.t);
      if (w.length >= 2 && c.a.name != null) porNombre[c.a.name] = { w: w, c: c };
    });
    function coords(nodo) {
      // un punto del CoordGeom o un CgPoint: su texto "N E [Z]" o el punto al que apunta pntRef
      if (!nodo) return null;
      var w = palabras(nodo.t);
      if (w.length < 2 && nodo.a.pntRef != null && porNombre[nodo.a.pntRef]) w = porNombre[nodo.a.pntRef].w;
      var n = num(w[0]), e = num(w[1]), z = w.length > 2 ? num(w[2]) : NaN;
      if (!Number.isFinite(n) || !Number.isFinite(e)) return null;
      return { n: L(n), e: L(e), z: Number.isFinite(z) ? L(z) : null, txt: { n: w[0], e: w[1], z: Number.isFinite(z) ? w[2] : '' } };
    }
    var pts = [];
    cg.forEach(function (c, i) {
      var q = coords(c);
      if (!q) return;
      var p = { p: c.a.name != null ? c.a.name : String(i + 1), n: q.n, e: q.e, z: q.z, d: c.a.desc || c.a.code || '' };
      if (!convertido) p.txt = q.txt;
      pts.push(p);
    });

    /* superficies */
    var superficies = [];
    todos(raizL, 'Surface').forEach(function (s, k) {
      var nombre = s.a.name || 'Superficie ' + (k + 1), def = hijo(s, 'Definition');
      if (!def) { avisos.push('La superficie "' + nombre + '" no trae triángulos (Definition): no se usa.'); return; }
      if (String(def.a.surfType || 'TIN').toUpperCase() !== 'TIN') { avisos.push('La superficie "' + nombre + '" es de malla (grid): todavía no se lee.'); return; }
      var puntos = [], caras = [], invisibles = 0;
      hijos(hijo(def, 'Pnts'), 'P').forEach(function (p) {
        var w = palabras(p.t), n = num(w[0]), e = num(w[1]), z = num(w[2]);
        if (p.a.id != null && Number.isFinite(n) && Number.isFinite(e) && Number.isFinite(z)) puntos.push({ id: p.a.id, n: L(n), e: L(e), z: L(z) });
      });
      hijos(hijo(def, 'Faces'), 'F').forEach(function (c) {
        if (String(c.a.i) === '1') { invisibles++; return; }
        var w = palabras(c.t);
        if (w.length >= 3) caras.push([w[0], w[1], w[2]]);
      });
      if (!caras.length) { avisos.push('La superficie "' + nombre + '" no tiene triángulos.'); return; }
      superficies.push({ nombre: nombre, desc: s.a.desc || '', puntos: puntos, caras: caras, invisibles: invisibles });
    });

    /* elementos de un CoordGeom (ejes, predios y líneas) */
    function elementosDe(cgeom, quien) {
      var r = [];
      if (!cgeom) return r;
      cgeom.h.forEach(function (x) {
        var a = coords(hijo(x, 'Start')), b = coords(hijo(x, 'End')), ini = hijo(x, 'Start'), n0 = r.length;
        if (x.n === 'Line') {
          if (a && b) r.push({ tipo: 'recta', a: a, b: b });
          else avisos.push(quien + ': una recta sin inicio o sin final.');
        } else if (x.n === 'Curve') {
          var cen = coords(hijo(x, 'Center')), pi = coords(hijo(x, 'PI')), R = num(x.a.radius);
          if (!a || !b || (!cen && !pi)) { avisos.push(quien + ': una curva sin sus puntos (Start, End y Center o PI).'); return; }
          if (String(x.a.crvType || 'arc') === 'chord') avisos.push(quien + ': una curva definida por cuerda (crvType="chord"); se usan sus puntos.');
          r.push({ tipo: 'arco', a: a, b: b, centro: cen, pi: pi, radio: Number.isFinite(R) ? L(R) : undefined, sentido: x.a.rot === 'ccw' ? 'ccw' : 'cw' });
        } else if (x.n === 'Spiral') {
          var piS = coords(hijo(x, 'PI')), tipo = String(x.a.spiType || 'clothoid');
          if (!a || !b || !piS) { avisos.push(quien + ': una espiral sin sus puntos (Start, PI y End).'); return; }
          if (tipo !== 'clothoid') avisos.push(quien + ': una espiral de tipo "' + tipo + '"; se calculó como clotoide (la de Civil 3D por omisión).');
          var r1 = num(x.a.radiusStart), r2 = num(x.a.radiusEnd);
          r.push({ tipo: 'espiral', a: a, b: b, pi: piS, sentido: x.a.rot === 'ccw' ? 'ccw' : 'cw', largo: L(num(x.a.length)),
            rIni: Number.isFinite(r1) ? L(r1) : Infinity, rFin: Number.isFinite(r2) ? L(r2) : Infinity });
        } else if (x.n === 'IrregularLine' || x.n === 'Chain') {
          var vs = [];
          if (x.n === 'Chain') palabras(x.t).forEach(function (nom) { var q = porNombre[nom] && coords(porNombre[nom].c); if (q) vs.push(q); });
          else {
            var lista = hijo(x, 'PntList2D') || hijo(x, 'PntList3D'), w = palabras(lista && lista.t), paso = lista && lista.n === 'PntList3D' ? 3 : 2;
            for (var i = 0; i + 1 < w.length; i += paso) vs.push({ n: L(num(w[i])), e: L(num(w[i + 1])) });
          }
          for (var j = 0; j + 1 < vs.length; j++) r.push({ tipo: 'recta', a: vs[j], b: vs[j + 1] });
        }
        if (r.length > n0 && ini && ini.a.pntRef != null) r[n0].ref = ini.a.pntRef;
      });
      return r;
    }
    function soloNE(p) { return { n: p.n, e: p.e }; }
    function limpiar(els) {   // sin z ni txt (no hacen falta en el eje)
      return els.map(function (x) {
        var y = { tipo: x.tipo, a: soloNE(x.a), b: soloNE(x.b), sentido: x.sentido };
        if (x.centro) y.centro = soloNE(x.centro);
        if (x.pi) y.pi = soloNE(x.pi);
        ['radio', 'largo', 'rIni', 'rFin'].forEach(function (k) { if (x[k] !== undefined) y[k] = x[k]; });
        return y;
      });
    }

    /* ejes */
    var ejes = [], lineas = [], A = alineamiento();
    todos(raizL, 'Alignment').forEach(function (al, k) {
      var nombre = al.a.name || 'Eje ' + (k + 1), quien = 'Eje "' + nombre + '"';
      var els = limpiar(elementosDe(hijo(al, 'CoordGeom'), quien));
      if (!els.length) { avisos.push(quien + ': no trae geometría (CoordGeom).'); return; }
      var c0 = num(al.a.staStart);
      var eje = { nombre: nombre, desc: al.a.desc || '', cadInicial: Number.isFinite(c0) ? L(c0) : 0, elementos: els, perfiles: [], avisos: [] };
      if (hijos(al, 'StaEquation').length) eje.avisos.push('Tiene igualdades de cadenamiento (StaEquation): no se usan; los cadenamientos corren seguidos desde el inicio.');
      todos(al, 'ProfAlign').forEach(function (pa, j) {
        var pvi = [], aviso = [];
        pa.h.forEach(function (x) {
          var w = palabras(x.t), cad = num(w[0]), z = num(w[1]);
          if (!Number.isFinite(cad) || !Number.isFinite(z)) return;
          if (x.n === 'PVI') pvi.push({ cad: L(cad), z: L(z), L: 0 });
          else if (x.n === 'ParaCurve') pvi.push({ cad: L(cad), z: L(z), L: L(num(x.a.length)) || 0 });
          else if (x.n === 'UnsymParaCurve') { pvi.push({ cad: L(cad), z: L(z), L: L((num(x.a.lengthIn) || 0) + (num(x.a.lengthOut) || 0)) }); aviso.push('curva vertical asimétrica tomada como simétrica del mismo largo'); }
          else if (x.n === 'CircCurve') { pvi.push({ cad: L(cad), z: L(z), L: L(num(x.a.length)) || 0 }); aviso.push('curva vertical circular tomada como parábola del mismo largo'); }
        });
        if (pvi.length >= 2) eje.perfiles.push({ nombre: pa.a.name || 'Rasante ' + (j + 1), pvi: pvi });
        if (aviso.length) eje.avisos.push('Rasante "' + (pa.a.name || j + 1) + '": ' + aviso.filter(function (x, i) { return aviso.indexOf(x) === i; }).join('; ') + '.');
      });
      // se arma aquí para avisar desde ya si algo no cuadra y para dibujarlo en el croquis
      if (A) {
        try {
          var armado = A.desdeElementos(els, eje.cadInicial);
          eje.avisos = eje.avisos.concat(armado.avisos);
          eje.largo = armado.fin - armado.inicio;
          var v = [armado.tramos[0].a].concat(armado.tramos.map(function (tr) { return tr.b; }));
          lineas.push({ capa: 'EJE ' + nombre, cerrada: false, v: v.map(function (q) { return { n: q.n, e: q.e, z: null }; }) });
        } catch (e) { eje.avisos.push(e.message); eje.error = e.message; }
      }
      var lg = num(al.a.length);
      if (Number.isFinite(lg) && eje.largo != null && Math.abs(L(lg) - eje.largo) > 0.001) eje.avisos.push('El largo escrito (' + L(lg) + ') no cuadra con el de sus elementos (' + eje.largo.toFixed(4) + ').');
      eje.avisos.forEach(function (x) { avisos.push(quien + ': ' + x); });
      ejes.push(eje);
    });

    /* predios */
    var predios = [];
    todos(raizL, 'Parcel').forEach(function (pc, k) {
      var nombre = pc.a.name || 'Predio ' + (k + 1), quien = 'Predio "' + nombre + '"';
      var cgeom = hijo(pc, 'CoordGeom');
      if (!cgeom) return;   // un predio que solo agrupa a otros
      var els = elementosDe(cgeom, quien), vertices = [];
      var arcos = els.filter(function (x) { return x.tipo === 'arco'; }).length;
      // nombre del vértice: el del punto al que apunta (pntRef) o V1, V2…
      els.forEach(function (x, i) {
        vertices.push({ nombre: x.ref != null ? String(x.ref) : '', n: x.a.n, e: x.a.e });
        vertices.push({ nombre: '', n: x.b.n, e: x.b.e, fin: true });
      });
      // se quitan los finales que son el inicio del siguiente y el último si cierra en el primero
      var limpio = [];
      vertices.forEach(function (v) {
        var p = limpio[limpio.length - 1];
        if (p && Math.hypot(p.n - v.n, p.e - v.e) <= 1e-9) { if (!p.nombre && v.nombre) p.nombre = v.nombre; return; }
        limpio.push({ nombre: v.nombre, n: v.n, e: v.e });
      });
      var cerrado = limpio.length > 2 && Math.hypot(limpio[0].n - limpio[limpio.length - 1].n, limpio[0].e - limpio[limpio.length - 1].e) <= 0.001;
      if (cerrado) limpio.pop();
      limpio.forEach(function (v, i) { if (!v.nombre) v.nombre = 'V' + (i + 1); });
      if (limpio.length < 3) { avisos.push(quien + ': tiene menos de 3 vértices.'); return; }
      if (!cerrado) avisos.push(quien + ': no cierra (el último vértice no es el primero); se cerró con una recta.');
      var area = num(pc.a.area);
      predios.push({ nombre: nombre, desc: pc.a.desc || '', area: Number.isFinite(area) ? area * f * f : null, vertices: limpio, arcos: arcos,
        elementos: limpiar(els) });
      // en el croquis, con sus curvas
      var dib = [];
      els.forEach(function (x) {
        if (x.tipo === 'arco' && A) {
          try { A.desdeElementos([limpiar([x])[0]], 0).tramos.forEach(function (tr, i) { if (!i) dib.push(tr.a); dib.push(tr.b); }); return; } catch (e) { /* como recta */ }
        }
        dib.push(x.a); dib.push(x.b);
      });
      lineas.push({ capa: 'PREDIO ' + nombre, cerrada: true, v: dib.map(function (q) { return { n: q.n, e: q.e, z: null }; }) });
    });

    /* líneas de rasgos (PlanFeatures) → solo croquis */
    todos(raizL, 'PlanFeature').forEach(function (pf, k) {
      var els = elementosDe(hijo(pf, 'CoordGeom'), 'Línea "' + (pf.a.name || k + 1) + '"');
      if (!els.length) return;
      var v = [els[0].a].concat(els.map(function (x) { return x.b; }));
      lineas.push({ capa: 'LINEA ' + (pf.a.name || k + 1), cerrada: false, v: v.map(function (q) { return { n: q.n, e: q.e, z: q.z != null ? q.z : null }; }) });
    });

    // las líneas del croquis van en la unidad de la libreta (la app las pasa a metros con los puntos)
    // ya están multiplicadas por f, igual que todo lo demás

    var partes = [];
    if (pts.length) partes.push(pts.length + ' puntos');
    if (superficies.length) partes.push(superficies.length === 1 ? 'superficie "' + superficies[0].nombre + '"' : superficies.length + ' superficies');
    if (ejes.length) partes.push(ejes.length === 1 ? 'eje "' + ejes[0].nombre + '"' : ejes.length + ' ejes');
    if (predios.length) partes.push(predios.length === 1 ? 'predio "' + predios[0].nombre + '"' : predios.length + ' predios');
    var nota = 'LandXML ' + (raizL.a.version || '') + (partes.length ? ': ' + partes.join(', ') : '') +
      (convertido ? ' (en ' + lin + ', pasado a ' + (unidad === 'm' ? 'metros' : 'pies') + ')' : '') +
      (nombreSistema ? ' · Sistema: ' + nombreSistema : '') + (avisos.length ? ' · Avisos: ' + avisos.join(' ') : '');

    var r = { fmt: 'LandXML', unidad: unidad, pts: pts, lineas: lineas, note: nota.replace(/\s+/g, ' ').trim(),
      landxml: superficies.length || ejes.length || predios.length ? { unidad: unidad || 'm', superficies: superficies, ejes: ejes, predios: predios, avisos: avisos, sistema: nombreSistema } : null };
    if (avisoUnidad) r.avisoUnidad = avisoUnidad;
    return r;
  }

  return { leer: leer, arbol: arbol };
});
