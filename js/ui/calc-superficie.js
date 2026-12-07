/* Menú Cálculos · pestaña Superficie (solo interfaz; las fórmulas están en js/cogo/superficie.js)
   TIN con los puntos de la libreta, curvas de nivel, volúmenes y DXF de curvas para AutoCAD/Civil 3D. */
(function () {
  'use strict';
  var U = window.CalcUI, C = window.COGO, S = C.superficie;
  var $ = U.$, f3 = U.f3, esc = U.esc;
  var CLAVE = 'bajada-superficie';
  var CAMPOS = ['supFuente', 'supFuente2', 'supLista', 'supQuiebre', 'supMax', 'supInt', 'supMaes', 'supVerTin', 'supVol', 'supElev', 'supLista2', 'supPaso', 'supDxfTin'];

  // Ejemplo (para el tutorial): el predio de ejemplo con curvas a cada 0.5 m y volumen contra 521.500.
  var EJEMPLO = { supLista: '', supMax: '', supInt: '0.5', supMaes: '2', supVerTin: true, supVol: 'elevacion', supElev: '521.5', supDxfTin: false };

  function m2(v) { return v.toLocaleString('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); }
  function m3(v) { return v.toLocaleString('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' m³'; }

  U.registrar({
    id: 'superficie',
    titulo: 'Superficie',
    html:
      U.nota('Arma la superficie del terreno (red de triángulos o TIN, como en Civil 3D) con los puntos de la libreta que tienen elevación, ' +
        'traza las <b>curvas de nivel</b> y calcula <b>volúmenes</b> de corte y relleno. Las curvas se guardan en DXF para AutoCAD o Civil 3D. ' +
        'Si abriste un LandXML con superficie (de Civil 3D, por ejemplo), también puedes usar esa, con sus mismos triángulos.') +
      '<div class="calc-pts">' +
        '<fieldset><legend>Superficie</legend>' +
          '<div class="setup wide sup-de-archivo"><label>Superficie<select id="supFuente"></select></label></div>' +
          '<div class="setup wide sup-lib"><label>Puntos (vacío = todos los que tienen elevación)<input id="supLista" autocomplete="off" placeholder="1-250  ·  vacío"></label></div>' +
          '<div class="setup sup-lib" style="margin-top:8px">' +
            '<label>Líneas de quiebre<select id="supQuiebre"><option value="">Ninguna</option><option value="codigos">Las líneas por código (B, E, C)</option></select></label>' +
            '<label>Largo máximo de lado (m, opcional)<input id="supMax" inputmode="decimal" placeholder="Ej. 50"></label>' +
          '</div>' +
          '<p class="datos-leidos sup-lib" style="margin-top:8px">Las líneas de quiebre (bordos, cunetas, pie y hombro de talud) son orillas que los triángulos no cruzan, ' +
            'así las curvas quiebran donde quiebra el terreno. Se toman de las líneas por código, igual que en el croquis y el DXF; ' +
            'los de inicio, fin y cierre se ajustan en "Líneas por código", junto al croquis. Desmarca los códigos que no son quiebre (por ejemplo, los de terreno natural).</p>' +
          '<div id="supCodigos" class="sup-lib" style="display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:6px"></div>' +
          '<p class="datos-leidos sup-lib" style="margin-top:8px">El largo máximo quita los triángulos largos que se forman en las orillas entre puntos lejanos (igual que en Civil 3D).</p>' +
          '<div id="supLeido"></div></fieldset>' +
        '<fieldset><legend>Curvas de nivel</legend><div class="setup">' +
          '<label>Intervalo (m)<input id="supInt" inputmode="decimal" placeholder="1"></label>' +
          '<label>Maestra cada (curvas)<input id="supMaes" inputmode="numeric" placeholder="5"></label>' +
          '<label class="inline" style="align-self:end"><input type="checkbox" id="supVerTin"> Ver los triángulos</label>' +
          '<label class="inline" style="align-self:end"><input type="checkbox" id="supDxfTin"> Triángulos también en el DXF</label>' +
        '</div></fieldset>' +
      '</div>' +
      '<fieldset class="calc-wide"><legend>Volumen</legend><div class="setup">' +
        '<label>Calcular<select id="supVol"><option value="">No calcular volumen</option><option value="elevacion">Contra una elevación (nivel de desplante, plataforma)</option>' +
          '<option value="superficie">Contra otra superficie (terreno contra proyecto)</option></select></label>' +
        '<label class="sup-elev">Elevación de referencia (m)<input id="supElev" inputmode="decimal" placeholder="Ej. 521.500"></label>' +
        '<label class="sup-sup sup-de-archivo">Superficie de proyecto<select id="supFuente2"></select></label>' +
        '<label class="sup-sup sup-lib2">Puntos de la superficie de proyecto<input id="supLista2" autocomplete="off" placeholder="300-420"></label>' +
        '<label class="sup-sup">Tamaño de la cuadrícula (m)<input id="supPaso" inputmode="decimal" placeholder="0.5"></label>' +
      '</div><p class="datos-leidos sup-elev" style="margin-top:8px">Corte = terreno por arriba de la elevación; relleno = hueco por debajo. Se calcula exacto en cada triángulo.</p>' +
      '<p class="datos-leidos sup-sup" style="margin-top:8px">La superficie de arriba (Puntos) es el terreno natural y esta, el proyecto. Corte donde el proyecto queda abajo del terreno; relleno donde queda arriba. ' +
        'Se mide en el centro de cada celda de la cuadrícula, solo donde se enciman las dos superficies: una cuadrícula más fina da más exactitud.</p></fieldset>' +
      '<div id="supRes" aria-live="polite"></div>',
    iniciar: function () {
      var ultimo = null, espera = null, fuera = []; // fuera: códigos de línea que NO son quiebre

      function guardar() {
        var d = {};
        CAMPOS.forEach(function (id) { var el = $('#' + id); d[id] = el.type === 'checkbox' ? el.checked : el.value; });
        d.supFuera = fuera;
        try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin espacio */ }
      }
      function cargar(d) {
        CAMPOS.forEach(function (id) {
          var el = $('#' + id), v = d[id];
          if (el.type === 'checkbox') el.checked = !!v;
          else if (el.tagName === 'SELECT') { el.setAttribute('data-guardado', v || ''); el.value = v || ''; if (el.selectedIndex < 0) el.selectedIndex = 0; }
          else el.value = v || '';
        });
        fuera = Array.isArray(d.supFuera) ? d.supFuera.slice() : [];
      }
      function puntosDe(texto) {
        var todos = U.puntos();
        if (!String(texto || '').trim()) return { puntos: todos, faltantes: [] };
        var porNombre = {}; todos.forEach(function (p) { porNombre[String(p.p)] = p; });
        var r = C.cuadro.leerListaVertices(texto, Object.keys(porNombre));
        return { puntos: r.lista.map(function (k) { return porNombre[k]; }), faltantes: r.faltantes };
      }
      /* superficies del LandXML abierto (js/lectores/landxml.js): opciones de "Superficie" y "Superficie de proyecto" */
      function archivo() { var lx = window.Bajada && window.Bajada.landxml && window.Bajada.landxml(); return lx && lx.superficies.length ? lx.superficies : []; }
      function opciones() {
        var lista = archivo();
        [['supFuente', 'Los puntos de la libreta'], ['supFuente2', 'Puntos de la libreta (escribe cuáles)']].forEach(function (x) {
          var sel = $('#' + x[0]), antes = sel.value || sel.getAttribute('data-guardado') || '';
          sel.innerHTML = '<option value="">' + x[1] + '</option>' + lista.map(function (s, i) {
            return '<option value="lx:' + i + '">Del archivo: ' + esc(s.nombre) + ' (' + s.caras.length + ' triángulos)</option>';
          }).join('');
          sel.value = antes; if (sel.selectedIndex < 0) sel.selectedIndex = 0;
        });
        document.querySelectorAll('#panel-superficie .sup-de-archivo').forEach(function (el) { el.hidden = !lista.length || (el.classList.contains('sup-sup') && $('#supVol').value !== 'superficie'); });
      }
      function deArchivo(valor) {
        var m = /^lx:(\d+)$/.exec(valor || ''), s = m && archivo()[+m[1]];
        if (!s) return null;
        var t = S.desdeTin(s.puntos, s.caras);
        t.nombre = s.nombre; t.invisibles = s.invisibles;
        return t;
      }
      function num(id, omision) { var t = $('#' + id).value.trim(); if (!t) return omision; var v = U.leerNumero(t); return v; }

      /* ---------- dibujo ---------- */
      function dibujo(sup, curvas, verTin) {
        var W = 900, H = 560, pad = 24;
        var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        sup.pts.forEach(function (p) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
        var s = Math.min((W - 2 * pad) / Math.max(maxX - minX, 1e-6), (H - 2 * pad) / Math.max(maxY - minY, 1e-6));
        var ox = (W - (maxX - minX) * s) / 2, oy = (H - (maxY - minY) * s) / 2;
        var X = function (x) { return (ox + (x - minX) * s).toFixed(1); }, Y = function (y) { return (oy + (maxY - y) * s).toFixed(1); };
        var out = '';
        if (verTin) {
          out += '<path style="fill:none;stroke:var(--line);stroke-width:.6" d="' + sup.tri.map(function (t) {
            var A = sup.pts[t[0]], B = sup.pts[t[1]], Cc = sup.pts[t[2]];
            return 'M' + X(A.x) + ' ' + Y(A.y) + 'L' + X(B.x) + ' ' + Y(B.y) + 'L' + X(Cc.x) + ' ' + Y(Cc.y) + 'Z';
          }).join('') + '"/>';
        }
        var linea = function (c) {
          return 'M' + c.puntos.map(function (p) { return X(p.e - sup.o.e) + ' ' + Y(p.n - sup.o.n); }).join('L') + (c.cerrada ? 'Z' : '');
        };
        if (sup.quiebres.aristas.length) {
          out += '<path style="fill:none;stroke:var(--ink);stroke-width:1.2;stroke-dasharray:6 3;opacity:.8" d="' + sup.quiebres.aristas.map(function (a) {
            return 'M' + X(sup.pts[a[0]].x) + ' ' + Y(sup.pts[a[0]].y) + 'L' + X(sup.pts[a[1]].x) + ' ' + Y(sup.pts[a[1]].y);
          }).join('') + '"/>';
        }
        out += '<path style="fill:none;stroke:var(--res);stroke-width:.8;opacity:.75" d="' + curvas.filter(function (c) { return !c.maestra; }).map(linea).join('') + '"/>';
        out += '<path style="fill:none;stroke:var(--res-strong);stroke-width:1.8" d="' + curvas.filter(function (c) { return c.maestra; }).map(linea).join('') + '"/>';
        // etiquetas de las maestras (una por curva, a la mitad)
        curvas.forEach(function (c) {
          if (!c.maestra || c.puntos.length < 2) return;
          var p = c.puntos[Math.floor(c.puntos.length / 2)];
          out += '<text class="pol-lbl" x="' + X(p.e - sup.o.e) + '" y="' + Y(p.n - sup.o.n) + '" text-anchor="middle" style="font-size:12px">' + esc(S.formatoElevacion(c.elevacion)) + '</text>';
        });
        if (sup.pts.length <= 3000) {
          out += sup.pts.map(function (p) { return '<circle cx="' + X(p.x) + '" cy="' + Y(p.y) + '" r="1.8" style="fill:var(--ink)"/>'; }).join('');
        }
        out += '<g transform="translate(' + (W - 18) + ',16)"><path class="pol-norte" d="M0 0 L6 16 L0 12 L-6 16 Z"/><text class="pol-lbl" x="0" y="28" text-anchor="middle">N</text></g>';
        return '<figure style="margin:0"><svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;background:var(--surface);border:1px solid var(--line);border-radius:8px" role="img" aria-label="Curvas de nivel">' +
          out + '</svg><figcaption class="hint" style="margin-top:6px">Curvas maestras en trazo grueso con su elevación; las secundarias, delgadas.' + (verTin ? ' En gris, los triángulos de la superficie.' : '') + (sup.quiebres.aristas.length ? ' Punteadas, las líneas de quiebre.' : '') + '</figcaption></figure>';
      }

      /* ---------- cálculo ---------- */
      function programar() { clearTimeout(espera); espera = setTimeout(calcular, 250); }
      function calcular() {
        guardar();
        ultimo = null;
        var caja = $('#supRes'), modo = $('#supVol').value;
        document.querySelectorAll('#panel-superficie .sup-elev').forEach(function (el) { el.hidden = modo !== 'elevacion'; });
        document.querySelectorAll('#panel-superficie .sup-sup').forEach(function (el) { el.hidden = modo !== 'superficie'; });
        opciones();
        var fuente = $('#supFuente').value, delArchivo = !!fuente;
        document.querySelectorAll('#panel-superficie .sup-lib').forEach(function (el) { el.hidden = delArchivo; });
        document.querySelectorAll('#panel-superficie .sup-lib2').forEach(function (el) { el.hidden = modo !== 'superficie' || !!$('#supFuente2').value; });
        var L1 = delArchivo ? { puntos: [], faltantes: [] } : puntosDe($('#supLista').value);
        if (L1.faltantes.length) { $('#supLeido').innerHTML = U.nota('No están en la libreta: ' + esc(L1.faltantes.slice(0, 10).join(', ')) + '.', true); caja.innerHTML = ''; return; }
        var maxLado = num('supMax', NaN), intervalo = num('supInt', 1), cada = num('supMaes', 5);
        // líneas de quiebre: las líneas por código de la libreta, pasadas a los puntos de esta superficie
        var quiebres = [], conCodigos = $('#supQuiebre').value === 'codigos';
        $('#supCodigos').innerHTML = '';
        if (conCodigos && !delArchivo && window.Lineas && window.Lineas.todas) {
          var libreta = U.puntos(), pos = new Map(), lineas = window.Lineas.todas(libreta), porCodigo = {};
          lineas.forEach(function (l) { porCodigo[l.codigo] = (porCodigo[l.codigo] || 0) + 1; });
          $('#supCodigos').innerHTML = Object.keys(porCodigo).map(function (c) {
            return '<label class="inline"><input type="checkbox" data-cod="' + esc(c) + '"' + (fuera.indexOf(c) < 0 ? ' checked' : '') + '> ' +
              esc(c) + ' <small>(' + porCodigo[c] + (porCodigo[c] === 1 ? ' línea' : ' líneas') + ')</small></label>';
          }).join('');
          L1.puntos.forEach(function (p, i) { pos.set(p, i); });
          lineas.filter(function (l) { return fuera.indexOf(l.codigo) < 0; }).forEach(function (l) {
            var idx = (l.cerrada ? l.indices.concat([l.indices[0]]) : l.indices).map(function (i) { var k = pos.get(libreta[i]); return k == null ? -1 : k; });
            quiebres.push(idx);
          });
        }
        var sup, curvas;
        try {
          if (delArchivo) { sup = deArchivo(fuente); if (!sup) throw new Error('Esa superficie ya no está: abre otra vez el LandXML o elige los puntos de la libreta.'); }
          else sup = S.triangular(L1.puntos, { maxLado: maxLado, quiebres: quiebres });
          curvas = S.curvasDeNivel(sup, { intervalo: intervalo, maestraCada: cada });
        } catch (e) { $('#supLeido').innerHTML = ''; caja.innerHTML = U.nota(esc(e.message), true); return; }
        U.compartir('superficie', sup);   // la usan Perfil y secciones
        var avisos = [];
        if (sup.duplicados.length) avisos.push('Puntos en el mismo lugar que otro (no se usaron): ' + sup.duplicados.slice(0, 8).join(', ') + (sup.duplicados.length > 8 ? '…' : '') + '.');
        var q = sup.quiebres;
        if (q.cruces.length) avisos.push('Líneas de quiebre que cruzan otra sin un punto en común (no se usaron esos tramos): ' + q.cruces.slice(0, 6).join(', ') + (q.cruces.length > 6 ? '…' : '') + '. Pon un punto donde se cruzan.');
        if (conCodigos && !delArchivo && !quiebres.length) avisos.push($('#supCodigos').innerHTML ? 'No hay ningún código marcado como línea de quiebre.' : 'No hay líneas por código en la libreta: revisa los códigos en "Líneas por código", junto al croquis.');
        if (delArchivo) $('#supLeido').innerHTML = U.leido('Superficie «' + esc(sup.nombre) + '» del archivo, con sus mismos triángulos: ' + sup.pts.length + ' puntos, ' + sup.tri.length + ' triángulos' +
          (sup.invisibles ? ' · ' + sup.invisibles + ' caras ocultas en el archivo (no entran)' : '') + (sup.omitidas ? ' · ' + sup.omitidas + ' caras que no se pudieron usar' : ''));
        else $('#supLeido').innerHTML = U.leido(sup.pts.length + ' puntos con elevación' + (sup.sinElevacion ? ' · ' + sup.sinElevacion + ' sin elevación (no entran)' : '') +
          (quiebres.length ? ' · ' + quiebres.length + (quiebres.length === 1 ? ' línea' : ' líneas') + ' de quiebre (' + q.segmentos + ' tramos' + (q.omitidos ? ', ' + q.omitidos + ' omitidos por puntos fuera de la superficie' : '') + ')' : '') +
          (sup.quitados ? ' · ' + sup.quitados + ' triángulos quitados por largo' : ''));

        var ar = S.areas(sup), zmin = Infinity, zmax = -Infinity;
        sup.pts.forEach(function (p) { zmin = Math.min(zmin, p.z); zmax = Math.max(zmax, p.z); });

        // volumen
        var vol = null, volTxt = '';
        if (modo === 'elevacion') {
          var E = num('supElev', NaN);
          if (Number.isFinite(E)) { vol = S.volumenContraElevacion(sup, E); volTxt = 'contra la elevación ' + f3(E); }
          else avisos.push('Para el volumen escribe la elevación de referencia.');
        } else if (modo === 'superficie') {
          var L2 = puntosDe($('#supLista2').value), paso = num('supPaso', 0.5), sup2a = deArchivo($('#supFuente2').value);
          if (sup2a) {
            vol = S.volumenEntreSuperficies(sup, sup2a, paso);
            volTxt = 'entre «' + (sup.nombre || 'terreno') + '» y «' + sup2a.nombre + '», cuadrícula de ' + paso + ' m';
            if (!vol.celdas) avisos.push('Las dos superficies no se enciman: no hay dónde medir volumen.');
          } else if (!$('#supLista2').value.trim()) avisos.push('Para el volumen escribe los puntos de la superficie de proyecto (y en "Puntos", arriba, los del terreno).');
          else if (L2.faltantes.length) avisos.push('No están en la libreta: ' + L2.faltantes.slice(0, 10).join(', ') + '.');
          else if (!delArchivo && !$('#supLista').value.trim()) avisos.push('Para comparar dos superficies escribe arriba, en "Puntos", cuáles son del terreno; si quedan todos, el proyecto también entra en el terreno.');
          else {
            try {
              var sup2 = S.triangular(L2.puntos, { maxLado: maxLado });
              vol = S.volumenEntreSuperficies(sup, sup2, paso);
              volTxt = 'entre terreno y proyecto, cuadrícula de ' + paso + ' m';
              if (!vol.celdas) avisos.push('Las dos superficies no se enciman: no hay dónde medir volumen.');
            } catch (e) { avisos.push(e.message); }
          }
        }
        ultimo = { sup: sup, curvas: curvas, vol: vol, volTxt: volTxt, ar: ar, zmin: zmin, zmax: zmax, modo: modo };

        var maestras = curvas.filter(function (c) { return c.maestra; }).length;
        var principales = '', secundarias =
          U.celda('Elevación mínima', f3(zmin)) + U.celda('Elevación máxima', f3(zmax)) +
          U.celda('Área en planta', m2(ar.planta) + ' m²<small>' + (ar.planta / 10000).toFixed(4) + ' ha</small>') +
          U.celda('Área inclinada', m2(ar.inclinada) + ' m²') +
          U.celda('Triángulos', String(sup.tri.length)) +
          U.celda('Curvas', curvas.length + '<small>' + maestras + ' maestras · cada ' + S.formatoElevacion(intervalo) + ' m</small>');
        if (vol) {
          principales = U.celda('Corte', m3(vol.corte), 'big') + U.celda('Relleno', m3(vol.relleno), 'big') +
            U.celda(modo === 'elevacion' ? 'Corte − relleno' : 'Relleno − corte', m3(vol.neto) + '<small>sobre ' + m2(vol.area) + ' m²</small>', 'big');
        } else {
          principales = U.celda('Área en planta', m2(ar.planta) + ' m²', 'big') + U.celda('Desnivel', f3(zmax - zmin) + ' m', 'big') + U.celda('Curvas de nivel', String(curvas.length), 'big');
        }
        caja.innerHTML = U.resultado({
          titulo: 'Resultado · ' + (sup.nombre ? 'superficie «' + esc(sup.nombre) + '»' : 'superficie') + ' con ' + sup.pts.length + ' puntos' + (vol ? ' · volumen ' + volTxt : ''),
          boton: '<span class="actions"><button type="button" id="supCopiar">Copiar resultados</button><button type="button" id="supDxf">Guardar DXF de curvas (.zip)</button></span>',
          nota: avisos.join(' '),
          principales: principales,
          secundarias: secundarias,
          extra: dibujo(sup, curvas, $('#supVerTin').checked)
        });
        $('#supCopiar').addEventListener('click', copiar);
        $('#supDxf').addEventListener('click', guardarDxf);
      }

      function copiar() {
        if (!ultimo) return;
        var r = ultimo, t = 'Superficie\t' + r.sup.pts.length + ' puntos, ' + r.sup.tri.length + ' triangulos' +
          '\nElevacion minima\t' + f3(r.zmin) + '\nElevacion maxima\t' + f3(r.zmax) +
          '\nArea en planta (m2)\t' + r.ar.planta.toFixed(3) + '\nArea inclinada (m2)\t' + r.ar.inclinada.toFixed(3) + '\nCurvas\t' + r.curvas.length;
        if (r.vol) t += '\n\nVolumen ' + r.volTxt + '\nCorte (m3)\t' + r.vol.corte.toFixed(3) + '\nRelleno (m3)\t' + r.vol.relleno.toFixed(3) + '\nNeto (m3)\t' + r.vol.neto.toFixed(3) + '\nArea medida (m2)\t' + r.vol.area.toFixed(3);
        U.copiar(t);
      }
      function guardarDxf() {
        if (!ultimo) return;
        var r = ultimo, ext = Math.max(r.sup.pts.reduce(function (m, p) { return Math.max(m, Math.abs(p.x), Math.abs(p.y)); }, 1), 1);
        var g = S.dxfSuperficie(r.sup, r.curvas, { conTin: $('#supDxfTin').checked, alturaTexto: +(ext / 150).toFixed(3) || 0.5 });
        var dxf = ['0', 'SECTION', '2', 'ENTITIES'].concat(g, ['0', 'ENDSEC', '0', 'EOF']).join('\r\n') + '\r\n';
        window.Bajada.guardarZip('curvas_de_nivel_dxf.zip', 'curvas_de_nivel.dxf', dxf);
      }

      /* ---------- eventos ---------- */
      CAMPOS.forEach(function (id) {
        var el = $('#' + id);
        if (id === 'supDxfTin') { el.addEventListener('change', guardar); return; } // solo cambia el DXF
        el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', programar);
      });
      $('#supCodigos').addEventListener('change', function (ev) {
        var c = ev.target.getAttribute('data-cod'); if (c == null) return;
        fuera = fuera.filter(function (x) { return x !== c; });
        if (!ev.target.checked) fuera.push(c);
        programar();
      });
      document.addEventListener('bajada:puntos', function () { if (!$('#panel-superficie').hidden) programar(); });
      // al abrir la pestaña se recalcula con la libreta de ese momento
      var tab = document.getElementById('tab-superficie');
      if (tab) tab.addEventListener('click', function () { setTimeout(calcular, 0); });

      U.ejemplos = U.ejemplos || {};
      U.ejemplos.superficie = function () { cargar(EJEMPLO); calcular(); };

      var g = null;
      try { g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { g = null; }
      cargar(g || { supInt: '1', supMaes: '5' });
      calcular();
    }
  });
})();
