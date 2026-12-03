// node test/engine.test.cjs   — runs NestEngine on the real demo data and checks invariants.
'use strict';
const path = require('path');
const assert = require('assert');
const NestEngine = require('../js/50-engine.js');
const { makeInput } = require('./make-input.cjs');
const data = require(path.join(__dirname, '..', '..', 'data', 'demo_data.json'));

let failures = 0, checks = 0;
function check(cond, msg) { checks++; if (!cond) { failures++; console.log('  FAIL: ' + msg); } }
const EPS = 1e-6;
const clone = (x) => JSON.parse(JSON.stringify(x));
function strip(r) { const c = clone(r); c.meta.runtime_ms = 0; c.meta.over_time_limit = false; c.meta.solver_notes = c.meta.solver_notes.filter((n) => !/^Runtime/.test(n)); return c; }

function checkResult(res, label) {
  // 1. quantities
  for (const L of res.lines) {
    if (L.status !== 'ok') continue;
    check(L.cut_total >= L.required, `${label}: ${L.ref} cut ${L.cut_total} < required ${L.required}`);
    const ex = L.extra.planner + L.extra.bundle_rounding + L.extra.bundle_fill + L.extra.fill + (L.extra.locked || 0);
    check(ex === L.extra_total, `${label}: ${L.ref} extra causes ${ex} != extra_total ${L.extra_total}`);
  }
  // 2. geometry + piece reconciliation
  const cutByRef = {};
  for (const G of res.groups) {
    if (G.status !== 'ok') continue;
    let prevSource = 'remnant';
    for (const B of G.barGroups) {
      if (B.source.type === 'new') prevSource = 'new';
      else check(prevSource === 'remnant', `${label}: remnant bar group ${B.key} after new bars`);
      let pos = 0, prevLen = Infinity;
      for (const c of B.cuts) {
        check(Math.abs(c.start_in - pos) < EPS, `${label}: ${B.key} cut ${c.i} start ${c.start_in} != ${pos}`);
        check(Math.abs(c.end_in - c.start_in - c.length_in) < EPS, `${label}: ${B.key} cut ${c.i} end mismatch`);
        check(c.length_in <= prevLen + EPS, `${label}: ${B.key} not longest-first`);
        prevLen = c.length_in;
        pos = c.end_in + B.kerf_in;
        if (c.ref) cutByRef[c.ref] = (cutByRef[c.ref] || 0) + B.repeat;
      }
      check(B.kerf_count === B.cuts.length, `${label}: ${B.key} kerf count`);
      check(Math.abs(B.leftover_start_in - pos) < EPS, `${label}: ${B.key} leftover start`);
      check(B.leftover_in >= -EPS, `${label}: ${B.key} negative leftover ${B.leftover_in}`);
      check(Math.abs(B.trim_start_in - (B.stock_length_in - B.trim_in)) < EPS, `${label}: ${B.key} trim start`);
      check(Math.abs(B.leftover_start_in + B.leftover_in - B.trim_start_in) < EPS, `${label}: ${B.key} leftover+trim != stock`);
      check(pos <= B.stock_length_in + EPS, `${label}: ${B.key} exceeds stock length`);
      const ltype = B.leftover_in >= G.min_remnant_in - EPS ? 'remnant' : B.leftover_in > EPS ? 'scrap' : 'none';
      check(ltype === B.leftover_type, `${label}: ${B.key} leftover type ${B.leftover_type} vs ${ltype}`);
      // 3. bundle groups are identical-pattern stacks
      if (B.bundle.mode === 'bundle') {
        check(B.repeat === B.bundle.bundles * B.bundle.bars_per_bundle, `${label}: ${B.key} bundle bars ${B.repeat}`);
        check(B.source.type === 'new', `${label}: bundle on remnant`);
      }
    }
    // lower bounds
    check(G.stats.gap_loose >= 0 && G.stats.gap_all >= 0, `${label}: ${G.key} below lower bound?!`);
    // keys unique
    const keys = G.barGroups.map((b) => b.key);
    check(new Set(keys).size === keys.length, `${label}: ${G.key} duplicate bar group keys`);
  }
  for (const L of res.lines) if (L.status === 'ok') check((cutByRef[L.ref] || 0) === L.cut_total, `${label}: ${L.ref} drawn ${cutByRef[L.ref]} != cut_total ${L.cut_total}`);
  // bundle decisions -> bar groups
  for (const d of res.bundleDecisions) {
    if (!d.bundles) continue;
    const G = res.groups.find((g) => g.refs.includes(d.ref));
    const bgs = G.barGroups.filter((b) => b.bundle.mode === 'bundle' && b.bundle.line_ref === d.ref && !b.locked);
    check(bgs.length >= 1 && bgs.reduce((a, b) => a + b.repeat, 0) === d.bundle_bars, `${label}: bundle groups for ${d.ref}`);
    const sigs = new Set(bgs.map((b) => b.cuts.filter((c) => !c.fill).map((c) => c.ref + '@' + c.length_in).join(',')));
    check(sigs.size === 1, `${label}: bundle ${d.ref} has non-identical base patterns`);
  }
  // overproduction reconciles
  const opBatch = res.overproduction.filter((o) => o.in_batch).reduce((a, o) => a + o.extra_qty, 0);
  const exSum = res.lines.reduce((a, L) => a + (L.status === 'ok' ? L.extra_total : 0), 0);
  check(opBatch === exSum, `${label}: overproduction ${opBatch} != line extras ${exSum}`);
  // mass balance by length (kg_per_m based)
  for (const G of res.groups) {
    if (G.status !== 'ok') continue;
    const k = G.kpi, kgIn = G.kg_per_m / 39.3701;
    let stockLen = 0;
    for (const B of G.barGroups) stockLen += B.stock_length_in * B.repeat;
    const bal = k.pieces_kg + k.kerf_kg + k.trim_kg + k.scrap_kg + k.remnant_kg_created;
    check(Math.abs(bal - stockLen * kgIn) < 0.05 + 0.002 * G.barGroups.length, `${label}: ${G.key} mass balance ${bal} vs ${stockLen * kgIn}`);
  }
}

