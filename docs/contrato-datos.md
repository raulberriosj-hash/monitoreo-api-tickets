# Contrato de datos

Formato que espera el dashboard de cada fuente de datos (`js/data/mock.js` y `js/data/api.js`).
Si el backend responde distinto, la traducción se hace en las funciones `map*` de `js/data/api.js`.

Las tres funciones devuelven una Promesa:

| Función | Endpoint (config) | Cuándo se llama |
|---|---|---|
| `getDashboard()` | `endpoints.dashboard` | Al cargar y cada `refreshSeconds` |
| `getErrorHistory(period)` | `endpoints.history?periodo=` | Al cargar, al cambiar el período y en cada refresco |
| `getErrorDetail(query)` | `endpoints.detail?operacion=&codigo=&tipo=` | Al abrir el modal de detalle |

Convenciones: fechas `YYYY-MM-DD`, horas `HH:MM`, `generatedAt` en ISO 8601 con zona horaria.
Los códigos de error son strings (`"500"`, `"14"`). Los conteos de error son **AccessIDs únicos**.

---

## 1. `getDashboard()`

```json
{
  "meta": {
    "date": "2026-11-11",
    "generatedAt": "2026-11-11T15:48:31-03:00",
    "bucketMinutes": 30,
    "bucketStart": "00:00",
    "referenceAvgSeconds": 30
  },
  "kpis": {
    "requests": 32655,
    "uniqueAids": 24327,
    "success": 28188,
    "critical": 59,
    "criticalUniqueAids": 52
  },
  "operators": [
    { "id": "tigo", "name": "Tigo", "requests": 14620, "uniqueAids": 10845,
      "ok": 12660, "business": 1935, "critical": 25, "status": "ok" }
  ],
  "operations": [
    { "id": "consulta", "name": "Consulta ticket", "requests": 18420, "uniqueAids": 15260,
      "critical": 8, "business": 2431, "incident": false, "avg": 12.6,
      "series": [7.1, 6.9, 7.3, "…un valor por bucket"] }
  ],
  "errorCodes": [
    { "code": "500", "type": "critico", "message": "Sin proveedor asociado" },
    { "code": "14",  "type": "negocio", "message": "Error de registro de datos" }
  ],
  "errors": {
    "consulta": {
      "tigo": { "500": 2, "504": 1, "14": 742, "9": 318 }
    }
  },
  "automation": {
    "status": "error",
    "lastRun": "2026-11-27T14:36:59-03:00",
    "steps": [
      { "name": "Recepción de la llamada (U Contact)", "status": "ok", "time": "14:36:59" },
      { "name": "Captura de datos (RPA)", "status": "error", "time": "14:37:33",
        "error": { "code": "RPA-TIMEOUT", "message": "No se encontró el formulario de ingreso del ticket después de 30 s de espera." } },
      { "name": "Envío de correo", "status": "pending" }
    ]
  },
  "ivr": {
    "status": "up",
    "since": "2026-11-28T10:58:00-03:00",
    "lastCheck": "2026-12-01T15:58:42-03:00"
  },
  "links": [
    { "id": "movistar", "name": "Movistar", "status": "down", "latencyMs": null,
      "since": "2026-12-01T15:31:00-03:00", "lastCheck": "2026-12-01T15:53:55-03:00" },
    { "id": "gtd", "name": "GTD", "status": "up", "latencyMs": 27,
      "since": "2026-11-28T15:54:00-03:00", "lastCheck": "2026-12-01T15:53:43-03:00" }
  ]
}
```

### `meta`
| Campo | Tipo | Uso |
|---|---|---|
| `date` | string | Día que muestran los KPIs y las tablas |
| `generatedAt` | string ISO | Hora en que el backend generó los datos. Alimenta el indicador LIVE / DEMORADO |
| `bucketMinutes` | número | Minutos entre puntos de `operations[].series` |
| `bucketStart` | string | Hora del primer punto de `series` |
| `referenceAvgSeconds` | número | Promedio de referencia. Una operación con `avg` mayor se pinta en rojo con advertencia |

### `kpis`
`requests` y `uniqueAids` (totales del día), `success` (requests exitosos), `critical` y
`criticalUniqueAids` (críticos técnicos). El donut de éxito es `success / requests`.

### `operators[]`
| Campo | Tipo | Uso |
|---|---|---|
| `id` | string | Clave estable. Debe calzar con `CONFIG.operatorLogos` para mostrar el logo |
| `name` | string | Nombre visible |
| `requests`, `uniqueAids` | número | Pie de la tarjeta |
| `ok`, `business`, `critical` | número | Exitosas, errores de negocio y críticos técnicos (los % se calculan sobre `requests`) |
| `status` | `"ok"` \| `"crit"` | Pill SIN INCIDENCIA / INCIDENCIA |

