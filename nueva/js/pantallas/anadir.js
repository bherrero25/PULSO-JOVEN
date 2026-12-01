// Añadir: a mano con teclado, subiendo el extracto del banco o (más adelante) de forma automática

import { ic } from '../iconos.js';
import { esc, fmt, hoyISO, fechaCorta, RAPIDAS_GASTO, RAPIDAS_INGRESO, categoriaPorId, MEDIOS, nombreCuenta, infoCategoria, conciliarRetenidos, porRevisar, emparejarApuntados, CUENTA_MANUAL, BD, cuentaParaExtracto, detectarTraspasos, cuentasBanco, cuentaManual, cuentaPrincipal, claveCuentaBanco, esClaveBanco, numeroDeClave, bancoDeClave } from '../logica.js';
import { ficha, conceptoVisible } from '../componentes.js';
import { toast, abrirHoja, cabeceraHoja, confirmar } from '../ui.js';
import * as D from '../datos.js';
import { leerFilas, analizarExtracto, leerConFormato, proponerFormato, columnasArchivo, firmaFormato, formatoParaGuardar, formatosLocales, guardarFormatoLocal } from '../importar.js';
import { preguntarTraspaso, ajustarEfectivo } from './dinero.js';
import { preguntarPaso } from './paso.js';
import { preguntarDevolucion } from './devolucion.js';

// ─── A MANO ───
// La forma de pago se elige con botones; con Bizum o transferencia los textos hablan de enviar y recibir, y la categoría
// se puede dejar para luego (queda «por revisar»). Se puede abrir ya preparado con #/anadir?tipo=gasto&medio=bizum.
const LUEGO = 'luego';
const FORMAS = [['tarjeta', 'Tarjeta'], ['efectivo', 'Efectivo'], ['bizum', 'Bizum'], ['transferencia', 'Transferencia']];
const conPersona = medio => medio === 'bizum' || medio === 'transferencia';
const catPorDefecto = (tipo, medio) => conPersona(medio) ? LUEGO : tipo === 'gasto' ? 'comida' : 'mensualidad';
export function nuevoMovimiento({ tipo, medio } = {}) {
  const t = tipo === 'ingreso' ? 'ingreso' : 'gasto';
  const m = MEDIOS[medio] ? medio : t === 'gasto' ? 'tarjeta' : 'transferencia';
  return { tipo: t, importe: '', cat: catPorDefecto(t, m), catElegida: false, fecha: hoyISO(), medio: m, concepto: '', alBanco: false };
}
// Un ingreso en efectivo puede quedarse en mano o meterse en el banco (en el cajero o la oficina): entonces sale en el
// extracto, cuenta en «Tu dinero» y se juntará con su movimiento del banco
// (un traspaso en efectivo siempre: es sacar del banco o meter en él tus ahorros)
const vaAlBanco = n => n.medio !== 'efectivo' || n.cat === 'traspaso' || (n.tipo === 'ingreso' && n.alBanco);
function dondeEfectivo(n) {
  if (n.tipo !== 'ingreso' || n.medio !== 'efectivo' || n.cat === 'traspaso') return '';
  const b = (v, t) => `<button type="button" data-accion="donde-nuevo" data-valor="${v}" aria-pressed="${(v === 'banco') === !!n.alBanco}">${t}</button>`;
  return `<div class="formas" role="group" aria-label="Dónde está el dinero">${b('mano', 'Lo tengo en mano')}${b('banco', 'Lo he metido en el banco')}</div>`;
}
// Con varias cuentas de banco, a cuál va lo apuntado (para «Tu dinero» y para juntarlo con el extracto de esa cuenta)
function selectorCuenta(E, n) {
  const bancos = cuentasBanco(E.cuentas);
  if (bancos.length < 2 || !vaAlBanco(n)) return '';
  const principal = cuentaPrincipal(bancos).clave, elegida = n.cuentaBanco || principal;
  return `<label class="campo" style="gap:4px"><span class="solo-lector">Cuenta</span><select data-entrada="cuenta-nuevo" aria-label="Cuenta">
    ${bancos.map(c => `<option value="${esc(c.clave)}"${c.clave === elegida ? ' selected' : ''}>Cuenta: ${esc(c.nombre)}${c.clave === principal ? ' (principal)' : ''}</option>`).join('')}</select></label>`;
}

function textosNuevo(n) {
  const g = n.tipo === 'gasto';
  if (n.medio === 'bizum') return { tipos: ['Enviado', 'Recibido'], concepto: g ? '¿A quién?' : '¿De quién?', guardar: g ? 'Guardar Bizum enviado' : 'Guardar Bizum recibido', nombre: g ? 'Bizum enviado' : 'Bizum recibido' };
  if (n.medio === 'transferencia') return { tipos: ['Enviada', 'Recibida'], concepto: g ? '¿A quién o para qué?' : '¿De quién o de qué?', guardar: g ? 'Guardar transferencia' : 'Guardar transferencia recibida', nombre: g ? 'Transferencia enviada' : 'Transferencia recibida' };
  return { tipos: ['Gasto', 'Ingreso'], concepto: '¿Qué es? (opcional)', guardar: g ? 'Guardar gasto' : 'Guardar ingreso', nombre: g ? 'Gasto' : 'Ingreso' };
}

export function render(E) {
  const tab = E.tabAnadir;
  const pestaña = (k, t) => `<button type="button" role="tab" aria-selected="${tab === k}" data-accion="tab-anadir" data-valor="${k}">${t}</button>`;
  return `<div class="pantalla-anadir">
    <header>
      <a href="#/inicio" class="boton-redondo" aria-label="Cerrar">${ic('cerrar')}</a>
      <h1>Nuevo movimiento</h1>
      <span style="width:44px"></span>
    </header>
    <div class="segmentado" role="tablist" aria-label="Cómo añadirlo" style="margin:0 16px">${pestaña('mano', 'A mano')}${pestaña('extracto', 'Extracto')}${pestaña('auto', 'Automático')}</div>
    <div class="anadir-cuerpo">${tab === 'mano' ? aMano(E) : tab === 'extracto' ? extracto(E) : automatico(E)}</div>
  </div>`;
}

