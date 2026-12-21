/*
 * Movimiento: transiciones cortas y discretas, como las de Material Design 3 (Google) y las apps del sistema.
 *   Lo que entra:   cubic-bezier(.05, .7, .1, 1) ("emphasized decelerate"), 200–250 ms.
 *   Cambios chicos: cubic-bezier(.2, 0, 0, 1) ("standard"), 100–150 ms.
 * Si el sistema pide reducir el movimiento (prefers-reduced-motion; en Windows, "Efectos de animación" apagado), nada
 * se desliza ni late: las cosas solo aparecen con un desvanecido corto, como recomiendan Apple y Google.
 *
 *   - Botones y casillas: el fondo y el borde cambian suave y el botón se hunde un poco al tocarlo.
 *   - Cálculos: el cálculo que se abre entra suave; en el teléfono, de la lista al cálculo se desliza a la izquierda
 *     y al regresar, a la derecha.
 *   - Resultados: el recuadro aparece suave la primera vez (no en cada tecla, mientras se escribe).
 *   - Teléfono: al tocar la barra de abajo, la parte nueva entra del lado donde está su botón (View Transitions API;
 *     sin ella, cambia sin animación). La barra se queda quieta.
 *   - "Del croquis": el borde del croquis late suave mientras espera el punto.
 *
 * window.Movimiento.transicion(fn, direccion) cambia la pantalla con fn() dentro de una transición de vista
 * ('adelante' | 'atras'). OJO: fn() corre un cuadro después; úsese solo cuando nada espera el cambio de inmediato.
 */
(function () {
  'use strict';
  var ENTRA = 'cubic-bezier(.05,.7,.1,1)', NORMAL = 'cubic-bezier(.2,0,0,1)';
  var reducir = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  var css = document.createElement('style');
  // button,.btn con la misma fuerza que en index.html (que solo pone borde y fondo): este va después y lo completa
  css.textContent = 'button,.btn{transition:background-color .15s ' + NORMAL + ',border-color .15s ' + NORMAL + ',box-shadow .15s ' + NORMAL +
      ',transform .1s ' + NORMAL + '}' +
    ':where(select,input,textarea,.calc-item){transition:background-color .15s ' + NORMAL + ',border-color .15s ' + NORMAL + ',box-shadow .15s ' + NORMAL + '}' +
    ':where(tbody tr){transition:background-color .12s ' + NORMAL + '}' +
    'body.eligiendo-punto #plot{outline:2px solid var(--hot);outline-offset:-2px}' +
    '.mov-nav{view-transition-name:mov-nav}' +
    '@keyframes movAparece{from{opacity:0}}' +
    '@media (prefers-reduced-motion:no-preference){' +
      'button:not(:disabled):active,.btn:active{transform:scale(.97)}' +
      '.calc-item:not(:disabled):active,.mov-nav button:active{transform:scale(.985)}' +
      'body.eligiendo-punto #plot{animation:movEspera 1.6s ease-in-out infinite}' +
      '@keyframes movEspera{50%{outline-color:transparent}}' +
      // teléfono: la parte nueva entra del lado de su botón; la barra de abajo no se mueve
      '::view-transition-old(root),::view-transition-new(root){animation-duration:.24s;animation-timing-function:' + ENTRA + '}' +
      'html[data-mov=adelante]::view-transition-old(root){animation-name:movSaleIzq}' +
      'html[data-mov=adelante]::view-transition-new(root){animation-name:movEntraDer}' +
      'html[data-mov=atras]::view-transition-old(root){animation-name:movSaleDer}' +
      'html[data-mov=atras]::view-transition-new(root){animation-name:movEntraIzq}' +
      '@keyframes movSaleIzq{to{opacity:0;transform:translateX(-24px)}}@keyframes movEntraDer{from{opacity:0;transform:translateX(24px)}}' +
      '@keyframes movSaleDer{to{opacity:0;transform:translateX(24px)}}@keyframes movEntraIzq{from{opacity:0;transform:translateX(-24px)}}' +
    '}' +
    // con menos movimiento: avisos y ventanas solo se desvanecen; el cambio de parte es un fundido corto
    '@media (prefers-reduced-motion:reduce){' +
      '.toast,[role=dialog][aria-modal=true].panel,.conv-fondo,.nov-fondo,.descargas-fondo,.trabajos-pregunta,html.velo-nativo body::after{animation:movAparece .15s ease-out}' +
      '::view-transition-old(root),::view-transition-new(root){animation-duration:.15s}' +
    '}';
  document.head.appendChild(css);

  /** Anima la entrada de un elemento (Web Animations: no deja clases ni estilos puestos). */
  function entrar(el, desde, ms) {
    if (!el || document.hidden || !el.animate || !el.getClientRects().length) return;
    var mover = !reducir.matches; // con menos movimiento, solo se desvanece
    try {
      el.animate([{ opacity: 0, transform: mover ? desde : 'none' }, { opacity: 1, transform: 'none' }], { duration: mover ? ms || 220 : 150, easing: ENTRA });
    } catch (e) { /* nada */ }
  }
  function telefono() { return !!(window.Movil && window.Movil.activo()); }

  function transicion(fn, direccion) {
    if (document.hidden || !document.startViewTransition) { fn(); return; }
    var html = document.documentElement;
    html.setAttribute('data-mov', reducir.matches ? '' : direccion || '');
    try {
      document.startViewTransition(fn).finished.then(fin, fin);
    } catch (e) { fin(); fn(); }
    function fin() { html.removeAttribute('data-mov'); }
  }

  // Cálculos: el que se abre entra; en el teléfono, la lista regresa desde la izquierda
  document.addEventListener('calc:abierto', function (e) {
    var panel = document.getElementById('panel-' + e.detail);
    entrar(panel, telefono() ? 'translateX(24px)' : 'translateY(6px)', 240);
  });
  function vigilarCalc() {
    var calc = document.getElementById('calc');
    if (!calc || !window.MutationObserver) return false;
    var abierto = calc.classList.contains('abierto');
    new MutationObserver(function (lista) {
      lista.forEach(function (m) {
        if (m.type === 'attributes') {
          if (m.target !== calc) return;
          var ahora = calc.classList.contains('abierto');
          if (abierto && !ahora && telefono()) entrar(calc.querySelector('.calc-nav'), 'translateX(-24px)', 240);
          abierto = ahora;
          return;
        }
        // un resultado que aparece (no uno que se pone al día mientras se escribe)
        var antes = Array.prototype.some.call(m.removedNodes, function (n) { return n.nodeType === 1 && n.classList.contains('resultado'); });
        if (antes) return;
        Array.prototype.forEach.call(m.addedNodes, function (n) {
          if (n.nodeType === 1 && n.classList.contains('resultado')) entrar(n, 'translateY(4px)', 200);
        });
      });
    }).observe(calc, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
    return true;
  }
  if (!vigilarCalc()) document.addEventListener('DOMContentLoaded', vigilarCalc);

  window.Movimiento = { transicion: transicion, entrar: entrar };
})();
