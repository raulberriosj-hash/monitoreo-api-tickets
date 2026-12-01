/* =========================================================
   CONFIGURACIÓN
   Único archivo a tocar para pasar de la demo al backend real.
   ========================================================= */
window.CONFIG = {

  // 'mock' → datos de demostración (js/data/mock.js)
  // 'api'  → backend real (js/data/api.js)
  dataSource: 'mock',

  // Cada cuántos segundos se piden datos nuevos. Si pasan más de 2 ciclos
  // sin respuesta, el indicador LIVE cambia a DEMORADO.
  refreshSeconds: 30,

  // Backend (solo se usa con dataSource: 'api')
  api: {
    baseUrl: 'https://TU-BACKEND/api/tickets',      // TODO(dev)
    headers: {
      // 'Authorization': 'Bearer …'                // TODO(dev)
    },
    timeoutMs: 15000,
    endpoints: {
      dashboard: '/dashboard',             // resumen del día
      history:   '/errores/evolucion',     // ?periodo=day|week|month|year
      detail:    '/errores/detalle'        // ?operacion=&codigo=&tipo=
    }
  },

  // Logos por id de operador (el id lo entrega el backend).
  // Un operador sin logo acá se muestra con su nombre.
  operatorLogos: {
    tigo:     { dark: 'assets/logos/tigo.png',     light: 'assets/logos/tigo-light.png' },
    clarovtr: { dark: 'assets/logos/clarovtr.png', light: 'assets/logos/clarovtr-light.png' },
    entel:    { dark: 'assets/logos/entel.png',    light: 'assets/logos/entel-light.png' },
    directv:  { dark: 'assets/logos/directv.png',  light: 'assets/logos/directv-light.png' }
  },

  // Color de cada código de error en los gráficos (tokens de css/tokens.css).
  // Los códigos que no estén acá toman, en orden, uno de codeFallbackColors.
  codeColors: {
    '500': '--code-500',
    '504': '--code-504',
    '503': '--code-503',
    '14':  '--code-14',
    '9':   '--code-9'
  },
  codeFallbackColors: ['--code-x1', '--code-x2', '--code-x3'],

  // Qué hacer si el IVR está caído (se muestra en su detalle)
  ivrFallback: 'Operar por MicroSIP'
};