function aMano(E) {
  const n = E.nuevo;
  const ids = n.tipo === 'gasto' ? RAPIDAS_GASTO : RAPIDAS_INGRESO;
  const tx = textosNuevo(n);
  const boton = (k, t) => `<button type="button" data-accion="tipo-nuevo" data-valor="${k}" aria-pressed="${n.tipo === k}">${t}</button>`;
  const luego = `<button type="button" class="cat-chip" data-accion="cat-nuevo" data-valor="${LUEGO}" aria-pressed="${n.cat === LUEGO}">${ficha({ icono: 'otros', tipo: 'gasto' }, 'peq')}Lo decido luego</button>`;
  return `
    <div class="tipo" role="group" aria-label="Tipo">${boton('gasto', tx.tipos[0])}${boton('ingreso', tx.tipos[1])}</div>
    <div class="formas" role="group" aria-label="Forma de pago">${FORMAS.map(([k, t]) => `<button type="button" data-accion="forma-nuevo" data-valor="${k}" aria-pressed="${n.medio === k}">${t}</button>`).join('')}</div>
    ${dondeEfectivo(n)}
    ${selectorCuenta(E, n)}
    <div class="pantalla-importe num${n.importe ? '' : ' vacio-imp'}${n.tipo === 'ingreso' && n.importe ? ' positivo' : ''}" aria-live="polite">${n.importe ? (n.tipo === 'gasto' ? '−' : '+') + n.importe : '0'} €</div>
    <div class="chips sin-scroll" role="group" aria-label="Categoría">
      ${conPersona(n.medio) ? luego : ''}${ids.map(id => { const c = categoriaPorId(id); return `<button type="button" class="cat-chip" data-accion="cat-nuevo" data-valor="${id}" aria-pressed="${n.cat === id}">${ficha(c, 'peq')}${esc(c.nombre)}</button>`; }).join('')}${conPersona(n.medio) ? '' : luego}
    </div>
    <div class="par" style="grid-template-columns:minmax(0,1fr) 150px">
      <label class="campo"><span class="solo-lector">Concepto</span><input type="text" placeholder="${tx.concepto}" value="${esc(n.concepto)}" data-entrada="concepto-nuevo" maxlength="80"></label>
      <label class="campo"><span class="solo-lector">Fecha</span><input type="date" value="${n.fecha}" max="${hoyISO()}" data-entrada="fecha-nuevo"></label>
    </div>
    <div class="teclado" role="group" aria-label="Teclado">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0'].map(k => `<button type="button" class="num" data-accion="tecla" data-valor="${k}">${k}</button>`).join('')}
      <button type="button" data-accion="tecla" data-valor="borrar" aria-label="Borrar">${ic('borrar', 'ic-l')}</button>
    </div>
    <button type="button" class="boton" data-accion="guardar-nuevo">${tx.guardar}</button>`;
}

function extracto(E) {
  const imp = E.importacion;
  if (imp && imp.asistente) return asistenteColumnas(E);
  if (imp && imp.txs) {
    const fechas = [...imp.txs, ...imp.retenidosNuevos].map(t => t.fecha).sort();
    const pares = imp.pares || [];
    const separados = pares.filter(x => !x.unir).map(x => x.banco), unir = pares.filter(x => x.unir);
    const aImportar = [...imp.nuevas, ...separados.filter(t => !t.pendiente), ...imp.retenidosNuevos, ...separados.filter(t => t.pendiente)];
    const nNuevos = imp.nuevas.length + separados.filter(t => !t.pendiente).length;
    // Los traspasos marcados ya se ven en su recuadro: abajo solo el resto
    const enTraspaso = new Set((imp.traspasos || []).filter(x => x.unir).map(x => x.nuevo));
    const listaNuevos = [...imp.nuevas, ...imp.retenidosNuevos].filter(t => !enTraspaso.has(t));
    const hayCambios = aImportar.length || unir.length || imp.cobrados.length || imp.caducados.length || (imp.saldo && E.cuentas);
    const d = imp.destino, nombreDestino = d?.nombre || nombreCuenta(imp.banco);
    return `<section class="tarjeta" style="border:1px solid var(--linea-2)">
        <div style="display:flex;align-items:center;gap:10px">${'<span class="ficha">' + ic('banco') + '</span>'}
          <div style="display:flex;flex-direction:column;gap:2px"><b style="font-size:16px">${esc(imp.banco === 'generico' && d?.nombre ? d.nombre : nombreCuenta(imp.banco))} · ${imp.tipo === 'tarjeta' ? 'tarjeta' : imp.tipo === 'efectivo' ? 'efectivo' : 'cuenta'}</b>
          <span class="nota">${imp.txs.length} ${imp.txs.length === 1 ? 'movimiento' : 'movimientos'}${imp.retenidos?.length ? ` y ${imp.retenidos.length} ${imp.retenidos.length === 1 ? 'retenido' : 'retenidos'}` : ''} del ${fechaCorta(fechas[0])} al ${fechaCorta(fechas[fechas.length - 1])}</span></div></div>
        ${d && E.cuentas ? bloqueCuenta(d) : ''}
        <div class="dos-col">
          <div class="dato"><small style="color:var(--texto-3)">Nuevos</small><b class="num">${nNuevos}</b></div>
          <div class="dato"><small style="color:var(--texto-3)">Ya estaban</small><b class="num">${imp.yaEstaban}</b></div>
        </div>
        ${imp.retenidosNuevos.length || imp.cobrados.length || imp.caducados.length ? `<div style="background:var(--fondo);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:1.45;color:var(--texto-gris)">
          ${imp.retenidosNuevos.length ? `<span><b>${imp.retenidosNuevos.length} ${imp.retenidosNuevos.length === 1 ? 'retenido' : 'retenidos'}</b> (el banco aún no ${imp.retenidosNuevos.length === 1 ? 'lo ha' : 'los ha'} cobrado): ya ${imp.retenidosNuevos.length === 1 ? 'cuenta' : 'cuentan'} en tus gastos.</span>` : ''}
          ${imp.cobrados.length ? `<span><b>${imp.cobrados.length} ${imp.cobrados.length === 1 ? 'retenido ya cobrado' : 'retenidos ya cobrados'}</b>: se ${imp.cobrados.length === 1 ? 'convierte' : 'convierten'} en el movimiento definitivo, con la categoría que tenía.${imp.cobrados.filter(c => c.ajuste).map(c => ` En «${esc(conceptoVisible(c.retenido))}» se retuvieron ${fmt(c.retenido.importe)} y se han cobrado ${fmt(c.definitivo.importe)} (preautorización): se queda lo cobrado.`).join('')}</span>` : ''}
          ${imp.caducados.length ? `<span><b>${imp.caducados.length} ${imp.caducados.length === 1 ? 'retenido que ya no aparece' : 'retenidos que ya no aparecen'}</b> (${imp.caducados.length === 1 ? 'anulado' : 'anulados'} o con otro importe): se ${imp.caducados.length === 1 ? 'quita' : 'quitan'}.</span>` : ''}
        </div>` : ''}
        ${bloquePares(pares, true)}${bloquePares(pares, false)}${bloqueTraspasos(E, imp.traspasos || [])}
        ${imp.retenidosSinColumna ? `<p class="nota">Este extracto trae ${imp.retenidosSinColumna} ${imp.retenidosSinColumna === 1 ? 'movimiento retenido' : 'movimientos retenidos'}. Para incluirlos, hay que ejecutar en Supabase el texto <b>sql/2026-11-retenidos.sql</b>.</p>` : ''}
        ${imp.saldo ? `<div style="display:flex;justify-content:space-between;gap:10px;background:var(--fondo);border-radius:12px;padding:10px 12px;font-size:14px">
          <span>Saldo de ${esc(nombreDestino)} el ${fechaCorta(imp.saldo.fecha)}</span><b class="num" style="white-space:nowrap">${imp.saldo.valor < 0 ? '−' : ''}${fmt(imp.saldo.valor)}</b></div>` : ''}
        ${listaNuevos.length ? `<div>${listaNuevos.slice(0, 6).map(t => { const c = infoCategoria(t.categoria); return `<div class="fila">${ficha(c, 'peq')}<span class="cuerpo"><span class="concepto" style="font-size:14px">${esc(conceptoVisible(t))}</span><span class="detalle">${fechaCorta(t.fecha)} · ${esc(c.nombre)}${t.pendiente ? ' <span class="retenido">Retenido</span>' : ''}</span></span><span class="importe num${t.tipo === 'ingreso' ? ' positivo' : ''}" style="font-size:14px">${fmt(t.tipo === 'ingreso' ? +t.importe : -t.importe, true)}</span></div>`; }).join('')}
          ${listaNuevos.length > 6 ? `<p class="nota" style="padding-top:8px">y ${listaNuevos.length - 6} más</p>` : ''}</div>` : `<p class="nota">${pares.length ? 'No hay más movimientos nuevos en este archivo.' : 'Todos los movimientos de este archivo ya estaban guardados.'}</p>`}
      </section>
      ${hayCambios ? `<button type="button" class="boton" data-accion="confirmar-importacion"${imp.guardando ? ' disabled' : ''}>${imp.guardando ? 'Guardando…'
        : aImportar.length ? `Importar ${aImportar.length} ${aImportar.length === 1 ? 'movimiento' : 'movimientos'}`
        : unir.length ? `Juntar ${unir.length === 1 ? 'el movimiento' : `los ${unir.length} movimientos`} con lo que ya tenías`
        : imp.cobrados.length || imp.caducados.length ? 'Actualizar los retenidos' : `Actualizar el saldo de ${esc(nombreDestino)}`}</button>` : ''}
      <button type="button" class="boton suave" data-accion="cancelar-importacion">${hayCambios ? 'Cancelar' : 'Elegir otro archivo'}</button>
      <p class="nota">Después podrás cambiar la categoría de cualquiera; la app aprenderá de tus cambios.${imp.tipo === 'cuenta' && imp.filas ? ' ¿Las fechas, conceptos o importes no se ven bien? <button type="button" class="enlace" style="padding:0;font-size:inherit;text-decoration:underline" data-accion="elegir-columnas">Elige tú las columnas</button>.' : ''}</p>`;
  }
  return `<label class="zona-subir">
      <span class="ficha">${ic('subir', 'ic-l')}</span>
      <b style="font-size:16px">Sube el extracto de tu banco</b>
      <span class="nota">Excel o CSV · cuenta, tarjeta o efectivo</span>
      <input type="file" accept=".xlsx,.xls,.csv" class="solo-lector" data-cambio="archivo">
    </label>
    ${imp && imp.error ? `<p class="aviso-revisar" role="alert">${ic('alerta')}<span>${esc(imp.error)}</span></p>` : ''}
    ${imp && imp.leyendo ? '<p class="nota" style="text-align:center">Leyendo el archivo…</p>' : ''}
    <div class="pasos">
      <div><b>1</b><span>Descarga los movimientos desde la web o la app de tu banco (en Excel o CSV).</span></div>
      <div><b>2</b><span>Súbelo aquí. Si no reconocemos el formato, te preguntaremos qué es cada columna (solo la primera vez).</span></div>
      <div><b>3</b><span>Revisa lo que hemos encontrado y confirma. Lo repetido no se duplica.</span></div>
    </div>
    <p class="nota">Vale cualquier banco. Bankinter, BBVA, Santander, CaixaBank, ING, Revolut y N26 se reconocen solos. Para el efectivo, <a href="../plantilla-efectivo-pulso.xlsx" style="text-decoration:underline">descarga la plantilla</a>.</p>`;
}

