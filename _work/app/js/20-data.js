/* ==========================================================================
   20-data.js — the real, embedded plant data (read-only) and its provenance.

   CONTRACT
     App.DATA.meta / .batch_lines[257] / .stock_items[47] / .parts[677]   (demo_data.json, unchanged)
     App.DATA.excel  { file_name, size_bytes, modified, sheet, headers[7], rows[257][7] }  (raw Excel cells)
     App.idx.stockByCode[code]   raw stock item     App.idx.partByNo[part_no]   raw part
             App.idx.lineByRef[ref]     raw batch line
     App.SOURCES[key]  key: 'excel' | 'stock' | 'demand' | 'bom' | 'plan' | 'app'
        { key, short() -> 'n8n · …', long() -> full provenance sentence, icon }
     App.MACHINE_IDS = ['SIERRA CINTA', 'PENDULO', 'METALERA']
   Never mutate App.DATA — the editable copy lives in App.state (30-store.js).
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;
  function readJson(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    try { return JSON.parse(el.textContent); } catch (e) { console.error('data parse failed', id, e); return null; }
  }
  const DATA = readJson('demo-data') || { meta: {}, batch_lines: [], stock_items: [], parts: [] };
  DATA.excel = readJson('excel-raw');
  Object.freeze(DATA);

  const idx = { stockByCode: {}, partByNo: {}, lineByRef: {} };
  for (const s of DATA.stock_items) idx.stockByCode[s.code] = s;
  for (const p of DATA.parts) idx.partByNo[p.part_no] = p;
  for (const l of DATA.batch_lines) idx.lineByRef[l.ref] = l;

  const meta = DATA.meta || {};
  const stockDate = meta.stock_snapshot ? meta.stock_snapshot.as_of.slice(0, 10) : null;
  const dw = meta.demand_window || {};
  const ex = DATA.excel || {};

  const SOURCES = {
    excel: {
      key: 'excel', icon: 'file-spreadsheet',
      short: () => t('src.excel'),
      long: () => t('src.excel.long', { file: ex.file_name || meta.batch && meta.batch.source_file, size: F.num(ex.size_bytes) + ' bytes', date: F.dateTime(ex.modified) }),
    },
    stock: {
      key: 'stock', icon: 'workflow',
      short: () => t('src.stock'),
      long: () => t('src.stock.long', { date: F.utc(meta.stock_snapshot && meta.stock_snapshot.as_of) }),
    },
    demand: {
      key: 'demand', icon: 'workflow',
      short: () => t('src.demand'),
      long: () => t('src.demand.long', { a: F.date(dw.start), b: F.date(dw.end), w: dw.weeks }),
    },
    bom: {
      key: 'bom', icon: 'link',
      short: () => t('src.bom'),
      long: () => t('src.bom.long', { date: F.date(stockDate) }),
    },
    plan: { key: 'plan', icon: 'file-text', short: () => t('src.plan'), long: () => t('src.plan') },
    app: { key: 'app', icon: 'pencil', short: () => t('src.app'), long: () => t('src.app') },
  };

  App.DATA = DATA;
  App.idx = idx;
  App.SOURCES = SOURCES;
  App.MACHINE_IDS = ['SIERRA CINTA', 'PENDULO', 'METALERA'];
  App.meta = { stockDate, demandStart: dw.start, demandEnd: dw.end, demandWeeks: dw.weeks, wo: '26-12071', moDate: meta.batch && meta.batch.mo_date_start };
})();
