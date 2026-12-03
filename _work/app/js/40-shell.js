/* ==========================================================================
   40-shell.js — the Obsidian window: ribbon, file-explorer sidebar (= navigation),
   tabs with view headers, status bar, role / language / theme, boot.

   VIEW REGISTRY — the contract for every page
     App.registerView({
       id: 'nesting-plan',                 // unique; tab id; registering an existing id replaces it
                                           // (a placeholder never replaces a real view)
       title: 'np.title' | () => string,   // i18n key (or literal) / function; shown in tree, tab, header
       folder: 'batch'|'floor'|'master'|'reports'|'odoo'|'n8n'|'root',
                                           // 'batch' = inside "Batches / WO 26-12071" (appears after import)
       order: 40,                          // sort inside the folder
       icon: 'layers',                     // ribbon/menus (tree shows names only, like Obsidian)
       requires: 'batch' | null,           // 'batch' -> shell shows "import first" instead of render()
       roles: ['planning'],                // emphasised in the tree for these roles
       fileTag: 'xlsx',                    // optional small tag after the name in the tree
       actions: (ctx) => [{icon, label, onClick}],   // optional view-header buttons
       render(container, ctx) { ... },     // build DOM into container (called again on every state change
                                           // while active and on language change; keep it idempotent)
     })
     ctx = { id, local, params, t, state, open(id, params), rerender(), setTitle() }
       ctx.local  — per-tab object that survives re-renders (table state, sub-tab, selection…)
       ctx.params — whatever was passed to App.open(id, params)
   SHELL API
     App.open(id, params?)  App.closeTab(id)  App.activeViewId()  App.rerender()  App.views (Map)
     App.ROLE_HOME[role] -> default view id
   ========================================================================== */
