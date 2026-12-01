/* =========================================================
   FUENTE DE DATOS · API (plantilla para desarrollo)

   Para usarla:
     1. En js/config.js poner dataSource: 'api' y completar
        api.baseUrl, api.headers y api.endpoints.
     2. Ajustar las funciones map* de abajo: son el único lugar
        donde se traduce la respuesta del backend al formato que
        espera el dashboard (docs/contrato-datos.md).
        Si el backend ya responde con ese formato, quedan tal cual.

   Todas las funciones públicas devuelven Promesas.
   ========================================================= */
(function () {

  /* ---------- HTTP ---------- */
  function request(endpoint, params) {
    const cfg = window.CONFIG.api;
    const url = new URL(cfg.baseUrl.replace(/\/$/, '') + endpoint, location.href);
    Object.keys(params || {}).forEach(function (k) {
      if (params[k] != null && params[k] !== '') url.searchParams.set(k, params[k]);
    });

    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, cfg.timeoutMs);

    return fetch(url, { headers: Object.assign({ Accept: 'application/json' }, cfg.headers), signal: ctrl.signal })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status + ' en ' + url.pathname);
        return res.json();
      })
      .finally(function () { clearTimeout(timer); });
  }

  /* ---------- Mapeo backend → dashboard ----------
     TODO(dev): reemplazar `raw.xxx` por los nombres reales de los campos. */

  function mapDashboard(raw) {
    return {
      meta: {
        date:                raw.meta.date,                 // 'YYYY-MM-DD'
        generatedAt:         raw.meta.generatedAt,          // ISO 8601 con zona horaria
        bucketMinutes:       raw.meta.bucketMinutes,        // minutos por punto de las series de hoy
        bucketStart:         raw.meta.bucketStart,          // 'HH:MM' del primer punto
        referenceAvgSeconds: raw.meta.referenceAvgSeconds   // promedio de referencia del tiempo de respuesta
      },
      kpis: {
        requests:           raw.kpis.requests,
        uniqueAids:         raw.kpis.uniqueAids,
        success:            raw.kpis.success,
        critical:           raw.kpis.critical,
        criticalUniqueAids: raw.kpis.criticalUniqueAids
      },
      operators: raw.operators.map(function (o) {
        return {
          id:         o.id,                                 // debe calzar con CONFIG.operatorLogos
          name:       o.name,
          requests:   o.requests,
          uniqueAids: o.uniqueAids,
          ok:         o.ok,
          business:   o.business,
          critical:   o.critical,
          status:     o.status                              // 'ok' | 'crit'
        };
      }),
      operations: raw.operations.map(function (op) {
        return {
          id:         op.id,
          name:       op.name,
          requests:   op.requests,
          uniqueAids: op.uniqueAids,
          critical:   op.critical,
          business:   op.business,
          incident:   op.incident,                          // true si la operación está caída / con incidencia
          avg:        op.avg,                               // segundos
          series:     op.series                             // segundos por bucket, desde bucketStart
        };
      }),
      errorCodes: raw.errorCodes.map(function (c) {
        return { code: String(c.code), type: c.type, message: c.message };   // type: 'critico' | 'negocio'
      }),
      errors: raw.errors,                                   // { operación: { operador: { código: AccessIDs } } }
      automation: {
        status:  raw.automation.status,                     // 'ok' | 'error'
        lastRun: raw.automation.lastRun,                    // ISO 8601 de la última ejecución
        steps: raw.automation.steps.map(function (s) {     // en el orden en que se ejecutan
          return {
            name:   s.name,
            status: s.status,                               // 'ok' | 'error' | 'pending' (no se ejecutó)
            time:   s.time,                                 // 'HH:MM:SS' (vacío si no se ejecutó)
            error:  s.error ? { code: String(s.error.code), message: s.error.message } : null
          };
        })
      },
      ivr: {
        status:    raw.ivr.status,                          // 'up' | 'down'
        since:     raw.ivr.since,                           // ISO: desde cuándo está en ese estado
        lastCheck: raw.ivr.lastCheck                        // ISO de la última verificación
      },
      links: raw.links.map(function (l) {                  // cualquier cantidad de enlaces
        return {
          id:        l.id,
          name:      l.name,
          status:    l.status,                              // 'up' | 'down'
          latencyMs: l.latencyMs,                           // null si está caído
          since:     l.since,                               // ISO: desde cuándo está en ese estado
          lastCheck: l.lastCheck                            // ISO de la última verificación
        };
      })
    };
  }

  function mapHistory(raw) {
    return {
      labels: raw.labels,     // 'HH:MM' (day) · 'YYYY-MM-DD' (week, month) · 'YYYY-MM' (year)
      series: raw.series      // { código: [valor por label] }
    };
  }

  function mapDetail(raw) {
    return raw.map(function (r) {
      return {
        code:    String(r.code),
        message: r.message,
        date:    r.date,          // 'YYYY-MM-DD'
        time:    r.time           // 'HH:MM'
      };
    });
  }

  /* ---------- Validación mínima (avisa en consola si falta algo) ---------- */
  function check(data) {
    const missing = ['meta', 'kpis', 'operators', 'operations', 'errorCodes', 'errors', 'automation', 'ivr', 'links']
      .filter(function (k) { return data[k] == null; });
    if (missing.length) console.warn('[api] Faltan campos en el dashboard:', missing.join(', '));
    if (isNaN(Date.parse(data.meta && data.meta.generatedAt))) console.warn('[api] meta.generatedAt no es una fecha ISO válida');
    return data;
  }

  /* ---------- Interfaz pública ---------- */
  window.DataSources = window.DataSources || {};
  window.DataSources.api = {

    getDashboard: function () {
      return request(window.CONFIG.api.endpoints.dashboard).then(mapDashboard).then(check);
    },

    // period: 'day' | 'week' | 'month' | 'year'
    getErrorHistory: function (period) {
      return request(window.CONFIG.api.endpoints.history, { periodo: period }).then(mapHistory);
    },

    // query: { operation?, code?, type? } — sin operation = todas las operaciones
    // TODO(dev): paginación (hoy el modal muestra los 100 más recientes)
    getErrorDetail: function (query) {
      return request(window.CONFIG.api.endpoints.detail, {
        operacion: query.operation, codigo: query.code, tipo: query.type
      }).then(mapDetail);
    }
  };
})();
