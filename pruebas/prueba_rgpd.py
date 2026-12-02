"""Tus datos (RGPD), con Supabase simulado: desde «Tu cuenta» se descargan todos tus datos (JSON, solo los tuyos y sin el
código del atajo) y los movimientos para Excel (CSV con «;», coma decimal y sin fórmulas en los conceptos); «Borrar mis
datos» pide escribir BORRAR, avisa si falta el texto SQL, borra todo lo tuyo (no lo de los demás), limpia lo guardado en
el dispositivo salvo la apariencia y vuelve a la pantalla de entrar con el aviso; en la demo no borra nada. La página de
privacidad dice quién es responsable y cómo contactar (legal.js) y se enlaza al crear la cuenta."""
import json, re
from playwright.sync_api import sync_playwright
from comun import Resultado, Supabase, lanzar, pagina, con_sesion, foto, fila, iso, REPO
import os

res = Resultado('Tus datos (RGPD)')
ATAQUE = '=HYPERLINK("http://malo.example";"pincha")'


def datos():
    txs = [fila(id=1, fecha=iso(3), descripcion='MERCADONA VALENCIA', importe=20.5, categoria='🍔 Comida'),
           fila(id=2, fecha=iso(2), descripcion=ATAQUE, importe=10, tipo='ingreso', medio='bizum', categoria='🎁 Regalo recibido', cuenta='manual'),
           fila(id=3, fecha=iso(1), descripcion='Cena; con amigos', importe=15, categoria='🎉 Ocio', cuenta='manual', paso=None, partes=None),
           fila(id=4, fecha=iso(1), descripcion='TRANSFERENCIA DE CASA', importe=500, tipo='ingreso', medio='transferencia', categoria='💰 Mensualidad', partes=[{'importe': 300, 'categoria': '↩️ Reenviado', 'paso': 'Alquiler'}]),
           fila(id=9, fecha=iso(1), descripcion='DE OTRA PERSONA', importe=99, categoria='🍔 Comida', user_id='u2')]
    for t in txs: t.setdefault('paso', None); t.setdefault('partes', None)
    otra = lambda **k: {'user_id': 'u2', **k}
    tablas = {'pj_transacciones': txs,
              'pj_cuentas': [{'id': 'k1', 'user_id': 'u1', 'nombre': 'Bankinter', 'tipo': 'banco', 'clave': 'bankinter', 'saldo': 300, 'fecha_saldo': iso(3), 'creada': '2026-11-01'}, otra(id='k9', nombre='Suya', tipo='ahorro', clave=None, saldo=1, fecha_saldo=iso(1), creada='2026-11-01')],
              'pj_presupuestos': [{'id': 1, 'user_id': 'u1', 'categoria': '🍔 Comida', 'limite': 150, 'mes': '2026-01'}],
              'pj_metas': [{'id': 1, 'user_id': 'u1', 'nombre': 'Viaje', 'emoji': '✈️', 'objetivo': 500, 'ahorrado': 100, 'fecha_limite': None, 'created_at': '2026-01-01'}],
              'pj_reglas_categoria': [{'id': 1, 'user_id': 'u1', 'concepto': 'mercadona valencia', 'categoria': '🍔 Comida'}],
              'pj_fijos': [], 'pj_formatos_extracto': [],
              'pj_codigos_atajo': [{'user_id': 'u1', 'codigo': 'secreto-del-atajo'}, otra(codigo='el-de-otra')]}
    return tablas, Supabase(tablas)


def borrar_de(tablas, uid):
    """Lo que hace pj_borrar_mis_datos en la base de datos: borra las filas de esa persona en todas las tablas"""
    def f(_args):
        cuenta = {}
        for nombre, filas in tablas.items():
            antes = len(filas); filas[:] = [x for x in filas if x.get('user_id') != uid]; cuenta[nombre] = antes - len(filas)
        return cuenta
    return f


def abrir_cuenta(pg):
    pg.locator('[data-accion="cuenta"]:visible').first.click(); pg.wait_for_selector('[data-accion="descargar-datos"]')


def descargado(pg, accion):
    with pg.expect_download() as d:
        pg.click(f'[data-accion="{accion}"]')
    return d.value.suggested_filename, open(d.value.path(), encoding='utf-8-sig', newline='').read()


