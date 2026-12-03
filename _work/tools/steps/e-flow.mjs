// Agent E: release list, overproduction, KPIs through every state.
//   node _work/tools/drive.mjs _work/tools/out/e/demo.html _work/tools/steps/e-flow.mjs _work/tools/out/e/<dir> [--size] [--theme] [--lang]
// Env E_ONLY=a,b limits the shots by prefix (optional).
export default async ({ page, shot, evaluate, wait, log }) => {
  const only = (process.env.E_ONLY || '').split(',').filter(Boolean);
  const want = (n) => !only.length || only.some((p) => n.startsWith(p));
  const snap = async (name, y) => {
    if (!want(name)) return;
    await evaluate((yy) => { const sc = Array.from(document.querySelectorAll('.mn-scroll')).find((x) => x.offsetParent); if (sc) sc.scrollTop = yy || 0; }, y || 0);
    await wait(250);
    await shot(name);
  };
  const open = async (id, tab) => {
    await evaluate(([v, tb]) => { App.open(v); if (tb) { const el = Array.from(document.querySelectorAll('.mn-tab')).filter((x) => x.offsetParent)[tb - 1]; if (el) el.click(); } }, [id, tab || 0]);
    await wait(200);
  };

  // 0 — no batch
  await open('kpis');
  await snap('k0-baseline-nobatch');
  await snap('k0-baseline-nobatch-2', 700);

  // 1 — imported, no nest
  await evaluate(() => App.importBatch());
  await open('release-list'); await snap('r1-nonest');
  await open('overproduction'); await snap('o1-nonest');
  await open('kpis', 1); await snap('k1-nonest');

  // 2 — nested (preview)
  await evaluate(async () => { await App.runNesting(); });
  await wait(300);
  log('result', await evaluate(() => { const K = App.state.nest.result.kpis.total; return { bars: K.new_bars, planned: K.planned_kg, theo: K.theoretical_kg, over: K.overproduction_kg, lines: K.lines }; }));
  await open('release-list'); await snap('r2-nested'); await snap('r2-nested-2', 650); await snap('r2-nested-3', 2600);
  await open('overproduction'); await snap('o2-nested'); await snap('o2-nested-2', 600);
  await open('kpis', 1); await snap('k2-batch'); await snap('k2-batch-2', 650);
  await open('kpis', 2); await snap('k2-accept'); await snap('k2-accept-2', 650);
  await open('kpis', 3); await snap('k2-baseline'); await snap('k2-baseline-2', 620);

  // 3 — approved
  await evaluate(() => App.setStatus('approved', 'e test'));
  await open('release-list'); await snap('r3-approved');
  await open('overproduction');
  // planning ticks two overproduction rows
  await evaluate(() => { const ins = Array.from(document.querySelectorAll('input[data-action="enter"]')).filter((x) => x.offsetParent).slice(0, 3); ins.forEach((i) => i.click()); });
  await wait(250);
  await snap('o3-approved-ticked');

  // 4 — released; warehouse ticks rows
  await evaluate(() => App.setStatus('released', 'e test'));
  await open('release-list'); await snap('r4-released-planning');
  await evaluate(() => App.setRole('warehouse'));
  await open('release-list');
  await evaluate(() => { const ins = Array.from(document.querySelectorAll('input[data-action="issue"]')).filter((x) => x.offsetParent).slice(0, 6); ins.forEach((i) => i.click()); });
  await wait(250);
  await snap('r4-released-wh'); await snap('r4-released-wh-2', 600);
  log('issued', await evaluate(() => Object.keys(App.state.e_issued || {}).length), 'audit', await evaluate(() => App.state.audit.filter((a) => a.table === 'release_line').length));

  // print layout
  if (want('r5-print')) {
    await evaluate(() => document.body.classList.add('mn-print-rl'));
    await page.emulateMedia({ media: 'print' });
    await wait(300);
    await page.screenshot({ path: process.argv[4] + '/r5-print.png', fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    await evaluate(() => document.body.classList.remove('mn-print-rl'));
  }

  // 6 — cutting, simulated operator confirmations
  await evaluate(() => { App.setRole('planning'); App.setStatus('cutting', 'e test'); });
  await open('kpis', 1); await snap('k6-cutting-none');
  log('cut', await evaluate(() => {
    const res = App.state.nest.result; let n = 0;
    const real = !!(App.floor && App.floor.confirmJob && App.floor.model());
    const jobs = real ? App.floor.model().jobs : [];
    // real operator write path (views/88-cut-plan.js): full, partial and problem confirmations
    for (const job of jobs.slice(0, 70)) {
      const bg = job.bg;
      if (n % 9 === 3) App.floor.confirmJob(job, 1, { status: 'problem', problem: 'miscut', scrap_in: 18, notes: 'sim' });
      else if (n % 13 === 5 && bg.leftover_type === 'remnant') App.floor.confirmJob(job, bg.repeat, { status: 'problem', problem: 'remnant_differs', actual_leftover_in: Math.max(0, bg.leftover_in - 6) });
      else if (n % 11 === 7 && bg.repeat > 1) App.floor.confirmJob(job, Math.floor(bg.repeat / 2), {}); // partial
      else if (n % 17 === 8) App.floor.confirmJob(job, 1, { status: 'problem', problem: 'short_bar', actual_stock_length_in: bg.stock_length_in - 10, actual_leftover_in: Math.max(0, bg.leftover_in - 10) });
      else App.floor.confirmJob(job, bg.repeat, {});
      n++;
    }
    const A = App.kpiActuals(res).total;
    const nestRem = App.state.remnants.filter((r) => r.source === 'nest');
    const kgm = {}; for (const g of res.groups) kgm[g.stock_code] = g.kg_per_m / 39.3701;
    return { real, jobs: n, entries: App.state.cutLog.length, bars: A.bars, actual: Math.round(A.actual), plannedNet: Math.round(A.plannedNet),
      returned: Math.round(A.returned), remCount: A.remCount, nestRemnants: nestRem.length, nestRemKg: Math.round(nestRem.reduce((s, r) => s + r.length_in * kgm[r.stock_code], 0)), mis: Math.round(A.mis), problems: A.problems };
  }));
  await wait(300);
  await open('kpis', 1); await snap('k6-cutting'); await snap('k6-cutting-2', 650); await snap('k6-cutting-3', 1250);
};
