/* ==========================================================================
   views/20-batch-overview.js — WO overview: status stepper, headline real numbers,
   per-machine split, what to do next. Also exposes:
     App.nextActions() -> [{ id, label, icon, enabled, tip, run() }]  status buttons (run nesting,
                          approve, release, start cutting, close) — reuse them on other pages.
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'ov.title': 'Batch overview', 'ov.sub': 'Odoo work order {wo} · MO date {d} · imported {at} by {u}',
      'ov.stat.lines.sub': '{a} matched to WO {wo} · {b} same batch, WO not in dump', 'ov.stat.pieces.sub': 'Σ “Cantidad a producir”',
      'ov.stat.theo.sub': 'Σ length × qty × kg/m', 'ov.stat.odoo.sub': '{p} vs theoretical — what Odoo’s BOM consumes today',
      'ov.stat.bars': 'Bar products', 'ov.stat.bars.sub': '{a} with stock loaded · {b} not loaded', 'ov.stat.held': 'Held lines', 'ov.stat.held.sub': 'no cutting machine — assign on Data quality',
      'ov.stat.held.ok': 'all lines have a machine',
      'ov.byMachine': 'By machine', 'ov.byMachine.sub': 'Lines with no cutting machine are held out of nesting until the planner assigns one.',
      'ov.col.share': 'Share of kg', 'ov.col.delta': 'Odoo vs theo.', 'ov.heldRow': 'No cutting machine (held)',
      'ov.next': 'What to do next', 'ov.n.import': 'Batch imported', 'ov.n.import.d': '{n} lines from {f}',
      'ov.n.dq': 'Check data quality', 'ov.n.dq.d': '{b} blocking · {w} warnings · {i} info', 'ov.n.dq.ok': 'No blocking findings',
      'ov.n.held': '{n} lines need a cutting machine', 'ov.n.assumed': 'Confirm assumed values', 'ov.n.assumed.d': 'Kerf, trim, bundle size, minimum remnant and MAX_WEEKS_COVER are placeholders from the plan’s open items.',
      'ov.n.nest': 'Run nesting', 'ov.n.nest.d': 'Bars and remnants per bar product, kerf and trim included.', 'ov.n.nest.done': 'Run #{n} · {at} · {ms} ms', 'ov.n.nest.stale': 'Out of date — inputs changed since run #{n}',
      'ov.n.approve': 'Approve the plan', 'ov.n.approve.d': 'Planning signs off; every manual change is in the audit log.',
      'ov.n.release': 'Release to warehouse', 'ov.n.release.d': 'The warehouse issues bars and remnants in Odoo and physically.',
      'ov.n.cut': 'Cut and confirm', 'ov.n.cut.d': 'Operators confirm each bar on the tablet; this gives actual kg.',
      'ov.go': 'Open', 'ov.topBars': 'Largest bar products in this batch', 'ov.topBars.sub': 'Ranked by theoretical kg. Bars needed is a lower bound (total length ÷ bar length, before kerf, trim and leftovers).',
      'ov.col.barsMin': 'Bars needed ≥', 'ov.col.onHandBars': 'On hand (bars)',
      'act.run': 'Run nesting', 'act.rerun': 'Re-run nesting', 'act.approve': 'Approve plan', 'act.release': 'Release to warehouse', 'act.cut': 'Start cutting', 'act.close': 'Close batch',
      'act.reopen': 'Reopen plan', 'act.noEngine': 'The nesting engine is added in the next step of this build.', 'act.stale': 'Re-run nesting first — inputs changed.',
      'act.needNest': 'Run nesting first.', 'act.confirm.approve': 'Approve the nesting plan for WO {wo}? The release list becomes final.', 'act.reason': 'Note for the audit log (optional)',
      'act.done': 'Status: {s}', 'act.running': 'Nesting {n} lines…', 'act.ran': 'Nesting run #{n} finished in {ms} ms.', 'act.failed': 'Nesting failed: {e}',
    },
    es: {
      'ov.title': 'Resumen del lote', 'ov.sub': 'Orden Odoo {wo} · fecha OF {d} · importada {at} por {u}',
      'ov.stat.lines.sub': '{a} ligadas a la OT {wo} · {b} mismo lote, OT no está en la descarga', 'ov.stat.pieces.sub': 'Σ “Cantidad a producir”',
      'ov.stat.theo.sub': 'Σ largo × cant. × kg/m', 'ov.stat.odoo.sub': '{p} vs teórico — lo que consume hoy la LdM de Odoo',
      'ov.stat.bars': 'Productos barra', 'ov.stat.bars.sub': '{a} con inventario cargado · {b} no cargados', 'ov.stat.held': 'Líneas retenidas', 'ov.stat.held.sub': 'sin máquina de corte — asignar en Calidad de datos',
      'ov.stat.held.ok': 'todas las líneas tienen máquina',
      'ov.byMachine': 'Por máquina', 'ov.byMachine.sub': 'Las líneas sin máquina de corte quedan fuera del nesting hasta que planeación asigne una.',
      'ov.col.share': 'Parte del kg', 'ov.col.delta': 'Odoo vs teórico', 'ov.heldRow': 'Sin máquina de corte (retenidas)',
      'ov.next': 'Qué sigue', 'ov.n.import': 'Lote importado', 'ov.n.import.d': '{n} líneas desde {f}',
      'ov.n.dq': 'Revisar calidad de datos', 'ov.n.dq.d': '{b} bloqueos · {w} advertencias · {i} info', 'ov.n.dq.ok': 'Sin hallazgos que bloqueen',
      'ov.n.held': '{n} líneas necesitan máquina de corte', 'ov.n.assumed': 'Confirmar valores supuestos', 'ov.n.assumed.d': 'Kerf, despunte, barras por paquete, remanente mínimo y MAX_WEEKS_COVER son provisionales (pendientes del plan).',
      'ov.n.nest': 'Correr nesting', 'ov.n.nest.d': 'Barras y remanentes por producto, con kerf y despunte.', 'ov.n.nest.done': 'Corrida #{n} · {at} · {ms} ms', 'ov.n.nest.stale': 'Desactualizado — cambiaron datos desde la corrida #{n}',
      'ov.n.approve': 'Aprobar el plan', 'ov.n.approve.d': 'Planeación firma; cada cambio manual está en la bitácora.',
      'ov.n.release': 'Liberar al almacén', 'ov.n.release.d': 'El almacén entrega barras y remanentes en Odoo y físicamente.',
      'ov.n.cut': 'Cortar y confirmar', 'ov.n.cut.d': 'Los operadores confirman cada barra en la tableta; así se obtiene el kg real.',
      'ov.go': 'Abrir', 'ov.topBars': 'Productos barra con más peso en el lote', 'ov.topBars.sub': 'Ordenados por kg teórico. Barras necesarias es un mínimo (largo total ÷ largo de barra, sin kerf, despunte ni sobrantes).',
      'ov.col.barsMin': 'Barras nec. ≥', 'ov.col.onHandBars': 'Existencia (barras)',
      'act.run': 'Correr nesting', 'act.rerun': 'Recalcular nesting', 'act.approve': 'Aprobar plan', 'act.release': 'Liberar al almacén', 'act.cut': 'Iniciar corte', 'act.close': 'Cerrar lote',
      'act.reopen': 'Reabrir plan', 'act.noEngine': 'El motor de nesting se agrega en el siguiente paso de esta versión.', 'act.stale': 'Primero recalcula el nesting — cambiaron datos.',
      'act.needNest': 'Primero corre el nesting.', 'act.confirm.approve': '¿Aprobar el plan de nesting de la OT {wo}? La lista de surtido queda final.', 'act.reason': 'Nota para la bitácora (opcional)',
      'act.done': 'Estado: {s}', 'act.running': 'Nesting de {n} líneas…', 'act.ran': 'Corrida #{n} terminada en {ms} ms.', 'act.failed': 'Falló el nesting: {e}',
    },
  });

  async function runNest() {
    const n = App.sel.nestableLines().length;
    const close = UI.notice(t('act.running', { n }), { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 30));
    const res = await App.runNesting();
    close();
    if (res.ok) UI.notice(t('act.ran', { n: App.state.nest.runNo, ms: App.state.nest.runtimeMs }), { tone: 'success' });
    else if (res.error !== 'engine missing') UI.notice(t('act.failed', { e: res.error }), { tone: 'error' });
  }
  async function toStatus(next, confirmText) {
    if (confirmText) { const ok = await UI.confirm({ title: t('status.' + next), body: confirmText }); if (!ok) return; }
    const reason = await UI.ask({ title: t('status.' + next), label: t('act.reason'), ok: t('c.ok') });
    if (reason === null) return;
    if (App.setStatus(next, reason)) UI.notice(t('act.done', { s: t('status.' + next) }), { tone: 'success' });
  }

  App.nextActions = function () {
    const s = App.state, eng = App.sel.hasEngine(), stale = App.sel.isStale();
    const out = [];
    if (['draft', 'nested', 'approved'].includes(s.status)) {
      out.push({ id: 'run', label: s.nest.result ? t('act.rerun') : t('act.run'), icon: s.nest.result ? 'refresh-cw' : 'play', enabled: eng, tip: eng ? null : t('act.noEngine'), primary: !s.nest.result || stale, run: runNest });
    }
    if (s.status === 'nested') out.push({ id: 'approve', label: t('act.approve'), icon: 'shield-check', enabled: App.canSetStatus('approved'), tip: stale ? t('act.stale') : null, primary: !stale, run: () => toStatus('approved', t('act.confirm.approve', { wo: s.batch.wo })) });
    if (s.status === 'approved') out.push({ id: 'release', label: t('act.release'), icon: 'send', enabled: true, primary: true, run: () => toStatus('released') });
    if (s.status === 'released') out.push({ id: 'cut', label: t('act.cut'), icon: 'scissors', enabled: true, primary: true, run: () => toStatus('cutting') });
    if (s.status === 'cutting') out.push({ id: 'close', label: t('act.close'), icon: 'archive', enabled: true, primary: true, run: () => toStatus('closed') });
    return out;
  };

  function render(el, ctx) {
    const s = App.state, b = s.batch;
    const T = App.sel.totals();
    const L = App.sel.lines();
    const used = new Set(L.map((l) => l.stock_code));
    const usedItems = s.master.stockItems.filter((x) => used.has(x.code));
    const loaded = usedItems.filter((x) => x.on_hand_kg != null).length;
    const matched = L.filter((l) => l.work_order).length;
    const acts = App.nextActions().map((a) => UI.button(a.label, { icon: a.icon, cta: a.primary, disabled: !a.enabled, tip: a.tip, onClick: a.run }));
    const page = UI.page({ title: 'WO ' + b.wo + ' — ' + t('ov.title'), icon: 'dashboard',
      sub: t('ov.sub', { wo: b.wo, d: F.date(b.mo_date), at: F.dateTime(b.imported_at), u: b.imported_by }),
      badges: [UI.statusBadge(s.status)], actions: acts });
    page.appendChild(UI.stepper(s.status));

    const delta = T.odooKg / T.theoKg - 1;
    page.appendChild(h('div.mn-gap'));
    const statsEl = UI.stats([
      { label: t('c.lines'), value: F.int(T.lines), sub: t('ov.stat.lines.sub', { a: matched, b: T.lines - matched, wo: b.wo }), icon: 'list' },
      { label: t('c.pieces'), value: F.int(T.pieces), sub: t('ov.stat.pieces.sub'), icon: 'hash' },
      { label: t('c.theoKg'), value: F.num(T.theoKg), unit: 'kg', sub: t('ov.stat.theo.sub'), icon: 'ruler', tone: 'accent' },
      { label: t('c.odooKg'), value: F.num(T.odooKg), unit: 'kg', sub: t('ov.stat.odoo.sub', { p: F.signedPct(delta) }), icon: 'database', tone: 'orange' },
      { label: t('ov.stat.bars'), value: F.int(used.size), sub: t('ov.stat.bars.sub', { a: loaded, b: used.size - loaded }), icon: 'package' },
      { label: t('ov.stat.held'), value: F.int(T.held), sub: T.held ? t('ov.stat.held.sub') : t('ov.stat.held.ok'), icon: 'alert-triangle', tone: T.held ? 'red' : 'green' },
    ], 'mod-3');

    // two columns: by machine + next steps
    const grid = h('div.mn-ov-grid');
    const mrows = App.MACHINE_IDS.map((id) => Object.assign({ id }, T.byMachine[id]));
    if (T.byMachine['—'].lines) mrows.push(Object.assign({ id: null }, T.byMachine['—']));
    const maxKg = Math.max(...mrows.map((r) => r.theoKg));
    const mt = UI.table({ rows: mrows, search: false, rowKey: (r) => r.id || 'held',
      rowClass: (r) => (r.id ? '' : 'is-warn'),
      onRowClick: (r) => { const st = (ctx.local.goto = r.id); App.open('batch-lines', { machine: st || '__none' }); },
      columns: [
        { key: 'id', label: t('c.machine'), html: (r) => (r.id ? UI.machineHtml(r.id) + ' <span class="mn-muted mn-smaller">' + esc((App.sel.machine(r.id) || {})['name_' + s.lang] || '') + '</span>' : UI.machineHtml(null) + ' <span class="mn-muted mn-smaller">' + esc(t('ov.heldRow')) + '</span>') },
        { key: 'lines', label: t('c.lines'), align: 'right' },
        { key: 'pieces', label: t('c.pieces'), align: 'right' },
        { key: 'nstock', label: t('c.barProducts'), align: 'right', value: (r) => r.stock.size },
        { key: 'theoKg', label: t('c.theoKg'), align: 'right', html: (r) => esc(F.num(r.theoKg)) },
        { key: 'odooKg', label: t('c.odooKg'), align: 'right', html: (r) => esc(F.num(r.odooKg)) },
        { key: 'delta', label: t('ov.col.delta'), align: 'right', value: (r) => (r.theoKg ? r.odooKg / r.theoKg - 1 : null), html: (r) => { const d = r.odooKg / r.theoKg - 1; return `<span class="${Math.abs(d) > 0.1 ? 'mn-c-orange' : 'mn-muted'}">${esc(F.signedPct(d))}</span>`; } },
        { key: 'share', label: t('ov.col.share'), sort: false, html: (r) => `<span class="mn-num mn-muted">${esc(F.pct(r.theoKg / T.theoKg, 0))}</span><span class="mn-cellbar" style="width:${Math.round((r.theoKg / maxKg) * 80)}px"></span>` },
      ],
      footer: () => h('span', t('c.total') + ': ' + F.int(T.lines) + ' ' + t('c.lines').toLowerCase() + ' · ' + F.int(T.pieces) + ' ' + t('c.pcs') + ' · ' + F.kg(T.theoKg) + ' ' + t('c.theoKg').toLowerCase()),
    });
    const left = h('div', UI.section(t('ov.byMachine'), { sub: t('ov.byMachine.sub') }), mt);

    // next steps
    const sum = App.dq.summary();
    const stIdx = App.STATUSES.indexOf(s.status);
    const assumedCount = s.master.machines.filter((m) => m.assumed.kerf_in).length + usedItems.filter((x) => Object.values(x.assumed).some(Boolean)).length;
    const steps = [
      { done: true, icon: 'file-check', title: t('ov.n.import'), desc: t('ov.n.import.d', { n: T.lines, f: b.source_file }) },
      { done: sum.blocker === 0 && T.held === 0, warn: T.held > 0, icon: 'list-checks', title: T.held ? t('ov.n.held', { n: T.held }) : t('ov.n.dq'),
        desc: t('ov.n.dq.d', { b: sum.blocker + sum.error, w: sum.warning, i: sum.info }), go: 'data-quality' },
      { done: assumedCount === 0, warn: assumedCount > 0, icon: 'sliders', title: t('ov.n.assumed'), desc: t('ov.n.assumed.d'), go: 'machines', badge: assumedCount ? UI.assumed() : null },
      { done: !!s.nest.result && !s.nest.stale, warn: App.sel.isStale(), icon: 'layers', title: t('ov.n.nest'),
        desc: s.nest.result ? (s.nest.stale ? t('ov.n.nest.stale', { n: s.nest.runNo }) : t('ov.n.nest.done', { n: s.nest.runNo, at: F.time(s.nest.runAt), ms: s.nest.runtimeMs })) : (App.sel.hasEngine() ? t('ov.n.nest.d') : t('act.noEngine')), go: 'nesting-plan' },
      { done: stIdx >= 2, icon: 'shield-check', title: t('ov.n.approve'), desc: t('ov.n.approve.d') },
      { done: stIdx >= 3, icon: 'warehouse', title: t('ov.n.release'), desc: t('ov.n.release.d'), go: 'release-list' },
      { done: stIdx >= 5, icon: 'tablet', title: t('ov.n.cut'), desc: t('ov.n.cut.d'), go: 'cut-plan' },
    ];
    let currentMarked = false;
    const next = UI.card({ title: t('ov.next'), icon: 'list-checks', cls: 'mn-next' }, h('div.mn-next-list', steps.map((st) => {
      const isCur = !st.done && !currentMarked; if (isCur) currentMarked = true;
      const row = h('div.mn-next-item' + (st.done ? '.is-done' : '') + (isCur ? '.is-current' : '') + (st.warn ? '.is-warn' : ''),
        h('div.mn-next-ic', icon(st.done ? 'check-circle' : st.warn ? 'alert-circle' : 'circle')),
        h('div.mn-next-text', h('div.mn-next-title', st.title, st.badge || null), h('div.mn-next-desc', st.desc)),
        st.go ? UI.button(t('ov.go'), { small: true, onClick: () => App.open(st.go) }) : null);
      return row;
    })));
    grid.append(statsEl, next);
    page.appendChild(grid);
    page.appendChild(left);

    // biggest bar products
    const byStock = App.util.groupBy(L, (l) => l.stock_code);
    const brows = Array.from(byStock, ([code, ls]) => {
      const it = App.sel.stockItem(code);
      const len = App.util.sum(ls, (l) => l.length_in * l.qty);
      return { code, it, lines: ls.length, pieces: App.util.sum(ls, (l) => l.qty), theo: App.util.sum(ls, (l) => l.theoretical_kg), odoo: App.util.sum(ls, (l) => l.component_kg), barsMin: len / it.bar_length_in, machines: Array.from(new Set(ls.map((l) => l.machine))) };
    }).sort((a, c) => c.theo - a.theo).slice(0, 10);
    page.appendChild(UI.section(t('ov.topBars'), { sub: t('ov.topBars.sub') }));
    page.appendChild(UI.table({ rows: brows, search: false, rowKey: (r) => r.code, onRowClick: (r) => App.open('material-master', { code: r.code }),
      columns: [
        { key: 'code', label: t('c.code'), html: (r) => `<span class="mn-code">${esc(r.code)}</span>` },
        { key: 'name', label: t('c.barProduct'), value: (r) => r.it.name, html: (r) => `<span class="mn-strong">${esc(r.it.name)}</span>` },
        { key: 'mach', label: t('c.machine'), value: (r) => r.machines.join(' '), html: (r) => r.machines.map(UI.machineHtml).join(' ') },
        { key: 'lines', label: t('c.lines'), align: 'right' },
        { key: 'pieces', label: t('c.pieces'), align: 'right' },
        { key: 'theo', label: t('c.theoKg'), align: 'right', html: (r) => esc(F.num(r.theo)) },
        { key: 'barsMin', label: t('ov.col.barsMin'), align: 'right', html: (r) => esc(F.num(r.barsMin, 1)) },
        { key: 'onhand', label: t('ov.col.onHandBars'), align: 'right', value: (r) => r.it.on_hand_bars, html: (r) => (r.it.on_hand_bars == null ? UI.notLoaded().outerHTML : `<span class="${r.it.on_hand_bars < r.barsMin ? 'mn-c-orange' : ''}">${esc(F.num(r.it.on_hand_bars, 1))}</span>`) },
      ] }));
    page.appendChild(UI.provenance(['excel', 'stock', 'demand']));
    el.appendChild(page);
  }

  App.registerView({ id: 'batch-overview', title: 'ov.title', folder: 'batch', order: 10, icon: 'dashboard', roles: ['planning'], requires: 'batch', render,
    actions: () => [{ icon: 'list-checks', label: App.viewTitle('data-quality'), onClick: () => App.open('data-quality') }] });
})();
