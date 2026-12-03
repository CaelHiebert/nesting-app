// Nesting plan: empty state, default run, headline, a Sierra Cinta bundle group, why-row.
export default async ({ shot, evaluate, log, page }) => {
  await evaluate(() => { App.importBatch(); App.open('nesting-plan'); });
  await shot('c01-empty');
  await evaluate(async () => { document.querySelector('.mn-np-emptycard button.mod-cta').click(); await new Promise((r) => setTimeout(r, 400)); });
  await page.waitForTimeout(400);
  const k = await evaluate(() => { const r = App.state.nest.result; return { run: App.state.nest.runNo, ms: App.state.nest.runtimeMs, K: r.kpis.total, odoo: App.np.odooKg().total, nb: App.np.noBundles(), groups: r.groups.length }; });
  log('run', JSON.stringify({ run: k.run, ms: k.ms, bars: k.K.new_bars, planned: k.K.planned_kg, theo: k.K.theoretical_kg, odoo: k.odoo, over: k.K.overproduction_kg, nbBars: k.nb && k.nb.new_bars, nbKg: k.nb && k.nb.planned_kg, groups: k.groups }));
  await shot('c02-default');
  await shot('c03-default-full', { full: true });
  // scroll to bars area
  await evaluate(() => { document.querySelector('.mn-np-split').scrollIntoView({ block: 'start' }); });
  await shot('c04-bundle-group');
  // open the why row of the first SC line with bundles
  await evaluate(() => { const tr = [...document.querySelectorAll('.mn-np-detail tbody tr[data-k]')].find((r) => r.textContent.includes('bundle')); if (tr) tr.click(); });
  await page.waitForTimeout(200);
  await evaluate(() => { const d = document.querySelector('.mn-np-why'); if (d) d.scrollIntoView({ block: 'center' }); });
  await shot('c05-why');
};
