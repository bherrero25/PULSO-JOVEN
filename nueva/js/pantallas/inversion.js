// Inversión: tus inversiones (cuentas de tipo «Inversión» de «Tu dinero»: lo que valen, lo que pusiste y lo que ganas, con
// su historial) y el simulador (con lo que ya tienes, «¿cuánto tendré?» o «quiero llegar a…», comisiones e inflación).
// Todo es orientativo: no es asesoramiento financiero.

import { ic } from '../iconos.js';
import { esc, fmt, fmt0, hoyISO, fechaCorta, resumenInversiones, evolucionInversiones, anotarHistorial, simularInversion, mensualParaObjetivo,
  ahorroMedio, PERFILES_INVERSION, COMISION_INDEXADO, COMISION_BANCO, INFLACION } from '../logica.js';
import { segmentoPlanes } from '../componentes.js';
import { abrirHoja, cabeceraHoja, toast } from '../ui.js';
import * as D from '../datos.js';
import * as metasinv from './metasinv.js';
import * as aprender from './aprender.js';

const redondo = n => Math.round(n * 100) / 100;
const conSigno = n => `${n < 0 ? '−' : '+'}${fmt(Math.abs(n))}`;
const pctTexto = p => p == null ? '' : `${p < 0 ? '−' : '+'}${Math.abs(p).toFixed(1).replace('.', ',')} %`;
const hace = d => d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`;
const resumen = E => E.cuentas ? resumenInversiones(E.cuentas) : null;
const buscar = (E, id) => (E.cuentas || []).find(c => String(c.id) === String(id));
const leerImporte = id => parseFloat(String(document.getElementById(id)?.value ?? '').replace(',', '.'));

export function render(E) {
  const R = resumen(E);
  const empezar = `${aprender.listo(E)}${aprender.guia()}`, yaInvierte = R?.lista.length > 0;
  return `<header class="cabecera"><h1 class="titulo num">Planes</h1><span class="sub">Inversión</span></header>${segmentoPlanes(E)}
  <div class="rejilla-auto">
    ${R ? tuyas(E, R) : ''}
    ${metasinv.seccion(E)}
    ${yaInvierte ? '' : empezar}
    ${simulador(E, R)}
    ${yaInvierte ? empezar : ''}
  </div>
  <p class="nota" style="display:flex;gap:8px;margin:0 4px">${ic('info', 'ic-s')}Las cifras del simulador son orientativas, con una rentabilidad anual fija. Las rentabilidades pasadas no garantizan las futuras. No es asesoramiento financiero.</p>`;
}

// ─── TUS INVERSIONES ───
function tuyas(E, R) {
  if (!R.lista.length) return `<section class="tarjeta" aria-label="Tus inversiones">
    <h2 class="h2">Tus inversiones</h2>
    <p class="texto-2" style="font-size:14px;line-height:1.5">¿Ya inviertes en un fondo indexado, un ETF o un plan? Apúntalo y verás cuánto has puesto, cuánto vale y cuánto ganas.</p>
    <button type="button" class="boton suave peq" data-accion="nueva-inversion">${ic('mas')}Añadir una inversión</button>
  </section>`;
  const evo = evolucionInversiones(E.cuentas);
  const gana = R.ganancia >= 0;
  const filas = R.lista.map(x => {
    const ganancia = x.ganancia == null ? '' : `<span style="color:${x.ganancia >= 0 ? 'var(--positivo)' : 'var(--critico-texto)'};font-weight:600">${conSigno(x.ganancia)} (${pctTexto(x.pct)})</span> · `;
    const cuando = x.dias > 30 ? '<b style="color:var(--aviso-texto)">actualiza el valor</b>' : `valor de ${hace(x.dias)}`;
    return `<button type="button" class="fila" data-accion="ver-inversion" data-id="${esc(x.c.id)}">
      <span class="ficha">${ic('tendencia')}</span>
      <span class="cuerpo"><span class="concepto">${esc(x.c.nombre)}</span><span class="detalle">${ganancia}${cuando}</span></span>
      <span class="importe num">${fmt(x.valor)}</span></button>`;
  }).join('');
  return `<section class="tarjeta-tinta" aria-label="Tus inversiones" style="gap:8px">
      <span class="etiqueta">${ic('tendencia', 'ic-s')}Tus inversiones valen</span>
      <span class="cifra num">${fmt(R.valor)}</span>
      ${E.conAportado && R.aportado > 0 ? `<span style="font-size:14px;line-height:1.45;color:var(--texto-claro)">Has puesto <b class="num">${fmt(R.aportado)}</b> · ${gana ? 'ganas' : 'pierdes'} <b class="num" style="white-space:nowrap;color:${gana ? 'var(--lima)' : 'var(--critico-sobre-tinta)'}">${conSigno(R.ganancia)} (${pctTexto(R.pct)})</b>${R.completo ? '' : ' <span class="nota" style="color:var(--texto-claro-2)">(en las que tienen apuntado lo que pusiste)</span>'}</span>` : ''}
      ${evo.length >= 2 ? graficoEvolucion(evo) : ''}
    </section>
    <section class="tarjeta lista" aria-label="Cada inversión">${filas}
      <button type="button" class="boton suave peq" style="border:none;margin:4px 0" data-accion="nueva-inversion">${ic('mas')}Añadir una inversión</button>
      ${E.conAportado ? '' : '<p class="nota" style="padding:0 0 12px">Para ver cuánto ganas con cada una, falta ejecutar una vez en Supabase el texto <b>sql/2026-12-inversiones.sql</b> del proyecto.</p>'}
    </section>`;
}

// Cómo han ido: lo que valían (lima) y lo que habías puesto (línea discontinua), según lo que has ido apuntando
function graficoEvolucion(evo) {
  const W = 320, H = 70, max = Math.max(...evo.map(p => Math.max(p.valor, p.aportado)), 1), min = Math.min(...evo.map(p => Math.min(p.valor, p.aportado)));
  const bajo = Math.max(0, min - (max - min) * 0.15), x = i => (i / (evo.length - 1) * W).toFixed(1), y = n => (H - (n - bajo) / (max - bajo || 1) * (H - 6) - 3).toFixed(1);
  const linea = k => evo.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p[k])}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de tus inversiones desde ${fechaCorta(evo[0].fecha)}" style="width:100%;height:auto;display:block;margin-top:6px">
      <path d="${linea('aportado')}" fill="none" style="stroke:var(--texto-claro-2)" stroke-width="1.5" stroke-dasharray="4 4"/>
      <path d="${linea('valor')}" fill="none" style="stroke:var(--lima)" stroke-width="2.5" stroke-linejoin="round"/>
    </svg>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--texto-claro-2)"><span>${fechaCorta(evo[0].fecha)}</span><span>— lo que vale · - - lo que pusiste</span><span>${fechaCorta(evo[evo.length - 1].fecha)}</span></div>`;
}

