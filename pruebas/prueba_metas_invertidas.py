"""Metas invertidas (Supabase simulado): una meta a largo plazo se puede invertir con un perfil y la app dice cuánto
apartar al mes (menos que sin invertir), cuál suele encajar con el plazo y avisa con menos de 5 años o si es el colchón;
no se ofrece en metas a menos de 3 años ni en el colchón; Inversión propone invertir las de más de 5 años; «Verlo en el
simulador» lo lleva con sus cifras; al crear una meta se puede elegir; sin la columna no se ofrece nada."""
import datetime
from playwright.sync_api import sync_playwright
from comun import Resultado, Supabase, lanzar, pagina, con_sesion, foto, euros, hoy, iso

res = Resultado('Metas invertidas')
tarjeta = lambda nombre: f'article.tarjeta:has-text("{nombre}")'
opcion = lambda perfil: f'.hoja-panel [data-accion="poner-perfil-meta"][data-perfil="{perfil}"]'
mensual = lambda pg, perfil: euros(pg.inner_text(f'{opcion(perfil)} .importe').split('/')[0])
METAS_INV = 'section[aria-label="Tus metas invertidas"]'


def datos(con_perfil=True):
    def meta(id, nombre, emoji, objetivo, ahorrado, fecha, perfil=None):
        return {'id': id, 'user_id': 'u1', 'nombre': nombre, 'emoji': emoji, 'objetivo': objetivo, 'ahorrado': ahorrado, 'fecha_limite': fecha, **({'perfil': perfil} if con_perfil else {})}
    metas = [meta(1, 'Viaje a Roma', '✈️', 800, 200, iso(-120)), meta(2, 'Entrada del piso', '🏠', 15000, 1800, iso(-7 * 365)),
             meta(3, 'Colchón para imprevistos', '🛟', 2000, 600, None, 'prudente' if con_perfil else None)]
    return Supabase({'pj_transacciones': [], 'pj_cuentas': [], 'pj_presupuestos': [], 'pj_metas': metas, 'pj_reglas_categoria': []})


