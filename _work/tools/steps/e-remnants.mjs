// Agent E: release list with sample remnants pulled, released, print layout.
export default async ({ page, shot, evaluate, wait, log }) => {
  const out = process.argv[4];
  await evaluate(async () => { App.importBatch(); App.loadSampleRemnants(); await App.runNesting(); App.setStatus('approved', 'e'); App.open('release-list'); });
  await wait(400);
  log(await evaluate(() => ({ rems: App.state.nest.result.remnantsConsumed.length, bars: App.state.nest.result.kpis.total.new_bars })));
  await shot('rr1-approved');
  await evaluate(() => { App.setStatus('released', 'e'); App.setRole('warehouse'); App.open('release-list'); });
  await wait(300);
  await evaluate(() => { const sc = Array.from(document.querySelectorAll('.mn-scroll')).find((x) => x.offsetParent); sc.scrollTop = 99999; });
  await wait(200);
  await evaluate(() => { const ins = Array.from(document.querySelectorAll('input[data-action="issue"][data-key^="rem:"]')).slice(0, 3); ins.forEach((i) => i.click()); });
  await wait(300);
  await evaluate(() => { const sc = Array.from(document.querySelectorAll('.mn-scroll')).find((x) => x.offsetParent); sc.scrollTop = 99999; });
  await wait(250);
  await shot('rr2-remnants');
  await evaluate(() => document.body.classList.add('mn-print-rl'));
  await page.emulateMedia({ media: 'print' });
  await wait(300);
  await page.screenshot({ path: out + '/rr3-print.png', fullPage: true });
  const pdf = await page.pdf({ path: out + '/rr3-print.pdf', format: 'Letter', landscape: true, printBackground: true }).catch((e) => 'pdf: ' + e.message);
  log('pdf', typeof pdf === 'string' ? pdf : 'ok');
};
