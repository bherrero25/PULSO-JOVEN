// Cálculos puros de la app nueva (nueva/js/logica.js e importar.js), sin navegador: node pruebas/prueba_logica.mjs
import assert from 'node:assert/strict';
globalThis.XLSX = {}; // importar.js lo usa solo al leer archivos
const L = await import('../nueva/js/logica.js');
const { leerCuentaArchivo } = await import('../nueva/js/importar.js');

let bien = 0; const fallos = [];
const prueba = (que, f) => { try { f(); bien++; } catch (e) { fallos.push(`${que}: ${e.message.split('\n')[0]}`); } };
const m = (fecha, importe, tipo, categoria, extra = {}) => ({ fecha, importe, tipo, categoria, descripcion: 'x', ...extra });

// ── Dinero de paso: lo que llega y sale para lo mismo se compensa; lo que sale sin decir para qué es de tu dinero ──
const base = [m('2026-11-01', 470, 'ingreso', '💰 Mensualidad'), m('2026-11-05', 100, 'gasto', '🍔 Comida')];
const P = (fecha, importe, tipo, paso = null, extra = {}) => m(fecha, importe, tipo, '↩️ Reenviado', { paso, ...extra });
prueba('paso: lo que sale sin decir para qué (alquiler dentro de la mensualidad) se resta de lo ingresado', () => {
  const r = L.resumenMes([...base, P('2026-11-02', 120, 'gasto')], '2026-11');
  assert.equal(r.ingresado, 350); assert.equal(r.totalGastos, 100);
});
prueba('paso: llega y sale lo mismo para lo mismo, no cambia nada', () => {
  const r = L.resumenMes([...base, P('2026-11-10', 60, 'ingreso', 'Seguro'), P('2026-11-11', 60, 'gasto', 'Seguro')], '2026-11');
  assert.equal(r.ingresado, 470); assert.equal(r.queda, 370);
});
prueba('paso: lo que llega y aún no ha salido queda en espera y no suma (diga o no para qué)', () => {
  const r = L.resumenMes([...base, P('2026-11-25', 800, 'ingreso', 'Ordenador'), P('2026-11-25', 50, 'ingreso')], '2026-11');
  assert.equal(r.ingresado, 470); assert.equal(r.enEspera, 850); assert.equal(r.totalPaso, 0);
});
prueba('paso: llega un mes y sale el siguiente, ningún mes cambia', () => {
  const txs = [...base, P('2026-11-20', 800, 'ingreso', 'Ordenador'), P('2026-12-02', 800, 'gasto', 'Ordenador')];
  assert.equal(L.resumenMes(txs, '2026-11').ingresado, 470); assert.equal(L.resumenMes(txs, '2026-11').enEspera, 800);
  assert.equal(L.resumenMes(txs, '2026-12').totalPaso, 0); assert.equal(L.resumenMes(txs, '2026-12').enEspera, 0);
});
prueba('paso: lo pagas tú y te lo devuelven el mes siguiente: resta y luego suma', () => {
  const txs = [...base, P('2026-11-10', 60, 'gasto', 'Cena'), P('2026-12-03', 60, 'ingreso', 'Cena')];
  assert.equal(L.resumenMes(txs, '2026-11').totalPaso, 60); assert.equal(L.resumenMes(txs, '2026-12').totalPaso, -60);
});
prueba('paso: propósitos distintos no se mezclan (el alquiler sigue restando aunque haya dinero del ordenador en espera)', () => {
  const txs = [m('2026-09-28', 470, 'ingreso', '💰 Mensualidad'), P('2026-10-02', 400, 'gasto'), m('2026-10-29', 470, 'ingreso', '💰 Mensualidad'), P('2026-11-02', 400, 'gasto'),
    P('2026-11-10', 300, 'ingreso', 'Dentista y luz'), P('2026-11-12', 60, 'gasto', 'Dentista y luz'), P('2026-11-15', 290, 'gasto', 'Dentista y luz'),
    P('2026-11-20', 1000, 'ingreso', 'Ordenador'), P('2026-11-24', 345, 'ingreso', 'Ordenador')];
  const r = L.resumenMes(txs, '2026-11'), b = L.bolsasPaso(txs, '2026-11');
  // resta el alquiler (400) y los 50 € del dentista que puso de su dinero; los 1.345 € del ordenador, en espera
  assert.equal(r.totalPaso, 450); assert.equal(r.ingresado, 20); assert.equal(r.enEspera, 1345);
  assert.equal(b.bolsas.find(x => x.nombre === 'Dentista y luz').tuDinero, 50);
});
prueba('paso: «Me lo quedo» pasa a ingreso lo que sobró de su propósito y lo quita de la espera', () => {
  const txs = [...base, P('2026-11-20', 800, 'ingreso', 'Ordenador'), P('2026-11-22', 700, 'gasto', 'Ordenador'),
    m('2026-11-26', 100, 'ingreso', '🎁 Regalo recibido', { cuenta: 'liberado', paso: 'Ordenador' })];
  const r = L.resumenMes(txs, '2026-11');
  assert.equal(r.ingresado, 570); assert.equal(r.enEspera, 0); assert.equal(r.totalGastos, 100);
  assert.ok(!L.esClaveBanco('liberado'));
});
prueba('paso: llega el 29 y sale el 2, los dos cuentan para el mes siguiente', () => {
  const txs = [...base, P('2026-11-29', 80, 'ingreso', 'Regalo'), P('2026-12-02', 80, 'gasto', 'Regalo')];
  assert.equal(L.resumenMes(txs, '2026-11').totalPaso, 0); assert.equal(L.resumenMes(txs, '2026-11').enEspera, 0);
  assert.equal(L.resumenMes(txs, '2026-12').totalPaso, 0);
});
prueba('dividir: la mensualidad con el alquiler dentro cuenta por partes, en el mes de la mensualidad', () => {
  const txs = [m('2026-10-30', 686, 'ingreso', '💰 Mensualidad', { id: 1, partes: [{ importe: 300, categoria: '↩️ Reenviado', paso: 'Alquiler' }] }),
    P('2026-11-02', 300, 'gasto', 'Alquiler'), m('2026-11-05', 50, 'gasto', '🍔 Comida')];
  const r = L.resumenMes(txs, '2026-11');
  assert.equal(r.ingresado, 386); assert.equal(r.totalPaso, 0); assert.equal(r.enEspera, 0);
  assert.equal(r.movs.length, 3, 'las listas siguen viendo el movimiento entero');
  assert.deepEqual(L.desglosar(txs).filter(t => t.parteDe === 1).map(t => [t.categoria, t.importe]), [['💰 Mensualidad', 386], ['↩️ Reenviado', 300]]);
  assert.equal(L.resumenMes(txs, '2026-10').ingresado, 0, 'la parte no se va al mes de la fecha (octubre)');
});
prueba('devoluciones: un ingreso con categoría de gasto resta de esa categoría y no cuenta como ingreso', () => {
  const txs = [...base, m('2026-11-06', 60, 'gasto', '🎉 Ocio'), m('2026-11-07', 20, 'ingreso', '🎉 Ocio'), m('2026-11-08', 10, 'ingreso', '🔧 Otros'), m('2026-11-09', 5, 'ingreso', '🤝 Devolución')];
  const r = L.resumenMes(txs, '2026-11');
  assert.equal(r.ingresado, 485, 'mensualidad + «Otros» (por revisar) + devolución sin decir de qué: siguen siendo ingreso');
  assert.equal(r.devuelto, 20); assert.equal(r.totalGastos, 140);
  assert.deepEqual(L.porCategoria(r.gastos).map(g => [g.cat.nombre, g.total]), [['Comida', 100], ['Ocio', 40]]);
  assert.equal(r.queda, 345, 'el balance es el mismo que si contara como ingreso');
  const p = L.estadoPresupuestos([{ categoria: '🎉 Ocio', limite: 100, mes: '2026-01' }], txs, '2026-11');
  assert.equal(p[0].gastado, 40, 'el presupuesto cuenta lo gastado menos lo devuelto');
});
prueba('traspaso: no cuenta como ingreso ni gasto', () => {
  const r = L.resumenMes([...base, m('2026-11-03', 200, 'ingreso', '🔄 Traspaso'), m('2026-11-04', 50, 'gasto', '🔄 Traspaso')], '2026-11');
  assert.equal(r.ingresado, 470); assert.equal(r.totalGastos, 100);
});

