// Metas invertidas: una meta a largo plazo (el piso, el coche…) puede ir invertida con un perfil (pj_metas.perfil). La hoja
// «¿La inviertes?» compara cuánto apartar al mes sin invertir y con cada perfil, dice cuál suele encajar con el plazo y
// avisa si quedan menos de 5 años o si es el colchón para imprevistos. En Metas, cada meta invertida lo dice; en
// Inversión, «Tus metas» las reúne y propone invertir las que son a más de 5 años. Todo orientativo.

import { ic } from '../iconos.js';
import { esc, fmt0, hoyISO, planMetaInvertida, tasaDePerfil, nombrePerfil, esColchon, PLAZO_INVERTIR } from '../logica.js';
import { abrirHoja, cerrarHoja, cabeceraHoja, toast } from '../ui.js';
import * as D from '../datos.js';

const buscar = (E, id) => E.metas.find(m => String(m.id) === String(id));
const abierta = m => +m.ahorrado < +m.objetivo;
const anosTexto = a => a < 1 ? `${Math.max(1, Math.round(a * 12))} meses` : a < 1.5 ? '1 año' : `${Math.floor(a)} años`;
const fechaLarga = f => new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

// Lo que la tarjeta de la meta dice de su inversión (o el enlace para invertirla)
export function enMeta(E, m) {
  if (!E.conPerfil || !abierta(m)) return '';
  const x = planMetaInvertida(m);
  if (!m.perfil) return esColchon(m) || x.anos != null && x.anos < 3 ? ''
    : `<button type="button" class="enlace con-icono" style="align-self:flex-start;padding:4px 0;font-weight:500" data-accion="invertir-meta" data-id="${esc(m.id)}">${ic('tendencia', 'ic-s')}¿La inviertes?</button>`;
  const aviso = esColchon(m) ? 'Un colchón para imprevistos mejor sin invertir: lo puedes necesitar de golpe, justo cuando la bolsa esté baja.'
    : x.corto ? `Quedan menos de ${PLAZO_INVERTIR} años: si la bolsa baja justo antes, podrías tener menos de lo que necesitas.` : '';
  return `<button type="button" class="enlace con-icono" style="align-self:flex-start;padding:4px 0;font-weight:500;text-align:left" data-accion="invertir-meta" data-id="${esc(m.id)}">
      ${ic('tendencia', 'ic-s')}Invertida · ${esc(nombrePerfil(m.perfil))} (${tasaDePerfil(m.perfil)} % al año) · Cambiar</button>
    ${aviso ? `<span class="nota" style="display:flex;gap:6px;color:var(--aviso-texto)">${ic('alerta', 'ic-s')}<span>${aviso}</span></span>` : ''}`;
}

// En Inversión: las metas invertidas y las que son a más de 5 años (con lo que ahorrarías al mes invirtiéndolas)
export function seccion(E) {
  if (!E.conPerfil) return '';
  const invertidas = E.metas.filter(m => abierta(m) && m.perfil);
  const largas = E.metas.filter(m => abierta(m) && !m.perfil && !esColchon(m)).map(m => ({ m, x: planMetaInvertida({ ...m, perfil: 'equilibrado' }) }))
    .filter(({ x }) => x.anos >= PLAZO_INVERTIR && x.sinInvertir - x.mensual >= 1);
  if (!invertidas.length && !largas.length) return '';
  const fila = (m, detalle) => `<button type="button" class="fila" data-accion="invertir-meta" data-id="${esc(m.id)}">
      <span class="ficha" style="font-size:19px">${esc(m.emoji || '🎯')}</span>
      <span class="cuerpo"><span class="concepto">${esc(m.nombre)}</span><span class="detalle">${detalle}</span></span>
      <span class="importe num" style="font-size:14px">${fmt0(m.ahorrado)} <span class="nota">de ${fmt0(m.objetivo)}</span></span></button>`;
  return `<section class="tarjeta" aria-label="Tus metas invertidas" style="gap:4px">
    <h2 class="h2" style="margin-bottom:4px">Tus metas</h2>
    ${invertidas.map(m => {
      const x = planMetaInvertida(m);
      const detalle = x.mensual == null ? `${esc(nombrePerfil(m.perfil))} · ponle fecha para saber cuánto apartar`
        : x.mensual > 0 ? `${esc(nombrePerfil(m.perfil))} · ${fmt0(x.mensual)} al mes para llegar a tiempo` : `${esc(nombrePerfil(m.perfil))} · con lo que llevas, llegarías`;
      return fila(m, detalle + (x.corto ? ' · <b style="color:var(--aviso-texto)">menos de 5 años</b>' : ''));
    }).join('')}
    ${largas.map(({ m, x }) => fila(m, `Es a ${anosTexto(x.anos)}: invirtiéndola apartarías unos <b>${fmt0(x.mensual)}</b> al mes en vez de ${fmt0(x.sinInvertir)}`)).join('')}
  </section>`;
}