// ---------------------------------------------------------------- run 1: defaults
console.log('NestEngine', NestEngine.version, '— real data, default input');
const input = makeInput(data);
const res = NestEngine.run(clone(input));
checkResult(res, 'default');
const res2 = NestEngine.run(clone(input));
check(JSON.stringify(strip(res)) === JSON.stringify(strip(res2)), 'two runs differ (determinism)');
try { assert.deepStrictEqual(strip(res), strip(res2)); } catch (e) { check(false, 'deepStrictEqual failed'); }
// timing (warm, several runs)
const times = [];
for (let i = 0; i < 5; i++) times.push(NestEngine.run(clone(input)).meta.runtime_ms);
const tMax = Math.max(res.meta.runtime_ms, ...times);
check(tMax < input.settings.time_limit_ms, `runtime ${tMax} ms over budget`);

// ---------------------------------------------------------------- run 2: remnants
const remnants = [
  { id: 'R-0001', stock_code: '200101000', length_in: 150, location: 'A-01-1' },
  { id: 'R-0002', stock_code: '200101000', length_in: 60.5, location: 'A-01-2' },
  { id: 'R-0003', stock_code: '150204000', length_in: 100, location: 'B-02-1' },
  { id: 'R-0004', stock_code: '250201000', length_in: 80, location: 'C-03-1' },
  { id: 'R-0005', stock_code: '200501000', length_in: 10, location: 'A-04-1' },  // too short for anything
  { id: 'R-0006', stock_code: '999999999', length_in: 120, location: 'Z-99-9' }, // no group
];
const resR = NestEngine.run(makeInput(data, { remnants }));
checkResult(resR, 'remnants');
const consumed = new Set(resR.remnantsConsumed.map((r) => r.id));
for (const id of ['R-0001', 'R-0002', 'R-0003', 'R-0004']) check(consumed.has(id), `remnant ${id} not consumed`);
check(!consumed.has('R-0005') && !consumed.has('R-0006'), 'unusable remnants consumed');
check(resR.remnantsUnused.length === 2, 'remnantsUnused should list 2');
check(resR.kpis.total.new_bars <= res.kpis.total.new_bars, 'remnants increased new bars');