// ─── ASISTENTE DE COLUMNAS: para cualquier banco ───
// Formato que se usa para leer: con dos columnas (cargo y abono) no cuentan el importe ni su signo, y al revés
function formatoElegido(a) {
  return a.modo === 'dos' ? { ...a.f, importe: -1, tipo: -1, invertir: false } : { ...a.f, cargo: -1, abono: -1 };
}
const recorta = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;

function asistenteColumnas(E) {
  const a = E.importacion.asistente, f = a.f, usado = formatoElegido(a);
  const cols = columnasArchivo(a.filas, f);
  const lectura = leerConFormato(a.filas, usado, { reglas: E.reglas });
  const etiqueta = c => `${c.titulo || `Columna ${c.j + 1}`}${c.ejemplo ? ` · ${recorta(c.ejemplo, 24)}` : ''}`;
  const elegir = (campo, texto, sinValor) => `<label class="campo" style="gap:4px">${texto}<select data-cambio="formato-campo" data-campo="${campo}">
      ${sinValor ? `<option value="-1"${f[campo] < 0 ? ' selected' : ''}>${sinValor}</option>` : f[campo] < 0 ? '<option value="-1" selected>Elige una columna</option>' : ''}
      ${cols.map(c => `<option value="${c.j}"${f[campo] === c.j ? ' selected' : ''}>${esc(etiqueta(c))}</option>`).join('')}</select></label>`;
  const modo = (v, t) => `<button type="button" data-accion="formato-modo" data-valor="${v}" aria-pressed="${a.modo === v}">${t}</button>`;
  const todoIngresos = a.modo === 'una' && usado.tipo < 0 && lectura.txs.length > 1 && lectura.txs.every(t => t.tipo === 'ingreso');
  const ejemplos = lectura.txs.slice(0, 4).map(t => { const c = infoCategoria(t.categoria); return `<div class="fila">${ficha(c, 'peq')}<span class="cuerpo"><span class="concepto" style="font-size:14px">${esc(conceptoVisible(t))}</span><span class="detalle">${fechaCorta(t.fecha)} · ${esc(c.nombre)}</span></span><span class="importe num${t.tipo === 'ingreso' ? ' positivo' : ''}" style="font-size:14px">${fmt(t.tipo === 'ingreso' ? +t.importe : -t.importe, true)}</span></div>`; }).join('');
  return `<section class="tarjeta" style="border:1px solid var(--linea-2);gap:14px">
      <div style="display:flex;align-items:center;gap:10px"><span class="ficha">${ic('banco')}</span>
        <div style="display:flex;flex-direction:column;gap:2px"><b style="font-size:16px">${a.primera ? 'No conocemos este formato' : 'Elige las columnas'}</b>
        <span class="nota">${a.primera ? 'Dinos qué es cada columna. Solo hace falta la primera vez: lo recordaremos.' : 'Dinos qué es cada columna del archivo.'}</span></div></div>
      <div class="par-ancho">${elegir('fecha', 'Fecha')}${elegir('concepto', 'Concepto')}</div>
      <div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:13px;font-weight:600;color:var(--texto-2)">Gastos e ingresos</span>
        <div class="formas" role="group" aria-label="Gastos e ingresos">${modo('una', 'En una columna')}${modo('dos', 'En dos columnas')}</div></div>
      ${a.modo === 'dos' ? `<div class="par-ancho">${elegir('cargo', 'Gastos (cargo, debe)')}${elegir('abono', 'Ingresos (abono, haber)')}</div>`
        : `<div class="par-ancho">${elegir('importe', 'Importe')}${elegir('tipo', '¿Cómo se sabe si es gasto?', 'Lleva signo menos (−)')}</div>
        <label class="casilla" style="min-height:36px;font-size:13px"><input type="checkbox" data-cambio="formato-invertir"${f.invertir ? ' checked' : ''}> <span>Cambiar el signo: los gastos vienen en positivo</span></label>`}
      ${elegir('saldo', 'Saldo después de cada movimiento', 'El archivo no tiene saldo')}
      <div style="background:var(--fondo);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:4px">
        <b style="font-size:13px">Así se leerá · ${lectura.txs.length} ${lectura.txs.length === 1 ? 'movimiento' : 'movimientos'}${lectura.saldo ? ` · saldo final ${lectura.saldo.valor < 0 ? '−' : ''}${fmt(lectura.saldo.valor)}` : ''}</b>
        ${ejemplos || '<span class="nota">Con estas columnas no se lee ningún movimiento.</span>'}
        ${lectura.malas ? `<span class="nota">${lectura.malas} ${lectura.malas === 1 ? 'fila con fecha no se ha podido leer' : 'filas con fecha no se han podido leer'} (sin concepto o sin importe).</span>` : ''}
        ${todoIngresos ? '<span class="nota" style="color:var(--critico-texto)">Todos salen como ingresos. Si en tu banco los gastos vienen sin signo menos, marca «Cambiar el signo» o elige la columna que dice si es cargo o abono.</span>' : ''}
      </div>
      <label class="casilla" style="min-height:36px;font-size:13px"><input type="checkbox" data-cambio="formato-recordar"${a.recordar ? ' checked' : ''}> <span>Recordar estas columnas para los próximos extractos con este formato</span></label>
    </section>
    <button type="button" class="boton" data-accion="usar-formato">Seguir con estas columnas</button>
    <button type="button" class="boton suave" data-accion="cancelar-importacion">Cancelar</button>`;
}

