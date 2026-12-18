/*
 * Trabajos guardados: varias libretas en la misma app, cada una con lo que se escribió en Cálculos.
 *   - Como en AutoCAD o Word: el trabajo abierto se guarda con "Guardar" (Ctrl+S) y se cierra con "Cerrar trabajo",
 *     que pregunta Guardar / No guardar / Cancelar si hay cambios. Al cerrar la ventana, lo que no se guardó se pierde
 *     y la app vuelve a abrir en blanco (js/ui/sesion.js, que también dice qué claves son del trabajo).
 *   - El trabajo abierto vive en las claves normales de la app (localStorage 'bajada…'); la copia guardada de cada
 *     trabajo, en 'bajada-trabajo-<id>'. Al cambiar de trabajo se ponen las claves del otro y se recarga la página
 *     (así cada pestaña arranca con lo de ese trabajo).
 *   - Las preferencias (formato y decimales de exportación, códigos de línea) son de la app, no del trabajo.
 *   - Respaldo: un trabajo se guarda como archivo .json y se puede volver a abrir (en otra computadora o teléfono).
 *   - Al abrir un archivo con una libreta abierta, index.html pregunta aquí dónde ponerlo (window.Trabajos.preguntar).
 * Usa de index.html: window.Bajada (puntos, aviso, guardar) y el evento 'bajada:puntos'.
 */
