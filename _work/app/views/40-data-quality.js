/* ==========================================================================
   views/40-data-quality.js — plan §14 checks on the real batch (App.dq.run()).
   Each check: severity, count, whether it blocks nesting, expandable real rows.
   Lines without a cutting machine get a one-click majority-machine suggestion (audited).
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'dq.title': 'Data quality', 'dq.sub': 'Checks run on the imported batch before nesting (plan §14). Every row below is real data from the Odoo export and the n8n snapshots.',
      'dq.canRun': '{a} of {b} lines go into nesting', 'dq.canRun.held': '{n} lines are held out until a cutting machine is assigned below.', 'dq.canRun.ok': 'No line is held out of nesting.',
      'dq.blocks.nesting': 'Blocks nesting', 'dq.blocks.lines': 'Holds these lines', 'dq.blocks.no': 'Does not block', 'dq.passed': 'Passed', 'dq.resolved': '{n} resolved',
      'dq.sum.blocking': 'Blocking', 'dq.sum.warnings': 'Warnings', 'dq.sum.info': 'Info', 'dq.sum.passed': 'Checks passed', 'dq.sum.held': 'Lines held',
      'dq.no_machine.title': 'Lines without a cutting machine', 'dq.no_machine.desc': '“Nombre de Operaciones” only says SOLDADURA, so the line has no saw. It is held out of nesting until the planner assigns a machine. Suggestion = the machine used by most other lines of the same bar product.',
      'dq.too_long.title': 'Piece longer than the usable bar', 'dq.too_long.desc': 'Length is more than bar length minus trim. The engine flags these as errors (plan §7.1). Depends on the assumed trim.',
      'dq.master_missing.title': 'Missing master data', 'dq.master_missing.desc': 'A bar product without kg/m, bar length, bars per bundle, minimum remnant or trim blocks nesting for that bar product (plan §14.7).',
      'dq.missing_cda.title': 'Missing C.D.A.', 'dq.missing_cda.desc': 'Empty “Producto/Código de Almacén”. Operators write the C.D.A. on every part.',
      'dq.over_demand.title': 'Quantity far above demand', 'dq.over_demand.desc': 'Planned quantity ÷ weekly demand is above MAX_WEEKS_COVER ({m} weeks). Check the Odoo reorder rule (plan §14.5).',
      'dq.shortage.title': 'Bar shortage vs on-hand stock', 'dq.shortage.desc': 'Total length ÷ bar length (a lower bound) is more than the bars on hand in Odoo on {d}. Only bar products with stock loaded are checked.',
      'dq.profile_two.title': 'One profile text, two bar products', 'dq.profile_two.desc': 'The same cut-sheet profile maps to different Odoo bar products. Confirm which stock length is meant (plan §14.3).',
      'dq.kg_outlier.title': 'Odoo component kg vs theoretical', 'dq.kg_outlier.desc': 'Odoo’s BOM consumption differs from length × qty × kg/m by more than 15 %. This is the gap the app is meant to measure.',
      'dq.assumed.title': 'Assumed master data in use', 'dq.assumed.desc': 'Placeholders from the plan’s open items. Nesting runs with them, but results are only as good as these values.',
      'dq.stock_not_loaded.title': 'Raw stock not loaded', 'dq.stock_not_loaded.desc': 'These bar products are not in the purchasing mirror, so on-hand, incoming and 6-month movements are unknown (shown as “not loaded”, never 0).',
      'dq.no_demand.title': 'No demand history', 'dq.no_demand.desc': 'No done manufacturing order in the demand window (8–30 Nov). Cut the exact quantity; never bundle (plan §6 rule 1).',
      'dq.aliases.title': 'Alias names for the same bar product', 'dq.aliases.desc': 'Different cut-sheet profile texts point to one Odoo product. Kept as aliases in the material master.',
      'dq.no_wo.title': 'Lines not matched to a work order', 'dq.no_wo.desc': 'The MO dump did not contain these TK references; they belong to the same batch. Their BOM kg per piece is unknown.',
      'dq.fraction.title': 'Length written as a fraction', 'dq.fraction.desc': 'The product name carries the length as a fraction. Parsed correctly; listed for the record.',
      'dq.col.ops': 'Nombre de Operaciones', 'dq.col.suggest': 'Suggestion', 'dq.col.assign': 'Assign', 'dq.assign': 'Assign', 'dq.assignAll': 'Assign all suggestions ({n})',
      'dq.suggest': '{m} — {n} of {of} lines on this bar product', 'dq.suggest.item': '{m} — the bar product’s machine', 'dq.assigned': 'Assigned {m}', 'dq.undo': 'Undo',
      'dq.reason.suggest': 'Data quality: majority machine of bar product {code} ({n}/{of} lines)', 'dq.reason.manual': 'Data quality: machine chosen by planner', 'dq.reason.undo': 'Data quality: assignment undone',
      'dq.col.usable': 'Usable bar', 'dq.col.over': 'Over by', 'dq.col.missing': 'Missing', 'dq.col.ratio': 'Odoo ÷ theo.', 'dq.col.diff': 'Δ kg',
      'dq.col.needed': 'Bars needed ≥', 'dq.col.onhand': 'On hand', 'dq.col.gap': 'Short by', 'dq.col.incoming': 'Incoming kg', 'dq.col.codes': 'Bar products',
      'dq.col.fields': 'Assumed fields', 'dq.col.kind': 'Kind', 'dq.col.aliases': 'Profile texts (aliases)', 'dq.col.raw': 'Excel text', 'dq.col.parsed': 'Read as',
      'dq.kind.stock': 'Bar product', 'dq.kind.machine': 'Machine', 'dq.kind.setting': 'Setting', 'dq.edit': 'Edit', 'dq.expandAll': 'Expand all', 'dq.collapseAll': 'Collapse all',
      'dq.allAssigned': 'All {n} assigned.', 'dq.assignedShort': 'assigned', 'dq.other': 'Other…',
    },
    es: {
      'dq.title': 'Calidad de datos', 'dq.sub': 'Revisiones sobre el lote importado antes del nesting (plan §14). Cada fila es dato real del Excel de Odoo y de las instantáneas n8n.',
      'dq.canRun': '{a} de {b} líneas entran al nesting', 'dq.canRun.held': '{n} líneas quedan fuera hasta asignar máquina de corte abajo.', 'dq.canRun.ok': 'Ninguna línea queda fuera del nesting.',
      'dq.blocks.nesting': 'Bloquea nesting', 'dq.blocks.lines': 'Retiene estas líneas', 'dq.blocks.no': 'No bloquea', 'dq.passed': 'Sin hallazgos', 'dq.resolved': '{n} resueltas',
      'dq.sum.blocking': 'Bloqueos', 'dq.sum.warnings': 'Advertencias', 'dq.sum.info': 'Info', 'dq.sum.passed': 'Revisiones OK', 'dq.sum.held': 'Líneas retenidas',
      'dq.no_machine.title': 'Líneas sin máquina de corte', 'dq.no_machine.desc': '“Nombre de Operaciones” solo dice SOLDADURA: la línea no tiene sierra. Queda fuera del nesting hasta que planeación asigne máquina. Sugerencia = la máquina de la mayoría de las líneas del mismo producto barra.',
      'dq.too_long.title': 'Pieza más larga que la barra útil', 'dq.too_long.desc': 'El largo es mayor que la barra menos el despunte. El motor las marca como error (plan §7.1). Depende del despunte supuesto.',
      'dq.master_missing.title': 'Faltan datos maestros', 'dq.master_missing.desc': 'Un producto barra sin kg/m, largo, barras por paquete, remanente mínimo o despunte bloquea el nesting de ese producto (plan §14.7).',
      'dq.missing_cda.title': 'Falta C.D.A.', 'dq.missing_cda.desc': '“Producto/Código de Almacén” vacío. El operador escribe el C.D.A. en cada pieza.',
      'dq.over_demand.title': 'Cantidad muy arriba de la demanda', 'dq.over_demand.desc': 'Cantidad planeada ÷ demanda semanal es mayor que MAX_WEEKS_COVER ({m} semanas). Revisar la regla de reorden en Odoo (plan §14.5).',
      'dq.shortage.title': 'Faltante de barra vs existencia', 'dq.shortage.desc': 'Largo total ÷ largo de barra (mínimo) supera las barras en existencia en Odoo al {d}. Solo se revisan productos con inventario cargado.',
      'dq.profile_two.title': 'Un texto de perfil, dos productos barra', 'dq.profile_two.desc': 'El mismo perfil de la hoja de corte apunta a distintos productos barra en Odoo. Confirmar qué largo de barra aplica (plan §14.3).',
      'dq.kg_outlier.title': 'kg componente Odoo vs teórico', 'dq.kg_outlier.desc': 'El consumo de la LdM en Odoo difiere de largo × cant. × kg/m en más de 15 %. Es la brecha que la app debe medir.',
      'dq.assumed.title': 'Datos maestros supuestos en uso', 'dq.assumed.desc': 'Valores provisionales de los pendientes del plan. El nesting corre con ellos, pero el resultado depende de estos valores.',
      'dq.stock_not_loaded.title': 'Inventario de barra no cargado', 'dq.stock_not_loaded.desc': 'Estos productos no están en el espejo de compras: existencia, entradas y movimientos de 6 meses son desconocidos (se muestran “no cargado”, nunca 0).',
      'dq.no_demand.title': 'Sin historial de demanda', 'dq.no_demand.desc': 'Ninguna orden terminada en la ventana (8–30 nov). Cortar la cantidad exacta; nunca paquete (plan §6 regla 1).',
      'dq.aliases.title': 'Alias del mismo producto barra', 'dq.aliases.desc': 'Distintos textos de perfil apuntan a un solo producto de Odoo. Se guardan como alias en el maestro.',
      'dq.no_wo.title': 'Líneas sin orden de trabajo ligada', 'dq.no_wo.desc': 'La descarga de OF no tenía estas referencias TK; son del mismo lote. Su kg de LdM por pieza es desconocido.',
      'dq.fraction.title': 'Largo escrito como fracción', 'dq.fraction.desc': 'El nombre del producto trae el largo como fracción. Se leyó bien; queda registrado.',
      'dq.col.ops': 'Nombre de Operaciones', 'dq.col.suggest': 'Sugerencia', 'dq.col.assign': 'Asignar', 'dq.assign': 'Asignar', 'dq.assignAll': 'Asignar todas las sugerencias ({n})',
      'dq.suggest': '{m} — {n} de {of} líneas de este producto barra', 'dq.suggest.item': '{m} — máquina del producto barra', 'dq.assigned': 'Asignada {m}', 'dq.undo': 'Deshacer',
      'dq.reason.suggest': 'Calidad de datos: máquina mayoritaria del producto {code} ({n}/{of} líneas)', 'dq.reason.manual': 'Calidad de datos: máquina elegida por planeación', 'dq.reason.undo': 'Calidad de datos: asignación deshecha',
      'dq.col.usable': 'Barra útil', 'dq.col.over': 'Excede', 'dq.col.missing': 'Falta', 'dq.col.ratio': 'Odoo ÷ teórico', 'dq.col.diff': 'Δ kg',
      'dq.col.needed': 'Barras nec. ≥', 'dq.col.onhand': 'Existencia', 'dq.col.gap': 'Faltan', 'dq.col.incoming': 'kg por llegar', 'dq.col.codes': 'Productos barra',
      'dq.col.fields': 'Campos supuestos', 'dq.col.kind': 'Tipo', 'dq.col.aliases': 'Textos de perfil (alias)', 'dq.col.raw': 'Texto en Excel', 'dq.col.parsed': 'Se lee',
      'dq.kind.stock': 'Producto barra', 'dq.kind.machine': 'Máquina', 'dq.kind.setting': 'Ajuste', 'dq.edit': 'Editar', 'dq.expandAll': 'Expandir todo', 'dq.collapseAll': 'Contraer todo',
      'dq.allAssigned': '{n} asignadas.', 'dq.assignedShort': 'asignada', 'dq.other': 'Otra…',
    },
  });

  const FIELD_LABEL = () => ({ bars_per_bundle: t('mm.col.bundle'), min_remnant_in: t('mm.col.minRem'), trim_in: t('mm.col.trim'), kerf_in: 'kerf', max_weeks_cover: 'MAX_WEEKS_COVER', default_trim_in: t('mr.defaultTrim'), remnant_aging_weeks: t('mr.aging') });

  // ---- columns per check -------------------------------------------------------------
  const C = {
    ref: () => ({ key: 'ref', label: t('c.ref'), html: (l) => `<span class="mn-code">${esc(l.ref)}</span>` }),
    part: () => ({ key: 'part_no', label: t('c.partNo'), html: (l) => `<span class="mn-pn">${esc(l.part_no)}</span>` }),
    prof: () => ({ key: 'profile_desc', label: t('c.profile') }),
    len: () => ({ key: 'length_in', label: t('c.length'), align: 'right', html: (l) => esc(F.inch(l.length_in)) }),
    qty: () => ({ key: 'qty', label: t('c.qty'), align: 'right' }),
    mach: () => ({ key: 'machine', label: t('c.machine'), html: (l) => UI.machineHtml(l.machine) }),
    stock: () => ({ key: 'stock_code', label: t('c.barProduct'), value: (l) => l.stock_code + ' ' + l.stock_name, html: (l) => `<span class="mn-code">${esc(l.stock_code)}</span> <span class="mn-muted mn-trunc" style="max-width:200px">${esc(l.stock_name)}</span>` }),
    code: () => ({ key: 'code', label: t('c.code'), html: (r) => `<span class="mn-code">${esc(r.code)}</span>` }),
    name: () => ({ key: 'name', label: t('c.barProduct') }),
  };

  function columnsFor(id) {
    const s = App.state;
    switch (id) {
      case 'no_machine': return [C.ref(), C.part(), C.len(), C.qty(), { key: 'ops', label: t('dq.col.ops'), value: (l) => l.operations.join(', '), html: (l) => `<span class="mn-badge mod-orange">${esc(l.operations.join(', '))}</span>` },
        { key: 'stock_code', label: t('c.barProduct'), html: (l) => `<span class="mn-code">${esc(l.stock_code)}</span> <span class="mn-muted mn-trunc" style="max-width:170px">${esc(l.stock_name)}</span>` },
        { key: 'sugg', label: t('dq.col.suggest'), sort: false, html: (l) => {
          if (l.machine) return `${UI.machineHtml(l.machine)} <span class="mn-c-green mn-smaller">${esc(t('dq.assignedShort'))}</span>`;
          const sg = App.dq.suggestMachine(l);
          return sg ? `<span data-tip="${esc(sg.of ? t('dq.suggest', { m: sg.machine, n: sg.n, of: sg.of }) : t('dq.suggest.item', { m: sg.machine }))}">${UI.machineHtml(sg.machine)} <span class="mn-muted mn-smaller">${sg.of ? sg.n + '/' + sg.of : ''}</span></span>` : '—';
        } },
        { key: 'act', label: t('dq.col.assign'), sort: false, html: (l) => {
          if (l.machine) return `<button class="mn-btn-small mn-link-btn" data-action="undo" data-ref="${esc(l.ref)}">${esc(t('dq.undo'))}</button>`;
          const sg = App.dq.suggestMachine(l);
          const opts = App.MACHINE_IDS.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
          return `<span class="mn-row mn-nowrap">${sg ? `<button class="mod-cta mn-btn-small" data-action="assign" data-ref="${esc(l.ref)}" data-m="${esc(sg.machine)}">${esc(t('dq.assign'))}</button>` : ''}<select class="dropdown mn-filter mn-select-small" data-action="assign-select" data-ref="${esc(l.ref)}"><option value="">${esc(t('dq.other'))}</option>${opts}</select></span>`;
        } }];
      case 'too_long': return [C.ref(), C.part(), C.len(), C.stock(),
        { key: 'usable', label: t('dq.col.usable'), align: 'right', value: (l) => { const it = App.sel.stockItem(l.stock_code); return it.bar_length_in - it.trim_in; }, html: (l) => { const it = App.sel.stockItem(l.stock_code); return esc(F.inch(it.bar_length_in - it.trim_in)) + ' ' + (it.assumed.trim_in ? UI.assumed().outerHTML : ''); } },
        { key: 'over', label: t('dq.col.over'), align: 'right', value: (l) => { const it = App.sel.stockItem(l.stock_code); return l.length_in - (it.bar_length_in - it.trim_in); }, html: (l) => { const it = App.sel.stockItem(l.stock_code); return `<span class="mn-c-red">${esc(F.inchDec(l.length_in - (it.bar_length_in - it.trim_in), 3))}</span>`; } }];
      case 'master_missing': return [C.code(), C.name(), { key: 'm', label: t('dq.col.missing'), value: (it) => ['kg_per_m', 'bar_length_in', 'bars_per_bundle', 'min_remnant_in', 'trim_in'].filter((k) => it[k] == null || it[k] === 0).join(', ') }];
      case 'missing_cda': return [C.ref(), C.part(), C.prof(), C.len(), C.qty(), C.mach(), { key: 'cda', label: 'Producto/Código de Almacén', sort: false, html: () => `<span class="mn-badge mod-orange">${esc(t('c.none'))}</span>` }];
      case 'over_demand': return [C.ref(), C.part(), C.mach(), { key: 'qty_planned', label: t('c.qtyPlanned'), align: 'right' }, { key: 'weekly_demand', label: t('c.weeklyDemand'), align: 'right', html: (l) => esc(F.num(l.weekly_demand, 2)) },
        { key: 'w', label: t('c.weeksCover'), align: 'right', value: (l) => App.sel.weeksCover(l), html: (l) => { const w = App.sel.weeksCover(l); return `<span class="mn-c-orange mn-strong">${esc(F.weeks(w))}</span><span class="mn-cellbar" style="width:${Math.min(90, Math.round(w * 6))}px;background:var(--color-orange)"></span>`; } },
        { key: 'done_qty_window', label: t('bl.doneWindow'), align: 'right' }, { key: 'done_mo_count', label: t('bl.mos'), align: 'right' }];
      case 'shortage': return [C.code(), C.name(), { key: 'bars_needed', label: t('dq.col.needed'), align: 'right', html: (r) => esc(F.num(r.bars_needed, 1)) },
        { key: 'on_hand_bars', label: t('dq.col.onhand'), align: 'right', html: (r) => esc(F.num(r.on_hand_bars, 1)) + ' <span class="mn-muted mn-smaller">' + esc(t('c.bars')) + ' · ' + esc(F.kg(r.on_hand_kg)) + '</span>' },
        { key: 'gap', label: t('dq.col.gap'), align: 'right', html: (r) => `<span class="mn-c-orange mn-strong">${esc(F.num(r.gap, 1))}</span> <span class="mn-muted mn-smaller">${esc(t('c.bars'))}</span>` },
        { key: 'incoming_kg', label: t('dq.col.incoming'), align: 'right', html: (r) => (r.incoming_kg == null ? UI.notLoaded().outerHTML : esc(F.num(r.incoming_kg))) }];
      case 'profile_two': return [{ key: 'profile', label: t('c.profile'), html: (r) => `<span class="mn-strong">${esc(r.profile)}</span>` },
        { key: 'codes', label: t('dq.col.codes'), value: (r) => r.codes.join(' '), html: (r) => r.codes.map((c) => `<div><span class="mn-code">${esc(c)}</span> <span class="mn-muted">${esc(App.idx.stockByCode[c].name)}</span> <span class="mn-muted mn-smaller">· ${r.lines.filter((l) => l.stock_code === c).length} ${esc(t('c.lines').toLowerCase())}</span></div>`).join('') },
        { key: 'parts', label: t('c.parts'), value: (r) => r.lines.map((l) => l.part_no).join(', '), cls: 'mod-wrap', html: (r) => esc(r.lines.map((l) => l.part_no).join(', ')) }];
      case 'kg_outlier': return [C.ref(), C.part(), C.qty(), { key: 'theoretical_kg', label: t('c.theoKg'), align: 'right', html: (l) => esc(F.num(l.theoretical_kg, 2)) },
        { key: 'component_kg', label: t('c.odooKg'), align: 'right', html: (l) => esc(F.num(l.component_kg, 2)) },
        { key: 'ratio', label: t('dq.col.ratio'), align: 'right', value: (l) => l.component_kg / l.theoretical_kg, html: (l) => { const r = l.component_kg / l.theoretical_kg; return `<span class="${r > 1 ? 'mn-c-orange' : 'mn-c-blue'} mn-strong">${esc(F.num(r, 2))}×</span>`; } },
        { key: 'diff', label: t('dq.col.diff'), align: 'right', value: (l) => l.component_kg - l.theoretical_kg, html: (l) => esc((l.component_kg >= l.theoretical_kg ? '+' : '−') + F.num(Math.abs(l.component_kg - l.theoretical_kg), 1)) }, C.stock()];
      case 'assumed': return [{ key: 'kind', label: t('dq.col.kind'), value: (r) => t('dq.kind.' + r.kind) }, { key: 'code', label: t('c.code'), html: (r) => `<span class="mn-code">${esc(r.code)}</span>` },
        { key: 'name', label: t('c.name'), html: (r) => esc(r.kind === 'setting' ? (FIELD_LABEL()[r.code] || r.code) : r.name) },
        { key: 'fields', label: t('dq.col.fields'), value: (r) => r.fields.join(', '), html: (r) => r.fields.map((f) => `<span class="mn-badge mod-assumed">${esc(FIELD_LABEL()[f] || f)}</span>`).join(' ') },
        { key: 'go', label: '', sort: false, html: (r) => `<button class="mn-btn-small" data-action="open" data-view="${r.kind === 'stock' ? 'material-master' : 'machines'}" data-code="${esc(r.code)}">${esc(t('dq.edit'))}</button>` }];
      case 'stock_not_loaded': return [C.code(), C.name(), { key: 'line_count', label: t('c.lines'), align: 'right' }, { key: 'total_pieces', label: t('c.pieces'), align: 'right' },
        { key: 'total_theoretical_kg', label: t('c.theoKg'), align: 'right' }, { key: 'oh', label: t('c.onHand'), sort: false, html: () => UI.notLoaded().outerHTML }];
      case 'no_demand': return [C.ref(), C.part(), C.prof(), C.qty(), C.mach(), { key: 'done_mo_count', label: t('bl.mos'), align: 'right' }];
      case 'aliases': return [C.code(), C.name(), { key: 'profile_descs', label: t('dq.col.aliases'), value: (r) => r.profile_descs.join(' | '), html: (r) => r.profile_descs.map((p) => `<span class="mn-badge mod-gray">${esc(p)}</span>`).join(' ') }, { key: 'line_count', label: t('c.lines'), align: 'right' }];
      case 'no_wo': return [C.ref(), C.part(), C.prof(), C.qty(), C.mach(), C.stock()];
      case 'fraction': return [{ key: 'ref', label: t('c.ref'), html: (r) => `<span class="mn-code">${esc(r.ref)}</span>` }, { key: 'name', label: 'Producto/Nombre' },
        { key: 'raw', label: t('dq.col.raw'), html: (r) => `<span class="mn-mono">${esc(r.raw)}</span>` }, { key: 'parsed', label: t('dq.col.parsed'), align: 'right', value: (r) => r.line && r.line.length_in, html: (r) => esc(r.line ? F.inchDec(r.line.length_in, 3) : '—') }];
    }
    void s;
    return [];
  }
  const KEY = { no_machine: (l) => l.ref, too_long: (l) => l.ref, missing_cda: (l) => l.ref, over_demand: (l) => l.ref, kg_outlier: (l) => l.ref, no_demand: (l) => l.ref, no_wo: (l) => l.ref, fraction: (r) => r.ref,
    shortage: (r) => r.code, master_missing: (r) => r.code, stock_not_loaded: (r) => r.code, aliases: (r) => r.code, assumed: (r) => r.kind + r.code, profile_two: (r) => r.profile };

  function assign(ref, m, reason) { App.assignMachine(ref, m, reason); }

  function render(el, ctx) {
    const s = App.state;
    const checks = App.dq.run();
    const loc = ctx.local; loc.open = loc.open || { no_machine: true }; loc.tables = loc.tables || {};
    const nL = App.sel.lines().length, nN = App.sel.nestableLines().length;
    const blocking = checks.filter((c) => c.count && (c.sev === 'blocker' || c.sev === 'error')).length;
    const warns = checks.filter((c) => c.count && c.sev === 'warning').length;
    const infos = checks.filter((c) => c.count && c.sev === 'info').length;
    const passed = checks.filter((c) => !c.count).length;
    const page = UI.page({ title: t('dq.title'), icon: 'list-checks', sub: t('dq.sub'), badges: [UI.real('excel'), UI.real('stock')],
      actions: [UI.button(t('dq.expandAll'), { small: true, onClick: () => { checks.forEach((c) => { loc.open[c.id] = true; }); ctx.rerender(); } }),
        UI.button(t('dq.collapseAll'), { small: true, onClick: () => { loc.open = {}; ctx.rerender(); } })] });
    page.appendChild(UI.stats([
      { label: t('dq.sum.blocking'), value: blocking, tone: blocking ? 'red' : 'green', icon: 'x-circle' },
      { label: t('dq.sum.warnings'), value: warns, tone: warns ? 'orange' : null, icon: 'alert-triangle' },
      { label: t('dq.sum.info'), value: infos, tone: 'blue', icon: 'info' },
      { label: t('dq.sum.passed'), value: passed + ' / ' + checks.length, icon: 'check-circle', tone: 'green' },
      { label: t('dq.sum.held'), value: nL - nN, tone: nL - nN ? 'red' : 'green', icon: 'alert-circle', sub: t('dq.canRun', { a: nN, b: nL }) },
    ]));
    page.appendChild(h('div.mn-gap'));
    page.appendChild(UI.callout(nL - nN ? 'warning' : 'success', t('dq.canRun', { a: nN, b: nL }), nL - nN ? t('dq.canRun.held', { n: nL - nN }) : t('dq.canRun.ok')));

    const order = { blocker: 0, error: 1, warning: 2, info: 3 };
    const sorted = checks.slice().sort((a, b) => (!a.count) - (!b.count) || order[a.sev] - order[b.sev]);
    const list = h('div.mn-dq-list');
    for (const c of sorted) {
      const open = !!loc.open[c.id];
      const sevNode = c.count ? UI.sev(c.sev) : UI.badge(t('dq.passed'), 'green');
      const head = h('div.mn-dq-head', null,
        h('div.mn-dq-chev', icon(open ? 'chevron-down' : 'chevron-right')),
        sevNode,
        h('div.mn-dq-title', t('dq.' + c.id + '.title')),
        h('div.mn-dq-count' + (c.count ? '' : '.is-zero'), F.int(c.count)),
        c.resolved.length ? UI.badge(t('dq.resolved', { n: c.resolved.length }), 'green') : null,
        h('div.mn-spacer'),
        h('div.mn-dq-blocks.mod-' + c.blocks + (c.count ? '' : '.is-zero'), t('dq.blocks.' + c.blocks)));
      head.addEventListener('click', () => { loc.open[c.id] = !open; ctx.rerender(); });
      const card = h('div.mn-dq-card.mod-' + (c.count ? c.sev : 'ok') + (open ? '.is-open' : ''), head);
      if (open) {
        const body = h('div.mn-dq-body', h('p.mn-dq-desc', t('dq.' + c.id + '.desc', { m: s.settings.max_weeks_cover, d: F.date(App.meta.stockDate) })));
        if (c.id === 'no_machine' && c.count) {
          const sugg = c.rows.map((l) => [l, App.dq.suggestMachine(l)]).filter((x) => x[1]);
          body.appendChild(h('div.mn-row.mn-dq-actions', UI.button(t('dq.assignAll', { n: sugg.length }), { cta: true, icon: 'check', onClick: () => {
            App.mutate(() => { for (const [l, sg] of sugg) App.setLineField(l.ref, 'machine', sg.machine, t('dq.reason.suggest', { code: l.stock_code, n: sg.n, of: sg.of })); });
            UI.notice(t('dq.allAssigned', { n: sugg.length }), { tone: 'success' });
          } })));
        }
        const rows = c.id === 'no_machine' ? c.rows.concat(c.resolved) : c.rows;
        if (rows.length) {
          loc.tables[c.id] = loc.tables[c.id] || {};
          const tbl = UI.table({ rows, columns: columnsFor(c.id), rowKey: KEY[c.id], state: loc.tables[c.id], search: rows.length > 12, dense: true, maxHeight: 420,
            rowClass: c.id === 'no_machine' ? (l) => (l.machine ? 'is-ok' : 'is-bad') : null,
            detail: ['no_machine', 'too_long', 'missing_cda', 'over_demand', 'kg_outlier', 'no_demand', 'no_wo'].includes(c.id) ? null : null,
            onRowClick: (r) => { if (r.ref) App.open('batch-lines', { q: r.ref }); else if (r.code && c.id !== 'assumed') App.open('material-master', { code: r.code }); } });
          tbl.addEventListener('click', (e) => {
            const b = e.target.closest('[data-action]'); if (!b || b.tagName === 'SELECT') return;
            e.stopPropagation();
            const a = b.dataset.action;
            if (a === 'assign') { const l = App.sel.line(b.dataset.ref); const sg = App.dq.suggestMachine(l); assign(l.ref, b.dataset.m, t('dq.reason.suggest', { code: l.stock_code, n: sg ? sg.n : 0, of: sg ? sg.of : 0 })); UI.notice(t('n.saved'), { tone: 'success' }); }
            if (a === 'undo') assign(b.dataset.ref, null, t('dq.reason.undo'));
            if (a === 'open') App.open(b.dataset.view, { code: b.dataset.code });
          });
          tbl.addEventListener('change', (e) => {
            const sel = e.target.closest('select[data-action="assign-select"]'); if (!sel || !sel.value) return;
            assign(sel.dataset.ref, sel.value, t('dq.reason.manual')); UI.notice(t('n.saved'), { tone: 'success' });
          });
          body.appendChild(tbl);
        }
        card.appendChild(body);
      }
      list.appendChild(card);
    }
    page.appendChild(list);
    page.appendChild(UI.provenance(['excel', 'stock', 'demand', 'bom']));
    el.appendChild(page);
  }

  App.registerView({ id: 'data-quality', title: 'dq.title', folder: 'batch', order: 30, icon: 'list-checks', roles: ['planning'], requires: 'batch', render });
})();
