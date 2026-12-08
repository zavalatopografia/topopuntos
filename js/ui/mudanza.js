/*
 * Mudanza: trae los trabajos de la dirección vieja de la app.
 *
 * Antes la app estaba en https://zavalamartinezadrianantonio7-star.github.io/bajada-de-puntos/ y ahora en
 * https://zavalatopografia.github.io/topopuntos/. Para el navegador son sitios distintos: lo guardado en uno
 * (localStorage) no se ve en el otro. La página que quedó en la dirección vieja (publicacion/direccion-vieja/index.html)
 * lee lo que la app vieja guardó en ese navegador y lo manda aquí dentro del enlace, después del "#"
 * (#mudanza=<id>.<parte>.<partes>.<datos>). Lo que va después del # nunca sale del navegador ni llega a ningún servidor.
 * Si son muchos datos, se mandan por partes: aquí se guarda cada parte en la memoria de la ventana y se pide la
 * siguiente (#parte=N a la dirección vieja). Con la última, se ponen los datos y se avisa a la dirección vieja
 * (#listo=<id>), que ya no los vuelve a mandar y lleva a la app con ?mudanza=1 (ventana de Novedades con el aviso).
 *
 * Se carga en <head> ANTES que sesion.js: los datos tienen que estar puestos antes de que la app los lea.
 * Solo acepta datos que vengan de la dirección vieja (document.referrer), para que nadie meta trabajos con un enlace.
 * (La página vieja tampoco reenvía un #mudanza= que no sea suyo; la configuración del NTRIP nunca se acepta y los
 * trabajos que se agregan entran solo con sus campos y de su tipo: seguridad/vulnerabilidades.md, V1 y V2.)
 * Si aquí ya hay trabajos (abrió primero la dirección nueva), no se borra nada: solo se agregan los trabajos
 * guardados que falten. Si aquí no hay nada, se pone todo tal cual estaba.
 * En Node se prueban partir() y juntar() (pruebas/mudanza.test.js).
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) { module.exports = modulo; return; }
  try { modulo.recibir(raiz); } catch (e) { /* si algo falla, la app abre igual */ }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // de dónde se aceptan datos (origen) y a qué página se piden las partes que faltan
  var VIEJAS = { 'https://zavalamartinezadrianantonio7-star.github.io': 'https://zavalamartinezadrianantonio7-star.github.io/bajada-de-puntos/' };
  var INDICE = 'bajada-trabajos', PREFIJO = 'bajada-trabajo-', MEMORIA = 'topopuntos-mudanza-';

  /** Parte un texto ya codificado para URL en pedazos de hasta `max` caracteres sin cortar un %XX. */
  function partir(codificado, max) {
    var partes = [], i = 0;
    while (i < codificado.length) {
      var fin = Math.min(i + max, codificado.length);
      // no dejar un "%" o "%X" a medias al final del pedazo
      var p = codificado.lastIndexOf('%', fin - 1);
      if (fin < codificado.length && p >= fin - 2 && p >= i) fin = p;
      if (fin <= i) fin = Math.min(i + max, codificado.length);   // (no pasa con max ≥ 3)
      partes.push(codificado.slice(i, fin)); i = fin;
    }
    return partes.length ? partes : [''];
  }

  /** Claves de un almacén que empiezan con 'bajada'. */
  function claves(alm) {
    var r = [];
    for (var i = 0; i < alm.length; i++) { var k = alm.key(i); if (k && k.indexOf('bajada') === 0) r.push(k); }
    return r;
  }
  function leerJson(t) { try { return JSON.parse(t); } catch (e) { return null; } }
  // La página vieja nunca manda la configuración del NTRIP (con su contraseña). Si llega, no es de ella: se tira, para
  // que nadie ponga su propio caster y se quede con la contraseña (seguridad/vulnerabilidades.md, V1).
  function seAcepta(k) { return k.indexOf('bajada') === 0 && k !== 'bajada-ntrip'; }
  /** Un trabajo del índice solo con lo que escribe la app, cada cosa de su tipo (como Sesion.limpiarIndice). */
  function trabajoLimpio(t) {
    if (!t || typeof t.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(t.id)) return null;
    var texto = function (v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; }, n = Number(t.puntos);
    return { id: t.id, nombre: texto(t.nombre, 200) || 'Trabajo', creado: texto(t.creado, 40), cambiado: texto(t.cambiado, 40),
      puntos: Number.isFinite(n) && n > 0 ? Math.floor(n) : 0, guardado: true };
  }

  /**
   * Pone en `ls` (localStorage de aquí) lo que traía la dirección vieja (datos = {local: {clave: texto}}).
   * Regresa {modo: 'todo' | 'agregar', trabajos: n}.
   */
  function juntar(ls, datos, vacio) {
    var local = (datos && datos.local) || {};
    if (vacio === undefined) vacio = !claves(ls).length;
    if (vacio) {
      Object.keys(local).forEach(function (k) { if (seAcepta(k)) ls.setItem(k, String(local[k])); });
      var ixT = leerJson(local[INDICE]);
      return { modo: 'todo', trabajos: ixT && Array.isArray(ixT.lista) ? ixT.lista.filter(function (t) { return t && t.guardado; }).length : 0 };
    }
    // aquí ya hay cosas: solo los trabajos guardados que falten (nada se sobrescribe)
    var viejo = leerJson(local[INDICE]), ix = leerJson(ls.getItem(INDICE)) || { v: 2, actual: null, lista: [] };
    if (!ix.lista) ix.lista = [];
    var n = 0;
    ((viejo && Array.isArray(viejo.lista) && viejo.lista) || []).forEach(function (t0) {
      var t = t0 && t0.guardado ? trabajoLimpio(t0) : null;
      if (!t || local[PREFIJO + t.id] == null) return;
      if (ix.lista.some(function (x) { return x.id === t.id; }) || ls.getItem(PREFIJO + t.id) != null) return;
      ls.setItem(PREFIJO + t.id, String(local[PREFIJO + t.id]));
      ix.lista.push(t); n++;
    });
    if (n) ls.setItem(INDICE, JSON.stringify(ix));
    return { modo: 'agregar', trabajos: n };
  }

  /** En el navegador: si llegaron datos de la mudanza en el enlace, los guarda y pide lo que falte. */
  function recibir(w) {
    var h = w.location.hash || '';
    if (h.indexOf('#mudanza=') !== 0) return;
    var limpia = w.location.pathname + '?mudanza=1';
    var origen = ''; try { origen = new URL(w.document.referrer).origin; } catch (e) { origen = ''; }
    var vieja = VIEJAS[origen];
    var m = /^#mudanza=([a-z0-9]+)\.(\d+)\.(\d+)\.(.*)$/i.exec(h);
    // La página vieja siempre manda a la página principal (…/topopuntos/#mudanza=…). Si llega a una dirección rara
    // (…/topopuntos//, con diagonales dobles) no la mandó ella: alguien está jugando con el enlace.
    var rara = /\/\//.test(w.location.pathname || '');
    if (!vieja || !m || rara) { w.history.replaceState(null, '', limpia.replace(/\/{2,}/g, '/')); return; }   // no viene de la dirección vieja: se ignora
    var id = m[1], parte = +m[2], partes = +m[3], ss = w.sessionStorage;
    // ¿aquí no había nada? Se anota en la primera vuelta: entre vuelta y vuelta la app ya escribe sus claves
    if (ss.getItem(MEMORIA + id + '-vacio') == null) ss.setItem(MEMORIA + id + '-vacio', claves(w.localStorage).length ? '0' : '1');
    ss.setItem(MEMORIA + id + '-' + parte, m[4]);
    if (parte + 1 < partes) { w.location.replace(vieja + '#parte=' + (parte + 1)); return; }
    var texto = '';
    for (var i = 0; i < partes; i++) {
      var p = ss.getItem(MEMORIA + id + '-' + i);
      if (p == null) { w.location.replace(vieja + '#parte=' + i); return; }   // se perdió una: se vuelve a pedir
      texto += p;
    }
    var vacio = ss.getItem(MEMORIA + id + '-vacio') === '1';
    for (var j = 0; j < partes; j++) ss.removeItem(MEMORIA + id + '-' + j);
    ss.removeItem(MEMORIA + id + '-vacio');
    var datos = JSON.parse(decodeURIComponent(texto));
    var r = juntar(w.localStorage, datos, vacio);
    // la memoria de la ventana vieja (si se estaba usando, el trabajo abierto se queda abierto como al recargar)
    if (r.modo === 'todo') Object.keys(datos.sesion || {}).forEach(function (k) { if (seAcepta(k)) ss.setItem(k, String(datos.sesion[k])); });
    ss.setItem('topopuntos-mudanza-resultado', JSON.stringify(r));
    // la dirección vieja anota que ya se mandó y regresa aquí con ?mudanza=1
    w.location.replace(vieja + '#listo=' + id);
  }

  return { partir: partir, juntar: juntar, recibir: recibir, VIEJAS: VIEJAS };
});
