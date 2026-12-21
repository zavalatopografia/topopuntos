// TopoPuntos (antes "Bajada de Puntos"): guarda la app en el teléfono para que funcione sin señal.
// Versión de la app (mayor.menor.parche): la misma que la primera de js/datos/novedades.js. Al cambiarla, los teléfonos
// y las PCs descargan la versión nueva (el caché viejo se borra).
const VERSION = '1.5.0';
const CACHE = 'topopuntos-' + VERSION;
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './js/ui/encabezado-curvas.js',
  './js/cogo/angulos.js', './js/cogo/rumbo-azimut.js', './js/cogo/inversa.js', './js/cogo/radiacion.js', './js/cogo/intersecciones.js', './js/cogo/poligonal.js', './js/cogo/poligonal-mc.js', './js/cogo/cuadro.js', './js/cogo/plano.js', './js/cogo/utm.js', './js/cogo/proyecciones.js', './js/cogo/nmea.js', './js/cogo/curvas.js', './js/cogo/division.js', './js/cogo/codigos.js', './js/cogo/transformacion.js', './js/cogo/estacion-libre.js', './js/cogo/nivelacion.js', './js/cogo/linea.js', './js/cogo/formatos.js', './js/cogo/superficie.js', './js/cogo/alineamiento.js', './js/cogo/perfiles.js', './js/cogo/replanteo.js', './js/cogo/observaciones.js', './js/lectores/dxf.js', './js/lectores/campo.js', './js/lectores/landxml.js', './js/lectores/geograficas.js', './js/lectores/comprimidos.js', './js/lib/unzip.js', './js/lectores/estaciones.js', './js/datos/zonas-utm.js', './js/datos/proyecciones.js', './js/datos/novedades.js', './js/lib/pdf.js', './js/lib/xlsx.js', './js/lib/shp.js', './js/lib/ntrip.js',
  './js/ui/lineas.js', './js/ui/internet.js', './js/ui/gnss-vivo.js', './js/ui/exportar-mas.js', './js/ui/convertir.js', './js/ui/mudanza.js', './js/ui/sesion.js', './js/ui/trabajos.js', './js/ui/calculos.js', './js/ui/calc-inversa.js', './js/ui/calc-radiacion.js', './js/ui/calc-intersecciones.js', './js/ui/calc-campo.js', './js/ui/calc-estacion-libre.js', './js/ui/calc-nivelacion.js', './js/ui/calc-linea.js', './js/ui/calc-superficie.js', './js/ui/calc-replanteo.js', './js/ui/calc-poligonal.js', './js/ui/calc-curvas.js', './js/ui/calc-perfiles.js', './js/ui/calc-division.js', './js/ui/cuadro-pdf.js', './js/ui/reporte-pdf.js', './js/ui/calc-cuadro.js', './js/ui/plano-hoja.js', './js/ui/calc-plano.js',
  './js/ui/calc-rumbo.js', './js/ui/calc-gms.js', './js/ui/calc-utm.js', './js/ui/calc-proyeccion.js', './js/ui/calc-transformacion.js', './js/ui/tutorial.js', './js/ui/movil.js', './js/ui/velo.js', './js/ui/movimiento.js',
  './js/ui/descargar.js', './js/ui/novedades.js',
  './fonts/barlow-condensed-600.woff2', './fonts/barlow-condensed-700.woff2', './fonts/ibm-plex-sans-variable.woff2',
  './fonts/ibm-plex-mono-400.woff2', './fonts/ibm-plex-mono-500.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  // solo las copias viejas de TopoPuntos: en zavalatopografia.github.io viven otras apps (TopoTerreno) con las suyas
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^(topopuntos|bajada)-/.test(k) && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Primero la red (así siempre se ve la versión más nueva) y, si no hay señal o tarda más de 4 s,
// la copia guardada. Antes era al revés y los cambios solo se veían a la segunda recarga.
// Con poca señal (campo): si la página ya salió de la copia guardada, sus archivos también salen de ahí sin esperar
// otros 4 s cada uno (y todos son de la misma versión).
let sinRedHasta = 0;
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // la app no usa nada de fuera
  const navegar = e.request.mode === 'navigate';
  const guardada = () => caches.match(e.request, { ignoreSearch: true })
    .then(hit => hit || (navegar ? caches.match('./index.html') : undefined));
  if (!navegar && Date.now() < sinRedHasta) {
    e.respondWith(guardada().then(hit => hit || fetch(e.request)));
    return;
  }
  // cache:'no-cache' = preguntar siempre al servidor si hay versión nueva (si no la hay, responde rápido
  // con "sin cambios"); sin esto el navegador podía entregar su propia copia vieja.
  const red = fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
    if (res && res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
    return res;
  });
  const limite = new Promise((ok, falla) => setTimeout(() => falla(new Error('lento')), 4000));
  e.respondWith(Promise.race([red, limite]).then(res => { if (navegar) sinRedHasta = 0; return res; }).catch(() => {
    if (navegar) sinRedHasta = Date.now() + 60000;
    return guardada().then(hit => hit || red);
  }));
});
