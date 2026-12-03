/* ==========================================================================
   views/70-snapshots.js — read-only previews of the three real n8n datasets
   (n8n snapshots folder): raw bar stock, done MOs / weekly demand, part master / BOM links.
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'sn.stock': 'Raw bar stock', 'sn.demand': 'Weekly demand (done MOs)', 'sn.parts': 'Part master & BOM links',
      'sn.readonly': 'read-only snapshot', 'sn.workflow': 'n8n workflow', 'sn.models': 'Odoo models', 'sn.taken': 'Snapshot', 'sn.execution': 'Execution', 'sn.notes': 'Notes from the extract',
      'sn.stock.sub': 'On-hand, incoming, outgoing and 6 months of stock moves for the 47 bar products used by this batch.',
      'sn.demand.sub': 'Done manufacturing orders in the window, summed per cut part. Weekly demand = done quantity ÷ {w} weeks.',
      'sn.parts.sub': 'Cut parts with an active BOM whose component is one of the bar products: part → bar product and kg per piece.',
      'sn.window': 'Window', 'sn.weeks': 'Weeks', 'sn.doneMos': 'Done MOs', 'sn.donePcs': 'Pieces done', 'sn.partsWithDemand': 'Parts with demand',
      'sn.loaded': 'Loaded', 'sn.notMirrored': 'Not in mirror', 'sn.out': 'Out', 'sn.col.mirror': 'Mirror',
    },
    es: {
      'sn.stock': 'Inventario de barra', 'sn.demand': 'Demanda semanal (OF terminadas)', 'sn.parts': 'Maestro de piezas y LdM',
      'sn.readonly': 'instantánea de solo lectura', 'sn.workflow': 'Flujo n8n', 'sn.models': 'Modelos Odoo', 'sn.taken': 'Corte', 'sn.execution': 'Ejecución', 'sn.notes': 'Notas del extracto',
      'sn.stock.sub': 'Existencia, entradas, salidas y 6 meses de movimientos de los 47 productos barra que usa este lote.',
      'sn.demand.sub': 'Órdenes de fabricación terminadas en la ventana, sumadas por pieza. Demanda semanal = cantidad terminada ÷ {w} semanas.',
      'sn.parts.sub': 'Piezas con LdM activa cuyo componente es uno de los productos barra: pieza → producto barra y kg por pieza.',
      'sn.window': 'Ventana', 'sn.weeks': 'Semanas', 'sn.doneMos': 'OF terminadas', 'sn.donePcs': 'Piezas terminadas', 'sn.partsWithDemand': 'Piezas con demanda',
      'sn.loaded': 'Cargados', 'sn.notMirrored': 'Fuera del espejo', 'sn.out': 'Salidas', 'sn.col.mirror': 'Espejo',
    },
  });

  function provCard(o) {
    return UI.card({ cls: 'mn-prov-card' }, UI.kv([
      [t('sn.workflow'), h('span.mn-strong', o.workflow)], [t('sn.models'), h('span.mn-mono', o.models)],
      [t('sn.taken'), o.taken], o.execution ? [t('sn.execution'), o.execution] : null,
      o.notes && o.notes.length ? [t('sn.notes'), h('ul.mn-bullets.mn-notes', o.notes.map((n) => h('li', n)))] : null,
    ]));
  }
  const meta = () => App.DATA.meta;
  const execOf = (s) => { const m = /execution (\d+)/.exec(s || ''); return m ? '#' + m[1] : null; };

  function renderStock(el, ctx) {
    const items = App.DATA.stock_items;
    const months = meta().history_months;
    const loaded = items.filter((x) => x.on_hand_kg != null).length;
    const page = UI.page({ title: t('sn.stock'), icon: 'database', sub: t('sn.stock.sub'), badges: [UI.real('stock'), UI.badge(t('sn.readonly'), 'gray')] });
    page.appendChild(h('div.mn-snap-head', provCard({ workflow: 'Purchasing - Extract orders', models: 'product.product · stock.move', taken: F.utc(meta().stock_snapshot.as_of), execution: execOf(meta().stock_snapshot.source),
      notes: meta().notes.filter((n) => /mirror|execution 128153/.test(n)) }),
      UI.stats([{ label: t('c.barProducts'), value: items.length, icon: 'package' }, { label: t('sn.loaded'), value: loaded, tone: 'green', icon: 'check-circle' }, { label: t('sn.notMirrored'), value: items.length - loaded, tone: 'orange', icon: 'alert-circle', badge: UI.notLoaded() }], 'mod-col')));
    ctx.local.t = ctx.local.t || {};
    const nl = '<span class="mn-badge mod-notloaded">' + esc(t('b.notLoaded')) + '</span>';
    page.appendChild(UI.table({ rows: items, state: ctx.local.t, rowKey: (x) => x.code, dense: true, maxHeight: 'calc(100vh - 380px)', columns: [
      { key: 'code', label: 'default_code', html: (x) => `<span class="mn-code">${esc(x.code)}</span>` },
      { key: 'name', label: 'name', html: (x) => `<span class="mn-strong">${esc(x.name)}</span>` },
      { key: 'odoo_product_id', label: 'id', align: 'right' },
      { key: 'in_purchasing_mirror', label: t('sn.col.mirror'), align: 'center', value: (x) => (x.in_purchasing_mirror ? 1 : 0), html: (x) => (x.in_purchasing_mirror ? iconHtml('check', { cls: 'mn-c-green' }) : iconHtml('x', { cls: 'mn-c-orange' })) },
      { key: 'on_hand_kg', label: 'qty_available', align: 'right', html: (x) => (x.on_hand_kg == null ? nl : esc(F.num(x.on_hand_kg, 1))) },
      { key: 'incoming_kg', label: 'incoming_qty', align: 'right', html: (x) => (x.incoming_kg == null ? '<span class="mn-null">—</span>' : esc(F.num(x.incoming_kg, 1))) },
      { key: 'outgoing_kg', label: 'outgoing_qty', align: 'right', html: (x) => (x.outgoing_kg == null ? '<span class="mn-null">—</span>' : esc(F.num(x.outgoing_kg, 1))) },
      { key: 'forecast_kg', label: 'virtual_available', align: 'right', html: (x) => (x.forecast_kg == null ? '<span class="mn-null">—</span>' : esc(F.num(x.forecast_kg, 1))) },
    ].concat(months.map((m, i) => ({ key: 'm' + i, label: t('sn.out') + ' ' + F.month(m), align: 'right', value: (x) => (x.monthly ? x.monthly[i].out_kg : null), html: (x) => (x.monthly ? esc(F.num(x.monthly[i].out_kg)) : '<span class="mn-null">—</span>') }))) }));
    el.appendChild(page);
  }

  function renderDemand(el, ctx) {
    const dw = meta().demand_window;
    const parts = App.DATA.parts.filter((p) => p.done_mo_count > 0);
    const page = UI.page({ title: t('sn.demand'), icon: 'workflow', sub: t('sn.demand.sub', { w: dw.weeks }), badges: [UI.real('demand'), UI.badge(t('sn.readonly'), 'gray')] });
    page.appendChild(h('div.mn-snap-head', provCard({ workflow: 'Odoo - Extract Weekly Planning', models: 'mrp.production (state = done)', taken: F.date(dw.start) + ' – ' + F.date(dw.end) + ' (' + dw.weeks + ' ' + t('w.weeks') + ')', execution: execOf(dw.source),
      notes: [dw.basis].concat(meta().notes.filter((n) => /Weekly demand/.test(n))) }),
      UI.stats([{ label: t('sn.partsWithDemand'), value: F.int(parts.length), icon: 'scissors' }, { label: t('sn.doneMos'), value: F.int(App.util.sum(parts, (p) => p.done_mo_count)), icon: 'check-circle' },
        { label: t('sn.donePcs'), value: F.int(App.util.sum(parts, (p) => p.done_qty_window)), icon: 'hash' }], 'mod-col')));
    ctx.local.t = ctx.local.t || { sortKey: 'weekly_demand', sortDir: -1 };
    page.appendChild(UI.table({ rows: parts, state: ctx.local.t, rowKey: (p) => p.part_no, dense: true, maxHeight: 'calc(100vh - 380px)', columns: [
      { key: 'part_no', label: 'product', html: (p) => `<span class="mn-pn">${esc(p.part_no)}</span>` },
      { key: 'name', label: 'name', html: (p) => `<span class="mn-trunc" style="max-width:360px">${esc(p.name)}</span>` },
      { key: 'machine', label: t('c.machine'), html: (p) => UI.machineHtml(p.machine) },
      { key: 'done_mo_count', label: t('sn.doneMos'), align: 'right' },
      { key: 'done_qty_window', label: 'Σ product_qty', align: 'right' },
      { key: 'weekly_demand', label: t('c.weeklyDemand'), align: 'right', html: (p) => esc(F.num(p.weekly_demand, 2)) },
      { key: 'in_batch', label: t('mm.col.batch'), align: 'center', value: (p) => (p.in_batch ? 1 : 0), html: (p) => (p.in_batch ? iconHtml('check', { cls: 'mn-c-green' }) : '') },
    ] }));
    el.appendChild(page);
  }

  function renderParts(el, ctx) {
    const parts = App.DATA.parts;
    const page = UI.page({ title: t('sn.parts'), icon: 'link', sub: t('sn.parts.sub'), badges: [UI.real('bom'), UI.badge(t('sn.readonly'), 'gray')] });
    page.appendChild(h('div.mn-snap-head', provCard({ workflow: 'Purchasing - Extract orders', models: 'mrp.bom · mrp.bom.line · product.product', taken: F.utc(meta().stock_snapshot.as_of), execution: execOf(meta().stock_snapshot.source),
      notes: meta().notes.filter((n) => /BOM|Cut-part/.test(n)) }),
      UI.stats([{ label: t('c.parts'), value: F.int(parts.length), icon: 'scissors' }, { label: t('c.barProducts'), value: new Set(parts.map((p) => p.stock_code)).size, icon: 'package' },
        { label: t('mm.f.inBatch'), value: parts.filter((p) => p.in_batch).length, icon: 'list' }], 'mod-col')));
    ctx.local.t = ctx.local.t || {};
    page.appendChild(UI.table({ rows: parts, state: ctx.local.t, rowKey: (p) => p.part_no, dense: true, maxHeight: 'calc(100vh - 380px)', columns: [
      { key: 'part_code', label: 'default_code', html: (p) => `<span class="mn-code">${esc(p.part_code)}</span>` },
      { key: 'part_no', label: t('c.partNo'), html: (p) => `<span class="mn-pn">${esc(p.part_no)}</span>` },
      { key: 'name', label: 'product_tmpl_id', html: (p) => `<span class="mn-trunc" style="max-width:340px">${esc(p.name)}</span>` },
      { key: 'stock_code', label: 'bom_line.product_id', html: (p) => `<span class="mn-code">${esc(p.stock_code)}</span>` },
      { key: 'bom_kg_per_piece', label: 'bom_line.product_qty (kg)', align: 'right', html: (p) => esc(F.num(p.bom_kg_per_piece, 2)) },
      { key: 'length_in', label: t('c.length'), align: 'right', html: (p) => esc(F.inch(p.length_in)) },
      { key: 'open_mo_count', label: t('mm.col.openMo'), align: 'right' },
    ] }));
    el.appendChild(page);
  }

  App.registerView({ id: 'snap-stock', title: 'sn.stock', folder: 'n8n', order: 10, icon: 'database', fileTag: 'json', roles: ['admin', 'warehouse'], render: renderStock });
  App.registerView({ id: 'snap-demand', title: 'sn.demand', folder: 'n8n', order: 20, icon: 'workflow', fileTag: 'json', roles: ['admin'], render: renderDemand });
  App.registerView({ id: 'snap-parts', title: 'sn.parts', folder: 'n8n', order: 30, icon: 'link', fileTag: 'json', roles: ['admin'], render: renderParts });
})();
