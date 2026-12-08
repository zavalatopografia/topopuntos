/*
 * Datos · Novedades de cada versión de TopoPuntos, la más nueva primero.
 *
 * Número de versión como lo usan casi todos los programas (mayor.menor.parche, "versionado semántico"):
 *   - parche (1.0.0 → 1.0.1): solo se arreglan errores, nada nuevo que aprender;
 *   - menor  (1.0.1 → 1.1.0): una función nueva y lo de antes sigue igual;
 *   - mayor  (1.4.2 → 2.0.0): algo de antes deja de servir (por ejemplo, un respaldo viejo que ya no abre). Se evita.
 * Al subir uno, los de la derecha regresan a 0. Sin ceros a la izquierda: 1.0.0, 1.0.1, 1.12.3.
 *
 * Al publicar una versión: se agrega su entrada ARRIBA, con fecha y cambios en palabras sencillas (lo que nota quien usa
 * la app), y sw.js lleva el mismo número en VERSION. De aquí salen el aviso "Novedades" de la app, la versión del APK y
 * del programa de escritorio y las notas de cada versión en GitHub (etiqueta v1.0.0).
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.DATOS = raiz.DATOS || {}; raiz.DATOS.novedades = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LISTA = [
    {
      version: '1.0.3', fecha: '2026-12-07', titulo: 'Otro arreglo de seguridad',
      cambios: [
        'Se cerró otra forma de usar un enlace preparado para meter trabajos falsos en tu app. No hace falta que hagas nada.'
      ]
    },
    {
      version: '1.0.2', fecha: '2026-12-07', titulo: 'Arreglo de seguridad',
      cambios: [
        'Se cerró una falla con la que alguien podía meter trabajos falsos en tu app con un enlace preparado. Si te llega un enlace raro a TopoPuntos, no hace falta que hagas nada: ya no funciona.',
        'La lista de "Trabajos" ya no muestra nada que no sea de la app.'
      ]
    },
    {
      version: '1.0.1', fecha: '2026-12-07', titulo: 'Nueva dirección',
      cambios: [
        'La app ahora está en zavalatopografia.github.io/topopuntos. La dirección vieja (bajada-de-puntos) te trae aquí sola. La app ahora es de la organización de Zavala Topografía en GitHub.',
        'Tus trabajos guardados se pasan solos a la dirección nueva la primera vez que abres la vieja. Si tenías la app instalada, instálala otra vez desde la dirección nueva y quita la vieja.'
      ]
    },
    {
      version: '1.0.0', fecha: '2026-12-07', titulo: 'Lanzamiento de TopoPuntos',
      cambios: [
        'La app ahora se llama TopoPuntos (antes "Bajada de Puntos"). Tus trabajos y respaldos siguen igual.',
        'Programa para Windows, Mac y Linux, y app para Android, con botones de descarga en la página. Funcionan sin internet.',
        'Nuevo: Convertir archivos. Pasa uno o varios archivos a otro formato sin abrirlos, con todos sus decimales.',
        'Nuevo: libro de Excel .xlsx, que se abre bien aunque tu Windows use coma para los decimales.',
        'El DXF para AutoCAD ahora está en la lista de formatos, junto con los demás. Los acentos y la ñ se ven bien en AutoCAD y las coordenadas llevan todos sus decimales.',
        'Archivos muy grandes (100 000 puntos) abren en un par de segundos.',
        'Se leen archivos con renglones sueltos, separadores mezclados, texto "entre comillas" o números de Excel en notación científica.',
        'En el CSV para Excel, una descripción que empieza con = o - ya no se vuelve fórmula.',
        'Arreglos en la pantalla del teléfono y un paso nuevo en el tutorial.'
      ]
    }
  ];

  /** "1.2.3" → {mayor: 1, menor: 2, parche: 3}; null si no es una versión válida (también "1.02.0" o "1.0"). */
  function leer(v) {
    var m = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(v == null ? '' : v).trim());
    return m ? { mayor: +m[1], menor: +m[2], parche: +m[3] } : null;
  }
  /**
   * Número entero que siempre sube (Android lo pide para saber qué APK es más nuevo): 1.2.3 → 10203.
   * Menor y parche hasta 99. Las versiones de antes de TopoPuntos eran 1..56: cualquier 1.x.x es mayor.
   * Una etiqueta vieja ("v56") da 56. Si no se entiende, 0.
   */
  function codigo(v) {
    var x = leer(v);
    if (x) return x.menor > 99 || x.parche > 99 ? 0 : x.mayor * 10000 + x.menor * 100 + x.parche;
    var viejo = /^v?(\d+)$/.exec(String(v == null ? '' : v).trim());
    return viejo ? +viejo[1] : 0;
  }
  /** < 0 si a es más vieja que b, 0 si son iguales, > 0 si a es más nueva. */
  function comparar(a, b) { return codigo(a) - codigo(b); }
  /** Las versiones más nuevas que v (la más nueva primero); todas si v está vacía. */
  function desde(v) { return LISTA.filter(function (x) { return !v || comparar(x.version, v) > 0; }); }

  return { VERSION: LISTA[0].version, lista: LISTA, leer: leer, codigo: codigo, comparar: comparar, desde: desde };
});