### `operations[]`
| Campo | Tipo | Uso |
|---|---|---|
| `id`, `name` | string | Identificador y nombre visible |
| `requests`, `uniqueAids` | número | Stat "Requests" |
| `critical`, `business` | número | Stats "Error Crítico técnico" y "Error de Negocio" |
| `incident` | booleano | `true` si la operación está caída o con incidencia: pill INCIDENCIA y tarjeta roja |
| `avg` | número (s) | Tiempo de respuesta promedio de la ventana |
| `series` | número[] (s) | Tiempo de respuesta por bucket para el sparkline |

### `errorCodes[]`
Catálogo de códigos vistos. `type` es `"critico"` (crítico técnico) o `"negocio"`.
Define las columnas de cada tabla y las series del gráfico de evolución.

### `errors`
AccessIDs únicos por **operación → operador → código**. Las tablas suman los operadores;
el desglose por operador queda disponible para el filtro de operadores.

### `automation`
Estado de la automatización: alimenta la caja "Automatización" y su modal con el paso a paso.

| Campo | Tipo | Uso |
|---|---|---|
| `status` | `"ok"` \| `"error"` | Estado general: "Operativa" o "Con falla" (la caja se pone roja) |
| `lastRun` | string ISO | Inicio de la última ejecución |
| `steps[]` | arreglo | Un elemento por paso, **en el orden en que se ejecutan** |
| `steps[].name` | string | Nombre del paso |
| `steps[].status` | `"ok"` \| `"error"` \| `"pending"` | `"pending"` = no se ejecutó (por ejemplo, porque falló un paso anterior) |
| `steps[].time` | string `HH:MM:SS` | Hora en que terminó el paso; se omite si no se ejecutó |
| `steps[].error` | objeto \| null | Solo en el paso que falló: `code` y `message` con el error específico |

### `ivr`
Alimenta la caja "IVR" y su detalle. Por ahora solo datos generales: todavía no está definido cómo se monitorea.

| Campo | Tipo | Uso |
|---|---|---|
| `status` | `"up"` \| `"down"` | "Operativo" o "Caído" (la caja se pone roja y muestra la contingencia, `CONFIG.ivrFallback`) |
| `since` | string ISO | Desde cuándo está en el estado actual |
| `lastCheck` | string ISO | Última verificación |

### `links`
Los enlaces de internet: hoy **Movistar y GTD**, respaldo uno del otro. El estado de la caja "Enlaces" lo
calcula el dashboard:

| Situación | Caja | Texto |
|---|---|---|
| Todos `"up"` | Neutra (punto verde) | "2 de 2 operativos" |
| Alguno `"down"` | Amarilla | "Movistar caído" · "Hace 23 min · 1 de 2 operativos" |
| Todos `"down"` | Roja | "Movistar y GTD caídos" · "Sin conexión a internet · 0 de 2 operativos" |

El dashboard no asume cuál es el enlace principal: siempre nombra el que está caído.

El detalle es una tabla con ambos enlaces: estado, latencia, desde cuándo y última verificación.
El código funciona con cualquier cantidad de enlaces, pero los textos están pensados para dos.

| Campo | Tipo | Uso |
|---|---|---|
| `id`, `name` | string | Identificador y nombre visible |
| `status` | `"up"` \| `"down"` | Estado del enlace |
| `latencyMs` | número \| null | Latencia de la última verificación (null si está caído) |
| `since` | string ISO | Desde cuándo está en el estado actual |
| `lastCheck` | string ISO | Última verificación |

---

## 2. `getErrorHistory(period)`

`period`: `"day"` (hoy, por bucket), `"week"` (últimos 7 días), `"month"` (últimos 30 días),
`"year"` (últimos 12 meses).

```json
{
  "labels": ["2026-11-05", "2026-11-06", "…"],
  "series": {
    "500": [19, 82, "…"],
    "14":  [3602, 3405, "…"]
  }
}
```

| Período | Formato de `labels` |
|---|---|
| `day` | `"HH:MM"` |
| `week`, `month` | `"YYYY-MM-DD"` |
| `year` | `"YYYY-MM"` |

Cada arreglo de `series` tiene un valor por label. Un código sin datos puede omitirse.

---

## 3. `getErrorDetail(query)`

`query` puede traer `operation` + `code` (clic en una celda) o solo `type: "critico"`
(clic en el KPI "Crítico técnico", todas las operaciones).

```json
[
  { "code": "500", "message": "Sin proveedor asociado", "date": "2026-11-11", "time": "15:39" }
]
```

El dashboard ordena del más reciente al más antiguo y muestra los primeros 100.
Pendiente: paginación, y evaluar sumar `accessId` y `operator` a cada fila.
