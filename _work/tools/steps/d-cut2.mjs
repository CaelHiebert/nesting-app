export default async ({ shot, evaluate, log, wait, size }) => {
  await evaluate(async () => { App.importBatch(); await App.runNesting(); App.setStatus('approved', 't'); App.setStatus('released', 't'); App.open('cut-plan'); });
  await wait(300);
  await size('1180x2200');
  await shot('c04-tall-bundle');
  // a 100+ piece bar
  await evaluate(() => { const M = App.floor.model(); const j = M.jobs.slice().sort((a, b) => b.bg.cuts.length - a.bg.cuts.length)[0]; const v = App.views.get('cut-plan'); App.open('cut-plan'); window.__j = j.key; });
  await evaluate(() => { const tb = document.querySelector('.mn-cp-q-row[data-key="' + CSS.escape(window.__j) + '"]'); tb.click(); });
  await wait(300);
  await shot('c05-tall-114');
  await size('1440x900');
  await shot('c06-1440-114');
};
