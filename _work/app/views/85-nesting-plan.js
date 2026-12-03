/* ==========================================================================
   views/85-nesting-plan.js — NESTING PLAN workspace (plan §6 bundle decision, §7 nesting,
   leftover fill and cut order, §9 manual adjustments, approval and audit).

   Layout: header (status, run #, runtime, input hash, Run / Approve / Reopen) → state banner
   (no nest / stale / approved) → headline KPIs + "where the kg go" + scenario comparison
   (this plan vs no bundles vs today) → tabs:
     Bars       machine → bar product navigator (50 groups) + the selected group's bar groups
                in cut order as to-scale drawings, and its lines table (planned qty, bundle
                decision with the §6 formula, override)
     Fills      every leftover-fill suggestion (§7.3) with accept / reject (all)
     Warnings   engine warnings, trim fix, excluded / blocked / held lines, dropped locks & fills
     Run log    runs, solver notes, locks
   Only the selected group's bars are drawn. UI-only state lives in ctx.local.

   REUSABLE (App.np):
     App.np.partTones(group)          -> { part_no: toneIndex }  shared colour rule: index of the
                                         part_no in the group's sorted distinct part list, mod 8
     App.np.toneName(i)               -> 'blue' | 'purple' | … (barSvg tone names)
     App.np.barSpec(group, barGroup, {ghost: Fill|null}) -> spec for UI.barSvg (pieces coloured
                                         by part, kerf, leftover remnant/scrap, trim; fill /
                                         bundle-fill / overproduction pieces get extra classes)
     App.np.odooKg(result)            -> { total, byGroup: {key: kg} } Odoo BOM component kg of
                                         the nested lines (the engine input carries none)
     App.np.noBundles(result)         -> kpis.total of the "no bundles" scenario (cached per run)
     App.np.open(groupKey, barKey?)   -> opens this page on a group (and highlights a bar group)
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;
  const TONE_NAMES = ['blue', 'purple', 'cyan', 'orange', 'pink', 'yellow', 'green', 'red'];
  const FROZEN = ['approved', 'released', 'cutting', 'closed'];

  I18N.add({
    en: {
      'np.title': 'Nesting plan',
      'np.sub': 'Bars per bar product in cut order (plan §7), bundle decision per Sierra Cinta part (§6), leftover fills (§7.3), locks and approval (§9). Every change is audited.',
      'np.run': 'Run nesting', 'np.rerun': 'Re-run nesting', 'np.approve': 'Approve plan', 'np.reopen': 'Reopen plan',
      'np.runChip': 'Run #{n} · {ms} ms · {hash}', 'np.runChip.tip': 'Run #{n} by {u} at {at}\nEngine {v} · {ms} ms · input hash {hash}\nSame inputs always give the same plan.',
      'np.running': 'Nesting {n} lines…', 'np.ran': 'Run #{n}: {bars} new bars, {kg} kg planned ({ms} ms).', 'np.ran.diff': 'Run #{n}: {bars} new bars ({d} vs run #{p}), {kg} kg planned.',
      'np.ran.locks': '{a} locked bar group(s) kept, {d} dropped.', 'np.ran.fills': '{a} fill(s) applied, {d} dropped.', 'np.failed': 'Nesting failed: {e}',
      'np.readonly': 'Read-only for this role — switch to Planning to edit.', 'np.frozenTip': 'The plan is approved and frozen — reopen it to change anything.',
      'np.staleTip': 'Inputs changed since the last run — re-run first.',
      // empty state
      'np.empty.title': 'No nest yet for WO {wo}', 'np.empty.body': '{n} lines on {g} bar products go into nesting. The engine places tracked remnants first, then new bars; Sierra Cinta parts get the bundle decision of plan §6. One run takes a few hundredths of a second.',
      'np.empty.held': '{n} lines are held out (no cutting machine) — assign them on Data quality.', 'np.empty.assumed': 'Runs with placeholder values for kerf, trim, minimum remnant, bundle size and MAX_WEEKS_COVER; cut-part on-hand stock is not loaded (cover is computed from 0).',
      // banners
      'np.stale.title': 'Plan out of date — inputs changed since run #{n}', 'np.stale.more': '+{n} more in the audit log', 'np.stale.sub': 'The drawings and numbers below are run #{n}. Re-run to apply the changes (locks and accepted fills are kept).',
      'np.fresh.title': 'Run #{n} is current', 'np.fresh.sub': '{w} warnings to review · {f} fill suggestions open · {l} locked bar groups. Approve when the plan is right.',
      'np.appr.title': 'Approved by {u} · {at}', 'np.appr.sub': 'The plan is frozen. The release list and the operator cut plan now use run #{n}. Edits require reopening the plan (audited).',
      'np.rel.title': 'Plan {s} — frozen', 'np.rel.sub': 'Run #{n} is the plan of record. It can no longer be reopened from here.',
      'np.goRelease': 'Release list', 'np.goCut': 'Cut plan', 'np.goDq': 'Data quality', 'np.goAudit': 'Audit log',
      'np.error': 'The last run failed',
      // headline
      'np.k.bars': 'New bars', 'np.k.bars.sub': 'SC {a} · PE {b} · ME {c}', 'np.k.bars.rem': '+ {n} remnants used',
      'np.k.planned': 'Planned kg', 'np.k.planned.sub': 'raw material released',
      'np.k.theo': 'Theoretical kg', 'np.k.theo.sub': 'batch pieces: length × qty × kg/m',
      'np.k.odoo': 'Odoo today', 'np.k.odoo.sub': 'BOM component kg of these lines',
      'np.k.loss': 'Cut loss', 'np.k.loss.sub': 'kerf {k} · trim {t} · scrap {s}',
      'np.k.rem': 'New remnants', 'np.k.rem.sub': '{kg} kg · tagged, reusable',
      'np.k.over': 'Overproduction', 'np.k.over.sub': '{kg} kg · cut ahead, not a saving',
      'np.k.yield': 'Yield', 'np.k.yield.sub': 'theoretical ÷ planned · {n} net of remnants',
      'np.k.pcs': 'pcs', 'np.k.wk': 'wk',
      'np.sc.title': 'Scenarios — where the raw material goes', 'np.sc.sub': 'Same batch, same engine. "No bundles" re-runs this plan with every Sierra Cinta line cut bar by bar. "Today" is Odoo’s BOM consumption and the MATERIAL page’s linear bar count.',
      'np.sc.with': 'With bundle rule (this plan)', 'np.sc.nob': 'No bundles', 'np.sc.today': 'Today (Odoo / MATERIAL page)',
      'np.sc.show': 'Show', 'np.sc.hide': 'Hide', 'np.sc.withShort': 'Bundle rule', 'np.sc.nobShort': 'No bundles', 'np.sc.todayShort': 'Today',
      'np.sc.r.bars': 'New bars', 'np.sc.r.kg': 'Raw material kg', 'np.sc.r.theo': 'Batch pieces (theoretical)', 'np.sc.r.over': 'Overproduction (cut ahead)',
      'np.sc.r.rem': 'Remnants created (tracked)', 'np.sc.r.loss': 'Kerf + trim + scrap', 'np.sc.r.yield': 'Yield (theoretical ÷ raw)',
      'np.sc.linear': 'fractional linear sum', 'np.sc.notTracked': 'not tracked', 'np.sc.notMeasured': 'not measured', 'np.sc.bom': 'BOM kg',
      'np.sc.seg.theo': 'Batch pieces', 'np.sc.seg.over': 'Overproduction', 'np.sc.seg.rem': 'Remnants (reusable)', 'np.sc.seg.loss': 'Kerf · trim · scrap', 'np.sc.seg.bom': 'BOM allowance above theoretical (not broken down)',
      'np.sc.note': 'The bundle rule releases {bars} more bars ({kg} kg) this week than cutting bar by bar. {over} kg of that are parts for future weeks (cover ≤ {max} wk, with cut-part on-hand not loaded, so counted from 0). That is stock bought earlier, not a saving — its benefit is fewer saw set-ups and never running out.',
      'np.sc.note2': 'Bar by bar this batch needs {kg} kg against {odoo} kg in Odoo’s BOM today, and returns {rem} kg as tagged remnants instead of untracked offcuts.',
      // tabs
      'np.tab.bars': 'Bars by bar product', 'np.tab.fills': 'Leftover fills', 'np.tab.warn': 'Warnings', 'np.tab.log': 'Run log & locks',
      // nav
      'np.nav.all': 'All', 'np.nav.bundle': 'Bundles', 'np.nav.fills': 'Fills', 'np.nav.warn': 'Warnings', 'np.nav.lock': 'Locked',
      'np.nav.groups': '{n} bar products · {b} bars', 'np.nav.empty': 'No bar product matches this filter.',
      'np.f.bundle': 'Bundle mode on this bar product', 'np.f.fills': '{n} leftover-fill suggestion(s) open', 'np.f.warn': '{n} warning(s)', 'np.f.lock': '{n} locked bar group(s)', 'np.f.blocked': 'Blocked: {r}',
      'np.yieldTip': 'Yield {y} = theoretical {t} kg ÷ planned {p} kg', 'np.barsN': '{n} bars', 'np.bar1': '1 bar',
      // group
      'np.g.bar': 'Bar {m} · {in}', 'np.g.kgbar': '{kg} kg/bar', 'np.g.kerf': 'kerf {v}', 'np.g.trim': 'trim {v}', 'np.g.minrem': 'min. remnant {v}', 'np.g.bpb': '{n} bars / bundle',
      'np.g.prev': 'Previous bar product', 'np.g.next': 'Next bar product',
      'np.g.s.bars': 'New bars', 'np.g.s.bars.sub': '{b} in bundles · {l} loose', 'np.g.s.lb': 'Lower bound', 'np.g.s.lb.ok': 'optimal', 'np.g.s.lb.gap': '+{n} above',
      'np.g.s.lb.tip': 'No plan can cut these pieces from fewer new bars (volume / Martello–Toth bound). Equal = proven minimum bar count.',
      'np.g.s.planned': 'Planned', 'np.g.s.theo': 'theo.', 'np.g.s.odoo': 'Today (Odoo)', 'np.g.s.linear.sub': '{n} bars linear', 'np.g.s.odoo.tip': 'Odoo BOM component kg for these lines, and the MATERIAL page bar count (fractional linear sum, no kerf, trim or leftovers).', 'np.g.s.yield.sub': '{n} net of remnants', 'np.g.s.kerf': 'kerf {k} kg',
      'np.g.s.yield': 'Yield', 'np.g.s.over': 'Overproduction', 'np.g.s.rem': 'Remnants', 'np.g.s.scrap': 'Scrap',
      'np.g.blocked': 'This bar product is blocked: {r}', 'np.g.cutOrder': 'Bars in cut order', 'np.g.cutOrder.sub': 'Remnants first, then bundles, then loose bars; longest pieces first, leftover and trim at the far end (plan §7.4). Hover a piece for part, ref, C.D.A. and op. 2.',
      'np.g.lines': 'Lines on this bar product', 'np.g.lines.sub': 'Planned quantity is editable: more becomes overproduction, less than the WO quantity needs a reason (plan §9). Click a line for the bundle decision.',
      'np.g.noBars': 'No bars on this bar product.',
      // bar group
      'np.bg.new': 'New bar', 'np.bg.remnant': 'Remnant {id}', 'np.bg.at': '@ {loc}', 'np.bg.bundle': '{b} bundle × {n} bars', 'np.bg.bundles': '{b} bundles × {n} bars', 'np.bg.loose': 'loose',
      'np.bg.bundle.tip': 'Bundle mode: the saw cuts the stack at once, so every bar in the bundle gets this pattern. Bars per bundle = {n} (placeholder).',
      'np.bg.ppb': '{n} pcs/bar', 'np.bg.leftRem': 'Remnant {len}', 'np.bg.leftScrap': 'Scrap {len}', 'np.bg.leftNone': 'No leftover', 'np.bg.leftExact': 'Exact fit (< 1/32")',
      'np.bg.leftRem.tip': 'Usable leftover {u} ≥ minimum remnant {m} → tagged remnant, physical length {p} with the mill end; stored and used first next time.',
      'np.bg.leftScrap.tip': 'Leftover {u} < minimum remnant {m} → scrap, logged in kg.',
      'np.bg.extra': '+{n} {p} · {c}', 'np.bg.lock': 'Lock this bar group', 'np.bg.unlock': 'Unlock', 'np.bg.locked': 'locked', 'np.bg.lockPending': 'lock — re-run',
      'np.bg.unlockPending': 'unlock — re-run', 'np.bg.lockTip': 'A locked bar group is kept exactly as it is when the nest is re-run (plan §9).',
      'np.bg.kg': '{kg} kg', 'np.bg.seg.rem': 'remnant → tag & store', 'np.bg.seg.after': 'after fill', 'np.bg.seg.scrap': 'scrap',
      'np.bg.tip.cut': '{p} · {ref}\n{len} · C.D.A. {cda}{op2}\n{kind}', 'np.bg.kind.batch': 'batch quantity', 'np.bg.kind.bundle_fill': 'bundle fill (same-product part added to the bundle pattern)', 'np.bg.kind.fill': 'leftover fill (accepted, overproduction)',
      'np.bg.kind.over': 'this bar group cuts extras of this part (overproduction)', 'np.bg.ghost.tip': 'Suggested fill: {p} {len}{nb}\nnot cut unless accepted', 'np.bg.nb': ' — part not in this batch',
      'np.legend.batch': 'batch piece', 'np.legend.over': 'cuts extras', 'np.legend.bfill': 'bundle fill', 'np.legend.fill': 'leftover fill', 'np.legend.sugg': 'suggested fill',
      // fills
      'np.fill.title': 'Leftover fill', 'np.fill.addq': 'add {q} ×', 'np.fill.perBar': 'per bar', 'np.fill.onBars': 'on {n} of {of} bars', 'np.fill.onAll': 'on {n} bar(s)',
      'np.fill.left': 'leftover {a} → {b}', 'np.fill.inBatch': 'in batch', 'np.fill.notInBatch': 'not in batch', 'np.fill.cover': 'cover {a} → {b}', 'np.fill.demand': '{d}/wk',
      'np.fill.accept': 'Accept', 'np.fill.reject': 'Reject', 'np.fill.acceptAll': 'Accept all open ({n})', 'np.fill.rejectAll': 'Reject all open ({n})',
      'np.fill.st.open': 'suggested', 'np.fill.st.pending': 'accepted — re-run', 'np.fill.st.applied': 'applied', 'np.fill.st.rejected': 'rejected',
      'np.fill.sub': 'Plan §7.3: for every bar whose leftover is at least the minimum remnant, the engine looks at all parts of the same bar product in the consumption list — also parts not in this batch — ranked by lowest weeks on hand, then highest weekly demand, never above MAX_WEEKS_COVER. Accepted extras are overproduction; rejected leftovers stay tracked remnants.',
      'np.fill.s.open': 'Open', 'np.fill.s.pending': 'Accepted, waiting for re-run', 'np.fill.s.applied': 'Applied in this run', 'np.fill.s.rejected': 'Rejected', 'np.fill.s.kg': 'kg if all open accepted',
      'np.fill.col.bar': 'Bar', 'np.fill.col.sugg': 'Suggestion (per bar)', 'np.fill.col.batch': 'Batch', 'np.fill.col.left': 'Leftover', 'np.fill.col.demand': 'Demand / wk',
      'np.fill.col.cover': 'Cover', 'np.fill.col.kg': 'Added kg', 'np.fill.col.st': 'Status', 'np.fill.col.act': '', 'np.fill.f.st': 'Status', 'np.fill.f.batch': 'Part',
      'np.fill.dropped': '{n} accepted fill(s) could not be applied in this run', 'np.fill.dropped.sub': 'The bar they belonged to changed (another edit re-nested it). They are reported here and not cut.',
      'np.fill.rejectedList': 'Rejected suggestions ({n})', 'np.fill.restore': 'Accept instead', 'np.fill.none': 'No leftover reaches the minimum remnant length, or no part fits within the cover limit.',
      'np.fill.reason.accept': 'Leftover fill accepted on bar #{seq}: {adds}', 'np.fill.reason.reject': 'Leftover fill rejected on bar #{seq}: {adds}',
      'np.fill.reason.acceptAll': 'Leftover fills: accept all open ({n})', 'np.fill.reason.rejectAll': 'Leftover fills: reject all open ({n})',
      'np.fill.accepted': 'Accepted — re-run to cut it.', 'np.fill.rejectedN': 'Rejected — the leftover stays a tracked remnant.',
      'np.fill.coverTip': 'Weeks of cover = (on hand + cut − batch qty) ÷ weekly demand; on hand is not loaded, so it counts as 0.',
      // lines
      'np.l.part': 'Part', 'np.l.trimFlag': 'trim', 'np.l.req': 'Req.', 'np.l.planned': 'Planned', 'np.l.cut': 'Cut', 'np.l.extra': 'Extra', 'np.l.demand': 'Dem./wk', 'np.l.cover': 'Cover after',
      'np.l.bundle': 'Bundle decision', 'np.l.override': 'Override', 'np.l.ov.auto': 'auto', 'np.l.ov.bundle': 'force bundle', 'np.l.ov.no_bundle': 'no bundle',
      'np.l.nb': 'not in batch', 'np.l.excluded': 'excluded', 'np.l.noHist': 'no history', 'np.l.edited': 'changed since the run — re-run',
      'np.l.cutTip': 'bundle {b} · bundle fill {bf} · loose {l} · leftover fill {f} · locked {k}',
      'np.l.coverTip': 'Weeks of cut-part stock after this batch = (on hand + cut − required) ÷ weekly demand. On hand is not loaded, so it counts as 0.',
      'np.cause.planner': 'planner', 'np.cause.bundle_rounding': 'bundle rounding', 'np.cause.bundle_fill': 'bundle fill', 'np.cause.fill': 'leftover fill', 'np.cause.locked': 'locked bar',
      'np.out.full_bundles': '{n} bundle(s) · {b} bars', 'np.out.partial_bundles': '{n} bundle(s) + {l} loose', 'np.out.loose': 'bar by bar',
      'np.l.reason.more': 'Planned quantity raised to {v} (+{d} overproduction)', 'np.l.reason.back': 'Planned quantity back to the WO quantity {v}',
      'np.l.less.title': 'Plan fewer than the WO quantity?', 'np.l.less.body': '{p} ({ref}): the work order asks for {q}; you are planning {v}. Plan §9 requires a reason for the audit log.',
      'np.l.ov.title': 'Bundle override for {p}', 'np.l.ov.body': '{from} → {to}. The override is logged in the audit log (plan §6).', 'np.l.ov.reasonDefault': 'Planner override',
      // why (formula)
      'np.why.title': 'Bundle decision — plan §6', 'np.why.wd': 'weekly_demand', 'np.why.ppb': 'pcs_per_bar', 'np.why.bpb': 'bars_per_bundle', 'np.why.ppbu': 'pcs_per_bundle',
      'np.why.qty': 'batch_qty', 'np.why.oh': 'on_hand', 'np.why.n': 'bundles_needed', 'np.why.w': 'weeks_if_bundle', 'np.why.max': 'MAX_WEEKS_COVER',
      'np.why.wd.f': 'avg per week, done MOs {a} – {b}', 'np.why.ppb.f': 'floor(({bar} − trim {trim}) ÷ ({len} + kerf {kerf}))', 'np.why.ppbu.f': '{a} × {b}',
      'np.why.qty.f': 'WO {q} · planned {t} · locked {l}', 'np.why.n.f': 'ceil({t} ÷ {p})', 'np.why.w.f': '({oh} + {n} × {p} − {q}) ÷ {wd}', 'np.why.oh.f': 'cut-part stock',
      'np.why.r.cover_ok': '{w} wk ≤ {max} wk → cut {n} full bundle(s): {bars} bars, {pcs} pcs, {extra} extra (bundle rounding).',
      'np.why.r.cover_exceeded_partial': '{w} wk > {max} wk → {n} full bundle(s) ({bars} bars) in bundle mode, the remaining {loose} pcs nested bar by bar.',
      'np.why.r.cover_exceeded_loose': '{w} wk > {max} wk and the quantity is less than one bundle → nest the exact {loose} pcs bar by bar with the other parts.',
      'np.why.r.no_demand': 'No demand history → never bundle; cut exactly {loose} pcs (plan §6 rule 1).',
      'np.why.r.override_bundle': 'Forced to bundle by the planner → {n} full bundle(s): {bars} bars, {pcs} pcs.',
      'np.why.r.override_no_bundle': 'Forced to no bundle by the planner → exact {loose} pcs bar by bar.',
      'np.why.r.zero_qty': 'Nothing to cut.', 'np.why.r.covered_by_locks': 'Locked bars already cover the planned quantity.',
      'np.why.noRule': 'No bundle rule on {m}: exact quantity, plus any leftover fills the planner accepts (plan §6).', 'np.why.cut': 'Cut breakdown',
      'np.why.honest': 'Cover is computed with on-hand = 0 (not loaded) and a placeholder bundle size — real values may change the decision.',
      // warnings
      'np.w.sub': 'From the engine result of run #{n}, plus lines held out before nesting.',
      'np.w.trim': 'Trim blocks a piece per bar', 'np.w.trim.sub': 'The assumed 1/4" mill-end trim is reserved on every bar. For these lengths it costs a piece per bar. If the bar end is square enough, set a smaller trim for that bar product.',
      'np.w.trim.row': '{p} ({len}) on {code}: {now} per bar now, {zero} per bar with trim ≤ {max}', 'np.w.trim.ex': '{p} ({len}) on {code}: does not fit at all with trim {trim}; fits with trim ≤ {max}',
      'np.w.trim.bars': '{a} → {b} bars', 'np.w.trim.bars.ex': '{a} → {b} bars (unblocks {n} pcs)', 'np.w.trim.fix': 'Set trim to {v} for this bar product', 'np.w.trim.reason': 'Trim fix from nesting warning: {len} pieces fit {zero}/bar with trim ≤ {v}',
      'np.w.trim.done': 'Trim for {code} set to {v}. Re-ran: {a} → {b} bars on this bar product.', 'np.w.trim.ok': 'trim already ≤ {v}',
      'np.w.excl': 'Excluded lines (piece longer than the usable bar)', 'np.w.excl.row': '{p} ({ref}) {len} + kerf {kerf} > usable {usable} on {code}',
      'np.w.blocked': 'Blocked bar products', 'np.w.held': 'Lines held out before nesting', 'np.w.held.sub': '{n} lines have no cutting machine (Nombre de Operaciones = SOLDADURA only). Assign a machine on Data quality to include them.',
      'np.w.qty': 'Quantity far above demand', 'np.w.qty.sub': 'Batch quantity ÷ weekly demand above MAX_WEEKS_COVER — check the Odoo reorder rule (plan §14.5).', 'np.w.qty.row': '{q} pcs = {w} of demand',
      'np.w.nodem': 'No demand history', 'np.w.nodem.sub': 'Exact quantity, never bundled (plan §6 rule 1). Probably new models.',
      'np.w.oh': 'Cut-part on-hand stock not loaded', 'np.w.oh.sub': '{n} lines: on hand is unknown and counted as 0 in every cover calculation (bundle rule, fill ranking, cover after). Real stock could change bundle decisions and fills.',
      'np.w.locks': 'Locks dropped in this run', 'np.w.fills': 'Accepted fills dropped', 'np.w.other': 'Other', 'np.w.none': 'No warnings of this kind.',
      'np.w.lockReason.invalid_snapshot': 'invalid lock', 'np.w.lockReason.duplicate_key': 'duplicate lock', 'np.w.lockReason.group_not_found': 'bar product no longer in the nest',
      'np.w.lockReason.group_blocked': 'bar product blocked', 'np.w.lockReason.invalid_repeat': 'invalid bar count', 'np.w.lockReason.remnant_not_available': 'remnant no longer available',
      'np.w.lockReason.stock_length_changed': 'bar length changed', 'np.w.lockReason.bundle_not_allowed': 'bundle mode not allowed', 'np.w.lockReason.no_cuts': 'no pieces',
      'np.w.lockReason.line_missing': 'a line was removed or moved', 'np.w.lockReason.length_changed': 'a part length changed', 'np.w.lockReason.part_missing': 'fill part missing',
      'np.w.lockReason.does_not_fit': 'pieces no longer fit (kerf / trim changed)', 'np.w.removeLock': 'Remove lock',
      // log
      'np.log.runs': 'Runs', 'np.log.col.run': 'Run', 'np.log.col.at': 'Time', 'np.log.col.user': 'User', 'np.log.col.ms': 'Runtime', 'np.log.col.lines': 'Lines', 'np.log.col.rem': 'Remnants offered',
      'np.log.meta': 'This run', 'np.log.engine': 'Engine', 'np.log.hash': 'Input hash', 'np.log.counts': 'Counts', 'np.log.notes': 'Solver notes', 'np.log.time': 'Within time limit',
      'np.log.counts.v': '{l} lines nested · {x} excluded · {g} groups · {bg} bar groups · {b} new bars · {r} remnants offered',
      'np.log.locks': 'Locked bar groups', 'np.log.locks.sub': 'Kept exactly as they are on every re-run until unlocked.', 'np.log.locks.none': 'No bar group is locked. Use the lock button on a bar group.',
      'np.log.lock.state.applied': 'kept in this run', 'np.log.lock.state.pending': 'waiting for re-run', 'np.log.lock.state.dropped': 'dropped: {r}',
      // approve
      'np.ap.title': 'Approve nesting plan — WO {wo}', 'np.ap.body': 'Planning signs off run #{n}. The release list and the operator cut plans become final; further changes need the plan to be reopened, and every step is in the audit log.',
      'np.ap.bars': 'New bars', 'np.ap.kg': 'Raw material', 'np.ap.theo': 'Theoretical', 'np.ap.over': 'Overproduction', 'np.ap.rem': 'Remnants created', 'np.ap.rem.used': 'Remnants used',
      'np.ap.warn': 'Open warnings', 'np.ap.warn.v': '{e} errors · {w} warnings · {i} info', 'np.ap.fills': 'Leftover fills', 'np.ap.fills.v': '{a} applied · {o} open (not cut)',
      'np.ap.locks': 'Locked bar groups', 'np.ap.held': 'Held lines (not in this plan)', 'np.ap.assumed': 'Placeholder values in use', 'np.ap.assumed.v': 'kerf, trim, minimum remnant, bars per bundle, MAX_WEEKS_COVER',
      'np.ap.note': 'Note for the audit log (optional)', 'np.ap.ok': 'Approve plan', 'np.ap.reason': 'Nesting plan run #{n} approved', 'np.ap.done': 'Plan approved — release list and cut plan are final.',
      'np.ro.title': 'Reopen the approved plan?', 'np.ro.body': 'The status goes back to Nested. The warehouse and operators must not use the release list until it is approved again.', 'np.ro.done': 'Plan reopened — edits are possible again.',
      'np.lockReason': 'Locked bar group #{seq} ({code}, ×{n})', 'np.unlockReason': 'Unlocked bar group {key}',
      'np.locked.notice': 'Bar group locked — re-run to keep it while the rest re-nests.',
    },
    es: {
      'np.title': 'Plan de nesting',
      'np.sub': 'Barras por producto barra en orden de corte (plan §7), decisión de paquete por pieza de Sierra Cinta (§6), llenado de sobrantes (§7.3), barras fijadas y aprobación (§9). Todo cambio queda en bitácora.',
      'np.run': 'Correr nesting', 'np.rerun': 'Recalcular nesting', 'np.approve': 'Aprobar plan', 'np.reopen': 'Reabrir plan',
      'np.runChip': 'Corrida #{n} · {ms} ms · {hash}', 'np.runChip.tip': 'Corrida #{n} por {u} a las {at}\nMotor {v} · {ms} ms · hash de entrada {hash}\nLos mismos datos siempre dan el mismo plan.',
      'np.running': 'Nesting de {n} líneas…', 'np.ran': 'Corrida #{n}: {bars} barras nuevas, {kg} kg planeados ({ms} ms).', 'np.ran.diff': 'Corrida #{n}: {bars} barras nuevas ({d} vs corrida #{p}), {kg} kg planeados.',
      'np.ran.locks': '{a} grupo(s) fijado(s) se conservaron, {d} descartado(s).', 'np.ran.fills': '{a} llenado(s) aplicados, {d} descartado(s).', 'np.failed': 'Falló el nesting: {e}',
      'np.readonly': 'Solo lectura para este rol — cambia a Planeación para editar.', 'np.frozenTip': 'El plan está aprobado y congelado — reábrelo para cambiar algo.',
      'np.staleTip': 'Cambiaron datos desde la última corrida — recalcula primero.',
      'np.empty.title': 'Aún no hay nesting para la OT {wo}', 'np.empty.body': '{n} líneas en {g} productos barra entran al nesting. El motor usa primero los remanentes registrados y después barras nuevas; las piezas de Sierra Cinta reciben la decisión de paquete del plan §6. Una corrida tarda centésimas de segundo.',
      'np.empty.held': '{n} líneas quedan fuera (sin máquina de corte) — asígnalas en Calidad de datos.', 'np.empty.assumed': 'Corre con valores provisionales de kerf, despunte, remanente mínimo, barras por paquete y MAX_WEEKS_COVER; la existencia de piezas cortadas no está cargada (la cobertura se calcula desde 0).',
      'np.stale.title': 'Plan desactualizado — cambiaron datos desde la corrida #{n}', 'np.stale.more': '+{n} más en la bitácora', 'np.stale.sub': 'Los dibujos y números de abajo son de la corrida #{n}. Recalcula para aplicar los cambios (se conservan barras fijadas y llenados aceptados).',
      'np.fresh.title': 'La corrida #{n} está vigente', 'np.fresh.sub': '{w} advertencias por revisar · {f} sugerencias de llenado abiertas · {l} grupos fijados. Aprueba cuando el plan esté bien.',
      'np.appr.title': 'Aprobado por {u} · {at}', 'np.appr.sub': 'El plan está congelado. La lista de surtido y el plan de corte del operador usan la corrida #{n}. Para editar hay que reabrir el plan (queda en bitácora).',
      'np.rel.title': 'Plan {s} — congelado', 'np.rel.sub': 'La corrida #{n} es el plan oficial. Ya no se puede reabrir desde aquí.',
      'np.goRelease': 'Lista de surtido', 'np.goCut': 'Plan de corte', 'np.goDq': 'Calidad de datos', 'np.goAudit': 'Bitácora',
      'np.error': 'La última corrida falló',
      'np.k.bars': 'Barras nuevas', 'np.k.bars.sub': 'SC {a} · PE {b} · ME {c}', 'np.k.bars.rem': '+ {n} remanentes usados',
      'np.k.planned': 'kg planeado', 'np.k.planned.sub': 'materia prima a surtir',
      'np.k.theo': 'kg teórico', 'np.k.theo.sub': 'piezas del lote: largo × cant. × kg/m',
      'np.k.odoo': 'Odoo hoy', 'np.k.odoo.sub': 'kg componente LdM de estas líneas',
      'np.k.loss': 'Pérdida de corte', 'np.k.loss.sub': 'kerf {k} · despunte {t} · desp. {s}',
      'np.k.rem': 'Remanentes nuevos', 'np.k.rem.sub': '{kg} kg · etiquetados, reutilizables',
      'np.k.over': 'Sobreproducción', 'np.k.over.sub': '{kg} kg · cortado por adelantado, no es ahorro',
      'np.k.yield': 'Rendimiento', 'np.k.yield.sub': 'teórico ÷ planeado · {n} neto de remanentes',
      'np.k.pcs': 'pzas', 'np.k.wk': 'sem',
      'np.sc.title': 'Escenarios — a dónde va la materia prima', 'np.sc.sub': 'Mismo lote, mismo motor. "Sin paquetes" recalcula este plan con toda línea de Sierra Cinta barra por barra. "Hoy" es el consumo de la LdM en Odoo y el conteo lineal de la hoja MATERIAL.',
      'np.sc.with': 'Con regla de paquete (este plan)', 'np.sc.nob': 'Sin paquetes', 'np.sc.today': 'Hoy (Odoo / hoja MATERIAL)',
      'np.sc.show': 'Mostrar', 'np.sc.hide': 'Ocultar', 'np.sc.withShort': 'Regla de paquete', 'np.sc.nobShort': 'Sin paquetes', 'np.sc.todayShort': 'Hoy',
      'np.sc.r.bars': 'Barras nuevas', 'np.sc.r.kg': 'kg de materia prima', 'np.sc.r.theo': 'Piezas del lote (teórico)', 'np.sc.r.over': 'Sobreproducción (adelantada)',
      'np.sc.r.rem': 'Remanentes creados (registrados)', 'np.sc.r.loss': 'Kerf + despunte + desperdicio', 'np.sc.r.yield': 'Rendimiento (teórico ÷ materia prima)',
      'np.sc.linear': 'suma lineal fraccionaria', 'np.sc.notTracked': 'no se registra', 'np.sc.notMeasured': 'no se mide', 'np.sc.bom': 'kg LdM',
      'np.sc.seg.theo': 'Piezas del lote', 'np.sc.seg.over': 'Sobreproducción', 'np.sc.seg.rem': 'Remanentes (reutilizables)', 'np.sc.seg.loss': 'Kerf · despunte · desperdicio', 'np.sc.seg.bom': 'Margen de la LdM sobre el teórico (sin desglose)',
      'np.sc.note': 'La regla de paquete surte {bars} barras más ({kg} kg) esta semana que cortar barra por barra. {over} kg de eso son piezas para semanas futuras (cobertura ≤ {max} sem, con existencia de piezas no cargada, contada desde 0). Es inventario comprado antes, no un ahorro — su beneficio es menos ajustes de sierra y no quedarse sin piezas.',
      'np.sc.note2': 'Barra por barra este lote necesita {kg} kg contra {odoo} kg de la LdM de Odoo hoy, y devuelve {rem} kg como remanentes etiquetados en lugar de sobrantes sin registro.',
      'np.tab.bars': 'Barras por producto', 'np.tab.fills': 'Llenado de sobrantes', 'np.tab.warn': 'Advertencias', 'np.tab.log': 'Corridas y fijados',
      'np.nav.all': 'Todos', 'np.nav.bundle': 'Paquetes', 'np.nav.fills': 'Llenados', 'np.nav.warn': 'Advert.', 'np.nav.lock': 'Fijados',
      'np.nav.groups': '{n} productos barra · {b} barras', 'np.nav.empty': 'Ningún producto barra coincide con el filtro.',
      'np.f.bundle': 'Modo paquete en este producto barra', 'np.f.fills': '{n} sugerencia(s) de llenado abiertas', 'np.f.warn': '{n} advertencia(s)', 'np.f.lock': '{n} grupo(s) fijado(s)', 'np.f.blocked': 'Bloqueado: {r}',
      'np.yieldTip': 'Rendimiento {y} = teórico {t} kg ÷ planeado {p} kg', 'np.barsN': '{n} barras', 'np.bar1': '1 barra',
      'np.g.bar': 'Barra {m} · {in}', 'np.g.kgbar': '{kg} kg/barra', 'np.g.kerf': 'kerf {v}', 'np.g.trim': 'despunte {v}', 'np.g.minrem': 'remanente mín. {v}', 'np.g.bpb': '{n} barras / paquete',
      'np.g.prev': 'Producto barra anterior', 'np.g.next': 'Producto barra siguiente',
      'np.g.s.bars': 'Barras nuevas', 'np.g.s.bars.sub': '{b} en paquetes · {l} sueltas', 'np.g.s.lb': 'Cota inferior', 'np.g.s.lb.ok': 'óptimo', 'np.g.s.lb.gap': '+{n} arriba',
      'np.g.s.lb.tip': 'Ningún plan puede cortar estas piezas con menos barras nuevas (cota de volumen / Martello–Toth). Igual = mínimo demostrado.',
      'np.g.s.planned': 'Planeado', 'np.g.s.theo': 'teór.', 'np.g.s.odoo': 'Hoy (Odoo)', 'np.g.s.linear.sub': '{n} barras lineal', 'np.g.s.odoo.tip': 'kg componente de la LdM de Odoo para estas líneas, y el conteo de barras de la hoja MATERIAL (suma lineal fraccionaria, sin kerf, despunte ni sobrantes).', 'np.g.s.yield.sub': '{n} neto de remanentes', 'np.g.s.kerf': 'kerf {k} kg',
      'np.g.s.yield': 'Rendimiento', 'np.g.s.over': 'Sobreproducción', 'np.g.s.rem': 'Remanentes', 'np.g.s.scrap': 'Desperdicio',
      'np.g.blocked': 'Este producto barra está bloqueado: {r}', 'np.g.cutOrder': 'Barras en orden de corte', 'np.g.cutOrder.sub': 'Primero remanentes, luego paquetes, luego barras sueltas; piezas más largas primero, sobrante y despunte al final (plan §7.4). Pasa el cursor por una pieza para ver parte, ref, C.D.A. y op. 2.',
      'np.g.lines': 'Líneas de este producto barra', 'np.g.lines.sub': 'La cantidad planeada se puede editar: más es sobreproducción, menos que la cantidad de la orden requiere motivo (plan §9). Clic en una línea para ver la decisión de paquete.',
      'np.g.noBars': 'Sin barras en este producto.',
      'np.bg.new': 'Barra nueva', 'np.bg.remnant': 'Remanente {id}', 'np.bg.at': '@ {loc}', 'np.bg.bundle': '{b} paquete × {n} barras', 'np.bg.bundles': '{b} paquetes × {n} barras', 'np.bg.loose': 'suelta',
      'np.bg.bundle.tip': 'Modo paquete: la sierra corta el paquete completo, así que cada barra lleva este patrón. Barras por paquete = {n} (provisional).',
      'np.bg.ppb': '{n} pzas/barra', 'np.bg.leftRem': 'Remanente {len}', 'np.bg.leftScrap': 'Desperdicio {len}', 'np.bg.leftNone': 'Sin sobrante', 'np.bg.leftExact': 'Ajuste exacto (< 1/32")',
      'np.bg.leftRem.tip': 'Sobrante útil {u} ≥ remanente mínimo {m} → remanente etiquetado, largo físico {p} con el despunte; se guarda y se usa primero la próxima vez.',
      'np.bg.leftScrap.tip': 'Sobrante {u} < remanente mínimo {m} → desperdicio, registrado en kg.',
      'np.bg.extra': '+{n} {p} · {c}', 'np.bg.lock': 'Fijar este grupo de barras', 'np.bg.unlock': 'Liberar', 'np.bg.locked': 'fijado', 'np.bg.lockPending': 'fijar — recalcular',
      'np.bg.unlockPending': 'liberar — recalcular', 'np.bg.lockTip': 'Un grupo fijado se conserva tal cual al recalcular el nesting (plan §9).',
      'np.bg.kg': '{kg} kg', 'np.bg.seg.rem': 'remanente → etiquetar y guardar', 'np.bg.seg.after': 'tras llenado', 'np.bg.seg.scrap': 'desperdicio',
      'np.bg.tip.cut': '{p} · {ref}\n{len} · C.D.A. {cda}{op2}\n{kind}', 'np.bg.kind.batch': 'cantidad del lote', 'np.bg.kind.bundle_fill': 'llenado de paquete (pieza del mismo producto agregada al patrón)', 'np.bg.kind.fill': 'llenado de sobrante (aceptado, sobreproducción)',
      'np.bg.kind.over': 'este grupo corta piezas extra de esta parte (sobreproducción)', 'np.bg.ghost.tip': 'Llenado sugerido: {p} {len}{nb}\nno se corta si no se acepta', 'np.bg.nb': ' — pieza fuera de este lote',
      'np.legend.batch': 'pieza del lote', 'np.legend.over': 'corta extras', 'np.legend.bfill': 'llenado de paquete', 'np.legend.fill': 'llenado de sobrante', 'np.legend.sugg': 'llenado sugerido',
      'np.fill.title': 'Llenado de sobrante', 'np.fill.addq': 'agregar {q} ×', 'np.fill.perBar': 'por barra', 'np.fill.onBars': 'en {n} de {of} barras', 'np.fill.onAll': 'en {n} barra(s)',
      'np.fill.left': 'sobrante {a} → {b}', 'np.fill.inBatch': 'en el lote', 'np.fill.notInBatch': 'fuera del lote', 'np.fill.cover': 'cobertura {a} → {b}', 'np.fill.demand': '{d}/sem',
      'np.fill.accept': 'Aceptar', 'np.fill.reject': 'Rechazar', 'np.fill.acceptAll': 'Aceptar abiertas ({n})', 'np.fill.rejectAll': 'Rechazar abiertas ({n})',
      'np.fill.st.open': 'sugerida', 'np.fill.st.pending': 'aceptada — recalcular', 'np.fill.st.applied': 'aplicada', 'np.fill.st.rejected': 'rechazada',
      'np.fill.sub': 'Plan §7.3: para cada barra cuyo sobrante alcanza el remanente mínimo, el motor revisa todas las piezas del mismo producto barra en la lista de consumo — también las que no están en este lote — ordenadas por menos semanas en existencia y luego mayor demanda semanal, nunca arriba de MAX_WEEKS_COVER. Los extras aceptados son sobreproducción; los rechazados quedan como remanente registrado.',
      'np.fill.s.open': 'Abiertas', 'np.fill.s.pending': 'Aceptadas, falta recalcular', 'np.fill.s.applied': 'Aplicadas en esta corrida', 'np.fill.s.rejected': 'Rechazadas', 'np.fill.s.kg': 'kg si se aceptan todas',
      'np.fill.col.bar': 'Barra', 'np.fill.col.sugg': 'Sugerencia (por barra)', 'np.fill.col.batch': 'Lote', 'np.fill.col.left': 'Sobrante', 'np.fill.col.demand': 'Demanda / sem',
      'np.fill.col.cover': 'Cobertura', 'np.fill.col.kg': 'kg agregados', 'np.fill.col.st': 'Estado', 'np.fill.col.act': '', 'np.fill.f.st': 'Estado', 'np.fill.f.batch': 'Pieza',
      'np.fill.dropped': '{n} llenado(s) aceptado(s) no se pudieron aplicar en esta corrida', 'np.fill.dropped.sub': 'La barra a la que pertenecían cambió (otra edición la re-anidó). Se reportan aquí y no se cortan.',
      'np.fill.rejectedList': 'Sugerencias rechazadas ({n})', 'np.fill.restore': 'Aceptar', 'np.fill.none': 'Ningún sobrante alcanza el largo mínimo de remanente, o ninguna pieza cabe dentro del límite de cobertura.',
      'np.fill.reason.accept': 'Llenado de sobrante aceptado en barra #{seq}: {adds}', 'np.fill.reason.reject': 'Llenado de sobrante rechazado en barra #{seq}: {adds}',
      'np.fill.reason.acceptAll': 'Llenados: aceptar todas las abiertas ({n})', 'np.fill.reason.rejectAll': 'Llenados: rechazar todas las abiertas ({n})',
      'np.fill.accepted': 'Aceptada — recalcula para cortarla.', 'np.fill.rejectedN': 'Rechazada — el sobrante queda como remanente registrado.',
      'np.fill.coverTip': 'Semanas de cobertura = (existencia + corte − cant. del lote) ÷ demanda semanal; la existencia no está cargada y cuenta como 0.',
      'np.l.part': 'Pieza', 'np.l.trimFlag': 'despunte', 'np.l.req': 'Req.', 'np.l.planned': 'Planeado', 'np.l.cut': 'Corte', 'np.l.extra': 'Extra', 'np.l.demand': 'Dem./sem', 'np.l.cover': 'Cobertura',
      'np.l.bundle': 'Decisión de paquete', 'np.l.override': 'Ajuste', 'np.l.ov.auto': 'auto', 'np.l.ov.bundle': 'forzar paquete', 'np.l.ov.no_bundle': 'sin paquete',
      'np.l.nb': 'fuera del lote', 'np.l.excluded': 'excluida', 'np.l.noHist': 'sin historial', 'np.l.edited': 'cambió desde la corrida — recalcular',
      'np.l.cutTip': 'paquete {b} · llenado de paquete {bf} · suelta {l} · llenado de sobrante {f} · fijada {k}',
      'np.l.coverTip': 'Semanas de existencia de pieza tras este lote = (existencia + corte − requerido) ÷ demanda semanal. La existencia no está cargada y cuenta como 0.',
      'np.cause.planner': 'planeación', 'np.cause.bundle_rounding': 'redondeo a paquete', 'np.cause.bundle_fill': 'llenado de paquete', 'np.cause.fill': 'llenado de sobrante', 'np.cause.locked': 'barra fijada',
      'np.out.full_bundles': '{n} paquete(s) · {b} barras', 'np.out.partial_bundles': '{n} paquete(s) + {l} sueltas', 'np.out.loose': 'barra por barra',
      'np.l.reason.more': 'Cantidad planeada subida a {v} (+{d} sobreproducción)', 'np.l.reason.back': 'Cantidad planeada regresa a la cantidad de la orden {v}',
      'np.l.less.title': '¿Planear menos que la cantidad de la orden?', 'np.l.less.body': '{p} ({ref}): la orden pide {q}; estás planeando {v}. El plan §9 pide un motivo para la bitácora.',
      'np.l.ov.title': 'Ajuste de paquete para {p}', 'np.l.ov.body': '{from} → {to}. El ajuste queda en la bitácora (plan §6).', 'np.l.ov.reasonDefault': 'Ajuste de planeación',
      'np.why.title': 'Decisión de paquete — plan §6', 'np.why.wd.f': 'promedio semanal, OF terminadas {a} – {b}', 'np.why.ppb.f': 'piso(({bar} − despunte {trim}) ÷ ({len} + kerf {kerf}))', 'np.why.ppbu.f': '{a} × {b}',
      'np.why.qty.f': 'orden {q} · planeado {t} · fijado {l}', 'np.why.n.f': 'techo({t} ÷ {p})', 'np.why.w.f': '({oh} + {n} × {p} − {q}) ÷ {wd}', 'np.why.oh.f': 'existencia de pieza cortada',
      'np.why.r.cover_ok': '{w} sem ≤ {max} sem → cortar {n} paquete(s) completo(s): {bars} barras, {pcs} pzas, {extra} extra (redondeo a paquete).',
      'np.why.r.cover_exceeded_partial': '{w} sem > {max} sem → {n} paquete(s) completo(s) ({bars} barras) en modo paquete; las {loose} pzas restantes barra por barra.',
      'np.why.r.cover_exceeded_loose': '{w} sem > {max} sem y la cantidad es menor a un paquete → anidar exactamente {loose} pzas barra por barra con las demás piezas.',
      'np.why.r.no_demand': 'Sin historial de demanda → nunca paquete; cortar exactamente {loose} pzas (plan §6 regla 1).',
      'np.why.r.override_bundle': 'Paquete forzado por planeación → {n} paquete(s) completo(s): {bars} barras, {pcs} pzas.',
      'np.why.r.override_no_bundle': 'Sin paquete por decisión de planeación → exactamente {loose} pzas barra por barra.',
      'np.why.r.zero_qty': 'Nada que cortar.', 'np.why.r.covered_by_locks': 'Las barras fijadas ya cubren la cantidad planeada.',
      'np.why.noRule': 'Sin regla de paquete en {m}: cantidad exacta, más los llenados que acepte planeación (plan §6).', 'np.why.cut': 'Desglose del corte',
      'np.why.honest': 'La cobertura se calcula con existencia = 0 (no cargada) y un tamaño de paquete provisional — los valores reales pueden cambiar la decisión.',
      'np.w.sub': 'Del resultado del motor de la corrida #{n}, más las líneas retenidas antes del nesting.',
      'np.w.trim': 'El despunte quita una pieza por barra', 'np.w.trim.sub': 'El despunte supuesto de 1/4" se reserva en cada barra. Para estos largos cuesta una pieza por barra. Si la punta de la barra viene a escuadra, usa un despunte menor para ese producto.',
      'np.w.trim.row': '{p} ({len}) en {code}: {now} por barra hoy, {zero} por barra con despunte ≤ {max}', 'np.w.trim.ex': '{p} ({len}) en {code}: no cabe con despunte {trim}; cabe con despunte ≤ {max}',
      'np.w.trim.bars': '{a} → {b} barras', 'np.w.trim.bars.ex': '{a} → {b} barras (libera {n} pzas)', 'np.w.trim.fix': 'Usar despunte {v} en este producto', 'np.w.trim.reason': 'Ajuste de despunte por advertencia de nesting: piezas de {len} caben {zero}/barra con despunte ≤ {v}',
      'np.w.trim.done': 'Despunte de {code} = {v}. Recalculado: {a} → {b} barras en este producto.', 'np.w.trim.ok': 'despunte ya ≤ {v}',
      'np.w.excl': 'Líneas excluidas (pieza más larga que la barra útil)', 'np.w.excl.row': '{p} ({ref}) {len} + kerf {kerf} > útil {usable} en {code}',
      'np.w.blocked': 'Productos barra bloqueados', 'np.w.held': 'Líneas retenidas antes del nesting', 'np.w.held.sub': '{n} líneas no tienen máquina de corte (Nombre de Operaciones = solo SOLDADURA). Asigna máquina en Calidad de datos para incluirlas.',
      'np.w.qty': 'Cantidad muy arriba de la demanda', 'np.w.qty.sub': 'Cantidad del lote ÷ demanda semanal arriba de MAX_WEEKS_COVER — revisar la regla de reorden en Odoo (plan §14.5).', 'np.w.qty.row': '{q} pzas = {w} de demanda',
      'np.w.nodem': 'Sin historial de demanda', 'np.w.nodem.sub': 'Cantidad exacta, nunca paquete (plan §6 regla 1). Probablemente modelos nuevos.',
      'np.w.oh': 'Existencia de piezas cortadas no cargada', 'np.w.oh.sub': '{n} líneas: la existencia es desconocida y cuenta como 0 en todo cálculo de cobertura (regla de paquete, orden de llenados, cobertura después). La existencia real podría cambiar paquetes y llenados.',
      'np.w.locks': 'Fijados descartados en esta corrida', 'np.w.fills': 'Llenados aceptados descartados', 'np.w.other': 'Otras', 'np.w.none': 'Sin advertencias de este tipo.',
      'np.w.lockReason.invalid_snapshot': 'fijado inválido', 'np.w.lockReason.duplicate_key': 'fijado duplicado', 'np.w.lockReason.group_not_found': 'el producto ya no está en el nesting',
      'np.w.lockReason.group_blocked': 'producto bloqueado', 'np.w.lockReason.invalid_repeat': 'número de barras inválido', 'np.w.lockReason.remnant_not_available': 'el remanente ya no está disponible',
      'np.w.lockReason.stock_length_changed': 'cambió el largo de barra', 'np.w.lockReason.bundle_not_allowed': 'modo paquete no permitido', 'np.w.lockReason.no_cuts': 'sin piezas',
      'np.w.lockReason.line_missing': 'se quitó o movió una línea', 'np.w.lockReason.length_changed': 'cambió el largo de una pieza', 'np.w.lockReason.part_missing': 'falta la pieza de llenado',
      'np.w.lockReason.does_not_fit': 'las piezas ya no caben (cambió kerf / despunte)', 'np.w.removeLock': 'Quitar fijado',
      'np.log.runs': 'Corridas', 'np.log.col.run': 'Corrida', 'np.log.col.at': 'Hora', 'np.log.col.user': 'Usuario', 'np.log.col.ms': 'Tiempo', 'np.log.col.lines': 'Líneas', 'np.log.col.rem': 'Remanentes ofrecidos',
      'np.log.meta': 'Esta corrida', 'np.log.engine': 'Motor', 'np.log.hash': 'Hash de entrada', 'np.log.counts': 'Conteos', 'np.log.notes': 'Notas del optimizador', 'np.log.time': 'Dentro del tiempo límite',
      'np.log.counts.v': '{l} líneas anidadas · {x} excluidas · {g} grupos · {bg} grupos de barras · {b} barras nuevas · {r} remanentes ofrecidos',
      'np.log.locks': 'Grupos de barras fijados', 'np.log.locks.sub': 'Se conservan tal cual en cada recálculo hasta liberarlos.', 'np.log.locks.none': 'Ningún grupo está fijado. Usa el botón de candado en un grupo de barras.',
      'np.log.lock.state.applied': 'conservado en esta corrida', 'np.log.lock.state.pending': 'falta recalcular', 'np.log.lock.state.dropped': 'descartado: {r}',
      'np.ap.title': 'Aprobar plan de nesting — OT {wo}', 'np.ap.body': 'Planeación firma la corrida #{n}. La lista de surtido y los planes de corte quedan finales; para cambiar algo hay que reabrir el plan, y cada paso queda en la bitácora.',
      'np.ap.bars': 'Barras nuevas', 'np.ap.kg': 'Materia prima', 'np.ap.theo': 'Teórico', 'np.ap.over': 'Sobreproducción', 'np.ap.rem': 'Remanentes creados', 'np.ap.rem.used': 'Remanentes usados',
      'np.ap.warn': 'Advertencias abiertas', 'np.ap.warn.v': '{e} errores · {w} advertencias · {i} info', 'np.ap.fills': 'Llenado de sobrantes', 'np.ap.fills.v': '{a} aplicados · {o} abiertos (no se cortan)',
      'np.ap.locks': 'Grupos fijados', 'np.ap.held': 'Líneas retenidas (fuera de este plan)', 'np.ap.assumed': 'Valores provisionales en uso', 'np.ap.assumed.v': 'kerf, despunte, remanente mínimo, barras por paquete, MAX_WEEKS_COVER',
      'np.ap.note': 'Nota para la bitácora (opcional)', 'np.ap.ok': 'Aprobar plan', 'np.ap.reason': 'Plan de nesting corrida #{n} aprobado', 'np.ap.done': 'Plan aprobado — lista de surtido y plan de corte quedan finales.',
      'np.ro.title': '¿Reabrir el plan aprobado?', 'np.ro.body': 'El estado regresa a Anidado. Almacén y operadores no deben usar la lista de surtido hasta que se apruebe de nuevo.', 'np.ro.done': 'Plan reabierto — se puede editar de nuevo.',
      'np.lockReason': 'Grupo de barras #{seq} fijado ({code}, ×{n})', 'np.unlockReason': 'Grupo de barras {key} liberado',
      'np.locked.notice': 'Grupo fijado — recalcula para conservarlo mientras el resto se re-anida.',
    },
  });

  // ------------------------------------------------------------------ small helpers
  const S = () => App.state;
  const res = () => S().nest.result;
  const frozen = () => FROZEN.includes(S().status);
  const roleCanEdit = () => ['planning', 'admin'].includes(S().role);
  const canEdit = () => !!res() && !frozen() && roleCanEdit();
  const editTip = () => (frozen() ? t('np.frozenTip') : !roleCanEdit() ? t('np.readonly') : null);
  const kg0 = (n) => F.num(n, 0);
  const inch = (n) => F.inch(n);
  const shortHash = (hs) => String(hs || '').split(':')[0].slice(0, 8);
  const keyOfLock = (x) => (x && typeof x === 'object' ? x.key : x);
  const lockEntry = (key) => S().overrides.lockedBars.find((x) => keyOfLock(x) === key) || null;
  function signed(n, dp) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + F.num(Math.abs(n), dp || 0); }
  function htmlBadge(text, tone, tip) { return `<span class="mn-badge${tone ? ' mod-' + tone : ''}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${esc(text)}</span>`; }

  // ------------------------------------------------------------------ indexes (one per result)
  let IX = null;
  function ix(r) {
    if (IX && IX.r === r) return IX;
    const groupByKey = {}, bgByKey = {}, groupOfBg = {}, bgByBase = {};
    for (const g of r.groups) for (const b of g.barGroups) {
      bgByKey[b.key] = b; groupOfBg[b.key] = g;
      if (b.fill && b.fill.base_key) bgByBase[b.fill.base_key] = b;
    }
    for (const g of r.groups) groupByKey[g.key] = g;
    const sugByBg = {}, sugByGroup = {};
    for (const f of r.fills.suggestions) {
      (sugByBg[f.bar_group_key] = sugByBg[f.bar_group_key] || []).push(f);
      const gk = f.machine + '|' + f.stock_code; (sugByGroup[gk] = sugByGroup[gk] || []).push(f);
    }
    const warnByGroup = {};
    for (const w of r.warnings) {
      if (w.type === 'on_hand_not_loaded' || !w.machine || !w.stock_code) continue;
      const k = w.machine + '|' + w.stock_code; (warnByGroup[k] = warnByGroup[k] || []).push(w);
    }
    const linesByGroup = {};
    for (const l of r.lines) { const k = l.machine + '|' + l.stock_code; (linesByGroup[k] = linesByGroup[k] || []).push(l); }
    const nbOverByGroup = {};
    for (const o of r.overproduction) if (o.ref == null) { const k = o.machine + '|' + o.stock_code; (nbOverByGroup[k] = nbOverByGroup[k] || []).push(o); }
    IX = { r, groupByKey, bgByKey, groupOfBg, bgByBase, sugByBg, sugByGroup, warnByGroup, linesByGroup, nbOverByGroup, tones: {}, odoo: null };
    return IX;
  }
  function barOfFill(X, f) { return X.bgByKey[f.bar_group_key] || X.bgByBase[f.bar_group_key] || null; }
  function sugsForBar(X, b) {
    const a = X.sugByBg[b.key] || [];
    const c = b.fill && b.fill.base_key && b.fill.base_key !== b.key ? X.sugByBg[b.fill.base_key] || [] : [];
    return a.concat(c);
  }
  function fillState(f) {
    const o = S().overrides;
    if (o.rejectedFills.includes(f.key)) return 'rejected';
    if (f.status === 'accepted') return o.acceptedFills.includes(f.key) ? 'applied' : 'open';
    if (o.acceptedFills.includes(f.key)) return 'pending';
    return 'open';
  }

  // ------------------------------------------------------------------ shared drawing rule
  function partTones(g) {
    const X = res() ? ix(res()) : null;
    if (X && X.tones[g.key] && X.groupByKey[g.key] === g) return X.tones[g.key];
    const set = new Set();
    for (const b of g.barGroups || []) for (const c of b.cuts) set.add(c.part_no);
    const list = Array.from(set).sort();
    const m = {}; list.forEach((p, i) => { m[p] = i % TONE_NAMES.length; });
    if (X && X.groupByKey[g.key] === g) X.tones[g.key] = m;
    return m;
  }
  function toneOf(tones, p) { const i = tones[p]; return TONE_NAMES[(i == null ? 0 : i) % TONE_NAMES.length]; }

  function barSpec(g, b, o) {
    o = o || {};
    const tones = partTones(g);
    const segs = [];
    const kerf = b.kerf_in || 0;
    for (const c of b.cuts) {
      const cls = (c.kind === 'fill' ? ' np-k-fill' : c.kind === 'bundle_fill' ? ' np-k-bfill' : '') + (c.overproduction ? ' np-k-over' : '');
      const op2 = c.op2 && c.op2.length ? ' · ' + c.op2.join(', ') : '';
      segs.push({ type: 'cut', start_in: c.start_in, length_in: c.length_in, label: c.part_no,
        sublabel: inch(c.length_in) + (c.cda ? ' · ' + c.cda : ''), tone: toneOf(tones, c.part_no) + cls,
        tip: t('np.bg.tip.cut', { p: c.part_no, ref: c.ref || t('np.l.nb'), len: inch(c.length_in), cda: c.cda || '—', op2,
          kind: t('np.bg.kind.' + c.kind) + (c.overproduction ? '\n' + t('np.bg.kind.over') : '') }) });
      if (kerf > 0) segs.push({ type: 'kerf', start_in: c.end_in, length_in: kerf });
    }
    const minRem = g.min_remnant_in;
    const f = o.ghost;
    if (f) {
      let x = b.leftover_start_in;
      for (const a of f.adds) for (let i = 0; i < a.qty_per_bar; i++) {
        segs.push({ type: 'cut', start_in: x, length_in: a.length_in, label: '+' + a.part_no, sublabel: inch(a.length_in), tone: 'np-sugg',
          tip: t('np.bg.ghost.tip', { p: a.part_no, len: inch(a.length_in), nb: a.in_batch ? '' : t('np.bg.nb') }) });
        x += a.length_in;
        if (kerf > 0) { segs.push({ type: 'kerf', start_in: x, length_in: kerf }); x += kerf; }
      }
      const left = f.leftover_after_in;
      if (left > 0.0005) segs.push(leftSeg(f.leftover_type_after, x, left, b.trim_in, minRem, true));
    } else if (b.leftover_in > 0.0005) segs.push(leftSeg(b.leftover_type, b.leftover_start_in, b.leftover_in, b.trim_in, minRem, false));
    if (b.trim_in > 0) segs.push({ type: 'trim', start_in: b.trim_start_in, length_in: b.trim_in, tip: t('bar.trim') + ' ' + inch(b.trim_in) });
    return { length_in: b.stock_length_in, segments: segs };
  }
  function leftSeg(type, start, len, trim, minRem, after) {
    if (type === 'remnant') return { type: 'leftover', start_in: start, length_in: len, label: inch(len), sublabel: after ? t('np.bg.seg.after') : t('np.bg.seg.rem'),
      tip: t('np.bg.leftRem.tip', { u: inch(len), m: inch(minRem), p: inch(len + trim) }) };
    return { type: 'scrap', start_in: start, length_in: len, label: inch(len), tip: t('np.bg.leftScrap.tip', { u: inch(len), m: inch(minRem) }) };
  }

  // Odoo BOM component kg (the engine input from the store carries none): nested lines only
  function odooKg(r) {
    const X = ix(r);
    if (X.odoo) return X.odoo;
    const out = { total: 0, byGroup: {}, any: false };
    for (const l of r.lines) {
      if (l.status !== 'ok') continue;
      const bl = App.sel.line(l.ref); const v = bl && bl.component_kg;
      if (v == null || !isFinite(v)) continue;
      out.any = true; out.total += v;
      const k = l.machine + '|' + l.stock_code; out.byGroup[k] = (out.byGroup[k] || 0) + v;
    }
    X.odoo = out;
    return out;
  }

  // "no bundles" scenario, cached per result
  let SCEN = null;
  function noBundles(r) {
    if (SCEN && SCEN.r === r) return SCEN.k;
    let k = null;
    try {
      const out = window.NestEngine.run(window.NestEngine.withoutBundles(App.engineInput()));
      k = out.kpis.total;
    } catch (e) { console.error('no-bundles scenario failed', e); }
    SCEN = { r, k };
    return k;
  }

  // ------------------------------------------------------------------ actions
  let ctxRef = null;
  async function runNest(reason) {
    if (frozen()) return null;
    const before = res() ? { bars: res().kpis.total.new_bars, run: S().nest.runNo } : null;
    const n = App.sel.nestableLines().length;
    const close = UI.notice(t('np.running', { n }), { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 30));
    const out = await App.runNesting(reason);
    close();
    if (!out.ok) { if (out.error !== 'engine missing') UI.notice(t('np.failed', { e: out.error }), { tone: 'error' }); return null; }
    const r = out.result, K = r.kpis.total;
    noBundles(r);
    let msg = before ? t('np.ran.diff', { n: S().nest.runNo, bars: F.int(K.new_bars), d: signed(K.new_bars - before.bars), p: before.run, kg: kg0(K.planned_kg) })
      : t('np.ran', { n: S().nest.runNo, bars: F.int(K.new_bars), kg: kg0(K.planned_kg), ms: S().nest.runtimeMs });
    if (r.locks.applied.length || r.locks.dropped.length) msg += ' ' + t('np.ran.locks', { a: r.locks.applied.length, d: r.locks.dropped.length });
    if (r.fills.applied.length || r.fills.dropped.length) msg += ' ' + t('np.ran.fills', { a: r.fills.applied.length, d: r.fills.dropped.length });
    UI.notice(msg, { tone: r.locks.dropped.length || r.fills.dropped.length ? 'warning' : 'success', timeout: 6000 });
    return r;
  }

  function addsText(f) { return f.adds.map((a) => a.qty_per_bar + '× ' + a.part_no + ' (' + inch(a.length_in) + ')').join(' + '); }
  function acceptFill(f) {
    const b = barOfFill(ix(res()), f);
    App.acceptFill(f.key, t('np.fill.reason.accept', { seq: b ? b.seq : '?', adds: addsText(f) }));
    UI.notice(t('np.fill.accepted'), { tone: 'success' });
  }
  function rejectFill(f) {
    const b = barOfFill(ix(res()), f);
    App.rejectFill(f.key, t('np.fill.reason.reject', { seq: b ? b.seq : '?', adds: addsText(f) }));
    UI.notice(t('np.fill.rejectedN'));
  }
  function bulkFills(list, accept) {
    if (!list.length) return;
    App.mutate(() => {
      for (const f of list) {
        const b = barOfFill(ix(res()), f);
        const why = t(accept ? 'np.fill.reason.acceptAll' : 'np.fill.reason.rejectAll', { n: list.length }) + ' · #' + (b ? b.seq : '?') + ' ' + addsText(f);
        if (accept) App.acceptFill(f.key, why); else App.rejectFill(f.key, why);
      }
    });
    UI.notice(accept ? t('np.fill.accepted') : t('np.fill.rejectedN'), { tone: accept ? 'success' : null });
  }
  function toggleLock(g, b) {
    const e = lockEntry(b.key);
    if (e) App.lockBar(e, false, t('np.unlockReason', { key: b.key }));
    else { App.lockBar(window.NestEngine.lockSnapshot(b), true, t('np.lockReason', { seq: b.seq, code: g.stock_code, n: b.repeat })); UI.notice(t('np.locked.notice')); }
  }
  async function setPlanned(l, v, input) {
    const bl = App.sel.line(l.ref); if (!bl) return;
    v = Math.max(0, Math.round(v));
    if (v === bl.qty_planned) return;
    let reason;
    if (v < bl.qty) {
      reason = await UI.ask({ title: t('np.l.less.title'), body: t('np.l.less.body', { p: l.part_no, ref: l.ref, q: bl.qty, v }), required: true, ok: t('c.save') });
      if (reason == null) { if (input) input.value = bl.qty_planned; return; }
    } else reason = v === bl.qty ? t('np.l.reason.back', { v }) : t('np.l.reason.more', { v, d: v - bl.qty });
    App.setLineField(l.ref, 'qty_planned', v, reason);
    UI.notice(t('n.nestStale'));
  }
  async function setOverride(l, mode, sel) {
    const cur = S().overrides.bundle[l.ref] || '';
    if ((mode || '') === cur) return;
    const lab = (m) => t('np.l.ov.' + (m || 'auto'));
    const reason = await UI.ask({ title: t('np.l.ov.title', { p: l.part_no }), body: t('np.l.ov.body', { from: lab(cur), to: lab(mode) }), value: '', ok: t('c.save') });
    if (reason == null) { if (sel) sel.value = cur; return; }
    App.setBundleOverride(l.ref, mode || null, reason || t('np.l.ov.reasonDefault'));
    UI.notice(t('n.nestStale'));
  }
  async function fixTrim(w) {
    const d = w.data;
    const g0 = ix(res()).groupByKey[w.machine + '|' + d.stock_code];
    const before = g0 ? g0.stats.new_bars : d.bars_now;
    if (!App.setStockItemField(d.stock_code, 'trim_in', d.max_trim_in, t('np.w.trim.reason', { len: inch(d.length_in), zero: d.pcs_per_bar_at_max_trim, v: F.inchDec(d.max_trim_in, 4) }))) return;
    const r = await runNest();
    if (!r) return;
    const g1 = r.groups.find((g) => g.key === w.machine + '|' + d.stock_code);
    UI.notice(t('np.w.trim.done', { code: d.stock_code, v: F.inchDec(d.max_trim_in, 4), a: before, b: g1 ? g1.stats.new_bars : '—' }), { tone: 'success', timeout: 7000 });
  }

  function approveDialog() {
    const s = S(), r = res(), K = r.kpis.total, M = r.kpis.byMachine;
    const sev = { error: 0, warn: 0, info: 0 }; r.warnings.forEach((w) => { sev[w.severity] = (sev[w.severity] || 0) + 1; });
    const openF = r.fills.suggestions.filter((f) => fillState(f) === 'open').length;
    const ta = h('textarea.mn-ask-input', { rows: 2, placeholder: '' });
    const bm = App.MACHINE_IDS.filter((m) => M[m]).map((m) => m + ' ' + F.int(M[m].new_bars)).join(' · ');
    const body = h('div.mn-np-ap',
      h('p.mn-modal-text', t('np.ap.body', { n: s.nest.runNo })),
      UI.kv([
        [t('np.ap.bars'), h('span', h('b', F.int(K.new_bars)), h('span.mn-muted', ' · ' + bm))],
        K.remnants_used ? [t('np.ap.rem.used'), F.int(K.remnants_used)] : null,
        [t('np.ap.kg'), F.kg(K.planned_kg)],
        [t('np.ap.theo'), F.kg(K.theoretical_kg)],
        [t('np.ap.over'), h('span', F.int(K.overproduction_pcs) + ' ' + t('c.pcs') + ' · ' + F.kg(K.overproduction_kg), ' ', UI.assumed())],
        [t('np.ap.rem'), F.int(K.remnants_created) + ' · ' + F.kg(K.remnant_kg_created)],
        [t('np.ap.warn'), h('span' + (sev.error ? '.mn-c-red' : ''), t('np.ap.warn.v', { e: sev.error || 0, w: sev.warn || 0, i: sev.info || 0 }))],
        [t('np.ap.fills'), t('np.ap.fills.v', { a: r.fills.applied.length, o: openF })],
        [t('np.ap.locks'), F.int(r.locks.applied.length)],
        App.sel.heldLines().length ? [t('np.ap.held'), h('span.mn-c-orange', F.int(App.sel.heldLines().length))] : null,
        [t('np.ap.assumed'), h('span', UI.assumed(), ' ', t('np.ap.assumed.v'))],
      ]),
      h('label.mn-ask-label.mn-np-ap-label', t('np.ap.note')), ta);
    UI.modal({ title: t('np.ap.title', { wo: s.batch.wo }), content: body, width: 560,
      buttons: [{ label: t('c.cancel') }, { label: t('np.ap.ok'), cta: true, icon: 'shield-check', onClick: () => {
        const note = ta.value.trim();
        if (App.setStatus('approved', note || t('np.ap.reason', { n: s.nest.runNo }))) UI.notice(t('np.ap.done'), { tone: 'success' });
      } }] });
  }
  async function reopen() {
    const reason = await UI.ask({ title: t('np.ro.title'), body: t('np.ro.body'), required: true, ok: t('np.reopen') });
    if (reason == null) return;
    if (App.setStatus('nested', reason)) UI.notice(t('np.ro.done'));
  }

  App.np = {
    partTones, toneName: (i) => TONE_NAMES[((i || 0) % TONE_NAMES.length + TONE_NAMES.length) % TONE_NAMES.length], barSpec,
    odooKg: (r) => odooKg(r || res()), noBundles: (r) => noBundles(r || res()),
    open(groupKey, barKey) { App.open('nesting-plan', { group: groupKey, bar: barKey || null, ts: Date.now() }); },
  };

  // ------------------------------------------------------------------ render
  function render(el, ctx) {
    ctxRef = ctx;
    const s = S(), r = res(), L = ctx.local;
    L.tab = L.tab || 'bars'; L.nav = L.nav || 'all'; L.tables = L.tables || {};
    if (ctx.params && ctx.params.ts && ctx.params.ts !== L.paramTs) {
      L.paramTs = ctx.params.ts; L.tab = 'bars';
      if (ctx.params.group) { L.group = ctx.params.group; L.jump = true; }
      if (ctx.params.bar) L.hlBar = ctx.params.bar;
    }
    const page = UI.page({ title: t('np.title'), icon: 'layers', sub: t('np.sub'), badges: headBadges(), actions: headActions() });
    page.classList.add('mn-np');
    if (s.nest.error) page.appendChild(UI.callout('error', t('np.error'), s.nest.error));
    if (!r) { page.appendChild(emptyState()); el.appendChild(page); return; }
    const X = ix(r);
    page.appendChild(banner(r, X));
    page.appendChild(headline(r, X));
    page.appendChild(scenarios(r, X));
    const nWarn = r.warnings.filter((w) => w.severity !== 'info').length + r.locks.dropped.length + r.fills.dropped.length;
    const nOpen = r.fills.suggestions.filter((f) => fillState(f) === 'open').length;
    page.appendChild(UI.tabs({ active: L.tab, onChange: (id) => { L.tab = id; ctx.rerender(); }, tabs: [
      { id: 'bars', label: t('np.tab.bars'), icon: 'layers', count: r.groups.length },
      { id: 'fills', label: t('np.tab.fills'), icon: 'zap', count: nOpen },
      { id: 'warn', label: t('np.tab.warn'), icon: 'alert-triangle', count: nWarn },
      { id: 'log', label: t('np.tab.log'), icon: 'history', count: s.nest.runs.length },
    ] }));
    if (L.tab === 'bars') page.appendChild(barsTab(r, X, ctx));
    else if (L.tab === 'fills') page.appendChild(fillsTab(r, X, ctx));
    else if (L.tab === 'warn') page.appendChild(warnTab(r, X, ctx));
    else page.appendChild(logTab(r, X, ctx));
    page.appendChild(UI.provenance(['excel', 'demand', 'bom', 'app'], t('np.empty.assumed')));
    el.appendChild(page);
  }

  function headBadges() {
    const s = S(), r = res();
    const out = [UI.statusBadge(s.status)];
    if (r) {
      const tip = t('np.runChip.tip', { n: s.nest.runNo, u: s.nest.runBy, at: F.dateTime(s.nest.runAt), v: r.meta.engine_version, ms: s.nest.runtimeMs, hash: r.meta.input_hash });
      out.push(h('span.mn-badge.mod-gray.mn-np-runchip', { 'data-tip': tip }, icon('history'), t('np.runChip', { n: s.nest.runNo, ms: s.nest.runtimeMs, hash: shortHash(r.meta.input_hash) })));
      if (s.nest.stale) out.push(UI.badge(t('shell.nestStale'), 'orange'));
    }
    return out;
  }
  function headActions() {
    const s = S(), r = res(), stale = App.sel.isStale(), eng = App.sel.hasEngine();
    const acts = [];
    if (!frozen()) {
      acts.push(UI.button(r ? t('np.rerun') : t('np.run'), { icon: r ? 'refresh-cw' : 'play', cta: !r || stale, disabled: !eng || !roleCanEdit(), tip: !eng ? t('act.noEngine') : editTip(), onClick: () => runNest() }));
      if (r) acts.push(UI.button(t('np.approve'), { icon: 'shield-check', cta: !stale, disabled: !App.canSetStatus('approved') || !roleCanEdit(), tip: stale ? t('np.staleTip') : editTip(), onClick: approveDialog }));
    } else {
      if (s.status === 'approved') acts.push(UI.button(t('np.reopen'), { icon: 'rotate-ccw', disabled: !roleCanEdit(), tip: editTip(), onClick: reopen }));
    }
    return acts;
  }

  function emptyState() {
    const n = App.sel.nestableLines().length, held = App.sel.heldLines().length;
    const groups = new Set(App.sel.nestableLines().map((l) => l.machine + '|' + l.stock_code)).size;
    const body = h('div', h('div', t('np.empty.body', { n: F.int(n), g: groups })),
      held ? h('div.mn-np-empty-note', icon('alert-triangle'), h('span', t('np.empty.held', { n: held })), UI.button(t('np.goDq'), { small: true, onClick: () => App.open('data-quality') })) : null,
      h('div.mn-np-empty-note', UI.assumed(), UI.notLoaded(), h('span', t('np.empty.assumed'))));
    const eng = App.sel.hasEngine();
    return h('div.mn-card.mn-np-emptycard', UI.empty({ icon: 'layers', title: t('np.empty.title', { wo: S().batch.wo }), body,
      actions: [UI.button(t('np.run'), { icon: 'play', cta: true, disabled: !eng || !roleCanEdit(), tip: !eng ? t('act.noEngine') : editTip(), onClick: () => runNest() })] }));
  }

  function banner(r, X) {
    const s = S();
    const mk = (tone, ic, title, sub, actions, extra) => h('div.mn-banner.mn-np-banner.mod-' + tone, h('div.mn-banner-ic', icon(ic)),
      h('div.mn-banner-text', h('div.mn-banner-title', title), sub ? h('div.mn-banner-sub', sub) : null, extra || null), actions && actions.length ? h('div.mn-banner-actions', actions) : null);
    if (s.status === 'approved') {
      const a = s.audit.slice().reverse().find((e) => e.table === 'batch' && e.field === 'status' && e.new === 'approved');
      return mk('accent', 'shield-check', t('np.appr.title', { u: a ? a.user : '—', at: a ? F.dateTime(a.at) : '—' }), t('np.appr.sub', { n: s.nest.runNo }), [
        UI.button(t('np.goRelease'), { icon: 'warehouse', cta: true, small: true, onClick: () => App.open('release-list') }),
        UI.button(t('np.goCut'), { icon: 'tablet', small: true, onClick: () => App.open('cut-plan') })], a && a.reason ? h('div.mn-banner-sub.mn-np-quote', '“' + a.reason + '”') : null);
    }
    if (frozen()) return mk('green', 'lock', t('np.rel.title', { s: t('status.' + s.status) }), t('np.rel.sub', { n: s.nest.runNo }), [
      UI.button(t('np.goRelease'), { icon: 'warehouse', small: true, onClick: () => App.open('release-list') }), UI.button(t('np.goCut'), { icon: 'tablet', small: true, onClick: () => App.open('cut-plan') })]);
    if (s.nest.stale) {
      const since = s.nest.runAt;
      const ch = s.audit.filter((e) => e.at >= since && e.table !== 'nest_run' && !(e.table === 'batch' && e.field === 'status'));
      const list = h('div.mn-np-changes', ch.slice(-4).reverse().map((e) => h('div.mn-np-change', h('span.mn-code', e.table), h('span.mn-strong', String(e.row).length > 48 ? String(e.row).slice(0, 46) + '…' : e.row), h('span.mn-muted', e.field),
        h('span.mn-chg', h('span.mn-chg-old', fmtVal(e.old)), h('span.mn-chg-arrow', '→'), h('span.mn-chg-new', fmtVal(e.new))))),
        ch.length > 4 ? h('div.mn-np-change.mn-muted', t('np.stale.more', { n: ch.length - 4 })) : null);
      return mk('orange', 'refresh-cw', t('np.stale.title', { n: s.nest.runNo }), t('np.stale.sub', { n: s.nest.runNo }),
        [UI.button(t('np.rerun'), { icon: 'refresh-cw', cta: true, disabled: !roleCanEdit(), onClick: () => runNest() })], ch.length ? list : null);
    }
    const nW = r.warnings.filter((w) => w.severity !== 'info').length;
    const nF = r.fills.suggestions.filter((f) => fillState(f) === 'open').length;
    return mk('quiet', 'check-circle', t('np.fresh.title', { n: s.nest.runNo }), t('np.fresh.sub', { w: nW, f: nF, l: r.locks.applied.length }), null);
    void X;
  }
  function fmtVal(v) {
    if (v == null) return '—';
    if (typeof v === 'object') return v.key ? String(v.key).split('|').slice(-1)[0] : '…';
    const s = String(v); return s.length > 40 ? s.slice(0, 38) + '…' : s;
  }

  // ---- headline
  function headline(r) {
    const K = r.kpis.total, M = r.kpis.byMachine, od = odooKg(r);
    const mb = (m) => (M[m] ? F.int(M[m].new_bars) : '0');
    const loss = K.kerf_kg + K.trim_kg + K.scrap_kg;
    const cell = (o) => h('div.mn-np-kpi' + (o.tone ? '.mod-' + o.tone : ''), { 'data-tip': o.tip || null },
      h('div.mn-np-kpi-label', o.label), h('div.mn-np-kpi-value', o.value, o.unit ? h('span.mn-np-kpi-unit', o.unit) : null),
      h('div.mn-np-kpi-sub', o.sub, o.badge || null));
    return h('div.mn-np-kpis',
      cell({ label: t('np.k.bars'), value: F.int(K.new_bars), tone: 'accent', sub: t('np.k.bars.sub', { a: mb('SIERRA CINTA'), b: mb('PENDULO'), c: mb('METALERA') }) + (K.remnants_used ? ' ' + t('np.k.bars.rem', { n: K.remnants_used }) : '') }),
      cell({ label: t('np.k.planned'), value: kg0(K.planned_kg), unit: 'kg', sub: t('np.k.planned.sub') }),
      cell({ label: t('np.k.theo'), value: kg0(K.theoretical_kg), unit: 'kg', sub: t('np.k.theo.sub') }),
      cell({ label: t('np.k.odoo'), value: od.any ? kg0(od.total) : '—', unit: od.any ? 'kg' : null, sub: t('np.k.odoo.sub'), tone: 'gray' }),
      cell({ label: t('np.k.loss'), value: kg0(loss), unit: 'kg', sub: t('np.k.loss.sub', { k: kg0(K.kerf_kg), t: kg0(K.trim_kg), s: kg0(K.scrap_kg) }), badge: UI.assumed(), tone: 'red' }),
      cell({ label: t('np.k.rem'), value: F.int(K.remnants_created), sub: t('np.k.rem.sub', { kg: kg0(K.remnant_kg_created) }), badge: UI.assumed(), tone: 'green' }),
      cell({ label: t('np.k.over'), value: F.int(K.overproduction_pcs), unit: t('np.k.pcs'), sub: t('np.k.over.sub', { kg: kg0(K.overproduction_kg) }), badge: UI.assumed(), tone: 'orange' }),
      cell({ label: t('np.k.yield'), value: F.num(K.yield_pct, 1), unit: '%', sub: t('np.k.yield.sub', { n: F.num(K.net_yield_pct, 1) + '%' }) }));
  }

  function flowBar(parts, max) {
    const total = parts.reduce((a, p) => a + Math.max(0, p.v), 0);
    return h('div.mn-np-flow', { style: `width:${Math.max(2, (total / max) * 100).toFixed(2)}%` }, parts.filter((p) => p.v > 0).map((p) =>
      h('div.mn-np-flow-seg.mod-' + p.cls, { style: `flex:${p.v} 1 0`, 'data-tip': p.label + ': ' + F.kg(p.v) + ' (' + F.pct(p.v / total, 1) + ')' },
        (p.v / max) > 0.09 ? h('span', kg0(p.v)) : null)));
  }
  function scenarios(r) {
    const A = r.kpis.total, B = noBundles(r), od = odooKg(r);
    const lossA = A.kerf_kg + A.trim_kg + A.scrap_kg;
    const segs = (k) => [
      { cls: 'theo', v: k.theoretical_kg, label: t('np.sc.seg.theo') },
      { cls: 'over', v: k.overproduction_kg, label: t('np.sc.seg.over') },
      { cls: 'rem', v: k.remnant_kg_created, label: t('np.sc.seg.rem') },
      { cls: 'loss', v: k.kerf_kg + k.trim_kg + k.scrap_kg, label: t('np.sc.seg.loss') }];
    const max = Math.max(A.planned_kg, B ? B.planned_kg : 0, od.total || 0) * 1.0;
    const row = (label, bar, total, sub) => h('div.mn-np-sc-row', h('div.mn-np-sc-label', label), h('div.mn-np-sc-track', bar), h('div.mn-np-sc-total', h('b', total), sub ? h('span', sub) : null));
    const chart = h('div.mn-np-sc-chart',
      row(t('np.sc.withShort'), flowBar(segs(A), max), kg0(A.planned_kg) + ' kg', F.int(A.new_bars) + ' ' + t('c.bars')),
      B ? row(t('np.sc.nobShort'), flowBar(segs(B), max), kg0(B.planned_kg) + ' kg', F.int(B.new_bars) + ' ' + t('c.bars')) : null,
      od.any ? row(t('np.sc.todayShort'), flowBar([{ cls: 'theo', v: A.theoretical_kg, label: t('np.sc.seg.theo') }, { cls: 'bom', v: Math.max(0, od.total - A.theoretical_kg), label: t('np.sc.seg.bom') }], max), kg0(od.total) + ' kg', F.num(A.linear_bars, 1) + ' ' + t('c.bars') + '*') : null,
      h('div.mn-np-sc-legend', [['theo', 'np.sc.seg.theo'], ['over', 'np.sc.seg.over'], ['rem', 'np.sc.seg.rem'], ['loss', 'np.sc.seg.loss'], ['bom', 'np.sc.seg.bom']].map(([c, k]) =>
        h('span.mn-np-sc-li', h('span.mn-np-sc-sw.mod-' + c), t(k)))));
    const notTracked = `<span class="mn-faint">${esc(t('np.sc.notTracked'))}</span>`;
    const cellPair = (v, sub) => `<span class="mn-num">${v}</span>${sub ? ` <span class="mn-muted mn-smaller">${sub}</span>` : ''}`;
    const rows = [
      ['np.sc.r.bars', cellPair(F.int(A.new_bars)), B ? cellPair(F.int(B.new_bars)) : '—', cellPair(F.num(A.linear_bars, 1), esc(t('np.sc.linear')))],
      ['np.sc.r.kg', cellPair('<b>' + kg0(A.planned_kg) + '</b>'), B ? cellPair('<b>' + kg0(B.planned_kg) + '</b>') : '—', od.any ? cellPair('<b>' + kg0(od.total) + '</b>', esc(t('np.sc.bom'))) : '—'],
      ['np.sc.r.theo', cellPair(kg0(A.theoretical_kg)), B ? cellPair(kg0(B.theoretical_kg)) : '—', cellPair(kg0(A.theoretical_kg))],
      ['np.sc.r.over', cellPair(`<span class="mn-c-orange">${kg0(A.overproduction_kg)}</span>`, F.int(A.overproduction_pcs) + ' ' + esc(t('c.pcs'))), B ? cellPair(kg0(B.overproduction_kg)) : '—', '<span class="mn-faint">—</span>'],
      ['np.sc.r.rem', cellPair(`<span class="mn-c-green">${kg0(A.remnant_kg_created)}</span>`), B ? cellPair(`<span class="mn-c-green">${kg0(B.remnant_kg_created)}</span>`) : '—', notTracked],
      ['np.sc.r.loss', cellPair(kg0(lossA)), B ? cellPair(kg0(B.kerf_kg + B.trim_kg + B.scrap_kg)) : '—', `<span class="mn-faint">${esc(t('np.sc.notMeasured'))}</span>`],
      ['np.sc.r.yield', cellPair(F.num(A.yield_pct, 1) + '%'), B ? cellPair(F.num(B.yield_pct, 1) + '%') : '—', od.any ? cellPair(F.num((A.theoretical_kg / od.total) * 100, 1) + '%') : '—'],
    ];
    const table = h('table.mn-np-sc-table', h('thead', h('tr', h('th', ''), h('th', t('np.sc.with')), h('th', t('np.sc.nob')), h('th', t('np.sc.today')))),
      h('tbody', rows.map((rw) => { const tr = h('tr', h('td', t(rw[0]))); rw.slice(1).forEach((c) => tr.appendChild(h('td', { html: c }))); return tr; })));
    const notes = h('div.mn-np-sc-notes',
      B ? h('p', icon('info'), h('span', t('np.sc.note', { bars: F.int(A.new_bars - B.new_bars), kg: kg0(A.planned_kg - B.planned_kg), over: kg0(A.overproduction_kg), max: S().settings.max_weeks_cover })), UI.assumed(), UI.notLoaded()) : null,
      B && od.any ? h('p', icon('ruler'), h('span', t('np.sc.note2', { kg: kg0(B.planned_kg), odoo: kg0(od.total), rem: kg0(B.remnant_kg_created) }))) : null);
    const L = ctxRef ? ctxRef.local : {};
    const toggle = UI.button(L.scHide ? t('np.sc.show') : t('np.sc.hide'), { small: true, icon: L.scHide ? 'chevron-down' : 'chevron-up', onClick: () => { L.scHide = !L.scHide; ctxRef.rerender(); } });
    const title = h('span.mn-row.mn-np-sc-title', t('np.sc.title'), h('span.mn-np-info', { 'data-tip': t('np.sc.sub') }, icon('info')));
    if (L.scHide) {
      const sum = h('div.mn-np-sc-sum',
        h('span', h('b', t('np.sc.withShort')), ' ', F.int(A.new_bars) + ' ' + t('c.bars') + ' · ' + kg0(A.planned_kg) + ' kg'),
        B ? h('span', h('b', t('np.sc.nobShort')), ' ', F.int(B.new_bars) + ' ' + t('c.bars') + ' · ' + kg0(B.planned_kg) + ' kg') : null,
        od.any ? h('span', h('b', t('np.sc.todayShort')), ' ', F.num(A.linear_bars, 1) + ' ' + t('c.bars') + '* · ' + kg0(od.total) + ' kg') : null);
      return UI.card({ title, icon: 'chart', cls: 'mn-np-sc mod-collapsed', actions: [sum, toggle] });
    }
    return UI.card({ title, icon: 'chart', cls: 'mn-np-sc', actions: [toggle] }, h('div.mn-np-sc-grid', chart, table), notes);
  }

  // ------------------------------------------------------------------ bars tab
  function groupFlags(r, X, g) {
    const sug = (X.sugByGroup[g.key] || []).filter((f) => fillState(f) === 'open').length;
    const warn = (X.warnByGroup[g.key] || []).filter((w) => w.severity !== 'info' || w.type === 'trim_blocks_fit').length;
    const bundle = g.barGroups.some((b) => b.bundle.mode === 'bundle');
    const locks = g.barGroups.filter((b) => b.locked).length;
    return { sug, warn, bundle, locks, blocked: g.status === 'blocked' };
  }
  function barsTab(r, X, ctx) {
    const L = ctx.local;
    if (!L.group || !X.groupByKey[L.group]) L.group = r.groups[0] && r.groups[0].key;
    const wrap = h('div.mn-np-split');
    const nav = navList(r, X, ctx);
    const g = X.groupByKey[L.group];
    const detail = g ? groupDetail(r, X, g, ctx) : h('div', UI.empty({ icon: 'layers', title: t('np.g.noBars') }));
    wrap.append(nav, detail);
    requestAnimationFrame(() => {
      const list = nav.querySelector('.mn-np-nav-list');
      if (list) { list.scrollTop = L.navScroll || 0; const act = list.querySelector('.is-active'); if (L.jump && act) act.scrollIntoView({ block: 'nearest' }); }
      const sc = wrap.closest('.mn-scroll');
      if (L.jump && sc) { const top = detail.getBoundingClientRect().top - sc.getBoundingClientRect().top; if (top < 0 || top > sc.clientHeight * 0.6) sc.scrollTop += top - 8; }
      L.jump = false;
      if (L.hlBar) {
        const card = detail.querySelector(`[data-bg="${CSS.escape(L.hlBar)}"]`);
        if (card) { card.classList.add('is-hl'); card.scrollIntoView({ block: 'center' }); setTimeout(() => card.classList.remove('is-hl'), 1800); }
        L.hlBar = null;
      }
    });
    return wrap;
  }
  function selectGroup(ctx, key) { ctx.local.group = key; ctx.local.jump = true; ctx.rerender(); }

  function navList(r, X, ctx) {
    const L = ctx.local;
    const flagsOf = {}; for (const g of r.groups) flagsOf[g.key] = groupFlags(r, X, g);
    const pass = (g) => { const f = flagsOf[g.key]; return L.nav === 'all' || (L.nav === 'bundle' && f.bundle) || (L.nav === 'fills' && f.sug) || (L.nav === 'warn' && (f.warn || f.blocked)) || (L.nav === 'lock' && f.locks); };
    const cnt = (fn) => r.groups.filter((g) => fn(flagsOf[g.key])).length;
    const seg = UI.segmented({ value: L.nav, onChange: (v) => { L.nav = v; L.navScroll = 0; ctx.rerender(); }, options: [
      { value: 'all', label: t('np.nav.all') }, { value: 'bundle', label: t('np.nav.bundle'), count: cnt((f) => f.bundle) },
      { value: 'fills', label: t('np.nav.fills'), count: cnt((f) => f.sug) }, { value: 'warn', label: t('np.nav.warn'), count: cnt((f) => f.warn || f.blocked) }] });
    const list = h('div.mn-np-nav-list');
    list.addEventListener('scroll', () => { L.navScroll = list.scrollTop; }, { passive: true });
    let shown = 0;
    for (const m of App.MACHINE_IDS) {
      const gs = r.groups.filter((g) => g.machine === m);
      if (!gs.length) continue;
      const vis = gs.filter(pass);
      if (!vis.length) continue;
      const bars = gs.reduce((a, g) => a + g.stats.new_bars, 0);
      list.appendChild(h('div.mn-np-nav-head', UI.machine(m), h('span.mn-muted', t('np.nav.groups', { n: gs.length, b: F.int(bars) }))));
      for (const g of vis) {
        shown++;
        const f = flagsOf[g.key], K = r.kpis.byGroup[g.key] || {};
        const y = K.yield_pct;
        const item = h('div.mn-np-nav-item' + (g.key === L.group ? '.is-active' : '') + (f.blocked ? '.is-blocked' : ''), { role: 'button', tabindex: '0', 'data-g': g.key },
          h('div.mn-np-nav-l1', h('span.mn-np-nav-code', g.stock_code), h('span.mn-np-nav-bars', g.status === 'blocked' ? '—' : F.int(g.stats.new_bars))),
          h('div.mn-np-nav-l2', h('span.mn-np-nav-name', g.stock_name),
            h('span.mn-np-nav-flags',
              f.blocked ? h('span.mn-np-flag.mod-red', { 'data-tip': t('np.f.blocked', { r: g.blocked_reason || '' }) }, icon('x-circle')) : null,
              f.bundle ? h('span.mn-np-flag.mod-blue', { 'data-tip': t('np.f.bundle') }, icon('boxes')) : null,
              f.sug ? h('span.mn-np-flag.mod-accent', { 'data-tip': t('np.f.fills', { n: f.sug }) }, icon('zap'), String(f.sug)) : null,
              f.warn ? h('span.mn-np-flag.mod-orange', { 'data-tip': t('np.f.warn', { n: f.warn }) }, icon('alert-triangle')) : null,
              f.locks ? h('span.mn-np-flag', { 'data-tip': t('np.f.lock', { n: f.locks }) }, icon('lock')) : null,
              y != null ? h('span.mn-np-nav-yield' + (y >= 85 ? '.mod-good' : y < 60 ? '.mod-low' : ''), { 'data-tip': t('np.yieldTip', { y: F.num(y, 1) + '%', t: kg0(K.theoretical_kg), p: kg0(K.planned_kg) }) }, F.num(y, 0) + '%') : null)));
        item.addEventListener('click', () => selectGroup(ctx, g.key));
        item.addEventListener('keydown', (e) => { if (e.key === 'Enter') selectGroup(ctx, g.key); });
        list.appendChild(item);
      }
    }
    if (!shown) list.appendChild(h('div.mn-np-nav-empty', t('np.nav.empty')));
    return h('div.mn-np-nav', h('div.mn-np-nav-top', seg), list);
  }

  function chip(text, o) { o = o || {}; return h('span.mn-np-chip' + (o.cls ? '.' + o.cls : ''), { 'data-tip': o.tip || null }, o.icon ? icon(o.icon) : null, text, o.badge || null); }

  function groupDetail(r, X, g, ctx) {
    const L = ctx.local;
    const it = App.sel.stockItem(g.stock_code) || { assumed: {}, edited: {} };
    const mach = App.sel.machine(g.machine) || { assumed: {} };
    const K = r.kpis.byGroup[g.key] || {};
    const rel = r.release.find((x) => x.machine === g.machine && x.stock_code === g.stock_code);
    const od = odooKg(r).byGroup[g.key];
    const idx = r.groups.indexOf(g);
    const nav = h('div.mn-np-gnav',
      UI.iconButton('chevron-left', t('np.g.prev'), () => idx > 0 && selectGroup(ctx, r.groups[idx - 1].key)),
      h('span.mn-faint.mn-smaller', (idx + 1) + ' / ' + r.groups.length),
      UI.iconButton('chevron-right', t('np.g.next'), () => idx < r.groups.length - 1 && selectGroup(ctx, r.groups[idx + 1].key)));
    const as = (f) => (it.assumed && it.assumed[f] ? UI.assumed() : it.edited && it.edited[f] ? UI.edited(it.edited[f]) : null);
    const head = h('div.mn-np-ghead',
      h('div.mn-np-gtitle', UI.machine(g.machine), h('span.mn-np-gcode', g.stock_code), h('span.mn-np-gname', g.stock_name), h('div.mn-spacer'), nav),
      h('div.mn-np-chips',
        chip(t('np.g.bar', { m: F.m(g.bar_length_in / 39.3701), in: inch(g.bar_length_in) }), { icon: 'ruler' }),
        chip(t('np.g.kgbar', { kg: F.num(g.kg_per_bar, 1) })),
        chip(t('np.g.kerf', { v: inch(g.kerf_in) }), { badge: mach.assumed && mach.assumed.kerf_in ? UI.assumed() : null }),
        chip(t('np.g.trim', { v: g.trim_in < 0.0625 && g.trim_in > 0 ? F.inchDec(g.trim_in, 4) : inch(g.trim_in) }), { badge: as('trim_in') }),
        chip(t('np.g.minrem', { v: inch(g.min_remnant_in) }), { badge: as('min_remnant_in') }),
        g.machine === 'SIERRA CINTA' ? chip(t('np.g.bpb', { n: g.bars_per_bundle }), { badge: as('bars_per_bundle') }) : null));
    const out = h('div.mn-np-detail', head);
    if (g.status === 'blocked') { out.appendChild(UI.callout('error', t('np.g.blocked', { r: g.blocked_reason || '' }))); return out; }

    const st = g.stats;
    const lbOk = st.gap_all === 0;
    const gs = (label, value, sub, o) => h('div.mn-np-gs' + (o && o.cls ? '.' + o.cls : ''), { 'data-tip': (o && o.tip) || null }, h('div.mn-np-gs-l', label), h('div.mn-np-gs-v', value), sub ? h('div.mn-np-gs-s', sub) : null);
    out.appendChild(h('div.mn-np-gstats',
      gs(t('np.g.s.bars'), F.int(st.new_bars), st.bundle_bars ? t('np.g.s.bars.sub', { b: st.bundle_bars, l: st.loose_new_bars }) : (st.remnants_used ? '+ ' + st.remnants_used + ' rem.' : null)),
      gs(t('np.g.s.lb'), F.int(st.lower_bound_all), lbOk ? h('span.mn-c-green', icon('check'), t('np.g.s.lb.ok')) : h('span.mn-c-orange', t('np.g.s.lb.gap', { n: st.gap_all })), { tip: t('np.g.s.lb.tip') }),
      gs(t('np.g.s.planned'), kg0(K.planned_kg) + ' kg', t('np.g.s.theo') + ' ' + kg0(K.theoretical_kg)),
      gs(t('np.g.s.odoo'), od != null ? kg0(od) + ' kg' : '—', rel ? t('np.g.s.linear.sub', { n: F.num(rel.todays_method.linear_bars, 1) }) : null, { cls: 'mod-muted', tip: t('np.g.s.odoo.tip') }),
      gs(t('np.g.s.yield'), F.num(K.yield_pct, 1) + '%', t('np.g.s.yield.sub', { n: F.num(K.net_yield_pct, 0) + '%' })),
      gs(t('np.g.s.over'), K.overproduction_pcs ? F.int(K.overproduction_pcs) + ' ' + t('c.pcs') : '0', K.overproduction_pcs ? kg0(K.overproduction_kg) + ' kg' : null, { cls: K.overproduction_pcs ? 'mod-orange' : '' }),
      gs(t('np.g.s.rem'), F.int(K.remnants_created), K.remnants_created ? kg0(K.remnant_kg_created) + ' kg' : null, { cls: K.remnants_created ? 'mod-green' : '' }),
      gs(t('np.g.s.scrap'), kg0(K.scrap_kg) + ' kg', t('np.g.s.kerf', { k: F.num(K.kerf_kg, 1) }))));

    // inline warnings for this group
    const ws = (X.warnByGroup[g.key] || []).filter((w) => ['trim_blocks_fit', 'piece_too_long', 'fill_cover_exceeded', 'planned_below_required', 'missing_master_data', 'unknown_machine'].includes(w.type));
    if (ws.length) out.appendChild(h('div.mn-np-gwarns', ws.map((w) => warnRow(w))));

    // bars in cut order
    out.appendChild(UI.section(t('np.g.cutOrder'), { count: g.barGroups.length, sub: t('np.g.cutOrder.sub') }));
    out.appendChild(legend());
    const bars = h('div.mn-np-bars');
    for (const b of g.barGroups) bars.appendChild(barCard(r, X, g, b, ctx));
    if (!g.barGroups.length) bars.appendChild(h('div.mn-muted', t('np.g.noBars')));
    out.appendChild(bars);

    // lines
    out.appendChild(UI.section(t('np.g.lines'), { count: (X.linesByGroup[g.key] || []).length, sub: t('np.g.lines.sub') }));
    out.appendChild(linesTable(r, X, g, ctx));
    void L;
    return out;
  }

  function legend() {
    const sw = (cls, label) => h('span.mn-legend-item', h('span.mn-np-lsw.' + cls), label);
    const base = UI.barLegend();
    base.classList.add('mn-np-legend');
    base.append(sw('mod-over', t('np.legend.over')), sw('mod-bfill', t('np.legend.bfill')), sw('mod-fill', t('np.legend.fill')), sw('mod-sugg', t('np.legend.sugg')));
    return base;
  }

  function barCard(r, X, g, b, ctx) {
    const lk = lockEntry(b.key);
    const lockState = b.locked ? (lk ? 'locked' : 'unlockPending') : lk ? 'lockPending' : null;
    const sugs = sugsForBar(X, b).filter((f) => fillState(f) !== 'rejected');
    const ghost = sugs.find((f) => fillState(f) === 'open' || fillState(f) === 'pending') || null;
    const src = b.source.type === 'remnant'
      ? h('span.mn-np-src.mod-rem', icon('recycle'), t('np.bg.remnant', { id: b.source.remnant_id }), b.source.location ? h('span.mn-muted', ' ' + t('np.bg.at', { loc: b.source.location })) : null)
      : h('span.mn-np-src', t('np.bg.new'));
    const bundle = b.bundle.mode === 'bundle'
      ? chip(t(b.bundle.bundles === 1 ? 'np.bg.bundle' : 'np.bg.bundles', { b: b.bundle.bundles, n: b.bundle.bars_per_bundle }), { cls: 'mod-blue', icon: 'boxes', tip: t('np.bg.bundle.tip', { n: b.bundle.bars_per_bundle }), badge: (App.sel.stockItem(g.stock_code) || { assumed: {} }).assumed.bars_per_bundle ? UI.assumed() : null })
      : null;
    const lo = b.leftover_type === 'remnant'
      ? chip(t('np.bg.leftRem', { len: inch(b.leftover_in) }), { cls: 'mod-green', tip: t('np.bg.leftRem.tip', { u: inch(b.leftover_in), m: inch(g.min_remnant_in), p: inch(b.end_offcut_in) }) })
      : b.leftover_type === 'scrap' && b.leftover_in < 0.03125 ? chip(t('np.bg.leftExact'), { cls: 'mod-gray', tip: t('np.bg.leftScrap.tip', { u: F.inchDec(b.leftover_in, 4), m: inch(g.min_remnant_in) }) })
      : b.leftover_type === 'scrap' ? chip(t('np.bg.leftScrap', { len: inch(b.leftover_in) }), { cls: 'mod-red', tip: t('np.bg.leftScrap.tip', { u: inch(b.leftover_in), m: inch(g.min_remnant_in) }) })
        : chip(t('np.bg.leftNone'), { cls: 'mod-gray' });
    const extras = (b.extras || []).map((e) => chip(t('np.bg.extra', { n: e.qty, p: e.part_no, c: t('np.cause.' + e.cause) }), { cls: 'mod-orange' }));
    const lockBtn = canEdit()
      ? UI.button(lockState === 'locked' || lockState === 'lockPending' ? t('np.bg.unlock') : '', { small: true, icon: lockState === 'locked' || lockState === 'lockPending' ? 'unlock' : 'lock', tip: t('np.bg.lockTip'), cls: 'mn-np-lockbtn', onClick: () => toggleLock(g, b) })
      : null;
    const lockBadge = lockState ? UI.badge(t('np.bg.' + lockState), lockState === 'locked' ? 'accent' : 'orange', t('np.bg.lockTip')) : null;
    const head = h('div.mn-np-bg-head',
      h('div.mn-np-bg-l',
        h('span.mn-np-seq', '#' + b.seq), src,
        h('span.mn-np-rep', '×' + b.repeat), bundle,
        h('span.mn-np-ppb.mn-muted', t('np.bg.ppb', { n: b.pieces_per_bar })),
        lo, extras),
      h('div.mn-np-bg-r', lockBadge,
        h('span.mn-np-bgkg.mn-muted', { 'data-tip': F.kg(b.kg.stock_each, 1) + ' × ' + b.repeat }, t('np.bg.kg', { kg: kg0(b.kg.stock_total) })),
        lockBtn));
    const card = h('div.mn-np-bg' + (b.locked ? '.is-locked' : '') + (b.bundle.mode === 'bundle' ? '.is-bundle' : ''), { 'data-bg': b.key }, head,
      h('div.mn-np-bg-draw', UI.barSvg(barSpec(g, b, { ghost }), { showTitle: false })));
    for (const f of sugs) card.appendChild(fillStrip(X, f, b));
    return card;
  }

  function fillStrip(X, f, b) {
    const st = fillState(f);
    const adds = f.adds.map((a) => h('span.mn-np-add', t('np.fill.addq', { q: a.qty_per_bar }) + ' ',
      h('b', a.part_no), ' ', h('span.mn-muted', '(' + inch(a.length_in) + ')'),
      a.in_batch ? UI.badge(t('np.fill.inBatch'), 'blue') : UI.badge(t('np.fill.notInBatch'), 'purple'),
      h('span.mn-muted.mn-smaller', { 'data-tip': t('np.fill.coverTip') }, t('np.fill.demand', { d: F.num(a.weekly_demand, 1) }) + ' · ' + t('np.fill.cover', { a: F.weeks(a.weeks_cover_before), b: F.weeks(a.weeks_cover_after) }))));
    const actions = canEdit() ? [
      st !== 'pending' && st !== 'applied' ? UI.button(t('np.fill.accept'), { small: true, cta: true, icon: 'check', onClick: () => acceptFill(f) }) : null,
      UI.button(t('np.fill.reject'), { small: true, icon: 'x', onClick: () => rejectFill(f) })] : [];
    return h('div.mn-np-fill.mod-' + st,
      h('span.mn-np-fill-ic', icon('zap')),
      h('span.mn-np-fill-title', t('np.fill.title')),
      h('span.mn-np-fill-adds', adds, h('span.mn-muted', ' ' + t('np.fill.perBar') + ' · ' + (f.bars < b.repeat ? t('np.fill.onBars', { n: f.bars, of: b.repeat }) : t('np.fill.onAll', { n: f.bars })))),
      h('span.mn-chg', h('span.mn-chg-old', inch(f.leftover_before_in)), h('span.mn-chg-arrow', '→'), h('span.mn-chg-new', inch(f.leftover_after_in))),
      h('span.mn-muted.mn-smaller', '+' + F.num(f.added_kg, 1) + ' kg'),
      h('div.mn-spacer'),
      UI.badge(t('np.fill.st.' + st), st === 'open' ? 'accent' : st === 'pending' ? 'orange' : st === 'applied' ? 'green' : 'gray'),
      actions);
  }

  // ---- lines table
  function linesTable(r, X, g, ctx) {
    const L = ctx.local;
    const isSC = g.machine === 'SIERRA CINTA' || (App.sel.machine(g.machine) || {}).bundle_capable;
    const rows = (X.linesByGroup[g.key] || []).slice();
    for (const o of X.nbOverByGroup[g.key] || []) rows.push({ nb: true, ref: null, part_no: o.part_no, length_in: o.length_in, extra_total: o.extra_qty, cause: o.cause, kg: o.kg, status: 'ok' });
    const edit = canEdit();
    const curPlanned = (l) => { const bl = App.sel.line(l.ref); return bl ? (bl.qty_planned != null ? bl.qty_planned : bl.qty) : l.planned; };
    const cols = [
      { key: 'part_no', label: t('np.l.part') + ' · ' + t('c.ref'), value: (l) => l.part_no + ' ' + (l.ref || ''), html: (l) => `<span class="mn-pn">${esc(l.part_no)}</span> ` + (l.ref ? `<span class="mn-code mn-smaller">${esc(l.ref)}</span>` : '') + (l.nb ? ' ' + htmlBadge(t('np.l.nb'), 'purple') : '') + (l.status === 'excluded' ? ' ' + htmlBadge(t('np.l.excluded'), 'red') : '') + (l.flags && l.flags.includes('trim_blocks_fit') ? ' ' + htmlBadge(t('np.l.trimFlag'), 'orange', t('np.w.trim')) : '') },
      { key: 'length_in', label: t('c.length'), align: 'right', html: (l) => esc(inch(l.length_in)) },
      { key: 'required', label: t('np.l.req'), align: 'right', html: (l) => (l.nb ? '<span class="mn-null">0</span>' : esc(F.int(l.required))) },
      { key: 'planned', label: t('np.l.planned'), align: 'right', sort: false, value: (l) => (l.nb ? null : curPlanned(l)), html: (l) => {
        if (l.nb) return '<span class="mn-null">—</span>';
        const v = curPlanned(l), changed = v !== l.planned;
        if (!edit) return `<span class="${changed ? 'mn-c-orange' : ''}">${esc(F.int(v))}</span>`;
        return `<input type="number" class="mn-num mn-np-qty${changed ? ' is-changed' : ''}${v > l.required ? ' is-more' : v < l.required ? ' is-less' : ''}" data-act="planned" data-ref="${esc(l.ref)}" value="${v}" min="0" step="1"${changed ? ` data-tip="${esc(t('np.l.edited'))}"` : ''}>`;
      } },
      { key: 'cut_total', label: t('np.l.cut'), align: 'right', html: (l) => (l.nb ? esc(F.int(l.extra_total)) : `<span data-tip="${esc(t('np.l.cutTip', { b: l.cut.bundle, bf: l.cut.bundle_fill, l: l.cut.loose, f: l.cut.fill, k: l.cut.locked }))}">${esc(F.int(l.cut_total))}</span>`) },
      { key: 'extra_total', label: t('np.l.extra'), html: (l) => {
        if (l.nb) return `<span class="mn-c-orange mn-strong">+${F.int(l.extra_total)}</span> ` + htmlBadge(t('np.cause.' + l.cause), 'orange');
        if (!l.extra_total) return l.shortfall ? `<span class="mn-c-red">−${F.int(l.shortfall)}</span>` : '<span class="mn-null">0</span>';
        return `<span class="mn-c-orange mn-strong">+${F.int(l.extra_total)}</span> ` + Object.keys(l.extra).filter((k) => l.extra[k]).map((k) => htmlBadge(t('np.cause.' + k) + (Object.keys(l.extra).filter((x) => l.extra[x]).length > 1 ? ' ' + l.extra[k] : ''), 'orange')).join(' ');
      } },
      { key: 'weekly_demand', label: t('np.l.demand'), align: 'right', value: (l) => (l.nb ? null : l.weekly_demand), html: (l) => (l.nb ? '<span class="mn-null">—</span>' : l.weekly_demand > 0 ? esc(F.num(l.weekly_demand, 1)) : htmlBadge(t('np.l.noHist'), 'gray')) },
      { key: 'weeks_cover_after', label: t('np.l.cover'), align: 'right', tip: t('np.l.coverTip'), html: (l) => {
        if (l.nb || l.weeks_cover_after == null) return '<span class="mn-null">—</span>';
        const w = l.weeks_cover_after, over = w > S().settings.max_weeks_cover + 1e-9;
        return `<span class="${over ? 'mn-c-orange mn-strong' : ''}" data-tip="${esc(t('np.l.coverTip'))}">${esc(F.weeks(w))}</span>`;
      } },
    ];
    if (isSC) {
      cols.push({ key: 'bundle', label: t('np.l.bundle'), value: (l) => (l.bundle ? l.bundle.outcome : ''), html: (l) => {
        if (!l.bundle) return '<span class="mn-null">—</span>';
        const b = l.bundle;
        const tone = b.outcome === 'full_bundles' ? 'blue' : b.outcome === 'partial_bundles' ? 'cyan' : 'gray';
        const lab = t('np.out.' + b.outcome, { n: b.bundles, b: b.bundle_bars, l: b.loose_pieces });
        return htmlBadge(lab, tone) + (b.override ? ' ' + htmlBadge(t('np.l.ov.' + b.override), 'accent') : '') + (b.weekly_demand > 0 && b.reason.startsWith('cover') ? ` <span class="mn-muted mn-smaller">${esc(F.weeks(b.weeks_if_bundle))}</span>` : '');
      } });
      cols.push({ key: 'ov', label: t('np.l.override'), sort: false, html: (l) => {
        if (l.nb || !l.bundle) return '';
        const cur = S().overrides.bundle[l.ref] || '';
        if (!edit) return cur ? esc(t('np.l.ov.' + cur)) : `<span class="mn-faint">${esc(t('np.l.ov.auto'))}</span>`;
        return `<select class="dropdown mn-filter mn-np-ov${cur ? ' is-set' : ''}" data-act="override" data-ref="${esc(l.ref)}">` + ['', 'bundle', 'no_bundle'].map((m) => `<option value="${m}"${m === cur ? ' selected' : ''}>${esc(t('np.l.ov.' + (m || 'auto')))}</option>`).join('') + '</select>';
      } });
    }
    L.tables.lines = L.tables.lines || {};
    const tbl = UI.table({ rows, columns: cols, rowKey: (l) => l.ref || 'nb:' + l.part_no, state: L.tables.lines, search: rows.length > 14, dense: true,
      rowClass: (l) => (l.status === 'excluded' ? 'is-bad' : l.nb ? 'is-muted' : l.extra_total ? 'is-warn' : ''),
      detail: (l) => (l.nb ? null : whyNode(l, g)) });
    tbl.addEventListener('change', (e) => {
      const el = e.target;
      if (el.dataset.act === 'planned') { const l = rows.find((x) => x.ref === el.dataset.ref); const v = parseFloat(el.value); if (l && isFinite(v)) setPlanned(l, v, el); }
      if (el.dataset.act === 'override') { const l = rows.find((x) => x.ref === el.dataset.ref); if (l) setOverride(l, el.value, el); }
    });
    tbl.addEventListener('keydown', (e) => { if (e.target.dataset && e.target.dataset.act === 'planned' && e.key === 'Enter') e.target.blur(); });
    return tbl;
  }

  function whyNode(l, g) {
    const b = l.bundle;
    const brk = h('div.mn-np-why-cut', h('span.mn-muted', t('np.why.cut') + ': '), t('np.l.cutTip', { b: l.cut.bundle, bf: l.cut.bundle_fill, l: l.cut.loose, f: l.cut.fill, k: l.cut.locked }));
    if (!b) return h('div.mn-np-why', h('div.mn-np-why-title', icon('info'), t('np.why.noRule', { m: l.machine })), brk);
    const it = App.sel.stockItem(l.stock_code) || { assumed: {} };
    const mach = App.sel.machine(l.machine) || { assumed: {} };
    const asum = (on) => (on ? UI.assumed() : null);
    const row = (name, formula, value, badge) => h('div.mn-np-why-row', h('span.mn-np-why-name', name), h('span.mn-np-why-f', formula || ''), h('span.mn-np-why-eq', formula ? '=' : ''), h('span.mn-np-why-v', value), h('span.mn-np-why-b', badge || null));
    const wd = F.num(b.weekly_demand, 2);
    const grid = h('div.mn-np-why-grid',
      row(t('np.why.wd'), t('np.why.wd.f', { a: F.date(App.meta.demandStart), b: F.date(App.meta.demandEnd) }), wd + ' ' + t('c.pcs') + '/' + t('w.wk'), UI.real('demand')),
      row(t('np.why.ppb'), t('np.why.ppb.f', { bar: inch(g.bar_length_in), trim: inch(g.trim_in), len: inch(l.length_in), kerf: inch(g.kerf_in) }), F.int(b.pcs_per_bar), h('span', asum(it.assumed.trim_in || mach.assumed.kerf_in))),
      row(t('np.why.bpb'), '', F.int(b.bars_per_bundle), asum(it.assumed.bars_per_bundle)),
      row(t('np.why.ppbu'), t('np.why.ppbu.f', { a: b.pcs_per_bar, b: b.bars_per_bundle }), F.int(b.pcs_per_bundle)),
      row(t('np.why.qty'), t('np.why.qty.f', { q: b.qty, t: b.target, l: b.locked_pieces }), F.int(b.target_after_locks)),
      row(t('np.why.oh'), t('np.why.oh.f'), F.int(b.on_hand), b.on_hand_loaded ? null : UI.notLoaded()),
      b.weekly_demand > 0 ? row(t('np.why.n'), t('np.why.n.f', { t: b.target_after_locks, p: b.pcs_per_bundle }), F.int(b.n_up)) : null,
      b.weekly_demand > 0 ? row(t('np.why.w'), t('np.why.w.f', { oh: b.on_hand, n: b.n_up, p: b.pcs_per_bundle, q: b.qty, wd }), F.weeks(b.weeks_if_bundle, 2), null) : null,
      row(t('np.why.max'), '', F.weeks(b.max_weeks_cover, 0), asum(S().settings.assumed.max_weeks_cover)));
    const extra = b.bundle_pieces + b.loose_pieces - b.target_after_locks;
    const concl = t('np.why.r.' + b.reason, { w: F.num(b.weeks_if_bundle, 2), max: b.max_weeks_cover, n: b.bundles, bars: b.bundle_bars, pcs: b.bundle_pieces, extra: Math.max(0, extra), loose: b.loose_pieces });
    const tone = b.outcome === 'loose' ? 'gray' : 'blue';
    return h('div.mn-np-why',
      h('div.mn-np-why-title', icon('boxes'), t('np.why.title'), b.override ? UI.badge(t('np.l.ov.' + b.override), 'accent') : null),
      grid,
      h('div.mn-np-why-concl.mod-' + tone, icon('arrow-right'), h('span', concl)),
      h('div.mn-np-why-honest', icon('alert-circle'), h('span', t('np.why.honest'))),
      brk);
  }

  // ------------------------------------------------------------------ fills tab
  function fillsTab(r, X, ctx) {
    const L = ctx.local;
    const all = r.fills.suggestions;
    const by = { open: [], pending: [], applied: [], rejected: [] };
    for (const f of all) by[fillState(f)].push(f);
    const openKg = by.open.reduce((a, f) => a + f.added_kg, 0);
    const wrap = h('div.mn-np-tabbody');
    wrap.appendChild(h('p.mn-np-lead', t('np.fill.sub')));
    wrap.appendChild(UI.stats([
      { label: t('np.fill.s.open'), value: F.int(by.open.length), tone: 'accent', icon: 'zap', sub: kg0(openKg) + ' ' + t('np.fill.s.kg') },
      { label: t('np.fill.s.pending'), value: F.int(by.pending.length), tone: by.pending.length ? 'orange' : null, icon: 'refresh-cw' },
      { label: t('np.fill.s.applied'), value: F.int(by.applied.length), tone: 'green', icon: 'check-circle' },
      { label: t('np.fill.s.rejected'), value: F.int(S().overrides.rejectedFills.length), icon: 'x-circle' },
      { label: t('np.fill.notInBatch'), value: F.int(all.filter((f) => f.adds.some((a) => !a.in_batch)).length), icon: 'package', sub: t('np.fill.inBatch') + ': ' + all.filter((f) => f.adds.every((a) => a.in_batch)).length },
    ], 'mn-np-fstats'));
    if (r.fills.dropped.length) wrap.appendChild(UI.callout('warning', t('np.fill.dropped', { n: r.fills.dropped.length }), h('div', h('p', t('np.fill.dropped.sub')), h('div.mn-np-keys', r.fills.dropped.map((d) => h('div', h('span.mn-code', d.key), ' · ', d.reason))))));
    if (!all.length) { wrap.appendChild(UI.callout('info', t('np.fill.none'))); return wrap; }
    const edit = canEdit();
    const cols = [
      { key: 'bar', label: t('np.fill.col.bar'), value: (f) => { const b = barOfFill(X, f); return b ? b.seq : 0; }, html: (f) => { const b = barOfFill(X, f); return `<span class="mn-np-seq" data-tip="${esc(f.machine)}">#${b ? b.seq : '?'}</span> <span class="mn-code">${esc(f.stock_code)}</span> <span class="mn-muted">×${f.bars}${b && f.bars < b.repeat ? ' / ' + b.repeat : ''}</span>`; } },
      { key: 'sugg', label: t('np.fill.col.sugg'), nowrap: false, value: (f) => f.adds.map((a) => a.part_no).join(' '), html: (f) => f.adds.map((a) => `${a.qty_per_bar} × <b>${esc(a.part_no)}</b> <span class="mn-muted">(${esc(inch(a.length_in))})</span>`).join(' + ') },
      { key: 'batch', label: t('np.fill.col.batch'), nowrap: false, value: (f) => (f.adds.every((a) => a.in_batch) ? 1 : 0), html: (f) => f.adds.map((a) => (a.in_batch ? htmlBadge(t('np.fill.inBatch'), 'blue') : htmlBadge(t('np.fill.notInBatch'), 'purple'))).join(' ') },
      { key: 'left', label: t('np.fill.col.left'), align: 'right', value: (f) => f.leftover_before_in - f.leftover_after_in, html: (f) => `<span class="mn-chg"><span class="mn-chg-old">${esc(inch(f.leftover_before_in))}</span><span class="mn-chg-arrow">→</span><span class="mn-chg-new">${esc(inch(f.leftover_after_in))}</span></span>` + (f.leftover_type_after !== f.leftover_type_before ? ' ' + htmlBadge(f.leftover_type_after === 'scrap' ? t('np.bg.seg.scrap') : f.leftover_type_after, f.leftover_type_after === 'scrap' ? 'red' : 'gray') : '') },
      { key: 'wd', label: t('np.fill.col.demand'), align: 'right', value: (f) => f.adds[0].weekly_demand, html: (f) => f.adds.map((a) => esc(F.num(a.weekly_demand, 1))).join(' / ') },
      { key: 'cover', label: t('np.fill.col.cover'), align: 'right', tip: t('np.fill.coverTip'), value: (f) => f.adds[0].weeks_cover_after, html: (f) => f.adds.map((a) => `<span class="mn-muted">${esc(F.num(a.weeks_cover_before, 1))}</span> → ${esc(F.weeks(a.weeks_cover_after))}`).join('<br>') },
      { key: 'added_kg', label: t('np.fill.col.kg'), align: 'right', html: (f) => esc(F.num(f.added_kg, 1)) },
      { key: 'st', label: t('np.fill.col.st'), value: (f) => fillState(f), html: (f) => { const st = fillState(f); return htmlBadge(t('np.fill.st.' + st), st === 'open' ? 'accent' : st === 'pending' ? 'orange' : st === 'applied' ? 'green' : 'gray'); } },
      { key: 'act', label: '', sort: false, html: (f) => {
        if (!edit) return '';
        const st = fillState(f);
        return '<span class="mn-row mn-nowrap">' + (st === 'open' || st === 'rejected' ? `<button class="mod-cta mn-btn-small" data-act="accept" data-key="${esc(f.key)}">${esc(t('np.fill.accept'))}</button>` : '') +
          (st !== 'rejected' ? `<button class="mn-btn-small" data-act="reject" data-key="${esc(f.key)}">${esc(t('np.fill.reject'))}</button>` : '') + '</span>';
      } },
    ];
    L.tables.fills = L.tables.fills || {};
    const tbl = UI.table({ rows: all, columns: cols, rowKey: (f) => f.key, state: L.tables.fills, dense: true, maxHeight: 620,
      filters: [
        { key: 'm', label: t('c.machine'), options: App.MACHINE_IDS.map((m) => ({ value: m, label: m })), test: (f, v) => f.machine === v },
        { key: 'st', label: t('np.fill.f.st'), options: ['open', 'pending', 'applied'].map((v) => ({ value: v, label: t('np.fill.st.' + v) })), test: (f, v) => fillState(f) === v },
        { key: 'b', label: t('np.fill.f.batch'), options: [{ value: 'in', label: t('np.fill.inBatch') }, { value: 'out', label: t('np.fill.notInBatch') }], test: (f, v) => (v === 'in' ? f.adds.every((a) => a.in_batch) : f.adds.some((a) => !a.in_batch)) },
      ],
      toolbarExtra: edit ? [
        UI.button(t('np.fill.acceptAll', { n: by.open.length }), { small: true, cta: true, icon: 'check', disabled: !by.open.length, onClick: () => bulkFills(tbl.visibleRows().filter((f) => fillState(f) === 'open'), true) }),
        UI.button(t('np.fill.rejectAll', { n: by.open.length }), { small: true, icon: 'x', disabled: !by.open.length, onClick: () => bulkFills(tbl.visibleRows().filter((f) => fillState(f) === 'open'), false) })] : null,
      rowClass: (f) => (fillState(f) === 'applied' ? 'is-ok' : fillState(f) === 'pending' ? 'is-warn' : ''),
      onRowClick: (f) => { const b = barOfFill(X, f); ctx.local.tab = 'bars'; ctx.local.group = f.machine + '|' + f.stock_code; ctx.local.jump = true; ctx.local.hlBar = b ? b.key : null; ctx.rerender(); } });
    tbl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]'); if (!btn) return;
      e.stopPropagation();
      const f = all.find((x) => x.key === btn.dataset.key); if (!f) return;
      if (btn.dataset.act === 'accept') acceptFill(f); else rejectFill(f);
    });
    wrap.appendChild(tbl);
    const rej = S().overrides.rejectedFills.filter((k) => !all.some((f) => f.key === k));
    if (rej.length) {
      wrap.appendChild(UI.section(t('np.fill.rejectedList', { n: rej.length })));
      wrap.appendChild(h('div.mn-np-keys', rej.map((k) => h('div.mn-row', h('span.mn-code', k), edit ? UI.button(t('np.fill.restore'), { small: true, onClick: () => { App.acceptFill(k, t('np.fill.restore') + ': ' + k); } }) : null))));
    }
    return wrap;
  }

  // ------------------------------------------------------------------ warnings tab
  function warnText(w) {
    const d = w.data || {};
    switch (w.type) {
      case 'trim_blocks_fit': return d.case === 'excluded'
        ? t('np.w.trim.ex', { p: d.part_nos.join(', '), len: inch(d.length_in), code: d.stock_code + ' ' + (d.stock_name || ''), trim: inch(d.trim_in), max: F.inchDec(d.max_trim_in, 4) })
        : t('np.w.trim.row', { p: d.part_nos.join(', '), len: inch(d.length_in), code: d.stock_code + ' ' + (d.stock_name || ''), now: d.pcs_per_bar_now, zero: d.pcs_per_bar_at_max_trim, max: F.inchDec(d.max_trim_in, 4) });
      case 'piece_too_long': return t('np.w.excl.row', { p: w.part_no, ref: w.ref, len: inch(d.length_in), kerf: inch(d.kerf_in), usable: F.inchDec(d.usable_in, 4), code: w.stock_code });
      default: return w.message;
    }
  }
  function warnRow(w) {
    const d = w.data || {};
    let action = null, side = null;
    if (w.type === 'trim_blocks_fit') {
      const it = App.sel.stockItem(d.stock_code);
      const done = it && it.trim_in <= d.max_trim_in + 1e-9;
      side = h('span.mn-np-w-bars' + (d.bars_saved > 0 ? '.mod-good' : ''), d.case === 'excluded' ? t('np.w.trim.bars.ex', { a: d.bars_now, b: d.bars_with_max_trim, n: d.pieces_unblocked }) : t('np.w.trim.bars', { a: d.bars_now, b: d.bars_with_max_trim }));
      action = done ? UI.badge(t('np.w.trim.ok', { v: F.inchDec(d.max_trim_in, 4) }), 'green')
        : UI.button(t('np.w.trim.fix', { v: F.inchDec(d.max_trim_in, 4) }), { small: true, cta: w.severity === 'warn', icon: 'scissors', disabled: !canEdit(), tip: editTip(), onClick: () => fixTrim(w) });
    }
    return h('div.mn-np-w.mod-' + w.severity, UI.sev(w.severity === 'warn' ? 'warning' : w.severity), h('span.mn-np-w-text', warnText(w)), side, h('div.mn-spacer'), action,
      w.machine && w.stock_code && w.type !== 'trim_blocks_fit' ? null : null);
  }
  function warnTab(r, X, ctx) {
    const wrap = h('div.mn-np-tabbody');
    wrap.appendChild(h('p.mn-np-lead', t('np.w.sub', { n: S().nest.runNo })));
    const byType = {}; for (const w of r.warnings) (byType[w.type] = byType[w.type] || []).push(w);
    const sect = (title, count, sub, body, tone) => {
      const c = UI.card({ title: h('span.mn-row', title, h('span.mn-count', String(count))), sub, cls: 'mn-np-wcard' + (tone ? ' mod-' + tone : '') });
      if (body) c.appendChild(body);
      return c;
    };
    const goGroup = (w) => { ctx.local.tab = 'bars'; ctx.local.group = w.machine + '|' + w.stock_code; ctx.local.jump = true; ctx.rerender(); };
    // errors: excluded and blocked
    const excl = byType.piece_too_long || [];
    const blocked = (byType.missing_master_data || []).concat(byType.unknown_machine || []);
    if (excl.length) wrap.appendChild(sect(t('np.w.excl'), excl.length, null, h('div.mn-np-wlist', excl.map(warnRow)), 'red'));
    if (blocked.length) wrap.appendChild(sect(t('np.w.blocked'), blocked.length, null, h('div.mn-np-wlist', blocked.map(warnRow)), 'red'));
    const held = App.sel.heldLines();
    if (held.length) wrap.appendChild(sect(t('np.w.held'), held.length, t('np.w.held.sub', { n: held.length }),
      h('div.mn-row.mn-np-heldrow', held.slice(0, 14).map((l) => UI.badge(l.part_no, 'orange', l.ref + ' · ' + l.stock_code)), UI.button(t('np.goDq'), { small: true, icon: 'list-checks', onClick: () => App.open('data-quality') })), 'orange'));
    // trim
    const trim = (byType.trim_blocks_fit || []).slice().sort((a, b) => (b.severity === 'warn') - (a.severity === 'warn') || (b.data.bars_saved - a.data.bars_saved));
    if (trim.length) {
      const list = h('div.mn-np-wlist', trim.map((w) => { const row = warnRow(w); row.appendChild(UI.iconButton('arrow-right', t('c.open'), () => goGroup(w))); return row; }));
      wrap.appendChild(sect(t('np.w.trim'), trim.length, h('span', t('np.w.trim.sub'), ' ', UI.assumed()), list, 'orange'));
    }
    // locks & fills dropped
    if (r.locks.dropped.length) wrap.appendChild(sect(t('np.w.locks'), r.locks.dropped.length, null, h('div.mn-np-wlist', r.locks.dropped.map((d) => h('div.mn-np-w.mod-warn', UI.sev('warning'), h('span.mn-np-w-text', h('span.mn-code', d.key), ' — ', t('np.w.lockReason.' + d.reason)), h('div.mn-spacer'),
      canEdit() && lockEntry(d.key) ? UI.button(t('np.w.removeLock'), { small: true, onClick: () => App.lockBar(lockEntry(d.key), false, t('np.unlockReason', { key: d.key })) }) : null))), 'orange'));
    if (r.fills.dropped.length) wrap.appendChild(sect(t('np.w.fills'), r.fills.dropped.length, t('np.fill.dropped.sub'), h('div.mn-np-keys', r.fills.dropped.map((d) => h('div', h('span.mn-code', d.key), ' · ', d.reason))), 'orange'));
    // on hand
    const oh = (byType.on_hand_not_loaded || [])[0];
    if (oh) wrap.appendChild(sect(t('np.w.oh'), oh.data && oh.data.count || 0, h('span', t('np.w.oh.sub', { n: oh.data ? oh.data.count : '?' }), ' ', UI.notLoaded()), null, 'gray'));
    // qty above demand / no history: compact tables
    const lineTable = (list, key, extraCol) => {
      ctx.local.tables[key] = ctx.local.tables[key] || {};
      const cols = [
        { key: 'part_no', label: t('np.l.part'), html: (w) => `<span class="mn-pn">${esc(w.part_no)}</span>` },
        { key: 'ref', label: t('c.ref'), html: (w) => `<span class="mn-code">${esc(w.ref)}</span>` },
        { key: 'machine', label: t('c.machine'), html: (w) => UI.machineHtml(w.machine) },
        { key: 'stock_code', label: t('c.barProduct'), html: (w) => `<span class="mn-code">${esc(w.stock_code)}</span> <span class="mn-muted mn-trunc" style="max-width:220px">${esc((App.sel.stockItem(w.stock_code) || {}).name || '')}</span>` },
      ].concat(extraCol || []);
      return UI.table({ rows: list, columns: cols, rowKey: (w) => w.ref || w.message, state: ctx.local.tables[key], dense: true, search: list.length > 12, maxHeight: 360, onRowClick: (w) => goGroup(w) });
    };
    const qa = byType.qty_above_demand || [];
    if (qa.length) wrap.appendChild(sect(t('np.w.qty'), qa.length, t('np.w.qty.sub'), lineTable(qa, 'w-qty', [
      { key: 'q', label: t('c.qty'), align: 'right', value: (w) => w.data.qty }, { key: 'wd', label: t('c.weeklyDemand'), align: 'right', value: (w) => w.data.weekly_demand, html: (w) => esc(F.num(w.data.weekly_demand, 2)) },
      { key: 'wk', label: t('c.weeksCover'), align: 'right', value: (w) => w.data.weeks, html: (w) => `<span class="mn-c-orange mn-strong">${esc(F.weeks(w.data.weeks))}</span>` }])));
    const nd = byType.no_demand_history || [];
    if (nd.length) wrap.appendChild(sect(t('np.w.nodem'), nd.length, t('np.w.nodem.sub'), lineTable(nd, 'w-nd'), 'gray'));
    const known = ['piece_too_long', 'missing_master_data', 'unknown_machine', 'trim_blocks_fit', 'on_hand_not_loaded', 'qty_above_demand', 'no_demand_history'];
    const other = r.warnings.filter((w) => !known.includes(w.type));
    if (other.length) wrap.appendChild(sect(t('np.w.other'), other.length, null, h('div.mn-np-wlist', other.map(warnRow))));
    return wrap;
  }

  // ------------------------------------------------------------------ log tab
  function logTab(r, X, ctx) {
    const s = S(), m = r.meta, c = m.counts;
    const wrap = h('div.mn-np-tabbody');
    const grid = h('div.mn-np-loggrid');
    grid.appendChild(UI.card({ title: t('np.log.meta'), icon: 'gauge' }, UI.kv([
      [t('np.log.engine'), 'NestEngine ' + m.engine_version],
      [t('np.log.hash'), h('span.mn-code', m.input_hash)],
      [t('np.log.col.ms'), s.nest.runtimeMs + ' ms'],
      [t('np.log.time'), m.over_time_limit ? h('span.mn-c-orange', t('c.no')) : h('span.mn-c-green', t('c.yes'))],
      [t('np.log.counts'), t('np.log.counts.v', { l: c.lines_nested, x: c.lines_excluded, g: c.groups, bg: c.bar_groups, b: c.new_bars, r: c.remnants_supplied })],
      [t('np.log.notes'), h('ul.mn-bullets', m.solver_notes.map((n) => h('li', n)))],
    ])));
    ctx.local.tables.runs = ctx.local.tables.runs || {};
    const runs = UI.table({ rows: s.nest.runs.slice().reverse(), rowKey: (x) => String(x.runNo), state: ctx.local.tables.runs, search: false, dense: true, columns: [
      { key: 'runNo', label: t('np.log.col.run'), html: (x) => `<b>#${x.runNo}</b>` + (x.runNo === s.nest.runNo ? ' ' + htmlBadge(s.nest.stale ? t('shell.nestStale') : t('np.fresh.title', { n: '' }).replace(/#\s*/, '').trim(), s.nest.stale ? 'orange' : 'green') : '') },
      { key: 'runAt', label: t('np.log.col.at'), html: (x) => esc(F.dateTime(x.runAt)) },
      { key: 'user', label: t('np.log.col.user') },
      { key: 'runtimeMs', label: t('np.log.col.ms'), align: 'right', html: (x) => esc(x.runtimeMs + ' ms') },
      { key: 'lines', label: t('np.log.col.lines'), align: 'right' },
      { key: 'remnants', label: t('np.log.col.rem'), align: 'right' },
    ] });
    grid.appendChild(h('div', UI.section(t('np.log.runs'), { count: s.nest.runs.length }), runs));
    wrap.appendChild(grid);
    // locks
    wrap.appendChild(UI.section(t('np.log.locks'), { icon: 'lock', count: s.overrides.lockedBars.length, sub: t('np.log.locks.sub') }));
    const locks = s.overrides.lockedBars;
    if (!locks.length) wrap.appendChild(h('p.mn-muted', t('np.log.locks.none')));
    else {
      const rows = locks.map((lk) => {
        const key = keyOfLock(lk);
        const dropped = r.locks.dropped.find((d) => d.key === key);
        const applied = r.locks.applied.includes(key);
        const b = X.bgByKey[key];
        return { key, lk, b, state: dropped ? 'dropped' : applied && !s.nest.stale ? 'applied' : 'pending', reason: dropped ? t('np.w.lockReason.' + dropped.reason) : '' };
      });
      ctx.local.tables.locks = ctx.local.tables.locks || {};
      const tbl = UI.table({ rows, rowKey: (x) => x.key, state: ctx.local.tables.locks, search: false, dense: true, columns: [
        { key: 'seq', label: '#', value: (x) => (x.b ? x.b.seq : null), html: (x) => (x.b ? `<span class="mn-np-seq">#${x.b.seq}</span>` : '—') },
        { key: 'group', label: t('c.barProduct'), value: (x) => x.lk.group_key, html: (x) => { const [mm, code] = String(x.lk.group_key || '').split('|'); return UI.machineHtml(mm) + ` <span class="mn-code">${esc(code || '')}</span>`; } },
        { key: 'rep', label: t('c.bars'), align: 'right', value: (x) => x.lk.repeat },
        { key: 'cuts', label: t('c.pieces'), value: (x) => (x.lk.cuts || []).length, html: (x) => esc(Array.from(new Set((x.lk.cuts || []).map((c) => c.part_no))).join(', ')) },
        { key: 'state', label: t('c.status'), html: (x) => htmlBadge(t('np.log.lock.state.' + x.state, { r: x.reason }), x.state === 'applied' ? 'green' : 'orange') },
        { key: 'act', label: '', sort: false, html: (x) => (canEdit() ? `<button class="mn-btn-small" data-act="unlock" data-key="${esc(x.key)}">${esc(t('np.bg.unlock'))}</button>` : '') },
      ], onRowClick: (x) => { if (!x.b) return; const g = X.groupOfBg[x.key]; ctx.local.tab = 'bars'; ctx.local.group = g.key; ctx.local.jump = true; ctx.local.hlBar = x.key; ctx.rerender(); } });
      tbl.addEventListener('click', (e) => { const btn = e.target.closest('button[data-act="unlock"]'); if (!btn) return; e.stopPropagation(); const lk = lockEntry(btn.dataset.key); if (lk) App.lockBar(lk, false, t('np.unlockReason', { key: btn.dataset.key })); });
      wrap.appendChild(tbl);
    }
    wrap.appendChild(h('div.mn-row.mn-mt', UI.button(t('np.goAudit'), { small: true, icon: 'history', onClick: () => App.open('audit') })));
    return wrap;
  }

  App.registerView({ id: 'nesting-plan', title: 'np.title', folder: 'batch', order: 40, icon: 'layers', roles: ['planning'], requires: 'batch', render,
    actions: () => [{ icon: 'list-checks', label: App.viewTitle('data-quality'), onClick: () => App.open('data-quality') }, { icon: 'history', label: App.viewTitle('audit'), onClick: () => App.open('audit') }] });
  void ctxRef;
})();