// ── Categorías automáticas ──
prueba('BlaBlaCar: cobrar es coche compartido, pagar un viaje es transporte', () => {
  assert.equal(L.categoriaAutomatica('TRANSF INM /BLABLACAR COMUTO SA', 'ingreso'), '🚗 Coche compartido');
  assert.equal(L.categoriaAutomatica('BLABLACAR VIAJE MADRID', 'gasto'), '🚇 Transporte');
});
prueba('Bizum: la categoría automática es la genérica (por revisar)', () => {
  assert.equal(L.categoriaAutomatica('BIZUM DE ANA', 'ingreso'), '📱 Bizum recibido');
  assert.ok(L.porRevisar({ tipo: 'ingreso', categoria: '📱 Bizum recibido', descripcion: 'BIZUM DE ANA' }, {}));
});

// ── Juntar lo apuntado con el extracto ──
const banco = (imp, cat = '💰 Mensualidad') => ({ fecha: '2026-11-26', descripcion: 'TRANSF INM /JUAN', importe: imp, tipo: 'ingreso', categoria: cat, cuenta: 'banco1', medio: 'transferencia' });
const manual = { id: 'm', fecha: '2026-11-25', descripcion: 'Papá', importe: 200, tipo: 'ingreso', categoria: '↩️ Reenviado', cuenta: 'manual', medio: 'transferencia' };
const previsto = { id: 'p', fecha: '2026-11-25', descripcion: 'Mensualidad', importe: 220, tipo: 'ingreso', categoria: '💰 Mensualidad', cuenta: 'previsto' };
prueba('juntar: el importe exacto gana a un previsto de importe parecido', () => {
  const r = L.emparejarApuntados([banco(200), banco(220)], [manual, previsto], [banco(200), banco(220)]);
  assert.deepEqual(r.pares.map(p => `${p.guardado.id}:${p.banco.importe}:${p.seguro}`).sort(), ['m:200:true', 'p:220:true']);
});
prueba('juntar: un previsto acepta otro importe con la misma categoría (±20 %)', () => {
  const r = L.emparejarApuntados([banco(480)], [{ ...previsto, importe: 470 }], [banco(480)]);
  assert.equal(r.pares.length, 1); assert.ok(r.pares[0].seguro);
});
prueba('juntar: un previsto no se junta con un importe muy distinto', () => {
  assert.equal(L.emparejarApuntados([banco(100)], [{ ...previsto, importe: 470 }], [banco(100)]).pares.length, 0);
});
prueba('juntar: lo de Apple Pay se junta y es seguro', () => {
  const ap = { id: 'a', fecha: '2026-11-25', descripcion: 'CAFE', importe: 0.9, tipo: 'gasto', cuenta: 'apple_pay', medio: 'tarjeta' };
  const b = { fecha: '2026-11-25', descripcion: 'CAFETERIA', importe: 0.9, tipo: 'gasto', cuenta: 'banco1', pendiente: true };
  const r = L.emparejarApuntados([b], [ap], [b]);
  assert.equal(r.pares.length, 1); assert.ok(r.pares[0].applePay && r.pares[0].seguro);
});
prueba('juntar: lo apuntado para otra cuenta no se junta con este extracto', () => {
  const otra = { ...manual, cuenta: 'manual:banco2' };
  assert.equal(L.emparejarApuntados([banco(200)], [otra], [banco(200)]).pares.length, 0);
});

