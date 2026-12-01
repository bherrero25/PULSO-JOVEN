"""Importar cuando la base de datos no acepta algún movimiento (Supabase simulado): si una regla de la base de datos
rechaza uno, se guardan todos los demás, la importación termina (saldo incluido) y se dice cuál no se ha guardado, por
qué y el detalle técnico; al volver a subir el archivo no se duplica nada. Con la sesión caducada se para y lo dice."""
from playwright.sync_api import sync_playwright
from comun import Resultado, Supabase, lanzar, pagina, con_sesion, foto, extracto, importar, iso, dmy

res = Resultado('Importar con movimientos que la base de datos no acepta')
REGLA = 'new row for relation "pj_transacciones" violates check constraint "pj_transacciones_medio_check"'
AVISO = '.anadir-cuerpo .aviso-revisar'


def preparar():
    txs = []
    cuentas = [{'id': 'k1', 'user_id': 'u1', 'nombre': 'Bankinter', 'tipo': 'banco', 'clave': 'bankinter', 'saldo': 300, 'fecha_saldo': iso(10)}]
    base = Supabase({'pj_transacciones': txs, 'pj_cuentas': cuentas, 'pj_presupuestos': [], 'pj_metas': [], 'pj_reglas_categoria': []})
    return txs, cuentas, base


ext = extracto('errores', filas=[(dmy(0), 'COMPRA TARJ. 5402XXXX MERCADONA VALENCIA', -23.4, 251.6), (dmy(0), 'RECIBO GIMNASIO ZONA FIT', -35, 275.0),
                                 (dmy(1), 'BIZUM DE MARTA', 10, 310.0)])

with sync_playwright() as p:
    b = lanzar(p); errores = []

    # ── Una regla de la base de datos no acepta un movimiento (aquí, la forma de pago «recibo») ──
    txs, cuentas, base = preparar()
    base.rechazar = lambda tabla, f: ('23514', REGLA) if tabla == 'pj_transacciones' and f.get('medio') == 'recibo' else None
    pg = pagina(b, errores); con_sesion(pg, base)
    pg.goto('http://pulso.prueba/nueva/'); pg.wait_for_selector('.saludo')
    importar(pg, ext); pg.click('[data-accion="confirmar-importacion"]'); pg.wait_for_selector(AVISO)
    aviso = pg.inner_text(AVISO)
    guardados = sorted(t['descripcion'] for t in txs)
    res.comprobar(guardados == ['BIZUM DE MARTA', 'COMPRA TARJ. 5402XXXX MERCADONA VALENCIA'], 'se guardan los movimientos que sí acepta')
    res.comprobar('1 de 3' in aviso and 'RECIBO GIMNASIO ZONA FIT' in aviso and 'no acepta uno de sus datos' in aviso, 'dice cuál no se ha guardado y por qué')
    res.comprobar('pj_transacciones_medio_check' in aviso, 'con el detalle técnico de la base de datos')
    res.comprobar(cuentas[0]['saldo'] == 251.6, 'la importación termina: el saldo del banco se actualiza')
    foto(pg, 'ie01_no_aceptado', False)
    # Al volver a subirlo, lo guardado no se repite
    importar(pg, ext); pg.click('[data-accion="confirmar-importacion"]'); pg.wait_for_selector(AVISO)
    res.comprobar(len(txs) == 2 and '1 de 1' in pg.inner_text(AVISO), 'al volver a subirlo no duplica nada y solo vuelve a intentar el que faltaba')
    base.rechazar = None
    importar(pg, ext); pg.click('[data-accion="confirmar-importacion"]'); pg.wait_for_timeout(800)
    res.comprobar(len(txs) == 3 and '#/movimientos' in pg.url, 'cuando la base de datos ya lo acepta, se guarda y va a Movimientos')
    pg.close()

    # ── Con la sesión caducada: se para, lo dice y no lo intenta uno a uno ──
    txs, cuentas, base = preparar()
    pg = pagina(b, errores); con_sesion(pg, base)
    pg.goto('http://pulso.prueba/nueva/'); pg.wait_for_selector('.saludo')
    importar(pg, ext); base.fallar = True
    pg.click('[data-accion="confirmar-importacion"]'); pg.wait_for_selector(AVISO)
    res.comprobar('0 de 3' in pg.inner_text(AVISO) and 'sesión ha caducado' in pg.inner_text(AVISO), 'con la sesión caducada dice por qué no se ha guardado')
    res.comprobar(len(base.escrituras('POST pj_transacciones')) == 1, 'y no lo intenta movimiento a movimiento')
    b.close()

# Los fallos de la base de datos que se esperan (y que la app apunta en la consola) no son errores de la app
res.terminar([e for e in errores if not any(x in e for x in ('status of 400', 'status of 401', 'No se ha podido guardar', 'Error al guardar'))])
