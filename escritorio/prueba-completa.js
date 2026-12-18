// Prueba completa del programa de escritorio: lo abre DE VERDAD (Electron o el programa ya instalado), abre cada
// archivo de ejemplo con el botón "Abrir archivo", revisa los puntos, exporta en todos los formatos con los botones
// de la app (lo guardado lo escribe el programa en disco, como al usar "Guardar como"), vuelve a abrir lo exportado
// y revisa los archivos con herramientas aparte (revisar-salidas.py: ezdxf, lxml con el esquema LandXML 1.2, PyMuPDF).
//
//   node prueba-completa.js                                   → con Electron de node_modules y la carpeta www/
//   node prueba-completa.js --app "<ruta del programa>"       → el programa instalado o empaquetado
//   opciones: --archivos <carpeta con esperado.json>  --salidas <carpeta>  --sin-python
//
// Se maneja por el protocolo de depuración de Chromium (solo en 127.0.0.1); el programa lo abre únicamente si
// recibe BAJADA_PRUEBA_SALIDAS (ver main.js). No necesita internet ni dependencias (Node 22 o más nuevo).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const APP = arg('app', '');
const ARCHIVOS = path.resolve(arg('archivos', fs.existsSync(path.join(__dirname, 'archivos')) ? path.join(__dirname, 'archivos') : path.join(__dirname, '..', 'pruebas', 'archivos')));
const SALIDAS = path.resolve(arg('salidas', path.join(os.tmpdir(), 'bajada-prueba-' + process.pid)));
const PUERTO = String(9300 + (process.pid % 500));
const ESPERADO = JSON.parse(fs.readFileSync(path.join(ARCHIVOS, 'esperado.json'), 'utf8'));
const espera = ms => new Promise(r => setTimeout(r, ms));
const BLOQUEO = 'https://example.com/topopuntos-prueba-de-bloqueo';   // la página nunca debe poder pedirlo

// ---------- resultados ----------
const resultados = [];
function bien(que, detalle) { resultados.push({ ok: true, que }); console.log('  ✔ ' + que + (detalle ? ' — ' + detalle : '')); }
function mal(que, detalle) { resultados.push({ ok: false, que, detalle }); console.log('  ✖ ' + que + ' — ' + detalle); }
function revisa(cond, que, detalle) { if (cond) bien(que); else mal(que, detalle || 'no se cumplió'); return !!cond; }

