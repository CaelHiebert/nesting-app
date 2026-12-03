/* ==========================================================================
   views/90-kpis.js — Consumption KPIs (plan §11) and the acceptance view (plan §15).
   Tabs
     batch      theoretical / planned / actual kg, yield, scrap, remnants, overproduction —
                total, by machine, by bar product; actual fills in from operator confirmations
     accept     per bar product: today's fractional linear bars + Odoo component kg vs the
                app's whole bars + remnants + predicted scrap, current plan and no-bundle scenario
     baseline   real 6-month history (26 of 47 bar products): production consumption vs
                inventory adjustments — the untracked consumption the app should eliminate
   ACTUAL CONSUMPTION (from App.state.cutLog joined to the engine bar groups by bar_id = BarGroup.key):
     per entry, n = min(entry.bars, bars of the group not yet confirmed)
     actual_kg = n × kg.stock_each − n × returned_each + scrap_in × kg_per_in
       returned_each = remnant kg each as planned (kg.remnant_each) when actual_leftover_in is null;
                       when reported (usable leftover EXCLUDING trim — convention of views/88-cut-plan.js):
                       (actual_leftover_in + trim_in) × kg_per_in if actual_leftover_in ≥ min_remnant_in
                       (tagged remnant; trim travels with it), else 0 (offcut + trim are unusable scrap)
     Short bars / mis-cuts appear as "mis-cuts & variance" = actual − pieces − kerf − trim − offcuts
     (extra scrap_in + leftover shorter than planned). Partial confirmations add up per bar_id (capped at repeat).
     planned_net = n × (kg.stock_each − kg.remnant_each)   (same bars, as planned)
   Charts: small inline SVG (stacked bars, columns, line), Obsidian CSS variables, hover values.
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;
  const E = App.E;
  const sum = App.util.sum, isNum = App.util.isNum;
  const IN_PER_M = 39.3701;

  I18N.add({
    en: {
      'kp.title': 'Consumption KPIs', 'kp.sub': 'Plan §11 — theoretical vs planned vs actual kg per batch, machine and bar product; plan §15 acceptance test; and the real baseline the app has to beat.',
      'kp.tab.batch': 'This batch', 'kp.tab.accept': 'Acceptance test', 'kp.tab.base': 'Baseline to beat',
      'kp.noBatch': 'No batch imported', 'kp.noBatch.body': 'Batch KPIs need the weekly work order and a nesting run. The baseline (real 6-month history) works without a batch.',
      'kp.toBase': 'Open the baseline',
      // batch stats
      'kp.s.theo': 'Theoretical kg', 'kp.s.theo.sub': 'Σ part length × WO qty × kg/m',
      'kp.s.plan': 'Planned kg', 'kp.s.plan.sub': '{b} new bars + {r} remnants · net of remnants returned {n}',
      'kp.s.act': 'Actual kg', 'kp.s.act.none': 'no bars confirmed yet', 'kp.s.act.sub': '{a} of {b} bars confirmed · plan for those bars {p} ({d})',
      'kp.s.yield': 'Yield', 'kp.s.yield.sub': 'theoretical ÷ planned net · gross {g}', 'kp.s.yield.act': 'actual (all bars confirmed): {a}',
      'kp.s.yield.partial': 'actual: when every bar is confirmed',
      'kp.s.scrap': 'Scrap kg (planned)', 'kp.s.scrap.sub': 'offcuts {o} · kerf {k} · trim {t}', 'kp.s.scrap.act': 'actual on confirmed bars {a}',
      'kp.s.rem': 'Remnants created', 'kp.s.rem.sub': '{n} tagged pieces · consumed {c} ({u} remnants)', 'kp.s.rem.act': 'returned so far {a}',
      'kp.s.bars': 'Bars in the plan', 'kp.s.bars.sub': '{n} new + {r} remnants · today’s sheet {l} fractional bars',
      'kp.s.over': 'Overproduction', 'kp.s.over.sub': '{p} pcs beyond the WO — cut parts into stock, not a saving',
      // confirmation progress
      'kp.conf': 'Operator confirmations', 'kp.conf.sub': 'Actual kg comes only from bars the operators confirmed on the tablet (Done or problem reported).',
      'kp.conf.none': 'No bars confirmed yet. Actual kg, actual scrap and remnants returned fill in as operators confirm bars — nothing is estimated here.',
      'kp.conf.m': '{a} of {b} bars', 'kp.conf.total': '{a} of {b} bars confirmed', 'kp.conf.unmatched': '{n} cut-log entries do not match a bar group of nesting run #{r} (logged against another run) and are ignored.',
      'kp.conf.problems': '{n} entries with a problem: {list}', 'kp.openCut': 'Open the cut plan',
      'kp.p.short_bar': 'short bar', 'kp.p.defect': 'defect', 'kp.p.miscut': 'mis-cut', 'kp.p.remnant_differs': 'remnant differs',
      'kp.formula': 'Actual kg = stock issued for the confirmed bars − remnants returned (reported length, or as planned) + extra scrap reported by the operator.',
      // charts
      'kp.where': 'Where the steel goes', 'kp.where.sub': 'Planned kg split into the WO pieces, overproduction, remnants returned to stock and loss. Hover a segment for its value.',
      'kp.where.conf': 'Confirmed bars — plan vs actual', 'kp.where.conf.sub': 'Only the bars operators confirmed so far. Bar length = stock issued (+ extra scrap); actual kg = that minus the remnants returned.',
      'kp.ser.pieces': 'WO pieces (theoretical)', 'kp.ser.over': 'Overproduction pieces', 'kp.ser.rem': 'Remnants returned', 'kp.ser.kerf': 'Kerf', 'kp.ser.trim': 'Trim',
      'kp.ser.scrap': 'Unusable offcuts', 'kp.ser.mis': 'Mis-cuts, short bars & extra scrap', 'kp.ser.odoo': 'Odoo BOM component kg', 'kp.ser.pcs': 'Pieces cut',
      'kp.row.plan': 'Current plan', 'kp.row.plan.sub': 'bundle rule on', 'kp.row.nb': 'No-bundle scenario', 'kp.row.nb.sub': 'exact WO quantities',
      'kp.row.odoo': 'Today: Odoo BOM', 'kp.row.odoo.sub': 'same lines', 'kp.row.theo': 'Theoretical', 'kp.row.theo.sub': 'linear sum = today’s sheet',
      'kp.row.cplan': 'Plan', 'kp.row.cplan.sub': 'confirmed bars', 'kp.row.cact': 'Actual', 'kp.row.cact.sub': 'from the cut log',
      // tables
      'kp.byMachine': 'By machine', 'kp.byStock': 'By bar product',
      'kp.col.theo': 'Theor. kg', 'kp.col.plan': 'Planned kg', 'kp.col.net': 'Net kg', 'kp.col.net.tip': 'Planned kg − remnants returned to stock',
      'kp.col.yield': 'Yield', 'kp.col.yield.tip': 'Theoretical ÷ planned net kg', 'kp.col.scrap': 'Scrap kg', 'kp.col.scrap.tip': 'Unusable offcuts + kerf + trim (planned)',
      'kp.col.rem': 'Rem. kg', 'kp.col.rem.tip': 'Remnant kg created (planned)', 'kp.col.over': 'Overprod. kg', 'kp.col.conf': 'Confirmed',
      'kp.col.act': 'Actual kg', 'kp.col.delta': 'Δ vs plan', 'kp.col.delta.tip': 'Actual − planned net kg, for the confirmed bars only',
      // acceptance
      'kp.acc.what': 'What this compares', 'kp.acc.what.body': 'Plan §15: today’s MATERIAL page is a fractional linear sum (no kerf, trim or leftovers) and Odoo’s BOM consumes the component kg. The app gives whole bars plus remnants and predicts scrap. The like-for-like comparison against today is the no-bundle scenario vs Odoo component kg for the same lines. The current plan also cuts full bundles ahead of demand — that overproduction is cut parts into stock, not a saving.',
      'kp.acc.linear': 'Today: linear bars', 'kp.acc.linear.sub': 'fractional · {k} = theoretical', 'kp.acc.odoo': 'Today: Odoo BOM kg', 'kp.acc.odoo.sub': '{n} nested lines',
      'kp.acc.nb': 'No-bundle: kg issued', 'kp.acc.nb.sub': '{b} whole bars + {r} remnants · {s} predicted loss',
      'kp.acc.delta': 'Like-for-like vs Odoo', 'kp.acc.delta.sub': 'no-bundle planned {p} vs Odoo {o} · net of remnants returned {n}',
      'kp.acc.plan': 'Current plan: kg issued', 'kp.acc.plan.sub': '{b} whole bars · includes {o} overproduction',
      'kp.acc.table': 'Per bar product', 'kp.acc.table.sub': 'Whole bars and kg the warehouse issues vs today’s fractional bars and Odoo kg. Loss = unusable offcuts + kerf + trim.',
      'kp.acc.today': 'Today', 'kp.acc.col.lin': 'Lin. bars', 'kp.acc.col.odoo': 'Odoo kg', 'kp.acc.col.bars': 'Bars', 'kp.acc.col.kg': 'kg', 'kp.acc.col.loss': 'Loss kg',
      'kp.acc.col.pbars': 'Plan bars', 'kp.acc.col.pkg': 'Plan kg', 'kp.acc.col.nbars': 'No-b. bars', 'kp.acc.col.nkg': 'No-b. kg', 'kp.acc.col.nloss': 'No-b. loss',
      'kp.acc.col.nrem': 'No-b. rem. kg', 'kp.acc.col.dodoo': 'No-b. vs Odoo',
      'kp.acc.col.dodoo.tip': 'No-bundle planned kg − Odoo component kg (negative = the app issues less steel than Odoo consumes today)',
      'kp.acc.remTip': '+{n} remnants', 'kp.acc.foot': 'Total: today {lb} linear bars · Odoo {o} — plan {pb} bars · {pk} — no-bundle {nb} bars · {nk} ({d} vs Odoo)',
      'kp.acc.stale': 'The no-bundle scenario is computed from the current inputs, which changed since the plan was run.',
      'kp.acc.csv': 'acceptance_test',
      // baseline
      'kp.b.src': 'real · n8n · Purchasing - Extract orders · Odoo stock.move', 'kp.b.cov': 'Coverage: {a} of {b} bar products',
      'kp.b.cov.tip': '{n} bar products are not in the purchasing mirror execution, so their movements are not loaded (not zero).',
      'kp.b.frame': 'Untracked consumption the app should eliminate', 'kp.b.frame.body': 'Today raw-bar stock is corrected after the fact with inventory adjustments. Over the last 6 months these adjustments moved about 4% of production consumption out — and almost as much back in. With the cut log, every kg that leaves should be a confirmed bar, a tagged remnant or logged scrap. Plan §11 quotes 7,674 kg of adjustments (≈ 3.9%) in its 30-day sample — the same phenomenon.',
      'kp.b.sep': 'Real history — separate from the batch numbers above; not a forecast and not a result of this app.',
      'kp.b.prod': 'Production consumption', 'kp.b.prod.sub': '{a} – {b} · {n} bar products', 'kp.b.adjOut': 'Adjusted out', 'kp.b.adjOut.sub': '{p} of production · written off',
      'kp.b.adjIn': 'Adjusted in', 'kp.b.adjIn.sub': 'net adjustment {n}', 'kp.b.nov': 'Last month ({m})', 'kp.b.nov.sub': 'production {p} · out {o} ({r}) · in {i}',
      'kp.b.monthly': 'Monthly production vs inventory adjustments', 'kp.b.monthly.sub': 'kg per month, {n} bar products with history. Hover for values.',
      'kp.b.rate': 'Adjusted-out rate', 'kp.b.rate.sub': 'Inventory adjustments out ÷ production consumption, per month. Dashed line: the plan’s 30-day sample (3.9%).',
      'kp.b.ref': 'plan sample 3.9%', 'kp.b.ser.prod': 'Production', 'kp.b.ser.out': 'Adjusted out', 'kp.b.ser.in': 'Adjusted in',
      'kp.b.worst': 'Bar products by adjustment kg', 'kp.b.worst.sub': 'Ranked by kg adjusted out in 6 months. The app should drive these to zero.',
      'kp.b.col.prod': 'Production kg', 'kp.b.col.out': 'Adj. out kg', 'kp.b.col.rate': 'Rate', 'kp.b.col.in': 'Adj. in kg', 'kp.b.col.net': 'Net adj. kg',
      'kp.b.col.spark': 'Adj. out · 6 mo', 'kp.b.col.batch': 'In WO', 'kp.b.csv': 'baseline_adjustments',
    },
    es: {
      'kp.title': 'KPIs de consumo', 'kp.sub': 'Plan §11 — kg teórico vs planeado vs real por lote, máquina y producto barra; prueba de aceptación del plan §15; y la línea base real a superar.',
      'kp.tab.batch': 'Este lote', 'kp.tab.accept': 'Prueba de aceptación', 'kp.tab.base': 'Línea base a superar',
      'kp.noBatch': 'Sin lote importado', 'kp.noBatch.body': 'Los KPIs del lote necesitan la orden semanal y una corrida de nesting. La línea base (historial real de 6 meses) funciona sin lote.',
      'kp.toBase': 'Abrir la línea base',
      'kp.s.theo': 'kg teórico', 'kp.s.theo.sub': 'Σ largo × cant. OT × kg/m',
      'kp.s.plan': 'kg planeado', 'kp.s.plan.sub': '{b} barras nuevas + {r} remanentes · neto de remanentes devueltos {n}',
      'kp.s.act': 'kg real', 'kp.s.act.none': 'aún no hay barras confirmadas', 'kp.s.act.sub': '{a} de {b} barras confirmadas · plan de esas barras {p} ({d})',
      'kp.s.yield': 'Rendimiento', 'kp.s.yield.sub': 'teórico ÷ planeado neto · bruto {g}', 'kp.s.yield.act': 'real (todas las barras confirmadas): {a}',
      'kp.s.yield.partial': 'real: cuando todas las barras estén confirmadas',
      'kp.s.scrap': 'kg desperdicio (plan)', 'kp.s.scrap.sub': 'recortes {o} · kerf {k} · despunte {t}', 'kp.s.scrap.act': 'real en barras confirmadas {a}',
      'kp.s.rem': 'Remanentes creados', 'kp.s.rem.sub': '{n} piezas etiquetadas · consumidos {c} ({u} remanentes)', 'kp.s.rem.act': 'devueltos hasta ahora {a}',
      'kp.s.bars': 'Barras del plan', 'kp.s.bars.sub': '{n} nuevas + {r} remanentes · hoja actual {l} barras fraccionarias',
      'kp.s.over': 'Sobreproducción', 'kp.s.over.sub': '{p} pzas arriba de la OT — piezas a inventario, no es ahorro',
      'kp.conf': 'Confirmaciones de operador', 'kp.conf.sub': 'El kg real sale solo de las barras que los operadores confirmaron en la tableta (Listo o problema reportado).',
      'kp.conf.none': 'Aún no hay barras confirmadas. El kg real, el desperdicio real y los remanentes devueltos se llenan conforme los operadores confirman — aquí no se estima nada.',
      'kp.conf.m': '{a} de {b} barras', 'kp.conf.total': '{a} de {b} barras confirmadas', 'kp.conf.unmatched': '{n} registros de corte no corresponden a un grupo de barras de la corrida #{r} (son de otra corrida) y se ignoran.',
      'kp.conf.problems': '{n} registros con problema: {list}', 'kp.openCut': 'Abrir el plan de corte',
      'kp.p.short_bar': 'barra corta', 'kp.p.defect': 'defecto', 'kp.p.miscut': 'mal corte', 'kp.p.remnant_differs': 'remanente distinto',
      'kp.formula': 'kg real = material entregado para las barras confirmadas − remanentes devueltos (largo reportado, o el planeado) + desperdicio extra reportado por el operador.',
      'kp.where': 'A dónde va el acero', 'kp.where.sub': 'kg planeado dividido en piezas de la OT, sobreproducción, remanentes devueltos al inventario y pérdida. Pasa el cursor sobre un segmento para ver su valor.',
      'kp.where.conf': 'Barras confirmadas — plan vs real', 'kp.where.conf.sub': 'Solo las barras que los operadores han confirmado. Largo de la barra = material entregado (+ desperdicio extra); kg real = eso menos los remanentes devueltos.',
      'kp.ser.pieces': 'Piezas OT (teórico)', 'kp.ser.over': 'Piezas de sobreproducción', 'kp.ser.rem': 'Remanentes devueltos', 'kp.ser.kerf': 'Kerf', 'kp.ser.trim': 'Despunte',
      'kp.ser.scrap': 'Recortes inservibles', 'kp.ser.mis': 'Malos cortes, barras cortas y desperdicio extra', 'kp.ser.odoo': 'kg componente LdM Odoo', 'kp.ser.pcs': 'Piezas cortadas',
      'kp.row.plan': 'Plan actual', 'kp.row.plan.sub': 'regla de paquete activa', 'kp.row.nb': 'Escenario sin paquetes', 'kp.row.nb.sub': 'cantidades exactas de la OT',
      'kp.row.odoo': 'Hoy: LdM Odoo', 'kp.row.odoo.sub': 'mismas líneas', 'kp.row.theo': 'Teórico', 'kp.row.theo.sub': 'suma lineal = hoja actual',
      'kp.row.cplan': 'Plan', 'kp.row.cplan.sub': 'barras confirmadas', 'kp.row.cact': 'Real', 'kp.row.cact.sub': 'del registro de corte',
      'kp.byMachine': 'Por máquina', 'kp.byStock': 'Por producto barra',
      'kp.col.theo': 'kg teór.', 'kp.col.plan': 'kg plan', 'kp.col.net': 'kg neto', 'kp.col.net.tip': 'kg planeado − remanentes devueltos al inventario',
      'kp.col.yield': 'Rend.', 'kp.col.yield.tip': 'Teórico ÷ kg planeado neto', 'kp.col.scrap': 'kg desp.', 'kp.col.scrap.tip': 'Recortes inservibles + kerf + despunte (plan)',
      'kp.col.rem': 'kg rem.', 'kp.col.rem.tip': 'kg de remanente creado (plan)', 'kp.col.over': 'kg sobreprod.', 'kp.col.conf': 'Confirmadas',
      'kp.col.act': 'kg real', 'kp.col.delta': 'Δ vs plan', 'kp.col.delta.tip': 'Real − kg planeado neto, solo para las barras confirmadas',
      'kp.acc.what': 'Qué se compara', 'kp.acc.what.body': 'Plan §15: la hoja MATERIAL actual es una suma lineal fraccionaria (sin kerf, despunte ni sobrantes) y la LdM de Odoo consume el kg de componente. La app da barras completas más remanentes y predice el desperdicio. La comparación justa contra hoy es el escenario sin paquetes vs el kg de componente de Odoo para las mismas líneas. El plan actual además corta paquetes completos antes de la demanda — esa sobreproducción son piezas a inventario, no un ahorro.',
      'kp.acc.linear': 'Hoy: barras lineales', 'kp.acc.linear.sub': 'fraccionarias · {k} = teórico', 'kp.acc.odoo': 'Hoy: kg LdM Odoo', 'kp.acc.odoo.sub': '{n} líneas anidadas',
      'kp.acc.nb': 'Sin paquetes: kg entregado', 'kp.acc.nb.sub': '{b} barras completas + {r} remanentes · pérdida prevista {s}',
      'kp.acc.delta': 'Comparación justa vs Odoo', 'kp.acc.delta.sub': 'sin paquetes {p} vs Odoo {o} · neto de remanentes devueltos {n}',
      'kp.acc.plan': 'Plan actual: kg entregado', 'kp.acc.plan.sub': '{b} barras completas · incluye {o} de sobreproducción',
      'kp.acc.table': 'Por producto barra', 'kp.acc.table.sub': 'Barras completas y kg que entrega el almacén vs barras fraccionarias y kg Odoo de hoy. Pérdida = recortes inservibles + kerf + despunte.',
      'kp.acc.today': 'Hoy', 'kp.acc.col.lin': 'Barras lin.', 'kp.acc.col.odoo': 'kg Odoo', 'kp.acc.col.bars': 'Barras', 'kp.acc.col.kg': 'kg', 'kp.acc.col.loss': 'kg pérdida',
      'kp.acc.col.pbars': 'Barras plan', 'kp.acc.col.pkg': 'kg plan', 'kp.acc.col.nbars': 'Barras s/p', 'kp.acc.col.nkg': 'kg s/p', 'kp.acc.col.nloss': 'Pérdida s/p',
      'kp.acc.col.nrem': 'kg rem. s/p', 'kp.acc.col.dodoo': 'S/p vs Odoo',
      'kp.acc.col.dodoo.tip': 'kg planeado sin paquetes − kg componente Odoo (negativo = la app entrega menos acero del que Odoo consume hoy)',
      'kp.acc.remTip': '+{n} remanentes', 'kp.acc.foot': 'Total: hoy {lb} barras lineales · Odoo {o} — plan {pb} barras · {pk} — sin paquetes {nb} barras · {nk} ({d} vs Odoo)',
      'kp.acc.stale': 'El escenario sin paquetes se calcula con los datos actuales, que cambiaron desde la corrida del plan.',
      'kp.acc.csv': 'prueba_aceptacion',
      'kp.b.src': 'real · n8n · Purchasing - Extract orders · Odoo stock.move', 'kp.b.cov': 'Cobertura: {a} de {b} productos barra',
      'kp.b.cov.tip': '{n} productos barra no están en la ejecución del espejo de compras; sus movimientos no están cargados (no son cero).',
      'kp.b.frame': 'Consumo no registrado que la app debe eliminar', 'kp.b.frame.body': 'Hoy el inventario de barra se corrige después con ajustes de inventario. En los últimos 6 meses esos ajustes sacaron cerca del 4% del consumo de producción — y metieron casi lo mismo de regreso. Con el registro de corte, cada kg que sale debe ser una barra confirmada, un remanente etiquetado o desperdicio registrado. El plan §11 cita 7,674 kg de ajustes (≈ 3.9%) en su muestra de 30 días — el mismo fenómeno.',
      'kp.b.sep': 'Historial real — separado de las cifras del lote; no es pronóstico ni resultado de esta app.',
      'kp.b.prod': 'Consumo de producción', 'kp.b.prod.sub': '{a} – {b} · {n} productos barra', 'kp.b.adjOut': 'Ajustado salida', 'kp.b.adjOut.sub': '{p} de producción · dado de baja',
      'kp.b.adjIn': 'Ajustado entrada', 'kp.b.adjIn.sub': 'ajuste neto {n}', 'kp.b.nov': 'Último mes ({m})', 'kp.b.nov.sub': 'producción {p} · salida {o} ({r}) · entrada {i}',
      'kp.b.monthly': 'Producción mensual vs ajustes de inventario', 'kp.b.monthly.sub': 'kg por mes, {n} productos barra con historial. Pasa el cursor para ver valores.',
      'kp.b.rate': 'Tasa de ajuste de salida', 'kp.b.rate.sub': 'Ajustes de inventario de salida ÷ consumo de producción, por mes. Línea punteada: la muestra de 30 días del plan (3.9%).',
      'kp.b.ref': 'muestra del plan 3.9%', 'kp.b.ser.prod': 'Producción', 'kp.b.ser.out': 'Ajuste salida', 'kp.b.ser.in': 'Ajuste entrada',
      'kp.b.worst': 'Productos barra por kg ajustado', 'kp.b.worst.sub': 'Ordenados por kg ajustado de salida en 6 meses. La app debe llevarlos a cero.',
      'kp.b.col.prod': 'kg producción', 'kp.b.col.out': 'kg ajuste sal.', 'kp.b.col.rate': 'Tasa', 'kp.b.col.in': 'kg ajuste ent.', 'kp.b.col.net': 'kg ajuste neto',
      'kp.b.col.spark': 'Ajuste sal. · 6 m', 'kp.b.col.batch': 'En OT', 'kp.b.csv': 'linea_base_ajustes',
    },
  });

  // =================================================================== charts (inline SVG)
  let chSeq = 0;
  /** Draws at the container's real pixel width (re-draws on resize) so text stays true-size. */
  function responsive(draw, cls) {
    const wrap = h('div.mn-ch' + (cls ? '.' + cls : ''));
    let last = 0;
    const go = (W) => { last = W; wrap.replaceChildren(draw(W)); };
    go(760);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        if (!wrap.isConnected) { ro.disconnect(); return; }
        const w = Math.round(wrap.clientWidth);
        if (w > 120 && Math.abs(w - last) > 2) go(w);
      });
      ro.observe(wrap);
    }
    return wrap;
  }
  function defs(pid) {
    return svgEl('defs', null,
      svgEl('pattern', { id: pid + 'd', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svgEl('rect', { width: 2, height: 6, class: 'mn-ch-patline' })),
      svgEl('pattern', { id: pid + 'x', width: 6, height: 6, patternUnits: 'userSpaceOnUse' }, svgEl('path', { d: 'M0 0L6 6M6 0L0 6', class: 'mn-ch-patcross' })),
      svgEl('pattern', { id: pid + 'o', width: 5, height: 5, patternUnits: 'userSpaceOnUse' }, svgEl('circle', { cx: 2.5, cy: 2.5, r: 1.1, class: 'mn-ch-patdot' })));
  }
  // series look: colour class + optional pattern overlay ('d' diagonal, 'x' cross, 'o' dots); legend mirrors it
  const SER = {
    pieces: { pat: null }, over: { pat: 'o' }, rem: { pat: null, dash: true }, kerf: { pat: null }, trim: { pat: 'x' },
    scrap: { pat: 'd' }, mis: { pat: 'x' }, odoo: { pat: null }, pcs: { pat: null },
    prod: { pat: null }, out: { pat: 'd' }, in: { pat: null, dash: true },
  };
  function segRect(g, pid, k, x, y, w, hh, tip) {
    const s = SER[k] || {};
    const grp = svgEl('g', { class: 'mn-ch-seg mod-' + k, 'data-tip': tip });
    grp.appendChild(svgEl('rect', { x: x.toFixed(2), y: y.toFixed(2), width: Math.max(w, 0.8).toFixed(2), height: hh.toFixed(2), rx: 1.5, class: 'mn-ch-fill' + (s.dash ? ' mod-dash' : '') }));
    if (s.pat) grp.appendChild(svgEl('rect', { x: x.toFixed(2), y: y.toFixed(2), width: Math.max(w, 0.8).toFixed(2), height: hh.toFixed(2), rx: 1.5, fill: `url(#${pid}${s.pat})`, class: 'mn-ch-pat' }));
    g.appendChild(grp);
    return grp;
  }
  function legend(keys, labels) {
    return h('div.mn-ch-legend', keys.map((k) => h('span.mn-ch-legend-item', h('span.mn-ch-sw.mod-' + k), labels[k])));
  }
  function niceStep(max, n) {
    const raw = Math.max(max, 1e-9) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  }
  const textW = (s, fs) => String(s).length * fs * 0.56;
  const kgAxis = (v) => (v >= 10000 ? F.num(v / 1000, v % 1000 ? 1 : 0) + ' t' : F.num(v) + ' kg');

  /** Horizontal stacked bars. rows: [{label, sub, segs:[{k, v}]}]; labels: {k: name}. */
  function stackedBars(rows, labels, o) {
    o = o || {};
    return responsive((W) => {
      const pid = 'mnch' + (++chSeq) + '-';
      const labelW = Math.min(190, Math.max(120, W * 0.2)), right = 78, rowH = 28, gap = 16, top = 4, axisH = 22;
      const H = top + rows.length * (rowH + gap) - gap + axisH + 6;
      const max = o.max || Math.max(...rows.map((r) => sum(r.segs, (s) => s.v)), 1);
      const plotW = Math.max(60, W - labelW - right);
      const sc = plotW / max;
      const svg = svgEl('svg', { class: 'mn-ch-svg', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': o.aria || 'chart' });
      svg.appendChild(defs(pid));
      const step = niceStep(max, Math.max(2, Math.floor(plotW / 110)));
      const gy = top + rows.length * (rowH + gap) - gap;
      for (let v = 0; v <= max + 1e-9; v += step) {
        const x = labelW + v * sc;
        svg.appendChild(svgEl('line', { x1: x, x2: x, y1: top - 2, y2: gy + 3, class: 'mn-ch-grid' + (v === 0 ? ' mod-zero' : '') }));
        svg.appendChild(svgEl('text', { x, y: gy + 16, 'text-anchor': v === 0 ? 'start' : 'middle', class: 'mn-ch-axis' }, kgAxis(v)));
      }
      rows.forEach((r, i) => {
        const y = top + i * (rowH + gap);
        svg.appendChild(svgEl('text', { x: 0, y: y + (r.sub ? 12 : rowH / 2 + 4), class: 'mn-ch-label' }, r.label));
        if (r.sub) svg.appendChild(svgEl('text', { x: 0, y: y + 25, class: 'mn-ch-sublabel' }, r.sub));
        const tot = sum(r.segs, (s) => s.v);
        let x = labelW;
        const g = svgEl('g');
        for (const s of r.segs) {
          if (!(s.v > 0)) continue;
          const w = s.v * sc;
          const tip = `${r.label} · ${labels[s.k]}\n${F.kg(s.v)} · ${F.pct(s.v / tot, 1)}`;
          const grp = segRect(g, pid, s.k, x, y, w, rowH, tip);
          const txt = s.v >= 1000 ? F.num(s.v / 1000, 1) + ' t' : F.num(s.v);
          if (w >= textW(txt, 11) + 10) grp.appendChild(svgEl('text', { x: x + w / 2, y: y + rowH / 2 + 4, 'text-anchor': 'middle', class: 'mn-ch-in' }, txt));
          x += w;
        }
        svg.appendChild(g);
        svg.appendChild(svgEl('text', { x: x + 6, y: y + rowH / 2 + 4, class: 'mn-ch-total' }, F.kg(tot)));
      });
      return svg;
    });
  }

  /** Monthly columns: stacked production + adjusted-out, and a narrower adjusted-in column. */
  function monthlyChart(months) {
    return responsive((W) => {
      const pid = 'mnch' + (++chSeq) + '-';
      const left = 52, right = 8, top = 22, bottom = 24, H = 250;
      const plotW = W - left - right, plotH = H - top - bottom;
      const max = Math.max(...months.map((m) => Math.max(m.prod + m.out, m.inn)), 1);
      const step = niceStep(max, 4), ymax = Math.ceil(max / step) * step;
      const sy = plotH / ymax;
      const svg = svgEl('svg', { class: 'mn-ch-svg', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'monthly' });
      svg.appendChild(defs(pid));
      for (let v = 0; v <= ymax + 1e-9; v += step) {
        const y = top + plotH - v * sy;
        svg.appendChild(svgEl('line', { x1: left, x2: W - right, y1: y, y2: y, class: 'mn-ch-grid' + (v === 0 ? ' mod-zero' : '') }));
        svg.appendChild(svgEl('text', { x: left - 6, y: y + 4, 'text-anchor': 'end', class: 'mn-ch-axis' }, kgAxis(v)));
      }
      const slot = plotW / months.length;
      const bw = Math.min(56, slot * 0.42), iw = Math.min(22, slot * 0.17);
      months.forEach((m, i) => {
        const cx = left + slot * i + slot / 2;
        const x0 = cx - (bw + iw + 4) / 2;
        const g = svgEl('g');
        const yP = top + plotH - m.prod * sy;
        segRect(g, pid, 'prod', x0, yP, bw, m.prod * sy, `${m.label}\n${t('kp.b.ser.prod')}: ${F.kg(m.prod)}`);
        const hO = m.out * sy;
        segRect(g, pid, 'out', x0, yP - hO, bw, hO, `${m.label}\n${t('kp.b.ser.out')}: ${F.kg(m.out)} (${F.pct(m.out / m.prod, 1)})`);
        segRect(g, pid, 'in', x0 + bw + 4, top + plotH - m.inn * sy, iw, m.inn * sy, `${m.label}\n${t('kp.b.ser.in')}: ${F.kg(m.inn)}`);
        svg.appendChild(g);
        svg.appendChild(svgEl('text', { x: x0 + bw / 2, y: yP - hO - 5, 'text-anchor': 'middle', class: 'mn-ch-total mod-small' }, F.pct(m.out / m.prod, 1)));
        svg.appendChild(svgEl('text', { x: cx, y: H - 7, 'text-anchor': 'middle', class: 'mn-ch-label mod-small' }, m.label));
      });
      return svg;
    });
  }

  /** Simple line with points, values and an optional dashed reference line. */
  function lineChart(points, o) {
    return responsive((W) => {
      const left = 44, right = 14, top = 18, bottom = 24, H = o.height || 250;
      const plotW = W - left - right, plotH = H - top - bottom;
      const max = Math.max(...points.map((p) => p.v), o.ref || 0) * 1.2;
      const step = niceStep(max, 3), ymax = Math.ceil(max / step) * step;
      const sy = plotH / ymax;
      const svg = svgEl('svg', { class: 'mn-ch-svg', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'rate' });
      for (let v = 0; v <= ymax + 1e-9; v += step) {
        const y = top + plotH - v * sy;
        svg.appendChild(svgEl('line', { x1: left, x2: W - right, y1: y, y2: y, class: 'mn-ch-grid' + (v === 0 ? ' mod-zero' : '') }));
        svg.appendChild(svgEl('text', { x: left - 6, y: y + 4, 'text-anchor': 'end', class: 'mn-ch-axis' }, o.fmt(v)));
      }
      const slot = plotW / points.length;
      const xy = points.map((p, i) => [left + slot * i + slot / 2, top + plotH - p.v * sy]);
      if (o.ref != null) {
        const y = top + plotH - o.ref * sy;
        svg.appendChild(svgEl('line', { x1: left, x2: W - right, y1: y, y2: y, class: 'mn-ch-ref' }));
        svg.appendChild(svgEl('text', { x: left + 4, y: y + 14, 'text-anchor': 'start', class: 'mn-ch-reflabel' }, o.refLabel));
      }
      svg.appendChild(svgEl('polyline', { points: xy.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '), class: 'mn-ch-line' }));
      points.forEach((p, i) => {
        const [x, y] = xy[i];
        svg.appendChild(svgEl('circle', { cx: x, cy: y, r: 4, class: 'mn-ch-dot', 'data-tip': p.tip || (p.label + ': ' + o.fmt(p.v)) }));
        svg.appendChild(svgEl('text', { x, y: y - 9, 'text-anchor': 'middle', class: 'mn-ch-total mod-small' }, o.fmt(p.v, 1)));
        svg.appendChild(svgEl('text', { x, y: H - 7, 'text-anchor': 'middle', class: 'mn-ch-label mod-small' }, p.label));
      });
      return svg;
    });
  }

  // =================================================================== actual consumption
  function barIndex(res) {
    const m = new Map();
    for (const g of res.groups || []) for (const bg of g.barGroups || []) m.set(bg.key, { g, bg });
    return m;
  }
  function blank() {
    return { bars: 0, totalBars: 0, issued: 0, returned: 0, extra: 0, actual: 0, plannedNet: 0, plannedScrap: 0, plannedRem: 0,
      pieces: 0, kerf: 0, trim: 0, offcut: 0, mis: 0, remConsumed: 0, remCount: 0, entries: 0, problems: {} };
  }
  function addInto(a, b) { for (const k in b) if (typeof b[k] === 'number') a[k] += b[k]; for (const p in b.problems) a.problems[p] = (a.problems[p] || 0) + b.problems[p]; }
  /** Actual consumption from the cut log. Returns {total, byMachine, byGroup, unmatched}. */
  function actuals(res) {
    const idx = barIndex(res);
    const byBg = new Map();
    const unmatched = [];
    for (const e of App.state.cutLog || []) {
      const x = idx.get(e.bar_id);
      if (!x) { unmatched.push(e); continue; }
      const { g, bg } = x;
      const a = byBg.get(bg.key) || blank();
      byBg.set(bg.key, a);
      const n = Math.max(0, Math.min(isNum(e.bars) ? e.bars : 1, bg.repeat - a.bars));
      if (!n) continue;
      const kpi = g.kg_per_m / IN_PER_M;
      const k = bg.kg;
      const reported = isNum(e.actual_leftover_in);
      let returnedEach, trimEach, offcutEach, isRem;
      if (!reported) { isRem = bg.leftover_type === 'remnant'; returnedEach = k.remnant_each || 0; trimEach = k.trim_each || 0; offcutEach = k.scrap_each || 0; }
      else {
        isRem = e.actual_leftover_in > 0 && e.actual_leftover_in >= g.min_remnant_in - 1e-6;
        returnedEach = isRem ? (e.actual_leftover_in + bg.trim_in) * kpi : 0;
        trimEach = isRem ? 0 : bg.trim_in * kpi;
        offcutEach = isRem ? 0 : Math.max(0, e.actual_leftover_in) * kpi;
      }
      const extra = (isNum(e.scrap_in) ? e.scrap_in : 0) * kpi;
      const issued = n * k.stock_each, returned = n * returnedEach;
      const actual = issued - returned + extra;
      const pieces = n * k.pieces_each, kerf = n * k.kerf_each, trim = n * trimEach, offcut = n * offcutEach;
      a.bars += n; a.entries += 1;
      a.issued += issued; a.returned += returned; a.extra += extra; a.actual += actual;
      a.plannedNet += n * (k.stock_each - (k.remnant_each || 0));
      a.plannedScrap += n * ((k.kerf_each || 0) + (k.trim_each || 0) + (k.scrap_each || 0));
      a.plannedRem += n * (k.remnant_each || 0);
      a.pieces += pieces; a.kerf += kerf; a.trim += trim; a.offcut += offcut;
      a.mis += actual - pieces - kerf - trim - offcut; // extra scrap + length variance vs plan (+ kg/bar rounding)
      if (bg.source && bg.source.type === 'remnant') a.remConsumed += issued;
      if (isRem) a.remCount += n;
      if (e.status === 'problem' && e.problem) a.problems[e.problem] = (a.problems[e.problem] || 0) + 1;
    }
    const total = blank(), byMachine = {}, byGroup = {};
    for (const g of res.groups || []) {
      if (g.status !== 'ok') continue;
      const gm = (byGroup[g.key] = blank());
      for (const bg of g.barGroups || []) {
        gm.totalBars += bg.repeat;
        const a = byBg.get(bg.key);
        if (a) addInto(gm, a);
      }
      const mm = (byMachine[g.machine] = byMachine[g.machine] || blank());
      addInto(mm, gm);
      addInto(total, gm);
    }
    for (const a of [total].concat(Object.values(byMachine), Object.values(byGroup))) a.scrap = a.kerf + a.trim + a.offcut + a.mis;
    return { total, byMachine, byGroup, unmatched };
  }

  // =================================================================== tab: this batch
  function nameCell(code, name, machine) {
    return `<span class="mn-trunc mn-e-name2" data-tip="${esc(code + ' ' + name)}">${esc(name)}</span><div class="mn-e-sub"><span class="mn-code mn-smaller">${esc(code)}</span> ${UI.machineHtml(machine)}</div>`;
  }
  function deltaHtml(a) {
    if (!a.bars) return '<span class="mn-null">—</span>';
    const d = a.actual - a.plannedNet;
    const cls = Math.abs(d) < 0.5 ? 'mn-muted' : d > 0 ? 'mn-c-red' : 'mn-c-green';
    return `<span class="${cls}" data-tip="${esc(F.pct(d / a.plannedNet, 1))}">${d > 0 ? '+' : d < 0 ? '−' : ''}${esc(F.num(Math.abs(d), 1))}</span>`;
  }
  function kpiColumns(getK, getA, firstCol) {
    return [firstCol,
      { key: 'theo', label: t('kp.col.theo'), align: 'right', value: (r) => getK(r).theoretical_kg, html: (r) => esc(F.num(getK(r).theoretical_kg)) },
      { key: 'plan', label: t('kp.col.plan'), align: 'right', value: (r) => getK(r).planned_kg, html: (r) => esc(F.num(getK(r).planned_kg)) },
      { key: 'net', label: t('kp.col.net'), tip: t('kp.col.net.tip'), align: 'right', value: (r) => getK(r).planned_kg - getK(r).remnant_kg_created, html: (r) => esc(F.num(getK(r).planned_kg - getK(r).remnant_kg_created)) },
      { key: 'yield', label: t('kp.col.yield'), tip: t('kp.col.yield.tip'), align: 'right', value: (r) => getK(r).net_yield_pct, html: (r) => { const y = getK(r).net_yield_pct; return `<span class="${y < 80 ? 'mn-c-orange' : ''}">${esc(F.num(y, 1))}%</span>`; } },
      { key: 'scrap', label: t('kp.col.scrap'), tip: t('kp.col.scrap.tip'), align: 'right', value: (r) => getK(r).scrap_kg + getK(r).kerf_kg + getK(r).trim_kg, html: (r) => { const k = getK(r); return `<span data-tip="${esc(t('kp.s.scrap.sub', { o: F.kg(k.scrap_kg, 1), k: F.kg(k.kerf_kg, 1), t: F.kg(k.trim_kg, 1) }))}">${esc(F.num(k.scrap_kg + k.kerf_kg + k.trim_kg, 1))}</span>`; } },
      { key: 'rem', label: t('kp.col.rem'), tip: t('kp.col.rem.tip'), align: 'right', value: (r) => getK(r).remnant_kg_created, html: (r) => esc(F.num(getK(r).remnant_kg_created)) },
      { key: 'over', label: t('kp.col.over'), align: 'right', value: (r) => getK(r).overproduction_kg, html: (r) => (getK(r).overproduction_kg > 0 ? `<span class="mn-c-orange">${esc(F.num(getK(r).overproduction_kg))}</span>` : '<span class="mn-null">0</span>') },
      { key: 'conf', label: t('kp.col.conf'), align: 'right', value: (r) => getA(r).bars / Math.max(1, getA(r).totalBars), html: (r) => { const a = getA(r); return `<span class="${a.bars && a.bars === a.totalBars ? 'mn-c-green' : a.bars ? '' : 'mn-null'}">${esc(F.int(a.bars))} / ${esc(F.int(a.totalBars))}</span>`; } },
      { key: 'act', label: t('kp.col.act'), align: 'right', value: (r) => (getA(r).bars ? getA(r).actual : null), html: (r) => (getA(r).bars ? `<span class="mn-strong">${esc(F.num(getA(r).actual, 1))}</span>` : '<span class="mn-null">—</span>') },
      { key: 'delta', label: t('kp.col.delta'), tip: t('kp.col.delta.tip'), align: 'right', value: (r) => (getA(r).bars ? getA(r).actual - getA(r).plannedNet : null), html: (r) => deltaHtml(getA(r)) },
    ];
  }

  function batchTab(page, ctx, res) {
    const s = App.state, loc = ctx.local;
    const K = res.kpis.total;
    const A = actuals(res);
    const T = A.total;
    const totalBars = K.new_bars + K.remnants_used;
    const net = K.planned_kg - K.remnant_kg_created;
    const complete = T.bars > 0 && T.bars >= totalBars;
    const lossPlan = K.scrap_kg + K.kerf_kg + K.trim_kg;
    page.appendChild(UI.stats([
      { label: t('kp.s.theo'), value: F.num(K.theoretical_kg), unit: 'kg', sub: t('kp.s.theo.sub'), icon: 'ruler', tone: 'blue' },
      { label: t('kp.s.plan'), value: F.num(K.planned_kg), unit: 'kg', sub: t('kp.s.plan.sub', { b: F.int(K.new_bars), r: F.int(K.remnants_used), n: F.kg(net) }), icon: 'layers', tone: 'accent' },
      T.bars ? { label: t('kp.s.act'), value: F.num(T.actual), unit: 'kg', icon: 'check-circle', tone: 'green',
        sub: t('kp.s.act.sub', { a: F.int(T.bars), b: F.int(totalBars), p: F.kg(T.plannedNet), d: F.signedPct(T.actual / T.plannedNet - 1) }) }
        : { label: t('kp.s.act'), value: h('span.mn-null', '—'), icon: 'check-circle', sub: t('kp.s.act.none') + ' · ' + t('kp.conf.total', { a: 0, b: F.int(totalBars) }) },
      { label: t('kp.s.yield'), value: F.num(K.net_yield_pct, 1), unit: '%', icon: 'gauge',
        sub: t('kp.s.yield.sub', { g: F.num(K.yield_pct, 1) + '%' }) + ' · ' + (complete ? t('kp.s.yield.act', { a: F.pct(K.theoretical_kg / T.actual, 1) }) : t('kp.s.yield.partial')) },
      { label: t('kp.s.scrap'), value: F.num(lossPlan), unit: 'kg', icon: 'trash', tone: 'red',
        sub: t('kp.s.scrap.sub', { o: F.kg(K.scrap_kg), k: F.kg(K.kerf_kg), t: F.kg(K.trim_kg) }) + (T.bars ? ' · ' + t('kp.s.scrap.act', { a: F.kg(T.scrap, 1) }) : ''), badge: UI.assumed(t('e.assumedNote')) },
      { label: t('kp.s.rem'), value: F.num(K.remnant_kg_created), unit: 'kg', icon: 'recycle', tone: 'green',
        sub: t('kp.s.rem.sub', { n: F.int(K.remnants_created), c: F.kg(K.remnant_kg_consumed), u: F.int(K.remnants_used) }) + (T.bars ? ' · ' + t('kp.s.rem.act', { a: F.kg(T.returned) }) : '') },
      { label: t('kp.s.over'), value: F.num(K.overproduction_kg), unit: 'kg', icon: 'boxes', tone: 'orange',
        sub: t('kp.s.over.sub', { p: F.int(K.overproduction_pcs) }), badge: UI.assumed(t('e.assumedNote')) },
      { label: t('kp.s.bars'), value: F.int(totalBars), unit: t('c.bars'), icon: 'package',
        sub: t('kp.s.bars.sub', { n: F.int(K.new_bars), r: F.int(K.remnants_used), l: F.num(K.linear_bars, 1) }), tip: t('rl.col.linear.tip') },
    ], 'mn-e-stats4'));

    // confirmations
    const conf = UI.card({ title: t('kp.conf'), icon: 'tablet', sub: t('kp.conf.sub'),
      actions: App.views.has('cut-plan') ? [UI.button(t('kp.openCut'), { small: true, icon: 'tablet', onClick: () => App.open('cut-plan') })] : null });
    conf.classList.add('mn-e-conf');
    conf.appendChild(E.progress(T.bars, totalBars, t('kp.conf.total', { a: F.int(T.bars), b: F.int(totalBars) }), { tone: 'green' }));
    conf.appendChild(h('div.mn-e-conf-m', App.MACHINE_IDS.filter((m) => A.byMachine[m]).map((m) => {
      const a = A.byMachine[m];
      return h('div.mn-e-conf-mi', h('span.mn-e-conf-chip', { html: UI.machineHtml(m) }), E.progress(a.bars, a.totalBars, t('kp.conf.m', { a: F.int(a.bars), b: F.int(a.totalBars) })));
    })));
    if (!T.bars) conf.appendChild(h('p.mn-muted.mn-small.mn-mt', t('kp.conf.none')));
    else {
      const probs = Object.keys(T.problems);
      if (probs.length) conf.appendChild(h('p.mn-small.mn-c-orange.mn-mt', t('kp.conf.problems', { n: sum(probs, (p) => T.problems[p]), list: probs.map((p) => t('kp.p.' + p) + ' ×' + T.problems[p]).join(', ') })));
    }
    if (A.unmatched.length) conf.appendChild(h('p.mn-small.mn-muted', t('kp.conf.unmatched', { n: A.unmatched.length, r: s.nest.runNo })));
    conf.appendChild(h('p.mn-smaller.mn-faint.mn-e-formula', t('kp.formula')));

    // where the steel goes (plan) + confirmed plan vs actual
    const labels = { pieces: t('kp.ser.pieces'), over: t('kp.ser.over'), rem: t('kp.ser.rem'), kerf: t('kp.ser.kerf'), trim: t('kp.ser.trim'), scrap: t('kp.ser.scrap'), mis: t('kp.ser.mis'), pcs: t('kp.ser.pcs') };
    const planSegs = (k) => [{ k: 'pieces', v: k.theoretical_kg }, { k: 'over', v: k.overproduction_kg }, { k: 'rem', v: k.remnant_kg_created }, { k: 'kerf', v: k.kerf_kg }, { k: 'trim', v: k.trim_kg }, { k: 'scrap', v: k.scrap_kg }];
    const where = UI.card({ title: t('kp.where'), icon: 'chart', sub: t('kp.where.sub') },
      stackedBars([{ label: t('kp.row.plan'), sub: t('kp.row.plan.sub'), segs: planSegs(K) }], labels, { aria: t('kp.where') }),
      legend(['pieces', 'over', 'rem', 'kerf', 'trim', 'scrap'], labels));
    const grid = h('div.mn-e-kgrid', conf, where);
    page.appendChild(grid);
    if (T.bars) {
      const cplan = [{ k: 'pcs', v: T.pieces }, { k: 'rem', v: T.plannedRem }, { k: 'scrap', v: T.plannedScrap }];
      const cact = [{ k: 'pcs', v: T.pieces }, { k: 'rem', v: T.returned }, { k: 'kerf', v: T.kerf }, { k: 'trim', v: T.trim }, { k: 'scrap', v: T.offcut }, { k: 'mis', v: Math.max(0, T.mis) }];
      const lab2 = Object.assign({}, labels, { scrap: t('kp.ser.scrap') });
      page.appendChild(UI.card({ title: t('kp.where.conf'), icon: 'check-circle', sub: t('kp.where.conf.sub') },
        stackedBars([{ label: t('kp.row.cplan'), sub: t('kp.row.cplan.sub'), segs: cplan }, { label: t('kp.row.cact'), sub: t('kp.row.cact.sub'), segs: cact }], lab2, { aria: t('kp.where.conf') }),
        legend(['pcs', 'rem', 'kerf', 'trim', 'scrap', 'mis'], lab2)));
    }

    // by machine
    page.appendChild(UI.section(t('kp.byMachine'), { icon: 'factory' }));
    const mrows = App.MACHINE_IDS.filter((m) => res.kpis.byMachine[m]).map((m) => ({ id: m }));
    page.appendChild(UI.table({ rows: mrows, search: false, rowKey: (r) => r.id, state: (loc.tm = loc.tm || {}),
      columns: kpiColumns((r) => res.kpis.byMachine[r.id], (r) => A.byMachine[r.id] || blank(),
        { key: 'id', label: t('c.machine'), html: (r) => UI.machineHtml(r.id) }),
      footer: () => h('span', null, h('strong', t('c.total') + ': '), [
        t('kp.col.theo') + ' ' + F.kg(K.theoretical_kg), t('kp.col.plan') + ' ' + F.kg(K.planned_kg), t('kp.col.net') + ' ' + F.kg(net),
        t('kp.col.yield') + ' ' + F.num(K.net_yield_pct, 1) + '%', t('kp.col.conf') + ' ' + F.int(T.bars) + ' / ' + F.int(totalBars),
        t('kp.col.act') + ' ' + (T.bars ? F.kg(T.actual, 1) : '—')].join(' · ')) }));

    // by bar product
    page.appendChild(UI.section(t('kp.byStock'), { icon: 'package', count: (res.groups || []).filter((g) => g.status === 'ok').length }));
    const grows = (res.groups || []).filter((g) => g.status === 'ok');
    page.appendChild(UI.table({ rows: grows, cls: 'mn-e-compact', rowKey: (g) => g.key, state: (loc.tg = loc.tg || { sortKey: 'plan', sortDir: -1 }), maxHeight: 520,
      filters: [{ key: 'm', label: t('c.machine'), options: App.MACHINE_IDS.map((x) => ({ value: x, label: x })), test: (g, v) => g.machine === v }],
      columns: kpiColumns((g) => g.kpi || res.kpis.byGroup[g.key], (g) => A.byGroup[g.key] || blank(),
        { key: 'name', label: t('c.barProduct'), value: (g) => g.stock_code + ' ' + g.stock_name + ' ' + g.machine,
          html: (g) => nameCell(g.stock_code, g.stock_name, g.machine) }) }));
  }

  // =================================================================== tab: acceptance
  function noBundle(ctx) {
    const s = App.state;
    const key = s.nest.runNo + '|' + s.nest.inputHash + '|' + (s.nest.stale ? 'stale' : '');
    const c = ctx.local.nb;
    if (c && c.key === key) return c;
    let res = null, err = null, ms = 0;
    try {
      const t0 = performance.now();
      res = window.NestEngine.run(window.NestEngine.withoutBundles(App.engineInput()));
      ms = Math.round(performance.now() - t0);
    } catch (e) { err = String(e && e.message || e); console.error('no-bundle scenario failed', e); }
    ctx.local.nb = { key, res, err, ms };
    return ctx.local.nb;
  }

  function acceptRows(res, nb) {
    const odoo = E.odooKgByGroup(res);
    const nbByKey = {};
    for (const g of (nb && nb.groups) || []) nbByKey[g.key] = g;
    return (res.groups || []).filter((g) => g.status === 'ok').map((g) => {
      const k = g.kpi || res.kpis.byGroup[g.key];
      const ng = nbByKey[g.key];
      const nk = ng ? ng.kpi || nb.kpis.byGroup[g.key] : null;
      const o = odoo[g.key] != null ? odoo[g.key] : k.odoo_component_kg;
      return { key: g.key, machine: g.machine, code: g.stock_code, name: g.stock_name, lin: k.linear_bars, odoo: o,
        pbars: k.new_bars, prem: k.remnants_used, pkg: k.planned_kg, ploss: k.scrap_kg + k.kerf_kg + k.trim_kg, pover: k.overproduction_kg,
        nbars: nk ? nk.new_bars : null, nrem: nk ? nk.remnants_used : 0, nkg: nk ? nk.planned_kg : null, nloss: nk ? nk.scrap_kg + nk.kerf_kg + nk.trim_kg : null,
        nremc: nk ? nk.remnant_kg_created : null, k, nk };
    });
  }

  function acceptTab(page, ctx, res) {
    const loc = ctx.local;
    const s = App.state;
    const nbc = noBundle(ctx);
    const nb = nbc.res;
    const K = res.kpis.total, NK = nb ? nb.kpis.total : null;
    const rows = acceptRows(res, nb);
    const odooAll = sum(rows, (r) => r.odoo);
    const nLines = (res.lines || []).filter((l) => l.status === 'ok').length;
    page.appendChild(UI.callout('info', t('kp.acc.what'), t('kp.acc.what.body')));
    if (s.nest.stale) page.appendChild(UI.callout('warning', t('e.stale', { n: s.nest.runNo }), t('kp.acc.stale')));
    if (nbc.err) page.appendChild(UI.callout('error', 'No-bundle scenario', nbc.err));
    const stats = [
      { label: t('kp.acc.linear'), value: F.num(K.linear_bars, 1), unit: t('c.bars'), sub: t('kp.acc.linear.sub', { k: F.kg(K.linear_kg) }), icon: 'file-text' },
      { label: t('kp.acc.odoo'), value: F.num(odooAll), unit: 'kg', sub: t('kp.acc.odoo.sub', { n: nLines }), icon: 'database', tone: 'accent', badge: UI.real('bom') },
    ];
    if (NK) {
      const d = NK.planned_kg - odooAll;
      stats.push({ label: t('kp.acc.nb'), value: F.num(NK.planned_kg), unit: 'kg', icon: 'layers', tone: 'blue',
        sub: t('kp.acc.nb.sub', { b: F.int(NK.new_bars), r: F.int(NK.remnants_used), s: F.kg(NK.scrap_kg + NK.kerf_kg + NK.trim_kg) }) });
      stats.push({ label: t('kp.acc.delta'), value: (d < 0 ? '−' : '+') + F.num(Math.abs(d)), unit: 'kg · ' + F.signedPct(d / odooAll), icon: 'gauge', tone: d < 0 ? 'green' : 'red',
        sub: t('kp.acc.delta.sub', { p: F.kg(NK.planned_kg), o: F.kg(odooAll), n: F.kg(NK.planned_kg - NK.remnant_kg_created) }), badge: UI.assumed(t('e.assumedNote')) });
    }
    stats.push({ label: t('kp.acc.plan'), value: F.num(K.planned_kg), unit: 'kg', icon: 'boxes', tone: 'orange',
      sub: t('kp.acc.plan.sub', { b: F.int(K.new_bars), o: F.kg(K.overproduction_kg) }) });
    page.appendChild(UI.stats(stats, 'mn-e-stats5'));

    // chart: plan vs no-bundle vs Odoo vs theoretical
    const labels = { pieces: t('kp.ser.pieces'), over: t('kp.ser.over'), rem: t('kp.ser.rem'), kerf: t('kp.ser.kerf'), trim: t('kp.ser.trim'), scrap: t('kp.ser.scrap'), odoo: t('kp.ser.odoo') };
    const segs = (k) => [{ k: 'pieces', v: k.theoretical_kg }, { k: 'over', v: k.overproduction_kg }, { k: 'rem', v: k.remnant_kg_created }, { k: 'kerf', v: k.kerf_kg }, { k: 'trim', v: k.trim_kg }, { k: 'scrap', v: k.scrap_kg }];
    const crow = [{ label: t('kp.row.theo'), sub: t('kp.row.theo.sub'), segs: [{ k: 'pieces', v: K.theoretical_kg }] },
      { label: t('kp.row.odoo'), sub: t('kp.row.odoo.sub'), segs: [{ k: 'odoo', v: odooAll }] }];
    if (NK) crow.push({ label: t('kp.row.nb'), sub: t('kp.row.nb.sub'), segs: segs(NK) });
    crow.push({ label: t('kp.row.plan'), sub: t('kp.row.plan.sub'), segs: segs(K) });
    page.appendChild(UI.card({ title: t('kp.where'), icon: 'chart', sub: t('kp.where.sub') },
      stackedBars(crow, labels, { aria: t('kp.where') }), legend(['pieces', 'odoo', 'over', 'rem', 'kerf', 'trim', 'scrap'], labels)));

    // table per bar product
    page.appendChild(UI.section(t('kp.acc.table'), { sub: t('kp.acc.table.sub'), icon: 'list-checks', count: rows.length,
      actions: [UI.button(t('c.export'), { icon: 'download', small: true, onClick: () => exportAccept(rows) })] }));
    const barsHtml = (b, r) => (b == null ? '<span class="mn-null">—</span>' : `<span class="mn-strong">${esc(F.int(b))}</span>` + (r ? ` <span class="mn-badge mod-green">${esc(t('kp.acc.remTip', { n: r }))}</span>` : ''));
    page.appendChild(UI.table({ rows, rowKey: (r) => r.key, state: (loc.ta = loc.ta || { sortKey: 'odoo', sortDir: -1 }), maxHeight: 560, cls: 'mn-e-compact',
      filters: [{ key: 'm', label: t('c.machine'), options: App.MACHINE_IDS.map((x) => ({ value: x, label: x })), test: (r, v) => r.machine === v }],
      columns: [
        { key: 'name', label: t('c.barProduct'), value: (r) => r.code + ' ' + r.name + ' ' + r.machine,
          html: (r) => nameCell(r.code, r.name, r.machine) },
        { key: 'lin', label: t('kp.acc.col.lin'), tip: t('rl.col.linear.tip'), align: 'right', cls: 'mn-e-today', html: (r) => esc(F.num(r.lin, 2)) },
        { key: 'odoo', label: t('kp.acc.col.odoo'), tip: t('rl.col.odoo.tip'), align: 'right', cls: 'mn-e-today', html: (r) => (r.odoo == null ? '<span class="mn-null">—</span>' : esc(F.num(r.odoo))) },
        { key: 'pbars', label: t('kp.acc.col.pbars'), align: 'right', html: (r) => barsHtml(r.pbars, r.prem) },
        { key: 'pkg', label: t('kp.acc.col.pkg'), align: 'right', html: (r) => esc(F.num(r.pkg)) + (r.pover > 0 ? ` <span class="mn-c-orange mn-smaller" data-tip="${esc(t('kp.ser.over') + ': ' + F.kg(r.pover))}">●</span>` : '') },
        { key: 'ploss', label: t('kp.acc.col.loss'), tip: t('kp.col.scrap.tip'), align: 'right', html: (r) => esc(F.num(r.ploss, 1)) },
        { key: 'nbars', label: t('kp.acc.col.nbars'), align: 'right', cls: 'mn-e-nb', html: (r) => barsHtml(r.nbars, r.nrem) },
        { key: 'nkg', label: t('kp.acc.col.nkg'), align: 'right', cls: 'mn-e-nb', html: (r) => esc(F.num(r.nkg)) },
        { key: 'nloss', label: t('kp.acc.col.nloss'), tip: t('kp.col.scrap.tip'), align: 'right', cls: 'mn-e-nb', html: (r) => esc(F.num(r.nloss, 1)) },
        { key: 'nremc', label: t('kp.acc.col.nrem'), tip: t('kp.col.rem.tip'), align: 'right', cls: 'mn-e-nb', html: (r) => esc(F.num(r.nremc)) },
        { key: 'dodoo', label: t('kp.acc.col.dodoo'), tip: t('kp.acc.col.dodoo.tip'), align: 'right', cls: 'mn-e-nb', value: (r) => (r.nkg != null && r.odoo != null ? r.nkg - r.odoo : null),
          html: (r) => { if (r.nkg == null || r.odoo == null) return '<span class="mn-null">—</span>'; const d = r.nkg - r.odoo; return `<span class="${d < 0 ? 'mn-c-green' : 'mn-c-red'}">${d < 0 ? '−' : '+'}${esc(F.num(Math.abs(d)))}</span>`; } },
      ],
      footer: (vis) => h('span', t('kp.acc.foot', { lb: F.num(sum(vis, (r) => r.lin), 1), o: F.kg(sum(vis, (r) => r.odoo)), pb: F.int(sum(vis, (r) => r.pbars)), pk: F.kg(sum(vis, (r) => r.pkg)),
        nb: F.int(sum(vis, (r) => r.nbars)), nk: F.kg(sum(vis, (r) => r.nkg)), d: F.signedPct(sum(vis, (r) => r.nkg) / sum(vis, (r) => r.odoo) - 1) })) }));
  }

  function exportAccept(rows) {
    UI.downloadCsv(t('kp.acc.csv') + '_WO' + App.state.batch.wo + '.csv', rows, [
      { label: 'machine', value: (r) => r.machine }, { label: 'stock_code', value: (r) => r.code }, { label: 'stock_name', value: (r) => r.name },
      { label: 'today_linear_bars', value: (r) => r.lin }, { label: 'today_odoo_component_kg', value: (r) => (r.odoo == null ? '' : r.odoo.toFixed(2)) },
      { label: 'plan_new_bars', value: (r) => r.pbars }, { label: 'plan_remnants_used', value: (r) => r.prem }, { label: 'plan_kg', value: (r) => r.pkg },
      { label: 'plan_loss_kg', value: (r) => r.ploss.toFixed(2) }, { label: 'plan_overproduction_kg', value: (r) => r.pover },
      { label: 'nobundle_new_bars', value: (r) => r.nbars }, { label: 'nobundle_remnants_used', value: (r) => r.nrem }, { label: 'nobundle_kg', value: (r) => r.nkg },
      { label: 'nobundle_loss_kg', value: (r) => (r.nloss == null ? '' : r.nloss.toFixed(2)) }, { label: 'nobundle_remnant_kg_created', value: (r) => r.nremc },
      { label: 'nobundle_minus_odoo_kg', value: (r) => (r.nkg == null || r.odoo == null ? '' : (r.nkg - r.odoo).toFixed(2)) },
    ]);
  }

  // =================================================================== tab: baseline
  function baseline() {
    const items = App.DATA.stock_items;
    const withH = items.filter((x) => x.monthly && x.monthly.length);
    const monthsKeys = (App.DATA.meta.history_months || (withH[0] ? withH[0].monthly.map((m) => m.month) : []));
    const months = monthsKeys.map((mk) => {
      const o = { month: mk, label: F.month(mk) + ' ' + mk.slice(2, 4), prod: 0, out: 0, inn: 0, other: 0 };
      for (const it of withH) {
        const m = it.monthly.find((x) => x.month === mk); if (!m) continue;
        o.prod += m.out_production_kg || 0; o.out += m.out_inventory_adj_kg || 0; o.inn += m.in_inventory_adj_kg || 0; o.other += m.out_other_kg || 0;
      }
      return o;
    });
    const inBatch = new Set(App.sel.lines().map((l) => l.stock_code));
    const rows = withH.map((it) => {
      const st = App.sel.stockItem(it.code) || it;
      const prod = sum(it.monthly, (m) => m.out_production_kg), out = sum(it.monthly, (m) => m.out_inventory_adj_kg), inn = sum(it.monthly, (m) => m.in_inventory_adj_kg);
      return { code: it.code, name: it.name, prod, out, inn, net: inn - out, rate: prod > 0 ? out / prod : null, monthly: it.monthly, inBatch: inBatch.has(it.code), ohKg: st.on_hand_kg };
    });
    return { items, withH, months, rows };
  }

  function baselineTab(page, ctx) {
    const loc = ctx.local;
    const B = baseline();
    const P = sum(B.months, (m) => m.prod), O = sum(B.months, (m) => m.out), I = sum(B.months, (m) => m.inn);
    const last = B.months[B.months.length - 1] || { prod: 0, out: 0, inn: 0, month: '' };
    const src = h('span.mn-badge.mod-real', { 'data-tip': App.SOURCES.stock.long() }, t('kp.b.src'));
    const cov = h('span.mn-badge.mod-gray', { 'data-tip': t('kp.b.cov.tip', { n: B.items.length - B.withH.length }) }, t('kp.b.cov', { a: B.withH.length, b: B.items.length }));
    page.appendChild(h('div.mn-e-basehead', null, src, cov, UI.notLoaded(t('kp.b.cov.tip', { n: B.items.length - B.withH.length })), h('span.mn-muted.mn-small', t('kp.b.sep'))));
    page.appendChild(UI.callout('warning', t('kp.b.frame'), t('kp.b.frame.body')));
    const first = B.months[0] || {};
    page.appendChild(UI.stats([
      { label: t('kp.b.prod'), value: F.num(P), unit: 'kg', sub: t('kp.b.prod.sub', { a: first.label || '', b: last.label || '', n: B.withH.length }), icon: 'factory', tone: 'blue' },
      { label: t('kp.b.adjOut'), value: F.num(O), unit: 'kg', sub: t('kp.b.adjOut.sub', { p: F.pct(O / P, 2) }), icon: 'alert-triangle', tone: 'orange' },
      { label: t('kp.b.adjIn'), value: F.num(I), unit: 'kg', sub: t('kp.b.adjIn.sub', { n: (I - O < 0 ? '−' : '+') + F.kg(Math.abs(I - O)) }), icon: 'refresh-cw' },
      { label: t('kp.b.nov', { m: last.label }), value: F.pct(last.out / last.prod, 1), sub: t('kp.b.nov.sub', { p: F.kg(last.prod), o: F.kg(last.out), r: F.pct(last.out / last.prod, 1), i: F.kg(last.inn) }), icon: 'calendar', tone: 'orange' },
    ], 'mn-e-stats4'));

    const labels = { prod: t('kp.b.ser.prod'), out: t('kp.b.ser.out'), in: t('kp.b.ser.in') };
    page.appendChild(h('div.mn-e-bgrid', null,
      UI.card({ title: t('kp.b.monthly'), icon: 'chart', sub: t('kp.b.monthly.sub', { n: B.withH.length }), }, monthlyChart(B.months), legend(['prod', 'out', 'in'], labels)),
      UI.card({ title: t('kp.b.rate'), icon: 'gauge', sub: t('kp.b.rate.sub') },
        lineChart(B.months.map((m) => ({ label: m.label, v: m.out / m.prod, tip: `${m.label}\n${t('kp.b.ser.out')}: ${F.kg(m.out)} ÷ ${F.kg(m.prod)} = ${F.pct(m.out / m.prod, 2)}` })),
          { fmt: (v, dp) => F.pct(v, dp != null ? dp : 0), ref: 0.039, refLabel: t('kp.b.ref') }))));

    page.appendChild(UI.section(t('kp.b.worst'), { sub: t('kp.b.worst.sub'), icon: 'list', count: B.rows.length,
      actions: [UI.button(t('c.export'), { icon: 'download', small: true, onClick: () => exportBase(B.rows) })] }));
    const maxOut = Math.max(...B.rows.map((r) => r.out), 1);
    page.appendChild(UI.table({ rows: B.rows, rowKey: (r) => r.code, state: (loc.tb = loc.tb || { sortKey: 'out', sortDir: -1 }), maxHeight: 480,
      onRowClick: (r) => App.open('material-master', { code: r.code }),
      columns: [
        { key: 'name', label: t('c.barProduct'), value: (r) => r.code + ' ' + r.name, html: (r) => `<span class="mn-code">${esc(r.code)}</span> <span class="mn-strong mn-trunc mn-e-name" data-tip="${esc(r.name)}">${esc(r.name)}</span>` },
        { key: 'inBatch', label: t('kp.b.col.batch'), align: 'center', value: (r) => (r.inBatch ? 1 : 0), html: (r) => (r.inBatch ? iconHtml('check', { cls: 'mn-c-green' }) : '') },
        { key: 'prod', label: t('kp.b.col.prod'), align: 'right', html: (r) => esc(F.num(r.prod)) },
        { key: 'out', label: t('kp.b.col.out'), align: 'right', html: (r) => (r.out > 0 ? `<span class="mn-c-orange mn-strong">${esc(F.num(r.out))}</span><span class="mn-cellbar mn-e-cellbar" style="width:${Math.round((r.out / maxOut) * 60)}px"></span>` : '<span class="mn-null">0</span>') },
        { key: 'rate', label: t('kp.b.col.rate'), align: 'right', html: (r) => (r.rate == null ? '<span class="mn-null">—</span>' : `<span class="${r.rate > 0.05 ? 'mn-c-orange' : ''}">${esc(F.pct(r.rate, 1))}</span>`) },
        { key: 'inn', label: t('kp.b.col.in'), align: 'right', html: (r) => (r.inn > 0 ? esc(F.num(r.inn)) : '<span class="mn-null">0</span>') },
        { key: 'net', label: t('kp.b.col.net'), align: 'right', html: (r) => `<span class="mn-muted">${r.net < 0 ? '−' : r.net > 0 ? '+' : ''}${esc(F.num(Math.abs(r.net)))}</span>` },
        { key: 'spark', label: t('kp.b.col.spark'), sort: false, html: (r) => UI.sparkline(r.monthly.map((m) => m.out_inventory_adj_kg), { labels: r.monthly.map((m) => m.month), unit: 'kg', width: 72, tone: 'orange' }).outerHTML },
      ] }));
    page.appendChild(UI.provenance(['stock'], t('kp.b.cov', { a: B.withH.length, b: B.items.length })));
  }

  function exportBase(rows) {
    UI.downloadCsv(t('kp.b.csv') + '.csv', rows, [
      { label: 'stock_code', value: (r) => r.code }, { label: 'stock_name', value: (r) => r.name }, { label: 'in_wo', value: (r) => (r.inBatch ? 1 : 0) },
      { label: 'production_kg_6mo', value: (r) => r.prod.toFixed(1) }, { label: 'adj_out_kg_6mo', value: (r) => r.out.toFixed(1) },
      { label: 'adj_in_kg_6mo', value: (r) => r.inn.toFixed(1) }, { label: 'adj_out_rate', value: (r) => (r.rate == null ? '' : r.rate.toFixed(4)) },
    ].concat((rows[0] ? rows[0].monthly : []).map((m, i) => ({ label: 'adj_out_' + m.month, value: (r) => (r.monthly[i] ? r.monthly[i].out_inventory_adj_kg : '') }))));
  }

  // =================================================================== render
  function render(el, ctx) {
    const s = App.state, res = s.nest.result, loc = ctx.local;
    const tab = loc.tab || (res ? 'batch' : 'baseline');
    const page = UI.page({ title: t('kp.title') + (s.batch ? ' — WO ' + s.batch.wo : ''), icon: 'chart', sub: t('kp.sub'), badges: s.imported ? [UI.statusBadge(s.status)] : null });
    el.appendChild(page);
    page.appendChild(UI.tabs({ active: tab, onChange: (id) => { loc.tab = id; ctx.rerender(); }, tabs: [
      { id: 'batch', label: t('kp.tab.batch'), icon: 'gauge' },
      { id: 'accept', label: t('kp.tab.accept'), icon: 'list-checks' },
      { id: 'baseline', label: t('kp.tab.base'), icon: 'history' },
    ] }));
    if (tab === 'baseline') { baselineTab(page, ctx); return; }
    if (!s.imported) {
      page.appendChild(UI.empty({ icon: 'file-up', title: t('kp.noBatch'), body: t('kp.noBatch.body'), actions: [
        UI.button(t('shell.importBatch'), { cta: true, icon: 'file-up', onClick: () => App.startImport && App.startImport() }),
        UI.button(t('kp.toBase'), { icon: 'history', onClick: () => { loc.tab = 'baseline'; ctx.rerender(); } })] }));
      return;
    }
    if (!res) {
      page.appendChild(E.noNest({ icon: 'chart' }));
      page.lastChild.querySelector('.mn-empty-actions') && page.lastChild.querySelector('.mn-empty-actions').appendChild(UI.button(t('kp.toBase'), { icon: 'history', onClick: () => { loc.tab = 'baseline'; ctx.rerender(); } }));
      return;
    }
    const nb = E.nestBanner(); if (nb) page.appendChild(nb);
    if (tab === 'accept') acceptTab(page, ctx, res); else batchTab(page, ctx, res);
    page.appendChild(UI.provenance(['excel', 'stock', 'bom', 'demand'], t('e.assumedNote')));
  }

  App.kpiActuals = actuals; // exposed for other views / tests: App.kpiActuals(App.state.nest.result)
  App.registerView({ id: 'kpis', title: 'ph.kpis', folder: 'reports', order: 10, icon: 'chart', roles: ['planning', 'admin'], render });
})();
