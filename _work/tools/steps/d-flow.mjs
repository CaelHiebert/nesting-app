// Full floor flow: remnants empty -> samples -> nest -> approve/release -> confirm, partial, problem, undo,
// confirm-all, close; remnants after cutting. Prints invariants.
export default async ({ shot, evaluate, click, type, wait, log, size, page }) => {
  const P = process.env.DPFX || '';
  const pick = (fn) => evaluate(fn);
  await evaluate(async () => { App.importBatch(); await App.runNesting(); App.open('remnants'); });
  await wait(250);
  await shot(P + 'r01-empty');
  await click('button:has-text("' + (await evaluate(() => t('rm.loadSample'))) + '")');
  await wait(250);
  await shot(P + 'r02-samples');
  await evaluate(async () => { await App.runNesting(); });
  await wait(200);
  await evaluate(() => { document.querySelector('.mn-rm .mn-table tbody tr[data-k="SAMPLE-R001"]').click(); });
  await wait(250);
  await shot(P + 'r03-detail');
  await evaluate(() => { [...document.querySelectorAll('.mn-tab')][1].click(); });
  await wait(200);
  await shot(P + 'r04-aging');
  await evaluate(() => { [...document.querySelectorAll('.mn-tab')][3].click(); });
  await wait(200);
  await shot(P + 'r05-tagformat');
  log('after samples+rerun:', JSON.stringify(await evaluate(() => ({ consumed: App.state.nest.result.remnantsConsumed.length, unused: App.state.nest.result.remnantsUnused.length, stale: App.state.nest.stale }))));

  // approve (preview), release
  await evaluate(() => { App.setStatus('approved', 'test approve'); App.open('cut-plan'); });
  await wait(250);
  await shot(P + 'c10-approved-preview');
  await evaluate(() => { App.setStatus('released', 'test release'); });
  await wait(250);
  // first job of SIERRA CINTA is a sample remnant? select the first remnant-source job
  await evaluate(() => { const M = App.floor.model(); const j = M.jobs.find((x) => x.bg.source.type === 'remnant' && x.machine === 'SIERRA CINTA'); const tb = document.querySelector('.mn-cp-q-row[data-key="' + CSS.escape(j.key) + '"]'); tb.click(); });
  await wait(250);
  await shot(P + 'c11-remnant-source');
  await click('.mn-cp-done');
  await wait(300);
  await shot(P + 'c12-after-first-done');
  log('after first done:', JSON.stringify(await evaluate(() => ({ status: App.state.status, stale: App.state.nest.stale, log: App.state.cutLog.length, rems: App.state.remnants.length, used: App.state.remnants.filter((r) => r.status === 'used').length }))));

  // bundle job creating remnants (first SC job), partial confirm 4 of 10
  await evaluate(() => { const M = App.floor.model(); const j = M.byMachine['SIERRA CINTA'].find((x) => x.bg.bundle.mode === 'bundle' && x.bg.leftover_type === 'remnant'); document.querySelector('.mn-cp-q-row[data-key="' + CSS.escape(j.key) + '"]').click(); });
  await wait(250);
  await click('.mn-cp-partbtn');
  await wait(200);
  await shot(P + 'c13-partial-modal');
  await evaluate(() => { const i = document.querySelector('.mn-cp-step-in'); i.value = 4; i.dispatchEvent(new Event('change')); });
  await click('.modal button.mod-cta');
  await wait(300);
  await shot(P + 'c14-partial-done');
  // problem: short bar on same job
  await click('.mn-cp-probbtn');
  await wait(150);
  await click('.mn-cp-ptype[data-p="short_bar"]');
  await type('.mn-cp-len-in', '470 1/2');
  await wait(150);
  await shot(P + 'c15-problem-modal');
  await click('.modal button.mod-cta');
  await wait(300);
  await shot(P + 'c16-after-problem');
  log('after problem:', JSON.stringify(await evaluate(() => App.state.cutLog.map((e) => [e.seq, e.bars, e.status, e.problem, e.actual_leftover_in, e.scrap_in, e.remnant_ids.length]))));
  // undo last (the problem) then redo it via remnant_differs on 2 bars
  await click('.mn-cp-undo');
  await wait(150);
  await click('.modal button.mod-warning');
  await wait(250);
  log('after undo:', JSON.stringify(await evaluate(() => ({ log: App.state.cutLog.length, rems: App.state.remnants.filter((r) => r.source === 'nest').length }))));
  await click('.mn-cp-probbtn');
  await click('.mn-cp-ptype[data-p="remnant_differs"]');
  await evaluate(() => { const i = document.querySelector('.modal .mn-cp-step-in'); i.value = 2; i.dispatchEvent(new Event('change')); });
  await type('.mn-cp-len-in', '18.5');
  await type('.mn-cp-pnotes', 'end piece measured short');
  await click('.modal button.mod-cta');
  await wait(250);
  // the 114-piece job (shown live)
  await evaluate(() => { const M = App.floor.model(); const j = M.jobs.slice().sort((a, b) => b.bg.cuts.length - a.bg.cuts.length)[0]; document.querySelector('.mn-cp-q-row[data-key="' + CSS.escape(j.key) + '"]').click(); });
  await wait(250);
  await shot(P + 'c17-114-live');

  // demo aid: SIERRA CINTA
  await click('.mn-cp-demo button >> nth=0');
  await click('.modal button.mod-cta');
  await wait(600);
  await shot(P + 'c18-after-confirm-all-sc');
  await click('.mn-cp-demo button >> nth=1');
  await click('.modal button.mod-cta');
  await wait(600);
  await shot(P + 'c19-all-done');
  log('all done:', JSON.stringify(await evaluate(() => {
    const M = App.floor.model(), d = App.floor.doneBars(), s = App.state, R = s.nest.result;
    const over = M.jobs.filter((j) => (d[j.key] || 0) !== j.bg.repeat).length;
    const sumBars = s.cutLog.reduce((a, e) => a + e.bars, 0);
    return { status: s.status, stale: s.nest.stale, entries: s.cutLog.length, sumBars, jobsNotExact: over,
      created: s.remnants.filter((r) => r.source === 'nest').length, planned: M.plannedRemnants,
      used: s.remnants.filter((r) => r.status === 'used').length, consumedPlan: R.remnantsConsumed.length, audit: s.audit.length };
  })));
  await click('.mn-cp-banner button.mod-cta');
  await wait(200);
  await click('.modal button.mod-cta');
  await wait(300);
  await shot(P + 'c20-closed');
  log('closed:', JSON.stringify(await evaluate(() => ({ status: App.state.status, stale: App.state.nest.stale }))));
  await evaluate(() => App.open('remnants'));
  await wait(250);
  await shot(P + 'r06-after-cutting');
  await evaluate(() => { [...document.querySelectorAll('.mn-tab')][2].click(); });
  await wait(250);
  await shot(P + 'r07-batch');
};
