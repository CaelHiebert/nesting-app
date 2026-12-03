/* ==========================================================================
   10-i18n.js — bilingual strings (English default, Spanish toggle).

   CONTRACT
     t(key, vars?)           -> string in the current language (App.state.lang).
                                Fallback: en, then the key itself. Vars: t('x', {n: 3}) fills {n}.
     I18N.add({en:{...}, es:{...}})   add/override strings (call at the top of a view file).
                                Prefix keys with your view id: 'np.title', 'rl.col.bars' ...
     I18N.has(key)
   Plant terms stay untranslated in both languages: SIERRA CINTA, PENDULO, METALERA, C.D.A.,
   part numbers, Odoo product names, Spanish Excel column headers.
   Changing language (App.setLang) re-renders every view; build strings inside render(), never
   at file load time.
   ========================================================================== */
(function () {
  'use strict';
  const dict = { en: {}, es: {} };
  const I18N = {
    add(obj) { for (const l in obj) { dict[l] = dict[l] || {}; Object.assign(dict[l], obj[l]); } },
    has(key) { return key in dict.en || key in dict.es; },
    dict,
  };
  function t(key, vars) {
    const lang = (window.App && App.state && App.state.lang) || 'en';
    let s = (dict[lang] && dict[lang][key]) != null ? dict[lang][key] : dict.en[key] != null ? dict.en[key] : key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
    return s;
  }
  window.I18N = I18N; window.t = t; window.App.t = t; window.App.I18N = I18N;

  I18N.add({
    en: {
      'app.vault': 'Metalium · Nesting',
      'app.name': 'Nesting',
      // roles
      'role.planning': 'Planning', 'role.operator': 'Operator', 'role.warehouse': 'Warehouse', 'role.admin': 'Admin',
      'role.planning.desc': 'Imports the batch, runs nesting, approves', 'role.operator.desc': 'Cut plan on the tablet at the saw',
      'role.warehouse.desc': 'Release list, issues material', 'role.admin.desc': 'Material master, machines, rules',
      // status machine
      'status.draft': 'Draft', 'status.nested': 'Nested', 'status.approved': 'Approved', 'status.released': 'Released',
      'status.cutting': 'Cutting', 'status.closed': 'Closed', 'status.none': 'No batch',
      'status.draft.desc': 'Imported, being checked', 'status.nested.desc': 'Nesting has run', 'status.approved.desc': 'Planning approved the plan',
      'status.released.desc': 'Release list issued to the warehouse', 'status.cutting.desc': 'Operators are cutting', 'status.closed.desc': 'All bars confirmed',
      // tree folders
      'folder.batches': 'Batches', 'folder.floor': 'Floor', 'folder.master': 'Master data', 'folder.reports': 'Reports',
      'folder.odoo': 'Odoo exports', 'folder.n8n': 'n8n snapshots',
      // shell
      'shell.files': 'Files', 'shell.importBatch': 'Import weekly batch', 'shell.collapseAll': 'Collapse all', 'shell.expandAll': 'Expand all',
      'shell.resetDemo': 'Reset demo', 'shell.resetDemo.confirm': 'Restore the demo to its starting point? Every change, the nest and the audit log are cleared.',
      'shell.resetDone': 'Demo reset to the start.', 'shell.theme': 'Switch light / dark', 'shell.language': 'Language',
      'shell.role': 'Role', 'shell.switchRole': 'Switch role', 'shell.user': 'User', 'shell.help': 'About this demo',
      'shell.back': 'Navigate back', 'shell.forward': 'Navigate forward', 'shell.close': 'Close', 'shell.closeTab': 'Close tab',
      'shell.closeOthers': 'Close other tabs', 'shell.closeAll': 'Close all tabs', 'shell.moreOptions': 'More options', 'shell.newTab': 'New tab',
      'shell.tabList': 'Open tabs', 'shell.toggleSidebar': 'Toggle sidebar',
      'shell.empty.title': 'No file is open', 'shell.empty.go': 'Go to Start',
      'shell.stock': 'Stock {d}', 'shell.demand': 'Demand {a} – {b}', 'shell.nestStale': 'Nest out of date', 'shell.nestRun': 'Nest run #{n}',
      'shell.noBatch': 'No batch imported', 'shell.lang.en': 'English', 'shell.lang.es': 'Español',
      'shell.comingTitle': 'Coming in this build', 'shell.comingBody': 'This page is part of the build and is being added by the next step. The navigation, data and rules it needs are already in place.',
      'shell.needsBatch': 'Import the weekly batch first', 'shell.needsBatch.body': 'This page works on the imported work order. Import the Odoo Excel export to continue.',
      'shell.role.default': 'Default page for this role', 'shell.forRole': 'Relevant for {role}',
      'shell.about.title': 'About this demo',
      'shell.about.body': 'An interactive mock-up of the Metalium structural-steel nesting app (Build Plan v1). It runs entirely in this file, on real plant data: the Odoo Excel export of work order 26-12071, raw-bar stock and 6-month movements from Odoo (n8n "Purchasing - Extract orders", snapshot 2 Dec 2026), and weekly demand from done manufacturing orders (n8n "Odoo - Extract Weekly Planning", 8–30 Nov 2026). Values that are not real yet are tagged "assumed" and are editable. Nothing is saved: reloading or "Reset demo" restores the start.',
      // common words
      'c.lines': 'Lines', 'c.line': 'Line', 'c.pieces': 'Pieces', 'c.pcs': 'pcs', 'c.bars': 'bars', 'c.bar': 'bar', 'c.kg': 'kg',
      'c.machine': 'Machine', 'c.machines': 'Machines', 'c.barProduct': 'Bar product', 'c.barProducts': 'Bar products', 'c.part': 'Part',
      'c.partNo': 'Part no.', 'c.parts': 'Parts', 'c.ref': 'Ref', 'c.length': 'Length', 'c.qty': 'Qty', 'c.qtyPlanned': 'Planned',
      'c.op2': 'Op. 2', 'c.cda': 'C.D.A.', 'c.profile': 'Profile (cut sheet)', 'c.weeklyDemand': 'Demand / wk', 'c.weeksCover': 'Weeks of demand',
      'c.theoKg': 'Theoretical kg', 'c.odooKg': 'Odoo component kg', 'c.onHand': 'On hand', 'c.wo': 'Work order', 'c.family': 'Family',
      'c.all': 'All', 'c.any': 'Any', 'c.none': 'None', 'c.search': 'Search…', 'c.rows': '{n} rows', 'c.of': 'of', 'c.showing': '{a} of {b}',
      'c.yes': 'Yes', 'c.no': 'No', 'c.ok': 'OK', 'c.cancel': 'Cancel', 'c.save': 'Save', 'c.apply': 'Apply', 'c.edit': 'Edit', 'c.open': 'Open',
      'c.reason': 'Reason', 'c.reasonRequired': 'A reason is required for the audit log.', 'c.details': 'Details', 'c.source': 'Source',
      'c.total': 'Total', 'c.status': 'Status', 'c.noRows': 'No rows match.', 'c.clear': 'Clear', 'c.export': 'Export CSV',
      'c.held': 'held', 'c.unassigned': 'Unassigned', 'c.notes': 'Notes', 'c.user': 'User', 'c.time': 'Time', 'c.field': 'Field',
      'c.old': 'Old', 'c.new': 'New', 'c.location': 'Location', 'c.created': 'Created', 'c.table': 'Table', 'c.row': 'Row', 'c.code': 'Code', 'c.name': 'Name', 'c.kgPerM': 'kg/m',
      'c.kgPerBar': 'kg/bar', 'c.barLength': 'Bar length', 'c.severity': 'Severity', 'c.count': 'Count', 'c.next': 'Next',
      'c.blocker': 'Blocks nesting', 'c.warning': 'Warning', 'c.info': 'Info', 'c.error': 'Error', 'c.sev.blocker': 'Blocker',
      'c.sev.warning': 'Warning', 'c.sev.info': 'Info', 'c.sev.error': 'Error', 'c.month': 'Month', 'c.week': 'week',
      // badges
      'b.assumed': 'assumed', 'b.assumed.tip': 'Placeholder from the plan\'s open items — not confirmed by the plant. Editable.',
      'b.notLoaded': 'not loaded', 'b.notLoaded.tip': 'This data is not in any source loaded into the demo. It is not zero.',
      'b.real': 'real', 'b.sample': 'SAMPLE', 'b.sample.tip': 'Sample data created for the demo, not from the plant.',
      'b.edited': 'edited', 'b.edited.tip': 'Changed in this session by {user}. See the audit log.',
      // sources (provenance)
      'src.excel': 'Odoo Excel export', 'src.stock': 'n8n · Purchasing - Extract orders', 'src.demand': 'n8n · Odoo - Extract Weekly Planning',
      'src.bom': 'n8n · Odoo mrp.bom', 'src.plan': 'Build Plan v1', 'src.app': 'set in app',
      'src.excel.long': 'Odoo Excel export “{file}” (mrp.production), {size}, modified {date}',
      'src.stock.long': 'n8n workflow “Purchasing - Extract orders” — Odoo product.product / stock.move, snapshot {date}',
      'src.demand.long': 'n8n workflow “Odoo - Extract Weekly Planning” — Odoo mrp.production, state done, {a} – {b} ({w} weeks)',
      'src.bom.long': 'Odoo mrp.bom / mrp.bom.line via n8n “Purchasing - Extract orders”, snapshot {date}',
      // table kit
      't.sortAsc': 'Sort ascending', 't.sortDesc': 'Sort descending', 't.filter': 'Filter', 't.clearFilters': 'Clear filters', 't.rows': 'rows',
      // notices
      'n.saved': 'Saved — logged in the audit log.', 'n.nestStale': 'The nest is out of date — re-run nesting to apply this change.',
      'n.engineMissing': 'The nesting engine is not part of this build yet.',
      // weekday/time
      'w.wk': 'wk', 'w.weeks': 'weeks',
    },
    es: {
      'app.vault': 'Metalium · Nesting',
      'app.name': 'Nesting',
      'role.planning': 'Planeación', 'role.operator': 'Operador', 'role.warehouse': 'Almacén', 'role.admin': 'Administrador',
      'role.planning.desc': 'Importa el lote, corre el nesting, aprueba', 'role.operator.desc': 'Plan de corte en la tableta de la sierra',
      'role.warehouse.desc': 'Lista de surtido, entrega material', 'role.admin.desc': 'Maestro de materiales, máquinas, reglas',
      'status.draft': 'Borrador', 'status.nested': 'Anidado', 'status.approved': 'Aprobado', 'status.released': 'Liberado',
      'status.cutting': 'En corte', 'status.closed': 'Cerrado', 'status.none': 'Sin lote',
      'status.draft.desc': 'Importado, en revisión', 'status.nested.desc': 'Nesting calculado', 'status.approved.desc': 'Planeación aprobó el plan',
      'status.released.desc': 'Lista de surtido entregada al almacén', 'status.cutting.desc': 'Operadores cortando', 'status.closed.desc': 'Todas las barras confirmadas',
      'folder.batches': 'Lotes', 'folder.floor': 'Piso', 'folder.master': 'Datos maestros', 'folder.reports': 'Reportes',
      'folder.odoo': 'Exportaciones Odoo', 'folder.n8n': 'Instantáneas n8n',
      'shell.files': 'Archivos', 'shell.importBatch': 'Importar lote semanal', 'shell.collapseAll': 'Contraer todo', 'shell.expandAll': 'Expandir todo',
      'shell.resetDemo': 'Reiniciar demo', 'shell.resetDemo.confirm': '¿Regresar la demo a su inicio? Se borran todos los cambios, el nesting y la bitácora.',
      'shell.resetDone': 'Demo reiniciada.', 'shell.theme': 'Cambiar claro / oscuro', 'shell.language': 'Idioma',
      'shell.role': 'Rol', 'shell.switchRole': 'Cambiar rol', 'shell.user': 'Usuario', 'shell.help': 'Acerca de esta demo',
      'shell.back': 'Atrás', 'shell.forward': 'Adelante', 'shell.close': 'Cerrar', 'shell.closeTab': 'Cerrar pestaña',
      'shell.closeOthers': 'Cerrar las demás', 'shell.closeAll': 'Cerrar todas', 'shell.moreOptions': 'Más opciones', 'shell.newTab': 'Nueva pestaña',
      'shell.tabList': 'Pestañas abiertas', 'shell.toggleSidebar': 'Mostrar/ocultar panel',
      'shell.empty.title': 'No hay archivo abierto', 'shell.empty.go': 'Ir a Inicio',
      'shell.stock': 'Inventario {d}', 'shell.demand': 'Demanda {a} – {b}', 'shell.nestStale': 'Nesting desactualizado', 'shell.nestRun': 'Corrida #{n}',
      'shell.noBatch': 'Sin lote importado', 'shell.lang.en': 'English', 'shell.lang.es': 'Español',
      'shell.comingTitle': 'Llega en esta versión', 'shell.comingBody': 'Esta página es parte de la versión y se agrega en el siguiente paso. La navegación, los datos y las reglas que necesita ya están listos.',
      'shell.needsBatch': 'Primero importa el lote semanal', 'shell.needsBatch.body': 'Esta página trabaja sobre la orden importada. Importa el Excel exportado de Odoo para continuar.',
      'shell.role.default': 'Página inicial de este rol', 'shell.forRole': 'Relevante para {role}',
      'shell.about.title': 'Acerca de esta demo',
      'shell.about.body': 'Maqueta interactiva de la app de nesting de acero estructural de Metalium (Plan v1). Corre completa en este archivo, con datos reales de planta: el Excel exportado de Odoo de la orden 26-12071, inventario de barra y movimientos de 6 meses de Odoo (n8n "Purchasing - Extract orders", corte 2 dic 2026) y demanda semanal de órdenes de fabricación terminadas (n8n "Odoo - Extract Weekly Planning", 8–30 nov 2026). Los valores que aún no son reales llevan la etiqueta "supuesto" y se pueden editar. No se guarda nada: recargar o "Reiniciar demo" regresa al inicio.',
      'c.lines': 'Líneas', 'c.line': 'Línea', 'c.pieces': 'Piezas', 'c.pcs': 'pzas', 'c.bars': 'barras', 'c.bar': 'barra', 'c.kg': 'kg',
      'c.machine': 'Máquina', 'c.machines': 'Máquinas', 'c.barProduct': 'Producto barra', 'c.barProducts': 'Productos barra', 'c.part': 'Pieza',
      'c.partNo': 'No. de parte', 'c.parts': 'Piezas', 'c.ref': 'Ref', 'c.length': 'Largo', 'c.qty': 'Cant.', 'c.qtyPlanned': 'Planeado',
      'c.op2': 'Op. 2', 'c.cda': 'C.D.A.', 'c.profile': 'Perfil (hoja de corte)', 'c.weeklyDemand': 'Demanda / sem', 'c.weeksCover': 'Semanas de demanda',
      'c.theoKg': 'kg teórico', 'c.odooKg': 'kg componente Odoo', 'c.onHand': 'Existencia', 'c.wo': 'Orden', 'c.family': 'Familia',
      'c.all': 'Todos', 'c.any': 'Cualquiera', 'c.none': 'Ninguno', 'c.search': 'Buscar…', 'c.rows': '{n} filas', 'c.of': 'de', 'c.showing': '{a} de {b}',
      'c.yes': 'Sí', 'c.no': 'No', 'c.ok': 'Aceptar', 'c.cancel': 'Cancelar', 'c.save': 'Guardar', 'c.apply': 'Aplicar', 'c.edit': 'Editar', 'c.open': 'Abrir',
      'c.reason': 'Motivo', 'c.reasonRequired': 'Se requiere un motivo para la bitácora.', 'c.details': 'Detalle', 'c.source': 'Fuente',
      'c.total': 'Total', 'c.status': 'Estado', 'c.noRows': 'Ninguna fila coincide.', 'c.clear': 'Limpiar', 'c.export': 'Exportar CSV',
      'c.held': 'retenidas', 'c.unassigned': 'Sin asignar', 'c.notes': 'Notas', 'c.user': 'Usuario', 'c.time': 'Hora', 'c.field': 'Campo',
      'c.old': 'Antes', 'c.new': 'Después', 'c.location': 'Ubicación', 'c.created': 'Creado', 'c.table': 'Tabla', 'c.row': 'Registro', 'c.code': 'Código', 'c.name': 'Nombre', 'c.kgPerM': 'kg/m',
      'c.kgPerBar': 'kg/barra', 'c.barLength': 'Largo de barra', 'c.severity': 'Severidad', 'c.count': 'Cantidad', 'c.next': 'Siguiente',
      'c.blocker': 'Bloquea nesting', 'c.warning': 'Advertencia', 'c.info': 'Info', 'c.error': 'Error', 'c.sev.blocker': 'Bloqueo',
      'c.sev.warning': 'Advertencia', 'c.sev.info': 'Info', 'c.sev.error': 'Error', 'c.month': 'Mes', 'c.week': 'semana',
      'b.assumed': 'supuesto', 'b.assumed.tip': 'Valor provisional de los pendientes del plan — no confirmado por planta. Editable.',
      'b.notLoaded': 'no cargado', 'b.notLoaded.tip': 'Este dato no está en ninguna fuente cargada en la demo. No es cero.',
      'b.real': 'real', 'b.sample': 'MUESTRA', 'b.sample.tip': 'Datos de muestra creados para la demo, no de planta.',
      'b.edited': 'editado', 'b.edited.tip': 'Cambiado en esta sesión por {user}. Ver bitácora.',
      'src.excel': 'Excel exportado de Odoo', 'src.stock': 'n8n · Purchasing - Extract orders', 'src.demand': 'n8n · Odoo - Extract Weekly Planning',
      'src.bom': 'n8n · Odoo mrp.bom', 'src.plan': 'Plan v1', 'src.app': 'capturado en la app',
      'src.excel.long': 'Excel exportado de Odoo “{file}” (mrp.production), {size}, modificado {date}',
      'src.stock.long': 'Flujo n8n “Purchasing - Extract orders” — Odoo product.product / stock.move, corte {date}',
      'src.demand.long': 'Flujo n8n “Odoo - Extract Weekly Planning” — Odoo mrp.production, estado terminado, {a} – {b} ({w} semanas)',
      'src.bom.long': 'Odoo mrp.bom / mrp.bom.line vía n8n “Purchasing - Extract orders”, corte {date}',
      't.sortAsc': 'Orden ascendente', 't.sortDesc': 'Orden descendente', 't.filter': 'Filtro', 't.clearFilters': 'Quitar filtros', 't.rows': 'filas',
      'n.saved': 'Guardado — registrado en la bitácora.', 'n.nestStale': 'El nesting está desactualizado — vuelve a correrlo para aplicar el cambio.',
      'n.engineMissing': 'El motor de nesting aún no está en esta versión.',
      'w.wk': 'sem', 'w.weeks': 'semanas',
    },
  });
})();
