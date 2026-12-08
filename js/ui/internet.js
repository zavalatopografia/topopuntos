/*
 * Opciones que necesitan internet (por ejemplo las correcciones NTRIP del GNSS).
 * Todo lo demás de la app funciona sin señal. Un botón o control que necesita internet lleva el atributo
 * data-internet: con conexión funciona normal; sin conexión se ve en gris y, al tocarlo, avisa que hace falta
 * internet (no se desactiva del todo para que el aviso sí salga).
 * La conexión la dice el navegador (navigator.onLine y los eventos online/offline); en Android, MainActivity
 * la vigila con ConnectivityManager y llama a window.onInternet(true|false).
 * Expone window.Internet = { hay(), revisar() } y el evento 'bajada:internet' (detail: true|false).
 */
(function () {
  'use strict';
  var AVISO = 'Necesitas internet para usar esta opción. Conéctate y vuelve a intentarlo.';
  var hayRed = navigator.onLine !== false;
  // en Android, el teléfono sabe si la red de verdad llega a internet (no solo si hay wifi)
  try { if (window.Estacion && window.Estacion.internet) hayRed = !!window.Estacion.internet(); } catch (e) { /* se queda lo del navegador */ }

  var css = document.createElement('style');
  css.textContent = '[data-internet].sin-internet{opacity:.45;filter:grayscale(1);cursor:not-allowed}' +
    '[data-internet].sin-internet:hover{background:inherit}';
  document.head.appendChild(css);

  function revisar() {
    document.querySelectorAll('[data-internet]').forEach(function (el) {
      el.classList.toggle('sin-internet', !hayRed);
      if (!hayRed) { el.setAttribute('aria-disabled', 'true'); if (!el.title) { el.title = 'Necesita internet'; el.dataset.tituloInternet = '1'; } }
      else { el.removeAttribute('aria-disabled'); if (el.dataset.tituloInternet) { el.title = ''; delete el.dataset.tituloInternet; } }
    });
  }
  function poner(si) {
    si = !!si;
    var cambio = si !== hayRed;
    hayRed = si;
    revisar();
    if (cambio) document.dispatchEvent(new CustomEvent('bajada:internet', { detail: si }));
  }
  // sin conexión, el toque no llega a la opción: solo el aviso
  function detener(ev) {
    if (hayRed) return;
    var el = ev.target && ev.target.closest && ev.target.closest('[data-internet]');
    if (!el) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (ev.type === 'click' && window.Bajada) window.Bajada.aviso(AVISO);
  }
  document.addEventListener('click', detener, true);
  document.addEventListener('change', detener, true);
  window.addEventListener('online', function () { poner(true); });
  window.addEventListener('offline', function () { poner(false); });
  window.onInternet = poner;   // Android (MainActivity.kt)
  // las opciones que aparecen después (por ejemplo el panel GNSS) también se marcan
  new MutationObserver(function (lista) {
    var hay = lista.some(function (m) {
      // las filas de tablas y las opciones de listas nunca llevan opciones con internet (y con libretas grandes son miles)
      return Array.prototype.some.call(m.addedNodes, function (n) { return n.nodeType === 1 && n.tagName !== 'TR' && n.tagName !== 'OPTION' && (n.matches('[data-internet]') || n.querySelector('[data-internet]')); });
    });
    if (hay) revisar();
  }).observe(document.documentElement, { childList: true, subtree: true });
  revisar();

  window.Internet = { hay: function () { return hayRed; }, revisar: revisar, AVISO: AVISO };
})();
