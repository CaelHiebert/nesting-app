// Agent E: print layout of the release list (emulated print media).
export default async ({ page, evaluate, wait, log }) => {
  const out = process.argv[4];
  await evaluate(async () => { App.importBatch(); App.loadSampleRemnants(); await App.runNesting(); App.setStatus('approved', 'e'); App.setStatus('released', 'e'); App.open('release-list'); });
  await wait(400);
  await evaluate(() => document.body.classList.add('mn-print-rl'));
  await page.emulateMedia({ media: 'print' });
  await wait(300);
  log(await evaluate(() => {
    const p = Array.from(document.querySelectorAll('.mn-view[data-view="release-list"] .mn-page'))[0];
    const r = p.getBoundingClientRect();
    const chain = []; let n = p; while (n && n !== document.documentElement) { const cs = getComputedStyle(n); chain.push((n.className || n.tagName).toString().slice(0, 40) + ' ' + cs.position + ' ' + cs.display + ' h=' + Math.round(n.getBoundingClientRect().height) + ' top=' + Math.round(n.getBoundingClientRect().top)); n = n.parentElement; }
    return { top: r.top, h: r.height, bodyH: document.body.scrollHeight, chain };
  }));
  await page.screenshot({ path: out + '/print-full.png', fullPage: true });
};
