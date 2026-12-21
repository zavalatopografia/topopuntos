/*
 * Lectores de libretas de campo: archivos de estación total con ángulos y distancias (no solo coordenadas).
 * Cada lector convierte el archivo en una lista de registros (estación, orientación, alturas, medidas, puntos)
 * y js/cogo/observaciones.js calcula las coordenadas. Si el archivo no trae medidas, regresa null y lo lee
 * el lector de coordenadas de siempre (index.html o js/lectores/estaciones.js).
 *
 *   Leica GSI-8 / GSI-16: palabras 11 (punto), 21 (Hz), 22 (V cenital), 31 (inclinada), 32 (horizontal),
 *     33 (desnivel), 71 (código), 81-83 (coordenadas del punto), 84-86 (de la estación), 87 (prisma),
 *     88 (aparato). La unidad viene en el 6.º carácter de cada palabra (0/6/8 m, 1/7 pies, 2 gon,
 *     3 grados decimales, 4 GGG.MMSSs, 5 mil). Sin vista atrás: Leica orienta el círculo al azimut.
 *   Sokkia SDR33 (y SDR2x): registros de ancho fijo de 16 (o 4/10) caracteres: 00 encabezado (unidades en
 *     las columnas 41-46: ángulo 1 grados, 2 gon, 3 mil; distancia 1 m, 2 pies), 02 estación (punto, N, E, Z,
 *     altura de aparato), 03 altura de prisma, 07 vista atrás (estación, punto, azimut, lectura),
 *     08 coordenadas, 09 medida (estación, punto, inclinada, cenital, horizontal, descripción).
 *   Carlson RW5 (SurvCE / SurvPC): MO (AU0 = GGG.MMSS, AU1 = gon; UN0 pies, UN1 m, UN2 pies EE. UU.;
 *     SF factor de escala; EC1 curvatura), OC estación, BK vista atrás (BP, BS azimut, BC lectura),
 *     LS (HI aparato, HR prisma), SS/TR/BD/BR/FD/FR medidas (AR lectura, AZ azimut, ZE cenital,
 *     VA vertical, SD inclinada, HD horizontal), SP puntos.
 *   Nikon RAW V2.00: CO (unidades, "Zero VA", orden de coordenadas), ST estación (punto, aparato, punto atrás,
 *     azimut atrás, lectura atrás), SS/F1/F2/CP/SO medidas (punto, prisma, inclinada, Hz, V), UP/MP/CC/RE puntos.
 *   Topcon GTS-7: UNITS, STN (punto, aparato), XYZ (E, N, Z de la estación), BKB (punto atrás, azimut, lectura),
 *     BS/FS/SS (punto, prisma, código) seguidos de HV, SD (Hz, V, inclinada) o HD (Hz, horizontal, vertical).
 * Fuentes: documentación de Leica GSI, Carlson SurvPC "Raw Data", Total Open Station, Mimaka (SDR33),
 * Maptek Vulcan (Topcon GTS-7) y los archivos de ejemplo que publican.
 * Los números se dejan en la unidad del archivo. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('../cogo/observaciones.js') : raiz.COGO.observaciones);
  if (enNode) module.exports = modulo;
  else raiz.LECTORES_CAMPO = modulo;
})(typeof self !== 'undefined' ? self : this, function (O) {
  'use strict';

  var METROS = { m: 1, ft: 0.3048, usft: 1200 / 3937 };
  var NOMBRE_UA = { gms: 'grados, minutos y segundos (GGG.MMSS)', grados: 'grados decimales', gon: 'gon', mil: 'milésimas (6400)' };

  function numero(s) {
    var t = String(s == null ? '' : s).trim();
    return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
  }
  function texto(s) { return String(s == null ? '' : s).trim(); }
  function sinCeros(s) { return texto(s).replace(/^0+(?=.)/, ''); }
  function pto(p, tn, te, tz, d) {
    var n = numero(tn), e = numero(te), z = numero(tz);
    if (!isFinite(n) || !isFinite(e)) return null;
    return { t: 'pto', p: texto(p), n: n, e: e, z: isFinite(z) ? z : null, d: d || '',
      txt: { n: texto(tn), e: texto(te), z: isFinite(z) ? texto(tz) : '' } };
  }
  function hayMedidas(regs) { return regs.some(function (r) { return r.t === 'obs' && (isFinite(r.ds) || isFinite(r.dh)); }); }

  /* ---------- Leica GSI ---------- */
  var RE_PALABRA = /^(\d{2})([\d.]{3})([\d.])([+-])(\S+)$/;
  function palabras(linea) {
    var w = Object.create(null);
    linea.trim().replace(/^\*/, '').split(/\s+/).forEach(function (x) {
      var m = RE_PALABRA.exec(x);
      if (m && !w[m[1]]) w[m[1]] = { u: m[3], signo: m[4] === '-' ? -1 : 1, dato: m[5] };
    });
    return w;
  }
  // Se DIVIDE entre 1000/10000/100000 (exacto), como en index.html.
  function gsiLargo(x) {
    if (!x) return NaN;
    var k = parseInt(x.dato, 10); if (isNaN(k)) return NaN;
    var div = { '0': 1000, '6': 10000, '8': 100000, '.': 1000, '1': 1000, '7': 10000 }[x.u] || 1000;
    return x.signo * k / div;
  }
  function gsiAngulo(x) {
    if (!x) return null;
    var dig = x.dato.replace(/\D/g, ''); if (!dig) return null;
    var dec = x.u === '5' ? 4 : 5, s = String(parseInt(dig, 10));
    while (s.length <= dec) s = '0' + s;
    return { t: (x.signo < 0 ? '-' : '') + s.slice(0, -dec) + '.' + s.slice(-dec), ua: { '2': 'gon', '3': 'grados', '4': 'gms', '5': 'mil' }[x.u] || null };
  }
  function esGsi(lineas) { return lineas.some(function (l) { return /(^|\s)\*?(11|8[1-8]|2[12])[\d.]{4}[+-]\S/.test(l.trim()); }); }
  function gsi(lineas) {
    var regs = [], est = null, pies = false, otros = 0, sinUa = false;
    lineas.forEach(function (linea) {
      var w = palabras(linea);
      if (!Object.keys(w).length) { otros++; return; }
      ['31', '32', '33', '81', '82', '83', '84', '85', '86', '87', '88'].forEach(function (k) { if (w[k] && (w[k].u === '1' || w[k].u === '7')) pies = true; });
      var p = w['11'] ? sinCeros(w['11'].dato) : '', d = w['71'] ? texto(w['71'].dato).replace(/^0+(?=\D)/, '') : '';
      var esMedida = !!(w['21'] && (w['31'] || w['32'] || w['22']));
      var e0 = gsiLargo(w['84']), n0 = gsiLargo(w['85']), z0 = gsiLargo(w['86']), ai = gsiLargo(w['88']), ap = gsiLargo(w['87']);
      if (isFinite(e0) && isFinite(n0) && (!esMedida || !est || est.n !== n0 || est.e !== e0)) {
        est = { t: 'est', p: w['16'] ? sinCeros(w['16'].dato) : (esMedida ? '' : p), n: n0, e: e0, z: isFinite(z0) ? z0 : null, ai: isFinite(ai) ? ai : null };
        regs.push(est);
        if (!esMedida) { if (isFinite(ap)) regs.push({ t: 'ap', ap: ap }); return; }
      } else if (isFinite(ai) && est && est.ai !== ai) { regs.push({ t: 'ai', ai: ai }); est.ai = ai; }
      if (esMedida) {
        var hz = gsiAngulo(w['21']), v = gsiAngulo(w['22']);
        if (!hz) { otros++; return; }
        if (!hz.ua) sinUa = true;
        var o = { t: 'obs', p: p, hz: hz.t, v: v ? v.t : null, ua: hz.ua, d: d,
          ds: gsiLargo(w['31']), dh: w['31'] ? NaN : gsiLargo(w['32']), dz: w['31'] ? NaN : gsiLargo(w['33']), ap: isFinite(ap) ? ap : null };
        var n = gsiLargo(w['82']), e = gsiLargo(w['81']), z = gsiLargo(w['83']);
        if (isFinite(n) && isFinite(e)) o.equipo = { n: n, e: e, z: isFinite(z) ? z : null };
        regs.push(o);
        return;
      }
      if (w['81'] && w['82']) {
        var q = { t: 'pto', p: p, n: gsiLargo(w['82']), e: gsiLargo(w['81']), z: w['83'] ? gsiLargo(w['83']) : null, d: d };
        if (isFinite(q.n) && isFinite(q.e)) { regs.push(q); return; }
      }
      if (isFinite(ap)) { regs.push({ t: 'ap', ap: ap }); return; }
      otros++;
    });
    return { fmt: lineas.some(function (l) { return l.trim().charAt(0) === '*'; }) ? 'Leica GSI-16' : 'Leica GSI-8',
      unidad: pies ? 'ft' : 'm', piesSinTipo: pies, registros: regs, ua: 'gon', uaDudosa: sinUa, otros: otros,
      vertical: 'cenital', notas: [] };
  }

  /* ---------- Sokkia SDR33 / SDR2x ---------- */
  function esSdr(lineas) { return lineas.some(function (l) { return /^09[A-Z0-9]{2}/.test(l); }) && lineas.some(function (l) { return /^0[0278][A-Z0-9]{2}/.test(l); }); }
  function sdr(lineas) {
    var regs = [], unidad = null, piesSinTipo = false, ua = null, uaDudosa = false, angulosTexto = [], est = null, otros = 0;
    var largo = function (r, i) { return r.length >= i + 16 && isFinite(numero(r.slice(i, i + 16))); };
    lineas.forEach(function (l) {
      var tipo = l.slice(0, 2), r = l.slice(4);
      if (tipo === '00') {
        var u = l.slice(40, 46);
        if (u[0] === '2') ua = 'gon'; else if (u[0] === '3') ua = 'mil'; else if (u[0] === '1') ua = 'grados?';
        if (u[1] === '1') unidad = 'm'; else if (u[1] === '2') { unidad = 'ft'; piesSinTipo = true; }
      } else if (tipo === '02') {
        var q = largo(r, 16)
          ? { p: r.slice(0, 16), n: r.slice(16, 32), e: r.slice(32, 48), z: r.slice(48, 64), ai: r.slice(64, 80), d: r.slice(80) }
          : { p: r.slice(0, 4), n: r.slice(4, 14), e: r.slice(14, 24), z: r.slice(24, 34), ai: r.slice(34, 44), d: r.slice(44) };
        est = { t: 'est', p: texto(q.p), n: numero(q.n), e: numero(q.e), z: numero(q.z), ai: numero(q.ai), d: texto(q.d) };
        if (!isFinite(est.z)) est.z = null;
        regs.push(est);
      } else if (tipo === '03') {
        var ap = numero(texto(r).split(/\s+/)[0]); if (isFinite(ap)) regs.push({ t: 'ap', ap: ap });
      } else if (tipo === '07') {
        var b = largo(r, 32)
          ? { de: r.slice(0, 16), a: r.slice(16, 32), az: r.slice(32, 48), hz: r.slice(48, 64) }
          : { de: r.slice(0, 4), a: r.slice(4, 8), az: r.slice(8, 18), hz: r.slice(18, 28) };
        if (!est || texto(b.de) !== est.p) { est = { t: 'est', p: texto(b.de) }; regs.push(est); }
        regs.push({ t: 'ori', ref: texto(b.a), az: texto(b.az) || null, hz: texto(b.hz) || null });
        angulosTexto.push(texto(b.az), texto(b.hz));
      } else if (tipo === '08') {
        var c = r.length >= 64 && isFinite(numero(r.slice(16, 32)))
          ? pto(r.slice(0, 16), r.slice(16, 32), r.slice(32, 48), r.slice(48, 64), texto(r.slice(64)))
          : pto(r.slice(0, 4), r.slice(4, 14), r.slice(14, 24), r.slice(24, 34), texto(r.slice(34)));
        if (c) regs.push(c);
      } else if (tipo === '09') {
        var m = largo(r, 32)
          ? { de: r.slice(0, 16), a: r.slice(16, 32), ds: r.slice(32, 48), v: r.slice(48, 64), hz: r.slice(64, 80), d: r.slice(80) }
          : { de: r.slice(0, 4), a: r.slice(4, 8), ds: r.slice(8, 18), v: r.slice(18, 28), hz: r.slice(28, 38), d: r.slice(38) };
        if (!est || texto(m.de) !== est.p) { est = { t: 'est', p: texto(m.de) }; regs.push(est); }
        regs.push({ t: 'obs', p: texto(m.a), ds: numero(m.ds), v: texto(m.v), hz: texto(m.hz), d: texto(m.d) });
        angulosTexto.push(texto(m.v), texto(m.hz));
      } else otros++;
    });
    if (ua === 'grados?' || ua === null) {
      // el SDR solo dice "grados": se ve en los números si son decimales o GGG.MMSS
      var det = O.detectarGrados(angulosTexto);
      if (det) ua = det;
      else { ua = 'grados'; uaDudosa = true; }
    }
    return { fmt: 'Sokkia SDR', unidad: unidad, piesSinTipo: piesSinTipo, registros: regs, ua: ua, uaDudosa: uaDudosa, otros: otros, vertical: 'cenital', notas: [] };
  }

  /* ---------- Carlson RW5 ---------- */
  var CLAVES_RW5 = ['OP', 'BP', 'BS', 'BC', 'FP', 'PN', 'AR', 'AL', 'AZ', 'DR', 'DL', 'ZE', 'VA', 'CE', 'SD', 'HD', 'VD', 'HI', 'HR', 'EL',
    'UN', 'AU', 'AD', 'SF', 'EC', 'EO', 'N', 'E'];
  function camposRw5(f) {
    var c = { nota: '' };
    f.slice(1).forEach(function (x) {
      var t = x.trim();
      if (t.indexOf('--') === 0) { c.nota = t.slice(2).trim(); return; }
      for (var i = 0; i < CLAVES_RW5.length; i++) {
        var k = CLAVES_RW5[i];
        if (t.toUpperCase().indexOf(k) === 0) { if (c[k] == null) c[k] = t.slice(k.length).trim(); return; }
      }
    });
    return c;
  }
  var MEDIDAS_RW5 = ['SS', 'TR', 'BD', 'BR', 'FD', 'FR'];
  function esRw5Campo(lineas) {
    return lineas.some(function (l) { return /^(SP|OC|MO|BK),/i.test(l.trim()); }) &&
      lineas.some(function (l) { var f = l.trim().split(','); return MEDIDAS_RW5.indexOf(f[0].toUpperCase()) >= 0 && /(^|,)\s*FP/i.test(l); });
  }
  function rw5(lineas) {
    var regs = [], unidad = null, ua = null, k = null, escala = 1, otros = 0, noSoportadas = 0, notas = [];
    lineas.forEach(function (linea) {
      var f = linea.trim().split(','), tipo = f[0].toUpperCase(), c = camposRw5(f);
      if (tipo === 'MO') {
        if (c.UN != null) unidad = { '0': 'ft', '1': 'm', '2': 'usft' }[c.UN] || unidad;
        if (c.AU != null) ua = { '0': 'gms', '1': 'gon' }[c.AU] || ua;
        if (c.SF != null && isFinite(numero(c.SF)) && numero(c.SF) > 0) escala = numero(c.SF);
        if (c.EC === '1') k = 0.13; else if (c.EC === '0') k = null;
        if (c.AD === '1') notas.push('El archivo mide los azimutes desde el Sur (AD1): revisa las coordenadas.');
      } else if (tipo === 'OC') {
        var e = { t: 'est', p: texto(c.OP || c.PN), n: numero(c.N), e: numero(c.E), z: numero(c.EL), d: c.nota };
        if (!isFinite(e.z)) e.z = null;
        if (isFinite(e.n) && isFinite(e.e)) e.txt = { n: texto(c.N), e: texto(c.E), z: e.z == null ? '' : texto(c.EL) };
        regs.push(e);
      } else if (tipo === 'BK') {
        regs.push({ t: 'ori', ref: texto(c.BP), az: c.BS != null && c.BS !== '' ? c.BS : null, hz: c.BC != null && c.BC !== '' ? c.BC : null });
      } else if (tipo === 'LS') {
        if (isFinite(numero(c.HI))) regs.push({ t: 'ai', ai: numero(c.HI) });
        if (isFinite(numero(c.HR))) regs.push({ t: 'ap', ap: numero(c.HR) });
      } else if (MEDIDAS_RW5.indexOf(tipo) >= 0 && c.FP != null) {
        if (c.AL != null || c.DR != null || c.DL != null) { noSoportadas++; return; }
        var o = { t: 'obs', p: texto(c.FP), hz: c.AR != null ? c.AR : null, az: c.AZ != null ? c.AZ : null, ds: numero(c.SD), dh: numero(c.HD), d: c.nota };
        if (c.ZE != null) o.v = c.ZE; else if (c.VA != null) { o.v = c.VA; o.altura = true; o.vaPropio = true; }
        if (!isFinite(o.ds) && isFinite(numero(c.VD))) o.dz = numero(c.VD);
        regs.push(o);
      } else if (tipo === 'SP') {
        var q = pto(c.PN || c.OP, c.N, c.E, c.EL, c.nota); if (q) regs.push(q);
      } else if (tipo) otros++;
    });
    if (noSoportadas) notas.push(noSoportadas + ' medidas con ángulo a la izquierda o deflexión no se calcularon.');
    return { fmt: 'Carlson RW5', unidad: unidad, registros: regs, ua: ua || 'gms', uaDudosa: !ua, k: k, escala: escala, otros: otros, vertical: 'cenital', notas: notas };
  }

  /* ---------- Nikon RAW ---------- */
  function esNikonCampo(lineas) {
    return lineas.some(function (l) { return /^CO,/i.test(l.trim()); }) && lineas.some(function (l) { return /^(SS|F1|F2|CP|SO),/i.test(l.trim()); });
  }
  function nikon(lineas) {
    var regs = [], unidad = null, ua = null, uaDudosa = false, vertical = 'cenital', ordenEN = false, angulosTexto = [], otros = 0;
    lineas.forEach(function (linea) {
      var t = linea.trim(), f = t.split(','), tipo = f[0].toUpperCase();
      if (tipo === 'CO') {
        if (/dist\s*units?/i.test(t)) {
          if (/us\s*(survey\s*)?f(oo|ee)t/i.test(t)) unidad = 'usft'; else if (/f(oo|ee)t/i.test(t)) unidad = 'ft'; else if (/met(re|er)s?/i.test(t)) unidad = 'm';
        } else if (/angle\s*units?/i.test(t)) {
          if (/gon|grad/i.test(t)) ua = 'gon'; else if (/mil/i.test(t)) ua = 'mil'; else if (/dddmmss|d\.?mm\.?ss|dms/i.test(t)) ua = 'gms'; else if (/deg/i.test(t)) ua = 'grados?';
        } else if (/zero\s*va/i.test(t)) vertical = /horiz/i.test(t) ? 'altura' : 'cenital';
        else if (/coord\s*order/i.test(t)) ordenEN = /:\s*E\s*N/i.test(t);
        return;
      }
      if (tipo === 'ST') {
        regs.push({ t: 'est', p: texto(f[1]), ai: numero(f[5]) });
        if (texto(f[3]) || texto(f[6])) regs.push({ t: 'ori', ref: texto(f[3]), az: texto(f[6]) || null, hz: texto(f[7]) || null });
        angulosTexto.push(texto(f[6]), texto(f[7]));
      } else if (tipo === 'SS' || tipo === 'F1' || tipo === 'F2') {
        regs.push({ t: 'obs', p: texto(f[1]), ap: numero(f[2]), ds: numero(f[3]), hz: texto(f[4]), v: texto(f[5]), d: texto(f.slice(7).join(',')), altura: vertical === 'altura' });
        angulosTexto.push(texto(f[4]), texto(f[5]));
      } else if (tipo === 'CP') {
        regs.push({ t: 'obs', p: texto(f[1]), ap: numero(f[3]), ds: numero(f[4]), hz: texto(f[5]), v: texto(f[6]), d: texto(f.slice(8).join(',')), altura: vertical === 'altura' });
        angulosTexto.push(texto(f[5]), texto(f[6]));
      } else if (tipo === 'SO') {
        regs.push({ t: 'obs', p: texto(f[1]), ap: numero(f[3]), ds: numero(f[4]), hz: texto(f[5]), v: texto(f[6]), d: '', altura: vertical === 'altura' });
        angulosTexto.push(texto(f[5]), texto(f[6]));
      } else if (['UP', 'MP', 'CC', 'RE'].indexOf(tipo) >= 0) {
        var q = ordenEN ? pto(f[1], f[4], f[3], f[5], texto(f.slice(6).join(','))) : pto(f[1], f[3], f[4], f[5], texto(f.slice(6).join(',')));
        if (q) regs.push(q);
      } else if (tipo) otros++;
    });
    if (ua === 'grados?' || ua === null) {
      var det = O.detectarGrados(angulosTexto);
      if (det) ua = det; else { ua = 'grados'; uaDudosa = true; }
    }
    return { fmt: 'Nikon RAW', unidad: unidad, registros: regs, ua: ua, uaDudosa: uaDudosa, otros: otros, vertical: vertical, notas: [] };
  }

  /* ---------- Topcon GTS-7 ---------- */
  function esTopcon(lineas) {
    var tipos = Object.create(null);
    lineas.forEach(function (l) { var m = /^([A-Z][A-Z0-9_-]*)\s/.exec(l.trim() + ' '); if (m) tipos[m[1]] = 1; });
    return (tipos.STN || /^GTS-/i.test(lineas[0] || '')) && (tipos.SD || tipos.HD) && (tipos.SS || tipos.FS || tipos.BS);
  }
  function topcon(lineas) {
    var regs = [], unidad = null, piesSinTipo = false, ua = null, uaDudosa = false, est = null, blanco = null, anterior = '', angulosTexto = [], otros = 0, notas = [];
    lineas.forEach(function (linea) {
      var m = /^(\S+)\s*(.*)$/.exec(linea.trim()); if (!m) return;
      var tipo = m[1].toUpperCase(), f = m[2].split(',').map(texto);
      if (tipo === 'UNITS') {
        var dist = (f[0] || '').charAt(0).toUpperCase(), ang = (f[1] || '').charAt(0).toUpperCase();
        if (dist === 'M') unidad = 'm'; else if (dist === 'F') { unidad = 'ft'; piesSinTipo = true; }
        if (ang === 'G') ua = 'gon'; else if (ang === 'D') ua = 'grados?';
      } else if (tipo === 'STN') {
        est = { t: 'est', p: f[0], ai: numero(f[1]), d: f[2] || '' }; regs.push(est); blanco = null;
      } else if (tipo === 'XYZ') {
        if (anterior === 'STN' && est) { est.e = numero(f[0]); est.n = numero(f[1]); est.z = isFinite(numero(f[2])) ? numero(f[2]) : null; }
        else if (blanco) { var q = pto(blanco.p, f[1], f[0], f[2], blanco.d); if (q) regs.push(q); }
      } else if (tipo === 'BKB') {
        regs.push({ t: 'ori', ref: f[0], az: f[1] || null, hz: f[2] || null }); angulosTexto.push(f[1], f[2]);
      } else if (tipo === 'BS' || tipo === 'FS' || tipo === 'SS') {
        blanco = { p: f[0], ap: numero(f[1]), d: tipo === 'BS' ? '' : (f[2] || '') };
      } else if (tipo === 'HV' || tipo === 'SD' || tipo === 'HD') {
        if (!blanco) { otros++; return; }
        var o = { t: 'obs', p: blanco.p, ap: blanco.ap, hz: f[0], d: blanco.d };
        if (tipo === 'HV') o.v = f[1];
        if (tipo === 'SD') { o.v = f[1]; o.ds = numero(f[2]); }
        if (tipo === 'HD') { o.dh = numero(f[1]); o.dz = numero(f[2]); }
        regs.push(o); angulosTexto.push(f[0], o.v);
      } else if (tipo === 'SCALE') {
        notas.push('El archivo trae factores de escala (' + f.join(', ') + '): no se aplicaron; si hace falta, escribe el factor en Cálculos → Libreta de campo.');
      } else if (!/^(GTS-|JOB|DATE|NAME|INST|ATMOS|CTL|OFFSET|NOTE)/.test(tipo)) otros++;
      anterior = tipo;
    });
    if (ua === 'grados?' || ua === null) {
      var det = O.detectarGrados(angulosTexto);
      if (det) ua = det; else { ua = 'grados'; uaDudosa = true; }
    }
    return { fmt: 'Topcon GTS-7', unidad: unidad, piesSinTipo: piesSinTipo, registros: regs, ua: ua, uaDudosa: uaDudosa, otros: otros, vertical: 'cenital', notas: notas };
  }

  /* ---------- todo junto ---------- */
  /** Opciones de cálculo de una libreta: las del archivo, cambiadas por las que eligió el usuario. */
  function opcionesDe(campo, cambios) {
    var o = { unidadAngulos: campo.ua, k: campo.k == null ? null : campo.k, escala: campo.escala || 1,
      metrosPorUnidad: METROS[campo.unidad] || 1, preferir: 'archivo', estaciones: {} };
    Object.keys(cambios || {}).forEach(function (k) { if (cambios[k] !== undefined) o[k] = cambios[k]; });
    return o;
  }
  /** Calcula una libreta (la que regresa leer() en .campo) con sus opciones. */
  function procesar(campo, cambios) {
    var r = O.reducir(campo.registros, opcionesDe(campo, cambios || campo.opciones));
    r.pts = r.pts.map(function (p) {
      var q = { p: p.p, n: p.n, e: p.e, z: p.z, d: p.d || '' };
      if (p.txt) q.txt = p.txt;
      if (p.origen === 'calculado') q.calc = 1;   // calculado desde ángulos y distancias
      return q;
    });
    return r;
  }
  function cuantos(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function resumen(campo, r) {
    var calc = r.pts.filter(function (p) { return p.calc; }).length;
    var partes = [];
    if (calc) partes.push(cuantos(calc, 'punto calculado', 'puntos calculados') + ' con ángulos y distancias desde ' + cuantos(r.estaciones.filter(function (e) { return !e.falta; }).length, 'estación', 'estaciones'));
    else if (r.equipo.usadas) partes.push('Coordenadas del equipo; se revisaron con los ángulos y distancias');
    if (r.equipo.maxima != null) partes.push('diferencia máxima con lo que calculó el equipo: ' + r.equipo.maxima.toFixed(3));
    if (campo.uaDudosa) partes.push('el archivo no dice si los ángulos son grados decimales o GGG.MMSS: se tomaron como ' + NOMBRE_UA[campo.ua] + ' (revísalo en Cálculos → Libreta de campo)');
    var falta = r.estaciones.filter(function (e) { return e.falta; }).length;
    if (falta) partes.push(cuantos(falta, 'estación', 'estaciones') + ' sin coordenadas: escríbelas en Cálculos → Libreta de campo');
    return partes.concat(campo.notas || []).join('. ');
  }

  /**
   * @param {string} txt  el archivo completo
   * @returns {{fmt, unidad, piesSinTipo?, pts, note, campo}|null}  null si el archivo no trae medidas
   *   campo: {fmt, unidad, ua, uaDudosa, k, escala, registros, notas, opciones: {}} para volver a calcular.
   */
  function leer(txt) {
    var t = String(txt == null ? '' : txt).replace(/^﻿/, '').replace(/\r/g, '');
    var lineas = t.split('\n').filter(function (l) { return l.trim(); });
    if (!lineas.length) return null;
    var campo = null;
    if (esTopcon(lineas)) campo = topcon(lineas);
    else if (esRw5Campo(lineas)) campo = rw5(lineas);
    else if (esNikonCampo(lineas)) campo = nikon(lineas);
    else if (esSdr(lineas)) campo = sdr(lineas);
    else if (esGsi(lineas)) campo = gsi(lineas);
    if (!campo || !hayMedidas(campo.registros)) return null;
    campo.opciones = {};
    var r = procesar(campo);
    return { fmt: campo.fmt, unidad: campo.unidad, piesSinTipo: !!campo.piesSinTipo, pts: r.pts, note: resumen(campo, r), campo: campo };
  }

  return { leer: leer, procesar: procesar, opcionesDe: opcionesDe, resumen: resumen, NOMBRE_UA: NOMBRE_UA };
});