function hojaInversion(E, id) {
  const c = buscar(E, id);
  if (!c) return;
  const x = resumenInversiones([c]).lista[0];
  const linea = (texto, valor, color) => `<div style="display:flex;justify-content:space-between;gap:10px"><span>${texto}</span><b class="num"${color ? ` style="color:${color}"` : ''}>${valor}</b></div>`;
  const historial = (Array.isArray(c.historial) ? c.historial : []).slice(-6).reverse();
  abrirHoja(`${cabeceraHoja(esc(c.nombre), `Valor apuntado el ${fechaCorta(c.fecha_saldo)}`)}
    <div style="background:var(--fondo);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;font-size:14px">
      ${linea('Vale ahora', fmt(x.valor))}
      ${x.aportado != null ? linea('Has puesto', fmt(x.aportado)) + linea(x.ganancia >= 0 ? 'Ganas' : 'Pierdes', `${conSigno(x.ganancia)} (${pctTexto(x.pct)})`, x.ganancia >= 0 ? 'var(--positivo)' : 'var(--critico-texto)') : ''}
    </div>
    <label class="campo">¿Cuánto vale hoy? (€)<input type="number" id="inv-valor" inputmode="decimal" step="0.01" min="0" placeholder="${+c.saldo}"></label>
    <span class="nota" style="margin-top:-6px">Míralo en la app de tu bróker o de tu banco y escríbelo: la app no lo puede saber sola.</span>
    <button type="button" class="boton peq" data-accion="guardar-valor-inversion" data-id="${esc(c.id)}">Guardar el valor</button>
    ${E.conAportado ? `<div style="display:flex;flex-direction:column;gap:8px;background:var(--fondo);border-radius:14px;padding:12px">
      <b style="font-size:14px">¿Has puesto más dinero?</b>
      <div style="display:flex;gap:8px;align-items:flex-end"><label class="campo" style="flex:1">Cantidad (€)<input type="number" id="inv-aporte" inputmode="decimal" step="0.01" min="0.01" placeholder="100"></label>
        <button type="button" class="boton suave peq" data-accion="aportar-inversion" data-id="${esc(c.id)}">Añadir</button></div>
      <span class="nota">Se suma a lo que has puesto y a lo que vale. Si el dinero sale de tu banco, también puedes marcar esa transferencia como «Traspaso» y elegir esta inversión: se suma sola.</span>
    </div>` : ''}
    ${historial.length ? `<div><b style="font-size:14px">Lo que has ido apuntando</b>
      ${historial.map(p => `<div class="fila" style="padding:8px 0"><span class="cuerpo"><span class="concepto" style="font-size:14px">${fechaCorta(p.fecha)} ${p.fecha.slice(0, 4)}</span>${p.aportado != null ? `<span class="detalle">Habías puesto ${fmt(p.aportado)}</span>` : ''}</span><span class="importe num" style="font-size:14px">${fmt(p.valor)}</span></div>`).join('')}</div>` : ''}
    <button type="button" class="boton suave peq" data-accion="editar-cuenta" data-id="${esc(c.id)}">${ic('editar')}Cambiar el nombre o quitarla</button>`, c.nombre);
}