// ---------------------------------------------------------------- run 3: fills accept / reject / drop
const sug = res.fills.suggestions;
check(sug.length > 0, 'no fill suggestions on real data');
if (sug.length >= 3) {
  const acc = [sug[0].key, sug[1].key, 'fill:does-not-exist'];
  const rej = [sug[2].key];
  const resF = NestEngine.run(makeInput(data, { overrides: { acceptedFills: acc, rejectedFills: rej } }));
  checkResult(resF, 'fills');
  check(resF.fills.applied.includes(sug[0].key) && resF.fills.applied.includes(sug[1].key), 'accepted fills not applied');
  check(resF.fills.dropped.some((d) => d.key === 'fill:does-not-exist'), 'unknown fill not dropped');
  check(!resF.fills.suggestions.some((s) => s.key === sug[2].key), 'rejected fill suggested again');
  const others = new Set(res.fills.suggestions.map((s) => s.key));
  check(resF.fills.suggestions.every((s) => others.has(s.key)), 'suggestion keys not stable after accepting');
  for (const k of acc.slice(0, 2)) {
    const bg = resF.groups.flatMap((g) => g.barGroups).find((b) => b.fill.applied_key === k);
    const s = sug.find((x) => x.key === k);
    check(bg && bg.cuts.filter((c) => c.fill).length === s.adds.reduce((a, x) => a + x.qty_per_bar, 0), `fill ${k} cuts not on bar`);
    check(bg && Math.abs(bg.leftover_in - s.leftover_after_in) < EPS, `fill ${k} leftover mismatch`);
  }
  const fillOP = resF.overproduction.filter((o) => o.cause === 'fill').reduce((a, o) => a + o.extra_qty, 0);
  const expect = sug[0].adds.concat(sug[1].adds).reduce((a, x) => a + x.qty_total, 0);
  check(fillOP === expect, `fill overproduction ${fillOP} != ${expect}`);
}

// ---------------------------------------------------------------- run 4: bundle override
const okLine = res.bundleDecisions.find((d) => d.reason === 'cover_ok');
if (okLine) {
  const resO = NestEngine.run(makeInput(data, { overrides: { bundle: { [okLine.ref]: 'no_bundle' } } }));
  checkResult(resO, 'override');
  const d = resO.bundleDecisions.find((x) => x.ref === okLine.ref);
  check(d.reason === 'override_no_bundle' && d.bundles === 0, 'override no_bundle ignored');
  const L = resO.lines.find((x) => x.ref === okLine.ref);
  check(L.cut_total === L.required, 'override no_bundle should cut exact qty');
}

// ---------------------------------------------------------------- run 5: blocked group (missing master data)
const inB = makeInput(data); inB.stockItems.find((s) => s.code === '150204000').kg_per_m = null;
const resB = NestEngine.run(inB);
check(resB.groups.find((g) => g.stock_code === '150204000').status === 'blocked', 'missing kg_per_m should block');
check(resB.warnings.some((w) => w.type === 'missing_master_data'), 'missing_master_data warning');

// ---------------------------------------------------------------- run 6: trim sensitivity warnings
const tw = res.warnings.filter((w) => w.type === 'trim_blocks_fit');
const tC8 = tw.find((w) => w.stock_code === '200501000');
check(tC8 && tC8.data.case === 'fewer_per_bar' && tC8.data.pcs_per_bar_now === 1 && tC8.data.pcs_per_bar_zero_trim === 2 &&
  Math.abs(tC8.data.max_trim_in - 0.0652) < EPS && tC8.data.bars_saved > 0, 'CANAL 8 240" trim warning');
