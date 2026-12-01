"""Preautorizaciones (Supabase simulado): en una gasolinera de autoservicio el pago con Apple Pay entra con lo que se
bloquea al pagar (100 €) y el banco cobra lo de verdad (42,30 €). Al importar el extracto se juntan en un solo movimiento
con lo cobrado, que conserva la categoría y dice «Apple Pay»; lo mismo si el banco lo tenía retenido por 100 €. Antes de
importar, el importe de un pago de Apple Pay (o apuntado a mano) se puede corregir en su hoja; el del banco, no."""
from playwright.sync_api import sync_playwright
from comun import Resultado, Supabase, lanzar, pagina, con_sesion, foto, extracto, importar, iso, dmy, fila

res = Resultado('Preautorizaciones (gasolineras y Apple Pay)')
cuenta = [{'id': 'k1', 'user_id': 'u1', 'nombre': 'Bankinter', 'tipo': 'banco', 'clave': 'bankinter', 'saldo': 500, 'fecha_saldo': iso(10)}]
tablas = lambda txs: Supabase({'pj_transacciones': txs, 'pj_cuentas': [dict(c) for c in cuenta], 'pj_presupuestos': [], 'pj_metas': [], 'pj_reglas_categoria': []})
ext = extracto('preautorizacion', filas=[(dmy(2), 'COMPRA TARJ. 5402XXXX REPSOL VALENCIA', -42.30, 457.70), (dmy(4), 'MERCADONA VALENCIA', -20, 500.00)])
repsol = lambda txs: [t for t in txs if 'REPSOL' in t['descripcion'].upper()]

with sync_playwright() as p:
    b = lanzar(p); errores = []

    # ── 1. Apple Pay entró con 100 € y el banco cobró 42,30 ──
    txs = [fila(id=1, fecha=iso(3), descripcion='REPSOL ESTACION 1234', importe=100.0, categoria='⛽ Gasolina', cuenta='apple_pay', medio='apple_pay')]
    pg = pagina(b, errores); con_sesion(pg, tablas(txs))
    pg.goto('http://pulso.prueba/nueva/'); pg.wait_for_selector('.saludo')
    vista = ' | '.join(importar(pg, ext))
    res.comprobar('preautorización' in vista and 'se queda lo cobrado de verdad' in vista, 'la vista previa explica que era lo bloqueado al pagar')
    res.comprobar(pg.locator('[data-cambio="par-unir"]').first.is_checked(), 'y viene marcado para juntarlo')
    foto(pg, 'pa01_vista_previa')
    pg.click('[data-accion="confirmar-importacion"]'); pg.wait_for_timeout(900)
    r = repsol(txs)
    res.comprobar(len(r) == 1 and abs(r[0]['importe'] - 42.30) < 0.005, 'queda un solo movimiento, con lo cobrado (42,30 €), no los dos')
    res.comprobar(r[0]['cuenta'] == 'bankinter' and r[0]['medio'] == 'apple_pay' and r[0]['categoria'] == '⛽ Gasolina', 'pasa al banco, sigue diciendo Apple Pay y conserva la categoría')
    res.comprobar(any(t['descripcion'] == 'MERCADONA VALENCIA' for t in txs), 'lo demás del extracto se importa como siempre')
    pg.close()

    # ── 2. Ya estaba retenido en el banco por 100 € y ahora sale cobrado por 42,30 ──
    txs = [fila(id=1, fecha=iso(3), descripcion='REPSOL VALENCIA', importe=100.0, categoria='⛽ Gasolina', medio='apple_pay', pendiente=True)]
    pg = pagina(b, errores); con_sesion(pg, tablas(txs))
    pg.goto('http://pulso.prueba/nueva/'); pg.wait_for_selector('.saludo')
    vista = ' | '.join(importar(pg, ext))
    res.comprobar('se retuvieron 100,00 € y se han cobrado 42,30 €' in vista, 'si estaba retenido por 100 €, la vista previa dice que se cobró menos')
    pg.click('[data-accion="confirmar-importacion"]'); pg.wait_for_timeout(900)
    r = repsol(txs)
    res.comprobar(len(r) == 1 and abs(r[0]['importe'] - 42.30) < 0.005 and not r[0]['pendiente'] and r[0]['categoria'] == '⛽ Gasolina', 'el retenido pasa a ser el cobro de 42,30 €, con su categoría (ni se borra ni se repite)')
    pg.close()

    # ── 3. Corregir el importe antes de importar ──
    txs = [fila(id=1, fecha=iso(1), descripcion='SHELL', importe=60.0, categoria='⛽ Gasolina', cuenta='apple_pay', medio='apple_pay'),
           fila(id=2, fecha=iso(2), descripcion='MERCADONA VALENCIA', importe=20.0, categoria='🍔 Comida')]
    pg = pagina(b, errores); con_sesion(pg, tablas(txs))
    pg.goto('http://pulso.prueba/nueva/#/movimientos'); pg.wait_for_selector('#lista-movs')
    pg.click('#lista-movs .fila:has-text("Shell")'); pg.wait_for_selector('[data-cambio="importe-mov"]')
    res.comprobar('se bloquea un importe' in pg.inner_text('.hoja-panel'), 'la hoja de un pago de Apple Pay explica la preautorización')
    pg.fill('[data-cambio="importe-mov"]', '35.5'); pg.locator('[data-cambio="importe-mov"]').dispatch_event('change'); pg.wait_for_timeout(400)
    res.comprobar(abs(txs[0]['importe'] - 35.5) < 0.005 and 'Importe cambiado' in pg.inner_text('#toast'), 'se puede corregir el importe y se guarda')
    foto(pg, 'pa02_corregir_importe', False)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    pg.click('#lista-movs .fila:has-text("Mercadona")'); pg.wait_for_selector('.hoja-panel')
    res.comprobar(pg.locator('[data-cambio="importe-mov"]').count() == 0, 'el importe de un movimiento del banco no se puede cambiar')
    res.comprobar(not pg.is_visible('#aviso-error'), 'sin avisos de error')
    b.close()

res.terminar(errores)
