/* ==========================================================================
   views/87-release-list.js — Warehouse release list (plan §10.1). Replaces today's
   MATERIAL page: per machine and bar product, whole new bars (full bundles + loose
   where bundle mode applies), kg, real on-hand with a shortage flag, remnants to pull
   (listed separately), theoretical kg and today's method alongside.
   States: no nest · nested (preview) · approved (Release to warehouse) ·
   released / cutting / closed (per-row "issued in Odoo and physically" check, audited).
   CSV export; print layout via body.mn-print-rl (css/e-reports.css).
   Check state: App.state.e_issued = { 'bar:MACHINE|code' | 'rem:<id>': {at, by, bars|kg} }.
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;
  const E = App.E;
  const STORE = 'e_issued';

  I18N.add({
    en: {
      'rl.title': 'Release list', 'rl.sub': 'Plan §10.1 — replaces the MATERIAL page. Whole bars and full bundles to issue per machine and bar product, plus the tracked remnants to pull first.',
      'rl.preview': 'Preview — not approved yet', 'rl.preview.sub': 'The warehouse must not issue material from this list until planning approves the plan.',
      'rl.ready': 'Approved — ready to release to the warehouse', 'rl.ready.sub': 'Releasing hands this list to the warehouse (status Released). It is logged in the audit log.',
      'rl.released': 'Released to the warehouse', 'rl.released.sub': 'Released {at} by {u}. The warehouse ticks each row once it is issued in Odoo and physically.',
      'rl.release': 'Release to warehouse', 'rl.print': 'Print', 'rl.switchWh': 'Switch to Warehouse role',
      'rl.confirm': 'Release the material for WO {wo} to the warehouse?', 'rl.confirm.short': '{n} bar products need more bars than are on hand in Odoo: {list}. Release anyway?',
      'rl.reason': 'Note for the audit log (optional)', 'rl.done': 'Released to the warehouse.',
      'rl.stat.bars': 'New bars', 'rl.stat.bars.sub': '{a} SC · {b} PE · {c} ME', 'rl.stat.kg': 'kg to issue', 'rl.stat.kg.sub': 'bars × kg per bar',
      'rl.stat.rem': 'Remnants to pull', 'rl.stat.rem.sub': '{k} — pull these, not new bars', 'rl.stat.rem.none': 'no open remnants fit this batch',
      'rl.stat.theo': 'Theoretical kg', 'rl.stat.theo.sub': 'Σ part length × qty × kg/m', 'rl.stat.today': 'Today’s MATERIAL page',
      'rl.stat.today.sub': 'fractional linear bars · Odoo BOM {k}', 'rl.stat.short': 'Stock check', 'rl.stat.short.sub': '{n} bar products short · {m} not loaded',
      'rl.stat.short.ok': 'release covered by on-hand · {m} not loaded', 'rl.stat.issued': 'Issued',
      'rl.overNote': 'Includes {k} of full-bundle overproduction (bundle sizes assumed) — see Overproduction.',
      'rl.col.bars': 'New bars', 'rl.col.bundles': 'Bundles + loose', 'rl.col.kg': 'kg', 'rl.col.onhand': 'On hand (Odoo)', 'rl.col.theo': 'Theor. kg',
      'rl.col.linear': 'Today: bars', 'rl.col.linear.tip': 'Today’s MATERIAL page: Σ part length × qty ÷ bar length (fractional, no kerf, trim or leftovers).',
      'rl.col.odoo': 'Today: Odoo kg', 'rl.col.odoo.tip': 'Odoo BOM component kg for the same nested lines (what Odoo consumes today).',
      'rl.col.today': 'Today’s method', 'rl.col.issued': 'Issued', 'rl.col.rem': 'Remnant ID', 'rl.col.pull': 'Pull for', 'rl.col.bar': 'Bar group',
      'rl.bundle.fmt': '{b} × {n} + {l}', 'rl.bundle.tip': '{b} full bundles of {n} bars (bundle size assumed) + {l} loose bars', 'rl.bundle.na': 'loose',
      'rl.bundle.na.tip': 'This machine never cuts in bundle mode: open the bundle and issue the bars needed.',
      'rl.short': 'short {n}', 'rl.short.tip': 'Release needs {need} bars ({mach}); Odoo has {have} bars ({kg}) on hand. Forecast {f} kg.',
      'rl.multi': 'all machines', 'rl.remBadge': '+{n} rem.', 'rl.remBadge.tip': 'Also pull {n} tracked remnant(s) of this bar product — see the remnants list below.',
      'rl.mtotal': '{p} bar products · {b} bars · {k} · theoretical {th} · today {lb} bars',
      'rl.remnants': 'Remnants to pull', 'rl.remnants.sub': 'Pull these tracked offcuts instead of new bars. Write the bar group on the tag; the operator cuts them first.',
      'rl.remnants.none': 'No open remnants are used by this plan.', 'rl.check.tip': 'Tick once issued in Odoo and physically.',
      'rl.check.locked': 'Available after the list is released to the warehouse.', 'rl.check.role': 'The warehouse ticks issued material — switch to the Warehouse role.',
      'rl.audit.on': 'Issued in Odoo and physically', 'rl.audit.off': 'Issue un-ticked', 'rl.progress': '{k} of {t} issued',
      'rl.csv': 'release_list', 'rl.print.title': 'Material release — WO {wo}', 'rl.print.meta': 'Status {s} · nesting run #{n} ({at}) · printed {p} by {u}',
      'rl.sign.issued': 'Issued by (warehouse)', 'rl.sign.received': 'Received by (floor)', 'rl.sign.date': 'Date',
      'rl.notLoaded.n': '{n} bar products have no on-hand loaded (not in the purchasing mirror) — check stock physically.',
      'rl.blocked': '{n} bar products are blocked (missing master data) and are not on this list.',
    },
    es: {
      'rl.title': 'Lista de surtido', 'rl.sub': 'Plan §10.1 — reemplaza la hoja MATERIAL. Barras completas y paquetes a entregar por máquina y producto barra, más los remanentes registrados que se surten primero.',
      'rl.preview': 'Vista previa — aún no aprobada', 'rl.preview.sub': 'El almacén no debe entregar material con esta lista hasta que planeación apruebe el plan.',
      'rl.ready': 'Aprobado — listo para liberar al almacén', 'rl.ready.sub': 'Al liberar, esta lista pasa al almacén (estado Liberado). Queda en la bitácora.',
      'rl.released': 'Liberado al almacén', 'rl.released.sub': 'Liberado {at} por {u}. El almacén marca cada renglón al entregarlo en Odoo y físicamente.',
      'rl.release': 'Liberar al almacén', 'rl.print': 'Imprimir', 'rl.switchWh': 'Cambiar a rol Almacén',
      'rl.confirm': '¿Liberar el material de la OT {wo} al almacén?', 'rl.confirm.short': '{n} productos barra necesitan más barras de las que hay en Odoo: {list}. ¿Liberar de todos modos?',
      'rl.reason': 'Nota para la bitácora (opcional)', 'rl.done': 'Liberado al almacén.',
      'rl.stat.bars': 'Barras nuevas', 'rl.stat.bars.sub': '{a} SC · {b} PE · {c} ME', 'rl.stat.kg': 'kg a entregar', 'rl.stat.kg.sub': 'barras × kg por barra',
      'rl.stat.rem': 'Remanentes a surtir', 'rl.stat.rem.sub': '{k} — surtir estos, no barras nuevas', 'rl.stat.rem.none': 'ningún remanente abierto sirve a este lote',
      'rl.stat.theo': 'kg teórico', 'rl.stat.theo.sub': 'Σ largo × cant. × kg/m', 'rl.stat.today': 'Hoja MATERIAL actual',
      'rl.stat.today.sub': 'barras lineales fraccionarias · LdM Odoo {k}', 'rl.stat.short': 'Revisión de existencia', 'rl.stat.short.sub': '{n} productos faltan · {m} no cargados',
      'rl.stat.short.ok': 'la existencia cubre el surtido · {m} no cargados', 'rl.stat.issued': 'Entregado',
      'rl.overNote': 'Incluye {k} de sobreproducción por paquetes completos (barras por paquete supuestas) — ver Sobreproducción.',
      'rl.col.bars': 'Barras nuevas', 'rl.col.bundles': 'Paquetes + sueltas', 'rl.col.kg': 'kg', 'rl.col.onhand': 'Existencia (Odoo)', 'rl.col.theo': 'kg teór.',
      'rl.col.linear': 'Hoy: barras', 'rl.col.linear.tip': 'Hoja MATERIAL actual: Σ largo × cant. ÷ largo de barra (fraccionario, sin kerf, despunte ni sobrantes).',
      'rl.col.odoo': 'Hoy: kg Odoo', 'rl.col.odoo.tip': 'kg de componente de la LdM de Odoo para las mismas líneas anidadas (lo que Odoo consume hoy).',
      'rl.col.today': 'Método actual', 'rl.col.issued': 'Entregado', 'rl.col.rem': 'ID remanente', 'rl.col.pull': 'Surtir para', 'rl.col.bar': 'Grupo de barras',
      'rl.bundle.fmt': '{b} × {n} + {l}', 'rl.bundle.tip': '{b} paquetes completos de {n} barras (tamaño supuesto) + {l} barras sueltas', 'rl.bundle.na': 'sueltas',
      'rl.bundle.na.tip': 'Esta máquina nunca corta en modo paquete: abrir el paquete y entregar las barras necesarias.',
      'rl.short': 'faltan {n}', 'rl.short.tip': 'El surtido necesita {need} barras ({mach}); Odoo tiene {have} barras ({kg}). Pronóstico {f} kg.',
      'rl.multi': 'todas las máquinas', 'rl.remBadge': '+{n} rem.', 'rl.remBadge.tip': 'Surtir también {n} remanente(s) registrado(s) de este producto — ver la lista de remanentes abajo.',
      'rl.mtotal': '{p} productos · {b} barras · {k} · teórico {th} · hoy {lb} barras',
      'rl.remnants': 'Remanentes a surtir', 'rl.remnants.sub': 'Surtir estos sobrantes registrados en lugar de barras nuevas. Anotar el grupo de barras en la etiqueta; el operador los corta primero.',
      'rl.remnants.none': 'Este plan no usa remanentes abiertos.', 'rl.check.tip': 'Marcar al entregar en Odoo y físicamente.',
      'rl.check.locked': 'Disponible cuando la lista esté liberada al almacén.', 'rl.check.role': 'El almacén marca el material entregado — cambia al rol Almacén.',
      'rl.audit.on': 'Entregado en Odoo y físicamente', 'rl.audit.off': 'Entrega desmarcada', 'rl.progress': '{k} de {t} entregados',
      'rl.csv': 'lista_surtido', 'rl.print.title': 'Surtido de material — OT {wo}', 'rl.print.meta': 'Estado {s} · corrida #{n} ({at}) · impreso {p} por {u}',
      'rl.sign.issued': 'Entregó (almacén)', 'rl.sign.received': 'Recibió (piso)', 'rl.sign.date': 'Fecha',
      'rl.notLoaded.n': '{n} productos barra no tienen existencia cargada (no están en el espejo de compras) — revisar físicamente.',
      'rl.blocked': '{n} productos barra están bloqueados (faltan datos maestros) y no aparecen en esta lista.',
    },
  });

  const MACH_SHORT = { 'SIERRA CINTA': 'SC', PENDULO: 'PE', METALERA: 'ME' };

  function buildRows(res) {
    const odoo = E.odooKgByGroup(res);
    const rows = (res.release || []).map((r) => {
      const key = r.machine + '|' + r.stock_code;
      const it = App.sel.stockItem(r.stock_code) || App.idx.stockByCode[r.stock_code] || {};
      const m = App.sel.machine(r.machine) || {};
      const tm = r.todays_method || {};
      return {
        key, ckey: 'bar:' + key, machine: r.machine, code: r.stock_code, name: r.stock_name, it, bars: r.new_bars, bpb: r.bars_per_bundle,
        bundleMode: !!m.bundle_capable, fullB: r.warehouse_full_bundles, loose: r.warehouse_loose_bars, bundleBars: r.bundle_mode_bars,
        kg: r.new_bar_kg, rem: r.remnants || [], remKg: r.remnant_kg || 0, theo: r.theoretical_kg, lin: tm.linear_bars,
        odoo: tm.odoo_component_kg != null ? tm.odoo_component_kg : (odoo[key] != null ? odoo[key] : null),
        ohKg: it.on_hand_kg, ohBars: it.on_hand_bars, forecast: it.forecast_kg, kgPerBar: r.kg_per_bar,
      };
    });
    // shortage per bar product across machines
    const need = {};
    for (const r of rows) need[r.code] = (need[r.code] || 0) + r.bars;
    for (const r of rows) {
      r.needAll = need[r.code];
      r.multi = rows.filter((x) => x.code === r.code).length > 1;
      r.loaded = r.ohBars != null;
      r.short = r.loaded && r.needAll > r.ohBars + 1e-9 ? r.needAll - r.ohBars : 0;
    }
    return rows;
  }
  function remRows(res) {
    const byId = {};
    for (const x of App.state.remnants) byId[x.id] = x;
    return (res.remnantsConsumed || []).map((r) => {
      const bg = findBarGroup(res, r.bar_group_key);
      return Object.assign({}, r, { ckey: 'rem:' + r.id, sample: !!(byId[r.id] && byId[r.id].sample), seq: bg ? bg.seq : null, name: (App.idx.stockByCode[r.stock_code] || {}).name || '' });
    });
  }
  function findBarGroup(res, key) {
    for (const g of res.groups || []) for (const bg of g.barGroups || []) if (bg.key === key) return bg;
    return null;
  }
  function releasedEntry() {
    const a = App.state.audit.slice().reverse().find((x) => x.table === 'batch' && x.field === 'status' && x.new === 'released');
    return a || null;
  }

  async function doRelease(rows) {
    const s = App.state;
    const shortRows = rows.filter((r) => r.short > 0);
    const codes = Array.from(new Set(shortRows.map((r) => r.code)));
    const body = h('div', h('p.mn-modal-text', t('rl.confirm', { wo: s.batch.wo })),
      codes.length ? UI.callout('warning', t('rl.stat.short'), t('rl.confirm.short', { n: codes.length, list: codes.slice(0, 6).join(', ') + (codes.length > 6 ? '…' : '') })) : null);
    const ok = await UI.confirm({ title: t('rl.release'), body, ok: t('rl.release'), width: 520 });
    if (!ok) return;
    const reason = await UI.ask({ title: t('rl.release'), label: t('rl.reason'), ok: t('rl.release') });
    if (reason === null) return;
    if (App.setStatus('released', reason)) UI.notice(t('rl.done'), { tone: 'success' });
  }

  function doPrint() {
    document.body.classList.add('mn-print-rl');
    const off = () => { document.body.classList.remove('mn-print-rl'); window.removeEventListener('afterprint', off); };
    window.addEventListener('afterprint', off);
    try { window.print(); } finally { setTimeout(off, 1500); }
  }

  function onHandHtml(r) {
    if (!r.loaded) return UI.notLoaded().outerHTML;
    const bars = `<span class="mn-num">${esc(F.num(r.ohBars, 1))}</span> <span class="mn-muted mn-smaller">${esc(t('c.bars'))}</span>`;
    const kg = `<div class="mn-e-sub mn-muted mn-smaller">${esc(F.kg(r.ohKg))}</div>`;
    if (!r.short) return `<span class="mn-e-ok" data-tip="${esc(F.int(r.needAll) + ' ≤ ' + F.num(r.ohBars, 1))}">${iconHtml('check', { cls: 'mn-c-green' })}</span> ` + bars + kg;
    const tip = t('rl.short.tip', { need: F.int(r.needAll), mach: r.multi ? t('rl.multi') : r.machine, have: F.num(r.ohBars, 1), kg: F.kg(r.ohKg), f: F.num(r.forecast) });
    return `<span class="mn-badge mod-red mn-e-short" data-tip="${esc(tip)}">${iconHtml('alert-triangle')}${esc(t('rl.short', { n: F.num(r.short, 1) }))}</span>` +
      `<div class="mn-e-sub mn-smaller"><span class="mn-c-red">${esc(F.num(r.ohBars, 1))} ${esc(t('c.bars'))}</span> <span class="mn-muted">· ${esc(F.kg(r.ohKg))}</span></div>`;
  }

  function render(el, ctx) {
    const s = App.state, res = s.nest.result, loc = ctx.local;
    const idx = E.stIdx();
    const released = idx >= 3;
    const title = t('rl.title') + (s.batch ? ' — WO ' + s.batch.wo : '');
    if (!res) {
      const p0 = UI.page({ title, icon: 'warehouse', sub: t('rl.sub') }, E.noNest({ icon: 'warehouse' }));
      el.appendChild(p0);
      return;
    }
    const rows = buildRows(res);
    const rems = remRows(res);
    const issued = E.checks(STORE);
    const K = res.kpis.total;
    const pageActs = [UI.button(t('rl.print'), { icon: 'file-text', onClick: doPrint }),
      UI.button(t('c.export'), { icon: 'download', onClick: () => exportCsv(rows, rems) })];
    if (s.status === 'approved') pageActs.push(UI.button(t('rl.release'), { icon: 'send', cta: true, onClick: () => doRelease(rows) }));
    else if (s.status === 'nested') {
      const ap = (App.nextActions ? App.nextActions() : []).find((a) => a.id === 'approve');
      if (ap) pageActs.push(UI.button(ap.label, { icon: ap.icon, cta: ap.primary, disabled: !ap.enabled, tip: ap.tip, onClick: ap.run }));
    }
    const page = UI.page({ title, icon: 'warehouse', sub: t('rl.sub'), badges: [UI.statusBadge(s.status)], actions: pageActs });
    el.appendChild(page);

    // print header (print only)
    const rel = releasedEntry();
    page.insertBefore(h('div.mn-print-only.mn-e-print-head', null,
      h('div.mn-e-print-title', t('rl.print.title', { wo: s.batch.wo })),
      h('div.mn-e-print-meta', t('rl.print.meta', { s: t('status.' + s.status), n: s.nest.runNo, at: F.dateTime(s.nest.runAt), p: F.dateTime(new Date().toISOString()), u: App.user() }))), page.children[1] || null);

    const nb = E.nestBanner(); if (nb) page.appendChild(nb);
    const whOk = s.role === 'warehouse' || s.role === 'admin';
    if (idx < 2) page.appendChild(E.banner('orange', 'eye', t('rl.preview'), t('rl.preview.sub')));
    else if (!released) page.appendChild(E.banner('accent', 'shield-check', t('rl.ready'), t('rl.ready.sub'), [UI.button(t('rl.release'), { icon: 'send', cta: true, onClick: () => doRelease(rows) })]));
    else page.appendChild(E.banner('green', 'send', t('rl.released'), t('rl.released.sub', { at: rel ? F.dateTime(rel.at) : '—', u: rel ? rel.user : '—' }),
      whOk ? null : [UI.button(t('rl.switchWh'), { icon: 'user', onClick: () => App.setRole('warehouse') })]));

    // ---- headline stats
    const byM = (m) => App.util.sum(rows.filter((r) => r.machine === m), (r) => r.bars);
    const allKeys = rows.map((r) => r.ckey).concat(rems.map((r) => r.ckey));
    const nIssued = allKeys.filter((k) => issued[k]).length;
    const kgAll = App.util.sum(rows, (r) => r.kg) + App.util.sum(rems, (r) => r.kg);
    const kgIssued = App.util.sum(rows.filter((r) => issued[r.ckey]), (r) => r.kg) + App.util.sum(rems.filter((r) => issued[r.ckey]), (r) => r.kg);
    const codes = Array.from(new Set(rows.map((r) => r.code)));
    const shortCodes = codes.filter((c) => rows.some((r) => r.code === c && r.short > 0));
    const nlCodes = codes.filter((c) => rows.some((r) => r.code === c && !r.loaded));
    const odooAll = App.util.sum(rows, (r) => r.odoo);
    const stats = [
      { label: t('rl.stat.bars'), value: F.int(K.new_bars), sub: t('rl.stat.bars.sub', { a: F.int(byM('SIERRA CINTA')), b: F.int(byM('PENDULO')), c: F.int(byM('METALERA')) }), icon: 'package', tone: 'accent' },
      { label: t('rl.stat.kg'), value: F.num(K.new_bar_kg), unit: 'kg', sub: t('rl.stat.kg.sub'), icon: 'warehouse' },
      { label: t('rl.stat.rem'), value: F.int(rems.length), sub: rems.length ? t('rl.stat.rem.sub', { k: F.kg(App.util.sum(rems, (r) => r.kg)) }) : t('rl.stat.rem.none'), icon: 'recycle', tone: rems.length ? 'green' : null },
      { label: t('rl.stat.today'), value: F.num(K.linear_bars, 1), unit: t('c.bars'), sub: t('rl.stat.today.sub', { k: F.kg(odooAll) }), icon: 'file-text', tip: t('rl.col.linear.tip') },
      { label: t('rl.stat.short'), value: F.int(shortCodes.length), sub: shortCodes.length ? t('rl.stat.short.sub', { n: shortCodes.length, m: nlCodes.length }) : t('rl.stat.short.ok', { m: nlCodes.length }), icon: 'alert-triangle', tone: shortCodes.length ? 'red' : 'green', tip: App.SOURCES.stock.long() },
    ];
    if (released) stats.push({ label: t('rl.stat.issued'), value: F.int(nIssued) + ' / ' + F.int(allKeys.length), sub: E.progress(nIssued, allKeys.length, t('rl.progress', { k: F.kgShort(kgIssued), t: F.kgShort(kgAll) }), { tone: 'green' }), icon: 'check-circle', tone: nIssued === allKeys.length ? 'green' : null });
    else stats.push({ label: t('rl.stat.theo'), value: F.num(K.theoretical_kg), unit: 'kg', sub: t('rl.stat.theo.sub'), icon: 'ruler' });
    page.appendChild(UI.stats(stats, 'mn-e-stats6'));
    const notes = [];
    if (K.overproduction_kg > 0) notes.push(h('span', null, UI.assumed(t('e.assumedNote')), ' ', t('rl.overNote', { k: F.kg(K.overproduction_kg) }), ' ', h('a.mn-link', { href: '#', onclick: (e) => { e.preventDefault(); App.open('overproduction'); } }, App.viewTitle('overproduction') + ' →')));
    if (nlCodes.length) notes.push(h('span', null, UI.notLoaded(), ' ', t('rl.notLoaded.n', { n: nlCodes.length })));
    const blocked = (res.groups || []).filter((g) => g.status === 'blocked').length;
    if (blocked) notes.push(h('span.mn-c-red', t('rl.blocked', { n: blocked })));
    if (notes.length) page.appendChild(h('div.mn-e-notes', notes));

    // ---- per machine
    const canCheck = released && whOk;
    const checkTip = !released ? t('rl.check.locked') : !whOk ? t('rl.check.role') : t('rl.check.tip');
    const remByKey = {};
    for (const r of rems) (remByKey[r.machine + '|' + r.stock_code] = remByKey[r.machine + '|' + r.stock_code] || []).push(r);
    for (const mid of App.MACHINE_IDS) {
      const mrows = rows.filter((r) => r.machine === mid);
      if (!mrows.length) continue;
      const mm = App.sel.machine(mid) || {};
      const sum = (f) => App.util.sum(mrows, f);
      const totalTxt = t('rl.mtotal', { p: mrows.length, b: F.int(sum((r) => r.bars)), k: F.kg(sum((r) => r.kg)), th: F.kg(sum((r) => r.theo)), lb: F.num(sum((r) => r.lin), 1) });
      page.appendChild(h('div.mn-section.mn-e-msec', null,
        h('div.mn-section-title', null, h('span', { html: UI.machineHtml(mid) }), h('span', mm['name_' + s.lang] || ''), h('span.mn-count', F.int(sum((r) => r.bars)) + ' ' + t('c.bars'))),
        h('div.mn-section-sub', totalTxt)));
      const st = (loc['m_' + mid] = loc['m_' + mid] || {});
      const cols = [
        { key: 'code', label: t('c.barProduct'), value: (r) => r.code + ' ' + r.name,
          html: (r) => `<span class="mn-strong mn-trunc mn-e-name" data-tip="${esc(r.name)}">${esc(r.name)}</span><div class="mn-e-sub"><span class="mn-code mn-smaller">${esc(r.code)}</span>` +
            (r.multi ? ` <span class="mn-muted mn-smaller" data-tip="${esc(t('rl.multi'))}">· ${esc(rows.filter((x) => x.code === r.code).map((x) => MACH_SHORT[x.machine] || x.machine).join(' + '))}</span>` : '') + '</div>' },
        { key: 'bars', label: t('rl.col.bars'), align: 'right',
          html: (r) => `<span class="mn-e-big">${esc(F.int(r.bars))}</span>` + ((remByKey[r.key] || []).length ? `<div class="mn-e-sub mn-e-right"><span class="mn-badge mod-green" data-tip="${esc(t('rl.remBadge.tip', { n: remByKey[r.key].length }))}">${esc(t('rl.remBadge', { n: remByKey[r.key].length }))}</span></div>` : '') },
        { key: 'bundles', label: t('rl.col.bundles'), value: (r) => (r.bundleMode ? r.fullB : -1),
          html: (r) => (!r.bundleMode ? `<span class="mn-muted mn-smaller" data-tip="${esc(t('rl.bundle.na.tip'))}">${esc(t('rl.bundle.na'))}</span>`
            : `<span class="mn-num" data-tip="${esc(t('rl.bundle.tip', { b: r.fullB, n: r.bpb, l: r.loose }))}">` + (r.fullB ? `<span class="mn-strong">${esc(r.fullB)}</span> × ${esc(r.bpb)}` + (r.loose ? ` + ${esc(r.loose)}` : '') : `${esc(r.loose)} <span class="mn-muted mn-smaller">${esc(t('rl.bundle.na'))}</span>`) + '</span>') },
        { key: 'kg', label: t('rl.col.kg'), align: 'right', html: (r) => esc(F.num(r.kg)) },
        { key: 'oh', label: t('rl.col.onhand'), tip: App.SOURCES.stock.long(), value: (r) => (r.loaded ? (r.short ? -r.short : r.ohBars) : null), html: onHandHtml },
        { key: 'theo', label: t('rl.col.theo'), align: 'right', html: (r) => `<span class="mn-muted">${esc(F.num(r.theo))}</span>` },
        { key: 'lin', label: t('rl.col.today'), tip: t('rl.col.linear.tip') + '\n' + t('rl.col.odoo.tip'), align: 'right',
          html: (r) => `<span class="mn-e-today-v">${esc(F.num(r.lin, 2))}</span> <span class="mn-muted mn-smaller">${esc(t('c.bars'))}</span><div class="mn-e-sub mn-e-right mn-muted mn-smaller">Odoo ${r.odoo == null ? '—' : esc(F.kg(r.odoo))}</div>` },
      ];
      if (released) cols.unshift({ key: 'issued', label: t('rl.col.issued'), align: 'center', search: false, value: (r) => (issued[r.ckey] ? 1 : 0),
        html: (r) => E.checkboxHtml({ action: 'issue', key: r.ckey, checked: !!issued[r.ckey], disabled: !canCheck, tip: issued[r.ckey] ? issued[r.ckey].by + ' · ' + F.dateTime(issued[r.ckey].at) : checkTip }) });
      const tbl = UI.table({
        rows: mrows, state: st, rowKey: (r) => r.key, search: false, cls: 'mn-e-rltable',
        rowClass: (r) => (issued[r.ckey] ? 'is-ok' : r.short > 0 ? 'is-bad' : ''),
        columns: cols,
        footer: () => h('span.mn-e-foot', null, h('strong', t('c.total')), ' ', totalTxt),
      });
      wireChecks(tbl, rows, rems);
      page.appendChild(tbl);
    }

    // ---- remnants to pull
    page.appendChild(h('div.mn-section.mn-e-msec', null,
      h('div.mn-section-title', null, icon('recycle'), h('span', t('rl.remnants')), h('span.mn-count', String(rems.length))),
      h('div.mn-section-sub', t('rl.remnants.sub'))));
    if (!rems.length) page.appendChild(h('div.mn-e-none', t('rl.remnants.none')));
    else {
      const st = (loc.rem = loc.rem || {});
      const cols = [
        { key: 'id', label: t('rl.col.rem'), html: (r) => `<span class="mn-e-remid">${esc(r.id)}</span>` + (r.sample ? ` <span class="mn-badge mod-sample" data-tip="${esc(t('b.sample.tip'))}">${esc(t('b.sample'))}</span>` : '') },
        { key: 'location', label: t('c.location'), html: (r) => `<span class="mn-e-loc">${esc(r.location || '—')}</span>` },
        { key: 'stock_code', label: t('c.barProduct'), value: (r) => r.stock_code + ' ' + r.name, html: (r) => `<span class="mn-code">${esc(r.stock_code)}</span> <span class="mn-trunc mn-e-name">${esc(r.name)}</span>` },
        { key: 'length_in', label: t('c.length'), align: 'right', html: (r) => `<span class="mn-strong">${esc(F.inch(r.length_in))}</span>` },
        { key: 'kg', label: 'kg', align: 'right', html: (r) => esc(F.num(r.kg, 1)) },
        { key: 'machine', label: t('rl.col.pull'), html: (r) => UI.machineHtml(r.machine) + (r.seq ? ` <span class="mn-muted mn-smaller">#${esc(r.seq)}</span>` : '') },
      ];
      if (released) cols.unshift({ key: 'issued', label: t('rl.col.issued'), align: 'center', search: false, value: (r) => (issued[r.ckey] ? 1 : 0),
        html: (r) => E.checkboxHtml({ action: 'issue', key: r.ckey, checked: !!issued[r.ckey], disabled: !canCheck, tip: issued[r.ckey] ? issued[r.ckey].by + ' · ' + F.dateTime(issued[r.ckey].at) : checkTip }) });
      const tbl = UI.table({ rows: rems, state: st, rowKey: (r) => r.ckey, search: false, cls: 'mn-e-remtable', columns: cols,
        rowClass: (r) => (issued[r.ckey] ? 'is-ok' : ''),
        footer: () => h('span', t('c.total') + ': ' + rems.length + ' · ' + F.kg(App.util.sum(rems, (r) => r.kg), 1)) });
      wireChecks(tbl, rows, rems);
      page.appendChild(tbl);
    }

    // signatures (print only)
    page.appendChild(h('div.mn-print-only.mn-e-sign', null,
      [t('rl.sign.issued'), t('rl.sign.received'), t('rl.sign.date')].map((x) => h('div.mn-e-sign-box', h('div.mn-e-sign-line'), h('div', x)))));
    page.appendChild(UI.provenance(['stock', 'excel', 'bom'], t('e.assumedNote')));
  }

  function wireChecks(tbl, rows, rems) {
    tbl.addEventListener('change', (e) => {
      const inp = e.target.closest('input[data-action="issue"]'); if (!inp) return;
      const k = inp.dataset.key;
      const r = rows.find((x) => x.ckey === k) || rems.find((x) => x.ckey === k);
      if (!r) return;
      const on = inp.checked;
      const isRem = k.startsWith('rem:');
      E.setCheck(STORE, k, on, { table: 'release_line', row: isRem ? r.id + ' · ' + r.stock_code : r.machine + ' · ' + r.code, field: 'issued',
        reason: (on ? t('rl.audit.on') : t('rl.audit.off')) + (isRem ? ': ' + F.inch(r.length_in) + ' @ ' + (r.location || '—') : ': ' + r.bars + ' ' + t('c.bars') + ' · ' + F.kg(r.kg)),
        data: isRem ? { kg: r.kg } : { bars: r.bars, kg: r.kg } });
    });
  }

  function exportCsv(rows, rems) {
    const iss = E.checks(STORE);
    const all = rows.map((r) => ({ type: 'new_bars', r })).concat(rems.map((r) => ({ type: 'remnant', r })));
    UI.downloadCsv(t('rl.csv') + '_WO' + App.state.batch.wo + '.csv', all, [
      { label: 'type', value: (x) => x.type }, { label: 'machine', value: (x) => x.r.machine },
      { label: 'stock_code', value: (x) => (x.type === 'remnant' ? x.r.stock_code : x.r.code) },
      { label: 'stock_name', value: (x) => x.r.name },
      { label: 'remnant_id', value: (x) => (x.type === 'remnant' ? x.r.id : '') },
      { label: 'remnant_location', value: (x) => (x.type === 'remnant' ? x.r.location : '') },
      { label: 'remnant_length_in', value: (x) => (x.type === 'remnant' ? x.r.length_in : '') },
      { label: 'new_bars', value: (x) => (x.type === 'remnant' ? '' : x.r.bars) },
      { label: 'full_bundles', value: (x) => (x.type === 'remnant' || !x.r.bundleMode ? '' : x.r.fullB) },
      { label: 'bars_per_bundle_assumed', value: (x) => (x.type === 'remnant' || !x.r.bundleMode ? '' : x.r.bpb) },
      { label: 'loose_bars', value: (x) => (x.type === 'remnant' || !x.r.bundleMode ? '' : x.r.loose) },
      { label: 'kg', value: (x) => x.r.kg.toFixed(2) },
      { label: 'on_hand_bars', value: (x) => (x.type === 'remnant' || x.r.ohBars == null ? '' : x.r.ohBars) },
      { label: 'on_hand_kg', value: (x) => (x.type === 'remnant' || x.r.ohKg == null ? '' : x.r.ohKg) },
      { label: 'shortage_bars', value: (x) => (x.type === 'remnant' || !x.r.loaded ? '' : x.r.short.toFixed(1)) },
      { label: 'theoretical_kg', value: (x) => (x.type === 'remnant' ? '' : x.r.theo) },
      { label: 'today_linear_bars', value: (x) => (x.type === 'remnant' ? '' : x.r.lin) },
      { label: 'today_odoo_component_kg', value: (x) => (x.type === 'remnant' || x.r.odoo == null ? '' : x.r.odoo.toFixed(2)) },
      { label: 'issued', value: (x) => (iss[x.r.ckey] ? 1 : 0) }, { label: 'issued_by', value: (x) => (iss[x.r.ckey] ? iss[x.r.ckey].by : '') },
      { label: 'issued_at', value: (x) => (iss[x.r.ckey] ? iss[x.r.ckey].at : '') },
    ]);
  }

  App.registerView({ id: 'release-list', title: 'ph.release-list', folder: 'batch', order: 50, icon: 'warehouse', roles: ['warehouse', 'planning'], requires: 'batch', render });
})();
