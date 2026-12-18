/*
 * GNSS en vivo (solo interfaz; NMEA en js/cogo/nmea.js, UTM en js/cogo/utm.js).
 * Cuando por el Bluetooth llegan líneas NMEA ($GPGGA, $GNGGA, $..GST) de un receptor GNSS, muestra en "En vivo"
 * la calidad de la solución (autónomo, DGPS, RTK flotante, RTK fijo), satélites, precisión y la posición en UTM.
 * "Guardar punto GNSS" promedia las épocas que se pidan con la calidad mínima elegida, quita la altura del bastón
 * y lo manda a la libreta por el mismo camino que una medida de la estación (index.html → parseLive).
 * La zona UTM no se adivina: se pide (con la que cae la posición como sugerencia), como en los colectores.
 * Cada época se avisa con el evento 'bajada:gnss' (lo usa el replanteo en vivo).
 * Correcciones NTRIP (necesitan internet): la petición la arma js/lib/ntrip.js y la conexión la abre Android
 * (NtripLink.kt), que pasa las correcciones al receptor por el mismo Bluetooth y avisa con window.onNtrip.
 * Los botones llevan data-internet (js/ui/internet.js): sin conexión se ven en gris y avisan.
 */
(function () {
  'use strict';
  var C = window.COGO, NM = C.nmea, UTM = C.utm;
  var CLAVE = 'bajada-gnss';
  var ACEPTA = { '4': [4], '5': [4, 5], '2': [2, 4, 5, 9], '1': [1, 2, 3, 4, 5, 9] };
  var conf = { zona: '', epocas: '5', calidad: '4', baston: '', elevacion: 'msl' };
  try { Object.assign(conf, JSON.parse(localStorage.getItem(CLAVE) || '{}')); } catch (e) { /* nada */ }
  var ultima = null, gst = null, midiendo = null, caja = null;

  function guardarConf() { try { localStorage.setItem(CLAVE, JSON.stringify(conf)); } catch (e) { /* sin espacio */ } }
  function aviso(m) { if (window.Bajada) window.Bajada.aviso(m); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function f3(v) { return Number.isFinite(v) ? v.toFixed(3) : '—'; }
  function num(t) { var v = parseFloat(String(t || '').replace(',', '.')); return Number.isFinite(v) ? v : 0; }

  /** Zona elegida: {zona, hemisferio} o null. */
  function zonaElegida() {
    var z = UTM.leerZona(conf.zona);
    return z && z.hemisferio ? z : null;
  }
  /** lat/lon → {n, e} en la zona elegida (con su hemisferio, aunque la posición esté del otro lado). */
  function aUtm(lat, lon, z) {
    var r = UTM.geograficasAUtm(lat, lon, { zona: z.zona });
    var n = r.norte;
    if (z.hemisferio === 'S' && r.hemisferio === 'N') n += 10000000;
    if (z.hemisferio === 'N' && r.hemisferio === 'S') n -= 10000000;
    return { n: n, e: r.este, fueraDeZona: r.fueraDeZona };
  }
  function sugerida(g) { return UTM.zonaDeLongitud(g.lon) + (g.lat < 0 ? 'S' : 'N'); }
  function alturaDe(g) { var a = conf.elevacion === 'elipsoidal' ? g.alturaElipsoidal : g.altitud; return a == null ? null : a - num(conf.baston); }

  /* ---------- panel ---------- */
  function armar() {
    if (caja) return;
    var css = document.createElement('style');
    css.textContent = '.gnss{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-top:10px;background:var(--surface)}' +
      '.gnss-estado{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline;font:500 .85rem var(--mono)}' +
      '.gnss-estado b{font:700 .95rem var(--mono)}' +
      '.gnss-pos{font:500 .9rem var(--mono);margin:6px 0;color:var(--ink)}' +
      '.gnss .actions{margin-top:8px}' +
      '.ntrip-lista{display:grid;gap:4px;max-height:260px;overflow:auto}' +
      '.ntrip-montaje{text-align:left;font:500 .85rem var(--mono);padding:6px 8px;white-space:normal}' +
      '.ntrip-montaje small{font-family:inherit;font-weight:400;font-size:.78rem;color:var(--muted)}';
    document.head.appendChild(css);
    caja = document.createElement('div');
    caja.className = 'gnss'; caja.id = 'gnssBox';
    caja.setAttribute('aria-label', 'Receptor GNSS'); caja.setAttribute('translate', 'no');
    caja.innerHTML =
      '<span class="eyebrow">Receptor GNSS</span>' +
      '<div class="gnss-estado" id="gnssEstado" aria-live="polite">Esperando posición…</div>' +
      '<div class="gnss-pos" id="gnssPos"></div>' +
      '<div class="actions"><button type="button" class="primary" id="gnssGuardar">Guardar punto GNSS</button></div>' +
      '<details style="margin-top:8px"><summary>Zona, promedio y bastón</summary><div class="setup" style="margin-top:6px">' +
        '<label>Zona UTM<input id="gnssZona" autocomplete="off" placeholder="Ej. 14N"></label>' +
        '<label>Épocas a promediar<select id="gnssEpocas"><option value="1">1 (sin promedio)</option><option value="5">5</option><option value="10">10</option><option value="30">30</option><option value="60">60</option></select></label>' +
        '<label>Calidad para guardar<select id="gnssCalidad"><option value="4">Solo RTK fijo</option><option value="5">RTK fijo o flotante</option>' +
          '<option value="2">DGPS o mejor</option><option value="1">Cualquier posición</option></select></label>' +
        '<label>Altura del bastón (m)<input id="gnssBaston" inputmode="decimal" placeholder="0.000"></label>' +
        '<label>Elevación<select id="gnssElev"><option value="msl">Nivel del mar (receptor)</option><option value="elipsoidal">Elipsoidal</option></select></label>' +
      '</div><p class="hint" id="gnssZonaNota" style="margin-top:6px">' + NOTA_ZONA + '</p></details>' +
      '<details style="margin-top:8px" id="ntripCaja"><summary>Correcciones NTRIP (necesita internet)</summary><div class="setup" style="margin-top:6px">' +
        '<label>Caster<input id="ntripHost" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ej. rtk2go.com"></label>' +
        '<label>Puerto<input id="ntripPuerto" inputmode="numeric" placeholder="2101"></label>' +
        '<label>Usuario<input id="ntripUsuario" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
        '<label>Contraseña<input id="ntripClave" type="password" autocomplete="off"></label>' +
        '<label>Punto de montaje<input id="ntripMontaje" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Búscalo en la lista"></label>' +
        '<label>Versión<select id="ntripVersion"><option value="1">NTRIP 1.0</option><option value="2">NTRIP 2.0</option></select></label>' +
      '</div><label class="inline" style="margin-top:6px"><input type="checkbox" id="ntripTls"> Conexión segura (TLS)</label>' +
      '<label class="inline" style="margin-top:6px"><input type="checkbox" id="ntripRecordar"> Recordar la contraseña en este equipo</label>' +
      '<div class="actions"><button type="button" id="ntripBuscar" data-internet>Buscar puntos de montaje</button>' +
        '<button type="button" class="primary" id="ntripConectar" data-internet>Conectar</button>' +
        '<button type="button" id="ntripDesconectar" hidden>Desconectar</button></div>' +
      '<p class="hint" id="ntripEstado" aria-live="polite" style="margin-top:6px"></p>' +
      '<div id="ntripLista"></div></details>';
    var ref = document.getElementById('lastPt');
    if (ref && ref.parentNode) ref.parentNode.insertBefore(caja, ref.nextSibling);
    else document.body.appendChild(caja);
    var $ = function (id) { return document.getElementById(id); };
    $('gnssZona').value = conf.zona; $('gnssEpocas').value = conf.epocas; $('gnssCalidad').value = conf.calidad;
    $('gnssBaston').value = conf.baston; $('gnssElev').value = conf.elevacion;
    [['gnssZona', 'zona'], ['gnssEpocas', 'epocas'], ['gnssCalidad', 'calidad'], ['gnssBaston', 'baston'], ['gnssElev', 'elevacion']].forEach(function (par) {
      $(par[0]).addEventListener(par[0] === 'gnssZona' || par[0] === 'gnssBaston' ? 'input' : 'change', function () { conf[par[1]] = this.value.trim(); guardarConf(); pintar(); });
    });
    $('gnssGuardar').addEventListener('click', empezarMedida);
    armarNtrip($);
  }

  /* ---------- correcciones NTRIP ---------- */
  var NOTA_ZONA = 'Zona con hemisferio (14N, 19S). Si el receptor ya resta el bastón, déjalo en 0.';
  var CLAVE_NTRIP = 'bajada-ntrip';
  var nt = { host: '', puerto: '2101', usuario: '', clave: '', montaje: '', version: '1', recordar: false };
  try { Object.assign(nt, JSON.parse(localStorage.getItem(CLAVE_NTRIP) || '{}')); } catch (e) { /* nada */ }
  // quiere: la persona tocó Conectar y no Desconectar; si se corta (señal, Bluetooth), se reconecta solo
  var ntrip = { modo: null, conectado: false, bytes: 0, cuando: 0, lista: null, quiere: false, intentos: 0, espera: 0 };
  var PAUSAS_NTRIP = [5, 10, 20, 30];

  function guardarNtrip() {
    var copia = Object.assign({}, nt);
    if (!nt.recordar) copia.clave = '';
    try { localStorage.setItem(CLAVE_NTRIP, JSON.stringify(copia)); } catch (e) { /* sin espacio */ }
  }
  function estadoNtrip(texto, error) {
    var p = document.getElementById('ntripEstado');
    if (!p) return;
    p.textContent = texto;
    p.style.color = error ? 'var(--danger)' : '';
  }
  function datosNtrip(montaje) {
    return { host: nt.host, puerto: nt.puerto, usuario: nt.usuario, clave: nt.clave, version: nt.version, montaje: montaje };
  }
  function armarNtrip($) {
    var campos = [['ntripHost', 'host'], ['ntripPuerto', 'puerto'], ['ntripUsuario', 'usuario'], ['ntripClave', 'clave'], ['ntripMontaje', 'montaje'], ['ntripVersion', 'version']];
    campos.forEach(function (par) {
      $(par[0]).value = nt[par[1]] || '';
      $(par[0]).addEventListener(par[0] === 'ntripVersion' ? 'change' : 'input', function () { nt[par[1]] = this.value.trim(); guardarNtrip(); });
    });
    $('ntripTls').checked = !!nt.tls;
    $('ntripTls').addEventListener('change', function () { nt.tls = this.checked; guardarNtrip(); });
    $('ntripRecordar').checked = !!nt.recordar;
    $('ntripRecordar').addEventListener('change', function () { nt.recordar = this.checked; guardarNtrip(); });
    $('ntripBuscar').addEventListener('click', function () { pedirNtrip('tabla'); });
    $('ntripConectar').addEventListener('click', function () { ntrip.quiere = true; ntrip.intentos = 0; pedirNtrip('conectar'); });
    $('ntripDesconectar').addEventListener('click', function () {
      ntrip.quiere = false; clearTimeout(ntrip.espera);
      if (window.Estacion && window.Estacion.ntripDesconectar) window.Estacion.ntripDesconectar();
    });
    // al desconectar el Bluetooth a mano (index.html), Android corta también el NTRIP: que no se reconecte solo después
    var off = document.getElementById('btOff');
    if (off) off.addEventListener('click', function () {
      if (!ntrip.quiere) return;
      ntrip.quiere = false; ntrip.conectado = false; clearTimeout(ntrip.espera);
      $('ntripDesconectar').hidden = true; $('ntripConectar').hidden = false; estadoNtrip('Desconectado del caster.');
    });
    if (!window.Estacion || !window.Estacion.ntripConectar) estadoNtrip('Las correcciones NTRIP se reciben en la app de Android, con el receptor conectado por Bluetooth.');
  }
  function pedirNtrip(modo) {
    if (modo === 'tabla') ntrip.quiere = false;
    if (!window.Estacion || !window.Estacion.ntripConectar) { aviso('Las correcciones NTRIP se reciben en la app de Android: el navegador no puede conectarse al caster.'); return; }
    if (modo === 'conectar' && !nt.montaje) { aviso('Escribe el punto de montaje o búscalo en la lista.'); return; }
    var pet;
    try { pet = window.NTRIP.peticion(datosNtrip(modo === 'tabla' ? '' : nt.montaje)); } catch (e) { aviso(e.message); return; }
    ntrip.modo = modo; ntrip.bytes = 0; ntrip.cuando = 0;
    var puerto = nt.puerto ? +nt.puerto : 2101;
    if (window.Estacion.ntripSeguro) window.Estacion.ntripSeguro(!!nt.tls);
    if (modo === 'tabla') window.Estacion.ntripTabla(nt.host, puerto, pet);
    else window.Estacion.ntripConectar(nt.host, puerto, pet);
  }
  function kb(b) { return b < 1024 ? b + ' bytes' : (b / 1024).toFixed(1) + ' kB'; }
  function pintarLista() {
    var caja = document.getElementById('ntripLista');
    if (!caja) return;
    var l = ntrip.lista;
    if (!l) { caja.innerHTML = ''; return; }
    if (!l.length) { caja.innerHTML = '<p class="hint">El caster no mandó puntos de montaje.</p>'; return; }
    var cerca = ultima && ultima.lat != null ? window.NTRIP.masCercanos(l, ultima.lat, ultima.lon) : l;
    caja.innerHTML = '<p class="hint" style="margin:6px 0">' + l.length + ' puntos de montaje' + (cerca !== l ? ', del más cercano al más lejano' : '') + '. Toca uno para usarlo.</p>' +
      '<div class="ntrip-lista">' + cerca.slice(0, 30).map(function (m, i) {
        var extra = [m.formato, m.sistemas, m.pais, m.km != null ? Math.round(m.km) + ' km' : '', m.pideGga ? 'red (manda tu posición)' : '', m.cuota ? 'de pago' : ''].filter(Boolean).join(' · ');
        return '<button type="button" class="ntrip-montaje" data-i="' + i + '"><b>' + esc(m.montaje) + '</b> ' + esc(m.identificador) + '<br><small>' + esc(extra) + '</small></button>';
      }).join('') + '</div>';
    caja.querySelectorAll('.ntrip-montaje').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = cerca[+b.dataset.i];
        nt.montaje = m.montaje; document.getElementById('ntripMontaje').value = m.montaje; guardarNtrip();
        estadoNtrip('Punto de montaje: ' + m.montaje + '. Toca "Conectar".');
      });
    });
  }
  /** Se cortó (señal, caster, Bluetooth): vuelve a conectar a los 5, 10, 20 y luego cada 30 s, hasta que toquen Desconectar. */
  function reintentarNtrip(texto, ya) {
    clearTimeout(ntrip.espera);
    if (!ntrip.quiere) return;
    var s = ya ? 0 : PAUSAS_NTRIP[Math.min(ntrip.intentos++, PAUSAS_NTRIP.length - 1)];
    if (texto) estadoNtrip(texto + (s ? ' Se reconecta en ' + s + ' s.' : ''), true);
    var bc = document.getElementById('ntripConectar'), bd = document.getElementById('ntripDesconectar');
    if (bc && bd) { bc.hidden = true; bd.hidden = false; }
    ntrip.espera = setTimeout(function () { if (ntrip.quiere) pedirNtrip('conectar'); }, s * 1000);
  }
  document.addEventListener('bajada:bt', function (e) {
    if (e.detail === 'connected' && ntrip.quiere && !ntrip.conectado) reintentarNtrip('', true);
    else if (e.detail === 'disconnected' && ntrip.quiere) { ntrip.conectado = false; clearTimeout(ntrip.espera); estadoNtrip('Se cortó el Bluetooth: las correcciones vuelven cuando se reconecte.', true); }
  });
  document.addEventListener('bajada:internet', function (e) {
    if (!ntrip.quiere) return;
    if (e.detail && !ntrip.conectado) reintentarNtrip('', true);
    else if (!e.detail) { clearTimeout(ntrip.espera); estadoNtrip('Sin internet: las correcciones vuelven solas cuando regrese.', true); }
  });
  // conectado pero sin correcciones por más de un minuto (datos del celular colgados): se vuelve a conectar
  setInterval(function () {
    if (ntrip.quiere && ntrip.conectado && ntrip.cuando && Date.now() - ntrip.cuando > 60000) { ntrip.conectado = false; reintentarNtrip('No llegan correcciones.'); }
  }, 15000);
  /** Lo que avisa Android (NtripLink.kt): conectando, respuesta, datos, tabla, cerrado, error. */
  function onNtrip(estado, texto) {
    armar();
    var bConectar = document.getElementById('ntripConectar'), bDesc = document.getElementById('ntripDesconectar');
    function conectado(si) { ntrip.conectado = si; bDesc.hidden = !si; bConectar.hidden = si; }
    if (estado === 'conectando') { estadoNtrip(ntrip.modo === 'tabla' ? 'Pidiendo la lista al caster…' : 'Conectando con el caster…'); if (ntrip.modo !== 'tabla') { bDesc.hidden = false; bConectar.hidden = true; } }
    else if (estado === 'respuesta') {
      var r = window.NTRIP.leerRespuesta(texto);
      if (ntrip.modo === 'tabla') { if (r.tipo === 'sinPermiso' || r.tipo === 'error' || r.tipo === 'noExiste') estadoNtrip(r.mensaje, true); }
      else if (r.tipo === 'datos') { conectado(true); ntrip.intentos = 0; ntrip.cuando = Date.now(); estadoNtrip(r.mensaje); }
      else { ntrip.quiere = false; conectado(false); estadoNtrip(r.mensaje, true); }   // usuario, contraseña o montaje: no se reintenta
    }
    else if (estado === 'tabla') {
      var l = window.NTRIP.leerTabla(texto);
      if (ntrip.modo === 'tabla' || l.length) { ntrip.lista = l; pintarLista(); if (ntrip.modo === 'tabla' && l.length) estadoNtrip('Lista recibida.'); }
    }
    else if (estado === 'datos') {
      ntrip.bytes = +texto || 0; ntrip.cuando = Date.now();
      estadoNtrip('Conectado a ' + nt.montaje + ' · ' + kb(ntrip.bytes) + ' de correcciones recibidas.');
    }
    else if (estado === 'cerrado') { conectado(false); if (ntrip.quiere && ntrip.modo === 'conectar') reintentarNtrip(texto || 'El caster cerró la conexión.'); else estadoNtrip(texto || 'Desconectado del caster.'); }
    else if (estado === 'error') { conectado(false); if (ntrip.quiere && ntrip.modo === 'conectar') reintentarNtrip(texto); else estadoNtrip(texto, true); }
  }
  window.onNtrip = onNtrip;

  function pintar() {
    if (!caja) return;
    var est = document.getElementById('gnssEstado'), pos = document.getElementById('gnssPos'), nota = document.getElementById('gnssZonaNota');
    var g = ultima, z = zonaElegida(), zt = UTM.leerZona(conf.zona);
    if (conf.zona && !z) nota.textContent = zt && zt.banda ? 'La letra ' + zt.banda + ' es una banda MGRS, no el hemisferio: escribe la zona con N o S (por ejemplo ' + zt.zona + 'N).' : 'Escribe la zona como número y hemisferio, por ejemplo 14N o 19S.';
    else nota.textContent = NOTA_ZONA;   // ya corregida: regresa la nota de siempre
    if (!g) { est.textContent = 'Esperando posición…'; pos.textContent = ''; return; }
    var partes = ['<b>' + esc(g.nombreCalidad) + '</b>'];
    if (g.satelites != null) partes.push(g.satelites + ' sat');
    if (g.hdop != null) partes.push('HDOP ' + g.hdop);
    if (gst && gst.sigmaLat != null && gst.sigmaLon != null) partes.push('±' + Math.hypot(gst.sigmaLat, gst.sigmaLon).toFixed(3) + ' H' + (gst.sigmaAlt != null ? ' · ±' + gst.sigmaAlt.toFixed(3) + ' V' : ''));
    if (g.edad != null) partes.push('correcciones de hace ' + g.edad + ' s');
    if (midiendo) partes.push('midiendo ' + midiendo.epocas.length + ' de ' + midiendo.n + '…');
    est.innerHTML = partes.join(' · ');
    if (g.lat == null) { pos.textContent = 'El receptor aún no tiene posición.'; return; }
    if (!z) { pos.innerHTML = 'Elige la zona UTM en "Zona, promedio y bastón": esta posición cae en la zona <b>' + sugerida(g) + '</b>. ' +
      '<button type="button" id="gnssUsar">Usar ' + sugerida(g) + '</button>'; document.getElementById('gnssUsar').onclick = function () { conf.zona = sugerida(g); document.getElementById('gnssZona').value = conf.zona; guardarConf(); pintar(); }; return; }
    var u = aUtm(g.lat, g.lon, z), h = alturaDe(g);
    pos.textContent = 'N ' + f3(u.n) + ' · E ' + f3(u.e) + (h != null ? ' · Z ' + f3(h) : '') + ' · zona ' + z.zona + z.hemisferio + (u.fueraDeZona ? ' (fuera de la zona)' : '');
  }

  function empezarMedida() {
    if (!zonaElegida()) { aviso(ultima && ultima.lat != null ? 'Primero elige la zona UTM (la posición cae en la ' + sugerida(ultima) + ').' : 'Primero elige la zona UTM.'); var d = caja && caja.querySelector('details'); if (d) d.open = true; return; }
    if (!ultima || ultima.lat == null) { aviso('El receptor aún no tiene posición.'); return; }
    midiendo = { n: Math.max(1, parseInt(conf.epocas, 10) || 1), epocas: [], rechazadas: 0 };
    pintar();
  }

  /**
   * Una línea NMEA que llegó por el Bluetooth. Devuelve el punto {p, n, e, z, d, gnss} cuando termina de
   * promediar uno para guardar; si no, null.
   */
  function linea(t) {
    armar();
    var s = NM.leerGST(t);
    if (s) { if (s.suma !== false) gst = s; pintar(); return null; }
    var g = NM.leerGGA(t);
    if (!g || g.suma === false) return null;
    ultima = g;
    // las redes (VRS) necesitan la posición del receptor; a un caster de una sola base no le estorba
    if (ntrip.conectado && g.lat != null && window.Estacion && window.Estacion.ntripGga) window.Estacion.ntripGga(t);
    var z = zonaElegida(), u = null;
    if (z && g.lat != null) {
      try { u = aUtm(g.lat, g.lon, z); } catch (e) { u = null; }
      if (u) document.dispatchEvent(new CustomEvent('bajada:gnss', { detail: { n: u.n, e: u.e, z: alturaDe(g), calidad: g.calidad, nombreCalidad: g.nombreCalidad } }));
    }
    var listo = null;
    if (midiendo && u) {
      if (ACEPTA[conf.calidad].indexOf(g.calidad) >= 0) midiendo.epocas.push({ lat: g.lat, lon: g.lon, alt: conf.elevacion === 'elipsoidal' ? g.alturaElipsoidal : g.altitud, calidad: g.calidad });
      else if (++midiendo.rechazadas === 10) aviso('La solución es ' + g.nombreCalidad + ': se espera ' + ({ '4': 'RTK fijo', '5': 'RTK fijo o flotante', '2': 'DGPS o mejor', '1': 'una posición' }[conf.calidad]) + ' para guardar.');
      if (midiendo.epocas.length >= midiendo.n) {
        var m = NM.promediar(midiendo.epocas), q = aUtm(m.lat, m.lon, z);
        var RANGO = { 4: 0, 5: 1, 2: 2, 9: 2, 3: 3, 1: 4 };   // la peor calidad de las épocas promediadas
        var peor = midiendo.epocas.reduce(function (a, b) { return (RANGO[b.calidad] || 0) > (RANGO[a] || 0) ? b.calidad : a; }, 4);
        listo = { p: '', d: '', n: q.n, e: q.e, z: m.alt == null ? null : m.alt - num(conf.baston),
          gnss: { calidad: NM.CALIDADES[peor], epocas: m.n, dispersionH: m.dispersionH, dispersionV: m.dispersionV } };
        aviso('Punto GNSS: ' + m.n + (m.n === 1 ? ' época' : ' épocas') + ', ' + NM.CALIDADES[peor] + (m.n > 1 ? ', dispersión ' + m.dispersionH.toFixed(3) + ' m' : ''));
        midiendo = null;
      }
    }
    pintar();
    return listo;
  }

  window.GNSS = { linea: linea, zonaElegida: zonaElegida };
})();
