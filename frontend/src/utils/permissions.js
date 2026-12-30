/**
 * Utilidades de permisos dinámicos por pestaña y acción interna (espejo de utils_permisos.py).
 * ADMIN siempre conserva acceso total; si user.permisos viene del backend se usa esa lista,
 * y si no (sesión antigua sin recargar), se aplica automáticamente la plantilla del rol.
 */

export const PERMISOS_CATALOGO_FALLBACK = {
  tabs: [
    { id: 'visitas', label: 'Visitas Técnicas / Instalaciones', grupo: 'Operación Diaria', descripcion: 'Ver agenda diaria de visitas, estados, tiempos y detalles.' },
    { id: 'mapa-tecnicos', label: 'Mapa en Vivo', grupo: 'Operación Diaria', descripcion: 'Visualizar ubicación y rutas en tiempo real de técnicos.' },
    { id: 'tracker-pmt', label: 'Tracker PMT', grupo: 'Operación Diaria', descripcion: 'Monitorear teléfonos/rastreadores GPS de campo.' },
    { id: 'registro', label: 'Registrar Visita / Instalación', grupo: 'Operación Diaria', descripcion: 'Crear nuevas visitas técnicas o instalaciones y asignar horario.' },
    { id: 'buscar-cliente', label: 'Atención y Clientes', grupo: 'Atención al Cliente', descripcion: 'Consultar fichas de clientes, historial unificado y Base Central.' },
    { id: 'auditoria-atc', label: 'Auditoría ATC', grupo: 'Calidad y Reportes', descripcion: 'Auditar llamadas/atenciones de Call Center.' },
    { id: 'control-calidad', label: 'Control de Calidad', grupo: 'Calidad y Reportes', descripcion: 'Revisar encuestas, calificación de visitas y tabulación ARCOTEL.' },
    { id: 'metricas', label: 'Métricas y Tiempos', grupo: 'Calidad y Reportes', descripcion: 'Ver paneles gráficos de visitas, atenciones y tiempos.' },
    { id: 'reportes', label: 'Reportes Calidad', grupo: 'Calidad y Reportes', descripcion: 'Cuadro de mando, reportes diarios, ARCOTEL, 2da zona y Excel.' },
    { id: 'asignacion-busetas', label: 'Asignación de Furgonetas', grupo: 'Logística y Bodega', descripcion: 'Gestionar vehículos/placas asignadas a cada técnico.' },
    { id: 'inventario', label: 'Inventario / Bodega', grupo: 'Logística y Bodega', descripcion: 'Stock de materiales, equipos ONU/Router, entregas y cierres.' },
    { id: 'usuarios', label: 'Usuarios, Técnicos y Recordatorios', grupo: 'Administración', descripcion: 'Acceso al módulo de personal, técnicos y recordatorios.' }
  ],
  acciones: [
    { id: 'visitas.gestionar', label: 'Gestionar Visitas (Editar, Reagendar, Reasignar, Cancelar, Desbloquear)', grupo: 'Visitas Técnicas', descripcion: 'Permite modificar visitas, cambiar técnicos, cancelar o cerrar atascadas.' },
    { id: 'visitas.area_switcher', label: 'Cambiar Área Operativa (Soporte ↔ Calidad)', grupo: 'Visitas Técnicas', descripcion: 'Habilita el conmutador Soporte / Calidad en la barra lateral.' },
    { id: 'clientes.registrar_atencion', label: 'Registrar Atenciones Diarias (Individual y Masiva)', grupo: 'Atención al Cliente', descripcion: 'Registrar llamadas, chats o lotes de atenciones en buscador.' },
    { id: 'clientes.editar_datos_tecnicos', label: 'Editar Datos Técnicos e IP del Cliente', grupo: 'Atención al Cliente', descripcion: 'Modificar modelo/serie de ONU, routers, IP fija y nodo.' },
    { id: 'clientes.smartolt', label: 'Medir Señal Óptica (Diagnóstico SmartOLT)', grupo: 'Atención al Cliente', descripcion: 'Ejecutar lectura de potencia y estado óptico en vivo.' },
    { id: 'metricas.calidad_atc', label: 'Ver Subpestaña Calidad Call Center', grupo: 'Métricas', descripcion: 'Acceso a ranking, radar y productividad de auditoría ATC en Métricas.' },
    { id: 'metricas.modernizacion_y_mesh', label: 'Ver Plan Modernización, Red Mesh y Exportar Campañas', grupo: 'Métricas', descripcion: 'Acceso a estadísticas de parque de routers, Mesh y descarga de listados.' },
    { id: 'inventario.rastrear_sn', label: 'Buscador Rápido de SN Router/ONU en Barra Lateral', grupo: 'Logística y Bodega', descripcion: 'Trazar rápidamente el historial completo de una serie.' },
    { id: 'inventario.gestionar_bodega', label: 'Movimientos de Bodega y Materiales', grupo: 'Logística y Bodega', descripcion: 'Ingresar compras, entregar stock a técnicos, aprobar requisiciones y cierres.' },
    { id: 'usuarios.gestionar_cuentas', label: 'Administrar Cuentas de Usuario y Permisos', grupo: 'Administración', descripcion: 'Crear, editar, activar/desactivar cuentas y personalizar permisos.' },
    { id: 'usuarios.gestionar_tecnicos', label: 'Administrar Técnicos de Campo', grupo: 'Administración', descripcion: 'Crear, editar placas y activar/desactivar técnicos.' },
    { id: 'usuarios.recordatorios', label: 'Ver y Crear Recordatorios / Bloqueos', grupo: 'Administración', descripcion: 'Gestionar bloqueos horarios, reuniones y recordatorios de agenda.' }
  ]
};