// De qué cuenta es el extracto: se pregunta si hay dudas; una cuenta nueva se puede nombrar
function bloqueCuenta(d) {
  const caja = 'background:var(--fondo);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:1.45;color:var(--texto-gris)';
  const eleccion = d.preguntar ? `<label class="campo" style="gap:4px">¿De qué cuenta es?<select data-cambio="cuenta-extracto">
      ${d.opciones.map(o => `<option value="${esc(o.clave)}"${!d.nueva && o.clave === d.clave ? ' selected' : ''}>${esc(o.nombre)}</option>`).join('')}
      <option value="__nueva"${d.nueva ? ' selected' : ''}>Una cuenta nueva</option></select></label>` : '';
  const nueva = d.nueva ? `<label class="campo" style="gap:4px">${d.preguntar ? 'Nombre de la cuenta nueva' : 'Cuenta nueva · ponle nombre'}<input type="text" data-entrada="nombre-cuenta-nueva" maxlength="40" value="${esc(d.nombre)}"></label>
      <span class="nota">Aparecerá en «Tu dinero» con el saldo de este extracto.</span>` : '';
  const fija = !d.preguntar && !d.nueva ? `<span>Cuenta: <b>${esc(d.nombre)}</b></span>` : '';
  const numero = d.adoptar ? `<span class="nota">A partir de ahora la reconoceremos por su número ···${esc(d.adoptar.split('·')[1])}.</span>` : '';
  return `<div style="${caja}">${eleccion}${nueva}${fija}${numero}</div>`;
}

// Salidas de esta cuenta que entran en otra tuya (o al revés): no son ni gasto ni ingreso
function bloqueTraspasos(E, lista) {
  if (!lista.length) return '';
  const nombre = clave => (E.cuentas || []).find(c => c.clave === clave)?.nombre || nombreCuenta(clave);
  const n = lista.length;
  return `<div style="background:var(--fondo);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:4px;font-size:13px;line-height:1.45;color:var(--texto-gris)">
    <span><b>${n === 1 ? 'Un traspaso entre tus cuentas' : `${n} traspasos entre tus cuentas`}</b>: no ${n === 1 ? 'cuenta' : 'cuentan'} como gasto ni como ingreso.</span>
    ${lista.map(({ nuevo: t, guardado: g, unir }, i) => `<div style="border-top:1px solid var(--linea);margin-top:6px;padding-top:6px">
      <div class="fila" style="padding:4px 0">${ficha(infoCategoria(BD.TRASPASO), 'peq')}<span class="cuerpo"><span class="concepto" style="font-size:14px">${esc(conceptoVisible(t))}</span><span class="detalle">${fechaCorta(t.fecha)}</span></span>
        <span class="importe num" style="font-size:14px">${fmt(t.tipo === 'ingreso' ? +t.importe : -t.importe, true)}</span></div>
      <label class="casilla" style="min-height:36px;font-size:13px"><input type="checkbox" data-cambio="traspaso-unir" data-i="${i}"${unir ? ' checked' : ''}> <span>${t.tipo === 'gasto' ? 'Va a' : 'Viene de'} «${esc(nombre(g.cuenta))}» (${fechaCorta(g.fecha)})</span></label>
    </div>`).join('')}
  </div>`;
}

// Movimientos del extracto que coinciden con algo que ya habías apuntado.
// Seguros (apuntados a mano): se juntan salvo que digas que no. Dudosos (posibles repetidos): solo si lo marcas.
function bloquePares(pares, seguros) {
  const lista = pares.map((x, i) => ({ ...x, i })).filter(x => x.seguro === seguros);
  if (!lista.length) return '';
  const n = lista.length;
  const intro = seguros
    ? `<b>${n === 1 ? 'Ya lo tenías apuntado' : `${n} ya los tenías apuntados`}</b>: no se ${n === 1 ? 'repite' : 'repiten'}. ${n === 1 ? 'Se queda' : 'Se quedan'} con tu categoría y ${n === 1 ? 'toma' : 'toman'} la fecha, el concepto y el importe del banco.`
    : `<b>${n === 1 ? '¿Ya lo tenías?' : `${n} posibles repetidos`}</b> Se ${n === 1 ? 'parece' : 'parecen'} a algo que ya tenías guardado (importe y fecha parecidos). ${n === 1 ? 'Márcalo si es' : 'Marca los que sean'} lo mismo y no se ${n === 1 ? 'repetirá' : 'repetirán'}; si no, ${n === 1 ? 'entra' : 'entran'} como ${n === 1 ? 'nuevo' : 'nuevos'}.`;
  return `<div style="background:var(--fondo);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:4px;font-size:13px;line-height:1.45;color:var(--texto-gris)">
    <span>${intro}</span>
    ${lista.map(x => { const { guardado: g, banco: b, unir, i } = x; return `<div style="border-top:1px solid var(--linea);margin-top:6px;padding-top:6px">
      <div class="fila" style="padding:4px 0">${ficha(infoCategoria(g.categoria), 'peq')}<span class="cuerpo"><span class="concepto" style="font-size:14px">${esc(conceptoVisible(b))}</span><span class="detalle">${fechaCorta(b.fecha)} · en el banco${b.pendiente ? ' <span class="retenido">Retenido</span>' : ''}</span></span>
        <span class="importe num${b.tipo === 'ingreso' ? ' positivo' : ''}" style="font-size:14px">${fmt(b.tipo === 'ingreso' ? +b.importe : -b.importe, true)}</span></div>
      <label class="casilla" style="min-height:36px;font-size:13px"><input type="checkbox" data-cambio="par-unir" data-i="${i}"${unir ? ' checked' : ''}> <span>${x.preautorizacion ? `Es «${esc(conceptoVisible(g))}», que entró con Apple Pay el ${fechaCorta(g.fecha)} por ${fmt(g.importe)}: era lo que se bloqueó al pagar (preautorización); se queda lo cobrado de verdad` : x.previsto ? `Es lo previsto el ${fechaCorta(g.fecha)}: «${esc(conceptoVisible(g))}»${Math.abs(g.importe - b.importe) >= 0.005 ? ` (${fmt(g.importe)}; se queda el importe del banco)` : ''}` : `Es «${esc(conceptoVisible(g))}», ${x.applePay ? 'que entró con Apple Pay' : seguros ? 'que apuntaste' : 'que ya tenías,'} el ${fechaCorta(g.fecha)}`}</span></label>
    </div>`; }).join('')}
  </div>`;
}