// ── Varias cuentas ──
const movs = [{ fecha: '2026-11-10', descripcion: 'MERCADONA', importe: 20 }, { fecha: '2026-11-20', descripcion: 'NOMINA', importe: 900 }];
const c = (clave, nombre, fecha_saldo = '2026-11-01', extra = {}) => ({ id: clave, clave, nombre, fecha_saldo, ...extra });
prueba('cuentas: sin cuentas y con número, cuenta nueva con el nombre del banco', () => {
  const r = L.cuentaParaExtracto([], [], { banco: 'bankinter', fin: '1234', movs });
  assert.equal(r.clave, 'bankinter·1234'); assert.ok(r.nueva); assert.equal(r.nombre, 'Bankinter');
});
prueba('cuentas: la antigua adopta el número si sus movimientos coinciden (sin preguntar)', () => {
  const r = L.cuentaParaExtracto([c('bankinter', 'Bankinter')], [{ cuenta: 'bankinter', fecha: '2026-11-10', descripcion: 'MERCADONA', importe: 20 }], { banco: 'bankinter', fin: '1234', movs });
  assert.equal(r.adoptar, 'bankinter·1234'); assert.ok(!r.preguntar);
});
prueba('cuentas: si la antigua no coincide, propone una nueva y pregunta', () => {
  const r = L.cuentaParaExtracto([c('bankinter', 'Bankinter')], [{ cuenta: 'bankinter', fecha: '2026-11-12', descripcion: 'ZARA', importe: 30 }], { banco: 'bankinter', fin: '1234', movs });
  assert.ok(r.nueva && r.preguntar);
});
prueba('cuentas: sin número y con dos cuentas del banco, pregunta (y propone la principal)', () => {
  const r = L.cuentaParaExtracto([c('bbva', 'BBVA', '2026-11-20'), c('bbva·2', 'Ahorro', '2026-11-22', { principal: true })], [], { banco: 'bbva', fin: null, movs });
  assert.ok(r.preguntar); assert.equal(r.clave, 'bbva·2');
});
prueba('principal: la elegida; si no hay, la más antigua, aunque otra tenga el extracto más reciente', () => {
  const vieja = c('bankinter·1234', 'Nómina', '2026-11-01', { creada: '2026-09-01' }), nueva = c('bankinter·5678', 'Ahorro', '2026-11-25', { creada: '2026-11-20' });
  assert.equal(L.cuentaPrincipal([nueva, vieja]).clave, 'bankinter·1234');
  assert.equal(L.cuentaPrincipal([vieja, { ...nueva, principal: true }]).clave, 'bankinter·5678');
  assert.equal(L.cuentaPrincipal([{ clave: null, nombre: 'Efectivo' }]), null);
});
prueba('cuentas: una cuenta añadida a mano se reconoce por su número aunque el archivo sea de otro formato', () => {
  const r = L.cuentaParaExtracto([c('bankinter·1234', 'Nómina'), c('bbva·5678', 'Cuenta joven')], [], { banco: 'generico', fin: '5678', entidad: '0182', movs });
  assert.equal(r.clave, 'bbva·5678'); assert.ok(!r.nueva && !r.preguntar);
});
prueba('cuentas: archivo sin número de un banco sin cuentas, con una añadida a mano sin extracto: pregunta y la propone', () => {
  const txs = [{ cuenta: 'bankinter·1234', fecha: '2026-11-02', descripcion: 'X', importe: 1 }];
  const r = L.cuentaParaExtracto([c('bankinter·1234', 'Nómina'), c('bbva·5678', 'Cuenta joven')], txs, { banco: 'santander', fin: null, movs });
  assert.ok(r.preguntar); assert.equal(r.clave, 'bbva·5678');
  assert.deepEqual(r.opciones.map(o => o.clave), ['bbva·5678']);
});
prueba('cuentas: un banco desconocido sin número siempre pregunta, entre todas tus cuentas', () => {
  const txs = [{ cuenta: 'generico·3333', fecha: '2026-11-02', descripcion: 'X', importe: 1 }, { cuenta: 'bankinter·1234', fecha: '2026-11-02', descripcion: 'Y', importe: 1 }];
  const r = L.cuentaParaExtracto([c('bankinter·1234', 'Nómina'), c('generico·3333', 'Sabadell')], txs, { banco: 'generico', fin: null, movs });
  assert.ok(r.preguntar); assert.equal(r.clave, 'generico·3333'); assert.equal(r.opciones.length, 2);
});
prueba('cuentas: otro número con una cuenta sin extracto: propone una nueva pero pregunta', () => {
  const r = L.cuentaParaExtracto([c('bbva·5678', 'Cuenta joven')], [], { banco: 'bbva', fin: '9999', movs });
  assert.ok(r.nueva && r.preguntar); assert.ok(r.opciones.some(o => o.clave === 'bbva·5678'));
});
prueba('cuentas: banco desconocido toma el nombre de la entidad del IBAN', () => {
  assert.equal(L.cuentaParaExtracto([], [], { banco: 'generico', fin: '9876', entidad: '1465', movs }).nombre, 'ING');
});
prueba('cuentas: traspaso detectado entre cuentas propias, no con pagos con tarjeta', () => {
  const nuevos = [{ fecha: '2026-11-20', importe: 200, tipo: 'gasto', medio: 'transferencia' }, { fecha: '2026-11-21', importe: 15, tipo: 'gasto', medio: 'tarjeta' }];
  const guardados = [{ cuenta: 'bbva·2', fecha: '2026-11-21', importe: 200, tipo: 'ingreso' }, { cuenta: 'bbva·2', fecha: '2026-11-21', importe: 15, tipo: 'ingreso' }];
  const r = L.detectarTraspasos(nuevos, guardados, 'bankinter', new Set(['bankinter', 'bbva·2']));
  assert.equal(r.pares.length, 1); assert.equal(r.pares[0].nuevo.importe, 200);
});
prueba('cuentas: número de cuenta en el extracto (IBAN, con asteriscos o de 20 cifras)', () => {
  assert.deepEqual(leerCuentaArchivo([['Cuenta', 'ES12 0128 0091 2345 6789 1234']], 1), { fin: '1234', entidad: '0128' });
  assert.equal(leerCuentaArchivo([['Número de cuenta', 'ES12 **** **** **** **** 5678']], 1).fin, '5678');
  assert.equal(leerCuentaArchivo([['Cuenta: 0182-1234-56-0201234567']], 1).fin, '4567');
  assert.equal(leerCuentaArchivo([['Saldo', '1.234,56'], ['Fecha', '25/11/2026']], 2), null);
});

// ── «Tu dinero» ──
prueba('tu dinero: saldo − retenido + lo apuntado después (no el efectivo, ni lo previsto, ni lo antiguo)', () => {
  const cuentas = [{ id: 'b', clave: 'banco1', saldo: 1000, fecha_saldo: '2026-11-20' }, { id: 'e', clave: null, saldo: 600, fecha_saldo: '2026-11-15' }];
  const txs = [manual, previsto, { fecha: '2026-11-22', importe: 30, tipo: 'gasto', cuenta: 'apple_pay' }, { fecha: '2026-11-21', importe: 10, tipo: 'gasto', cuenta: 'banco1', pendiente: true },
    { fecha: '2026-11-24', importe: 5, tipo: 'gasto', cuenta: 'efectivo' }, { fecha: '2026-11-01', importe: 50, tipo: 'gasto', cuenta: 'manual' }];
  const s = L.saldoDisponible(cuentas[0], txs, cuentas);
  assert.deepEqual([s.retenido, s.apuntado, s.disponible], [10, 170, 1160]);
  assert.equal(L.totalCuentas(cuentas, txs), 1760);
});

// ── Movimientos fijos ──
const fijo = { nombre: 'Mensualidad', tipo: 'ingreso', categoria: '💰 Mensualidad', importe: 470, dia: 31 };
prueba('fijos: un fijo nuevo empieza desde la próxima vez', () => assert.equal(L.previstosPendientes([fijo], '2026-11-25').length, 0));
prueba('fijos: el día 31 en noviembre es el 30', () => assert.deepEqual(L.previstosPendientes([{ ...fijo, ultimo: '2026-10-31' }], '2026-11-30').map(x => x.fecha), ['2026-11-30']));
prueba('fijos: crea los meses que faltan', () => assert.equal(L.previstosPendientes([{ ...fijo, ultimo: '2026-07-31' }], '2026-12-02').length, 4));
prueba('fijos: uno inactivo no crea nada', () => assert.equal(L.previstosPendientes([{ ...fijo, ultimo: '2026-07-31', activo: false }], '2026-12-02').length, 0));