function hojaNueva(E) {
  abrirHoja(`${cabeceraHoja('Nueva inversión', 'Un fondo, un ETF, un plan…')}
    <label class="campo">Nombre<input type="text" id="inv-nombre" maxlength="40" placeholder="Fondo indexado mundial, ETF S&amp;P 500…"></label>
    <div class="par">
      <label class="campo">Vale hoy (€)<input type="number" id="inv-nuevo-valor" inputmode="decimal" step="0.01" min="0" placeholder="0,00"></label>
      ${E.conAportado ? '<label class="campo">Has puesto en total (€)<input type="number" id="inv-nuevo-aportado" inputmode="decimal" step="0.01" min="0" placeholder="0,00"></label>' : ''}
    </div>
    <p class="nota">Lo ves en la app de tu bróker o de tu banco. Cuenta en el total de «Tu dinero», pero no como ingreso ni gasto de ningún mes.</p>
    <button type="button" class="boton" data-accion="crear-inversion">Guardar</button>`, 'Nueva inversión');
}

// ─── SIMULADOR ───
const tasaDe = perfil => (PERFILES_INVERSION.find(p => p[0] === perfil) || PERFILES_INVERSION[1])[2];
const inicialDe = (E, R) => E.inv.inicial != null ? E.inv.inicial : Math.round(R?.valor || 0);
const EXTRA_BANCO = COMISION_BANCO - COMISION_INDEXADO; // lo que cobra de más un fondo caro (las rentabilidades ya cuentan con uno barato)

