# TopoPuntos

**App de topografía gratuita que funciona sin internet y con estaciones totales de cualquier marca.**

**[Abrir TopoPuntos](https://zavalatopografia.github.io/topopuntos/)** · se usa en el navegador de la
computadora o del teléfono, y se puede instalar como app ("Agregar a pantalla de inicio" o "Instalar").

## Descargar

Toca solo el de tu sistema: cada enlace baja un solo archivo, el que te toca, siempre de la versión más nueva.

| Sistema | Descarga |
|---|---|
| **Windows** 10 y 11 | [TopoPuntos-Windows.exe](https://github.com/zavalatopografia/topopuntos/releases/latest/download/TopoPuntos-Windows.exe) |
| **Mac** (Intel y Apple M) | [TopoPuntos-Mac.dmg](https://github.com/zavalatopografia/topopuntos/releases/download/v1.4.0/TopoPuntos-Mac.dmg) · **versión anterior: 1.4.0** (la 1.5.0 todavía no está para Mac; [úsala en el navegador](https://zavalatopografia.github.io/topopuntos/)) |
| **Linux**: Ubuntu, Debian, Mint | [TopoPuntos-Linux.deb](https://github.com/zavalatopografia/topopuntos/releases/latest/download/TopoPuntos-Linux.deb) |
| **Linux**: cualquier otro | [TopoPuntos-Linux.AppImage](https://github.com/zavalatopografia/topopuntos/releases/latest/download/TopoPuntos-Linux.AppImage) |
| **Android** (con Bluetooth para la estación y el GNSS) | [TopoPuntos-Android.apk](https://github.com/zavalatopografia/topopuntos/releases/latest/download/TopoPuntos-Android.apk) |
| **iPhone y iPad** | No se descarga: [ábrela en Safari](https://zavalatopografia.github.io/topopuntos/) → Compartir → "Agregar a inicio" |

La primera vez que lo abras:

- **Windows**: si sale "Windows protegió tu PC", toca "Más información" y luego "Ejecutar de todas formas".
- **Mac**: si dice que no se puede abrir, ve a Ajustes del Sistema → Privacidad y seguridad y toca "Abrir igualmente".
- **Android**: el teléfono pedirá permiso para "instalar apps desconocidas"; acéptalo. Las versiones nuevas se
  instalan encima sin perder tus datos.

El botón verde **Code → Download ZIP** de GitHub baja el código de la página, no la app: para usarla, toca tu sistema
en la tabla de arriba.

---

## ¿Qué es?

TopoPuntos es una libreta de campo y de oficina para topógrafos. Lee los archivos que salen de la estación total o del
GPS, dibuja el croquis, hace los cálculos de todos los días y entrega los resultados listos para Civil 3D, AutoCAD,
Excel o Google Earth. Todo en español claro y sin crear cuentas, sin licencias y sin señal.

## ¿Para qué sirve?

Para el trabajo de todos los días, en campo o en la oficina:

- **Bajar los puntos** de la estación (por archivo o, en Android, en vivo por Bluetooth) y revisarlos al momento.
- **Ver el levantamiento** en un croquis como el de AutoCAD, con las líneas unidas por código.
- **Calcular**: poligonales, nivelaciones, replanteos, cuadros de construcción, curvas, perfiles, volúmenes,
  coordenadas UTM y más.
- **Entregar**: archivos para Civil 3D, AutoCAD, Excel, Google Earth o LandXML, y el plano en PDF y DXF.

## ¿Por qué la hicimos?

La hizo Zavala Topografía porque eso es lo que necesitábamos en nuestro propio trabajo:

- Cada marca de estación trae su propio programa, y casi siempre es de pago, en inglés y solo para Windows.
- Muchos programas piden internet o una licencia activa, y en campo casi nunca hay señal.
- Pasar los puntos de la estación a Civil 3D o a Excel se volvía una cadena de pasos a mano (cambiar el orden de las
  columnas, quitar decimales, arreglar acentos…), y ahí es donde se cuelan los errores.

## ¿Qué hueco cierra?

Una sola herramienta, gratuita y en español, que:

- **Lee lo que sale de cualquier estación** (Leica, Topcon, Sokkia, Trimble, South, Nikon, Pentax, Kolida, Hi-Target,
  FOIF, Carlson…) sin instalar el programa de cada marca.
- **Funciona sin internet**: en campo, en la camioneta o donde no hay señal.
- **Corre en lo que ya tienes**: teléfono Android, iPhone, Windows, Mac o Linux.
- **No pierde decimales**: guarda los números tal como vienen del equipo.
- **Sirve en cualquier país**: no supone zona UTM, hemisferio ni sistema de coordenadas; si algo no se sabe, lo pregunta.
- **Tus datos se quedan en tu equipo**: no se suben a ningún servidor.

---

## Funciones

### Abrir archivos de la estación
- CSV y TXT de coordenadas de cualquier marca. Reconoce solo el separador (coma, punto y coma, tabulador o espacios) y
  el orden de las columnas (PNEZD, PENZD y otros).
- Leica GSI-8 y GSI-16, Sokkia SDR, Carlson RW5 (SurvCE/SurvPC), Nikon RAW y Trimble JobXML.
- LandXML de Civil 3D, Carlson, TBC o 12d: puntos, superficies, ejes con curvas y espirales, rasantes y predios.
- Dibujos de AutoCAD en DXF: puntos, bloques con atributos, líneas y la elevación escrita como texto junto al punto.
- Excel (.xlsx), Google Earth (KML y KMZ), GPX, GeoJSON y archivos .zip. Lo que viene en latitud y longitud pasa a UTM
  (la zona se puede cambiar).
- Todo lo que exporta la app se vuelve a abrir igual.
- Archivos difíciles: renglones sueltos, separadores mezclados, texto entre comillas, números de Excel en notación
  científica, archivos de Windows viejos con acentos.
- Unidades: metros, pies internacionales y pies de EE. UU. (si el archivo no lo dice, se pregunta).
- Archivos de 100 000 puntos sin trabarse.

### En vivo (app de Android)
- Recibe cada punto de la estación total por Bluetooth en cuanto se mide. Si se corta, se reconecta sola.
- Receptor GNSS por Bluetooth: calidad de la solución (RTK fijo, flotante…), precisión, promedio de lecturas y altura
  del bastón.
- Correcciones NTRIP para el GNSS (esto sí necesita internet), con conexión segura (TLS) y reconexión sola.

### Libreta y croquis
- Tabla con todos los puntos, buscador y deshacer/rehacer.
- Croquis negro como AutoCAD: acercar, alejar y moverse con el ratón o con los dedos.
- Líneas unidas por código de descripción (y las líneas de los DXF).

### Cálculos (19)
Cada punto se elige de la libreta, tocándolo en el croquis o escribiendo sus coordenadas; lo que se calcula se agrega a
la libreta con un toque (y se quita con un solo "Deshacer"). Cada resultado sale en PDF como memoria de cálculo: los
datos, el resultado, sus tablas y el croquis en hoja carta.

**Levantamiento**
- Libreta de campo: coordenadas a partir de los ángulos y distancias del archivo (caras, curvatura y refracción).
- Estación libre: dónde quedó el aparato, con puntos conocidos.
- Poligonal: cierre y compensación de poligonales cerradas, ligadas o abiertas.
- Nivelación: registro de nivel, cierre y compensación.

**Cálculos con puntos**
- Inversa: distancia, rumbo, azimut y desnivel entre dos puntos.
- Radiación: un punto nuevo desde una estación.
- Intersecciones: un punto con dos rumbos o dos distancias.
- Línea: cadenamiento, desplazamiento y dividir líneas.

**Replanteo**
- Datos para trazar desde la estación y revisión de lo estacado, también en vivo.

**Predios y planos**
- Cuadro de construcción con rumbos, distancias y superficie, en hoja PDF.
- División de predios: separar una superficie dada.
- Plano de entrega: hoja a escala con cuadrícula, norte, escala gráfica, cuadro de construcción y membrete, en PDF y
  DXF.

**Caminos y terreno**
- Curvas horizontales (circulares y con espirales) y verticales.
- Perfil y secciones: terreno, rasante, cunetas, capas del pavimento, corte, terraplén y curva masa.
- Superficie: curvas de nivel y volúmenes de corte y relleno.

**Conversiones**
- Rumbo ↔ azimut.
- Grados, minutos y segundos ↔ decimales (también gon).
- UTM ↔ latitud y longitud, con las 60 zonas y los países de cada una.
- Otras proyecciones: Transversa de Mercator (Gauss-Krüger) y Cónica Conforme de Lambert de 1 y 2 paralelos, con los parámetros del plano o de la lista de proyecciones nacionales (EPSG); un punto o toda la libreta entre UTM y esa proyección.
- Transformación de coordenadas y factor de escala.

### Exportar
- Civil 3D: PNEZD y PENZD.
- AutoCAD: DXF con puntos, número, descripción, elevación y líneas.
- Excel: CSV con encabezados y libro .xlsx (se abre bien en cualquier país, también con coma decimal).
- Google Earth: KML.
- GPS de mano y apps de mapas: GPX (para llegar a mojoneras y vértices).
- QGIS, ArcGIS y catastro: Shapefile (puntos, líneas y polígonos con superficie y perímetro; con .prj si eliges el marco) y GeoJSON.
- LandXML 1.2: puntos, superficie, eje con rasante y predio.
- Subir puntos a la estación para replantear: Leica GSI-16, Sokkia SDR33 (también Spectra Precision y otras que leen SDR) y CSV para Topcon, Nikon, South y otras.
- Decimales a elegir o todos los que trae el archivo; metros o pies.
- Compartir por WhatsApp, correo o Drive, o copiar la lista.

### Convertir archivos
- Pasa uno o varios archivos a cualquiera de los formatos de arriba sin abrirlos en la libreta.

### Trabajos y respaldos
- Varios trabajos guardados, cada uno con su libreta y sus cálculos.
- Respaldo en un archivo para pasarlo a otro equipo.

### Para aprender
- Tutorial con un ejemplo de deslinde que recorre toda la app, paso a paso.

---

## Dónde funciona

| Dónde | Cómo |
|---|---|
| Navegador (cualquier sistema) | [Abrir TopoPuntos](https://zavalatopografia.github.io/topopuntos/) y, si quieres, "Instalar" o "Agregar a pantalla de inicio" |
| Android | Igual que arriba. La app de Android (APK) agrega Bluetooth con la estación y el GNSS |
| iPhone y iPad | Safari → Compartir → "Agregar a inicio" |
| Windows, Mac y Linux | Desde el navegador, o con el programa de escritorio |

Los archivos de cada versión están en **[Releases](https://github.com/zavalatopografia/topopuntos/releases)**
(los enlaces de [Descargar](#descargar) siempre bajan la más nueva).

## Lo nuevo

### 1.5.0 · Memoria de cálculo en PDF y puntos del croquis (2026-12-21)

- Cálculos: el botón "PDF" de cada resultado arma la memoria de cálculo (datos, resultado, tablas y croquis) para entregar o archivar.
- Cálculos: el botón "Del croquis", junto a cada punto, deja elegirlo tocándolo en el croquis o en la libreta.
- Los puntos que agregan Curvas, División, Poligonal y Sobre línea entran juntos: un solo "Deshacer" los quita todos.
- En la PC, al bajar con la rueda o el touchpad, la página ya no regresa sola a Cálculos: se puede pasar a Exportar.
- "Otras proyecciones" ocupa un solo renglón en la lista de Cálculos.
- Transiciones suaves al abrir un cálculo, al cambiar de parte en el teléfono y al aparecer un resultado. Si el sistema pide menos movimiento, solo se desvanecen.
- Libretas grandes: el Shapefile de más de 125 000 puntos y el DXF con líneas por código de más de 10 000 ya no fallan.
- Abrir un DXF es mucho más rápido (150 000 puntos en 2 s) y cada punto queda con su número aunque estén más juntos que la letra.
- Estación libre, Transformación y Nivelación abren al instante con libretas enormes.
- Un GPX, KML o GeoJSON con miles de puntos sin nombre se abre al momento, sin quitarle su número a los que sí lo traen.
- Arreglos de seguridad: textos con HTML en el KML, archivos hechos para trabar la app y puntos con nombres como "constructor".

### 1.4.0 · Abre Excel y Google Earth, y se reconecta sola (2026-12-18)

- Abrir archivo lee también Excel (.xlsx), Google Earth (KML y KMZ), GPX, GeoJSON y .zip. Lo que viene en latitud y longitud pasa a UTM; la zona se cambia junto al nombre del archivo.
- Si se corta el Bluetooth con la estación o el GNSS, se reconecta sola.
- NTRIP: las correcciones vuelven solas si se cae el internet o el caster. Se agregó la conexión segura (TLS).
- DXF: se toma la elevación escrita como texto junto al punto, y un punto sin elevación ya no sale con 0.
- Lo que exporta la app se vuelve a abrir igual en todos los formatos.
- Textos más cortos en toda la app y en el tutorial.
- Libretas grandes más rápidas y arreglos de seguridad.

### 1.3.0 · Subir puntos a la estación, mapas y otras proyecciones (2026-12-17)

- Exportar → Leica GSI-16 y Sokkia SDR33: pasa los puntos a la estación para replantearlos, sin Leica Infinity ni Sokkia Link. Nombres y códigos se ajustan a lo que acepta el equipo.
- Exportar → CSV para la estación: para cargar los puntos en Topcon, Nikon, South y otras (Punto, Norte, Este, Elevación, Código).
- Exportar → GPX: los puntos como waypoints para llegar a mojoneras y vértices con un GPS de mano o el teléfono.
- Exportar → Shapefile: para QGIS, ArcGIS y catastro, con capas de puntos, líneas y polígonos (con superficie y perímetro). Si eliges el marco de referencia, va también el .prj y el programa ya sabe dónde está.
- Exportar → GeoJSON: para QGIS y mapas web, en latitud y longitud.
- Cálculos → Otras proyecciones: Transversa de Mercator y Lambert con los parámetros del plano, o una de la lista (INEGI, Lambert-93, Origen Nacional de Colombia, fajas de Argentina, CRTM05 y más). Pasa un punto o toda la libreta entre UTM y esa proyección.
- Convertir archivos también da estos formatos.

### 1.2.1 · Arreglo de las curvas de nivel (2026-12-08)

- Las curvas de nivel del encabezado ya se ven en el programa de escritorio, en Android y al abrir la app desde un archivo. Antes solo se veían en la página.

### 1.2.0 · Más fácil de encontrar y de compartir (2026-12-08)

- Al compartir el enlace de la app por WhatsApp o Facebook sale una vista previa con el nombre, para qué sirve y un croquis.
- La página se describe mejor para que Google la encuentre cuando alguien busca cómo pasar los puntos de la estación a Excel o AutoCAD.
- Aviso de privacidad (abajo, en el pie): la app no pide cuenta ni recopila datos; tus puntos se quedan en tu equipo.
- "Puntos" del nombre ahora va en naranja.

### 1.1.0 · Nueva imagen (2026-12-08)

- La app ahora es color crema, más cálida y fácil de leer a la luz del día. El croquis sigue negro como en AutoCAD.
- Curvas de nivel tenues detrás del título, como en un plano.
- Al abrir una ventana (Trabajos, Convertir archivos, Novedades) o al elegir un archivo, lo de atrás se difumina.
- En el tutorial, lo que no es parte del paso se difumina y lo resaltado queda nítido.

### 1.0.4 · Arreglos de seguridad (2026-12-07)

- Programa de escritorio: más seguro. La app solo abre los archivos que tú eliges y no se conecta a internet por su cuenta.
- Android: el Bluetooth y las correcciones NTRIP tienen tope de memoria. Un equipo o un caster que manda datos sin saltos de línea ya no cierra la app.
- La mudanza de trabajos desde la dirección vieja ya no se puede cancelar con un enlace preparado.

### 1.0.3 · Otro arreglo de seguridad (2026-12-07)

- Se cerró otra forma de meter trabajos falsos en la app con un enlace preparado.

### 1.0.2 · Arreglo de seguridad (2026-12-07)

- Se cerró una falla que dejaba meter trabajos falsos en la app con un enlace preparado.
- La lista de "Trabajos" ya no muestra nada que no sea de la app.

### 1.0.1 · Nueva dirección (2026-12-07)

- La app ahora está en zavalatopografia.github.io/topopuntos, de la organización de Zavala Topografía en GitHub. La dirección vieja (bajada-de-puntos) manda sola a la nueva.
- Los trabajos guardados pasan solos a la dirección nueva la primera vez que se abre la vieja. La app instalada desde la dirección vieja se instala otra vez desde la nueva.

### 1.0.0 · Lanzamiento de TopoPuntos (2026-12-07)

- La app ahora se llama TopoPuntos (antes "Bajada de Puntos"). Los trabajos y respaldos siguen igual.
- Programa para Windows, Mac y Linux, y app para Android, con botones de descarga en la página. Funcionan sin internet.
- Nuevo: Convertir archivos. Pasa uno o varios archivos a otro formato sin abrirlos, con todos sus decimales.
- Nuevo: libro de Excel .xlsx, que se abre bien aunque Windows use coma para los decimales.
- El DXF para AutoCAD ahora está en la lista de formatos, junto con los demás. Los acentos y la ñ se ven bien en AutoCAD y las coordenadas llevan todos sus decimales.
- Archivos muy grandes (100 000 puntos) abren en un par de segundos.
- Se leen archivos con renglones sueltos, separadores mezclados, texto "entre comillas" o números de Excel en notación científica.
- En el CSV para Excel, una descripción que empieza con = o - ya no se vuelve fórmula.
- Arreglos en la pantalla del teléfono y un paso nuevo en el tutorial.

---

TopoPuntos · hecha por [Zavala Topografía](https://zavalatopografia.com.mx). Gratuita y sin internet.
No pide cuenta ni recopila datos: [aviso de privacidad](https://zavalatopografia.github.io/topopuntos/privacidad.html).