(function () {
  'use strict';
  var S = window.Sesion;
  var INDICE = S.INDICE, PREFIJO = S.PREFIJO, RESPALDO_TUTORIAL = S.RESPALDO_TUTORIAL;
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function B() { return window.Bajada || {}; }
  function aviso(t) { if (B().aviso) B().aviso(t); }

  /* ---------- almacenamiento ---------- */
  var esDelTrabajo = S.esDelTrabajo, contarPuntos = S.contarPuntos, nombreBase = S.nombreBase;
  function foto() { return S.foto(); }
  // solo lo que la app escribe y de su tipo (sesion.js limpiarIndice): nada de HTML que llegue por otro lado
  function leerIndice() { try { return S.limpiarIndice(JSON.parse(localStorage.getItem(INDICE) || 'null')); } catch (e) { return null; } }
  function guardarIndice(ix) { localStorage.setItem(INDICE, JSON.stringify(ix)); }
  function nuevoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function ahora() { return new Date().toISOString(); }
  function siguienteNombre(ix) {
    var k = 1; while (ix.lista.some(function (t) { return t.nombre === 'Trabajo ' + k; })) k++;
    return 'Trabajo ' + k;
  }
  function enModoEjemplo() { return localStorage.getItem(RESPALDO_TUTORIAL) != null; }

  // Sin trabajo abierto (ventana nueva o recién cerrado): uno vacío, sin guardar, que solo entra a la lista al guardarlo.
  var ix = leerIndice() || { v: 2, actual: null, lista: [] };
  if (!ix.lista) ix.lista = [];
  function vacio(nombre) {
    var t = { id: nuevoId(), nombre: nombre || siguienteNombre(ix), creado: ahora(), cambiado: ahora(), puntos: 0, guardado: false };
    ix.lista.push(t); ix.actual = t.id; return t;
  }
  if (!ix.lista.some(function (t) { return t.id === ix.actual; })) { vacio(); try { guardarIndice(ix); } catch (e) { /* sin espacio */ } }
  function actual() { return ix.lista.filter(function (t) { return t.id === ix.actual; })[0]; }
  function guardados() { return ix.lista.filter(function (t) { return t.guardado; }); }

  /** Guarda el trabajo abierto en su copia (sigue abierto). */
  function guardarCopia() {
    var f = foto(), t = actual();
    localStorage.setItem(PREFIJO + t.id, JSON.stringify(f));
    t.cambiado = ahora(); t.puntos = contarPuntos(f); t.guardado = true;
  }
  /**
   * Deja la app vacía para abrir otra cosa. modo: 'guardar' (guarda los cambios), 'descartar' (los pierde; la copia
   * guardada se queda como estaba) o 'auto' (guarda si tiene algo). Un trabajo que nunca se guardó sale de la lista.
   */
  function soltarAbierto(modo) {
    var t = actual();
    if (modo === 'guardar' || (modo === 'auto' && S.hayAlgo(foto()))) guardarCopia();
    if (!t.guardado) ix.lista = ix.lista.filter(function (x) { return x !== t; });
    vaciar();
  }
  function vaciar() { S.clavesDelTrabajo().forEach(function (k) { localStorage.removeItem(k); }); }
  function poner(claves) { Object.keys(claves).forEach(function (k) { if (esDelTrabajo(k)) localStorage.setItem(k, claves[k]); }); }
  function recargar(mensaje) {
    try { if (mensaje) sessionStorage.setItem('bajada-aviso', mensaje); } catch (e) { /* nada */ }
    S.sinPreguntar();
    location.reload();
  }
  // Si algo falla a medias (sin espacio), se deja todo como estaba.
  function seguro(cambio) {
    var antesIx = JSON.stringify(ix), antes = foto();
    try { cambio(); return true; }
    catch (e) {
      ix = JSON.parse(antesIx);
      try { vaciar(); poner(antes); guardarIndice(ix); } catch (e2) { /* nada más que hacer */ }
      aviso('No hay espacio en este navegador para guardar el trabajo. Guarda un respaldo de los trabajos viejos y bórralos.');
      return false;
    }
  }
  function noEnEjemplo() {
    if (!enModoEjemplo()) return true;
    aviso('Estás viendo el ejemplo del tutorial: primero toca "Terminar" para regresar a tus trabajos.');
    return false;
  }

  /* ---------- acciones ---------- */
  function guardar() {
    if (!noEnEjemplo()) return;
    if (seguro(function () { guardarCopia(); guardarIndice(ix); })) { S.guardado(); pintarNombre(); if (!caja.hidden) pintar(); aviso('Trabajo guardado: ' + actual().nombre); }
  }
  /** Si hay cambios sin guardar, pregunta Guardar / No guardar / Cancelar; luego hace "sigue(modo)". */
  function conCambios(titulo, sigue) {
    if (!S.sinGuardar()) { sigue('descartar'); return; }
    preguntarGuardar(titulo).then(function (m) { if (m) sigue(m); });
  }
  function cerrar(mensaje) {
    if (!noEnEjemplo()) return;
    conCambios('Cerrar trabajo', function (modo) {
      if (seguro(function () { soltarAbierto(modo); vacio(); guardarIndice(ix); })) recargar(mensaje || 'Trabajo cerrado');
    });
  }
  function abrir(id) {
    if (id === ix.actual || !noEnEjemplo()) return;
    var destino = ix.lista.filter(function (t) { return t.id === id; })[0];
    if (!destino) return;
    var claves = {}; try { claves = JSON.parse(localStorage.getItem(PREFIJO + id) || '{}'); } catch (e) { claves = {}; }
    conCambios('Abrir «' + destino.nombre + '»', function (modo) {
      if (seguro(function () { soltarAbierto(modo); poner(claves); ix.actual = id; guardarIndice(ix); })) recargar('Trabajo abierto: ' + destino.nombre);
    });
  }
  /** Trabajo nuevo con estas claves (un archivo o un respaldo); el abierto se guarda si tiene algo. */
  function nuevo(nombre, claves, mensaje) {
    if (!noEnEjemplo()) return;
    if (seguro(function () {
      soltarAbierto('auto'); if (claves) poner(claves);
      var t = vacio(nombre); t.puntos = contarPuntos(claves || {});
      guardarIndice(ix);
    })) recargar(mensaje || 'Trabajo nuevo, vacío');
  }
  function borrar(id) {
    if (id === ix.actual) return;
    localStorage.removeItem(PREFIJO + id);
    ix.lista = ix.lista.filter(function (t) { return t.id !== id; });
    guardarIndice(ix); pintar();
    aviso('Trabajo borrado');
  }
  function renombrar(nombre) {
    nombre = String(nombre || '').trim();
    if (!nombre) return;
    actual().nombre = nombre; guardarIndice(ix); pintarNombre();
  }
  function respaldo(id) {
    var t = ix.lista.filter(function (x) { return x.id === id; })[0];
    var claves = id === ix.actual ? foto() : JSON.parse(localStorage.getItem(PREFIJO + id) || '{}');
    var datos = { app: 'TopoPuntos', tipo: 'trabajo', version: 1, nombre: t.nombre, guardado: ahora(), claves: claves };
    var archivo = t.nombre.replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '_').trim().replace(/\s+/g, '_') || 'trabajo';
    if (B().guardar) B().guardar(archivo + '.topopuntos.json', JSON.stringify(datos), 'application/json');
  }
  function abrirRespaldo(texto) {
    var d = null; try { d = JSON.parse(texto); } catch (e) { d = null; }
    // 'Bajada de Puntos' era el nombre de la app antes de TopoPuntos: sus respaldos se siguen abriendo
    if (!d || (d.app !== 'TopoPuntos' && d.app !== 'Bajada de Puntos') || d.tipo !== 'trabajo' || !d.claves) { aviso('Ese archivo no es un respaldo de trabajo de TopoPuntos.'); return; }
    var nombre = d.nombre || 'Trabajo';
    if (guardados().some(function (t) { return t.nombre === nombre; })) nombre += ' (respaldo)';
    nuevo(nombre, d.claves, 'Trabajo abierto desde el respaldo: ' + nombre + '. Toca "Guardar" para quedártelo.');
  }

  /* ---------- interfaz: botón, panel y pregunta al abrir un archivo ---------- */
  var acciones = $('.panel.import .actions');
  var boton = document.createElement('button');
  boton.type = 'button'; boton.id = 'trabajosBtn';
  acciones.insertBefore(boton, $('#tutorialBtn'));
  var caja = document.createElement('div');
  caja.id = 'trabajosBox'; caja.hidden = true; caja.className = 'trabajos';
  $('#pasteBox').insertAdjacentElement('afterend', caja);
  function pintarNombre() { boton.innerHTML = 'Trabajos <small style="opacity:.75">· ' + esc(actual().nombre) + (actual().guardado ? '' : ' (sin guardar)') + '</small>'; }
  function fecha(iso) { try { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } }

  function pintar() {
    var t = actual(), otros = guardados().filter(function (x) { return x.id !== ix.actual; })
      .sort(function (a, b) { return String(b.cambiado).localeCompare(String(a.cambiado)); });
    var puntos = (B().puntos && B().puntos().length) || 0;
    caja.innerHTML =
      '<p class="hint" style="margin:0 0 8px">Cada trabajo guarda su libreta y sus cálculos. Lo que no <b>Guardes</b> (Ctrl+S) se pierde al cerrar. ' +
        'Para pasarlo a otro equipo, guarda un respaldo.</p>' +
      '<div class="setup" style="max-width:560px"><label>Trabajo abierto<input id="trNombre" value="' + esc(t.nombre) + '" autocomplete="off"></label></div>' +
      '<div class="actions" style="margin:8px 0 12px">' +
        '<button type="button" class="primary" id="trGuardar">Guardar</button>' +
        '<button type="button" id="trCerrar">Cerrar trabajo</button>' +
        '<button type="button" id="trNuevo">Trabajo nuevo</button>' +
        '<button type="button" id="trRespaldoAct">Guardar respaldo de este trabajo</button>' +
        '<label class="btn">Abrir un respaldo<input type="file" id="trAbrirResp" accept=".json,application/json"></label>' +
      '</div>' +
      (otros.length
        ? '<div class="tablebox"><table><thead><tr><th>Otros trabajos</th><th>Puntos</th><th>Último cambio</th><th></th></tr></thead><tbody>' +
          otros.map(function (x) {
            return '<tr data-id="' + esc(x.id) + '"><td>' + esc(x.nombre) + '</td><td>' + (+x.puntos || 0) + '</td><td>' + esc(fecha(x.cambiado)) + '</td>' +
              '<td class="actions" style="justify-content:flex-end;gap:6px"><button type="button" data-abrir>Abrir</button><button type="button" data-resp>Respaldo</button>' +
              '<button type="button" data-borrar>Borrar</button></td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<p class="hint" style="margin:0">No hay otros trabajos guardados. El abierto tiene ' + puntos + (puntos === 1 ? ' punto' : ' puntos') + (t.guardado ? '.' : ' y todavía no se guarda.') + '</p>');
    $('#trNombre').addEventListener('change', function (e) { renombrar(e.target.value); });
    $('#trGuardar').addEventListener('click', guardar);
    $('#trCerrar').addEventListener('click', function () { cerrar(); });
    $('#trNuevo').addEventListener('click', function () { cerrar('Trabajo nuevo, vacío'); });
    $('#trRespaldoAct').addEventListener('click', function () { respaldo(ix.actual); });
    $('#trAbrirResp').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      var rd = new FileReader(); rd.onload = function () { abrirRespaldo(rd.result); }; rd.readAsText(f); e.target.value = '';
    });
  }
  caja.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-id]'); if (!tr) return;
    var id = tr.getAttribute('data-id');
    if (ev.target.closest('[data-abrir]')) abrir(id);
    else if (ev.target.closest('[data-resp]')) respaldo(id);
    else if (ev.target.closest('[data-borrar]')) {
      // borrar no se puede deshacer: se confirma en la misma fila
      var celda = ev.target.closest('td');
      var nombre = (ix.lista.filter(function (x) { return x.id === id; })[0] || {}).nombre;
      celda.innerHTML = '<span class="hint" style="margin-right:6px">¿Borrar «' + esc(nombre) + '» para siempre?</span>' +
        '<button type="button" data-si>Sí, borrar</button><button type="button" data-no>No</button>';
    }
    else if (ev.target.closest('[data-si]')) borrar(id);
    else if (ev.target.closest('[data-no]')) pintar();
  });
  boton.addEventListener('click', function () {
    caja.hidden = !caja.hidden;
    if (!caja.hidden) { $('#pasteBox').hidden = true; pintar(); }
  });
  pintarNombre();
  // Ctrl+S guarda el trabajo (como en los demás programas), también desde una casilla
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); guardar(); }
  });

  // Nombre y si es el ejemplo, sin leer toda la libreta guardada (con 100 000 puntos son decenas de MB)
  function libretaAbierta() {
    if (B().libreta) return B().libreta();
    var lib = null; try { lib = JSON.parse(localStorage.getItem('bajada-v1') || 'null'); } catch (e) { lib = null; }
    return { nombre: (lib && lib.name) || '', ejemplo: !!(lib && lib.sample) };
  }
  // Mantener al día los datos del trabajo abierto (puntos y fecha) y ponerle el nombre del primer archivo.
  var espera = null;
  document.addEventListener('bajada:puntos', function () {
    clearTimeout(espera);
    espera = setTimeout(function () {
      if (enModoEjemplo()) return;
      var t = actual(), lista = B().puntos ? B().puntos() : [];
      var n = libretaAbierta().ejemplo ? 0 : lista.length;
      if (n === t.puntos) return;
      t.puntos = n; t.cambiado = ahora();
      try { guardarIndice(ix); } catch (e) { /* sin espacio */ }
    }, 400);
  });
  document.addEventListener('bajada:archivo', function () {
    if (enModoEjemplo()) return;
    var t = actual(), nombre = libretaAbierta().nombre;
    if (/^Trabajo \d+$/.test(t.nombre) && nombre) { renombrar(nombreBase(nombre)); }
  });

  /** Pregunta dónde poner un archivo nuevo: 'nuevo', 'agregar', 'reemplazar' o null (cancelar). */
  function preguntar(archivo) {
    return new Promise(function (listo) {
      if (enModoEjemplo()) { listo('reemplazar'); return; }
      var t = actual(), n = (B().puntos && B().puntos().length) || 0;
      var fondo = document.createElement('div');
      fondo.className = 'trabajos-pregunta';
      fondo.setAttribute('style', 'position:fixed;inset:0;background:var(--velo);display:flex;align-items:center;justify-content:center;z-index:1000;padding:16px');
      fondo.innerHTML = '<div class="panel" role="dialog" aria-modal="true" aria-labelledby="tpTit" style="max-width:520px;width:100%;margin:0">' +
        '<h2 id="tpTit" style="margin-top:0">¿Dónde pongo los puntos de ' + esc(archivo) + '?</h2>' +
        '<p class="hint">Ahora está abierto el trabajo «' + esc(t.nombre) + '» con ' + n + ' puntos.</p>' +
        '<div class="actions" style="flex-direction:column;align-items:stretch">' +
          '<button type="button" class="primary" data-m="nuevo">En un trabajo nuevo (el abierto se queda guardado)</button>' +
          '<button type="button" data-m="agregar">Agregarlos a «' + esc(t.nombre) + '»</button>' +
          '<button type="button" data-m="reemplazar">Reemplazar los puntos de «' + esc(t.nombre) + '»</button>' +
          '<button type="button" data-m="">Cancelar</button>' +
        '</div></div>';
      function cerrar(m) { document.removeEventListener('keydown', tecla); fondo.remove(); listo(m || null); }
      function tecla(e) { if (e.key === 'Escape') cerrar(null); }
      fondo.addEventListener('click', function (e) {
        var b = e.target.closest('[data-m]');
        if (b) cerrar(b.getAttribute('data-m'));
        else if (e.target === fondo) cerrar(null);
      });
      document.addEventListener('keydown', tecla);
      document.body.appendChild(fondo);
      fondo.querySelector('.primary').focus();
    });
  }
  /** Guardar / No guardar / Cancelar, como en AutoCAD o Word: 'guardar', 'descartar' o null (cancelar). */
  function preguntarGuardar(titulo) {
    return new Promise(function (listo) {
      var t = actual(), nunca = !t.guardado;
      var fondo = document.createElement('div');
      fondo.className = 'trabajos-pregunta';
      fondo.setAttribute('style', 'position:fixed;inset:0;background:var(--velo);display:flex;align-items:center;justify-content:center;z-index:1000;padding:16px');
      fondo.innerHTML = '<div class="panel" role="dialog" aria-modal="true" aria-labelledby="tgTit" style="max-width:480px;width:100%;margin:0">' +
        '<h2 id="tgTit" style="margin-top:0">¿Guardar los cambios de «' + esc(t.nombre) + '»?</h2>' +
        '<p class="hint">' + esc(titulo) + ': si no los guardas, se pierden.</p>' +
        (nunca ? '<div class="setup" style="margin-bottom:10px"><label>Nombre del trabajo<input id="tgNombre" value="' + esc(t.nombre) + '" autocomplete="off"></label></div>' : '') +
        '<div class="actions" style="justify-content:flex-end">' +
          '<button type="button" class="primary" data-m="guardar">Guardar</button>' +
          '<button type="button" data-m="descartar">No guardar</button>' +
          '<button type="button" data-m="">Cancelar</button>' +
        '</div></div>';
      function cerrar(m) {
        var n = fondo.querySelector('#tgNombre');
        if (m === 'guardar' && n && n.value.trim()) t.nombre = n.value.trim();
        document.removeEventListener('keydown', tecla); fondo.remove(); listo(m || null);
      }
      function tecla(e) { if (e.key === 'Escape') cerrar(null); else if (e.key === 'Enter' && e.target.id === 'tgNombre') cerrar('guardar'); }
      fondo.addEventListener('click', function (e) {
        var b = e.target.closest('[data-m]');
        if (b) cerrar(b.getAttribute('data-m'));
        else if (e.target === fondo) cerrar(null);
      });
      document.addEventListener('keydown', tecla);
      document.body.appendChild(fondo);
      fondo.querySelector('.primary').focus();
    });
  }
  /** Crea un trabajo con la libreta ya leída del archivo (json de la libreta) y lo abre. */
  function nuevoConLibreta(json, archivo, puntos) {
    nuevo(nombreBase(archivo), { 'bajada-v1': json }, puntos + ' puntos leídos en el trabajo nuevo «' + nombreBase(archivo) + '»');
  }

  window.Trabajos = { preguntar: preguntar, nuevoConLibreta: nuevoConLibreta, abrir: abrir, nuevo: nuevo, guardar: guardar, cerrar: cerrar,
    lista: function () { return JSON.parse(JSON.stringify(ix)); } };
})();