// ── Extractos de cualquier banco ──
const I = await import('../nueva/js/importar.js');
prueba('csv: separador ; , o tabulador, con comillas', () => {
  assert.deepEqual(I.leerCSV('a;b;c\n1;"x;y";3')[1], ['1', 'x;y', '3']);
  assert.deepEqual(I.leerCSV('a,b,c\n1,"2,50",3')[1], ['1', '2,50', '3']);
  assert.deepEqual(I.leerCSV('a\tb\n1\t2')[1], ['1', '2']);
});
prueba('importes y fechas en los formatos de distintos bancos', () => {
  assert.deepEqual(['1.234,56', '-12,30 €', '12,30-', '(5,00)', '1,234.56', '+45', 'Compra'].map(I.parsearImporte), [1234.56, -12.3, -12.3, -5, 1234.56, 45, NaN]);
  assert.deepEqual(['25.09.2026', '25 sep 2026', '25-SEP-26', '2026/09/25', '31/02/2026'].map(I.parsearFecha), ['2026-09-25', '2026-09-25', '2026-09-25', '2026-09-25', null]);
});
const leer = texto => { const filas = I.leerCSV(texto); return { filas, p: I.proponerFormato(filas), r: I.analizarExtracto(filas, { reglas: {} }) }; };
prueba('formato: Debe y Haber en dos columnas se leen solos, con el saldo y el IBAN de encima', () => {
  const { p, r } = leer('Cuenta ES12 2103 0000 1111 2222 4321\n\nFecha;Fecha valor;Concepto;Debe;Haber;Saldo\n24/11/2026;24/11/2026;COMPRA;23,40;;1.476,60\n23/11/2026;23/11/2026;BIZUM DE ANA;;100,00;1.500,00');
  assert.ok(p.seguro); assert.deepEqual([p.cargo, p.abono, p.saldo], [3, 4, 5]);
  assert.deepEqual(r.txs.map(t => [t.tipo, t.importe]), [['gasto', 23.4], ['ingreso', 100]]);
  assert.equal(r.saldo.valor, 1476.6); assert.equal(r.fin, '4321'); assert.equal(r.entidad, '2103');
});
prueba('formato: una columna D/H dice qué es gasto', () => {
  const { r } = leer('Fecha\tDescripción\tCantidad\tD/H\n24.11.2026\tGASOLINERA\t40,00\tD\n23.11.2026\tBIZUM\t15,00\tH');
  assert.deepEqual(r.txs.map(t => t.tipo), ['gasto', 'ingreso']);
});
prueba('formato: si no está claro (títulos raros, sin títulos o todo en positivo), pregunta', () => {
  assert.ok(leer('F. Op.;Operación;Euros\n24/11/2026;CAFE;-3,50\n23/11/2026;NOMINA;600,00').r.necesitaFormato);
  assert.ok(leer('24/11/2026;Gasolinera;-40,00;500,00\n23/11/2026;Super;-15,00;540,00').r.necesitaFormato);
  assert.ok(leer('Fecha;Concepto;Importe\n24/11/2026;Gasolinera;40,00\n23/11/2026;Super;15,00').r.necesitaFormato);
});
prueba('formato: aunque pregunte, la propuesta acierta las columnas por lo que contienen', () => {
  const { p } = leer('F. Op.;Operación;Euros;Tras op.\n24/11/2026;PAGO EN CAFETERIA LUNA;-3,50;812,40\n23/11/2026;NOMINA;600,00;815,90');
  assert.deepEqual([p.fecha, p.concepto, p.importe, p.saldo], [0, 1, 2, 3]);
});

// ── ¿Llego a fin de mes? ──
const diario = (desde, hasta, importe, categoria = '🍔 Comida') => { const r = []; for (let d = new Date(desde + 'T12:00:00'); d <= new Date(hasta + 'T12:00:00'); d.setDate(d.getDate() + 1)) r.push(m(d.toISOString().slice(0, 10), importe, 'gasto', categoria, { cuenta: 'bankinter' })); return r; };
const historia = [m('2026-11-01', 470, 'ingreso', '💰 Mensualidad'), m('2026-11-02', 350, 'gasto', '🏠 Alquiler'), m('2026-10-15', 600, 'gasto', '💻 Tecnología'),
  ...diario('2026-09-01', '2026-11-25', 5)];
prueba('fin de mes: lo que se suele gastar es la semana típica (ni el portátil ni el alquiler la cambian)', () => {
  assert.equal(L.gastoDiarioHabitual(historia, [], '2026-11-26').diario, 5);
});
prueba('fin de mes: balance + fijos que faltan − día a día de los días que quedan', () => {
  const fijos = [{ nombre: 'Beca', tipo: 'ingreso', categoria: '💰 Nómina', importe: 100, dia: 28 }];
  const pv = L.prevision(historia, fijos, '2026-11-26');
  // llevas 470 − 350 − 25×5 = −5; +100 de la beca; −5 de hoy y −5×4 de los días que quedan
  assert.equal(pv.llevas, -5); assert.equal(pv.base, 95); assert.equal(pv.final, 70); assert.equal(pv.estado, 'bien');
  assert.equal(pv.maxDiario, 19);
});
prueba('fin de mes: un fijo que ya llegó unos días antes no se cuenta dos veces', () => {
  const fijos = [{ nombre: 'Beca', tipo: 'ingreso', categoria: '💰 Nómina', importe: 100, dia: 28 }];
  const pv = L.prevision([...historia, m('2026-11-25', 100, 'ingreso', '💰 Nómina')], fijos, '2026-11-26');
  assert.equal(pv.pendientes.length, 0);
});
prueba('fin de mes: la mensualidad de los últimos días ya es del mes siguiente', () => {
  const fijos = [{ nombre: 'Mensualidad', tipo: 'ingreso', categoria: '💰 Mensualidad', importe: 470, dia: 29 }];
  assert.equal(L.prevision(historia, fijos, '2026-11-26').pendientes.length, 0);
});
prueba('fin de mes: un gasto fijo pendiente puede hacer que no llegues; sin una semana de datos no hay previsión', () => {
  const fijos = [{ nombre: 'Alquiler', tipo: 'gasto', categoria: '🏠 Alquiler', importe: 350, dia: 30 }];
  assert.equal(L.prevision(historia, fijos, '2026-11-26').estado, 'no');
  assert.equal(L.prevision([m('2026-11-24', 10, 'gasto', '🍔 Comida')], [], '2026-11-26').final, null);
});

