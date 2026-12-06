// Aprender a empezar a invertir (en Inversión): «¿Estás listo?», con lo que la app sabe de tus datos (colchón para
// imprevistos y si te sobra dinero cada mes) y lo que solo sabes tú (deudas caras, plazo), y una guía corta con lo básico.
// Orientativo: no es asesoramiento financiero.

import { ic } from '../iconos.js';
import { fmt0, listoParaInvertir, simularInversion, esColchon, MESES_COLCHON, PLAZO_INVERTIR, COMISION_INDEXADO, COMISION_BANCO, INFLACION, PERFILES_INVERSION } from '../logica.js';
import { toast } from '../ui.js';
import * as D from '../datos.js';

const coma = n => String(n).replace('.', ',');
const ICONO = { bien: ['ok', 'var(--positivo)'], falta: ['alerta', 'var(--aviso-texto)'], '?': ['info', 'var(--texto-3)'], tuyo: ['info', 'var(--texto-3)'] };
const punto = (estado, titulo, texto, extra = '') => `<div class="fila" style="align-items:flex-start;gap:10px">
    <span style="color:${ICONO[estado][1]};padding-top:1px">${ic(ICONO[estado][0])}</span>
    <span class="cuerpo" style="gap:4px"><span class="concepto" style="white-space:normal">${titulo}</span><span class="detalle" style="white-space:normal;line-height:1.45">${texto}</span>${extra}</span></div>`;

export function listo(E) {
  const L = listoParaInvertir(E.txs, E.cuentas);
  const c = L.colchon, s = L.sobra;
  const metaColchon = E.metas.find(esColchon);
  const veredicto = L.listo ? ['bien', 'Con tus datos, vas bien para empezar']
    : c.estado === 'falta' ? ['falta', 'Primero, un colchón para imprevistos']
    : s.estado === 'falta' ? ['falta', 'Primero, que te sobre algo cada mes']
    : ['?', 'Faltan datos para saberlo'];
  const colchon = c.estado === 'bien' ? punto('bien', 'Tienes un colchón para imprevistos', `Fuera de tus inversiones tienes ${fmt0(c.tienes)}: más de ${MESES_COLCHON} meses de lo que gastas (unos ${fmt0(c.gasto)} al mes).`)
    : c.estado === 'falta' ? punto('falta', 'Un colchón para imprevistos', `Conviene tener a mano unos ${fmt0(c.necesitas)} (${MESES_COLCHON} meses de lo que gastas) antes de invertir, y fuera de tus inversiones tienes ${fmt0(c.tienes)}. Te faltan ${fmt0(c.falta)}.`,
        metaColchon ? '<a href="#/metas" class="enlace" style="align-self:flex-start;padding:2px 0">Ver tu meta del colchón</a>'
          : `<button type="button" class="enlace" style="align-self:flex-start;padding:2px 0" data-accion="crear-meta-colchon" data-objetivo="${c.necesitas}" data-ahorrado="${Math.max(0, Math.min(c.tienes, c.necesitas))}">Crear la meta del colchón</button>`)
    : punto('?', 'Un colchón para imprevistos', !(E.cuentas || []).some(x => x.tipo !== 'inversion')
        ? `Conviene tener a mano ${MESES_COLCHON} meses de lo que gastas. Para saber si lo tienes, apunta en «Tu dinero» lo que tienes en el banco y en efectivo.`
        : `Conviene tener a mano ${MESES_COLCHON} meses de lo que gastas. Cuando tengas un mes completo de movimientos, la app te dirá cuánto es.`);
  const sobra = s.estado === 'bien' ? punto('bien', 'Te sobra dinero cada mes', `Estos meses, unos ${fmt0(s.media)} de media. Puedes invertir una parte y dejar el resto para imprevistos.`)
    : s.estado === 'falta' ? punto('falta', 'Que te sobre algo cada mes', `Estos meses has gastado más de lo que ha entrado (${fmt0(s.media)} de media). Antes de invertir, mira en qué se va.`, '<a href="#/resumen" class="enlace" style="align-self:flex-start;padding:2px 0">Ver en qué se va</a>')
    : punto('?', 'Que te sobre algo cada mes', 'Cuando tengas un mes completo de movimientos, la app te dirá cuánto te sobra.');
  return `<section class="tarjeta" aria-label="¿Estás listo para invertir?" style="gap:4px">
    <h2 class="h2">¿Estás listo para invertir?</h2>
    <span style="display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;color:${ICONO[veredicto[0]][1]};margin:2px 0 4px">${veredicto[1]}</span>
    ${colchon}${sobra}
    ${punto('tuyo', 'Sin deudas caras', 'Tarjeta revolving, préstamos rápidos o compras a plazos con intereses: si tienes alguna, págala antes. Cuesta más de lo que suele dar invertir.')}
    ${punto('tuyo', `Dinero para ${PLAZO_INVERTIR} años o más`, 'Invierte solo lo que no vayas a necesitar en ese tiempo. Lo de antes (un viaje, el carné, una fianza) mejor sin invertir.')}
  </section>`;
}

