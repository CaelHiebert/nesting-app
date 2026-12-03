export default async ({ shot, evaluate, click, log, wait }) => {
  await evaluate(async () => { App.importBatch(); App.setRole && null; await App.runNesting(); App.open('cut-plan'); });
  await shot('c01-nested');
  await evaluate(() => { App.setStatus('approved', 'test'); });
  await wait(200);
  await shot('c02-approved');
  await evaluate(() => { App.setStatus('released', 'test'); });
  await wait(300);
  await shot('c03-released-bundle');
  await shot('c03b-released-full', { full: true });
  log(JSON.stringify(await evaluate(() => ({ stale: App.state.nest.stale, status: App.state.status }))));
};
