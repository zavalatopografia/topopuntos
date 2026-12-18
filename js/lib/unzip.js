/*
 * Abrir archivos .zip (por dentro, un .xlsx de Excel y un .kmz de Google Earth son .zip), sin librerías.
 * Lee el directorio central del final del archivo (como lo hacen 7-Zip y Windows), así que funciona aunque los tamaños
 * no vengan en el encabezado de cada archivo. Sin comprimir (método 0) o con Deflate (método 8, el de siempre), que
 * descomprime el propio navegador (DecompressionStream). Formato: APPNOTE.TXT de PKWARE.
 *
 * Cuidado con los "zip bomba": nunca se descomprime más de LIMITE bytes por archivo.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else raiz.UNZIP = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LIMITE = 256 * 1024 * 1024;

  /** ¿Empieza como un .zip ("PK" 3 4)? */
  function esZip(b) { return !!b && b.length > 22 && b[0] === 0x50 && b[1] === 0x4B && b[2] === 3 && b[3] === 4; }

  function lista(b) {
    var dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    var fin = -1;
    for (var i = b.length - 22, min = Math.max(0, b.length - 22 - 65535); i >= min; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    }
    if (fin < 0) throw new Error('El archivo .zip está dañado o incompleto.');
    var n = dv.getUint16(fin + 10, true), p = dv.getUint32(fin + 16, true), r = [];
    var utf8 = new TextDecoder('utf-8'), viejo = new TextDecoder('windows-1252');
    for (var k = 0; k < n; k++) {
      if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error('El archivo .zip está dañado.');
      var banderas = dv.getUint16(p + 8, true), ln = dv.getUint16(p + 28, true);
      var bytesNombre = b.subarray(p + 46, p + 46 + ln);
      r.push({
        nombre: ((banderas & 0x800) ? utf8 : viejo).decode(bytesNombre),
        metodo: dv.getUint16(p + 10, true), cifrado: (banderas & 1) === 1,
        comprimido: dv.getUint32(p + 20, true), tamano: dv.getUint32(p + 24, true), local: dv.getUint32(p + 42, true)
      });
      p += 46 + ln + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    return r;
  }

  async function descomprimir(crudo, limite) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador es muy viejo para abrir archivos comprimidos. Guárdalo como CSV.');
    var lector = new Blob([crudo]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    var partes = [], total = 0;
    for (;;) {
      var paso = await lector.read();
      if (paso.done) break;
      total += paso.value.length;
      if (total > limite) { try { lector.cancel(); } catch (e) { /* nada */ } throw new Error('Un archivo dentro del .zip es demasiado grande.'); }
      partes.push(paso.value);
    }
    var sal = new Uint8Array(total), o = 0;
    partes.forEach(function (x) { sal.set(x, o); o += x.length; });
    return sal;
  }

  /**
   * Abre un .zip ya leído en memoria.
   * @param {Uint8Array} b  @param {{limite?: number}} [opciones] bytes máximos por archivo (LIMITE)
   * @returns {{nombres: string[], leer: function(string): Promise<Uint8Array|null>, texto: function(string): Promise<string|null>}}
   */
  function abrir(b, opciones) {
    var limite = opciones && opciones.limite || LIMITE;
    var entradas = lista(b), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    function buscar(nombre) {
      var bajo = String(nombre).toLowerCase();
      for (var i = 0; i < entradas.length; i++) if (entradas[i].nombre === nombre) return entradas[i];
      for (var j = 0; j < entradas.length; j++) if (entradas[j].nombre.toLowerCase() === bajo) return entradas[j];
      return null;
    }
    async function leer(nombre) {
      var e = buscar(nombre);
      if (!e) return null;
      if (e.cifrado) throw new Error('El archivo tiene contraseña: ábrelo y guárdalo sin contraseña.');
      var l = e.local;
      if (l + 30 > b.length || dv.getUint32(l, true) !== 0x04034b50) throw new Error('El archivo .zip está dañado.');
      var ini = l + 30 + dv.getUint16(l + 26, true) + dv.getUint16(l + 28, true);
      var crudo = b.subarray(ini, ini + e.comprimido);
      if (e.metodo === 0) return crudo;
      if (e.metodo === 8) return descomprimir(crudo, limite);
      throw new Error('El archivo usa una compresión que la app no conoce.');
    }
    async function texto(nombre) {
      var d = await leer(nombre);
      return d ? new TextDecoder('utf-8').decode(d) : null;
    }
    return { nombres: entradas.filter(function (e) { return !/\/$/.test(e.nombre); }).map(function (e) { return e.nombre; }), leer: leer, texto: texto };
  }

  return { esZip: esZip, abrir: abrir, LIMITE: LIMITE };
});
