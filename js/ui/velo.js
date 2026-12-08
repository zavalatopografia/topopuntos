/*
 * Velo · Mientras está abierta una ventana del sistema (elegir archivo, "Guardar como", los menús del programa de
 * escritorio), la app se difumina detrás, igual que con las ventanas propias de la app (Trabajos, Convertir…).
 * Solo pone o quita la clase html.velo-nativo; el estilo está en index.html.
 *
 * Elegir archivo: al tocar un <input type="file"> la ventana del sistema le quita el foco a la página; al cerrarla (con
 * archivo o sin él) el foco regresa y el velo se quita. Si el foco no se va en un momento (no se abrió ninguna
 * ventana, como en algunos teléfonos), se quita solo. El programa de escritorio (main.js) usa window.Velo para sus
 * menús y sus avisos.
 */
(function () {
  'use strict';
  var raiz = document.documentElement, espera = null, sinFoco = false;

  function poner() {
    raiz.classList.add('velo-nativo');
    sinFoco = false;
    clearTimeout(espera);
    // si la página no pierde el foco pronto, no se abrió ninguna ventana: no se deja el velo puesto
    espera = setTimeout(function () { if (!sinFoco && document.hasFocus()) quitar(); }, 900);
  }
  function quitar() {
    clearTimeout(espera); espera = null; sinFoco = false;
    raiz.classList.remove('velo-nativo');
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target;
    if (!el || el.tagName !== 'INPUT' || el.type !== 'file') return;
    // después de que todos lo vean: si alguien lo detuvo (el tutorial bloquea lo que no está resaltado), no se abre nada
    setTimeout(function () { if (!ev.defaultPrevented) poner(); }, 0);
  }, true);
  window.addEventListener('blur', function () { if (raiz.classList.contains('velo-nativo')) sinFoco = true; });
  window.addEventListener('focus', function () { if (raiz.classList.contains('velo-nativo')) quitar(); });
  // al elegir o cancelar en la ventana de archivos
  document.addEventListener('change', function (ev) { if (ev.target && ev.target.type === 'file') quitar(); }, true);
  document.addEventListener('cancel', function (ev) { if (ev.target && ev.target.type === 'file') quitar(); }, true);
  // por si algo se queda: cualquier toque en la página lo quita
  document.addEventListener('pointerdown', function () { if (raiz.classList.contains('velo-nativo')) quitar(); }, true);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && document.hasFocus()) quitar(); });

  window.Velo = {
    /** Para las ventanas y menús que abre el programa de escritorio: quedan hasta que llame quitar(). */
    poner: function () { raiz.classList.add('velo-nativo'); clearTimeout(espera); sinFoco = true; },
    quitar: quitar
  };
})();
