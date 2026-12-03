// UI kit checks: barSvg (normal + tablet, tiny pieces), run nesting, stale flag, role switch, reset, empty tabs.
export default async ({ shot, evaluate, click, log, size }) => {
  await evaluate(() => { App.importBatch(); App.open('batch-overview'); });
  await evaluate(() => {
    const segs = []; let x = 0;
    const parts = [['F8-A01', 244.5, 'GL2', 'CORTE C/GRADOS'], ['GN-B96', 93.25, 'HL2', ''], ['GN-B96', 93.25, 'HL2', ''], ['GN-B84', 13.5, 'HL2', ''], ['BN-D19', 2.438, 'XS18', ''], ['DR-A29', 1, 'XS7', ''], ['DL-E25', 1.9375, 'XS12', '']];
    for (const [p, l, c, o] of parts) { segs.push({ type: 'cut', start_in: x, length_in: l, label: p, sublabel: F.inch(l) + ' · ' + c + (o ? ' · ' + o : '') }); x += l; segs.push({ type: 'kerf', start_in: x, length_in: 0.125 }); x += 0.125; }
    const L = 480.3152, trim = 0.25;
    segs.push({ type: 'leftover', start_in: x, length_in: L - trim - x, label: F.inch(L - trim - x), sublabel: 'R-0001 → R-01-1' });
    segs.push({ type: 'trim', start_in: L - trim, length_in: trim });
    const spec = { length_in: L, title: '200101000  CANAL 3 X 5.2 KG/M X 12.20 MTS', subtitle: '×3 bars · bundle', segments: segs };
    const spec2 = { length_in: 240.1576, title: '450901000  SOLERA 3/8 X 2 X 6.10 MTS', segments: [{ type: 'cut', start_in: 0, length_in: 229.0625, label: 'GN-B30', sublabel: '229 1/16" · HL1' }, { type: 'scrap', start_in: 229.0625, length_in: 10.845, label: 'scrap' }, { type: 'trim', start_in: 239.9076, length_in: 0.25 }] };
    const box = h('div.mn-stack', UI.barSvg(spec), UI.barSvg(spec2), UI.barSvg(spec, { size: 'tablet' }), UI.barSvg(spec2, { size: 'mini' }), UI.barLegend(),
      h('div.mn-row', UI.assumed(), UI.notLoaded(), UI.real('stock'), UI.sample(), UI.edited('admin'), UI.sev('blocker'), UI.sev('warning'), UI.machine('SIERRA CINTA'), UI.machine('PENDULO'), UI.machine('METALERA'), UI.machine(null), UI.statusBadge('approved')),
      h('div.mn-row', UI.segmented({ options: [{ value: 'a', label: 'SIERRA CINTA', count: 162 }, { value: 'b', label: 'PENDULO', count: 49 }], value: 'a' }), UI.toggle(true), UI.numInput({ value: 0.125, unit: '"' }), UI.sparkline([3685.9, 4676.5, 5181.42, 5248.74, 6030.16, 7347.76])),
      h('div', ['65.688', '0.0625', '23.5', '240', '15.313', '0.99'].map((v) => F.inch(+v)).join('  |  ')));
    UI.modal({ title: 'UI kit check', content: box, width: 1100 });
  });
  await shot('kit-modal');
  await evaluate(() => document.querySelector('.modal-close-button').click());
  const r = await evaluate(async () => { const res = await App.runNesting(); return { ok: res.ok, status: App.state.status, stale: App.state.nest.stale, run: App.state.nest.runNo, keys: Object.keys(App.state.nest.result || {}) }; });
  log('run:', JSON.stringify(r));
  await shot('after-run');
  const r2 = await evaluate(async () => { App.setMachineField('PENDULO', 'kerf_in', 0.0625, 'test'); await new Promise((r) => setTimeout(r, 30)); return { stale: App.state.nest.stale, audit: App.state.audit.length }; });
  log('after edit:', JSON.stringify(r2));
  await shot('stale');
  await evaluate(() => { document.querySelector('.status-bar-item.mod-clickable:nth-last-child(2)').click(); });
  await shot('role-menu');
  await evaluate(() => { const items = [...document.querySelectorAll('.menu-item')]; items.find((m) => m.textContent.includes('Admin')).click(); });
  await shot('role-admin');
  await evaluate(() => { const items = [...document.querySelectorAll('.workspace-tab-header')]; });
  await evaluate(() => { for (const id of ['material-master', 'batch-overview', 'start', 'excel-preview', 'nesting-plan', 'cut-plan', 'kpis']) App.closeTab(id); });
  await shot('empty');
  await size('1180x820');
  await evaluate(() => App.open('batch-overview'));
  await shot('tablet-overview');
};
