# Monitoreo API · Tickets

Dashboard de monitoreo de la API de tickets de Onnet para el NOC: tiempo de respuesta,
fallas y códigos de error por operación y operador. Sigue la estructura de Kriptonnet y el
Design System Inelcom, con tema claro y oscuro.

HTML, CSS y JavaScript sin build. La única librería es **Chart.js 4.4.6**, incluida en `js/vendor/`.

## Cómo verlo

Abrir `index.html` en el navegador. Funciona sin servidor y sin internet, con datos de demostración.

Para usarlo con el backend conviene servirlo por HTTP (por ejemplo `python3 -m http.server 4173`),
porque `fetch` desde `file://` depende de la configuración CORS del backend.

## Estructura

```
index.html              Esqueleto de la página
css/tokens.css          Paleta y tipografía del DS Inelcom + tokens por tema (claro / oscuro)
css/styles.css          Componentes y layout (BEM)
js/config.js            Configuración: fuente de datos, backend, refresco, logos, colores
js/data/mock.js         Fuente de datos de demostración
js/data/api.js          Fuente de datos del backend (plantilla para desarrollo)
js/charts.js            Gráficos sobre Chart.js
js/app.js               Render de las secciones e interacción
js/vendor/              Chart.js 4.4.6
assets/                 Isotipo, íconos del sidebar y logos de operadores
docs/contrato-datos.md  Formato de datos que espera el dashboard
```

## Conectar el backend

1. En `js/config.js`:
   - `dataSource: 'api'`
   - completar `api.baseUrl`, `api.headers` y, si cambian, `api.endpoints`
   - ajustar `refreshSeconds` al intervalo real de actualización
2. En `js/data/api.js`, ajustar `mapDashboard`, `mapHistory` y `mapDetail` para traducir
   las respuestas del backend al formato de [`docs/contrato-datos.md`](docs/contrato-datos.md).
   Si el backend ya responde con ese formato, no hay que cambiar nada.
3. Si aparece un operador o un código nuevo, agregar su logo en `operatorLogos` o su color en
   `codeColors` (opcional: sin logo se muestra el nombre; sin color toma uno de reserva).

`js/data/mock.js` puede quedarse para demos o eliminarse junto con su `<script>` en `index.html`.

## Cómo se comporta

- **Refresco**: pide datos nuevos cada `refreshSeconds`. Si una petición falla, se mantienen
  los últimos datos; si falla la primera, se muestra un aviso.
- **Indicador LIVE**: muestra la antigüedad de los datos (`meta.generatedAt`). Con más de
  2 ciclos sin datos nuevos cambia a **DEMORADO** (ámbar). En la demo, `index.html?simular=demorado`
  muestra ese estado.
- **Estado API**: cada tarjeta va en verde, salvo que la operación tenga incidencia
  (pill INCIDENCIA) o su promedio supere `meta.referenceAvgSeconds` (ícono de advertencia con tooltip).
- **Detalle de errores**: clic en una celda de las tablas o en el KPI "Crítico técnico" abre el modal
  (muestra los 100 más recientes).
- **Evolución de errores**: filtros de período (día, semana, mes, año) y tipo (ambos, críticos,
  negocio). Clic en la leyenda oculta un código.
- **Tema**: interruptor claro / oscuro; la elección se guarda en el navegador.

## Pendientes

Marcados en el código como `TODO(dev)` (desarrollo) y `TODO(diseño)` (decisión de diseño):

- Selector de rango de fechas y filtro de operadores (hoy solo visuales).
- Paginación del modal de detalle.
- Listado oficial de códigos de error y su clasificación (crítico / negocio).
- Cálculo del promedio de referencia del tiempo de respuesta (30 s en la demo).
- Texto del ítem del sidebar.
- Logos en SVG (hoy PNG en alta resolución).

## Diseño

Figma "Seguimiento API" (`qVaYZZTkbgo3nWR964AgRF`): dashboard oscuro `20:110` y claro `65:34`;
modales de detalle `101:512` / `101:578` (oscuro) y `101:328` / `101:650` (claro).
