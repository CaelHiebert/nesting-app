/* ==========================================================================
   30-store.js — single in-memory state, actions, audit, selectors, engine bridge.
   No persistence: reload or App.resetDemo() restores the start.

   STATE (App.state) — keys
     imported           bool — the Excel import has been done
     batch              null | { wo, mo_date, source_file, imported_at, imported_by, lines[] }
        line: every raw batch_lines field (see App.DATA) plus planner-editable fields:
              qty_planned (default qty), machine (null = held out of nesting),
              raw_machine (as in the Excel), machine_source ('excel'|'assigned'), note
     master.stockItems[]  raw stock item fields + editable: bars_per_bundle, min_remnant_in, trim_in, active
                          + assumed:{field:true} (placeholder, show "assumed") + edited:{field:user}
     master.machines[]    { id, name_en, name_es, kerf_in, bundle_capable, assumed:{kerf_in}, edited:{} }
     master.parts[]       raw parts (677, read-only in v1) + cda (from the batch line when in batch)
     settings           { max_weeks_cover, default_trim_in, remnant_aging_weeks, time_limit_ms,
                          rules:{heavy_kg_per_m, remnant_heavy_in, remnant_light_in, bundle_heavy, bundle_light},
                          assumed:{key:true}, edited:{} }
     overrides          { bundle:{[ref]:'bundle'|'no_bundle'}, acceptedFills:[], rejectedFills:[], lockedBars:[] }
     nest               { result, runNo, runAt, runBy, runtimeMs, stale, error, inputHash, runs:[{runNo,runAt,user,runtimeMs}] }
     status             'draft'|'nested'|'approved'|'released'|'cutting'|'closed'
     remnants[]         { id, stock_code, length_in, location, created_at, source:'sample'|'nest'|'manual',
                          source_batch, source_bar, status:'open'|'used'|'scrapped', sample:bool,
                          used_batch?, used_bar? (set when a cut-plan confirmation consumes it) }
     cutLog[]           { id, at, user, bar_id, machine, status:'done'|'problem', problem, actual_leftover_in, scrap_in, notes }
     audit[]            { id, at (ISO), user, role, table, row, field, old, new, reason }
     role               'planning'|'operator'|'warehouse'|'admin'
     lang               'en'|'es'
     theme              'dark'|'light'

   STORE API
     App.state                         current state (mutate only through the API below)
     App.subscribe(fn) -> unsubscribe  fn(state) after every commit (batched per microtask)
     App.setState(partial)             shallow-merge top-level keys, then commit
     App.mutate(fn)                    fn(state) mutates in place, then commit
     App.audit({table,row,field,old,new,reason})  append to state.audit with user/role/time (no commit)
     App.change(entry, fn)             fn(state) + App.audit(entry) + commit — the normal way to edit
     App.user() / App.userName(role?)
   ACTIONS (all audited where they change plan data)
     App.importBatch()                 App.resetDemo()
     App.setLineField(ref, field, value, reason)     field: 'qty_planned' | 'machine' | 'note'
     App.assignMachine(ref, machine, reason)
     App.setStockItemField(code, field, value, reason)  field: bars_per_bundle | min_remnant_in | trim_in | active
     App.setMachineField(id, field, value, reason)      field: kerf_in | bundle_capable
     App.setSetting(key, value, reason)                 key: max_weeks_cover | default_trim_in | remnant_aging_weeks
     App.setBundleOverride(ref, 'bundle'|'no_bundle'|null, reason)
     App.acceptFill(fill, reason) / App.rejectFill(fill, reason) / App.lockBar(barId, locked, reason)
     App.engineInput()  -> exact engine input object (see brief / 50-engine.js)
     App.runNesting()   -> Promise<{ok, error?}>  calls window.NestEngine.run(input)
     App.setStatus(next, reason) / App.canSetStatus(next) -> bool / App.STATUSES
     App.loadSampleRemnants() / App.addRemnant(r, reason) / App.updateRemnant(id, patch, reason)
     App.logCut(entry)
     App.setRole(r) / App.setLang(l) / App.setTheme(t)
   SELECTORS  App.sel.*  (pure, recomputed on call — cheap at this data size)
     lines() heldLines() nestableLines() line(ref) stockItem(code) machine(id)
     weeksCover(line) -> qty_planned / weekly_demand (null if no demand)
     totals() -> {lines, pieces, theoKg, odooKg, held, byMachine:{id:{lines,pieces,theoKg,odooKg,stock:Set}}}
     isStale() hasEngine() openRemnants()
   Any change that alters App.engineInput() marks nest.stale = true automatically (hash compare).
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;
  const { clone } = App.util;

  const STATUSES = ['draft', 'nested', 'approved', 'released', 'cutting', 'closed'];
  const USERS = { planning: 'planeacion', operator: 'operador.sc', warehouse: 'almacen', admin: 'admin' };
  const MACHINES = [
    { id: 'SIERRA CINTA', name_en: 'Bandsaw', name_es: 'Sierra cinta', kerf_in: 0.125, bundle_capable: true },
    { id: 'PENDULO', name_en: 'Pendulum saw', name_es: 'Péndulo', kerf_in: 0.125, bundle_capable: false },
    { id: 'METALERA', name_en: 'Ironworker', name_es: 'Metalera', kerf_in: 0, bundle_capable: false },
  ];
  const RULES = { heavy_kg_per_m: 10, remnant_heavy_in: 36, remnant_light_in: 24, bundle_heavy: 10, bundle_light: 20 };

  function seedStockItems(settings) {
    return App.DATA.stock_items.map((s) => {
      const heavy = s.kg_per_m >= RULES.heavy_kg_per_m;
      return Object.assign(clone(s), {
        bars_per_bundle: heavy ? RULES.bundle_heavy : RULES.bundle_light,
        min_remnant_in: heavy ? RULES.remnant_heavy_in : RULES.remnant_light_in,
        trim_in: settings.default_trim_in,
        active: true,
        assumed: { bars_per_bundle: true, min_remnant_in: true, trim_in: true },
        edited: {},
      });
    });
  }

  function seedParts() {
    const cdaByPart = {};
    for (const l of App.DATA.batch_lines) cdaByPart[l.part_no] = l.cda;
    return App.DATA.parts.map((p) => Object.assign(clone(p), { cda: cdaByPart[p.part_no] != null ? cdaByPart[p.part_no] : null }));
  }

  function initialState(prev) {
    const settings = {
      max_weeks_cover: 3, default_trim_in: 0.25, remnant_aging_weeks: 4, time_limit_ms: 1500,
      rules: clone(RULES),
      assumed: { max_weeks_cover: true, default_trim_in: true, remnant_aging_weeks: true },
      edited: {},
    };
    return {
      imported: false,
      batch: null,
      master: {
        stockItems: seedStockItems(settings),
        machines: MACHINES.map((m) => Object.assign(clone(m), { assumed: { kerf_in: true }, edited: {} })),
        parts: seedParts(),
      },
      settings,
      overrides: { bundle: {}, acceptedFills: [], rejectedFills: [], lockedBars: [] },
      nest: { result: null, runNo: 0, runAt: null, runBy: null, runtimeMs: null, stale: false, error: null, inputHash: null, runs: [] },
      status: 'draft',
      remnants: [],
      cutLog: [],
      audit: [],
      role: prev ? prev.role : 'planning',
      lang: prev ? prev.lang : 'en',
      theme: prev ? prev.theme : 'dark',
    };
  }

  // ---------------- core store ----------------
  App.state = initialState();
  const subs = new Set();
  let scheduled = false;
  function commit() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      checkStale();
      for (const fn of Array.from(subs)) {
        try { fn(App.state); } catch (e) { console.error('subscriber failed', e); }
      }
    });
  }
  App.commit = commit;
  App.subscribe = function (fn) { subs.add(fn); return () => subs.delete(fn); };
  App.setState = function (partial) { Object.assign(App.state, partial); commit(); };
  App.mutate = function (fn) { fn(App.state); commit(); };

  App.user = function () { return USERS[App.state.role] || 'planeacion'; };
  App.userName = function (role) { return USERS[role || App.state.role]; };
  App.USERS = USERS;

  let auditSeq = 0;
  App.audit = function (e) {
    const entry = {
      id: ++auditSeq,
      at: new Date().toISOString(),
      user: App.user(),
      role: App.state.role,
      table: e.table, row: e.row == null ? '' : String(e.row), field: e.field || '',
      old: e.old === undefined ? null : e.old, new: e.new === undefined ? null : e.new,
      reason: e.reason || '',
    };
    App.state.audit.push(entry);
    return entry;
  };
  App.change = function (entry, fn) {
    if (fn) fn(App.state);
    if (entry) App.audit(entry);
    commit();
  };

  // ---------------- stale detection ----------------
  function hashStr(s) {
    let h1 = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h1 ^= s.charCodeAt(i); h1 = Math.imul(h1, 16777619); }
    return (h1 >>> 0).toString(16) + ':' + s.length;
  }
  function inputHash() { return hashStr(JSON.stringify(App.engineInput())); }
  function checkStale() {
    const n = App.state.nest;
    if (!n.result || n.stale) return;
    if (inputHash() !== n.inputHash) n.stale = true;
  }

  // ---------------- selectors ----------------
  const sel = {
    lines: () => (App.state.batch ? App.state.batch.lines : []),
    line: (ref) => sel.lines().find((l) => l.ref === ref) || null,
    heldLines: () => sel.lines().filter((l) => !l.machine),
    nestableLines: () => sel.lines().filter((l) => !!l.machine),
    stockItem: (code) => App.state.master.stockItems.find((s) => s.code === code) || null,
    machine: (id) => App.state.master.machines.find((m) => m.id === id) || null,
    weeksCover: (l) => (l.weekly_demand > 0 ? (l.qty_planned != null ? l.qty_planned : l.qty) / l.weekly_demand : null),
    isStale: () => !!(App.state.nest.result && App.state.nest.stale),
    hasEngine: () => !!(window.NestEngine && typeof window.NestEngine.run === 'function'),
    openRemnants: () => App.state.remnants.filter((r) => r.status === 'open'),
    totals() {
      const L = sel.lines();
      const out = { lines: L.length, pieces: 0, theoKg: 0, odooKg: 0, held: 0, byMachine: {} };
      for (const id of App.MACHINE_IDS.concat(['—'])) out.byMachine[id] = { lines: 0, pieces: 0, theoKg: 0, odooKg: 0, stock: new Set() };
      for (const l of L) {
        out.pieces += l.qty; out.theoKg += l.theoretical_kg || 0; out.odooKg += l.component_kg || 0;
        if (!l.machine) out.held++;
        const m = out.byMachine[l.machine || '—'];
        m.lines++; m.pieces += l.qty; m.theoKg += l.theoretical_kg || 0; m.odooKg += l.component_kg || 0; m.stock.add(l.stock_code);
      }
      return out;
    },
  };
  App.sel = sel;

  // ---------------- engine bridge ----------------
  App.engineInput = function () {
    const s = App.state;
    const lines = sel.nestableLines().map((l) => ({
      ref: l.ref, part_no: l.part_no, length_in: l.length_in, qty: l.qty,
      qty_planned: l.qty_planned != null ? l.qty_planned : l.qty,
      machine: l.machine, stock_code: l.stock_code, cda: l.cda, op2: l.op2.slice(),
      weekly_demand: l.weekly_demand, on_hand: null,
    }));
    const stockItems = s.master.stockItems.filter((x) => x.active !== false).map((x) => ({
      code: x.code, name: x.name, bar_length_in: x.bar_length_in, kg_per_bar: x.kg_per_bar, kg_per_m: x.kg_per_m,
      bars_per_bundle: x.bars_per_bundle, min_remnant_in: x.min_remnant_in, trim_in: x.trim_in,
    }));
    const machines = s.master.machines.map((m) => ({ id: m.id, kerf_in: m.kerf_in, bundle_capable: !!m.bundle_capable }));
    const machineByRef = {};
    for (const l of sel.lines()) if (l.machine) machineByRef[l.part_no] = l.machine;
    const parts = s.master.parts.map((p) => ({
      part_no: p.part_no, part_code: p.part_code, length_in: p.length_in, stock_code: p.stock_code,
      machine: machineByRef[p.part_no] || p.machine,
      weekly_demand: p.weekly_demand, on_hand: null, in_batch: !!p.in_batch, cda: p.cda, op2: (p.op2 || []).slice(),
    }));
    // Floor confirmations (views/88-cut-plan.js) must not change this batch's input, so an
    // approved/released/cutting/closed plan never turns stale because of them:
    //  - remnants cut from this batch (source_batch = this WO) are never input to this batch
    //    (they are its own output; the next batch's nest picks them up);
    //  - remnants this batch consumed (status 'used', used_batch = this WO) stay in its input.
    const wo = s.batch ? s.batch.wo : null;
    const remnants = s.remnants
      .filter((r) => !(wo && r.source_batch === wo) && (r.status === 'open' || (wo && r.status === 'used' && r.used_batch === wo)))
      .map((r) => ({ id: r.id, stock_code: r.stock_code, length_in: r.length_in, location: r.location }));
    return {
      lines, stockItems, machines, parts, remnants,
      settings: { max_weeks_cover: s.settings.max_weeks_cover, time_limit_ms: s.settings.time_limit_ms },
      overrides: clone(s.overrides),
    };
  };

  App.runNesting = async function (reason) {
    const s = App.state;
    if (!s.imported) return { ok: false, error: 'no batch' };
    if (!sel.hasEngine()) { if (window.UI) UI.notice(t('n.engineMissing'), { tone: 'warning' }); return { ok: false, error: 'engine missing' }; }
    const input = App.engineInput();
    const hash = hashStr(JSON.stringify(input));
    const t0 = performance.now();
    let result;
    try {
      result = window.NestEngine.run(input);
      if (result && typeof result.then === 'function') result = await result;
    } catch (e) {
      console.error('NestEngine.run failed', e);
      s.nest.error = String(e && e.message || e);
      commit();
      return { ok: false, error: s.nest.error };
    }
    const ms = Math.round(performance.now() - t0);
    const prevRun = s.nest.runNo;
    const runNo = prevRun + 1;
    const at = new Date().toISOString();
    s.nest = {
      result, runNo, runAt: at, runBy: App.user(), runtimeMs: ms, stale: false, error: null, inputHash: hash,
      runs: s.nest.runs.concat([{ runNo, runAt: at, user: App.user(), runtimeMs: ms, lines: input.lines.length, remnants: input.remnants.length }]),
    };
    App.audit({ table: 'nest_run', row: 'WO ' + (s.batch ? s.batch.wo : ''), field: 'run', old: prevRun ? '#' + prevRun : null, new: '#' + runNo, reason: reason || t('a.reason.run', { n: input.lines.length, ms }) });
    if (s.status === 'draft' || s.status === 'approved') {
      const old = s.status;
      s.status = 'nested';
      App.audit({ table: 'batch', row: 'WO ' + s.batch.wo, field: 'status', old, new: 'nested', reason: t('a.reason.afterRun') });
    }
    commit();
    return { ok: true, result };
  };

  // ---------------- status machine ----------------
  const NEXT = { draft: ['nested'], nested: ['approved'], approved: ['released', 'nested'], released: ['cutting'], cutting: ['closed'], closed: [] };
  App.STATUSES = STATUSES;
  App.canSetStatus = function (next) {
    const s = App.state;
    if (!s.imported || !(NEXT[s.status] || []).includes(next)) return false;
    if (next === 'nested') return !!s.nest.result;
    if (next === 'approved') return !!s.nest.result && !s.nest.stale;
    return true;
  };
  App.setStatus = function (next, reason) {
    const s = App.state;
    if (!App.canSetStatus(next)) return false;
    const old = s.status;
    App.change({ table: 'batch', row: 'WO ' + s.batch.wo, field: 'status', old, new: next, reason }, () => { s.status = next; });
    return true;
  };

  // ---------------- import ----------------
  App.importBatch = function () {
    const s = App.state;
    if (s.imported) return;
    const lines = App.DATA.batch_lines.map((l) => Object.assign(clone(l), {
      qty_planned: l.qty, raw_machine: l.machine, machine_source: 'excel', note: '',
    }));
    const ex = App.DATA.excel || {};
    s.batch = {
      wo: App.meta.wo, mo_date: App.meta.moDate, source_file: ex.file_name || App.DATA.meta.batch.source_file,
      imported_at: new Date().toISOString(), imported_by: App.user(), lines,
    };
    s.imported = true;
    s.status = 'draft';
    App.audit({ table: 'batch', row: 'WO ' + s.batch.wo, field: 'import', old: null, new: t('a.importNew', { n: lines.length }), reason: s.batch.source_file });
    commit();
  };

  App.resetDemo = function () {
    const prev = App.state;
    App.state = initialState(prev);
    auditSeq = 0;
    commit();
  };

  // ---------------- edits ----------------
  function numOrNull(v) { const n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : null; }

  App.setLineField = function (ref, field, value, reason) {
    const l = sel.line(ref);
    if (!l) return false;
    const old = l[field];
    if (field === 'qty_planned') value = Math.max(0, Math.round(numOrNull(value) || 0));
    if (old === value) return false;
    App.change({ table: 'batch_line', row: ref + ' · ' + l.part_no, field, old, new: value, reason }, () => {
      l[field] = value;
      if (field === 'machine') l.machine_source = value === l.raw_machine ? 'excel' : 'assigned';
    });
    return true;
  };
  App.assignMachine = function (ref, machine, reason) { return App.setLineField(ref, 'machine', machine || null, reason); };

  App.setStockItemField = function (code, field, value, reason) {
    const it = sel.stockItem(code);
    if (!it) return false;
    if (field !== 'active') { value = numOrNull(value); if (value == null) return false; }
    const old = it[field];
    if (old === value) return false;
    App.change({ table: 'stock_item', row: code, field, old, new: value, reason }, () => {
      it[field] = value;
      if (it.assumed && it.assumed[field]) it.assumed[field] = false;
      it.edited[field] = App.user();
    });
    return true;
  };

  App.setMachineField = function (id, field, value, reason) {
    const m = sel.machine(id);
    if (!m) return false;
    if (field === 'kerf_in') { value = numOrNull(value); if (value == null || value < 0) return false; }
    if (field === 'bundle_capable') value = !!value;
    const old = m[field];
    if (old === value) return false;
    App.change({ table: 'machine', row: id, field, old, new: value, reason }, () => {
      m[field] = value;
      if (m.assumed[field]) m.assumed[field] = false;
      m.edited[field] = App.user();
    });
    return true;
  };

  App.setSetting = function (key, value, reason) {
    const s = App.state.settings;
    value = numOrNull(value);
    if (value == null || value < 0) return false;
    const old = s[key];
    if (old === value) return false;
    App.change({ table: 'settings', row: 'settings', field: key, old, new: value, reason }, (st) => {
      s[key] = value;
      if (s.assumed[key]) s.assumed[key] = false;
      s.edited[key] = App.user();
      // The default trim follows through to every bar product whose trim was never edited individually.
      if (key === 'default_trim_in') for (const it of st.master.stockItems) if (!it.edited.trim_in) it.trim_in = value;
    });
    return true;
  };

  App.setBundleOverride = function (ref, mode, reason) {
    const o = App.state.overrides.bundle;
    const old = o[ref] || null;
    if (old === (mode || null)) return false;
    App.change({ table: 'batch_line', row: ref, field: 'bundle_override', old, new: mode || null, reason }, () => {
      if (mode) o[ref] = mode; else delete o[ref];
    });
    return true;
  };

  function fillKey(f) { return typeof f === 'string' ? f : f && (f.id || JSON.stringify(f)); }
  App.acceptFill = function (fill, reason) {
    const o = App.state.overrides; const k = fillKey(fill);
    App.change({ table: 'leftover_fill', row: k, field: 'decision', old: o.rejectedFills.includes(k) ? 'rejected' : null, new: 'accepted', reason }, () => {
      o.rejectedFills = o.rejectedFills.filter((x) => x !== k);
      if (!o.acceptedFills.includes(k)) o.acceptedFills.push(k);
    });
  };
  App.rejectFill = function (fill, reason) {
    const o = App.state.overrides; const k = fillKey(fill);
    App.change({ table: 'leftover_fill', row: k, field: 'decision', old: o.acceptedFills.includes(k) ? 'accepted' : null, new: 'rejected', reason }, () => {
      o.acceptedFills = o.acceptedFills.filter((x) => x !== k);
      if (!o.rejectedFills.includes(k)) o.rejectedFills.push(k);
    });
  };
  // barId: a NestEngine.lockSnapshot(barGroup) object (what the engine needs) or its key; compared by key.
  App.lockBar = function (barId, locked, reason) {
    const o = App.state.overrides; const kOf = (x) => (x && typeof x === 'object' ? x.key : x); const k = kOf(barId);
    const was = o.lockedBars.some((x) => kOf(x) === k);
    if (was === !!locked) return;
    App.change({ table: 'nest_bar', row: k, field: 'locked', old: was, new: !!locked, reason }, () => {
      o.lockedBars = locked ? o.lockedBars.concat([barId]) : o.lockedBars.filter((x) => kOf(x) !== k);
    });
  };

  // ---------------- remnants & cut log ----------------
  let remSeq = 0;
  App.addRemnant = function (r, reason) {
    const rem = Object.assign({ id: 'R-' + String(++remSeq).padStart(4, '0'), created_at: new Date().toISOString(), status: 'open', source: 'manual', sample: false }, r);
    App.change({ table: 'remnant', row: rem.id, field: 'create', old: null, new: F.inch(rem.length_in) + ' ' + rem.stock_code + ' @ ' + (rem.location || '—'), reason }, (s) => { s.remnants.push(rem); });
    return rem;
  };
  App.updateRemnant = function (id, patch, reason) {
    const r = App.state.remnants.find((x) => x.id === id);
    if (!r) return false;
    App.change(null, () => {
      for (const k in patch) {
        if (r[k] !== patch[k]) App.audit({ table: 'remnant', row: id, field: k, old: r[k], new: patch[k], reason });
        r[k] = patch[k];
      }
    });
    return true;
  };
  /** SAMPLE remnants (not plant data): plausible offcuts of bar products in this batch, ages 1–9 weeks. */
  App.loadSampleRemnants = function () {
    const s = App.state;
    if (s.remnants.some((r) => r.sample)) return 0;
    const spec = [
      ['200101000', 141.5, 'R-01-1', 9], ['200101000', 68.25, 'R-01-1', 3], ['200501000', 118, 'R-02-1', 6],
      ['150212000', 96.75, 'R-02-2', 2], ['150604000', 52.5, 'R-03-1', 5], ['150204000', 44, 'R-03-2', 1],
      ['100601000', 187.25, 'R-04-1', 7], ['250201000', 39.5, 'P-01-1', 4], ['450901000', 61.75, 'M-01-2', 8],
      ['450301000', 33.5, 'M-01-3', 2],
    ];
    const now = Date.now();
    const rems = spec.map((x, i) => ({
      id: 'SAMPLE-R' + String(i + 1).padStart(3, '0'), stock_code: x[0], length_in: x[1], location: x[2],
      created_at: new Date(now - x[3] * 7 * 86400000).toISOString(), source: 'sample', source_batch: null, source_bar: null,
      status: 'open', sample: true,
    }));
    App.change({ table: 'remnant', row: 'SAMPLE-R001…R' + String(rems.length).padStart(3, '0'), field: 'load_sample', old: 0, new: rems.length, reason: t('a.reason.sample') }, () => {
      s.remnants = s.remnants.concat(rems);
    });
    return rems.length;
  };

  let cutSeq = 0;
  App.logCut = function (entry) {
    const e = Object.assign({ id: 'C-' + String(++cutSeq).padStart(4, '0'), at: new Date().toISOString(), user: App.user() }, entry);
    App.change({ table: 'cut_log', row: e.bar_id || e.id, field: 'status', old: null, new: e.status, reason: e.notes || e.problem || '' }, (s) => { s.cutLog.push(e); });
    return e;
  };

  // ---------------- preferences (not audited) ----------------
  App.setRole = function (r) { if (USERS[r] && App.state.role !== r) App.setState({ role: r }); };
  App.setLang = function (l) { if ((l === 'en' || l === 'es') && App.state.lang !== l) { App.setState({ lang: l }); document.documentElement.lang = l; } };
  App.setTheme = function (th) {
    if (th !== 'dark' && th !== 'light') return;
    document.body.classList.toggle('theme-dark', th === 'dark');
    document.body.classList.toggle('theme-light', th === 'light');
    if (App.state.theme !== th) App.setState({ theme: th });
  };

  I18N.add({
    en: {
      'a.importNew': '{n} lines imported', 'a.reason.run': '{n} lines, {ms} ms', 'a.reason.afterRun': 'Nesting run',
      'a.reason.sample': 'Demo: sample remnants loaded (not plant data)',
    },
    es: {
      'a.importNew': '{n} líneas importadas', 'a.reason.run': '{n} líneas, {ms} ms', 'a.reason.afterRun': 'Corrida de nesting',
      'a.reason.sample': 'Demo: remanentes de muestra cargados (no son datos de planta)',
    },
  });
})();
