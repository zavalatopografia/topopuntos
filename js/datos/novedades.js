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
 * Si el instalador de Mac de esa versión no se pudo armar, la entrada lleva mac: '1.4.0' (la última versión que sí tiene):
 * la página y el README enlazan esa y avisan que es anterior.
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
      version: '1.5.0', fecha: '2026-12-21', mac: '1.4.0', titulo: 'Memoria de cálculo en PDF y puntos del croquis',
      cambios: [
        'Cálculos: el botón "PDF" de cada resultado arma la memoria de cálculo (datos, resultado, tablas y croquis) para entregar o archivar.',
        'Cálculos: el botón "Del croquis", junto a cada punto, deja elegirlo tocándolo en el croquis o en la libreta.',
        'Los puntos que agregan Curvas, División, Poligonal y Sobre línea entran juntos: un solo "Deshacer" los quita todos.',
        'En la PC, al bajar con la rueda o el touchpad, la página ya no regresa sola a Cálculos: se puede pasar a Exportar.',
        '"Otras proyecciones" ocupa un solo renglón en la lista de Cálculos.',
        'Transiciones suaves al abrir un cálculo, al cambiar de parte en el teléfono y al aparecer un resultado. Si el sistema pide menos movimiento, solo se desvanecen.',
        'Libretas grandes: el Shapefile de más de 125 000 puntos y el DXF con líneas por código de más de 10 000 ya no fallan.',
        'Abrir un DXF es mucho más rápido (150 000 puntos en 2 s) y cada punto queda con su número aunque estén más juntos que la letra.',
        'Estación libre, Transformación y Nivelación abren al instante con libretas enormes.',
        'Un GPX, KML o GeoJSON con miles de puntos sin nombre se abre al momento, sin quitarle su número a los que sí lo traen.',
        'Arreglos de seguridad: textos con HTML en el KML, archivos hechos para trabar la app y puntos con nombres como "constructor".'
      ]
    },
    {
      version: '1.4.0', fecha: '2026-12-18', titulo: 'Abre Excel y Google Earth, y se reconecta sola',
      cambios: [
        'Abrir archivo lee también Excel (.xlsx), Google Earth (KML y KMZ), GPX, GeoJSON y .zip. Lo que viene en latitud y longitud pasa a UTM; la zona se cambia junto al nombre del archivo.',
        'Si se corta el Bluetooth con la estación o el GNSS, se reconecta sola.',
        'NTRIP: las correcciones vuelven solas si se cae el internet o el caster. Se agregó la conexión segura (TLS).',
        'DXF: se toma la elevación escrita como texto junto al punto, y un punto sin elevación ya no sale con 0.',
        'Lo que exporta la app se vuelve a abrir igual en todos los formatos.',
        'Textos más cortos en toda la app y en el tutorial.',
        'Libretas grandes más rápidas y arreglos de seguridad.'
      ]
    },
    {
      version: '1.3.0', fecha: '2026-12-17', titulo: 'Subir puntos a la estación, mapas y otras proyecciones',
      cambios: [
        'Exportar → Leica GSI-16 y Sokkia SDR33: pasa los puntos a la estación para replantearlos, sin Leica Infinity ni Sokkia Link. Nombres y códigos se ajustan a lo que acepta el equipo.',
        'Exportar → CSV para la estación: para cargar los puntos en Topcon, Nikon, South y otras (Punto, Norte, Este, Elevación, Código).',
        'Exportar → GPX: los puntos como waypoints para llegar a mojoneras y vértices con un GPS de mano o el teléfono.',
        'Exportar → Shapefile: para QGIS, ArcGIS y catastro, con capas de puntos, líneas y polígonos (con superficie y perímetro). Si eliges el marco de referencia, va también el .prj y el programa ya sabe dónde está.',
        'Exportar → GeoJSON: para QGIS y mapas web, en latitud y longitud.',
        'Cálculos → Otras proyecciones: Transversa de Mercator y Lambert con los parámetros del plano, o una de la lista (INEGI, Lambert-93, Origen Nacional de Colombia, fajas de Argentina, CRTM05 y más). Pasa un punto o toda la libreta entre UTM y esa proyección.',
        'Convertir archivos también da estos formatos.'
      ]
    },
    {
      version: '1.2.1', fecha: '2026-12-08', titulo: 'Arreglo de las curvas de nivel',
      cambios: [
        'Las curvas de nivel del encabezado ya se ven en el programa de escritorio, en Android y al abrir la app desde un archivo. Antes solo se veían en la página.'
      ]
    },
    {
      version: '1.2.0', fecha: '2026-12-08', titulo: 'Más fácil de encontrar y de compartir',
      cambios: [
        'Al compartir el enlace de la app por WhatsApp o Facebook sale una vista previa con el nombre, para qué sirve y un croquis.',
        'La página se describe mejor para que Google la encuentre cuando alguien busca cómo pasar los puntos de la estación a Excel o AutoCAD.',
        'Aviso de privacidad (abajo, en el pie): la app no pide cuenta ni recopila datos; tus puntos se quedan en tu equipo.',
        '"Puntos" del nombre ahora va en naranja.'
      ]
    },
    {
      version: '1.1.0', fecha: '2026-12-08', titulo: 'Nueva imagen',
      cambios: [
        'La app ahora es color crema, más cálida y fácil de leer a la luz del día. El croquis sigue negro como en AutoCAD.',
        'Curvas de nivel tenues detrás del título, como en un plano.',
        'Al abrir una ventana (Trabajos, Convertir archivos, Novedades) o al elegir un archivo, lo de atrás se difumina.',
        'En el tutorial, lo que no es parte del paso se difumina y lo resaltado queda nítido.'
      ]
    },
    {
      version: '1.0.4', fecha: '2026-12-07', titulo: 'Arreglos de seguridad',
      cambios: [
        'Programa de escritorio: más seguro. La app solo abre los archivos que tú eliges y no se conecta a internet por su cuenta.',
        'Android: el Bluetooth y las correcciones NTRIP tienen tope de memoria. Un equipo o un caster que manda datos sin saltos de línea ya no cierra la app.',
        'La mudanza de trabajos desde la dirección vieja ya no se puede cancelar con un enlace preparado.'
      ]
    },
    {
      version: '1.0.3', fecha: '2026-12-07', titulo: 'Otro arreglo de seguridad',
      cambios: [
        'Se cerró otra forma de meter trabajos falsos en la app con un enlace preparado.'
      ]
    },
    {
      version: '1.0.2', fecha: '2026-12-07', titulo: 'Arreglo de seguridad',
      cambios: [
        'Se cerró una falla que dejaba meter trabajos falsos en la app con un enlace preparado.',
        'La lista de "Trabajos" ya no muestra nada que no sea de la app.'
      ]
    },
    {
      version: '1.0.1', fecha: '2026-12-07', titulo: 'Nueva dirección',
      cambios: [
        'La app ahora está en zavalatopografia.github.io/topopuntos, de la organización de Zavala Topografía en GitHub. La dirección vieja (bajada-de-puntos) manda sola a la nueva.',
        'Los trabajos guardados pasan solos a la dirección nueva la primera vez que se abre la vieja. La app instalada desde la dirección vieja se instala otra vez desde la nueva.'
      ]
    },
    {
      version: '1.0.0', fecha: '2026-12-07', titulo: 'Lanzamiento de TopoPuntos',
      cambios: [
        'La app ahora se llama TopoPuntos (antes "Bajada de Puntos"). Los trabajos y respaldos siguen igual.',
        'Programa para Windows, Mac y Linux, y app para Android, con botones de descarga en la página. Funcionan sin internet.',
        'Nuevo: Convertir archivos. Pasa uno o varios archivos a otro formato sin abrirlos, con todos sus decimales.',
        'Nuevo: libro de Excel .xlsx, que se abre bien aunque Windows use coma para los decimales.',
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
