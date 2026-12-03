// Nesting plan flows: fill accept before/after, lock + re-run, trim fix before/after, approval.
export default async ({ shot, evaluate, log, page, click }) => {
  const settle = (ms = 350) => page.waitForTimeout(ms);
  const scrollTo = (sel, block = 'start') => evaluate(([s, b]) => { const n = document.querySelector(s); if (n) n.scrollIntoView({ block: b }); return !!n; }, [sel, block]);
  await evaluate(() => { App.importBatch(); App.open('nesting-plan'); });
  await evaluate(async () => { await App.runNesting(); });
  await settle();
  await shot('c06-scenarios', { selector: '.mn-np-sc' });

  // ---- leftover fill on IPR 8 (bar #2: add F8-A01.1, not in batch)
  await evaluate(() => App.np.open('SIERRA CINTA|100201000'));
  await settle();
  await scrollTo('.mn-np-bars');
  await shot('c10-fill-before');
  await click('.mn-np-fill button.mod-cta');
  await settle();
  await scrollTo('.mn-np-banner');
  await shot('c11-fill-accepted-stale');
  await click('.mn-np-banner button.mod-cta');
  await settle(600);
  const f = await evaluate(() => { const r = App.state.nest.result; return { applied: r.fills.applied, over: r.overproduction.filter((o) => o.cause === 'fill').map((o) => o.part_no + ' +' + o.extra_qty) }; });
  log('fill after re-run', JSON.stringify(f));
  await evaluate(() => App.np.open('SIERRA CINTA|100201000'));
  await settle();
  await scrollTo('.mn-np-bars');
  await shot('c12-fill-after');

  // ---- lock a bar group on CANAL 3, then change a quantity and re-run
  await evaluate(() => App.np.open('SIERRA CINTA|200101000'));
  await settle();
  const locked = await evaluate(() => {
    const cards = [...document.querySelectorAll('.mn-np-bg')];
    const card = cards.find((c) => c.querySelector('.mn-np-seq').textContent === '#' + (+document.querySelector('.mn-np-bg:nth-child(6) .mn-np-seq').textContent.slice(1)));
    card.querySelector('.mn-np-lockbtn').click();
    return card.dataset.bg;
  });
  await settle();
  log('locked', locked);
  await evaluate(() => { App.setLineField('TK08843', 'qty_planned', 40, 'test: more GN-B84.2'); });
  await settle();
  await click('.mn-np-banner button.mod-cta');
  await settle(600);
  const lk = await evaluate(() => { const r = App.state.nest.result; return { applied: r.locks.applied, dropped: r.locks.dropped }; });
  log('locks after re-run', JSON.stringify(lk));
  await evaluate((k) => App.np.open('SIERRA CINTA|200101000', k), locked);
  await settle(500);
  await shot('c13-locked-after-rerun');

  // ---- trim fix on CANAL 8 from the warnings tab
  await evaluate(() => App.open('batch-overview'));
  await evaluate(() => App.open('nesting-plan'));
  await click('.mn-tab:has-text("Warnings")');
  await settle();
  await scrollTo('.mn-np-wcard.mod-orange');
  await shot('c14-trim-before');
  const before = await evaluate(() => App.state.nest.result.groups.find((g) => g.stock_code === '200501000').stats.new_bars);
  await click('.mn-np-w button.mod-cta');
  await settle(700);
  const after = await evaluate(() => App.state.nest.result.groups.find((g) => g.stock_code === '200501000').stats.new_bars);
  log('CANAL 8 bars', before, '->', after);
  await scrollTo('.mn-np-wcard.mod-orange');
  await shot('c15-trim-after');
  await evaluate(() => App.np.open('SIERRA CINTA|200501000'));
  await settle();
  await scrollTo('.mn-np-detail');
  await shot('c16-canal8-after-trim');

  // ---- approve
  await scrollTo('.mn-page-head');
  await click('.mn-page-actions button:has-text("Approve plan")');
  await settle();
  await shot('c17-approve-modal');
  await click('.modal button.mod-cta');
  await settle(500);
  await scrollTo('.mn-page-head');
  await shot('c18-approved');
  const st = await evaluate(() => ({ status: App.state.status, audit: App.state.audit.slice(-12).map((e) => e.table + '|' + e.row + '|' + e.field + '|' + JSON.stringify(e.new)) }));
  log('status', st.status); log(st.audit.join('\n'));
};