function automatico(E) {
  const opcion = (icono, titulo, plataforma, texto) => `<div class="opcion futura">
    <div class="cab"><span class="ficha">${ic(icono)}</span><b>${titulo}</b><span class="pastilla gris">PRÓXIMAMENTE</span></div>
    <p>${texto}</p><span class="nota">${plataforma}</span></div>`;
  return `<p class="texto-2" style="font-size:14px;line-height:1.45">Formas de que tus movimientos lleguen solos. Pulso Joven nunca te pedirá las claves de tu banco.</p>
    <div class="opcion">
      <div class="cab"><span class="ficha" style="background:var(--tinta);color:var(--lima)">${ic('calendario')}</span><b>Movimientos fijos</b><span class="nota">Cualquier móvil</span></div>
      <p>La mensualidad, la nómina, una beca, el alquiler… Apúntalos una vez y cada mes aparecerán solos el día que tocan, como «previstos».</p>
      <span class="nota">Al subir el extracto se juntan con el de verdad, aunque el importe cambie un poco.</span>
      <button type="button" class="boton peq" data-accion="gestionar-fijos">${E.fijos?.length ? `Ver tus movimientos fijos (${E.fijos.length})` : 'Configurar'}</button>
    </div>
    <div class="opcion">
      <div class="cab"><span class="ficha" style="background:var(--tinta);color:var(--lima)">${ic('movil')}</span><b>Pagos con Apple Pay</b><span class="nota">iPhone</span></div>
      <p>Configura un atajo una vez y cada pago con el iPhone o el Apple Watch en una tienda se apuntará solo, sin abrir nada.</p>
      <span class="nota">No capta compras por internet, pagos con la tarjeta física ni Bizum.</span>
      <button type="button" class="boton peq" data-accion="configurar-applepay">Configurar el atajo</button>
    </div>
    ${opcion('correo', 'Reenvía los avisos de tu banco', 'Cualquier móvil', 'Activa en tu banco el aviso por email de cada pago y reenvíalo a tu dirección de Pulso Joven. Los apuntaremos solos.')}
    ${opcion('campana', 'Avisos de tu banco', 'App de Android', 'Pulso Joven leerá el aviso de compra que te manda tu banco y lo apuntará.')}
    ${opcion('banco', 'Conectar tu banco', 'Plan Pro', 'Tus movimientos llegarán solos cada día, con una conexión regulada y de solo lectura: nunca podremos mover tu dinero.')}`;
}