const tSP = tw.find((w) => w.data.part_nos.includes('SP-14-00008-240'));
check(tSP && tSP.data.case === 'excluded' && Math.abs(tSP.data.max_trim_in - 0.0326) < EPS, 'excluded 240" trim warning');
if (tC8) { // applying the suggested trim must give the estimated bars
  const inT = makeInput(data); inT.stockItems.find((s) => s.code === '200501000').trim_in = tC8.data.max_trim_in;
  const rT = NestEngine.run(inT);
  checkResult(rT, 'trim');
  check(rT.kpis.byGroup['SIERRA CINTA|200501000'].new_bars === tC8.data.bars_with_max_trim, 'trim estimate mismatch');
  check(!rT.warnings.some((w) => w.type === 'trim_blocks_fit' && w.stock_code === '200501000' && w.data.length_in === 240), 'trim warning persists after fix');
}
if (tSP) {
  const inT = makeInput(data); inT.stockItems.find((s) => s.code === tSP.stock_code).trim_in = tSP.data.max_trim_in;
  const rT = NestEngine.run(inT);
  check(rT.lines.find((l) => l.part_no === 'SP-14-00008-240').status === 'ok', 'excluded line not unblocked by max_trim_in');
}

// ---------------------------------------------------------------- run 7: withoutBundles scenario
const inNB = NestEngine.withoutBundles(input);
check(Object.keys(input.overrides.bundle).length === 0, 'withoutBundles mutated its input');
const resNB = NestEngine.run(inNB);
checkResult(resNB, 'nobundle');
check(resNB.bundleDecisions.every((d) => d.bundles === 0 && d.reason === 'override_no_bundle'), 'withoutBundles left bundles');

// ---------------------------------------------------------------- run 8: locked bar groups
const G3 = res.groups.find((g) => g.key === 'SIERRA CINTA|200101000');
const bBundle = G3.barGroups.find((b) => b.bundle.mode === 'bundle');
const bLoose = G3.barGroups.find((b) => b.bundle.mode === 'loose' && b.source.type === 'new');
const s1 = NestEngine.lockSnapshot(bBundle), s2 = NestEngine.lockSnapshot(bLoose);
const lockedRefs = new Set([...s1.cuts, ...s2.cuts].map((c) => c.ref));
const changed = G3.refs.find((r) => !lockedRefs.has(r));
const bad1 = clone(s2); bad1.key = 'bad-length'; bad1.cuts[0].length_in += 1;
const bad2 = clone(s2); bad2.key = 'bad-group'; bad2.group_key = 'SIERRA CINTA|000000000';
const bad3 = clone(s2); bad3.key = 'bad-fit'; bad3.cuts = bad3.cuts.concat(bad3.cuts, bad3.cuts, bad3.cuts);
const inL = makeInput(data, { overrides: { lockedBars: [s1, s2, bad1, bad2, bad3] } });
const lineL = inL.lines.find((l) => l.ref === changed); lineL.qty += 7; lineL.qty_planned += 7;
const resL = NestEngine.run(clone(inL));
checkResult(resL, 'locks');
check(JSON.stringify(strip(resL)) === JSON.stringify(strip(NestEngine.run(clone(inL)))), 'lock runs not deterministic');
check(resL.locks.applied.join() === [s1.key, s2.key].join(), 'locks not applied: ' + resL.locks.applied.join());
const dr = Object.fromEntries(resL.locks.dropped.map((d) => [d.key, d.reason]));
check(dr['bad-length'] === 'length_changed' && dr['bad-group'] === 'group_not_found' && dr['bad-fit'] === 'does_not_fit', 'invalid locks not dropped: ' + JSON.stringify(dr));
const G3L = resL.groups.find((g) => g.key === G3.key);
for (const [orig, snap] of [[bBundle, s1], [bLoose, s2]]) {
  const b = G3L.barGroups.find((x) => x.key === snap.key);
  check(b && b.locked === true, `locked group ${snap.key} missing/not flagged`);
  if (!b) continue;
  const geo = (x) => JSON.stringify([x.repeat, x.source.type, x.bundle.mode, x.stock_length_in, x.leftover_in,
    x.cuts.map((c) => [c.ref, c.length_in, c.start_in, c.kind])]);
  check(geo(b) === geo(orig), `locked group ${snap.key} changed`);
}
const Lc = resL.lines.find((l) => l.ref === changed);
check(Lc.cut_total >= Lc.required && Lc.required === lineL.qty, 'changed line qty not met');
// remnant lock: lock a remnant bar group; re-run without that remnant -> dropped
const remBG = resR.groups.flatMap((g) => g.barGroups).find((b) => b.source.type === 'remnant');
const sR = NestEngine.lockSnapshot(remBG);
const resRL = NestEngine.run(makeInput(data, { remnants, overrides: { lockedBars: [sR] } }));
checkResult(resRL, 'remlock');
check(resRL.locks.applied[0] === sR.key && resRL.remnantsConsumed.filter((r) => r.id === sR.source.remnant_id).length === 1, 'remnant lock not applied once');
const resRL2 = NestEngine.run(makeInput(data, { remnants: remnants.filter((r) => r.id !== sR.source.remnant_id), overrides: { lockedBars: [sR] } }));
check(resRL2.locks.dropped[0] && resRL2.locks.dropped[0].reason === 'remnant_not_available', 'missing remnant lock not dropped');
checkResult(resRL2, 'remlock2');