with sync_playwright() as p:
    b = lanzar(p); errores = []
    base = datos(); M = {m['id']: m for m in base.tablas['pj_metas']}
    pg = pagina(b, errores); con_sesion(pg, base)
    pg.goto('http://pulso.prueba/nueva/#/metas'); pg.wait_for_selector(tarjeta('Entrada del piso'))
    res.comprobar(pg.locator(f'{tarjeta("Entrada del piso")} [data-accion="invertir-meta"]').count() == 1, 'una meta a 7 años ofrece «¿La inviertes?»')
    res.comprobar(pg.locator(f'{tarjeta("Viaje a Roma")} [data-accion="invertir-meta"]').count() == 0, 'una meta a 4 meses no')
    res.comprobar('mejor sin invertir' in pg.inner_text(tarjeta('Colchón')), 'el colchón invertido avisa de que mejor sin invertir')
    plan_sin = euros(pg.inner_text(tarjeta('Entrada del piso')).split('Aparta ')[1].split(' al mes')[0])

    # La hoja: cuánto al mes con cada opción
    pg.click(f'{tarjeta("Entrada del piso")} [data-accion="invertir-meta"]'); pg.wait_for_selector(opcion('equilibrado'))
    res.comprobar(pg.evaluate('document.activeElement.tagName') != 'INPUT', 'al abrir la hoja no se abre el calendario (nada con el cursor)')
    cifras = {k: mensual(pg, k) for k in ('', 'prudente', 'equilibrado', 'decidido')}
    res.comprobar(abs(cifras[''] - plan_sin) <= 1, '«Sin invertir» es lo mismo que el plan de la tarjeta')
    res.comprobar(cifras[''] > cifras['prudente'] > cifras['equilibrado'] > cifras['decidido'], 'cuanto más rentable el perfil, menos al mes')
    res.comprobar('Suele encajar' in pg.inner_text(opcion('equilibrado')), 'a 7 años, «equilibrado» suele encajar con el plazo')
    res.comprobar(pg.get_attribute(opcion(''), 'aria-pressed') == 'true', 'viene marcada «Sin invertir»')
    foto(pg, 'mi01_hoja', False)
    pg.click(opcion('equilibrado')); pg.wait_for_timeout(400)
    res.comprobar(M[2]['perfil'] == 'equilibrado', 'elegir un perfil lo guarda')
    res.comprobar(pg.get_attribute(opcion('equilibrado'), 'aria-pressed') == 'true', 'y la hoja lo marca')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    texto = pg.inner_text(tarjeta('Entrada del piso'))
    res.comprobar('Invertida · Equilibrado' in texto and 'invertidos' in texto, 'la tarjeta dice que va invertida')
    res.comprobar(abs(euros(texto.split('Aparta ')[1].split(' al mes')[0]) - cifras['equilibrado']) <= 1, 'y el plan al mes es el del perfil')

    # Cambiar la fecha a 2 años: avisa
    pg.click(f'{tarjeta("Entrada del piso")} [data-accion="invertir-meta"]'); pg.wait_for_selector('#meta-inv-fecha')
    dos = (hoy + datetime.timedelta(days=730)).isoformat()
    pg.fill('#meta-inv-fecha', dos); pg.wait_for_timeout(400)
    res.comprobar(M[2]['fecha_limite'] == dos, 'cambiar la fecha en la hoja la guarda')
    res.comprobar('menos de 5 años' in pg.inner_text('.hoja-panel') and 'Suele encajar' not in pg.inner_text(opcion('equilibrado')), 'con menos de 5 años avisa y ya no encaja el perfil')
    pg.click(opcion('')); pg.wait_for_timeout(400)
    res.comprobar(M[2]['perfil'] is None, '«Sin invertir» la deja sin invertir')
    pg.fill('#meta-inv-fecha', iso(-7 * 365)); pg.wait_for_timeout(300)
    pg.click(opcion('decidido')); pg.wait_for_timeout(300)

    # «Verlo en el simulador»
    pg.click('[data-accion="meta-al-simulador"]'); pg.wait_for_selector('#inv-objetivo')
    res.comprobar(float(pg.input_value('#inv-objetivo')) == 15000 and float(pg.input_value('#inv-inicial')) == 1800, '«Verlo en el simulador» lo abre con el objetivo y lo que llevas')
    res.comprobar(pg.get_attribute('[data-accion="inv-perfil"][data-valor="decidido"]', 'aria-pressed') == 'true' and '7 años' in pg.inner_text('#inv-anos-txt'), 'con su perfil y sus años')
    # En Inversión, «Tus metas»
    res.comprobar('Entrada del piso' in pg.inner_text(METAS_INV) and 'Decidido' in pg.inner_text(METAS_INV), 'Inversión enseña las metas invertidas')
    pg.close()

    # Inversión propone invertir las de más de 5 años
    base = datos(); pg = pagina(b, errores); con_sesion(pg, base)
    pg.goto('http://pulso.prueba/nueva/#/inversion'); pg.wait_for_selector(METAS_INV)
    texto = pg.inner_text(METAS_INV)
    res.comprobar('Entrada del piso' in texto and 'invirtiéndola apartarías' in texto and 'Viaje a Roma' not in texto, 'propone invertir la meta a 7 años (no la de 4 meses)')
    foto(pg, 'mi02_inversion', False)

    # Nueva meta invertida
    pg.goto('http://pulso.prueba/nueva/#/metas'); pg.wait_for_selector('[data-accion="nueva-meta"]')
    pg.click('[data-accion="nueva-meta"]'); pg.wait_for_selector('#meta-perfil')
    pg.fill('#meta-nombre', 'Coche'); pg.fill('#meta-objetivo', '8000'); pg.fill('#meta-fecha', iso(-6 * 365)); pg.select_option('#meta-perfil', 'decidido')
    pg.click('[data-accion="crear-meta"]'); pg.wait_for_timeout(400)
    nueva = [m for m in base.tablas['pj_metas'] if m['nombre'] == 'Coche']
    res.comprobar(len(nueva) == 1 and nueva[0]['perfil'] == 'decidido', 'al crear una meta se puede elegir invertirla')
    res.comprobar('Invertida · Decidido' in pg.inner_text(tarjeta('Coche')), 'y sale invertida')
    res.comprobar(not pg.is_visible('#aviso-error'), 'sin avisos de error')
    pg.close()

    # ── Sin la columna del perfil: no se ofrece ──
    base = datos(con_perfil=False); pg = pagina(b, errores); con_sesion(pg, base)
    pg.goto('http://pulso.prueba/nueva/#/metas'); pg.wait_for_selector(tarjeta('Entrada del piso'))
    res.comprobar(pg.locator('[data-accion="invertir-meta"]').count() == 0, 'sin la columna no se ofrece invertir')
    pg.click('[data-accion="nueva-meta"]'); pg.wait_for_selector('#meta-nombre')
    res.comprobar(pg.locator('#meta-perfil').count() == 0, 'ni al crear una meta')
    pg.fill('#meta-nombre', 'Moto'); pg.fill('#meta-objetivo', '3000'); pg.click('[data-accion="crear-meta"]'); pg.wait_for_timeout(400)
    res.comprobar('perfil' not in [m for m in base.tablas['pj_metas'] if m['nombre'] == 'Moto'][0], 'y al crearla no se manda la columna')
    pg.goto('http://pulso.prueba/nueva/#/inversion'); pg.wait_for_selector('section[aria-label="Simulador"]')
    res.comprobar(pg.locator(METAS_INV).count() == 0, 'ni Inversión enseña «Tus metas»')
    res.comprobar(not pg.is_visible('#aviso-error'), 'sin avisos de error')
    b.close()

res.terminar(errores)