export const ROLE_DEFAULT_PERMISSIONS_FALLBACK = {
  ADMIN: {
    tabs: PERMISOS_CATALOGO_FALLBACK.tabs.map(t => t.id),
    acciones: PERMISOS_CATALOGO_FALLBACK.acciones.map(a => a.id)
  },
  ASESOR: {
    tabs: ['visitas', 'mapa-tecnicos', 'tracker-pmt', 'registro', 'buscar-cliente', 'metricas', 'reportes', 'asignacion-busetas', 'usuarios'],
    acciones: ['visitas.gestionar', 'visitas.area_switcher', 'clientes.registrar_atencion', 'clientes.editar_datos_tecnicos', 'clientes.smartolt', 'metricas.modernizacion_y_mesh', 'usuarios.gestionar_tecnicos', 'usuarios.recordatorios']
  },
  ATC: {
    tabs: ['visitas', 'tracker-pmt', 'buscar-cliente', 'metricas', 'usuarios'],
    acciones: ['visitas.gestionar', 'visitas.area_switcher', 'clientes.registrar_atencion', 'clientes.editar_datos_tecnicos', 'clientes.smartolt', 'metricas.modernizacion_y_mesh', 'usuarios.recordatorios']
  },
  ATC_AUDITOR: {
    tabs: ['visitas', 'tracker-pmt', 'buscar-cliente', 'metricas', 'auditoria-atc', 'usuarios'],
    acciones: ['visitas.gestionar', 'clientes.registrar_atencion', 'clientes.editar_datos_tecnicos', 'clientes.smartolt', 'metricas.modernizacion_y_mesh', 'usuarios.recordatorios']
  },
  SUPERVISOR_ATC: {
    tabs: ['visitas', 'tracker-pmt', 'buscar-cliente', 'metricas', 'auditoria-atc', 'usuarios'],
    acciones: ['visitas.gestionar', 'clientes.registrar_atencion', 'clientes.editar_datos_tecnicos', 'clientes.smartolt', 'metricas.calidad_atc', 'metricas.modernizacion_y_mesh', 'usuarios.recordatorios']
  },
  AUDITOR: {
    tabs: ['visitas', 'tracker-pmt', 'buscar-cliente', 'metricas', 'reportes', 'control-calidad', 'auditoria-atc', 'usuarios'],
    acciones: ['visitas.gestionar', 'visitas.area_switcher', 'clientes.smartolt', 'metricas.modernizacion_y_mesh', 'usuarios.recordatorios']
  },
  CALIDAD: {
    tabs: ['visitas', 'mapa-tecnicos', 'tracker-pmt', 'registro', 'buscar-cliente', 'metricas', 'control-calidad', 'usuarios'],
    acciones: ['visitas.gestionar', 'clientes.editar_datos_tecnicos', 'clientes.smartolt', 'metricas.modernizacion_y_mesh', 'usuarios.gestionar_tecnicos', 'usuarios.recordatorios']
  },
  BODEGA: {
    tabs: ['visitas', 'mapa-tecnicos', 'tracker-pmt', 'buscar-cliente', 'asignacion-busetas', 'inventario', 'usuarios'],
    acciones: ['visitas.area_switcher', 'clientes.editar_datos_tecnicos', 'inventario.rastrear_sn', 'inventario.gestionar_bodega', 'usuarios.recordatorios']
  },
  TECNICO: {
    tabs: [],
    acciones: []
  }
};

export function getUserRole(user) {
  return String(user?.rol || user?.role || user?.user_role || 'ASESOR').toUpperCase();
}

export function resolveClientPermissions(user) {
  const rol = getUserRole(user);
  if (rol === 'ADMIN') {
    return ROLE_DEFAULT_PERMISSIONS_FALLBACK.ADMIN;
  }
  if (user?.permisos && Array.isArray(user.permisos.tabs) && Array.isArray(user.permisos.acciones)) {
    return user.permisos;
  }
  return ROLE_DEFAULT_PERMISSIONS_FALLBACK[rol] || { tabs: [], acciones: [] };
}

export function hasTabPermission(user, tabId) {
  if (!user) return false;
  if (getUserRole(user) === 'ADMIN') return true;
  const perms = resolveClientPermissions(user);
  return perms.tabs.includes(tabId);
}

export function hasActionPermission(user, actionId) {
  if (!user) return false;
  if (getUserRole(user) === 'ADMIN') return true;
  const perms = resolveClientPermissions(user);
  return perms.acciones.includes(actionId);
}

export function getFirstAllowedTab(user) {
  const perms = resolveClientPermissions(user);
  if (perms.tabs && perms.tabs.length > 0) {
    if (getUserRole(user) === 'SUPERVISOR_ATC' && perms.tabs.includes('auditoria-atc')) {
      return 'auditoria-atc';
    }
    return perms.tabs[0];
  }
  return 'visitas';
}
