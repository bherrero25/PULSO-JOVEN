// Modo claro u oscuro. «Automático» sigue al sistema (de día claro y de noche oscuro, si el móvil lo hace); «Claro» u
// «Oscuro» se eligen en «Tu cuenta» y se recuerdan en este dispositivo. index.html lo aplica antes de pintar nada (sin
// destello en blanco); aquí se cambia y se ajusta el color de la barra del navegador.

const CLAVE = 'pj_tema';
export const COLOR_BARRA = { claro: '#F4F5F7', oscuro: '#0E1013' }; // el --fondo de cada modo
let elegido = null; // por si el navegador no deja guardarlo: vale hasta recargar

const oscuroDelSistema = () => !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
export function temaElegido() {
  if (elegido) return elegido;
  try { const t = localStorage.getItem(CLAVE); return t === 'claro' || t === 'oscuro' ? t : 'auto'; } catch { return 'auto'; }
}
export const temaActual = () => { const t = temaElegido(); return t === 'auto' ? (oscuroDelSistema() ? 'oscuro' : 'claro') : t; };

export function aplicarTema() {
  const t = temaElegido();
  if (t === 'auto') delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = t;
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', COLOR_BARRA[temaActual()]));
}

export function elegirTema(t) {
  elegido = t;
  try { if (t === 'auto') localStorage.removeItem(CLAVE); else localStorage.setItem(CLAVE, t); } catch { /* sin almacenamiento */ }
  aplicarTema();
}

// En automático, si el sistema cambia de modo con la app abierta, la barra del navegador también
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', aplicarTema);

export const selectorTema = () => {
  const t = temaElegido(), b = (v, txt) => `<button type="button" data-accion="tema" data-valor="${v}" aria-pressed="${t === v}">${txt}</button>`;
  return `<div class="campo"><span>Apariencia</span>
    <div class="segmentado" role="group" aria-label="Apariencia">${b('auto', 'Automático')}${b('claro', 'Claro')}${b('oscuro', 'Oscuro')}</div>
    <span class="nota">«Automático» sigue el modo claro u oscuro de tu móvil. Se recuerda en este dispositivo.</span></div>`;
};

export const acciones = {
  'tema': (ctx, el) => {
    elegirTema(el.dataset.valor);
    document.querySelectorAll('[data-accion="tema"]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.valor === el.dataset.valor)));
  }
};
