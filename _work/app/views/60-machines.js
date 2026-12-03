/* ==========================================================================
   views/60-machines.js — Admin: kerf per machine, bundle capability, MAX_WEEKS_COVER,
   default trim, remnant aging, and the placeholder rules. Editable, audited, marks the
   nest stale (via App.set* actions).
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'mr.title': 'Machines & rules', 'mr.sub': 'Cutting rules from the plan (§3, §6, §8). Values are placeholders until the plant confirms them; every change is audited and makes the current nest out of date.',
      'mr.machines': 'Machines', 'mr.kerf': 'Kerf', 'mr.kerf.d': 'Material lost per cut. Added between pieces by the engine.',
      'mr.kerf.pe': 'Open item #1 — confirm kerf on the pendulum saw (assumed 1/8").', 'mr.kerf.sc': 'Plan §3: 1/8" (0.125) on the bandsaw.', 'mr.kerf.me': 'Plan §3: the ironworker shears, no kerf.',
      'mr.bundle': 'Bundle cutting', 'mr.bundle.d': 'Cuts a stack of bars with one identical pattern. Plan §6: bandsaw only; Pendulo and Metalera never bundle.',
      'mr.inBatch': '{l} lines · {p} pieces · {b} bar products in this batch', 'mr.rules': 'Planning rules',
      'mr.mwc': 'MAX_WEEKS_COVER', 'mr.mwc.d': 'Bundle only if the extra pieces leave at most this many weeks of cut-part stock; also the “quantity far above demand” warning. Open item #4.',
      'mr.mwc.now': '{n} lines are above it now', 'mr.defaultTrim': 'Default trim', 'mr.defaultTrim.d': 'Mill-end allowance reserved at the end of every bar. Applies to every bar product whose trim was not edited individually ({n} of {m}).',
      'mr.aging': 'Remnant aging', 'mr.aging.d': 'Remnants older than this appear on the aging report so planning can force them into the next batch (plan §8).',
      'mr.minRem': 'Minimum usable remnant', 'mr.minRem.d': 'Seeded per bar product: {h}" if kg/m ≥ {k}, else {l}". Shorter leftovers are scrap. Edit per bar product in the material master (open item #3).',
      'mr.bpb': 'Bars per bundle', 'mr.bpb.d': 'Seeded per bar product: {h} if kg/m ≥ {k}, else {l}. Real values per stock item still to come from the warehouse (open item #2).',
      'mr.solver': 'Solver time limit', 'mr.solver.d': 'The in-browser engine stops improving after this and keeps the best plan found.', 'mr.openMaster': 'Open material master',
      'mr.reason': 'Machines & rules edit', 'mr.weeks': 'weeks', 'mr.unit.in': 'in', 'mr.unit.ms': 'ms', 'mr.readonly': 'read-only here',
      'mr.prefer': 'Stock length preference', 'mr.prefer.d': 'When 20\' and 40\' stock of the same profile both exist, let the optimiser choose by yield (open item #5).',
    },
    es: {
      'mr.title': 'Máquinas y reglas', 'mr.sub': 'Reglas de corte del plan (§3, §6, §8). Son valores provisionales hasta que planta los confirme; cada cambio queda en bitácora y desactualiza el nesting.',
      'mr.machines': 'Máquinas', 'mr.kerf': 'Kerf', 'mr.kerf.d': 'Material que se pierde en cada corte. El motor lo agrega entre piezas.',
      'mr.kerf.pe': 'Pendiente #1 — confirmar kerf del péndulo (se supone 1/8").', 'mr.kerf.sc': 'Plan §3: 1/8" (0.125) en la sierra cinta.', 'mr.kerf.me': 'Plan §3: la metalera cizalla, sin kerf.',
      'mr.bundle': 'Corte en paquete', 'mr.bundle.d': 'Corta un paquete de barras con un mismo patrón. Plan §6: solo sierra cinta; Péndulo y Metalera nunca.',
      'mr.inBatch': '{l} líneas · {p} piezas · {b} productos barra en este lote', 'mr.rules': 'Reglas de planeación',
      'mr.mwc': 'MAX_WEEKS_COVER', 'mr.mwc.d': 'Paquete solo si las piezas extra dejan a lo más estas semanas de inventario; también la advertencia de “cantidad muy arriba de la demanda”. Pendiente #4.',
      'mr.mwc.now': '{n} líneas lo rebasan ahora', 'mr.defaultTrim': 'Despunte por omisión', 'mr.defaultTrim.d': 'Margen reservado al final de cada barra. Aplica a los productos cuyo despunte no se editó individualmente ({n} de {m}).',
      'mr.aging': 'Antigüedad de remanentes', 'mr.aging.d': 'Los remanentes más viejos aparecen en el reporte de antigüedad para forzarlos al siguiente lote (plan §8).',
      'mr.minRem': 'Remanente mínimo útil', 'mr.minRem.d': 'Valor inicial por producto: {h}" si kg/m ≥ {k}, si no {l}". Sobrantes más cortos son desperdicio. Se edita por producto en el maestro (pendiente #3).',
      'mr.bpb': 'Barras por paquete', 'mr.bpb.d': 'Valor inicial por producto: {h} si kg/m ≥ {k}, si no {l}. Los valores reales por producto vienen del almacén (pendiente #2).',
      'mr.solver': 'Tiempo límite del optimizador', 'mr.solver.d': 'El motor en el navegador deja de mejorar después de esto y conserva el mejor plan.', 'mr.openMaster': 'Abrir maestro de materiales',
      'mr.reason': 'Edición en máquinas y reglas', 'mr.weeks': 'semanas', 'mr.unit.in': 'pulg', 'mr.unit.ms': 'ms', 'mr.readonly': 'solo lectura aquí',
      'mr.prefer': 'Preferencia de largo de barra', 'mr.prefer.d': 'Si existen barras de 20\' y 40\' del mismo perfil, el optimizador elige por rendimiento (pendiente #5).',
    },
  });

  function tagFor(obj, key) {
    if (obj.assumed && obj.assumed[key]) return UI.assumed();
    if (obj.edited && obj.edited[key]) return UI.edited(obj.edited[key]);
    return null;
  }
  function savedNotice() { UI.notice(App.state.nest.result ? t('n.nestStale') : t('n.saved'), { tone: App.state.nest.result ? 'warning' : 'success' }); }
  function setting(name, desc, control, tag, extra) {
    return h('div.setting-item.mn-setting', h('div.setting-item-info', h('div.setting-item-name', name, tag ? h('span.mn-setting-tag', tag) : null), h('div.setting-item-description', desc), extra || null),
      h('div.setting-item-control', control));
  }

  /** Obsidian 1.15 settings group: optional heading + rounded .setting-items block */
  function group(title, desc, ...items) {
    return h('div.setting-group.mn-setting-group', title ? h('div.setting-item.setting-item-heading', h('div.setting-item-info', h('div.setting-item-name', title), desc ? h('div.setting-item-description', desc) : null)) : null,
      h('div.setting-items', items));
  }

  function render(el, ctx) {
    const s = App.state;
    const T = App.sel.totals();
    const page = UI.page({ title: t('mr.title'), icon: 'sliders', sub: t('mr.sub'), badges: [UI.badge(t('src.plan'), 'gray')] });
    page.appendChild(UI.section(t('mr.machines')));
    const grid = h('div.mn-grid-3');
    for (const m of s.master.machines) {
      const bm = T.byMachine[m.id];
      const note = { 'SIERRA CINTA': 'mr.kerf.sc', PENDULO: 'mr.kerf.pe', METALERA: 'mr.kerf.me' }[m.id];
      grid.appendChild(group(h('span.mn-row', UI.machine(m.id), h('span', m['name_' + s.lang])), s.imported ? t('mr.inBatch', { l: bm.lines, p: F.int(bm.pieces), b: bm.stock.size }) : null,
        setting(t('mr.kerf'), t('mr.kerf.d'), UI.numInput({ value: m.kerf_in, step: 0.0625, min: 0, max: 1, width: 80, unit: '"', onCommit: (v) => { if (App.setMachineField(m.id, 'kerf_in', v, t('mr.reason'))) savedNotice(); } }),
          tagFor(m, 'kerf_in'), h('div.setting-item-description.mn-note', t(note) + ' · ' + F.inch(m.kerf_in))),
        setting(t('mr.bundle'), t('mr.bundle.d'), UI.toggle(m.bundle_capable, (v) => { if (App.setMachineField(m.id, 'bundle_capable', v, t('mr.reason'))) savedNotice(); }), tagFor(m, 'bundle_capable'))));
    }
    page.appendChild(grid);

    page.appendChild(UI.section(t('mr.rules')));
    const st = s.settings;
    const over = App.sel.lines().filter((l) => l.weekly_demand > 0 && App.sel.weeksCover(l) > st.max_weeks_cover).length;
    const followers = s.master.stockItems.filter((it) => !it.edited.trim_in).length;
    const r = st.rules;
    const rules = group(null, null,
      setting(t('mr.mwc'), t('mr.mwc.d'), UI.numInput({ value: st.max_weeks_cover, step: 0.5, min: 0, max: 52, width: 80, unit: t('mr.weeks'), onCommit: (v) => { if (App.setSetting('max_weeks_cover', v, t('mr.reason'))) savedNotice(); } }),
        tagFor(st, 'max_weeks_cover'), s.imported ? h('div.setting-item-description.mn-note', h('a.mn-link', { href: '#', onclick: (e) => { e.preventDefault(); App.open('batch-lines', { flag: 'over' }); } }, t('mr.mwc.now', { n: over }))) : null),
      setting(t('mr.defaultTrim'), t('mr.defaultTrim.d', { n: followers, m: s.master.stockItems.length }), UI.numInput({ value: st.default_trim_in, step: 0.0625, min: 0, max: 6, width: 80, unit: '"', onCommit: (v) => { if (App.setSetting('default_trim_in', v, t('mr.reason'))) savedNotice(); } }), tagFor(st, 'default_trim_in')),
      setting(t('mr.aging'), t('mr.aging.d'), UI.numInput({ value: st.remnant_aging_weeks, step: 1, min: 1, max: 52, width: 80, unit: t('mr.weeks'), onCommit: (v) => { if (App.setSetting('remnant_aging_weeks', v, t('mr.reason'))) savedNotice(); } }), tagFor(st, 'remnant_aging_weeks')),
      setting(t('mr.minRem'), t('mr.minRem.d', { h: r.remnant_heavy_in, l: r.remnant_light_in, k: r.heavy_kg_per_m }), UI.button(t('mr.openMaster'), { small: true, icon: 'package', onClick: () => App.open('material-master') }), UI.assumed()),
      setting(t('mr.bpb'), t('mr.bpb.d', { h: r.bundle_heavy, l: r.bundle_light, k: r.heavy_kg_per_m }), UI.button(t('mr.openMaster'), { small: true, icon: 'package', onClick: () => App.open('material-master') }), UI.assumed()),
      setting(t('mr.prefer'), t('mr.prefer.d'), h('span.mn-muted.mn-small', t('mr.readonly')), UI.assumed()),
      setting(t('mr.solver'), t('mr.solver.d'), h('span.mn-num.mn-strong', F.int(st.time_limit_ms) + ' ' + t('mr.unit.ms')), null));
    rules.classList.add('mn-rules');
    page.appendChild(rules);
    page.appendChild(UI.provenance(['plan']));
    el.appendChild(page);
    void ctx;
  }

  App.registerView({ id: 'machines', title: 'mr.title', folder: 'master', order: 20, icon: 'sliders', roles: ['admin'], render });
})();
