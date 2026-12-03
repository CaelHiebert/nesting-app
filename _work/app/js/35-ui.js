/* ==========================================================================
   35-ui.js — UI kit (window.UI). Obsidian classes where Obsidian has the thing,
   .mn-* classes (css/app.css, built only from Obsidian CSS variables) where it doesn't.

   CONTRACT — every function returns a DOM node unless stated otherwise
   Badges / tags
     UI.badge(text, tone?, tip?)        tone: accent|blue|green|orange|red|purple|cyan|yellow|gray
     UI.assumed(tip?)                   orange dashed "assumed" (placeholder value, editable)
     UI.notLoaded(tip?)                 grey dashed "not loaded" (missing data — never show 0)
     UI.real(sourceKey)                 "real · <source>" with full provenance tooltip (App.SOURCES)
     UI.sample(tip?)                    purple "SAMPLE" (demo-made data)
     UI.edited(user)                    blue "edited"
     UI.sev(sev)                        blocker|error|warning|info
     UI.machine(id)                     machine chip (SIERRA CINTA / PENDULO / METALERA / held)
     UI.statusBadge(status)             batch status pill
   Layout
     UI.page({title, sub, icon, actions:[nodes], badges:[nodes]}, ...children)  standard page frame
     UI.section(title, {sub, actions, icon, count}) section header
     UI.card({title, sub, actions, cls}, ...children)
     UI.stats([statSpec]) / UI.stat({label, value, unit, sub, tone, badge, tip, icon})
     UI.kv([[label, valueNode|string], ...], {cols})   label/value grid for details
     UI.callout(type, title, body)       Obsidian callout: info|tip|warning|error|success|question|note
     UI.empty({icon, title, body, actions})
     UI.provenance([sourceKey...], extraText?)         "Source: …" line with tooltips
     UI.stepper(currentStatus, {compact})              batch status stepper (App.STATUSES)
   Controls
     UI.button(label, {icon, cta, warning, onClick, disabled, tip, small})
     UI.iconButton(icon, tip, onClick, {active})       .clickable-icon
     UI.select({options:[{value,label}], value, onChange, cls, tip})
     UI.segmented({options:[{value,label,count,icon}], value, onChange})
     UI.tabs({tabs:[{id,label,count,icon}], active, onChange})
     UI.toggle(checked, onChange, {disabled})          Obsidian .checkbox-container switch
     UI.numInput({value, step, min, max, unit, width, onCommit(v), disabled})  commits on change/Enter
     UI.search({value, placeholder, onInput})          Obsidian search field
   Overlays (return controllers / promises)
     UI.modal({title, content, buttons:[{label, cta, warning, onClick(close)->false keeps open}], width, cls, onClose}) -> {el, close}
     UI.confirm({title, body, ok, cancel, warning}) -> Promise<bool>
     UI.ask({title, body, label, placeholder, value, required, ok}) -> Promise<string|null>   (reason prompt)
     UI.notice(text, {tone, timeout}) -> close fn
     UI.menu(anchorElOrEvent, [{label, icon, onClick, checked, disabled, warning, desc} | {separator:true} | {heading}]) -> close fn
     Tooltips: any element (HTML or SVG) with data-tip="text" gets an Obsidian tooltip on hover.
   Data
     UI.table(opts) -> element with .setRows(rows) / .refresh()   (see the comment above table())
     UI.sparkline(values[], {labels[], width, height, tone, unit, nullText})   monthly mini bar chart
     UI.barSvg(spec, opts) -> to-scale bar drawing (see the comment above barSvg())
     UI.downloadCsv(filename, rows, columns[{label, value(r)}])
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;
  const UI = (window.UI = App.UI = {});
  const isNum = App.util.isNum;

  // ---------------------------------------------------------------- badges
  UI.badge = function (text, tone, tip) {
    return h('span.mn-badge' + (tone ? '.mod-' + tone : ''), tip ? { 'data-tip': tip } : null, text);
  };
  UI.assumed = function (tip) {
    return h('span.mn-badge.mod-assumed', { 'data-tip': tip || t('b.assumed.tip') }, t('b.assumed'));
  };
  UI.notLoaded = function (tip) {
    return h('span.mn-badge.mod-notloaded', { 'data-tip': tip || t('b.notLoaded.tip') }, t('b.notLoaded'));
  };
  UI.real = function (key) {
    const s = App.SOURCES[key] || App.SOURCES.excel;
    return h('span.mn-badge.mod-real', { 'data-tip': s.long() }, t('b.real') + ' · ' + s.short());
  };
  UI.sample = function (tip) { return h('span.mn-badge.mod-sample', { 'data-tip': tip || t('b.sample.tip') }, t('b.sample')); };
  UI.edited = function (user) { return h('span.mn-badge.mod-edited', { 'data-tip': t('b.edited.tip', { user: user || App.user() }) }, t('b.edited')); };
  const SEV_TONE = { blocker: 'red', error: 'red', warning: 'orange', info: 'blue', ok: 'green' };
  UI.sev = function (sev) { return h('span.mn-badge.mod-' + (SEV_TONE[sev] || 'gray') + '.mn-sev', t('c.sev.' + sev)); };
  const MACH_CLS = { 'SIERRA CINTA': 'sc', PENDULO: 'pe', METALERA: 'me' };
  UI.machineHtml = function (id) {
    if (!id) return `<span class="mn-mach mod-none">${esc(t('c.unassigned'))}</span>`;
    return `<span class="mn-mach mod-${MACH_CLS[id] || 'x'}">${esc(id)}</span>`;
  };
  UI.machine = function (id) { const d = h('span'); d.innerHTML = UI.machineHtml(id); return d.firstChild; };
  UI.statusBadge = function (st) { return h('span.mn-status.mod-' + st, t('status.' + st)); };

  // ---------------------------------------------------------------- layout
  UI.page = function (o, ...kids) {
    return h('div.mn-page', null,
      h('div.mn-page-head', null,
        h('div.mn-page-titles', null,
          h('div.mn-page-title', null, o.icon ? icon(o.icon) : null, h('span', o.title), o.badges ? h('span.mn-page-badges', o.badges) : null),
          o.sub ? h('div.mn-page-sub', o.sub) : null),
        o.actions && o.actions.length ? h('div.mn-page-actions', o.actions) : null),
      kids);
  };
  UI.section = function (title, o) {
    o = o || {};
    return h('div.mn-section', null,
      h('div.mn-section-title', null, o.icon ? icon(o.icon) : null, h('span', title),
        o.count != null ? h('span.mn-count', String(o.count)) : null, o.badges || null),
      o.sub ? h('div.mn-section-sub', o.sub) : null,
      o.actions ? h('div.mn-section-actions', o.actions) : null);
  };
  UI.card = function (o, ...kids) {
    o = o || {};
    return h('div.mn-card' + (o.cls ? '.' + o.cls.split(' ').join('.') : ''), null,
      o.title || o.actions ? h('div.mn-card-head', null,
        h('div.mn-card-titles', null, o.title ? h('div.mn-card-title', null, o.icon ? icon(o.icon) : null, o.title) : null, o.sub ? h('div.mn-card-sub', o.sub) : null),
        o.actions ? h('div.mn-card-actions', o.actions) : null) : null,
      kids);
  };
  UI.stat = function (o) {
    return h('div.mn-stat' + (o.tone ? '.mod-' + o.tone : ''), o.tip ? { 'data-tip': o.tip } : null,
      h('div.mn-stat-label', null, o.icon ? icon(o.icon) : null, o.label),
      h('div.mn-stat-value', null, o.value instanceof Node ? o.value : String(o.value), o.unit ? h('span.mn-stat-unit', o.unit) : null),
      o.sub || o.badge ? h('div.mn-stat-sub', null, o.sub || null, o.badge || null) : null);
  };
  UI.stats = function (list, cls) { return h('div.mn-stats' + (cls ? '.' + cls : ''), list.map(UI.stat)); };
  UI.kv = function (pairs, o) {
    o = o || {};
    return h('div.mn-kv', { style: o.cols ? `grid-template-columns: repeat(${o.cols}, max-content minmax(0, 1fr))` : null },
      pairs.filter(Boolean).map(([k, v]) => [h('div.mn-kv-k', k), h('div.mn-kv-v', v instanceof Node || Array.isArray(v) ? v : (v == null ? '—' : String(v)))]));
  };
  const CALLOUT_ICON = { info: 'info', tip: 'zap', warning: 'alert-triangle', error: 'x-circle', success: 'check-circle', question: 'help', note: 'pencil', example: 'list' };
  UI.callout = function (type, title, body) {
    return h('div.callout.mn-callout', { 'data-callout': type },
      h('div.callout-title', null, h('div.callout-icon', icon(CALLOUT_ICON[type] || 'info')), h('div.callout-title-inner', title)),
      body ? h('div.callout-content', typeof body === 'string' ? h('p', body) : body) : null);
  };
  UI.empty = function (o) {
    return h('div.mn-empty', null,
      o.icon ? h('div.mn-empty-icon', icon(o.icon, { size: 40, stroke: 1.25 })) : null,
      h('div.mn-empty-title', o.title), o.body ? h('div.mn-empty-body', o.body) : null,
      o.actions ? h('div.mn-empty-actions', o.actions) : null);
  };
  UI.provenance = function (keys, extra) {
    return h('div.mn-prov', null, icon('database'), h('span.mn-prov-label', t('c.source') + ':'),
      keys.map((k, i) => { const s = App.SOURCES[k]; return [i ? h('span.mn-prov-sep', '·') : null, h('span.mn-prov-src', { 'data-tip': s.long() }, s.short())]; }),
      extra ? h('span.mn-prov-extra', extra) : null);
  };
  UI.stepper = function (current, o) {
    o = o || {};
    const S = App.STATUSES; const ci = S.indexOf(current);
    return h('div.mn-stepper' + (o.compact ? '.mod-compact' : ''), S.map((st, i) =>
      h('div.mn-step' + (i < ci ? '.is-done' : i === ci ? '.is-current' : ''), { 'data-tip': t('status.' + st + '.desc') },
        h('div.mn-step-dot', i < ci ? icon('check') : String(i + 1)),
        h('div.mn-step-text', null, h('div.mn-step-label', t('status.' + st)), o.compact ? null : h('div.mn-step-desc', t('status.' + st + '.desc'))))));
  };

  // ---------------------------------------------------------------- controls
  UI.button = function (label, o) {
    o = o || {};
    const b = h('button' + (o.cta ? '.mod-cta' : '') + (o.warning ? '.mod-warning' : '') + (o.small ? '.mn-btn-small' : '') + (o.cls ? '.' + o.cls : ''),
      { disabled: !!o.disabled, 'data-tip': o.tip || null, type: 'button' }, o.icon ? icon(o.icon) : null, label ? h('span', label) : null);
    if (o.onClick) b.addEventListener('click', (e) => { if (!b.disabled) o.onClick(e); });
    return b;
  };
  UI.iconButton = function (name, tip, onClick, o) {
    o = o || {};
    const b = h('div.clickable-icon' + (o.active ? '.is-active' : '') + (o.cls ? '.' + o.cls : ''), { 'aria-label': tip, 'data-tip': tip, role: 'button', tabindex: '0' }, icon(name));
    if (onClick) b.addEventListener('click', onClick);
    return b;
  };
  UI.select = function (o) {
    const s = h('select.dropdown' + (o.cls ? '.' + o.cls : ''), { 'data-tip': o.tip || null, disabled: !!o.disabled },
      o.options.map((x) => h('option', { value: x.value == null ? '' : x.value, selected: String(x.value == null ? '' : x.value) === String(o.value == null ? '' : o.value) }, x.label)));
    if (o.onChange) s.addEventListener('change', () => o.onChange(s.value));
    return s;
  };
  UI.segmented = function (o) {
    const el = h('div.mn-seg', o.options.map((x) => {
      const b = h('button.mn-seg-btn' + (String(x.value) === String(o.value) ? '.is-active' : ''), { type: 'button', 'data-tip': x.tip || null },
        x.icon ? icon(x.icon) : null, h('span', x.label), x.count != null ? h('span.mn-seg-count', String(x.count)) : null);
      b.addEventListener('click', () => {
        el.querySelectorAll('.mn-seg-btn').forEach((n) => n.classList.remove('is-active'));
        b.classList.add('is-active'); o.onChange && o.onChange(x.value);
      });
      return b;
    }));
    return el;
  };
  UI.tabs = function (o) {
    return h('div.mn-tabs', o.tabs.map((x) => {
      const b = h('div.mn-tab' + (x.id === o.active ? '.is-active' : ''), { role: 'tab' },
        x.icon ? icon(x.icon) : null, h('span', x.label), x.count != null ? h('span.mn-count', String(x.count)) : null);
      b.addEventListener('click', () => o.onChange && o.onChange(x.id));
      return b;
    }));
  };
  UI.toggle = function (checked, onChange, o) {
    o = o || {};
    const c = h('div.checkbox-container' + (checked ? '.is-enabled' : '') + (o.disabled ? '.is-disabled' : ''), { 'data-tip': o.tip || null },
      h('input', { type: 'checkbox', tabindex: '0', checked: !!checked }));
    c.addEventListener('click', (e) => {
      e.preventDefault();
      if (o.disabled) return;
      const v = !c.classList.contains('is-enabled');
      c.classList.toggle('is-enabled', v);
      onChange && onChange(v);
    });
    return c;
  };
  UI.numInput = function (o) {
    const inp = h('input.mn-num', { type: 'number', value: o.value == null ? '' : o.value, step: o.step || 'any', min: o.min, max: o.max, disabled: !!o.disabled, style: o.width ? `width:${o.width}px` : null });
    const commit = () => {
      const v = inp.value === '' ? null : parseFloat(inp.value);
      if (v === o.value || (v == null && o.value == null)) return;
      if (v == null || !isFinite(v) || (o.min != null && v < o.min) || (o.max != null && v > o.max)) { inp.value = o.value == null ? '' : o.value; inp.classList.add('is-invalid'); setTimeout(() => inp.classList.remove('is-invalid'), 900); return; }
      o.onCommit && o.onCommit(v);
    };
    inp.addEventListener('change', commit);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { inp.value = o.value == null ? '' : o.value; inp.blur(); } });
    return o.unit ? h('span.mn-num-wrap', inp, h('span.mn-num-unit', o.unit)) : inp;
  };
  UI.search = function (o) {
    const inp = h('input', { type: 'search', placeholder: o.placeholder || t('c.search'), value: o.value || '', spellcheck: 'false', enterkeyhint: 'search' });
    const wrap = h('div.search-input-container.mn-search', inp, h('div.search-input-clear-button', { 'aria-label': t('c.clear') }));
    wrap.lastChild.addEventListener('click', () => { inp.value = ''; o.onInput && o.onInput(''); inp.focus(); });
    inp.addEventListener('input', () => o.onInput && o.onInput(inp.value));
    return wrap;
  };

  // ---------------------------------------------------------------- overlays
  function layer() { return document.querySelector('.app-container') || document.body; }

  UI.modal = function (o) {
    const bg = h('div.modal-bg', { style: 'opacity: 0.85' });
    const closeBtn = h('div.modal-close-button', { 'aria-label': t('shell.close') });
    const content = h('div.modal-content');
    if (o.content instanceof Node) content.appendChild(o.content);
    else if (typeof o.content === 'string') content.appendChild(h('p.mn-modal-text', o.content));
    const btns = (o.buttons || []).length ? h('div.modal-button-container') : null;
    const modal = h('div.modal' + (o.cls ? '.' + o.cls.split(' ').join('.') : ''), { style: o.width ? `width:${o.width}px` : null, role: 'dialog' },
      closeBtn, o.title ? h('div.modal-header', h('div.modal-title', o.title)) : null, content, btns);
    const el = h('div.modal-container.mod-dim', bg, modal);
    let closed = false;
    function close(v) {
      if (closed) return; closed = true;
      el.remove(); document.removeEventListener('keydown', onKey, true);
      o.onClose && o.onClose(v);
    }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    if (btns) for (const b of o.buttons) {
      const btn = UI.button(b.label, { cta: b.cta, warning: b.warning, icon: b.icon, disabled: b.disabled, cls: b.secondary ? 'mod-secondary' : '' });
      btn.addEventListener('click', () => { const r = b.onClick ? b.onClick(close, btn) : undefined; if (r !== false) close(b.value); });
      btns.appendChild(btn);
    }
    closeBtn.addEventListener('click', () => close());
    if (o.dismissable !== false) bg.addEventListener('click', () => close());
    document.addEventListener('keydown', onKey, true);
    layer().appendChild(el);
    const focusEl = modal.querySelector('[autofocus]') || modal.querySelector('input, textarea, select') || modal.querySelector('button.mod-cta');
    if (focusEl) setTimeout(() => focusEl.focus(), 0);
    return { el, modal, content, close };
  };
  UI.confirm = function (o) {
    return new Promise((res) => {
      let v = false;
      UI.modal({ title: o.title, content: o.body, width: o.width || 460,
        buttons: [{ label: o.cancel || t('c.cancel') }, { label: o.ok || t('c.ok'), cta: !o.warning, warning: !!o.warning, onClick: () => { v = true; } }],
        onClose: () => res(v) });
    });
  };
  UI.ask = function (o) {
    return new Promise((res) => {
      let v = null;
      const ta = h('textarea.mn-ask-input', { rows: 2, placeholder: o.placeholder || '', autofocus: true });
      ta.value = o.value || '';
      const err = h('div.mn-ask-error');
      const body = h('div.mn-ask', o.body ? h('p.mn-modal-text', o.body) : null, h('label.mn-ask-label', o.label || t('c.reason')), ta, err);
      const m = UI.modal({ title: o.title, content: body, width: o.width || 480,
        buttons: [{ label: t('c.cancel') }, { label: o.ok || t('c.save'), cta: true, onClick: () => {
          const s = ta.value.trim();
          if (o.required && !s) { err.textContent = t('c.reasonRequired'); ta.focus(); return false; }
          v = s;
        } }],
        onClose: () => res(v) });
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); m.modal.querySelector('button.mod-cta').click(); } });
    });
  };
  let noticeBox = null;
  UI.notice = function (text, o) {
    o = o || {};
    if (!noticeBox || !noticeBox.isConnected) { noticeBox = h('div.notice-container'); layer().appendChild(noticeBox); }
    const n = h('div.notice' + (o.tone ? '.mn-notice-' + o.tone : ''), null,
      h('div.mn-notice-row', null, o.tone ? icon(o.tone === 'warning' ? 'alert-triangle' : o.tone === 'error' ? 'x-circle' : o.tone === 'success' ? 'check-circle' : 'info') : null, h('span', text)));
    const close = () => n.remove();
    n.addEventListener('click', close);
    noticeBox.appendChild(n);
    setTimeout(close, o.timeout || 4200);
    return close;
  };
  let openMenu = null;
  UI.menu = function (anchor, items) {
    if (openMenu) openMenu();
    const scroll = h('div.menu-scroll');
    const menu = h('div.menu', scroll);
    for (const it of items) {
      if (!it) continue;
      if (it.separator) { scroll.appendChild(h('div.menu-separator')); continue; }
      if (it.heading) { scroll.appendChild(h('div.menu-item.is-label.mn-menu-heading', it.heading)); continue; }
      const row = h('div.menu-item' + (it.disabled ? '.is-disabled' : '') + (it.warning ? '.is-warning' : '') + (it.checked ? '.mod-selected' : ''), null,
        h('div.menu-item-icon', it.icon ? icon(it.icon) : null),
        h('div.menu-item-title', null, it.label, it.desc ? h('div.menu-item-desc', it.desc) : null),
        it.checked ? h('div.menu-item-icon.mn-menu-check', icon('check')) : null);
      row.addEventListener('mouseenter', () => { scroll.querySelectorAll('.selected').forEach((n) => n.classList.remove('selected')); row.classList.add('selected'); });
      row.addEventListener('mouseleave', () => row.classList.remove('selected'));
      row.addEventListener('click', (e) => { e.stopPropagation(); if (it.disabled) return; close(); it.onClick && it.onClick(); });
      scroll.appendChild(row);
    }
    layer().appendChild(menu);
    let x, y;
    if (anchor && anchor.getBoundingClientRect) { const r = anchor.getBoundingClientRect(); x = r.left; y = r.bottom + 4; }
    else if (anchor && anchor.clientX != null) { x = anchor.clientX; y = anchor.clientY; }
    else { x = 100; y = 100; }
    const mr = menu.getBoundingClientRect();
    if (x + mr.width > window.innerWidth - 8) x = Math.max(8, window.innerWidth - mr.width - 8);
    if (y + mr.height > window.innerHeight - 8) {
      y = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect().top - mr.height - 4 : window.innerHeight - mr.height - 8;
      y = Math.max(8, y);
    }
    menu.style.left = x + 'px'; menu.style.top = y + 'px';
    function onDoc(e) { if (!menu.contains(e.target)) close(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    function close() { menu.remove(); document.removeEventListener('mousedown', onDoc, true); document.removeEventListener('keydown', onKey, true); if (openMenu === close) openMenu = null; }
    setTimeout(() => { document.addEventListener('mousedown', onDoc, true); document.addEventListener('keydown', onKey, true); }, 0);
    openMenu = close;
    return close;
  };

  // tooltips: [data-tip] on any element (HTML or SVG)
  let tipEl = null, tipFor = null;
  function hideTip() { if (tipEl) { tipEl.remove(); tipEl = null; tipFor = null; } }
  function showTip(target) {
    const text = target.getAttribute('data-tip');
    if (!text) return;
    hideTip();
    tipFor = target;
    tipEl = h('div.tooltip.mn-tooltip', null, text, h('div.tooltip-arrow'));
    document.body.appendChild(tipEl);
    const r = target.getBoundingClientRect();
    const tr = tipEl.getBoundingClientRect();
    let top = r.bottom + 8, cls = '';
    if (top + tr.height > window.innerHeight - 8) { top = r.top - tr.height - 8; cls = 'mod-top'; }
    let left = r.left + r.width / 2;
    const half = tr.width / 2;
    let shift = 0;
    if (left - half < 6) shift = 6 - (left - half);
    if (left + half > window.innerWidth - 6) shift = window.innerWidth - 6 - (left + half);
    tipEl.style.top = top + 'px'; tipEl.style.left = (left + shift) + 'px';
    if (shift) tipEl.querySelector('.tooltip-arrow').style.marginLeft = (-5 - shift) + 'px';
    if (cls) tipEl.classList.add(cls);
  }
  document.addEventListener('mouseover', (e) => {
    const tg = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
    if (tg === tipFor) return;
    if (!tg) { hideTip(); return; }
    showTip(tg);
  });
  document.addEventListener('mousedown', hideTip, true);
  document.addEventListener('scroll', hideTip, true);
  UI.hideTooltip = hideTip;

  // ---------------------------------------------------------------- table
  /*
    UI.table({
      columns: [{ key, label, tip?, width?, align?: 'right'|'center', cls?,
                  value(row) -> sortable/searchable raw value (default row[key]),
                  html(row)  -> cell HTML string (escape your text with esc()) (default esc(F of value)),
                  sort?: false, search?: false, nowrap?: true }],
      rows, rowKey(row) -> unique string,
      state: object you keep across renders (ctx.local.x = ctx.local.x || {}) — remembers search/sort/filters/expanded,
      search: true | false, searchPlaceholder,
      filters: [{ key, label, options:[{value,label}], test(row, value) -> bool }]   (value '' = all)
      detail(row) -> Node   click a row to expand it below (or onRowClick(row, ev) instead)
      rowClass(row) -> 'cls', toolbarExtra: [nodes], emptyText, maxHeight: '60vh' | px, dense: bool,
      footer(visibleRows) -> Node | string   (shown under the table, e.g. totals)
    })
    Handles ~1000 rows by building rows as one HTML string; cells are text-selectable.
  */
  UI.table = function (o) {
    const st = o.state || {};
    st.search = st.search || ''; st.filters = st.filters || {}; st.expanded = st.expanded || {};
    if (st.sortKey === undefined) { st.sortKey = o.sortKey || null; st.sortDir = o.sortDir || 1; }
    let rows = o.rows || [];
    const cols = o.columns;
    const keyOf = o.rowKey || ((r, i) => String(i));
    const valOf = (c, r) => (c.value ? c.value(r) : r[c.key]);
    let searchIndex = new WeakMap();
    function hay(r) {
      let s = searchIndex.get(r);
      if (s == null) {
        s = cols.filter((c) => c.search !== false).map((c) => { const v = valOf(c, r); return Array.isArray(v) ? v.join(' ') : v == null ? '' : String(v); }).join(' \u0001 ').toLowerCase();
        if (o.searchExtra) s += ' ' + String(o.searchExtra(r) || '').toLowerCase();
        searchIndex.set(r, s);
      }
      return s;
    }

    const wrap = h('div.mn-table-wrap' + (o.dense ? '.mod-dense' : '') + (o.cls ? '.' + o.cls : ''));
    const countEl = h('span.mn-table-count');
    let toolbar = null;
    if (o.search !== false || (o.filters && o.filters.length) || o.toolbarExtra) {
      toolbar = h('div.mn-table-toolbar');
      if (o.search !== false) {
        const s = UI.search({ value: st.search, placeholder: o.searchPlaceholder, onInput: App.util.debounce((v) => { st.search = v; renderBody(); }, 120) });
        toolbar.appendChild(s);
      }
      for (const f of o.filters || []) {
        const sel = UI.select({ options: [{ value: '', label: f.label + ': ' + t('c.all') }].concat(f.options), value: st.filters[f.key] || '', cls: 'mn-filter',
          onChange: (v) => { st.filters[f.key] = v; sel.classList.toggle('is-set', !!v); renderBody(); } });
        sel.classList.toggle('is-set', !!st.filters[f.key]);
        toolbar.appendChild(sel);
      }
      toolbar.appendChild(h('div.mn-spacer'));
      toolbar.appendChild(countEl);
      if (o.toolbarExtra) toolbar.appendChild(h('div.mn-table-extra', o.toolbarExtra));
      wrap.appendChild(toolbar);
    }
    const table = h('table.mn-table');
    const colgroup = h('colgroup', cols.map((c) => h('col', { style: c.width ? `width:${typeof c.width === 'number' ? c.width + 'px' : c.width}` : null })));
    const thead = h('thead');
    const tbody = h('tbody');
    table.append(colgroup, thead, tbody);
    const scroller = h('div.mn-table-scroll', { style: o.maxHeight ? `max-height:${typeof o.maxHeight === 'number' ? o.maxHeight + 'px' : o.maxHeight}` : null }, table);
    wrap.appendChild(scroller);
    // expanded detail rows stay within the visible width when the table scrolls sideways
    if (window.ResizeObserver) new ResizeObserver(() => { wrap.style.setProperty('--mn-scroll-w', scroller.clientWidth + 'px'); }).observe(scroller);
    const foot = h('div.mn-table-foot');
    wrap.appendChild(foot);

    function renderHead() {
      thead.innerHTML = '<tr>' + cols.map((c, i) => {
        const sortable = c.sort !== false;
        const active = st.sortKey === c.key;
        const arrow = sortable ? `<span class="mn-sort${active ? ' is-active' : ''}">${iconHtml(active ? (st.sortDir > 0 ? 'arrow-up' : 'arrow-down') : 'arrow-up-down')}</span>` : '';
        return `<th data-i="${i}" class="${c.align ? 'mod-' + c.align : ''}${sortable ? ' is-sortable' : ''}${active ? ' is-sorted' : ''}"${c.tip ? ` data-tip="${esc(c.tip)}"` : ''}><span class="mn-th">${c.align === 'right' ? arrow : ''}<span class="mn-th-label">${esc(c.label)}</span>${c.align !== 'right' ? arrow : ''}</span></th>`;
      }).join('') + '</tr>';
    }
    thead.addEventListener('click', (e) => {
      const th = e.target.closest('th'); if (!th) return;
      const c = cols[+th.dataset.i]; if (c.sort === false) return;
      if (st.sortKey === c.key) { if (st.sortDir === 1) st.sortDir = -1; else { st.sortKey = null; st.sortDir = 1; } }
      else { st.sortKey = c.key; st.sortDir = (c.align === 'right' ? -1 : 1); }
      renderHead(); renderBody();
    });

    function visible() {
      const q = st.search.trim().toLowerCase();
      const terms = q ? q.split(/\s+/) : [];
      let out = rows.filter((r) => {
        for (const f of o.filters || []) { const v = st.filters[f.key]; if (v && !f.test(r, v)) return false; }
        if (terms.length) { const s = hay(r); for (const tm of terms) if (s.indexOf(tm) < 0) return false; }
        return true;
      });
      if (st.sortKey) {
        const c = cols.find((x) => x.key === st.sortKey);
        if (c) {
          const dir = st.sortDir;
          out = out.map((r, i) => [r, c.sortValue ? c.sortValue(r) : valOf(c, r), i]).sort((a, b) => {
            const x = a[1], y = b[1];
            const xn = x == null || x === '', yn = y == null || y === '';
            if (xn || yn) return xn && yn ? a[2] - b[2] : xn ? 1 : -1;
            if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir || a[2] - b[2];
            return String(x).localeCompare(String(y), undefined, { numeric: true }) * dir || a[2] - b[2];
          }).map((x) => x[0]);
        }
      }
      return out;
    }
    function cellHtml(c, r) {
      if (c.html) return c.html(r);
      const v = valOf(c, r);
      if (v == null || v === '') return '<span class="mn-null">—</span>';
      if (typeof v === 'number') return esc(F.num(v, c.dp || 0));
      return esc(Array.isArray(v) ? v.join(', ') : v);
    }
    let lastVisible = [];
    function renderBody() {
      const vis = visible();
      lastVisible = vis;
      const parts = [];
      const details = [];
      vis.forEach((r, i) => {
        const k = keyOf(r, i);
        const open = !!(o.detail && st.expanded[k]);
        const rc = (o.rowClass ? o.rowClass(r) || '' : '') + (o.detail || o.onRowClick ? ' is-clickable' : '') + (open ? ' is-open' : '');
        parts.push(`<tr data-k="${esc(k)}" data-i="${i}" class="${rc}">` + cols.map((c) =>
          `<td class="${c.align ? 'mod-' + c.align : ''}${c.cls ? ' ' + c.cls : ''}${c.nowrap === false ? ' mod-wrap' : ''}">${cellHtml(c, r)}</td>`).join('') + '</tr>');
        if (open) { parts.push(`<tr class="mn-detail-row" data-detail="${esc(k)}"><td colspan="${cols.length}"></td></tr>`); details.push([k, r]); }
      });
      if (!vis.length) parts.push(`<tr class="mn-empty-row"><td colspan="${cols.length}">${esc(o.emptyText || t('c.noRows'))}</td></tr>`);
      tbody.innerHTML = parts.join('');
      for (const [k, r] of details) {
        const td = tbody.querySelector(`tr[data-detail="${CSS.escape(k)}"] td`);
        if (td) { const n = o.detail(r); if (n) td.appendChild(h('div.mn-detail', n)); }
      }
      countEl.textContent = vis.length === rows.length ? t('c.rows', { n: F.int(rows.length) }) : t('c.showing', { a: F.int(vis.length), b: F.int(rows.length) });
      foot.innerHTML = '';
      if (o.footer) { const f = o.footer(vis); if (f) foot.append(f instanceof Node ? f : document.createTextNode(String(f))); }
      foot.style.display = foot.childNodes.length ? '' : 'none';
    }
    tbody.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-k]'); if (!tr) return;
      if (e.target.closest('a, button, input, select, textarea, .clickable-icon, .checkbox-container, [data-action]')) return;
      const sel = window.getSelection && window.getSelection();
      if (sel && String(sel).length > 0 && tr.contains(sel.anchorNode)) return;
      const r = lastVisible[+tr.dataset.i];
      if (o.onRowClick) { o.onRowClick(r, e); return; }
      if (o.detail) { const k = tr.dataset.k; if (st.expanded[k]) delete st.expanded[k]; else st.expanded[k] = true; renderBody(); }
    });
    wrap.setRows = (r) => { rows = r || []; searchIndex = new WeakMap(); renderBody(); };
    wrap.refresh = renderBody;
    wrap.visibleRows = () => lastVisible;
    renderHead(); renderBody();
    return wrap;
  };

  // ---------------------------------------------------------------- sparkline
  UI.sparkline = function (values, o) {
    o = o || {};
    const W = o.width || 84, H = o.height || 22, n = values.length;
    if (!n || values.every((v) => v == null)) return o.nullNode || UI.notLoaded(o.nullTip);
    const max = Math.max(1e-9, ...values.map((v) => (isNum(v) ? v : 0)));
    const gap = 2, bw = (W - gap * (n - 1)) / n;
    const svg = svgEl('svg', { class: 'mn-spark' + (o.tone ? ' mod-' + o.tone : ''), viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    values.forEach((v, i) => {
      const hh = isNum(v) ? Math.max(v > 0 ? 1.5 : 0.75, (v / max) * (H - 1)) : 0;
      const tip = (o.labels ? o.labels[i] + ': ' : '') + (isNum(v) ? F.num(v, 0) + (o.unit ? ' ' + o.unit : '') : '—');
      svg.appendChild(svgEl('rect', { x: (i * (bw + gap)).toFixed(2), y: (H - hh).toFixed(2), width: bw.toFixed(2), height: hh.toFixed(2), rx: 1, class: 'mn-spark-bar' + (i === n - 1 ? ' is-last' : '') + (v === 0 ? ' is-zero' : ''), 'data-tip': tip }));
    });
    return svg;
  };

  // ---------------------------------------------------------------- bar drawing
  /*
    UI.barSvg(spec, opts) — to-scale drawing of one bar, independent of the engine's types.
      spec = { length_in, title?, subtitle?,
               segments: [{ type: 'cut'|'kerf'|'trim'|'leftover'|'scrap', start_in, length_in,
                            label?, sublabel?, tone?: 0..7 | 'blue'|'purple'|…, tip? }] }
      opts = { size: 'normal' | 'tablet' | 'mini', ruler: true, showTitle: true, width: 1000 (viewBox units),
               onSegmentClick(seg, index, event), highlight: index }
    - cut pieces are labelled blocks (label = part no., sublabel = length / C.D.A. / op. 2). Labels
      that do not fit hide gracefully (two lines -> one line -> none); the hover tooltip always works.
    - kerf = thin dark line, trim = grey hatch at the end, leftover = dashed green (usable remnant),
      scrap = red hatch. A length ruler (inches) runs underneath.
    The SVG scales to its container width (width:100%); fonts scale with it.
  */
  const TONES = ['blue', 'purple', 'cyan', 'orange', 'pink', 'yellow', 'green', 'red'];
  const SIZE = {
    mini: { barH: 16, font: 0, sub: 0, ruler: 0, title: 0 },
    normal: { barH: 34, font: 12, sub: 10.5, ruler: 18, title: 18 },
    tablet: { barH: 76, font: 17, sub: 14, ruler: 24, title: 26 },
  };
  let patSeq = 0;
  function textW(s, fs, bold) { return String(s || '').length * fs * (bold ? 0.6 : 0.54); }
  UI.barSvg = function (spec, opts) {
    opts = opts || {};
    const wrap = h('div.mn-bar.mod-' + (opts.size || 'normal'));
    let drawnW = 0;
    const draw = (W) => { drawnW = W; wrap.replaceChildren(drawBar(spec, opts, W)); };
    draw(opts.width || 1000);
    // Without an explicit width, redraw at the real pixel width once laid out, so text is true-size.
    if (!opts.width && window.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        const w = Math.round(wrap.clientWidth);
        if (!wrap.isConnected) { ro.disconnect(); return; }
        if (w > 40 && Math.abs(w - drawnW) > 2) draw(w);
      });
      ro.observe(wrap);
    }
    return wrap;
  };
  function drawBar(spec, opts, W) {
    const sz = SIZE[opts.size] || SIZE.normal;
    const pad = 1;
    const showTitle = opts.showTitle !== false && !!spec.title && sz.title > 0;
    const showRuler = opts.ruler !== false && sz.ruler > 0;
    const top = showTitle ? sz.title : 0;
    const H = top + sz.barH + (showRuler ? sz.ruler : 0) + 1;
    const L = Math.max(spec.length_in || 1, 1e-6);
    const sc = (W - pad * 2) / L;
    const pid = 'mnpat' + (++patSeq);
    const svg = svgEl('svg', { class: 'mn-barsvg mod-' + (opts.size || 'normal'), viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMinYMin meet', role: 'img', 'aria-label': spec.title || 'bar' });
    svg.appendChild(svgEl('defs', null,
      svgEl('pattern', { id: pid + 't', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svgEl('rect', { width: 2.2, height: 6, class: 'mn-hatch-trim' })),
      svgEl('pattern', { id: pid + 's', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svgEl('rect', { width: 2.2, height: 6, class: 'mn-hatch-scrap' }))));
    if (showTitle) {
      svg.appendChild(svgEl('text', { x: pad, y: sz.title - 7, class: 'mn-bar-title', 'font-size': sz.font }, spec.title));
      if (spec.subtitle) svg.appendChild(svgEl('text', { x: W - pad, y: sz.title - 7, class: 'mn-bar-subtitle', 'font-size': sz.sub || sz.font, 'text-anchor': 'end' }, spec.subtitle));
    }
    const y0 = top;
    // the bar body (stock) underneath
    svg.appendChild(svgEl('rect', { x: pad, y: y0 + 0.5, width: W - pad * 2, height: sz.barH - 1, rx: 2, class: 'mn-bar-body' }));
    const toneIdx = {};
    let nextTone = 0;
    (spec.segments || []).forEach((sg, i) => {
      const x = pad + sg.start_in * sc;
      const w = Math.max(sg.length_in * sc, sg.type === 'kerf' ? 1 : 0.5);
      const g = svgEl('g', { class: 'mn-seg mod-' + sg.type + (opts.highlight === i ? ' is-hl' : '') + (opts.onSegmentClick ? ' is-clickable' : '') });
      const tip = sg.tip || [sg.label, sg.sublabel, F.inch(sg.length_in) + (sg.type === 'cut' ? '' : ' · ' + t('bar.' + sg.type)), t('bar.at', { x: F.inch(sg.start_in) })].filter(Boolean).join('\n');
      g.setAttribute('data-tip', tip);
      if (sg.type === 'cut') {
        let tone = sg.tone;
        if (tone == null) { const k = sg.label || ''; if (toneIdx[k] == null) toneIdx[k] = nextTone++ % TONES.length; tone = toneIdx[k]; }
        const tname = typeof tone === 'number' ? TONES[tone % TONES.length] : tone;
        g.setAttribute('class', g.getAttribute('class') + ' tone-' + tname);
        g.appendChild(svgEl('rect', { x: x + 0.5, y: y0 + 1.5, width: Math.max(w - 1, 0.5), height: sz.barH - 3, rx: 2, class: 'mn-seg-rect' }));
        if (sz.font) {
          const inner = w - 6;
          const lab = sg.label || '', sub = sg.sublabel || '';
          const twoLines = sz.barH >= sz.font + sz.sub + 10 && sub && textW(lab, sz.font, true) <= inner && textW(sub, sz.sub) <= inner;
          const cx = x + w / 2;
          if (twoLines) {
            const mid = y0 + sz.barH / 2;
            g.appendChild(svgEl('text', { x: cx, y: mid - 2, 'font-size': sz.font, class: 'mn-seg-label', 'text-anchor': 'middle' }, lab));
            g.appendChild(svgEl('text', { x: cx, y: mid + sz.sub + 1, 'font-size': sz.sub, class: 'mn-seg-sub', 'text-anchor': 'middle' }, sub));
          } else if (lab && textW(lab, sz.font, true) <= inner) {
            g.appendChild(svgEl('text', { x: cx, y: y0 + sz.barH / 2 + sz.font * 0.36, 'font-size': sz.font, class: 'mn-seg-label', 'text-anchor': 'middle' }, lab));
          } else if (lab && sz.barH >= 60 && w >= sz.font * 1.3 && textW(lab, sz.sub, true) <= sz.barH - 8) {
            // tall tablet bars: vertical label for narrow pieces
            const cy = y0 + sz.barH / 2;
            g.appendChild(svgEl('text', { x: cx, y: cy, 'font-size': sz.sub, class: 'mn-seg-label', 'text-anchor': 'middle', 'dominant-baseline': 'central', transform: `rotate(-90 ${cx} ${cy})` }, lab));
          }
        }
      } else if (sg.type === 'kerf') {
        g.appendChild(svgEl('rect', { x: x, y: y0, width: Math.max(w, 1.2), height: sz.barH, class: 'mn-seg-kerf' }));
      } else if (sg.type === 'trim') {
        g.appendChild(svgEl('rect', { x: x, y: y0 + 1.5, width: Math.max(w, 1.5), height: sz.barH - 3, fill: `url(#${pid}t)`, class: 'mn-seg-trim' }));
      } else if (sg.type === 'scrap') {
        g.appendChild(svgEl('rect', { x: x, y: y0 + 1.5, width: Math.max(w, 1.5), height: sz.barH - 3, fill: `url(#${pid}s)`, class: 'mn-seg-scrap' }));
        if (sz.font && textW(sg.label || '', sz.sub) <= w - 6) g.appendChild(svgEl('text', { x: x + w / 2, y: y0 + sz.barH / 2 + sz.sub * 0.36, 'font-size': sz.sub, 'text-anchor': 'middle', class: 'mn-seg-sub mod-scrap' }, sg.label || ''));
      } else if (sg.type === 'leftover') {
        g.appendChild(svgEl('rect', { x: x + 1, y: y0 + 2, width: Math.max(w - 2, 1), height: sz.barH - 4, rx: 2, class: 'mn-seg-left' }));
        const lab = sg.label || '';
        if (sz.font && lab && textW(lab, sz.sub) <= w - 8) {
          const sub = sg.sublabel || '';
          if (sub && sz.barH >= sz.font + sz.sub + 10 && textW(sub, sz.sub) <= w - 8) {
            g.appendChild(svgEl('text', { x: x + w / 2, y: y0 + sz.barH / 2 - 2, 'font-size': sz.sub, 'text-anchor': 'middle', class: 'mn-seg-sub mod-left' }, lab));
            g.appendChild(svgEl('text', { x: x + w / 2, y: y0 + sz.barH / 2 + sz.sub + 1, 'font-size': sz.sub, 'text-anchor': 'middle', class: 'mn-seg-sub mod-left mod-faint' }, sub));
          } else g.appendChild(svgEl('text', { x: x + w / 2, y: y0 + sz.barH / 2 + sz.sub * 0.36, 'font-size': sz.sub, 'text-anchor': 'middle', class: 'mn-seg-sub mod-left' }, lab));
        }
        else if (sz.font && lab && textW(lab, sz.sub * 0.8) <= w - 4) {
          g.appendChild(svgEl('text', { x: x + w / 2, y: y0 + sz.barH / 2 + sz.sub * 0.3, 'font-size': sz.sub * 0.8, 'text-anchor': 'middle', class: 'mn-seg-sub mod-left' }, lab));
        }
      }
      if (opts.onSegmentClick) g.addEventListener('click', (e) => opts.onSegmentClick(sg, i, e));
      svg.appendChild(g);
    });
    // ruler
    if (showRuler) {
      const ry = y0 + sz.barH + 2;
      const steps = [3, 6, 12, 24, 48, 60, 96, 120, 240];
      const minPx = (opts.size === 'tablet' ? 70 : 56);
      let step = steps.find((s) => s * sc >= minPx) || 240;
      const minor = step >= 24 ? 12 : step / 2;
      const g = svgEl('g', { class: 'mn-ruler' });
      g.appendChild(svgEl('line', { x1: pad, x2: W - pad, y1: ry, y2: ry, class: 'mn-ruler-line' }));
      for (let v = 0; v <= L + 1e-6; v += minor) {
        const x = pad + v * sc;
        const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
        g.appendChild(svgEl('line', { x1: x, x2: x, y1: ry, y2: ry + (major ? 5 : 3), class: 'mn-ruler-tick' }));
        if (major && v > 0 && (L - v) * sc > minPx * 0.7) g.appendChild(svgEl('text', { x, y: ry + 6 + (sz.sub || 10), 'font-size': (sz.sub || 10) - 0.5, 'text-anchor': 'middle', class: 'mn-ruler-text' }, F.num(v) + '"'));
      }
      g.appendChild(svgEl('text', { x: pad, y: ry + 6 + (sz.sub || 10), 'font-size': (sz.sub || 10) - 0.5, class: 'mn-ruler-text' }, '0'));
      g.appendChild(svgEl('line', { x1: W - pad, x2: W - pad, y1: ry, y2: ry + 5, class: 'mn-ruler-tick' }));
      g.appendChild(svgEl('text', { x: W - pad, y: ry + 6 + (sz.sub || 10), 'font-size': (sz.sub || 10) - 0.5, 'text-anchor': 'end', class: 'mn-ruler-text mod-end' }, F.inch(L)));
      svg.appendChild(g);
    }
    return svg;
  }
  UI.barLegend = function () {
    const item = (cls, label) => h('span.mn-legend-item', h('span.mn-legend-swatch.' + cls), label);
    return h('div.mn-legend', item('mod-cut', t('bar.cut')), item('mod-kerf', t('bar.kerf')), item('mod-trim', t('bar.trim')), item('mod-leftover', t('bar.leftover')), item('mod-scrap', t('bar.scrap')));
  };

  // ---------------------------------------------------------------- csv
  UI.downloadCsv = function (filename, rows, columns) {
    const q = (v) => { const s = v == null ? '' : String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const text = '﻿' + [columns.map((c) => q(c.label)).join(',')].concat(rows.map((r) => columns.map((c) => q(c.value(r))).join(','))).join('\r\n');
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: filename });
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  I18N.add({
    en: { 'bar.cut': 'Piece', 'bar.kerf': 'kerf', 'bar.trim': 'trim', 'bar.leftover': 'leftover (usable)', 'bar.scrap': 'scrap', 'bar.at': 'at {x}' },
    es: { 'bar.cut': 'Pieza', 'bar.kerf': 'corte (kerf)', 'bar.trim': 'despunte', 'bar.leftover': 'sobrante (útil)', 'bar.scrap': 'desperdicio', 'bar.at': 'en {x}' },
  });
})();