// ── Nombres limpios y forma de pago ──
const limpio = (descripcion, tipo = 'gasto', cuenta = 'bankinter') => L.nombreLimpio({ descripcion, tipo, cuenta });
prueba('nombres: quita «COMPRA TARJ.», el número de tarjeta y la ciudad de una marca conocida', () => assert.equal(limpio('COMPRA TARJ. 5402XXXXXXXX1234 MERCADONA VALENCIA'), 'Mercadona'));
prueba('nombres: marcas detrás de pasarelas y referencias', () => {
  assert.equal(limpio('COMPRA EN AMZN Mktp ES*AB12CD34E'), 'Amazon');
  assert.equal(limpio('PAYPAL *STEAMGAMES'), 'Steam (PayPal)');
  assert.equal(limpio('SUMUP *BAR PEPE'), 'Bar Pepe');
  assert.equal(limpio('RECIBO NETFLIX.COM'), 'Netflix');
  assert.equal(limpio('100 MONTADITOS VALENCIA'), '100 Montaditos');
});
prueba('nombres: transferencias y Bizum dicen de quién o a quién, con tildes', () => {
  assert.equal(limpio('TRANSF INM /JOSE MARTINEZ PEREZ', 'ingreso'), 'Transferencia de José Martínez Pérez');
  assert.equal(limpio('TRANSFERENCIA A FAVOR DE ANA MARTINEZ'), 'Transferencia a Ana Martínez');
  assert.equal(limpio('BIZUM DE LUCIA GARCIA', 'ingreso'), 'Bizum de Lucía García');
  assert.equal(limpio('PAGO BIZUM A LUCIA'), 'Bizum a Lucía');
});
prueba('nombres: los nombres que empiezan por A y «desde» no pierden letras', () => {
  assert.equal(limpio('BIZUM ANA GARCIA', 'ingreso'), 'Bizum de Ana García');
  assert.equal(limpio('TRANSFERENCIA ANTONIO PEREZ', 'ingreso'), 'Transferencia de Antonio Pérez');
  assert.equal(limpio('TRASPASO DESDE CUENTA', 'ingreso'), 'Traspaso de Cuenta');
  assert.equal(limpio('TRASPASO AHORRO'), 'Traspaso a Ahorro');
  assert.equal(limpio('TRANSFERENCIA INMA GARCIA', 'ingreso'), 'Transferencia de Inma García');
  assert.equal(limpio('TRANSPORTES METROPOLITANOS'), 'Transportes Metropolitanos');
});
prueba('nombres: casos especiales y fechas', () => {
  assert.equal(limpio('REINTEGRO CAJERO 4B 14/11'), 'Retirada en cajero');
  assert.equal(limpio('LIQUIDACION TARJETA CREDITO', 'liquidacion_tarjeta'), 'Liquidación de la tarjeta');
  assert.equal(limpio('INGRESO EFECTIVO OFICINA 0123', 'ingreso'), 'Ingreso en efectivo');
  assert.equal(limpio('DEVOLUCION COMPRA ZARA', 'ingreso'), 'Devolución Zara');
  assert.equal(limpio('BAR PEPE 14/11/26'), 'Bar Pepe');
  assert.equal(limpio('CAFETERIA EL PUERTO'), 'Cafetería el Puerto');
});
prueba('nombres: lo escrito a mano, lo previsto y el efectivo no se tocan', () => {
  assert.equal(limpio('cena en mercadona', 'gasto', 'manual'), 'cena en mercadona');
  assert.equal(limpio('MENSUALIDAD', 'ingreso', 'previsto'), 'MENSUALIDAD');
  assert.equal(limpio('[Efectivo] Café', 'gasto', 'efectivo'), 'Café');
});
prueba('forma de pago: tarjeta, recibo, transferencia, Bizum, Apple Pay y efectivo', () => {
  assert.deepEqual([['COMPRA TARJ. 5402XXXX MERCADONA', 'gasto'], ['RECIBO NETFLIX.COM', 'gasto'], ['TRANSF INM /JUAN', 'ingreso'], ['BIZUM A ANA', 'gasto'],
    ['COMPRA APPLE PAY CAFETERIA', 'gasto'], ['REINTEGRO CAJERO', 'gasto'], ['MERCADONA', 'gasto'], ['INTERESES', 'ingreso']].map(([d, t]) => L.medioAutomatico(d, t)),
    ['tarjeta', 'recibo', 'transferencia', 'bizum', 'apple_pay', 'efectivo', 'tarjeta', 'transferencia']);
});
prueba('forma de pago: lo importado antes como «transferencia» se enseña con la forma correcta', () => {
  assert.equal(L.formaDePago({ descripcion: 'MERCADONA', tipo: 'gasto', medio: 'transferencia', cuenta: 'bankinter' }), 'Tarjeta');
  assert.equal(L.formaDePago({ descripcion: 'TRANSF A JUAN', tipo: 'gasto', medio: 'transferencia', cuenta: 'bankinter' }), 'Transferencia');
  assert.equal(L.formaDePago({ descripcion: 'Alquiler', tipo: 'gasto', medio: 'transferencia', cuenta: 'manual' }), 'Transferencia');
});

