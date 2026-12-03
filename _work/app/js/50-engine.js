/* =============================================================================
 * 50-engine.js  —  Metalium bar-nesting engine (1D cutting stock)    v1.0.0
 * Pure, synchronous, deterministic, no DOM, no dependencies.
 * Browser: sets globalThis.NestEngine.   Node: module.exports = NestEngine.
 *
 *   const result = NestEngine.run(input);
 *   NestEngine.fmtIn(65.688)  -> '65 11/16"'   (helper for operator display)
 *   NestEngine.withoutBundles(input) -> input copy, all bundle-capable lines 'no_bundle'
 *   NestEngine.lockSnapshot(result.groups[i].barGroups[j]) -> entry for overrides.lockedBars
 *   NestEngine.version        -> '1.0.0'
 *
 * -----------------------------------------------------------------------------
 * INPUT  (all lengths in inches, kg in kg)
 * -----------------------------------------------------------------------------
 * input = {
 *   lines: [{ ref, part_no, length_in, qty,           // qty = batch qty required
 *             qty_planned?,                            // planner target, default qty
 *             machine, stock_code, cda, op2[], weekly_demand (pcs/week),
 *             on_hand (number | null = not loaded -> 0 + warning),
 *             part_code?, component_kg? }],            // optional pass-through
 *   stockItems: [{ code, name, bar_length_in, kg_per_bar, kg_per_m,
 *                  bars_per_bundle, min_remnant_in, trim_in }],
 *   machines:   [{ id, kerf_in, bundle_capable }],    // array order = output order
 *   parts:      [{ part_no, part_code, length_in, stock_code, machine,
 *                  weekly_demand, on_hand, in_batch, cda, op2 }],  // fill candidates
 *   remnants:   [{ id, stock_code, length_in, location }],         // open remnants
 *   settings:   { max_weeks_cover (3), time_limit_ms (1500) },
 *   overrides:  { bundle: {[ref]: 'bundle'|'no_bundle'},
 *                 acceptedFills: [key], rejectedFills: [key], lockedBars: [] }
 * }
 * Optional line field `component_kg` (Odoo BOM kg for the line) is summed into
 * release[].todays_method.odoo_component_kg (null when no line carries it).
 * Lines whose machine is unknown or whose stock item lacks master data are
 * reported as blocked (group.status = 'blocked'), never silently dropped.
 *
 * -----------------------------------------------------------------------------
 * GEOMETRY / ACCOUNTING  (internally integer units of 0.0001")
 * -----------------------------------------------------------------------------
 * Every stock piece (new bar OR remnant) is laid out from 0 (saw-cut / squared
 * start) to stock_length_in (far end = original mill end):
 *   [piece1][kerf][piece2][kerf]...[pieceN][kerf][ leftover ][ trim ]
 * - usable_in = stock_length_in - trim_in. trim_in is reserved once per stock
 *   piece at its far end. Remnants keep the original mill end, so a remnant used
 *   as stock also reserves trim_in (consistent with how remnants are created).
 * - Every piece consumes exactly ONE kerf (the cut that frees it, placed right
 *   after it). Fit rule: sum(length_in + kerf_in) <= usable_in.
 * - cut.start_in = sum of previous (length + kerf); kerf sits at
 *   [cut.end_in, cut.end_in + kerf_in]. leftover_start_in = after the last kerf,
 *   trim_start_in = stock_length_in - trim_in, leftover_in = trim_start - leftover_start.
 * - The last piece is cut so leftover and trim stay together (plan §3): the
 *   physical end offcut = leftover_in + trim_in.
 * - leftover_in >= min_remnant_in -> leftover_type 'remnant': tagged remnant whose
 *   physical length_in = leftover_in + trim_in (usable later = leftover_in).
 *   0 < leftover_in < min_remnant_in -> 'scrap'; leftover_in == 0 -> 'none'.
 * - Mass balance per bar (kg = kg_per_m x in / 39.3701):
 *   stock = pieces + kerf + trim + scrap + remnant_created, where for 'remnant'
 *   bars the trim travels with the remnant (trim_kg 0, remnant kg includes it)
 *   and for 'scrap'/'none' bars trim_kg = trim. planned_kg uses kg_per_bar for
 *   new bars (release figure) + length x kg/m for remnants consumed.
 * - Piece longer than usable (length + kerf > bar usable) -> line excluded,
 *   warning 'piece_too_long'.
 *
 * -----------------------------------------------------------------------------
 * BUNDLE RULE (machines with bundle_capable = true, i.e. SIERRA CINTA)
 * -----------------------------------------------------------------------------
 * T = qty_planned (default qty); Q = qty; oh = on_hand ?? 0; wd = weekly_demand
 * pcs_per_bar = floor(usable / (len + kerf)); pcs_per_bundle = pcs_per_bar x bars_per_bundle
 * n_up = ceil(T / pcs_per_bundle); weeks_if_bundle = (oh + n_up*pcs_per_bundle - Q)/wd
 * reason (in priority order; T here = target_after_locks, see LOCKED BARS):
 *   'covered_by_locks'     -> locked bars already cover the target (outcome 'loose')
 *   'override_bundle'      -> n_up bundles          (outcome 'full_bundles')
 *   'override_no_bundle'   -> all loose             (outcome 'loose')
 *   'zero_qty'             -> nothing to cut        (outcome 'loose')
 *   'no_demand'  (wd<=0)   -> exact qty, loose      (outcome 'loose')
 *   'cover_ok'   (weeks_if_bundle <= max_weeks_cover) -> n_up bundles ('full_bundles')
 *   'cover_exceeded_partial' -> floor(T/pcs_per_bundle) bundles + remainder loose
 *                                                    (outcome 'partial_bundles')
 *   'cover_exceeded_loose'   -> < 1 full bundle, all loose (outcome 'loose')
 * A bundle bar group = bundles x bars_per_bundle identical bars. Its leftover is
 * auto-filled with OTHER batch lines of the same group: stage 1 uses only their
 * still-needed pieces (k per bar x all bundle bars <= need, no overproduction);
 * stage 2 then fills what is left (max used length), allowing overproduction
 * while their cover (oh + cut - Q)/wd stays <= max_weeks_cover (wd <= 0: never
 * beyond target) — extras get cause 'bundle_fill'. Lines are bundled in order of
 * length desc, ref asc; a bundle pattern contains only one bundled line's own
 * pieces plus fills (no mixed 2xA + 1xB bundle search).
 * Loose pieces are nested exactly (whole bars) with the rest of the group.
 * Non-bundle machines: bundleDecision = null, exact quantities.
 *
 * -----------------------------------------------------------------------------
 * SOLVER (per group = machine + stock_code)
 * -----------------------------------------------------------------------------
 * 1 bundles (above)  2 open remnants of the stock code, longest first, each
 * filled by a bounded knapsack (max used length) from loose demand; remnants
 * that hold no piece stay unused  3 new bars: best of {sequential heuristic
 * (repeated max-fill knapsack pattern, used as often as demand allows),
 * first-fit-decreasing, best-fit-decreasing} by objective plan §7.2:
 * bars asc, scrap asc, #remnants asc, longest remnant desc, #patterns asc.
 * Search effort is bounded by deterministic node limits (never by the clock),
 * so results are identical run to run; meta.over_time_limit flags slowness.
 *
 * LEFTOVER FILL (plan §7.3): computed on the base plan (accepted fills never
 * change base keys). For each bar group with leftover_in >= min_remnant_in, one
 * suggestion: candidates = input.parts with same stock_code+machine plus the
 * group's batch lines (deduped by part_no), skip weekly_demand <= 0, ranked by
 * weeks_cover_before asc, weekly_demand desc, part_no asc; greedy, each part
 * k per bar limited by fit and by cover <= max_weeks_cover over all bars it
 * applies to. Applies to all bars of the group (bars = repeat); if nothing fits
 * that way for a loose group with repeat > 1, a 1-bar suggestion (group split).
 * Key: 'fill:<barGroupKey>:<part_no>x<k>[+...]:b<bars>' (stable). Accepted keys
 * are applied (pieces flagged fill/overproduction); unknown accepted keys are
 * returned in fills.dropped; rejected keys are not suggested.
 *
 * LOCKED BARS (plan §9): overrides.lockedBars = [LockSnapshot], produced by
 * NestEngine.lockSnapshot(resultBarGroup):
 *   { key, group_key 'MACHINE|stock_code', source: {type 'new'|'remnant', remnant_id},
 *     stock_length_in, repeat, bundle: {mode, bundles, bars_per_bundle, line_ref},
 *     cuts: [{ ref|null, part_no, length_in, kind }] }
 * Locks are validated and placed FIRST, in input order, exactly as given (same
 * key, repeat, cuts, source). Validation -> result.locks.dropped[{key, reason, detail}],
 * reasons: invalid_snapshot, duplicate_key, group_not_found, group_blocked,
 * invalid_repeat, remnant_not_available (missing or already used), stock_length_changed,
 * bundle_not_allowed, no_cuts, line_missing (ref gone / other group / excluded),
 * length_changed, part_missing (ref-null cut not in input.parts), does_not_fit
 * (sum(len+kerf) > stock - trim with current kerf/trim). Applied: the remnant is
 * taken from the pool, the pieces count for their lines (line.cut.locked) before
 * anything else; bundle decisions then run on target_after_locks = max(0, target -
 * locked) (reason 'covered_by_locks' if 0); the rest nests normally. Pieces beyond a
 * line's target on locked bars are overproduction cause 'locked'; ref-null pieces
 * (non-batch fill parts) too. Locked groups get locked: true, keep their key, come
 * first in their cut-order class, and get no fill suggestions.
 * NOT IMPLEMENTED: swapping a specific remnant onto a bar (lock a remnant bar instead).
 *
 * TRIM SENSITIVITY: per group and distinct piece length, if floor(bar/(len+kerf))
 * > floor((bar-trim)/(len+kerf)) a warning 'trim_blocks_fit' is emitted with
 * data = { case 'fewer_per_bar'|'excluded', stock_code, stock_name, refs[], part_nos[],
 *   length_in, qty, bar_length_in, kerf_in, trim_in, pcs_per_bar_now,
 *   pcs_per_bar_zero_trim, max_trim_in (= bar - (now+1)*(len+kerf): largest trim that
 *   gives one more piece per bar), pcs_per_bar_at_max_trim, bars_now (group new bars),
 *   bars_with_max_trim (group re-nested alone with trim = max_trim_in), bars_saved
 *   (= bars_now - bars_with_max_trim; negative for 'excluded' because the unblocked
 *   pieces then need bars), pieces_unblocked }. severity 'warn' if excluded or
 *   bars_saved > 0, else 'info'. Affected lines get flag 'trim_blocks_fit'.
 *
 * SCENARIO: NestEngine.withoutBundles(input) -> deep copy of input with every line
 * on a bundle_capable machine set to overrides.bundle[ref] = 'no_bundle'.
 *
 * -----------------------------------------------------------------------------
 * RESULT   (lengths in inches rounded to 4 dp, kg to 3 dp, weeks to 2 dp)
 * -----------------------------------------------------------------------------
 * result = {
 *  ok: boolean,                     // false if any group blocked or line excluded
 *  meta: { engine_version, runtime_ms, input_hash, over_time_limit,
 *          settings: {max_weeks_cover, time_limit_ms}, solver_notes: [string],
 *          counts: {lines_in, lines_nested, lines_excluded, lines_blocked, groups,
 *                   groups_blocked, bar_groups, new_bars, remnants_supplied,
 *                   locks_applied, locks_dropped} },
 *  locks: { applied: [key], dropped: [{key, reason, detail}] },
 *  groups: [Group],                 // cut order: machine (input order) -> stock_code asc
 *  lines: [LineResult],             // input order
 *  bundleDecisions: [BundleDecision], // one per bundle-capable line (same objects as lines[].bundle)
 *  fills: { suggestions: [Fill], applied: [key], dropped: [{key, reason}], rejected: [key] },
 *  remnantsCreated: [{ machine, stock_code, stock_name, length_in (physical, incl trim),
 *          usable_in, count, source_bar_key, source_type 'new'|'remnant',
 *          source_remnant_id, kg_each, kg_total }],
 *  remnantsConsumed: [{ id, stock_code, length_in, location, machine, bar_group_key, kg }],
 *  remnantsUnused: [{ id, stock_code, length_in, location, reason }],
 *  scrap: [{ machine, stock_code, bar_group_key, length_in (per bar, excl trim),
 *          count, kg_total }],
 *  release: [Release],              // one per non-blocked group, same order as groups
 *  kpis: { total: K, byMachine: {[machine]: K}, byStock: {[stock_code]: K},
 *          byGroup: {[group.key]: K} },
 *  overproduction: [{ part_no, part_code, ref|null, in_batch, machine, stock_code,
 *          length_in, extra_qty, cause 'planner'|'locked'|'bundle_rounding'|'bundle_fill'|'fill',
 *          kg }],
 *  warnings: [{ type, severity 'error'|'warn'|'info', message, ref?, part_no?,
 *          machine?, stock_code?, data? }]
 *     types: piece_too_long (line excluded), missing_master_data (group blocked),
 *            unknown_machine (group blocked), qty_above_demand, no_demand_history,
 *            on_hand_not_loaded (one aggregated, data.refs), planned_below_required,
 *            remnant_unknown_stock, fill_cover_exceeded, trim_blocks_fit (see above)
 * }
 * Group = { key 'MACHINE|stock_code', machine, stock_code, stock_name, status 'ok'|'blocked',
 *   blocked_reason, bar_length_in, usable_in, kg_per_m, kg_per_bar, kerf_in, trim_in,
 *   min_remnant_in, bars_per_bundle, refs[], excluded_refs[],
 *   barGroups: [BarGroup] (cut order: remnants, bundle groups, loose groups;
 *     locked groups first within each class),
 *   stats: { new_bars, bundle_bars, loose_new_bars, remnants_used, distinct_patterns,
 *     strategy 'shp'|'ffd'|'bfd'|null, strategies:{name: {bars, scrap_in, remnants}},
 *     lower_bound_loose (valid bound = max of volume ceil(sum(len+kerf)/usable),
 *     Martello-Toth L2, and max_s ceil(#pieces>=s / floor(usable/s)), for the
 *     loose pieces on new bars), gap_loose, lower_bound_all (same bound for all
 *     pieces cut on new bars), gap_all }, kpi: K }
 * BarGroup = { key (stable), seq (global cut order 1..N), machine, stock_code,
 *   source: { type 'new'|'remnant', remnant_id, location }, stock_length_in, usable_in,
 *   repeat (identical bars), bundle: { mode 'bundle'|'loose', bundles, bars_per_bundle,
 *   line_ref }, pieces_per_bar,
 *   cuts: [{ i, ref|null, part_no, part_code, length_in, start_in, end_in, cda, op2[],
 *            kind 'batch'|'bundle_fill'|'fill', fill (bool), overproduction (bool) }]
 *     (longest first; overproduction = this bar group produces extras of that part),
 *   kerf_in, kerf_count, kerf_total_in, used_in (sum piece lengths), leftover_start_in,
 *   leftover_in, leftover_type 'remnant'|'scrap'|'none', trim_in, trim_start_in,
 *   end_offcut_in (leftover+trim), extras: [{ref, part_no, qty, cause}],
 *   fill: { suggestion_key|null, applied_key|null, base_key|null (pre-fill key) },
 *   kg: { stock_each, pieces_each, kerf_each, trim_each, scrap_each, remnant_each,
 *         stock_total },    // *_each per bar; stock_each for new bars = kg_per_bar
 *   locked (bool: placed from overrides.lockedBars, key = lock key) }
 * LineResult = { ref, part_no, part_code, machine, stock_code, length_in, status
 *   'ok'|'excluded'|'blocked', required (qty), planned (target), cut_total,
 *   cut: { bundle, bundle_fill, loose, fill, locked }, extra_total,
 *   extra: { planner, bundle_rounding, bundle_fill, fill, locked }, shortfall,
 *   weekly_demand, on_hand, on_hand_loaded, weeks_cover_after (null if wd<=0),
 *   bundle: BundleDecision|null, flags: [warning types for this line] }
 * BundleDecision = { ref, part_no, pcs_per_bar, bars_per_bundle, pcs_per_bundle, qty,
 *   target, locked_pieces, target_after_locks (n_up/full_bundles_fit/loose_pieces use
 *   this; weeks include locked pieces), on_hand, on_hand_loaded, weekly_demand, max_weeks_cover, n_up,
 *   pcs_if_bundle, extra_if_bundle, weeks_if_bundle, full_bundles_fit (floor),
 *   override ('bundle'|'no_bundle'|null), outcome 'full_bundles'|'partial_bundles'|'loose',
 *   reason (see above), bundles, bundle_bars, bundle_pieces, loose_pieces,
 *   weeks_cover_after_decision, explanation (English sentence) }
 * Fill = { key, status 'suggested'|'accepted', bar_group_key, machine, stock_code,
 *   bars, adds: [{ part_no, part_code, ref|null, in_batch, length_in, qty_per_bar,
 *   qty_total, weekly_demand, on_hand, weeks_cover_before, weeks_cover_after }],
 *   leftover_before_in, leftover_after_in, leftover_type_before, leftover_type_after,
 *   added_kg }
 * Release = { machine, stock_code, stock_name, bar_length_in, kg_per_bar, new_bars,
 *   bars_per_bundle, bundle_mode_bundles, bundle_mode_bars, loose_cut_bars,
 *   warehouse_full_bundles (floor(new_bars/bars_per_bundle)), warehouse_loose_bars,
 *   new_bar_kg, remnants: [{id, length_in, location, kg}], remnant_kg, planned_kg,
 *   theoretical_kg, todays_method: { linear_bars (sum len*qty/bar len), linear_bars_ceil,
 *   linear_kg, odoo_component_kg|null }, savings_vs_odoo_kg|null }
 * K (KPI) = { lines, pieces_required, pieces_cut, new_bars, bundle_bars, remnants_used,
 *   remnants_created, theoretical_kg, planned_kg, new_bar_kg, remnant_kg_consumed,
 *   pieces_kg, kerf_kg, trim_kg, scrap_kg, remnant_kg_created, overproduction_pcs,
 *   overproduction_kg, yield_pct (theoretical/planned*100),
 *   net_yield_pct (theoretical/(planned-remnant_created)*100), linear_bars, linear_kg,
 *   odoo_component_kg|null }
 * ========================================================================== */
