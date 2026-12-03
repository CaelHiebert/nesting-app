// Nesting plan look check (run with --lang es / --theme light / --size 1180x820).
export default async ({ shot, evaluate, page }) => {
  await evaluate(() => { App.importBatch(); App.open('nesting-plan'); });
  await evaluate(async () => { await App.runNesting(); });
  await page.waitForTimeout(400);
  await evaluate(() => document.querySelectorAll('.notice').forEach((n) => n.remove()));
  await shot('top');
  await evaluate(() => App.np.open('SIERRA CINTA|100201000'));
  await page.waitForTimeout(300);
  await evaluate(() => { const tr = document.querySelector('.mn-np-detail tbody tr[data-k="TK08646"]'); if (tr) tr.click(); });
  await page.waitForTimeout(200);
  await evaluate(() => document.querySelector('.mn-np-bars').scrollIntoView({ block: 'start' }));
  await shot('bars');
  await evaluate(() => document.querySelector('.mn-np-why').scrollIntoView({ block: 'center' }));
  await shot('why');
  await evaluate(() => { [...document.querySelectorAll('.mn-tab')][1].click(); });
  await page.waitForTimeout(300);
  await evaluate(() => document.querySelector('.mn-tabs').scrollIntoView({ block: 'start' }));
  await shot('fills');
};
