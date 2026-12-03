/* ==========================================================================
   views/89-remnants.js — REMNANT INVENTORY, plan §8.
   Inventory (filters, open / used / scrapped), aging report, what this batch's plan
   creates and consumes vs what the floor has tagged so far, tag preview (format
   proposal, plan open item 6), add / edit location / scrap / flag (all audited),
   and the SAMPLE remnant loader. Uses App.floor from views/88-cut-plan.js.
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'rm.title': 'Remnants', 'rm.sub': 'Every usable offcut gets an ID, a tag and a floor location, and the nest offers it before new bars (plan §8, §7.1).',
      'rm.add': 'Add remnant', 'rm.loadSample': 'Load sample remnants', 'rm.loadSample.tip': 'Ten plausible offcuts of bar products in this batch, 1–9 weeks old. Demo data, marked SAMPLE.',
      'rm.loadSample.frozen': 'The plan of WO {wo} is released and frozen — load samples before running the nest.',
      'rm.loaded': '{n} sample remnants loaded (marked SAMPLE). Re-run the nest: open remnants are cut first.',
      'rm.formatBadge': 'ID & location: proposal', 'rm.formatBadge.tip': 'Tag format and floor location codes are not decided yet (plan open item 6). This is a proposal.',
      'rm.st.open': 'Open', 'rm.st.open.sub': '{kg} in stock', 'rm.st.aged': 'Older than {n} wk', 'rm.st.aged.sub': 'force into the next batch', 'rm.st.used': 'Used', 'rm.st.scrapped': 'Scrapped',
      'rm.st.batch': 'Tagged on the floor', 'rm.st.batch.sub': 'of {n} the plan of WO {wo} creates', 'rm.st.batch.none': 'no plan yet',
      'rm.tab.inventory': 'Inventory', 'rm.tab.aging': 'Aging', 'rm.tab.batch': 'This batch: plan vs floor', 'rm.tab.tag': 'Tag & location format',
      'rm.empty.title': 'No remnants tracked yet', 'rm.empty.body': 'The plant does not record offcuts today. Remnants appear here when operators confirm bars on the cut plan, when someone adds one found on the floor, or — for the demo — load the sample remnants and re-run the nest to see them used first.',
      'rm.stale': 'Inventory changed since nest run #{n}', 'rm.stale.body': 'Re-run the nest so the plan cuts these remnants before new bars.', 'rm.openNest': 'Open nesting plan',
      'rm.col.id': 'ID', 'rm.col.len': 'Length', 'rm.col.kg': 'kg', 'rm.col.loc': 'Location', 'rm.col.age': 'Age', 'rm.col.src': 'Source', 'rm.col.status': 'Status',
      'rm.col.inPlan': 'In the current plan', 'rm.f.status': 'Status', 'rm.f.product': 'Bar product', 'rm.f.source': 'Source',
      'rm.status.open': 'open', 'rm.status.used': 'used', 'rm.status.scrapped': 'scrapped',
      'rm.src.nest': 'cut plan', 'rm.src.sample': 'sample', 'rm.src.manual': 'manual', 'rm.src.bar': 'WO {wo} · bar #{seq}',
      'rm.usedBy': 'cut on #{seq}', 'rm.flagged': 'flagged', 'rm.flagged.tip': 'Flagged by planning to fill in the next batch.',
      'rm.days': '{n} d', 'rm.planned': 'planned', 'rm.unplanned': 'not planned', 'rm.unplanned.tip': 'Created by a problem report (leftover differed from the plan).',
      'rm.d.details': 'Remnant', 'rm.d.created': 'Created', 'rm.d.by': 'Created by', 'rm.d.usable': 'Usable length (excl. trim)', 'rm.d.planned': 'Planned length',
      'rm.editLoc': 'Edit location', 'rm.scrap': 'Scrap', 'rm.flag': 'Flag for next batch', 'rm.unflag': 'Remove flag', 'rm.reopen': 'Back to open',
      'rm.loc.title': 'Location of {id}', 'rm.loc.label': 'Floor location (ZONE-BAY-LEVEL)', 'rm.loc.bad': 'Not in ZONE-BAY-LEVEL form (e.g. R-03-1) — saved anyway.',
      'rm.reason': 'Reason (audit log)', 'rm.reason.loc': 'Remnant moved', 'rm.scrap.title': 'Scrap {id}?', 'rm.scrap.body': '{len} of {prod}. It leaves the inventory and counts as scrap ({kg}).',
      'rm.reason.flag': 'Planning: fill this remnant in the next batch', 'rm.reason.unflag': 'Planning: flag removed', 'rm.reason.reopen': 'Back in stock',
      'rm.add.title': 'Add a remnant found on the floor', 'rm.add.product': 'Bar product', 'rm.add.len': 'Length (whole piece)', 'rm.add.loc': 'Location', 'rm.add.ok': 'Add remnant',
      'rm.add.need': 'Choose a bar product and enter a length.', 'rm.add.tooLong': 'Longer than a full bar ({len}).', 'rm.added': 'Remnant {id} added.', 'rm.reason.add': 'Found on the floor',
      'rm.aging.title': 'Open remnants older than {n} weeks', 'rm.aging.sub': 'Setting “remnant aging” = {n} weeks. The nest already offers every open remnant before new bars; an old remnant the plan does not use usually has no part that fits — flag it for planning to fill it next week, or scrap it.',
      'rm.aging.none': 'No open remnant is older than {n} weeks.', 'rm.editSetting': 'Machines & rules',
      'rm.inPlan.used': 'cut on bar #{seq} ({m})', 'rm.inPlan.nofit': 'not used — no piece fits / no loose demand', 'rm.inPlan.nogroup': 'not used — bar product not in this batch',
      'rm.inPlan.after': 'added after nest run #{n}', 'rm.inPlan.none': 'no nest run',
      'rm.b.title': 'What the plan of WO {wo} creates and consumes', 'rm.b.sub': 'Planned = nest run #{n}. Floor = remnants actually tagged or cut so far from operator confirmations.',
      'rm.b.noPlan': 'Run the nest to see the remnants this batch will create and consume.',
      'rm.b.create': 'Remnants to create', 'rm.b.createdFloor': 'Tagged on the floor', 'rm.b.consume': 'Remnants to cut', 'rm.b.consumedFloor': 'Cut on the floor',
      'rm.b.col.prod': 'Bar product', 'rm.b.col.plan': 'Planned', 'rm.b.col.floor': 'Floor', 'rm.b.col.pc': 'Planned to cut', 'rm.b.col.cut': 'Cut',
      'rm.b.diff': '{n} differ from plan', 'rm.b.pending': 'waiting for confirmations',
      'rm.tag.title': 'Remnant tag — format proposal', 'rm.tag.sub': 'Plan open item 6: label printer or handwritten. One tag per remnant, written or stuck on the piece; the ID is also what the cut plan tells the operator to write.',
      'rm.tag.id': 'ID', 'rm.tag.id.d': 'R-<work order>-<nnn>, numbered in cut order when the plan is approved (e.g. R-26-12071-001). Found on the floor: R-M-<nnn>. Demo samples: SAMPLE-R<nnn>.',
      'rm.tag.loc': 'Location', 'rm.tag.loc.d': 'ZONE-BAY-LEVEL. Zone = remnant rack by machine (R Sierra Cinta, P Péndulo, M Metalera), bay = slot of the bar product (01–nn), level 1 ≥ 120", 2 = 48–120", 3 < 48".',
      'rm.tag.example': 'Example', 'rm.tag.head': 'METALIUM · REMNANT', 'rm.tag.barcode': 'barcode (mock)', 'rm.tag.from': 'From', 'rm.tag.date': 'Date', 'rm.tag.preview': 'Tag preview',
      'rm.tag.exampleNote': 'Example from the plan (not created yet)',
    },
    es: {
      'rm.title': 'Remanentes', 'rm.sub': 'Cada sobrante útil lleva ID, etiqueta y ubicación en piso, y el nesting lo ofrece antes que barras nuevas (plan §8, §7.1).',
      'rm.add': 'Agregar remanente', 'rm.loadSample': 'Cargar remanentes de muestra', 'rm.loadSample.tip': 'Diez sobrantes creíbles de productos barra de este lote, de 1 a 9 semanas. Datos de demo, marcados MUESTRA.',
      'rm.loadSample.frozen': 'El plan de la OT {wo} está liberado y congelado — carga las muestras antes de correr el nesting.',
      'rm.loaded': '{n} remanentes de muestra cargados (MUESTRA). Vuelve a correr el nesting: los remanentes abiertos se cortan primero.',
      'rm.formatBadge': 'ID y ubicación: propuesta', 'rm.formatBadge.tip': 'El formato de etiqueta y los códigos de ubicación aún no se deciden (pendiente 6 del plan). Esto es una propuesta.',
      'rm.st.open': 'Abiertos', 'rm.st.open.sub': '{kg} en inventario', 'rm.st.aged': 'Más de {n} sem', 'rm.st.aged.sub': 'forzar en el siguiente lote', 'rm.st.used': 'Usados', 'rm.st.scrapped': 'Desechados',
      'rm.st.batch': 'Etiquetados en piso', 'rm.st.batch.sub': 'de {n} que crea el plan de la OT {wo}', 'rm.st.batch.none': 'aún sin plan',
      'rm.tab.inventory': 'Inventario', 'rm.tab.aging': 'Antigüedad', 'rm.tab.batch': 'Este lote: plan vs piso', 'rm.tab.tag': 'Formato de etiqueta y ubicación',
      'rm.empty.title': 'Aún no hay remanentes registrados', 'rm.empty.body': 'La planta no registra sobrantes hoy. Aparecen aquí cuando los operadores confirman barras en el plan de corte, cuando alguien agrega uno encontrado en piso o — para la demo — al cargar los remanentes de muestra y recalcular el nesting para verlos usados primero.',
      'rm.stale': 'El inventario cambió desde la corrida #{n}', 'rm.stale.body': 'Vuelve a correr el nesting para que el plan corte estos remanentes antes que barras nuevas.', 'rm.openNest': 'Abrir plan de nesting',
      'rm.col.id': 'ID', 'rm.col.len': 'Largo', 'rm.col.kg': 'kg', 'rm.col.loc': 'Ubicación', 'rm.col.age': 'Antigüedad', 'rm.col.src': 'Origen', 'rm.col.status': 'Estado',
      'rm.col.inPlan': 'En el plan actual', 'rm.f.status': 'Estado', 'rm.f.product': 'Producto barra', 'rm.f.source': 'Origen',
      'rm.status.open': 'abierto', 'rm.status.used': 'usado', 'rm.status.scrapped': 'desechado',
      'rm.src.nest': 'plan de corte', 'rm.src.sample': 'muestra', 'rm.src.manual': 'manual', 'rm.src.bar': 'OT {wo} · barra #{seq}',
      'rm.usedBy': 'cortado en #{seq}', 'rm.flagged': 'marcado', 'rm.flagged.tip': 'Marcado por planeación para llenarlo en el siguiente lote.',
      'rm.days': '{n} d', 'rm.planned': 'planeado', 'rm.unplanned': 'no planeado', 'rm.unplanned.tip': 'Creado por un reporte de problema (el sobrante fue distinto al plan).',
      'rm.d.details': 'Remanente', 'rm.d.created': 'Creado', 'rm.d.by': 'Creado por', 'rm.d.usable': 'Largo útil (sin despunte)', 'rm.d.planned': 'Largo planeado',
      'rm.editLoc': 'Cambiar ubicación', 'rm.scrap': 'Desechar', 'rm.flag': 'Marcar para el siguiente lote', 'rm.unflag': 'Quitar marca', 'rm.reopen': 'Regresar a abierto',
      'rm.loc.title': 'Ubicación de {id}', 'rm.loc.label': 'Ubicación en piso (ZONA-BAHÍA-NIVEL)', 'rm.loc.bad': 'No tiene la forma ZONA-BAHÍA-NIVEL (p. ej. R-03-1) — se guarda de todos modos.',
      'rm.reason': 'Motivo (bitácora)', 'rm.reason.loc': 'Remanente reubicado', 'rm.scrap.title': '¿Desechar {id}?', 'rm.scrap.body': '{len} de {prod}. Sale del inventario y cuenta como desperdicio ({kg}).',
      'rm.reason.flag': 'Planeación: llenar este remanente en el siguiente lote', 'rm.reason.unflag': 'Planeación: marca retirada', 'rm.reason.reopen': 'De regreso al inventario',
      'rm.add.title': 'Agregar un remanente encontrado en piso', 'rm.add.product': 'Producto barra', 'rm.add.len': 'Largo (pieza completa)', 'rm.add.loc': 'Ubicación', 'rm.add.ok': 'Agregar remanente',
      'rm.add.need': 'Elige un producto barra y escribe un largo.', 'rm.add.tooLong': 'Más largo que una barra completa ({len}).', 'rm.added': 'Remanente {id} agregado.', 'rm.reason.add': 'Encontrado en piso',
      'rm.aging.title': 'Remanentes abiertos con más de {n} semanas', 'rm.aging.sub': 'Ajuste “antigüedad de remanente” = {n} semanas. El nesting ya ofrece todo remanente abierto antes que barras nuevas; uno viejo que el plan no usa normalmente no tiene pieza que quepa — márcalo para que planeación lo llene la siguiente semana, o deséchalo.',
      'rm.aging.none': 'Ningún remanente abierto tiene más de {n} semanas.', 'rm.editSetting': 'Máquinas y reglas',
      'rm.inPlan.used': 'se corta en la barra #{seq} ({m})', 'rm.inPlan.nofit': 'no se usa — ninguna pieza cabe / sin demanda suelta', 'rm.inPlan.nogroup': 'no se usa — el producto no está en este lote',
      'rm.inPlan.after': 'agregado después de la corrida #{n}', 'rm.inPlan.none': 'sin corrida de nesting',
      'rm.b.title': 'Lo que crea y consume el plan de la OT {wo}', 'rm.b.sub': 'Planeado = corrida #{n}. Piso = remanentes realmente etiquetados o cortados según las confirmaciones de los operadores.',
      'rm.b.noPlan': 'Corre el nesting para ver los remanentes que este lote creará y consumirá.',
      'rm.b.create': 'Remanentes a crear', 'rm.b.createdFloor': 'Etiquetados en piso', 'rm.b.consume': 'Remanentes a cortar', 'rm.b.consumedFloor': 'Cortados en piso',
      'rm.b.col.prod': 'Producto barra', 'rm.b.col.plan': 'Planeado', 'rm.b.col.floor': 'Piso', 'rm.b.col.pc': 'Planeado a cortar', 'rm.b.col.cut': 'Cortado',
      'rm.b.diff': '{n} distintos al plan', 'rm.b.pending': 'esperando confirmaciones',
      'rm.tag.title': 'Etiqueta de remanente — propuesta de formato', 'rm.tag.sub': 'Pendiente 6 del plan: impresora de etiquetas o a mano. Una etiqueta por remanente, escrita o pegada en la pieza; el ID es también lo que el plan de corte le pide escribir al operador.',
      'rm.tag.id': 'ID', 'rm.tag.id.d': 'R-<orden>-<nnn>, numerado en orden de corte al aprobar el plan (p. ej. R-26-12071-001). Encontrados en piso: R-M-<nnn>. Muestras de demo: SAMPLE-R<nnn>.',
      'rm.tag.loc': 'Ubicación', 'rm.tag.loc.d': 'ZONA-BAHÍA-NIVEL. Zona = rack de remanentes por máquina (R Sierra Cinta, P Péndulo, M Metalera), bahía = lugar del producto barra (01–nn), nivel 1 ≥ 120", 2 = 48–120", 3 < 48".',
      'rm.tag.example': 'Ejemplo', 'rm.tag.head': 'METALIUM · REMANENTE', 'rm.tag.barcode': 'código de barras (maqueta)', 'rm.tag.from': 'Origen', 'rm.tag.date': 'Fecha', 'rm.tag.preview': 'Vista de etiqueta',
      'rm.tag.exampleNote': 'Ejemplo del plan (aún no creado)',
    },
  });

  const WEEK = 7 * 86400000;
  const LOC_RE = /^[A-Z]{1,3}-\d{2}-\d$/;
  const STATUS_TONE = { open: 'green', used: 'blue', scrapped: 'red' };

  function prodName(code) { const it = App.sel.stockItem(code) || App.idx.stockByCode[code]; return it ? it.name : ''; }
  function kgOf(r) { return App.floor ? App.floor.remnantKg(r) : null; }
  function ageW(r) { return (Date.now() - Date.parse(r.created_at)) / WEEK; }
  function ageText(r) { const w = ageW(r); return w < 2 ? t('rm.days', { n: Math.max(0, Math.floor(w * 7)) }) : F.weeks(w, 0); }
  function srcText(r) {
    if (r.source === 'nest') return r.source_seq ? t('rm.src.bar', { wo: r.source_batch, seq: r.source_seq }) : 'WO ' + (r.source_batch || '—');
    return t('rm.src.' + (r.source || 'manual'));
  }
  function statusHtml(r) {
    let s = `<span class="mn-badge mod-${STATUS_TONE[r.status] || 'gray'}">${esc(t('rm.status.' + r.status))}</span>`;
    if (r.status === 'used' && r.used_bar) { const j = App.floor && App.floor.model() && App.floor.model().byKey[r.used_bar]; if (j) s += ` <span class="mn-muted mn-smaller">${esc(t('rm.usedBy', { seq: j.bg.seq }))}</span>`; }
    if (r.flagged && r.status === 'open') s += ` <span class="mn-badge mod-orange" data-tip="${esc(t('rm.flagged.tip'))}">${esc(t('rm.flagged'))}</span>`;
    return s;
  }
  function idHtml(r) {
    return `<span class="mn-rm-id">${esc(r.id)}</span>` + // SAMPLE badge sits in the Source column

      (r.source === 'nest' && r.planned === false ? ` <span class="mn-badge mod-orange" data-tip="${esc(t('rm.unplanned.tip'))}">${esc(t('rm.unplanned'))}</span>` : '');
  }
  function inPlan(r) {
    const s = App.state, R = s.nest.result;
    if (!R) return { text: t('rm.inPlan.none'), tone: 'muted' };
    const c = (R.remnantsConsumed || []).find((x) => x.id === r.id);
    if (c) { const j = App.floor && App.floor.model() && App.floor.model().byKey[c.bar_group_key]; return { text: t('rm.inPlan.used', { seq: j ? j.bg.seq : '?', m: c.machine }), tone: 'green' }; }
    const u = (R.remnantsUnused || []).find((x) => x.id === r.id);
    if (u) return { text: t(u.reason === 'no_group_for_stock_code' ? 'rm.inPlan.nogroup' : 'rm.inPlan.nofit'), tone: 'orange' };
    return { text: t('rm.inPlan.after', { n: s.nest.runNo }), tone: 'muted' };
  }

  // ------------------------------------------------------------------ tag (label mock)
  function barcode(id) {
    const svg = svgEl('svg', { class: 'mn-rm-barcode', viewBox: '0 0 200 40', preserveAspectRatio: 'none', 'aria-label': t('rm.tag.barcode') });
    let x = 4;
    const str = '*' + id + '*';
    for (let i = 0; i < str.length && x < 196; i++) {
      const c = str.charCodeAt(i);
      const ws = [1 + (c % 3), 1 + ((c >> 2) % 2), 1 + ((c >> 3) % 3), 1 + ((c >> 1) % 2)];
      ws.forEach((w, k) => { if (k % 2 === 0) svg.appendChild(svgEl('rect', { x, y: 0, width: w * 1.3, height: 40 })); x += w * 1.3 + 0.8; });
    }
    return svg;
  }
  function tagNode(r, note) {
    const it = App.sel.stockItem(r.stock_code) || {};
    return h('div.mn-rm-tagwrap',
      h('div.mn-rm-tag',
        h('div.mn-rm-tag-top', h('span.mn-rm-tag-head', t('rm.tag.head')), barcode(r.id)),
        h('div.mn-rm-tag-id', r.id),
        h('div.mn-rm-tag-prod', h('b', r.stock_code), ' ', it.name || prodName(r.stock_code)),
        h('div.mn-rm-tag-row',
          h('div.mn-rm-tag-len', F.inch(r.length_in), h('span', ' · ' + F.m(r.length_in / 39.3701))),
          h('div.mn-rm-tag-loc', r.location || '—')),
        h('div.mn-rm-tag-foot',
          h('span', t('rm.tag.date') + ': ' + F.date(r.created_at)),
          h('span', t('rm.tag.from') + ': ' + (r.sample ? 'SAMPLE' : srcText(r))),
          kgOf(r) != null ? h('span', F.kg(kgOf(r), 1)) : null)),
      h('div.mn-rm-tag-badges', UI.assumed(t('rm.formatBadge.tip')), r.sample ? UI.sample() : null, note ? h('span.mn-muted.mn-smaller', note) : null));
  }

  // ------------------------------------------------------------------ actions
  function editLocation(r) {
    let val = r.location || '';
    const inp = h('input.mn-rm-locin', { type: 'text', value: val, placeholder: 'R-03-1', autocomplete: 'off' });
    const warn = h('div.mn-rm-warn');
    const reason = h('textarea.mn-ask-input', { rows: 2, placeholder: t('rm.reason.loc') });
    const chk = () => { val = inp.value.trim().toUpperCase(); warn.textContent = val && !LOC_RE.test(val) ? t('rm.loc.bad') : ''; };
    inp.addEventListener('input', chk);
    UI.modal({ title: t('rm.loc.title', { id: r.id }), width: 480,
      content: h('div', h('label.mn-ask-label', t('rm.loc.label')), inp, warn, h('div.mn-muted.mn-smaller.mn-rm-hint', t('rm.tag.loc.d')), h('label.mn-ask-label.mn-rm-mt', t('rm.reason')), reason),
      buttons: [{ label: t('c.cancel') }, { label: t('c.save'), cta: true, onClick: () => { chk(); if (!val) return false; App.updateRemnant(r.id, { location: val }, reason.value.trim() || t('rm.reason.loc')); UI.notice(t('n.saved'), { tone: 'success' }); } }] });
  }
  async function scrap(r) {
    const why = await UI.ask({ title: t('rm.scrap.title', { id: r.id }), body: t('rm.scrap.body', { len: F.inch(r.length_in), prod: r.stock_code + ' ' + prodName(r.stock_code), kg: F.kg(kgOf(r), 1) }), required: true, ok: t('rm.scrap') });
    if (why == null) return;
    App.updateRemnant(r.id, { status: 'scrapped', scrapped_at: new Date().toISOString() }, why);
    UI.notice(t('n.saved'), { tone: 'success' });
  }
  function addModal() {
    const st = { code: '', len: null, loc: '' };
    const items = App.state.master.stockItems.slice().sort((a, b) => a.code.localeCompare(b.code));
    const sel = UI.select({ options: [{ value: '', label: '—' }].concat(items.map((x) => ({ value: x.code, label: x.code + '  ' + x.name }))), value: '', cls: 'mn-rm-prodsel', onChange: (v) => { st.code = v; suggest(); } });
    const locIn = h('input.mn-rm-locin', { type: 'text', placeholder: 'R-03-1', autocomplete: 'off' });
    locIn.addEventListener('input', () => { st.loc = locIn.value.trim().toUpperCase(); locIn.dataset.touched = '1'; });
    const suggest = () => {
      if (locIn.dataset.touched || !st.code || st.len == null) return;
      const it = App.sel.stockItem(st.code) || {};
      st.loc = App.floor.proposeLocation(st.code, (it.machines || [])[0], st.len); locIn.value = st.loc;
    };
    const err = h('div.mn-ask-error');
    const reason = h('textarea.mn-ask-input', { rows: 2, placeholder: t('rm.reason.add') });
    UI.modal({ title: t('rm.add.title'), width: 560, cls: 'mn-rm-modal',
      content: h('div', h('label.mn-ask-label', t('rm.add.product')), sel,
        h('label.mn-ask-label.mn-rm-mt', t('rm.add.len')), App.floor.lengthInput({ onChange: (v) => { st.len = v; suggest(); } }),
        h('label.mn-ask-label.mn-rm-mt', t('rm.add.loc')), locIn, h('div.mn-muted.mn-smaller.mn-rm-hint', t('rm.tag.loc.d')),
        h('label.mn-ask-label.mn-rm-mt', t('rm.reason')), reason, err),
      buttons: [{ label: t('c.cancel') }, { label: t('rm.add.ok'), cta: true, icon: 'plus', onClick: () => {
        if (!st.code || !(st.len > 0)) { err.textContent = t('rm.add.need'); return false; }
        const it = App.sel.stockItem(st.code);
        if (it && st.len > it.bar_length_in) { err.textContent = t('rm.add.tooLong', { len: F.inch(it.bar_length_in) }); return false; }
        let max = 0; for (const r of App.state.remnants) { const m = /^R-M-(\d+)$/.exec(r.id); if (m) max = Math.max(max, +m[1]); }
        const id = 'R-M-' + String(max + 1).padStart(3, '0');
        App.addRemnant({ id, stock_code: st.code, length_in: Math.round(st.len * 10000) / 10000, location: st.loc || App.floor.proposeLocation(st.code, it && it.machines && it.machines[0], st.len),
          source: 'manual', source_batch: null, source_bar: null, sample: false, machine: it && it.machines ? it.machines[0] : null }, reason.value.trim() || t('rm.reason.add'));
        UI.notice(t('rm.added', { id }), { tone: 'success' });
      } }] });
  }

  // ------------------------------------------------------------------ render
  function render(el, ctx) {
    const s = App.state, loc = ctx.local;
    loc.tab = loc.tab || 'inventory';
    loc.inv = loc.inv || { filters: { status: 'open' } };
    const R = s.remnants;
    const wo = s.batch ? s.batch.wo : null;
    const agingW = s.settings.remnant_aging_weeks;
    const open = R.filter((r) => r.status === 'open');
    const aged = open.filter((r) => ageW(r) > agingW).sort((a, b) => ageW(b) - ageW(a));
    const res = s.nest.result;
    const planCreate = res ? App.util.sum(res.remnantsCreated || [], (x) => x.count) : null;
    const floorCreated = wo ? R.filter((r) => r.source === 'nest' && r.source_batch === wo) : [];
    const frozen = ['released', 'cutting', 'closed'].includes(s.status);

    const sampleBtn = UI.button(t('rm.loadSample'), { icon: 'flask', disabled: R.some((r) => r.sample) || frozen, tip: frozen ? t('rm.loadSample.frozen', { wo }) : t('rm.loadSample.tip'),
      onClick: () => { const n = App.loadSampleRemnants(); if (n) { loc.inv.filters = { status: 'open' }; UI.notice(t('rm.loaded', { n }), { tone: 'success', timeout: 6000 }); } } });
    const page = UI.page({ title: t('rm.title'), icon: 'recycle', sub: t('rm.sub'),
      badges: [UI.assumed(t('rm.formatBadge.tip')), R.some((r) => r.sample) ? UI.sample() : null].filter(Boolean),
      actions: [UI.button(t('rm.add'), { icon: 'plus', onClick: addModal }), h('span.mn-rm-samplebtn', sampleBtn, UI.sample(t('rm.loadSample.tip')))] });
    page.classList.add('mn-rm');

    page.appendChild(UI.stats([
      { label: t('rm.st.open'), value: F.int(open.length), sub: t('rm.st.open.sub', { kg: F.kg(App.util.sum(open, kgOf), 0) }), icon: 'recycle', tone: 'green' },
      { label: t('rm.st.aged', { n: agingW }), value: F.int(aged.length), sub: t('rm.st.aged.sub'), icon: 'clock', tone: aged.length ? 'orange' : null, badge: s.settings.assumed.remnant_aging_weeks ? UI.assumed() : null },
      { label: t('rm.st.used'), value: F.int(R.filter((r) => r.status === 'used').length), icon: 'scissors', tone: 'blue' },
      { label: t('rm.st.scrapped'), value: F.int(R.filter((r) => r.status === 'scrapped').length), icon: 'trash', tone: R.some((r) => r.status === 'scrapped') ? 'red' : null },
      { label: t('rm.st.batch'), value: F.int(floorCreated.length), sub: planCreate != null ? t('rm.st.batch.sub', { n: F.int(planCreate), wo }) : t('rm.st.batch.none'), icon: 'tag', tone: 'accent' },
    ]));
    page.appendChild(h('div.mn-gap'));

    if (res && s.nest.stale && !frozen && open.length) {
      page.appendChild(h('div.mn-banner.mod-accent', h('div.mn-banner-ic', icon('refresh-cw')),
        h('div.mn-banner-text', h('div.mn-banner-title', t('rm.stale', { n: s.nest.runNo })), h('div.mn-banner-sub', t('rm.stale.body'))),
        h('div.mn-banner-actions', UI.button(t('rm.openNest'), { cta: true, icon: 'layers', onClick: () => App.open('nesting-plan') }))));
    }

    page.appendChild(UI.tabs({ active: loc.tab, onChange: (id) => { loc.tab = id; ctx.rerender(); }, tabs: [
      { id: 'inventory', label: t('rm.tab.inventory'), icon: 'list', count: R.length },
      { id: 'aging', label: t('rm.tab.aging'), icon: 'clock', count: aged.length },
      { id: 'batch', label: t('rm.tab.batch'), icon: 'layers' },
      { id: 'tag', label: t('rm.tab.tag'), icon: 'tag' },
    ] }));

    if (loc.tab === 'inventory') page.appendChild(inventory(R, loc, ctx));
    else if (loc.tab === 'aging') page.appendChild(aging(aged, agingW, loc));
    else if (loc.tab === 'batch') page.appendChild(batchView(wo, floorCreated));
    else page.appendChild(tagFormat(R));
    page.appendChild(UI.provenance(['plan', 'app'], t('rm.formatBadge')));
    el.appendChild(page);
  }

  function rowDetail(r) {
    const it = App.sel.stockItem(r.stock_code) || {};
    const acts = [];
    if (r.status === 'open') {
      acts.push(UI.button(t('rm.editLoc'), { small: true, icon: 'pencil', onClick: () => editLocation(r) }));
      acts.push(UI.button(r.flagged ? t('rm.unflag') : t('rm.flag'), { small: true, icon: 'flag', onClick: () => App.updateRemnant(r.id, { flagged: !r.flagged }, t(r.flagged ? 'rm.reason.unflag' : 'rm.reason.flag')) }));
      acts.push(UI.button(t('rm.scrap'), { small: true, icon: 'trash', warning: true, onClick: () => scrap(r) }));
    } else if (r.status === 'scrapped') {
      acts.push(UI.button(t('rm.reopen'), { small: true, icon: 'rotate-ccw', onClick: () => App.updateRemnant(r.id, { status: 'open' }, t('rm.reason.reopen')) }));
    }
    const plan = inPlan(r);
    return h('div.mn-rm-detail',
      tagNode(r),
      h('div.mn-rm-dinfo',
        UI.kv([
          [t('c.barProduct'), [h('span.mn-code', r.stock_code), ' ', it.name || '']],
          [t('rm.col.len'), F.inch(r.length_in) + '  (' + F.num(r.length_in, 3) + '" · ' + F.m(r.length_in / 39.3701) + ')'],
          r.source === 'nest' && it.trim_in != null ? [t('rm.d.usable'), F.inch(r.length_in - it.trim_in)] : null,
          r.planned_length_in != null && Math.abs(r.planned_length_in - r.length_in) > 0.01 ? [t('rm.d.planned'), F.inch(r.planned_length_in)] : null,
          [t('rm.col.kg'), F.kg(kgOf(r), 2)],
          [t('rm.col.loc'), h('span.mn-mono', r.location || '—')],
          [t('rm.d.created'), F.dateTime(r.created_at) + ' · ' + ageText(r)],
          [t('rm.col.src'), r.sample ? UI.sample() : srcText(r)],
          r.status === 'open' ? [t('rm.col.inPlan'), h('span.mn-c-' + plan.tone, plan.text)] : null,
        ]),
        acts.length ? h('div.mn-row.mn-rm-acts', acts) : null));
  }

  function inventory(R, loc, ctx) {
    if (!R.length) {
      return h('div', UI.empty({ icon: 'recycle', title: t('rm.empty.title'), body: t('rm.empty.body'),
        actions: [UI.button(t('rm.add'), { icon: 'plus', onClick: addModal }), UI.button(t('cp.title'), { icon: 'tablet', onClick: () => App.open('cut-plan') })] }),
        exampleTag());
    }
    const prods = Array.from(new Set(R.map((r) => r.stock_code))).sort();
    void ctx;
    return UI.table({ rows: R.slice().sort((a, b) => (a.created_at < b.created_at ? 1 : -1)), rowKey: (r) => r.id, state: loc.inv, searchPlaceholder: t('c.search'), maxHeight: '64vh',
      filters: [
        { key: 'status', label: t('rm.f.status'), options: ['open', 'used', 'scrapped'].map((x) => ({ value: x, label: t('rm.status.' + x) + ' (' + R.filter((r) => r.status === x).length + ')' })), test: (r, v) => r.status === v },
        { key: 'product', label: t('rm.f.product'), options: prods.map((c) => ({ value: c, label: c + ' ' + prodName(c).slice(0, 28) })), test: (r, v) => r.stock_code === v },
        { key: 'source', label: t('rm.f.source'), options: ['nest', 'sample', 'manual'].map((x) => ({ value: x, label: t('rm.src.' + x) })), test: (r, v) => r.source === v },
      ],
      rowClass: (r) => (r.status !== 'open' ? 'is-muted' : ageW(r) > App.state.settings.remnant_aging_weeks ? 'is-warn' : ''),
      detail: rowDetail,
      columns: [
        { key: 'id', label: t('rm.col.id'), html: idHtml },
        { key: 'stock_code', label: t('c.barProduct'), value: (r) => r.stock_code + ' ' + prodName(r.stock_code), html: (r) => `<span class="mn-code">${esc(r.stock_code)}</span> <span class="mn-trunc mn-muted" style="max-width:170px">${esc(prodName(r.stock_code))}</span>` },
        { key: 'length_in', label: t('rm.col.len'), align: 'right', html: (r) => `<span class="mn-strong">${esc(F.inch(r.length_in))}</span> <span class="mn-muted mn-smaller">${esc(F.m(r.length_in / 39.3701))}</span>` },
        { key: 'kg', label: t('rm.col.kg'), align: 'right', value: kgOf, html: (r) => esc(F.num(kgOf(r), 1)) },
        { key: 'location', label: t('rm.col.loc'), html: (r) => `<span class="mn-mono">${esc(r.location || '—')}</span>` },
        { key: 'age', label: t('rm.col.age'), align: 'right', value: (r) => ageW(r), html: (r) => `<span class="${ageW(r) > App.state.settings.remnant_aging_weeks && r.status === 'open' ? 'mn-c-orange mn-strong' : ''}">${esc(ageText(r))}</span>` },
        { key: 'source', label: t('rm.col.src'), value: srcText, html: (r) => (r.sample ? `<span class="mn-badge mod-sample">${esc(t('b.sample'))}</span>` : esc(srcText(r))) },
        { key: 'status', label: t('rm.col.status'), html: statusHtml },
      ],
      footer: (vis) => h('span', t('c.total') + ': ' + F.int(vis.length) + ' · ' + F.kg(App.util.sum(vis, kgOf), 0) + ' · ' + F.inch(App.util.sum(vis, (r) => r.length_in))),
    });
  }

  function exampleTag() {
    const M = App.floor && App.floor.model();
    const j = M && M.jobs.find((x) => x.remIds);
    if (!j) return null;
    const r = { id: j.remIds[0], stock_code: j.g.stock_code, length_in: j.bg.end_offcut_in, location: App.floor.proposeLocation(j.g.stock_code, j.machine, j.bg.end_offcut_in),
      created_at: new Date().toISOString(), source: 'nest', source_batch: App.state.batch.wo, source_seq: j.bg.seq };
    return UI.card({ title: t('rm.tag.preview'), icon: 'tag', sub: t('rm.tag.exampleNote'), cls: 'mn-rm-excard' }, tagNode(r));
  }

  function aging(aged, n, loc) {
    const wrap = h('div');
    wrap.appendChild(h('p.mn-muted.mn-small', t('rm.aging.sub', { n }), ' ', UI.button(t('rm.editSetting'), { small: true, icon: 'sliders', onClick: () => App.open('machines') })));
    if (!aged.length) { wrap.appendChild(UI.callout('success', t('rm.aging.none', { n }))); return wrap; }
    loc.aging = loc.aging || {};
    wrap.appendChild(UI.section(t('rm.aging.title', { n }), { count: aged.length }));
    wrap.appendChild(UI.table({ rows: aged, rowKey: (r) => r.id, state: loc.aging, search: false, detail: rowDetail, rowClass: () => 'is-warn',
      columns: [
        { key: 'id', label: t('rm.col.id'), html: idHtml },
        { key: 'stock_code', label: t('c.barProduct'), value: (r) => r.stock_code + ' ' + prodName(r.stock_code), html: (r) => `<span class="mn-code">${esc(r.stock_code)}</span> <span class="mn-trunc mn-muted" style="max-width:150px">${esc(prodName(r.stock_code))}</span>` },
        { key: 'length_in', label: t('rm.col.len'), align: 'right', html: (r) => `<span class="mn-strong">${esc(F.inch(r.length_in))}</span>` },
        { key: 'kg', label: t('rm.col.kg'), align: 'right', value: kgOf, html: (r) => esc(F.num(kgOf(r), 1)) },
        { key: 'location', label: t('rm.col.loc'), html: (r) => `<span class="mn-mono">${esc(r.location || '—')}</span>` },
        { key: 'age', label: t('rm.col.age'), align: 'right', value: ageW, html: (r) => `<span class="mn-c-orange mn-strong">${esc(ageText(r))}</span>` },
        { key: 'plan', label: t('rm.col.inPlan'), value: (r) => inPlan(r).text, html: (r) => { const p = inPlan(r); return `<span class="mn-c-${p.tone}">${esc(p.text)}</span>`; } },
        { key: 'flag', label: '', sort: false, html: (r) => (r.flagged ? `<span class="mn-badge mod-orange">${esc(t('rm.flagged'))}</span>` : '') },
      ] }));
    return wrap;
  }

  function batchView(wo, floorCreated) {
    const s = App.state, res = s.nest.result;
    const wrap = h('div');
    if (!res || !wo) { wrap.appendChild(UI.callout('info', t('rm.b.noPlan'))); return wrap; }
    const created = res.remnantsCreated || [], consumed = res.remnantsConsumed || [];
    const floorUsed = s.remnants.filter((r) => r.status === 'used' && r.used_batch === wo);
    const diff = floorCreated.filter((r) => r.planned === false || (r.planned_length_in != null && Math.abs(r.planned_length_in - r.length_in) > 0.01)).length;
    const pc = App.util.sum(created, (x) => x.count), pk = App.util.sum(created, (x) => x.kg_total);
    wrap.appendChild(UI.section(t('rm.b.title', { wo }), { sub: t('rm.b.sub', { n: s.nest.runNo }) }));
    wrap.appendChild(UI.stats([
      { label: t('rm.b.create'), value: F.int(pc), unit: t('c.pcs'), sub: F.kg(pk), icon: 'layers', tone: 'accent' },
      { label: t('rm.b.createdFloor'), value: F.int(floorCreated.length), unit: '/ ' + F.int(pc), sub: (floorCreated.length ? F.kg(App.util.sum(floorCreated, kgOf)) : t('rm.b.pending')) + (diff ? ' · ' + t('rm.b.diff', { n: diff }) : ''), icon: 'tag', tone: 'green' },
      { label: t('rm.b.consume'), value: F.int(consumed.length), unit: t('c.pcs'), sub: F.kg(App.util.sum(consumed, (x) => x.kg)), icon: 'recycle', tone: 'blue' },
      { label: t('rm.b.consumedFloor'), value: F.int(floorUsed.length), unit: '/ ' + F.int(consumed.length), sub: floorUsed.length ? F.kg(App.util.sum(floorUsed, kgOf)) : t('rm.b.pending'), icon: 'scissors', tone: 'blue' },
    ]));
    // per bar product
    const by = {};
    const row = (code, machine) => (by[code] = by[code] || { code, machine, pc: 0, pk: 0, fc: 0, fk: 0, uc: 0, uf: 0 });
    for (const x of created) { const r = row(x.stock_code, x.machine); r.pc += x.count; r.pk += x.kg_total; }
    for (const x of consumed) row(x.stock_code, x.machine).uc++;
    for (const r of floorCreated) { const x = row(r.stock_code, r.machine); x.fc++; x.fk += kgOf(r) || 0; }
    for (const r of floorUsed) row(r.stock_code, r.machine).uf++;
    const rows = Object.values(by).sort((a, b) => App.MACHINE_IDS.indexOf(a.machine) - App.MACHINE_IDS.indexOf(b.machine) || a.code.localeCompare(b.code));
    const bar = (a, b) => `<span class="mn-rm-prog"><span style="width:${b ? Math.min(100, Math.round((a / b) * 100)) : 0}%"></span></span>`;
    wrap.appendChild(h('div.mn-gap'));
    wrap.appendChild(UI.table({ rows, rowKey: (r) => r.code, search: rows.length > 12, dense: true, maxHeight: '56vh',
      columns: [
        { key: 'machine', label: t('c.machine'), html: (r) => UI.machineHtml(r.machine) },
        { key: 'code', label: t('rm.b.col.prod'), value: (r) => r.code + ' ' + prodName(r.code), html: (r) => `<span class="mn-code">${esc(r.code)}</span> <span class="mn-trunc" style="max-width:190px">${esc(prodName(r.code))}</span>` },
        { key: 'pc', label: t('rm.b.create'), align: 'right', html: (r) => esc(F.int(r.pc)) + ' <span class="mn-muted mn-smaller">' + esc(F.kg(r.pk)) + '</span>' },
        { key: 'fc', label: t('rm.b.createdFloor'), align: 'right', html: (r) => `<span class="${r.fc && r.fc === r.pc ? 'mn-c-green' : ''}">${esc(F.int(r.fc))}</span> ${bar(r.fc, r.pc)}` },
        { key: 'uc', label: t('rm.b.col.pc'), align: 'right' },
        { key: 'uf', label: t('rm.b.col.cut'), align: 'right', html: (r) => (r.uc ? `${esc(F.int(r.uf))} ${bar(r.uf, r.uc)}` : '<span class="mn-null">—</span>') },
      ],
      footer: () => h('span', t('c.total') + ': ' + F.int(pc) + ' → ' + F.int(floorCreated.length) + ' · ' + F.int(consumed.length) + ' → ' + F.int(floorUsed.length)) }));
    return wrap;
  }

  function tagFormat(R) {
    const ex = R.find((r) => r.source === 'nest') || R[0];
    return h('div.mn-rm-format',
      UI.card({ title: t('rm.tag.title'), icon: 'tag', sub: t('rm.tag.sub'), actions: [UI.assumed(t('rm.formatBadge.tip'))] },
        UI.kv([[t('rm.tag.id'), t('rm.tag.id.d')], [t('rm.tag.loc'), t('rm.tag.loc.d')]])),
      ex ? UI.card({ title: t('rm.tag.example'), icon: 'tag', cls: 'mn-rm-excard' }, tagNode(ex)) : exampleTag());
  }

  App.registerView({ id: 'remnants', title: 'rm.title', folder: 'floor', order: 20, icon: 'recycle', roles: ['warehouse', 'operator'], render,
    actions: () => [{ icon: 'tablet', label: App.viewTitle('cut-plan'), onClick: () => App.open('cut-plan') }] });
})();
