/* ==========================================================================
   views/50-material-master.js — Admin: bar products (real Odoo fields + editable
   assumed fields + on-hand + 6-month consumption), profile aliases, and the cut-part
   master (677 parts). App.open('material-master', {code}) jumps to a bar product.
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'mm.title': 'Material master', 'mm.sub': 'Bar products as they exist in Odoo, with the nesting fields the plant still has to confirm. Edits are audited and mark the nest out of date.',
      'mm.tab.stock': 'Bar products', 'mm.tab.alias': 'Profile aliases', 'mm.tab.parts': 'Cut parts',
      'mm.col.bar': 'Bar', 'mm.col.onhandKg': 'On hand kg', 'mm.col.onhandBars': 'On hand bars', 'mm.col.spark': 'Out kg · 6 mo', 'mm.col.bundle': 'Bundle',
      'mm.col.minRem': 'Min. rem.', 'mm.col.trim': 'Trim', 'mm.col.batch': 'In batch',
      'mm.legend': 'Dashed orange = assumed placeholder (plan open items #2, #3; trim default 0.25"). Blue = edited in this session. On-hand and movements: Odoo via n8n, {d}.',
      'mm.reason': 'Material master edit', 'mm.months': 'Monthly movements (kg)', 'mm.m.out': 'Out · production', 'mm.m.adj': 'Out · inventory adj.', 'mm.m.other': 'Out · other',
      'mm.m.in': 'In', 'mm.m.inAdj': 'In · inventory adj.', 'mm.stockFields': 'Odoo stock (kg)', 'mm.incoming': 'Incoming', 'mm.outgoing': 'Outgoing', 'mm.forecast': 'Forecast',
      'mm.reorder': 'Reorder min / max', 'mm.productId': 'Odoo product id', 'mm.mirror': 'In purchasing mirror', 'mm.linesHere': 'Lines in WO {wo}', 'mm.noHistory': 'No movement history loaded for this bar product.',
      'mm.adjNote': '{k} kg of inventory adjustments counted as consumption in 6 months — untracked consumption the app should remove.',
      'mm.alias.sub': 'The cut sheet, the material summary and Odoo name the same steel differently (plan §4.3). One row per Odoo bar product, with every profile text that points to it.',
      'mm.alias.col': 'Profile texts on cut sheets', 'mm.alias.multi': 'several texts', 'mm.parts.sub': '{n} cut parts from Odoo BOMs (mrp.bom) — part → bar product, kg per piece, machine and weekly demand. Cut-part stock is not loaded in any source.',
      'mm.col.source': 'Machine source', 'mm.src.batch': 'batch', 'mm.src.done_mo': 'done MO', 'mm.src.inferred_stock_item': 'inferred', 'mm.src.inferred.tip': 'Machine inferred from the bar product (no batch line or done MO for this part).',
      'mm.col.openMo': 'Open MOs', 'mm.col.bomKg': 'BOM kg/pc', 'mm.f.inBatch': 'In batch', 'mm.f.demand': 'Demand', 'mm.f.hasDemand': 'Has demand', 'mm.f.noDemand': 'No demand',
      'mm.notInBatch': 'not in batch', 'mm.active': 'Active',
    },
    es: {
      'mm.title': 'Maestro de materiales', 'mm.sub': 'Productos barra tal como están en Odoo, con los campos de nesting que la planta aún debe confirmar. Los cambios quedan en bitácora y desactualizan el nesting.',
      'mm.tab.stock': 'Productos barra', 'mm.tab.alias': 'Alias de perfil', 'mm.tab.parts': 'Piezas de corte',
      'mm.col.bar': 'Barra', 'mm.col.onhandKg': 'Exist. kg', 'mm.col.onhandBars': 'Exist. barras', 'mm.col.spark': 'Salidas kg · 6 m', 'mm.col.bundle': 'Paquete',
      'mm.col.minRem': 'Rem. mín.', 'mm.col.trim': 'Despunte', 'mm.col.batch': 'En lote',
      'mm.legend': 'Naranja punteado = valor supuesto (pendientes #2, #3 del plan; despunte 0.25"). Azul = editado en esta sesión. Existencias y movimientos: Odoo vía n8n, {d}.',
      'mm.reason': 'Edición en maestro de materiales', 'mm.months': 'Movimientos mensuales (kg)', 'mm.m.out': 'Salida · producción', 'mm.m.adj': 'Salida · ajuste inv.', 'mm.m.other': 'Salida · otra',
      'mm.m.in': 'Entrada', 'mm.m.inAdj': 'Entrada · ajuste inv.', 'mm.stockFields': 'Inventario Odoo (kg)', 'mm.incoming': 'Por llegar', 'mm.outgoing': 'Por salir', 'mm.forecast': 'Pronóstico',
      'mm.reorder': 'Reorden mín / máx', 'mm.productId': 'Id producto Odoo', 'mm.mirror': 'En espejo de compras', 'mm.linesHere': 'Líneas en la OT {wo}', 'mm.noHistory': 'No hay historial de movimientos cargado para este producto.',
      'mm.adjNote': '{k} kg de ajustes de inventario contados como consumo en 6 meses — consumo no registrado que la app debe eliminar.',
      'mm.alias.sub': 'La hoja de corte, el resumen de material y Odoo nombran distinto el mismo acero (plan §4.3). Una fila por producto barra de Odoo, con cada texto de perfil que apunta a él.',
      'mm.alias.col': 'Textos de perfil en hojas de corte', 'mm.alias.multi': 'varios textos', 'mm.parts.sub': '{n} piezas de corte de las LdM de Odoo (mrp.bom) — pieza → producto barra, kg por pieza, máquina y demanda semanal. La existencia de piezas no está en ninguna fuente.',
      'mm.col.source': 'Origen máquina', 'mm.src.batch': 'lote', 'mm.src.done_mo': 'OF terminada', 'mm.src.inferred_stock_item': 'inferida', 'mm.src.inferred.tip': 'Máquina inferida del producto barra (sin línea de lote ni OF terminada para esta pieza).',
      'mm.col.openMo': 'OF abiertas', 'mm.col.bomKg': 'kg LdM/pza', 'mm.f.inBatch': 'En lote', 'mm.f.demand': 'Demanda', 'mm.f.hasDemand': 'Con demanda', 'mm.f.noDemand': 'Sin demanda',
      'mm.notInBatch': 'fuera del lote', 'mm.active': 'Activo',
    },
  });

  function editCell(it, field, step) {
    const cls = it.assumed[field] ? ' is-assumed' : it.edited[field] ? ' is-edited' : '';
    const tip = it.assumed[field] ? t('b.assumed.tip') : it.edited[field] ? t('b.edited.tip', { user: it.edited[field] }) : '';
    return `<input type="number" class="mn-num mn-cell-input${cls}" data-action="edit" data-code="${esc(it.code)}" data-field="${field}" value="${it[field]}" step="${step}" min="0"${tip ? ` data-tip="${esc(tip)}"` : ''}>`;
  }

  function stockDetail(it) {
    const s = App.state;
    const lines = App.sel.lines().filter((l) => l.stock_code === it.code);
    const left = h('div.mn-stack');
    left.appendChild(UI.kv([
      [t('c.barProduct'), h('span.mn-strong', it.name)], [t('mm.productId'), String(it.odoo_product_id)],
      [t('c.barLength'), F.m(it.bar_length_m) + ' · ' + F.inch(it.bar_length_in)], [t('c.kgPerM'), F.num(it.kg_per_m, 4)], [t('c.kgPerBar'), F.num(it.kg_per_bar, 2)],
      [t('c.machines'), h('span', it.machines.map((m) => UI.machine(m)))],
      [t('mm.mirror'), it.in_purchasing_mirror ? t('c.yes') : [t('c.no'), UI.notLoaded()]],
      [t('mm.stockFields'), it.on_hand_kg == null ? UI.notLoaded() : [F.kg(it.on_hand_kg, 1) + ' · ' + F.num(it.on_hand_bars, 1) + ' ' + t('c.bars'), UI.real('stock')]],
      it.on_hand_kg != null ? [t('mm.incoming') + ' / ' + t('mm.outgoing') + ' / ' + t('mm.forecast'), F.num(it.incoming_kg) + ' / ' + F.num(it.outgoing_kg) + ' / ' + F.num(it.forecast_kg)] : null,
      it.on_hand_kg != null ? [t('mm.reorder'), F.num(it.reorder_min_kg) + ' / ' + F.num(it.reorder_max_kg)] : null,
      [t('mm.alias.col'), h('span', it.profile_descs.map((p) => UI.badge(p, 'gray')))],
    ]));
    const right = h('div.mn-stack');
    if (it.monthly && it.monthly.length) {
      const months = it.monthly;
      const adj = App.util.sum(months, (m) => m.out_inventory_adj_kg);
      right.appendChild(UI.card({ title: t('mm.months'), icon: 'chart', actions: [UI.real('stock')] },
        h('div.mn-month-chart', UI.sparkline(months.map((m) => m.out_kg), { labels: months.map((m) => F.month(m.month) + ' ' + m.month.slice(0, 4)), width: 300, height: 64, unit: 'kg' })),
        UI.table({ rows: months, search: false, dense: true, rowKey: (m) => m.month, columns: [
          { key: 'month', label: t('c.month'), html: (m) => esc(F.month(m.month) + ' ' + m.month.slice(0, 4)) },
          { key: 'out_production_kg', label: t('mm.m.out'), align: 'right', html: (m) => esc(F.num(m.out_production_kg)) },
          { key: 'out_inventory_adj_kg', label: t('mm.m.adj'), align: 'right', html: (m) => `<span class="${m.out_inventory_adj_kg > 0 ? 'mn-c-orange' : 'mn-null'}">${esc(F.num(m.out_inventory_adj_kg))}</span>` },
          { key: 'out_other_kg', label: t('mm.m.other'), align: 'right', html: (m) => esc(F.num(m.out_other_kg)) },
          { key: 'in_kg', label: t('mm.m.in'), align: 'right', html: (m) => esc(F.num(m.in_kg)) },
        ] }),
        adj > 0 ? h('p.mn-small.mn-c-orange.mn-mt', t('mm.adjNote', { k: F.num(adj) })) : null));
    } else right.appendChild(UI.card({ title: t('mm.months'), icon: 'chart' }, h('p.mn-muted.mn-small', t('mm.noHistory')), UI.notLoaded()));
    if (lines.length) right.appendChild(UI.card({ title: t('mm.linesHere', { wo: s.batch ? s.batch.wo : App.meta.wo }), icon: 'list' },
      UI.table({ rows: lines, search: false, dense: true, rowKey: (l) => l.ref, maxHeight: 220, onRowClick: (l) => App.open('batch-lines', { q: l.ref }), columns: [
        { key: 'part_no', label: t('c.partNo'), html: (l) => `<span class="mn-pn">${esc(l.part_no)}</span>` }, { key: 'length_in', label: t('c.length'), align: 'right', html: (l) => esc(F.inch(l.length_in)) },
        { key: 'qty', label: t('c.qty'), align: 'right' }, { key: 'machine', label: t('c.machine'), html: (l) => UI.machineHtml(l.machine) }] })));
    return h('div.mn-detail-grid', left, right);
  }

  function stockTab(ctx) {
    const s = App.state;
    const st = (ctx.local.stock = ctx.local.stock || {});
    if (ctx.params && ctx.params.code && ctx.params !== ctx.local.lastParams) { ctx.local.lastParams = ctx.params; st.expanded = { [ctx.params.code]: true }; st.search = ctx.params.code; }
    const inBatch = {};
    for (const l of App.sel.lines()) inBatch[l.stock_code] = (inBatch[l.stock_code] || 0) + 1;
    const tbl = UI.table({
      rows: s.master.stockItems, state: st, rowKey: (it) => it.code, detail: stockDetail,
      filters: [{ key: 'm', label: t('c.machine'), options: App.MACHINE_IDS.map((x) => ({ value: x, label: x })), test: (it, v) => it.machines.includes(v) },
        { key: 'st', label: t('c.onHand'), options: [{ value: 'loaded', label: t('b.real') }, { value: 'nl', label: t('b.notLoaded') }], test: (it, v) => (v === 'loaded') === (it.on_hand_kg != null) }],
      columns: [
        { key: 'name', label: t('c.barProduct'), value: (it) => it.code + ' ' + it.name, html: (it) => `<span class="mn-code">${esc(it.code)}</span> <span class="mn-strong mn-trunc" style="max-width:215px" data-tip="${esc(it.name)}">${esc(it.name)}</span>` },
        { key: 'bar_length_m', label: t('mm.col.bar'), align: 'right', html: (it) => esc(F.m(it.bar_length_m)) },
        { key: 'kg_per_m', label: t('c.kgPerM'), align: 'right', html: (it) => esc(F.num(it.kg_per_m, 2)) },
        { key: 'machines', label: t('c.machines'), cls: 'mn-chips', value: (it) => it.machines.join(' '), html: (it) => it.machines.map(UI.machineHtml).join(' ') },
        { key: 'inb', label: t('c.lines'), tip: t('mm.col.batch'), align: 'right', value: (it) => inBatch[it.code] || 0, html: (it) => (inBatch[it.code] ? esc(inBatch[it.code]) : '<span class="mn-null">—</span>') },
        { key: 'on_hand_kg', label: t('c.onHand'), align: 'right', tip: App.SOURCES.stock.long(), html: (it) => (it.on_hand_kg == null ? UI.notLoaded().outerHTML : esc(F.num(it.on_hand_kg)) + ' kg <span class="mn-muted mn-smaller" data-tip="' + esc(t('mm.col.onhandBars')) + '">· ' + esc(F.num(it.on_hand_bars, 1)) + '</span>') },
        { key: 'spark', label: t('mm.col.spark'), sort: false, value: (it) => (it.monthly ? App.util.sum(it.monthly, (m) => m.out_kg) : null),
          html: (it) => (it.monthly && it.monthly.length ? UI.sparkline(it.monthly.map((m) => m.out_kg), { labels: it.monthly.map((m) => m.month), unit: 'kg', width: 66 }).outerHTML : '<span class="mn-null">—</span>') },
        { key: 'bars_per_bundle', label: t('mm.col.bundle'), align: 'right', search: false, html: (it) => editCell(it, 'bars_per_bundle', 1) },
        { key: 'min_remnant_in', label: t('mm.col.minRem'), tip: t('mm.col.minRem') + ' (in)', align: 'right', search: false, html: (it) => editCell(it, 'min_remnant_in', 1) },
        { key: 'trim_in', label: t('mm.col.trim'), tip: t('mm.col.trim') + ' (in)', align: 'right', search: false, html: (it) => editCell(it, 'trim_in', 0.0625) },
      ],
      searchExtra: (it) => it.profile_descs.join(' '),
      maxHeight: 'calc(100vh - 330px)',
    });
    tbl.addEventListener('change', (e) => {
      const inp = e.target.closest('input[data-action="edit"]'); if (!inp) return;
      const v = parseFloat(inp.value);
      if (!isFinite(v) || v < 0) { App.commit(); return; }
      if (App.setStockItemField(inp.dataset.code, inp.dataset.field, v, t('mm.reason'))) UI.notice(App.state.nest.result ? t('n.nestStale') : t('n.saved'), { tone: App.state.nest.result ? 'warning' : 'success' });
    });
    tbl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input[data-action="edit"]')) e.target.blur(); });
    return h('div', h('div.mn-legend-line', UI.assumed(), UI.edited(), h('span', t('mm.legend', { d: F.date(App.meta.stockDate) }))), tbl);
  }

  function aliasTab(ctx) {
    const s = App.state;
    const st = (ctx.local.alias = ctx.local.alias || {});
    return h('div', h('p.mn-muted.mn-small', t('mm.alias.sub')), UI.table({
      rows: s.master.stockItems, state: st, rowKey: (it) => it.code, sortKey: 'n', sortDir: -1,
      rowClass: (it) => (it.profile_descs.length > 1 ? 'is-warn' : ''),
      columns: [
        { key: 'code', label: t('c.code'), html: (it) => `<span class="mn-code">${esc(it.code)}</span>` },
        { key: 'name', label: 'Odoo', html: (it) => `<span class="mn-strong">${esc(it.name)}</span>` },
        { key: 'profile_descs', label: t('mm.alias.col'), value: (it) => it.profile_descs.join(' | '), html: (it) => it.profile_descs.map((p) => `<span class="mn-badge mod-gray">${esc(p)}</span>`).join(' ') },
        { key: 'n', label: '#', align: 'right', value: (it) => it.profile_descs.length, html: (it) => (it.profile_descs.length > 1 ? `<span class="mn-badge mod-orange">${it.profile_descs.length}</span>` : '1') },
        { key: 'machines', label: t('c.machines'), value: (it) => it.machines.join(' '), html: (it) => it.machines.map(UI.machineHtml).join(' ') },
        { key: 'line_count', label: t('c.lines'), align: 'right' },
      ],
      maxHeight: 'calc(100vh - 340px)',
    }));
  }

  function partsTab(ctx) {
    const s = App.state;
    const st = (ctx.local.parts = ctx.local.parts || {});
    const srcBadge = (p) => {
      const tone = p.machine_source === 'batch' ? 'green' : p.machine_source === 'done_mo' ? 'blue' : 'gray';
      return `<span class="mn-badge mod-${tone}"${p.machine_source === 'inferred_stock_item' ? ` data-tip="${esc(t('mm.src.inferred.tip'))}"` : ''}>${esc(t('mm.src.' + p.machine_source))}</span>`;
    };
    const stockOpts = s.master.stockItems.map((it) => ({ value: it.code, label: it.code + ' · ' + it.name }));
    return h('div', h('p.mn-muted.mn-small', t('mm.parts.sub', { n: F.int(s.master.parts.length) })), UI.table({
      rows: s.master.parts, state: st, rowKey: (p) => p.part_no, dense: true,
      filters: [
        { key: 'm', label: t('c.machine'), options: App.MACHINE_IDS.map((x) => ({ value: x, label: x })), test: (p, v) => p.machine === v },
        { key: 'b', label: t('mm.f.inBatch'), options: [{ value: 'y', label: t('c.yes') }, { value: 'n', label: t('c.no') }], test: (p, v) => (v === 'y') === !!p.in_batch },
        { key: 'd', label: t('mm.f.demand'), options: [{ value: 'y', label: t('mm.f.hasDemand') }, { value: 'n', label: t('mm.f.noDemand') }], test: (p, v) => (v === 'y') === (p.weekly_demand > 0) },
        { key: 's', label: t('c.barProduct'), options: stockOpts, test: (p, v) => p.stock_code === v },
      ],
      columns: [
        { key: 'part_no', label: t('c.partNo'), html: (p) => `<span class="mn-pn">${esc(p.part_no)}</span>` },
        { key: 'part_code', label: t('c.code'), html: (p) => `<span class="mn-code">${esc(p.part_code)}</span>` },
        { key: 'profile_desc', label: t('c.profile'), html: (p) => `<span class="mn-trunc" style="max-width:200px">${esc(p.profile_desc)}</span>` },
        { key: 'length_in', label: t('c.length'), align: 'right', html: (p) => esc(F.inch(p.length_in)) },
        { key: 'stock_code', label: t('c.barProduct'), html: (p) => `<span class="mn-code">${esc(p.stock_code)}</span>` },
        { key: 'machine', label: t('c.machine'), html: (p) => UI.machineHtml(p.machine) + ' ' + srcBadge(p) },
        { key: 'op2', label: t('c.op2'), value: (p) => (p.op2 || []).join(', '), html: (p) => `<span class="mn-muted mn-smaller">${esc((p.op2 || []).join(' · '))}</span>` },
        { key: 'in_batch', label: t('mm.col.batch'), align: 'center', value: (p) => (p.in_batch ? 1 : 0), html: (p) => (p.in_batch ? iconHtml('check', { cls: 'mn-c-green' }) : '') },
        { key: 'weekly_demand', label: t('c.weeklyDemand'), align: 'right', html: (p) => (p.weekly_demand > 0 ? esc(F.num(p.weekly_demand, 2)) : '<span class="mn-null">0</span>') },
        { key: 'done_qty_window', label: t('bl.doneWindow'), align: 'right' },
        { key: 'open_mo_count', label: t('mm.col.openMo'), align: 'right' },
        { key: 'bom_kg_per_piece', label: t('mm.col.bomKg'), align: 'right', html: (p) => esc(F.num(p.bom_kg_per_piece, 2)) },
        { key: 'on_hand', label: t('c.onHand'), sort: false, search: false, html: () => '<span class="mn-badge mod-notloaded">' + esc(t('b.notLoaded')) + '</span>' },
      ],
      searchExtra: (p) => p.name,
      maxHeight: 'calc(100vh - 340px)',
    }));
  }

  function render(el, ctx) {
    const loc = ctx.local;
    if (ctx.params && ctx.params.code && ctx.params !== loc.lastTabParams) { loc.lastTabParams = ctx.params; loc.tab = 'stock'; }
    loc.tab = loc.tab || 'stock';
    const s = App.state;
    const multi = s.master.stockItems.filter((x) => x.profile_descs.length > 1).length;
    const page = UI.page({ title: t('mm.title'), icon: 'package', sub: t('mm.sub'), badges: [UI.real('stock'), UI.real('bom')] });
    page.appendChild(UI.tabs({ active: loc.tab, onChange: (id) => { loc.tab = id; ctx.rerender(); }, tabs: [
      { id: 'stock', label: t('mm.tab.stock'), count: s.master.stockItems.length, icon: 'package' },
      { id: 'alias', label: t('mm.tab.alias'), count: multi, icon: 'tag' },
      { id: 'parts', label: t('mm.tab.parts'), count: F.int(s.master.parts.length), icon: 'scissors' },
    ] }));
    page.appendChild(loc.tab === 'stock' ? stockTab(ctx) : loc.tab === 'alias' ? aliasTab(ctx) : partsTab(ctx));
    page.appendChild(UI.provenance(['stock', 'bom', 'demand']));
    el.appendChild(page);
  }

  App.registerView({ id: 'material-master', title: 'mm.title', folder: 'master', order: 10, icon: 'package', roles: ['admin'], render });
})();
