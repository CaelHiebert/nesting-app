/* ==========================================================================
   32-checks.js — data-quality checks (plan §14), computed live from App.state.

   CONTRACT
     App.dq.run() -> [{ id, sev:'blocker'|'error'|'warning'|'info', blocks:'nesting'|'lines'|'no',
                        count (open findings), total (incl. resolved), rows:[…], resolved:[…] }]
     App.dq.summary() -> { blocker, error, warning, info, heldLines, open }
     App.dq.suggestMachine(line) -> { machine, n, of } | null   (majority machine of the same bar product)
   Titles/descriptions/columns live in views/40-data-quality.js (keys 'dq.<id>.title' / '.desc').
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  function suggestMachine(line) {
    const others = App.sel.lines().filter((l) => l.stock_code === line.stock_code && l.raw_machine);
    if (!others.length) {
      const si = App.idx.stockByCode[line.stock_code];
      if (si && si.machines && si.machines.length) return { machine: si.machines[0], n: 0, of: 0 };
      return null;
    }
    const c = App.util.countBy(others, (l) => l.raw_machine);
    const best = Object.keys(c).sort((a, b) => c[b] - c[a])[0];
    return { machine: best, n: c[best], of: others.length };
  }

  function run() {
    const s = App.state;
    const L = App.sel.lines();
    const out = [];
    const add = (id, sev, blocks, rows, resolved) => out.push({ id, sev, blocks, rows, resolved: resolved || [], count: rows.length, total: rows.length + (resolved ? resolved.length : 0) });
    const si = (code) => App.sel.stockItem(code);

    // 1. lines without a cutting machine (only SOLDADURA in "Nombre de Operaciones")
    const noMach = L.filter((l) => !l.raw_machine);
    add('no_machine', 'blocker', 'lines', noMach.filter((l) => !l.machine), noMach.filter((l) => l.machine));

    // 2. piece longer than the usable bar (bar length − trim)
    add('too_long', 'error', 'lines', L.filter((l) => { const it = si(l.stock_code); return it && l.length_in > it.bar_length_in - it.trim_in; }));

    // 3. master data missing for a bar product used in the batch -> blocks that bar product
    const usedCodes = new Set(L.map((l) => l.stock_code));
    add('master_missing', 'blocker', 'nesting', s.master.stockItems.filter((it) => usedCodes.has(it.code) &&
      (!(it.kg_per_m > 0) || !(it.bar_length_in > 0) || !(it.bars_per_bundle > 0) || it.min_remnant_in == null || it.trim_in == null)));

    // 4. missing C.D.A.
    add('missing_cda', 'warning', 'no', L.filter((l) => !l.cda));

    // 5. quantity far above demand
    const mwc = s.settings.max_weeks_cover;
    add('over_demand', 'warning', 'no', L.filter((l) => l.weekly_demand > 0 && App.sel.weeksCover(l) > mwc)
      .sort((a, b) => App.sel.weeksCover(b) - App.sel.weeksCover(a)));

    // 6. bar shortage vs on-hand (lower bound: total length / bar length, no kerf/trim)
    const need = {};
    for (const l of L) if (l.machine || !l.raw_machine) need[l.stock_code] = (need[l.stock_code] || 0) + l.length_in * (l.qty_planned != null ? l.qty_planned : l.qty);
    const short = [];
    for (const code in need) {
      const it = si(code);
      if (!it || it.on_hand_bars == null) continue;
      const bars = need[code] / it.bar_length_in;
      if (bars > it.on_hand_bars) short.push({ code, name: it.name, bars_needed: bars, on_hand_bars: it.on_hand_bars, on_hand_kg: it.on_hand_kg, gap: bars - it.on_hand_bars, incoming_kg: it.incoming_kg });
    }
    short.sort((a, b) => b.gap - a.gap);
    add('shortage', 'warning', 'no', short);

    // 7. one profile text mapped to two bar products
    const byProf = App.util.groupBy(L, (l) => l.profile_desc);
    const two = [];
    for (const [prof, ls] of byProf) {
      const codes = Array.from(new Set(ls.map((l) => l.stock_code)));
      if (codes.length > 1) two.push({ profile: prof, codes, lines: ls });
    }
    add('profile_two', 'warning', 'no', two);

    // 8. Odoo component kg vs theoretical (> ±15 %)
    add('kg_outlier', 'warning', 'no', L.filter((l) => l.theoretical_kg > 0 && Math.abs(l.component_kg / l.theoretical_kg - 1) > 0.15)
      .sort((a, b) => Math.abs(b.component_kg / b.theoretical_kg - 1) - Math.abs(a.component_kg / a.theoretical_kg - 1)));

    // 9. assumed master data (placeholders still in use)
    const assumed = [];
    for (const it of s.master.stockItems) {
      if (!usedCodes.has(it.code)) continue;
      const f = Object.keys(it.assumed).filter((k) => it.assumed[k]);
      if (f.length) assumed.push({ kind: 'stock', code: it.code, name: it.name, fields: f });
    }
    for (const m of s.master.machines) if (m.assumed.kerf_in) assumed.push({ kind: 'machine', code: m.id, name: m.id, fields: ['kerf_in'] });
    for (const k of Object.keys(s.settings.assumed)) if (s.settings.assumed[k]) assumed.push({ kind: 'setting', code: k, name: k, fields: [k] });
    add('assumed', 'warning', 'no', assumed);

    // 10. raw stock not loaded
    add('stock_not_loaded', 'info', 'no', s.master.stockItems.filter((it) => usedCodes.has(it.code) && it.on_hand_kg == null));

    // 11. no demand history -> cut exact, never bundle
    add('no_demand', 'info', 'no', L.filter((l) => !(l.weekly_demand > 0)));

    // 12. alias names for the same bar product
    add('aliases', 'info', 'no', s.master.stockItems.filter((it) => usedCodes.has(it.code) && it.profile_descs.length > 1));

    // 13. lines not matched to a WO in the source dump
    add('no_wo', 'info', 'no', L.filter((l) => !l.work_order));

    // 14. length written as a fraction in the Excel (parsed correctly; for the record)
    const frac = [];
    const ex = App.DATA.excel;
    if (ex) for (const r of ex.rows) { const m = /\sX\s+(\d+\s+\d+\/\d+)\s*$/.exec(r[0] || ''); if (m) frac.push({ ref: r[2], name: r[0], raw: m[1], line: L.find((l) => l.ref === r[2]) }); }
    add('fraction', 'info', 'no', frac);

    return out;
  }

  function summary() {
    const res = run();
    const o = { blocker: 0, error: 0, warning: 0, info: 0, heldLines: App.sel.heldLines().length, open: 0 };
    for (const c of res) if (c.count) { o[c.sev] += 1; o.open += 1; }
    return o;
  }

  App.dq = { run, summary, suggestMachine };
})();