// ── Suscripciones y pagos de cada mes: el mismo cobro, en el mismo sitio, cada mes hacia el mismo día ──
{
  const meses = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  const g = (fecha, importe, descripcion, extra = {}) => ({ id: `${descripcion}${fecha}${importe}`, fecha, importe, tipo: 'gasto', categoria: '📦 Suscripciones', descripcion, medio: 'tarjeta', cuenta: 'bankinter', ...extra });
  const cada = (dia, importe, descripcion, extra, desde = 0) => meses.slice(desde).map((ym, k) => g(`${ym}-${String(typeof dia === 'function' ? dia(k) : dia).padStart(2, '0')}`, typeof importe === 'function' ? importe(k) : importe, descripcion, extra));
  const azar = k => [3, 17, 9, 28, 12, 22][k];
  const txs = [
    ...cada(5, 12.99, 'COMPRA TARJ. 5402XXXXXXXX1234 NETFLIX.COM'),                         // la suscripción de siempre
    ...cada(k => [3, 4, 2, 6, 3, 1][k], k => k < 4 ? 10.99 : 11.99, 'SPOTIFY P2A1B3C4D5'),   // sube de precio y el día baila un poco
    ...cada(8, k => [10, 10.4, 12, 10, 9.6, 10.2][k], 'RECIBO DIGI SPAIN TELECOM', { medio: 'recibo' }), // recibo que cambia un poco
    ...cada(azar, 8.9, 'CINES YELMO', { categoria: '🎉 Ocio' }),                             // mismo precio, cualquier día
    ...meses.flatMap((ym, k) => [3, 10, 17, 24].map(d => g(`${ym}-${String(d).padStart(2, '0')}`, 20 + ((k * 7 + d) % 13), 'MERCADONA', { categoria: '🍔 Comida' }))),
    ...cada(2, 4.99, 'AMAZON PRIME'), ...meses.map((ym, k) => g(`${ym}-${String(k + 10)}`, 15 + k * 3.1, 'AMAZON PRIME', { categoria: '🔧 Otros' })), // Prime entre las compras
    ...cada(20, 9.99, 'DISNEY PLUS').slice(0, 3),                                            // la dejó en agosto
    ...cada(15, 35, 'GIMNASIO').slice(4),                                                    // solo 2 cobros: aún no
    ...cada(27, 50, 'CUOTA PREVISTA', { cuenta: 'previsto' }), ...cada(9, 20, 'CLASES', { cuenta: 'efectivo', medio: 'efectivo' }),
    ...cada(1, 120, 'BIZUM A ANA ALQUILER', { categoria: '↩️ Reenviado', medio: 'bizum' }) // dinero de paso: no es un gasto tuyo
  ];
  const r = L.pagosDeCadaMes(txs, '2026-11-26');
  const nombres = r.activas.map(s => s.nombre).sort();
  prueba('pagos de cada mes: encuentra Netflix, Spotify, el recibo del móvil y Prime (aunque haya otras compras en Amazon)', () => assert.deepEqual(nombres, ['Amazon Prime', 'Digi', 'Netflix', 'Spotify']));
  prueba('pagos de cada mes: ni el súper, ni el cine a precio fijo cualquier día, ni lo previsto, el efectivo o el dinero de paso', () =>
    assert.ok(!r.activas.concat(r.terminadas).some(s => /Mercadona|Yelmo|Cuota|Clases|Bizum|Gimnasio/i.test(s.nombre))));
  const spotify = r.activas.find(s => s.nombre === 'Spotify'), digi = r.activas.find(s => s.nombre === 'Digi');
  prueba('pagos de cada mes: una subida de precio cuenta con el precio nuevo y recuerda el de antes', () => { assert.equal(spotify.importe, 11.99); assert.equal(spotify.antes, 10.99); assert.equal(spotify.cobros.length, 6); });
  prueba('pagos de cada mes: un recibo puede variar un poco (se cuenta el último)', () => { assert.equal(digi.importe, 10.2); assert.equal(digi.variable, true); assert.equal(digi.antes, null); });
  prueba('pagos de cada mes: lo que dejó de cobrarse está aparte y no suma', () => { assert.deepEqual(r.terminadas.map(s => s.nombre), ['Disney+']); assert.ok(!r.activas.some(s => s.nombre === 'Disney+')); });
  prueba('pagos de cada mes: el total al mes es la suma de los activos y al año, por 12', () => {
    assert.equal(r.alMes, Math.round(r.activas.reduce((s, x) => s + x.importe, 0) * 100) / 100); assert.equal(r.alAño, Math.round(r.alMes * 12 * 100) / 100);
  });
  prueba('pagos de cada mes: día habitual y el próximo cobro', () => { const n = r.activas.find(s => s.nombre === 'Netflix'); assert.equal(n.dia, 5); assert.equal(n.proximo, '2026-12-05'); });
  prueba('pagos de cada mes: si el extracto no está al día, se cuenta desde el último movimiento', () => {
    const viejo = txs.filter(t => t.fecha < '2026-09-01');
    assert.ok(L.pagosDeCadaMes(viejo, '2026-11-26').activas.some(s => s.nombre === 'Netflix'));
  });
  prueba('pagos de cada mes: ¿ya está en los movimientos fijos?', () => {
    const n = r.activas.find(s => s.nombre === 'Netflix');
    assert.equal(L.estaEnFijos([{ tipo: 'gasto', nombre: 'Netflix', importe: 12.99, categoria: '📦 Suscripciones' }], n), true);
    assert.equal(L.estaEnFijos([{ tipo: 'gasto', nombre: 'Alquiler', importe: 400, categoria: '🏠 Alquiler' }], n), false);
    assert.equal(L.estaEnFijos([{ tipo: 'gasto', nombre: '', importe: 12, categoria: '🎉 Ocio' }], n), false);
  });
}

// ── Preautorizaciones: lo bloqueado al pagar (Apple Pay o retenido) y lo cobrado de verdad son el mismo pago ──
{
  const ap = (id, fecha, importe, descripcion, categoria = '🔧 Otros') => ({ id, fecha, importe, descripcion, tipo: 'gasto', categoria, medio: 'apple_pay', cuenta: 'apple_pay' });
  const bk = (fecha, importe, descripcion, categoria = '⛽ Gasolina', extra = {}) => ({ fecha, importe, descripcion, tipo: 'gasto', categoria, medio: 'tarjeta', cuenta: 'bankinter', ...extra });
  const txs = [ap(1, '2026-12-03', 100, 'Repsol', '⛽ Gasolina'), ap(2, '2026-12-04', 1, 'LIME*RIDE'), ap(3, '2026-12-05', 100, 'Mercadona Valencia', '🍔 Comida'),
    ap(4, '2026-12-06', 12.5, 'Bar Pepe'), ap(5, '2026-12-07', 36.4, 'Ballenoil', '⛽ Gasolina'), ap(6, '2026-12-07', 80, 'Ballenoil', '⛽ Gasolina')];
  const nuevos = [bk('2026-12-04', 42.3, 'COMPRA TARJ. 5402XXXXXXXX1234 REPSOL VALENCIA'), bk('2026-12-04', 3.4, 'COMPRA TARJ. 5402XXXX LIME RIDE', '🚇 Transporte'),
    bk('2026-12-06', 20, 'COMPRA TARJ. 5402XXXX CAFETERIA VALENCIA', '🍔 Comida'), bk('2026-12-06', 14, 'BAR PEPE', '🍔 Comida'), bk('2026-12-08', 36.4, 'ES BALLENOIL VALENCIA')];
  const r = L.emparejarApuntados(nuevos, txs, nuevos);
  const par = id => r.pares.find(p => p.guardado.id === id);
  prueba('preautorización: Apple Pay bloquea 100 € en la gasolinera y el banco cobra 42,30: es el mismo pago', () => { assert.ok(par(1)?.preautorizacion && par(1).seguro); assert.equal(par(1).banco.importe, 42.3); });
  prueba('preautorización: 1 € para comprobar la tarjeta y luego se cobra más', () => assert.ok(par(2)?.preautorizacion && par(2).seguro));
  prueba('preautorización: no junta sitios distintos aunque estén en la misma ciudad', () => assert.equal(par(3), undefined));
  prueba('preautorización: si el banco cobra más de lo pagado con Apple Pay (y no era 1 €), no es una preautorización', () => assert.equal(par(4), undefined));
  prueba('preautorización: con el mismo importe exacto gana el pago exacto, y el otro se queda', () => { assert.ok(par(5) && !par(5).preautorizacion); assert.equal(par(6), undefined); });
  prueba('preautorización: lo que no se ha juntado entra como nuevo', () => assert.deepEqual(r.quedan.map(t => t.descripcion).sort(), ['BAR PEPE', 'COMPRA TARJ. 5402XXXX CAFETERIA VALENCIA']));
  prueba('preautorización: lejos en el tiempo no se junta', () => assert.equal(L.emparejarApuntados([bk('2026-12-20', 42.3, 'REPSOL VALENCIA')], [txs[0]], [bk('2026-12-20', 42.3, 'REPSOL VALENCIA')]).pares.length, 0));
  // Retenido de 100 € en el banco que se cobra por 42,30
  const retenido = { id: 9, fecha: '2026-12-03', importe: 100, descripcion: 'REPSOL VALENCIA', tipo: 'gasto', categoria: '⛽ Gasolina', medio: 'apple_pay', cuenta: 'bankinter', pendiente: true };
  const c = L.conciliarRetenidos([bk('2026-12-04', 42.3, 'COMPRA TARJ. 5402XXXX REPSOL VALENCIA')], [], [retenido], 'bankinter');
  prueba('preautorización: un retenido de 100 € que se cobra por 42,30 pasa a ser ese cobro (no se borra ni se repite)', () => {
    assert.equal(c.cobrados.length, 1); assert.equal(c.cobrados[0].ajuste, true); assert.equal(c.definitivos.length, 0); assert.equal(c.caducados.length, 0);
  });
  const sigue = L.conciliarRetenidos([bk('2026-12-04', 3, 'REPSOL TIENDA VALENCIA', '🍔 Comida')], [bk('2026-12-03', 100, 'REPSOL VALENCIA', '⛽ Gasolina', { pendiente: true })], [{ ...retenido }], 'bankinter');
  prueba('preautorización: si el retenido sigue retenido en el extracto, otra compra en el mismo sitio no se lo queda', () => { assert.equal(sigue.cobrados.length, 0); assert.equal(sigue.definitivos.length, 1); });
}

