/*
 * COGO · Reducción de la libreta de campo (observaciones de estación total)
 * De ángulos y distancias a coordenadas, como lo hace "procesar la libreta" en SurvCE, Civil 3D o TopoCal:
 *   - Estación con sus coordenadas (del archivo, de un punto ya conocido o calculado, o escritas por el usuario)
 *     y su altura de aparato.
 *   - Orientación: azimut a un punto atrás (de sus coordenadas o del archivo) menos la lectura del círculo en
 *     ese punto. Sin orientación, los ángulos horizontales se toman como azimutes (el equipo ya estaba orientado,
 *     como lo deja Leica al orientar la estación).
 *   - Cara inversa (cenital > 180°): se pasa a cara directa (Hz − 180°, 360° − V). Si el mismo punto se mide
 *     seguido en las dos caras desde la misma estación, se promedian.
 *   - Distancia inclinada y cenital → horizontal y desnivel. Curvatura y refracción opcional con las fórmulas
 *     del manual de Leica (TPS1200/TS): Hd = Y − A·X·Y, ΔH = X + B·Y², con Y = Di·|sen V|, X = Di·cos V,
 *     A = (1 − k/2)/R, B = (1 − k)/(2R), R = 6 378 000 m.
 *   - Factor de escala (opcional) a las distancias horizontales.
 *   - Comprobaciones: el punto atrás y los puntos de control medidos no se mueven; se informa la diferencia.
 *     Un punto calculado que se vuelve a medir desde otra estación también se informa (se queda el primero).
 *   - Si el archivo trae además las coordenadas que calculó el equipo, se comparan con las calculadas aquí.
 *
 * Unidades: las distancias en la unidad del archivo (metrosPorUnidad dice cuántos metros es una unidad; solo
 * sirve para el radio de la Tierra). Los ángulos llegan como texto o número en la unidad del archivo:
 * 'gms' (GGG.MMSS, como lo guardan Carlson, Nikon y Topcon), 'grados' (decimales), 'gon' o 'mil' (6400).
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./angulos.js') : raiz.COGO.angulos);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.observaciones = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos) {
  'use strict';

  var RAD = Math.PI / 180;
  var RADIO_TIERRA = 6378000;   // m, el que usa Leica en sus fórmulas de curvatura y refracción
  var UNIDADES_ANGULO = ['gms', 'grados', 'gon', 'mil'];

  /**
   * Ángulo de la unidad del archivo a grados decimales.
   * 'gms' se lee del texto (90.3 = 90°30', 86.0133 = 86°01'33", 133.38465 = 133°38'46.5"): así no se pierde nada
   * por el redondeo de los números. Minutos o segundos de 60 o más no son GGG.MMSS: regresa NaN.
   */
  function aGrados(valor, unidad) {
    if (valor == null) return NaN;
    var t = String(valor).trim();
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t)) return NaN;
    if (unidad === 'gms') {
      var signo = t[0] === '-' ? -1 : 1;
      t = t.replace(/^[+-]/, '');
      var partes = t.split('.'), g = parseInt(partes[0] || '0', 10), fr = (partes[1] || '') + '0000';
      var m = parseInt(fr.slice(0, 2), 10), s = parseFloat(fr.slice(2, 4) + '.' + (fr.slice(4) || '0'));
      if (m >= 60 || s >= 60) return NaN;
      return signo * (g + m / 60 + s / 3600);
    }
    var v = parseFloat(t);
    if (unidad === 'grados') return v;
    if (unidad === 'gon') return v * 0.9;
    if (unidad === 'mil') return v * 360 / 6400;
    return NaN;
  }

  /**
   * ¿Los ángulos de un archivo pueden ser GGG.MMSS? Sirve cuando el archivo solo dice "grados".
   * 'grados' si alguno no puede ser GGG.MMSS (minutos o segundos de 60 o más); 'gms' si todos pueden serlo y
   * son bastantes (con ángulos decimales de campo es casi imposible que 8 seguidos lo parezcan); null si no se sabe.
   */
  function detectarGrados(textos) {
    var validos = 0;
    for (var i = 0; i < textos.length; i++) {
      var t = String(textos[i] == null ? '' : textos[i]).trim();
      if (!/^[+-]?\d+\.\d+$/.test(t)) continue;
      if (!Number.isFinite(aGrados(t, 'gms'))) return 'grados';
      // con menos de 3 decimales (90.5) o redondo (90.0000) no dice nada: cabe en los dos
      var fr = t.split('.')[1];
      if (fr.length >= 3 && /[1-9]/.test(fr)) validos++;
    }
    return validos >= 8 ? 'gms' : null;
  }

  /** Cara inversa → cara directa. hz y v en grados; v cenital. */
  function aCaraDirecta(hz, v) {
    if (Number.isFinite(v) && v > 180 && v < 360) return { hz: Number.isFinite(hz) ? angulos.normalizarAzimut(hz - 180) : hz, v: 360 - v, cara: 2 };
    return { hz: hz, v: v, cara: 1 };
  }

  /** Promedio de ángulos (grados) que pueden pasar por 0°/360°. */
  function promedioAngulos(lista) {
    var a0 = lista[0], suma = 0;
    lista.forEach(function (a) { suma += ((a - a0) % 360 + 540) % 360 - 180; });
    return angulos.normalizarAzimut(a0 + suma / lista.length);
  }

  /**
   * Distancia inclinada y cenital → distancia horizontal y desnivel (del eje del aparato al prisma).
   * @param {number} inclinada  @param {number} cenital grados
   * @param {{k?: number|null, escala?: number, metrosPorUnidad?: number}} [op]
   *   k: coeficiente de refracción (0.13, 0.14…); null o ausente = sin corrección por curvatura y refracción.
   */
  function reducirInclinada(inclinada, cenital, op) {
    op = op || {};
    if (!Number.isFinite(inclinada) || inclinada < 0) throw new Error('La distancia inclinada debe ser un número positivo.');
    if (!Number.isFinite(cenital) || cenital < 0 || cenital > 180) throw new Error('El ángulo cenital debe estar entre 0° y 180°.');
    var y = inclinada * Math.abs(Math.sin(cenital * RAD)), x = inclinada * Math.cos(cenital * RAD);
    var dh = y, dz = x;
    if (Number.isFinite(op.k)) {
      var R = RADIO_TIERRA / (op.metrosPorUnidad > 0 ? op.metrosPorUnidad : 1);
      dh = y - (1 - op.k / 2) / R * x * y;
      dz = x + (1 - op.k) / (2 * R) * y * y;
    }
    return { horizontal: dh * (Number.isFinite(op.escala) && op.escala > 0 ? op.escala : 1), desnivel: dz };
  }

  function finito(v) { return typeof v === 'number' && isFinite(v); }
  function nombre(p) { return String(p == null ? '' : p).trim(); }

  /**
   * Reduce la libreta de campo.
   * @param {object[]} registros  en orden, uno de:
   *   {t:'pto', p, n, e, z?, d?, txt?}           punto con coordenadas (control, o lo que calculó el equipo)
   *   {t:'est', p, n?, e?, z?, ai?, d?}          estación (sin coordenadas: se buscan entre los puntos)
   *   {t:'ori', ref?, az?, hz?, ua?}             orientación: punto atrás, azimut a él y lectura del círculo
   *   {t:'ai', ai}  {t:'ap', ap}                 cambio de altura de aparato o de prisma
   *   {t:'obs', p, hz?, az?, v?, altura?, ds?, dh?, dz?, ap?, d?, ua?, equipo?: {n, e, z}}
   *       hz: lectura del círculo; az: azimut directo (ya orientado); v: cenital (o de altura si altura: true);
   *       ds: distancia inclinada; dh/dz: horizontal y desnivel ya reducidos; equipo: coordenadas que calculó el equipo.
   * @param {{unidadAngulos?, vertical?: 'cenital'|'altura', k?, escala?, metrosPorUnidad?,
   *          estaciones?: Object<string,{n,e,z?}>, preferir?: 'archivo'|'calculadas'}} [opciones]
   *   unidadAngulos: la de los ángulos que no traen la suya (ua). estaciones: coordenadas escritas por el usuario
   *   para estaciones que no las tienen. preferir: si el archivo trae las coordenadas que calculó el equipo,
   *   cuáles quedan en la libreta (por omisión las del equipo, que es lo que se vio en campo).
   * @returns {{pts, estaciones, comprobaciones, equipo, avisos, omitidas}}
   */
  function reducir(registros, opciones) {
    var op = opciones || {};
    var uaArchivo = op.unidadAngulos;
    var opDist = { k: Number.isFinite(op.k) ? op.k : null, escala: op.escala, metrosPorUnidad: op.metrosPorUnidad };
    var usuario = op.estaciones || {};

    var conocidos = Object.create(null);   // nombre → {n, e, z, fijo}: control (fijo) o calculado
    var orden = [], deArchivo = Object.create(null), calculados = Object.create(null), equipo = Object.create(null);
    var estaciones = [], comprobaciones = [], avisos = [];
    var omitidas = { sinEstacion: 0, sinDistancia: 0, sinNumero: 0, sinAngulo: 0 };
    var est = null, apActual = null, sinAp = false, sinAi = false, sinZ = false;

    function agregarNombre(nom) { if (orden.indexOf(nom) < 0) orden.push(nom); }
    function angulo(valor, ua) { return valor == null || valor === '' ? NaN : aGrados(valor, ua || uaArchivo); }

    function ponerEstacion(r) {
      var p = nombre(r.p), c = null, origen = '';
      if (usuario[p] && finito(usuario[p].n) && finito(usuario[p].e)) { c = usuario[p]; origen = 'usuario'; }
      else if (finito(r.n) && finito(r.e)) { c = r; origen = 'archivo'; }
      else if (p && conocidos[p]) { c = conocidos[p]; origen = conocidos[p].fijo ? 'punto' : 'calculado'; }
      est = { p: p, id: estaciones.length, n: c ? c.n : null, e: c ? c.e : null, z: c && finito(c.z) ? c.z : null,
        ai: finito(r.ai) ? r.ai : null, origen: origen, falta: c ? null : 'coordenadas',
        ref: null, azRef: null, hzRef: null, origenAz: 'circulo', correccion: 0, radiados: 0, comprobaciones: [] };
      estaciones.push(est);
      // la estación con coordenadas del archivo (o escritas por el usuario) es un punto más de la libreta (si no estaba)
      if ((origen === 'archivo' || origen === 'usuario') && p && !conocidos[p]) {
        conocidos[p] = { n: c.n, e: c.e, z: finito(c.z) ? c.z : null, fijo: true };
        deArchivo[p] = { p: p, n: c.n, e: c.e, z: finito(c.z) ? c.z : null, d: r.d || '', txt: origen === 'archivo' ? r.txt : undefined };
        agregarNombre(p);
      }
    }

    function orientar(r) {
      if (!est) return;
      var ref = nombre(r.ref);
      est.ref = ref || null;
      var hz = angulo(r.hz, r.ua);
      est.hzRef = finito(hz) ? hz : null;
      est.azRef = null;
      if (ref && conocidos[ref] && !est.falta) {
        var dN = conocidos[ref].n - est.n, dE = conocidos[ref].e - est.e;
        if (Math.hypot(dN, dE) > 1e-6) { est.azRef = angulos.normalizarAzimut(Math.atan2(dE, dN) / RAD); est.origenAz = 'coordenadas'; }
      }
      if (est.azRef == null) {
        var az = angulo(r.az, r.ua);
        if (finito(az)) { est.azRef = angulos.normalizarAzimut(az); est.origenAz = 'archivo'; }
      }
      if (est.azRef == null) { est.origenAz = 'circulo'; est.correccion = 0; return; }
      est.correccion = est.azRef - (est.hzRef == null ? 0 : est.hzRef);
    }

    // Medida en cara directa → coordenadas desde la estación actual.
    function calcular(m) {
      var dh, dz;
      if (finito(m.ds)) {
        var red = reducirInclinada(m.ds, m.v, opDist);
        dh = red.horizontal; dz = red.desnivel;
      } else {
        dh = m.dh * (Number.isFinite(op.escala) && op.escala > 0 ? op.escala : 1);
        dz = finito(m.dz) ? m.dz : (finito(m.v) && Math.abs(Math.tan(m.v * RAD)) > 1e-12 ? m.dh / Math.tan(m.v * RAD) : NaN);
        if (finito(dz) && Number.isFinite(opDist.k)) dz += (1 - opDist.k) / (2 * RADIO_TIERRA / (op.metrosPorUnidad > 0 ? op.metrosPorUnidad : 1)) * m.dh * m.dh;
      }
      var az = finito(m.az) ? m.az : angulos.normalizarAzimut(est.correccion + m.hz);
      var ai = finito(est.ai) ? est.ai : 0, ap = finito(m.ap) ? m.ap : 0;
      return { n: est.n + dh * Math.cos(az * RAD), e: est.e + dh * Math.sin(az * RAD),
        z: finito(est.z) && finito(dz) ? est.z + ai + dz - ap : null, dh: dh, az: az };
    }

    function comprobar(nom, c, tipo) {
      var k = conocidos[nom];
      var hdConocida = Math.hypot(k.n - est.n, k.e - est.e);
      var r = { p: nom, est: est.p, tipo: tipo, dN: c.n - k.n, dE: c.e - k.e, dZ: finito(c.z) && finito(k.z) ? c.z - k.z : null,
        dDist: c.dh - hdConocida };
      r.dPos = Math.hypot(r.dN, r.dE);
      est.comprobaciones.push(r); comprobaciones.push(r);
    }

    function medida(r) {
      if (!est || est.falta) {
        // sin estación no se calcula, pero si el equipo guardó sus coordenadas, esas sirven (como antes)
        var q = r.equipo, nq = nombre(r.p);
        if (q && finito(q.n) && finito(q.e) && nq && !deArchivo[nq]) {
          deArchivo[nq] = { p: nq, n: q.n, e: q.e, z: finito(q.z) ? q.z : null, d: r.d || '', txt: q.txt };
          conocidos[nq] = { n: q.n, e: q.e, z: finito(q.z) ? q.z : null, fijo: true };
          agregarNombre(nq);
        }
        omitidas.sinEstacion++; return;
      }
      var ua = r.ua || uaArchivo;
      var v = angulo(r.v, ua);
      if (finito(v) && r.altura) v = 90 - v;
      var hz = angulo(r.hz, ua), azDirecto = angulo(r.az, ua);
      var cd = aCaraDirecta(hz, v);
      var nom = nombre(r.p);
      var tieneDist = finito(r.ds) || finito(r.dh);
      // lectura al punto atrás sin distancia: da la lectura del círculo si no venía en la orientación
      if (!tieneDist) {
        if (finito(cd.hz) && est.azRef != null && est.hzRef == null && (!nom || nom === est.ref)) {
          est.hzRef = cd.hz; est.correccion = est.azRef - cd.hz;
        } else if (nom) omitidas.sinDistancia++;
        return;
      }
      if (!nom) { omitidas.sinNumero++; return; }
      if ((!finito(cd.hz) && !finito(azDirecto)) || (finito(r.ds) && !finito(cd.v))) { omitidas.sinAngulo++; return; }
      if (finito(r.ds) && (cd.v < 0 || cd.v > 180)) { omitidas.sinAngulo++; return; }
      var ap = finito(r.ap) ? r.ap : apActual;
      if (!finito(ap)) sinAp = true;
      if (!finito(est.ai)) sinAi = true;
      if (!finito(est.z)) sinZ = true;
      var m = { hz: cd.hz, v: cd.v, cara: cd.cara, ds: r.ds, dh: r.dh, dz: r.dz, ap: ap, az: finito(azDirecto) ? azDirecto : null };
      var c = calcular(m);

      if (r.equipo && finito(r.equipo.n) && finito(r.equipo.e)) equipo[nom] = { n: r.equipo.n, e: r.equipo.e, z: finito(r.equipo.z) ? r.equipo.z : null, txt: r.equipo.txt };

      // el punto atrás y los de control no se mueven: se comprueban
      // (el punto atrás calculado desde esta misma estación es un punto más: su otra cara se promedia)
      var mismoDeAqui = calculados[nom] && calculados[nom].estId === est.id;
      if (conocidos[nom] && !mismoDeAqui && (conocidos[nom].fijo || nom === est.ref)) { comprobar(nom, c, nom === est.ref ? 'atras' : 'control'); return; }
      var previo = calculados[nom];
      if (previo && previo.estId !== est.id) { comprobar(nom, c, 'repetido'); return; }
      if (previo) {
        var ult = previo.medidas[previo.medidas.length - 1];
        if (ult.cara !== m.cara && !previo.promediado && finito(ult.ds) === finito(m.ds)) {
          // directa e inversa seguidas: se promedian ángulos y distancias
          var lista = previo.medidas.concat([m]);
          var prom = { cara: m.cara, ap: m.ap, az: m.az,
            hz: finito(m.hz) ? promedioAngulos(lista.map(function (x) { return x.hz; })) : NaN,
            v: lista.reduce(function (s, x) { return s + x.v; }, 0) / lista.length };
          if (finito(m.ds)) prom.ds = lista.reduce(function (s, x) { return s + x.ds; }, 0) / lista.length;
          else { prom.dh = lista.reduce(function (s, x) { return s + x.dh; }, 0) / lista.length;
            prom.dz = lista.every(function (x) { return finito(x.dz); }) ? lista.reduce(function (s, x) { return s + x.dz; }, 0) / lista.length : undefined; }
          c = calcular(prom);
          previo.medidas = lista; previo.promediado = true;
        } else {
          previo.medidas = [m]; previo.promediado = false; previo.remedido = true;
        }
        previo.pt.n = c.n; previo.pt.e = c.e; previo.pt.z = c.z;
        conocidos[nom] = { n: c.n, e: c.e, z: c.z, fijo: false };
        return;
      }
      var pt = { p: nom, n: c.n, e: c.e, z: c.z, d: r.d || '', est: est.p };
      calculados[nom] = { pt: pt, estId: est.id, medidas: [m] };
      conocidos[nom] = { n: c.n, e: c.e, z: c.z, fijo: false };
      est.radiados++;
      agregarNombre(nom);
    }

    (registros || []).forEach(function (r) {
      if (!r) return;
      if (r.t === 'pto') {
        var p = nombre(r.p);
        if (!finito(r.n) || !finito(r.e)) return;
        if (calculados[p]) {                       // lo que calculó el equipo para un punto medido
          equipo[p] = { n: r.n, e: r.e, z: finito(r.z) ? r.z : null, txt: r.txt };
          return;
        }
        conocidos[p] = { n: r.n, e: r.e, z: finito(r.z) ? r.z : null, fijo: true };
        deArchivo[p] = { p: p, n: r.n, e: r.e, z: finito(r.z) ? r.z : null, d: r.d || '', txt: r.txt };
        agregarNombre(p);
      } else if (r.t === 'est') ponerEstacion(r);
      else if (r.t === 'ori') orientar(r);
      else if (r.t === 'ai') { if (est && finito(r.ai)) est.ai = r.ai; }
      else if (r.t === 'ap') { if (finito(r.ap)) apActual = r.ap; }
      else if (r.t === 'obs') medida(r);
    });

    // Lo que calculó el equipo contra lo calculado aquí
    var difEquipo = [];
    Object.keys(equipo).forEach(function (p) {
      var c = calculados[p];
      if (!c) return;
      var q = equipo[p];
      difEquipo.push({ p: p, dN: c.pt.n - q.n, dE: c.pt.e - q.e, dZ: finito(c.pt.z) && finito(q.z) ? c.pt.z - q.z : null, dPos: Math.hypot(c.pt.n - q.n, c.pt.e - q.e) });
    });
    var usarEquipo = op.preferir !== 'calculadas';

    var pts = orden.map(function (p) {
      if (calculados[p]) {
        var c = calculados[p].pt, q = equipo[p];
        if (q && usarEquipo) return { p: p, n: q.n, e: q.e, z: q.z, d: c.d, txt: q.txt, origen: 'equipo' };
        return { p: p, n: c.n, e: c.e, z: c.z, d: c.d, origen: 'calculado', est: c.est,
          caras: calculados[p].promediado ? 2 : 1 };
      }
      var a = deArchivo[p];
      var r = { p: p, n: a.n, e: a.e, z: a.z, d: a.d, origen: 'archivo' };
      if (a.txt) r.txt = a.txt;
      return r;
    });

    estaciones.forEach(function (e) {
      if (e.falta) avisos.push('La estación ' + (e.p || '(sin nombre)') + ' no tiene coordenadas: escríbelas para calcular sus puntos.');
      else if (e.origenAz === 'circulo' && e.radiados) avisos.push('La estación ' + (e.p || '(sin nombre)') + ' no dice a qué punto se orientó: los ángulos horizontales se tomaron como azimutes (el equipo ya estaba orientado).');
    });
    if (sinZ) avisos.push('Hay estaciones sin elevación: sus puntos quedan sin elevación.');
    if (sinAi) avisos.push('Hay estaciones sin altura de aparato: se tomó 0.');
    if (sinAp) avisos.push('Hay medidas sin altura de prisma: se tomó 0.');

    var maxEquipo = difEquipo.reduce(function (m, d) { return Math.max(m, d.dPos, Math.abs(d.dZ || 0)); }, 0);
    return { pts: pts, estaciones: estaciones, comprobaciones: comprobaciones,
      equipo: { puntos: difEquipo, maxima: difEquipo.length ? maxEquipo : null, usadas: usarEquipo && difEquipo.length > 0 },
      avisos: avisos, omitidas: omitidas };
  }

  return { aGrados: aGrados, detectarGrados: detectarGrados, aCaraDirecta: aCaraDirecta, promedioAngulos: promedioAngulos,
    reducirInclinada: reducirInclinada, reducir: reducir, UNIDADES_ANGULO: UNIDADES_ANGULO, RADIO_TIERRA: RADIO_TIERRA };
});