// «¿La inviertes?»: cuánto al mes sin invertir y con cada perfil (elegir uno lo guarda; cambiar la fecha también)
export function hojaInvertir(E, id) {
  const m = buscar(E, id);
  if (!m) return;
  const x = planMetaInvertida(m);
  const elegido = m.perfil || '';
  const opciones = x.opciones.map(o => `<button type="button" class="fila" style="gap:10px" data-accion="poner-perfil-meta" data-id="${esc(m.id)}" data-perfil="${o.perfil}" aria-pressed="${o.perfil === elegido}">
      <span class="opcion-marca">${o.perfil === elegido ? ic('ok', 'ic-s') : ''}</span>
      <span class="cuerpo"><span class="concepto">${o.nombre}${o.perfil ? ` <span class="nota">· ${o.tasa} % al año</span>` : ''}</span>
        ${x.encaja === o.perfil ? '<span class="detalle" style="color:var(--positivo);font-weight:600">Suele encajar con tu plazo</span>' : ''}</span>
      ${o.mensual == null ? '' : `<span class="importe num" style="font-size:15px">${o.mensual > 0 ? `${fmt0(o.mensual)}<span class="nota"> /mes</span>` : '<span class="nota">ya llegas</span>'}</span>`}</button>`).join('');
  const avisos = [
    esColchon(m) ? 'Un colchón para imprevistos mejor sin invertir: lo puedes necesitar de golpe, justo cuando la bolsa esté baja.' : '',
    x.corto ? `Quedan ${anosTexto(x.anos)}. Para metas de menos de ${PLAZO_INVERTIR} años, mejor sin invertir o, como mucho, con el perfil prudente: si la bolsa baja justo antes, podrías tener menos de lo que necesitas.` : ''
  ].filter(Boolean);
  abrirHoja(`${cabeceraHoja('¿La inviertes?', `${esc(m.emoji || '🎯')} ${esc(m.nombre)} · ${fmt0(m.ahorrado)} de ${fmt0(m.objetivo)}`)}
    <p class="texto-2" style="font-size:14px;line-height:1.5;margin-top:-6px">Si inviertes el dinero de esta meta, crece con el tiempo y necesitas apartar menos cada mes. A cambio, su valor sube y baja por el camino.</p>
    ${x.dias == null || x.dias <= 0 ? '<p class="nota" style="margin-top:-6px">Ponle una fecha (abajo) para saber cuánto apartar al mes con cada opción.</p>' : ''}
    <div role="group" aria-label="Cómo la llevas">${opciones}</div>
    ${x.mensual != null ? `<p class="nota" style="margin-top:-6px">Lo que pondrías al mes para llegar a ${fmt0(m.objetivo)}${m.fecha_limite ? ` en ${fechaLarga(m.fecha_limite)}` : ''}, contando con lo que ya llevas.${m.perfil && x.solo > +m.ahorrado ? ` Sin poner nada más, lo que llevas serían unos ${fmt0(x.solo)}.` : ''}</p>` : ''}
    <label class="campo">¿Para cuándo la quieres?<input type="date" id="meta-inv-fecha" data-cambio="meta-inv-fecha" data-id="${esc(m.id)}" min="${hoyISO(1)}" value="${m.fecha_limite || ''}"></label>
    ${avisos.map(a => `<p class="nota" style="display:flex;gap:8px;color:var(--aviso-texto);background:var(--aviso-fondo);border-radius:12px;padding:10px 12px">${ic('alerta', 'ic-s')}<span>${a}</span></p>`).join('')}
    ${x.anos ? `<button type="button" class="boton suave peq" data-accion="meta-al-simulador" data-id="${esc(m.id)}">${ic('grafico')}Verlo en el simulador</button>` : ''}
    <p class="nota">Rentabilidades fijas y orientativas, como en el simulador: en la realidad sube unos años y baja otros. La app no mueve tu dinero: si la inviertes, hazlo en tu banco o bróker.</p>`, '¿La inviertes?');
}

async function guardar(ctx, m, cambios, aviso) {
  if (!await D.actualizarMeta(m.id, cambios)) return;
  Object.assign(m, cambios);
  if (aviso) toast(aviso);
  ctx.pintar();
  hojaInvertir(ctx.E, m.id);
}

export const acciones = {
  'invertir-meta': (ctx, el) => hojaInvertir(ctx.E, el.dataset.id),
  'poner-perfil-meta': (ctx, el) => {
    const m = buscar(ctx.E, el.dataset.id), perfil = el.dataset.perfil || null;
    if (!m || (m.perfil || null) === perfil) return;
    guardar(ctx, m, { perfil }, perfil ? `«${m.nombre}» va invertida (${nombrePerfil(perfil).toLowerCase()})` : `«${m.nombre}» ya no va invertida`);
  },
  'meta-al-simulador': (ctx, el) => {
    const m = buscar(ctx.E, el.dataset.id);
    const x = m && planMetaInvertida(m);
    if (!x?.anos) return;
    Object.assign(ctx.E.inv, { modo: 'objetivo', objetivo: +m.objetivo, inicial: +m.ahorrado, anos: Math.min(40, Math.max(1, Math.round(x.anos))), perfil: m.perfil || x.encaja || 'prudente', inflacion: false });
    // Ya en Inversión (desde «Tus metas») no cambia la dirección: se cierra la hoja y se repinta
    if (location.hash === '#/inversion') { cerrarHoja(); ctx.pintar(); } else location.hash = '#/inversion';
    setTimeout(() => document.getElementById('inv-resultado')?.scrollIntoView({ block: 'start' }), 50);
  }
};

export const cambios = {
  'meta-inv-fecha': (ctx, el) => {
    const m = buscar(ctx.E, el.dataset.id);
    if (!m || !el.value || el.value === m.fecha_limite) return;
    guardar(ctx, m, { fecha_limite: el.value }, '');
  }
};
