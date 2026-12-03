/* ==========================================================================
   views/30-batch-lines.js — all 257 batch lines: search, filters (machine, bar product,
   family, flags), row detail with the raw Excel row, planner edits (planned qty, machine)
   and a single-part bar illustration. App.open('batch-lines', {machine|stock|q}) pre-filters.
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'bl.title': 'Batch lines', 'bl.sub': '{n} lines of WO {wo} as imported from Odoo, with weekly demand and bar product. Click a line for details and planner edits.',
      'bl.f.flags': 'Flag', 'bl.f.held': 'Held (no machine)', 'bl.f.over': 'Above MAX_WEEKS_COVER', 'bl.f.nodemand': 'No demand history', 'bl.f.nocda': 'Missing C.D.A.', 'bl.f.edited': 'Edited by planner',
      'bl.excelRow': 'Excel row {n}', 'bl.edit': 'Planner edits', 'bl.qtyPlanned': 'Planned quantity', 'bl.qtyPlanned.d': 'More than the WO quantity becomes overproduction; less needs a reason.',
      'bl.machine': 'Cutting machine', 'bl.machine.d': 'From “Nombre de Operaciones”. Lines without one are held out of nesting.',
      'bl.illus': 'Illustration — only this part on one bar', 'bl.illus.d': '{n} pieces per bar with kerf {k} and trim {tr} (assumed values). The real nest mixes parts of the same bar product.',
      'bl.illus.none': 'The piece is longer than the usable bar ({u}).', 'bl.lowerQty': 'Reduce below the WO quantity', 'bl.lowerQty.body': 'Planned {a} is below the WO quantity {b}. Give a reason for the audit log.',
      'bl.reason.planner': 'Planner edit on Batch lines', 'bl.weeks.tip': 'Planned quantity ÷ weekly demand. Above MAX_WEEKS_COVER ({m}) is flagged.',
      'bl.footer': '{l} lines · {p} pieces · {k} theoretical · {o} Odoo component', 'bl.doneWindow': 'Done in window', 'bl.mos': 'done MOs', 'bl.bomKg': 'Odoo BOM kg / piece', 'bl.theoPc': 'Theoretical kg / piece',
      'bl.leftover': 'leftover', 'bl.qty.tip': 'Cantidad a producir (WO). An arrow shows the planner’s planned quantity.', 'bl.ops': 'Operations (Excel)', 'bl.moState': 'MO state',
    },
    es: {
      'bl.title': 'Líneas del lote', 'bl.sub': '{n} líneas de la OT {wo} tal como vienen de Odoo, con demanda semanal y producto barra. Clic en una línea para ver detalle y ajustes.',
      'bl.f.flags': 'Marca', 'bl.f.held': 'Retenida (sin máquina)', 'bl.f.over': 'Arriba de MAX_WEEKS_COVER', 'bl.f.nodemand': 'Sin historial de demanda', 'bl.f.nocda': 'Sin C.D.A.', 'bl.f.edited': 'Editada por planeación',
      'bl.excelRow': 'Fila {n} del Excel', 'bl.edit': 'Ajustes de planeación', 'bl.qtyPlanned': 'Cantidad planeada', 'bl.qtyPlanned.d': 'Más que la OT es sobreproducción; menos requiere motivo.',
      'bl.machine': 'Máquina de corte', 'bl.machine.d': 'De “Nombre de Operaciones”. Las líneas sin máquina quedan fuera del nesting.',
      'bl.illus': 'Ilustración — solo esta pieza en una barra', 'bl.illus.d': '{n} piezas por barra con kerf {k} y despunte {tr} (valores supuestos). El nesting real mezcla piezas del mismo producto barra.',
      'bl.illus.none': 'La pieza es más larga que la barra útil ({u}).', 'bl.lowerQty': 'Bajar de la cantidad de la OT', 'bl.lowerQty.body': 'Planeado {a} es menor que la cantidad de la OT {b}. Da un motivo para la bitácora.',
      'bl.reason.planner': 'Ajuste de planeación en Líneas del lote', 'bl.weeks.tip': 'Cantidad planeada ÷ demanda semanal. Arriba de MAX_WEEKS_COVER ({m}) se marca.',
      'bl.footer': '{l} líneas · {p} piezas · {k} teórico · {o} componente Odoo', 'bl.doneWindow': 'Terminado en ventana', 'bl.mos': 'OF terminadas', 'bl.bomKg': 'kg LdM Odoo / pieza', 'bl.theoPc': 'kg teórico / pieza',
      'bl.leftover': 'sobrante', 'bl.qty.tip': 'Cantidad a producir (OT). La flecha muestra la cantidad planeada.', 'bl.ops': 'Operaciones (Excel)', 'bl.moState': 'Estado OF',
    },
  });

  /** Single-part pattern for the illustration (not the engine). */
  function singlePartSpec(l, it, m) {
    const L = it.bar_length_in, tr = it.trim_in, k = m ? m.kerf_in : 0;
    const usable = L - tr;
    const n = Math.max(0, Math.floor((usable + k) / (l.length_in + k)));
    const segs = [];
    let x = 0;
    for (let i = 0; i < n; i++) {
      segs.push({ type: 'cut', start_in: x, length_in: l.length_in, label: l.part_no, sublabel: F.inch(l.length_in) + (l.cda ? ' · ' + l.cda : ''), tone: 0 });
      x += l.length_in;
      if (k > 0 && x + k <= usable + 1e-9) { segs.push({ type: 'kerf', start_in: x, length_in: k }); x += k; }
    }
    const left = usable - x;
    if (left > 0.01) segs.push({ type: left >= it.min_remnant_in ? 'leftover' : 'scrap', start_in: x, length_in: left, label: F.inch(left), sublabel: left >= it.min_remnant_in ? t('bar.leftover') : t('bar.scrap') });
    segs.push({ type: 'trim', start_in: usable, length_in: tr });
    return { n, spec: { length_in: L, title: it.code + '  ' + it.name, subtitle: F.inch(L) + ' · ' + F.m(it.bar_length_m), segments: segs } };
  }
  App.singlePartSpec = singlePartSpec;

  async function commitQty(l, v) {
    let reason = t('bl.reason.planner');
    if (v < l.qty) {
      const r = await UI.ask({ title: t('bl.lowerQty'), body: t('bl.lowerQty.body', { a: v, b: l.qty }), required: true });
      if (r == null) { App.commit(); return; }
      reason = r;
    }
    App.setLineField(l.ref, 'qty_planned', v, reason);
    UI.notice(t('n.saved'), { tone: 'success' });
  }

  function detail(l) {
    const s = App.state;
    const it = App.sel.stockItem(l.stock_code);
    const m = l.machine ? App.sel.machine(l.machine) : null;
    const ex = App.DATA.excel;
    const exIdx = ex ? ex.rows.findIndex((r) => r[2] === l.ref) : -1;
    const left = h('div.mn-stack', UI.kv([
      [t('c.partNo'), [h('span.mn-strong', l.part_no), h('span.mn-code', l.ref)]], [t('c.profile'), l.profile_desc], [t('c.length'), F.inch(l.length_in) + '  (' + F.inchDec(l.length_in, 3) + ')'],
      [t('c.barProduct'), [h('span.mn-code', l.stock_code), ' ', l.stock_name]], [t('c.barLength'), F.m(l.bar_length_m) + ' · ' + F.inch(it.bar_length_in)],
      [t('bl.ops'), l.operations.join(', ')], [t('c.op2'), l.op2.length ? l.op2.join(', ') : '—'], [t('c.cda'), l.cda || UI.badge(t('xl.flag.cda'), 'orange')],
      [t('c.weeklyDemand'), l.weekly_demand > 0 ? [F.num(l.weekly_demand, 2) + ' ' + t('c.pcs'), UI.real('demand')] : UI.badge(t('bl.f.nodemand'), 'blue')],
      [t('bl.doneWindow'), F.int(l.done_qty_window) + ' ' + t('c.pcs') + ' · ' + l.done_mo_count + ' ' + t('bl.mos')],
      [t('bl.theoPc'), F.kg(l.theoretical_kg / l.qty, 2)], [t('bl.bomKg'), l.bom_kg_per_piece != null ? F.kg(l.bom_kg_per_piece, 2) : UI.notLoaded()],
      [t('c.wo'), l.work_order ? l.work_order + ' · ' + (l.mo_state || '') : UI.badge('—', 'gray')],
      [t('c.onHand'), UI.notLoaded()],
    ]));
    if (exIdx >= 0) left.appendChild(h('div.mn-xlrow', h('div.mn-xlrow-title', icon('file-spreadsheet'), t('bl.excelRow', { n: exIdx + 2 })),
      h('div.mn-xlrow-grid', ex.headers.map((hd, i) => [h('div.mn-xlrow-k', hd), h('div.mn-xlrow-v', ex.rows[exIdx][i] == null ? '' : String(ex.rows[exIdx][i]))]))));

    // edits
    const machOpts = [{ value: '', label: '— ' + t('c.unassigned') }].concat(App.MACHINE_IDS.map((x) => ({ value: x, label: x })));
    const edits = UI.card({ title: t('bl.edit'), icon: 'pencil' },
      h('div.setting-item', h('div.setting-item-info', h('div.setting-item-name', t('bl.qtyPlanned')), h('div.setting-item-description', t('bl.qtyPlanned.d'))),
        h('div.setting-item-control', UI.numInput({ value: l.qty_planned, min: 0, step: 1, width: 90, onCommit: (v) => commitQty(l, Math.round(v)) }),
          l.qty_planned !== l.qty ? UI.edited() : null)),
      h('div.setting-item', h('div.setting-item-info', h('div.setting-item-name', t('bl.machine')), h('div.setting-item-description', t('bl.machine.d'))),
        h('div.setting-item-control', l.raw_machine ? UI.machine(l.machine) : UI.select({ options: machOpts, value: l.machine || '', onChange: (v) => { App.assignMachine(l.ref, v || null, t('bl.reason.planner')); UI.notice(t('n.saved'), { tone: 'success' }); } }),
          l.machine_source === 'assigned' ? UI.edited() : null)));

    const right = h('div.mn-stack', edits);
    if (it) {
      const sp = singlePartSpec(l, it, m || App.sel.machine(App.dq.suggestMachine(l) ? App.dq.suggestMachine(l).machine : 'SIERRA CINTA'));
      right.appendChild(UI.card({ title: t('bl.illus'), icon: 'ruler', sub: sp.n ? t('bl.illus.d', { n: sp.n, k: F.inch((m || {}).kerf_in || 0), tr: F.inch(it.trim_in) }) : t('bl.illus.none', { u: F.inch(it.bar_length_in - it.trim_in) }), actions: [UI.assumed()] },
        UI.barSvg(sp.spec, { size: 'normal' })));
    }
    void s;
    return h('div.mn-detail-grid', left, right);
  }

  function render(el, ctx) {
    const s = App.state;
    const L = App.sel.lines();
    const st = (ctx.local.table = ctx.local.table || { filters: {} });
    if (ctx.params && ctx.params !== ctx.local.lastParams) {
      ctx.local.lastParams = ctx.params;
      st.filters = {}; st.search = '';
      if (ctx.params.machine) st.filters.machine = ctx.params.machine;
      if (ctx.params.stock) st.filters.stock = ctx.params.stock;
      if (ctx.params.q) st.search = ctx.params.q;
      if (ctx.params.flag) st.filters.flag = ctx.params.flag;
    }
    const mwc = s.settings.max_weeks_cover;
    const stockOpts = Array.from(new Set(L.map((l) => l.stock_code))).sort().map((c) => ({ value: c, label: c + ' · ' + App.idx.stockByCode[c].name }));
    const fams = Array.from(new Set(L.map((l) => App.util.family(l.part_no)))).sort();
    const page = UI.page({ title: t('bl.title'), icon: 'list', sub: t('bl.sub', { n: L.length, wo: s.batch.wo }), badges: [UI.real('excel'), UI.real('demand')] });
    const tbl = UI.table({
      rows: L, state: st, rowKey: (l) => l.ref, detail,
      rowClass: (l) => (!l.machine ? 'is-bad' : (l.qty_planned !== l.qty || l.machine_source === 'assigned') ? 'is-ok' : ''),
      filters: [
        { key: 'machine', label: t('c.machine'), options: App.MACHINE_IDS.map((x) => ({ value: x, label: x })).concat([{ value: '__none', label: t('c.unassigned') }]), test: (l, v) => (v === '__none' ? !l.machine : l.machine === v) },
        { key: 'stock', label: t('c.barProduct'), options: stockOpts, test: (l, v) => l.stock_code === v },
        { key: 'family', label: t('c.family'), options: fams.map((f) => ({ value: f, label: f })), test: (l, v) => App.util.family(l.part_no) === v },
        { key: 'flag', label: t('bl.f.flags'), options: [{ value: 'held', label: t('bl.f.held') }, { value: 'over', label: t('bl.f.over') }, { value: 'nod', label: t('bl.f.nodemand') }, { value: 'cda', label: t('bl.f.nocda') }, { value: 'edit', label: t('bl.f.edited') }],
          test: (l, v) => (v === 'held' ? !l.machine : v === 'over' ? App.sel.weeksCover(l) > mwc : v === 'nod' ? !(l.weekly_demand > 0) : v === 'cda' ? !l.cda : (l.qty_planned !== l.qty || l.machine_source === 'assigned')) },
      ],
      columns: [
        { key: 'part_no', label: t('c.partNo'), html: (l) => `<span class="mn-pn" data-tip="${esc(t('c.ref') + ' ' + l.ref)}">${esc(l.part_no)}</span>` },
        { key: 'profile_desc', label: t('c.profile'), html: (l) => `<span class="mn-trunc" style="max-width:150px" data-tip="${esc(l.profile_desc)}">${esc(l.profile_desc)}</span>` },
        { key: 'length_in', label: t('c.length'), align: 'right', html: (l) => esc(F.inch(l.length_in)) },
        { key: 'qty', label: t('c.qty'), align: 'right', tip: t('bl.qty.tip'), html: (l) => (l.qty_planned !== l.qty ? `<span class="mn-muted">${l.qty}</span> → <span class="mn-c-blue mn-strong" data-tip="${esc(t('c.qtyPlanned'))}">${l.qty_planned}</span>` : String(l.qty)) },
        { key: 'machine', label: t('c.machine'), html: (l) => UI.machineHtml(l.machine) },
        { key: 'op2', label: t('c.op2'), value: (l) => l.op2.join(', '), cls: 'mn-op2', html: (l) => (l.op2.length ? `<span class="mn-muted mn-smaller">${esc(l.op2.join(' · '))}</span>` : '') },
        { key: 'cda', label: t('c.cda'), html: (l) => (l.cda ? `<span class="mn-trunc" style="max-width:80px" data-tip="${esc(l.cda)}">${esc(l.cda)}</span>` : `<span class="mn-badge mod-orange">${esc(t('c.none'))}</span>`) },
        { key: 'stock_code', label: t('c.barProduct'), html: (l) => `<span class="mn-code" data-tip="${esc(l.stock_name)}">${esc(l.stock_code)}</span>` },
        { key: 'weekly_demand', label: t('c.weeklyDemand'), align: 'right', html: (l) => (l.weekly_demand > 0 ? esc(F.num(l.weekly_demand, 1)) : '<span class="mn-null">0</span>') },
        { key: 'weeks', label: t('w.weeks'), tip: t('bl.weeks.tip', { m: mwc }), align: 'right', value: (l) => App.sel.weeksCover(l), html: (l) => { const w = App.sel.weeksCover(l); return w == null ? '<span class="mn-null">—</span>' : `<span class="${w > mwc ? 'mn-c-orange mn-strong' : 'mn-muted'}">${esc(F.num(w, 1))}</span>`; } },
        { key: 'theoretical_kg', label: t('c.theoKg'), align: 'right', html: (l) => esc(F.num(l.theoretical_kg, 1)) },
      ],
      searchExtra: (l) => l.ref + ' ' + l.stock_name + ' ' + l.product_name,
      maxHeight: 'calc(100vh - 290px)',
      footer: (vis) => h('span', t('bl.footer', { l: F.int(vis.length), p: F.int(App.util.sum(vis, (l) => l.qty)), k: F.kg(App.util.sum(vis, (l) => l.theoretical_kg)), o: F.kg(App.util.sum(vis, (l) => l.component_kg)) })),
    });
    page.appendChild(tbl);
    el.appendChild(page);
  }

  App.registerView({ id: 'batch-lines', title: 'bl.title', folder: 'batch', order: 20, icon: 'list', roles: ['planning'], requires: 'batch', render });
})();
