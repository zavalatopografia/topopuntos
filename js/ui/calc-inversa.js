/* Menú Cálculos · pestaña Inversa (solo interfaz; la fórmula está en js/cogo/inversa.js) */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO;
  var $ = U.$, f3 = U.f3;

  U.registrar({
    id: 'inversa',
    titulo: 'Inversa',
    html:
      U.nota('Distancia, rumbo y azimut entre dos puntos. Elígelos de la libreta o escribe sus coordenadas.') +
      '<div class="calc-pts">' + U.campoPunto('invA', 'Desde (A)', true) + U.campoPunto('invB', 'Hasta (B)', true) + '</div>' +
      '<div class="actions"><button type="button" id="invSwap">Invertir A ↔ B</button></div>' +
      '<div id="invRes" aria-live="polite"></div>',
    iniciar: function () {
      var texto = '';
      var A = U.enlazarPunto('invA', calcular), B = U.enlazarPunto('invB', calcular);

      function calcular() {
        var a = A.leer(), b = B.leer(), caja = $('#invRes');
        if (![a.n, a.e, b.n, b.e].every(Number.isFinite)) {
          caja.innerHTML = U.nota('Escribe el Norte y el Este de los dos puntos, o elígelos de la libreta.');
          return;
        }
        var r;
        try { r = C.inversa.inversa(a, b); } catch (e) { caja.innerHTML = U.nota(U.esc(e.message), true); return; }
        if (r.mismoPunto) { caja.innerHTML = U.nota('Los dos puntos tienen las mismas coordenadas: no hay distancia ni rumbo entre ellos.'); return; }
        var rumbo = C.rumboAzimut.formatearRumbo(r.rumbo), az = C.angulos.formatearAngulo(r.azimut);
        var sec = U.celda('Contra-azimut (de B a A)', C.angulos.formatearAngulo(r.contraAzimut)) +
          U.celda('ΔN (Norte)', f3(r.dN)) +
          U.celda('ΔE (Este)', f3(r.dE));
        if (r.dZ !== undefined) {
          sec += U.celda('Desnivel', f3(r.dZ) + ' m') +
            U.celda('Distancia inclinada', f3(r.distanciaInclinada) + ' m') +
            U.celda('Pendiente', r.pendiente.toFixed(3) + ' %');
        }
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · de ' + U.esc(A.nombre('A')) + ' a ' + U.esc(B.nombre('B')),
          boton: '<button type="button" id="invCopy">Copiar</button>',
          principales:
            U.celda('Distancia horizontal', f3(r.distancia) + ' m', 'big') +
            U.celda('Rumbo', rumbo, 'big') +
            U.celda('Azimut', az + '<small>' + r.azimut.toFixed(6) + '°</small>', 'big'),
          secundarias: sec
        });
        texto = 'Inversa del ' + A.nombre('punto A') + ' al ' + B.nombre('punto B') + '\n' +
          'Distancia: ' + f3(r.distancia) + ' m\nRumbo: ' + rumbo + '\nAzimut: ' + az +
          (r.dZ !== undefined ? '\nDesnivel: ' + f3(r.dZ) + ' m' : '');
        $('#invCopy').addEventListener('click', function () { U.copiar(texto); });
      }

      $('#invSwap').addEventListener('click', function () {
        var sa = A.estado(), sb = B.estado();
        A.poner(sb); B.poner(sa); calcular();
      });
      calcular();
    }
  });
})();