with sync_playwright() as p:
    b = lanzar(p); errores = []
    tablas, base = datos()
    pg = pagina(b, errores); con_sesion(pg, base, una_vez=True)
    pg.goto('http://pulso.prueba/nueva/'); pg.wait_for_selector('.saludo')
    pg.evaluate("localStorage.setItem('pj_tema', 'claro'); localStorage.setItem('pj_pagos_ocultos_u1', '[\"x\"]')")

    # ── Descargar ──
    abrir_cuenta(pg)
    res.comprobar(pg.locator('.hoja-panel a[href="privacidad.html"]').count() == 1, '«Tu cuenta» tiene «Tus datos» y el enlace a la privacidad')
    foto(pg, 'rg01_tu_cuenta', False)
    pg.click('[data-accion="descargar-datos"]'); pg.wait_for_selector('[data-accion="descargar-json"]')
    nombre, texto = descargado(pg, 'descargar-json')
    j = json.loads(texto)
    t = j['tablas']
    res.comprobar(nombre.startswith('pulso-joven-mis-datos-') and nombre.endswith('.json') and j['app'] == 'Pulso Joven' and j['cuenta']['email'] == 'p@e.com', 'el archivo JSON dice de quién es y cuándo se descargó')
    res.comprobar(len(t['pj_transacciones']) == 4 and all(x['user_id'] == 'u1' for x in t['pj_transacciones']) and len(t['pj_cuentas']) == 1, 'trae todos tus movimientos y cuentas, y nada de otras personas')
    res.comprobar(all(k in t for k in ('pj_presupuestos', 'pj_metas', 'pj_reglas_categoria', 'pj_fijos', 'pj_formatos_extracto')), 'y también presupuestos, metas, lo aprendido, fijos y formatos')
    res.comprobar('pj_codigos_atajo' not in t and 'secreto-del-atajo' not in texto, 'pero no el código del atajo (es una llave, no un dato tuyo)')
    nombre, csv = descargado(pg, 'descargar-csv')
    lineas = csv.strip('\r\n').split('\r\n')
    res.comprobar(nombre.endswith('.csv') and lineas[0].startswith('Fecha;Concepto;Concepto del banco;Importe (€)') and len(lineas) == 5, 'el CSV tiene una fila por movimiento tuyo, separado por «;»')
    res.comprobar(any(';-20,50;' in l and 'Comida' in l for l in lineas) and any(';500,00;' in l for l in lineas), 'importes con coma decimal y los gastos en negativo')
    linea_bizum = next(l for l in lineas if 'HYPERLINK' in l)
    res.comprobar('"\'=HYPERLINK' in linea_bizum and not re.search(r'(^|;)"?=', linea_bizum), 'un concepto que empieza por «=» no se convierte en fórmula (va con un apóstrofo delante)')
    res.comprobar('"Cena; con amigos"' in csv, 'un concepto con «;» va entre comillas')
    res.comprobar(any('Alquiler' in l and '300,00' in l for l in lineas), 'dice para qué es el dinero de paso y cómo se dividió')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)

    # ── Borrar, sin el texto SQL ──
    abrir_cuenta(pg); pg.click('[data-accion="borrar-datos"]'); pg.wait_for_selector('#borrar-confirmacion')
    res.comprobar(pg.is_disabled('#boton-borrar'), 'para borrar hay que escribir BORRAR')
    pg.fill('#borrar-confirmacion', 'borrar'); pg.locator('#borrar-confirmacion').dispatch_event('input')
    res.comprobar(not pg.is_disabled('#boton-borrar'), 'al escribirlo se puede (da igual mayúsculas o minúsculas)')
    foto(pg, 'rg02_borrar', False)
    pg.click('#boton-borrar'); pg.wait_for_timeout(400)
    res.comprobar('sql/2026-12-borrar-datos.sql' in pg.inner_text('.hoja-panel') and len(tablas['pj_transacciones']) == 5, 'sin el texto SQL, explica qué falta y no borra nada')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)

    # ── Borrar de verdad ──
    base.funciones['pj_borrar_mis_datos'] = borrar_de(tablas, 'u1')
    abrir_cuenta(pg); pg.click('[data-accion="borrar-datos"]'); pg.wait_for_selector('#borrar-confirmacion')
    pg.fill('#borrar-confirmacion', 'BORRAR'); pg.locator('#borrar-confirmacion').dispatch_event('input')
    pg.click('#boton-borrar'); pg.wait_for_selector('#form-entrar')
    res.comprobar(not any(x.get('user_id') == 'u1' for filas in tablas.values() for x in filas), 'se borra todo lo tuyo')
    res.comprobar(len(tablas['pj_transacciones']) == 1 and len(tablas['pj_codigos_atajo']) == 1, 'y nada de otras personas')
    res.comprobar('Hemos borrado todos tus datos' in pg.inner_text('#acc-msg'), 'vuelve a la pantalla de entrar y dice que se ha borrado')
    claves = pg.evaluate('Object.keys(localStorage)')
    res.comprobar('pj_tema' in claves and 'pj_pagos_ocultos_u1' not in claves, 'en el dispositivo solo queda la apariencia')
    foto(pg, 'rg03_borrado', False)
    pg.close()

    # ── Demo: no se borra nada ──
    pg = pagina(b, errores)
    pg.goto('http://pulso.prueba/nueva/?demo'); pg.wait_for_selector('.saludo')
    abrir_cuenta(pg); pg.click('[data-accion="borrar-datos"]'); pg.wait_for_selector('#borrar-confirmacion')
    pg.fill('#borrar-confirmacion', 'BORRAR'); pg.locator('#borrar-confirmacion').dispatch_event('input'); pg.click('#boton-borrar'); pg.wait_for_timeout(300)
    res.comprobar('En la demo no se borra nada' in pg.inner_text('#toast') and pg.is_visible('.saludo'), 'en la demo no se borra nada')

    # ── Privacidad ──
    pg.goto('http://pulso.prueba/nueva/privacidad.html'); pg.wait_for_selector('[data-si]:not([hidden])'); pg.wait_for_timeout(300)
    texto = pg.inner_text('main')
    res.comprobar('Tus derechos' in texto and 'Condiciones de uso' in texto and 'Agencia Española de Protección de Datos' in texto, 'la página de privacidad explica los datos, los derechos y las condiciones')
    foto(pg, 'rg04_privacidad')
    res.comprobar(not re.search(r'PENDIENTE|null|undefined', texto) and pg.locator('[data-si]:visible').count() == 1, 'dice quién es responsable y cómo contactar, o, mientras está en pruebas, que se hable con quien te invitó')
    res.comprobar(all(x.strip() for x in pg.locator('[data-legal]:visible').all_text_contents()), 'nunca deja huecos donde va el contacto, la edad o la fecha')
    edad = re.search(r'(\d+) años o más', texto)
    pg.goto('http://pulso.prueba/nueva/'); pg.wait_for_selector('.entrar'); pg.click('[data-accion="modo-entrar"][data-valor="crear"]')
    res.comprobar(edad and f'Tengo {edad.group(1)} años o más' in pg.inner_text('#form-entrar'), 'la edad mínima es la misma al crear la cuenta y en las condiciones')
    b.close()

res.terminar(errores)
