/* ==========================================================================
   45-placeholders.js — polished "coming in this build" pages for the views the next
   agents build, so the tree is complete. A later App.registerView({id: …}) with the
   same id replaces these (placeholders never override a real view, whatever the load order).

   ids / folders / titles (keep them when you implement the real page):
     nesting-plan   batch  'ph.nesting-plan'   Planning: bars, patterns, bundle decisions, leftover fills
     release-list   batch  'ph.release-list'   Warehouse: new bars + remnants by machine and profile
     overproduction batch  'ph.overproduction' Planning: extras beyond the WO quantity
     cut-plan       floor  'ph.cut-plan'       Operator tablet: 2D bars in cut order, Done / problem
     remnants       floor  'ph.remnants'       Remnant inventory, aging, sample loader
     kpis           reports 'ph.kpis'          Theoretical / planned / actual kg, yield, scrap
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'ph.nesting-plan': 'Nesting plan', 'ph.release-list': 'Release list', 'ph.overproduction': 'Overproduction',
      'ph.cut-plan': 'Cut plan (operator)', 'ph.remnants': 'Remnants', 'ph.kpis': 'Consumption KPIs',
      'ph.nesting-plan.sub': 'Plan §7 — one-dimensional cutting stock per bar product, remnants first, bundle mode on the bandsaw.',
      'ph.nesting-plan.b': 'Bars per bar product with the 2D drawing, kerf and trim|Bundle decision per Sierra Cinta part with override|Leftover-fill suggestions to accept or reject|Lock bars and re-run; every change audited|Approve the plan',
      'ph.release-list.sub': 'Plan §10.1 — replaces the MATERIAL page: whole bars, bundles and remnants to pull, by machine and profile.',
      'ph.release-list.b': 'New bars to release per stock item, with kg|Full bundles where bundle mode applies|Remnants listed separately with ID, length and location|Theoretical kg next to planned kg',
      'ph.overproduction.sub': 'Plan §9 — every piece cut beyond the work-order quantity, to enter in Odoo by hand.',
      'ph.overproduction.b': 'Part, TH code, extra quantity and kg|Source: bundle mode or accepted leftover fill|Export for the Odoo work order',
      'ph.cut-plan.sub': 'Plan §10.2–10.3 — the operator tablet: bars in cut order with a to-scale drawing, Done or report a problem.',
      'ph.cut-plan.b': 'One machine at a time, grouped by profile and pattern|Pieces labelled with part no., length, C.D.A. and op. 2|Remnant ID and storage location to write on offcuts|Done / short bar / defect / mis-cut / different remnant length',
      'ph.remnants.sub': 'Plan §8 — every usable offcut gets an ID and a location and is used first next time.',
      'ph.remnants.b': 'Open remnants by bar product and location|Aging report (older than the remnant-aging setting)|Scrap below the minimum usable length, logged in kg',
      'ph.kpis.sub': 'Plan §11 — theoretical vs planned vs actual kg per batch, profile and machine.',
      'ph.kpis.b': 'Yield % = theoretical ÷ actual|Scrap kg, remnant kg created / consumed|Overproduction pieces and kg|Baseline: inventory adjustments counted as consumption',
      'ph.willShow': 'What this page will show', 'ph.ready': 'Already in place', 'ph.ready.b': 'Real batch, stock and demand data|Machines, kerf and rules (editable, audited)|Status machine and audit log|Bar drawing component',
      'ph.remnants.now': 'Remnant inventory today', 'ph.remnants.empty': 'No remnants are tracked yet — the plant does not record them today. Load sample remnants to demonstrate remnant-first nesting.',
      'ph.remnants.load': 'Load sample remnants', 'ph.remnants.loaded': '{n} sample remnants loaded (marked SAMPLE).',
    },
    es: {
      'ph.nesting-plan': 'Plan de nesting', 'ph.release-list': 'Lista de surtido', 'ph.overproduction': 'Sobreproducción',
      'ph.cut-plan': 'Plan de corte (operador)', 'ph.remnants': 'Remanentes', 'ph.kpis': 'KPIs de consumo',
      'ph.nesting-plan.sub': 'Plan §7 — corte unidimensional por producto barra, remanentes primero, modo paquete en la sierra cinta.',
      'ph.nesting-plan.b': 'Barras por producto con dibujo 2D, kerf y despunte|Decisión de paquete por pieza de Sierra Cinta con ajuste manual|Sugerencias para llenar sobrantes, aceptar o rechazar|Bloquear barras y recalcular; todo queda en bitácora|Aprobar el plan',
      'ph.release-list.sub': 'Plan §10.1 — reemplaza la hoja MATERIAL: barras completas, paquetes y remanentes a surtir, por máquina y perfil.',
      'ph.release-list.b': 'Barras nuevas por producto, con kg|Paquetes completos donde aplica modo paquete|Remanentes aparte con ID, largo y ubicación|kg teórico junto al kg planeado',
      'ph.overproduction.sub': 'Plan §9 — cada pieza cortada arriba de la cantidad de la orden, para capturarla en Odoo.',
      'ph.overproduction.b': 'Pieza, código TH, cantidad extra y kg|Origen: modo paquete o llenado de sobrante aceptado|Exportar para la orden en Odoo',
      'ph.cut-plan.sub': 'Plan §10.2–10.3 — la tableta del operador: barras en orden de corte con dibujo a escala, Listo o reportar problema.',
      'ph.cut-plan.b': 'Una máquina a la vez, agrupado por perfil y patrón|Piezas con no. de parte, largo, C.D.A. y op. 2|ID de remanente y ubicación para marcar el sobrante|Listo / barra corta / defecto / mal corte / remanente distinto',
      'ph.remnants.sub': 'Plan §8 — cada sobrante útil tiene ID y ubicación y se usa primero la siguiente vez.',
      'ph.remnants.b': 'Remanentes abiertos por producto y ubicación|Reporte de antigüedad (más viejos que el ajuste)|Desperdicio bajo el largo mínimo útil, registrado en kg',
      'ph.kpis.sub': 'Plan §11 — kg teórico vs planeado vs real por lote, perfil y máquina.',
      'ph.kpis.b': 'Rendimiento % = teórico ÷ real|kg de desperdicio, kg de remanente creado / consumido|Piezas y kg de sobreproducción|Línea base: ajustes de inventario contados como consumo',
      'ph.willShow': 'Qué mostrará esta página', 'ph.ready': 'Ya disponible', 'ph.ready.b': 'Datos reales de lote, inventario y demanda|Máquinas, kerf y reglas (editables, en bitácora)|Estados del lote y bitácora|Componente de dibujo de barra',
      'ph.remnants.now': 'Inventario de remanentes hoy', 'ph.remnants.empty': 'Aún no se registran remanentes — la planta no los lleva hoy. Carga remanentes de muestra para demostrar el nesting con remanentes primero.',
      'ph.remnants.load': 'Cargar remanentes de muestra', 'ph.remnants.loaded': '{n} remanentes de muestra cargados (marcados MUESTRA).',
    },
  });

  function bullets(key) { return h('ul.mn-bullets', t(key).split('|').map((s) => h('li', s))); }

  function placeholder(id, extra) {
    return function render(el, ctx) {
      const v = App.views.get(id);
      el.appendChild(UI.page({ title: t(v.title), icon: v.icon, sub: t(v.title + '.sub'), badges: [h('span.mn-badge.mod-gray', t('shell.comingTitle'))] },
        h('div.mn-ph', null,
          UI.card({ title: t('ph.willShow'), icon: 'list' }, bullets(v.title + '.b')),
          UI.card({ title: t('ph.ready'), icon: 'check-circle' }, bullets('ph.ready.b'), h('p.mn-muted.mn-small', t('shell.comingBody')))),
        extra ? extra(ctx) : null));
    };
  }

  function remnantsExtra() {
    const R = App.state.remnants;
    const card = UI.card({ title: t('ph.remnants.now'), icon: 'recycle', actions: [UI.button(t('ph.remnants.load'), { icon: 'flask', disabled: R.some((r) => r.sample), onClick: () => { const n = App.loadSampleRemnants(); UI.notice(t('ph.remnants.loaded', { n })); } })] });
    if (!R.length) card.appendChild(h('p.mn-muted', t('ph.remnants.empty')));
    else card.appendChild(UI.table({ rows: R, search: false, rowKey: (r) => r.id, columns: [
      { key: 'id', label: 'ID', html: (r) => esc(r.id) + (r.sample ? ' <span class="mn-badge mod-sample">' + esc(t('b.sample')) + '</span>' : '') },
      { key: 'stock_code', label: t('c.barProduct'), html: (r) => '<span class="mn-code">' + esc(r.stock_code) + '</span> ' + esc((App.idx.stockByCode[r.stock_code] || {}).name || '') },
      { key: 'length_in', label: t('c.length'), align: 'right', html: (r) => esc(F.inch(r.length_in)) },
      { key: 'location', label: t('c.location') },
      { key: 'created_at', label: t('c.created'), html: (r) => esc(F.date(r.created_at)) },
    ] }));
    return card;
  }

  const defs = [
    { id: 'nesting-plan', folder: 'batch', order: 40, icon: 'layers', roles: ['planning'], requires: 'batch' },
    { id: 'release-list', folder: 'batch', order: 50, icon: 'warehouse', roles: ['warehouse', 'planning'], requires: 'batch' },
    { id: 'overproduction', folder: 'batch', order: 60, icon: 'boxes', roles: ['planning'], requires: 'batch' },
    { id: 'cut-plan', folder: 'floor', order: 10, icon: 'tablet', roles: ['operator'], requires: 'batch' },
    { id: 'remnants', folder: 'floor', order: 20, icon: 'recycle', roles: ['warehouse', 'operator'], extra: remnantsExtra },
    { id: 'kpis', folder: 'reports', order: 10, icon: 'chart', roles: ['planning', 'admin'] },
  ];
  for (const d of defs) {
    App.registerView({ id: d.id, title: 'ph.' + d.id, folder: d.folder, order: d.order, icon: d.icon, roles: d.roles, requires: d.requires || null, placeholder: true, render: placeholder(d.id, d.extra) });
  }
})();