// ── Inversión: tus inversiones (valor, lo que pusiste, ganancia, historial) y el simulador ──
{
  const inv = (id, saldo, aportado, extra = {}) => ({ id, nombre: id, tipo: 'inversion', clave: null, saldo, aportado, fecha_saldo: '2026-12-01', ...extra });
  const cuentas = [inv('a', 1200, 1000), inv('b', 450, 500), inv('c', 300, null), { id: 'k', tipo: 'banco', clave: 'bankinter', saldo: 900 }, { id: 'e', tipo: 'efectivo', saldo: 40 }];
  const R = L.resumenInversiones(cuentas, '2026-12-11');
  prueba('inversión: solo cuentan las cuentas de tipo inversión (no el banco ni el efectivo)', () => assert.deepEqual(R.lista.map(x => x.c.id), ['a', 'b', 'c']));
  prueba('inversión: el valor total es la suma de todas; lo puesto y la ganancia, de las que lo tienen apuntado', () => {
    assert.equal(R.valor, 1950); assert.equal(R.aportado, 1500); assert.equal(R.ganancia, 150); assert.equal(R.pct, 10); assert.equal(R.completo, false);
  });
  prueba('inversión: la ganancia de cada una puede ser negativa, y sin lo puesto no se sabe', () => {
    assert.equal(R.lista.find(x => x.c.id === 'b').ganancia, -50); assert.equal(R.lista.find(x => x.c.id === 'c').ganancia, null);
  });
  prueba('inversión: cuántos días hace que se apuntó el valor', () => assert.equal(R.lista[0].dias, 10));
  prueba('inversión: sin inversiones, todo a cero', () => { const v = L.resumenInversiones([], '2026-12-11'); assert.equal(v.lista.length, 0); assert.equal(v.valor, 0); assert.equal(v.pct, null); });
  // Historial: un punto por día (el del mismo día se sustituye), en orden
  let h = L.anotarHistorial(null, '2026-11-01', 1000, 1000);
  h = L.anotarHistorial(h, '2026-12-01', 1100, 1050);
  h = L.anotarHistorial(h, '2026-12-01', 1120, 1050);
  h = L.anotarHistorial(h, '2026-10-01', 900, 900);
  prueba('inversión: el historial guarda un valor por día, el último que se apunta, en orden de fecha', () => {
    assert.deepEqual(h.map(p => p.fecha), ['2026-10-01', '2026-11-01', '2026-12-01']); assert.equal(h[2].valor, 1120);
  });
  prueba('inversión: el historial no crece sin fin', () => {
    let g = []; for (let i = 0; i < 300; i++) g = L.anotarHistorial(g, `2026-01-01T${i}`, i, i);
    assert.ok(g.length <= 240);
  });
  // Evolución de todas juntas: en cada fecha, lo último que se sabe de cada una
  const evo = L.evolucionInversiones([inv('x', 0, 0, { historial: [{ fecha: '2026-10-01', valor: 100, aportado: 100 }, { fecha: '2026-12-01', valor: 130, aportado: 110 }] }),
    inv('y', 0, 0, { historial: [{ fecha: '2026-11-01', valor: 50, aportado: 40 }] })]);
  prueba('inversión: la evolución suma, en cada fecha, el último valor apuntado de cada inversión', () => {
    assert.deepEqual(evo.map(p => [p.fecha, p.valor, p.aportado]), [['2026-10-01', 100, 100], ['2026-11-01', 150, 140], ['2026-12-01', 180, 150]]);
  });
  // Simulador
  const s0 = L.simularInversion({ inicial: 0, mensual: 100, anos: 10, tasa: 0 });
  prueba('simulador: sin rentabilidad, tienes lo que pones', () => { assert.equal(s0.final, 12000); assert.equal(s0.ganancia, 0); });
  const s = L.simularInversion({ inicial: 1000, mensual: 100, anos: 10, tasa: 6 });
  prueba('simulador: con lo que ya tienes, lo puesto incluye lo inicial y el interés compuesto suma más', () => {
    assert.equal(s.aportado, 13000); assert.ok(s.final > 13000); assert.equal(Math.round(s.ganancia), Math.round(s.final - 13000));
    assert.equal(s.puntos.length, 11); assert.equal(s.puntos[0].valor, 1000);
  });
  prueba('simulador: una comisión más alta deja menos al final', () => assert.ok(L.simularInversion({ inicial: 1000, mensual: 100, anos: 10, tasa: 6, comision: 1.3 }).final < s.final));
  prueba('simulador: con inflación, en euros de hoy es menos', () => { const r = L.simularInversion({ inicial: 1000, mensual: 100, anos: 10, tasa: 6, inflacion: 2 }); assert.ok(r.real < r.final); assert.equal(r.final, s.final); });
  prueba('simulador: «quiero llegar a…» es la inversa de «¿cuánto tendré?»', () => {
    assert.ok(Math.abs(L.mensualParaObjetivo({ objetivo: s.final, inicial: 1000, anos: 10, tasa: 6 }) - 100) < 0.01);
    assert.ok(Math.abs(L.mensualParaObjetivo({ objetivo: 12000, inicial: 0, anos: 10, tasa: 0 }) - 100) < 0.01);
  });
  prueba('simulador: si con lo que ya tienes llegas, no hace falta poner nada', () => assert.equal(L.mensualParaObjetivo({ objetivo: 1000, inicial: 5000, anos: 5, tasa: 6 }), 0));
  // Lo que te sobra de media: los meses completos anteriores con movimientos
  const txs = [m('2026-09-03', 1000, 'ingreso', '💼 Nómina'), m('2026-09-10', 700, 'gasto', '🍔 Comida'),
    m('2026-10-03', 1000, 'ingreso', '💼 Nómina'), m('2026-10-10', 900, 'gasto', '🍔 Comida'),
    m('2026-12-03', 5000, 'ingreso', '💼 Nómina')];
  prueba('ahorro medio: lo que te ha sobrado de media en los meses anteriores con movimientos (no el mes en curso)', () => assert.equal(L.ahorroMedio(txs, '2026-12-11'), 200));
  prueba('ahorro medio: sin meses anteriores no hay', () => assert.equal(L.ahorroMedio([m('2026-12-03', 50, 'gasto', '🍔 Comida')], '2026-12-11'), null));
}

