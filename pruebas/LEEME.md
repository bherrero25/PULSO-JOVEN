# Pruebas de la app nueva

Comprueban que la app nueva (`nueva/`) sigue funcionando después de cada cambio. **Nunca tocan la base de datos real:**
o usan el modo demo, o simulan Supabase respondiendo ellas mismas a las peticiones.

## Ejecutarlas

```bash
cd pruebas && npm install && cd ..          # la primera vez: supabase-js y xlsx para servirlos sin internet
pip install playwright openpyxl             # si no están (en Claude Code ya vienen; no hace falta «playwright install»)
python3 pruebas/ejecutar.py                 # todas (unos 40 segundos)
python3 pruebas/ejecutar.py cuentas fijos   # solo las que contienen esas palabras
python3 pruebas/ejecutar.py --sql           # además, los textos de sql/ en un PostgreSQL local
PRUEBAS_DETALLE=1 python3 pruebas/ejecutar.py importar   # enseña también lo que ha visto cada prueba
```

Si sale **✗**, algo se ha roto: no se publica hasta arreglarlo. Las capturas de pantalla quedan en `pruebas/capturas/`
(no se suben a GitHub).

## Qué comprueba cada una

| Archivo | Qué comprueba |
|---|---|
| `prueba_logica.mjs` | Los cálculos sin navegador: previsión de fin de mes, lectura de CSV, importes, fechas y formatos de cualquier banco, dinero de paso, traspasos, juntar lo apuntado con el extracto, varias cuentas, número de cuenta del extracto, «Tu dinero», movimientos fijos, nombres limpios y forma de pago, inversiones (ganancia, historial), el simulador (al revés, comisión, inflación, lo que te sobra de media), «¿Estás listo?» (colchón, lo que sobra) y metas invertidas (cuánto al mes con cada perfil, plazo) |
| `prueba_recorrido.py` | Todas las pantallas en móvil y ordenador (demo): clasificar, buscar, apuntar, importar, resumen, presupuesto, metas, inversión |
| `prueba_rgpd.py` | Tus datos: descargar (JSON solo con lo tuyo y sin el código del atajo; CSV con «;», coma decimal y sin fórmulas), borrar (escribir BORRAR, sin el texto SQL avisa, borra solo lo tuyo, limpia el dispositivo salvo la apariencia y vuelve a entrar con el aviso), la demo no borra, y la página de privacidad (responsable y contacto o, en pruebas, «quien te invitó», sin huecos; la misma edad mínima que al crear la cuenta) |
| `prueba_sesion.py` | Con sesión: más de 1.000 movimientos, reglas aprendidas, altas, presupuestos y aviso si falla al guardar |
| `prueba_registro.py` | «Crear cuenta» en la app nueva y en la antigua con las tres respuestas de Supabase |
| `prueba_tu_dinero.py` | Cuentas, lo apuntado después del extracto, el desglose, el saldo al importar y sin la tabla de cuentas |
| `prueba_categorias.py` | Bizum en categorías reales, coche compartido descontado de la gasolina y la casilla «recordar» |
| `prueba_paso_espera.py` | Dinero de paso con propósito (un mes real: alquiler, dentista y luz, ordenador): en espera, asignar para qué es, comprar con él, «Me lo quedo» y sin la columna |
| `prueba_paso_traspaso.py` | Dinero de paso en los dos sentidos (preguntando para qué es) y traspasos (con deshacer) |
| `prueba_importar.py` | Retenidos (con y sin la columna), juntar lo apuntado a mano y lo de Apple Pay, volver a subir sin duplicar |
| `prueba_importar_errores.py` | Importar cuando la base de datos no acepta un movimiento: se guardan los demás, termina (saldo), dice cuál, por qué y el detalle, no duplica al repetir; con la sesión caducada se para y lo dice |
| `prueba_atajo.py` | Atajo de Apple Pay: clasificación al abrir, hoja con el código y sin la tabla |
| `prueba_apuntar.py` | Botones de apuntar rápido y textos que se adaptan a Bizum y transferencia |
| `prueba_cuenta_nueva.py` | Cuenta de banco añadida a mano (banco y 4 cifras, su extracto la reconoce), cuenta principal y sin la columna |
| `prueba_devoluciones.py` | Devoluciones: preguntar de qué gasto es, restar de esa categoría (Resumen y presupuesto) con el balance igual, y «No sé» |
| `prueba_dividir.py` | Dividir la mensualidad (alquiler como dinero de paso), compensar el Bizum del alquiler, «Igual que la última vez», no duplicar al importar y sin la columna |
| `prueba_suscripciones.py` | Suscripciones y pagos de cada mes: encontrar Netflix, Spotify (con su subida de precio) y el recibo del gimnasio sin el súper, total al mes y al año, añadirlo a los movimientos fijos, «No es un pago de cada mes» y volver a enseñarlo, sin la tabla de fijos, con un mes de datos y la demo |
| `prueba_inversion.py` | Inversión: total, lo puesto y la ganancia, aviso de actualizar el valor, apuntar el valor y lo añadido (con historial), una nueva, traspaso desde el banco que suma a lo puesto (y deshacerlo), lo puesto al editar en «Tu dinero»; simulador con lo que ya tienes, «Poner X € al mes», interés compuesto, inflación, «Quiero llegar a…» y fondo caro; sin la columna y sin inversiones |
| `prueba_aprender.py` | ¿Estás listo para invertir?: con colchón y dinero que sobra, sin colchón (cuánto falta y crear la meta), gastando más de lo que entra, sin datos, lo invertido no cuenta como colchón, dónde sale y la guía |
| `prueba_metas_invertidas.py` | Metas invertidas: «¿La inviertes?» solo donde tiene sentido, cuánto al mes con cada perfil (menos que sin invertir), lo que encaja con el plazo, guardar, aviso con menos de 5 años y en el colchón, al simulador, «Tus metas» en Inversión, al crear una meta y sin la columna |
| `prueba_efectivo.py` | Efectivo: ingreso en mano o metido en el banco (juntarlo con el extracto), y la cuenta de efectivo de «Tu dinero» que se ajusta sola, pregunta o se deshace (preguntando) |
| `prueba_otros_bancos.py` | Cualquier banco: asistente de columnas con propuesta, recordar el formato (en la base de datos o, sin la tabla, en el dispositivo), Debe/Haber y CSV con comas leídos solos |
| `prueba_fin_de_mes.py` | ¿Llego a fin de mes?: línea en el balance de Inicio que lleva a Resumen, semáforo, misma cifra en los dos sitios, fijos pendientes, mes pasado y pocos datos |
| `prueba_fijos.py` | Movimientos fijos: configurarlos, crear el previsto sin repetir y juntarlo con el real |
| `prueba_cuentas.py` | Varias cuentas: número del extracto, cuenta nueva, traspaso entre cuentas, cuenta al apuntar y filtro |
| `prueba_modo_oscuro.py` | Modo oscuro: «Automático» sigue al sistema, «Claro»/«Oscuro» mandan y se recuerdan (también la barra del navegador), contraste del texto en oscuro y sin colores puestos a mano en la hoja de estilos |
| `prueba_nombres.py` | Nombres limpios en la lista, concepto original al abrir, buscador y forma de pago al importar |
| `prueba_preautorizacion.py` | Preautorizaciones: Apple Pay con lo bloqueado (100 €) y el banco con lo cobrado (42,30 €) quedan en un solo movimiento con su categoría; igual con un retenido; corregir el importe en la hoja (solo Apple Pay y a mano) |
| `prueba_primeros.py` | Primeros pasos: bienvenida con la cuenta vacía, pasos que se marcan solos, botones, ocultar, sin tablas, demo y cuenta completa |
| `prueba_icono.py` | Manifiesto e iconos |
| `prueba_seguridad.py` | Conceptos, nombres y avisos con código dentro no se ejecutan en la app nueva, la antigua ni el informe |
| `sql/ejecutar_sql.sh` | Los textos de `sql/` en una base desechable: se pueden repetir, cada persona solo ve lo suyo y «borrar mis datos» borra todo lo suyo y nada ajeno, y lo puesto en una inversión no puede ser negativo |

## Cómo están hechas

- `comun.py` sirve la app desde los archivos del repositorio en `http://pulso.prueba/`, simula Supabase (clase
  `Supabase`, con tablas en memoria), genera extractos de prueba (formato de Bankinter) y junta las comprobaciones
  (`Resultado.comprobar`). `Supabase.rechazar` imita una regla de la base de datos que no acepta una fila.
- Hacen como si hoy fuera el día 15 del mes en curso (`comun.hoy`, y en el navegador con `pg.clock`): al principio o al
  final del mes, los movimientos de «hace unos días» caerían en otro mes y cambiarían las cuentas.
- Las comprobaciones miran cosas que no cambian con la fecha («el balance no cambia tras un traspaso»), no cifras de la
  demo, que dependen del día en que se ejecutan.
- Al añadir algo a la app, añade sus comprobaciones aquí (en el archivo que toque o en uno nuevo `prueba_*.py`).
