// TopoPuntos como programa de escritorio (Windows, Mac y Linux) con Electron.
// Es la MISMA app web (bajada-de-puntos-web/), que el empaque copia a www/; aquí solo va lo de la ventana:
//   - abrir la app desde los archivos del programa (sin internet ni servidor),
//   - guardar lo que se exporta donde la persona elija (ventana de "Guardar como"),
//   - abrir en el navegador los enlaces de fuera,
//   - avisar si hay una versión nueva (solo si hay internet; si no, no pasa nada).
// Se arma con "npm run instaladores" (scripts/instaladores.js); GitHub Actions compila los instaladores.
'use strict';
const { app, BrowserWindow, Menu, shell, net, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { peticionPermitida } = require('./permisos.js');

const WWW = path.join(__dirname, 'www');
const REPO = 'zavalatopografia/topopuntos';
const PAGINA = 'https://zavalatopografia.github.io/topopuntos/';
const DESCARGAS = 'https://github.com/' + REPO + '/releases/latest';

// Pruebas automáticas (escritorio/prueba-completa.js): datos aparte, guardar sin preguntar y control remoto local.
// Solo si lo abre la prueba (con --prueba-automatica) Y trae la variable: una variable de entorno puesta por otro
// programa ya no basta para dejar el programa abierto a control remoto (seguridad/vulnerabilidades.md, V8).
const PRUEBA = process.argv.includes('--prueba-automatica') ? process.env.BAJADA_PRUEBA_SALIDAS || '' : '';
if (PRUEBA) {
  app.setPath('userData', process.env.BAJADA_PRUEBA_DATOS || path.join(PRUEBA, '_datos'));
  app.commandLine.appendSwitch('remote-debugging-port', process.env.BAJADA_PRUEBA_PUERTO || '9229');
  app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1');
}

// La versión del programa (package.json) es la de la app: 1.0.0 (scripts/escritorio.js la copia de sw.js).
// Para comparar versiones se usa el mismo código que Android (js/datos/novedades.js): 1.2.3 → 10203.
let N = null;
try { N = require(path.join(WWW, 'js', 'datos', 'novedades.js')); } catch (e) { /* sin www/ (no se preparó): no se compara */ }
/** Código de una versión o de una etiqueta de GitHub ("v1.2.3" → 10203; las viejas "v56" → 56); 0 si no se entiende. */
function codigoVersion(v) { return N ? N.codigo(String(v || '').trim()) : 0; }

let ventana = null;

// una sola ventana: si la abren otra vez, se muestra la que ya está
if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => { if (ventana) { if (ventana.isMinimized()) ventana.restore(); ventana.focus(); } });

// la última carpeta donde se guardó algo, para proponerla la próxima vez
const CONFIG = () => path.join(app.getPath('userData'), 'escritorio.json');
function leerConfig() { try { return JSON.parse(fs.readFileSync(CONFIG(), 'utf8')); } catch (e) { return {}; } }
function guardarConfig(c) { try { fs.writeFileSync(CONFIG(), JSON.stringify(c)); } catch (e) { /* no es grave */ } }

/** Difumina la app mientras hay un menú o una ventana del sistema abierta encima (js/ui/velo.js de la web). */
function velo(puesto) {
  if (ventana && !ventana.isDestroyed()) ventana.webContents.executeJavaScript(
    'window.Velo&&window.Velo.' + (puesto ? 'poner' : 'quitar') + '()').catch(() => {});
}
/** Un aviso del sistema con la app difuminada detrás. */
async function mensaje(opciones) {
  velo(true);
  try { return await dialog.showMessageBox(ventana, opciones); } finally { velo(false); }
}

function aviso(texto) {
  if (ventana && !ventana.isDestroyed()) ventana.webContents.executeJavaScript(
    'window.Bajada&&window.Bajada.aviso(' + JSON.stringify(texto) + ')').catch(() => {});
}

function crearVentana() {
  ventana = new BrowserWindow({
    width: 1280, height: 860, minWidth: 360, minHeight: 480, show: false,
    backgroundColor: '#F3EEE5', title: 'TopoPuntos',
    icon: path.join(WWW, 'icon-512.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
      additionalArguments: ['--bajada-version=' + app.getVersion()] },
  });
  ventana.once('ready-to-show', () => ventana.show());
  // la página lleva un título largo para los buscadores; la ventana se queda con "TopoPuntos"
  ventana.on('page-title-updated', (e) => e.preventDefault());

  // La página solo lee sus propios archivos (www/) y no sale a internet (permisos.js; seguridad V16). Solo se revisa lo
  // que pide la ventana: la búsqueda de versión nueva (net.fetch, desde aquí) no tiene ventana y sigue igual.
  const idVentana = ventana.webContents.id;
  ventana.webContents.session.webRequest.onBeforeRequest((d, responder) => {
    const deLaVentana = d.webContentsId === idVentana || (d.webContents && d.webContents.id === idVentana);
    responder({ cancel: deLaVentana && !peticionPermitida(d.url, WWW) });
  });

  // enlaces de fuera: en el navegador de la computadora; la ventana nunca sale de la app
  ventana.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  ventana.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
  });

  // Guardar: la ventana de "Guardar como" propone la última carpeta usada
  ventana.webContents.session.on('will-download', (e, item) => {
    const nombre = item.getFilename();
    if (PRUEBA) item.setSavePath(path.join(PRUEBA, nombre));
    else {
      const c = leerConfig();
      const carpeta = c.carpeta && fs.existsSync(c.carpeta) ? c.carpeta : app.getPath('documents');
      item.setSaveDialogOptions({ title: 'Guardar archivo', defaultPath: path.join(carpeta, nombre), buttonLabel: 'Guardar' });
      velo(true);   // la ventana de "Guardar como": se quita al elegir carpeta o al cancelar
      item.once('updated', () => velo(false));
    }
    item.once('done', (ev, estado) => {
      velo(false);
      if (estado === 'completed') {
        const ruta = item.getSavePath();
        if (!PRUEBA) guardarConfig(Object.assign(leerConfig(), { carpeta: path.dirname(ruta) }));
        aviso('Guardado: ' + ruta);
      } else if (estado === 'interrupted') aviso('No se pudo guardar ' + nombre + '. Revisa que la carpeta exista y tengas permiso.');
      // 'cancelled': cerraron la ventana de guardar; no se avisa nada
    });
  });

  ventana.webContents.on('did-finish-load', () => { if (!PRUEBA) setTimeout(buscarVersion, 4000); });
  ventana.loadFile(path.join(WWW, 'index.html'));
}