// ── ¿Estás listo para invertir? (colchón y lo que sobra) y metas invertidas ──
{
  const meses = [['2026-09', 1200, 800], ['2026-10', 1200, 800], ['2026-11', 1200, 800]];
  const txs = meses.flatMap(([ym, entra, sale]) => [m(`${ym}-01`, entra, 'ingreso', '💼 Nómina'), m(`${ym}-10`, sale, 'gasto', '🍔 Comida')]);
  const banco = saldo => ({ id: 'k', tipo: 'banco', clave: 'bankinter', saldo, fecha_saldo: '2026-12-01' });
  const fondo = { id: 'f', tipo: 'inversion', clave: null, saldo: 50000, fecha_saldo: '2026-12-01' };
  prueba('listo: lo que gastas de media, de los meses completos anteriores', () => assert.equal(L.gastoMedio(txs, '2026-12-15'), 800));
  const bien = L.listoParaInvertir(txs, [banco(3000), fondo], '2026-12-15');
  prueba('listo: con 3 meses de gastos fuera de inversiones y dinero que sobra, vas bien', () => {
    assert.equal(bien.colchon.estado, 'bien'); assert.equal(bien.colchon.necesitas, 2400); assert.equal(bien.colchon.tienes, 3000);
    assert.equal(bien.sobra.estado, 'bien'); assert.equal(bien.sobra.media, 400); assert.equal(bien.listo, true);
  });
  const corto = L.listoParaInvertir(txs, [banco(1000), fondo], '2026-12-15');
  prueba('listo: lo invertido no cuenta como colchón', () => { assert.equal(corto.colchon.estado, 'falta'); assert.equal(corto.colchon.falta, 1400); assert.equal(corto.listo, false); });
  const gastaMas = L.listoParaInvertir(meses.flatMap(([ym]) => [m(`${ym}-01`, 1200, 'ingreso', '💼 Nómina'), m(`${ym}-10`, 1300, 'gasto', '🍔 Comida')]), [banco(9000)], '2026-12-15');
  prueba('listo: si gastas más de lo que entra, no te sobra', () => { assert.equal(gastaMas.sobra.estado, 'falta'); assert.equal(gastaMas.listo, false); });
  prueba('listo: sin cuentas ni movimientos, no se sabe', () => { const r = L.listoParaInvertir([], [], '2026-12-15'); assert.equal(r.colchon.estado, '?'); assert.equal(r.sobra.estado, '?'); assert.equal(r.listo, false); });
  prueba('listo: sin cuentas en «Tu dinero» (o solo inversiones), el colchón no se sabe', () => assert.equal(L.listoParaInvertir(txs, [fondo], '2026-12-15').colchon.estado, '?'));

  const piso = { objetivo: 15000, ahorrado: 1800, fecha_limite: '2033-12-15', perfil: null };
  const p = L.planMetaInvertida(piso, '2026-12-15');
  const mes = k => p.opciones.find(o => o.perfil === k).mensual;
  prueba('meta invertida: sin invertir, lo que falta entre los meses que quedan (como el plan de siempre)', () => assert.ok(Math.abs(mes('') - 13200 / (p.dias / 30.4)) < 0.01));
  prueba('meta invertida: cuanto más rentable el perfil, menos hay que apartar al mes', () => assert.ok(mes('') > mes('prudente') && mes('prudente') > mes('equilibrado') && mes('equilibrado') > mes('decidido')));
  prueba('meta invertida: con el mensual de su perfil se llega al objetivo', () => {
    const anos = p.anos, r = 0.06 / 12, n = anos * 12;
    assert.ok(Math.abs(1800 * (1 + r) ** n + mes('equilibrado') * ((1 + r) ** n - 1) / r - 15000) < 1);
  });
  prueba('meta invertida: sin perfil, el mensual de la meta es el de sin invertir', () => assert.equal(p.mensual, mes('')));
  prueba('meta invertida: a 7 años suele encajar equilibrado, y no es corta', () => { assert.equal(p.encaja, 'equilibrado'); assert.equal(p.corto, false); });
  prueba('meta invertida: lo que encaja según el plazo', () => assert.deepEqual([1, 4, 7, 15].map(L.perfilParaPlazo), ['', 'prudente', 'equilibrado', 'decidido']));
  const pronto = L.planMetaInvertida({ ...piso, perfil: 'decidido', fecha_limite: '2028-12-15' }, '2026-12-15');
  prueba('meta invertida: con menos de 5 años avisa', () => { assert.equal(pronto.corto, true); assert.equal(pronto.mensual, pronto.opciones.find(o => o.perfil === 'decidido').mensual); });
  prueba('meta invertida: sin poner más, lo que llevas crece con su perfil', () => assert.ok(L.planMetaInvertida({ ...piso, perfil: 'equilibrado' }, '2026-12-15').solo > 1800));
  prueba('meta invertida: sin fecha, no hay cifras al mes', () => { const s = L.planMetaInvertida({ ...piso, fecha_limite: null }, '2026-12-15'); assert.equal(s.mensual, null); assert.ok(s.opciones.every(o => o.mensual === null)); });
  prueba('meta invertida: si con lo que llevas ya llegas, 0 al mes', () => assert.equal(L.planMetaInvertida({ objetivo: 1000, ahorrado: 990, fecha_limite: '2036-12-15', perfil: 'equilibrado' }, '2026-12-15').mensual, 0));
  prueba('meta invertida: el colchón se reconoce por el nombre', () => assert.deepEqual(['Colchón para imprevistos', 'colchon', 'Fondo de emergencia', 'Piso'].map(n => L.esColchon({ nombre: n })), [true, true, true, false]));
}

for (const f of fallos) console.log(`  ✗ ${f}`);
console.log(`${fallos.length ? '✗' : '✓'} Cálculos (logica.js): ${bien} comprobaciones bien, ${fallos.length} mal`);
process.exit(fallos.length ? 1 : 0);
