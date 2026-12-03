/* ==========================================================================
   views/86-overproduction.js — Overproduction list (plan §9): every piece the plan cuts
   beyond the work-order quantity, by part and MO, with its cause, the weeks of demand the
   extra represents, and a per-row "entered in the Odoo work order" check (audited).

   Also defines App.E — small helpers shared by the output / measurement views
   (86-overproduction, 87-release-list, 90-kpis; loaded in that order):
     App.E.stIdx(status?)            index in App.STATUSES
     App.E.banner(tone, icon, title, sub, actions[])   tone: accent|green|orange|red
     App.E.progress(done, total, label, {tone})        labelled progress bar (text + bar)
     App.E.noNest(o)                 empty state when there is no nesting result
     App.E.nestBanner()              stale / error banner for the current nest (or null)
     App.E.odooKgByGroup(result)     {'MACHINE|code': Odoo component kg of the nested lines}
     App.E.checks(name)              read-only map of UI checks kept in App.state[name]
     App.E.setCheck(name, key, on, audit)   toggle a check, audited (App.change)
   UI-only check state lives in App.state.e_overEntered / App.state.e_issued (cleared by Reset demo).
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  // ------------------------------------------------------------------ shared helpers (App.E)
  const E = (App.E = App.E || {});
  E.stIdx = (st) => App.STATUSES.indexOf(st || App.state.status);
  E.banner = function (tone, ic, title, sub, actions) {
    return h('div.mn-banner.mn-e-banner.mod-' + tone, null,
      h('div.mn-banner-ic', icon(ic)),
      h('div.mn-banner-text', h('div.mn-banner-title', title), sub ? h('div.mn-banner-sub', sub) : null),
      actions && actions.length ? h('div.mn-banner-actions', actions) : null);
  };
  E.progress = function (done, total, label, o) {
    o = o || {};
    const r = total > 0 ? Math.min(1, done / total) : 0;
    return h('div.mn-e-progress' + (o.tone ? '.mod-' + o.tone : '') + (r >= 1 ? '.is-complete' : ''), { 'data-tip': o.tip || null },
      h('div.mn-e-progress-text', null, h('span.mn-e-progress-label', label), h('span.mn-e-progress-pct', F.pct(r, 0))),
      h('div.mn-e-progress-track', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done },
        h('div.mn-e-progress-fill', { style: `width:${(r * 100).toFixed(2)}%` })));
  };
  E.noNest = function (o) {
    o = o || {};
    const acts = [];
    const run = (App.nextActions ? App.nextActions() : []).find((a) => a.id === 'run');
    if (run) acts.push(UI.button(run.label, { icon: run.icon, cta: true, disabled: !run.enabled, tip: run.tip, onClick: run.run }));
    if (App.views.has('nesting-plan')) acts.push(UI.button(App.viewTitle('nesting-plan'), { icon: 'layers', onClick: () => App.open('nesting-plan') }));
    return UI.empty({ icon: o.icon || 'layers', title: o.title || t('e.noNest'), body: o.body || t('e.noNest.body'), actions: acts });
  };
  E.nestBanner = function () {
    const n = App.state.nest;
    if (n.error) return E.banner('red', 'x-circle', t('e.nestError'), n.error);
    if (App.sel.isStale()) {
      const run = (App.nextActions ? App.nextActions() : []).find((a) => a.id === 'run');
      return E.banner('orange', 'refresh-cw', t('e.stale', { n: n.runNo }), t('e.stale.sub'),
        run ? [UI.button(run.label, { icon: run.icon, cta: true, disabled: !run.enabled, onClick: run.run })] : null);
    }
    return null;
  };
  E.odooKgByGroup = function (result) {
    const out = {};
    for (const lr of result.lines || []) {
      if (lr.status !== 'ok') continue;
      const l = App.sel.line(lr.ref) || App.idx.lineByRef[lr.ref];
      if (!l || !App.util.isNum(l.component_kg)) continue;
      const k = lr.machine + '|' + lr.stock_code;
      out[k] = (out[k] || 0) + l.component_kg;
    }
    return out;
  };
  E.checks = (name) => App.state[name] || {};
  E.setCheck = function (name, key, on, audit) {
    const cur = E.checks(name)[key];
    if (!!cur === !!on) return false;
    App.change(Object.assign({ old: !!cur, new: !!on }, audit), (s) => {
      const m = (s[name] = s[name] || {});
      if (on) m[key] = Object.assign({ at: new Date().toISOString(), by: App.user() }, audit.data || {});
      else delete m[key];
    });
    return true;
  };
  E.checkboxHtml = function (o) {
    return `<label class="mn-e-check${o.checked ? ' is-checked' : ''}${o.disabled ? ' is-disabled' : ''}"${o.tip ? ` data-tip="${esc(o.tip)}"` : ''}>` +
      `<input type="checkbox" data-action="${esc(o.action)}" data-key="${esc(o.key)}"${o.checked ? ' checked' : ''}${o.disabled ? ' disabled' : ''}>` +
      (o.label ? `<span>${esc(o.label)}</span>` : '') + '</label>';
  };

  I18N.add({
    en: {
      'e.noNest': 'No nesting result yet', 'e.noNest.body': 'This page is built from the nesting result. Run nesting on the imported work order first.',
      'e.nestError': 'The last nesting run failed', 'e.stale': 'Out of date — inputs changed since nesting run #{n}',
      'e.stale.sub': 'The numbers below are from the last run. Re-run nesting before approving or releasing.',
      'e.assumedNote': 'Bundle size, trim, minimum remnant and kerf are assumed placeholders — results move when the plant confirms them.',
      'opr.title': 'Overproduction', 'opr.sub': 'Plan §9 — every piece cut beyond the work-order quantity. Planning enters the extras in the Odoo work order by hand (today’s practice), so Odoo stock stays right and next week’s replenishment orders less.',
      'opr.none': 'No overproduction in this plan', 'opr.none.body': 'Every part is cut exactly to its work-order quantity — no bundle rounding, bundle fill, accepted leftover fill or planner increase.',
      'opr.honest': 'Overproduction is not a saving', 'opr.honest.body': 'These pieces are steel turned into cut parts ahead of demand. The bundle decision depends on bars per bundle, which is an assumed placeholder, and cut-part stock is not loaded — so “weeks of demand” assume zero parts on hand.',
      'opr.preview': 'Preview — the plan is not approved yet', 'opr.preview.sub': 'The list can still change. The “entered in Odoo” check opens once planning approves the plan.',
      'opr.stat.total': 'Extra pieces', 'opr.stat.total.sub': '{n} parts · {m} MOs', 'opr.stat.kg': 'Extra kg', 'opr.stat.kg.sub': '{p} of planned kg',
      'opr.stat.entered': 'Entered in Odoo', 'opr.byCause': 'Totals by cause',
      'opr.cause.bundle_rounding': 'Bundle rounding', 'opr.cause.bundle_fill': 'Bundle fill', 'opr.cause.fill': 'Leftover fill', 'opr.cause.planner': 'Planner', 'opr.cause.locked': 'Locked bar',
      'opr.cause.bundle_rounding.d': 'Full bundles round the part’s own quantity up (Sierra Cinta, cover ≤ MAX_WEEKS_COVER).',
      'opr.cause.bundle_fill.d': 'Other parts added to the leftover of identical bundle bars.',
      'opr.cause.fill.d': 'Leftover-fill suggestions accepted by planning.', 'opr.cause.planner.d': 'Planned quantity raised above the WO quantity.',
      'opr.cause.locked.d': 'Pieces on locked bars beyond the target.',
      'opr.col.entered': 'In Odoo', 'opr.col.mo': 'MO', 'opr.col.required': 'Required', 'opr.col.cut': 'Cut', 'opr.col.extra': 'Extra',
      'opr.col.kg': 'Extra kg', 'opr.col.cause': 'Cause', 'opr.col.weeks': 'Weeks of demand', 'opr.col.weeks.tip': 'Extra pieces ÷ weekly demand (cut-part stock not loaded, so this is not total cover).',
      'opr.noMo': 'no MO in batch', 'opr.noMo.tip': 'This part is not in the work order: the extra needs its own manufacturing order in Odoo.',
      'opr.noDemand': 'no demand', 'opr.check.tip': 'Tick when the extra quantity is entered in the Odoo work order.',
      'opr.check.locked': 'Available once the plan is approved.', 'opr.check.role': 'Planning enters overproduction in Odoo — switch to the Planning role.',
      'opr.changed': 'changed: {a} → {b}', 'opr.changed.tip': 'The extra quantity changed since this row was ticked ({a} entered, now {b}). Update Odoo and tick again.',
      'opr.audit': 'Overproduction entered in Odoo work order', 'opr.audit.off': 'Overproduction un-ticked',
      'opr.footer': '{n} rows · {p} extra pcs · {k}', 'opr.progress': '{a} of {b} rows entered in Odoo',
      'opr.f.cause': 'Cause', 'opr.f.entered': 'Odoo', 'opr.f.yes': 'entered', 'opr.f.no': 'not entered', 'opr.csv': 'overproduction',
      'opr.notBatch': 'not in WO', 'opr.demand': 'demand {d} / wk',
    },
    es: {
      'e.noNest': 'Aún no hay resultado de nesting', 'e.noNest.body': 'Esta página se construye con el resultado del nesting. Primero corre el nesting de la orden importada.',
      'e.nestError': 'Falló la última corrida de nesting', 'e.stale': 'Desactualizado — cambiaron datos desde la corrida #{n}',
      'e.stale.sub': 'Las cifras son de la última corrida. Vuelve a correr el nesting antes de aprobar o liberar.',
      'e.assumedNote': 'Barras por paquete, despunte, remanente mínimo y kerf son valores supuestos — los resultados cambian cuando planta los confirme.',
      'opr.title': 'Sobreproducción', 'opr.sub': 'Plan §9 — cada pieza cortada arriba de la cantidad de la orden. Planeación captura los extras en la orden de Odoo a mano (práctica actual), para que el inventario de Odoo cuadre y el reabasto de la próxima semana pida menos.',
      'opr.none': 'No hay sobreproducción en este plan', 'opr.none.body': 'Cada pieza se corta exacto a la cantidad de la orden — sin redondeo de paquete, llenado de paquete, llenado de sobrante aceptado ni aumento de planeación.',
      'opr.honest': 'La sobreproducción no es un ahorro', 'opr.honest.body': 'Estas piezas son acero convertido en piezas cortadas antes de la demanda. La decisión de paquete depende de las barras por paquete, que es un valor supuesto, y la existencia de piezas no está cargada — las “semanas de demanda” suponen cero piezas en existencia.',
      'opr.preview': 'Vista previa — el plan aún no está aprobado', 'opr.preview.sub': 'La lista todavía puede cambiar. La marca “capturado en Odoo” se habilita cuando planeación aprueba el plan.',
      'opr.stat.total': 'Piezas extra', 'opr.stat.total.sub': '{n} piezas · {m} OF', 'opr.stat.kg': 'kg extra', 'opr.stat.kg.sub': '{p} del kg planeado',
      'opr.stat.entered': 'Capturado en Odoo', 'opr.byCause': 'Totales por causa',
      'opr.cause.bundle_rounding': 'Redondeo de paquete', 'opr.cause.bundle_fill': 'Llenado de paquete', 'opr.cause.fill': 'Llenado de sobrante', 'opr.cause.planner': 'Planeación', 'opr.cause.locked': 'Barra bloqueada',
      'opr.cause.bundle_rounding.d': 'Los paquetes completos redondean hacia arriba la cantidad de la pieza (Sierra Cinta, cobertura ≤ MAX_WEEKS_COVER).',
      'opr.cause.bundle_fill.d': 'Otras piezas agregadas al sobrante de las barras idénticas del paquete.',
      'opr.cause.fill.d': 'Sugerencias de llenado de sobrante aceptadas por planeación.', 'opr.cause.planner.d': 'Cantidad planeada aumentada sobre la cantidad de la orden.',
      'opr.cause.locked.d': 'Piezas en barras bloqueadas arriba del objetivo.',
      'opr.col.entered': 'En Odoo', 'opr.col.mo': 'OF', 'opr.col.required': 'Requerido', 'opr.col.cut': 'Cortado', 'opr.col.extra': 'Extra',
      'opr.col.kg': 'kg extra', 'opr.col.cause': 'Causa', 'opr.col.weeks': 'Semanas de demanda', 'opr.col.weeks.tip': 'Piezas extra ÷ demanda semanal (la existencia de piezas no está cargada; no es la cobertura total).',
      'opr.noMo': 'sin OF en el lote', 'opr.noMo.tip': 'Esta pieza no está en la orden: el extra necesita su propia orden de fabricación en Odoo.',
      'opr.noDemand': 'sin demanda', 'opr.check.tip': 'Marca cuando la cantidad extra esté capturada en la orden de Odoo.',
      'opr.check.locked': 'Disponible cuando el plan esté aprobado.', 'opr.check.role': 'Planeación captura la sobreproducción en Odoo — cambia al rol Planeación.',
      'opr.changed': 'cambió: {a} → {b}', 'opr.changed.tip': 'La cantidad extra cambió desde que se marcó ({a} capturado, ahora {b}). Actualiza Odoo y vuelve a marcar.',
      'opr.audit': 'Sobreproducción capturada en la orden de Odoo', 'opr.audit.off': 'Sobreproducción desmarcada',
      'opr.footer': '{n} filas · {p} pzas extra · {k}', 'opr.progress': '{a} de {b} filas capturadas en Odoo',
      'opr.f.cause': 'Causa', 'opr.f.entered': 'Odoo', 'opr.f.yes': 'capturado', 'opr.f.no': 'sin capturar', 'opr.csv': 'sobreproduccion',
      'opr.notBatch': 'fuera de la OT', 'opr.demand': 'demanda {d} / sem',
    },
  });

  const CAUSES = ['bundle_rounding', 'bundle_fill', 'fill', 'planner', 'locked'];
  const CAUSE_TONE = { bundle_rounding: 'orange', bundle_fill: 'yellow', fill: 'cyan', planner: 'blue', locked: 'purple' };
  const STORE = 'e_overEntered';

  /** One row per part (ref, or part_no for non-batch fill parts), causes merged. */
  function rowsOf(result) {
    const byKey = new Map();
    const lineByRef = {};
    for (const lr of result.lines || []) lineByRef[lr.ref] = lr;
    for (const o of result.overproduction || []) {
      const key = o.ref || 'part:' + o.part_no;
      let r = byKey.get(key);
      if (!r) {
        const lr = o.ref ? lineByRef[o.ref] : null;
        const p = App.idx.partByNo[o.part_no] || {};
        const wd = lr ? lr.weekly_demand : p.weekly_demand;
        const bl = o.ref ? App.sel.line(o.ref) || App.idx.lineByRef[o.ref] : null;
        r = { key, part_no: o.part_no, part_code: o.part_code || (bl && bl.part_code) || p.part_code || '', ref: o.ref, in_batch: !!o.ref, machine: o.machine, stock_code: o.stock_code,
          length_in: o.length_in, required: lr ? lr.required : 0, planned: lr ? lr.planned : 0, cut: lr ? lr.cut_total : 0,
          extra: 0, kg: 0, causes: {}, wd: App.util.isNum(wd) ? wd : 0, cda: (App.sel.line(o.ref) || {}).cda || p.cda || null };
        byKey.set(key, r);
      }
      r.extra += o.extra_qty; r.kg += o.kg;
      r.causes[o.cause] = (r.causes[o.cause] || 0) + o.extra_qty;
    }
    const rows = Array.from(byKey.values());
    for (const r of rows) {
      if (!r.in_batch) r.cut = r.extra;
      r.weeks = r.wd > 0 ? r.extra / r.wd : null;
      r.causeList = CAUSES.filter((c) => r.causes[c]);
      r.mainCause = r.causeList.slice().sort((a, b) => r.causes[b] - r.causes[a])[0];
    }
    return rows;
  }

  function causeBadges(r) {
    return '<div class="mn-e-causecell">' + r.causeList.map((c) => `<span class="mn-badge mod-${CAUSE_TONE[c]}" data-tip="${esc(t('opr.cause.' + c + '.d'))}">${esc(t('opr.cause.' + c))}${r.causeList.length > 1 ? ' ' + esc(F.int(r.causes[c])) : ''}</span>`).join('') + '</div>';
  }

  function render(el, ctx) {
    const s = App.state, res = s.nest.result;
    const loc = ctx.local;
    const page = UI.page({ title: t('opr.title'), icon: 'boxes', sub: t('opr.sub'), badges: res ? [UI.statusBadge(s.status)] : null,
      actions: res && res.overproduction && res.overproduction.length ? [UI.button(t('c.export'), { icon: 'download', onClick: () => exportCsv(rowsOf(res)) })] : null });
    el.appendChild(page);
    if (!res) { page.appendChild(E.noNest({ icon: 'boxes' })); return; }
    const nb = E.nestBanner(); if (nb) page.appendChild(nb);

    const rows = rowsOf(res);
    if (!rows.length) {
      page.appendChild(UI.empty({ icon: 'check-circle', title: t('opr.none'), body: t('opr.none.body') }));
      page.appendChild(UI.provenance(['excel', 'demand'], t('e.assumedNote')));
      return;
    }
    const approved = E.stIdx() >= 2 && !App.sel.isStale();
    const roleOk = s.role === 'planning' || s.role === 'admin';
    if (!approved) page.appendChild(E.banner('accent', 'eye', t('opr.preview'), t('opr.preview.sub')));

    const entered = E.checks(STORE);
    const total = res.kpis.total;
    const totPcs = App.util.sum(rows, (r) => r.extra), totKg = App.util.sum(rows, (r) => r.kg);
    const nEntered = rows.filter((r) => entered[r.key] && entered[r.key].qty === r.extra).length;
    const mos = rows.filter((r) => r.in_batch).length;

    // ---- stats: totals + by cause
    const byCause = CAUSES.map((c) => {
      const rs = rows.filter((r) => r.causes[c]);
      const pcs = App.util.sum(rs, (r) => r.causes[c]);
      const kg = App.util.sum(res.overproduction.filter((o) => o.cause === c), (o) => o.kg);
      return { c, rows: rs.length, pcs, kg };
    }).filter((x) => x.rows);
    page.appendChild(UI.stats([
      { label: t('opr.stat.total'), value: F.int(totPcs), unit: t('c.pcs'), sub: t('opr.stat.total.sub', { n: rows.length, m: mos }), icon: 'hash', tone: 'orange' },
      { label: t('opr.stat.kg'), value: F.num(totKg), unit: 'kg', sub: t('opr.stat.kg.sub', { p: F.pct(totKg / total.planned_kg, 1) }), icon: 'package', tone: 'orange', badge: UI.assumed(t('e.assumedNote')) },
      { label: t('opr.stat.entered'), value: F.int(nEntered) + ' / ' + F.int(rows.length), sub: E.progress(nEntered, rows.length, t('opr.progress', { a: nEntered, b: rows.length }), { tone: 'green' }), icon: 'check-circle', tone: nEntered === rows.length ? 'green' : null },
    ]));

    page.appendChild(UI.section(t('opr.byCause'), { icon: 'list' }));
    const maxKg = Math.max(...byCause.map((x) => x.kg), 1);
    page.appendChild(h('div.mn-e-causes', byCause.map((x) => h('div.mn-e-cause', { 'data-tip': t('opr.cause.' + x.c + '.d') },
      h('div.mn-e-cause-head', null, h('span.mn-badge.mod-' + CAUSE_TONE[x.c], t('opr.cause.' + x.c)), h('span.mn-muted.mn-smaller', F.int(x.rows) + ' ' + t('c.parts').toLowerCase())),
      h('div.mn-e-cause-val', null, F.int(x.pcs), h('span.mn-stat-unit', t('c.pcs')), h('span.mn-e-cause-kg', F.kg(x.kg))),
      h('div.mn-e-cause-track', h('div.mn-e-cause-fill.mod-' + CAUSE_TONE[x.c], { style: `width:${Math.max(1, (x.kg / maxKg) * 100).toFixed(1)}%` }))))));

    page.appendChild(h('div.mn-gap'));
    page.appendChild(UI.callout('warning', t('opr.honest'), t('opr.honest.body')));

    // ---- table
    const st = (loc.table = loc.table || { sortKey: 'kg', sortDir: -1 });
    const checkTip = !approved ? t('opr.check.locked') : !roleOk ? t('opr.check.role') : t('opr.check.tip');
    const tbl = UI.table({
      rows, state: st, rowKey: (r) => r.key,
      rowClass: (r) => (entered[r.key] && entered[r.key].qty === r.extra ? 'is-ok' : entered[r.key] ? 'is-warn' : ''),
      filters: [
        { key: 'm', label: t('c.machine'), options: App.MACHINE_IDS.map((x) => ({ value: x, label: x })), test: (r, v) => r.machine === v },
        { key: 'c', label: t('opr.f.cause'), options: CAUSES.filter((c) => byCause.some((x) => x.c === c)).map((c) => ({ value: c, label: t('opr.cause.' + c) })), test: (r, v) => !!r.causes[v] },
        { key: 'e', label: t('opr.f.entered'), options: [{ value: 'y', label: t('opr.f.yes') }, { value: 'n', label: t('opr.f.no') }], test: (r, v) => (v === 'y') === !!(entered[r.key] && entered[r.key].qty === r.extra) },
      ],
      columns: [
        { key: 'entered', label: t('opr.col.entered'), align: 'center', search: false, value: (r) => (entered[r.key] ? 1 : 0),
          html: (r) => {
            const e = entered[r.key];
            const changed = e && e.qty !== r.extra;
            return E.checkboxHtml({ action: 'enter', key: r.key, checked: !!e && !changed, disabled: !approved || !roleOk, tip: e && !changed ? t('b.edited.tip', { user: e.by }) + ' · ' + F.dateTime(e.at) : checkTip }) +
              (changed ? `<div class="mn-e-sub mn-e-center"><span class="mn-badge mod-orange" data-tip="${esc(t('opr.changed.tip', { a: e.qty, b: r.extra }))}">${esc(t('opr.changed', { a: e.qty, b: r.extra }))}</span></div>` : '');
          } },
        { key: 'part_no', label: t('c.part'), value: (r) => r.part_no + ' ' + r.part_code + ' ' + r.machine,
          html: (r) => `<span class="mn-pn" data-tip="${esc([r.part_code, F.inch(r.length_in), r.cda ? 'C.D.A. ' + r.cda : ''].filter(Boolean).join(' · '))}">${esc(r.part_no)}</span><div class="mn-e-sub">${UI.machineHtml(r.machine)} <span class="mn-muted mn-smaller">${esc(F.inch(r.length_in))}</span></div>` },
        { key: 'ref', label: t('opr.col.mo'), value: (r) => r.ref || '',
          html: (r) => (r.ref ? `<span class="mn-code mn-strong">${esc(r.ref)}</span>` : `<span class="mn-badge mod-gray" data-tip="${esc(t('opr.noMo.tip'))}">${esc(t('opr.noMo'))}</span>`) },
        { key: 'required', label: t('opr.col.required'), align: 'right', html: (r) => (r.in_batch ? esc(F.int(r.required)) : `<span class="mn-null" data-tip="${esc(t('opr.noMo.tip'))}">${esc(t('opr.notBatch'))}</span>`) },
        { key: 'cut', label: t('opr.col.cut'), align: 'right', html: (r) => esc(F.int(r.cut)) },
        { key: 'extra', label: t('opr.col.extra'), align: 'right', html: (r) => `<span class="mn-strong mn-c-orange">+${esc(F.int(r.extra))}</span>` },
        { key: 'kg', label: t('opr.col.kg'), align: 'right', html: (r) => esc(F.num(r.kg, 1)) },
        { key: 'cause', label: t('opr.col.cause'), value: (r) => r.causeList.map((c) => t('opr.cause.' + c)).join(' '), html: causeBadges },
        { key: 'weeks', label: t('opr.col.weeks'), tip: t('opr.col.weeks.tip'), align: 'right', sortValue: (r) => (r.weeks == null ? 1e9 : r.weeks),
          html: (r) => (r.weeks == null ? `<span class="mn-badge mod-red">${esc(t('opr.noDemand'))}</span>` : `<span class="${r.weeks > s.settings.max_weeks_cover ? 'mn-c-red mn-strong' : 'mn-strong'}">${esc(F.weeks(r.weeks))}</span>`) +
            `<div class="mn-e-sub mn-e-right mn-muted mn-smaller">${esc(t('opr.demand', { d: F.num(r.wd, 1) }))}</div>` },
      ],
      footer: (vis) => h('span', t('opr.footer', { n: vis.length, p: F.int(App.util.sum(vis, (r) => r.extra)), k: F.kg(App.util.sum(vis, (r) => r.kg), 0) })),
    });
    tbl.addEventListener('change', (e) => {
      const inp = e.target.closest('input[data-action="enter"]'); if (!inp) return;
      const r = rows.find((x) => x.key === inp.dataset.key); if (!r) return;
      const on = inp.checked;
      E.setCheck(STORE, r.key, on, { table: 'overproduction', row: (r.ref || '—') + ' · ' + r.part_no, field: 'entered_in_odoo',
        reason: (on ? t('opr.audit') : t('opr.audit.off')) + ': +' + r.extra + ' ' + t('c.pcs'), data: { qty: r.extra } });
    });
    page.appendChild(tbl);
    page.appendChild(UI.provenance(['excel', 'demand'], t('e.assumedNote')));
  }

  function exportCsv(rows) {
    const en = E.checks(STORE);
    UI.downloadCsv(t('opr.csv') + '_WO' + App.state.batch.wo + '.csv', rows, [
      { label: 'part_no', value: (r) => r.part_no }, { label: 'part_code', value: (r) => r.part_code },
      { label: 'mo_ref', value: (r) => r.ref || '' }, { label: 'in_batch', value: (r) => (r.in_batch ? 1 : 0) },
      { label: 'machine', value: (r) => r.machine }, { label: 'stock_code', value: (r) => r.stock_code },
      { label: 'length_in', value: (r) => r.length_in }, { label: 'required', value: (r) => r.required },
      { label: 'cut', value: (r) => r.cut }, { label: 'extra_qty', value: (r) => r.extra }, { label: 'extra_kg', value: (r) => r.kg.toFixed(2) },
      { label: 'causes', value: (r) => r.causeList.map((c) => c + ':' + r.causes[c]).join(' ') },
      { label: 'weekly_demand', value: (r) => r.wd }, { label: 'extra_weeks_of_demand', value: (r) => (r.weeks == null ? '' : r.weeks.toFixed(2)) },
      { label: 'entered_in_odoo', value: (r) => (en[r.key] && en[r.key].qty === r.extra ? 1 : 0) },
      { label: 'entered_by', value: (r) => (en[r.key] ? en[r.key].by : '') }, { label: 'entered_at', value: (r) => (en[r.key] ? en[r.key].at : '') },
    ]);
  }

  App.registerView({ id: 'overproduction', title: 'ph.overproduction', folder: 'batch', order: 60, icon: 'boxes', roles: ['planning'], requires: 'batch', render });
})();