/** Si hay internet, pregunta a GitHub cuál es la versión más nueva; si es más nueva que esta, la app lo avisa. */
async function buscarVersion(manual) {
  if (!net.isOnline()) { if (manual) mensaje({ type: 'info', message: 'Necesitas internet para buscar una versión nueva.' }); return; }
  try {
    const r = await net.fetch('https://api.github.com/repos/' + REPO + '/releases/latest',
      { headers: { 'User-Agent': 'TopoPuntos', Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const datos = await r.json();
    const etiqueta = String(datos.tag_name || '').trim(), esta = app.getVersion();
    if (codigoVersion(etiqueta) > codigoVersion(esta)) {
      ventana.webContents.executeJavaScript('window.onVersionNueva&&window.onVersionNueva(' +
        JSON.stringify({ version: etiqueta.replace(/^v/, ''), actual: esta, url: DESCARGAS }) + ')').catch(() => {});
    } else if (manual) mensaje({ type: 'info', message: 'Ya tienes la versión más nueva (' + esta + ').' });
  } catch (e) {
    if (manual) mensaje({ type: 'warning', message: 'No se pudo revisar si hay versión nueva. Intenta más tarde.' });
  }
}

function menu() {
  const mac = process.platform === 'darwin';
  const plantilla = [
    ...(mac ? [{ label: 'TopoPuntos', submenu: [
      { role: 'about', label: 'Acerca de TopoPuntos' }, { type: 'separator' },
      { role: 'hide', label: 'Ocultar TopoPuntos' }, { role: 'hideOthers', label: 'Ocultar otros' }, { role: 'unhide', label: 'Mostrar todo' },
      { type: 'separator' }, { role: 'quit', label: 'Salir de TopoPuntos' }] }] : []),
    { label: 'Archivo', submenu: [mac ? { role: 'close', label: 'Cerrar ventana' } : { role: 'quit', label: 'Salir' }] },
    { label: 'Edición', submenu: [
      { role: 'undo', label: 'Deshacer' }, { role: 'redo', label: 'Rehacer' }, { type: 'separator' },
      { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' },
      { role: 'selectAll', label: 'Seleccionar todo' }] },
    { label: 'Ver', submenu: [
      { role: 'zoomIn', label: 'Acercar' }, { role: 'zoomOut', label: 'Alejar' }, { role: 'resetZoom', label: 'Tamaño normal' },
      { type: 'separator' }, { role: 'togglefullscreen', label: 'Pantalla completa' },
      { type: 'separator' }, { role: 'reload', label: 'Volver a cargar' }] },
    { label: 'Ayuda', submenu: [
      { label: 'Novedades', click: () => { if (ventana) ventana.webContents.executeJavaScript('window.Novedades&&window.Novedades.abrir()').catch(() => {}); } },
      { label: 'Buscar versión nueva', click: () => buscarVersion(true) },
      { label: 'Página de la app', click: () => shell.openExternal(PAGINA) },
      ...(mac ? [] : [{ type: 'separator' }, { label: 'Acerca de TopoPuntos', click: () => mensaje({
        type: 'info', title: 'TopoPuntos', message: 'TopoPuntos ' + app.getVersion(),
        detail: 'App de topografía gratuita. Funciona sin internet.\nHecha por Zavala Topografía.\n' + PAGINA }) }]),
    ] },
  ];
  const barra = Menu.buildFromTemplate(plantilla);
  // al abrir un menú (Archivo, Edición…) la app se difumina detrás, como con sus propias ventanas
  barra.items.forEach((m) => { if (m.submenu) { m.submenu.on('menu-will-show', () => velo(true)); m.submenu.on('menu-will-close', () => velo(false)); } });
  Menu.setApplicationMenu(barra);
}

app.whenReady().then(() => {
  app.setAboutPanelOptions({ applicationName: 'TopoPuntos', applicationVersion: app.getVersion(), website: PAGINA, copyright: 'Hecha por Zavala Topografía' });
  menu();
  crearVentana();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) crearVentana(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin' || PRUEBA) app.quit(); });

module.exports = { codigoVersion };
