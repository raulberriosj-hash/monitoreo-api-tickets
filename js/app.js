/* =========================================================
   APP — render de cada sección e interacción
   Pide los datos a la fuente elegida en CONFIG.dataSource
   (js/data/mock.js o js/data/api.js), los pinta y los vuelve
   a pedir cada CONFIG.refreshSeconds.
   ========================================================= */
(function () {
  const CFG = window.CONFIG;
  const DS = window.DataSources[CFG.dataSource];
  const C = window.Charts;

  const state = {
    data: null,                 // última respuesta de getDashboard()
    activeOperators: null,      // ids de operadores activos en los chips
    period: 'day',              // período del gráfico de evolución
    errorType: 'all',           // 'all' | 'critico' | 'negocio'
    errorsChart: null,
    firstRender: true
  };

  /* ---------- Utilidades ---------- */
  const $ = function (sel) { return document.querySelector(sel); };
  const fmt = function (v) { return Math.round(v || 0).toLocaleString('es-CL'); };
  const pct = function (a, b, d) { return b ? (a / b * 100).toFixed(d || 0) + '%' : '0%'; };
  const esc = function (t) {
    return String(t == null ? '' : t).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  };
  const pad = function (n) { return String(n).padStart(2, '0'); };

  const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const dmy = function (iso) { const p = iso.split('-'); return p[2] + '-' + p[1] + '-' + p[0]; };

  // Fechas ISO del backend → hora local
  function clock(iso, seconds) {
    const d = new Date(iso);
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + (seconds ? ':' + pad(d.getSeconds()) : '');
  }
  function dateTime(iso) {
    const d = new Date(iso);
    return pad(d.getDate()) + '-' + pad(d.getMonth() + 1) + '-' + d.getFullYear() + ' ' + clock(iso);
  }
  // Hora si es de hoy; fecha y hora si es de otro día
  function stamp(iso) {
    return new Date(iso).toDateString() === new Date().toDateString() ? clock(iso) : dateTime(iso);
  }
  function since(iso) {
    const s = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
    if (s < 60) return s + ' s';
    const m = Math.floor(s / 60);
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60);
    if (h < 24) return h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
    const days = Math.floor(h / 24);
    return days + (days === 1 ? ' día' : ' días') + (h % 24 ? ' ' + (h % 24) + ' h' : '');
  }

  function bucketTime(meta, i) {
    const start = meta.bucketStart.split(':').map(Number);
    const mins = start[0] * 60 + start[1] + i * meta.bucketMinutes;
    return pad(Math.floor(mins / 60) % 24) + ':' + pad(mins % 60);
  }

  // Color de un código: el de CONFIG.codeColors o uno de reserva
  function codeColor(code, index) {
    return CFG.codeColors[code] || CFG.codeFallbackColors[index % CFG.codeFallbackColors.length];
  }

  /* ---------- Barra superior ---------- */
  function renderTopbar(d) {
    // TODO(dev): conectar el selector de rango (hoy fijo en el día en curso)
    $('[data-bind="range"]').textContent = 'Hoy (desde ' + d.meta.bucketStart + ')';

    if (!state.activeOperators) state.activeOperators = d.operators.map(function (o) { return o.id; });
    // TODO(dev): los chips solo alternan visualmente; conectarlos al filtro de datos
    $('#operator-chips').innerHTML = d.operators.map(function (o) {
      const on = state.activeOperators.indexOf(o.id) > -1;
      return '<button class="chip" type="button" data-operator="' + esc(o.id) + '" aria-pressed="' + on + '">' + esc(o.name) + '</button>';
    }).join('');
  }

  /* ---------- Indicador LIVE / DEMORADO ----------
     La edad de los datos sale de meta.generatedAt. Con más de 2 ciclos
     de refresco sin datos nuevos pasa a DEMORADO. */
  let wasStale = null;
  function tickLive() {
    if (!state.data) return;
    const generated = Date.parse(state.data.meta.generatedAt);
    const s = Math.max(0, Math.floor((Date.now() - generated) / 1000));
    const staleAfter = CFG.refreshSeconds * 2;
    const stale = s > staleAfter;
    const ago = s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) + ' s' : '');

    $('#live-ago').textContent = (stale ? 'Sin datos nuevos hace ' : 'Actualizado hace ') + ago;
    if (stale === wasStale) return;
    wasStale = stale;
    const live = $('#live');
    live.classList.toggle('live--stale', stale);
    $('#live-label').textContent = stale ? 'DEMORADO' : 'LIVE';
    live.title = stale
      ? 'Los datos no se actualizan hace más de ' + staleAfter + ' s. Revisa la conexión con la API.'
      : 'Datos generados a las ' + new Date(generated).toLocaleTimeString('es-CL') + ' · se actualizan cada ' + CFG.refreshSeconds + ' s';
  }

  /* ---------- KPIs ---------- */
  function renderKpis(d, animate) {
    const k = d.kpis;
    const okLabel = pct(k.success, k.requests);
    $('#kpis').innerHTML =
      '<div class="card kpi"><span class="card__label">Requests</span>' +
        '<span class="kpi__value">' + fmt(k.requests) + '</span>' +
        '<span class="kpi__sub">' + fmt(k.uniqueAids) + ' AccessIDs únicos</span></div>' +

      '<div class="card kpi"><span class="card__label">Éxito</span>' +
        '<div class="kpi__donut">' +
          '<div class="donut"><canvas id="kpi-donut" width="60" height="60" role="img" aria-label="' + okLabel + ' de éxito"></canvas>' +
          '<span class="donut__label" aria-hidden="true">' + okLabel + '</span></div>' +
          '<div class="kpi__donut-txt"><strong>' + fmt(k.success) + '</strong><span>de ' + fmt(k.requests) + '</span></div>' +
        '</div></div>' +

      '<button class="card kpi kpi--action" type="button" id="kpi-critical">' +
        cardHead('', 'Crítico técnico') +
        '<span class="kpi__value is-crit">' + fmt(k.critical) + '</span>' +
        '<span class="kpi__sub">' + fmt(k.criticalUniqueAids) + ' AccessIDs únicos</span></button>';

    C.donut($('#kpi-donut'), k.success, k.requests, animate);
  }

  /* ---------- Estado de la plataforma ----------
     Tres cajas: automatización, IVR y enlaces. Cada una se pone roja si
     hay un problema y al hacer clic abre su detalle. */
  function renderStatus(d) {
    const html = automationCard(d.automation) + ivrCard(d.ivr) + linksCard(d.links);
    $('#status').hidden = !html;
    $('#status').innerHTML = html;
  }

  // Íconos de las cajas de estado (trazo 24 px, currentColor).
  // TODO(diseño): reemplazar por los del DS si existen equivalentes.
  const STATUS_ICONS = {
    automation: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
    ivr: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    links: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8"/>'
  };

  // Cabecera de una tarjeta clickeable: ícono (opcional), etiqueta y flecha
  function cardHead(icon, label) {
    return '<span class="kpi__head">' +
      (icon ? '<svg class="kpi__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + STATUS_ICONS[icon] + '</svg>' : '') +
      '<span class="card__label">' + label + '</span>' +
      '<svg class="kpi__go" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>' +
    '</span>';
  }

  // tone: 'ok' → valor tranquilo (texto normal + punto verde);
  //       'warn' → caja amarilla y valor grande; 'crit' → caja roja y valor grande.
  function statusCard(id, icon, label, tone, value, extra, sub) {
    const cls = tone === 'crit' ? ' kpi--fail' : tone === 'warn' ? ' kpi--warn' : '';
    return '<button class="card kpi kpi--action' + cls + '" type="button" id="' + id + '">' +
      cardHead(icon, label) +
      (tone === 'ok'
        ? '<span class="kpi__state"><span class="kpi__dot" aria-hidden="true"></span>' + value + '</span>'
        : '<span class="kpi__value">' + value + '</span>') +
      extra +
      '<span class="kpi__sub">' + sub + '</span></button>';
  }

  /* Automatización: paso a paso de la última ejecución con el error específico */
  function automationCard(a) {
    if (!a) return '';
    const failed = a.steps.filter(function (s) { return s.status === 'error'; })[0];
    const okCount = a.steps.filter(function (s) { return s.status === 'ok'; }).length;
    const error = a.status !== 'ok';
    return statusCard('kpi-automation', 'automation', 'Automatización', error ? 'crit' : 'ok', error ? 'Con falla' : 'Operativa', '',
      failed ? 'Falla en: ' + esc(failed.name) : okCount + ' de ' + a.steps.length + ' pasos OK');
  }

  const STEP_STATUS = {
    ok:      { label: 'OK',           icon: '<path d="M20 6 9 17l-5-5"/>' },
    error:   { label: 'Error',        icon: '<path d="M18 6 6 18M6 6l12 12"/>' },
    pending: { label: 'No ejecutado', icon: '<path d="M5 12h14"/>' }
  };

  function openAutomationModal() {
    const a = state.data && state.data.automation;
    if (!a) return;
    const failedIndex = a.steps.findIndex(function (s) { return s.status === 'error'; });
    const when = dateTime(a.lastRun);

    const rows = a.steps.map(function (s, i) {
      const st = STEP_STATUS[s.status] || STEP_STATUS.pending;
      let html = '<tr class="dtable__row--' + esc(s.status) + '">' +
        '<td class="dtable__num">' + (i + 1) + '</td>' +
        '<td>' + esc(s.name) + '</td>' +
        '<td><span class="step-status step-status--' + esc(s.status) + '">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + st.icon + '</svg>' +
          st.label + '</span></td>' +
        '<td>' + (s.time ? esc(s.time) : '—') + '</td></tr>';
      if (s.error) {
        html += '<tr class="dtable__row--detail"><td></td><td colspan="3">' +
          '<div class="step-error"><strong>' + esc(s.error.code) + '</strong> · ' + esc(s.error.message) + '</div></td></tr>';
      }
      return html;
    }).join('');

    openModal(
      'Detalle de la automatización',
      'Última ejecución: ' + when + ' · ' + (failedIndex > -1
        ? 'falla en el paso ' + (failedIndex + 1) + ' de ' + a.steps.length
        : 'todos los pasos OK'),
      '<table class="dtable">' +
        '<thead><tr><th scope="col">#</th><th scope="col">Paso</th><th scope="col">Estado</th><th scope="col">Hora</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>'
    );
  }

  function stateTag(ok, okText, downText) {
    const st = STEP_STATUS[ok ? 'ok' : 'error'];
    return '<span class="step-status step-status--' + (ok ? 'ok' : 'error') + '">' +
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + st.icon + '</svg>' +
      (ok ? okText : downText) + '</span>';
  }

  /* IVR: solo datos generales (estado, desde cuándo, última verificación).
     TODO(diseño): ampliar el detalle cuando se defina cómo se monitorea el IVR. */
  function ivrCard(ivr) {
    if (!ivr) return '';
    const down = ivr.status !== 'up';
    return statusCard('kpi-ivr', 'ivr', 'IVR', down ? 'crit' : 'ok', down ? 'Caído' : 'Operativo', '',
      down ? 'Caído hace ' + since(ivr.since) + ' · ' + esc(CFG.ivrFallback)
           : 'Última verificación ' + clock(ivr.lastCheck, true));
  }

  function openIvrModal() {
    const ivr = state.data && state.data.ivr;
    if (!ivr) return;
    const down = ivr.status !== 'up';
    openModal('Detalle del IVR', '',
      '<dl class="dlist">' +
        '<div class="dlist__item"><dt>Estado</dt><dd>' + stateTag(!down, 'Operativo', 'Caído') + '</dd></div>' +
        '<div class="dlist__item"><dt>' + (down ? 'Caído desde' : 'Operativo desde') + '</dt><dd>' + dateTime(ivr.since) + '</dd></div>' +
        '<div class="dlist__item"><dt>Última verificación</dt><dd>' + clock(ivr.lastCheck, true) + '</dd></div>' +
        (down ? '<div class="dlist__item"><dt>Contingencia</dt><dd>' + esc(CFG.ivrFallback) + '</dd></div>' : '') +
      '</dl>');
  }

  /* Enlaces de internet (Movistar y GTD, respaldo uno del otro):
     todos arriba → neutro · alguno caído → amarillo · todos caídos → rojo, sin conexión.
     No se asume cuál es el principal: se nombra el que está caído. */
  function linksState(links) {
    const up = links.filter(function (l) { return l.status === 'up'; });
    const down = links.filter(function (l) { return l.status !== 'up'; });
    const names = function (list) {
      return list.map(function (l) { return esc(l.name); }).join(list.length === 2 ? ' y ' : ', ');
    };
    return {
      up: up, down: down, names: names,
      tone: !down.length ? 'ok' : up.length ? 'warn' : 'crit'
    };
  }

  function linksCard(links) {
    if (!links || !links.length) return '';
    const st = linksState(links);
    const count = st.up.length + ' de ' + links.length + ' operativos';
    const value = st.tone === 'ok' ? count
      : st.down.length === 1 ? st.names(st.down) + ' caído'
      : st.names(st.down) + ' caídos';
    const sub = st.tone === 'ok' ? st.names(st.up) + ' en línea'
      : st.tone === 'warn' ? 'Hace ' + since(st.down[0].since) + ' · ' + count
      : 'Sin conexión a internet · ' + count;
    return statusCard('kpi-links', 'links', 'Enlaces', st.tone, value, '', sub);
  }

  function openLinksModal() {
    const links = state.data && state.data.links;
    if (!links || !links.length) return;
    const st = linksState(links);

    const rows = links.map(function (l) {
      const ok = l.status === 'up';
      return '<tr class="dtable__row--' + (ok ? 'ok' : 'error') + '">' +
        '<td><strong>' + esc(l.name) + '</strong></td>' +
        '<td>' + stateTag(ok, 'Operativo', 'Caído') + '</td>' +
        '<td>' + (l.latencyMs != null ? fmt(l.latencyMs) + ' ms' : '—') + '</td>' +
        '<td>' + stamp(l.since) + '</td>' +
        '<td>' + clock(l.lastCheck, true) + '</td></tr>';
    }).join('');

    openModal('Detalle de enlaces', st.up.length + ' de ' + links.length + ' operativos',
      '<table class="dtable">' +
        '<thead><tr><th scope="col">Enlace</th><th scope="col">Estado</th><th scope="col">Latencia</th><th scope="col">Desde</th><th scope="col">Última verificación</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>');
  }

  /* ---------- Operadores ---------- */
  function operatorLogo(o) {
    const logo = CFG.operatorLogos[o.id];
    if (!logo) return '<span class="operator__name">' + esc(o.name) + '</span>';
    return '<img class="operator__logo operator__logo--dark" src="' + logo.dark + '" height="24" alt="' + esc(o.name) + '">' +
           '<img class="operator__logo operator__logo--light" src="' + logo.light + '" height="24" alt="' + esc(o.name) + '">';
  }

  function renderOperators(d) {
    $('#operators').innerHTML = d.operators.map(function (o) {
      const crit = o.status === 'crit';
      return '<div class="card operator">' +
        '<div class="operator__head">' + operatorLogo(o) +
          '<span class="badge' + (crit ? ' badge--crit' : '') + '">' + (crit ? 'INCIDENCIA' : 'SIN INCIDENCIA') + '</span></div>' +
        '<div class="operator__rows">' +
          '<div class="operator__row"><span>Exitosas</span><span class="is-ok">' + fmt(o.ok) + ' · ' + pct(o.ok, o.requests) + '</span></div>' +
          '<div class="operator__row"><span>Errores de negocio</span><span class="is-warn">' + fmt(o.business) + ' · ' + pct(o.business, o.requests) + '</span></div>' +
          '<div class="operator__row"><span>Crítico técnico</span><span class="is-crit">' + fmt(o.critical) + ' · ' + pct(o.critical, o.requests, 1) + '</span></div>' +
        '</div>' +
        '<span class="operator__foot">' + fmt(o.requests) + ' req · ' + fmt(o.uniqueAids) + ' únicos</span>' +
      '</div>';
    }).join('');
  }

  /* ---------- Estado API ----------
     Verde salvo incidencia (pill INCIDENCIA) o promedio sobre el de
     referencia (ícono de advertencia junto a los segundos). */
  const WARN_TEXT = 'Tiempo de respuesta sobre el promedio';
  const WARN_ICON =
    '<span class="tip" tabindex="0" role="img" aria-label="' + WARN_TEXT + '" data-tip="' + WARN_TEXT + '">' +
    '<svg class="op__warn" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
    ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>' +
    '<line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></span>';

  function renderOpCards(d, animate) {
    const ref = d.meta.referenceAvgSeconds;
    $('#op-cards').innerHTML = d.operations.map(function (op) {
      const slow = op.avg > ref;
      const red = op.incident || slow;
      return '<article class="card op op--' + (red ? 'crit' : 'ok') + '">' +
        '<div class="op__head"><div class="op__title">' +
          '<div class="op__tags">' +
            '<span class="op__name">' + esc(op.name) + '</span>' +
            '<span class="badge' + (op.incident ? ' badge--crit' : '') + '">' + (op.incident ? 'INCIDENCIA' : 'SIN INCIDENCIA') + '</span>' +
          '</div>' +
          '<span class="op__value">' + Number(op.avg).toFixed(1) + 's' + (slow ? WARN_ICON : '') + '</span>' +
          '<span class="op__caption">Promedio de respuesta ' + ref + 's</span></div>' +
          '<div class="op__spark"><canvas id="spark-' + esc(op.id) + '" role="img" aria-label="Tiempo de respuesta de ' + esc(op.name) + ' durante el día"></canvas></div>' +
        '</div>' +
        '<div class="op__stats">' +
          '<div class="stat"><span class="stat__label">Requests</span><span class="stat__value">' + fmt(op.requests) + '</span><span class="stat__sub">' + fmt(op.uniqueAids) + ' únicos</span></div>' +
          '<div class="stat"><span class="stat__label">Error Crítico técnico</span><span class="stat__value' + (op.critical ? ' is-crit' : '') + '">' + fmt(op.critical) + '</span><span class="stat__sub">' + fmt(op.critical) + ' AccessIDs únicos</span></div>' +
          '<div class="stat"><span class="stat__label">Error de Negocio</span><span class="stat__value' + (op.business ? ' is-warn' : '') + '">' + fmt(op.business) + '</span><span class="stat__sub">' + fmt(op.business) + ' AccessIDs únicos</span></div>' +
        '</div>' +
      '</article>';
    }).join('');

    d.operations.forEach(function (op) {
      const labels = op.series.map(function (v, i) { return bucketTime(d.meta, i); });
      C.sparkline(document.getElementById('spark-' + op.id), op.series, labels, '--op-value-color', animate);
    });
  }

  /* ---------- Tablas de errores por código ----------
     Filas = operación · columnas = código · celda = AccessIDs únicos
     (suma de todos los operadores). Clic en una celda → modal. */
  function opCodeTotal(d, opId, code) {
    const byOperator = d.errors[opId] || {};
    return Object.keys(byOperator).reduce(function (s, oid) { return s + (byOperator[oid][code] || 0); }, 0);
  }

  function renderErrorTables(d) {
    const tables = [
      { type: 'critico', cls: 'crit', title: 'ERRORES CRÍTICOS TÉCNICOS', unit: 'crít.', steps: 4, prefix: 'c' },
      { type: 'negocio', cls: 'neg',  title: 'ERRORES DE NEGOCIO',        unit: 'neg.',  steps: 3, prefix: 'n' }
    ];

    $('#error-tables').innerHTML = tables.map(function (t) {
      const codes = d.errorCodes.filter(function (c) { return c.type === t.type; });
      const values = [];
      d.operations.forEach(function (op) { codes.forEach(function (c) { values.push(opCodeTotal(d, op.id, c.code)); }); });
      const max = Math.max.apply(null, values.concat(1));

      let h = '<div class="errtable errtable--' + t.cls + '">' +
        '<div class="errtable__title">' + t.title + '</div>' +
        '<div class="errtable__scroll"><div class="errtable__grid" style="--cols:' + codes.length + '">' +
        '<div class="errtable__row"><div class="errtable__head">API</div>' +
          codes.map(function (c) { return '<div class="errtable__head errtable__head--code">' + esc(c.code) + '</div>'; }).join('') +
        '</div>';

      d.operations.forEach(function (op) {
        const rowTotal = codes.reduce(function (s, c) { return s + opCodeTotal(d, op.id, c.code); }, 0);
        h += '<div class="errtable__row errtable__row--data">' +
          '<div class="errtable__label"><strong>' + esc(op.name) + '</strong><span>' + fmt(rowTotal) + ' ' + t.unit + '</span></div>' +
          codes.map(function (c) {
            const v = opCodeTotal(d, op.id, c.code);
            if (!v) return '<div class="errtable__cell"></div>';
            const level = Math.min(t.steps, Math.max(1, Math.ceil(v / max * t.steps)));
            return '<button class="errtable__cell errtable__cell--' + t.prefix + level + '" type="button"' +
              ' data-op="' + esc(op.id) + '" data-code="' + esc(c.code) + '"' +
              ' aria-label="' + esc(op.name) + ', código ' + esc(c.code) + ': ' + v + ' AccessIDs">' + fmt(v) + '</button>';
          }).join('') +
        '</div>';
      });
      return h + '</div></div></div>';
    }).join('');
  }

  /* ---------- Evolución de errores ---------- */
  const PERIODS = {
    day:   { label: 'Por día',    aria: 'hoy',
             fmt: function (l) { return l; } },
    week:  { label: 'Por semana', aria: 'últimos 7 días',
             fmt: function (l) { return WEEKDAYS[new Date(l + 'T12:00:00').getDay()] + ' ' + dmy(l).slice(0, 5); } },
    month: { label: 'Por mes',    aria: 'últimos 30 días',
             fmt: function (l) { return dmy(l).slice(0, 5); } },
    year:  { label: 'Por año',    aria: 'últimos 12 meses',
             fmt: function (l) { const p = l.split('-'); return MONTHS[Number(p[1]) - 1] + ' ' + p[0]; } }
  };
  const ERROR_TYPES = {
    all:     { label: 'Ambos',             aria: 'críticos técnicos y de negocio' },
    critico: { label: 'Críticos técnicos', aria: 'críticos técnicos' },
    negocio: { label: 'Negocio',           aria: 'de negocio' }
  };

  function errorChartData(history) {
    const p = PERIODS[state.period];
    const codes = state.data.errorCodes.filter(function (c) { return state.errorType === 'all' || c.type === state.errorType; });
    return {
      labels: history.labels.map(p.fmt),
      datasets: codes.map(function (c) {
        const idx = state.data.errorCodes.indexOf(c);
        return { label: 'code ' + c.code, color: codeColor(c.code, idx), data: history.series[c.code] || [] };
      }),
      ariaLabel: 'Errores ' + ERROR_TYPES[state.errorType].aria + ' por código, ' + p.aria
    };
  }

  function loadErrorChart(silent) {
    const period = state.period;
    return DS.getErrorHistory(period).then(function (history) {
      if (period !== state.period) return;                 // llegó tarde: el usuario ya cambió el filtro
      const data = errorChartData(history);
      if (state.errorsChart) C.updateBars(state.errorsChart, data, silent);
      else state.errorsChart = C.stackedBars($('#errors-chart'), data);
    });
  }

  function renderFilters() {
    $('#period-select').innerHTML = Object.keys(PERIODS).map(function (k) {
      return '<option value="' + k + '"' + (k === state.period ? ' selected' : '') + '>' + PERIODS[k].label + '</option>';
    }).join('');
    $('#type-select').innerHTML = Object.keys(ERROR_TYPES).map(function (k) {
      return '<option value="' + k + '"' + (k === state.errorType ? ' selected' : '') + '>' + ERROR_TYPES[k].label + '</option>';
    }).join('');
  }

  /* ---------- Modal de detalle ---------- */
  const MODAL_MAX_ROWS = 100;   // TODO(dev): reemplazar el tope por paginación

  function openModal(title, context, bodyHtml) {
    const dlg = $('#error-modal');
    $('#error-modal-title').textContent = title;
    $('#error-modal-context').textContent = context;
    $('#error-modal-body').innerHTML = bodyHtml;
    if (!dlg.open) dlg.showModal();
    $('#error-modal-body').scrollTop = 0;
  }

  function openErrorModal(type, query, context) {
    openModal(type === 'critico' ? 'Detalle Errores Críticos Técnicos' : 'Detalle Errores de Negocio',
      context, '<p class="modal__note">Cargando…</p>');

    DS.getErrorDetail(query).then(function (rows) {
      rows.sort(function (a, b) { return (b.date + b.time).localeCompare(a.date + a.time); });
      const shown = rows.slice(0, MODAL_MAX_ROWS);
      $('#error-modal-context').textContent = context + ' · ' + fmt(rows.length) + ' AccessIDs';
      $('#error-modal-body').innerHTML =
        '<table class="dtable">' +
          '<thead><tr><th scope="col">Cód. de Error</th><th scope="col">Mensaje</th><th scope="col">Fecha</th><th scope="col">Hora</th></tr></thead>' +
          '<tbody>' + shown.map(function (r) {
            return '<tr><td class="dtable__code">' + esc(r.code) + '</td><td>' + esc(r.message) + '</td>' +
              '<td>' + esc(dmy(r.date)) + '</td><td>' + esc(r.time) + '</td></tr>';
          }).join('') + '</tbody>' +
        '</table>' +
        (rows.length > shown.length ? '<p class="modal__note">Mostrando los ' + shown.length + ' más recientes de ' + fmt(rows.length) + '.</p>' : '');
      $('#error-modal-body').scrollTop = 0;
    }).catch(function (err) {
      console.error(err);
      $('#error-modal-body').innerHTML = '<p class="modal__note">No se pudo cargar el detalle. Intenta de nuevo.</p>';
    });
  }

  /* ---------- Tema ---------- */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const btn = $('#theme-toggle');
    btn.setAttribute('aria-checked', theme === 'dark');
    btn.title = theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
    try { localStorage.setItem('tema', theme); } catch (e) { /* almacenamiento no disponible */ }
    C.refreshTheme();
  }

  /* ---------- Carga y refresco ---------- */
  function render(d) {
    const animate = state.firstRender;
    state.data = d;
    renderTopbar(d);
    renderKpis(d, animate);
    renderStatus(d);
    renderOperators(d);
    renderOpCards(d, animate);
    renderErrorTables(d);
    tickLive();
    state.firstRender = false;
  }

  function showLoadError(err) {
    console.error(err);
    $('#load-error').hidden = false;
    $('#live').classList.add('live--stale');
    $('#live-label').textContent = 'DEMORADO';
    $('#live-ago').textContent = 'Sin datos';
  }

  function refresh() {
    return DS.getDashboard().then(function (d) {
      $('#load-error').hidden = true;
      render(d);
      return loadErrorChart(true);
    }).catch(function (err) {
      // Se mantienen los últimos datos; el indicador pasa a DEMORADO solo
      if (!state.data) showLoadError(err); else console.warn('[refresco]', err);
    });
  }

  /* ---------- Eventos ---------- */
  function bindEvents() {
    $('#sidebar-toggle').addEventListener('click', function () {
      const sb = $('#sidebar');
      const open = sb.dataset.expanded !== 'true';
      sb.dataset.expanded = open;
      this.setAttribute('aria-expanded', open);
      this.setAttribute('aria-label', open ? 'Contraer menú' : 'Expandir menú');
    });
    $('#theme-toggle').addEventListener('click', function () {
      applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    });
    $('#operator-chips').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-operator]');
      if (!btn) return;
      const i = state.activeOperators.indexOf(btn.dataset.operator);
      if (i > -1) state.activeOperators.splice(i, 1); else state.activeOperators.push(btn.dataset.operator);
      btn.setAttribute('aria-pressed', i === -1);
    });

    $('#period-select').addEventListener('change', function () { state.period = this.value; loadErrorChart(); });
    $('#type-select').addEventListener('change', function () { state.errorType = this.value; loadErrorChart(); });

    $('#kpis').addEventListener('click', function (e) {
      if (e.target.closest('#kpi-critical')) openErrorModal('critico', { type: 'critico' }, 'Todas las operaciones');
    });
    $('#status').addEventListener('click', function (e) {
      if (e.target.closest('#kpi-automation')) openAutomationModal();
      if (e.target.closest('#kpi-ivr')) openIvrModal();
      if (e.target.closest('#kpi-links')) openLinksModal();
    });
    $('#error-tables').addEventListener('click', function (e) {
      const cell = e.target.closest('button[data-op][data-code]');
      if (!cell) return;
      const op = state.data.operations.find(function (o) { return o.id === cell.dataset.op; });
      const info = state.data.errorCodes.find(function (c) { return c.code === cell.dataset.code; });
      openErrorModal(info.type, { operation: op.id, code: info.code }, op.name + ' · código ' + info.code);
    });

    const dlg = $('#error-modal');
    $('#error-modal-close').addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  }

  /* ---------- Inicio ---------- */
  bindEvents();
  renderFilters();
  applyTheme(document.documentElement.dataset.theme || 'dark');
  refresh();
  setInterval(refresh, CFG.refreshSeconds * 1000);
  setInterval(tickLive, 1000);
})();
