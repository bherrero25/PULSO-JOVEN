"""Inversión (Supabase simulado y demo): «Tus inversiones» suma lo que valen las cuentas de tipo Inversión, lo que has
puesto y lo que ganas (y avisa si hace mucho que no apuntas el valor); en la hoja de cada una se apunta el valor de hoy y
lo que añades, con su historial; se crea una nueva; un traspaso desde el banco a una inversión suma a lo puesto; al
editarla en «Tu dinero» se puede cambiar lo puesto. El simulador empieza con lo que ya tienes, propone una cantidad al
mes según lo que te sobra, calcula al revés («Quiero llegar a…»), descuenta la inflación y compara con un fondo caro.
Sin la columna de lo puesto (sql/2026-12-inversiones.sql), funciona solo con el valor y lo explica."""
import datetime, json, os
from playwright.sync_api import sync_playwright
from comun import Resultado, Supabase, lanzar, pagina, con_sesion, foto, euros, fila, hoy, iso, SAL

res = Resultado('Inversión')
TUYAS, CADA = 'section[aria-label="Tus inversiones"]', 'section[aria-label="Cada inversión"]'
fila_inv = lambda nombre: f'{CADA} .fila:has(.concepto:text-is("{nombre}"))'
cifra_resultado = lambda pg: euros(pg.inner_text('section[aria-label="Resultado"] .num').split('al mes')[0])


def dia_de_hace_meses(k, dia):
    y, m = hoy.year, hoy.month - k
    while m < 1: y, m = y - 1, m + 12
    return f'{y}-{m:02d}-{dia:02d}'


def datos(con_aportado=True):
    txs, n = [], 0
    def mov(**k):
        nonlocal n
        n += 1; txs.append(fila(id=n, **k))
    # Tres meses atrás: entra 1.200 y salen 800 (sobran 400 al mes)
    for k in (1, 2, 3):
        mov(fecha=dia_de_hace_meses(k, 1), descripcion='NOMINA EMPRESA', importe=1200, tipo='ingreso', categoria='💼 Nómina', medio='transferencia')
        mov(fecha=dia_de_hace_meses(k, 10), descripcion='MERCADONA', importe=800, categoria='🍔 Comida')
    mov(fecha=iso(2), descripcion='TRANSFERENCIA A MYINVESTOR', importe=150, categoria='🔧 Otros', medio='transferencia')
    inv = lambda id, nombre, saldo, aportado, fecha, historial: {'id': id, 'user_id': 'u1', 'nombre': nombre, 'tipo': 'inversion', 'clave': None, 'saldo': saldo,
        'fecha_saldo': fecha, **({'aportado': aportado, 'historial': historial} if con_aportado else {})}
    cuentas = [
        inv('i1', 'Fondo indexado', 1100, 1000, iso(5), [{'fecha': iso(65), 'valor': 900, 'aportado': 900}, {'fecha': iso(35), 'valor': 1000, 'aportado': 950}, {'fecha': iso(5), 'valor': 1100, 'aportado': 1000}]),
        inv('i2', 'Plan de pensiones', 480, 500, iso(40), [{'fecha': iso(40), 'valor': 480, 'aportado': 500}]),
        {'id': 'k1', 'user_id': 'u1', 'nombre': 'Bankinter', 'tipo': 'banco', 'clave': 'bankinter', 'saldo': 900, 'fecha_saldo': iso(1), **({'aportado': None, 'historial': None} if con_aportado else {})},
    ]
    base = Supabase({'pj_transacciones': txs, 'pj_cuentas': cuentas, 'pj_presupuestos': [], 'pj_metas': [], 'pj_reglas_categoria': []})
    return base, {c['id']: c for c in cuentas}


def abrir(pg):
    pg.goto('http://pulso.prueba/nueva/#/inversion'); pg.wait_for_selector('section[aria-label="Simulador"]'); pg.wait_for_timeout(200)


def fv(inicial, mensual, anos, tasa):
    r = tasa / 100 / 12; n = anos * 12
    return inicial * (1 + r) ** n + mensual * ((1 + r) ** n - 1) / r


