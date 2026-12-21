/*
 * Sesión de la app: qué pasa al cerrar la ventana y qué es "guardado".
 *   - Como en AutoCAD o Word: el trabajo abierto se guarda con "Guardar" (Ctrl+S). Lo que no se guardó se pierde al
 *     cerrar la ventana; si hay cambios sin guardar, el navegador pregunta antes de cerrarla.
 *   - Recargar la página o cambiar de trabajo NO cuenta como cerrar: la memoria de la ventana (sessionStorage) dura
 *     mientras la ventana esté abierta. Al abrir la app en una ventana nueva, empieza en blanco; los trabajos
 *     guardados siguen en "Trabajos".
 *   - En el teléfono (Android) no se borra nada al abrir: el sistema cierra las apps solo y se perderían puntos de campo.
 * Las claves: el trabajo abierto vive en las claves 'bajada…' de localStorage; la copia guardada de cada trabajo en
 * 'bajada-trabajo-<id>'; el índice en 'bajada-trabajos'. Las GLOBALES son preferencias de la app, no del trabajo.
 * Se carga en <head>, antes que todo, para dejar la app en blanco antes de que se lea la libreta.
 * Sin internet. En Node se prueba con almacenes falsos (pruebas/sesion.test.js).
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) { module.exports = modulo; return; }
  raiz.Sesion = modulo.conectar(raiz);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var INDICE = 'bajada-trabajos', PREFIJO = 'bajada-trabajo-', RESPALDO_TUTORIAL = 'bajada-tutorial-respaldo';
  var MARCA = 'bajada-sesion';   // en sessionStorage: la ventana ya estaba abierta (es una recarga)
  var BASE = 'bajada-base';      // en sessionStorage: {id, firma} de cómo estaba el trabajo al abrirlo o al guardarlo
  var GLOBALES = [INDICE, RESPALDO_TUTORIAL, 'bajada-fmt', 'bajada-dec', 'bajada-uni', 'bajada-lineas', 'bajada-angulos', 'bajada-calc-lista',
    'bajada-ntrip',    // el caster NTRIP (con su contraseña, si la recuerdan) no va en los respaldos de trabajos
    'bajada-version-vista', 'bajada-version-omitida'];   // la última versión cuyas Novedades se vieron y la que no se quiso bajar

  function esDelTrabajo(k) { return !!k && k.indexOf('bajada') === 0 && GLOBALES.indexOf(k) < 0 && k.indexOf(PREFIJO) !== 0; }
  function clavesDelTrabajo(ls) {
    var r = [];
    for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (esDelTrabajo(k)) r.push(k); }
    return r.sort();
  }
  /** Copia de las claves del trabajo abierto, en orden (para comparar). */
  function foto(ls) { var f = {}; clavesDelTrabajo(ls).forEach(function (k) { f[k] = ls.getItem(k); }); return f; }
  function igual(a, b) {
    var ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
    if (ka.join('\n') !== kb.join('\n')) return false;
    return ka.every(function (k) { return a[k] === b[k]; });
  }
  function contarPuntos(f) {
    // un LandXML con solo superficie, eje o predios también es trabajo (cuenta como 1)
    try { var l = JSON.parse(f['bajada-v1'] || 'null'); return l && !l.sample && l.pts ? l.pts.length || (l.landxml ? 1 : 0) : 0; } catch (e) { return 0; }
  }
  // ¿algo escrito? (un número, un texto, una casilla marcada); los formularios vacíos no cuentan
  function conDatos(v) {
    if (v == null || v === false || v === '') return false;
    if (typeof v === 'number' || v === true) return true;
    if (typeof v === 'string') { try { var j = JSON.parse(v); if (j !== null && typeof j === 'object') return conDatos(j); } catch (e) { /* texto */ } return v.trim() !== ''; }
    if (Array.isArray(v)) return v.some(conDatos);
    return Object.keys(v).some(function (k) { return conDatos(v[k]); });
  }
  /** ¿El trabajo abierto tiene algo? (puntos de verdad o algo escrito en Cálculos) */
  function hayAlgo(f) {
    if (contarPuntos(f) > 0) return true;
    return Object.keys(f).some(function (k) { return k !== 'bajada-v1' && conDatos(f[k]); });
  }
  /**
   * El índice de trabajos solo con lo que la app escribe, cada cosa de su tipo: id corto de letras y números, nombre
   * como texto, puntos como número, fechas como texto y guardado sí/no. Lo demás se tira. Así un índice que llegó
   * por otro lado (la mudanza de la dirección vieja, un almacenamiento alterado) no mete HTML en la lista de trabajos
   * (seguridad/vulnerabilidades.md, V2). null si no es un índice.
   */
  function limpiarIndice(ix) {
    if (!ix || typeof ix !== 'object' || !Array.isArray(ix.lista)) return null;
    var texto = function (v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; };
    var vistos = Object.create(null);
    var lista = ix.lista.filter(function (t) {
      if (!t || typeof t.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(t.id) || vistos[t.id]) return false;
      return (vistos[t.id] = true);
    }).map(function (t) {
      var n = Number(t.puntos);
      return { id: t.id, nombre: texto(t.nombre, 200) || 'Trabajo', creado: texto(t.creado, 40), cambiado: texto(t.cambiado, 40),
        puntos: Number.isFinite(n) && n > 0 ? Math.floor(n) : 0, guardado: t.guardado === true };
    });
    var actual = typeof ix.actual === 'string' && vistos[ix.actual] ? ix.actual : null;
    // la versión del índice se queda como venía: uno viejo (sin v: 2) todavía tiene que pasar por migrar()
    return { v: ix.v === 2 ? 2 : 1, actual: actual, lista: lista };
  }
  function leerIndice(ls) { try { return limpiarIndice(JSON.parse(ls.getItem(INDICE) || 'null')); } catch (e) { return null; } }
  function nuevoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function ahora() { return new Date().toISOString(); }
  function nombreBase(archivo) { return String(archivo || '').replace(/\.[^.]+$/, '').trim() || 'Trabajo'; }

  /** Las versiones anteriores guardaban solas: lo que haya abierto se vuelve un trabajo guardado (no se pierde nada). */
  function migrar(ls) {
    var ix = leerIndice(ls);
    if (ix && ix.v === 2) return ix;
    var f = foto(ls), lista = ix && ix.lista ? ix.lista : [];
    if (ls.getItem(RESPALDO_TUTORIAL) != null) {
      // viendo el ejemplo del tutorial: lo que se guarda es lo de antes del ejemplo, no el ejemplo
      var copia = {}; try { copia = JSON.parse(ls.getItem(RESPALDO_TUTORIAL) || '{}'); } catch (e) { copia = {}; }
      f = {}; Object.keys(copia).sort().forEach(function (k) { if (esDelTrabajo(k)) f[k] = copia[k]; });
    }
    lista.forEach(function (t) { t.guardado = true; });
    var act = lista.filter(function (t) { return ix && t.id === ix.actual; })[0];
    if (hayAlgo(f)) {
      if (!act) {
        var lib = null; try { lib = JSON.parse(f['bajada-v1'] || 'null'); } catch (e) { lib = null; }
        act = { id: nuevoId(), nombre: lib && lib.name && !lib.sample ? nombreBase(lib.name) : 'Trabajo 1', creado: ahora() };
        lista.push(act);
      }
      act.cambiado = ahora(); act.puntos = contarPuntos(f); act.guardado = true;
      ls.setItem(PREFIJO + act.id, JSON.stringify(f));
    } else if (act) {
      lista = lista.filter(function (t) { return t !== act; });   // abierto y vacío: no hay nada que guardar
      act = null;
    }
    ix = { v: 2, actual: act ? act.id : null, lista: lista };
    ls.setItem(INDICE, JSON.stringify(ix));
    return ix;
  }

  /** Quita el ejemplo del tutorial (regresa lo de antes del tutorial), como "Terminar". */
  function quitarEjemplo(ls) {
    var copia = {}; try { copia = JSON.parse(ls.getItem(RESPALDO_TUTORIAL) || '{}'); } catch (e) { copia = {}; }
    clavesDelTrabajo(ls).forEach(function (k) { ls.removeItem(k); });
    Object.keys(copia).forEach(function (k) { if (esDelTrabajo(k)) ls.setItem(k, copia[k]); });
    ls.removeItem(RESPALDO_TUTORIAL);
  }

  /**
   * Al abrir la página. Si es una ventana nueva (no una recarga), la app empieza en blanco: el trabajo que estaba
   * abierto se queda en la lista solo si se había guardado; lo que no se guardó se quita.
   * @returns {boolean} true si se dejó en blanco
   */
  function abrir(ls, ss, esTelefono) {
    var nueva = !ss.getItem(MARCA);
    ss.setItem(MARCA, '1');
    if (ls.getItem(RESPALDO_TUTORIAL) != null && nueva && !esTelefono) quitarEjemplo(ls);
    var ix = migrar(ls);
    if (!nueva || esTelefono) return false;
    if (ix.actual) {
      var act = ix.lista.filter(function (t) { return t.id === ix.actual; })[0];
      if (act && !act.guardado) ix.lista = ix.lista.filter(function (t) { return t !== act; });
    }
    clavesDelTrabajo(ls).forEach(function (k) { ls.removeItem(k); });
    ix.actual = null;
    ls.setItem(INDICE, JSON.stringify(ix));
    return true;
  }

  // firma corta de una foto (cyrb53), para no guardar copias grandes en la memoria de la ventana
  function firma(f) {
    var t = JSON.stringify(Object.keys(f).sort().map(function (k) { return [k, f[k]]; }));
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + '-' + (h1 >>> 0).toString(36);
  }
  /**
   * Anota cómo está el trabajo ahora como "sin cambios": al terminar de abrir la página (las pestañas de Cálculos ya
   * pusieron sus valores de inicio, como la fecha de hoy) y al guardar. Al recargar no se vuelve a anotar.
   */
  function marcarBase(ls, ss, forzar) {
    var ix = leerIndice(ls), b = null;
    if (!ix || !ix.actual) return;
    try { b = JSON.parse(ss.getItem(BASE) || 'null'); } catch (e) { b = null; }
    if (!forzar && b && b.id === ix.actual) return;
    ss.setItem(BASE, JSON.stringify({ id: ix.actual, firma: firma(foto(ls)) }));
  }
  /** ¿Hay cambios sin guardar en el trabajo abierto? (ss: la memoria de la ventana, si se tiene) */
  function sinGuardar(ls, ss) {
    var ix = leerIndice(ls), f = foto(ls), b = null;
    try { b = ss ? JSON.parse(ss.getItem(BASE) || 'null') : null; } catch (e) { b = null; }
    if (b && ix && b.id === ix.actual) return firma(f) !== b.firma;
    var copia = ix && ix.actual ? ls.getItem(PREFIJO + ix.actual) : null;
    if (copia == null) return hayAlgo(f);
    var guardada = {}; try { guardada = JSON.parse(copia); } catch (e) { guardada = {}; }
    return !igual(f, guardada);
  }

  /** En el navegador: arranca la sesión y avisa al cerrar la ventana con cambios sin guardar. */
  function conectar(w) {
    var telefono = !!w.Estacion, propia = false;
    var ls = null, ss = null, primeraVez = false;
    try {
      ls = w.localStorage; ss = w.sessionStorage;
      // antes de que la app escriba nada: ¿hay algo de TopoPuntos en este navegador? (las Novedades lo usan)
      primeraVez = true;
      for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (k && k.indexOf('bajada') === 0) { primeraVez = false; break; } }
      abrir(ls, ss, telefono);
    } catch (e) { ls = null; primeraVez = false; /* sin almacenamiento */ }
    var api = {
      primeraVez: primeraVez,   // la app nunca se había abierto en este navegador (o se borraron sus datos)
      INDICE: INDICE, PREFIJO: PREFIJO, RESPALDO_TUTORIAL: RESPALDO_TUTORIAL, GLOBALES: GLOBALES,
      esDelTrabajo: esDelTrabajo, contarPuntos: contarPuntos, hayAlgo: hayAlgo, nombreBase: nombreBase, limpiarIndice: limpiarIndice,
      clavesDelTrabajo: function () { return clavesDelTrabajo(ls); },
      foto: function () { return foto(ls); },
      sinGuardar: function () { try { return !!ls && sinGuardar(ls, ss); } catch (e) { return false; } },
      // lo de ahora queda como "sin cambios" (al guardar)
      guardado: function () { try { if (ls) marcarBase(ls, ss, true); } catch (e) { /* nada */ } },
      // la app va a recargar la página por su cuenta (cambiar de trabajo, terminar el tutorial…): no preguntar
      sinPreguntar: function () { propia = true; }
    };
    if (w.addEventListener) w.addEventListener('load', function () { setTimeout(function () { try { if (ls) marcarBase(ls, ss, false); } catch (e) { /* nada */ } }, 0); });
    if (w.addEventListener && !telefono) {
      w.addEventListener('beforeunload', function (e) {
        if (propia || !ls || ls.getItem(RESPALDO_TUTORIAL) != null || !api.sinGuardar()) return;
        e.preventDefault(); e.returnValue = '';   // el navegador muestra su propio aviso ("¿Salir del sitio?")
      });
    }
    return api;
  }

  return { abrir: abrir, migrar: migrar, sinGuardar: sinGuardar, marcarBase: marcarBase, hayAlgo: hayAlgo, foto: foto, conectar: conectar,
    limpiarIndice: limpiarIndice,
    INDICE: INDICE, PREFIJO: PREFIJO, RESPALDO_TUTORIAL: RESPALDO_TUTORIAL, MARCA: MARCA };
});
