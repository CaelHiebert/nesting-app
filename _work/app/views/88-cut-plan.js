/* ==========================================================================
   views/88-cut-plan.js — OPERATOR CUT PLAN (tablet at the saw), plan §10.2–10.3.
   One machine at a time, engine cut order, the current bar group drawn to scale,
   Done / partial / report problem / undo. Every confirmation writes App.logCut and
   the remnants it creates or consumes (audited).

   Also exposes App.floor (used by views/89-remnants.js):
     App.floor.model()            -> { jobs[], byMachine{m: jobs[]}, byKey{}, plannedRemnants } | null
                                     job = { key, bg (engine BarGroup), g (engine Group), machine, tone{part: idx},
                                             remIds[] (planned remnant IDs, remnant bars only), mi, prev, matChange }
     App.floor.doneBars()         -> { [bar_id]: bars confirmed }  (sum of cutLog[].bars)
     App.floor.proposeLocation(stock_code, machine, length_in) -> 'R-03-1'   (proposal, plan open item 6)
     App.floor.remnantId(wo, n)   -> 'R-26-12071-001'                         (proposal, plan open item 6)
     App.floor.parseInch('65 11/16') -> 65.6875   (also '65-11/16', '65.69', '11/16'; null if invalid)
     App.floor.remnantKg(r)       -> kg of a remnant from its bar product's kg/m
     App.floor.lengthInput / stepper  small touch widgets

   CUT-LOG ENTRY written here (one per confirmation of one engine bar group, via App.logCut):
     bar_id (= BarGroup.key), group_key, machine, stock_code, bars (bars this entry confirms),
     status 'done'|'problem', problem null|'short_bar'|'defect'|'miscut'|'remnant_differs',
     actual_leftover_in (per bar, engine convention = usable leftover EXCLUDING trim; null = as planned),
     scrap_in (extra scrap in inches for the whole entry beyond the plan; 0 default), notes,
     + seq, source_type 'new'|'remnant', used_remnant_id, remnant_ids[] (created), actual_stock_length_in
       (short bar only), demo (true when written by the demo fast path).
   Sum of bars per bar_id never exceeds BarGroup.repeat. Undo removes the machine's last entry,
   deletes the remnants it created and re-opens the remnant it consumed (audited).
   REMNANT created per bar when (actual) leftover >= min_remnant_in:
     { id, stock_code, length_in = leftover + trim (physical), location, source 'nest', source_batch (WO),
       source_bar (BarGroup.key), source_seq, machine, planned: bool, planned_length_in }
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'cp.title': 'Cut plan', 'cp.sub': 'WO {wo} · nest run #{run} · {n} bar groups in cut order. Tap Done when a bar group is cut.',
      'cp.machine.progress': '{a} / {b} bar groups', 'cp.bars': '{a} / {b} bars', 'cp.kg': '{a} / {b} kg',
      'cp.state.none': 'No approved cutting plan yet', 'cp.state.none.body': 'Planning runs the nesting, checks it and approves it. The cut plan appears here as soon as it is approved, and confirmations open when the release list goes to the warehouse.',
      'cp.state.notApproved': 'The plan is nested but not approved', 'cp.state.notApproved.body': 'Nest run #{n} is waiting for planning to approve it. Operators only cut approved and released plans.',
      'cp.openNest': 'Open nesting plan', 'cp.openOverview': 'Batch overview', 'cp.openRelease': 'Release list',
      'cp.banner.approved': 'Preview — approved, not released yet', 'cp.banner.approved.sub': 'This is what the saw will cut. Confirmations open when planning releases the list to the warehouse.',
      'cp.banner.stale': 'Inputs changed after approval', 'cp.banner.stale.sub': 'Planning should re-run and re-approve before release.',
      'cp.banner.released': 'Released — ready to cut', 'cp.banner.released.sub': 'The first Done moves the batch to Cutting.',
      'cp.banner.allDone': 'All {n} bar groups are confirmed', 'cp.banner.allDone.sub': 'Every bar of WO {wo} is cut and logged. Close the batch to freeze the actual consumption.',
      'cp.closeBatch': 'Close batch',
      'cp.job': 'Bar group {i} of {n}', 'cp.seq': 'cut order #{n}',
      'cp.matChange': 'Material change', 'cp.matChange.tip': 'Different bar product than the previous bar group — change material at the saw.',
      'cp.sameMat': 'Same material as before',
      'cp.newBar': 'New bar', 'cp.fetchRemnant': 'Fetch remnant', 'cp.fetchFrom': 'from {loc}', 'cp.barLen': 'Bar length {len} ({m})',
      'cp.remLen': 'Remnant length {len}',
      'cp.cutN': 'Cut × {n} bars', 'cp.cut1': 'Cut 1 bar', 'cp.bundle': '× {b} bundle of {n} bars', 'cp.bundles': '× {b} bundles of {n} bars',
      'cp.identical': 'identical bars — cut the stack at once', 'cp.loose': 'bars one by one',
      'cp.doneOf': '{a} of {b} bars done', 'cp.allDone': 'All bars of this group are done',
      'cp.left.remnant': 'Remnant → write the ID on each piece and store it', 'cp.left.remnantIds': 'Write {ids}', 'cp.left.store': 'store at {loc}',
      'cp.left.remnantLen': 'Leftover {len} incl. trim · usable {use}', 'cp.left.scrap': 'Scrap', 'cp.left.scrapLen': 'Offcut {len} incl. trim — below the {min} minimum. Scrap bin.',
      'cp.left.none': 'No leftover — only the {trim} trim', 'cp.proposal': 'ID and location format: proposal (plan open item 6)',
      'cp.col.part': 'Part', 'cp.col.len': 'Length', 'cp.col.perBar': 'Per bar', 'cp.col.bars': 'Bars', 'cp.col.total': 'Total',
      'cp.col.cda': 'C.D.A. to write', 'cp.col.op2': 'Op. 2',
      'cp.noCda': 'no C.D.A. — ask planning', 'cp.angle': 'cut at angle', 'cp.extra': 'extra', 'cp.extra.tip': 'This bar group cuts more than the work order needs (overproduction).',
      'cp.done': 'Done', 'cp.doneN': 'Done — {n} bars', 'cp.done1': 'Done — 1 bar', 'cp.partial': 'Confirm some bars…', 'cp.problem': 'Report problem',
      'cp.undo': 'Undo last', 'cp.undo.tip': 'Undo #{seq} · {bars} · {at}', 'cp.undo.title': 'Undo the last confirmation?',
      'cp.undo.body': 'Bar group #{seq} ({bars}) goes back to not cut. {r} remnants it created are deleted and a consumed remnant is put back in stock. The undo is logged.',
      'cp.undone': 'Confirmation of #{seq} undone.',
      'cp.confirmed': '#{seq} confirmed — {bars}', 'cp.confirmed.rem': '{r} remnants tagged', 'cp.confirmed.rem1': '1 remnant tagged', 'cp.nbars': '{n} bars', 'cp.1bar': '1 bar', 'cp.cutting': 'Batch is now Cutting',
      'cp.readOnly': 'Read-only preview — confirmations open after release.',
      'cp.next': 'Next', 'cp.next.none': 'Nothing after this on {m}', 'cp.queue': 'Queue · {m}', 'cp.queue.sub': 'Engine cut order: per bar product remnants first, then bundles, then loose bars.',
      'cp.hideDone': 'Hide done', 'cp.showDone': 'Show done ({n})', 'cp.q.bars': '× {n}', 'cp.q.bundle': 'bundle', 'cp.q.rem': 'remnant',
      'cp.q.toRem': '→ remnant', 'cp.q.scrap': 'scrap', 'cp.q.problem': 'problem reported',
      'cp.machineDone': '{m} is done', 'cp.machineDone.body': 'All {n} bar groups ({b} bars) on {m} are confirmed.', 'cp.goMachine': 'Go to {m}',
      'cp.log': 'Confirmations for this bar group', 'cp.log.entry': '{bars} · {u} · {at}',
      'cp.demo': 'Demo aid', 'cp.demo.body': 'Not part of the product: confirms every remaining bar group as planned so the KPI page can show actuals without hundreds of taps.',
      'cp.demo.machine': 'Confirm all remaining on {m} as planned ({g} groups · {b} bars)', 'cp.demo.all': 'All machines',
      'cp.demo.confirm': 'Confirm {g} bar groups ({b} bars) as cut exactly as planned? Each one is logged as a demo confirmation.',
      'cp.demo.done': '{g} bar groups confirmed (demo aid).', 'cp.demo.note': 'Demo aid: confirmed as planned',
      'cp.partial.title': 'Confirm some bars of #{seq}', 'cp.partial.body': 'How many bars of this group are cut now? The rest stays open.', 'cp.partial.ok': 'Confirm {bars}',
      'cp.p.title': 'Report a problem · #{seq}', 'cp.p.type': 'What happened?', 'cp.p.bars': 'Bars affected (confirmed as cut with this problem)',
      'cp.p.short_bar': 'Short bar', 'cp.p.short_bar.d': 'The stock bar is shorter than {len}', 'cp.p.defect': 'Defect', 'cp.p.defect.d': 'Bad material had to be cut away',
      'cp.p.miscut': 'Mis-cut', 'cp.p.miscut.d': 'Pieces cut wrong and scrapped', 'cp.p.remnant_differs': 'Leftover length differs', 'cp.p.remnant_differs.d': 'The end piece is not {len}',
      'cp.p.len.short_bar': 'Measured bar length', 'cp.p.len.remnant_differs': 'Measured end piece (incl. trim)', 'cp.p.len.defect': 'Length scrapped (all affected bars)', 'cp.p.len.miscut': 'Length of ruined pieces (all affected bars)',
      'cp.p.notes': 'Notes', 'cp.p.notes.ph': 'e.g. which part, what was wrong', 'cp.p.save': 'Save — confirm with problem',
      'cp.p.needType': 'Choose what happened.', 'cp.p.needLen': 'Enter a length, e.g. 65 11/16 or 65.69', 'cp.p.tooLong': 'Must be less than {len}',
      'cp.p.result.short': 'Leftover becomes {left} per bar ({type}).', 'cp.p.result.notFit': 'The bar is {d} short of the pieces — cut what fits and tell planning.',
      'cp.p.result.left': 'Leftover {left} per bar → {type}.', 'cp.p.type.remnant': 'tagged remnant', 'cp.p.type.scrap': 'scrap',
      'cp.p.miscut.hint': 'Tell planning which pieces must be re-cut.',
      'cp.p.problemLogged': 'Problem logged for #{seq} ({bars}).',
      'cp.len.bad': 'not a length', 'cp.len.ph': 'e.g. 65 11/16',
      'cp.reason.firstCut': 'First bar confirmed on {m}', 'cp.reason.remnant': 'Cut plan #{seq}: leftover tagged', 'cp.reason.used': 'Cut plan #{seq}: remnant cut',
      'cp.reason.undo': 'Operator undid the confirmation', 'cp.reason.undoRem': 'Undo of cut plan #{seq}',
      'cp.closed': 'Batch closed — cutting summary', 'cp.closed.sub': 'WO {wo} · {n} bar groups · {b} bars confirmed · {p} with a problem.',
      'cp.sum.machine': 'Machine', 'cp.sum.groups': 'Bar groups', 'cp.sum.bars': 'Bars', 'cp.sum.kg': 'Stock kg', 'cp.sum.problems': 'Problems',
      'cp.sum.rem': 'Remnants tagged', 'cp.sum.scrap': 'Extra scrap', 'cp.problems': 'Problems reported', 'cp.openKpis': 'Consumption KPIs', 'cp.openRemnants': 'Remnant inventory',
      'cp.col.when': 'When', 'cp.col.seq': '#', 'cp.col.problem': 'Problem', 'cp.col.left': 'Actual leftover', 'cp.col.scrap': 'Extra scrap',
      'cp.fullWidth': 'Hide sidebar (tablet)',
    },
    es: {
      'cp.title': 'Plan de corte', 'cp.sub': 'OT {wo} · corrida #{run} · {n} grupos de barras en orden de corte. Toca Listo cuando cortes un grupo.',
      'cp.machine.progress': '{a} / {b} grupos', 'cp.bars': '{a} / {b} barras', 'cp.kg': '{a} / {b} kg',
      'cp.state.none': 'Aún no hay plan de corte aprobado', 'cp.state.none.body': 'Planeación corre el nesting, lo revisa y lo aprueba. El plan de corte aparece aquí al aprobarse, y las confirmaciones se abren cuando la lista de surtido llega al almacén.',
      'cp.state.notApproved': 'El plan está calculado pero no aprobado', 'cp.state.notApproved.body': 'La corrida #{n} espera la aprobación de planeación. Los operadores solo cortan planes aprobados y liberados.',
      'cp.openNest': 'Abrir plan de nesting', 'cp.openOverview': 'Resumen del lote', 'cp.openRelease': 'Lista de surtido',
      'cp.banner.approved': 'Vista previa — aprobado, aún no liberado', 'cp.banner.approved.sub': 'Esto es lo que cortará la sierra. Las confirmaciones se abren cuando planeación libera la lista al almacén.',
      'cp.banner.stale': 'Cambiaron datos después de aprobar', 'cp.banner.stale.sub': 'Planeación debe recalcular y volver a aprobar antes de liberar.',
      'cp.banner.released': 'Liberado — listo para cortar', 'cp.banner.released.sub': 'El primer Listo pasa el lote a En corte.',
      'cp.banner.allDone': 'Los {n} grupos de barras están confirmados', 'cp.banner.allDone.sub': 'Todas las barras de la OT {wo} están cortadas y registradas. Cierra el lote para congelar el consumo real.',
      'cp.closeBatch': 'Cerrar lote',
      'cp.job': 'Grupo {i} de {n}', 'cp.seq': 'orden de corte #{n}',
      'cp.matChange': 'Cambio de material', 'cp.matChange.tip': 'Producto barra distinto al grupo anterior — cambiar material en la sierra.',
      'cp.sameMat': 'Mismo material que antes',
      'cp.newBar': 'Barra nueva', 'cp.fetchRemnant': 'Traer remanente', 'cp.fetchFrom': 'de {loc}', 'cp.barLen': 'Largo de barra {len} ({m})',
      'cp.remLen': 'Largo del remanente {len}',
      'cp.cutN': 'Cortar × {n} barras', 'cp.cut1': 'Cortar 1 barra', 'cp.bundle': '× {b} paquete de {n} barras', 'cp.bundles': '× {b} paquetes de {n} barras',
      'cp.identical': 'barras idénticas — cortar el paquete junto', 'cp.loose': 'barras una por una',
      'cp.doneOf': '{a} de {b} barras listas', 'cp.allDone': 'Todas las barras de este grupo están listas',
      'cp.left.remnant': 'Remanente → escribir el ID en cada pieza y guardarlo', 'cp.left.remnantIds': 'Escribir {ids}', 'cp.left.store': 'guardar en {loc}',
      'cp.left.remnantLen': 'Sobrante {len} con despunte · útil {use}', 'cp.left.scrap': 'Desperdicio', 'cp.left.scrapLen': 'Pedazo de {len} con despunte — menor al mínimo de {min}. Al contenedor de desperdicio.',
      'cp.left.none': 'Sin sobrante — solo el despunte de {trim}', 'cp.proposal': 'Formato de ID y ubicación: propuesta (pendiente 6 del plan)',
      'cp.col.part': 'Pieza', 'cp.col.len': 'Largo', 'cp.col.perBar': 'Por barra', 'cp.col.bars': 'Barras', 'cp.col.total': 'Total',
      'cp.col.cda': 'C.D.A. a escribir', 'cp.col.op2': 'Op. 2',
      'cp.noCda': 'sin C.D.A. — preguntar a planeación', 'cp.angle': 'corte a grados', 'cp.extra': 'extra', 'cp.extra.tip': 'Este grupo corta más de lo que pide la orden (sobreproducción).',
      'cp.done': 'Listo', 'cp.doneN': 'Listo — {n} barras', 'cp.done1': 'Listo — 1 barra', 'cp.partial': 'Confirmar algunas barras…', 'cp.problem': 'Reportar problema',
      'cp.undo': 'Deshacer último', 'cp.undo.tip': 'Deshacer #{seq} · {bars} · {at}', 'cp.undo.title': '¿Deshacer la última confirmación?',
      'cp.undo.body': 'El grupo #{seq} ({bars}) vuelve a quedar sin cortar. Se borran {r} remanentes que creó y un remanente consumido regresa al inventario. Queda en la bitácora.',
      'cp.undone': 'Confirmación de #{seq} deshecha.',
      'cp.confirmed': '#{seq} confirmado — {bars}', 'cp.confirmed.rem': '{r} remanentes etiquetados', 'cp.confirmed.rem1': '1 remanente etiquetado', 'cp.nbars': '{n} barras', 'cp.1bar': '1 barra', 'cp.cutting': 'El lote está En corte',
      'cp.readOnly': 'Vista de solo lectura — se confirma después de liberar.',
      'cp.next': 'Sigue', 'cp.next.none': 'No hay nada después en {m}', 'cp.queue': 'Fila · {m}', 'cp.queue.sub': 'Orden de corte del motor: por producto barra, remanentes primero, luego paquetes, luego barras sueltas.',
      'cp.hideDone': 'Ocultar listos', 'cp.showDone': 'Mostrar listos ({n})', 'cp.q.bars': '× {n}', 'cp.q.bundle': 'paquete', 'cp.q.rem': 'remanente',
      'cp.q.toRem': '→ remanente', 'cp.q.scrap': 'desperdicio', 'cp.q.problem': 'problema reportado',
      'cp.machineDone': '{m} terminó', 'cp.machineDone.body': 'Los {n} grupos ({b} barras) de {m} están confirmados.', 'cp.goMachine': 'Ir a {m}',
      'cp.log': 'Confirmaciones de este grupo', 'cp.log.entry': '{bars} · {u} · {at}',
      'cp.demo': 'Ayuda de demo', 'cp.demo.body': 'No es parte del producto: confirma todos los grupos pendientes tal como se planearon para que la página de KPIs muestre reales sin cientos de toques.',
      'cp.demo.machine': 'Confirmar todo lo pendiente en {m} como se planeó ({g} grupos · {b} barras)', 'cp.demo.all': 'Todas las máquinas',
      'cp.demo.confirm': '¿Confirmar {g} grupos ({b} barras) como cortados exactamente según el plan? Cada uno se registra como confirmación de demo.',
      'cp.demo.done': '{g} grupos confirmados (ayuda de demo).', 'cp.demo.note': 'Ayuda de demo: confirmado según el plan',
      'cp.partial.title': 'Confirmar algunas barras de #{seq}', 'cp.partial.body': '¿Cuántas barras de este grupo se cortaron ahora? El resto queda pendiente.', 'cp.partial.ok': 'Confirmar {bars}',
      'cp.p.title': 'Reportar problema · #{seq}', 'cp.p.type': '¿Qué pasó?', 'cp.p.bars': 'Barras afectadas (se confirman como cortadas con este problema)',
      'cp.p.short_bar': 'Barra corta', 'cp.p.short_bar.d': 'La barra mide menos de {len}', 'cp.p.defect': 'Defecto', 'cp.p.defect.d': 'Se cortó material dañado',
      'cp.p.miscut': 'Mal corte', 'cp.p.miscut.d': 'Piezas mal cortadas y desechadas', 'cp.p.remnant_differs': 'Sobrante de otro largo', 'cp.p.remnant_differs.d': 'El pedazo final no mide {len}',
      'cp.p.len.short_bar': 'Largo medido de la barra', 'cp.p.len.remnant_differs': 'Pedazo final medido (con despunte)', 'cp.p.len.defect': 'Largo desechado (todas las barras afectadas)', 'cp.p.len.miscut': 'Largo de piezas perdidas (todas las barras afectadas)',
      'cp.p.notes': 'Notas', 'cp.p.notes.ph': 'p. ej. qué pieza, qué falló', 'cp.p.save': 'Guardar — confirmar con problema',
      'cp.p.needType': 'Elige qué pasó.', 'cp.p.needLen': 'Escribe un largo, p. ej. 65 11/16 o 65.69', 'cp.p.tooLong': 'Debe ser menor a {len}',
      'cp.p.result.short': 'El sobrante queda en {left} por barra ({type}).', 'cp.p.result.notFit': 'A la barra le faltan {d} para las piezas — corta lo que quepa y avisa a planeación.',
      'cp.p.result.left': 'Sobrante {left} por barra → {type}.', 'cp.p.type.remnant': 'remanente etiquetado', 'cp.p.type.scrap': 'desperdicio',
      'cp.p.miscut.hint': 'Avisa a planeación qué piezas hay que volver a cortar.',
      'cp.p.problemLogged': 'Problema registrado en #{seq} ({bars}).',
      'cp.len.bad': 'no es un largo', 'cp.len.ph': 'p. ej. 65 11/16',
      'cp.reason.firstCut': 'Primera barra confirmada en {m}', 'cp.reason.remnant': 'Plan de corte #{seq}: sobrante etiquetado', 'cp.reason.used': 'Plan de corte #{seq}: remanente cortado',
      'cp.reason.undo': 'El operador deshizo la confirmación', 'cp.reason.undoRem': 'Deshacer plan de corte #{seq}',
      'cp.closed': 'Lote cerrado — resumen de corte', 'cp.closed.sub': 'OT {wo} · {n} grupos · {b} barras confirmadas · {p} con problema.',
      'cp.sum.machine': 'Máquina', 'cp.sum.groups': 'Grupos', 'cp.sum.bars': 'Barras', 'cp.sum.kg': 'kg de barra', 'cp.sum.problems': 'Problemas',
      'cp.sum.rem': 'Remanentes etiquetados', 'cp.sum.scrap': 'Desperdicio extra', 'cp.problems': 'Problemas reportados', 'cp.openKpis': 'KPIs de consumo', 'cp.openRemnants': 'Inventario de remanentes',
      'cp.col.when': 'Cuándo', 'cp.col.seq': '#', 'cp.col.problem': 'Problema', 'cp.col.left': 'Sobrante real', 'cp.col.scrap': 'Desperdicio extra',
      'cp.fullWidth': 'Ocultar panel (tableta)',
    },
  });

  const TONES = ['blue', 'purple', 'cyan', 'orange', 'pink', 'yellow', 'green', 'red']; // = UI.barSvg tones
  const ZONE = { 'SIERRA CINTA': 'R', PENDULO: 'P', METALERA: 'M' };
  const OP2_SHORT = { 'DOBLADORA': 'DOBL.', 'DOBLADORA BARRAS': 'DOBL. B.', 'PRENSA': 'PRENSA', 'PLASMA M.': 'PLASMA', 'CORTE C/GRADOS': '∠' };
  const PROBLEMS = ['short_bar', 'defect', 'miscut', 'remnant_differs'];
  const P_ICON = { short_bar: 'ruler', defect: 'alert-triangle', miscut: 'scissors', remnant_differs: 'recycle' };
  const LIVE = ['released', 'cutting'];
  const r4 = (x) => Math.round(x * 10000) / 10000;
  const barsTxt = (n) => (n === 1 ? t('cp.1bar') : t('cp.nbars', { n: F.int(n) }));
  const pad = (n, w) => String(n).padStart(w, '0');

  // ------------------------------------------------------------------ floor model
  const cache = new WeakMap();
  function remnantId(wo, n) { return 'R-' + wo + '-' + pad(n, 3); }
  function model() {
    const R = App.state.nest.result;
    if (!R || !R.groups) return null;
    let m = cache.get(R);
    if (!m) { m = buildModel(R); cache.set(R, m); }
    return m;
  }
  function buildModel(R) {
    const wo = App.state.batch ? App.state.batch.wo : '';
    const jobs = [], byMachine = {}, byKey = {};
    for (const g of R.groups) {
      if (g.status !== 'ok') continue;
      const parts = Array.from(new Set(g.barGroups.flatMap((b) => b.cuts.map((c) => c.part_no)))).sort();
      const tone = {};
      parts.forEach((p, i) => { tone[p] = i % TONES.length; });
      for (const bg of g.barGroups) jobs.push({ key: bg.key, bg, g, machine: g.machine, tone });
    }
    jobs.sort((a, b) => a.bg.seq - b.bg.seq);
    let remSeq = 0;
    for (const j of jobs) {
      (byMachine[j.machine] = byMachine[j.machine] || []).push(j);
      byKey[j.key] = j;
      if (j.bg.leftover_type === 'remnant') { j.remIds = []; for (let i = 0; i < j.bg.repeat; i++) j.remIds.push(remnantId(wo, ++remSeq)); }
    }
    for (const m in byMachine) byMachine[m].forEach((j, i, arr) => { j.mi = i; j.prev = arr[i - 1] || null; j.matChange = !j.prev || j.prev.g.stock_code !== j.g.stock_code; });
    return { R, jobs, byMachine, byKey, plannedRemnants: remSeq };
  }
  function doneBars() {
    const d = {};
    for (const e of App.state.cutLog) d[e.bar_id] = (d[e.bar_id] || 0) + (e.bars || 0);
    return d;
  }
  let zoneLists = null;
  function proposeLocation(code, machine, len) {
    if (!zoneLists) {
      zoneLists = {};
      for (const s of App.DATA.stock_items) { const z = ZONE[(s.machines || [])[0]] || 'X'; (zoneLists[z] = zoneLists[z] || []).push(s.code); }
      for (const z in zoneLists) zoneLists[z].sort();
    }
    const it = App.idx.stockByCode[code] || {};
    const z = ZONE[machine] || ZONE[(it.machines || [])[0]] || 'X';
    const bay = (zoneLists[z] || []).indexOf(code) + 1 || 99;
    return z + '-' + pad(bay, 2) + '-' + (len >= 120 ? 1 : len >= 48 ? 2 : 3);
  }
  function parseInch(str) {
    if (str == null) return null;
    let s = String(str).trim().replace(/(["”″]|in(ch(es)?)?)\s*$/i, '').replace(',', '.').trim();
    if (!s) return null;
    let m;
    if ((m = s.match(/^(\d+(?:\.\d+)?|\.\d+)$/))) return +m[1];
    if ((m = s.match(/^(\d+)(?:\s+|\s*-\s*)(\d+)\s*\/\s*(\d+)$/))) return +m[3] && +m[2] < +m[3] ? +m[1] + m[2] / m[3] : null;
    if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/))) return +m[2] ? m[1] / m[2] : null;
    return null;
  }
  function remnantKg(r) { const it = App.sel.stockItem(r.stock_code) || App.idx.stockByCode[r.stock_code]; return it && it.kg_per_m ? it.kg_per_m * r.length_in / 39.3701 : null; }

  // ------------------------------------------------------------------ small touch widgets
  function lengthInput(o) {
    const inp = h('input.mn-cp-len-in', { type: 'text', inputmode: 'decimal', placeholder: o.placeholder || t('cp.len.ph'), value: o.value != null ? F.inch(o.value, false) : '', autocomplete: 'off' });
    const out = h('span.mn-cp-len-out');
    const upd = () => {
      const raw = inp.value.trim(); const v = parseInch(raw);
      out.textContent = !raw ? '' : v == null ? t('cp.len.bad') : '= ' + F.inch(v) + '  (' + F.num(v, 3) + '")';
      out.classList.toggle('is-bad', !!raw && v == null);
      o.onChange && o.onChange(v);
    };
    inp.addEventListener('input', upd);
    setTimeout(upd, 0);
    return h('div.mn-cp-len', inp, out);
  }
  function stepper(o) {
    let v = o.value;
    const num = h('input.mn-cp-step-in', { type: 'number', min: o.min, max: o.max, value: v, inputmode: 'numeric' });
    const set = (x) => { v = Math.max(o.min, Math.min(o.max, Math.round(+x) || o.min)); num.value = v; o.onChange && o.onChange(v); };
    num.addEventListener('change', () => set(num.value));
    const b = (label, fn, cls) => { const x = h('button.mn-cp-step-btn' + (cls ? '.' + cls : ''), { type: 'button' }, label); x.addEventListener('click', fn); return x; };
    return h('div.mn-cp-step', b('−', () => set(v - 1)), num, b('+', () => set(v + 1)), o.allLabel ? b(o.allLabel, () => set(o.max), 'mod-all') : null);
  }

  // ------------------------------------------------------------------ actions
  function extraRemnantId(wo, plannedTotal) {
    let max = plannedTotal;
    const re = new RegExp('^R-' + wo.replace(/[-]/g, '\\-') + '-(\\d+)$');
    for (const r of App.state.remnants) { const m = re.exec(r.id); if (m) max = Math.max(max, +m[1]); }
    return remnantId(wo, max + 1);
  }
  /** Confirm `bars` bars of a job. o: { status, problem, actual_leftover_in, scrap_in, notes, actual_stock_length_in, demo } */
  function confirmJob(job, bars, o) {
    o = o || {};
    const s = App.state, M = model();
    if (!M || !LIVE.includes(s.status)) return null;
    const wo = s.batch.wo, bg = job.bg, g = job.g;
    const before = doneBars()[job.key] || 0;
    const remaining = bg.repeat - before;
    bars = Math.max(0, Math.min(remaining, Math.round(bars)));
    if (!bars) return null;
    let toCutting = false;
    if (s.status === 'released') { App.setStatus('cutting', t('cp.reason.firstCut', { m: job.machine })); toCutting = true; }
    if (s.status !== 'cutting') return null;
    const left = o.actual_leftover_in != null ? o.actual_leftover_in : bg.leftover_in;
    const created = [];
    if (left > 0 && left >= g.min_remnant_in - 1e-6) {
      const len = r4(left + bg.trim_in);
      for (let i = 0; i < bars; i++) {
        let id = job.remIds && job.remIds[before + i];
        const planned = !!id && o.actual_leftover_in == null;
        if (!id || s.remnants.some((r) => r.id === id)) id = extraRemnantId(wo, M.plannedRemnants);
        App.addRemnant({ id, stock_code: g.stock_code, length_in: len, location: proposeLocation(g.stock_code, job.machine, len),
          source: 'nest', source_batch: wo, source_bar: bg.key, source_seq: bg.seq, machine: job.machine, sample: false,
          planned, planned_length_in: bg.leftover_type === 'remnant' ? bg.end_offcut_in : null }, t('cp.reason.remnant', { seq: bg.seq }));
        created.push(id);
      }
    }
    let usedId = null;
    if (bg.source.type === 'remnant' && bg.source.remnant_id) {
      const r = s.remnants.find((x) => x.id === bg.source.remnant_id);
      if (r && r.status === 'open') { App.updateRemnant(r.id, { status: 'used', used_batch: wo, used_bar: bg.key }, t('cp.reason.used', { seq: bg.seq })); usedId = r.id; }
    }
    const e = App.logCut({
      bar_id: bg.key, group_key: g.key, machine: job.machine, stock_code: g.stock_code, bars,
      status: o.status || 'done', problem: o.problem || null,
      actual_leftover_in: o.actual_leftover_in != null ? r4(o.actual_leftover_in) : null,
      scrap_in: o.scrap_in ? r4(o.scrap_in) : 0, notes: o.notes || '',
      seq: bg.seq, source_type: bg.source.type, used_remnant_id: usedId, remnant_ids: created,
      actual_stock_length_in: o.actual_stock_length_in != null ? r4(o.actual_stock_length_in) : null, demo: !!o.demo,
    });
    e._toCutting = toCutting;
    return e;
  }
  function undoEntry(e) {
    const s = App.state;
    App.change({ table: 'cut_log', row: e.bar_id, field: 'undo', old: e.status + ' ×' + e.bars + ' (' + e.id + ')', new: null, reason: t('cp.reason.undo') }, () => {
      s.cutLog = s.cutLog.filter((x) => x !== e);
      const ids = new Set(e.remnant_ids || []);
      if (ids.size) {
        for (const r of s.remnants) if (ids.has(r.id)) App.audit({ table: 'remnant', row: r.id, field: 'delete', old: F.inch(r.length_in) + ' ' + r.stock_code + ' @ ' + (r.location || '—'), new: null, reason: t('cp.reason.undoRem', { seq: e.seq }) });
        s.remnants = s.remnants.filter((r) => !ids.has(r.id));
      }
    });
    if (e.used_remnant_id) App.updateRemnant(e.used_remnant_id, { status: 'open', used_batch: null, used_bar: null }, t('cp.reason.undoRem', { seq: e.seq }));
  }

  // ------------------------------------------------------------------ helpers for rendering
  function cutRows(bg) {
    const rows = [], byK = {};
    for (const c of bg.cuts) {
      const k = c.part_no + '|' + c.length_in;
      if (!byK[k]) { byK[k] = { part_no: c.part_no, ref: c.ref, length_in: c.length_in, n: 0, cda: c.cda, op2: c.op2 || [], over: false, kind: c.kind }; rows.push(byK[k]); }
      byK[k].n++; if (c.overproduction) byK[k].over = true;
    }
    return rows;
  }
  function patternText(bg, max) {
    const rows = cutRows(bg);
    const parts = rows.slice(0, max || 3).map((r) => r.n + '× ' + r.part_no);
    if (rows.length > (max || 3)) parts.push('+' + (rows.length - (max || 3)));
    return parts.join(' · ');
  }
  function qtyText(bg) {
    if (bg.bundle && bg.bundle.mode === 'bundle') return t(bg.bundle.bundles > 1 ? 'cp.bundles' : 'cp.bundle', { b: bg.bundle.bundles, n: bg.bundle.bars_per_bundle });
    return bg.repeat === 1 ? t('cp.cut1') : t('cp.cutN', { n: bg.repeat });
  }
  function idRange(ids) { if (!ids || !ids.length) return ''; return ids.length === 1 ? ids[0] : ids[0] + ' … ' + ids[ids.length - 1].split('-').pop(); }
  function op2Html(op2) {
    return (op2 || []).map((o) => o === 'CORTE C/GRADOS'
      ? `<span class="mn-cp-op2 mod-angle">∠ ${esc(o)}<span class="mn-cp-op2-note">${esc(t('cp.angle'))}</span></span>`
      : `<span class="mn-cp-op2">${esc(o)}</span>`).join(' ');
  }
  function barSpec(job) {
    const bg = job.bg, segs = [];
    for (const c of bg.cuts) {
      const sub = [F.inch(c.length_in), c.cda || '', (c.op2 || []).map((o) => OP2_SHORT[o] || o).join(' ')].filter(Boolean).join(' · ');
      segs.push({ type: 'cut', start_in: c.start_in, length_in: c.length_in, label: c.part_no, sublabel: sub, tone: job.tone[c.part_no] || 0,
        tip: [c.part_no + '  ' + F.inch(c.length_in), 'C.D.A. ' + (c.cda || '—'), (c.op2 || []).join(', '), t('bar.at', { x: F.inch(c.start_in) })].filter(Boolean).join('\n') });
      segs.push({ type: 'kerf', start_in: c.end_in, length_in: bg.kerf_in });
    }
    if (bg.leftover_in > 0.001) {
      const isRem = bg.leftover_type === 'remnant';
      segs.push({ type: isRem ? 'leftover' : 'scrap', start_in: bg.leftover_start_in, length_in: bg.leftover_in,
        label: isRem ? (job.remIds ? idRange(job.remIds.slice(0, 1)) : 'R') : F.inch(bg.leftover_in),
        sublabel: isRem ? F.inch(bg.end_offcut_in) + ' · ' + proposeLocation(job.g.stock_code, job.machine, bg.end_offcut_in) : t('bar.scrap') });
    }
    if (bg.trim_in > 0) segs.push({ type: 'trim', start_in: bg.trim_start_in, length_in: bg.trim_in });
    return { length_in: bg.stock_length_in, segments: segs };
  }
  function machineStats(M, done) {
    const out = {};
    for (const m of App.MACHINE_IDS) {
      const J = M.byMachine[m] || [];
      const st = { groups: J.length, groupsDone: 0, bars: 0, barsDone: 0, kg: 0, kgDone: 0, remaining: [], problems: 0 };
      for (const j of J) {
        const d = done[j.key] || 0, per = j.bg.kg.stock_each || 0;
        st.bars += j.bg.repeat; st.barsDone += d; st.kg += per * j.bg.repeat; st.kgDone += per * d;
        if (d >= j.bg.repeat) st.groupsDone++; else st.remaining.push(j);
      }
      for (const e of App.state.cutLog) if (e.machine === m && e.status === 'problem') st.problems++;
      out[m] = st;
    }
    return out;
  }

  // ------------------------------------------------------------------ render
  function render(el, ctx) {
    const s = App.state, loc = ctx.local;
    loc.sel = loc.sel || {};
    const M = model();
    const st = s.status;
    const titleBadges = [UI.statusBadge(st)];
    if (!M || ['draft', 'nested'].includes(st)) {
      const notApproved = !!M && st === 'nested';
      el.appendChild(UI.page({ title: t('cp.title'), icon: 'tablet', badges: titleBadges },
        UI.empty({ icon: notApproved ? 'shield-check' : 'layers', title: notApproved ? t('cp.state.notApproved') : t('cp.state.none'),
          body: notApproved ? t('cp.state.notApproved.body', { n: s.nest.runNo }) : t('cp.state.none.body'),
          actions: [UI.button(t('cp.openNest'), { cta: true, icon: 'layers', onClick: () => App.open('nesting-plan') }), UI.button(t('cp.openOverview'), { icon: 'dashboard', onClick: () => App.open('batch-overview') })] })));
      return;
    }
    const done = doneBars();
    const MS = machineStats(M, done);
    const live = LIVE.includes(st);
    if (!loc.machine || !M.byMachine[loc.machine]) loc.machine = App.MACHINE_IDS.find((m) => MS[m].remaining.length) || App.MACHINE_IDS.find((m) => M.byMachine[m]) || App.MACHINE_IDS[0];
    const mach = loc.machine;
    const J = M.byMachine[mach] || [];
    const lastEntry = [...s.cutLog].reverse().find((e) => e.machine === mach);

    const actions = [];
    if (live && lastEntry) actions.push(UI.button(t('cp.undo'), { icon: 'rotate-ccw', tip: t('cp.undo.tip', { seq: lastEntry.seq, bars: barsTxt(lastEntry.bars), at: F.time(lastEntry.at) }), cls: 'mn-cp-undo', onClick: () => askUndo(lastEntry) }));
    actions.push(UI.button('', { icon: 'sidebar-toggle', tip: t('cp.fullWidth'), cls: 'mn-cp-sidebar', onClick: () => { const b = document.querySelector('.sidebar-toggle-button .clickable-icon'); if (b) b.click(); } }));
    const page = UI.page({ title: t('cp.title'), icon: 'tablet', badges: titleBadges.concat(s.nest.stale ? [UI.badge(t('shell.nestStale'), 'orange')] : []),
      sub: t('cp.sub', { wo: s.batch.wo, run: s.nest.runNo, n: M.jobs.length }), actions });
    page.classList.add('mn-cp');

    // ---- state banners
    const allDone = M.jobs.every((j) => (done[j.key] || 0) >= j.bg.repeat);
    if (st === 'approved') {
      page.appendChild(banner('accent', 'eye', t('cp.banner.approved'), t('cp.banner.approved.sub'), [UI.button(t('cp.openRelease'), { icon: 'warehouse', onClick: () => App.open('release-list') })]));
      if (s.nest.stale) page.appendChild(UI.callout('warning', t('cp.banner.stale'), t('cp.banner.stale.sub')));
    } else if (st === 'released') {
      page.appendChild(banner('cyan', 'send', t('cp.banner.released'), t('cp.banner.released.sub')));
    } else if (st === 'cutting' && allDone) {
      const closeAct = (App.nextActions ? App.nextActions() : []).find((a) => a.id === 'close');
      page.appendChild(banner('green', 'check-circle', t('cp.banner.allDone', { n: M.jobs.length }), t('cp.banner.allDone.sub', { wo: s.batch.wo }),
        [UI.button(t('cp.closeBatch'), { cta: true, icon: 'archive', onClick: () => { if (closeAct) closeAct.run(); else App.setStatus('closed', t('cp.banner.allDone', { n: M.jobs.length })); } })]));
    }

    // ---- machine selector
    page.appendChild(h('div.mn-cp-machines', App.MACHINE_IDS.map((m) => {
      const x = MS[m]; const pct = x.bars ? x.barsDone / x.bars : 0; const complete = x.groups && x.groupsDone === x.groups;
      const tile = h('button.mn-cp-mach' + (m === mach ? '.is-active' : '') + (complete ? '.is-complete' : ''), { type: 'button', disabled: !x.groups },
        h('div.mn-cp-mach-top', UI.machine(m), h('span.mn-cp-mach-name', (App.sel.machine(m) || {})['name_' + s.lang] || ''), complete ? icon('check-circle') : x.problems ? h('span.mn-cp-mach-prob', icon('alert-triangle'), String(x.problems)) : null),
        h('div.mn-cp-mach-big', h('span.mn-cp-mach-pct', F.pct(pct, 0)), h('span.mn-cp-mach-of', t('cp.machine.progress', { a: x.groupsDone, b: x.groups }))),
        h('div.mn-cp-prog', h('div.mn-cp-prog-fill', { style: 'width:' + (pct * 100).toFixed(1) + '%' })),
        h('div.mn-cp-mach-nums', h('span', t('cp.bars', { a: F.int(x.barsDone), b: F.int(x.bars) })), h('span', t('cp.kg', { a: F.int(x.kgDone), b: F.int(x.kg) }))));
      tile.addEventListener('click', () => { loc.machine = m; ctx.rerender(); });
      return tile;
    })));

    if (st === 'closed') { page.appendChild(closedSummary(M, MS, done)); el.appendChild(page); return; }

    // ---- current job
    const selKey = loc.sel[mach];
    let cur = selKey && M.byKey[selKey] && M.byKey[selKey].machine === mach ? M.byKey[selKey] : null;
    if (!cur) cur = J.find((j) => (done[j.key] || 0) < j.bg.repeat) || null;
    const layout = h('div.mn-cp-layout');
    const main = h('div.mn-cp-main');
    if (cur) {
      main.appendChild(miniQueue(J, cur, done, loc, ctx));
      main.appendChild(jobCard(cur, J, done, live, ctx));
    } else if (J.length) {
      const nextM = App.MACHINE_IDS.find((m) => m !== mach && MS[m].remaining.length);
      main.appendChild(UI.card({ cls: 'mn-cp-mdone' }, UI.empty({ icon: 'check-circle', title: t('cp.machineDone', { m: mach }), body: t('cp.machineDone.body', { m: mach, n: J.length, b: F.int(MS[mach].bars) }),
        actions: nextM ? [UI.button(t('cp.goMachine', { m: nextM }), { cta: true, icon: 'arrow-right', onClick: () => { loc.machine = nextM; ctx.rerender(); } })] : [UI.button(t('cp.openKpis'), { icon: 'chart', onClick: () => App.open('kpis') })] })));
    }
    if (live) main.appendChild(demoAid(M, MS, mach, ctx));
    layout.appendChild(main);
    layout.appendChild(queue(J, cur, done, loc, ctx));
    page.appendChild(layout);
    el.appendChild(page);
  }

  function banner(tone, ic, title, sub, actions) {
    return h('div.mn-banner.mn-cp-banner.mod-' + tone, h('div.mn-banner-ic', icon(ic)), h('div.mn-banner-text', h('div.mn-banner-title', title), sub ? h('div.mn-banner-sub', sub) : null), actions ? h('div.mn-banner-actions', actions) : null);
  }

  function miniQueue(J, cur, done, loc, ctx) {
    const i = cur.mi;
    const from = Math.max(0, i - 2), to = Math.min(J.length, i + 5);
    const strip = h('div.mn-cp-strip');
    for (let k = from; k < to; k++) {
      const j = J[k]; const d = done[j.key] || 0; const isDone = d >= j.bg.repeat;
      const chip = h('button.mn-cp-chip' + (j === cur ? '.is-current' : '') + (isDone ? '.is-done' : '') + (j.matChange && k > from ? '.is-matchg' : ''), { type: 'button', 'data-tip': j.g.stock_code + ' ' + j.g.stock_name + '\n' + patternText(j.bg, 6) },
        h('span.mn-cp-chip-seq', isDone ? icon('check') : j === cur ? icon('play') : null, '#' + j.bg.seq),
        h('span.mn-cp-chip-txt', patternText(j.bg, 1)),
        h('span.mn-cp-chip-n', '× ' + j.bg.repeat));
      chip.addEventListener('click', () => { loc.sel[cur.machine] = j.key; ctx.rerender(); });
      strip.appendChild(chip);
    }
    return strip;
  }

  function jobCard(job, J, done, live, ctx) {
    const s = App.state, bg = job.bg, g = job.g;
    const d = done[job.key] || 0, remaining = bg.repeat - d;
    const it = App.sel.stockItem(g.stock_code) || {};
    const isRem = bg.source.type === 'remnant';
    const card = h('div.mn-card.mn-cp-job' + (remaining ? '' : '.is-done'));
    // head: position + material change
    card.appendChild(h('div.mn-cp-job-head',
      h('span.mn-cp-job-pos', t('cp.job', { i: job.mi + 1, n: J.length })), h('span.mn-cp-job-seq', t('cp.seq', { n: bg.seq })),
      job.matChange ? h('span.mn-cp-matchg', { 'data-tip': t('cp.matChange.tip') }, icon('alert-triangle'), t('cp.matChange')) : h('span.mn-cp-samemat', icon('check'), t('cp.sameMat')),
      bg.locked ? UI.badge(icon('lock'), 'gray') : null));
    // material
    const mat = h('div.mn-cp-mat' + (isRem ? '.mod-remnant' : ''),
      h('div.mn-cp-mat-ic', icon(isRem ? 'recycle' : 'package')),
      h('div.mn-cp-mat-text',
        h('div.mn-cp-mat-kind', isRem ? t('cp.fetchRemnant') : t('cp.newBar')),
        isRem ? h('div.mn-cp-mat-main', h('span.mn-cp-mat-id', bg.source.remnant_id), h('span.mn-cp-mat-loc', icon('warehouse'), t('cp.fetchFrom', { loc: bg.source.location || '—' })), (s.remnants.find((r) => r.id === bg.source.remnant_id) || {}).sample ? UI.sample() : null)
          : h('div.mn-cp-mat-main', h('span.mn-cp-mat-code', g.stock_code), h('span.mn-cp-mat-name', g.stock_name)),
        h('div.mn-cp-mat-sub', isRem ? [h('span.mn-cp-mat-code', g.stock_code), ' ', g.stock_name, ' · ', t('cp.remLen', { len: F.inch(bg.stock_length_in) })]
          : t('cp.barLen', { len: F.inch(bg.stock_length_in), m: F.m(it.bar_length_m || bg.stock_length_in / 39.3701) }))),
      h('div.mn-cp-qty',
        h('div.mn-cp-qty-big', qtyText(bg)),
        h('div.mn-cp-qty-sub', bg.repeat > 1 ? (bg.bundle && bg.bundle.mode === 'bundle' ? t('cp.identical') : t('cp.loose')) : ''),
        bg.repeat > 1 || d ? h('div.mn-cp-qty-done' + (remaining ? '' : '.is-all'), remaining ? t('cp.doneOf', { a: d, b: bg.repeat }) : t('cp.allDone')) : null));
    card.appendChild(mat);
    // drawing
    const legend = h('div.mn-cp-legend', cutRows(bg).map((r) => h('span.mn-cp-leg', h('span.mn-cp-sw.tone-' + TONES[job.tone[r.part_no] || 0]), h('b', r.part_no), ' ' + F.inch(r.length_in) + ' ×' + r.n)));
    card.appendChild(h('div.mn-cp-draw', legend, UI.barSvg(barSpec(job), { size: 'tablet', showTitle: false })));
    // leftover instruction
    card.appendChild(leftoverBox(job));
    // cut list
    card.appendChild(cutTable(job));
    // confirmations so far
    const entries = s.cutLog.filter((e) => e.bar_id === job.key);
    if (entries.length) {
      card.appendChild(h('div.mn-cp-log', h('div.mn-cp-log-title', t('cp.log')), entries.map((e) => h('div.mn-cp-log-row' + (e.status === 'problem' ? '.is-problem' : ''),
        icon(e.status === 'problem' ? 'alert-triangle' : 'check-circle'),
        h('span', t('cp.log.entry', { bars: barsTxt(e.bars), u: e.user, at: F.time(e.at) })),
        e.problem ? UI.badge(t('cp.p.' + e.problem), 'orange') : null,
        e.actual_leftover_in != null ? h('span.mn-muted', t('cp.col.left') + ' ' + F.inch(e.actual_leftover_in)) : null,
        e.scrap_in ? h('span.mn-muted', t('cp.col.scrap') + ' ' + F.inch(e.scrap_in)) : null,
        (e.remnant_ids || []).length ? h('span.mn-muted', icon('recycle'), idRange(e.remnant_ids)) : null,
        e.demo ? UI.badge(t('cp.demo'), 'purple') : null,
        e.notes && !e.demo ? h('span.mn-muted.mn-cp-log-note', '“' + e.notes + '”') : null))));
    }
    // actions
    if (live && remaining) {
      const doneBtn = h('button.mod-cta.mn-cp-done', { type: 'button' }, icon('check'), h('span', remaining === 1 ? t('cp.done1') : t('cp.doneN', { n: remaining })));
      doneBtn.addEventListener('click', () => doConfirm(job, remaining, {}, ctx));
      const probBtn = h('button.mn-cp-probbtn', { type: 'button' }, icon('alert-triangle'), h('span', t('cp.problem')));
      probBtn.addEventListener('click', () => problemModal(job, remaining, ctx));
      const row = h('div.mn-cp-actions', doneBtn, h('div.mn-cp-actions-side',
        remaining > 1 ? (() => { const b = h('button.mn-cp-partbtn', { type: 'button' }, icon('list'), h('span', t('cp.partial'))); b.addEventListener('click', () => partialModal(job, remaining, ctx)); return b; })() : null,
        probBtn));
      card.appendChild(row);
    } else if (!live) {
      card.appendChild(h('div.mn-cp-ro', icon('lock'), t('cp.readOnly')));
    }
    // next
    const nxt = J.slice(job.mi + 1).find((j) => (done[j.key] || 0) < j.bg.repeat);
    card.appendChild(h('div.mn-cp-next', h('span.mn-cp-next-k', t('cp.next')),
      nxt ? [h('span.mn-cp-next-seq', '#' + nxt.bg.seq), nxt.g.stock_code !== g.stock_code ? h('span.mn-cp-matchg.mod-small', icon('alert-triangle'), t('cp.matChange') + ' → ' + nxt.g.stock_code + ' ' + nxt.g.stock_name) : h('span.mn-muted', t('cp.sameMat')),
        h('span.mn-cp-next-pat', patternText(nxt.bg, 2) + ' · × ' + nxt.bg.repeat)] : h('span.mn-muted', t('cp.next.none', { m: job.machine }))));
    return card;
  }

  function leftoverBox(job) {
    const bg = job.bg, g = job.g;
    if (bg.leftover_type === 'remnant') {
      const locn = proposeLocation(g.stock_code, job.machine, bg.end_offcut_in);
      return h('div.mn-cp-left.mod-remnant', h('div.mn-cp-left-ic', icon('recycle')),
        h('div.mn-cp-left-text',
          h('div.mn-cp-left-title', t('cp.left.remnant')),
          h('div.mn-cp-left-main', h('span.mn-cp-left-id', t('cp.left.remnantIds', { ids: idRange(job.remIds) })), h('span.mn-cp-left-loc', icon('warehouse'), t('cp.left.store', { loc: locn }))),
          h('div.mn-cp-left-sub', t('cp.left.remnantLen', { len: F.inch(bg.end_offcut_in), use: F.inch(bg.leftover_in) }), ' ', UI.assumed(t('cp.proposal')))));
    }
    if (bg.leftover_type === 'scrap') {
      return h('div.mn-cp-left.mod-scrap', h('div.mn-cp-left-ic', icon('trash')),
        h('div.mn-cp-left-text', h('div.mn-cp-left-title', t('cp.left.scrap')), h('div.mn-cp-left-sub', t('cp.left.scrapLen', { len: F.inch(bg.end_offcut_in), min: F.inch(g.min_remnant_in) }))));
    }
    return h('div.mn-cp-left.mod-none', h('div.mn-cp-left-ic', icon('check-circle')), h('div.mn-cp-left-text', h('div.mn-cp-left-title', t('cp.left.none', { trim: F.inch(bg.trim_in) }))));
  }

  function cutTable(job) {
    const rows = cutRows(job.bg), bars = job.bg.repeat;
    const cdaHtml = (c) => (c ? String(c).split(/\s*,\s*/).filter(Boolean).map((x) => `<span class="mn-cp-cda">${esc(x)}</span>`).join('') : `<span class="mn-badge mod-orange">${esc(t('cp.noCda'))}</span>`);
    const html = `<table class="mn-cp-cuts"><thead><tr><th>${esc(t('cp.col.part'))}</th><th class="mod-right">${esc(t('cp.col.len'))}</th><th class="mod-right">${esc(t('cp.col.perBar'))} × ${esc(t('cp.col.bars'))} = ${esc(t('cp.col.total'))}</th><th>${esc(t('cp.col.cda'))}</th><th>${esc(t('cp.col.op2'))}</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td class="mn-cp-ptd"><span class="mn-cp-sw tone-${TONES[job.tone[r.part_no] || 0]}"></span><span class="mn-cp-pn">${esc(r.part_no)}</span>${r.over ? ` <span class="mn-badge mod-purple" data-tip="${esc(t('cp.extra.tip'))}">${esc(t('cp.extra'))}</span>` : ''}</td>` +
        `<td class="mod-right mn-cp-flen">${esc(F.inch(r.length_in))}</td><td class="mod-right mn-cp-mult"><span class="mn-muted">${r.n} × ${bars} =</span> <span class="mn-cp-tot">${F.int(r.n * bars)}</span></td>` +
        `<td class="mn-cp-cdas">${cdaHtml(r.cda)}</td><td class="mn-cp-op2s">${op2Html(r.op2) || '<span class="mn-null">—</span>'}</td></tr>`).join('') +
      '</tbody></table>';
    return h('div.mn-cp-cuts-wrap', { html });
  }

  function queue(J, cur, done, loc, ctx) {
    const s = App.state;
    const nDone = J.filter((j) => (done[j.key] || 0) >= j.bg.repeat).length;
    const probs = new Set(s.cutLog.filter((e) => e.status === 'problem').map((e) => e.bar_id));
    const hide = !!loc.hideDone;
    const parts = [];
    let lastStock = null, skipStock = false;
    for (const j of J) {
      const bg = j.bg, d = done[j.key] || 0, isDone = d >= bg.repeat;
      if (j.g.stock_code !== lastStock) {
        if (lastStock !== null && !skipStock) parts.push('</div>');
        lastStock = j.g.stock_code;
        const stockJ = J.filter((x) => x.g.stock_code === lastStock);
        const left = stockJ.filter((x) => (done[x.key] || 0) < x.bg.repeat).length;
        skipStock = hide && !left && !stockJ.includes(cur);
        if (!skipStock) parts.push(`<div class="mn-cp-q-sec"><div class="mn-cp-q-mat${left ? '' : ' is-done'}">${iconHtml('package')}<span class="mn-code">${esc(lastStock)}</span><span class="mn-cp-q-matname">${esc(j.g.stock_name)}</span><span class="mn-cp-q-matn">${stockJ.length - left}/${stockJ.length}</span></div>`);
      }
      if (skipStock) continue;
      if (hide && isDone && j !== cur) continue;
      const cls = (isDone ? ' is-done' : d ? ' is-partial' : '') + (j === cur ? ' is-current' : '');
      const ic = isDone ? iconHtml('check-circle') : j === cur ? iconHtml('play') : iconHtml('circle');
      const src = bg.source.type === 'remnant' ? `<span class="mn-cp-q-tag mod-rem">${iconHtml('recycle')}${esc(bg.source.remnant_id)}</span>` : '';
      const mode = bg.bundle && bg.bundle.mode === 'bundle' ? `<span class="mn-cp-q-tag mod-bundle">${esc(t('cp.q.bundle'))}</span>` : '';
      const lo = bg.leftover_type === 'remnant' ? `<span class="mn-cp-q-tag mod-left">${esc(t('cp.q.toRem'))}</span>` : bg.leftover_type === 'scrap' ? `<span class="mn-cp-q-tag mod-scrap">${esc(t('cp.q.scrap'))}</span>` : '';
      const pr = probs.has(j.key) ? `<span class="mn-cp-q-prob" data-tip="${esc(t('cp.q.problem'))}">${iconHtml('alert-triangle')}</span>` : '';
      parts.push(`<div class="mn-cp-q-row${cls}" data-key="${esc(j.key)}"><span class="mn-cp-q-ic">${ic}</span><span class="mn-cp-q-seq">#${bg.seq}</span>` +
        `<span class="mn-cp-q-main"><span class="mn-cp-q-pat">${esc(patternText(bg, 2))}</span><span class="mn-cp-q-sub">${src}${mode}${lo}${pr}</span></span>` +
        `<span class="mn-cp-q-n">${d && !isDone ? `<span class="mn-cp-q-part">${d}/</span>` : ''}× ${bg.repeat}</span></div>`);
    }
    if (lastStock !== null && !skipStock) parts.push('</div>');
    const list = h('div.mn-cp-q-list', { html: parts.join('') });
    list.addEventListener('click', (e) => { const r = e.target.closest('[data-key]'); if (!r) return; loc.sel[loc.machine] = r.dataset.key; ctx.rerender(); });
    list.addEventListener('scroll', () => { loc.qScroll = list.scrollTop; loc.qFor = cur && cur.key; });
    // keep the current row in view (without moving the page)
    requestAnimationFrame(() => {
      if (!list.isConnected) return;
      if (loc.qScroll != null && loc.qFor === (cur && cur.key)) { list.scrollTop = loc.qScroll; return; }
      const row = list.querySelector('.is-current');
      if (row) list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 3);
      loc.qFor = cur && cur.key; loc.qScroll = list.scrollTop;
    });
    const tog = UI.button(hide ? t('cp.showDone', { n: nDone }) : t('cp.hideDone'), { small: true, icon: hide ? 'eye' : 'check-circle', onClick: () => { loc.hideDone = !hide; loc.qScroll = null; ctx.rerender(); } });
    return h('div.mn-card.mn-cp-queue', h('div.mn-cp-q-head', h('div.mn-cp-q-title', icon('list'), t('cp.queue', { m: loc.machine }), h('span.mn-count', nDone + ' / ' + J.length)), tog),
      h('div.mn-cp-q-subtitle', t('cp.queue.sub')), list);
  }

  function demoAid(M, MS, mach, ctx) {
    const x = MS[mach];
    const remBars = (list) => list.reduce((a, j) => a + j.bg.repeat - (doneBars()[j.key] || 0), 0);
    const allRem = App.MACHINE_IDS.flatMap((m) => MS[m].remaining);
    const run = async (list) => {
      const b = remBars(list);
      const ok = await UI.confirm({ title: t('cp.demo'), body: t('cp.demo.confirm', { g: list.length, b: F.int(b) }), ok: t('c.ok') });
      if (!ok) return;
      const d0 = doneBars();
      let n = 0;
      for (const j of list) { const r = j.bg.repeat - (d0[j.key] || 0); if (r > 0 && confirmJob(j, r, { notes: t('cp.demo.note'), demo: true })) n++; }
      ctx.local.sel = {};
      const sc = box.closest('.mn-scroll');
      setTimeout(() => { if (sc) sc.scrollTop = 0; }, 0); // back to the top: machine done / all done banner
      UI.notice(t('cp.demo.done', { g: n }), { tone: 'success' });
    };
    const box = h('div.mn-cp-demo', h('div.mn-cp-demo-head', icon('flask'), h('span.mn-cp-demo-title', t('cp.demo')), UI.sample(t('cp.demo.body'))),
      h('div.mn-cp-demo-body', t('cp.demo.body')),
      h('div.mn-row', UI.button(t('cp.demo.machine', { m: mach, g: x.remaining.length, b: F.int(remBars(x.remaining)) }), { small: true, icon: 'zap', disabled: !x.remaining.length, onClick: () => run(x.remaining) }),
        UI.button(t('cp.demo.all') + ' (' + allRem.length + ')', { small: true, icon: 'zap', disabled: !allRem.length, onClick: () => run(allRem) })));
    return box;
  }

  function doConfirm(job, bars, o, ctx) {
    const e = confirmJob(job, bars, o);
    if (!e) return;
    ctx.local.sel[job.machine] = null;
    const r = (e.remnant_ids || []).length;
    UI.notice((e.status === 'problem' ? t('cp.p.problemLogged', { seq: e.seq, bars: barsTxt(e.bars) }) : t('cp.confirmed', { seq: e.seq, bars: barsTxt(e.bars) })) + (r ? ' · ' + (r === 1 ? t('cp.confirmed.rem1') : t('cp.confirmed.rem', { r })) : '') + (e._toCutting ? ' · ' + t('cp.cutting') : ''), { tone: e.status === 'problem' ? 'warning' : 'success' });
  }

  async function askUndo(e) {
    const ok = await UI.confirm({ title: t('cp.undo.title'), body: t('cp.undo.body', { seq: e.seq, bars: barsTxt(e.bars), r: (e.remnant_ids || []).length }), ok: t('cp.undo'), warning: true });
    if (!ok) return;
    undoEntry(e);
    UI.notice(t('cp.undone', { seq: e.seq }));
  }

  function partialModal(job, remaining, ctx) {
    let n = Math.min(remaining, Math.max(1, Math.round(remaining / 2)));
    const okLabel = () => t('cp.partial.ok', { bars: barsTxt(n) });
    const m = UI.modal({ title: t('cp.partial.title', { seq: job.bg.seq }), width: 520, cls: 'mn-cp-modal',
      content: h('div', h('p.mn-modal-text', t('cp.partial.body')), stepper({ value: n, min: 1, max: remaining, allLabel: String(remaining), onChange: (v) => { n = v; const b = m && m.modal.querySelector('button.mod-cta span'); if (b) b.textContent = okLabel(); } })),
      buttons: [{ label: t('c.cancel') }, { label: okLabel(), cta: true, icon: 'check', onClick: () => { doConfirm(job, n, {}, ctx); } }] });
  }

  function problemModal(job, remaining, ctx) {
    const bg = job.bg, g = job.g;
    const stt = { type: null, bars: 1, len: null, notes: '' };
    const err = h('div.mn-cp-perr');
    const fields = h('div.mn-cp-pfields');
    const types = h('div.mn-cp-ptypes', PROBLEMS.map((p) => {
      const b = h('button.mn-cp-ptype', { type: 'button', 'data-p': p }, icon(P_ICON[p]), h('span.mn-cp-ptype-t', t('cp.p.' + p)),
        h('span.mn-cp-ptype-d', t('cp.p.' + p + '.d', { len: p === 'short_bar' ? F.inch(bg.stock_length_in) : F.inch(bg.end_offcut_in) })));
      b.addEventListener('click', () => { stt.type = p; stt.len = null; types.querySelectorAll('.mn-cp-ptype').forEach((x) => x.classList.toggle('is-active', x === b)); err.textContent = ''; drawFields(); });
      return b;
    }));
    function outcome() {
      if (stt.len == null) return '';
      const typ = (L) => (L >= g.min_remnant_in && L > 0 ? t('cp.p.type.remnant') : t('cp.p.type.scrap'));
      if (stt.type === 'short_bar') {
        const deficit = bg.stock_length_in - stt.len;
        if (deficit > bg.leftover_in) return t('cp.p.result.notFit', { d: F.inch(deficit - bg.leftover_in) });
        const L = bg.leftover_in - deficit; return t('cp.p.result.short', { left: F.inch(L + bg.trim_in), type: typ(L) });
      }
      if (stt.type === 'remnant_differs') { const L = Math.max(0, stt.len - bg.trim_in); return t('cp.p.result.left', { left: F.inch(stt.len), type: typ(L) }); }
      return '';
    }
    const result = h('div.mn-cp-presult');
    function drawFields() {
      fields.innerHTML = '';
      if (!stt.type) return;
      if (remaining > 1) fields.append(h('label.mn-cp-plabel', t('cp.p.bars')), stepper({ value: stt.bars, min: 1, max: remaining, allLabel: String(remaining), onChange: (v) => { stt.bars = v; } }));
      fields.append(h('label.mn-cp-plabel', t('cp.p.len.' + stt.type)), lengthInput({ onChange: (v) => { stt.len = v; result.textContent = outcome(); } }), result);
      if (stt.type === 'miscut') fields.append(h('div.mn-cp-phint', icon('info'), t('cp.p.miscut.hint')));
      const ta = h('textarea.mn-cp-pnotes', { rows: 2, placeholder: t('cp.p.notes.ph') });
      ta.addEventListener('input', () => { stt.notes = ta.value; });
      fields.append(h('label.mn-cp-plabel', t('cp.p.notes')), ta);
      result.textContent = outcome();
    }
    const body = h('div.mn-cp-pbody', h('label.mn-cp-plabel', t('cp.p.type')), types, fields, err);
    UI.modal({ title: t('cp.p.title', { seq: bg.seq }), width: 680, cls: 'mn-cp-modal', content: body,
      buttons: [{ label: t('c.cancel') }, { label: t('cp.p.save'), cta: true, icon: 'alert-triangle', onClick: () => {
        if (!stt.type) { err.textContent = t('cp.p.needType'); return false; }
        if (stt.len == null || !(stt.len > 0)) { err.textContent = t('cp.p.needLen'); return false; }
        const o = { status: 'problem', problem: stt.type, notes: stt.notes.trim() };
        if (stt.type === 'short_bar') {
          if (stt.len >= bg.stock_length_in) { err.textContent = t('cp.p.tooLong', { len: F.inch(bg.stock_length_in) }); return false; }
          o.actual_stock_length_in = stt.len;
          o.actual_leftover_in = Math.max(0, bg.leftover_in - (bg.stock_length_in - stt.len));
        } else if (stt.type === 'remnant_differs') {
          if (stt.len >= bg.stock_length_in) { err.textContent = t('cp.p.tooLong', { len: F.inch(bg.stock_length_in) }); return false; }
          o.actual_leftover_in = Math.max(0, stt.len - bg.trim_in);
        } else o.scrap_in = stt.len;
        doConfirm(job, stt.bars, o, ctx);
      } }] });
  }

  function closedSummary(M, MS, done) {
    const s = App.state, log = s.cutLog;
    const wrap = h('div.mn-cp-closed');
    const probs = log.filter((e) => e.status === 'problem');
    wrap.appendChild(banner('green', 'archive', t('cp.closed'), t('cp.closed.sub', { wo: s.batch.wo, n: M.jobs.length, b: F.int(App.util.sum(log, (e) => e.bars)), p: probs.length }),
      [UI.button(t('cp.openKpis'), { icon: 'chart', onClick: () => App.open('kpis') }), UI.button(t('cp.openRemnants'), { icon: 'recycle', onClick: () => App.open('remnants') })]));
    const rows = App.MACHINE_IDS.map((m) => {
      const L = log.filter((e) => e.machine === m);
      return { m, x: MS[m], rem: App.util.sum(L, (e) => (e.remnant_ids || []).length), scrap: App.util.sum(L, (e) => e.scrap_in || 0), probs: L.filter((e) => e.status === 'problem').length };
    });
    wrap.appendChild(UI.table({ rows, search: false, rowKey: (r) => r.m, columns: [
      { key: 'm', label: t('cp.sum.machine'), html: (r) => UI.machineHtml(r.m) },
      { key: 'g', label: t('cp.sum.groups'), align: 'right', value: (r) => r.x.groupsDone, html: (r) => esc(r.x.groupsDone + ' / ' + r.x.groups) },
      { key: 'b', label: t('cp.sum.bars'), align: 'right', value: (r) => r.x.barsDone, html: (r) => esc(F.int(r.x.barsDone) + ' / ' + F.int(r.x.bars)) },
      { key: 'kg', label: t('cp.sum.kg'), align: 'right', value: (r) => r.x.kgDone, html: (r) => esc(F.num(r.x.kgDone)) },
      { key: 'rem', label: t('cp.sum.rem'), align: 'right' },
      { key: 'scrap', label: t('cp.sum.scrap'), align: 'right', html: (r) => esc(r.scrap ? F.inch(r.scrap) : '—') },
      { key: 'probs', label: t('cp.sum.problems'), align: 'right', html: (r) => (r.probs ? `<span class="mn-c-orange mn-strong">${r.probs}</span>` : '0') },
    ] }));
    if (probs.length) {
      wrap.appendChild(UI.section(t('cp.problems'), { count: probs.length }));
      wrap.appendChild(UI.table({ rows: probs, search: false, rowKey: (e) => e.id, columns: [
        { key: 'seq', label: t('cp.col.seq'), align: 'right' },
        { key: 'machine', label: t('cp.sum.machine'), html: (e) => UI.machineHtml(e.machine) },
        { key: 'stock_code', label: t('c.barProduct'), html: (e) => `<span class="mn-code">${esc(e.stock_code)}</span>` },
        { key: 'problem', label: t('cp.col.problem'), html: (e) => `<span class="mn-badge mod-orange">${esc(t('cp.p.' + e.problem))}</span>` },
        { key: 'bars', label: t('cp.sum.bars'), align: 'right' },
        { key: 'actual_leftover_in', label: t('cp.col.left'), align: 'right', html: (e) => esc(e.actual_leftover_in != null ? F.inch(e.actual_leftover_in) : '—') },
        { key: 'scrap_in', label: t('cp.col.scrap'), align: 'right', html: (e) => esc(e.scrap_in ? F.inch(e.scrap_in) : '—') },
        { key: 'notes', label: t('c.notes'), nowrap: false },
        { key: 'at', label: t('cp.col.when'), html: (e) => esc(F.time(e.at) + ' · ' + e.user) },
      ] }));
    }
    void done;
    return wrap;
  }

  App.floor = { model, doneBars, proposeLocation, remnantId, parseInch, remnantKg, lengthInput, stepper, confirmJob, undoEntry, TONES };

  App.registerView({ id: 'cut-plan', title: 'cp.title', folder: 'floor', order: 10, icon: 'tablet', roles: ['operator'], requires: 'batch', render });
})();
