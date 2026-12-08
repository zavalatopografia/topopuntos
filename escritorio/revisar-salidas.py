# Revisa con herramientas que NO son de la app los archivos que guardó la prueba completa (prueba-completa.js):
#   DXF      → ezdxf: lo abre y lo audita (errores de estructura), cuenta puntos y líneas
#   LandXML  → lxml: lo valida contra el esquema oficial LandXML 1.2 (LandXML-1.2.xsd) y cuenta los CgPoint
#   KML      → lxml: XML bien formado, un Placemark por punto, latitud y longitud dentro de rango
#   PDF      → PyMuPDF: lo abre, cuenta páginas, busca textos y guarda la primera página en PNG para verla
# Escribe un renglón por revisión: "OK <qué>" o "MAL <qué> — <por qué>".
#   py -3 revisar-salidas.py <exportados.json>          (pip install ezdxf lxml pymupdf)
import json, os, sys, zipfile, warnings
warnings.filterwarnings('ignore')

lista = json.load(open(sys.argv[1], encoding='utf-8'))
aqui = os.path.dirname(os.path.abspath(__file__))
fallas = 0

def res(ok, que, por=''):
    global fallas
    if not ok: fallas += 1
    print(('OK ' if ok else 'MAL ') + que + ('' if ok or not por else ' — ' + str(por)), flush=True)

try:
    import ezdxf
    from ezdxf import recover
except ImportError:
    ezdxf = None
try:
    from lxml import etree
except ImportError:
    etree = None
try:
    import openpyxl
except ImportError:
    openpyxl = None
try:
    import pymupdf
except ImportError:
    try:
        import fitz as pymupdf
    except ImportError:
        pymupdf = None

for falta, nombre in ((ezdxf, 'ezdxf'), (etree, 'lxml'), (pymupdf, 'pymupdf'), (openpyxl, 'openpyxl')):
    res(falta is not None, 'herramienta ' + nombre + ' instalada', 'pip install ' + nombre)

esquema = etree.XMLSchema(etree.parse(os.path.join(aqui, 'LandXML-1.2.xsd'))) if etree else None
NS = '{http://www.landxml.org/schema/LandXML-1.2}'

for x in lista:
    ruta, f = x['ruta'], x['formato']
    nombre = os.path.basename(ruta) + (' (de ' + x['origen'] + ')' if x.get('origen') else '')
    try:
        if f == 'dxf-zip' and ezdxf:
            with zipfile.ZipFile(ruta) as z:
                dentro = z.namelist()
                res(len(dentro) == 1 and dentro[0].lower().endswith('.dxf'), nombre + ': el .zip trae un .dxf', dentro)
                destino = os.path.join(os.path.dirname(ruta), 'py-' + os.path.basename(ruta)[:-4])
                z.extractall(destino)
            dxf = os.path.join(destino, dentro[0])
            doc, auditor = recover.readfile(dxf)
            errores = [str(e.message) for e in auditor.errors]
            res(not errores, nombre + ': ezdxf lo abre sin errores (' + doc.dxfversion + ')', '; '.join(errores[:5]))
            msp = doc.modelspace()
            cuenta = {}
            for e in msp: cuenta[e.dxftype()] = cuenta.get(e.dxftype(), 0) + 1
            if x.get('puntos'):
                res(cuenta.get('POINT', 0) == x['puntos'], nombre + ': un POINT por punto (' + str(x['puntos']) + ')', cuenta)
            else:
                lineas = sum(cuenta.get(k, 0) for k in ('LINE', 'LWPOLYLINE', 'POLYLINE', 'ARC'))
                res(lineas > 0, nombre + ': trae dibujo (' + ', '.join(k + ' ' + str(v) for k, v in sorted(cuenta.items())) + ')', cuenta)
        elif f == 'landxml' and etree:
            arbol = etree.parse(ruta)
            ok = esquema.validate(arbol)
            res(ok, nombre + ': válido contra el esquema LandXML 1.2', '; '.join(str(e) for e in list(esquema.error_log)[:3]))
            pts = arbol.findall('.//' + NS + 'CgPoint')
            if x.get('puntos') is not None:
                res(len(pts) == x['puntos'], nombre + ': un CgPoint por punto (' + str(x['puntos']) + ')', len(pts))
            if x.get('completo'):
                res(arbol.find('.//' + NS + 'Surface') is not None and arbol.find('.//' + NS + 'Alignment') is not None
                    and arbol.find('.//' + NS + 'Parcel') is not None, nombre + ': trae Surface, Alignment y Parcel')
        elif f == 'xlsx' and openpyxl:
            ws = openpyxl.load_workbook(ruta).active
            filas = list(ws.iter_rows(values_only=True))
            res(filas and filas[0][:3] == ('Punto', 'Norte', 'Este') and len(filas) == x['puntos'] + 1,
                nombre + ': openpyxl lo abre, con encabezados y un renglón por punto', filas[:1])
            dif, malos = 0, []
            for fila, (p, n, e, z) in zip(filas[1:], x.get('coords') or []):
                if str(fila[0]) != p or not isinstance(fila[1], float) and not isinstance(fila[1], int): malos.append(fila[:2]); continue
                dif = max(dif, abs(fila[1] - n), abs(fila[2] - e), 0 if z is None or fila[3] is None else abs(fila[3] - z))
                if (z is None) != (fila[3] is None): malos.append(fila[:4])
            res(not malos and dif <= 0.0005, nombre + ': números como números, iguales a los de la app (a 3 decimales)', str(malos[:3]) + ' dif ' + str(dif))
        elif f == 'kml' and etree:
            arbol = etree.parse(ruta)
            k = '{http://www.opengis.net/kml/2.2}'
            marcas = arbol.findall('.//' + k + 'Placemark/' + k + 'Point/' + k + 'coordinates')
            res(len(marcas) == x['puntos'], nombre + ': un Placemark por punto (' + str(x['puntos']) + ')', len(marcas))
            malos = [c.text for c in marcas if not (-180 <= float(c.text.split(',')[0]) <= 180 and -90 <= float(c.text.split(',')[1]) <= 90)]
            res(not malos, nombre + ': longitud y latitud en rango', malos[:3])
        elif f == 'pdf' and pymupdf:
            doc = pymupdf.open(ruta)
            texto = ''.join(p.get_text() for p in doc)
            res(doc.page_count >= 1, nombre + ': PyMuPDF lo abre (' + str(doc.page_count) + ' página(s))')
            for t in x.get('contiene') or []:
                res(t in texto, nombre + ': dice «' + t + '»', texto[:200].replace('\n', ' '))
            doc[0].get_pixmap(dpi=80).save(ruta[:-4] + '.png')
        elif f in ('c3d-pnezd', 'c3d-penzd', 'excel'):
            pass   # los CSV ya los revisa prueba-completa.js renglón por renglón
    except Exception as e:
        res(False, nombre + ': se pudo revisar', repr(e))

sys.exit(1 if fallas else 0)