function simulador(E, R) {
  const v = E.inv, objetivo = v.modo === 'objetivo';
  const ahorro = ahorroMedio(E.txs);
  const sugerido = ahorro > 0 ? Math.max(10, Math.min(1000, Math.round(ahorro / 2 / 10) * 10)) : null;
  return `<div id="inv-resultado" style="display:flex;flex-direction:column;gap:12px">${resultado(E, R)}</div>
  <section class="tarjeta" aria-label="Simulador" style="gap:14px">
    <div class="fila-titulo"><h2 class="h2">Simulador</h2></div>
    <div class="segmentado" role="group" aria-label="Qué quieres saber">
      <button type="button" data-accion="inv-modo" data-valor="cuanto" aria-pressed="${!objetivo}">¿Cuánto tendré?</button>
      <button type="button" data-accion="inv-modo" data-valor="objetivo" aria-pressed="${objetivo}">Quiero llegar a…</button>
    </div>
    <label class="campo">Ya tienes invertido (€)<input type="number" id="inv-inicial" inputmode="decimal" min="0" step="10" value="${inicialDe(E, R)}" data-entrada="inv-inicial"></label>
    ${objetivo ? `<label class="campo">Quiero tener (€)<input type="number" id="inv-objetivo" inputmode="decimal" min="0" step="100" value="${v.objetivo}" data-entrada="inv-objetivo"></label>`
      : `<label class="campo" style="font-size:14px;color:var(--texto)"><span style="display:flex;justify-content:space-between"><span>Cada mes</span><b class="num" id="inv-mensual-txt">${v.mensual} €</b></span>
          <input type="range" min="10" max="1000" step="10" value="${v.mensual}" data-entrada="inv-mensual" style="accent-color:var(--acento);height:28px"></label>
        ${sugerido ? `<div style="display:flex;flex-direction:column;gap:6px;background:var(--fondo);border-radius:12px;padding:10px 12px;margin-top:-6px">
          <span class="nota">Estos meses te han sobrado de media unos ${fmt0(ahorro)} al mes. Invertir la mitad te deja margen para imprevistos.</span>
          <button type="button" class="enlace" style="align-self:flex-start;padding:2px 0" data-accion="inv-usar-ahorro" data-valor="${sugerido}">Poner ${sugerido} € al mes</button></div>` : ''}`}
    <label class="campo" style="font-size:14px;color:var(--texto)"><span style="display:flex;justify-content:space-between"><span>Durante</span><b class="num" id="inv-anos-txt">${v.anos} ${v.anos === 1 ? 'año' : 'años'}</b></span>
      <input type="range" min="1" max="40" step="1" value="${v.anos}" data-entrada="inv-anos" style="accent-color:var(--acento);height:28px"></label>
    <div class="rejilla-cats" style="grid-template-columns:repeat(3,minmax(0,1fr))" role="group" aria-label="Perfil">
      ${PERFILES_INVERSION.map(([k, n, t]) => `<button type="button" data-accion="inv-perfil" data-valor="${k}" aria-pressed="${v.perfil === k}"><b style="font-size:13px">${n}</b><span class="num nota">${t} % al año</span></button>`).join('')}
    </div>
    <label class="casilla"><input type="checkbox" data-cambio="inv-inflacion"${v.inflacion ? ' checked' : ''}> <span>Verlo en euros de hoy (descontando una inflación del ${INFLACION} % al año)</span></label>
  </section>`;
}

function resultado(E, R) {
  const v = E.inv, inicial = inicialDe(E, R), tasa = tasaDe(v.perfil);
  const anos = `${v.anos} ${v.anos === 1 ? 'año' : 'años'}`, infla = Math.pow(1 + INFLACION / 100, v.anos);
  let sim, cabeza, cifra, sub, comision;
  if (v.modo === 'objetivo') {
    const meta = v.inflacion ? v.objetivo * infla : v.objetivo; // en euros de dentro de N años
    const mensual = mensualParaObjetivo({ objetivo: meta, inicial, anos: v.anos, tasa });
    const caro = mensualParaObjetivo({ objetivo: meta, inicial, anos: v.anos, tasa, comision: EXTRA_BANCO });
    sim = simularInversion({ inicial, mensual, anos: v.anos, tasa });
    cabeza = `Para tener ${fmt0(v.objetivo)}${v.inflacion ? ' de hoy' : ''} en ${anos}`;
    cifra = mensual > 0 ? `${fmt0(mensual)} <span style="font-size:18px">al mes</span>` : 'No hace falta poner más';
    sub = mensual > 0 ? `Pondrías ${fmt0(sim.aportado)} en total · los intereses añadirían ${fmt0(sim.ganancia)}` : `Con lo que ya tienes llegarías, si rinde lo previsto`;
    comision = caro - mensual >= 1 ? `Con un fondo de comisiones altas (${String(COMISION_BANCO).replace('.', ',')} % al año en vez de ${String(COMISION_INDEXADO).replace('.', ',')} %) tendrías que poner unos <b>${fmt0(caro - mensual)} más al mes</b>.` : '';
  } else {
    sim = simularInversion({ inicial, mensual: v.mensual, anos: v.anos, tasa });
    const caro = simularInversion({ inicial, mensual: v.mensual, anos: v.anos, tasa, comision: EXTRA_BANCO });
    cabeza = `En ${anos} podrías tener`;
    cifra = fmt0(v.inflacion ? sim.final / infla : sim.final);
    sub = `Tú pones ${fmt0(sim.aportado)} · el interés compuesto añade ${fmt0(sim.ganancia)}${v.inflacion ? ` · son unos ${fmt0(sim.final)} de entonces` : ''}`;
    comision = sim.final - caro.final >= 1 ? `Con un fondo de comisiones altas (${String(COMISION_BANCO).replace('.', ',')} % al año en vez de ${String(COMISION_INDEXADO).replace('.', ',')} %) tendrías unos <b>${fmt0(sim.final - caro.final)} menos</b> al final.` : '';
  }
  return `<section class="tarjeta-tinta" aria-label="Resultado" style="gap:6px">
      <span class="etiqueta" style="gap:0">${cabeza}</span>
      <span class="num" style="font-size:40px;font-weight:600;line-height:1.05">${cifra}</span>
      <span class="lima" style="font-size:13px;font-weight:500">${sub}</span>
    </section>
    <section class="tarjeta" aria-label="Evolución" style="gap:10px">
      ${graficoSimulacion(sim)}
      ${comision ? `<p class="nota" style="display:flex;gap:8px;font-size:13px;color:var(--texto-2)">${ic('alerta', 'ic-s')}<span>${comision}</span></p>` : ''}
    </section>`;
}

