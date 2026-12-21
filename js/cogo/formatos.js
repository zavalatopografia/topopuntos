/*
 * COGO · Formatos de intercambio
 *   kml: puntos (y líneas por código) para Google Earth y cualquier mapa. KML va en latitud y longitud
 *        WGS84, así que los puntos se pasan de UTM con la zona que diga el usuario (no se adivina).
 *   gpx: GPX 1.1 (puntos como waypoints y líneas por código como tracks) para GPS de mano y apps de mapas; como el KML,
 *        va en latitud y longitud con la zona UTM que diga el usuario y la elevación en metros.
 *   geojson: GeoJSON (RFC 7946) para QGIS y mapas web: también en latitud y longitud (WGS84) con la zona que diga el
 *        usuario; puntos con sus datos, líneas por código abiertas como LineString y cerradas como Polygon.
 *   landxml: LandXML 1.2, el formato abierto que leen Civil 3D, Carlson, 12d, Trimble Business Center y otros:
 *        puntos (CgPoints), superficies (TIN), ejes con curvas y espirales y su rasante, y predios.
 *        Las coordenadas van "Norte Este Elevación", como pide LandXML. Lo lee js/lectores/landxml.js.
 *
 *   gsi, sdr33: para SUBIR puntos a la estación y replantearlos (como Leica Infinity, Topcon Link o Sokkia Link):
 *        Leica GSI-16 (WI 11 punto, 81 Este, 82 Norte, 83 Elevación, 71 código; unidad en la posición 6: 0 = m con
 *        último dígito de 1 mm, 6 = 1/10 mm, 1 = pies con 1/1000, 7 = 1/10 000) y Sokkia SDR33 (registro 00 con las
 *        unidades, 10 del trabajo y 08 con punto, Norte, Este, Elevación y código en campos de 16 columnas).
 *        Los lee la app misma (index.html: parseGSI y parseSDR).
 *   csvEstacion: "Punto,Norte,Este,Elevación,Código" sin encabezado, el que cargan Topcon (Name,N,E,Z,Code), Nikon
 *        (formato PT,N,E,Z,CD que se elige en la estación), South y otras; nombres y códigos sin acentos ni comas.
 *
 * El texto de cada número lo da quien llama (formato(valor, punto, clave)), para respetar los decimales
 * que se eligieron al exportar sin perder ninguno. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica(typeof module === 'object' && module.exports ? require('./utm.js') : raiz.COGO.utm);
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.formatos = modulo; }
})(typeof self !== 'undefined' ? self : this, function (utm) {
  'use strict';

  function xml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; })
      // caracteres de control que XML no admite
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  }
  function tresDecimales(v) { return Number.isFinite(v) ? v.toFixed(3) : ''; }
  function grados(v) { return v.toFixed(9); } // 9 decimales de grado ≈ 0.1 mm

  /** ¿Parecen coordenadas UTM? (Este entre 100 y 900 km, Norte entre 0 y 10 000 km) */
  function pareceUtm(p) { return p.e > 100000 && p.e < 900000 && p.n >= 0 && p.n <= 10000000; }

  /**
   * @param {{p, n, e, z?, d?}[]} puntos
   * @param {{zona: number, hemisferio: 'N'|'S', nombre?: string, lineas?: {codigo, indices: number[], cerrada}[],
   *          formato?: function(valor, punto, clave): string}} op
   * @returns {string} el archivo KML
   */
  function kml(puntos, op) {
    op = op || {};
    if (!puntos || !puntos.length) throw new Error('No hay puntos para exportar.');
    if (!(op.zona >= 1 && op.zona <= 60) || (op.hemisferio !== 'N' && op.hemisferio !== 'S')) {
      throw new Error('Para Google Earth hace falta la zona UTM de los puntos, con su hemisferio (por ejemplo 15N o 19S).');
    }
    var malos = puntos.filter(function (p) { return !(Number.isFinite(p.n) && Number.isFinite(p.e) && pareceUtm(p)); });
    if (malos.length) {
      throw new Error((malos.length === puntos.length ? 'Los puntos no parecen' : malos.length + ' puntos no parecen') +
        ' coordenadas UTM (por ejemplo ' + malos[0].p + '). Para verlos en Google Earth primero pásalos a UTM en Cálculos → Transformación.');
    }
    var fmt = op.formato || function (v) { return tresDecimales(v); };
    var geo = puntos.map(function (p) { return utm.utmAGeograficas(p.e, p.n, op.zona, op.hemisferio); });
    var coord = function (i) { return grados(geo[i].lon) + ',' + grados(geo[i].lat) + (Number.isFinite(puntos[i].z) ? ',' + fmt(puntos[i].z, puntos[i], 'z') : ''); };
    var marcas = puntos.map(function (p, i) {
      var desc = (p.d ? p.d + ' · ' : '') + 'N ' + fmt(p.n, p, 'n') + ' · E ' + fmt(p.e, p, 'e') + (Number.isFinite(p.z) ? ' · Elev. ' + fmt(p.z, p, 'z') : '') +
        ' · zona ' + op.zona + op.hemisferio;
      // Google Earth muestra la descripción como HTML: se escapa dos veces para que un texto como <img onerror=…> salga
      // como texto y no se ejecute en el globo (el nombre lo muestra como texto)
      return '      <Placemark><name>' + xml(p.p) + '</name><description>' + xml(xml(desc)) + '</description>' +
        '<styleUrl>#punto</styleUrl><Point><coordinates>' + coord(i) + '</coordinates></Point></Placemark>';
    });
    var lineas = (op.lineas || []).filter(function (l) { return l.indices && l.indices.length >= 2; }).map(function (l) {
      var idx = l.cerrada ? l.indices.concat([l.indices[0]]) : l.indices;
      return '      <Placemark><name>' + xml(l.codigo) + '</name><styleUrl>#linea</styleUrl><LineString><tessellate>1</tessellate><coordinates>' +
        idx.map(coord).join(' ') + '</coordinates></LineString></Placemark>';
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<kml xmlns="http://www.opengis.net/kml/2.2">\n' +
      '  <Document>\n' +
      '    <name>' + xml(op.nombre || 'Puntos') + '</name>\n' +
      '    <description>' + xml('Exportado con TopoPuntos desde UTM zona ' + op.zona + op.hemisferio + '.') + '</description>\n' +
      '    <Style id="punto"><IconStyle><color>ff00b4ff</color><scale>0.8</scale></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle></Style>\n' +
      '    <Style id="linea"><LineStyle><color>ff00b4ff</color><width>2</width></LineStyle></Style>\n' +
      '    <Folder>\n      <name>Puntos</name>\n' + marcas.join('\n') + '\n    </Folder>\n' +
      (lineas.length ? '    <Folder>\n      <name>Líneas por código</name>\n' + lineas.join('\n') + '\n    </Folder>\n' : '') +
      '  </Document>\n</kml>\n';
  }

  /** Los puntos en latitud y longitud, con los mismos avisos que el KML (zona con hemisferio, que parezcan UTM). */
  function geograficas(puntos, op, para) {
    if (!puntos || !puntos.length) throw new Error('No hay puntos para exportar.');
    if (!(op.zona >= 1 && op.zona <= 60) || (op.hemisferio !== 'N' && op.hemisferio !== 'S')) {
      throw new Error('Para ' + para + ' hace falta la zona UTM de los puntos, con su hemisferio (por ejemplo 15N o 19S).');
    }
    var malos = puntos.filter(function (p) { return !(Number.isFinite(p.n) && Number.isFinite(p.e) && pareceUtm(p)); });
    if (malos.length) {
      throw new Error((malos.length === puntos.length ? 'Los puntos no parecen' : malos.length + ' puntos no parecen') +
        ' coordenadas UTM (por ejemplo ' + malos[0].p + '). Primero pásalos a UTM en Cálculos → Transformación.');
    }
    return puntos.map(function (p) { return utm.utmAGeograficas(p.e, p.n, op.zona, op.hemisferio); });
  }

  /**
   * GPX 1.1: cada punto como waypoint (nombre, descripción y elevación en metros) y las líneas por código como tracks.
   * @param {{p, n, e, z?, d?}[]} puntos
   * @param {{zona, hemisferio, nombre?, lineas?, formato?}} op  formato(valor, punto, 'z') da la elevación en metros
   * @returns {string}
   */
  function gpx(puntos, op) {
    op = op || {};
    var geo = geograficas(puntos, op, 'GPX');
    var fmt = op.formato || function (v) { return tresDecimales(v); };
    var ele = function (i) { return Number.isFinite(puntos[i].z) ? '<ele>' + fmt(puntos[i].z, puntos[i], 'z') + '</ele>' : ''; };
    var lugar = function (i) { return 'lat="' + grados(geo[i].lat) + '" lon="' + grados(geo[i].lon) + '"'; };
    var wpt = puntos.map(function (p, i) {
      return '  <wpt ' + lugar(i) + '>' + ele(i) + '<name>' + xml(p.p) + '</name>' + (p.d ? '<desc>' + xml(p.d) + '</desc>' : '') + '<sym>Flag</sym></wpt>';
    });
    var trk = (op.lineas || []).filter(function (l) { return l.indices && l.indices.length >= 2; }).map(function (l) {
      var idx = l.cerrada ? l.indices.concat([l.indices[0]]) : l.indices;
      return '  <trk><name>' + xml(l.codigo) + '</name><trkseg>' + idx.map(function (i) { return '<trkpt ' + lugar(i) + '>' + ele(i) + '</trkpt>'; }).join('') + '</trkseg></trk>';
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<gpx version="1.1" creator="TopoPuntos" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      '  <metadata><name>' + xml(op.nombre || 'Puntos') + '</name><desc>' + xml('Exportado con TopoPuntos desde UTM zona ' + op.zona + op.hemisferio + '.') + '</desc></metadata>\n' +
      wpt.join('\n') + '\n' + (trk.length ? trk.join('\n') + '\n' : '') + '</gpx>\n';
  }

  /**
   * GeoJSON (RFC 7946): [longitud, latitud, elevación] en WGS84. Los polígonos con el anillo contra las manecillas.
   * @param {{zona, hemisferio, nombre?, lineas?, formato?}} op  formato(valor, punto, 'z') da la elevación en metros
   * @returns {string}
   */
  function geojson(puntos, op) {
    op = op || {};
    var geo = geograficas(puntos, op, 'GeoJSON');
    var fmt = op.formato || function (v) { return tresDecimales(v); };
    var c = function (i) {
      var t = Number.isFinite(puntos[i].z) ? fmt(puntos[i].z, puntos[i], 'z') : '';
      return '[' + grados(geo[i].lon) + ',' + grados(geo[i].lat) + (t !== '' ? ',' + t : '') + ']';
    };
    var js = function (v) { return JSON.stringify(v == null ? '' : String(v)); };
    var f = puntos.map(function (p, i) {
      return '{"type":"Feature","properties":{"punto":' + js(p.p) + ',"descripcion":' + js(p.d) + ',"norte":' + fmt(p.n, p, 'n') + ',"este":' + fmt(p.e, p, 'e') +
        (Number.isFinite(p.z) ? ',"elevacion":' + fmt(p.z, p, 'z') : '') + '},"geometry":{"type":"Point","coordinates":' + c(i) + '}}';
    });
    (op.lineas || []).forEach(function (l) {
      if (!l.indices || l.indices.length < (l.cerrada ? 3 : 2)) return;
      var idx = l.indices.slice();
      if (l.cerrada) {
        var a = 0;   // área con signo en grados (solo importa el signo): positiva = contra las manecillas
        for (var k = 0; k < idx.length; k++) { var p = geo[idx[k]], q = geo[idx[(k + 1) % idx.length]]; a += p.lon * q.lat - q.lon * p.lat; }
        if (a < 0) idx.reverse();
        f.push('{"type":"Feature","properties":{"codigo":' + js(l.codigo) + '},"geometry":{"type":"Polygon","coordinates":[[' + idx.concat([idx[0]]).map(c).join(',') + ']]}}');
      } else f.push('{"type":"Feature","properties":{"codigo":' + js(l.codigo) + '},"geometry":{"type":"LineString","coordinates":[' + idx.map(c).join(',') + ']}}');
    });
    return '{"type":"FeatureCollection","name":' + js(op.nombre || 'Puntos') + ',"features":[\n' + f.join(',\n') + '\n]}\n';
  }

  /** Número completo para el XML: todos sus dígitos (el más corto que da el mismo valor), nunca en notación científica. */
  function num(v) {
    var s = String(v);
    if (/e/i.test(s)) s = v.toFixed(15).replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }

  var UNIDADES_XML = {
    m: '<Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars" angularUnit="decimal degrees" directionUnit="decimal degrees"/>',
    ft: '<Imperial linearUnit="foot" areaUnit="squareFoot" volumeUnit="cubicFeet" temperatureUnit="fahrenheit" pressureUnit="inHG" angularUnit="decimal degrees" directionUnit="decimal degrees"/>',
    usft: '<Imperial linearUnit="USSurveyFoot" areaUnit="squareFoot" volumeUnit="cubicFeet" temperatureUnit="fahrenheit" pressureUnit="inHG" angularUnit="decimal degrees" directionUnit="decimal degrees"/>'
  };

  /**
   * LandXML 1.2 con puntos y, si se dan, superficies, ejes con su rasante y predios (como los escribe Civil 3D).
   * @param {{p, n, e, z?, d?}[]} puntos  pueden ser ninguno si va otra cosa
   * @param {object} op
   *   nombre, fecha "AAAA-MM-DD" y hora "HH:MM:SS" (las pide LandXML; las da quien llama).
   *   unidad 'm'|'ft'|'usft': la de los números del archivo; en pies se declara Imperial con foot o USSurveyFoot.
   *   formato(valor, punto, clave): texto de cada número de los puntos (ya en la unidad de salida).
   *   metrosPorUnidad: para pasar superficies, ejes y predios (que van en metros) a la unidad de salida (1 en metros).
   *   superficies: [{nombre, desc?, pts: [{n, e, z}], tri: [[i, j, k]]}]  (lo que regresa superficie.triangular/desdeTin)
   *   ejes: [{nombre, desc?, inicio, elementos, rasante?: {nombre, pvi: [{cad, z, L}]}}]
   *     elementos: los de alineamiento.geometria(eje); inicio: cadenamiento del inicio.
   *   predios: [{nombre, desc?, area?, vertices: [{nombre, n, e}], elementos?}]  (sin elementos, lados rectos entre vértices)
   * @returns {string} el archivo LandXML 1.2
   */
  function landxml(puntos, op) {
    op = op || {};
    puntos = puntos || [];
    var sup = op.superficies || [], ejes = op.ejes || [], predios = op.predios || [];
    if (!puntos.length && !sup.length && !ejes.length && !predios.length) throw new Error('No hay puntos para exportar.');
    var fmt = op.formato || function (v) { return tresDecimales(v); };
    var k = op.metrosPorUnidad > 0 ? op.metrosPorUnidad : 1;
    var L = function (v) { return num(v / k); };
    var NE = function (p) { return L(p.n) + ' ' + L(p.e); };
    var vistos = Object.create(null), repetidos = [], porNombre = Object.create(null);
    var cg = puntos.map(function (p) {
      if (!Number.isFinite(p.n) || !Number.isFinite(p.e)) throw new Error('Al punto ' + p.p + ' le faltan coordenadas.');
      var nombre = String(p.p);
      if (vistos[nombre]) repetidos.push(nombre);
      vistos[nombre] = true; porNombre[nombre] = p;
      var c = fmt(p.n, p, 'n') + ' ' + fmt(p.e, p, 'e') + (Number.isFinite(p.z) ? ' ' + fmt(p.z, p, 'z') : '');
      return '    <CgPoint name="' + xml(nombre) + '"' + (p.d ? ' desc="' + xml(p.d) + '"' : '') + '>' + c + '</CgPoint>';
    });
    // LandXML no admite dos puntos con el mismo nombre en un grupo
    if (repetidos.length) throw new Error('Hay números de punto repetidos (' + repetidos.slice(0, 5).join(', ') + '). LandXML no los admite: cámbialos antes de exportar.');

    // un punto de la geometría: sus coordenadas y, si es un punto de la libreta en el mismo lugar, su nombre (pntRef)
    function pto(etiqueta, p, nombre) {
      var ref = '';
      if (nombre != null && porNombre[nombre] && Math.abs(porNombre[nombre].n - p.n) < 1e-6 && Math.abs(porNombre[nombre].e - p.e) < 1e-6) ref = ' pntRef="' + xml(nombre) + '"';
      return '<' + etiqueta + ref + '>' + NE(p) + '</' + etiqueta + '>';
    }
    function geom(els, sangria, nombres) {
      return els.map(function (g, i) {
        var est = g.inicio != null ? ' staStart="' + L(g.inicio) + '"' : '', na = nombres ? nombres[i] : null, nb = nombres ? nombres[(i + 1) % nombres.length] : null;
        if (g.tipo === 'recta') {
          return sangria + '<Line' + est + ' length="' + L(Math.hypot(g.b.n - g.a.n, g.b.e - g.a.e)) + '">' + pto('Start', g.a, na) + pto('End', g.b, nb) + '</Line>';
        }
        if (g.tipo === 'arco') {
          var R = Math.hypot(g.a.n - g.centro.n, g.a.e - g.centro.e);
          var d = g.delta != null ? g.delta : (function () {
            var a0 = Math.atan2(g.a.e - g.centro.e, g.a.n - g.centro.n), a1 = Math.atan2(g.b.e - g.centro.e, g.b.n - g.centro.n);
            var x = (g.sentido === 'ccw' ? a0 - a1 : a1 - a0) * 180 / Math.PI;
            return ((x % 360) + 360) % 360;
          })();
          return sangria + '<Curve rot="' + g.sentido + '" crvType="arc"' + est + ' radius="' + L(R) + '" length="' + L(R * d * Math.PI / 180) + '" delta="' + num(d) + '">' +
            pto('Start', g.a, na) + pto('Center', g.centro) + pto('End', g.b, nb) + (g.pi ? pto('PI', g.pi) : '') + '</Curve>';
        }
        if (g.tipo === 'espiral') {
          var r = function (x) { return Number.isFinite(x) ? L(x) : 'INF'; };
          return sangria + '<Spiral rot="' + g.sentido + '" spiType="clothoid"' + est + ' length="' + L(g.largo) + '" radiusStart="' + r(g.rIni) + '" radiusEnd="' + r(g.rFin) + '">' +
            pto('Start', g.a) + pto('PI', g.pi) + pto('End', g.b) + '</Spiral>';
        }
        throw new Error('Elemento de tipo desconocido: ' + g.tipo);
      }).join('\n');
    }

    var partes = [];
    if (cg.length) partes.push('  <CgPoints name="' + xml(op.nombre || 'Puntos') + '">\n' + cg.join('\n') + '\n  </CgPoints>');
    if (ejes.length) {
      partes.push('  <Alignments name="' + xml(op.nombre || 'Ejes') + '">\n' + ejes.map(function (x) {
        var largo = x.elementos.reduce(function (t, g) { return t + g.largo; }, 0);
        var ras = x.rasante && x.rasante.pvi && x.rasante.pvi.length >= 2 ? '      <Profile name="' + xml(x.nombre) + '">\n        <ProfAlign name="' + xml(x.rasante.nombre || 'Rasante') + '">\n' +
          x.rasante.pvi.map(function (v) {
            return '          ' + (v.L > 0 ? '<ParaCurve length="' + L(v.L) + '">' + L(v.cad) + ' ' + L(v.z) + '</ParaCurve>' : '<PVI>' + L(v.cad) + ' ' + L(v.z) + '</PVI>');
          }).join('\n') + '\n        </ProfAlign>\n      </Profile>\n' : '';
        return '    <Alignment name="' + xml(x.nombre) + '" length="' + L(largo) + '" staStart="' + L(x.inicio || 0) + '"' + (x.desc ? ' desc="' + xml(x.desc) + '"' : '') + '>\n' +
          '      <CoordGeom>\n' + geom(x.elementos, '        ') + '\n      </CoordGeom>\n' + ras + '    </Alignment>';
      }).join('\n') + '\n  </Alignments>');
    }
    if (sup.length) {
      partes.push('  <Surfaces>\n' + sup.map(function (s) {
        return '    <Surface name="' + xml(s.nombre) + '"' + (s.desc ? ' desc="' + xml(s.desc) + '"' : '') + '>\n      <Definition surfType="TIN">\n        <Pnts>\n' +
          s.pts.map(function (p, i) { return '          <P id="' + (i + 1) + '">' + NE(p) + ' ' + L(p.z) + '</P>'; }).join('\n') + '\n        </Pnts>\n        <Faces>\n' +
          s.tri.map(function (t) { return '          <F>' + (t[0] + 1) + ' ' + (t[1] + 1) + ' ' + (t[2] + 1) + '</F>'; }).join('\n') + '\n        </Faces>\n      </Definition>\n    </Surface>';
      }).join('\n') + '\n  </Surfaces>');
    }
    if (predios.length) {
      partes.push('  <Parcels name="' + xml(op.nombre || 'Predios') + '">\n' + predios.map(function (p) {
        var vs = p.vertices, els = p.elementos && p.elementos.length ? p.elementos : vs.map(function (v, i) { var w = vs[(i + 1) % vs.length]; return { tipo: 'recta', a: v, b: w }; });
        var nombres = p.elementos && p.elementos.length ? null : vs.map(function (v) { return v.nombre != null ? String(v.nombre) : null; });
        return '    <Parcel name="' + xml(p.nombre) + '"' + (Number.isFinite(p.area) ? ' area="' + num(p.area / (k * k)) + '"' : '') + (p.desc ? ' desc="' + xml(p.desc) + '"' : '') + '>\n' +
          '      <CoordGeom>\n' + geom(els, '        ', nombres) + '\n      </CoordGeom>\n    </Parcel>';
      }).join('\n') + '\n  </Parcels>');
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"' +
        (op.fecha ? ' date="' + xml(op.fecha) + '"' : '') + (op.hora ? ' time="' + xml(op.hora) + '"' : '') + '>\n' +
      '  <Units>' + (UNIDADES_XML[op.unidad] || UNIDADES_XML.m) + '</Units>\n' +
      '  <Application name="TopoPuntos" manufacturer="Zavala Topografía"/>\n' +
      partes.join('\n') + '\n</LandXML>\n';
  }

  // ---------- subir a la estación ----------
  function ceros(s, n) { s = String(s); while (s.length < n) s = '0' + s; return s; }
  function espacios(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
  /** Texto para la estación: sin acentos ni espacios (los dos formatos separan con espacio o usan columnas fijas). */
  function ascii(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, '_').replace(/[^\x21-\x7e]/g, '_');
  }
  function textoDe(op, p, k) {
    var t = op.formato ? op.formato(p[k], p, k) : p[k];
    t = t == null ? '' : String(t).trim().replace(',', '.');
    return t !== '' && Number.isFinite(Number(t)) ? t : '';
  }
  function unidadEstacion(u) {
    u = u || 'm';
    if (u !== 'm' && u !== 'ft' && u !== 'usft') throw new Error('La estación trabaja en metros o en pies: cambia "Unidades" de Exportar.');
    return u;
  }
  function idDe(p, i) {
    var id = ascii(p.p) || String(i + 1);
    if (id.length > 16) throw new Error('El punto "' + id + '" tiene más de 16 caracteres: la estación no lo acepta. Cámbiale el nombre.');
    return id;
  }

  /**
   * Leica GSI-16 de coordenadas, una línea por punto: *110001+0000000000000P12 81..06+… 82..06+… 83..06+… 71....+…
   * Con 3 decimales va al milímetro (unidad 0 o 1); con más, a la décima de milímetro (6 o 7): es lo más fino que leen
   * casi todas las estaciones Leica. Sin elevación, sin la palabra 83.
   * @param {object[]} puntos {p, n, e, z, d}
   * @param {{formato?, unidad?: 'm'|'ft'|'usft', decimales?: '3'|'4'|…|'todos'}} op
   * @returns {{texto, avisos: string[]}}
   */
  function gsi(puntos, op) {
    op = op || {};
    var pies = unidadEstacion(op.unidad) !== 'm', fino = String(op.decimales || '3') !== '3';
    var k = fino ? 4 : 3, cod = pies ? (fino ? '7' : '1') : (fino ? '6' : '0'), avisos = [], cortos = 0;
    var lineas = (puntos || []).map(function (p, i) {
      var id = idDe(p, i), w = ['*11' + ceros((i + 1) % 10000, 4) + '+' + ceros(id, 16)];
      [['81', 'e'], ['82', 'n'], ['83', 'z']].forEach(function (x) {
        var t = textoDe(op, p, x[1]);
        if (!t) { if (x[1] === 'z') return; throw new Error('Al punto ' + id + ' le falta el ' + (x[1] === 'n' ? 'Norte' : 'Este') + '.'); }
        var v = Number(t), dig = String(Math.round(Math.abs(v) * Math.pow(10, k)));
        if (dig.length > 16) throw new Error('Una coordenada del punto ' + id + ' es demasiado grande para GSI.');
        w.push(x[0] + '..0' + cod + (v < 0 && +dig ? '-' : '+') + ceros(dig, 16));
      });
      var d = ascii(p.d);
      if (d) { if (d.length > 16) { d = d.slice(0, 16); cortos++; } w.push('71....+' + ceros(d, 16)); }
      return w.join(' ') + ' ';
    });
    if (cortos) avisos.push(cortos + (cortos === 1 ? ' descripción se cortó' : ' descripciones se cortaron') + ' a 16 caracteres (lo más que acepta GSI).');
    return { texto: lineas.join('\r\n') + (lineas.length ? '\r\n' : ''), avisos: avisos };
  }

  var MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /** Un número en un campo de 16 columnas: con todos sus decimales si caben; si no, los que quepan (redondeado). */
  function campo16(t, id) {
    if (!t) return espacios('', 16);
    if (t.length <= 16) return espacios(t, 16);
    var v = Number(t), m = /\.(\d+)$/.exec(t), dec = m ? m[1].length : 0;
    for (var d = dec - 1; d >= 0; d--) { var s = v.toFixed(d); if (s.length <= 16) return espacios(s, 16); }
    throw new Error('Una coordenada del punto ' + id + ' es demasiado grande para SDR33.');
  }
  /**
   * Sokkia SDR33 de coordenadas: 00NM (versión, fecha y unidades: grados, metros o pies, mbar, °C, Norte-Este, a la
   * derecha), 10NM (el trabajo) y un 08KI por punto ("captura de teclado"): punto, Norte, Este, Elevación y código,
   * cada uno en 16 columnas.
   * @param {{formato?, unidad?, nombre?, fecha?: Date}} op
   * @returns {{texto, avisos: string[]}}
   */
  function sdr33(puntos, op) {
    op = op || {};
    var u = unidadEstacion(op.unidad), f = op.fecha instanceof Date ? op.fecha : new Date(), cortos = 0, avisos = [];
    var dos = function (n) { return (n < 10 ? '0' : '') + n; };
    var fecha = dos(f.getDate()) + '-' + MESES[f.getMonth()] + '-' + dos(f.getFullYear() % 100) + ' ' + dos(f.getHours()) + ':' + dos(f.getMinutes());
    var trabajo = ascii(op.nombre || 'TOPOPUNTOS').slice(0, 16);
    var l = ['00NMSDR33 V04-04.02    ' + fecha + ' 1' + (u === 'm' ? '1' : '2') + '3111', '10NM' + espacios(trabajo, 16) + '121111'];
    (puntos || []).forEach(function (p, i) {
      var id = idDe(p, i), n = textoDe(op, p, 'n'), e = textoDe(op, p, 'e');
      if (!n || !e) throw new Error('Al punto ' + id + ' le falta el ' + (!n ? 'Norte' : 'Este') + '.');
      var d = ascii(p.d);
      if (d.length > 16) { d = d.slice(0, 16); cortos++; }
      // los cuatro campos completos aunque falte la elevación: así se distingue del SDR2x (campos más cortos)
      l.push('08KI' + espacios(id, 16) + campo16(n, id) + campo16(e, id) + campo16(textoDe(op, p, 'z'), id) + d);
    });
    if (cortos) avisos.push(cortos + (cortos === 1 ? ' descripción se cortó' : ' descripciones se cortaron') + ' a 16 caracteres (lo más que acepta SDR33).');
    return { texto: l.join('\r\n') + '\r\n', avisos: avisos };
  }

  /**
   * CSV para cargar puntos a la estación (Topcon, Nikon, South y otras): Punto,Norte,Este,Elevación,Código, sin encabezado.
   * @param {{formato?, unidad?}} op
   * @returns {{texto, avisos: string[]}}
   */
  function csvEstacion(puntos, op) {
    op = op || {};
    unidadEstacion(op.unidad);
    var cortos = 0, avisos = [];
    var l = (puntos || []).map(function (p, i) {
      var id = idDe(p, i), n = textoDe(op, p, 'n'), e = textoDe(op, p, 'e');
      if (!n || !e) throw new Error('Al punto ' + id + ' le falta el ' + (!n ? 'Norte' : 'Este') + '.');
      var d = ascii(p.d).replace(/,/g, '_');
      if (d.length > 16) { d = d.slice(0, 16); cortos++; }
      return [id.replace(/,/g, '_'), n, e, textoDe(op, p, 'z'), d].join(',');
    });
    if (cortos) avisos.push(cortos + (cortos === 1 ? ' código se cortó' : ' códigos se cortaron') + ' a 16 caracteres (lo más que aceptan casi todas las estaciones).');
    return { texto: l.join('\r\n') + (l.length ? '\r\n' : ''), avisos: avisos };
  }

  return { kml: kml, gpx: gpx, geojson: geojson, landxml: landxml, gsi: gsi, sdr33: sdr33, csvEstacion: csvEstacion };
});
