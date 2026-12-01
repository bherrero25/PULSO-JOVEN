"""Modo oscuro (demo): «Automático» sigue al sistema; «Claro» u «Oscuro» elegidos en «Tu cuenta» mandan aunque el
sistema diga otra cosa y se recuerdan al volver a abrir (también el color de la barra del navegador); en oscuro, los
textos tienen contraste suficiente sobre las tarjetas; y en la hoja de estilos no quedan colores puestos a mano fuera de
los colores con nombre (si no, algo se quedaría claro en modo oscuro)."""
import os, re
from playwright.sync_api import sync_playwright
from comun import Resultado, lanzar, pagina, foto, REPO

res = Resultado('Modo oscuro')
OSCURO, CLARO = 'rgb(14, 16, 19)', 'rgb(244, 245, 247)'
fondo = lambda pg: pg.evaluate('getComputedStyle(document.body).backgroundColor')
barra = lambda pg: pg.evaluate('document.querySelector(\'meta[name="theme-color"]\').content')


def abrir_cuenta(pg):
    pg.locator('[data-accion="cuenta"]:visible').first.click(); pg.wait_for_selector('[data-accion="tema"]')


def contraste(pg, sel_texto, sel_fondo):
    """Relación de contraste (WCAG) entre el color del texto de un elemento y el fondo de otro."""
    return pg.evaluate("""([a, b]) => {
      const rgb = s => s.match(/\\d+(\\.\\d+)?/g).slice(0, 3).map(Number);
      const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
      const x = lum(rgb(getComputedStyle(document.querySelector(a)).color)), y = lum(rgb(getComputedStyle(document.querySelector(b)).backgroundColor));
      return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
    }""", [sel_texto, sel_fondo])


with sync_playwright() as p:
    b = lanzar(p); errores = []

    # ── Automático: sigue al sistema ──
    pg = pagina(b, errores); pg.emulate_media(color_scheme='dark')
    pg.goto('http://pulso.prueba/nueva/?demo#/inicio'); pg.wait_for_selector('.tarjeta-tinta')
    res.comprobar(fondo(pg) == OSCURO and barra(pg) == '#0E1013', 'con el sistema en oscuro, la app se ve oscura (y la barra del navegador también)')
    res.comprobar(pg.get_attribute('html', 'data-tema') is None, 'en «Automático» no se fuerza ningún modo')
    # Contraste en oscuro: texto normal y secundario sobre una tarjeta, y el detalle de una fila
    res.comprobar(contraste(pg, '.tarjeta .h2', '.tarjeta') >= 7, 'en oscuro, los títulos se leen bien sobre las tarjetas')
    res.comprobar(contraste(pg, '.fila .detalle', '.tarjeta') >= 4.5, 'y los textos secundarios también (contraste de 4,5 o más)')
    foto(pg, 'mo01_inicio_oscuro')
    pg.emulate_media(color_scheme='light'); pg.wait_for_timeout(200)
    res.comprobar(fondo(pg) == CLARO and barra(pg) == '#F4F5F7', 'si el sistema cambia a claro con la app abierta, cambia sola')

    # ── Elegido a mano: manda sobre el sistema y se recuerda ──
    abrir_cuenta(pg)
    res.comprobar(pg.get_attribute('[data-accion="tema"][data-valor="auto"]', 'aria-pressed') == 'true', '«Tu cuenta» tiene la apariencia, con «Automático» marcado')
    pg.click('[data-accion="tema"][data-valor="oscuro"]'); pg.wait_for_timeout(200)
    res.comprobar(fondo(pg) == OSCURO and pg.get_attribute('html', 'data-tema') == 'oscuro' and barra(pg) == '#0E1013', '«Oscuro» se ve oscuro aunque el sistema esté en claro')
    foto(pg, 'mo02_cuenta', False)
    pg.reload(); pg.wait_for_selector('.tarjeta-tinta')
    res.comprobar(fondo(pg) == OSCURO and barra(pg) == '#0E1013', 'y se recuerda al volver a abrir la app')
    pg.emulate_media(color_scheme='dark'); abrir_cuenta(pg)
    pg.click('[data-accion="tema"][data-valor="claro"]'); pg.wait_for_timeout(200)
    res.comprobar(fondo(pg) == CLARO and barra(pg) == '#F4F5F7', '«Claro» se ve claro aunque el sistema esté en oscuro')
    pg.click('[data-accion="tema"][data-valor="auto"]'); pg.wait_for_timeout(200)
    res.comprobar(fondo(pg) == OSCURO and pg.get_attribute('html', 'data-tema') is None, 'al volver a «Automático», sigue otra vez al sistema')
    pg.close()

    # ── La pantalla de entrar también ──
    pg = pagina(b, errores); pg.emulate_media(color_scheme='dark')
    pg.goto('http://pulso.prueba/nueva/'); pg.wait_for_selector('.entrar')
    res.comprobar(fondo(pg) == OSCURO, 'la pantalla de entrar también sigue el modo oscuro')
    b.close()

# ── En la hoja de estilos, los colores van con nombre (salvo el blanco sobre la tinta) ──
css = open(os.path.join(REPO, 'nueva', 'css', 'estilos.css'), encoding='utf-8').read()
reglas = '\n'.join(l for l in css.split('\n') if not l.strip().startswith('--'))
sueltos = sorted(set(re.findall(r'#[0-9A-Fa-f]{3,8}\b', reglas)) - {'#fff'})
res.comprobar(not sueltos, f'la hoja de estilos no tiene colores puestos a mano fuera de los colores con nombre {sueltos or ""}')

res.terminar(errores)
