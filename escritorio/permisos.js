// Qué puede pedir la página de la app en el programa de escritorio (seguridad/vulnerabilidades.md, V16).
// Electron deja que una página abierta desde file:// lea CUALQUIER archivo de la computadora. La app solo necesita los
// suyos (la carpeta www/) y no usa internet en el escritorio (los enlaces de fuera se abren en el navegador y la
// búsqueda de versión nueva la hace main.js, no la página). Así, aunque un día alguien lograra meter código en la página,
// no podría leer documentos de la persona ni mandar nada a otro lado.
// Sin Electron: se prueba en Node (pruebas/instaladores.test.js).
'use strict';
const path = require('node:path');
const { fileURLToPath } = require('node:url');

/** ¿La ruta queda dentro de la carpeta `base` (o es ella misma)? Sin importar mayúsculas en Windows. */
function dentro(ruta, base, sistema) {
  const p = sistema === 'win32' ? path.win32 : path.posix;
  const rel = p.relative(p.resolve(base), p.resolve(ruta));
  return rel === '' || (!rel.startsWith('..') && !p.isAbsolute(rel));
}

/**
 * ¿Se deja pasar esta petición de la página?
 *   file:  solo dentro de `www` (la app misma);
 *   http, https, ws, wss, ftp: no (la página no usa internet en el escritorio);
 *   lo demás (data:, blob:, devtools:): sí, es de la misma página.
 */
function peticionPermitida(url, www, sistema) {
  const u = String(url || '');
  if (!u) return false;
  sistema = sistema || process.platform;
  if (/^file:/i.test(u)) {
    let ruta;
    try { ruta = fileURLToPath(u, { windows: sistema === 'win32' }); } catch (e) { return false; }
    return dentro(ruta, www, sistema);
  }
  return !/^(https?|wss?|ftp):/i.test(u);
}

module.exports = { peticionPermitida, dentro };
