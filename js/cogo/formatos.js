/*
 * COGO · Formatos de intercambio
 *   kml: puntos (y líneas por código) para Google Earth y cualquier mapa. KML va en latitud y longitud
 *        WGS84, así que los puntos se pasan de UTM con la zona que diga el usuario (no se adivina).
 *   landxml: LandXML 1.2, el formato abierto que leen Civil 3D, Carlson, 12d, Trimble Business Center y otros:
 *        puntos (CgPoints), superficies (TIN), ejes con curvas y espirales y su rasante, y predios.
 *        Las coordenadas van "Norte Este Elevación", como pide LandXML. Lo lee js/lectores/landxml.js.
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
      return '      <Placemark><name>' + xml(p.p) + '</name><description>' + xml(desc) + '</description>' +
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
      '    <description>' + xml('Exportado con Bajada de Puntos desde UTM zona ' + op.zona + op.hemisferio + '.') + '</description>\n' +
      '    <Style id="punto"><IconStyle><color>ff00b4ff</color><scale>0.8</scale></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle></Style>\n' +
      '    <Style id="linea"><LineStyle><color>ff00b4ff</color><width>2</width></LineStyle></Style>\n' +
      '    <Folder>\n      <name>Puntos</name>\n' + marcas.join('\n') + '\n    </Folder>\n' +
      (lineas.length ? '    <Folder>\n      <name>Líneas por código</name>\n' + lineas.join('\n') + '\n    </Folder>\n' : '') +
      '  </Document>\n</kml>\n';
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
    var vistos = {}, repetidos = [], porNombre = {};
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
      '  <Application name="Bajada de Puntos" manufacturer="Bajada de Puntos"/>\n' +
      partes.join('\n') + '\n</LandXML>\n';
  }

  return { kml: kml, landxml: landxml };
});
