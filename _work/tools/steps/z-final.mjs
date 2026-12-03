// Orchestrator's end-to-end acceptance tour on the final build.
//   node _work/tools/drive.mjs nesting-demo.html _work/tools/steps/z-final.mjs _work/tools/out/final
export default async ({ shot, click, evaluate, wait }) => {
  const tab = (n) => evaluate((i) => {
    const el = Array.from(document.querySelectorAll('.mn-tab')).filter((x) => x.offsetParent)[i - 1];
    if (el) el.click();
  }, n);

  // 1. import through the fake file picker, with real clicks
  await shot('01-start');
  await click('.mn-pill-cta');
  await wait('.mn-fp-row');
  await click('.mn-fp-row');
  await click('.mn-fp-modal button.mod-cta');
  await wait(2600);
  await shot('02-excel-preview');
  await click('.mn-banner button.mod-cta');
  await wait(300);

  // 2. nesting plan
  await evaluate(() => App.open('nesting-plan'));
  await shot('03-nesting-empty');
  await evaluate(() => App.runNesting());
  await wait(400);
  await shot('04-nesting-plan');
  await evaluate(() => { const el = document.querySelector('.mn-view:not([hidden]) .mn-page, .mn-page'); const sc = document.querySelector('.view-content:not([hidden])') || el; if (sc) sc.scrollTop = 700; });
  await wait(200);
  await shot('05-nesting-bars');

  // 3. reports before cutting
  await evaluate(() => App.open('kpis'));
  await tab(2);
  await wait(200);
  await shot('06-kpis-acceptance');
  await tab(3);
  await wait(200);
  await shot('07-kpis-baseline');

  // 4. approve + release
  await evaluate(() => App.setStatus('approved', 'final tour'));
  await evaluate(() => App.open('release-list'));
  await shot('08-release-approved');
  await evaluate(() => App.setStatus('released', 'final tour'));
  await evaluate(() => App.open('overproduction'));
  await shot('09-overproduction');

  // 5. floor
  await evaluate(() => { App.setRole('operator'); App.open('cut-plan'); });
  await wait(300);
  await shot('10-cut-plan');
  await click('.mn-cp-demo button >> nth=1');
  await click('.modal button.mod-cta');
  await wait(600);
  await shot('11-cut-plan-all-done');

  // 6. after cutting
  await evaluate(() => { App.setRole('planning'); App.open('kpis'); });
  await tab(1);
  await wait(300);
  await shot('12-kpis-actual');
  await evaluate(() => App.open('remnants'));
  await shot('13-remnants');
  await evaluate(() => App.open('audit'));
  await shot('14-audit');

  const summary = await evaluate(() => ({
    status: App.state.status,
    stale: App.state.nest && App.state.nest.stale,
    bars: App.state.nest.result.kpis.total,
    cutLog: App.state.cutLog.length,
    remnants: App.state.remnants.length,
    audit: App.state.audit.length,
  }));
  console.log('SUMMARY ' + JSON.stringify(summary).slice(0, 900));
};
