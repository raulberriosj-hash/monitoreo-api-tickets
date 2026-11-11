/* =========================================================
   GRÁFICOS — capa sobre Chart.js (js/vendor/chart.umd.min.js)
   Chart.js dibuja en <canvas> y no entiende var(--token): los
   colores se pasan como token ('--ok' o 'var(--ok)') y aquí se
   resuelven contra el canvas. refreshTheme() repinta al cambiar
   de tema.
   ========================================================= */
window.Charts = (function () {

  const registry = {};   // id del canvas → { chart, theme }

  /* ---------- Tokens y tema ---------- */
  function token(el, value) {
    const m = /^(?:var\()?\s*(--[\w-]+)\s*\)?$/.exec(value || '');
    return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() : value;
  }

  function baseDefaults() {
    Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
    Chart.defaults.font.size = 11;
    Chart.defaults.color = token(document.documentElement, '--text-muted');
    // Solo se cambia la duración: reemplazar el objeto completo rompe el easing
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) Chart.defaults.animation = false;
    else if (Chart.defaults.animation) Chart.defaults.animation.duration = 250;
  }

  function tooltipTheme(el) {
    return {
      backgroundColor: token(el, '--tooltip-bg'),
      borderColor: token(el, '--tooltip-border'),
      borderWidth: 1,
      titleColor: token(el, '--tooltip-ink'),
      bodyColor: token(el, '--tooltip-ink'),
      footerColor: token(el, '--tooltip-ink'),
      padding: 10,
      cornerRadius: 8,
      boxPadding: 4,
      titleFont: { weight: '700', size: 12 },
      bodyFont: { size: 12 },
      footerFont: { weight: '700', size: 12 }
    };
  }

  // Crea un gráfico; si el canvas (por id) ya tenía uno, lo reemplaza.
  // animate: false en los refrescos periódicos para que no parpadee.
  function create(canvas, config, theme, animate) {
    baseDefaults();
    const prev = registry[canvas.id];
    if (prev) prev.chart.destroy();
    if (animate === false) config.options.animation = false;
    const chart = new Chart(canvas, config);
    theme(chart);
    chart.update('none');
    registry[canvas.id] = { chart: chart, theme: theme };
    return chart;
  }

  /* ---------- Sparkline (tarjetas de operación) ---------- */
  function sparkline(canvas, values, labels, color, animate) {
    return create(canvas, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{ data: values, borderWidth: 1.8, pointRadius: 0, pointHoverRadius: 3, tension: 0.25 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        layout: { padding: 4 },
        scales: { x: { display: false }, y: { display: false } },
        plugins: {
          legend: { display: false },
          tooltip: {
            displayColors: false,
            callbacks: { label: function (c) { return c.parsed.y.toFixed(1) + ' s promedio'; } }
          }
        }
      }
    }, function (ch) {
      const c = token(canvas, color);
      ch.data.datasets[0].borderColor = c;
      ch.data.datasets[0].pointBackgroundColor = c;
      ch.options.plugins.tooltip = Object.assign(ch.options.plugins.tooltip, tooltipTheme(canvas));
    }, animate);
  }

  /* ---------- Donut (KPI de éxito) ---------- */
  function donut(canvas, ok, total, animate) {
    return create(canvas, {
      type: 'doughnut',
      data: {
        labels: ['Exitosas', 'Con error'],
        datasets: [{ data: [ok, Math.max(0, total - ok)], borderWidth: 0, borderRadius: 4 }]
      },
      options: {
        responsive: false,
        cutout: '70%',
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: function (c) { return ' ' + c.label + ': ' + c.parsed.toLocaleString('es-CL'); } } }
        }
      }
    }, function (ch) {
      ch.data.datasets[0].backgroundColor = [token(canvas, '--ok'), token(canvas, '--border')];
      ch.options.plugins.tooltip = Object.assign(ch.options.plugins.tooltip, tooltipTheme(canvas));
    }, animate);
  }

  /* ---------- Barras apiladas por código ----------
     opts = { labels[], datasets: [{ label, color, data[] }], ariaLabel } */
  function stackedBars(canvas, opts) {
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', opts.ariaLabel || '');
    return create(canvas, {
      type: 'bar',
      data: { labels: opts.labels, datasets: buildDatasets(canvas, opts.datasets) },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } },
          y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, border: { display: false } }
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10, boxHeight: 10, padding: 16 }
          },
          tooltip: {
            itemSort: function (a, b) { return b.parsed.y - a.parsed.y; },
            filter: function (item) { return item.parsed.y > 0; },
            callbacks: {
              label: function (c) { return ' ' + c.dataset.label + ': ' + c.parsed.y.toLocaleString('es-CL'); },
              footer: function (items) {
                const t = items.reduce(function (s, i) { return s + i.parsed.y; }, 0);
                return 'Total: ' + t.toLocaleString('es-CL');
              }
            }
          }
        }
      }
    }, function (ch) {
      ch.data.datasets.forEach(function (ds) { ds.backgroundColor = token(canvas, ds._token); });
      ch.options.scales.y.grid = { color: token(canvas, '--grid-line') };
      ch.options.scales.x.ticks.color = token(canvas, '--text-muted');
      ch.options.scales.y.ticks.color = token(canvas, '--text-muted');
      ch.options.plugins.legend.labels.color = token(canvas, '--text-3');
      ch.options.plugins.tooltip = Object.assign(ch.options.plugins.tooltip, tooltipTheme(canvas));
    });
  }

  function buildDatasets(canvas, list) {
    return list.map(function (d) {
      return { label: d.label, data: d.data, _token: d.color, backgroundColor: token(canvas, d.color), borderRadius: 2, maxBarThickness: 28 };
    });
  }

  // Cambia los datos de un gráfico de barras. Los códigos ocultos desde la
  // leyenda siguen ocultos (se buscan por nombre). silent: sin animación.
  function updateBars(chart, opts, silent) {
    const canvas = chart.canvas;
    const hidden = chart.data.datasets
      .filter(function (ds, i) { return !chart.isDatasetVisible(i); })
      .map(function (ds) { return ds.label; });
    chart.data.labels = opts.labels;
    chart.data.datasets = buildDatasets(canvas, opts.datasets);
    chart.data.datasets.forEach(function (ds, i) {
      if (hidden.indexOf(ds.label) > -1) chart.setDatasetVisibility(i, false);
    });
    if (opts.ariaLabel) canvas.setAttribute('aria-label', opts.ariaLabel);
    chart.update(silent ? 'none' : undefined);
  }

  function refreshTheme() {
    baseDefaults();
    Object.keys(registry).forEach(function (id) {
      const r = registry[id];
      r.theme(r.chart);
      r.chart.update('none');
    });
  }

  return { sparkline: sparkline, donut: donut, stackedBars: stackedBars, updateBars: updateBars, refreshTheme: refreshTheme };
})();
