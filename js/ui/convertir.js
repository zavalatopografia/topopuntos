/*
 * Convertir: pasar uno o varios archivos de un formato a otro SIN abrirlos en la libreta.
 * Los números salen como vienen en el archivo (todos sus decimales, en su misma unidad); la libreta abierta, los trabajos,
 * lo de Cálculos y lo elegido en Exportar no cambian. Un archivo se guarda solo; varios, juntos en un .zip.
 * Lee con los mismos lectores de la app y escribe con los mismos formatos de Exportar (index.html → Bajada.convertir).
 * Usa de index.html: window.Bajada (convertir, leerArchivo, guardar, aviso) y window.XLSX.zip (js/lib/xlsx.js).
 */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function B() { return window.Bajada || {}; }
  var CLAVE = 'bajada-convertir';   // formato, zona y orden elegidos la última vez (preferencia de la app, no del trabajo)

  var acciones = $('.panel.import .actions');
  if (!acciones) return;
  var boton = document.createElement('button');
  boton.type = 'button'; boton.id = 'convertirBtn'; boton.textContent = 'Convertir archivos';
  boton.title = 'Pasar archivos de un formato a otro sin abrirlos en la libreta';
  acciones.insertBefore(boton, $('#tutorialBtn'));

  var css = document.createElement('style');
  css.textContent =
    '.conv-fondo{position:fixed;inset:0;background:var(--velo);display:flex;align-items:center;justify-content:center;z-index:1000;padding:16px}' +
    '.conv-fondo .panel{max-width:680px;width:100%;margin:0;max-height:calc(100dvh - 32px);overflow:auto;padding:18px 20px}' +
    '.conv-fondo h2{margin-top:0}' +
    '.conv-datos{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:flex-end;margin:10px 0}' +
    '.conv-datos label{display:flex;flex-direction:column;gap:4px;min-width:0;max-width:100%}' +
    '.conv-datos select,.conv-datos input{max-width:100%}' +
    '.conv-zona{width:7em}' +
    '.conv-soltar{border:1px dashed var(--line);border-radius:8px;padding:14px;text-align:center;color:var(--muted)}' +
    '.conv-soltar.encima{border-color:var(--hot);background:var(--hot-soft)}' +
    '.conv-lista{list-style:none;margin:10px 0 0;padding:0}' +
    '.conv-lista li{padding:8px 0;border-top:1px solid var(--line);display:grid;grid-template-columns:1fr auto;gap:2px 10px;overflow-wrap:anywhere}' +
    '.conv-lista li:first-child{border-top:0}' +
    '.conv-lista .hint{grid-column:1/-1;margin:0}' +
    '.conv-lista .mal{color:var(--danger)}' +
    '.conv-lista button{padding:2px 10px;font-size:.85em}';
  document.head.appendChild(css);

  function leerPref() { try { return JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}; } catch (e) { return {}; } }
  function guardarPref(p) { try { localStorage.setItem(CLAVE, JSON.stringify(p)); } catch (e) { /* sin espacio */ } }

  // los mismos formatos de Exportar (con lo que agrega exportar-mas.js)
  function opcionesFormato() {
    var sel = $('#outFmt'), html = '';
    if (sel) Array.prototype.forEach.call(sel.options, function (o) { html += '<option value="' + esc(o.value) + '">' + esc(o.textContent) + '</option>'; });
    return html;
  }
  function bytes(datos) {
    if (typeof datos === 'string') return Promise.resolve(new TextEncoder().encode(datos));
    if (datos instanceof Uint8Array) return Promise.resolve(datos);
    return datos.arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function nombreLibre(nombre, usados) {
    var n = nombre, k = 2, punto = nombre.lastIndexOf('.');
    while (usados[n.toLowerCase()]) { n = (punto > 0 ? nombre.slice(0, punto) : nombre) + ' (' + k + ')' + (punto > 0 ? nombre.slice(punto) : ''); k++; }
    usados[n.toLowerCase()] = true;
    return n;
  }

  function abrir() {
    if ($('.conv-fondo')) return;
    var pref = leerPref(), archivos = [];
    var fondo = document.createElement('div');
    fondo.className = 'conv-fondo';
    fondo.innerHTML = '<div class="panel" role="dialog" aria-modal="true" aria-labelledby="convTit">' +
      '<h2 id="convTit">Convertir archivos</h2>' +
      '<p class="hint">Pasa archivos de un formato a otro sin abrirlos: los números quedan tal como vienen (con todos sus decimales y en su misma unidad). ' +
        'Tu libreta, tus trabajos y lo de Cálculos no cambian.</p>' +
      '<div class="conv-soltar" id="convSoltar"><label class="btn primary">Elegir archivos<input type="file" id="convArchivos" multiple hidden></label>' +
        '<div style="margin-top:6px">o suéltalos aquí. Lee los mismos que "Abrir archivo": CSV/TXT, GSI, SDR, RW5, RAW, JobXML, LandXML, DXF…</div></div>' +
      '<div class="conv-datos">' +
        '<label>Pasar a<select id="convFmt">' + opcionesFormato() + '</select></label>' +
        '<label id="convZonaL" hidden>Zona UTM<input id="convZona" class="conv-zona" placeholder="15N" autocomplete="off" spellcheck="false"></label>' +
        '<label>Orden de columnas (CSV/TXT)<select id="convOrden"><option value="">Automático</option>' +
          '<option value="PNEZD">P, N, E, Z, D</option><option value="PENZD">P, E, N, Z, D</option>' +
          '<option value="NEZD">N, E, Z, D</option><option value="ENZD">E, N, Z, D</option></select></label>' +
      '</div>' +
      '<ul class="conv-lista" id="convLista" translate="no"></ul>' +
      '<div class="actions" style="justify-content:flex-end;margin-top:12px">' +
        '<button type="button" data-cerrar>Cerrar</button>' +
        '<button type="button" class="primary" id="convIr" disabled>Convertir y guardar</button></div></div>';
    document.body.appendChild(fondo);
    var fmt = $('#convFmt', fondo), zona = $('#convZona', fondo), orden = $('#convOrden', fondo), lista = $('#convLista', fondo), ir = $('#convIr', fondo);
    if (pref.fmt && fmt.querySelector('option[value="' + pref.fmt + '"]')) fmt.value = pref.fmt;
    zona.value = pref.zona || ''; orden.value = pref.orden || '';
    function ajustar() { $('#convZonaL', fondo).hidden = ['kml', 'gpx', 'geojson'].indexOf(fmt.value) < 0; }
    function recordar() { guardarPref({ fmt: fmt.value, zona: zona.value.trim(), orden: orden.value }); }
    ajustar();
    fmt.addEventListener('change', function () { ajustar(); recordar(); revisar(); });
    zona.addEventListener('input', recordar);
    orden.addEventListener('change', function () { recordar(); revisar(); });

    function pintar(resultados) {
      ir.disabled = !archivos.length;
      if (!archivos.length) { lista.innerHTML = ''; return; }
      lista.innerHTML = archivos.map(function (a, i) {
        var r = resultados && resultados[i];
        var detalle = !r ? 'Leyendo…' : r.error ? '<span class="mal">' + esc(r.error) + '</span>'
          : esc(r.fmt) + ' · ' + r.puntos + (r.puntos === 1 ? ' punto' : ' puntos') + (r.lineas ? ' · ' + r.lineas + ' líneas' : '') +
            (r.salida ? ' → <b>' + esc(r.salida) + '</b>' : '');
        return '<li><span>' + esc(a.name) + '</span><button type="button" data-quitar="' + i + '" aria-label="Quitar ' + esc(a.name) + '">Quitar</button>' +
          '<p class="hint">' + detalle + (r && r.aviso ? '<br>' + esc(r.aviso) : '') + '</p></li>';
      }).join('');
    }
    // revisa cada archivo con el formato elegido (sin guardar) para decir qué va a salir
    var vuelta = 0;
    function revisar() {
      var mia = ++vuelta;
      pintar(null);
      convertirTodos().then(function (rs) { if (mia === vuelta) pintar(rs); });
    }
    function convertirTodos() {
      var op = { zona: zona.value.trim(), orden: orden.value || null };
      return Promise.all(archivos.map(function (a) {
        return B().leerArchivo(a).then(function (texto) {
          var r = B().convertir(texto, a.name, fmt.value, op);
          if (!r.archivo) return { error: r.aviso || 'No se pudo convertir.', fmt: r.fmt, puntos: r.puntos };
          var aviso = r.aviso;
          if (r.ambiguo) aviso = (aviso ? aviso + ' ' : '') + 'No se sabe cuál columna es Norte y cuál Este: se tomó ' + r.orden + '. Si salió al revés, elige el orden arriba.';
          return { fmt: r.fmt, puntos: r.puntos, lineas: r.lineas, salida: r.archivo.name, archivo: r.archivo, aviso: aviso };
        }, function () { return { error: 'No se pudo leer el archivo.' }; });
      }));
    }
    function agregar(lista) {
      Array.prototype.forEach.call(lista || [], function (f) {
        if (!archivos.some(function (a) { return a.name === f.name && a.size === f.size && a.lastModified === f.lastModified; })) archivos.push(f);
      });
      revisar();
    }
    $('#convArchivos', fondo).addEventListener('change', function (e) { agregar(e.target.files); e.target.value = ''; });
    // soltar archivos aquí (y no en la libreta, que es lo que hace soltar en el resto de la página)
    var soltar = $('#convSoltar', fondo);
    ['dragenter', 'dragover'].forEach(function (ev) { fondo.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); soltar.classList.add('encima'); }); });
    fondo.addEventListener('dragleave', function (e) { e.stopPropagation(); if (e.target === soltar) soltar.classList.remove('encima'); });
    fondo.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation(); soltar.classList.remove('encima');
      var d = document.getElementById('drop'); if (d) d.classList.remove('over');
      agregar(e.dataTransfer && e.dataTransfer.files);
    });

    ir.addEventListener('click', function () {
      ir.disabled = true; recordar();
      convertirTodos().then(function (rs) {
        pintar(rs);
        var buenos = rs.filter(function (r) { return r.archivo; });
        if (!buenos.length) { B().aviso('No se convirtió ningún archivo: revisa los avisos de la lista.'); return; }
        if (buenos.length === 1) {
          var a = buenos[0].archivo;
          B().guardar(a.name, a.data, a.mime);
          return;
        }
        var usados = {};
        return Promise.all(buenos.map(function (r) { return bytes(r.archivo.data).then(function (b) { return { nombre: nombreLibre(r.archivo.name, usados), datos: b }; }); }))
          .then(function (partes) {
            B().guardar('convertidos.zip', new Blob([window.XLSX.zip(partes)], { type: 'application/zip' }), 'application/zip');
            if (buenos.length < rs.length) B().aviso((rs.length - buenos.length) + ' archivo(s) no se pudieron convertir: revisa la lista.');
          });
      }).then(function () { ir.disabled = !archivos.length; }, function (e) { ir.disabled = !archivos.length; B().aviso('No se pudo convertir: ' + (e && e.message || e)); });
    });

    lista.addEventListener('click', function (e) {
      var q = e.target.closest('[data-quitar]'); if (!q) return;
      archivos.splice(+q.getAttribute('data-quitar'), 1); revisar();
    });
    function cerrar() { document.removeEventListener('keydown', tecla, true); fondo.remove(); boton.focus(); }
    function tecla(e) { if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } }
    fondo.addEventListener('click', function (e) { if (e.target === fondo || e.target.closest('[data-cerrar]')) cerrar(); });
    document.addEventListener('keydown', tecla, true);
    $('#convArchivos', fondo).parentNode.focus();
    pintar(null);
  }
  boton.addEventListener('click', abrir);
  window.Convertir = { abrir: abrir };
})();
