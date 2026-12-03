/* ==========================================================================
   views/10-start.js — Start page, the fake desktop file picker, the parsing step and
   the raw Excel preview (Odoo exports / *.xlsx). Exposes App.startImport().
   Nothing is uploaded: the file's real rows are embedded (App.DATA.excel).
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'st.title': 'Start', 'st.hero': 'Structural steel nesting',
      'st.hero.sub': 'Weekly cutting batch for SIERRA CINTA, PENDULO and METALERA. The next work order is waiting in Odoo as an Excel export.',
      'st.flow': 'How a batch moves through the app', 'st.f1': 'Import the Odoo export', 'st.f2': 'Check the data', 'st.f3': 'Nest bars and remnants',
      'st.f4': 'Approve the plan', 'st.f5': 'Release to warehouse', 'st.f6': 'Cut and confirm',
      'st.sources': 'Data in this demo', 'st.sources.sub': 'Every number shown comes from these real sources. Values that are not real yet are tagged "assumed".',
      'st.src.excel': 'Weekly batch', 'st.src.excel.d': '257 lines, work order 26-12071, MO date 7 Dec 2026',
      'st.src.stock': 'Raw-bar stock & 6-month movements', 'st.src.stock.d': '47 bar products, 26 with on-hand stock loaded',
      'st.src.demand': 'Weekly demand', 'st.src.demand.d': 'Done manufacturing orders, 8–30 Nov 2026 (3.24 weeks)',
      'st.src.bom': 'Part → bar links', 'st.src.bom.d': '677 cut parts with their bar product and kg per piece',
      'st.browse': 'Browse n8n snapshots', 'st.master': 'Open material master', 'st.about': 'About this demo',
      'st.imported': 'Work order {wo} is imported', 'st.imported.sub': 'Imported {d} by {u} from {f}.', 'st.goOverview': 'Open batch overview',
      'st.goDq': 'Review data quality', 'st.goLines': 'Batch lines',
      // file picker
      'fp.title': 'Open', 'fp.quick': 'Quick access', 'fp.desktop': 'Desktop', 'fp.downloads': 'Downloads', 'fp.documents': 'Documents', 'fp.thispc': 'This PC',
      'fp.network': 'Network', 'fp.colName': 'Name', 'fp.colDate': 'Date modified', 'fp.colType': 'Type', 'fp.colSize': 'Size',
      'fp.type': 'Microsoft Excel Worksheet', 'fp.fileName': 'File name:', 'fp.filter': 'Excel files (*.xlsx;*.xls;*.csv)', 'fp.open': 'Open',
      'fp.search': 'Search sierra cinta', 'fp.hint': 'Odoo › Manufacturing › Manufacturing orders › Export', 'fp.items': '1 item', 'fp.selected': '1 item selected  {s}',
      // parsing
      'ps.title': 'Reading the Odoo export', 'ps.s1': 'Opening “{f}” ({s})', 'ps.s2': 'Sheet “{sh}”: {r} rows × {c} columns',
      'ps.s3': 'Columns recognised: {cols}', 'ps.s4': '{n} bar products matched by Odoo code', 'ps.s5': 'Weekly demand and stock linked (n8n snapshots)',
      // excel preview
      'xl.title': 'Orden de producción (mrp.production) (23)', 'xl.preview': 'Preview — nothing is imported yet',
      'xl.preview.sub': '{r} rows read from sheet “{sh}”. Check the rows, then import them as the weekly batch. Cells the import will flag are highlighted.',
      'xl.import': 'Import {n} lines', 'xl.importedAs': 'Imported as WO {wo}', 'xl.importedAs.sub': 'on {d} by {u}. The rows below are the raw file, unchanged.',
      'xl.flag.soldadura': 'Only SOLDADURA — no cutting machine. Held out of nesting until a machine is assigned.',
      'xl.flag.cda': 'Empty Código de Almacén (C.D.A.)', 'xl.flag.frac': 'Length written as a fraction ({v}) — read as {d}"',
      'xl.legend': 'Highlighted: {a} lines without a cutting machine · {b} empty C.D.A. · {c} fractional lengths', 'xl.done': 'Batch WO {wo} imported — {n} lines.',
    },
    es: {
      'st.title': 'Inicio', 'st.hero': 'Nesting de acero estructural',
      'st.hero.sub': 'Lote semanal de corte para SIERRA CINTA, PENDULO y METALERA. La siguiente orden espera en Odoo como Excel exportado.',
      'st.flow': 'Cómo avanza un lote en la app', 'st.f1': 'Importar el Excel de Odoo', 'st.f2': 'Revisar los datos', 'st.f3': 'Nesting de barras y remanentes',
      'st.f4': 'Aprobar el plan', 'st.f5': 'Liberar al almacén', 'st.f6': 'Cortar y confirmar',
      'st.sources': 'Datos de esta demo', 'st.sources.sub': 'Cada número viene de estas fuentes reales. Los valores que aún no son reales llevan la etiqueta "supuesto".',
      'st.src.excel': 'Lote semanal', 'st.src.excel.d': '257 líneas, orden 26-12071, fecha OF 7 dic 2026',
      'st.src.stock': 'Inventario de barra y movimientos de 6 meses', 'st.src.stock.d': '47 productos barra, 26 con existencia cargada',
      'st.src.demand': 'Demanda semanal', 'st.src.demand.d': 'Órdenes de fabricación terminadas, 8–30 nov 2026 (3.24 semanas)',
      'st.src.bom': 'Ligas pieza → barra', 'st.src.bom.d': '677 piezas de corte con su producto barra y kg por pieza',
      'st.browse': 'Ver instantáneas n8n', 'st.master': 'Abrir maestro de materiales', 'st.about': 'Acerca de esta demo',
      'st.imported': 'La orden {wo} está importada', 'st.imported.sub': 'Importada {d} por {u} desde {f}.', 'st.goOverview': 'Abrir resumen del lote',
      'st.goDq': 'Revisar calidad de datos', 'st.goLines': 'Líneas del lote',
      'fp.title': 'Abrir', 'fp.quick': 'Acceso rápido', 'fp.desktop': 'Escritorio', 'fp.downloads': 'Descargas', 'fp.documents': 'Documentos', 'fp.thispc': 'Este equipo',
      'fp.network': 'Red', 'fp.colName': 'Nombre', 'fp.colDate': 'Fecha de modificación', 'fp.colType': 'Tipo', 'fp.colSize': 'Tamaño',
      'fp.type': 'Hoja de cálculo de Microsoft Excel', 'fp.fileName': 'Nombre:', 'fp.filter': 'Archivos de Excel (*.xlsx;*.xls;*.csv)', 'fp.open': 'Abrir',
      'fp.search': 'Buscar en sierra cinta', 'fp.hint': 'Odoo › Fabricación › Órdenes de fabricación › Exportar', 'fp.items': '1 elemento', 'fp.selected': '1 elemento seleccionado  {s}',
      'ps.title': 'Leyendo el Excel de Odoo', 'ps.s1': 'Abriendo “{f}” ({s})', 'ps.s2': 'Hoja “{sh}”: {r} filas × {c} columnas',
      'ps.s3': 'Columnas reconocidas: {cols}', 'ps.s4': '{n} productos barra encontrados por código Odoo', 'ps.s5': 'Demanda semanal e inventario ligados (instantáneas n8n)',
      'xl.title': 'Orden de producción (mrp.production) (23)', 'xl.preview': 'Vista previa — aún no se importa nada',
      'xl.preview.sub': '{r} filas leídas de la hoja “{sh}”. Revisa las filas y luego impórtalas como lote semanal. Las celdas que la importación marcará están resaltadas.',
      'xl.import': 'Importar {n} líneas', 'xl.importedAs': 'Importado como OT {wo}', 'xl.importedAs.sub': 'el {d} por {u}. Las filas de abajo son el archivo original, sin cambios.',
      'xl.flag.soldadura': 'Solo SOLDADURA — sin máquina de corte. Queda fuera del nesting hasta asignar máquina.',
      'xl.flag.cda': 'Código de Almacén (C.D.A.) vacío', 'xl.flag.frac': 'Largo escrito como fracción ({v}) — se lee {d}"',
      'xl.legend': 'Resaltado: {a} líneas sin máquina de corte · {b} C.D.A. vacíos · {c} largos con fracción', 'xl.done': 'Lote OT {wo} importado — {n} líneas.',
    },
  });

  const EX = () => App.DATA.excel || { headers: [], rows: [] };
  const COLS = 'ABCDEFG';

  // ------------------------------------------------------------------ import flow
  App.startImport = function () {
    if (App.state.imported) { App.open('batch-overview'); return; }
    filePicker();
  };

  function filePicker() {
    const ex = EX();
    const dt = new Date(ex.modified);
    const dateStr = dt.toLocaleString(App.state.lang === 'es' ? 'es-MX' : 'en-US', { year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit' });
    let selected = false;
    const nameInput = h('input.mn-fp-name', { type: 'text', value: '', spellcheck: 'false' });
    const openBtn = UI.button(t('fp.open'), { cta: true, disabled: true });
    const statusEl = h('div.mn-fp-status', t('fp.items'));
    const row = h('div.mn-fp-row', { role: 'row', tabindex: '0' },
      h('div.mn-fp-cell.mod-name', h('span.mn-fp-xls', icon('file-spreadsheet')), h('span', ex.file_name)),
      h('div.mn-fp-cell', dateStr), h('div.mn-fp-cell', t('fp.type')), h('div.mn-fp-cell.mod-size', F.bytes(ex.size_bytes)));
    const select = () => { selected = true; row.classList.add('is-selected'); nameInput.value = ex.file_name; openBtn.disabled = false; statusEl.textContent = t('fp.selected', { s: F.bytes(ex.size_bytes) }); };
    row.addEventListener('click', select);
    row.addEventListener('dblclick', () => { select(); doOpen(); });
    const navItem = (ic, label, o) => h('div.mn-fp-nav' + (o && o.active ? '.is-active' : '') + (o && o.child ? '.mod-child' : ''), icon(ic), h('span', label));
    const body = h('div.mn-fp', null,
      h('div.mn-fp-bar', null,
        h('div.mn-fp-navbtns', icon('arrow-left'), icon('arrow-right'), icon('arrow-up')),
        h('div.mn-fp-path', icon('monitor'), h('span', t('fp.thispc')), icon('chevron-right'), h('span', t('fp.downloads')), icon('chevron-right'), h('span.mn-strong', 'sierra cinta')),
        h('div.mn-fp-search', icon('search'), h('span', t('fp.search')))),
      h('div.mn-fp-main', null,
        h('div.mn-fp-side', null,
          h('div.mn-fp-group', t('fp.quick')),
          navItem('monitor', t('fp.desktop')), navItem('download', t('fp.downloads')), navItem('folder', 'sierra cinta', { active: true, child: true }), navItem('file-text', t('fp.documents')),
          h('div.mn-fp-group', t('fp.thispc')), navItem('hard-drive', 'Windows (C:)'), navItem('workflow', t('fp.network'))),
        h('div.mn-fp-list', null,
          h('div.mn-fp-head', h('div.mn-fp-cell.mod-name', t('fp.colName')), h('div.mn-fp-cell', t('fp.colDate')), h('div.mn-fp-cell', t('fp.colType')), h('div.mn-fp-cell.mod-size', t('fp.colSize'))),
          row,
          h('div.mn-fp-hint', icon('info'), h('span', t('fp.hint'))))),
      h('div.mn-fp-foot', null,
        statusEl,
        h('div.mn-fp-fileline', h('label', t('fp.fileName')), nameInput, UI.select({ options: [{ value: 'x', label: t('fp.filter') }], value: 'x' }))));
    const m = UI.modal({ title: t('fp.title'), content: body, cls: 'mn-fp-modal', width: 940,
      buttons: [{ label: t('c.cancel') }] });
    m.modal.querySelector('.modal-button-container').prepend(openBtn);
    openBtn.addEventListener('click', doOpen);
    function doOpen() { if (!selected) return; m.close(); parsing(); }
    setTimeout(() => row.focus(), 0);
  }

  function parsing() {
    const ex = EX();
    const steps = [
      t('ps.s1', { f: ex.file_name, s: F.num(ex.size_bytes) + ' bytes' }),
      t('ps.s2', { sh: ex.sheet, r: ex.rows.length + 1, c: ex.headers.length }),
      t('ps.s3', { cols: ex.headers.slice(0, 3).join(', ') + ', …' }),
      t('ps.s4', { n: new Set(ex.rows.map((r) => (/^\[(\d+)\]/.exec(r[5] || '') || [])[1])).size }),
      t('ps.s5'),
    ];
    const bar = h('div.mn-progress', h('div.mn-progress-fill'));
    const list = h('div.mn-parse-steps', steps.map((s) => h('div.mn-parse-step', h('span.mn-parse-ic', icon('circle')), h('span', s))));
    const m = UI.modal({ title: t('ps.title'), content: h('div', bar, list), width: 560, dismissable: false });
    m.modal.querySelector('.modal-close-button').style.display = 'none';
    let i = 0;
    const tick = () => {
      const items = list.children;
      if (i > 0) { items[i - 1].classList.add('is-done'); items[i - 1].querySelector('.mn-parse-ic').replaceChildren(icon('check-circle')); }
      if (i < items.length) { items[i].classList.add('is-active'); items[i].querySelector('.mn-parse-ic').replaceChildren(icon('loader')); }
      bar.firstChild.style.width = Math.round((i / steps.length) * 100) + '%';
      i++;
      if (i <= steps.length) setTimeout(tick, i === 1 ? 250 : 330);
      else setTimeout(() => { m.close(); App.open('excel-preview', { mode: 'import' }); }, 280);
    };
    tick();
  }

  // ------------------------------------------------------------------ start page
  function renderStart(el, ctx) {
    const s = App.state;
    const page = h('div.mn-page.mn-start');
    const pill = (ic, label, fn, cta) => {
      const b = h('div.text-icon-button.mod-pill.empty-state-action' + (cta ? '.mn-pill-cta' : ''), h('span.text-button-icon', icon(ic)), h('span.text-button-label', label));
      b.addEventListener('click', fn); return b;
    };
    if (!s.imported) {
      page.appendChild(h('div.mn-hero', null,
        h('div.mn-hero-mark', icon('scissors', { size: 30, stroke: 1.5 })),
        h('div.mn-hero-title', t('st.hero')),
        h('div.mn-hero-sub', t('st.hero.sub')),
        h('div.empty-state-action-list.mn-hero-actions', null,
          pill('file-up', t('shell.importBatch'), () => App.startImport(), true),
          pill('workflow', t('st.browse'), () => App.open('snap-stock')),
          pill('package', t('st.master'), () => App.open('material-master')),
          pill('help', t('st.about'), () => { const b = document.querySelector('.workspace-drawer-vault-actions .clickable-icon'); if (b) b.click(); }))));
    } else {
      const b = s.batch;
      page.appendChild(UI.page({ title: t('st.imported', { wo: b.wo }), icon: 'file-check', sub: t('st.imported.sub', { d: F.dateTime(b.imported_at), u: b.imported_by, f: b.source_file }),
        actions: [UI.button(t('st.goDq'), { icon: 'list-checks', onClick: () => App.open('data-quality') }), UI.button(t('st.goOverview'), { cta: true, icon: 'dashboard', onClick: () => App.open('batch-overview') })] },
        UI.stepper(s.status, { compact: true })));
    }
    // how it works
    const flow = [['file-up', 'st.f1'], ['list-checks', 'st.f2'], ['layers', 'st.f3'], ['shield-check', 'st.f4'], ['warehouse', 'st.f5'], ['tablet', 'st.f6']];
    page.appendChild(UI.section(t('st.flow')));
    page.appendChild(h('div.mn-flow', flow.map(([ic, k], i) => h('div.mn-flow-step', h('div.mn-flow-n', String(i + 1)), h('div.mn-flow-ic', icon(ic)), h('div.mn-flow-label', t(k))))));
    // sources
    page.appendChild(UI.section(t('st.sources'), { sub: t('st.sources.sub') }));
    const src = (key, ic, titleK, descK, open) => {
      const c = UI.card({ title: t(titleK), icon: ic, sub: t(descK), cls: 'mn-src-card' + (open ? ' is-clickable' : '') }, h('div.mn-src-prov', App.SOURCES[key].long()));
      if (open) c.addEventListener('click', () => App.open(open));
      return c;
    };
    page.appendChild(h('div.mn-grid-2', src('excel', 'file-spreadsheet', 'st.src.excel', 'st.src.excel.d', 'excel-preview'), src('stock', 'database', 'st.src.stock', 'st.src.stock.d', 'snap-stock'),
      src('demand', 'workflow', 'st.src.demand', 'st.src.demand.d', 'snap-demand'), src('bom', 'link', 'st.src.bom', 'st.src.bom.d', 'snap-parts')));
    el.appendChild(page);
    void ctx;
  }

  // ------------------------------------------------------------------ excel preview
  function flagsFor(r) {
    const f = {};
    if (!/SIERRA CINTA|PENDULO|METALERA/.test(r[3] || '')) f[3] = t('xl.flag.soldadura');
    if (r[4] == null || r[4] === '') f[4] = t('xl.flag.cda');
    const m = /\sX\s+((\d+)\s+(\d+)\/(\d+))\s*$/.exec(r[0] || '');
    if (m) f[0] = t('xl.flag.frac', { v: m[1], d: F.num(+m[2] + m[3] / m[4], 3) });
    return f;
  }
  function renderExcel(el, ctx) {
    const ex = EX();
    const s = App.state;
    ctx.local.table = ctx.local.table || {};
    const rows = ex.rows.map((r, i) => ({ n: i + 2, r, flags: flagsFor(r) }));
    const counts = { a: rows.filter((x) => x.flags[3]).length, b: rows.filter((x) => x.flags[4]).length, c: rows.filter((x) => x.flags[0]).length };
    const page = UI.page({ title: ex.file_name, icon: 'file-spreadsheet', sub: App.SOURCES.excel.long(), badges: [UI.real('excel')] });
    if (!s.imported) {
      page.appendChild(h('div.mn-banner.mod-accent', null,
        h('div.mn-banner-ic', icon('eye')),
        h('div.mn-banner-text', h('div.mn-banner-title', t('xl.preview')), h('div.mn-banner-sub', t('xl.preview.sub', { r: ex.rows.length, sh: ex.sheet }))),
        h('div.mn-banner-actions', UI.button(t('c.cancel'), { onClick: () => App.closeTab('excel-preview') }),
          UI.button(t('xl.import', { n: ex.rows.length }), { cta: true, icon: 'download', onClick: () => {
            App.importBatch();
            UI.notice(t('xl.done', { wo: App.meta.wo, n: ex.rows.length }), { tone: 'success' });
            App.open('batch-overview');
          } }))));
    } else {
      page.appendChild(h('div.mn-banner.mod-green', null, h('div.mn-banner-ic', icon('check-circle')),
        h('div.mn-banner-text', h('div.mn-banner-title', t('xl.importedAs', { wo: s.batch.wo })), h('div.mn-banner-sub', t('xl.importedAs.sub', { d: F.dateTime(s.batch.imported_at), u: s.batch.imported_by }))),
        h('div.mn-banner-actions', UI.button(t('st.goOverview'), { icon: 'dashboard', onClick: () => App.open('batch-overview') }))));
    }
    const cell = (x, ci) => {
      const v = x.r[ci];
      const flag = x.flags[ci];
      const txt = v == null || v === '' ? '' : esc(typeof v === 'number' ? String(v) : v);
      return flag ? `<span class="mn-xl-flag${ci === 0 ? ' mod-info' : ''}" data-tip="${esc(flag)}">${txt || '&nbsp;'}</span>` : txt;
    };
    const columns = [{ key: 'n', label: '', align: 'right', cls: 'mn-xl-rownum', value: (x) => x.n, html: (x) => String(x.n), search: false }].concat(
      ex.headers.map((hd, ci) => ({
        key: 'c' + ci, label: COLS[ci] + '  ·  ' + hd, tip: hd, value: (x) => x.r[ci], html: (x) => cell(x, ci),
        align: typeof (ex.rows[0] || [])[ci] === 'number' ? 'right' : null, cls: ci === 0 || ci === 5 ? 'mn-xl-wide' : '',
      })));
    page.appendChild(UI.table({ rows, columns, state: ctx.local.table, rowKey: (x) => String(x.n), dense: true, cls: 'mn-xl', maxHeight: 'calc(100vh - 370px)',
      rowClass: (x) => (Object.keys(x.flags).some((k) => k !== '0') ? 'is-warn' : ''),
      filters: [{ key: 'flag', label: t('c.status'), options: [{ value: 'flag', label: '⚑ ' + t('c.warning') }], test: (x) => Object.keys(x.flags).length > 0 }],
      toolbarExtra: [h('span.mn-smaller.mn-muted', t('xl.legend', counts))] }));
    el.appendChild(page);
  }

  App.registerView({ id: 'start', title: 'st.title', folder: 'root', order: 1, icon: 'home', roles: ['planning'], render: renderStart });
  App.registerView({ id: 'excel-preview', title: () => EX().file_name ? EX().file_name.replace(/\.xlsx$/i, '') : 'xl.title', folder: 'odoo', order: 1, icon: 'file-spreadsheet', fileTag: 'xlsx', roles: ['planning'], render: renderExcel });
})();
