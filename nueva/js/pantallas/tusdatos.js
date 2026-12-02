// Tus datos (RGPD): descargar todo lo tuyo (JSON completo o los movimientos para Excel) y borrarlo, desde «Tu cuenta».
// Borrar usa pj_borrar_mis_datos (sql/2026-12-borrar-datos.sql); la cuenta de acceso no se borra (el proyecto de Supabase
// la comparte con otra app): para eso, se escribe al contacto de legal.js (o, mientras no lo hay, a quien te invitó).

import { ic } from '../iconos.js';
import { esc, infoCategoria, formaDePago, propositoPaso, partesDe, esManual, destinoManual, nombreCuenta, hoyISO } from '../logica.js';
import { conceptoVisible } from '../componentes.js';
import { resumenPartes } from './dividir.js';
import { abrirHoja, cerrarHoja, cabeceraHoja, toast } from '../ui.js';
import { A_QUIEN_ESCRIBIR } from '../legal.js';
import * as D from '../datos.js';

export const bloque = () => `<div class="campo"><span>Tus datos</span>
    <button type="button" class="boton suave peq" data-accion="descargar-datos">${ic('descargar')}Descargar mis datos</button>
    <button type="button" class="boton peligro peq" data-accion="borrar-datos">${ic('papelera')}Borrar mis datos</button>
    <a href="privacidad.html" target="_blank" rel="noopener" class="nota" style="text-decoration:underline;align-self:flex-start">Privacidad y condiciones</a></div>`;

function descargar(nombre, contenido, tipo) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// ─── CSV para Excel (separado por «;», con coma decimal y BOM, como lo abre el Excel en español) ───
const DONDE = { efectivo: 'Efectivo', apple_pay: 'Apple Pay (aún sin juntar con el banco)', previsto: 'Previsto', liberado: 'Me lo quedo (dinero de paso)' };
function cuentaCSV(t, E) {
  const nombre = clave => (E.cuentas || []).find(c => c.clave === clave)?.nombre || nombreCuenta(clave);
  if (esManual(t)) return destinoManual(t) ? `Apuntado a mano · ${nombre(destinoManual(t))}` : 'Apuntado a mano';
  return DONDE[t.cuenta] || nombre(t.cuenta);
}
// El concepto de un Bizum o una transferencia lo escribe quien envía el dinero: si empieza por = + - @, Excel lo tomaría
// por una fórmula, así que se le pone delante un apóstrofo
const celda = v => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const euros = n => n.toFixed(2).replace('.', ',');
export function movimientosCSV(E) {
  const cabecera = ['Fecha', 'Concepto', 'Concepto del banco', 'Importe (€)', 'Categoría', 'Forma de pago', 'Cuenta', 'Retenido', 'Dinero de paso para', 'Dividido en'];
  const filas = [...E.txs].sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.id).localeCompare(String(b.id))).map(t => [
    celda(t.fecha), celda(conceptoVisible(t)), celda(t.descripcion), euros(t.tipo === 'ingreso' ? +t.importe : -t.importe),
    celda(infoCategoria(t.categoria).nombre), celda(formaDePago(t)), celda(cuentaCSV(t, E)), t.pendiente ? 'Sí' : '',
    celda(propositoPaso(t) || ''), celda(partesDe(t).length ? resumenPartes(t) : '')
  ].join(';'));
  return '﻿' + [cabecera.map(celda).join(';'), ...filas].join('\r\n') + '\r\n';
}

function hojaDescargar() {
  abrirHoja(`${cabeceraHoja('Descargar mis datos')}
    <p class="texto-2" style="font-size:14px;line-height:1.5;margin-top:-6px">Una copia de todo lo que tienes en Pulso Joven. Es tuya: puedes guardarla o llevártela a otra app.</p>
    <button type="button" class="boton peq" data-accion="descargar-json">${ic('descargar')}Todo (archivo JSON)</button>
    <span class="nota" style="margin-top:-6px">Movimientos, cuentas, presupuestos, metas, movimientos fijos, lo que la app ha aprendido de tus categorías y los formatos de tus extractos.</span>
    <button type="button" class="boton suave peq" data-accion="descargar-csv">${ic('descargar')}Movimientos para Excel (CSV)</button>
    <span class="nota" style="margin-top:-6px">Una fila por movimiento, con la fecha, el concepto, el importe, la categoría y la forma de pago.</span>`, 'Descargar mis datos');
}

