# Monitoreo API · Tickets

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
- **Estado de la plataforma**: primera fila, sobre las métricas. Tres cajas con ícono que se ven tranquilas
  cuando todo está bien (punto verde) y se ponen rojas si hay un problema. Todas abren su detalle (flecha ›):
  - **Automatización**: "Operativa" / "Con falla". El detalle muestra el paso a paso de la última
    ejecución y el error específico del paso que falló.
  - **IVR**: "Operativo" / "Caído" (con la contingencia: operar por MicroSIP). El detalle muestra solo datos
    generales: estado, desde cuándo, última verificación y, si está caído, la contingencia. Se ampliará
    cuando se defina cómo se monitorea el IVR.
  - **Enlaces**: los dos enlaces de internet, Movistar y GTD, respaldo uno del otro. Neutra si ambos están
    operativos ("2 de 2 operativos"), **amarilla** si cae uno ("Movistar caído") y **roja** si caen los dos
    ("Movistar y GTD caídos"). El detalle es una tabla con ambos: estado, latencia, desde cuándo y última verificación.

  Los pasos de la automatización son de ejemplo. En la demo (Movistar caído por defecto) se combinan con coma:
  `?simular=automatizacion-ok`, `?simular=ivr-caido`, `?simular=enlaces-ok`, `?simular=enlaces-caidos`.
- **Estado API**: cada tarjeta va en verde, salvo que la operación tenga incidencia
  (pill INCIDENCIA) o su promedio supere `meta.referenceAvgSeconds` (ícono de advertencia con tooltip).
- **Detalle de errores**: clic en una celda de las tablas o en el KPI "Crítico técnico" abre el modal
  (muestra los 100 más recientes).
- **Evolución de errores**: filtros de período (día, semana, mes, año) y tipo (ambos, críticos,
  negocio). Clic en la leyenda oculta un código.
- **Tema**: interruptor claro / oscuro; la elección se guarda en el navegador.
