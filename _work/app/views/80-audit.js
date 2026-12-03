/* ==========================================================================
   views/80-audit.js — audit log (plan §9, ISO 9001 traceability): every change with
   user, time, table, row, field, old → new and reason. Reads App.state.audit.
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;

  I18N.add({
    en: {
      'au.title': 'Audit log', 'au.sub': 'Every manual change and status change, with user, time, old and new value (plan §9, ISO 9001 traceability). This demo keeps it in memory; Reset demo clears it.',
      'au.empty': 'No changes yet', 'au.empty.body': 'Import the batch, assign a machine on Data quality or edit a value in the material master — each change appears here.',
      'au.entries': 'Entries', 'au.users': 'Users', 'au.tables': 'Tables', 'au.last': 'Last change', 'au.change': 'Change',
    },
    es: {
      'au.title': 'Bitácora', 'au.sub': 'Cada cambio manual y de estado, con usuario, hora, valor anterior y nuevo (plan §9, trazabilidad ISO 9001). La demo la guarda en memoria; Reiniciar demo la borra.',
      'au.empty': 'Aún no hay cambios', 'au.empty.body': 'Importa el lote, asigna una máquina en Calidad de datos o edita un valor en el maestro — cada cambio aparece aquí.',
      'au.entries': 'Registros', 'au.users': 'Usuarios', 'au.tables': 'Tablas', 'au.last': 'Último cambio', 'au.change': 'Cambio',
    },
  });

  function fmtVal(v) {
    if (v == null || v === '') return '<span class="mn-null">∅</span>';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    return esc(typeof v === 'number' ? String(v) : v);
  }

  function render(el, ctx) {
    const A = App.state.audit.slice().reverse();
    const page = UI.page({ title: t('au.title'), icon: 'history', sub: t('au.sub'),
      actions: [UI.button(t('c.export'), { icon: 'download', disabled: !A.length, onClick: () => UI.downloadCsv('audit-log.csv', A, [
        { label: 'time', value: (e) => e.at }, { label: 'user', value: (e) => e.user }, { label: 'role', value: (e) => e.role }, { label: 'table', value: (e) => e.table },
        { label: 'row', value: (e) => e.row }, { label: 'field', value: (e) => e.field }, { label: 'old', value: (e) => e.old }, { label: 'new', value: (e) => e.new }, { label: 'reason', value: (e) => e.reason }]) })] });
    if (!A.length) { page.appendChild(UI.card({}, UI.empty({ icon: 'history', title: t('au.empty'), body: t('au.empty.body') }))); el.appendChild(page); return; }
    const tables = Array.from(new Set(A.map((e) => e.table))).sort();
    const users = Array.from(new Set(A.map((e) => e.user))).sort();
    page.appendChild(UI.stats([
      { label: t('au.entries'), value: A.length, icon: 'list' }, { label: t('au.users'), value: users.length, icon: 'user', sub: users.join(', ') },
      { label: t('au.tables'), value: tables.length, icon: 'database', sub: tables.join(', ') }, { label: t('au.last'), value: F.time(A[0].at), icon: 'clock', sub: A[0].user + ' · ' + A[0].table },
    ]));
    page.appendChild(h('div.mn-gap'));
    ctx.local.t = ctx.local.t || {};
    page.appendChild(UI.table({ rows: A, state: ctx.local.t, rowKey: (e) => String(e.id), maxHeight: 'calc(100vh - 360px)',
      filters: [{ key: 'table', label: t('c.table'), options: tables.map((x) => ({ value: x, label: x })), test: (e, v) => e.table === v },
        { key: 'user', label: t('c.user'), options: users.map((x) => ({ value: x, label: x })), test: (e, v) => e.user === v }],
      columns: [
        { key: 'id', label: '#', align: 'right', html: (e) => `<span class="mn-muted">${e.id}</span>` },
        { key: 'at', label: t('c.time'), html: (e) => `<span class="mn-num">${esc(F.dateTime(e.at))}</span>` },
        { key: 'user', label: t('c.user'), html: (e) => `<span class="mn-strong">${esc(e.user)}</span> <span class="mn-muted mn-smaller">${esc(t('role.' + e.role))}</span>` },
        { key: 'table', label: t('c.table'), html: (e) => `<span class="mn-mono">${esc(e.table)}</span>` },
        { key: 'row', label: t('c.row'), html: (e) => `<span class="mn-trunc" style="max-width:220px">${esc(e.row)}</span>` },
        { key: 'field', label: t('c.field'), html: (e) => `<span class="mn-mono">${esc(e.field)}</span>` },
        { key: 'chg', label: t('au.change'), value: (e) => String(e.old) + ' ' + String(e.new), html: (e) => `<span class="mn-chg"><span class="mn-chg-old">${fmtVal(e.old)}</span><span class="mn-chg-arrow">→</span><span class="mn-chg-new">${fmtVal(e.new)}</span></span>` },
        { key: 'reason', label: t('c.reason'), cls: 'mod-wrap', html: (e) => (e.reason ? esc(e.reason) : '<span class="mn-null">—</span>') },
      ] }));
    el.appendChild(page);
  }

  App.registerView({ id: 'audit', title: 'au.title', folder: 'reports', order: 90, icon: 'history', roles: ['planning', 'admin'], render });
})();