export const acciones = {
  'tab-anadir': (ctx, el) => { ctx.E.tabAnadir = el.dataset.valor; ctx.pintar(); },
  'tipo-nuevo': (ctx, el) => {
    const n = ctx.E.nuevo;
    if (n.tipo === el.dataset.valor) return;
    n.tipo = el.dataset.valor;
    if (n.tipo === 'ingreso' && n.medio === 'tarjeta') n.medio = 'transferencia';
    // La categoría elegida no vale para el otro tipo (salvo «luego»): vuelve a la de por defecto
    if (n.cat !== LUEGO || !n.catElegida) { n.cat = catPorDefecto(n.tipo, n.medio); n.catElegida = false; }
    ctx.pintar();
  },
  'forma-nuevo': (ctx, el) => {
    const n = ctx.E.nuevo;
    n.medio = el.dataset.valor;
    if (!n.catElegida) n.cat = catPorDefecto(n.tipo, n.medio);
    ctx.pintar();
  },
  'cat-nuevo': (ctx, el) => { Object.assign(ctx.E.nuevo, { cat: el.dataset.valor, catElegida: true }); ctx.pintar(); },
  'donde-nuevo': (ctx, el) => { ctx.E.nuevo.alBanco = el.dataset.valor === 'banco'; ctx.pintar(); },
  'tecla': (ctx, el) => {
    const n = ctx.E.nuevo, k = el.dataset.valor;
    let a = n.importe;
    if (k === 'borrar') a = a.slice(0, -1);
    else if (k === ',') { if (!a.includes(',')) a = (a || '0') + ','; }
    else {
      const dec = a.split(',')[1];
      if ((dec !== undefined && dec.length >= 2) || a.replace(',', '').length >= 6) return;
      a = (a === '0' ? '' : a) + k;
    }
    n.importe = a;
    ctx.pintar();
  },
  'guardar-nuevo': async (ctx) => {
    const { E } = ctx, n = E.nuevo;
    const importe = parseFloat(n.importe.replace(',', '.'));
    if (!importe) { toast('Escribe el importe con el teclado'); return; }
    // «Lo decido luego»: queda por revisar (los Bizum, como «Bizum enviado/recibido»)
    const luego = n.cat === LUEGO, cat = luego ? null : categoriaPorId(n.cat), textos = textosNuevo(n);
    const categoria = !luego ? cat.bd : n.medio === 'bizum' ? (n.tipo === 'gasto' ? '📱 Bizum enviado' : '📱 Bizum recibido') : BD.OTROS;
    // Lo pagado en efectivo no sale en el banco; lo demás (y meter efectivo en el banco) se juntará con el extracto
    const bancos = cuentasBanco(E.cuentas);
    const cuenta = !vaAlBanco(n) ? 'efectivo'
      : cuentaManual(bancos.length > 1 ? (n.cuentaBanco || cuentaPrincipal(bancos).clave) : null);
    const descripcion = n.concepto.trim() || (conPersona(n.medio) || luego ? textos.nombre : cat.nombre);
    const tx = { fecha: n.fecha || hoyISO(), descripcion, importe, tipo: n.tipo, categoria, medio: n.medio, cuenta };
    const fila = await D.insertarMovimiento(tx);
    if (!fila) return;
    E.txs.push(fila);
    E.txs.sort((a, b) => b.fecha.localeCompare(a.fecha));
    E.nuevo = { ...nuevoMovimiento(), cuentaBanco: n.cuentaBanco }; // la próxima vez, la misma cuenta
    // Un traspaso pregunta de qué cuenta sale el dinero, y lo que entra o sale en mano cambia tu efectivo: ya en Inicio
    // (al cambiar de pantalla se cierran las hojas)
    const aviso = `${textos.nombre} de ${fmt(importe)} ${n.medio === 'transferencia' ? 'guardada' : 'guardado'}${luego ? '. Ponle categoría cuando quieras en «Por revisar».' : ''}`;
    if (n.cat === 'traspaso') window.addEventListener('hashchange', () => preguntarTraspaso(ctx, fila), { once: true });
    else if (n.cat === 'devolucion' && n.tipo === 'ingreso') window.addEventListener('hashchange', () => { toast(aviso); preguntarDevolucion(ctx, fila); }, { once: true });
    else if (n.cat === 'reenviado' && E.conPaso) window.addEventListener('hashchange', async () => {
      if (fila.cuenta === 'efectivo') await ajustarEfectivo(ctx, fila, false, aviso); else toast(aviso);
      preguntarPaso(ctx, fila);
    }, { once: true });
    else if (fila.cuenta === 'efectivo') window.addEventListener('hashchange', () => ajustarEfectivo(ctx, fila, false, aviso), { once: true });
    else toast(aviso);
    location.hash = '#/inicio';
  },
  'cancelar-importacion': (ctx) => { ctx.E.importacion = null; ctx.pintar(); },
  'configurar-applepay': async () => {
    const r = await D.codigoAtajo();
    if (!r) return;
    if (r.falta) {
      abrirHoja(`${cabeceraHoja('Falta un paso en la base de datos')}
        <p class="texto-2" style="font-size:14px;line-height:1.5">Para usar el atajo hay que ejecutar una vez en Supabase el texto <b>sql/2026-11-atajo-apple-pay.sql</b> del proyecto. Cuando esté, vuelve aquí.</p>`, 'Falta un paso');
      return;
    }
    hojaApplePay(r.codigo);
  },
  'copiar': async (ctx, el) => {
    try { await navigator.clipboard.writeText(el.dataset.texto); toast(`${el.dataset.que} copiado`); }
    catch { toast('No se ha podido copiar: mantén pulsado el texto para copiarlo'); }
  },
  'cambiar-codigo': async () => {
    if (!await confirmar('¿Cambiar tu código?', 'El atajo dejará de funcionar hasta que pongas el código nuevo en él. Hazlo solo si crees que alguien más lo tiene.', 'Cambiar código')) return;
    const codigo = await D.cambiarCodigoAtajo();
    if (codigo) { hojaApplePay(codigo); toast('Código cambiado'); }
  },
  'confirmar-importacion': async (ctx) => {
    const { E } = ctx, imp = E.importacion;
    imp.guardando = true; ctx.pintar();
    // Se vuelve a comprobar contra lo guardado por si se ha importado algo mientras tanto (por ejemplo, desde otra pestaña)
    let claves;
    try { claves = await D.clavesGuardadas(E.txs); } catch (error) { D.avisarError(error, 'comprobar qué movimientos tenías ya'); imp.guardando = false; ctx.pintar(); return; }
    const pares = imp.pares || [];
    const separados = pares.filter(x => !x.unir).map(x => x.banco);
    const traspasos = (imp.traspasos || []).filter(x => x.unir);
    traspasos.forEach(x => { x.nuevo.categoria = BD.TRASPASO; });
    const nuevas = [...imp.nuevas, ...imp.retenidosNuevos, ...separados].filter(t => !claves.has(D.claveMovimiento(t)));
    const { guardadas, error, fallidos } = await D.insertarMovimientos(nuevas);
    E.txs.push(...guardadas);
    E.txs.sort((a, b) => b.fecha.localeCompare(a.fecha));
    E.importacion = null;
    // Sin conexión o con la sesión caducada: se para y se puede volver a subir
    if (error && !fallidos.length) {
      E.importacion = { error: `Solo se guardaron ${guardadas.length} de ${nuevas.length} movimientos (${D.motivoError(error)}). Vuelve a subir el archivo: los que ya se guardaron no se duplicarán.` };
      ctx.pintar();
      return;
    }
    // Algunos movimientos no los acepta la base de datos: se guarda todo lo demás y se dice cuáles y por qué
    const noGuardados = fallidos.length ? `No se ${fallidos.length === 1 ? 'ha' : 'han'} podido guardar ${fallidos.length} de ${nuevas.length} movimientos: `
      + fallidos.slice(0, 3).map(({ t, error }) => `«${t.descripcion}» (${fechaCorta(t.fecha)}, ${fmt(t.importe)}): ${D.motivoError(error)}`).join('; ')
      + `${fallidos.length > 3 ? '…' : ''}. Detalle: ${[fallidos[0].error.code, fallidos[0].error.message, fallidos[0].error.details].filter(Boolean).join(' · ').slice(0, 220)}` : '';
    // Retenidos ya cobrados: pasan a ser el movimiento definitivo y conservan la categoría que se les hubiera dado
    let cobrados = 0;
    for (const { retenido, definitivo } of imp.cobrados) {
      const cambios = { fecha: definitivo.fecha, descripcion: definitivo.descripcion, importe: definitivo.importe, medio: retenido.medio === 'apple_pay' ? 'apple_pay' : definitivo.medio, pendiente: false };
      if (porRevisar(retenido, E.reglas) && !porRevisar(definitivo, E.reglas)) cambios.categoria = definitivo.categoria;
      if (await D.actualizarMovimientos([retenido.id], cambios, 'actualizar un movimiento retenido')) { Object.assign(retenido, cambios); cobrados++; }
    }
    // Lo apuntado a mano toma la fecha, el concepto y la cuenta del banco (así la próxima importación ya lo reconoce)
    // y conserva su categoría y su forma de pago
    let unidos = 0;
    for (const { guardado, banco } of pares.filter(x => x.unir)) {
      const cambios = { fecha: banco.fecha, descripcion: banco.descripcion, cuenta: banco.cuenta, importe: banco.importe };
      if (guardado.cuenta === 'apple_pay') cambios.medio = 'apple_pay'; // sigue diciendo «Apple Pay»
      if (E.conRetenidos) cambios.pendiente = !!banco.pendiente;
      if (porRevisar(guardado, E.reglas) && !porRevisar(banco, E.reglas)) cambios.categoria = banco.categoria;
      if (await D.actualizarMovimientos([guardado.id], cambios, 'juntar lo que apuntaste con el movimiento del banco')) { Object.assign(guardado, cambios); unidos++; }
    }
    let quitados = 0;
    if (imp.caducados.length && await D.borrarMovimientos(imp.caducados.map(t => t.id), 'quitar los retenidos que ya no aparecen')) {
      E.txs = E.txs.filter(t => !imp.caducados.includes(t));
      quitados = imp.caducados.length;
    }
    // La otra mitad de cada traspaso (ya guardada en tu otra cuenta) también pasa a ser traspaso
    const otraMitad = traspasos.map(x => x.guardado).filter(g => g.categoria !== BD.TRASPASO);
    if (otraMitad.length && await D.actualizarMovimientos(otraMitad.map(g => g.id), { categoria: BD.TRASPASO }, 'marcar los traspasos entre tus cuentas')) otraMitad.forEach(g => { g.categoria = BD.TRASPASO; });
    // La cuenta antigua sin número adopta el del archivo (cambia en ella y en todos sus movimientos)
    const d = imp.destino;
    if (d?.adoptar && await D.renombrarCuenta(d.clave, d.adoptar)) {
      E.txs.forEach(t => { if (t.cuenta === d.clave) t.cuenta = d.adoptar; else if (t.cuenta === cuentaManual(d.clave)) t.cuenta = cuentaManual(d.adoptar); });
      (E.cuentas || []).forEach(c => { if (c.clave === d.clave) c.clave = d.adoptar; });
    }
    E.txs.sort((a, b) => b.fecha.localeCompare(a.fecha));
    const saldoNuevo = imp.saldo && d && await actualizarSaldo(E, d, imp.saldo);
    const partes = [];
    if (guardadas.length) partes.push(`${guardadas.length} movimientos importados`);
    if (unidos) partes.push(`${unidos} ${unidos === 1 ? 'apuntado a mano juntado' : 'apuntados a mano juntados'} con el banco`);
    if (cobrados) partes.push(`${cobrados} ${cobrados === 1 ? 'retenido actualizado' : 'retenidos actualizados'}`);
    if (quitados) partes.push(`${quitados} ${quitados === 1 ? 'retenido quitado' : 'retenidos quitados'}`);
    if (traspasos.length) partes.push(`${traspasos.length} ${traspasos.length === 1 ? 'traspaso' : 'traspasos'} entre tus cuentas`);
    if (saldoNuevo) partes.push(`saldo de ${d.nombre} actualizado`);
    toast(partes.length ? partes.join(' · ') : 'No había nada nuevo');
    if (noGuardados) { E.importacion = { error: noGuardados }; ctx.pintar(); return; } // se queda aquí para que se vea
    location.hash = guardadas.length || cobrados || unidos ? '#/movimientos' : '#/inicio';
  },
  // Asistente de columnas
  'elegir-columnas': (ctx) => {
    const imp = ctx.E.importacion;
    const f = imp.formato || { ...(proponerFormato(imp.filas) || { cabecera: -1, fecha: 0, concepto: 1, importe: 2, cargo: -1, abono: -1, saldo: -1, tipo: -1, invertir: false }), banco: imp.banco };
    ctx.E.importacion = { asistente: { filas: imp.filas, f: { ...f }, modo: f.cargo >= 0 || f.abono >= 0 ? 'dos' : 'una', recordar: true, primera: false } };
    ctx.pintar(); window.scrollTo(0, 0);
  },
  'formato-modo': (ctx, el) => {
    const a = ctx.E.importacion.asistente, f = a.f;
    a.modo = el.dataset.valor;
    // Al pasar a dos columnas, se proponen la del importe y la siguiente
    if (a.modo === 'dos' && f.cargo < 0 && f.abono < 0) { f.cargo = f.importe >= 0 ? f.importe : 0; f.abono = f.cargo + 1; }
    if (a.modo === 'una' && f.importe < 0) f.importe = f.cargo >= 0 ? f.cargo : 0;
    ctx.pintar();
  },
  'usar-formato': async (ctx) => {
    const { E } = ctx, a = E.importacion.asistente, f = formatoElegido(a);
    if (f.fecha < 0 || f.concepto < 0 || (f.importe < 0 && f.cargo < 0 && f.abono < 0)) { toast('Elige la fecha, el concepto y el importe'); return; }
    if (!leerConFormato(a.filas, f, { reglas: E.reglas }).txs.length) { toast('Con estas columnas no se lee ningún movimiento'); return; }
    // Se recuerda en la base de datos (vale en todos tus dispositivos) o, sin la tabla, en este dispositivo.
    // Si no se puede guardar, el aviso ya ha salido y se sigue importando igual.
    if (a.recordar) {
      const firma = firmaFormato(a.filas, f), guardar = formatoParaGuardar(f);
      if (!E.formatos) guardarFormatoLocal(firma, guardar);
      else if (await D.guardarFormatoExtracto(firma, guardar)) E.formatos[firma] = guardar;
    }
    E.importacion = importarFilas(E, a.filas, f);
    ctx.pintar(); window.scrollTo(0, 0);
  }
};

