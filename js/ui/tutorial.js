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
      texto: 'Este recorrido usa un ejemplo: el deslinde de un terreno con 8 puntos, como si lo hubieras bajado de la estación.<br><br>' +
        'Lo resaltado se puede usar; cuando un paso te pida hacer algo, hazlo ahí mismo. Al final el ejemplo se queda para que explores; ' +
        'cuando quieras quitarlo, toca <b>Terminar</b> (arriba) y la app regresa a como estaba.<br><br>Usa <b>Siguiente</b> o las flechas del teclado.',
      movil: 'Este recorrido usa un ejemplo: el deslinde de un terreno con 8 puntos, como si lo hubieras bajado de la estación.<br><br>' +
        'En el teléfono la app va por partes: con la barra de abajo pasas a <b>Puntos</b>, <b>Croquis</b>, <b>Cálculos</b> y <b>Exportar</b>, y con el botón de atrás regresas.<br><br>' +
        'Lo resaltado se puede usar; cuando un paso te pida hacer algo, hazlo ahí mismo. Al final el ejemplo se queda para que explores; ' +
        'cuando quieras quitarlo, toca <b>Terminar</b> en Puntos y la app regresa a como estaba.' },
    { objetivo: '.import .btn.primary', titulo: 'Abrir archivo de la estación',
      texto: 'Aquí abres el archivo que exportaste de la estación total (por USB, correo o como lo tengas). La app reconoce sola el formato: CSV o TXT de cualquier marca, Leica GSI, Sokkia SDR, DXF y <b>LandXML</b> de Civil 3D (con su superficie, ejes y predios, que luego usas en Cálculos). También puedes arrastrar el archivo a la ventana.',
      movil: 'Aquí abres el archivo que exportaste de la estación total: de la memoria del teléfono, de Drive, del correo o de la USB (con un adaptador OTG). La app reconoce sola el formato: CSV o TXT de cualquier marca, Leica GSI, Sokkia SDR, DXF y <b>LandXML</b> de Civil 3D (con su superficie, ejes y predios, que luego usas en Cálculos).' },
    { objetivo: '#pasteBtn', titulo: 'Pegar texto',
      texto: 'Para cuando tienes los puntos como texto y no como archivo: copiados de WhatsApp, del correo, de unas celdas de Excel o de un PDF. Una línea por punto.' },
    { objetivo: '#trabajosBtn', titulo: 'Trabajos',
      texto: 'Puedes tener varios trabajos: cada uno guarda su libreta y lo que escribas en Cálculos. Si ya tienes puntos y abres otro archivo, la app te pregunta si va en un trabajo nuevo, si se agrega o si reemplaza. Con <b>Guardar respaldo</b> te llevas un trabajo a otra computadora o al teléfono.' },
    { objetivo: '#status', titulo: 'Qué archivo se leyó',
      antes: function () { if (!(window.Bajada.puntos().length === 8 && document.querySelector('#status .chip'))) window.Bajada.cargarTexto(EJEMPLO, 'EJEMPLO_deslinde.gsi', true); },
      texto: 'Ya se cargó el ejemplo. Aquí ves el nombre del archivo y el formato que la app detectó (en este caso, Leica GSI-16). Si un CSV sale con el Norte y el Este cruzados, aquí aparece el selector de <b>Orden</b> para corregirlo.' },
    { objetivo: '#stats', titulo: 'Resumen de los puntos',
      texto: 'Cuántos puntos hay y entre qué valores van el Norte, el Este y la elevación. Sirve para ver de un vistazo si los datos tienen sentido.' },
    { objetivo: '.panel.sketch', titulo: 'Croquis',
      antes: function () { var c = $('#polyChk'); if (c && !c.checked) c.click(); },
      texto: 'El dibujo de los puntos con su número, el Norte y la escala.<br><br>Activamos <b>Unir en orden (polígono)</b>: une los puntos en el orden de la lista y arriba aparecen la superficie y el perímetro.<br><br>' +
        'Con <b>Líneas por código</b>, los puntos con el mismo código en la descripción (BAR, CASA…) se unen solos, como en Civil 3D (B empieza, E termina, C cierra), y salen como polilíneas en el DXF.',
      movil: 'El dibujo de los puntos con su número, el Norte y la escala. Con <b>dos dedos</b> lo acercas o alejas y con uno te mueves; <b>Ajustar vista</b> lo regresa a verse completo.<br><br>' +
        'Activamos <b>Unir en orden (polígono)</b>: une los puntos en el orden de la lista; la superficie y el perímetro salen en Puntos, arriba de la libreta.<br><br>' +
        'Con <b>Líneas por código</b>, los puntos con el mismo código en la descripción (BAR, CASA…) se unen solos, como en Civil 3D (B empieza, E termina, C cierra), y salen como polilíneas en el DXF.' },
    { objetivo: '.main', titulo: 'Ahora tú: ubica un punto',
      texto: 'Toca el <b>punto 7</b> en el croquis (donde parpadea el círculo). Mira cómo se marca también en la libreta, a la derecha.',
      movil: 'Toca el <b>punto 7</b> en el croquis (donde parpadea el círculo). Abajo del dibujo aparecen su número, descripción y coordenadas, y en la libreta queda marcado.',
      tarea: {
        senalar: function () { return puntoDelCroquis(6); },
        hecho: function () { return seleccionado(6); },
        listo: '¡Eso es! El punto 7 quedó marcado en el croquis y en la libreta. Así ubicas cualquier punto: tócalo en el dibujo o en la lista.',
        mostrar: function () { var c = puntoDelCroquis(6); if (c && !seleccionado(6)) c.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
      } },
    { objetivo: '.panel.list', titulo: 'Libreta',
      texto: 'La lista de puntos con número, coordenadas y descripción. Puedes cambiar la descripción ahí mismo, buscar un punto o quitarlo con la ×. Pruébalo: todo se guarda solo en el navegador, y si te equivocas, <b>Deshacer</b> (o Ctrl+Z) lo regresa.',
      movil: 'La lista de puntos: cada uno con su número, descripción y coordenadas. Toca la descripción para cambiarla, busca un punto arriba o quítalo con la ×. Todo se guarda solo, y si te equivocas, <b>Deshacer</b> lo regresa.' },
    { objetivo: '#calcTabs', titulo: 'Cálculos',
      antes: function () { var c = document.getElementById('calc'), b = document.getElementById('calcPlegar'); if (c && b && c.classList.contains('lista-oculta')) b.click(); },
      texto: 'Aquí están los cálculos de topografía, agrupados por tarea como en los colectores: levantamiento, cálculos con puntos, replanteo, predios y planos, caminos y terreno, y conversiones. Arriba quedan los <b>usados hace poco</b>. Toca uno para abrirlo (en el teléfono, la flecha <b>Cálculos</b> te regresa a la lista). Si no sabes dónde está algo, búscalo por palabra: "volumen", "cota", "rumbo". Todos pueden tomar los puntos de la libreta.' },
    { objetivo: '#panel-inversa', titulo: 'Inversa',
      antes: function () { pestana('inversa'); poner('invAsel', '0'); poner('invBsel', '1'); },
      texto: 'Elegimos los puntos 1 y 2 de la libreta. Arriba quedan los <b>datos</b>; abajo, en el recuadro de color, el <b>resultado</b>: distancia, rumbo y azimut entre los dos puntos, y debajo el desnivel y la pendiente. Prueba a elegir otros puntos.' },
    { objetivo: '#panel-radiacion .calc-pts', titulo: 'Radiación',
      antes: function () { pestana('radiacion'); },
      texto: 'Para calcular un punto nuevo desde una estación: con el azimut (o rumbo) y la distancia, o con el ángulo medido desde un punto de referencia. La distancia puede ser horizontal o inclinada con ángulo cenital. El punto calculado se puede agregar a la libreta.' },
    { objetivo: '#panel-intersecciones', titulo: 'Intersecciones',
      antes: function () { pestana('intersecciones'); },
      texto: 'Para ubicar un punto que no se midió directo: con dos rumbos, con dos distancias, o con un rumbo y una distancia desde dos puntos conocidos. Cuando hay dos soluciones, la app muestra las dos.' },
    { objetivo: '#panel-campo', titulo: 'Libreta de campo',
      antes: function () { pestana('campo'); },
      texto: 'Si bajas de la estación el archivo de <b>medidas</b> (ángulos y distancias: Leica GSI, Sokkia SDR, Carlson RW5, Nikon RAW o Topcon GTS-7), la app calcula las coordenadas como lo hace una colectora: estación, orientación al punto atrás, cara directa e inversa promediadas, alturas de aparato y prisma. Aquí revisas cada estación y sus <b>comprobaciones</b> (el punto atrás medido contra el conocido), cambias la curvatura y refracción o el factor de escala, y escribes las coordenadas de una estación que no las traiga.' },
    { objetivo: '#elRes', titulo: 'Estación libre',
      antes: function () { pestana('estacion'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.estacion) e.estacion(); },
      texto: 'Si pusiste el aparato en un lugar sin coordenadas, visa 2 o más puntos conocidos y la app calcula dónde quedó la estación, su elevación y la orientación del círculo. Aquí visamos las esquinas 1, 3, 5 y 6: mira el residuo de cada punto en la tabla; si alguno sale en rojo, esa visual está mal.' },
    { objetivo: '#nvRes', titulo: 'Nivelación',
      antes: function () { pestana('nivelacion'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.nivelacion) e.nivelacion(); },
      texto: 'El registro de nivelación como en la libreta: lecturas atrás (+), intermedias y adelante (−). Aquí nivelamos del punto 7 al 8 pasando por las esquinas 1 y 2: la app da alturas de aparato, elevaciones, la comprobación aritmética, el error de cierre (contra la tolerancia de tu norma y contra lo que da tu nivel según su ficha técnica) y la compensación. Con <b>Poner las elevaciones en la libreta</b> pasan a los puntos con el mismo número.' },
    { objetivo: '#lnRes', titulo: 'Sobre línea',
      antes: function () { pestana('linea'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.linea) e.linea(); },
      texto: 'Puntos sobre una línea o polilínea de la libreta, con <b>cadenamiento</b> y <b>desplazamiento</b> (+ a la derecha, − a la izquierda, como Civil 3D). Aquí dividimos el lado 1–2 a cada 10 m. También da las coordenadas de un cadenamiento con su desplazamiento, o el cadenamiento y desplazamiento de cualquier punto respecto a la línea.' },
    { objetivo: '#supRes', titulo: 'Superficie',
      antes: function () { pestana('superficie'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.superficie) e.superficie(); },
      texto: 'Con los puntos que tienen elevación arma la superficie del terreno (triángulos, como en Civil 3D), traza las <b>curvas de nivel</b> y calcula <b>volúmenes</b>: contra una elevación (una plataforma) o contra otra superficie (terreno contra proyecto). Aquí, curvas a cada 0.5 m y el corte y relleno a la elevación 521.500. Si levantaste bordos, cunetas o taludes con códigos de línea, úsalos como <b>líneas de quiebre</b> para que los triángulos no los crucen. Las curvas se guardan en DXF.' },
    { objetivo: '#rpRes', titulo: 'Replanteo',
      antes: function () { pestana('replanteo'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.replanteo) e.replanteo(); },
      texto: 'Para trazar en campo: aquí el aparato está en la mojonera 7, visando atrás al poste 8, y la tabla da el <b>ángulo a la derecha</b>, la <b>lectura Hz</b> y la <b>distancia</b> a cada esquina. Con la estación conectada por Bluetooth, "Replantear en vivo" compara cada medida con el punto que toca y te dice al momento cuánto acercar o alejar, a la izquierda o derecha, y el corte o relleno. Con "Revisar lo replanteado" comparas después lo que estacaste con el proyecto.' },
    { objetivo: '#polRes', titulo: 'Poligonal',
      antes: function () { pestana('poligonal'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.poligonal) e.poligonal(); },
      texto: 'Con los ángulos interiores y las distancias de campo, calcula el error de cierre, la precisión (1 : X) y compensa por <b>brújula</b> o por <b>tránsito</b>. Aquí cargamos una poligonal de ejemplo: mira la planilla completa y el croquis, que sirve para revisar que la figura se parezca al terreno. Si tu poligonal va de un punto conocido a otro (<b>ligada</b>) o no regresa (<b>abierta</b>), cámbialo en <b>Tipo de poligonal</b>.' },
    { objetivo: '#cvRes', titulo: 'Curvas',
      antes: function () { pestana('curvas'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.curvas) e.curvas(); },
      texto: 'Curvas horizontales y verticales para caminos, calles o canales. Aquí, una curva con Δ = 54°21\' y grado 7°: la app da subtangente, longitud de curva, externa, cadenamientos de PC y PT y la <b>tabla de trazo</b> con cuerdas y deflexiones. Con tres puntos de la libreta también da las coordenadas de cada estación.' },
    { objetivo: '#pfRes', titulo: 'Perfil y secciones',
      antes: function () { pestana('perfiles'); poner('pfEjeDe', ''); poner('pfTerreno', 'todos'); poner('pfInt', '10'); poner('pfEje', '6, 7, 3'); poner('pfCurvas', ''); poner('pfCunP', ''); poner('pfCapas', ''); var b = document.getElementById('pfPivTerreno'); if (b) b.click(); },
      texto: 'Para caminos, canales o plataformas: con los puntos del eje (aquí 6, 7 y 3) saca el <b>perfil del terreno</b> sobre la superficie y las <b>secciones transversales</b> a cada estación. Si el eje lleva <b>curvas horizontales</b>, escribe en cada PI su radio y, si lleva, la espiral: la app da TE, EC, CE y ET (o PC y PT). Con la rasante (sus PIV y curvas verticales) y la sección tipo (corona, bombeo, taludes, <b>cunetas</b> y <b>capas del pavimento</b>) calcula los chaflanes, las áreas de <b>corte y terraplén</b>, los volúmenes y la <b>curva masa</b>, como CivilCAD. Todo se dibuja en DXF: el perfil con su guitarra y las secciones. Si abres un LandXML con eje, aquí eliges ese eje y su rasante.' },
    { objetivo: '#dvRes', titulo: 'División de predios',
      antes: function () { pestana('division'); var e = window.CalcUI && window.CalcUI.ejemplos; if (e && e.division) e.division(); },
      texto: 'Para separar una superficie del predio: con una línea paralela a un lado o con una línea que sale de un vértice. Aquí separamos 3,000 m² junto al lado 1–2: la app da los puntos nuevos, la línea de corte y las dos partes, listas para su cuadro de construcción.' },
    { objetivo: '#cuRes', titulo: 'Cuadro de construcción',
      antes: function () { pestana('cuadro'); poner('cuOrigen', 'libreta'); poner('cuLista', '1-6'); },
      texto: 'Con los vértices en orden (aquí del 1 al 6) arma el cuadro de construcción: lado, rumbo, distancia y coordenadas, con la superficie. Con <b>Descargar PDF</b> sale la hoja lista para imprimir, con croquis y espacio para firma.' },
    { objetivo: '#plRes', titulo: 'Plano de entrega',
      antes: function () { pestana('plano'); poner('plOrigen', 'libreta'); poner('plLista', '1-6'); },
      texto: 'Arma la hoja completa para entregar: el dibujo a escala con cuadrícula de coordenadas, norte y escala gráfica; el cuadro de construcción y el membrete con título, propietario, escala, fecha y firmas. Eliges la hoja (carta, doble carta, 90 × 60, A3…) y la escala; si no se indica, toma la que cabe. Sale en <b>PDF</b> para imprimir y en <b>DXF</b> a escala real para seguir en AutoCAD.' },
    { objetivo: '#panel-utm .calc-pts', titulo: 'Conversiones',
      antes: function () { pestana('utm'); },
      texto: 'Las últimas pestañas convierten rumbo ↔ azimut, grados-minutos-segundos ↔ decimales y UTM ↔ geográficas. Si no sabes tu zona UTM, escribe tu país aquí y te dice cuál es.' },
    { objetivo: '#trHelmert .calc-wide', titulo: 'Transformación',
      antes: function () { pestana('transformacion'); var m = document.getElementById('trModo'); if (m && m.value !== 'helmert') { m.value = 'helmert'; m.dispatchEvent(new Event('change')); } },
      texto: 'Para pasar un levantamiento de coordenadas arbitrarias (1000, 1000) a UTM, o de un sistema a otro: eliges puntos de la libreta y escribes sus coordenadas conocidas. La app calcula escala, giro y traslación, te muestra el residuo de cada punto y transforma toda la libreta. También calcula el <b>factor de escala combinado</b> para pasar distancias de terreno a cuadrícula.' },
    { objetivo: '.panel.export', titulo: 'Exportar',
      texto: 'Para llevarte los puntos: a Civil 3D (eliges el orden de columnas), a Excel, a AutoCAD en DXF, o mandarlos a la nube o por WhatsApp. En <b>LandXML</b> van también la superficie, el eje con su rasante y el predio que calculaste. En <b>Decimales</b> eliges cuántos; con "Todos" salen tal como venían en el archivo.' },
    { objetivo: '#convertirBtn', titulo: 'Convertir archivos',
      texto: 'Para pasar archivos de un formato a otro sin abrirlos: eliges uno o varios (por ejemplo los GSI de varios días), el formato de salida (Civil 3D, DXF, Excel, KML, LandXML) y la app los guarda convertidos, con todos sus decimales y en su misma unidad. La libreta no se toca.' },
    { objetivo: null, titulo: 'Listo',
      texto: 'Eso es todo. El ejemplo se queda para que explores la app con calma.<br><br>Cuando quieras quitarlo, toca <b>Terminar</b> arriba, junto a "Tutorial con ejemplo": la app regresa a como estaba. Si abres tu propio archivo, el ejemplo se quita solo.',
      movil: 'Eso es todo. El ejemplo se queda para que explores la app con calma.<br><br>Cuando quieras quitarlo, ve a <b>Puntos</b> y toca <b>Terminar</b>, junto a "Tutorial con ejemplo": la app regresa a como estaba. Si abres tu propio archivo, el ejemplo se quita solo.' }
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