(function () {
  'use strict';
  const App = window.App;
  const views = (App.views = new Map());
  const MAX_TABS = 6;
  let useSeq = 0;

  const FOLDERS = [
    { id: 'batches', key: 'folder.batches', icon: 'folder' },
    { id: 'floor', key: 'folder.floor', icon: 'folder' },
    { id: 'master', key: 'folder.master', icon: 'folder' },
    { id: 'reports', key: 'folder.reports', icon: 'folder' },
    { id: 'odoo', key: 'folder.odoo', icon: 'folder' },
    { id: 'n8n', key: 'folder.n8n', icon: 'folder' },
  ];
  const ROLE_HOME = (App.ROLE_HOME = { planning: 'batch-overview', operator: 'cut-plan', warehouse: 'release-list', admin: 'material-master' });
  const ROLE_FOLDERS = {
    planning: ['batches', 'wo', 'odoo'], operator: ['floor'], warehouse: ['batches', 'wo', 'floor'], admin: ['master', 'n8n'],
  };

  const shell = {
    tabs: [], active: null, history: [], hIndex: -1,
    expanded: { batches: true, wo: true, floor: false, master: false, reports: false, odoo: true, n8n: false },
    sidebarOpen: true,
    dom: {},
  };

  App.registerView = function (def) {
    if (!def || !def.id) throw new Error('registerView: id required');
    const prev = views.get(def.id);
    if (prev && def.placeholder && !prev.placeholder) return; // real view wins
    views.set(def.id, Object.assign({ folder: 'root', order: 100, roles: [] }, def));
    const tab = shell.tabs.find((x) => x.id === def.id);
    if (tab) tab.dirty = true;
    if (shell.dom.tree) { renderTree(); if (shell.active === def.id) renderActive(); }
  };

  function titleOf(v) {
    if (!v) return '';
    if (typeof v.title === 'function') return v.title();
    return I18N.has(v.title) ? t(v.title) : v.title || v.id;
  }
  App.viewTitle = (id) => titleOf(views.get(id));
  function folderLabel(v) {
    if (v.folder === 'batch') return [t('folder.batches'), 'WO ' + App.meta.wo];
    const f = FOLDERS.find((x) => x.id === v.folder);
    return f ? [t(f.key)] : [];
  }
  function visibleInTree(v) {
    if (v.hidden) return false;
    if (v.folder === 'batch' && !App.state.imported) return false;
    return true;
  }

  // ------------------------------------------------------------------ DOM skeleton
  function build() {
    const root = document.getElementById('app');
    root.innerHTML = '';
    document.body.classList.add('show-ribbon');

    // ribbon
    const ribbonActions = h('div.side-dock-actions');
    const ribbonSettings = h('div.side-dock-settings');
    const toggle = h('div.sidebar-toggle-button.mod-left', UI.iconButton('sidebar-toggle', t('shell.toggleSidebar'), () => toggleSidebar()));
    const ribbon = h('div.workspace-ribbon.side-dock-ribbon.mod-left.mn-ribbon', toggle, ribbonActions, ribbonSettings);

    // left sidebar
    const navButtons = h('div.nav-buttons-container');
    const tree = h('div.nav-files-container.mn-tree');
    const vaultProfile = h('div.workspace-sidedock-vault-profile');
    const left = h('div.workspace-split.mod-horizontal.mod-sidedock.mod-primary-split.mod-left-split.mn-left', null,
      h('hr.workspace-leaf-resize-handle'),
      vaultProfile,
      h('div.workspace-tabs.mod-top.mod-top-left-space', null,
        h('div.workspace-tab-header-container', null,
          h('div.workspace-tab-header-container-inner', null,
            h('div.workspace-tab-header.is-active', { 'aria-label': t('shell.files'), 'data-tip': t('shell.files') },
              h('div.workspace-tab-header-inner', h('div.workspace-tab-header-inner-icon', icon('folder-closed'))))),
          h('div.workspace-tab-header-spacer')),
        h('div.workspace-tab-container', null,
          h('div.workspace-leaf', null,
            h('div.workspace-leaf-content', { 'data-type': 'file-explorer' },
              h('div.nav-header', navButtons), tree)))));

    // main area
    const tabsInner = h('div.workspace-tab-header-container-inner');
    const leaves = h('div.workspace-tab-container');
    const tabList = h('div.workspace-tab-header-tab-list', UI.iconButton('chevron-down', t('shell.tabList'), (e) => tabListMenu(e.currentTarget)));
    const main = h('div.workspace-split.mod-vertical.mod-root', null,
      h('div.workspace-tabs.mod-active.mod-top.mod-top-right-space', null,
        h('div.workspace-tab-header-container', null, tabsInner,
          h('div.workspace-tab-header-new-tab', UI.iconButton('plus', t('shell.newTab'), () => App.open('start'))),
          h('div.workspace-tab-header-spacer'), tabList),
        leaves));

    const workspace = h('div.workspace.is-left-sidedock-open', ribbon, left, main);
    const status = h('div.status-bar');
    const winctl = h('div.mn-winctl', { 'aria-hidden': 'true' },
      h('div.mn-winctl-btn', icon('win-min')), h('div.mn-winctl-btn', icon('win-max')), h('div.mn-winctl-btn.mod-close', icon('x')));
    root.append(h('div.horizontal-main-container', workspace), status, winctl);
    Object.assign(shell.dom, { ribbon, ribbonActions, ribbonSettings, left, navButtons, tree, vaultProfile, tabsInner, leaves, status, workspace });
  }

  function toggleSidebar(force) {
    shell.sidebarOpen = force != null ? force : !shell.sidebarOpen;
    shell.dom.workspace.classList.toggle('is-left-sidedock-open', shell.sidebarOpen);
    shell.dom.left.classList.toggle('is-collapsed', !shell.sidebarOpen);
    shell.dom.ribbon.classList.toggle('is-collapsed', !shell.sidebarOpen);
  }

  // ------------------------------------------------------------------ chrome (ribbon, nav, footer, status)
  function renderChrome() {
    const d = shell.dom;
    d.ribbonActions.innerHTML = '';
    const rb = (ic, tip, fn) => d.ribbonActions.appendChild(UI.iconButton(ic, tip, fn, { cls: 'side-dock-ribbon-action' }));
    if (!App.state.imported) rb('file-up', t('shell.importBatch'), () => App.startImport && App.startImport());
    else rb('dashboard', App.viewTitle('batch-overview'), () => App.open('batch-overview'));
    rb('list-checks', App.viewTitle('data-quality'), () => App.open('data-quality'));
    rb('layers', App.viewTitle('nesting-plan'), () => App.open('nesting-plan'));
    rb('tablet', App.viewTitle('cut-plan'), () => App.open('cut-plan'));
    rb('package', App.viewTitle('material-master'), () => App.open('material-master'));
    rb('history', App.viewTitle('audit'), () => App.open('audit'));
    d.ribbonSettings.innerHTML = '';
    d.ribbonSettings.append(
      UI.iconButton('help', t('shell.help'), aboutModal, { cls: 'side-dock-ribbon-action' }),
      UI.iconButton(App.state.theme === 'dark' ? 'sun' : 'moon', t('shell.theme'), () => App.setTheme(App.state.theme === 'dark' ? 'light' : 'dark'), { cls: 'side-dock-ribbon-action' }));

    d.navButtons.innerHTML = '';
    const nb = (ic, tip, fn, dis) => { const b = UI.iconButton(ic, tip, fn, { cls: 'nav-action-button' + (dis ? ' is-disabled' : '') }); d.navButtons.appendChild(b); };
    nb('file-up', t('shell.importBatch'), () => App.startImport && App.startImport(), App.state.imported);
    nb('rotate-ccw', t('shell.resetDemo'), resetDemo);
    nb('languages', t('shell.language'), () => App.setLang(App.state.lang === 'en' ? 'es' : 'en'));
    nb('chevrons-down-up', t('shell.collapseAll'), () => { const any = Object.values(shell.expanded).some(Boolean); for (const k in shell.expanded) shell.expanded[k] = !any; renderTree(); });

    d.vaultProfile.innerHTML = '';
    const sw = h('div.workspace-drawer-vault-switcher', { 'data-tip': t('shell.switchRole') },
      h('div.workspace-drawer-vault-switcher-icon', icon('chevrons-up-down')),
      h('div.workspace-drawer-vault-name', t('app.vault')));
    sw.addEventListener('click', (e) => roleMenu(e.currentTarget));
    d.vaultProfile.append(sw, h('div.workspace-drawer-vault-actions', null,
      UI.iconButton('help', t('shell.help'), aboutModal),
      UI.iconButton(App.state.theme === 'dark' ? 'sun' : 'moon', t('shell.theme'), () => App.setTheme(App.state.theme === 'dark' ? 'light' : 'dark')),
      UI.iconButton('settings', t('shell.moreOptions'), (e) => settingsMenu(e.currentTarget))));

    renderStatus();
  }

  function renderStatus() {
    const s = App.state, el = shell.dom.status;
    el.innerHTML = '';
    const item = (content, o) => {
      o = o || {};
      const it = h('div.status-bar-item' + (o.click ? '.mod-clickable' : '') + (o.cls ? '.' + o.cls : ''), { 'data-tip': o.tip || null }, content);
      if (o.click) it.addEventListener('click', o.click);
      el.appendChild(it); return it;
    };
    if (s.imported) {
      item([h('span.status-bar-item-icon', icon('file-check')), h('span.status-bar-item-segment', 'WO ' + s.batch.wo), h('span.mn-status-dot.mod-' + s.status), h('span.status-bar-item-segment', t('status.' + s.status))],
        { click: () => App.open('batch-overview'), tip: t('status.' + s.status + '.desc') });
      const held = App.sel.heldLines().length;
      if (held) item([h('span.status-bar-item-icon.mn-c-orange', icon('alert-triangle')), h('span', held + ' ' + t('c.held'))], { click: () => App.open('data-quality'), tip: t('sb.held.tip', { n: held }) });
      if (s.nest.result) item(s.nest.stale ? [h('span.status-bar-item-icon.mn-c-orange', icon('refresh-cw')), h('span', t('shell.nestStale'))] : [h('span.status-bar-item-icon', icon('layers')), h('span', t('shell.nestRun', { n: s.nest.runNo }))], { click: () => App.open('nesting-plan') });
    } else {
      item([h('span.status-bar-item-icon', icon('file-up')), h('span', t('shell.noBatch'))], { click: () => App.startImport && App.startImport() });
    }
    item([h('span.status-bar-item-icon', icon('database')), h('span', t('shell.stock', { d: F.date(App.meta.stockDate) }))], { tip: App.SOURCES.stock.long(), click: () => App.open('snap-stock') });
    item([h('span.status-bar-item-icon', icon('user')), h('span', t('role.' + s.role)), h('span.mn-faint', '· ' + App.user())], { click: (e) => roleMenu(e.currentTarget), tip: t('shell.switchRole') });
    item([h('span.status-bar-item-icon', icon('languages')), h('span', s.lang.toUpperCase())], { click: () => App.setLang(s.lang === 'en' ? 'es' : 'en'), tip: t('shell.language') });
  }

  function roleMenu(anchor) {
    UI.menu(anchor, [{ heading: t('shell.switchRole') }].concat(['planning', 'operator', 'warehouse', 'admin'].map((r) => ({
      label: t('role.' + r) + '  ·  ' + App.userName(r), desc: t('role.' + r + '.desc'), icon: { planning: 'clipboard-list', operator: 'tablet', warehouse: 'warehouse', admin: 'settings' }[r],
      checked: App.state.role === r, onClick: () => switchRole(r),
    }))));
  }
  function settingsMenu(anchor) {
    UI.menu(anchor, [
      { heading: t('shell.language') },
      { label: t('shell.lang.en'), checked: App.state.lang === 'en', onClick: () => App.setLang('en') },
      { label: t('shell.lang.es'), checked: App.state.lang === 'es', onClick: () => App.setLang('es') },
      { separator: true },
      { label: t('shell.switchRole') + '…', icon: 'user', onClick: () => roleMenu(anchor) },
      { label: t('shell.theme'), icon: App.state.theme === 'dark' ? 'sun' : 'moon', onClick: () => App.setTheme(App.state.theme === 'dark' ? 'light' : 'dark') },
      { separator: true },
      { label: t('shell.resetDemo'), icon: 'rotate-ccw', warning: true, onClick: resetDemo },
    ]);
  }
  function switchRole(r) {
    App.setRole(r);
    for (const k in shell.expanded) shell.expanded[k] = false;
    for (const f of ROLE_FOLDERS[r] || []) shell.expanded[f] = true;
    renderTree();
    App.open(homeFor(r));
  }
  function homeFor(r) {
    const id = ROLE_HOME[r];
    if (!App.state.imported && (r === 'planning')) return 'start';
    return id;
  }
  async function resetDemo() {
    const ok = await UI.confirm({ title: t('shell.resetDemo'), body: t('shell.resetDemo.confirm'), ok: t('shell.resetDemo'), warning: true });
    if (!ok) return;
    App.resetDemo();
    shell.tabs.forEach((tb) => tb.leaf.remove());
    shell.tabs = []; shell.active = null; shell.history = []; shell.hIndex = -1;
    App.open('start');
    UI.notice(t('shell.resetDone'));
  }
  function aboutModal() {
    UI.modal({ title: t('shell.about.title'), width: 560, content: h('div.mn-about', null,
      h('p.mn-modal-text', t('shell.about.body')),
      UI.provenance(['excel', 'stock', 'demand', 'bom']),
      h('div.mn-about-build', 'Build ' + (window.BUILD_STAMP || '') + (App.sel.hasEngine() ? '' : ' · ' + t('n.engineMissing')))),
      buttons: [{ label: t('c.ok'), cta: true }] });
  }
  function tabListMenu(anchor) {
    UI.menu(anchor, shell.tabs.map((tb) => ({ label: titleOf(views.get(tb.id)), checked: tb.id === shell.active, onClick: () => App.open(tb.id) }))
      .concat([{ separator: true }, { label: t('shell.closeAll'), icon: 'x', onClick: () => shell.tabs.slice().forEach((x) => App.closeTab(x.id)) }]));
  }

  // ------------------------------------------------------------------ tree
  const INDENT = (lvl) => `margin-inline-start:${-17 * lvl}px!important;padding-inline-start:${24 + 17 * lvl}px!important`;
  function fileItem(v, lvl) {
    const self = h('div.tree-item-self.nav-file-title.is-clickable' + (shell.active === v.id ? '.is-active' : '') + ((v.roles || []).includes(App.state.role) ? '.mn-for-role' : '') + (v.placeholder ? '.mn-is-placeholder' : '') + (v.requires === 'batch' && !App.state.imported ? '.mn-is-unavailable' : ''),
      { style: INDENT(lvl), 'data-view': v.id },
      h('div.tree-item-inner.nav-file-title-content', titleOf(v)),
      v.fileTag ? h('div.nav-file-tag', v.fileTag) : null,
      ROLE_HOME[App.state.role] === v.id ? h('div.tree-item-flair-outer', h('span.mn-role-dot', { 'data-tip': t('shell.role.default') + ' · ' + t('role.' + App.state.role) })) : null);
    self.addEventListener('click', () => App.open(v.id));
    return h('div.tree-item.nav-file', self);
  }
  function folderItem(id, label, lvl, kids, o) {
    o = o || {};
    const open = !!shell.expanded[id];
    const title = h('div.tree-item-self.nav-folder-title.is-clickable.mod-collapsible' + (o.emph ? '.mn-for-role' : ''), { style: INDENT(lvl) },
      h('div.tree-item-icon.collapse-icon' + (open ? '' : '.is-collapsed'), icon('right-triangle')),
      h('div.tree-item-inner.nav-folder-title-content', label),
      o.flair ? h('div.tree-item-flair-outer', h('span.tree-item-flair', o.flair)) : null);
    title.addEventListener('click', () => { shell.expanded[id] = !shell.expanded[id]; renderTree(); });
    return h('div.tree-item.nav-folder' + (open ? '' : '.is-collapsed'), title,
      open ? h('div.tree-item-children.nav-folder-children', kids) : null);
  }
  function renderTree() {
    const d = shell.dom; if (!d.tree) return;
    const scroll = d.tree.scrollTop;
    const byFolder = {};
    for (const v of views.values()) if (visibleInTree(v)) (byFolder[v.folder] = byFolder[v.folder] || []).push(v);
    for (const k in byFolder) byFolder[k].sort((a, b) => a.order - b.order || titleOf(a).localeCompare(titleOf(b)));
    const roleFolders = ROLE_FOLDERS[App.state.role] || [];
    const items = [];
    for (const f of FOLDERS) {
      let kids;
      if (f.id === 'batches') {
        if (App.state.imported) {
          kids = [folderItem('wo', 'WO ' + App.state.batch.wo, 1, (byFolder.batch || []).map((v) => fileItem(v, 2)), { emph: roleFolders.includes('wo'), flair: t('status.' + App.state.status) })];
        } else {
          const ghost = h('div.tree-item-self.nav-file-title.is-clickable.mn-tree-ghost', { style: INDENT(1) }, h('div.tree-item-inner.nav-file-title-content', t('shell.importBatch') + '…'));
          ghost.addEventListener('click', () => App.startImport && App.startImport());
          kids = [h('div.tree-item.nav-file', ghost)];
        }
      } else kids = (byFolder[f.id] || []).map((v) => fileItem(v, 1));
      items.push(folderItem(f.id, t(f.key), 0, kids, { emph: roleFolders.includes(f.id) }));
    }
    for (const v of byFolder.root || []) items.push(fileItem(v, 0));
    d.tree.innerHTML = '';
    d.tree.appendChild(h('div', items));
    d.tree.scrollTop = scroll;
  }

  // ------------------------------------------------------------------ tabs
  function tabHeader(tb) {
    const v = views.get(tb.id);
    const close = h('div.workspace-tab-header-inner-close-button', { 'aria-label': t('shell.close') }, icon('x'));
    const el = h('div.workspace-tab-header' + (tb.id === shell.active ? '.is-active.mod-active' : ''), { 'data-type': 'mn-view', 'data-tip': folderLabel(v).concat([titleOf(v)]).join(' / ') },
      h('div.workspace-tab-header-inner', null, h('div.workspace-tab-header-inner-title', titleOf(v)), close));
    el.addEventListener('mousedown', (e) => { if (e.button === 1) { e.preventDefault(); App.closeTab(tb.id); } });
    el.addEventListener('click', (e) => { if (e.target.closest('.workspace-tab-header-inner-close-button')) { App.closeTab(tb.id); return; } App.open(tb.id); });
    return el;
  }
  function renderTabs() {
    const d = shell.dom;
    d.tabsInner.innerHTML = '';
    shell.tabs.forEach((tb, i) => {
      const el = tabHeader(tb);
      const ai = shell.tabs.findIndex((x) => x.id === shell.active);
      if (i === ai - 1) el.classList.add('is-before-active');
      d.tabsInner.appendChild(el);
    });
    const act = d.tabsInner.querySelector('.is-active');
    if (act) act.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function makeLeaf(tb) {
    const v = views.get(tb.id);
    const back = h('button.clickable-icon', { 'aria-label': t('shell.back'), 'data-tip': t('shell.back') }, icon('arrow-left'));
    const fwd = h('button.clickable-icon', { 'aria-label': t('shell.forward'), 'data-tip': t('shell.forward') }, icon('arrow-right'));
    back.addEventListener('click', () => navigate(-1)); fwd.addEventListener('click', () => navigate(1));
    const crumbs = h('div.view-header-title-parent');
    const title = h('div.view-header-title');
    const actions = h('div.view-actions');
    const header = h('div.view-header', null, h('div.view-header-left', h('div.view-header-nav-buttons', back, fwd)),
      h('div.view-header-title-container.mod-at-start.mod-at-end', crumbs, title), actions);
    const scroll = h('div.mn-scroll');
    const content = h('div.view-content.mn-view-content', scroll);
    const leaf = h('div.workspace-leaf.mod-active', h('div.workspace-leaf-content', { 'data-type': 'mn-view', 'data-view': tb.id }, header, content));
    tb.leaf = leaf; tb.dom = { back, fwd, crumbs, title, actions, scroll };
    shell.dom.leaves.appendChild(leaf);
    void v;
  }
  function renderHeader(tb) {
    const v = views.get(tb.id);
    const dd = tb.dom;
    dd.crumbs.innerHTML = '';
    folderLabel(v).forEach((c) => { dd.crumbs.append(h('span.view-header-breadcrumb', c), h('span.view-header-breadcrumb-separator', '/')); });
    dd.title.textContent = titleOf(v);
    dd.back.setAttribute('aria-disabled', shell.hIndex <= 0 ? 'true' : 'false');
    dd.fwd.setAttribute('aria-disabled', shell.hIndex >= shell.history.length - 1 ? 'true' : 'false');
    dd.actions.innerHTML = '';
    const ctx = makeCtx(tb);
    const acts = v.actions && (v.requires !== 'batch' || App.state.imported) ? v.actions(ctx) || [] : [];
    for (const a of acts) {
      const b = h('button.clickable-icon.view-action' + (a.active ? '.is-active' : ''), { 'aria-label': a.label, 'data-tip': a.label }, icon(a.icon));
      b.addEventListener('click', (e) => a.onClick(e));
      dd.actions.appendChild(b);
    }
    const more = h('button.clickable-icon.view-action', { 'aria-label': t('shell.moreOptions'), 'data-tip': t('shell.moreOptions') }, icon('more-vertical'));
    more.addEventListener('click', (e) => UI.menu(e.currentTarget, acts.map((a) => ({ label: a.label, icon: a.icon, onClick: a.onClick }))
      .concat([{ separator: true }, { label: t('shell.closeTab'), icon: 'x', onClick: () => App.closeTab(tb.id) },
        { label: t('shell.closeOthers'), onClick: () => shell.tabs.filter((x) => x.id !== tb.id).forEach((x) => App.closeTab(x.id)) }])));
    dd.actions.appendChild(more);
  }
  function makeCtx(tb) {
    return {
      id: tb.id, local: tb.local, params: tb.params, t, state: App.state,
      open: App.open, rerender: () => { tb.dirty = true; if (shell.active === tb.id) renderActive(); },
      setTitle: () => { renderTabs(); renderHeader(tb); },
    };
  }
  function renderView(tb) {
    UI.hideTooltip();
    const v = views.get(tb.id);
    const sc = tb.dom.scroll;
    const top = sc.scrollTop;
    renderHeader(tb);
    const container = h('div.mn-view' + (v.placeholder ? '.mod-placeholder' : ''), { 'data-view': tb.id });
    try {
      if (v.requires === 'batch' && !App.state.imported) container.appendChild(needsBatch(v));
      else v.render(container, makeCtx(tb));
    } catch (e) {
      console.error('view ' + tb.id + ' failed to render', e);
      container.appendChild(UI.callout('error', 'Render error in "' + tb.id + '"', String(e && e.stack || e)));
    }
    sc.innerHTML = '';
    sc.appendChild(container);
    sc.scrollTop = top;
    tb.dirty = false;
  }
  function needsBatch(v) {
    return h('div.mn-page', UI.empty({ icon: 'file-up', title: t('shell.needsBatch'), body: t('shell.needsBatch.body'),
      actions: [UI.button(t('shell.importBatch'), { cta: true, icon: 'file-up', onClick: () => App.startImport && App.startImport() })] }));
  }
  function renderActive() {
    const tb = shell.tabs.find((x) => x.id === shell.active);
    if (tb) renderView(tb);
  }
  App.rerender = function () { for (const tb of shell.tabs) tb.dirty = true; renderActive(); renderTree(); renderChrome(); renderTabs(); };

  App.open = function (id, params) {
    if (!views.has(id)) { console.warn('App.open: unknown view', id); return; }
    let tb = shell.tabs.find((x) => x.id === id);
    if (!tb) {
      tb = { id, local: {}, params: params || null, dirty: true };
      const ai = shell.tabs.findIndex((x) => x.id === shell.active);
      shell.tabs.splice(ai + 1, 0, tb);
      makeLeaf(tb);
      if (shell.tabs.length > MAX_TABS) { // least recently used tab goes
        const victim = shell.tabs.filter((x) => x.id !== id && x.id !== shell.active).sort((a, b) => (a.used || 0) - (b.used || 0))[0];
        if (victim) App.closeTab(victim.id, true);
      }
    } else if (params !== undefined) { tb.params = params; tb.dirty = true; }
    if (shell.active !== id) {
      shell.history = shell.history.slice(0, shell.hIndex + 1).concat([id]);
      shell.hIndex = shell.history.length - 1;
    }
    activate(id);
  };
  function activate(id) {
    shell.active = id;
    const cur = shell.tabs.find((x) => x.id === id); if (cur) cur.used = ++useSeq;
    removeEmpty();
    for (const x of shell.tabs) x.leaf.style.display = x.id === id ? '' : 'none';
    const tb = shell.tabs.find((x) => x.id === id);
    if (tb.dirty) renderView(tb); else renderHeader(tb);
    renderTabs(); renderTree();
  }
  function navigate(dir) {
    let i = shell.hIndex + dir;
    while (i >= 0 && i < shell.history.length && !views.has(shell.history[i])) i += dir;
    if (i < 0 || i >= shell.history.length) return;
    shell.hIndex = i;
    const id = shell.history[i];
    if (!shell.tabs.find((x) => x.id === id)) {
      const tb = { id, local: {}, params: null, dirty: true };
      shell.tabs.push(tb); makeLeaf(tb);
    }
    activate(id);
  }
  App.closeTab = function (id, silent) {
    const i = shell.tabs.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [tb] = shell.tabs.splice(i, 1);
    tb.leaf.remove();
    if (silent) return;
    if (shell.active === id) {
      const next = shell.tabs[i] || shell.tabs[i - 1];
      if (next) activate(next.id);
      else { shell.active = null; renderTabs(); renderTree(); showEmpty(); }
    } else renderTabs();
  };
  App.activeViewId = () => shell.active;

  function showEmpty() {
    removeEmpty();
    const act = (ic, label, fn) => { const b = h('div.text-icon-button.mod-pill.empty-state-action', h('span.text-button-icon', icon(ic)), h('span.text-button-label', label)); b.addEventListener('click', fn); return b; };
    const list = h('div.empty-state-action-list',
      !App.state.imported ? act('file-up', t('shell.importBatch'), () => App.startImport && App.startImport()) : act('dashboard', App.viewTitle('batch-overview'), () => App.open('batch-overview')),
      act('home', t('shell.empty.go'), () => App.open('start')),
      act('package', App.viewTitle('material-master'), () => App.open('material-master')));
    const el = h('div.workspace-leaf.mn-empty-leaf', h('div.workspace-leaf-content', { 'data-type': 'empty' },
      h('div.view-content', h('div.empty-state', h('div.empty-state-container', h('div.empty-state-title', t('shell.empty.title')), list)))));
    shell.dom.leaves.appendChild(el);
  }
  function removeEmpty() { const e = shell.dom.leaves.querySelector('.mn-empty-leaf'); if (e) e.remove(); }

  // ------------------------------------------------------------------ boot
  let lastLang = null, lastTheme = null, lastImported = null, lastRole = null;
  App.boot = function () {
    App.setTheme(App.state.theme);
    build();
    renderChrome(); renderTree();
    App.subscribe(() => {
      const s = App.state;
      const global = s.lang !== lastLang || s.imported !== lastImported || s.role !== lastRole;
      if (s.theme !== lastTheme) App.setTheme(s.theme);
      lastLang = s.lang; lastTheme = s.theme; lastImported = s.imported; lastRole = s.role;
      for (const tb of shell.tabs) tb.dirty = true;
      renderChrome(); renderTree();
      if (global) renderTabs();
      renderActive();
    });
    lastLang = App.state.lang; lastTheme = App.state.theme; lastImported = App.state.imported; lastRole = App.state.role;
    App.open('start');
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && (e.key === 'w' || e.key === 'W') && shell.active) { e.preventDefault(); App.closeTab(shell.active); }
    });
    window.addEventListener('resize', () => UI.hideTooltip());
  };

  I18N.add({
    en: { 'sb.held.tip': '{n} lines have no cutting machine and are held out of nesting' },
    es: { 'sb.held.tip': '{n} líneas no tienen máquina de corte y quedan fuera del nesting' },
  });
})();