export const entradas = {
  'nombre-cuenta-nueva': (ctx, el) => { if (ctx.E.importacion?.destino) ctx.E.importacion.destino.nombre = el.value; },
  'fecha-nuevo': (ctx, el) => { ctx.E.nuevo.fecha = el.value; },
  'concepto-nuevo': (ctx, el) => { ctx.E.nuevo.concepto = el.value; },
  'cuenta-nuevo': (ctx, el) => { ctx.E.nuevo.cuentaBanco = el.value; }
};

export const cambios = {
  'formato-campo': (ctx, el) => { ctx.E.importacion.asistente.f[el.dataset.campo] = +el.value; ctx.pintar(); },
  'formato-invertir': (ctx, el) => { ctx.E.importacion.asistente.f.invertir = el.checked; ctx.pintar(); },
  'formato-recordar': (ctx, el) => { ctx.E.importacion.asistente.recordar = el.checked; },
  'par-unir': (ctx, el) => {
    const x = ctx.E.importacion?.pares?.[+el.dataset.i];
    if (x) { x.unir = el.checked; ctx.pintar(); }
  },
  'archivo': async (ctx, el) => {
    const { E } = ctx;
    const archivo = el.files[0];
    if (!archivo) return;
    E.importacion = { leyendo: true }; ctx.pintar();
    try {
      E.importacion = importarFilas(E, await leerFilas(archivo));
    } catch (e) {
      console.error(e);
      E.importacion = { error: 'No se ha podido leer el archivo. ¿Es un Excel o un CSV?' };
    }
    ctx.pintar();
  },
  // Otra cuenta para el extracto: se vuelve a calcular todo para esa cuenta
  'cuenta-extracto': (ctx, el) => {
    const { E } = ctx, imp = E.importacion, d = imp.destino;
    const base = { preguntar: true, opciones: d.opciones, nuevaPropuesta: d.nuevaPropuesta };
    let destino;
    if (el.value === '__nueva') destino = { ...d.nuevaPropuesta, ...base };
    else {
      const o = d.opciones.find(x => x.clave === el.value), fin = imp.bruto.fin;
      // Adopta el número del archivo, si ninguna otra cuenta lo tiene ya: la cuenta antigua sin número, o una añadida a mano
      // que aún no tiene extractos (por si se escribió mal el número)
      const libre = fin && !cuentasBanco(E.cuentas).some(x => numeroDeClave(x.clave) === fin);
      const puede = !numeroDeClave(o.clave) ? o.clave === imp.bruto.banco : !E.txs.some(t => t.cuenta === o.clave);
      const adoptar = libre && puede ? claveCuentaBanco(bancoDeClave(o.clave), fin) : null;
      destino = { clave: o.clave, nombre: o.nombre, ...(adoptar ? { adoptar } : {}), ...base };
    }
    E.importacion = { ...prepararImportacion(E, imp.bruto, imp.retenidosBrutos, destino), filas: imp.filas };
    ctx.pintar();
  },
  'traspaso-unir': (ctx, el) => {
    const x = ctx.E.importacion?.traspasos?.[+el.dataset.i];
    if (x) { x.unir = el.checked; ctx.pintar(); }
  }
};

// Lee un archivo ya convertido en filas: o pregunta las columnas (asistente) o prepara la vista previa
function importarFilas(E, filas, formato) {
  const r = analizarExtracto(filas, { reglas: E.reglas, hayTarjeta: E.txs.some(t => String(t.cuenta || '').endsWith('_tarjeta')), formato, formatos: E.formatos || formatosLocales() });
  if (r.necesitaFormato) {
    const f = r.propuesta;
    return { asistente: { filas, f: { ...f }, modo: f.cargo >= 0 || f.abono >= 0 ? 'dos' : 'una', recordar: true, primera: true } };
  }
  // Los retenidos solo se incluyen si la base de datos tiene la columna «pendiente»
  const retenidos = E.conRetenidos ? (r.retenidos || []) : [];
  if (r.error) return { error: r.error };
  if (!r.txs.length && !retenidos.length) return { error: 'No hemos encontrado movimientos en este archivo.' };
  // Extracto de una cuenta: de qué cuenta es (sin la tabla de cuentas, como siempre: por el banco)
  const destino = r.tipo !== 'cuenta' ? null
    : E.cuentas ? cuentaParaExtracto(E.cuentas, E.txs, { banco: r.banco, fin: r.fin, entidad: r.entidad, movs: r.txs })
    : { clave: r.banco };
  return { ...prepararImportacion(E, r, retenidos, destino), filas };
}

