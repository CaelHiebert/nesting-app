// Import the batch programmatically, then screenshot every page. Use with --theme/--lang/--size.
export default async ({ shot, evaluate, click }) => {
  await shot('00-start');
  await evaluate(() => { App.importBatch(); App.open('batch-overview'); });
  await shot('01-overview');
  for (const id of ['batch-lines', 'data-quality', 'material-master', 'machines', 'excel-preview', 'snap-stock', 'snap-demand', 'snap-parts', 'audit', 'nesting-plan', 'cut-plan', 'remnants', 'kpis']) {
    await evaluate((v) => App.open(v), id);
    await shot('p-' + id);
  }
  await evaluate(() => App.open('batch-lines'));
  await click('tr[data-k="TK08835"]');
  await shot('q-line-detail');
  await evaluate(() => App.open('excel-preview'));
  await evaluate(() => App.startImport && (App.state.imported = App.state.imported));
};