// ---------------------------------------------------------------- summary
const pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
console.log('\nPer machine (default input):');
console.log(pad('machine', 14) + lp('lines', 6) + lp('groups', 7) + lp('bars', 6) + lp('planned kg', 12) + lp('theor kg', 11) + lp('yield%', 8) + lp('scrap kg', 10) + lp('rem.new', 8) + lp('odoo kg', 10));
for (const [m, k] of Object.entries(res.kpis.byMachine)) {
  const ng = res.groups.filter((g) => g.machine === m && g.status === 'ok').length;
  console.log(pad(m, 14) + lp(k.lines, 6) + lp(ng, 7) + lp(k.new_bars, 6) + lp(k.planned_kg.toFixed(1), 12) + lp(k.theoretical_kg.toFixed(1), 11) + lp(k.yield_pct, 8) + lp(k.scrap_kg.toFixed(1), 10) + lp(k.remnants_created, 8) + lp((k.odoo_component_kg || 0).toFixed(1), 10));
}
const T = res.kpis.total;
console.log(pad('TOTAL', 14) + lp(T.lines, 6) + lp(res.groups.filter((g) => g.status === 'ok').length, 7) + lp(T.new_bars, 6) + lp(T.planned_kg.toFixed(1), 12) + lp(T.theoretical_kg.toFixed(1), 11) + lp(T.yield_pct, 8) + lp(T.scrap_kg.toFixed(1), 10) + lp(T.remnants_created, 8) + lp((T.odoo_component_kg || 0).toFixed(1), 10));
console.log(`kerf ${T.kerf_kg} kg, trim ${T.trim_kg} kg, remnant created ${T.remnant_kg_created} kg, overproduction ${T.overproduction_pcs} pcs / ${T.overproduction_kg} kg, net yield ${T.net_yield_pct}%`);
console.log(`linear (today) bars ${T.linear_bars} -> ${res.release.reduce((a, r) => a + r.todays_method.linear_bars_ceil, 0)} whole bars if rounded per group`);
const byReason = {};
for (const d of res.bundleDecisions) byReason[d.outcome + '/' + d.reason] = (byReason[d.outcome + '/' + d.reason] || 0) + 1;
console.log('Bundle decisions:', JSON.stringify(byReason));
const gapG = res.groups.filter((g) => g.stats && g.stats.gap_loose > 0);
console.log(`Groups above loose lower bound: ${gapG.length} ${gapG.map((g) => g.key + ' +' + g.stats.gap_loose).join(', ')}`);
console.log(`Fill suggestions: ${res.fills.suggestions.length}; warnings: ${JSON.stringify(res.warnings.reduce((a, w) => (a[w.type] = (a[w.type] || 0) + 1, a), {}))}`);
console.log(`Runtime: first ${res.meta.runtime_ms} ms, max of 6 runs ${tMax} ms; input hash ${res.meta.input_hash}`);
console.log(`Remnant run: consumed ${[...consumed].join(',')}; new bars ${res.kpis.total.new_bars} -> ${resR.kpis.total.new_bars}`);
console.log(`\n${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