// Lo básico, en apartados que se abren. Las cifras salen del propio simulador.
export function guia() {
  const parado = 1000 / Math.pow(1 + INFLACION / 100, 10);
  const invertido = simularInversion({ inicial: 1000, anos: 10, tasa: 6, inflacion: INFLACION }).real;
  const barato = simularInversion({ mensual: 100, anos: 20, tasa: 6 }).final;
  const caro = simularInversion({ mensual: 100, anos: 20, tasa: 6, comision: COMISION_BANCO - COMISION_INDEXADO }).final;
  const apartado = (titulo, cuerpo) => `<details class="guia"><summary><span>${titulo}</span>${ic('abajo', 'ic-s')}</summary><div class="guia-cuerpo">${cuerpo}</div></details>`;
  const perfiles = Object.fromEntries(PERFILES_INVERSION.map(([k, , t]) => [k, t]));
  return `<section class="tarjeta" aria-label="Aprende lo básico" style="gap:2px">
    <h2 class="h2" style="margin-bottom:6px">Aprende lo básico</h2>
    ${apartado('¿Por qué invertir y no solo ahorrar?', `<p>Con los precios subiendo un ${INFLACION} % al año, 1.000 € parados durante 10 años compran lo que hoy unos ${fmt0(parado)}. Invertidos al 6 % al año, serían como unos ${fmt0(invertido)} de hoy.</p>
      <p>Ahorrar sirve para lo de pronto (el colchón, un viaje). Invertir, para que el dinero que no vas a tocar en años no pierda valor y crezca.</p>`)}
    ${apartado('¿Qué es un fondo indexado?', `<p>Un fondo que compra un poco de cientos o miles de empresas a la vez, copiando un índice: por ejemplo, el MSCI World (grandes empresas de los países desarrollados) o el S&amp;P 500 (las 500 más grandes de Estados Unidos).</p>
      <p>No intenta adivinar qué empresa irá mejor, así que cobra muy poco. Un <b>ETF</b> es parecido, pero se compra y se vende en bolsa como una acción.</p>`)}
    ${apartado('Las comisiones: lo que más importa', `<p>Poniendo 100 € al mes durante 20 años al 6 %, con un fondo indexado (${coma(COMISION_INDEXADO)} % al año) tendrías unos <b>${fmt0(barato)}</b>. Con uno de ${coma(COMISION_BANCO)} % al año, como muchos de los que ofrecen los bancos, unos <b>${fmt0(caro)}</b>: <b>${fmt0(barato - caro)} menos</b> solo en comisiones.</p>
      <p>Antes de contratar, busca los «gastos corrientes» o el TER: es lo que te cobran cada año.</p>`)}
    ${apartado('El riesgo: sube y baja', `<p>Un fondo de acciones puede caer un 30 % o más en pocos meses (pasó en 2008 y en 2020) y tardar en recuperarse. A largo plazo, esas caídas se han recuperado, pero no está garantizado.</p>
      <p>Por eso: solo dinero que no vayas a necesitar en ${PLAZO_INVERTIR} años o más, no lo mires cada día y no vendas con el susto.</p>`)}
    ${apartado('Prudente, equilibrado o decidido', `<p>Cuantas más acciones lleva una inversión, más suele crecer a largo plazo y más sube y baja por el camino.</p>
      <p><b>Prudente</b> (${perfiles.prudente} % al año en el simulador): sobre todo bonos, se mueve poco. <b>Equilibrado</b> (${perfiles.equilibrado} %): una mezcla. <b>Decidido</b> (${perfiles.decidido} %): casi todo acciones, el que más crece y el que más cae en los años malos. Son cifras orientativas, no promesas.</p>`)}
    ${apartado('Cómo empezar, paso a paso', `<ol>
        <li>Ten tu colchón para imprevistos y ninguna deuda cara.</li>
        <li>Abre una cuenta en un banco, bróker o gestora autorizada. Puedes comprobarlo en la web de la <a href="https://www.cnmv.es" target="_blank" rel="noopener">CNMV</a>.</li>
        <li>Elige un fondo indexado global con comisiones bajas.</li>
        <li>Programa una aportación automática cada mes, aunque sea pequeña: lo importante es la constancia.</li>
        <li>Apúntalo aquí en «Tus inversiones» y actualiza el valor de vez en cuando.</li>
        <li>Cuando baje (bajará algún año), no vendas con prisa.</li>
      </ol>`)}
    ${apartado('Impuestos, en corto', `<p>Mientras no vendas, no pagas nada. Al vender, lo que has ganado se declara en la renta y paga a partir de un 19 %.</p>
      <p>En España, pasar el dinero de un fondo de inversión a otro (un traspaso) no paga impuestos; con los ETF sí, porque hay que venderlos.</p>`)}
  </section>`;
}

export const acciones = {
  // El colchón como meta: el objetivo, 3 meses de lo que gastas; lo que ya tienes fuera de inversiones cuenta como ahorrado
  'crear-meta-colchon': async (ctx, el) => {
    if (ctx.E.metas.some(esColchon)) { location.hash = '#/metas'; return; }
    const objetivo = Number(el.dataset.objetivo), ahorrado = Number(el.dataset.ahorrado) || 0;
    el.disabled = true;
    const meta = await D.crearMeta({ nombre: 'Colchón para imprevistos', emoji: '🛟', objetivo, ahorrado, fecha_limite: null });
    el.disabled = false;
    if (!meta) return;
    ctx.E.metas.push(meta);
    toast(`Meta creada: colchón de ${fmt0(objetivo)}`);
    ctx.pintar();
  }
};

