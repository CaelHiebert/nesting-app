// Builds the default NestEngine input from demo_data.json (the shell/UI mirrors this).
// Usage: const { makeInput, DEFAULT_MACHINES } = require('./make-input.cjs');
//        const input = makeInput(require('../../data/demo_data.json'), { remnants: [...], overrides: {...} });
'use strict';

const DEFAULT_MACHINES = [
  { id: 'SIERRA CINTA', kerf_in: 0.125, bundle_capable: true },
  { id: 'PENDULO', kerf_in: 0.125, bundle_capable: false },
  { id: 'METALERA', kerf_in: 0, bundle_capable: false },
];

// ASSUMED placeholders (editable in the UI): trim, min remnant, bars per bundle.
function stockDefaults(s) {
  const heavy = Number(s.kg_per_m) >= 10;
  return { trim_in: 0.25, min_remnant_in: heavy ? 36 : 24, bars_per_bundle: heavy ? 10 : 20 };
}

function makeInput(data, opts = {}) {
  const cdaByPart = {};
  for (const l of data.batch_lines) if (l.cda != null) cdaByPart[l.part_no] = l.cda;
  return {
    lines: data.batch_lines
      .filter((l) => l.machine) // lines without machine are held by the UI
      .map((l) => ({
        ref: l.ref, part_no: l.part_no, part_code: l.part_code, length_in: l.length_in, qty: l.qty, qty_planned: l.qty,
        machine: l.machine, stock_code: l.stock_code, cda: l.cda, op2: l.op2 || [], weekly_demand: l.weekly_demand,
        on_hand: l.on_hand == null ? null : l.on_hand, // not in demo data -> null (not loaded)
        component_kg: l.component_kg, // optional pass-through: Odoo BOM kg ("today's method")
      })),
    stockItems: data.stock_items.map((s) => ({
      code: s.code, name: s.name, bar_length_in: s.bar_length_in, kg_per_bar: s.kg_per_bar, kg_per_m: s.kg_per_m,
      ...stockDefaults(s),
    })),
    machines: (opts.machines || DEFAULT_MACHINES).map((m) => ({ ...m })),
    parts: data.parts.map((p) => ({
      part_no: p.part_no, part_code: p.part_code, length_in: p.length_in, stock_code: p.stock_code, machine: p.machine,
      weekly_demand: p.weekly_demand, on_hand: p.on_hand, in_batch: p.in_batch,
      cda: cdaByPart[p.part_no] == null ? null : cdaByPart[p.part_no], op2: p.op2 || [],
    })),
    remnants: opts.remnants || [],
    settings: { max_weeks_cover: 3, time_limit_ms: 1500, ...(opts.settings || {}) },
    overrides: { bundle: {}, acceptedFills: [], rejectedFills: [], lockedBars: [], ...(opts.overrides || {}) },
  };
}

module.exports = { makeInput, DEFAULT_MACHINES, stockDefaults };
