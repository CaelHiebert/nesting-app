export default async ({ evaluate, log }) => {
  const r = await evaluate(async () => {
    App.importBatch();
    await App.runNesting();
    const R = App.state.nest.result;
    const bgs = R.groups.flatMap((g) => g.barGroups.map((b) => Object.assign({ gk: g.key }, b)));
    const big = bgs.slice().sort((a, b) => b.cuts.length - a.cuts.length)[0];
    const bundle = bgs.find((b) => b.bundle && b.bundle.mode === 'bundle');
    const rem = bgs.find((b) => b.leftover_type === 'remnant');
    const g0 = R.groups[0];
    return {
      groups: R.groups.length, bgs: bgs.length, status: App.state.status,
      groupKeys: R.groups.slice(0, 3).map((g) => [g.key, g.stock_name, g.status, g.barGroups.length]),
      g0: Object.keys(g0),
      bg0: JSON.stringify(Object.assign({}, g0.barGroups[0], { cuts: g0.barGroups[0].cuts.slice(0, 2) })),
      big: [big.key, big.cuts.length, big.repeat, big.pieces_per_bar],
      bundle: bundle && JSON.stringify(Object.assign({}, bundle, { cuts: bundle.cuts.slice(0, 2) })),
      rem: rem && [rem.key, rem.leftover_in, rem.end_offcut_in, rem.repeat],
      created: R.remnantsCreated.length, created0: JSON.stringify(R.remnantsCreated[0]),
      createdCount: R.remnantsCreated.reduce((s, x) => s + x.count, 0),
      seqs: bgs.slice(0, 5).map((b) => b.seq), lastSeq: bgs[bgs.length - 1].seq,
      repeatSum: bgs.reduce((s, b) => s + (b.source.type === 'new' ? b.repeat : 0), 0),
      maxRepeat: Math.max(...bgs.map((b) => b.repeat)),
      kinds: Array.from(new Set(bgs.flatMap((b) => b.cuts.map((c) => c.kind)))),
      op2: Array.from(new Set(bgs.flatMap((b) => b.cuts.flatMap((c) => c.op2 || [])))),
      cdaEx: bgs.flatMap((b) => b.cuts.map((c) => c.cda)).filter((c) => !c || /,/.test(c)).slice(0, 5),
    };
  });
  log(JSON.stringify(r, null, 1));
};
