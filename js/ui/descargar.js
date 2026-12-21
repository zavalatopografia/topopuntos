/*
 * Descargar la app como programa (Windows, Mac, Linux) o APK (Android), y aviso de versión nueva.
 *
 * - En la página web (navegador) aparece el botón "Descargar la app": abre una lista con el instalador de cada
 *   sistema. Los instaladores están en GitHub (Releases) y los arma scripts/instaladores.js; una vez descargados no
 *   necesitan internet. Bajar el instalador sí necesita internet (data-internet, js/ui/internet.js).
 * - En el programa de escritorio (window.Escritorio, escritorio/main.js) y en Android (window.Estacion,
 *   MainActivity.kt) el botón no sale: ya están instalados. Ellos revisan, si hay internet, si hay una versión más
 *   nueva y llaman window.onVersionNueva({version, actual, url}); aquí se muestra un aviso discreto con "Descargar"
 *   y "Ahora no" (esa versión ya no se vuelve a avisar).
 * Expone window.Descargas = { abrir(), sistema(), enlace(archivo) } y window.onVersionNueva.
 */
(function () {
  'use strict';
  var REPO = 'zavalatopografia/topopuntos';
  // si la app se sirve desde GitHub Pages de otra cuenta, los instaladores son de esa cuenta
  (function () {
    var m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname || ''), r = (location.pathname || '').split('/')[1];
    if (m && r) REPO = m[1] + '/' + r;
  })();
  var PAGINA = 'https://github.com/' + REPO + '/releases/latest';
  var CLAVE_OMITIDA = 'bajada-version-omitida';

  var ARCHIVOS = [
    { sis: 'windows', nombre: 'Windows', detalle: 'Windows 10 y 11 (64 bits)', archivo: 'TopoPuntos-Windows.exe',
      nota: 'Ábrelo y se instala solo. Si sale «Windows protegió tu PC»: «Más información» → «Ejecutar de todas formas».' },
    { sis: 'mac', nombre: 'Mac', detalle: 'macOS 11 o más nuevo, Intel y Apple (M1…)', archivo: 'TopoPuntos-Mac.dmg',
      nota: 'Arrastra TopoPuntos a Aplicaciones. Si no lo deja abrir: Ajustes del Sistema → Privacidad y seguridad → «Abrir de todas formas».' },
    { sis: 'linux', nombre: 'Linux', detalle: 'Ubuntu, Debian, Mint (.deb)', archivo: 'TopoPuntos-Linux.deb',
      nota: 'Ábrelo con el instalador de programas o en la terminal: sudo apt install ./TopoPuntos-Linux.deb' },
    { sis: 'linux', nombre: 'Linux', detalle: 'Cualquier otra distribución (.AppImage)', archivo: 'TopoPuntos-Linux.AppImage',
      nota: 'Clic derecho → Propiedades → Permitir ejecutar, y ábrelo.' },
    { sis: 'android', nombre: 'Android', detalle: 'Android 7 o más nuevo · con Bluetooth para la estación', archivo: 'TopoPuntos-Android.apk',
      nota: 'Permite «instalar apps desconocidas» cuando lo pida. Las versiones nuevas se instalan encima sin perder tus trabajos.' },
  ];

  // si el de Mac de esta versión no se pudo armar, su entrada de js/datos/novedades.js dice cuál es el último que hay (mac)
  function macVieja() { var N = window.DATOS && window.DATOS.novedades; return (N && N.lista[0].mac) || ''; }
  function enlace(archivo) {
    var v = archivo === 'TopoPuntos-Mac.dmg' ? macVieja() : '';
    return 'https://github.com/' + REPO + '/releases/' + (v ? 'download/v' + v : 'latest/download') + '/' + archivo;
  }
  function avisoVieja(a) {
    var v = a.sis === 'mac' ? macVieja() : '';
    return v ? '<p class="hint"><b>Es una versión anterior: ' + esc(v) + '.</b> La más nueva es la ' + esc(window.DATOS.novedades.VERSION) +
      ', que todavía no está para Mac; en esta página sí la puedes usar.</p>' : '';
  }
  function sistema() {
    var ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'android';
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Windows/i.test(ua)) return 'windows';
    if (/Macintosh|Mac OS X/i.test(ua)) return 'mac';
    if (/Linux|X11|CrOS/i.test(ua)) return 'linux';
    return '';
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // abrir una dirección de fuera: en las apps instaladas la abre el navegador del sistema
  function abrirFuera(url) {
    if (window.Estacion) location.href = url;            // Android: MainActivity la manda al navegador
    else window.open(url, '_blank', 'noopener');         // navegador o escritorio (main.js la abre afuera)
  }

  var css = document.createElement('style');
  css.textContent =
    '#descargarBtn{align-self:flex-start}' +
    '.desc-fila a.btn{text-decoration:none}' +
    '.desc-fila{display:grid;grid-template-columns:1fr auto;gap:4px 12px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}' +
    '.desc-fila:first-of-type{border-top:0}' +
    '.desc-fila b{font-family:var(--display,inherit)}' +
    '.desc-fila .hint{grid-column:1/-1;margin:0}' +
    // el de su sistema, apenas marcado (borde azul tenue), sin franjas fuertes
    '.desc-fila.tuyo{border:1px solid var(--accent);border-radius:8px;padding:10px 12px;margin:4px 0}' +
    '.desc-fila.tuyo + .desc-fila{border-top:0}' +
    '.descargas-fondo .panel{padding:18px 20px}' +
    '.desc-fila .desc-det{color:var(--muted);font-size:.9em}' +
    '.version-nueva{position:fixed;left:0;right:0;margin:0 auto;width:max-content;bottom:calc(var(--mov-nav,0px) + 16px);z-index:900;' +
      'display:flex;gap:10px;align-items:center;flex-wrap:wrap;max-width:calc(100vw - 24px);padding:10px 12px;border-radius:10px;' +
      'background:var(--surface);color:var(--ink);border:1px solid var(--line);box-shadow:0 4px 18px rgba(0,0,0,.25)}' +
    '.version-nueva span{flex:1 1 220px}';
  document.head.appendChild(css);

  /* ---------- lista de descargas ---------- */
  function abrir() {
    var tuyo = sistema();
    var fondo = document.createElement('div');
    fondo.className = 'descargas-fondo';
    fondo.setAttribute('style', 'position:fixed;inset:0;background:var(--velo);display:flex;align-items:center;justify-content:center;z-index:1000;padding:16px');
    var filas = ARCHIVOS.map(function (a) {
      return '<div class="desc-fila' + (a.sis === tuyo ? ' tuyo' : '') + '"><div><b>' + esc(a.nombre) + '</b> <span class="desc-det">' + esc(a.detalle) + '</span></div>' +
        '<a class="btn' + (a.sis === tuyo ? ' primary' : '') + '" data-internet href="' + esc(enlace(a.archivo)) + '" download>Descargar</a>' +
        avisoVieja(a) + '<p class="hint">' + esc(a.nota) + '</p></div>';
    }).join('');
    var ios = '<div class="desc-fila' + (tuyo === 'ios' ? ' tuyo' : '') + '"><div><b>iPhone y iPad</b> <span class="desc-det">Safari</span></div><span></span>' +
      '<p class="hint">Apple solo deja instalar desde su tienda. Usa esta misma página: toca Compartir → «Agregar a inicio». Queda como app y funciona sin internet.</p></div>';
    fondo.innerHTML = '<div class="panel" role="dialog" aria-modal="true" aria-labelledby="descTit" style="max-width:620px;width:100%;margin:0;max-height:calc(100dvh - 32px);overflow:auto">' +
      '<h2 id="descTit" style="margin-top:0">Descargar TopoPuntos</h2>' +
      '<p class="hint">Se descarga una vez y funciona sin internet, como cualquier programa. Es la misma app que ves aquí; tus trabajos de esta página no pasan solos al programa (guárdales un respaldo en Trabajos).</p>' +
      filas + ios +
      '<div class="actions" style="justify-content:space-between;margin-top:12px"><a href="' + esc(PAGINA) + '" target="_blank" rel="noopener" data-internet>Ver todas las versiones</a>' +
      '<button type="button" data-cerrar>Cerrar</button></div></div>';
    function cerrar() { document.removeEventListener('keydown', tecla); fondo.remove(); }
    function tecla(e) { if (e.key === 'Escape') cerrar(); }
    fondo.addEventListener('click', function (e) { if (e.target === fondo || e.target.closest('[data-cerrar]')) cerrar(); });
    document.addEventListener('keydown', tecla);
    document.body.appendChild(fondo);
    if (window.Internet && window.Internet.revisar) window.Internet.revisar();
    var primero = fondo.querySelector('.tuyo a, [data-cerrar]'); if (primero) primero.focus();
  }

  // el botón solo en la página web: en el programa de escritorio y en el APK ya está instalada
  var enApp = !!(window.Escritorio || window.Estacion);
  if (!enApp && /^https?:$/.test(location.protocol)) {
    var cab = document.querySelector('header.top');
    if (cab) {
      var b = document.createElement('button');
      b.type = 'button'; b.id = 'descargarBtn'; b.setAttribute('data-internet', '');
      b.textContent = 'Descargar la app';
      b.title = 'Instalador para Windows, Mac, Linux o Android: funciona sin internet';
      b.addEventListener('click', abrir);
      cab.appendChild(b);
      if (window.Internet && window.Internet.revisar) window.Internet.revisar();
    }
  }

  /* ---------- aviso de versión nueva (lo llaman el programa de escritorio y Android) ---------- */
  // las versiones son como 1.0.0 (js/datos/novedades.js); se comparan con su código (1.2.3 → 10203)
  function codigo(v) {
    var N = window.DATOS && window.DATOS.novedades;
    return N ? N.codigo(String(v == null ? '' : v)) : 0;
  }
  window.onVersionNueva = function (info) {
    if (!info || !(codigo(info.version) > 0)) return;
    if (info.actual && codigo(info.version) <= codigo(info.actual)) return;   // no es más nueva que la que tiene
    try { if (codigo(localStorage.getItem(CLAVE_OMITIDA)) >= codigo(info.version)) return; } catch (e) { /* sin almacenamiento: se avisa */ }
    var viejo = document.querySelector('.version-nueva'); if (viejo) viejo.remove();
    var aviso = document.createElement('div');
    aviso.className = 'version-nueva'; aviso.setAttribute('role', 'status');
    aviso.innerHTML = '<span>Hay una versión nueva de TopoPuntos (' + esc(info.version) + '; tienes la ' + esc(info.actual || '') + ').</span>' +
      '<button type="button" class="primary" data-bajar>Descargar</button><button type="button" data-despues>Ahora no</button>';
    aviso.addEventListener('click', function (e) {
      if (e.target.closest('[data-bajar]')) { abrirFuera(info.url || PAGINA); aviso.remove(); }
      else if (e.target.closest('[data-despues]')) { try { localStorage.setItem(CLAVE_OMITIDA, String(info.version)); } catch (er) { /* nada */ } aviso.remove(); }
    });
    document.body.appendChild(aviso);
  };

  window.Descargas = { abrir: abrir, sistema: sistema, enlace: enlace };
})();