with sync_playwright() as p:
    b = lanzar(p); errores = []
    base, C = datos()
    pg = pagina(b, errores); con_sesion(pg, base); abrir(pg)

    # ── Tus inversiones ──
    texto = pg.inner_text(TUYAS)
    res.comprobar(euros(pg.inner_text(f'{TUYAS} .cifra')) == 1580, 'el total es lo que valen las dos inversiones (no el banco)')
    res.comprobar('Has puesto 1.500,00 €' in texto and '+80,00 €' in texto and '+5,3 %' in texto, 'dice lo que has puesto y lo que ganas, en euros y en %')
    res.comprobar(pg.locator(f'{TUYAS} svg[role="img"]').count() == 1, 'con varios valores apuntados, enseña cómo han ido')
    res.comprobar('actualiza el valor' in pg.inner_text(fila_inv('Plan de pensiones')) and 'hace 5 días' in pg.inner_text(fila_inv('Fondo indexado')),
                  'avisa de actualizar el valor de la que lleva más de un mes sin tocar')
    res.comprobar('−20,00 €' in pg.inner_text(fila_inv('Plan de pensiones')), 'y cada una dice lo que gana o pierde')
    foto(pg, 'inv01_tuyas')

    # Apuntar el valor de hoy y lo que añades
    pg.click(fila_inv('Fondo indexado')); pg.wait_for_selector('#inv-valor')
    hoja = pg.inner_text('.hoja-panel')
    res.comprobar('Vale ahora' in hoja and 'Has puesto' in hoja and 'Lo que has ido apuntando' in hoja, 'la hoja enseña lo que vale, lo que has puesto y su historial')
    pg.fill('#inv-valor', '1150'); pg.click('[data-accion="guardar-valor-inversion"]'); pg.wait_for_timeout(400)
    i1 = C['i1']
    res.comprobar(float(i1['saldo']) == 1150 and float(i1['aportado']) == 1000 and i1['fecha_saldo'] == hoy.isoformat(), 'guardar el valor cambia lo que vale, no lo que has puesto')
    res.comprobar(i1['historial'][-1] == {'fecha': hoy.isoformat(), 'valor': 1150, 'aportado': 1000} and len(i1['historial']) == 4, 'y lo apunta en su historial')
    pg.fill('#inv-aporte', '100'); pg.click('[data-accion="aportar-inversion"]'); pg.wait_for_timeout(400)
    res.comprobar(float(i1['saldo']) == 1250 and float(i1['aportado']) == 1100 and len(i1['historial']) == 4 and i1['historial'][-1]['valor'] == 1250,
                  'añadir 100 € suma a lo que vale y a lo que has puesto (el mismo día, un solo punto en el historial)')
    foto(pg, 'inv02_hoja', False)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    res.comprobar(euros(pg.inner_text(f'{TUYAS} .cifra')) == 1730, 'el total se pone al día')

    # Una nueva
    pg.click(f'{CADA} [data-accion="nueva-inversion"]'); pg.wait_for_selector('#inv-nombre')
    pg.fill('#inv-nombre', 'ETF S&P 500'); pg.fill('#inv-nuevo-valor', '300'); pg.fill('#inv-nuevo-aportado', '250')
    pg.click('[data-accion="crear-inversion"]'); pg.wait_for_timeout(400)
    nueva = [c for c in base.tablas['pj_cuentas'] if c['nombre'] == 'ETF S&P 500']
    res.comprobar(len(nueva) == 1 and nueva[0]['tipo'] == 'inversion' and float(nueva[0]['aportado']) == 250 and len(nueva[0]['historial']) == 1,
                  'una inversión nueva se guarda como cuenta de tipo inversión, con lo que has puesto y su primer valor')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    res.comprobar(pg.locator(fila_inv('ETF S&P 500')).count() == 1, 'y sale en la lista')

    # Un traspaso del banco a la inversión suma a lo puesto
    pg.goto('http://pulso.prueba/nueva/#/movimientos'); pg.wait_for_selector('#lista-movs')
    pg.locator('#lista-movs .fila:has-text("150,00")').first.click(); pg.wait_for_selector('.rejilla-cats')
    pg.click('.rejilla-cats button:has-text("Traspaso")'); pg.wait_for_selector('.hoja-panel [data-accion="aplicar-traspaso"]')
    res.comprobar(pg.locator('.hoja-panel [data-accion="aplicar-traspaso"]:has-text("Bankinter")').count() == 0, 'el traspaso ofrece tus inversiones (no el banco)')
    pg.click('[data-accion="aplicar-traspaso"]:has-text("Fondo indexado")'); pg.wait_for_timeout(400)
    res.comprobar(float(i1['saldo']) == 1400 and float(i1['aportado']) == 1250, 'un traspaso de 150 € a la inversión suma a lo que vale y a lo que has puesto')
    # Deshacerlo (quitarle la categoría) resta lo mismo
    pg.locator('#lista-movs .fila:has-text("150,00")').first.click(); pg.wait_for_selector('.rejilla-cats')
    pg.click('.rejilla-cats button:has-text("Otros")'); pg.wait_for_selector('.hoja-panel [data-accion="aplicar-traspaso"]')
    pg.click('[data-accion="aplicar-traspaso"]:has-text("Fondo indexado")'); pg.wait_for_timeout(400)
    res.comprobar(float(i1['saldo']) == 1250 and float(i1['aportado']) == 1100, 'y deshacerlo lo resta igual')

    # En «Tu dinero», editar la cuenta deja cambiar lo puesto
    pg.goto('http://pulso.prueba/nueva/#/inicio'); pg.wait_for_selector('section[aria-label="Tu dinero"]')
    pg.click('[data-accion="gestionar-cuentas"]'); pg.click('.hoja-panel [data-accion="editar-cuenta"][data-id="i2"]'); pg.wait_for_selector('#cuenta-aportado')
    res.comprobar(pg.is_visible('#cuenta-aportado') and float(pg.input_value('#cuenta-aportado')) == 500, 'al editar una inversión en «Tu dinero» se ve lo que has puesto')
    pg.fill('#cuenta-saldo', '510'); pg.fill('#cuenta-aportado', '450'); pg.click('[data-accion="guardar-cuenta"]'); pg.wait_for_timeout(400)
    res.comprobar(float(C['i2']['saldo']) == 510 and float(C['i2']['aportado']) == 450 and C['i2']['historial'][-1]['fecha'] == hoy.isoformat(), 'y se guarda con su historial')
    pg.click('[data-accion="gestionar-cuentas"]'); pg.click('.hoja-panel [data-accion="editar-cuenta"][data-id=""]'); pg.wait_for_selector('#cuenta-tipo')
    res.comprobar(not pg.is_visible('#cuenta-aportado'), 'en una cuenta que no es de inversión no se pide')
    pg.select_option('#cuenta-tipo', 'inversion'); pg.wait_for_timeout(100)
    res.comprobar(pg.is_visible('#cuenta-aportado'), 'y aparece al elegir el tipo Inversión')
    pg.keyboard.press('Escape')

    # ── Simulador ──
    abrir(pg)
    total = euros(pg.inner_text(f'{TUYAS} .cifra'))
    res.comprobar(float(pg.input_value('#inv-inicial')) == round(total), 'el simulador empieza con lo que ya tienes invertido')
    res.comprobar('unos 400 € al mes' in pg.inner_text('section[aria-label="Simulador"]'), 'dice lo que te ha sobrado de media estos meses')
    pg.click('[data-accion="inv-usar-ahorro"]'); pg.wait_for_timeout(200)
    res.comprobar(pg.input_value('input[data-entrada="inv-mensual"]') == '200' and '200 €' in pg.inner_text('#inv-mensual-txt'), '«Poner X € al mes» propone la mitad')
    inicial = round(total)
    res.comprobar(abs(cifra_resultado(pg) - fv(inicial, 200, 10, 6)) <= 1, 'la cifra es la del interés compuesto (6 % al año, perfil equilibrado)')
    res.comprobar('comisiones altas' in pg.inner_text('section[aria-label="Evolución"]'), 'compara con un fondo de comisiones altas')
    sin = cifra_resultado(pg)
    pg.check('input[data-cambio="inv-inflacion"]'); pg.wait_for_timeout(150)
    res.comprobar(abs(cifra_resultado(pg) - sin / 1.02 ** 10) <= 1 and 'de entonces' in pg.inner_text('section[aria-label="Resultado"]'), 'con la inflación, la cifra es en euros de hoy')
    pg.uncheck('input[data-cambio="inv-inflacion"]')
    # Al revés: cuánto poner al mes para llegar a una cifra
    pg.click('[data-accion="inv-modo"][data-valor="objetivo"]'); pg.wait_for_selector('#inv-objetivo')
    pg.fill('#inv-objetivo', '30000'); pg.wait_for_timeout(200)
    mensual = cifra_resultado(pg)
    res.comprobar('al mes' in pg.inner_text('section[aria-label="Resultado"]') and abs(fv(inicial, mensual, 10, 6) - 30000) < 30000 * 0.01,
                  '«Quiero llegar a…» dice cuánto poner al mes, y con eso se llega')
    res.comprobar('más al mes' in pg.inner_text('section[aria-label="Evolución"]'), 'y cuánto más haría falta con un fondo caro')
    foto(pg, 'inv03_objetivo', False)
    pg.fill('#inv-inicial', '100000'); pg.wait_for_timeout(200)
    res.comprobar('No hace falta poner más' in pg.inner_text('section[aria-label="Resultado"]'), 'si con lo que tienes ya llegas, lo dice')
    res.comprobar(not pg.is_visible('#aviso-error'), 'sin avisos de error')
    pg.close()

    # ── Sin la columna de lo puesto: solo el valor, y lo explica ──
    base, C = datos(con_aportado=False)
    pg = pagina(b, errores); con_sesion(pg, base); abrir(pg)
    res.comprobar(euros(pg.inner_text(f'{TUYAS} .cifra')) == 1580 and 'Has puesto' not in pg.inner_text(TUYAS), 'sin la columna, enseña lo que valen pero no lo que ganas')
    res.comprobar('sql/2026-12-inversiones.sql' in pg.inner_text(CADA), 'y explica qué falta')
    pg.click(fila_inv('Fondo indexado')); pg.wait_for_selector('#inv-valor')
    res.comprobar(pg.locator('#inv-aporte').count() == 0, 'sin la columna no se ofrece apuntar lo que añades')
    pg.fill('#inv-valor', '1150'); pg.click('[data-accion="guardar-valor-inversion"]'); pg.wait_for_timeout(400)
    cambio = base.escrituras('PATCH pj_cuentas')[-1]
    res.comprobar(float(C['i1']['saldo']) == 1150 and 'aportado' not in cambio and 'historial' not in cambio, 'y guardar el valor no manda columnas que no existen')
    res.comprobar(not pg.is_visible('#aviso-error'), 'sin avisos de error')
    pg.close()

    # ── Sin ninguna inversión: invita a añadir una ──
    base, _ = datos()
    base.tablas['pj_cuentas'] = [c for c in base.tablas['pj_cuentas'] if c['tipo'] != 'inversion']
    pg = pagina(b, errores); con_sesion(pg, base); abrir(pg)
    res.comprobar(pg.locator(f'{TUYAS} [data-accion="nueva-inversion"]').count() == 1 and float(pg.input_value('#inv-inicial')) == 0, 'sin inversiones invita a añadir una y el simulador empieza en 0')
    pg.close()

    # ── Demo, también en oscuro ──
    pg = pagina(b, errores); pg.emulate_media(color_scheme='dark')
    pg.goto('http://pulso.prueba/nueva/?demo#/inversion'); pg.wait_for_selector(TUYAS)
    res.comprobar(euros(pg.inner_text(f'{TUYAS} .cifra')) > 0, 'demo: tiene una inversión de ejemplo')
    foto(pg, 'inv04_demo_oscuro')
    b.close()

res.terminar(errores)