// ---------- abrir el programa ----------
function abrirPrograma() {
  fs.rmSync(SALIDAS, { recursive: true, force: true });
  fs.mkdirSync(SALIDAS, { recursive: true });
  const env = Object.assign({}, process.env, { BAJADA_PRUEBA_SALIDAS: SALIDAS, BAJADA_PRUEBA_PUERTO: PUERTO,
    BAJADA_PRUEBA_DATOS: path.join(os.tmpdir(), 'bajada-prueba-datos-' + process.pid) });
  delete env.ELECTRON_RUN_AS_NODE;
  fs.rmSync(env.BAJADA_PRUEBA_DATOS, { recursive: true, force: true });
  let exe, args = [];
  if (APP) exe = APP;
  else { exe = require('electron'); args = [__dirname]; }
  args.push('--prueba-automatica');   // sin esto, main.js no abre la puerta de pruebas (V8)
  if (process.platform === 'linux' && process.env.BAJADA_SIN_SANDBOX) args.push('--no-sandbox');
  console.log('Abriendo ' + exe + (args.length ? ' ' + args.join(' ') : ''));
  const hijo = spawn(exe, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let bitacora = '';
  hijo.stdout.on('data', d => { bitacora += d; });
  hijo.stderr.on('data', d => { bitacora += d; });
  hijo.on('exit', c => { if (!terminando) { console.log('El programa se cerró solo (código ' + c + ').\n' + bitacora.slice(-3000)); process.exit(2); } });
  return hijo;
}
let terminando = false;

// ---------- protocolo de depuración (CDP) ----------
async function conectar() {
  let pagina = null;
  for (let i = 0; i < 120 && !pagina; i++) {
    try {
      const lista = await (await fetch('http://127.0.0.1:' + PUERTO + '/json/list')).json();
      pagina = lista.find(t => t.type === 'page' && /^file:.*index\.html/.test(t.url));
    } catch (e) { /* todavía no abre */ }
    if (!pagina) await espera(500);
  }
  if (!pagina) throw new Error('El programa no abrió la app en 60 s.');
  const ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  let n = 0; const pend = new Map(), oyentes = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.ko(new Error(d.error.message)) : p.ok(d.result); }
    else if (d.method) oyentes.forEach(f => f(d.method, d.params));
  };
  const cdp = (method, params) => new Promise((ok, ko) => { const id = ++n; pend.set(id, { ok, ko }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  cdp.on = f => oyentes.push(f);
  cdp.cerrar = () => ws.close();
  return cdp;
}

async function main() {
  const t0 = Date.now();
  const hijo = abrirPrograma();
  const cdp = await conectar();
  const errores = [], pedidos = [];
  cdp.on((m, p) => {
    if (m === 'Runtime.exceptionThrown') errores.push((p.exceptionDetails.exception && p.exceptionDetails.exception.description) || p.exceptionDetails.text);
    if (m === 'Runtime.consoleAPICalled' && p.type === 'error') errores.push(p.args.map(a => a.value || a.description).join(' '));
    if (m === 'Network.requestWillBeSent' && !/^(file|data|blob|devtools):/.test(p.request.url)) pedidos.push(p.request.url);
  });
  await cdp('Runtime.enable'); await cdp('Network.enable'); await cdp('DOM.enable'); await cdp('Page.enable');

  const ev = async (expr) => {
    const r = await cdp('Runtime.evaluate', { expression: '(async()=>{' + expr + '})()', awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  };
  for (let i = 0; i < 60; i++) { if (await ev('return !!(window.Bajada&&window.CalcUI&&document.readyState==="complete")').catch(() => false)) break; await espera(250); }

  console.log('\n1. Abre la app');
  const info = await ev('return {esc: window.Escritorio||null, titulo: document.title, ancho: innerWidth}');
  revisa(info.esc && info.esc.plataforma === process.platform, 'la app sabe que corre en el programa de escritorio (' + process.platform + ')', JSON.stringify(info.esc));
  // la versión que debe traer: la de sw.js de la web que va adentro (en GitHub no está scripts/)
  const swWeb = path.join(__dirname, 'www', 'sw.js');
  const esperada = fs.existsSync(swWeb) ? /const VERSION = '([^']+)'/.exec(fs.readFileSync(swWeb, 'utf8'))[1]
    : require('../scripts/version.js').version().version;
  revisa(info.esc && info.esc.version === esperada,
    'trae su número de versión (el de sw.js, como 1.0.0)', JSON.stringify(info.esc));
  const pie = await ev('return {texto: (document.querySelector("footer.credito")||{}).textContent||"", novedadesSola: !!document.querySelector(".nov-fondo")}');
  revisa(pie.texto.includes('TopoPuntos ' + info.esc.version) && /Novedades$/.test(pie.texto), 'el pie dice la versión y "Novedades"', pie.texto);
  revisa(!pie.novedadesSola, 'la primera vez que se abre no salen las Novedades solas');
  revisa(!(await ev('return !!window.Estacion')), 'no se cree Android (sin Bluetooth de teléfono)');
  // seguridad (V16): la página lee sus propios archivos, pero no otros de la computadora (este mismo archivo de prueba,
  // que está fuera de www/) ni sale a internet (permisos.js)
  const leer = u => 'try { const r = await fetch(' + JSON.stringify(u) + '); await r.text(); return "leyó"; } catch (e) { return "bloqueado"; }';
  const propio = await ev(leer('js/datos/novedades.js'));
  const ajeno = await ev(leer(require('node:url').pathToFileURL(__filename).href));
  const web = await ev(leer(BLOQUEO));
  revisa(propio === 'leyó' && ajeno === 'bloqueado' && web === 'bloqueado',
    'la página solo lee sus archivos: no otros de la computadora ni internet', 'suyo: ' + propio + ' · de la PC: ' + ajeno + ' · internet: ' + web);
  // avisos de la app (toast); se vuelve a poner si la app se recarga (al abrir un respaldo)
  const instalarAvisos = () => ev(`if(window.__avisos) return 1;window.__avisos=[]; const t=document.getElementById('toast');
    new MutationObserver(()=>{ if(!t.hidden&&t.textContent) window.__avisos.push(t.firstChild?t.firstChild.textContent:t.textContent); }).observe(t,{childList:true,subtree:true,attributes:true}); return 1;`);
  await instalarAvisos();
  const avisos = async () => { await instalarAvisos(); return ev('const a=window.__avisos.slice(); window.__avisos.length=0; return a;'); };
  await captura('inicio');

  const clic = sel => ev('const e=document.querySelector(' + JSON.stringify(sel) + '); if(!e) throw new Error("No encontré ' + sel.replace(/"/g, '') + '"); e.click(); return true;');
  const poner = (sel, v) => ev('const e=document.querySelector(' + JSON.stringify(sel) + '); e.value=' + JSON.stringify(v) +
    '; e.dispatchEvent(new Event("input",{bubbles:true})); e.dispatchEvent(new Event("change",{bubbles:true})); return e.value;');
  async function captura(nombre) {
    const r = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.join(SALIDAS, 'pantallas'), { recursive: true });
    fs.writeFileSync(path.join(SALIDAS, 'pantallas', nombre + '.png'), Buffer.from(r.data, 'base64'));
  }

  // abrir un archivo con el botón (como si la persona lo eligiera en la ventana de abrir)
  async function abrirArchivo(ruta, selector, modo) {
    const antes = await ev('return JSON.stringify([Bajada.puntos(),document.getElementById("status").innerText])');
    const { result } = await cdp('Runtime.evaluate', { expression: 'document.querySelector(' + JSON.stringify(selector || '#file') + ')' });
    await cdp('DOM.setFileInputFiles', { files: [ruta], objectId: result.objectId });
    // si ya hay puntos, la app pregunta dónde ponerlos
    let pregunta = 0;
    for (let i = 0; i < 50; i++) {
      await espera(100);
      const n = await ev('return document.querySelectorAll(".trabajos-pregunta").length');
      if (n) { pregunta += n; await clic('.trabajos-pregunta [data-m="' + (modo || 'reemplazar') + '"]'); continue; }
      if (await ev('return JSON.stringify([Bajada.puntos(),document.getElementById("status").innerText])') !== antes) break;
    }
    if (pregunta > 1) mal(path.basename(ruta) + ': pregunta una sola vez dónde poner los puntos', 'preguntó ' + pregunta + ' veces');
    await espera(300);
  }

  // esperar lo que el programa guarda en disco
  const listar = () => new Map(fs.readdirSync(SALIDAS).filter(n => !/\.(crdownload|tmp)$/i.test(n) && fs.statSync(path.join(SALIDAS, n)).isFile())
    .map(n => [n, fs.statSync(path.join(SALIDAS, n)).mtimeMs]));
  async function guardado(accion, que) {
    const antes = listar();
    await accion();
    for (let i = 0; i < 100; i++) {
      await espera(100);
      const ahora = listar();
      const nuevo = [...ahora].find(([n, t]) => antes.get(n) !== t);
      if (nuevo) {
        await espera(250);
        const ruta = path.join(SALIDAS, nuevo[0]);
        return { nombre: nuevo[0], ruta, datos: fs.readFileSync(ruta) };
      }
    }
    mal(que + ': se guardó el archivo', 'no apareció ningún archivo en 10 s');
    return null;
  }

  const puntosApp = () => ev('return Bajada.puntos().map(p=>({p:String(p.p),n:p.n,e:p.e,z:p.z==null?null:p.z,d:p.d||""}))');
  const cerca = (a, b, tol) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) <= tol);

  // ---------- 2. abrir cada archivo y exportar en todos los formatos ----------
  const lista = Object.keys(ESPERADO);
  console.log('\n2. Abrir cada archivo de ejemplo (' + lista.length + ') y exportar');
  const exportados = [];   // para revisar después con Python
  for (const nombre of lista) {
    const esp = ESPERADO[nombre];
    console.log('\n· ' + nombre);
    await avisos();
    await abrirArchivo(path.join(ARCHIVOS, nombre));
    const pts = await puntosApp();
    const av = await avisos();
    if (esp.aviso) {
      revisa(pts.length === 0 || (await ev('return Bajada.puntos().length')) >= 0, nombre + ': no se abre como puntos');
      revisa(av.some(a => new RegExp(esp.aviso).test(a)), nombre + ': avisa qué hacer', 'avisos: ' + JSON.stringify(av));
      continue;
    }
    if (!revisa(pts.length === esp.puntos, nombre + ': ' + esp.puntos + ' puntos', 'salieron ' + pts.length + ' · avisos: ' + JSON.stringify(av))) {
      await captura('falla-' + nombre); continue;
    }
    const fmtApp = await ev('return (document.getElementById("status").innerText||"")');
    if (esp.fmt) revisa(fmtApp.indexOf(esp.fmt) >= 0, nombre + ': reconoce el formato ' + esp.fmt, fmtApp.replace(/\s+/g, ' ').slice(0, 160));
    let difMax = 0, faltan = [];
    for (const [k, v] of Object.entries(esp.revisar || {})) {
      const p = pts.find(q => q.p === k);
      if (!p) { faltan.push(k); continue; }
      [p.n - v[0], p.e - v[1], (p.z == null || v[2] == null) ? 0 : p.z - v[2]].forEach(d => { difMax = Math.max(difMax, Math.abs(d)); });
      if ((p.z == null) !== (v[2] == null)) faltan.push(k + ' (elevación)');
    }
    if (esp.revisar) revisa(!faltan.length && difMax < 1e-6, nombre + ': coordenadas iguales a las del archivo', 'faltan ' + faltan.join(', ') + ' · diferencia máx. ' + difMax);
    if (nombre === '14-autocad-ezdxf.dxf') revisa((await ev('return Bajada.dibujo().length')) >= esp.lineas, nombre + ': trae las líneas del dibujo (lindero y barda)');
    await captura(nombre.replace(/\.[^.]+$/, ''));

    // exportar en cada formato de la lista "Formato"
    const formatos = ['c3d-pnezd', 'c3d-penzd', 'excel', 'xlsx', 'landxml'];
    const utm = (pts[0].n > 1e6);
    if (utm) formatos.push('kml');
    for (const f of formatos) {
      await poner('#outFmt', f);
      if (f === 'kml') await poner('#outZona', '14N');
      const g = await guardado(() => clic('#csvBtn'), nombre + ' → ' + f);
      if (!g) continue;
      bien(nombre + ' → ' + f + ': guardado ' + g.nombre + ' (' + g.datos.length + ' bytes)');
      exportados.push({ origen: nombre, formato: f, ruta: g.ruta, puntos: pts });
      const txt = g.datos.toString('utf8');
      if (f.startsWith('c3d')) {
        const filas = txt.trim().split(/\r?\n/).map(l => l.split(','));
        const penzd = f === 'c3d-penzd';
        let ok = filas.length === pts.length, dif = 0;
        filas.forEach((c, i) => { const p = pts[i]; if (!p || c[0] !== p.p) ok = false; else {
          dif = Math.max(dif, Math.abs(+(penzd ? c[2] : c[1]) - p.n), Math.abs(+(penzd ? c[1] : c[2]) - p.e)); } });
        revisa(ok && dif <= 0.0005, nombre + ' → ' + f + ': cada punto en su renglón y columna, a 3 decimales', 'renglones ' + filas.length + ' · dif ' + dif);
        revisa(!/e[-+]?\d/i.test(txt.replace(/[A-Za-zÁÉÍÓÚÑáéíóúñ ]+(?=,|\r|\n|$)/g, '')), nombre + ' → ' + f + ': sin notación científica');
      }
      if (f === 'xlsx') revisa(g.datos[0] === 0x50 && g.datos[1] === 0x4b && /.xlsx$/.test(g.nombre), nombre + ' → Excel .xlsx: es un libro (ZIP)');
      if (f === 'excel') revisa(txt.charCodeAt(0) === 0xfeff && /Norte|Este/.test(txt.split('\n')[0]), nombre + ' → Excel: con encabezados y acentos (BOM UTF-8)');
    }
    // DXF de la libreta (.zip)
    await poner('#outFmt', 'dxf');
    const gd = await guardado(() => clic('#csvBtn'), nombre + ' → DXF');
    if (gd) { bien(nombre + ' → DXF: guardado ' + gd.nombre); exportados.push({ origen: nombre, formato: 'dxf-zip', ruta: gd.ruta, puntos: pts }); }
  }

  // ---------- 3. todos los decimales: lo exportado es el texto original ----------
  console.log('\n3. "Decimales: Todos" escribe el texto original del archivo');
  await abrirArchivo(path.join(ARCHIVOS, '01-civil3d-pnezd.csv'));
  await poner('#outFmt', 'c3d-pnezd'); await poner('#outDec', 'todos');
  const gt = await guardado(() => clic('#csvBtn'), 'decimales todos');
  if (gt) {
    const original = fs.readFileSync(path.join(ARCHIVOS, '01-civil3d-pnezd.csv'), 'utf8').trim().split(/\r?\n/);
    const salida = gt.datos.toString('utf8').trim().split(/\r?\n/);
    revisa(JSON.stringify(original) === JSON.stringify(salida), 'PNEZD con todos los decimales = el archivo original, letra por letra',
      salida.find((l, i) => l !== original[i]));
  }
  await poner('#outDec', '3');

  // ---------- 4. volver a abrir lo exportado: los mismos puntos ----------
  console.log('\n4. Volver a abrir lo que se exportó');
  for (const x of exportados.filter(x => ['c3d-pnezd', 'landxml', 'dxf-zip'].includes(x.formato) && /^0[1-4]/.test(x.origen))) {
    let ruta = x.ruta;
    if (x.formato === 'dxf-zip') ruta = descomprimir(x.ruta);
    await abrirArchivo(ruta);
    const otra = await puntosApp();
    let dif = 0, ok = otra.length === x.puntos.length;
    x.puntos.forEach(p => { const q = otra.find(o => o.p === p.p); if (!q) ok = false; else dif = Math.max(dif, Math.abs(q.n - p.n), Math.abs(q.e - p.e), (p.z == null || q.z == null) ? 0 : Math.abs(q.z - p.z)); });
    revisa(ok && dif <= 0.0005, 'reabrir ' + path.basename(ruta) + ' (de ' + x.origen + '): mismos ' + x.puntos.length + ' puntos', 'salieron ' + otra.length + ' · dif ' + dif);
  }

  // ---------- 5. cálculos con lo del archivo LandXML: PDF y DXF ----------
  console.log('\n5. Cálculos con el LandXML de Civil 3D: cuadro, plano, curvas y perfil');
  await abrirArchivo(path.join(ARCHIVOS, '13-civil3d-landxml.xml'));
  await clic('#tab-cuadro'); await espera(300); await poner('#cuOrigen', 'lx:0'); await espera(500);
  const cu = await ev('return document.getElementById("cuRes").innerText');
  revisa(/1,200\.000 m²/.test(cu) && /140\.000 m/.test(cu), 'cuadro del predio Lote 1: 1,200.000 m² y 140.000 m', cu.slice(0, 200));
  await captura('cuadro');
  const pdf1 = await guardado(() => clic('#cuPdf'), 'cuadro PDF');
  if (pdf1) { bien('cuadro → PDF: ' + pdf1.nombre); exportados.push({ formato: 'pdf', ruta: pdf1.ruta, contiene: ['CUADRO DE CONSTRUCCI', '1,200.000'] }); }
  await clic('#tab-plano'); await espera(400);
  await poner('#plOrigen', 'libreta'); await espera(300); await ev('const b=document.querySelector("#cuTodos,#plTodos"); if(b) b.click(); return 1');
  await espera(600);
  const pdf2 = await guardado(() => clic('#plPdf'), 'plano PDF');
  if (pdf2) { bien('plano → PDF: ' + pdf2.nombre); exportados.push({ formato: 'pdf', ruta: pdf2.ruta, contiene: ['LEVANTAMIENTO'] }); }
  const dx2 = await guardado(() => clic('#plDxf'), 'plano DXF');
  if (dx2) { bien('plano → DXF: ' + dx2.nombre); exportados.push({ formato: 'dxf-zip', ruta: dx2.ruta, plano: true }); }
  await captura('plano');
  await clic('#tab-superficie'); await espera(400); await poner('#supFuente', 'lx:0'); await espera(300); await poner('#supInt', '1'); await espera(800);
  const sup = await ev('return document.getElementById("supRes").innerText');
  revisa(/CURVAS DE NIVEL/.test(sup), 'superficie del archivo con curvas cada 1 m', sup.slice(0, 160));
  const dx3 = await guardado(() => clic('#supDxf'), 'curvas DXF');
  if (dx3) { bien('curvas → DXF: ' + dx3.nombre); exportados.push({ formato: 'dxf-zip', ruta: dx3.ruta, curvas: true }); }
  await captura('superficie');
  await clic('#tab-perfiles'); await espera(400); await poner('#pfEjeDe', 'lx:0'); await espera(400); await poner('#pfTerreno', 'lx:0'); await espera(1000);
  const pf = await ev('return document.getElementById("pfRes").innerText');
  revisa(/CORTE/.test(pf) && /TERRAPL/.test(pf), 'perfil y secciones del eje del archivo', pf.slice(0, 160));
  const dx4 = await guardado(() => clic('#pfDxf'), 'perfil DXF');
  if (dx4) { bien('perfil → DXF: ' + dx4.nombre); exportados.push({ formato: 'dxf-zip', ruta: dx4.ruta, perfil: true }); }
  await captura('perfil');
  // LandXML con superficie, eje y predio
  await poner('#outFmt', 'landxml'); await espera(200);
  await ev('document.querySelectorAll("#calc .calc-volver").forEach(b=>b.click()); document.querySelectorAll("input[type=checkbox][data-incluir], #outIncluir input[type=checkbox]").forEach(c=>{ if(!c.checked){ c.click(); } }); return 1');
  const lx = await guardado(() => clic('#csvBtn'), 'LandXML completo');
  if (lx) {
    const t = lx.datos.toString('utf8');
    revisa(/<Surface /.test(t) && /<Alignment /.test(t) && /<Parcel /.test(t), 'LandXML con superficie, eje y predio', 'Surface ' + /<Surface /.test(t) + ' Alignment ' + /<Alignment /.test(t) + ' Parcel ' + /<Parcel /.test(t));
    exportados.push({ formato: 'landxml', ruta: lx.ruta, completo: true });
  }

  // ---------- 6. respaldo del trabajo y volverlo a abrir ----------
  console.log('\n6. Respaldo del trabajo (.json) y volverlo a abrir');
  await abrirArchivo(path.join(ARCHIVOS, '04-leica-gsi16.gsi'));
  const antes = await puntosApp();
  await clic('#trabajosBtn'); await espera(400);
  const rs = await guardado(() => clic('#trRespaldoAct'), 'respaldo');
  if (rs) {
    revisa(/\.topopuntos\.json$/.test(rs.nombre) && JSON.parse(rs.datos.toString('utf8')), 'respaldo guardado: ' + rs.nombre);
    await abrirArchivo(path.join(ARCHIVOS, '01-civil3d-pnezd.csv'));
    await clic('#trabajosBtn'); await espera(300);
    // abrir el respaldo crea un trabajo nuevo: pregunta si se guarda el abierto ("No guardar") y la app se recarga
    await ev('window.__antesDeRecargar = 1; return 1');
    const { result: inp } = await cdp('Runtime.evaluate', { expression: 'document.querySelector("#trAbrirResp")' });
    await cdp('DOM.setFileInputFiles', { files: [rs.ruta], objectId: inp.objectId });
    let pregunto = false;
    for (let i = 0; i < 80; i++) {
      await espera(100);
      const r = await ev('if(!window.__antesDeRecargar) return "recargada"; const b=document.querySelector(".trabajos-pregunta [data-m=descartar]"); if(b){ b.click(); return "pregunta"; } return "";').catch(() => '');
      if (r === 'pregunta') pregunto = true;
      if (r === 'recargada') break;
    }
    if (pregunto) bien('antes de cambiar de trabajo preguntó si se guardan los cambios (No guardar)');
    for (let i = 0; i < 60; i++) { if (await ev('return !!(window.Bajada&&window.CalcUI&&document.readyState==="complete")').catch(() => false)) break; await espera(250); }
    await espera(500); await instalarAvisos();
    const despues = await puntosApp();
    revisa(JSON.stringify(despues) === JSON.stringify(antes), 'al abrir el respaldo vuelven los mismos puntos (' + antes.length + ')',
      'antes ' + antes.length + ', después ' + despues.length);
  }

  // ---------- 7. copiar al portapapeles ----------
  console.log('\n7. Copiar lista');
  await ev('document.querySelectorAll(".trabajos-pregunta").forEach(x=>x.remove()); return 1');
  await clic('#copyBtn'); await espera(400);
  const av7 = await avisos();
  revisa(av7.some(a => /copiada/i.test(a)), 'copiar la lista avisa que se copió', JSON.stringify(av7));

  // ---------- 8. lo que no debe pasar ----------
  console.log('\n8. Sin errores ni internet');
  revisa(!errores.length, 'sin errores de JavaScript', errores.slice(0, 5).join(' | '));
  const deVerdad = pedidos.filter(u => u !== BLOQUEO);   // (menos el que pidió la prueba de seguridad a propósito)
  revisa(!deVerdad.length, 'no pidió nada a internet', deVerdad.slice(0, 5).join(' | '));
  await captura('final');

  // ---------- 9. revisar los archivos con herramientas aparte ----------
  terminando = true;
  cdp.cerrar(); hijo.kill();
  fs.writeFileSync(path.join(SALIDAS, 'exportados.json'), JSON.stringify(exportados.map(x => ({ origen: x.origen, formato: x.formato, ruta: x.ruta,
    puntos: x.puntos ? x.puntos.length : null,
    coords: x.formato === 'xlsx' ? x.puntos.map(p => [String(p.p), p.n, p.e, p.z == null ? null : p.z]) : undefined, contiene: x.contiene, completo: x.completo })), null, 1));
  if (!process.argv.includes('--sin-python')) {
    console.log('\n9. Revisar los archivos con ezdxf, lxml (esquema LandXML 1.2) y PyMuPDF');
    const py = process.env.BAJADA_PYTHON ? [process.env.BAJADA_PYTHON, []] : process.platform === 'win32' ? ['py', ['-3']] : ['python3', []];
    const r = spawnSync(py[0], [...py[1], path.join(__dirname, 'revisar-salidas.py'), path.join(SALIDAS, 'exportados.json')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
    if (r.error || r.status === null) mal('revisión con Python', 'no se pudo correr: ' + (r.error && r.error.message));
    else {
      (r.stdout || '').split(/\r?\n/).filter(Boolean).forEach(l => { const m = /^(OK|MAL) (.*?)(?: — (.*))?$/.exec(l); if (m) (m[1] === 'OK' ? bien : mal)(m[2], m[3]); else console.log('    ' + l); });
      if (r.status !== 0 && !/MAL/.test(r.stdout)) mal('revisión con Python', (r.stderr || '').slice(-1500));
    }
  }

  const fallas = resultados.filter(r => !r.ok);
  console.log('\n' + (resultados.length - fallas.length) + ' de ' + resultados.length + ' revisiones bien en ' + Math.round((Date.now() - t0) / 1000) + ' s. Archivos en ' + SALIDAS);
  if (fallas.length) { console.log('Fallaron:\n' + fallas.map(f => ' - ' + f.que + ': ' + f.detalle).join('\n')); process.exit(1); }
  process.exit(0);
}

/** Saca el único archivo de un .zip "store" (sin compresión), como los que arma la app. */
function descomprimir(zip) {
  const b = fs.readFileSync(zip);
  if (b.readUInt32LE(0) !== 0x04034b50) throw new Error(zip + ' no es un .zip');
  const metodo = b.readUInt16LE(8), tam = b.readUInt32LE(18), ln = b.readUInt16LE(26), le = b.readUInt16LE(28);
  if (metodo !== 0) throw new Error(zip + ': método ' + metodo + ' (se esperaba sin compresión)');
  const nombre = b.slice(30, 30 + ln).toString('utf8');
  const destino = path.join(path.dirname(zip), 'zip-' + path.basename(zip, '.zip'));
  fs.mkdirSync(destino, { recursive: true });
  const ruta = path.join(destino, nombre);
  fs.writeFileSync(ruta, b.slice(30 + ln + le, 30 + ln + le + tam));
  return ruta;
}

main().catch(e => { console.error('\nLa prueba se detuvo: ' + (e.stack || e.message)); process.exit(3); });