// Todo lo que cambia al importar un extracto, calculado para la cuenta elegida (destino; null en tarjeta o efectivo):
// retenidos cobrados o anulados, lo que ya estaba, lo que entró por Apple Pay, lo apuntado a mano y los traspasos entre cuentas.
function prepararImportacion(E, r, retenidosArchivo, destino) {
  const clave = destino ? destino.clave : r.banco;
  const conCuenta = t => destino ? { ...t, cuenta: clave } : t;
  const txs = r.txs.map(conCuenta), retenidos = retenidosArchivo.map(conCuenta);
  const c = conciliarRetenidos(txs, retenidos, E.txs, clave);
  const guardadas = new Set(E.txs.map(D.claveMovimiento));
  const defNuevos = c.definitivos.filter(t => !guardadas.has(D.claveMovimiento(t)));
  const retNuevos = c.retenidosNuevos.filter(t => !guardadas.has(D.claveMovimiento(t)));
  // Lo apuntado a mano, con Apple Pay o previsto que ahora sale en el extracto se junta con su movimiento del banco
  const m = r.tipo === 'efectivo' ? { quedan: [...defNuevos, ...retNuevos], pares: [] }
    : emparejarApuntados([...defNuevos, ...retNuevos], E.txs, [...txs, ...retenidos]);
  const nuevas = m.quedan.filter(t => !t.pendiente);
  // Traspasos con tus otras cuentas de banco
  const claves = new Set([clave, ...cuentasBanco(E.cuentas).map(x => x.clave), ...E.txs.map(t => t.cuenta).filter(esClaveBanco)]);
  const traspasos = destino ? detectarTraspasos(nuevas, E.txs, clave, claves).pares : [];
  return {
    ...r, txs, bruto: r, retenidosBrutos: retenidosArchivo, destino,
    nuevas, retenidosNuevos: m.quedan.filter(t => t.pendiente), cobrados: c.cobrados, caducados: c.caducados,
    pares: m.pares.map(x => ({ ...x, unir: x.seguro })),
    traspasos: traspasos.map(x => ({ ...x, unir: true })),
    yaEstaban: r.txs.length - defNuevos.length - c.cobrados.length,
    retenidosSinColumna: E.conRetenidos ? 0 : (r.retenidos || []).length
  };
}

// Instrucciones para crear en la app Atajos la automatización que manda cada pago a Pulso Joven
function hojaApplePay(codigo) {
  const url = `${D.SUPABASE_URL}/rest/v1/rpc/pj_apuntar_pago`;
  const dato = (titulo, valor, que) => `<div style="display:flex;flex-direction:column;gap:4px;margin:8px 0">
    <span class="nota">${titulo}</span>
    <div style="display:flex;align-items:center;gap:8px;background:var(--fondo);border-radius:12px;padding:6px 6px 6px 12px">
      <code style="flex:1;min-width:0;font-size:12px;word-break:break-all;user-select:all">${esc(valor)}</code>
      <button type="button" class="boton peq" style="height:36px;font-size:13px;padding:0 12px;flex-shrink:0" data-accion="copiar" data-texto="${esc(valor)}" data-que="${que}">Copiar</button>
    </div></div>`;
  const paso = (n, html) => `<div style="display:flex;gap:10px"><b class="num" style="width:24px;height:24px;border-radius:12px;background:var(--boton);color:var(--boton-texto);font-size:13px;display:flex;align-items:center;justify-content:center;flex-shrink:0">${n}</b><div style="font-size:14px;line-height:1.5;min-width:0;flex:1">${html}</div></div>`;
  abrirHoja(`${cabeceraHoja('Atajo de Apple Pay', 'Se configura una sola vez · iOS 17 o posterior')}
    ${paso(1, 'Abre la app <b>Atajos</b>, ve a la pestaña <b>Automatización</b> y pulsa <b>+</b> (Nueva automatización).')}
    ${paso(2, 'Elige <b>Wallet</b> (en versiones anteriores, <b>Transacción</b>). Marca tus tarjetas, elige <b>Ejecutar inmediatamente</b> y pulsa <b>Siguiente</b>.')}
    ${paso(3, 'Pulsa <b>Nuevo atajo en blanco</b> y añade la acción <b>Obtener contenido de URL</b>. Donde pone <b>URL</b>, pega esta dirección:' + dato('Dirección', url, 'Dirección'))}
    ${paso(4, 'Toca la flecha de la acción para ver más opciones:<br>· <b>Método</b>: POST<br>· <b>Cabeceras</b>: añade una con clave <code>apikey</code> y este valor:' + dato('Valor de apikey', D.SUPABASE_KEY, 'Clave'))}
    ${paso(5, '· <b>Cuerpo de la solicitud</b>: JSON. Añade tres campos de tipo <b>Texto</b>:<br>— <code>codigo</code> con tu código personal:' + dato('Tu código personal (no lo compartas)', codigo, 'Código') +
      '— <code>importe</code>: toca el valor y elige la variable <b>Entrada del atajo</b>; después tócala otra vez y elige <b>Importe</b>.<br>— <code>comercio</code>: igual, pero eligiendo <b>Comercio</b>.')}
    ${paso(6, 'Opcional: añade la acción <b>Mostrar notificación</b> con la variable <b>Contenido de la URL</b>. Así verás «Apuntado en Pulso Joven: 12,50 €» al pagar.')}
    ${paso(7, 'Pulsa <b>OK</b>. Paga con Apple Pay en una tienda y el gasto aparecerá en Movimientos. La primera vez en cada comercio puede salir «Sin categoría»: dásela y la app la recordará.')}
    <p class="nota">Si algún nombre no coincide en tu iPhone, haz una captura y pregunta. Tu código solo sirve para apuntar gastos en tu cuenta, no para ver nada.</p>
    <button type="button" class="boton suave peq" data-accion="cambiar-codigo">Cambiar mi código</button>`, 'Atajo de Apple Pay');
}

// Guarda el saldo de la cuenta que trae el extracto, salvo que ya hubiera uno más reciente (de otro extracto posterior).
// Una cuenta nueva se crea aquí, con el nombre que se le haya dado.
async function actualizarSaldo(E, destino, saldo) {
  if (!E.cuentas) return false;
  const clave = destino.adoptar || destino.clave;
  const actual = E.cuentas.find(c => c.clave === clave);
  if (actual && actual.fecha_saldo > saldo.fecha) return false;
  const nombre = actual?.nombre || destino.nombre?.trim() || nombreCuenta(clave);
  const fila = await D.guardarSaldoBanco(clave, nombre, saldo.valor, saldo.fecha);
  if (!fila) return false;
  E.cuentas = [...E.cuentas.filter(c => c.clave !== clave), fila];
  return true;
}