;(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NestEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ENGINE_VERSION = '1.0.0';
  var U = 10000;                 // integer units per inch
  var IN_PER_M = 39.3701;
  var KNAP_NODE_LIMIT = 30000;   // deterministic search budget per knapsack call

  // ---------------------------------------------------------------- helpers
  function toU(x) { return Math.round(Number(x) * U); }
  function fromU(u) { return Math.round(u) / U; }
  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function r3(x) { return x == null || !isFinite(x) ? null : Math.round(x * 1000) / 1000; }
  function num(x, d) { var n = Number(x); return x == null || x === '' || !isFinite(n) ? d : n; }
  function isNum(x) { return x != null && x !== '' && isFinite(Number(x)); }
  function cmpStr(a, b) { a = String(a); b = String(b); return a < b ? -1 : a > b ? 1 : 0; }
  function now() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }
  function canon(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    var ks = Object.keys(v).filter(function (k) { return v[k] !== undefined; }).sort();
    return '{' + ks.map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
  }
  function hash53(str, seed) {   // cyrb53
    var h1 = 0xdeadbeef ^ (seed || 0), h2 = 0x41c6ce57 ^ (seed || 0);
    for (var i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    return ('00000000000000' + n.toString(16)).slice(-14);
  }
  function fmtIn(x, denom) {
    denom = denom || 16;
    if (x == null || !isFinite(x)) return '';
    var neg = x < 0; x = Math.abs(x);
    var whole = Math.floor(x), n = Math.round((x - whole) * denom);
    if (n === denom) { whole += 1; n = 0; }
    var d = denom; while (n && n % 2 === 0 && d % 2 === 0) { n /= 2; d /= 2; }
    return (neg ? '-' : '') + (n ? (whole ? whole + ' ' : '') + n + '/' + d : String(whole)) + '"';
  }

  // Bounded knapsack, maximise used length. items: [{effU, max}] sorted by effU desc.
  // Returns counts[]. Deterministic DFS with bound + node budget.
  function knapsack(items, capU) {
    var n = items.length, counts = new Array(n).fill(0), best = -1, bestCounts = counts.slice();
    var suffix = new Array(n + 1).fill(0), minSuffix = new Array(n + 1).fill(Infinity);
    for (var i = n - 1; i >= 0; i--) {
      suffix[i] = suffix[i + 1] + items[i].effU * items[i].max;
      minSuffix[i] = items[i].max > 0 ? Math.min(minSuffix[i + 1], items[i].effU) : minSuffix[i + 1];
    }
    var nodes = 0, done = false;
    function dfs(k, rem) {
      if (done) return;
      nodes++;
      var filled = capU - rem;
      if (filled > best) { best = filled; bestCounts = counts.slice(); if (rem === 0) { done = true; return; } }
      if (k >= n || rem < minSuffix[k]) return;
      if (filled + Math.min(rem, suffix[k]) <= best) return;
      if (nodes > KNAP_NODE_LIMIT) { done = true; return; }
      var it = items[k], c = Math.min(it.max, Math.floor(rem / it.effU));
      for (; c >= 0; c--) {
        counts[k] = c; dfs(k + 1, rem - c * it.effU);
        if (done) break;
      }
      counts[k] = 0;
    }
    dfs(0, capU);
    return { counts: bestCounts, filled: Math.max(best, 0), nodes: nodes };
  }

  // ---------------------------------------------------------------- packing strategies
  // types: [{effU}] sorted by effU desc (index = type id); demand: counts per type.
  // Each returns bins: [{items:[typeIdx...], used}] (used = sum effU).
  function packSHP(types, demand, capU) {
    var d = demand.slice(), bins = [], guard = 0;
    while (d.some(function (x) { return x > 0; }) && guard++ < 100000) {
      var idx = [], items = [];
      for (var t = 0; t < types.length; t++) if (d[t] > 0) { idx.push(t); items.push({ effU: types[t].effU, max: d[t] }); }
      var res = knapsack(items, capU);
      var times = Infinity, any = false;
      for (var j = 0; j < idx.length; j++) if (res.counts[j] > 0) { any = true; times = Math.min(times, Math.floor(d[idx[j]] / res.counts[j])); }
      if (!any) return null; // a piece does not fit (should not happen: excluded earlier)
      var pat = [];
      for (j = 0; j < idx.length; j++) for (var c = 0; c < res.counts[j]; c++) pat.push(idx[j]);
      for (var r = 0; r < times; r++) bins.push({ items: pat.slice(), used: res.filled });
      for (j = 0; j < idx.length; j++) d[idx[j]] -= times * res.counts[j];
    }
    return bins;
  }
  function packFit(types, demand, capU, bestFit) {
    var bins = [];
    for (var t = 0; t < types.length; t++) {
      var e = types[t].effU;
      for (var q = 0; q < demand[t]; q++) {
        var chosen = -1, bestRem = Infinity;
        for (var b = 0; b < bins.length; b++) {
          var rem = capU - bins[b].used;
          if (rem >= e) {
            if (!bestFit) { chosen = b; break; }
            if (rem - e < bestRem) { bestRem = rem - e; chosen = b; }
          }
        }
        if (chosen < 0) { bins.push({ items: [], used: 0 }); chosen = bins.length - 1; }
        bins[chosen].items.push(t); bins[chosen].used += e;
      }
    }
    return bins;
  }
  function evalBins(bins, capU, minRemU) {
    var scrap = 0, rems = 0, longest = 0, sigs = {};
    bins.forEach(function (b) {
      var left = capU - b.used;
      if (left >= minRemU) { rems++; if (left > longest) longest = left; } else scrap += left;
      sigs[b.items.slice().sort(function (x, y) { return x - y; }).join(',')] = 1;
    });
    return { bars: bins.length, scrapU: scrap, remnants: rems, longestU: longest, patterns: Object.keys(sigs).length };
  }
  function cmpEval(a, b) {
    return (a.bars - b.bars) || (a.scrapU - b.scrapU) || (a.remnants - b.remnants) ||
      (b.longestU - a.longestU) || (a.patterns - b.patterns);
  }
  // Valid lower bound on bars: max of L1 (volume), Martello-Toth L2, and the
  // count bound max_s ceil(#{pieces >= s} / floor(cap/s)).
  function lowerBound(effList, capU) {
    var n = effList.length;
    if (!n) return 0;
    var a = effList.slice().sort(function (x, y) { return y - x; }), sum = 0, i;
    for (i = 0; i < n; i++) sum += a[i];
    var lb = Math.ceil(sum / capU - 1e-9);
    for (i = 0; i < n; i++) if (i === n - 1 || a[i + 1] !== a[i]) lb = Math.max(lb, Math.ceil((i + 1) / Math.floor(capU / a[i])));
    var sizes = [];
    for (i = 0; i < n; i++) if (2 * a[i] <= capU && (i === 0 || a[i] !== a[i - 1])) sizes.push(a[i]);
    sizes.forEach(function (k) {
      var j1 = 0, j2 = 0, s2 = 0, s3 = 0;
      for (var t = 0; t < n; t++) {
        var e = a[t];
        if (e > capU - k) j1++;
        else if (2 * e > capU) { j2++; s2 += e; }
        else if (e >= k) s3 += e;
      }
      lb = Math.max(lb, j1 + j2 + Math.max(0, Math.ceil((s3 - (j2 * capU - s2)) / capU - 1e-9)));
    });
    return lb;
  }

  // ---------------------------------------------------------------- main
  function run(input, opts) {
    var t0 = now();
    input = input || {};
    var S = input.settings || {};
    var settings = { max_weeks_cover: num(S.max_weeks_cover, 3), time_limit_ms: num(S.time_limit_ms, 1500) };
    var MAXW = settings.max_weeks_cover;
    var ov = input.overrides || {};
    var ovBundle = ov.bundle || {};
    var accepted = (ov.acceptedFills || []).map(String);
    var rejected = (ov.rejectedFills || []).map(String);
    var rejectedSet = {}; rejected.forEach(function (k) { rejectedSet[k] = 1; });
    var warnings = [], notes = [];
    function warn(type, severity, message, extra) {
      var w = { type: type, severity: severity, message: message };
      if (extra) Object.keys(extra).forEach(function (k) { if (extra[k] !== undefined) w[k] = extra[k]; });
      warnings.push(w);
      return w;
    }
    var inputHash = hash53(canon({ lines: input.lines, stockItems: input.stockItems, machines: input.machines,
      parts: input.parts, remnants: input.remnants, settings: input.settings, overrides: input.overrides }), 7);

    var machineList = (input.machines || []).map(function (m) {
      return { id: String(m.id), kerf_in: num(m.kerf_in, 0), kerfU: toU(num(m.kerf_in, 0)), bundle_capable: !!m.bundle_capable };
    });
    var machineById = {}; machineList.forEach(function (m, i) { m.order = i; machineById[m.id] = m; });
    var stockByCode = {}; (input.stockItems || []).forEach(function (s) { stockByCode[String(s.code)] = s; });

    // ---- normalise lines
    var lines = (input.lines || []).map(function (l, i) {
      var qty = Math.max(0, Math.round(num(l.qty, 0)));
      var target = isNum(l.qty_planned) ? Math.max(0, Math.round(Number(l.qty_planned))) : qty;
      var ohLoaded = isNum(l.on_hand);
      var L = {
        idx: i, ref: String(l.ref), part_no: l.part_no, part_code: l.part_code == null ? null : l.part_code,
        length_in: num(l.length_in, 0), lenU: toU(num(l.length_in, 0)), qty: qty, target: target,
        machine: l.machine == null ? null : String(l.machine), stock_code: l.stock_code == null ? null : String(l.stock_code),
        cda: l.cda == null ? null : l.cda, op2: Array.isArray(l.op2) ? l.op2.slice() : (l.op2 ? [l.op2] : []),
        wd: num(l.weekly_demand, 0), oh: ohLoaded ? Number(l.on_hand) : 0, ohLoaded: ohLoaded,
        component_kg: isNum(l.component_kg) ? Number(l.component_kg) : null,
        status: 'ok', flags: [], bundle: null,
        own: 0, bf: 0, loose: 0, fill: 0, locked: 0, lockRun: 0, committed: 0
      };
      return L;
    });
    var lineByRef = {};
    lines.forEach(function (L) { lineByRef[L.ref] = L; });
    var ohMissing = [];
    lines.forEach(function (L) {
      if (!L.ohLoaded) { ohMissing.push(L.ref); L.flags.push('on_hand_not_loaded'); }
      if (!(L.wd > 0)) {
        L.flags.push('no_demand_history');
        warn('no_demand_history', 'info', L.part_no + ' (' + L.ref + ') has no demand history: exact quantity, never bundled.',
          { ref: L.ref, part_no: L.part_no, machine: L.machine, stock_code: L.stock_code });
      } else if (L.qty / L.wd > MAXW) {
        L.flags.push('qty_above_demand');
        warn('qty_above_demand', 'warn', L.part_no + ' (' + L.ref + '): batch qty ' + L.qty + ' = ' + r2(L.qty / L.wd) +
          ' weeks of demand (> ' + MAXW + '). Check the Odoo reorder rule.',
          { ref: L.ref, part_no: L.part_no, machine: L.machine, stock_code: L.stock_code, data: { qty: L.qty, weekly_demand: L.wd, weeks: r2(L.qty / L.wd) } });
      }
      if (L.target < L.qty) {
        L.flags.push('planned_below_required');
        warn('planned_below_required', 'warn', L.part_no + ' (' + L.ref + '): planned ' + L.target + ' < required ' + L.qty + ' (needs a reason).',
          { ref: L.ref, part_no: L.part_no });
      }
    });
    if (ohMissing.length) {
      warn('on_hand_not_loaded', 'info', 'Cut-part on-hand stock not loaded for ' + ohMissing.length +
        ' line(s); treated as 0 in cover calculations.', { data: { count: ohMissing.length, refs: ohMissing } });
    }
    notes.push('Remnant swap (force a specific remnant onto a bar) is not implemented; lock a remnant bar group instead.');

    // ---- groups
    var groupMap = {}, groups = [];
    lines.forEach(function (L) {
      var key = L.machine + '|' + L.stock_code;
      var g = groupMap[key];
      if (!g) {
        g = groupMap[key] = { key: key, machine: L.machine, stock_code: L.stock_code, lines: [] };
        groups.push(g);
      }
      g.lines.push(L);
    });
    groups.sort(function (a, b) {
      var ma = machineById[a.machine] ? machineById[a.machine].order : 1e9, mb = machineById[b.machine] ? machineById[b.machine].order : 1e9;
      return (ma - mb) || cmpStr(a.machine, b.machine) || cmpStr(a.stock_code, b.stock_code);
    });

    // remnant pool
    var remnantPool = {}; // stock_code -> [remnant]
    var remnantsUnused = [];
    (input.remnants || []).forEach(function (r) {
      var rem = { id: String(r.id), stock_code: String(r.stock_code), length_in: num(r.length_in, 0), lenU: toU(num(r.length_in, 0)),
        location: r.location == null ? null : r.location, used: false };
      (remnantPool[rem.stock_code] = remnantPool[rem.stock_code] || []).push(rem);
    });
    Object.keys(remnantPool).forEach(function (k) {
      remnantPool[k].sort(function (a, b) { return (b.lenU - a.lenU) || cmpStr(a.id, b.id); });
    });

    // ---- per group setup + validation
    groups.forEach(function (g) {
      var m = machineById[g.machine], s = stockByCode[g.stock_code];
      g.m = m; g.s = s; g.status = 'ok'; g.blocked_reason = null; g.barGroups = []; g.excluded = [];
      if (!m) {
        g.status = 'blocked'; g.blocked_reason = 'Unknown machine "' + g.machine + '".';
        warn('unknown_machine', 'error', g.blocked_reason + ' Group ' + g.key + ' not nested.', { machine: g.machine, stock_code: g.stock_code, data: { refs: g.lines.map(function (l) { return l.ref; }) } });
      } else {
        var missing = [];
        if (!s) missing.push('stock item');
        else {
          if (!(num(s.bar_length_in, 0) > 0)) missing.push('bar_length_in');
          if (!(num(s.kg_per_m, 0) > 0)) missing.push('kg_per_m');
          if (!isNum(s.trim_in) || Number(s.trim_in) < 0) missing.push('trim_in');
          if (!isNum(s.min_remnant_in) || Number(s.min_remnant_in) < 0) missing.push('min_remnant_in');
          if (m.bundle_capable && !(num(s.bars_per_bundle, 0) >= 1)) missing.push('bars_per_bundle');
        }
        if (missing.length) {
          g.status = 'blocked';
          g.blocked_reason = 'Missing master data for stock ' + g.stock_code + ': ' + missing.join(', ') + '.';
          warn('missing_master_data', 'error', g.blocked_reason + ' Group ' + g.key + ' blocked until fixed.',
            { machine: g.machine, stock_code: g.stock_code, data: { missing: missing, refs: g.lines.map(function (l) { return l.ref; }) } });
        }
      }
      if (g.status === 'blocked') {
        g.lines.forEach(function (L) { L.status = 'blocked'; L.flags.push(m ? 'missing_master_data' : 'unknown_machine'); });
        return;
      }
      g.stock_name = s.name == null ? '' : s.name;
      g.barU = toU(s.bar_length_in); g.trimU = toU(s.trim_in); g.capU = g.barU - g.trimU;
      g.minRemU = toU(s.min_remnant_in); g.kerfU = m.kerfU;
      g.kgPerIn = Number(s.kg_per_m) / IN_PER_M;
      g.kg_per_bar = isNum(s.kg_per_bar) && Number(s.kg_per_bar) > 0 ? Number(s.kg_per_bar) : Number(s.kg_per_m) * Number(s.bar_length_in) / IN_PER_M;
      g.bpb = m.bundle_capable ? Math.round(num(s.bars_per_bundle, 0)) : null;
      g.lines.forEach(function (L) {
        L.effU = L.lenU + g.kerfU;
        if (!(L.lenU > 0) || L.effU > g.capU) {
          L.status = 'excluded'; L.flags.push('piece_too_long'); g.excluded.push(L.ref);
          warn('piece_too_long', 'error', L.part_no + ' (' + L.ref + ') ' + L.length_in + '" + kerf ' + fromU(g.kerfU) +
            '" exceeds usable bar ' + fromU(g.capU) + '" (' + fromU(g.barU) + '" - trim ' + fromU(g.trimU) + '"). Line excluded.',
            { ref: L.ref, part_no: L.part_no, machine: g.machine, stock_code: g.stock_code,
              data: { length_in: L.length_in, kerf_in: fromU(g.kerfU), usable_in: fromU(g.capU), bar_length_in: fromU(g.barU) } });
        }
      });
      g.active = g.lines.filter(function (L) { return L.status === 'ok'; });
    });

    function allowedMax(L) { // max total cut allowed by cover rule
      if (!(L.wd > 0)) return L.target;
      return Math.max(L.target, Math.floor(L.qty + MAXW * L.wd - L.oh + 1e-9));
    }
    function need(L) { return Math.max(0, L.target - L.committed); }
    function mkPiece(L, kind) { return { line: L, part: null, lenU: L.lenU, effU: L.effU, kind: kind }; }

    // ---- locked bar groups (placed first, exactly as given; invalid locks dropped)
    var partExtra = {}; // non-batch parts cut as extras (fills / locked fills): part_no -> {c, g, qty}
    var locks = { applied: [], dropped: [] };
    var partsIndex = {};
    (input.parts || []).forEach(function (p) { partsIndex[String(p.machine) + '|' + String(p.stock_code) + '|' + p.part_no] = p; });
    var lockSeen = {};
    (ov.lockedBars || []).forEach(function (lk, li) {
      var key = lk && lk.key != null ? String(lk.key) : 'lock#' + (li + 1);
      function drop(reason, detail) { locks.dropped.push({ key: key, reason: reason, detail: detail == null ? null : detail }); }
      if (!lk || typeof lk !== 'object') return drop('invalid_snapshot');
      if (lockSeen[key]) return drop('duplicate_key');
      var g = groupMap[String(lk.group_key)];
      if (!g) return drop('group_not_found', String(lk.group_key));
      if (g.status !== 'ok') return drop('group_blocked', g.blocked_reason);
      var repeat = Math.round(num(lk.repeat, 0));
      if (!(repeat >= 1)) return drop('invalid_repeat', lk.repeat);
      var src = lk.source || { type: 'new' }, stockU, remnant = null;
      if (src.type === 'remnant') {
        remnant = (remnantPool[g.stock_code] || []).filter(function (r) { return r.id === String(src.remnant_id) && !r.used; })[0] || null;
        if (!remnant) return drop('remnant_not_available', src.remnant_id == null ? null : String(src.remnant_id));
        if (repeat !== 1) return drop('invalid_repeat', repeat);
        stockU = remnant.lenU;
      } else stockU = g.barU;
      if (isNum(lk.stock_length_in) && toU(lk.stock_length_in) !== stockU) return drop('stock_length_changed', { was: Number(lk.stock_length_in), now: fromU(stockU) });
      var b = lk.bundle || {};
      var bundle = b.mode === 'bundle'
        ? { mode: 'bundle', bundles: Math.round(num(b.bundles, 0)), bars_per_bundle: Math.round(num(b.bars_per_bundle, g.bpb || 0)), line_ref: b.line_ref == null ? null : String(b.line_ref) }
        : { mode: 'loose', bundles: 0, bars_per_bundle: g.bpb, line_ref: null };
      if (bundle.mode === 'bundle' && (!g.m.bundle_capable || remnant)) return drop('bundle_not_allowed');
      var cuts = Array.isArray(lk.cuts) ? lk.cuts : [];
      if (!cuts.length) return drop('no_cuts');
      var pieces = [], perLine = [], perPart = [];
      for (var ci = 0; ci < cuts.length; ci++) {
        var c = cuts[ci] || {}, lenU = toU(num(c.length_in, 0));
        var kind = c.kind === 'fill' || c.kind === 'bundle_fill' ? c.kind : 'batch';
        if (c.ref != null) {
          var L = lineByRef[String(c.ref)];
          if (!L || L.machine + '|' + L.stock_code !== g.key || L.status !== 'ok') return drop('line_missing', String(c.ref));
          if (L.lenU !== lenU) return drop('length_changed', { ref: L.ref, was: Number(c.length_in), now: L.length_in });
          pieces.push({ line: L, part: null, lenU: lenU, effU: L.effU, kind: kind });
          perLine.push(L);
        } else {
          var p = partsIndex[g.key + '|' + c.part_no];
          if (!p || toU(num(p.length_in, 0)) !== lenU) return drop('part_missing', c.part_no == null ? null : String(c.part_no));
          var pc = { line: null, part_no: p.part_no, part_code: p.part_code == null ? null : p.part_code, lenU: lenU, effU: lenU + g.kerfU,
            cda: p.cda == null ? null : p.cda, op2: Array.isArray(p.op2) ? p.op2.slice() : [] };
          pieces.push({ line: null, part: { part_no: pc.part_no, part_code: pc.part_code, cda: pc.cda, op2: pc.op2 }, lenU: lenU, effU: pc.effU, kind: 'fill' });
          perPart.push(pc);
        }
      }
      var usedU = pieces.reduce(function (a, q) { return a + q.effU; }, 0);
      if (usedU > stockU - g.trimU) return drop('does_not_fit', { used_in: fromU(usedU), usable_in: fromU(stockU - g.trimU) });
      // apply
      lockSeen[key] = 1;
      if (remnant) { remnant.used = true; remnant.machine = g.machine; }
      var extras = [], exByRef = {};
      perLine.forEach(function (L) {
        var before = L.lockRun; L.lockRun += repeat; L.locked += repeat; L.committed += repeat;
        var ex = Math.max(0, L.lockRun - L.target) - Math.max(0, before - L.target);
        if (ex > 0) exByRef[L.ref] = (exByRef[L.ref] || 0) + ex;
      });
      Object.keys(exByRef).sort().forEach(function (ref) {
        extras.push({ ref: ref, part_no: lineByRef[ref].part_no, qty: exByRef[ref], cause: 'locked' });
      });
      var exPart = {};
      perPart.forEach(function (pc) {
        var pe = partExtra[pc.part_no] || (partExtra[pc.part_no] = { c: pc, g: g, qty: 0, byCause: {} });
        pe.qty += repeat; pe.byCause.locked = (pe.byCause.locked || 0) + repeat; exPart[pc.part_no] = (exPart[pc.part_no] || 0) + repeat;
      });
      Object.keys(exPart).sort().forEach(function (pn) { extras.push({ ref: null, part_no: pn, qty: exPart[pn], cause: 'locked' }); });
      g.barGroups.push({
        source: { type: remnant ? 'remnant' : 'new', remnant_id: remnant ? remnant.id : null, location: remnant ? remnant.location : null },
        stockU: stockU, repeat: repeat, remnant: remnant, bundle: bundle, pieces: pieces, extras: extras,
        order: remnant ? 0 : (bundle.mode === 'bundle' ? 1 : 2), locked: true, key: key
      });
      locks.applied.push(key);
    });

    // ---- per group nesting
    groups.forEach(function (g) {
      if (g.status !== 'ok') return;
      var m = g.m;
      var act = g.active.slice().sort(function (a, b) { return (b.effU - a.effU) || cmpStr(a.ref, b.ref); });

      // 1. bundle decisions
      var bundleLines = [];
      act.forEach(function (L) {
        if (!m.bundle_capable) return;
        var ppbar = Math.floor(g.capU / L.effU), bpb = g.bpb, ppb = ppbar * bpb;
        var lockedP = L.locked, T = Math.max(0, L.target - lockedP), Q = L.qty;
        var n_up = ppb > 0 ? Math.ceil(T / ppb) : 0, pcsIf = n_up * ppb;
        var weeksIf = L.wd > 0 ? (L.oh + lockedP + pcsIf - Q) / L.wd : null;
        var nFull = ppb > 0 ? Math.floor(T / ppb) : 0;
        var o = ovBundle[L.ref] === 'bundle' || ovBundle[L.ref] === 'no_bundle' ? ovBundle[L.ref] : null;
        var outcome, reason, bundles = 0;
        if (lockedP > 0 && T <= 0) { outcome = 'loose'; reason = 'covered_by_locks'; }
        else if (o === 'bundle' && T > 0) { outcome = 'full_bundles'; reason = 'override_bundle'; bundles = n_up; }
        else if (o === 'no_bundle') { outcome = 'loose'; reason = 'override_no_bundle'; }
        else if (T <= 0) { outcome = 'loose'; reason = 'zero_qty'; }
        else if (!(L.wd > 0)) { outcome = 'loose'; reason = 'no_demand'; }
        else if (weeksIf <= MAXW + 1e-9) { outcome = 'full_bundles'; reason = 'cover_ok'; bundles = n_up; }
        else if (nFull >= 1) { outcome = 'partial_bundles'; reason = 'cover_exceeded_partial'; bundles = nFull; }
        else { outcome = 'loose'; reason = 'cover_exceeded_loose'; }
        var bPieces = bundles * ppb, loosePieces = Math.max(0, T - bPieces);
        var after = L.wd > 0 ? (L.oh + lockedP + bPieces + loosePieces - Q) / L.wd : null;
        var ex;
        var head = L.part_no + ': ' + ppbar + ' pcs/bar x ' + bpb + ' bars = ' + ppb + ' pcs/bundle; qty ' + T +
          (lockedP ? ' (after ' + lockedP + ' pcs on locked bars)' : '') + '. ';
        switch (reason) {
          case 'covered_by_locks': ex = head + 'Locked bars already cover the planned qty.'; break;
          case 'override_bundle': ex = head + 'Planner forced bundle mode: ' + bundles + ' bundle(s) = ' + bPieces + ' pcs.'; break;
          case 'override_no_bundle': ex = head + 'Planner forced no bundle: exact qty nested bar by bar.'; break;
          case 'zero_qty': ex = head + 'Nothing to cut.'; break;
          case 'no_demand': ex = head + 'No demand history: never bundle, exact qty.'; break;
          case 'cover_ok': ex = head + n_up + ' bundle(s) = ' + pcsIf + ' pcs leaves ' + (pcsIf - Q) + ' extra = ' + r2(weeksIf) +
            ' weeks of cover <= ' + MAXW + ': cut full bundles.'; break;
          case 'cover_exceeded_partial': ex = head + n_up + ' bundle(s) would leave ' + r2(weeksIf) + ' weeks > ' + MAXW + ': cut ' +
            bundles + ' full bundle(s) (' + bPieces + ' pcs) and nest the remaining ' + loosePieces + ' pcs bar by bar.'; break;
          default: ex = head + '1 bundle would leave ' + r2(weeksIf) + ' weeks > ' + MAXW + ' and qty < 1 bundle: nest exact qty bar by bar.';
        }
        L.bundle = {
          ref: L.ref, part_no: L.part_no, pcs_per_bar: ppbar, bars_per_bundle: bpb, pcs_per_bundle: ppb, qty: Q, target: L.target,
          locked_pieces: lockedP, target_after_locks: T,
          on_hand: L.oh, on_hand_loaded: L.ohLoaded, weekly_demand: L.wd, max_weeks_cover: MAXW, n_up: n_up,
          pcs_if_bundle: pcsIf, extra_if_bundle: lockedP + pcsIf - Q, weeks_if_bundle: r2(weeksIf), full_bundles_fit: nFull,
          override: o, outcome: outcome, reason: reason, bundles: bundles, bundle_bars: bundles * bpb,
          bundle_pieces: bPieces, loose_pieces: loosePieces, weeks_cover_after_decision: r2(after), explanation: ex
        };
        if (bundles > 0) { L.own = bPieces; L.committed += bPieces; bundleLines.push(L); }
      });

      // 1b. bundle bar groups (+ fills from other lines)
      bundleLines.forEach(function (X) {
        var bars = X.bundle.bundle_bars, ppbar = X.bundle.pcs_per_bar;
        var pieces = [];
        for (var i = 0; i < ppbar; i++) pieces.push(mkPiece(X, 'batch'));
        var rem = g.capU - ppbar * X.effU;
        var extras = [];
        var ownEx = Math.max(0, X.locked + X.own - X.target) - Math.max(0, X.locked - X.target);
        if (ownEx > 0) extras.push({ ref: X.ref, part_no: X.part_no, qty: ownEx, cause: 'bundle_rounding' });
        function stage(limitFn) {
          var cands = act.filter(function (Y) { return Y !== X && Y.effU <= rem && limitFn(Y) > 0; });
          if (!cands.length) return;
          var items = cands.map(function (Y) { return { effU: Y.effU, max: limitFn(Y) }; });
          var res = knapsack(items, rem);
          cands.forEach(function (Y, j) {
            var k = res.counts[j]; if (!k) return;
            var before = Y.committed, add = k * bars;
            Y.committed += add; Y.bf += add;
            var ex = Math.max(0, Y.committed - Y.target) - Math.max(0, before - Y.target);
            if (ex > 0) extras.push({ ref: Y.ref, part_no: Y.part_no, qty: ex, cause: 'bundle_fill' });
            for (var c = 0; c < k; c++) pieces.push(mkPiece(Y, 'bundle_fill'));
            rem -= k * Y.effU;
          });
        }
        stage(function (Y) { return Math.floor(need(Y) / bars); });
        stage(function (Y) { return Math.floor((allowedMax(Y) - Y.committed) / bars); });
        g.barGroups.push({
          source: { type: 'new', remnant_id: null, location: null }, stockU: g.barU, repeat: bars,
          bundle: { mode: 'bundle', bundles: X.bundle.bundles, bars_per_bundle: g.bpb, line_ref: X.ref },
          pieces: pieces, extras: extras, order: 1
        });
      });

      // 2. loose demand -> remnants first
      act.forEach(function (L) { L.looseNeed = need(L); });
      var pool = (remnantPool[g.stock_code] || []);
      pool.forEach(function (R) {
        if (R.used) return;
        var capR = R.lenU - g.trimU;
        if (capR <= 0) return;
        var cands = act.filter(function (L) { return L.looseNeed > 0 && L.effU <= capR; });
        if (!cands.length) return;
        var res = knapsack(cands.map(function (L) { return { effU: L.effU, max: L.looseNeed }; }), capR);
        if (res.filled <= 0) return;
        var pieces = [];
        cands.forEach(function (L, j) {
          var k = res.counts[j];
          for (var c = 0; c < k; c++) pieces.push(mkPiece(L, 'batch'));
          L.looseNeed -= k; L.loose += k; L.committed += k;
        });
        R.used = true; R.machine = g.machine;
        g.barGroups.push({
          source: { type: 'remnant', remnant_id: R.id, location: R.location }, stockU: R.lenU, repeat: 1, remnant: R,
          bundle: { mode: 'loose', bundles: 0, bars_per_bundle: g.bpb, line_ref: null }, pieces: pieces, extras: [], order: 0
        });
      });

      // 3. new bars for the rest
      var types = act.filter(function (L) { return L.looseNeed > 0; });
      var demand = types.map(function (L) { return L.looseNeed; });
      var stats = { strategy: null, strategies: {} };
      var effList = [];
      types.forEach(function (L) { for (var q = 0; q < L.looseNeed; q++) effList.push(L.effU); });
      if (types.length) {
        var cand = [
          ['shp', packSHP(types, demand, g.capU)],
          ['ffd', packFit(types, demand, g.capU, false)],
          ['bfd', packFit(types, demand, g.capU, true)]
        ].filter(function (c) { return c[1]; });
        var best = null;
        cand.forEach(function (c) {
          var ev = evalBins(c[1], g.capU, g.minRemU);
          stats.strategies[c[0]] = { bars: ev.bars, scrap_in: fromU(ev.scrapU), remnants: ev.remnants, patterns: ev.patterns };
          if (!best || cmpEval(ev, best.ev) < 0) best = { name: c[0], bins: c[1], ev: ev };
        });
        stats.strategy = best.name;
        // group identical bins
        var bySig = {}, order = [];
        best.bins.forEach(function (b) {
          var its = b.items.slice().sort(function (x, y) { return x - y; });
          var sig = its.join(',');
          if (!bySig[sig]) { bySig[sig] = { its: its, repeat: 0 }; order.push(sig); }
          bySig[sig].repeat++;
        });
        order.forEach(function (sig) {
          var e = bySig[sig], pieces = [];
          e.its.forEach(function (t) { pieces.push(mkPiece(types[t], 'batch')); });
          e.its.forEach(function (t) { types[t].loose += e.repeat; types[t].committed += e.repeat; });
          g.barGroups.push({
            source: { type: 'new', remnant_id: null, location: null }, stockU: g.barU, repeat: e.repeat,
            bundle: { mode: 'loose', bundles: 0, bars_per_bundle: g.bpb, line_ref: null }, pieces: pieces, extras: [], order: 2
          });
        });
        types.forEach(function (L) { L.looseNeed = 0; });
      }
      var looseNew = g.barGroups.filter(function (b) { return b.source.type === 'new' && b.bundle.mode === 'loose'; })
        .reduce(function (a, b) { return a + b.repeat; }, 0);
      stats.lower_bound_loose = lowerBound(effList, g.capU);
      stats.gap_loose = looseNew - stats.lower_bound_loose;
      g.stats = stats;
      sortAndKey(g);
    });

    // ---- bar group ordering / keys / geometry
    function pieceCmp(a, b) {
      return (b.lenU - a.lenU) || cmpStr(a.line ? a.line.ref : '~' + a.part.part_no, b.line ? b.line.ref : '~' + b.part.part_no);
    }
    function sigOf(bg) {
      return bg.pieces.map(function (p) { return (p.line ? p.line.ref : 'P:' + p.part.part_no) + '@' + p.lenU + (p.kind === 'fill' ? 'f' : ''); }).join(',');
    }
    function computeKey(g, bg) {
      var src = bg.source.type === 'remnant' ? 'R:' + bg.source.remnant_id : 'new';
      var sig = g.key + '|' + src + '|' + bg.bundle.mode + '|' + (bg.bundle.line_ref || '') + '|' + sigOf(bg);
      return g.machine + '|' + g.stock_code + '|' + src + '|' + bg.bundle.mode + '|' + hash53(sig, 1).slice(-8);
    }
    function sortAndKey(g) {
      g.barGroups.forEach(function (bg) {
        bg.pieces.sort(pieceCmp);
        bg.usedEffU = bg.pieces.reduce(function (a, p) { return a + p.effU; }, 0);
      });
      g.barGroups.sort(function (a, b) {
        if (a.order !== b.order) return a.order - b.order;
        if (!!a.locked !== !!b.locked) return a.locked ? -1 : 1;
        if (a.locked) return 0; // locks keep their input order (stable sort)
        if (a.order === 0) return (b.stockU - a.stockU) || cmpStr(a.source.remnant_id, b.source.remnant_id);
        if (a.order === 1) return 0; // bundle processing order (stable)
        return (b.repeat - a.repeat) || (b.usedEffU - a.usedEffU) || cmpStr(sigOf(a), sigOf(b));
      });
      var seen = {};
      g.barGroups.forEach(function (bg) { if (bg.locked) seen[bg.key] = 1; });
      g.barGroups.forEach(function (bg) {
        if (bg.locked) return;
        var k = computeKey(g, bg), base = k, n = 2;
        while (seen[k]) k = base + '~' + (n++);
        seen[k] = 1; bg.key = k;
      });
    }

    // ---- leftover fill suggestions (on base plan)
    var partsByGroup = {};
    (input.parts || []).forEach(function (p) {
      var k = String(p.machine) + '|' + String(p.stock_code);
      (partsByGroup[k] = partsByGroup[k] || []).push(p);
    });
    var suggestions = [], sugByKey = {};
    function partCut(c) { return c.line ? c.line.committed : (partExtra[c.part_no] ? partExtra[c.part_no].qty : 0); }
    groups.forEach(function (g) {
      if (g.status !== 'ok') return;
      // candidate list
      var cands = [], seenPart = {};
      g.lines.forEach(function (L) {
        if (L.status !== 'ok' || seenPart[L.part_no]) return;
        seenPart[L.part_no] = 1;
        cands.push({ line: L, part_no: L.part_no, part_code: L.part_code, lenU: L.lenU, effU: L.effU, wd: L.wd, oh: L.oh,
          ohLoaded: L.ohLoaded, in_batch: true, cda: L.cda, op2: L.op2 });
      });
      (partsByGroup[g.key] || []).forEach(function (p) {
        if (seenPart[p.part_no]) return;
        var lenU = toU(num(p.length_in, 0));
        if (!(lenU > 0)) return;
        seenPart[p.part_no] = 1;
        cands.push({ line: null, part: p, part_no: p.part_no, part_code: p.part_code == null ? null : p.part_code, lenU: lenU,
          effU: lenU + g.kerfU, wd: num(p.weekly_demand, 0), oh: isNum(p.on_hand) ? Number(p.on_hand) : 0,
          ohLoaded: isNum(p.on_hand), in_batch: false, cda: p.cda == null ? null : p.cda,
          op2: Array.isArray(p.op2) ? p.op2.slice() : [] });
      });
      cands = cands.filter(function (c) { return c.wd > 0 && c.effU <= g.capU; });
      cands.forEach(function (c) {
        var cut = partCut(c), consumed = c.line ? c.line.qty : 0;
        c.coverBefore = (c.oh + cut - consumed) / c.wd;
        c.allowExtra = Math.floor(MAXW * c.wd + consumed - c.oh - cut + 1e-9);
      });
      cands.sort(function (a, b) { return (a.coverBefore - b.coverBefore) || (b.wd - a.wd) || cmpStr(a.part_no, b.part_no); });
      g.fillCands = cands;
      g.barGroups.forEach(function (bg) {
        var left = (bg.stockU - g.trimU) - bg.usedEffU;
        if (left < g.minRemU || bg.locked) return;   // locked bars are kept exactly as locked
        var tries = [bg.repeat];
        if (bg.bundle.mode === 'loose' && bg.repeat > 1) tries.push(1);
        for (var ti = 0; ti < tries.length; ti++) {
          var bars = tries[ti], rem = left, adds = [];
          cands.forEach(function (c) {
            if (c.effU > rem || c.allowExtra < bars) return;
            var k = Math.min(Math.floor(rem / c.effU), Math.floor(c.allowExtra / bars));
            if (k <= 0) return;
            adds.push({ c: c, k: k }); rem -= k * c.effU;
          });
          if (!adds.length) continue;
          var key = 'fill:' + bg.key + ':' + adds.map(function (a) { return a.c.part_no + 'x' + a.k; }).join('+') + ':b' + bars;
          var addedKg = 0;
          var sug = {
            key: key, status: 'suggested', bar_group_key: bg.key, machine: g.machine, stock_code: g.stock_code, bars: bars,
            adds: adds.map(function (a) {
              var tot = a.k * bars; addedKg += tot * fromU(a.c.lenU) * g.kgPerIn;
              var cut = partCut(a.c), consumed = a.c.line ? a.c.line.qty : 0;
              return { part_no: a.c.part_no, part_code: a.c.part_code, ref: a.c.line ? a.c.line.ref : null, in_batch: a.c.in_batch,
                length_in: fromU(a.c.lenU), qty_per_bar: a.k, qty_total: tot, weekly_demand: a.c.wd, on_hand: a.c.ohLoaded ? a.c.oh : null,
                weeks_cover_before: r2(a.c.coverBefore), weeks_cover_after: r2((a.c.oh + cut + tot - consumed) / a.c.wd) };
            }),
            leftover_before_in: fromU(left), leftover_after_in: fromU(rem),
            leftover_type_before: left >= g.minRemU ? 'remnant' : left > 0 ? 'scrap' : 'none',
            leftover_type_after: rem >= g.minRemU ? 'remnant' : rem > 0 ? 'scrap' : 'none',
            added_kg: r3(addedKg), _adds: adds, _bg: bg, _g: g
          };
          bg.suggestion_key = rejectedSet[key] ? null : key;
          if (!rejectedSet[key]) { suggestions.push(sug); sugByKey[key] = sug; }
          break;
        }
      });
    });

    // ---- apply accepted fills
    var applied = [], dropped = [];
    var acceptedSeen = {};
    accepted.forEach(function (key) {
      if (acceptedSeen[key]) return; acceptedSeen[key] = 1;
      var sug = sugByKey[key];
      if (!sug) { dropped.push({ key: key, reason: rejectedSet[key] ? 'rejected' : 'no_matching_bar_group' }); return; }
      var g = sug._g, bg = sug._bg, target = bg;
      if (sug.bars < bg.repeat) {   // split group
        target = { source: bg.source, stockU: bg.stockU, repeat: sug.bars, bundle: bg.bundle, pieces: bg.pieces.slice(),
          extras: [], order: bg.order, remnant: bg.remnant };
        bg.repeat -= sug.bars;
        g.barGroups.splice(g.barGroups.indexOf(bg) + 1, 0, target);
      }
      target.applied_key = key; target.base_key = bg.key;
      sug.status = 'accepted';
      sug._adds.forEach(function (a) {
        var c = a.c, tot = a.k * sug.bars;
        for (var i = 0; i < a.k; i++) {
          target.pieces.push(c.line ? { line: c.line, part: null, lenU: c.lenU, effU: c.effU, kind: 'fill' } :
            { line: null, part: { part_no: c.part_no, part_code: c.part_code, cda: c.cda, op2: c.op2 }, lenU: c.lenU, effU: c.effU, kind: 'fill' });
        }
        target.extras.push({ ref: c.line ? c.line.ref : null, part_no: c.part_no, qty: tot, cause: 'fill' });
        if (c.line) { c.line.fill += tot; c.line.committed += tot; }
        else {
          var pe = partExtra[c.part_no] || (partExtra[c.part_no] = { c: c, g: g, qty: 0, byCause: {} });
          pe.qty += tot; pe.byCause.fill = (pe.byCause.fill || 0) + tot;
        }
      });
      applied.push(key);
    });
    // cover check after all accepted fills
    groups.forEach(function (g) {
      if (g.status !== 'ok') return;
      (g.fillCands || []).forEach(function (c) {
        var cut = c.line ? c.line.committed : (partExtra[c.part_no] ? partExtra[c.part_no].qty : 0);
        var consumed = c.line ? c.line.qty : 0;
        if ((c.line ? c.line.fill : cut) > 0 && (c.oh + cut - consumed) / c.wd > MAXW + 1e-9) {
          warn('fill_cover_exceeded', 'warn', 'Accepted fills give ' + c.part_no + ' ' + r2((c.oh + cut - consumed) / c.wd) +
            ' weeks of cover (> ' + MAXW + ').', { part_no: c.part_no, machine: g.machine, stock_code: g.stock_code });
        }
      });
    });
    if (applied.length) groups.forEach(function (g) {
      if (g.status !== 'ok') return;
      // re-key only groups whose pattern changed; keep order
      var seen = {};
      g.barGroups.forEach(function (bg) { if (bg.locked) seen[bg.key] = 1; });
      g.barGroups.forEach(function (bg) {
        bg.pieces.sort(pieceCmp);
        bg.usedEffU = bg.pieces.reduce(function (a, p) { return a + p.effU; }, 0);
        if (bg.applied_key) { var k = computeKey(g, bg), base = k, n = 2; while (seen[k]) k = base + '~' + (n++); bg.key = k; }
        seen[bg.key] = 1;
      });
    });

    // ---- finalize: geometry, kg, outputs
    function emptyK() {
      return { lines: 0, pieces_required: 0, pieces_cut: 0, new_bars: 0, bundle_bars: 0, remnants_used: 0, remnants_created: 0,
        theoretical_kg: 0, planned_kg: 0, new_bar_kg: 0, remnant_kg_consumed: 0, pieces_kg: 0, kerf_kg: 0, trim_kg: 0,
        scrap_kg: 0, remnant_kg_created: 0, overproduction_pcs: 0, overproduction_kg: 0, yield_pct: null, net_yield_pct: null,
        linear_bars: 0, linear_kg: 0, odoo_component_kg: null };
    }
    function addK(a, b) {
      Object.keys(a).forEach(function (k) {
        if (k === 'yield_pct' || k === 'net_yield_pct') return;
        if (k === 'odoo_component_kg') { if (b[k] != null) a[k] = (a[k] || 0) + b[k]; return; }
        a[k] += b[k];
      });
    }
    function finishK(k) {
      k.yield_pct = k.planned_kg > 0 ? r2(k.theoretical_kg / k.planned_kg * 100) : null;
      var net = k.planned_kg - k.remnant_kg_created;
      k.net_yield_pct = net > 0 ? r2(k.theoretical_kg / net * 100) : null;
      ['theoretical_kg', 'planned_kg', 'new_bar_kg', 'remnant_kg_consumed', 'pieces_kg', 'kerf_kg', 'trim_kg', 'scrap_kg',
        'remnant_kg_created', 'overproduction_kg', 'linear_kg', 'odoo_component_kg'].forEach(function (f) { k[f] = r3(k[f]); });
      k.linear_bars = r3(k.linear_bars);
      return k;
    }

    var outGroups = [], remnantsCreated = [], remnantsConsumed = [], scrapList = [], release = [], overproduction = [];
    var kpiByGroup = {}, seq = 0;
    var totalNewBars = 0, totalBarGroups = 0;
    groups.forEach(function (g) {
      var G = {
        key: g.key, machine: g.machine, stock_code: g.stock_code, stock_name: g.s ? (g.s.name == null ? '' : g.s.name) : null,
        status: g.status, blocked_reason: g.blocked_reason,
        bar_length_in: g.s && isNum(g.s.bar_length_in) ? fromU(toU(g.s.bar_length_in)) : null,
        usable_in: g.status === 'ok' ? fromU(g.capU) : null,
        kg_per_m: g.s && isNum(g.s.kg_per_m) ? Number(g.s.kg_per_m) : null,
        kg_per_bar: g.status === 'ok' ? r3(g.kg_per_bar) : null,
        kerf_in: g.m ? g.m.kerf_in : null, trim_in: g.s && isNum(g.s.trim_in) ? Number(g.s.trim_in) : null,
        min_remnant_in: g.s && isNum(g.s.min_remnant_in) ? Number(g.s.min_remnant_in) : null,
        bars_per_bundle: g.status === 'ok' ? g.bpb : null,
        refs: g.lines.map(function (L) { return L.ref; }), excluded_refs: g.excluded || [],
        barGroups: [], stats: null, kpi: null
      };
      outGroups.push(G);
      if (g.status !== 'ok') return;
      var K = emptyK();
      var kerfIn = fromU(g.kerfU), trimIn = fromU(g.trimU);
      g.barGroups.forEach(function (bg) {
        var pos = 0, cuts = [];
        var overParts = {};
        bg.extras.forEach(function (e) { overParts[e.part_no] = 1; });
        bg.pieces.forEach(function (p, i) {
          var L = p.line;
          cuts.push({
            i: i + 1, ref: L ? L.ref : null, part_no: L ? L.part_no : p.part.part_no, part_code: L ? L.part_code : p.part.part_code,
            length_in: fromU(p.lenU), start_in: fromU(pos), end_in: fromU(pos + p.lenU),
            cda: L ? L.cda : (p.part.cda == null ? null : p.part.cda), op2: L ? L.op2.slice() : (p.part.op2 || []).slice(),
            kind: p.kind, fill: p.kind === 'fill', overproduction: !!overParts[L ? L.part_no : p.part.part_no]
          });
          pos += p.effU;
        });
        var trimStart = bg.stockU - g.trimU, leftU = trimStart - pos;
        var ltype = leftU >= g.minRemU ? 'remnant' : leftU > 0 ? 'scrap' : 'none';
        var usedLenU = bg.pieces.reduce(function (a, p) { return a + p.lenU; }, 0);
        var kerfTotU = bg.pieces.length * g.kerfU;
        var kgIn = function (u) { return fromU(u) * g.kgPerIn; };
        var isNew = bg.source.type === 'new';
        var stockEach = isNew ? g.kg_per_bar : kgIn(bg.stockU);
        var kg = {
          stock_each: r3(stockEach), pieces_each: r3(kgIn(usedLenU)), kerf_each: r3(kgIn(kerfTotU)),
          trim_each: r3(ltype === 'remnant' ? 0 : kgIn(g.trimU)), scrap_each: r3(ltype === 'scrap' ? kgIn(leftU) : 0),
          remnant_each: r3(ltype === 'remnant' ? kgIn(leftU + g.trimU) : 0), stock_total: r3(stockEach * bg.repeat)
        };
        seq++;
        var B = {
          key: bg.key, seq: seq, machine: g.machine, stock_code: g.stock_code, source: bg.source,
          stock_length_in: fromU(bg.stockU), usable_in: fromU(bg.stockU - g.trimU), repeat: bg.repeat, bundle: bg.bundle,
          pieces_per_bar: bg.pieces.length, cuts: cuts, kerf_in: kerfIn, kerf_count: bg.pieces.length, kerf_total_in: fromU(kerfTotU),
          used_in: fromU(usedLenU), leftover_start_in: fromU(pos), leftover_in: fromU(leftU), leftover_type: ltype,
          trim_in: trimIn, trim_start_in: fromU(trimStart), end_offcut_in: fromU(leftU + g.trimU), extras: bg.extras,
          fill: { suggestion_key: bg.applied_key ? null : (bg.suggestion_key || null), applied_key: bg.applied_key || null, base_key: bg.base_key || null },
          kg: kg, locked: !!bg.locked
        };
        G.barGroups.push(B);
        totalBarGroups++;
        // kpis
        var rep = bg.repeat;
        if (isNew) {
          K.new_bars += rep; K.new_bar_kg += g.kg_per_bar * rep; K.planned_kg += g.kg_per_bar * rep;
          if (bg.bundle.mode === 'bundle') K.bundle_bars += rep;
        } else {
          K.remnants_used += 1; K.remnant_kg_consumed += kgIn(bg.stockU); K.planned_kg += kgIn(bg.stockU);
          remnantsConsumed.push({ id: bg.source.remnant_id, stock_code: g.stock_code, length_in: fromU(bg.stockU),
            location: bg.source.location, machine: g.machine, bar_group_key: bg.key, kg: r3(kgIn(bg.stockU)) });
        }
        K.pieces_kg += kgIn(usedLenU) * rep; K.kerf_kg += kgIn(kerfTotU) * rep;
        if (ltype === 'remnant') {
          K.remnants_created += rep; K.remnant_kg_created += kgIn(leftU + g.trimU) * rep;
          remnantsCreated.push({ machine: g.machine, stock_code: g.stock_code, stock_name: G.stock_name,
            length_in: fromU(leftU + g.trimU), usable_in: fromU(leftU), count: rep, source_bar_key: bg.key,
            source_type: bg.source.type, source_remnant_id: bg.source.remnant_id, kg_each: r3(kgIn(leftU + g.trimU)),
            kg_total: r3(kgIn(leftU + g.trimU) * rep) });
        } else {
          K.trim_kg += kgIn(g.trimU) * rep;
          if (ltype === 'scrap') {
            K.scrap_kg += kgIn(leftU) * rep;
            scrapList.push({ machine: g.machine, stock_code: g.stock_code, bar_group_key: bg.key, length_in: fromU(leftU),
              count: rep, kg_total: r3(kgIn(leftU) * rep) });
          }
        }
        if (isNew) totalNewBars += rep;
      });
      // lines in group
      var linBars = 0, linKg = 0, comp = null;
      g.lines.forEach(function (L) {
        if (L.status !== 'ok') return;
        K.lines++; K.pieces_required += L.qty;
        K.theoretical_kg += L.length_in * L.qty * g.kgPerIn;
        var lb = L.length_in * L.qty / fromU(g.barU);
        linBars += lb; linKg += lb * g.kg_per_bar;
        if (L.component_kg != null) comp = (comp || 0) + L.component_kg;
      });
      K.linear_bars = linBars; K.linear_kg = linKg; K.odoo_component_kg = comp;
      g.K = K;
      // stats
      var st = g.stats;
      var allNew = [];
      g.barGroups.forEach(function (bg) {
        if (bg.source.type !== 'new') return;
        for (var r = 0; r < bg.repeat; r++) bg.pieces.forEach(function (p) { allNew.push(p.effU); });
      });
      var patterns = {};
      g.barGroups.forEach(function (bg) { if (bg.source.type === 'new') patterns[bg.key] = 1; });
      G.stats = {
        new_bars: K.new_bars, bundle_bars: K.bundle_bars, loose_new_bars: K.new_bars - K.bundle_bars, remnants_used: K.remnants_used,
        distinct_patterns: Object.keys(patterns).length, strategy: st.strategy, strategies: st.strategies,
        lower_bound_loose: st.lower_bound_loose, gap_loose: st.gap_loose,
        lower_bound_all: lowerBound(allNew, g.capU), gap_all: K.new_bars - lowerBound(allNew, g.capU)
      };
      g.G = G;
    });

    // ---- trim sensitivity: does the trim allowance cost pieces per bar?
    if (!(opts && opts._noTrimAnalysis)) groups.forEach(function (g) {
      if (g.status !== 'ok' || !(g.trimU > 0)) return;
      var byLen = {}, lens = [];
      g.lines.forEach(function (L) {
        if (!(L.lenU > 0) || (L.status !== 'ok' && L.status !== 'excluded')) return;
        var nowN = Math.floor(g.capU / L.effU), zeroN = Math.floor(g.barU / L.effU);
        if (zeroN <= nowN) return;
        if (!byLen[L.lenU]) { byLen[L.lenU] = { lenU: L.lenU, effU: L.effU, nowN: nowN, zeroN: zeroN, lines: [] }; lens.push(L.lenU); }
        byLen[L.lenU].lines.push(L);
      });
      lens.sort(function (a, b) { return b - a; }).forEach(function (lu) {
        var e = byLen[lu];
        var maxTrimU = g.barU - (e.nowN + 1) * e.effU;
        var atN = Math.floor((g.barU - maxTrimU) / e.effU);
        var isExcl = e.lines.some(function (L) { return L.status === 'excluded'; });
        // estimate: re-nest this group alone with trim = max_trim_in
        var subStock = {}; Object.keys(g.s).forEach(function (k) { subStock[k] = g.s[k]; }); subStock.trim_in = fromU(maxTrimU);
        var sub = run({
          lines: (input.lines || []).filter(function (l) { return String(l.machine) + '|' + String(l.stock_code) === g.key; }),
          stockItems: [subStock], machines: input.machines, parts: [],
          remnants: (input.remnants || []).filter(function (r) { return String(r.stock_code) === g.stock_code; }),
          settings: input.settings,
          overrides: { bundle: ovBundle, lockedBars: (ov.lockedBars || []).filter(function (lk) { return lk && String(lk.group_key) === g.key; }) }
        }, { _noTrimAnalysis: true });
        var sg = sub.groups.filter(function (x) { return x.key === g.key; })[0];
        var barsWith = sg && sg.kpi ? sg.kpi.new_bars : null;
        var saved = barsWith == null ? null : g.K.new_bars - barsWith;
        var refs = e.lines.map(function (L) { return L.ref; }), pns = e.lines.map(function (L) { return L.part_no; });
        var qtySum = e.lines.reduce(function (a, L) { return a + L.target; }, 0);
        e.lines.forEach(function (L) { L.flags.push('trim_blocks_fit'); });
        warn('trim_blocks_fit', isExcl || saved > 0 ? 'warn' : 'info',
          (isExcl ? 'Excluded ' : '') + pns.join(', ') + ' (' + fromU(lu) + '"): trim ' + fromU(g.trimU) + '" on ' + g.stock_code + ' ' +
          (isExcl ? 'makes the piece longer than the usable bar' : 'allows only ' + e.nowN + ' pcs/bar') + '; with trim <= ' +
          fromU(maxTrimU) + '" ' + atN + ' pcs/bar fit' + (saved == null ? '.' : isExcl ? ' (group would need ' + barsWith + ' bars, now ' + g.K.new_bars + ' without these pieces).' :
          ' (est. ' + saved + ' bar(s) saved in this batch).'),
          { ref: refs[0], part_no: pns[0], machine: g.machine, stock_code: g.stock_code,
            data: { case: isExcl ? 'excluded' : 'fewer_per_bar', stock_code: g.stock_code, stock_name: g.stock_name,
              refs: refs, part_nos: pns, length_in: fromU(lu), qty: qtySum, bar_length_in: fromU(g.barU), kerf_in: fromU(g.kerfU),
              trim_in: fromU(g.trimU), pcs_per_bar_now: e.nowN, pcs_per_bar_zero_trim: e.zeroN, max_trim_in: fromU(maxTrimU),
              pcs_per_bar_at_max_trim: atN, bars_now: g.K.new_bars, bars_with_max_trim: barsWith, bars_saved: saved,
              pieces_unblocked: isExcl ? qtySum : 0 } });
      });
    });

    // ---- line results + overproduction
    var outLines = lines.map(function (L) {
      var g = groupMap[L.machine + '|' + L.stock_code];
      var ok = L.status === 'ok';
      var cutTotal = ok ? L.locked + L.own + L.bf + L.loose + L.fill : 0;
      var lx = Math.max(0, L.locked - L.target);
      var br = Math.max(0, L.locked + L.own - L.target) - lx;
      var bfx = Math.max(0, L.locked + L.own + L.bf - L.target) - lx - br;
      var ex = ok ? { planner: Math.max(0, L.target - L.qty), bundle_rounding: br, bundle_fill: bfx, fill: L.fill, locked: lx }
        : { planner: 0, bundle_rounding: 0, bundle_fill: 0, fill: 0, locked: 0 };
      var R = {
        ref: L.ref, part_no: L.part_no, part_code: L.part_code, machine: L.machine, stock_code: L.stock_code, length_in: L.length_in,
        status: L.status, required: L.qty, planned: L.target, cut_total: cutTotal,
        cut: { bundle: ok ? L.own : 0, bundle_fill: ok ? L.bf : 0, loose: ok ? L.loose : 0, fill: ok ? L.fill : 0, locked: ok ? L.locked : 0 },
        extra_total: Math.max(0, cutTotal - L.qty), extra: ex, shortfall: Math.max(0, L.qty - cutTotal),
        weekly_demand: L.wd, on_hand: L.ohLoaded ? L.oh : null, on_hand_loaded: L.ohLoaded,
        weeks_cover_after: ok && L.wd > 0 ? r2((L.oh + cutTotal - L.qty) / L.wd) : null,
        bundle: L.bundle, flags: L.flags.slice()
      };
      if (ok && g && g.K) {
        var kgPc = L.length_in * g.kgPerIn;
        g.K.pieces_cut += cutTotal;
        ['planner', 'locked', 'bundle_rounding', 'bundle_fill', 'fill'].forEach(function (cause) {
          if (ex[cause] > 0) {
            overproduction.push({ part_no: L.part_no, part_code: L.part_code, ref: L.ref, in_batch: true, machine: L.machine,
              stock_code: L.stock_code, length_in: L.length_in, extra_qty: ex[cause], cause: cause, kg: r3(ex[cause] * kgPc) });
            g.K.overproduction_pcs += ex[cause]; g.K.overproduction_kg += ex[cause] * kgPc;
          }
        });
      }
      return R;
    });
    Object.keys(partExtra).sort().forEach(function (pn) {
      var pe = partExtra[pn], g = pe.g, kgPc = fromU(pe.c.lenU) * g.kgPerIn;
      ['locked', 'fill'].forEach(function (cause) {
        var q = pe.byCause[cause] || 0;
        if (q > 0) overproduction.push({ part_no: pn, part_code: pe.c.part_code, ref: null, in_batch: false, machine: g.machine,
          stock_code: g.stock_code, length_in: fromU(pe.c.lenU), extra_qty: q, cause: cause, kg: r3(q * kgPc) });
      });
      g.K.overproduction_pcs += pe.qty; g.K.overproduction_kg += pe.qty * kgPc; g.K.pieces_cut += pe.qty;
    });

    // ---- KPIs and release
    var total = emptyK(), byMachine = {}, byStock = {};
    groups.forEach(function (g) {
      if (g.status !== 'ok') return;
      var K = g.K;
      addK(total, K);
      addK(byMachine[g.machine] = byMachine[g.machine] || emptyK(), K);
      addK(byStock[g.stock_code] = byStock[g.stock_code] || emptyK(), K);
      var newBars = K.new_bars, bpb = g.bpb || null;
      var rems = g.barGroups.filter(function (bg) { return bg.source.type === 'remnant'; }).map(function (bg) {
        return { id: bg.source.remnant_id, length_in: fromU(bg.stockU), location: bg.source.location, kg: r3(fromU(bg.stockU) * g.kgPerIn) };
      });
      var bundleGroups = g.barGroups.filter(function (bg) { return bg.bundle.mode === 'bundle'; });
      release.push({
        machine: g.machine, stock_code: g.stock_code, stock_name: g.G.stock_name, bar_length_in: g.G.bar_length_in,
        kg_per_bar: r3(g.kg_per_bar), new_bars: newBars, bars_per_bundle: bpb,
        bundle_mode_bundles: bundleGroups.reduce(function (a, b) { return a + b.bundle.bundles; }, 0),
        bundle_mode_bars: K.bundle_bars, loose_cut_bars: newBars - K.bundle_bars,
        warehouse_full_bundles: bpb ? Math.floor(newBars / bpb) : null,
        warehouse_loose_bars: bpb ? newBars - Math.floor(newBars / bpb) * bpb : newBars,
        new_bar_kg: r3(K.new_bar_kg), remnants: rems, remnant_kg: r3(K.remnant_kg_consumed), planned_kg: r3(K.planned_kg),
        theoretical_kg: r3(K.theoretical_kg),
        todays_method: { linear_bars: r3(K.linear_bars), linear_bars_ceil: Math.ceil(K.linear_bars - 1e-9), linear_kg: r3(K.linear_kg),
          odoo_component_kg: K.odoo_component_kg == null ? null : r3(K.odoo_component_kg) },
        savings_vs_odoo_kg: K.odoo_component_kg == null ? null : r3(K.odoo_component_kg - K.planned_kg)
      });
    });
    groups.forEach(function (g) { if (g.status === 'ok') { g.G.kpi = finishK(JSON.parse(JSON.stringify(g.K))); kpiByGroup[g.key] = g.G.kpi; } });
    Object.keys(byMachine).forEach(function (k) { finishK(byMachine[k]); });
    Object.keys(byStock).forEach(function (k) { finishK(byStock[k]); });
    finishK(total);

    // remnants unused
    Object.keys(remnantPool).sort().forEach(function (code) {
      remnantPool[code].forEach(function (R) {
        if (R.used) return;
        var hasGroup = groups.some(function (g) { return g.status === 'ok' && g.stock_code === code; });
        var reason = hasGroup ? 'no_piece_fits_or_no_loose_demand' : 'no_group_for_stock_code';
        if (!hasGroup) warn('remnant_unknown_stock', 'info', 'Remnant ' + R.id + ' (' + code + ') has no matching group in this batch.', { stock_code: code, data: { id: R.id } });
        remnantsUnused.push({ id: R.id, stock_code: code, length_in: R.length_in, location: R.location, reason: reason });
      });
    });

    var outSug = suggestions.map(function (s) {
      var o = {}; Object.keys(s).forEach(function (k) { if (k[0] !== '_') o[k] = s[k]; }); return o;
    });

    var nested = lines.filter(function (L) { return L.status === 'ok'; }).length;
    var excluded = lines.filter(function (L) { return L.status === 'excluded'; }).length;
    var blocked = lines.filter(function (L) { return L.status === 'blocked'; }).length;
    var runtime = now() - t0;
    if (runtime > settings.time_limit_ms) notes.push('Runtime ' + Math.round(runtime) + ' ms exceeded time_limit_ms ' + settings.time_limit_ms + ' (results unaffected: search uses fixed node limits).');
    notes.push('New bars: best of sequential-heuristic knapsack / FFD / BFD per group; knapsack node limit ' + KNAP_NODE_LIMIT + '.');
    var gapGroups = outGroups.filter(function (G) { return G.stats && G.stats.gap_loose > 0; }).length;
    notes.push(gapGroups + ' group(s) above the trivial lower bound on loose new bars.');

    return {
      ok: excluded === 0 && blocked === 0,
      meta: {
        engine_version: ENGINE_VERSION, runtime_ms: Math.round(runtime * 10) / 10, input_hash: inputHash,
        over_time_limit: runtime > settings.time_limit_ms, settings: settings, solver_notes: notes,
        counts: { lines_in: lines.length, lines_nested: nested, lines_excluded: excluded, lines_blocked: blocked,
          groups: groups.length, groups_blocked: groups.filter(function (g) { return g.status !== 'ok'; }).length,
          bar_groups: totalBarGroups, new_bars: totalNewBars, remnants_supplied: (input.remnants || []).length,
          locks_applied: locks.applied.length, locks_dropped: locks.dropped.length }
      },
      locks: locks,
      groups: outGroups,
      lines: outLines,
      bundleDecisions: lines.filter(function (L) { return L.bundle; }).map(function (L) { return L.bundle; }),
      fills: { suggestions: outSug, applied: applied, dropped: dropped, rejected: rejected.slice() },
      remnantsCreated: remnantsCreated, remnantsConsumed: remnantsConsumed, remnantsUnused: remnantsUnused,
      scrap: scrapList, release: release,
      kpis: { total: total, byMachine: byMachine, byStock: byStock, byGroup: kpiByGroup },
      overproduction: overproduction,
      warnings: warnings
    };
  }

  // Copy of input with every line on a bundle-capable machine forced to 'no_bundle'
  // (scenario "no bundles"; existing overrides for other lines are kept).
  function withoutBundles(input) {
    var c = JSON.parse(JSON.stringify(input || {}));
    var bc = {};
    (c.machines || []).forEach(function (m) { if (m && m.bundle_capable) bc[String(m.id)] = 1; });
    c.overrides = c.overrides || {};
    var b = {}, src = c.overrides.bundle || {};
    Object.keys(src).forEach(function (k) { b[k] = src[k]; });
    (c.lines || []).forEach(function (l) { if (bc[String(l.machine)]) b[String(l.ref)] = 'no_bundle'; });
    c.overrides.bundle = b;
    return c;
  }

  // Lock snapshot of a result BarGroup, for input.overrides.lockedBars.
  function lockSnapshot(bg) {
    return {
      key: bg.key, group_key: bg.machine + '|' + bg.stock_code,
      source: { type: bg.source.type, remnant_id: bg.source.remnant_id == null ? null : bg.source.remnant_id },
      stock_length_in: bg.stock_length_in, repeat: bg.repeat,
      bundle: { mode: bg.bundle.mode, bundles: bg.bundle.bundles, bars_per_bundle: bg.bundle.bars_per_bundle, line_ref: bg.bundle.line_ref },
      cuts: bg.cuts.map(function (c) { return { ref: c.ref, part_no: c.part_no, length_in: c.length_in, kind: c.kind }; })
    };
  }

  return { run: function (input) { return run(input); }, version: ENGINE_VERSION, fmtIn: fmtIn,
    withoutBundles: withoutBundles, lockSnapshot: lockSnapshot };
});
