"""Aprender a empezar a invertir (Supabase simulado): «¿Estás listo para invertir?» con tus datos (colchón de 3 meses de
gastos fuera de las inversiones y dinero que sobra cada mes), crear la meta del colchón si falta, qué dice sin datos, y la
guía con lo básico (con las cifras del simulador). Si aún no inviertes, sale antes del simulador; si ya inviertes, después."""
from playwright.sync_api import sync_playwright
from comun import Resultado, Supabase, lanzar, pagina, con_sesion, foto, fila, hoy, iso

res = Resultado('Aprender a empezar a invertir')
LISTO, GUIA = 'section[aria-label="¿Estás listo para invertir?"]', 'section[aria-label="Aprende lo básico"]'


def mes(k, dia):
    y, m = hoy.year, hoy.month - k
    while m < 1: y, m = y - 1, m + 12
    return f'{y}-{m:02d}-{dia:02d}'


def datos(banco=3000, gasto=800, inversion=False, movimientos=True):
    txs, n = [], 0
    if movimientos:
        for k in (1, 2, 3):
            n += 1; txs.append(fila(id=n, fecha=mes(k, 1), descripcion='NOMINA', importe=1200, tipo='ingreso', categoria='💼 Nómina', medio='transferencia'))
            n += 1; txs.append(fila(id=n, fecha=mes(k, 10), descripcion='MERCADONA', importe=gasto, categoria='🍔 Comida'))
    cuentas = [{'id': 'k1', 'user_id': 'u1', 'nombre': 'Bankinter', 'tipo': 'banco', 'clave': 'bankinter', 'saldo': banco, 'fecha_saldo': iso(1), 'aportado': None, 'historial': None}] if banco is not None else []
    if inversion: cuentas.append({'id': 'i1', 'user_id': 'u1', 'nombre': 'Fondo', 'tipo': 'inversion', 'clave': None, 'saldo': 20000, 'fecha_saldo': iso(3), 'aportado': 18000, 'historial': []})
    return Supabase({'pj_transacciones': txs, 'pj_cuentas': cuentas, 'pj_presupuestos': [], 'pj_metas': [], 'pj_reglas_categoria': []})


def abrir(b, errores, base):
    pg = pagina(b, errores); con_sesion(pg, base)
    pg.goto('http://pulso.prueba/nueva/#/inversion'); pg.wait_for_selector(LISTO); pg.wait_for_timeout(200)
    return pg


antes_que = lambda pg, a, b: pg.evaluate('([a, b]) => !!(document.querySelector(a).compareDocumentPosition(document.querySelector(b)) & Node.DOCUMENT_POSITION_FOLLOWING)', [a, b])

with sync_playwright() as p:
    b = lanzar(p); errores = []

    # ── Con colchón y dinero que sobra: vas bien (y, sin inversiones, sale antes del simulador) ──
    pg = abrir(b, errores, datos())
    texto = pg.inner_text(LISTO)
    res.comprobar('vas bien para empezar' in texto, 'con colchón y dinero que sobra, «vas bien para empezar»')
    res.comprobar('3.000 €' in texto and '2.400' not in texto and 'unos 800 € al mes' in texto, 'dice lo que tienes fuera de inversiones y lo que gastas al mes')
    res.comprobar('unos 400 € de media' in texto, 'y lo que te sobra de media')
    res.comprobar('Sin deudas caras' in texto and '5 años o más' in texto, 'pregunta lo que solo sabes tú: deudas caras y plazo')
    res.comprobar(antes_que(pg, LISTO, 'section[aria-label="Simulador"]'), 'si aún no inviertes, sale antes del simulador')
    foto(pg, 'ap01_listo')
    # La guía
    res.comprobar(pg.locator(f'{GUIA} details').count() == 7, 'la guía tiene 7 apartados')
    pg.click(f'{GUIA} summary:has-text("¿Por qué invertir")')
    res.comprobar('unos 820 €' in pg.inner_text(GUIA), 'abrir un apartado lo enseña (la inflación con las cifras del simulador)')
    pg.click(f'{GUIA} summary:has-text("Las comisiones")')
    res.comprobar('€ menos' in pg.inner_text(f'{GUIA} details:has-text("Las comisiones")'), 'las comisiones, con cuánto menos tendrías con un fondo caro')
    pg.click(f'{GUIA} summary:has-text("Cómo empezar")')
    res.comprobar(pg.locator(f'{GUIA} details:has-text("Cómo empezar") li').count() == 6, '«Cómo empezar» son 6 pasos')
    foto(pg, 'ap02_guia')
    pg.close()

    # ── Sin colchón: te faltan X y se puede crear la meta ──
    base = datos(banco=1000)
    pg = abrir(b, errores, base)
    texto = pg.inner_text(LISTO)
    res.comprobar('Primero, un colchón' in texto and 'unos 2.400 €' in texto and 'Te faltan 1.400 €' in texto, 'sin colchón: cuánto conviene tener (3 meses de gastos) y cuánto falta')
    pg.click('[data-accion="crear-meta-colchon"]'); pg.wait_for_timeout(400)
    metas = base.tablas['pj_metas']
    res.comprobar(len(metas) == 1 and metas[0]['nombre'] == 'Colchón para imprevistos' and float(metas[0]['objetivo']) == 2400 and float(metas[0]['ahorrado']) == 1000,
                  '«Crear la meta del colchón» la crea con lo que conviene tener y lo que ya tienes')
    res.comprobar(pg.locator('[data-accion="crear-meta-colchon"]').count() == 0 and pg.locator(f'{LISTO} a[href="#/metas"]').count() == 1, 'después lleva a la meta en vez de crear otra')
    pg.close()

    # ── Gasta más de lo que entra ──
    pg = abrir(b, errores, datos(banco=9000, gasto=1300))
    texto = pg.inner_text(LISTO)
    res.comprobar('Primero, que te sobre algo cada mes' in texto and pg.locator(f'{LISTO} a[href="#/resumen"]').count() == 1, 'si gastas más de lo que entra, lo dice y lleva a ver en qué se va')
    pg.close()

    # ── Sin cuentas ni movimientos: faltan datos, y dice cómo saberlo ──
    pg = abrir(b, errores, datos(banco=None, movimientos=False))
    texto = pg.inner_text(LISTO)
    res.comprobar('Faltan datos para saberlo' in texto and '«Tu dinero»' in texto, 'sin datos lo dice y explica qué apuntar')
    pg.close()

    # ── Ya inviertes: después del simulador, y lo invertido no cuenta como colchón ──
    pg = abrir(b, errores, datos(banco=1000, inversion=True))
    res.comprobar(antes_que(pg, 'section[aria-label="Simulador"]', LISTO), 'si ya inviertes, sale después del simulador')
    res.comprobar('Primero, un colchón' in pg.inner_text(LISTO), 'lo invertido no cuenta como colchón')
    res.comprobar(not pg.is_visible('#aviso-error'), 'sin avisos de error')
    b.close()

res.terminar(errores)
