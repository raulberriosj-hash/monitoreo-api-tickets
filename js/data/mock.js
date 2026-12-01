/* =========================================================
   FUENTE DE DATOS · MOCK (demostración)
   Simula un día hábil hasta las 15:30 con un incidente en
   "Actualiza ticket" entre 13:00 y 14:30. Todos los totales
   cuadran entre sí (operadores, operaciones, KPIs, tablas,
   evolución y detalle).

   Implementa la misma interfaz que js/data/api.js;
   el formato de cada respuesta está en docs/contrato-datos.md.

   Opciones de demo en la URL (se combinan con coma):
     ?simular=demorado          datos "viejos" → indicador DEMORADO
     ?simular=automatizacion-ok automatización sin fallas
     ?simular=ivr-caido         IVR caído
     ?simular=enlaces-ok        Movistar y GTD operativos
     ?simular=enlaces-caidos    Movistar y GTD caídos (sin conexión)
   ========================================================= */
(function () {

  const BUCKET_MINUTES = 30;
  const BUCKETS = 32;                       // 00:00 → 15:30
  const DATE = '2026-11-11';
  const INCIDENT = { from: 26, to: 29 };    // 13:00 → 14:30

  /* ---------- Generadores deterministas ---------- */
  function seeded(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
  const pad = function (n) { return String(n).padStart(2, '0'); };
  const isoDate = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const bucketLabel = function (k) { const m = k * BUCKET_MINUTES; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };

  // Carga relativa de un día hábil: 0 madrugada → 1 peak
  function load(bucket) {
    const h = bucket * BUCKET_MINUTES / 60;
    if (h < 5)  return 0.16 + 0.03 * h;
    if (h < 8)  return 0.31 + 0.22 * (h - 5);
    if (h < 10) return 0.97;
    if (h < 13) return 1;
    return Math.max(0.74, 1 - 0.09 * (h - 13));
  }

  // Tiempo de respuesta por bucket, normalizado para que su promedio sea `target`
  function responseSeries(target, seed, incident) {
    const r = seeded(seed);
    const raw = [];
    for (let k = 0; k < BUCKETS; k++) {
      let v = (0.55 + 0.45 * load(k)) * (0.9 + 0.2 * r());
      if (incident && k >= incident.from && k <= incident.to) v *= incident.factor;
      raw.push(v);
    }
    const mean = sum(raw) / raw.length;
    return raw.map(function (v) { return +(v * target / mean).toFixed(2); });
  }

  // Reparte `total` según `weights` y cuadra la suma exacta
  function distribute(total, weights) {
    const w = sum(weights);
    const raw = weights.map(function (x) { return total * x / w; });
    const out = raw.map(Math.floor);
    raw.map(function (v, i) { return { i: i, f: v - Math.floor(v) }; })
      .sort(function (a, b) { return b.f - a.f; })
      .slice(0, total - sum(out))
      .forEach(function (x) { out[x.i] += 1; });
    return out;
  }

  /* ---------- Datos base ---------- */
  const operators = [
    { id: 'tigo',     name: 'Tigo',     requests: 14620, uniqueAids: 10845, ok: 12660, business: 1935, critical: 25, status: 'ok' },
    { id: 'clarovtr', name: 'ClaroVTR', requests: 9880,  uniqueAids: 7410,  ok: 8570,  business: 1294, critical: 16, status: 'ok' },
    { id: 'entel',    name: 'Entel',    requests: 5745,  uniqueAids: 4280,  ok: 4932,  business: 803,  critical: 10, status: 'ok' },
    { id: 'directv',  name: 'DirecTV',  requests: 2410,  uniqueAids: 1792,  ok: 2026,  business: 376,  critical: 8,  status: 'crit' }
  ];

  const operations = [
    { id: 'consulta',  name: 'Consulta ticket',  requests: 18420, uniqueAids: 15260, critical: 8,  business: 2431,
      incident: false, series: responseSeries(12.6, 13) },
    { id: 'actualiza', name: 'Actualiza ticket', requests: 14235, uniqueAids: 11880, critical: 51, business: 1977,
      incident: true,  series: responseSeries(34.2, 110, { from: INCIDENT.from, to: INCIDENT.to, factor: 1.9 }) }
  ];
  operations.forEach(function (op) { op.avg = +(sum(op.series) / op.series.length).toFixed(1); });

  const errorCodes = [
    { code: '500', type: 'critico', message: 'Sin proveedor asociado' },
    { code: '504', type: 'critico', message: 'Tiempo de espera agotado con el proveedor' },
    { code: '503', type: 'critico', message: 'Servicio del proveedor no disponible' },
    { code: '14',  type: 'negocio', message: 'Error de registro de datos' },
    { code: '9',   type: 'negocio', message: 'Ticket no encontrado' }
  ];

  // AccessIDs únicos por operación → operador → código
  const errors = {
    consulta: {
      tigo:     { '500': 2, '504': 1,            '14': 742, '9': 318 },
      clarovtr: { '500': 1,            '503': 1, '14': 505, '9': 214 },
      entel:    { '500': 2,                      '14': 318, '9': 131 },
      directv:  {            '504': 1,           '14': 142, '9': 61  }
    },
    actualiza: {
      tigo:     { '500': 14, '504': 6, '503': 2, '14': 611, '9': 264 },
      clarovtr: { '500': 9,  '504': 4, '503': 1, '14': 402, '9': 173 },
      entel:    { '500': 6,  '504': 2,           '14': 250, '9': 104 },
      directv:  { '500': 4,  '504': 2, '503': 1, '14': 121, '9': 52  }
    }
  };

  // Críticos de hoy por bucket (26 = 13:00)
  const criticalTimeline = [
    { bucket: 7,  code: '500', count: 1 },  { bucket: 13, code: '504', count: 1 },
    { bucket: 14, code: '500', count: 1 },  { bucket: 16, code: '503', count: 1 },
    { bucket: 17, code: '500', count: 2 },  { bucket: 19, code: '504', count: 1 },
    { bucket: 20, code: '500', count: 2 },  { bucket: 22, code: '500', count: 1 },
    { bucket: 23, code: '504', count: 1 },  { bucket: 24, code: '500', count: 2 },
    { bucket: 26, code: '500', count: 9 },  { bucket: 26, code: '504', count: 4 },
    { bucket: 26, code: '503', count: 2 },  { bucket: 27, code: '500', count: 11 },
    { bucket: 27, code: '504', count: 5 },  { bucket: 28, code: '500', count: 6 },
    { bucket: 28, code: '504', count: 3 },  { bucket: 28, code: '503', count: 1 },
    { bucket: 29, code: '500', count: 2 },  { bucket: 30, code: '504', count: 1 },
    { bucket: 30, code: '503', count: 1 },  { bucket: 31, code: '500', count: 1 }
  ];

  function opCodeTotal(opId, code) {
    const byOperator = errors[opId] || {};
    return sum(Object.keys(byOperator).map(function (o) { return byOperator[o][code] || 0; }));
  }
  function codeTotal(code) {
    return sum(Object.keys(errors).map(function (op) { return opCodeTotal(op, code); }));
  }

  /* ---------- Evolución ---------- */
  // Hoy: críticos desde criticalTimeline; negocio repartido según la carga del día
  const daySeries = {};
  errorCodes.forEach(function (c, ci) {
    if (c.type === 'critico') {
      const arr = new Array(BUCKETS).fill(0);
      criticalTimeline.forEach(function (e) { if (e.code === c.code) arr[e.bucket] += e.count; });
      daySeries[c.code] = arr;
    } else {
      const r = seeded(700 + ci);
      const weights = [];
      for (let k = 0; k < BUCKETS; k++) {
        const bump = k >= INCIDENT.from && k <= INCIDENT.to ? 1.25 : 1;
        weights.push(load(k) * (0.85 + 0.3 * r()) * bump);
      }
      daySeries[c.code] = distribute(codeTotal(c.code), weights);
    }
  });

  // Últimos 30 días; el último es hoy
  const DAY_FRACTION = 0.68;                 // parte del día que transcurre antes de las 15:30
  const today = new Date(DATE + 'T12:00:00');
  const pastIncidents = { '2026-11-06': 5, '2026-10-21': 4 };
  const rd = seeded(2026);
  const daily = [];
  for (let back = 29; back >= 0; back--) {
    const d = new Date(today);
    d.setDate(today.getDate() - back);
    const iso = isoDate(d);
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    const counts = {};
    errorCodes.forEach(function (c) {
      const todayTotal = sum(daySeries[c.code]);
      if (back === 0) { counts[c.code] = todayTotal; return; }
      let base;
      if (c.type === 'critico') {
        const normal = sum(daySeries[c.code].filter(function (v, k) { return k < INCIDENT.from || k > INCIDENT.to; }));
        base = normal / DAY_FRACTION * (pastIncidents[iso] || 1);
      } else {
        base = todayTotal / DAY_FRACTION;
      }
      counts[c.code] = Math.round(base * (weekend ? 0.42 : 1) * (0.82 + 0.36 * rd()));
    });
    daily.push({ date: iso, counts: counts });
  }

  // Últimos 12 meses; el mes en curso es la suma real de sus días
  const avgWeekday = {};
  errorCodes.forEach(function (c) {
    const vals = daily.slice(0, -1).filter(function (x) {
      const g = new Date(x.date + 'T12:00:00').getDay(); return g !== 0 && g !== 6;
    }).map(function (x) { return x.counts[c.code]; });
    avgWeekday[c.code] = sum(vals) / vals.length;
  });
  const rm = seeded(99);
  const months = [];
  for (let back = 11; back >= 0; back--) {
    const m = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const key = m.getFullYear() + '-' + pad(m.getMonth() + 1);
    const counts = {};
    errorCodes.forEach(function (c) {
      if (back === 0) {
        counts[c.code] = sum(daily.filter(function (x) { return x.date.slice(0, 7) === key; })
          .map(function (x) { return x.counts[c.code]; }));
        return;
      }
      const adoption = 0.5 + 0.5 * (11 - back) / 11;
      const incidentMonth = (key === '2026-03' || key === '2026-08') && c.type === 'critico' ? 2.4 : 1;
      counts[c.code] = Math.round(avgWeekday[c.code] * (21.7 + 8.6 * 0.42) * adoption * incidentMonth * (0.88 + 0.24 * rm()));
    });
    months.push({ date: key, counts: counts });
  }

  function toHistory(rows) {
    const series = {};
    errorCodes.forEach(function (c) { series[c.code] = rows.map(function (r) { return r.counts[c.code]; }); });
    return { labels: rows.map(function (r) { return r.date; }), series: series };
  }
  const history = {
    day:   { labels: daySeries['500'].map(function (v, k) { return bucketLabel(k); }), series: daySeries },
    week:  toHistory(daily.slice(-7)),
    month: toHistory(daily),
    year:  toHistory(months)
  };

  /* ---------- Detalle ---------- */
  // Críticos: cada evento cae en un bucket real de criticalTimeline (Consulta fuera
  // del incidente, Actualiza el resto). Negocio: repartido según la carga del día.
  function critBuckets(opId, code) {
    const slots = [];
    criticalTimeline.forEach(function (e) { if (e.code === code) for (let i = 0; i < e.count; i++) slots.push(e.bucket); });
    const outside = slots.filter(function (b) { return b < INCIDENT.from || b > INCIDENT.to; });
    const n = opCodeTotal('consulta', code);
    const picked = [];
    for (let i = 0; i < n; i++) picked.push(outside[Math.floor(i * outside.length / n)]);
    if (opId === 'consulta') return picked;
    const rest = slots.slice();
    picked.forEach(function (b) { rest.splice(rest.indexOf(b), 1); });
    return rest;
  }
  function loadBuckets(n, r) {
    const w = [];
    for (let k = 0; k < BUCKETS; k++) w.push(load(k));
    const total = sum(w);
    const out = [];
    for (let i = 0; i < n; i++) {
      let x = r() * total, k = 0;
      while (x > w[k] && k < BUCKETS - 1) { x -= w[k]; k++; }
      out.push(k);
    }
    return out;
  }
  function detailFor(opId, code) {
    const info = errorCodes.find(function (c) { return c.code === code; });
    if (!info) return [];
    const r = seeded(code.length * 1000 + Number(code) + (opId === 'consulta' ? 1 : 2));
    const buckets = info.type === 'critico' ? critBuckets(opId, code) : loadBuckets(opCodeTotal(opId, code), r);
    return buckets.map(function (k) {
      const span = k === BUCKETS - 1 ? 18 : BUCKET_MINUTES;     // los datos llegan hasta las 15:48
      const minute = k * BUCKET_MINUTES + Math.floor(r() * span);
      return { code: code, message: info.message, date: DATE, time: pad(Math.floor(minute / 60)) + ':' + pad(minute % 60) };
    });
  }

  /* ---------- Automatización ----------
     TODO(diseño): pasos de ejemplo hasta tener el flujo completo. */
  const simulate = function (name) { return new RegExp('[?&,=]' + name + '(?![\\w-])').test(location.search); };
  const AUTOMATION_STEPS = [
    'Recepción de la llamada (U Contact)',
    'Captura de datos (RPA)',
    'Envío de correo',
    'Gateway Inelcom',
    'API consulta Onnet',
    'API disponibilidad Onnet'
  ];
  const FAILED_STEP = 1;                                   // índice del paso que falla en la demo

  function automation() {
    const ok = simulate('automatizacion-ok');
    const start = new Date(Date.now() - 50 * 1000);        // última ejecución: hace ~50 s
    const time = function (offset) {
      const d = new Date(start.getTime() + offset * 1000);
      return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    };
    return {
      status: ok ? 'ok' : 'error',
      lastRun: start.toISOString(),
      steps: AUTOMATION_STEPS.map(function (name, i) {
        if (ok || i < FAILED_STEP) return { name: name, status: 'ok', time: time(i * 4) };
        if (i === FAILED_STEP) {
          return {
            name: name, status: 'error', time: time(i * 4 + 30),
            error: { code: 'RPA-TIMEOUT', message: 'No se encontró el formulario de ingreso del ticket después de 30 s de espera.' }
          };
        }
        return { name: name, status: 'pending' };
      })
    };
  }

  /* ---------- IVR ---------- */
  const MIN = 60 * 1000;
  function ivr() {
    const now = Date.now();
    const down = simulate('ivr-caido');
    return {
      status: down ? 'down' : 'up',
      since: new Date(down ? now - 96 * MIN : now - (3 * 24 * 60 + 5 * 60) * MIN).toISOString(),
      lastCheck: new Date(now - 12000).toISOString()
    };
  }

  /* ---------- Enlaces de internet ----------
     Dos enlaces que son respaldo uno del otro. En la demo, Movistar está
     caído y la conexión la sostiene GTD. */
  const LINKS = [{ id: 'movistar', name: 'Movistar' }, { id: 'gtd', name: 'GTD' }];
  function links() {
    const now = Date.now();
    const bothUp = simulate('enlaces-ok');
    const bothDown = simulate('enlaces-caidos');
    const r = seeded(Math.floor(now / 30000) + 7);
    return LINKS.map(function (l, i) {
      const down = bothDown || (!bothUp && l.id === 'movistar');
      return {
        id: l.id,
        name: l.name,
        status: down ? 'down' : 'up',
        latencyMs: down ? null : Math.round(8 + 30 * r()),
        since: new Date(down ? now - (23 + i * 4) * MIN : now - (2 + i) * 24 * 60 * MIN).toISOString(),
        lastCheck: new Date(now - Math.round(5000 + 20000 * r())).toISOString()
      };
    });
  }

  /* ---------- Interfaz pública ---------- */
  const stale = simulate('demorado');
  const staleSince = new Date(Date.now() - (window.CONFIG.refreshSeconds * 2 + 35) * 1000).toISOString();
  const clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  window.DataSources = window.DataSources || {};
  window.DataSources.mock = {

    getDashboard: function () {
      return Promise.resolve(clone({
        meta: {
          date: DATE,
          generatedAt: stale ? staleSince : new Date().toISOString(),
          bucketMinutes: BUCKET_MINUTES,
          bucketStart: '00:00',
          referenceAvgSeconds: 30
        },
        kpis: { requests: 32655, uniqueAids: 24327, success: 28188, critical: 59, criticalUniqueAids: 52 },
        operators: operators,
        operations: operations,
        errorCodes: errorCodes,
        errors: errors,
        automation: automation(),
        ivr: ivr(),
        links: links()
      }));
    },

    getErrorHistory: function (period) {
      return Promise.resolve(clone(history[period]));
    },

    getErrorDetail: function (query) {
      const ops = query.operation ? [query.operation] : Object.keys(errors);
      const codes = errorCodes.filter(function (c) {
        return (!query.code || c.code === query.code) && (!query.type || c.type === query.type);
      });
      let rows = [];
      ops.forEach(function (op) { codes.forEach(function (c) { rows = rows.concat(detailFor(op, c.code)); }); });
      return Promise.resolve(rows);
    }
  };
})();