function graficoSimulacion(sim) {
  const W = 320, B = 130, H = 120, max = Math.max(sim.final, sim.aportado, 1), anos = sim.puntos.length - 1;
  const y = n => (B - n / max * H).toFixed(1), x = i => (i / Math.max(anos, 1) * W).toFixed(1);
  const pts = sim.puntos.map((p, i) => [x(i), y(p.aportado), y(p.valor)]);
  const areaAp = `M0,${B} ` + pts.map(p => `L${p[0]},${p[1]}`).join(' ') + ` L${W},${B} Z`;
  const areaGan = 'M' + pts.map(p => `${p[0]},${p[2]}`).join(' L') + ' ' + pts.slice().reverse().map(p => `L${p[0]},${p[1]}`).join(' ') + ' Z';
  return `<svg viewBox="0 0 320 140" role="img" aria-label="Aportas ${fmt0(sim.aportado)} y los intereses suman ${fmt0(sim.ganancia)}" style="width:100%;height:auto;display:block">
      <line x1="0" y1="130" x2="320" y2="130" style="stroke:var(--rejilla-base)"/><line x1="0" y1="70" x2="320" y2="70" style="stroke:var(--rejilla)"/><line x1="0" y1="10" x2="320" y2="10" style="stroke:var(--rejilla)"/>
      <path d="${areaGan}" fill="#1baf7a" fill-opacity=".85"/><path d="${areaAp}" fill="#2a78d6" fill-opacity=".9"/>
      <path d="M${pts.map(p => `${p[0]},${p[2]}`).join(' L')}" fill="none" style="stroke:var(--acento)" stroke-width="2"/>
    </svg>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--eje)"><span>Hoy</span><span>Año ${Math.round(anos / 2)}</span><span>Año ${anos}</span></div>
    <div class="leyenda"><span><i class="cuadro" style="background:#2a78d6"></i>Lo que pones</span><span><i class="cuadro" style="background:#1baf7a"></i>Lo que generan los intereses</span></div>`;
}

const repintarResultado = ctx => { const caja = document.getElementById('inv-resultado'); if (caja) caja.innerHTML = resultado(ctx.E, resumen(ctx.E)); };

// ─── ACCIONES ───
async function guardarInversion(ctx, c, { saldo, aportado }, aviso) {
  const { E } = ctx, hoy = hoyISO();
  const extra = E.conAportado ? { aportado: aportado == null ? null : redondo(aportado), historial: anotarHistorial(c.historial, hoy, saldo, aportado) } : {};
  const fila = await D.guardarCuenta({ id: c.id, nombre: c.nombre, tipo: c.tipo, saldo: redondo(saldo), fecha_saldo: hoy, ...extra });
  if (!fila) return false;
  Object.assign(c, fila, extra);
  toast(aviso);
  ctx.pintar();
  hojaInversion(E, c.id);
  return true;
}

