/*
 * Lector · archivos en latitud y longitud: KML (Google Earth; el .kmz se abre en js/lectores/comprimidos.js), GPX (GPS
 * de mano, Garmin) y GeoJSON (QGIS, mapas web). Son WGS84 por definición (KML 2.2 de OGC, GPX 1.1, RFC 7946).
 *
 * Se pasan a UTM con js/cogo/utm.js, en la zona que les toca por su longitud (la misma "Automática" de Cálculos → UTM;
 * la persona la puede cambiar junto al archivo). Cada punto guarda su latitud y longitud en p.geo = [lat, lon, zona] para
 * volver a calcular en otra zona (aZona). Los puntos (Placemark con Point, wpt, Point) van a la libreta; las líneas y
 * polígonos, al croquis. Si el archivo no trae puntos, se toman los vértices de sus líneas (un predio dibujado en
 * Google Earth), sin repetir, como hace el lector de DXF.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('../cogo/utm.js') : raiz.COGO.utm);
  if (enNode) module.exports = modulo;
  else raiz.LECTORES_GEO = modulo;
})(typeof self !== 'undefined' ? self : this, function (UTM) {
  'use strict';

  function entidades(s) {
    return String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (m, c) {
      if (c[0] === '#') return String.fromCodePoint(c[1] === 'x' || c[1] === 'X' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10));
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[c];
    });
  }
  /** Texto corto y limpio (sin HTML) de una descripción. */
  function limpio(s, max) {
    var t = entidades(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    return max && t.length > max ? t.slice(0, max - 1).trim() + '…' : t;
  }
  function etiqueta(xml, nombre) {
    var m = new RegExp('<(?:\\w+:)?' + nombre + '(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?' + nombre + '>', 'i').exec(xml);
    return m ? m[1] : null;
  }
  function todas(xml, nombre) {
    var r = [], re = new RegExp('<(?:\\w+:)?' + nombre + '\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?' + nombre + '>)', 'gi'), m;
    while ((m = re.exec(xml))) r.push({ attrs: m[1] || '', dentro: m[2] || '' });
    return r;
  }
  function atributo(attrs, nombre) {
    var m = new RegExp('(?:^|\\s)' + nombre + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i').exec(attrs);
    return m ? (m[2] != null ? m[2] : m[3]) : null;
  }
  function numero(t) { var s = String(t == null ? '' : t).trim(); return /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s) ? parseFloat(s) : NaN; }
  function valida(lat, lon) { return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180; }

  /* ---------- KML ---------- */
  function coordsKml(texto) {   // "lon,lat[,alt] lon,lat[,alt] …"
    var r = [];
    String(texto || '').trim().split(/\s+/).forEach(function (t) {
      var c = t.split(','), lon = numero(c[0]), lat = numero(c[1]), alt = numero(c[2]);
      if (valida(lat, lon)) r.push({ lat: lat, lon: lon, z: Number.isFinite(alt) ? alt : null });
    });
    return r;
  }
  function kml(t) {
    var puntos = [], lineas = [];
    todas(t, 'Placemark').forEach(function (pm) {
      // el KML de Exportar trae en la descripción las coordenadas ("MOJ · N … · E … · Elev. … · zona 14N"): queda "MOJ"
      var x = pm.dentro, nombre = limpio(etiqueta(x, 'name'), 0);
      var desc = limpio(limpio(etiqueta(x, 'description')).replace(/(?:^|\s·\s)N -?[\d.]+ · E -?[\d.]+(?: · Elev\. -?[\d.]+)?(?: · zona \d+[NS])?$/, ''), 60);
      todas(x, 'Point').forEach(function (p) {
        var c = coordsKml(etiqueta(p.dentro, 'coordinates'))[0];
        if (c) puntos.push({ p: nombre, d: desc, lat: c.lat, lon: c.lon, z: c.z });
      });
      todas(x, 'LineString').forEach(function (l) {
        var v = coordsKml(etiqueta(l.dentro, 'coordinates'));
        if (v.length >= 2) lineas.push({ capa: nombre, cerrada: false, v: v });
      });
      todas(x, 'LinearRing').forEach(function (l) {   // contornos de un Polygon (también los huecos)
        var v = coordsKml(etiqueta(l.dentro, 'coordinates'));
        if (v.length > 1 && v[0].lat === v[v.length - 1].lat && v[0].lon === v[v.length - 1].lon) v.pop();
        if (v.length >= 3) lineas.push({ capa: nombre, cerrada: true, v: v });
      });
    });
    return { fmt: 'KML (Google Earth)', puntos: puntos, lineas: lineas };
  }

  /* ---------- GPX ---------- */
  function gpx(t) {
    var puntos = [], lineas = [];
    function pt(x) {
      var lat = numero(atributo(x.attrs, 'lat')), lon = numero(atributo(x.attrs, 'lon')), ele = numero(limpio(etiqueta(x.dentro, 'ele')));
      return valida(lat, lon) ? { lat: lat, lon: lon, z: Number.isFinite(ele) ? ele : null, nombre: limpio(etiqueta(x.dentro, 'name')),
        desc: limpio(etiqueta(x.dentro, 'desc') || etiqueta(x.dentro, 'cmt') || etiqueta(x.dentro, 'sym'), 60) } : null;
    }
    todas(t, 'wpt').forEach(function (w) { var c = pt(w); if (c) puntos.push({ p: c.nombre, d: c.desc, lat: c.lat, lon: c.lon, z: c.z }); });
    todas(t, 'rte').forEach(function (r) {
      var v = todas(r.dentro, 'rtept').map(pt).filter(Boolean);
      if (v.length >= 2) lineas.push({ capa: limpio(etiqueta(r.dentro.replace(/<rtept[\s\S]*$/i, ''), 'name')) || 'RUTA', cerrada: false, v: v });
    });
    todas(t, 'trk').forEach(function (k) {
      var nombre = limpio(etiqueta(k.dentro.replace(/<trkseg[\s\S]*$/i, ''), 'name')) || 'TRACK';
      todas(k.dentro, 'trkseg').forEach(function (s) {
        var v = todas(s.dentro, 'trkpt').map(pt).filter(Boolean);
        if (v.length >= 2) lineas.push({ capa: nombre, cerrada: false, v: v });
      });
    });
    return { fmt: 'GPX', puntos: puntos, lineas: lineas };
  }

  /* ---------- GeoJSON ---------- */
  var NOMBRE = ['punto', 'Punto', 'PUNTO', 'name', 'Name', 'NAME', 'nombre', 'Nombre', 'NOMBRE', 'id', 'ID', 'Id', 'label'];
  var DESC = ['descripcion', 'Descripcion', 'DESCRIPCION', 'descripción', 'description', 'Description', 'desc', 'codigo', 'Codigo', 'CODIGO', 'code'];
  function prop(props, claves) {
    for (var i = 0; i < claves.length; i++) if (props && props[claves[i]] != null && props[claves[i]] !== '') return String(props[claves[i]]);
    return '';
  }
  function geojson(o) {
    var puntos = [], lineas = [], proyectado = false;
    function c(a) {
      if (!Array.isArray(a) || a.length < 2) return null;
      var lon = +a[0], lat = +a[1], z = a.length > 2 && Number.isFinite(+a[2]) ? +a[2] : null;
      if (!valida(lat, lon)) { proyectado = true; return null; }
      return { lat: lat, lon: lon, z: z };
    }
    function anillo(a, cerrada, capa) {
      var v = (a || []).map(c).filter(Boolean);
      if (cerrada && v.length > 1 && v[0].lat === v[v.length - 1].lat && v[0].lon === v[v.length - 1].lon) v.pop();
      if (v.length >= (cerrada ? 3 : 2)) lineas.push({ capa: capa, cerrada: cerrada, v: v });
    }
    function geometria(g, props) {
      if (!g) return;
      var nombre = prop(props, NOMBRE), desc = limpio(prop(props, DESC), 60), capa = desc || nombre;
      if (g.type === 'Point') { var p = c(g.coordinates); if (p) puntos.push({ p: nombre, d: desc, lat: p.lat, lon: p.lon, z: p.z }); }
      else if (g.type === 'MultiPoint') (g.coordinates || []).forEach(function (a) { var q = c(a); if (q) puntos.push({ p: nombre, d: desc, lat: q.lat, lon: q.lon, z: q.z }); });
      else if (g.type === 'LineString') anillo(g.coordinates, false, capa);
      else if (g.type === 'MultiLineString') (g.coordinates || []).forEach(function (a) { anillo(a, false, capa); });
      else if (g.type === 'Polygon') (g.coordinates || []).forEach(function (a) { anillo(a, true, capa); });
      else if (g.type === 'MultiPolygon') (g.coordinates || []).forEach(function (pol) { (pol || []).forEach(function (a) { anillo(a, true, capa); }); });
      else if (g.type === 'GeometryCollection') (g.geometries || []).forEach(function (h) { geometria(h, props); });
    }
    if (o.type === 'FeatureCollection') (o.features || []).forEach(function (f) { if (f) geometria(f.geometry, f.properties); });
    else if (o.type === 'Feature') geometria(o.geometry, o.properties);
    else geometria(o, null);
    return { fmt: 'GeoJSON', puntos: puntos, lineas: lineas, proyectado: proyectado };
  }

  /* ---------- a UTM ---------- */
  function zonaTexto(z, hemisferio) { return z + hemisferio; }
  /** La zona que les toca por la longitud promedio (con hemisferio por la latitud promedio). */
  function zonaDe(puntos, lineas) {
    var sLat = 0, sLon = 0, n = 0;
    puntos.forEach(function (p) { sLat += p.lat; sLon += p.lon; n++; });
    lineas.forEach(function (l) { l.v.forEach(function (q) { sLat += q.lat; sLon += q.lon; n++; }); });
    if (!n) return null;
    return zonaTexto(UTM.zonaDeLongitud(sLon / n), sLat / n < 0 ? 'S' : 'N');
  }
  function utmDe(lat, lon, zona) {
    var z = UTM.leerZona(zona);
    var r = UTM.geograficasAUtm(lat, lon, { zona: z.zona });
    var sur = z.hemisferio === 'S';
    // el hemisferio es el de la zona elegida (como GeoConvert con zona fija): un punto al otro lado del ecuador
    // queda con norte negativo o mayor de 10 000 km, pero en el mismo sistema que los demás
    var norte = r.norte + (sur && lat >= 0 ? 10000000 : 0) - (!sur && lat < 0 ? 10000000 : 0);
    return { n: norte, e: r.este };
  }

  /**
   * Vuelve a calcular Norte y Este de puntos (y vértices de líneas) que tienen p.geo = [lat, lon, zona] en otra zona.
   * @param {Array} puntos  @param {Array} lineas  @param {string} zona como '14N' o '19S'
   */
  function aZona(puntos, lineas, zona) {
    var z = UTM.leerZona(zona);
    if (!z || !z.zona || (z.hemisferio !== 'N' && z.hemisferio !== 'S')) throw new Error('Escribe la zona como número y hemisferio, por ejemplo 14N o 19S.');
    function uno(p) {
      if (!p || !p.geo) return;
      var u = utmDe(p.geo[0], p.geo[1], zona);
      p.n = u.n; p.e = u.e; p.geo[2] = zona;
      if (p.orig) { p.orig.n = u.n; p.orig.e = u.e; }
      if (p.txt) { p.txt.n = ''; p.txt.e = ''; }
    }
    (puntos || []).forEach(uno);
    (lineas || []).forEach(function (l) { (l.v || []).forEach(uno); });
  }

  /** Lee un KML, GPX o GeoJSON. @returns {null|{fmt, pts, lineas, unidad, note, zona}} */
  function leer(texto) {
    var t = String(texto == null ? '' : texto).replace(/^﻿/, ''), inicio = t.slice(0, 4000);
    var r = null;
    if (/<kml[\s>]/i.test(inicio)) r = kml(t);
    else if (/<gpx[\s>]/i.test(inicio)) r = gpx(t);
    else if (/^\s*\{/.test(t) && /"type"\s*:\s*"(FeatureCollection|Feature|Point|MultiPoint|LineString|MultiLineString|Polygon|MultiPolygon|GeometryCollection)"/.test(inicio)) {
      var o; try { o = JSON.parse(t); } catch (e) { return null; }
      r = geojson(o);
      if (!r.puntos.length && !r.lineas.length && r.proyectado) return { fmt: 'GeoJSON', pts: [], aviso: 'Ese GeoJSON no está en latitud y longitud. En QGIS, expórtalo como GeoJSON en EPSG:4326 o como CSV.' };
    }
    if (!r) return null;
    if (!r.puntos.length && !r.lineas.length) return { fmt: r.fmt, pts: [], aviso: 'El archivo no trae puntos ni líneas con coordenadas.' };
    var zona = zonaDe(r.puntos, r.lineas);
    // sin elevación real: Google Earth escribe 0 a todo lo que va pegado al terreno
    var conAltura = r.puntos.some(function (p) { return p.z; }) || r.lineas.some(function (l) { return l.v.some(function (q) { return q.z; }); });
    function z(v) { return conAltura && v != null ? v : null; }
    var nota = [], pts = [], usados = Object.create(null), delArchivo = Object.create(null);
    // los nombres que trae el archivo se apartan primero: un punto sin nombre que llegue antes no le gana el "3" al que se llama así
    r.puntos.forEach(function (p) { if (p.p) delArchivo[p.p] = true; });
    // el siguiente número libre; solo avanza (los nombres usados nunca se liberan), así no se cuenta desde 1 cada vez
    var libre = 1;
    function nombreLibre() { while (usados[String(libre)] || delArchivo[String(libre)]) libre++; return String(libre); }
    r.puntos.forEach(function (p) {
      var u = utmDe(p.lat, p.lon, zona), nombre = p.p && !usados[p.p] ? p.p : nombreLibre();
      usados[nombre] = true;
      pts.push({ p: nombre, n: u.n, e: u.e, z: z(p.z), d: p.d || (p.p && p.p !== nombre ? p.p : ''), geo: [p.lat, p.lon, zona] });
    });
    var lineas = r.lineas.map(function (l) {
      return { capa: l.capa || 'LINEAS', cerrada: l.cerrada, v: l.v.map(function (q) { var u = utmDe(q.lat, q.lon, zona); return { n: u.n, e: u.e, z: z(q.z), geo: [q.lat, q.lon, zona] }; }) };
    });
    if (!pts.length) {   // un predio dibujado: sus vértices, sin repetir (a menos de 1 mm)
      var vistos = Object.create(null);
      lineas.forEach(function (l) {
        l.v.forEach(function (q) {
          var k = Math.round(q.e * 1000) + ',' + Math.round(q.n * 1000);
          if (vistos[k]) return;
          vistos[k] = true;
          var nombre = nombreLibre(); usados[nombre] = true;
          pts.push({ p: nombre, n: q.n, e: q.e, z: q.z, d: l.capa === 'LINEAS' ? '' : l.capa, geo: q.geo.slice(), dib: true });
        });
      });
      nota.push('Sin puntos: se tomaron los ' + pts.length + ' vértices de sus líneas');
    }
    nota.unshift('Latitud y longitud pasadas a UTM ' + zona);
    return { fmt: r.fmt, pts: pts, lineas: lineas, unidad: 'm', note: nota.join(' · '), zona: zona };
  }

  return { leer: leer, aZona: aZona, zonaDe: zonaDe };
});