function hojaBorrar() {
  abrirHoja(`${cabeceraHoja('Borrar todos tus datos')}
    <p class="texto-2" style="font-size:14px;line-height:1.5;margin-top:-6px">Se borrarán para siempre tus movimientos, cuentas, presupuestos, metas y movimientos fijos, lo que la app ha aprendido de tus categorías, los formatos de tus extractos y el código del atajo de Apple Pay. <b>No se puede deshacer.</b></p>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--fondo);border-radius:12px;padding:10px 12px;font-size:13px">
      <span class="texto-2">¿Quieres guardar una copia antes?</span><button type="button" class="enlace" data-accion="descargar-datos">Descargar</button></div>
    <label class="campo">Para confirmar, escribe BORRAR<input type="text" id="borrar-confirmacion" data-entrada="borrar-confirmacion" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
    <button type="button" class="boton peligro" id="boton-borrar" data-accion="confirmar-borrado" disabled>${ic('papelera')}Borrar mis datos</button>
    <p class="nota">Tu usuario para entrar (email y contraseña) no se borra con esto. Si quieres borrarlo también, escribe a ${esc(A_QUIEN_ESCRIBIR)}.</p>`, 'Borrar mis datos');
}

export const acciones = {
  'descargar-datos': () => hojaDescargar(),
  'descargar-json': async (ctx, el) => {
    const { E } = ctx;
    el.disabled = true;
    const tablas = await D.exportarDatos(E);
    el.disabled = false;
    if (!tablas) return;
    const datos = { app: 'Pulso Joven', formato: 1, exportado: new Date().toISOString(), cuenta: { email: E.usuario?.email || null, nombre: E.nombre }, tablas };
    descargar(`pulso-joven-mis-datos-${hoyISO()}.json`, JSON.stringify(datos, null, 2), 'application/json');
    const n = Object.values(tablas).reduce((s, filas) => s + filas.length, 0);
    toast(`Descargados tus datos: ${n} registros`);
  },
  'descargar-csv': (ctx) => {
    descargar(`pulso-joven-movimientos-${hoyISO()}.csv`, movimientosCSV(ctx.E), 'text/csv;charset=utf-8');
    toast(`Descargados ${ctx.E.txs.length} movimientos`);
  },
  'borrar-datos': () => hojaBorrar(),
  'confirmar-borrado': async (ctx, el) => {
    if (document.getElementById('borrar-confirmacion')?.value.trim().toUpperCase() !== 'BORRAR') return;
    el.disabled = true;
    const r = await D.borrarMisDatos();
    if (!r) { el.disabled = false; return; }
    if (r.demo) { cerrarHoja(); toast('En la demo no se borra nada'); return; }
    if (r.falta) {
      abrirHoja(`${cabeceraHoja('Falta un paso en la base de datos')}
        <p class="texto-2" style="font-size:14px;line-height:1.5">Para poder borrar los datos hay que ejecutar una vez en Supabase el texto <b>sql/2026-12-borrar-datos.sql</b> del proyecto. No se ha borrado nada.</p>`, 'Falta un paso');
      return;
    }
    const total = Object.values(r.borradas).reduce((s, n) => s + Number(n || 0), 0);
    // Lo que la app guarda en este dispositivo (salvo la apariencia) también se va
    try { Object.keys(localStorage).filter(k => k.startsWith('pj_') && k !== 'pj_tema').forEach(k => localStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
    try { sessionStorage.setItem('pj_aviso_entrar', `Hemos borrado todos tus datos de Pulso Joven (${total} registros). Tu usuario para entrar sigue existiendo; si quieres borrarlo también, escribe a ${A_QUIEN_ESCRIBIR}.`); } catch { /* sin almacenamiento */ }
    await D.salir();
    location.href = location.pathname;
  }
};

export const entradas = {
  'borrar-confirmacion': (ctx, el) => { const b = document.getElementById('boton-borrar'); if (b) b.disabled = el.value.trim().toUpperCase() !== 'BORRAR'; }
};
