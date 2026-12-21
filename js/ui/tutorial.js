/*
 * Tutorial con ejemplo: recorrido guiado por la app.
 * Carga un deslinde de ejemplo y va resaltando cada parte con una tarjeta que explica qué es.
 * La parte resaltada se puede usar (lo demás queda bloqueado); algunos pasos piden hacer algo.
 *
 * Modo ejemplo: al cerrar el recorrido el ejemplo SE QUEDA para explorar la app, y aparece el botón
 * "Terminar". Al empezar se guarda una copia de todo lo de la app (localStorage 'bajada*'); "Terminar"
 * restaura esa copia y recarga: la app queda exactamente como estaba antes del tutorial.
 * Si en modo ejemplo el usuario abre su propio archivo, se conserva su archivo y se restaura lo demás.
 *
 * Usa de index.html: window.Bajada.cargarTexto(texto, nombre, esEjemplo) y el evento 'bajada:archivo'.
 */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var RESPALDO = 'bajada-tutorial-respaldo'; // si existe, la app está en modo ejemplo

  // Deslinde ficticio en formato Leica GSI-16 (8 puntos), igual que un archivo real de estación.
  var EJEMPLO = [
    ['1', '483215.124', '2147512.348', '523.416', 'ESQ NE'], ['2', '483262.871', '2147498.902', '522.988', 'ESQ E'],
    ['3', '483271.405', '2147441.517', '521.730', 'ESQ SE'], ['4', '483228.660', '2147409.243', '520.902', 'ESQ S'],
    ['5', '483181.932', '2147432.115', '521.355', 'ESQ SO'], ['6', '483172.208', '2147486.774', '522.640', 'ESQ NO'],
    ['7', '483220.517', '2147463.020', '522.104', 'MOJONERA'], ['8', '483240.913', '2147470.336', '522.310', 'POSTE']
  ].map(function (r) {
    var v = function (x) { return String(Math.round(parseFloat(x) * 1000)).padStart(16, '0'); };
    return '*110' + r[0].padStart(3, '0') + '+' + r[0].padStart(16, '0') + ' 81..00+' + v(r[1]) + ' 82..00+' + v(r[2]) +
      ' 83..00+' + v(r[3]) + ' 71....+' + r[4].replace(/ /g, '-').padStart(16, '0');
  }).join('\n');

  function poner(id, valor) {
    var e = document.getElementById(id);
    if (!e) return;
    e.value = valor;
    e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }
  function pestana(id) { var b = document.getElementById('tab-' + id); if (b) b.click(); }
  function puntoDelCroquis(i) { return document.querySelector('#plot circle[data-i="' + i + '"]'); }
  function seleccionado(i) { var tr = document.querySelector('#tbody tr[data-i="' + i + '"]'); return !!(tr && tr.classList.contains('sel')); }

  /* ---------- pasos ---------- */
  // objetivo: lo que se resalta (null = tarjeta al centro). antes: qué hacer al llegar.
  // movil: el texto para el teléfono, si ahí cambia (barra de abajo, una parte a la vez; js/ui/movil.js).
  // tarea: el paso pide hacer algo: {senalar: fn → elemento a señalar, hecho: fn → true cuando ya se hizo,
  //        listo: texto al lograrlo, mostrar: fn que lo hace por el usuario ("Muéstrame")}
  var PASOS = [
    { objetivo: null, titulo: 'Bienvenido a TopoPuntos',
      texto: 'Un ejemplo de 8 puntos, como bajado de la estación. Lo resaltado se puede usar.<br><br>Al final el ejemplo se queda; <b>Terminar</b> (arriba) regresa todo a como estaba. Avanza con <b>Siguiente</b> o las flechas.',
      movil: 'Un ejemplo de 8 puntos, como bajado de la estación. Lo resaltado se puede usar.<br><br>La barra de abajo lleva a <b>Puntos</b>, <b>Croquis</b>, <b>Cálculos</b> y <b>Exportar</b>; atrás regresa.<br><br>Al final el ejemplo se queda; <b>Terminar</b> (en Puntos) regresa todo a como estaba.' },
    { objetivo: '.import .btn.primary', titulo: 'Abrir archivo de la estación',
      texto: 'El archivo de la estación (USB, correo…). El formato se reconoce solo: CSV, GSI, SDR, DXF, LandXML, Excel, KML y más. También puedes arrastrarlo.',
      movil: 'El archivo de la estación: de la memoria, Drive, correo o la USB (con OTG). El formato se reconoce solo: CSV, GSI, SDR, DXF, LandXML, Excel, KML y más.' },
    { objetivo: '#pasteBtn', titulo: 'Pegar texto',
      texto: 'Puntos copiados de WhatsApp, Excel, un PDF o un correo. Uno por línea.' },
    { objetivo: '#trabajosBtn', titulo: 'Trabajos',
      texto: 'Cada trabajo guarda su libreta y sus cálculos. Al abrir otro archivo, la app pregunta si va en uno nuevo. <b>Guardar respaldo</b> lo pasa a otro equipo.' },
    { objetivo: '#status', titulo: 'Qué archivo se leyó',
      antes: function () { if (!(window.Bajada.puntos().length === 8 && document.querySelector('#status .chip'))) window.Bajada.cargarTexto(EJEMPLO, 'EJEMPLO_deslinde.gsi', true); },
      texto: 'El archivo y el formato detectado (aquí, Leica GSI-16). Si un CSV sale con Norte y Este cruzados, aquí aparece <b>Orden</b>.' },
    { objetivo: '#stats', titulo: 'Resumen de los puntos',
      texto: 'Cuántos puntos hay y entre qué valores van: para ver de un vistazo si tienen sentido.' },
    { objetivo: '.panel.sketch', titulo: 'Croquis',
      antes: function () { var c = $('#polyChk'); if (c && !c.checked) c.click(); },
      texto: 'Activamos <b>Unir en orden</b>: une los puntos y da superficie y perímetro.<br><br><b>Líneas por código</b> une los del mismo código (BAR, CASA…) como en Civil 3D: B empieza, E termina, C cierra.',
      movil: 'Dos dedos acercan, uno mueve; <b>Ajustar vista</b> lo regresa.<br><br>Activamos <b>Unir en orden</b>: superficie y perímetro salen en Puntos.<br><br><b>Líneas por código</b> une los del mismo código (BAR, CASA…): B empieza, E termina, C cierra.' },
    { objetivo: '.main', titulo: 'Ahora tú: ubica un punto',
      texto: 'Toca el <b>punto 7</b> en el croquis (donde parpadea).',
      movil: 'Toca el <b>punto 7</b> en el croquis (donde parpadea).',
      tarea: {
        senalar: function () { return puntoDelCroquis(6); },
        hecho: function () { return seleccionado(6); },
        listo: '¡Eso es! Quedó marcado en el croquis y en la libreta.',
        mostrar: function () { var c = puntoDelCroquis(6); if (c && !seleccionado(6)) c.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
      } },
    { objetivo: '.panel.list', titulo: 'Libreta',
      texto: 'Cambia la descripción ahí mismo, busca un punto o quítalo con la ×. Todo se guarda solo; <b>Deshacer</b> (Ctrl+Z) lo regresa.',
      movil: 'Toca la descripción para cambiarla, busca un punto o quítalo con la ×. Todo se guarda solo; <b>Deshacer</b> lo regresa.' },
    { objetivo: '#calcTabs', titulo: 'Cálculos',
      antes: function () { var c = document.getElementById('calc'), b = document.getElementById('calcPlegar'); if (c && b && c.classList.contains('lista-oculta')) b.click(); },
      texto: 'Agrupados por tarea, como en los colectores; arriba, los <b>usados hace poco</b>. Busca por palabra: "volumen", "cota", "rumbo". Todos toman los puntos de la libreta.' },
    { objetivo: '#panel-inversa', titulo: 'Inversa',
      antes: function () { pestana('inversa'); poner('invAsel', '0'); poner('invBsel', '1'); },
      texto: 'Puntos 1 y 2: arriba los <b>datos</b>, abajo el <b>resultado</b> (distancia, rumbo, azimut, desnivel y pendiente). Prueba con otros.' },
    { objetivo: '#panel-radiacion .calc-pts', titulo: 'Radiación',
      antes: function () { pestana('radiacion'); },
      texto: 'Un punto nuevo desde una estación, con azimut o rumbo y distancia (horizontal o inclinada). Se puede agregar a la libreta.' },
    { objetivo: '#panel-intersecciones', titulo: 'Intersecciones',
      antes: function () { pestana('intersecciones'); },
      texto: 'Un punto que no se midió: con dos rumbos, dos distancias o rumbo y distancia. Si hay dos soluciones, salen las dos.' },
    { objetivo: '#panel-campo', titulo: 'Libreta de campo',
      antes: function () { pestana('campo'); },
      texto: 'Con el archivo de <b>medidas</b> (ángulos y distancias), la app calcula como una colectora: orientación, caras, alturas. Aquí revisas cada estación y sus <b>comprobaciones</b>.' },
    { objetivo: '#elRes', titulo: 'Estación libre',
      antes: function () { pestana('estacion'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.estacion) e.estacion(); },
      texto: 'Aparato sin coordenadas: visa puntos conocidos (aquí 1, 3, 5 y 6) y sale dónde quedó. Un residuo en rojo es una visual mala.' },
    { objetivo: '#nvRes', titulo: 'Nivelación',
      antes: function () { pestana('nivelacion'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.nivelacion) e.nivelacion(); },
      texto: 'Como en la libreta: atrás (+), intermedias y adelante (−). Da elevaciones, comprobación, cierre contra tu tolerancia y compensación. <b>Poner las elevaciones en la libreta</b> las pasa a los puntos.' },
    { objetivo: '#lnRes', titulo: 'Sobre línea',
      antes: function () { pestana('linea'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.linea) e.linea(); },
      texto: 'Cadenamiento y desplazamiento (+ derecha, − izquierda) sobre una línea. Aquí, el lado 1–2 dividido a cada 10 m.' },
    { objetivo: '#supRes', titulo: 'Superficie',
      antes: function () { pestana('superficie'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.superficie) e.superficie(); },
      texto: 'Superficie con los puntos que tienen elevación: <b>curvas de nivel</b> (aquí a cada 0.5 m) y <b>volúmenes</b> contra una elevación u otra superficie. Los códigos de línea sirven de <b>líneas de quiebre</b>.' },
    { objetivo: '#rpRes', titulo: 'Replanteo',
      antes: function () { pestana('replanteo'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.replanteo) e.replanteo(); },
      texto: 'Aparato en el 7, atrás al 8: <b>ángulo</b>, <b>Hz</b> y <b>distancia</b> a cada esquina. Con la estación conectada, "Replantear en vivo" dice cuánto mover y hacia dónde.' },
    { objetivo: '#polRes', titulo: 'Poligonal',
      antes: function () { pestana('poligonal'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.poligonal) e.poligonal(); },
      texto: 'Cierre, precisión (1 : X) y compensación por <b>brújula</b> o <b>tránsito</b>. El croquis sirve para ver que la figura se parezca al terreno. <b>Tipo</b>: cerrada, ligada o abierta.' },
    { objetivo: '#cvRes', titulo: 'Curvas',
      antes: function () { pestana('curvas'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.curvas) e.curvas(); },
      texto: 'Curva con Δ = 54°21\' y grado 7°: subtangente, longitud, externa, PC, PT y <b>tabla de trazo</b>.' },
    { objetivo: '#pfRes', titulo: 'Perfil y secciones',
      antes: function () { pestana('perfiles'); poner('pfEjeDe', ''); poner('pfTerreno', 'todos'); poner('pfInt', '10'); poner('pfEje', '6, 7, 3'); poner('pfCurvas', ''); poner('pfCunP', ''); poner('pfCapas', ''); var b = document.getElementById('pfPivTerreno'); if (b) b.click(); },
      texto: 'Eje 6–7–3: <b>perfil</b> y <b>secciones</b> sobre la superficie. Con curvas, rasante y sección tipo: chaflanes, <b>corte y terraplén</b>, volúmenes y <b>curva masa</b>, todo en DXF.' },
    { objetivo: '#dvRes', titulo: 'División de predios',
      antes: function () { pestana('division'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.division) e.division(); },
      texto: 'Separamos 3,000 m² junto al lado 1–2: puntos nuevos, línea de corte y las dos partes.' },
    { objetivo: '#cuRes', titulo: 'Cuadro de construcción',
      antes: function () { pestana('cuadro'); poner('cuOrigen', 'libreta'); poner('cuLista', '1-6'); },
      texto: 'Vértices del 1 al 6: rumbos, distancias, coordenadas y superficie. <b>Descargar PDF</b> da la hoja para firmar.' },
    { objetivo: '#plRes', titulo: 'Plano de entrega',
      antes: function () { pestana('plano'); poner('plOrigen', 'libreta'); poner('plLista', '1-6'); },
      texto: 'La hoja completa: dibujo a escala con cuadrícula, cuadro de construcción y membrete. Sale en <b>PDF</b> y en <b>DXF</b> a escala real.' },
    { objetivo: '#panel-utm .calc-pts', titulo: 'Conversiones',
      antes: function () { pestana('utm'); },
      texto: 'Rumbo ↔ azimut, GMS ↔ decimales y UTM ↔ geográficas. ¿No sabes tu zona? Escribe tu país aquí.' },
    { objetivo: '#trHelmert .calc-wide', titulo: 'Transformación',
      antes: function () { pestana('transformacion'); var m = document.getElementById('trModo'); if (m && m.value !== 'helmert') { m.value = 'helmert'; m.dispatchEvent(new Event('change')); } },
      texto: 'De arbitrarias (1000, 1000) a UTM, o de un sistema a otro, con puntos conocidos. También el <b>factor de escala combinado</b>.' },
    { objetivo: '.panel.export', titulo: 'Exportar',
      texto: 'A Civil 3D, Excel, AutoCAD, Google Earth, GIS o de regreso a la estación. Con <b>Decimales: Todos</b> salen tal como venían.' },
    { objetivo: '#convertirBtn', titulo: 'Convertir archivos',
      texto: 'Uno o varios archivos a otro formato, sin abrirlos y con todos sus decimales. La libreta no se toca.' },
    { objetivo: null, titulo: 'Listo',
      texto: 'El ejemplo se queda para que explores. <b>Terminar</b> (arriba) regresa todo a como estaba; si abres tu archivo, se quita solo.',
      movil: 'El ejemplo se queda para que explores. <b>Terminar</b> (en Puntos) regresa todo a como estaba; si abres tu archivo, se quita solo.' }
  ];

  function texto(p) { return (p.movil && window.Movil && window.Movil.activo()) ? p.movil : p.texto; }

  /* ---------- respaldo y modo ejemplo ---------- */
  function enModoEjemplo() { return localStorage.getItem(RESPALDO) != null; }
  // Los trabajos guardados (js/ui/trabajos.js) no entran al respaldo del tutorial ni se borran al terminar:
  // mientras se ve el ejemplo no se puede cambiar de trabajo.
  function esDeTrabajos(k) { return k.indexOf('bajada-trabajo') === 0; }
  function respaldar() {
    if (enModoEjemplo()) return; // ya hay una copia de lo de antes: no se pisa con el ejemplo
    var copia = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('bajada') === 0 && k !== RESPALDO && !esDeTrabajos(k)) copia[k] = localStorage.getItem(k);
    }
    localStorage.setItem(RESPALDO, JSON.stringify(copia));
  }
  /** Regresa lo guardado antes del tutorial. Las claves en "conservar" se dejan como están ahora. */
  function restaurar(conservar) {
    var copia = {};
    try { copia = JSON.parse(localStorage.getItem(RESPALDO) || '{}'); } catch (e) { copia = {}; }
    conservar = conservar || [];
    var borrar = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('bajada') === 0 && conservar.indexOf(k) < 0 && !esDeTrabajos(k)) borrar.push(k);
    }
    borrar.forEach(function (k) { localStorage.removeItem(k); });
    Object.keys(copia).forEach(function (k) { if (conservar.indexOf(k) < 0) localStorage.setItem(k, copia[k]); });
    localStorage.removeItem(RESPALDO);
  }
  function mostrarBotonTerminar() { var b = $('#terminarEjemploBtn'); if (b) b.hidden = !enModoEjemplo(); }
  function terminarEjemplo() { restaurar(); if (window.Sesion) window.Sesion.sinPreguntar(); location.reload(); }

  /* ---------- mecánica del recorrido ---------- */
  var paso = 0, foco = null, tarjeta = null, tapa = null, pulso = null, vigilante = null;
  var porElTutorial = false; // true mientras el propio tutorial hace algo (cambiar de pestaña, "Muéstrame")
  function hacerComoTutorial(fn) {
    porElTutorial = true;
    try { fn(); } catch (e) { /* si algo no existe, se sigue con la explicación */ } finally { porElTutorial = false; }
  }

  function objetivoActual() { var p = PASOS[paso]; return p && p.objetivo ? $(p.objetivo) : null; }

  // Bloquea lo que no está resaltado (la tarjeta y la parte resaltada sí se pueden usar).
  function bloquear(ev) {
    if (!tarjeta || porElTutorial) return; // lo que hace el tutorial nunca se bloquea
    if (tarjeta.contains(ev.target)) return;
    var el = objetivoActual();
    if (el && el.contains(ev.target)) return;
    ev.preventDefault(); ev.stopPropagation();
  }
  var EVENTOS = ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart', 'contextmenu', 'focusin'];

  function crear() {
    tapa = document.createElement('div'); tapa.className = 'tut-tapa';
    foco = document.createElement('div'); foco.className = 'tut-foco';
    pulso = document.createElement('div'); pulso.className = 'tut-pulso';
    tarjeta = document.createElement('div'); tarjeta.className = 'tut-tarjeta';
    tarjeta.setAttribute('role', 'dialog'); tarjeta.setAttribute('aria-labelledby', 'tutTitulo');
    [tapa, foco, pulso, tarjeta].forEach(function (e) { document.body.appendChild(e); });
    tarjeta.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-tut]');
      if (!b) return;
      var accion = b.dataset.tut;
      if (accion === 'sig') ir(paso + 1);
      else if (accion === 'ant') ir(paso - 1);
      else if (accion === 'mostrar') { var t = PASOS[paso].tarea; if (t && t.mostrar) hacerComoTutorial(t.mostrar); }
      else cerrar();
    });
    EVENTOS.forEach(function (n) { document.addEventListener(n, bloquear, { capture: true, passive: false }); });
    document.addEventListener('keydown', teclas);
    window.addEventListener('resize', acomodar);
    window.addEventListener('scroll', acomodar, true);
  }

  function teclas(ev) {
    var escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) && !tarjeta.contains(ev.target);
    if (ev.key === 'Escape') { ev.preventDefault(); cerrar(); }
    else if (escribiendo) return; // las flechas y Enter son del campo donde está escribiendo
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); ir(paso + 1); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); ir(paso - 1); }
  }

  function pintarTarjeta() {
    var p = PASOS[paso], ultimo = paso === PASOS.length - 1;
    var t = p.tarea, hecho = t && t.hecho();
    tarjeta.innerHTML =
      '<div class="tut-paso">Paso ' + (paso + 1) + ' de ' + PASOS.length + (t ? ' · hazlo tú' : '') + '</div>' +
      '<h3 id="tutTitulo">' + p.titulo + '</h3>' +
      '<p>' + texto(p) + '</p>' +
      (t ? '<p class="tut-tarea' + (hecho ? ' hecha' : '') + '">' + (hecho ? '✓ ' + t.listo : 'Esperando a que lo hagas…') + '</p>' : '') +
      '<div class="tut-botones">' +
        '<button type="button" data-tut="cerrar" class="tut-salir">Salir</button>' +
        '<span>' +
          (t && !hecho ? '<button type="button" data-tut="mostrar">Muéstrame</button>' : '') +
          (paso > 0 ? '<button type="button" data-tut="ant">Anterior</button>' : '') +
          '<button type="button" data-tut="sig" class="' + (!t || hecho ? 'primary' : '') + '">' + (ultimo ? 'Terminar recorrido' : 'Siguiente') + '</button>' +
        '</span>' +
      '</div>';
  }

  function ir(n) {
    if (n >= PASOS.length) { cerrar(); return; }
    if (n < 0) return;
    paso = n;
    var p = PASOS[paso];
    if (p.antes) hacerComoTutorial(p.antes);
    clearInterval(vigilante); vigilante = null;
    if (p.tarea) {
      var estaba = p.tarea.hecho();
      vigilante = setInterval(function () {   // revisa si ya lo hizo (la app vuelve a dibujar el croquis al tocar)
        var ahora = p.tarea.hecho();
        if (ahora !== estaba) { estaba = ahora; pintarTarjeta(); acomodar(); }
        else acomodar();
      }, 250);
    }
    pintarTarjeta();
    var el = objetivoActual();
    if (el && window.Movil) window.Movil.mostrar(el);   // en el teléfono, ir a la parte de la app donde está
    if (el) el.scrollIntoView({ block: 'center', behavior: 'auto' });
    acomodar();
    // otra vez cuando termina de entrar lo que se abrió (js/ui/movimiento.js lo desliza unos píxeles)
    setTimeout(function () { if (paso === n) acomodar(); }, 280);
    var sig = tarjeta.querySelector('[data-tut="sig"]');
    if (sig) sig.focus({ preventScroll: true });
  }

  /** Recorte del velo: toda la pantalla menos un rectángulo con esquinas redondas (lo resaltado queda nítido). */
  function hueco(W, H, x1, y1, x2, y2, rad) {
    var n = function (v) { return Math.round(v * 10) / 10; };
    rad = Math.max(0, Math.min(rad, (x2 - x1) / 2, (y2 - y1) / 2));
    return 'path(evenodd, "M0 0H' + n(W) + 'V' + n(H) + 'H0Z' +
      'M' + n(x1 + rad) + ' ' + n(y1) + 'H' + n(x2 - rad) + 'A' + rad + ' ' + rad + ' 0 0 1 ' + n(x2) + ' ' + n(y1 + rad) +
      'V' + n(y2 - rad) + 'A' + rad + ' ' + rad + ' 0 0 1 ' + n(x2 - rad) + ' ' + n(y2) +
      'H' + n(x1 + rad) + 'A' + rad + ' ' + rad + ' 0 0 1 ' + n(x1) + ' ' + n(y2 - rad) +
      'V' + n(y1 + rad) + 'A' + rad + ' ' + rad + ' 0 0 1 ' + n(x1 + rad) + ' ' + n(y1) + 'Z")';
  }

  function acomodar() {
    if (!tarjeta) return;
    var p = PASOS[paso], el = objetivoActual();
    var W = window.innerWidth, H = window.innerHeight, m = 8;
    // señal parpadeante donde hay que tocar
    var s = p.tarea && !p.tarea.hecho() ? p.tarea.senalar() : null;
    if (s) {
      var rs = s.getBoundingClientRect();
      pulso.style.display = 'block';
      pulso.style.left = (rs.left + rs.width / 2) + 'px'; pulso.style.top = (rs.top + rs.height / 2) + 'px';
    } else pulso.style.display = 'none';

    if (!el) {
      foco.style.display = 'none'; tapa.style.clipPath = '';
      tarjeta.style.left = Math.max(12, (W - tarjeta.offsetWidth) / 2) + 'px';
      tarjeta.style.top = Math.max(12, (H - tarjeta.offsetHeight) / 2) + 'px';
      return;
    }
    var r = el.getBoundingClientRect();
    var top = Math.max(r.top - m, 4), bottom = Math.min(r.bottom + m, H - 4);
    foco.style.display = 'block';
    foco.style.left = (r.left - m) + 'px'; foco.style.top = top + 'px';
    foco.style.width = (r.width + 2 * m) + 'px'; foco.style.height = Math.max(bottom - top, 20) + 'px';
    tapa.style.clipPath = hueco(W, H, r.left - m, top, r.right + m, Math.max(bottom, top + 20), 10);
    var tw = tarjeta.offsetWidth, th = tarjeta.offsetHeight;
    var x = Math.min(Math.max(12, r.left), W - tw - 12);
    var y = bottom + 12;
    if (y + th > H - 12) y = top - th - 12;            // no cabe abajo: arriba
    if (y < 12) {                                      // tampoco arriba: en la esquina que tape menos
      y = H - th - 12;
      if (s) { var rp = s.getBoundingClientRect(); if (rp.left < tw + 24 && rp.bottom > y - 8) x = W - tw - 12; }
    }
    tarjeta.style.left = x + 'px'; tarjeta.style.top = y + 'px';
  }

  function empezar() {
    if (tarjeta) return;
    respaldar();
    crear();
    ir(0);
  }

  /** Cierra el recorrido. El ejemplo se queda (modo ejemplo) hasta que toquen "Terminar". */
  function cerrar() {
    clearInterval(vigilante); vigilante = null;
    EVENTOS.forEach(function (n) { document.removeEventListener(n, bloquear, { capture: true }); });
    document.removeEventListener('keydown', teclas);
    window.removeEventListener('resize', acomodar);
    window.removeEventListener('scroll', acomodar, true);
    [tapa, foco, pulso, tarjeta].forEach(function (e) { if (e) e.remove(); });
    tapa = foco = pulso = tarjeta = null;
    mostrarBotonTerminar();
    var b = $('#terminarEjemploBtn'); if (b && !b.hidden && window.Movil) window.Movil.mostrar(b);
    if (b && !b.hidden) b.scrollIntoView({ block: 'center', behavior: 'auto' });
  }

  // Si en modo ejemplo abre su propio archivo: se queda con su archivo y se le regresa todo lo demás.
  document.addEventListener('bajada:archivo', function () {
    if (!enModoEjemplo() || tarjeta) return;
    restaurar(['bajada-v1']);
    try { sessionStorage.setItem('bajada-aviso', 'Se quitó el ejemplo: ya estás trabajando con tu archivo.'); } catch (e) { /* nada */ }
    if (window.Sesion) window.Sesion.sinPreguntar();
    location.reload();
  });
  // Aviso que quedó pendiente de antes de recargar.
  try {
    var pendiente = sessionStorage.getItem('bajada-aviso');
    if (pendiente) { sessionStorage.removeItem('bajada-aviso'); if (window.Bajada && window.Bajada.aviso) window.Bajada.aviso(pendiente); }
  } catch (e) { /* nada */ }

  var boton = $('#tutorialBtn');
  if (boton) boton.addEventListener('click', empezar);
  var terminar = $('#terminarEjemploBtn');
  if (terminar) terminar.addEventListener('click', terminarEjemplo);
  mostrarBotonTerminar();
  window.Tutorial = { empezar: empezar, terminarEjemplo: terminarEjemplo };
})();
