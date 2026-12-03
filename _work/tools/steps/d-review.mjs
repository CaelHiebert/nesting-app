// Tall review shots: remnant-creating job, cut list, leftover box; remnant detail + tag; closed summary.
export default async ({ shot, evaluate, wait, size }) => {
  const P = process.env.DPFX || '';
  await evaluate(async () => { App.importBatch(); App.loadSampleRemnants(); await App.runNesting(); App.setStatus('approved', 't'); App.setStatus('released', 't'); App.open('cut-plan'); });
  await size('1180x1900');
  // pick a METALERA job with remnant leftover and many bars (loose)
  await evaluate(() => { const M = App.floor.model(); App.views; const j = M.byMachine.METALERA.filter((x) => x.bg.leftover_type === 'remnant').sort((a, b) => b.bg.repeat - a.bg.repeat)[0];
    document.querySelectorAll('.mn-cp-mach')[2].click(); });
  await wait(200);
  await evaluate(() => { const M = App.floor.model(); const j = M.byMachine.METALERA.filter((x) => x.bg.leftover_type === 'remnant').sort((a, b) => b.bg.repeat - a.bg.repeat)[0]; document.querySelector('.mn-cp-q-row[data-key="' + CSS.escape(j.key) + '"]').click(); });
  await wait(300);
  await shot(P + 'v01-metalera-remnant-job');
  // a job with C.D.A. list and op2
  await evaluate(() => { document.querySelectorAll('.mn-cp-mach')[0].click(); });
  await wait(150);
  await evaluate(() => { const M = App.floor.model(); const j = M.byMachine['SIERRA CINTA'].find((x) => x.bg.cuts.some((c) => /,/.test(c.cda || '')) && x.bg.cuts.length < 30) || M.byMachine['SIERRA CINTA'][10]; document.querySelector('.mn-cp-q-row[data-key="' + CSS.escape(j.key) + '"]').click(); });
  await wait(300);
  await shot(P + 'v02-cda-list-job');
  await evaluate(() => App.open('remnants'));
  await wait(200);
  await evaluate(() => { document.querySelector('.mn-rm .mn-table tbody tr[data-k="SAMPLE-R001"]').click(); });
  await wait(250);
  await shot(P + 'v03-remnant-detail');
};