export const acciones = {
  'nueva-inversion': (ctx) => hojaNueva(ctx.E),
  'crear-inversion': async (ctx) => {
    const { E } = ctx, hoy = hoyISO();
    const nombre = document.getElementById('inv-nombre').value.trim(), valor = leerImporte('inv-nuevo-valor');
    const aportado = E.conAportado ? leerImporte('inv-nuevo-aportado') : NaN;
    if (!nombre) { document.getElementById('inv-nombre').focus(); toast('Ponle un nombre'); return; }
    if (!(valor >= 0)) { document.getElementById('inv-nuevo-valor').focus(); toast('Escribe cuánto vale hoy'); return; }
    const puesto = aportado >= 0 ? aportado : valor; // sin decirlo, se toma como puesto lo que vale (ni gana ni pierde)
    const extra = E.conAportado ? { aportado: redondo(puesto), historial: anotarHistorial([], hoy, valor, puesto) } : {};
    const fila = await D.guardarCuenta({ nombre, tipo: 'inversion', saldo: redondo(valor), fecha_saldo: hoy, ...extra });
    if (!fila) return;
    E.cuentas = [...E.cuentas, { ...fila, ...extra }];
    toast(`${nombre}: ${fmt(valor)}`);
    ctx.pintar();
    hojaInversion(E, fila.id);
  },
  'ver-inversion': (ctx, el) => hojaInversion(ctx.E, el.dataset.id),
  'guardar-valor-inversion': (ctx, el) => {
    const c = buscar(ctx.E, el.dataset.id), valor = leerImporte('inv-valor');
    if (!c) return;
    if (!(valor >= 0)) { document.getElementById('inv-valor').focus(); toast('Escribe cuánto vale hoy'); return; }
    guardarInversion(ctx, c, { saldo: valor, aportado: c.aportado == null ? null : +c.aportado }, `${c.nombre}: ${fmt(valor)}`);
  },
  'aportar-inversion': (ctx, el) => {
    const c = buscar(ctx.E, el.dataset.id), cantidad = leerImporte('inv-aporte');
    if (!c) return;
    if (!(cantidad > 0)) { document.getElementById('inv-aporte').focus(); toast('Escribe cuánto has puesto'); return; }
    const antes = c.aportado == null ? +c.saldo : +c.aportado;
    guardarInversion(ctx, c, { saldo: +c.saldo + cantidad, aportado: antes + cantidad }, `Añadidos ${fmt(cantidad)} a «${c.nombre}»`);
  },
  // Simulador
  'inv-modo': (ctx, el) => { ctx.E.inv.modo = el.dataset.valor; ctx.pintar(); },
  'inv-perfil': (ctx, el) => { ctx.E.inv.perfil = el.dataset.valor; ctx.pintar(); },
  'inv-usar-ahorro': (ctx, el) => { ctx.E.inv.mensual = Number(el.dataset.valor); ctx.pintar(); }
};

export const entradas = {
  'inv-inicial': (ctx, el) => { ctx.E.inv.inicial = Math.max(0, Number(el.value) || 0); repintarResultado(ctx); },
  'inv-objetivo': (ctx, el) => { ctx.E.inv.objetivo = Math.max(0, Number(el.value) || 0); repintarResultado(ctx); },
  'inv-mensual': (ctx, el) => { ctx.E.inv.mensual = Number(el.value); document.getElementById('inv-mensual-txt').textContent = el.value + ' €'; repintarResultado(ctx); },
  'inv-anos': (ctx, el) => { ctx.E.inv.anos = Number(el.value); document.getElementById('inv-anos-txt').textContent = `${el.value} ${el.value === '1' ? 'año' : 'años'}`; repintarResultado(ctx); }
};

export const cambios = {
  'inv-inflacion': (ctx, el) => { ctx.E.inv.inflacion = el.checked; repintarResultado(ctx); }
};
